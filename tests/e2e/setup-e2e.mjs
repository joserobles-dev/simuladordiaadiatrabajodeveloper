import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { APP, repoRoot } from './config.mjs';
import { dbQuery } from './docker.mjs';

const TOKEN = 'setup-e2e-token-0123456789abcdef';
const CONTAINER_REPO = '/var/www/html/simuladordiaadiatrabajodeveloper';
const CONFIG_LOCAL = path.join(repoRoot, 'app', 'src', 'config.local.php');
const LOCK_FILE = path.join(repoRoot, 'app', 'storage', 'setup.lock');
const SCHEMA_FILE = path.join(repoRoot, 'app', 'sql', 'schema.sql');
const SEED_FILE = path.join(repoRoot, 'docker', 'mysql', 'seed.sql');
const originalConfig = fs.existsSync(CONFIG_LOCAL) ? fs.readFileSync(CONFIG_LOCAL) : null;

function setSetupConfig() {
  fs.writeFileSync(
    CONFIG_LOCAL,
    `<?php\ndeclare(strict_types=1);\nreturn ['setup' => ['token' => '${TOKEN}']];\n`,
    'utf8'
  );
}

function restoreConfig() {
  if (originalConfig === null) {
    if (fs.existsSync(CONFIG_LOCAL)) fs.unlinkSync(CONFIG_LOCAL);
  } else {
    fs.writeFileSync(CONFIG_LOCAL, originalConfig);
  }
}

function removeLockFile() {
  try { fs.unlinkSync(LOCK_FILE); } catch { /* puede no existir o ser de otro usuario */ }
  spawnSync('docker', ['compose', 'exec', '-T', 'web', 'rm', '-f', `${CONTAINER_REPO}/app/storage/setup.lock`], {
    cwd: repoRoot, encoding: 'utf8'
  });
}

function lockExists() {
  if (fs.existsSync(LOCK_FILE)) return true;
  const res = spawnSync('docker', ['compose', 'exec', '-T', 'web', 'test', '-f', `${CONTAINER_REPO}/app/storage/setup.lock`], {
    cwd: repoRoot, encoding: 'utf8'
  });
  return res.status === 0;
}

function schemaTableNames() {
  const sql = fs.readFileSync(SCHEMA_FILE, 'utf8');
  const names = [];
  const re = /CREATE TABLE IF NOT EXISTS\s+([A-Za-z0-9_]+)/gi;
  let m;
  while ((m = re.exec(sql)) !== null) names.push(m[1]);
  return names;
}

function dropSimulatorTables() {
  const names = schemaTableNames();
  assert.ok(names.length > 0, 'tablas del esquema');
  dbQuery(
    'SET FOREIGN_KEY_CHECKS=0; ' +
    names.map(n => `DROP TABLE IF EXISTS \`${n}\`;`).join(' ') +
    ' SET FOREIGN_KEY_CHECKS=1;'
  );
}

function importSeed() {
  const schema = fs.readFileSync(SCHEMA_FILE, 'utf8');
  const seed = fs.readFileSync(SEED_FILE, 'utf8');
  dbQuery(schema + '\n' + seed);
}

function scalar(sql) {
  const out = dbQuery(sql);
  const lines = out.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  return lines.length ? lines[lines.length - 1] : '';
}

class Client {
  constructor(lang = 'es') { this.jar = new Map([['simulador_lang', lang]]); }

  async req(url, opts = {}) {
    const headers = { ...(opts.headers || {}) };
    if (opts.json !== undefined) {
      headers['content-type'] = 'application/json';
      headers.accept = 'application/json';
    }
    if (opts.form) headers['content-type'] = 'application/x-www-form-urlencoded';
    const cookie = [...this.jar].map(([k, v]) => `${k}=${v}`).join('; ');
    if (cookie) headers.cookie = cookie;
    const res = await fetch(url.startsWith('http') ? url : APP + url, {
      method: opts.method || 'GET',
      headers,
      body: opts.json !== undefined ? JSON.stringify(opts.json) : (opts.form ? new URLSearchParams(opts.form).toString() : undefined),
      redirect: 'manual'
    });
    const setCookies = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
    for (const raw of setCookies) {
      const pair = raw.split(';')[0];
      const eq = pair.indexOf('=');
      const name = pair.slice(0, eq).trim();
      const value = pair.slice(eq + 1).trim();
      const expired = /expires=thu,\s*01 jan 1970|max-age=0/i.test(raw);
      if (value === '' || expired) this.jar.delete(name); else this.jar.set(name, value);
    }
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { /* HTML */ }
    return { status: res.status, headers: res.headers, text, data };
  }

