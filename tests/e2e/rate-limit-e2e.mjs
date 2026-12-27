import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { repoRoot } from './config.mjs';
import { resetToSeed } from './fresh-seed.mjs';
import { clearLoginThrottle, dbQuery } from './docker.mjs';
import { Client, createChecks } from './scope-helpers.mjs';

const { test, finish } = createChecks();

async function failedLogin(email) {
  const c = new Client('es');
  const page = await c.req('/login.php?rol=alumno');
  const m = page.text.match(/name="csrf_token"\s+value="([0-9a-f]{64})"/);
  assert.ok(m, 'csrf login');
  return c.req('/api.php?action=login', {
    method: 'POST',
    form: { csrf_token: m[1], email, password: 'contrasena-incorrecta' }
  });
}

clearLoginThrottle();
await resetToSeed();

await test('Rate limit: el bloqueo de login se comparte entre sesiones via BD', async () => {
  const email = `limite-${Date.now()}@example.invalid`;
  for (let i = 0; i < 8; i++) {
    const res = await failedLogin(email);
    assert.equal(res.status, 401, `intento ${i + 1} desde sesion nueva: ${res.text}`);
  }
  const rows = dbQuery('SELECT COALESCE(MAX(attempts), 0) AS n FROM rate_limits;');
  assert.match(rows, /\n8\n/, 'contador persistido en BD: ' + rows);

  const blocked = await failedLogin(email);
  assert.equal(blocked.status, 429, 'novena sesion bloqueada: ' + blocked.text);
  assert.ok(blocked.headers.get('retry-after'), 'cabecera Retry-After');
  assert.match(blocked.data.message, /intentos|espera/i);

  // Otra cuenta no queda afectada.
  const other = new Client('es');
  const ok = await other.login('juan.perez@alumno.com', 'juan123');
  assert.equal(ok.status, 200, ok.text);
});

await test('Rate limit: si la BD falla se usa el respaldo temporal y sigue bloqueando', async () => {
  clearLoginThrottle();
  const email = `respaldo-${Date.now()}@example.invalid`;
  dbQuery('RENAME TABLE rate_limits TO rate_limits_e2e_off;');
  try {
    for (let i = 0; i < 8; i++) {
      const res = await failedLogin(email);
      assert.equal(res.status, 401, `respaldo intento ${i + 1}: ${res.text}`);
    }
    const blocked = await failedLogin(email);
    assert.equal(blocked.status, 429, 'bloqueo con respaldo: ' + blocked.text);

    const files = spawnSync(
      'docker',
      ['compose', 'exec', '-T', 'web', 'sh', '-c', 'ls /tmp/simulador_rl_*.json 2>/dev/null | head -n 1'],
      { cwd: repoRoot, encoding: 'utf8' }
    );
    assert.match(files.stdout.trim(), /simulador_rl_[0-9a-f]{64}\.json/, 'archivo de respaldo creado');
  } finally {
    dbQuery('RENAME TABLE rate_limits_e2e_off TO rate_limits;');
    clearLoginThrottle();
  }
});

await test('Rate limit: al limpiar contadores el acceso vuelve a estar disponible', async () => {
  const email = `limite-${Date.now()}@example.invalid`;
  for (let i = 0; i < 8; i++) await failedLogin(email);
  assert.equal((await failedLogin(email)).status, 429);
  clearLoginThrottle();
  const res = await failedLogin(email);
  assert.equal(res.status, 401, 'tras limpiar ya no esta bloqueado: ' + res.text);
});

clearLoginThrottle();
finish();
