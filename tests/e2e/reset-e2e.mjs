import assert from 'node:assert/strict';

import { BASE, APP } from './config.mjs';
import { readBackup } from './docker.mjs';

class Client {
  constructor(lang = 'es') { this.jar = new Map([['simulador_lang', lang]]); }
  async req(url, opts = {}) {
    const headers = { ...(opts.headers || {}) };
    if (opts.json !== undefined) { headers['content-type'] = 'application/json'; headers.accept = 'application/json'; }
    if (opts.form) headers['content-type'] = 'application/x-www-form-urlencoded';
    const cookie = [...this.jar].map(([k, v]) => `${k}=${v}`).join('; ');
    if (cookie) headers.cookie = cookie;
    const res = await fetch(url.startsWith('http') ? url : APP + url, {
      method: opts.method || 'GET', headers, redirect: 'manual',
      body: opts.json !== undefined ? JSON.stringify(opts.json) : (opts.form ? new URLSearchParams(opts.form).toString() : undefined)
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
    let data = null; try { data = text ? JSON.parse(text) : null; } catch {}
    return { status: res.status, headers: res.headers, text, data };
  }
  async api(action, { method = 'GET', json, csrf, params } = {}) {
    let url = `/api.php?action=${encodeURIComponent(action)}`;
    if (params) for (const [k, v] of Object.entries(params)) url += `&${encodeURIComponent(k)}=${encodeURIComponent(v)}`;
    const headers = {};
    if (csrf) headers['x-csrf-token'] = csrf;
    return this.req(url, { method, headers, json });
  }
  async login(email, password) {
    const page = await this.req('/login.php?rol=alumno');
    const m = page.text.match(/name="csrf_token"\s+value="([0-9a-f]{64})"/);
    assert.ok(m, 'login csrf');
    const res = await this.req('/api.php?action=login', { method: 'POST', form: { csrf_token: m[1], email, password } });
    assert.equal(res.status, 200, 'login ok ' + email + ' -> ' + res.text);
    return res;
  }
}
function csrf(html) {
  const m = html.match(/<meta name="csrf-token" content="([0-9a-f]{64})">/);
  assert.ok(m, 'csrf meta');
  return m[1];
}

let passed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log('PASS', name); }
  catch (e) { console.log('FAIL', name, '-', e.stack || e.message); process.exitCode = 1; }
}

const teacher = new Client('es');
const student = new Client('es');
let tCsrf, sCsrf;
let backupName;

await test('docente ve botón y diálogo de reset; alumno no; CSP estricta', async () => {
  await teacher.login('admin@alumno.com', 'admin123');
  await student.login('juan.perez@alumno.com', 'juan123');
  const tIdx = await teacher.req('/index.php');
  assert.equal(tIdx.status, 200);
  assert.ok(tIdx.text.includes('id="resetDatabaseButton"'), 'botón reset docente');
  assert.ok(tIdx.text.includes('id="resetDialog"'), 'diálogo reset docente');
  assert.ok(tIdx.text.includes('aria-modal="true"'), 'modal accesible');
  assert.ok(tIdx.text.includes('id="resetConfirmCheck"'), 'checkbox confirmación');
  assert.ok(tIdx.text.includes('Reiniciar la base de datos'), 'texto traducido es');
  const csp = tIdx.headers.get('content-security-policy') || '';
  assert.match(csp, /script-src 'self'/);
  assert.ok(!csp.includes('unsafe-inline'));
  assert.ok(!/<[^>]+\sstyle\s*=/i.test(tIdx.text));
  tCsrf = csrf(tIdx.text);
  const sIdx = await student.req('/index.php');
  assert.equal(sIdx.status, 200);
  assert.ok(!sIdx.text.includes('id="resetDatabaseButton"'), 'alumno no ve botón');
  assert.ok(!sIdx.text.includes('id="resetDialog"'), 'alumno no ve diálogo');
  sCsrf = csrf(sIdx.text);
});

await test('alumno no puede ejecutar reset (403)', async () => {
  const res = await student.api('reset_database', { method: 'POST', csrf: sCsrf, json: { confirm: true } });
  assert.equal(res.status, 403);
  assert.match(res.data.message, /Solo el docente/);
});

await test('docente sin CSRF -> 403; método GET -> 405', async () => {
  const noCsrf = await teacher.api('reset_database', { method: 'POST', json: { confirm: true } });
  assert.equal(noCsrf.status, 403);
  assert.match(noCsrf.data.message, /Token de seguridad/);
  const get = await teacher.api('reset_database', { csrf: tCsrf });
  assert.equal(get.status, 405);
  assert.equal(get.headers.get('allow'), 'POST');
});

await test('confirmación obligatoria y booleana estricta (422)', async () => {
  for (const body of [{}, { confirm: false }, { confirm: 'true' }, { confirm: 1 }, { confirm: null }]) {
    const res = await teacher.api('reset_database', { method: 'POST', csrf: tCsrf, json: body });
    assert.equal(res.status, 422, JSON.stringify(body));
    assert.match(res.data.message, /confirmar explícitamente/);
  }
});

await test('crea datos marcadores antes del reset', async () => {
  const t = await teacher.api('create_ticket', { method: 'POST', csrf: tCsrf, json: { title: 'MARCADOR-RESET-2026', story_points: 2, status: 'todo' } });
  assert.equal(t.status, 201, t.text);
  const m = await teacher.api('send_message', { method: 'POST', csrf: tCsrf, json: { channel: 'general', body: 'MARCADOR-MSG-RESET-2026' } });
  assert.equal(m.status, 201, m.text);
  const mode = await teacher.api('set_assistant', { method: 'POST', csrf: tCsrf, json: { enabled: false } });
  assert.equal(mode.status, 200, mode.text);
});

