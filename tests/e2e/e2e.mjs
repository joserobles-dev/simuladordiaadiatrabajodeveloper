import assert from 'node:assert/strict';

import { BASE, APP } from './config.mjs';

let passed = 0;
const failures = [];
async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log('PASS', name);
  } catch (error) {
    failures.push({ name, error });
    console.log('FAIL', name, '-', error.message);
  }
}

class Client {
  constructor() { this.jar = new Map([['simulador_lang', 'es']]); }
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
  async api(action, { method = 'GET', json, csrf, params } = {}) {
    let url = `/api.php?action=${encodeURIComponent(action)}`;
    if (params) for (const [k, v] of Object.entries(params)) url += `&${encodeURIComponent(k)}=${encodeURIComponent(v)}`;
    const headers = {};
    if (csrf) headers['x-csrf-token'] = csrf;
    return this.req(url, { method, headers, json });
  }
  async page(path) { return this.req(path); }
  async login(email, password) {
    const page = await this.req('/login.php?rol=alumno');
    assert.equal(page.status, 200, 'login GET status');
    const m = page.text.match(/name="csrf_token"\s+value="([0-9a-f]{64})"/);
    assert.ok(m, 'csrf in login page');
    const res = await this.req('/api.php?action=login', {
      method: 'POST',
      form: { csrf_token: m[1], email, password }
    });
    return { page, res, loginCsrf: m[1] };
  }
}

function csrfFromDash(html) {
  const m = html.match(/<meta name="csrf-token" content="([0-9a-f]{64})">/);
  assert.ok(m, 'csrf meta in dashboard');
  return m[1];
}

const juan = new Client();
const teacher = new Client();
const dev = new Client();
let juanCsrf = '';
let teacherCsrf = '';
let devCsrf = '';
let juanId, teacherId, devId;
let ticketId, prId, commitId;

await test('portada: 200, CSP nonce, base, sin unsafe-inline', async () => {
  const res = await fetch(BASE + '/').then(async r => ({ status: r.status, headers: r.headers, text: await r.text() }));
  assert.equal(res.status, 200);
  const csp = res.headers.get('content-security-policy') || '';
  const nonce = (csp.match(/'nonce-([^']+)'/) || [])[1];
  assert.ok(nonce, 'nonce en CSP');
  assert.ok(!csp.includes('unsafe-inline'), 'sin unsafe-inline');
  assert.ok(csp.includes("frame-ancestors 'none'"));
  assert.ok(res.text.includes(`<base href="/simuladordiaadiatrabajodeveloper/app/public/">`));
  assert.ok(res.text.includes(`<style nonce="${nonce}">`));
  assert.ok(res.text.includes(`<script nonce="${nonce}">`));
  assert.ok(!/<[^>]+\sstyle\s*=/i.test(res.text), 'sin estilos inline en etiquetas');
  assert.ok(!/<[^>]+\son[a-z]+\s*=/i.test(res.text), 'sin handlers inline en etiquetas');
  assert.ok(!/javascript:/i.test(res.text), 'sin URLs javascript:');
  assert.equal(res.headers.get('x-frame-options'), 'DENY');
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
});

await test('login sin CSRF -> 403 y sin sesión', async () => {
  const c = new Client();
  const res = await c.req('/api.php?action=login', { method: 'POST', form: { email: 'juan.perez@alumno.com', password: 'juan123' } });
  assert.equal(res.status, 403);
  assert.equal(res.data.status, 'error');
  const boot = await c.api('bootstrap');
  assert.equal(boot.status, 401);
});