  async api(action, { method = 'GET', json, csrf } = {}) {
    const headers = {};
    if (csrf) headers['x-csrf-token'] = csrf;
    return this.req(`/api.php?action=${encodeURIComponent(action)}`, { method, headers, json });
  }

  async login(email, password) {
    const page = await this.req('/login.php?rol=docente');
    assert.equal(page.status, 200, 'login GET');
    const m = page.text.match(/name="csrf_token"\s+value="([0-9a-f]{64})"/);
    assert.ok(m, 'csrf en login');
    const res = await this.req('/api.php?action=login', {
      method: 'POST',
      form: { csrf_token: m[1], email, password }
    });
    return { page, res };
  }
}

function formCsrf(html) {
  const m = html.match(/name="csrf_token"\s+value="([0-9a-f]{64})"/);
  assert.ok(m, 'csrf del formulario');
  return m[1];
}

function csrfMeta(html) {
  const m = html.match(/<meta name="csrf-token" content="([0-9a-f]{64})">/);
  assert.ok(m, 'csrf meta del panel');
  return m[1];
}

function setupForm(csrf, overrides = {}) {
  return {
    csrf_token: csrf,
    setup_token: TOKEN,
    name: 'Docente Instalación',
    email: 'instalacion@alumno.com',
    password: 'instalacion-clave-123',
    password_confirm: 'instalacion-clave-123',
    sprint_name: 'Sprint Inicial',
    sprint_goal: 'Arrancar el taller',
    starts_on: '2026-12-25',
    ends_on: '2027-01-08',
    ...overrides
  };
}

async function waitForSetupForm(client, expected = 200) {
  let last = null;
  for (let i = 0; i < 40; i++) {
    last = await client.req('/setup.php');
    if (last.status === expected) return last;
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  return last;
}

let passed = 0;
const failed = [];
async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log('PASS', name);
  } catch (error) {
    failed.push({ name, error });
    console.log('FAIL', name, '-', error.message);
  }
}