await test('reset docente con confirmación crea backup, reinicia BD y rota CSRF', async () => {
  const oldCsrf = tCsrf;
  const res = await teacher.api('reset_database', { method: 'POST', csrf: oldCsrf, json: { confirm: true } });
  assert.equal(res.status, 200, res.text);
  assert.equal(res.data.status, 'success');
  assert.equal(res.data.seeded, true);
  assert.equal(res.data.preserved_users, false);
  assert.equal(res.data.sessions_revoked, true);
  assert.equal(res.data.tables, 11);
  backupName = res.data.backup.name;
  assert.match(backupName, /^db-backup-\d{8}-\d{6}-[0-9a-f]{8}\.sql$/);
  assert.ok(res.data.backup.size > 1000);
  assert.ok(res.data.backup.tables >= 11);
  assert.ok(res.data.backup.rows > 0);
  assert.match(res.data.message, /Base de datos reiniciada/);
  assert.match(res.data.csrf_token, /^[0-9a-f]{64}$/);
  assert.notEqual(res.data.csrf_token, oldCsrf);
  tCsrf = res.data.csrf_token;

  // Archivo real en app/storage/backups con datos previos
  const sql = readBackup(backupName);
  assert.ok(sql.length > 1000, 'backup content loaded');
  assert.ok(sql.includes('CREATE TABLE'), 'backup schema');
  assert.ok(sql.includes('INSERT INTO'), 'backup rows');
  assert.ok(sql.includes('MARCADOR-RESET-2026'), 'backup contiene ticket marcador');
  assert.ok(sql.includes('MARCADOR-MSG-RESET-2026'), 'backup contiene mensaje marcador');
  assert.ok(sql.includes('admin@alumno.com'), 'backup contiene cuenta docente');

  // CSRF antiguo inválido, nuevo válido
  const oldTry = await teacher.api('set_assistant', { method: 'POST', csrf: oldCsrf, json: { enabled: false } });
  assert.equal(oldTry.status, 403);
  const newTry = await teacher.api('set_assistant', { method: 'POST', csrf: tCsrf, json: { enabled: true } });
  assert.equal(newTry.status, 200, newTry.text);

  // El docente conserva su sesión; la sesión previa del alumnado queda invalidada.
  const teacherAfter = await teacher.api('bootstrap');
  assert.equal(teacherAfter.status, 200, teacherAfter.text);
  const studentAfter = await student.api('bootstrap');
  assert.equal(studentAfter.status, 401, 'sesión del alumnado invalidada tras el reinicio');
  const studentPage = await student.req('/index.php');
  assert.equal(studentPage.status, 302, 'alumno redirigido al login');
  assert.equal(studentPage.headers.get('location'), 'login.php');
});

await test('BD restaurada al estado inicial (sin marcadores, seed demo)', async () => {
  const boot = await teacher.api('bootstrap');
  assert.equal(boot.status, 200, boot.text);
  const d = boot.data.data;
  assert.equal(d.user.sprint_role, 'teacher');
  assert.equal(d.user.assistant_enabled, 1);
  assert.equal(d.tickets.length, 4);
  assert.ok(!d.tickets.some(t => t.title === 'MARCADOR-RESET-2026'));
  assert.ok(d.tickets.some(t => t.code === 'T-204'));
  assert.ok(!JSON.stringify(d).includes('MARCADOR-MSG-RESET-2026'));
  const juan = d.team.find(u => u.email === 'juan.perez@alumno.com');
  assert.ok(juan, 'juan seed');
  assert.equal(juan.learning_mode, 'guided');
  assert.equal(juan.mode_locked_by_teacher, 0);
});

await test('backup y código interno bloqueados por web (403)', async () => {
  const backupUrl = BASE + '/app/storage/backups/' + backupName;
  const res = await fetch(backupUrl);
  assert.equal(res.status, 403, 'backup HTTP forbidden');
  const src = await fetch(BASE + '/app/src/reset.php');
  assert.equal(src.status, 403, 'src HTTP forbidden');
});

await test('traducciones ca/en del mensaje de éxito y error', async () => {
  const ca = new Client('ca');
  await ca.login('admin@alumno.com', 'admin123');
  const idxCa = await ca.req('/index.php');
  assert.ok(idxCa.text.includes('Reinicia la base de dades'));
  assert.ok(idxCa.text.includes('Reiniciar la base de dades?'));
  const caCsrf = csrf(idxCa.text);
  const badCa = await ca.api('reset_database', { method: 'POST', csrf: caCsrf, json: { confirm: false } });
  assert.equal(badCa.status, 422);
  assert.match(badCa.data.message, /Cal confirmar/);
  const en = new Client('en');
  await en.login('admin@alumno.com', 'admin123');
  const idxEn = await en.req('/index.php');
  assert.ok(idxEn.text.includes('Reset database'));
  assert.ok(idxEn.text.includes('Reset the database?'));
  const enCsrf = csrf(idxEn.text);
  const badEn = await en.api('reset_database', { method: 'POST', csrf: enCsrf, json: {} });
  assert.equal(badEn.status, 422);
  assert.match(badEn.data.message, /explicitly confirm/);
});

console.log(`\n${passed} passed`);
console.log('BACKUP=' + backupName);