await test('dashboard y API sin sesión -> redirección/401', async () => {
  const c = new Client();
  const idx = await c.req('/index.php');
  assert.equal(idx.status, 302);
  assert.match(idx.headers.get('location') || '', /login\.php$/);
  const boot = await c.api('bootstrap');
  assert.equal(boot.status, 401);
  assert.equal(boot.headers.get('content-security-policy'), "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
});

await test('login credenciales incorrectas -> 401', async () => {
  const c = new Client();
  const { res } = await c.login('juan.perez@alumno.com', 'incorrecta');
  assert.equal(res.status, 401);
  assert.match(res.data.message, /Credenciales incorrectas/);
});

await test('login alumno correcto, cookie HttpOnly/SameSite/Path y CSRF rotado', async () => {
  const { res, loginCsrf } = await juan.login('juan.perez@alumno.com', 'juan123');
  assert.equal(res.status, 200);
  assert.equal(res.data.status, 'success');
  assert.equal(res.data.user.sprint_role, 'frontend');
  const setCookie = (res.headers.getSetCookie() || []).join(' | ');
  assert.match(setCookie, /HttpOnly/i);
  assert.match(setCookie, /SameSite=Lax/i);
  assert.match(setCookie, /path=\/simuladordiaadiatrabajodeveloper\/app\/public\//i);
  const dash = await juan.req('/login.php');
  assert.equal(dash.status, 302, 'login con sesión redirige');
  const idx = await juan.req('/index.php');
  assert.equal(idx.status, 200);
  const csp = idx.headers.get('content-security-policy') || '';
  assert.match(csp, /default-src 'self'/);
  assert.match(csp, /script-src 'self'/);
  assert.ok(!csp.includes('unsafe-inline'));
  assert.ok(idx.text.includes('id="kanbanBoard"'));
  assert.ok(idx.text.includes('aria-live="polite"'));
  juanCsrf = csrfFromDash(idx.text);
  assert.notEqual(juanCsrf, loginCsrf, 'token CSRF rotado tras login');
  assert.equal(idx.headers.get('cache-control'), 'no-store, max-age=0');
  // Token anterior no debe servir para mutar
  const old = await juan.api('create_ticket', {
    method: 'POST', csrf: loginCsrf,
    json: { title: 'Ticket con token viejo', story_points: 1, status: 'todo' }
  });
  assert.equal(old.status, 403);
});

await test('bootstrap inicial: sprint activo, equipo, tickets, mensajes semilla', async () => {
  const boot = await juan.api('bootstrap');
  assert.equal(boot.status, 200);
  const d = boot.data.data;
  assert.equal(d.user.learning_mode, 'guided');
  assert.equal(d.user.daily_step, 'daily');
  juanId = d.user.id;
  assert.ok(d.sprint, 'sprint activo');
  assert.ok(d.sprint.day >= 1, 'día de sprint calculado');
  assert.ok(d.team.length >= 3);
  assert.ok(d.tickets.length >= 4);
  assert.ok(d.tickets.some(t => t.code === 'T-204'));
  const msgs = await juan.api('messages', { params: { channel: 'general' } });
  assert.equal(msgs.status, 200);
  assert.ok(msgs.data.messages.length >= 1);
});

await test('mutaciones sin CSRF -> 403', async () => {
  for (const action of ['create_ticket', 'daily_checkin', 'create_commit', 'close_day', 'send_message']) {
    const res = await juan.api(action, { method: 'POST', json: {} });
    assert.equal(res.status, 403, action);
  }
});

await test('modo guiado: update_ticket antes del standup -> 409', async () => {
  const boot = await juan.api('bootstrap');
  const t = boot.data.data.tickets.find(x => x.code === 'T-204');
  ticketId = t.id;
  const res = await juan.api('update_ticket', { method: 'POST', csrf: juanCsrf, json: { id: ticketId, status: 'in_progress', assignee_id: juanId } });
  assert.equal(res.status, 409);
  assert.match(res.data.message, /standup/i);
});

await test('modo guiado: standup diario avanza a pick_ticket', async () => {
  const res = await juan.api('daily_checkin', {
    method: 'POST', csrf: juanCsrf,
    json: { yesterday_text: 'Preparé el entorno', today_text: 'Trabajo en T-204', blocker_text: null, blocked_ticket_id: null }
  });
  assert.equal(res.status, 200);
  const boot = await juan.api('bootstrap');
  assert.equal(boot.data.data.user.daily_step, 'pick_ticket');
  assert.ok(boot.data.data.today_checkin);
  assert.equal(boot.data.data.checkins_today.length, 1);
});

await test('modo guiado: mover ticket propio avanza a create_branch', async () => {
  const res = await juan.api('update_ticket', { method: 'POST', csrf: juanCsrf, json: { id: ticketId, status: 'in_progress', assignee_id: juanId } });
  assert.equal(res.status, 200);
  const boot = await juan.api('bootstrap');
  assert.equal(boot.data.data.user.daily_step, 'create_branch');
});

await test('ticket: crear con validación/escape de datos y rechazar estado inválido', async () => {
  const bad = await juan.api('create_ticket', { method: 'POST', csrf: juanCsrf, json: { title: 'x', story_points: 1, status: 'todo' } });
  assert.equal(bad.status, 422);
  const badStatus = await juan.api('create_ticket', { method: 'POST', csrf: juanCsrf, json: { title: 'Ticket válido', story_points: 2, status: 'done' } });
  assert.equal(badStatus.status, 422);
  const xss = await juan.api('create_ticket', {
    method: 'POST', csrf: juanCsrf,
    json: { title: '<img src=x onerror=alert(1)> Prueba XSS', story_points: 2.5, status: 'todo', assignee_id: juanId, acceptance_criteria: 'Criterio <script>alert(1)</script>' }
  });
  assert.equal(xss.status, 201);
  assert.ok(xss.data.ticket.code.match(/^T-\d{4}$/));
  assert.equal(xss.data.ticket.story_points, 2.5);
  assert.equal(xss.data.ticket.assignee_id, juanId);
});

await test('modo guiado: commit exige patrón de rama y avanza a open_pr', async () => {
  const invalid = await juan.api('create_commit', { method: 'POST', csrf: juanCsrf, json: { branch_name: 'mi-rama', ticket_id: ticketId, message: 'Commit inválido' } });
  assert.equal(invalid.status, 422);
  const valid = await juan.api('create_commit', {
    method: 'POST', csrf: juanCsrf,
    json: { branch_name: 'feat/T-204-formulario', ticket_id: ticketId, message: 'Validar formulario de inscripción' }
  });
  assert.equal(valid.status, 201);
  commitId = valid.data.commit.id;
  assert.equal(valid.data.commit.branch_name, 'feat/T-204-formulario');
  const boot = await juan.api('bootstrap');
  assert.equal(boot.data.data.user.daily_step, 'open_pr');
  const t = boot.data.data.tickets.find(x => x.id === ticketId);
  assert.equal(t.branch_name, 'feat/T-204-formulario');
});

await test('modo guiado: abrir PR avanza a close_day; actualizar estado', async () => {
  const invalid = await juan.api('create_pr', { method: 'POST', csrf: juanCsrf, json: { ticket_id: ticketId, source_branch: 'feat/T-204-formulario', target_branch: 'main', summary: 'x' } });
  assert.equal(invalid.status, 422);
  const pr = await juan.api('create_pr', {
    method: 'POST', csrf: juanCsrf,
    json: { ticket_id: ticketId, source_branch: 'feat/T-204-formulario', target_branch: 'main', summary: 'Implementa la validación accesible del formulario.', test_notes: 'Probado con teclado.' }
  });
  assert.equal(pr.status, 201);
  prId = pr.data.pull_request.id;
  let boot = await juan.api('bootstrap');
  assert.equal(boot.data.data.user.daily_step, 'close_day');
  const upd = await juan.api('update_pr', { method: 'POST', csrf: juanCsrf, json: { id: prId, status: 'approved' } });
  assert.equal(upd.status, 200);
  assert.equal(upd.data.pull_request.status, 'approved');
  const bad = await juan.api('update_pr', { method: 'POST', csrf: juanCsrf, json: { id: prId, status: 'inventado' } });
  assert.equal(bad.status, 422);
});

await test('sincronizar commit propio y rechazar commit ajeno', async () => {
  const sync = await juan.api('sync_commit', { method: 'POST', csrf: juanCsrf, json: { id: commitId } });
  assert.equal(sync.status, 200);
  assert.ok(sync.data.commit.remote_sha && sync.data.commit.synced_at);
  const boot = await teacher.api('bootstrap'); // sin sesión aún
  assert.equal(boot.status, 401);
  // devjuan intentará sincronizar el commit de juan más abajo
});

await test('chat: enviar mensaje y listar por canal', async () => {
  const sent = await juan.api('send_message', { method: 'POST', csrf: juanCsrf, json: { channel: 'frontend', body: 'Mensaje de prueba E2E con acentos: ñ á é' } });
  assert.equal(sent.status, 201);
  assert.equal(sent.data.message_item.body, 'Mensaje de prueba E2E con acentos: ñ á é');
  const msgs = await juan.api('messages', { params: { channel: 'frontend' } });
  assert.equal(msgs.status, 200);
  assert.ok(msgs.data.messages.some(m => m.body.includes('prueba E2E')));
  const badChannel = await juan.api('send_message', { method: 'POST', csrf: juanCsrf, json: { channel: 'no-existe', body: 'hola' } });
  assert.equal(badChannel.status, 422);
});

await test('modo guiado: cerrar jornada y estado completed', async () => {
  const res = await juan.api('close_day', { method: 'POST', csrf: juanCsrf, json: {} });
  assert.equal(res.status, 200);
  const boot = await juan.api('bootstrap');
  assert.equal(boot.data.data.user.daily_step, 'completed');
});

await test('logout invalida sesión y CSRF', async () => {
  const out = await juan.api('logout', { method: 'POST', csrf: juanCsrf, json: {} });
  assert.equal(out.status, 200);
  const boot = await juan.api('bootstrap');
  assert.equal(boot.status, 401);
  const idx = await juan.req('/index.php');
  assert.equal(idx.status, 302);
});

await test('permisos: alumno no puede cambiar modo ajeno ni bloquear; commit ajeno 403', async () => {
  const { res } = await dev.login('juan.dev@empresa.com', 'devJuanPass');
  assert.equal(res.status, 200);
  const idx = await dev.req('/index.php');
  devCsrf = csrfFromDash(idx.text);
  const boot = await dev.api('bootstrap');
  devId = boot.data.data.user.id;
  const changeOther = await dev.api('set_mode', { method: 'POST', csrf: devCsrf, json: { mode: 'free', user_id: juanId } });
  assert.equal(changeOther.status, 403);
  const lock = await dev.api('set_mode', { method: 'POST', csrf: devCsrf, json: { mode: 'free', user_id: devId, lock: true } });
  assert.equal(lock.status, 403);
  const own = await dev.api('set_mode', { method: 'POST', csrf: devCsrf, json: { mode: 'free' } });
  assert.equal(own.status, 200);
  assert.equal(own.data.user.learning_mode, 'free');
  const back = await dev.api('set_mode', { method: 'POST', csrf: devCsrf, json: { mode: 'guided' } });
  assert.equal(back.status, 200);
  // Ticket T-204 está asignado a juan: dev no puede modificarlo
  const boot2 = await dev.api('bootstrap');
  const t204 = boot2.data.data.tickets.find(t => t.code === 'T-204');
  const forbiddenTicket = await dev.api('update_ticket', { method: 'POST', csrf: devCsrf, json: { id: t204.id, status: 'done' } });
  assert.equal(forbiddenTicket.status, 403);
  // Commit de juan: dev no puede sincronizarlo
  const forbiddenCommit = await dev.api('sync_commit', { method: 'POST', csrf: devCsrf, json: { id: commitId } });
  assert.equal(forbiddenCommit.status, 403);
  // PR de juan: dev no puede actualizarla
  const forbiddenPr = await dev.api('update_pr', { method: 'POST', csrf: devCsrf, json: { id: prId, status: 'merged' } });
  assert.equal(forbiddenPr.status, 403);
});

await test('docente: login, equipo completo, cambiar modo y bloqueo de alumno', async () => {
  const { res } = await teacher.login('admin@alumno.com', 'admin123');
  assert.equal(res.status, 200);
  assert.equal(res.data.user.sprint_role, 'teacher');
  const idx = await teacher.req('/index.php');
  teacherCsrf = csrfFromDash(idx.text);
  const boot = await teacher.api('bootstrap');
  assert.equal(boot.status, 200);
  teacherId = boot.data.data.user.id;
  const juanMember = boot.data.data.team.find(m => m.email === 'juan.perez@alumno.com');
  assert.ok(juanMember && juanMember.id, 'docente ve equipo con detalle');
  const juanIdFromTeacher = juanMember.id;

  // Docente cambia el modo de juan a guiado y lo bloquea
  const setMode = await teacher.api('set_mode', { method: 'POST', csrf: teacherCsrf, json: { user_id: juanIdFromTeacher, mode: 'guided', lock: true } });
  assert.equal(setMode.status, 200);
  assert.equal(setMode.data.user.mode_locked_by_teacher, 1);

  // Docente puede gestionar ticket ajeno y PR ajena
  const ticket = await teacher.api('update_ticket', { method: 'POST', csrf: teacherCsrf, json: { id: ticketId, status: 'done' } });
  assert.equal(ticket.status, 200);
  const pr = await teacher.api('update_pr', { method: 'POST', csrf: teacherCsrf, json: { id: prId, status: 'merged' } });
  assert.equal(pr.status, 200);
  assert.equal(pr.data.pull_request.status, 'merged');

  // Docente desbloquea a juan
  const unlock = await teacher.api('set_mode', { method: 'POST', csrf: teacherCsrf, json: { user_id: juanIdFromTeacher, mode: 'guided', lock: false } });
  assert.equal(unlock.status, 200);
  assert.equal(unlock.data.user.mode_locked_by_teacher, 0);
});

await test('alumno bloqueado por docente no puede cambiar su modo', async () => {
  await teacher.api('set_mode', { method: 'POST', csrf: teacherCsrf, json: { user_id: juanId, mode: 'guided', lock: true } });
  const { res } = await juan.login('juan.perez@alumno.com', 'juan123');
  assert.equal(res.status, 200);
  const idx = await juan.req('/index.php');
  juanCsrf = csrfFromDash(idx.text);
  const blocked = await juan.api('set_mode', { method: 'POST', csrf: juanCsrf, json: { mode: 'free' } });
  assert.equal(blocked.status, 403);
  assert.match(blocked.data.message, /bloqueado/i);
  await teacher.api('set_mode', { method: 'POST', csrf: teacherCsrf, json: { user_id: juanId, mode: 'guided', lock: false } });
});

await test('rate limit de login: múltiples fallos -> 429', async () => {
  const c = new Client();
  const email = `nadie-${Date.now()}@example.invalid`;
  let last;
  for (let i = 0; i < 6; i++) {
    const page = await c.req('/login.php?rol=alumno');
    const m = page.text.match(/name="csrf_token"\s+value="([0-9a-f]{64})"/);
    last = await c.req('/api.php?action=login', { method: 'POST', form: { csrf_token: m[1], email, password: 'mala' } });
  }
  assert.equal(last.status, 429);
  assert.ok(last.headers.get('retry-after'));
});

await test('favicon disponible y enlazado en portada y acceso', async () => {
  const landing = await fetch(BASE + '/');
  assert.equal(landing.status, 200);
  assert.ok((await landing.text()).includes('assets/favicon.svg'), 'portada enlaza favicon');
  const icon = await fetch(APP + '/assets/favicon.svg');
  assert.equal(icon.status, 200, 'favicon accesible');
  assert.match(icon.headers.get('content-type') || '', /image\/svg\+xml/i);
  const login = await fetch(APP + '/login.php');
  assert.ok((await login.text()).includes('assets/favicon.svg'), 'acceso enlaza favicon');
});

await test('archivos internos bloqueados por Apache (403)', async () => {
  const paths = [
    '/app/src/bootstrap.php', '/app/src/config.php', '/app/sql/schema.sql', '/docker-compose.yml',
    '/README.md', '/DESPLIEGUE.md', '/MANUAL_DE_USO.md', '/SEGURIDAD_Y_ACCESIBILIDAD.md', '/.env.example',
    '/app/public/install.php', '/app/public/init_users.php', '/app/public/inicio.html',
    '/app/src/lang/es.php', '/app/src/i18n.php', '/docker/',
    '/package.json', '/package-lock.json', '/tools/check.mjs', '/tests/e2e/e2e.mjs', '/node_modules/',
    '/app/storage/session_epoch', '/app/storage/backups/'
  ];
  for (const p of paths) {
    const res = await fetch(BASE + p, { redirect: 'manual' });
    assert.equal(res.status, 403, p);
  }
});

console.log(`\nRESULT: ${passed} passed, ${failures.length} failed`);
if (failures.length) {
  for (const f of failures) console.error('\n', f.name, '\n', f.error);
  process.exit(1);
}