try {
  await test('tools/make-install-sql.php genera un SQL de instalación completo', async () => {
    const out = path.join(os.tmpdir(), `simulador-install-${Date.now()}.sql`);
    const res = spawnSync('php', [
      'tools/make-install-sql.php',
      '--name=Docente Prueba',
      '--email=docente@example.com',
      '--password=clave-segura-123',
      '--sprint=Sprint 01',
      '--goal=Objetivo de prueba',
      '--start=2026-12-25',
      '--end=2027-01-08',
      `--output=${out}`
    ], { cwd: repoRoot, encoding: 'utf8' });
    try {
      assert.equal(res.status, 0, res.stderr || res.stdout);
      const sql = fs.readFileSync(out, 'utf8');
      assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS users'), 'esquema');
      assert.ok(sql.includes('is_superadmin TINYINT(1) NOT NULL DEFAULT 0'), 'columna superadmin');
      assert.ok(sql.includes('session_version INT UNSIGNED NOT NULL DEFAULT 1'), 'columna session_version');
      assert.ok(
        sql.includes('INSERT INTO users (name, email, password_hash, sprint_role, is_superadmin, learning_mode, mode_locked_by_teacher, assistant_enabled, daily_step)'),
        'INSERT users'
      );
      assert.match(sql, /'Docente Prueba', 'docente@example\.com', '(\$2y\$|\$argon2)[^']+', 'teacher', 1, 'free', 0, 1, 'daily'/);
      assert.ok(
        sql.includes("INSERT INTO sprints (name, goal, starts_on, ends_on, status)") &&
        sql.includes("'Sprint 01', 'Objetivo de prueba', '2026-12-25', '2027-01-08', 'active'"),
        'INSERT sprint activo'
      );
    } finally {
      try { if (fs.existsSync(out)) fs.unlinkSync(out); } catch { /* nada */ }
    }
  });

  await test('setup.php no disponible sin token configurado (404, sin formulario)', async () => {
    restoreConfig();
    removeLockFile();
    const c = new Client('es');
    const res = await c.req('/setup.php');
    assert.equal(res.status, 404, res.text.slice(0, 200));
    assert.ok(!res.text.includes('id="setupToken"'), 'no muestra formulario');
    assert.match(res.text, /no está disponible/);
  });

  setSetupConfig();
  removeLockFile();
  dropSimulatorTables();
  assert.equal(scalar("SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'users'"), '0', 'BD vacía antes de instalar');

  await test('setup.php con token y BD vacía muestra el formulario accesible', async () => {
    const c = new Client('es');
    const res = await waitForSetupForm(c, 200);
    assert.equal(res.status, 200, 'formulario de instalación');
    assert.ok(res.text.includes('id="setupToken"'), 'campo token');
    assert.ok(res.text.includes('id="setupName"'), 'campo nombre');
    assert.ok(res.text.includes('id="setupEmail"'), 'campo email');
    assert.ok(res.text.includes('id="setupPassword"'), 'campo contraseña');
    assert.ok(res.text.includes('id="setupSprintName"'), 'campo sprint');
    assert.ok(res.text.includes('id="setupSubmit"'), 'botón enviar');
    assert.equal((res.headers.get('content-security-policy') || '').includes('unsafe-inline'), false, 'CSP estricta');
  });

  await test('token incorrecto -> 403, no crea tablas ni cuentas', async () => {
    const c = new Client('es');
    const page = await waitForSetupForm(c, 200);
    const csrf = formCsrf(page.text);
    const res = await c.req('/setup.php', {
      method: 'POST',
      form: setupForm(csrf, { setup_token: 'token-que-no-es-el-correcto' })
    });
    assert.equal(res.status, 403, res.text.slice(0, 300));
    assert.match(res.text, /token de instalación no es correcto/i);
    assert.equal(scalar("SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'users'"), '0', 'no se crea la tabla users');
  });

  await test('validaciones del formulario (contraseñas, fechas): 422 sin crear cuentas', async () => {
    const c = new Client('es');
    const page = await waitForSetupForm(c, 200);
    const csrf = formCsrf(page.text);

    let res = await c.req('/setup.php', {
      method: 'POST',
      form: setupForm(csrf, { password_confirm: 'otra-clave-distinta' })
    });
    assert.equal(res.status, 422, res.text.slice(0, 300));
    assert.match(res.text, /no coinciden/i);

    res = await c.req('/setup.php', {
      method: 'POST',
      form: setupForm(csrf, { ends_on: '2026-12-01' })
    });
    assert.equal(res.status, 422, res.text.slice(0, 300));
    assert.match(res.text, /data de fi|fecha de fin/i);

    res = await c.req('/setup.php', {
      method: 'POST',
      form: setupForm(csrf, { email: 'correo-invalido' })
    });
    assert.equal(res.status, 422, res.text.slice(0, 300));
    assert.match(res.text, /correo electrónico válido/i);

    assert.equal(scalar('SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = \'users\''), '0', 'sin tablas tras validaciones fallidas');
  });

  await test('demasiados intentos con token incorrecto -> 429', async () => {
    const c = new Client('es');
    const page = await waitForSetupForm(c, 200);
    const csrf = formCsrf(page.text);
    for (let i = 0; i < 8; i++) {
      const res = await c.req('/setup.php', {
        method: 'POST',
        form: setupForm(csrf, { setup_token: 'incorrecto-' + i + '-0000000000' })
      });
      assert.equal(res.status, 403, 'intento ' + i);
    }
    const blocked = await c.req('/setup.php', {
      method: 'POST',
      form: setupForm(csrf)
    });
    assert.equal(blocked.status, 429, blocked.text.slice(0, 300));
    assert.match(blocked.text, /Demasiados intentos/i);
    assert.equal(scalar('SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = \'users\''), '0', 'sin instalar');
  });

  await test('instalación correcta: 303 al login, crea esquema, superadmin y sprint activo', async () => {
    const c = new Client('es');
    const page = await waitForSetupForm(c, 200);
    const csrf = formCsrf(page.text);
    const res = await c.req('/setup.php', {
      method: 'POST',
      form: setupForm(csrf)
    });
    assert.equal(res.status, 303, res.text.slice(0, 500));
    assert.match(res.headers.get('location') || '', /login\.php\?installed=1$/);
    assert.ok(lockExists(), 'archivo de bloqueo creado');

    assert.equal(scalar('SELECT COUNT(*) FROM users'), '1');
    assert.equal(scalar("SELECT email FROM users LIMIT 1"), 'instalacion@alumno.com');
    assert.equal(scalar("SELECT sprint_role FROM users LIMIT 1"), 'teacher');
    assert.equal(scalar('SELECT is_superadmin FROM users LIMIT 1'), '1');
    assert.equal(scalar('SELECT COUNT(*) FROM sprints'), '1');
    assert.equal(scalar("SELECT name FROM sprints LIMIT 1"), 'Sprint Inicial');
    assert.equal(scalar("SELECT status FROM sprints LIMIT 1"), 'active');
    assert.equal(scalar("SELECT starts_on FROM sprints LIMIT 1"), '2026-12-25');
    assert.equal(scalar("SELECT ends_on FROM sprints LIMIT 1"), '2027-01-08');
  });

  await test('tras instalar, setup.php queda bloqueado (404)', async () => {
    const c = new Client('es');
    const res = await c.req('/setup.php');
    assert.equal(res.status, 404, res.text.slice(0, 200));
    assert.ok(!res.text.includes('id="setupToken"'), 'sin formulario');
    assert.ok(lockExists(), 'bloqueo persistente');
  });

  await test('login.php?installed=1 avisa y el superadmin accede al panel y a Administración', async () => {
    const c = new Client('es');
    const page = await c.req('/login.php?installed=1');
    assert.equal(page.status, 200);
    assert.match(page.text, /Instalación completada/);

    const { res: loginRes } = await c.login('instalacion@alumno.com', 'instalacion-clave-123');
    assert.equal(loginRes.status, 200, loginRes.text);

    const idx = await c.req('/index.php');
    assert.equal(idx.status, 200);
    assert.ok(idx.text.includes('data-view="admin"'), 'pestaña Administración');
    assert.ok(idx.text.includes('id="view-admin"'), 'vista Administración');
    const csrf = csrfMeta(idx.text);

    const boot = await c.api('bootstrap', { csrf });
    assert.equal(boot.status, 200, boot.text);
    const data = boot.data.data;
    assert.equal(data.user.email, 'instalacion@alumno.com');
    assert.equal(data.user.is_superadmin, 1);
    assert.equal(data.sprint.name, 'Sprint Inicial');
    assert.equal(data.admin.users.length, 1);
    assert.equal(data.admin.sprints.length, 1);
    assert.equal(data.admin.sprints[0].status, 'active');
  });
  await test('login en producción oculta las cuentas demo, sirve favicon y mantiene el enlace', async () => {
    fs.writeFileSync(
      CONFIG_LOCAL,
      `<?php\ndeclare(strict_types=1);\nreturn ['environment' => 'production', 'setup' => ['token' => '${TOKEN}']];\n`,
      'utf8'
    );
    const c = new Client('es');
    // OPcache puede tardar hasta ~2 s en revalidar config.local.php.
    let page = null;
    for (let i = 0; i < 40; i++) {
      page = await c.req('/login.php');
      if (page.status === 200 && !page.text.includes('demo-accounts')) break;
      await new Promise(resolve => setTimeout(resolve, 250));
    }
    assert.equal(page.status, 200);
    assert.ok(!page.text.includes('demo-accounts'), 'sin bloque de cuentas demo');
    assert.ok(!page.text.includes('admin@alumno.com'), 'sin correo demo');
    assert.ok(!page.text.includes('juan.perez@alumno.com'), 'sin correo demo de alumno');
    assert.ok(page.text.includes('rel="icon"'), 'favicon enlazado');
    assert.ok(page.text.includes('assets/favicon.svg'), 'ruta del favicon');
    const icon = await fetch(APP + '/assets/favicon.svg');
    assert.equal(icon.status, 200, 'favicon disponible');
    assert.match(icon.headers.get('content-type') || '', /image\/svg\+xml/i);
    setSetupConfig();
  });
} finally {
  restoreConfig();
  removeLockFile();
  try {
    dropSimulatorTables();
    importSeed();
  } catch (error) {
    console.error('ERROR restaurando el estado seed tras las pruebas de setup:', error.message);
    failed.push({ name: 'restauración seed tras setup', error });
  }
}

const restoredAdmin = scalar("SELECT CONCAT(email, ':', is_superadmin) FROM users WHERE email = 'admin@alumno.com'");
if (restoredAdmin !== 'admin@alumno.com:1') {
  failed.push({ name: 'estado seed restaurado', error: new Error('admin@alumno.com no tiene is_superadmin=1 tras restaurar') });
}

console.log(`\nSETUP RESULT: ${passed} passed, ${failed.length} failed`);
for (const f of failed) console.log(f.name, '\n', f.error.stack || f.error);
process.exitCode = failed.length ? 1 : 0;
