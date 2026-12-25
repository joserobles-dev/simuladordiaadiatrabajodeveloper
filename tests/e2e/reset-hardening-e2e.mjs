import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { APP, repoRoot } from './config.mjs';
import { dbQuery, listBackupsOnHost, readBackup, removeBackup } from './docker.mjs';
import { resetToSeed } from './fresh-seed.mjs';

const CONFIG_LOCAL = path.join(repoRoot, 'app', 'src', 'config.local.php');
const originalConfig = fs.existsSync(CONFIG_LOCAL) ? fs.readFileSync(CONFIG_LOCAL) : null;

function setResetConfig(config) {
  fs.writeFileSync(CONFIG_LOCAL, `<?php\ndeclare(strict_types=1);\nreturn ${config};\n`, 'utf8');
}

function restoreConfig() {
  if (originalConfig === null) {
    if (fs.existsSync(CONFIG_LOCAL)) fs.unlinkSync(CONFIG_LOCAL);
  } else {
    fs.writeFileSync(CONFIG_LOCAL, originalConfig);
  }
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
    try { data = text ? JSON.parse(text) : null; } catch {}
    return { status: res.status, headers: res.headers, text, data };
  }

  async api(action, { method = 'GET', json, csrf } = {}) {
    const headers = {};
    if (csrf) headers['x-csrf-token'] = csrf;
    return this.req(`/api.php?action=${encodeURIComponent(action)}`, { method, headers, json });
  }

  async login(email, password) {
    const page = await this.req('/login.php?rol=alumno');
    const m = page.text.match(/name="csrf_token"\s+value="([0-9a-f]{64})"/);
    assert.ok(m, 'login csrf');
    const res = await this.req('/api.php?action=login', { method: 'POST', form: { csrf_token: m[1], email, password } });
    assert.equal(res.status, 200, `login ${email}: ${res.text}`);
  }
}

function csrf(html) {
  const m = html.match(/<meta name="csrf-token" content="([0-9a-f]{64})">/);
  assert.ok(m, 'csrf meta');
  return m[1];
}

let passed = 0;
const failed = [];
const createdBackups = [];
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
  await resetToSeed();

  await test('reset desactivado en producción por defecto (environment=production): sin botón ni diálogo, API 403', async () => {
    setResetConfig("['environment' => 'production']");
    const teacher = new Client('es');
    await teacher.login('admin@alumno.com', 'admin123');
    const idx = await teacher.req('/index.php');
    assert.equal(idx.status, 200, idx.text);
    assert.ok(!idx.text.includes('id="resetDatabaseButton"'), 'botón oculto con reset desactivado');
    assert.ok(!idx.text.includes('id="resetDialog"'), 'diálogo no renderizado');
    const res = await teacher.api('reset_database', { method: 'POST', csrf: csrf(idx.text), json: { confirm: true } });
    assert.equal(res.status, 403, res.text);
    assert.match(res.data.message, /desactivado/);
    restoreConfig();
  });

  await test('sin seed y sin preserve_users: error de configuración y BD intacta', async () => {
    setResetConfig("['reset' => ['enabled' => true, 'seed_file' => false, 'preserve_users' => false]]");
    const teacher = new Client('es');
    await teacher.login('admin@alumno.com', 'admin123');
    const idx = await teacher.req('/index.php');
    const token = csrf(idx.text);
    const create = await teacher.api('create_ticket', {
      method: 'POST', csrf: token,
      json: { title: 'MARCADOR-CONFIG-INVALIDA', story_points: 1, status: 'todo' }
    });
    assert.equal(create.status, 201, create.text);
    const before = listBackupsOnHost();

    const res = await teacher.api('reset_database', { method: 'POST', csrf: token, json: { confirm: true } });
    assert.equal(res.status, 500, res.text);
    assert.match(res.data.message, /configura un archivo seed válido/);
    assert.deepEqual(listBackupsOnHost().filter(name => !before.includes(name)), [], 'no se crea copia si la configuración es inválida');

    const boot = await teacher.api('bootstrap');
    assert.equal(boot.status, 200, boot.text);
    assert.ok(boot.data.data.tickets.some(t => t.title === 'MARCADOR-CONFIG-INVALIDA'), 'BD sin cambios');
    restoreConfig();
  });

  await test('preserve_users: conserva usuarios y sprints, limpia el resto, no toca tablas ajenas y respeta allowed_views', async () => {
    dbQuery("DROP VIEW IF EXISTS external_view_keep; DROP VIEW IF EXISTS external_view_drop; DROP TABLE IF EXISTS external_keep_me; CREATE TABLE external_keep_me (id INT PRIMARY KEY, note VARCHAR(50)); INSERT INTO external_keep_me VALUES (1, 'keep'); CREATE VIEW external_view_keep AS SELECT note FROM external_keep_me; CREATE VIEW external_view_drop AS SELECT id FROM external_keep_me;");
    try {
      setResetConfig("['environment' => 'production', 'reset' => ['enabled' => true, 'preserve_users' => true, 'allowed_views' => ['external_view_drop']]]");
      const teacher = new Client('es');
      const student = new Client('es');
      await teacher.login('admin@alumno.com', 'admin123');
      await student.login('juan.perez@alumno.com', 'juan123');
      const idx = await teacher.req('/index.php');
      const token = csrf(idx.text);

      const bootBefore = await teacher.api('bootstrap');
      assert.equal(bootBefore.status, 200, bootBefore.text);
      const juan = bootBefore.data.data.team.find(u => u.email === 'juan.perez@alumno.com');
      assert.ok(juan, 'juan seed');
      const mode = await teacher.api('set_mode', {
        method: 'POST', csrf: token, json: { user_id: juan.id, mode: 'free' }
      });
      assert.equal(mode.status, 200, mode.text);
      const assistant = await teacher.api('set_assistant', { method: 'POST', csrf: token, json: { enabled: false } });
      assert.equal(assistant.status, 200, assistant.text);
      const ticket = await teacher.api('create_ticket', {
        method: 'POST', csrf: token,
        json: { title: 'MARCADOR-PRESERVE-USERS', story_points: 1, status: 'todo' }
      });
      assert.equal(ticket.status, 201, ticket.text);

      const res = await teacher.api('reset_database', { method: 'POST', csrf: token, json: { confirm: true } });
      assert.equal(res.status, 200, res.text);
      assert.equal(res.data.seeded, false);
      assert.equal(res.data.preserved_users, true);
      assert.equal(res.data.sessions_revoked, true);
      assert.equal(res.data.tables, 11);
      const backupName = res.data.backup.name;
      createdBackups.push(backupName);
      const sql = readBackup(backupName);
      assert.ok(sql.includes('MARCADOR-PRESERVE-USERS'), 'la copia contiene el ticket previo');

      const boot = await teacher.api('bootstrap');
      assert.equal(boot.status, 200, boot.text);
      assert.ok(boot.data.data.sprint, 'el sprint se conserva para que la app siga operativa');
      assert.equal(boot.data.data.tickets.length, 0, 'tickets limpiados sin seed');
      assert.ok(!boot.data.data.tickets.some(t => t.title === 'MARCADOR-PRESERVE-USERS'));
      assert.equal(boot.data.data.user.assistant_enabled, 0, 'estado del docente conservado');
      const juanAfter = boot.data.data.team.find(u => u.email === 'juan.perez@alumno.com');
      assert.ok(juanAfter, 'cuenta del alumnado conservada');
      assert.equal(juanAfter.learning_mode, 'free', 'modo del alumnado conservado');

      const studentAfter = await student.api('bootstrap');
      assert.equal(studentAfter.status, 401, 'sesión previa del alumnado invalidada');

      const external = dbQuery('SELECT note FROM external_keep_me WHERE id = 1;');
      assert.ok(external.includes('keep'), 'tabla ajena intacta: ' + external);
      const externalView = dbQuery('SELECT note FROM external_view_keep;');
      assert.ok(externalView.includes('keep'), 'vista ajena no listada en allowed_views intacta: ' + externalView);
      const droppedView = dbQuery("SELECT table_name FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'external_view_drop';");
      assert.ok(!droppedView.includes('external_view_drop'), 'vista de allowed_views eliminada: ' + droppedView);
    } finally {
      restoreConfig();
    }
  });
} finally {
  restoreConfig();
  try { dbQuery('DROP VIEW IF EXISTS external_view_keep; DROP VIEW IF EXISTS external_view_drop; DROP TABLE IF EXISTS external_keep_me;'); } catch {}
  for (const name of createdBackups) {
    try { removeBackup(name); } catch {}
  }
  try { await resetToSeed(); } catch (error) {
    failed.push({ name: 'restaurar seed final', error });
    console.log('FAIL restaurar seed final -', error.message);
  }
}

console.log(`\nHARDENING RESULT: ${passed} passed, ${failed.length} failed`);
for (const f of failed) console.log(f.name, '\n', f.error.stack || f.error);
process.exitCode = failed.length ? 1 : 0;
