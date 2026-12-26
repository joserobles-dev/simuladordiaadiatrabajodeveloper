import assert from 'node:assert/strict';
import { APP } from './config.mjs';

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
  constructor() {
    this.jar = new Map([['simulador_lang', 'es']]);
  }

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

  async api(action, { method = 'GET', json, csrf, params } = {}) {
    let url = `/api.php?action=${encodeURIComponent(action)}`;
    if (params) {
      for (const [k, v] of Object.entries(params)) {
        url += `&${encodeURIComponent(k)}=${encodeURIComponent(v)}`;
      }
    }
    const headers = {};
    if (csrf) headers['x-csrf-token'] = csrf;
    return this.req(url, { method, headers, json });
  }

  async login(email, password) {
    const page = await this.req('/login.php?rol=alumno');
    assert.equal(page.status, 200, 'login GET ' + email);
    const m = page.text.match(/name="csrf_token"\s+value="([0-9a-f]{64})"/);
    assert.ok(m, 'csrf en login');
    const res = await this.req('/api.php?action=login', {
      method: 'POST',
      form: { csrf_token: m[1], email, password }
    });
    return { page, res };
  }
}

function csrfFromDash(html) {
  const m = html.match(/<meta name="csrf-token" content="([0-9a-f]{64})">/);
  assert.ok(m, 'csrf meta en panel');
  return m[1];
}

async function loggedClient(email, password) {
  const c = new Client();
  const { res } = await c.login(email, password);
  assert.equal(res.status, 200, `login ${email}: ${res.text}`);
  const dash = await c.req('/index.php');
  assert.equal(dash.status, 200, `index ${email}`);
  return { c, csrf: csrfFromDash(dash.text), index: dash };
}

const adminState = await loggedClient('admin@alumno.com', 'admin123');
const admin = adminState.c;
const adminCsrf = adminState.csrf;

const juanState = await loggedClient('juan.perez@alumno.com', 'juan123');
const juan = juanState.c;
const juanCsrf = juanState.csrf;

const runId = Date.now();
const createdEmail = `docente.${runId}@alumno.com`;
const studentEmail = `alumno.${runId}@alumno.com`;
let createdTeacherId = null;
let createdStudentId = null;
let activeSprintBefore = null;

await test('alumnado: sin vista de administración ni datos admin en bootstrap', async () => {
  const idx = await juan.req('/index.php');
  assert.equal(idx.status, 200);
  assert.ok(!idx.text.includes('data-view="admin"'), 'sin pestaña admin');
  assert.ok(!idx.text.includes('id="view-admin"'), 'sin sección admin');
  const boot = await juan.api('bootstrap');
  assert.equal(boot.status, 200);
  assert.equal(boot.data.data.admin, null, 'admin null para alumnado');
  assert.equal(boot.data.data.user.is_superadmin, 0);
});

await test('alumnado: todos los endpoints admin responden 403', async () => {
  const attempts = [
    ['admin_create_user', { name: 'Intruso', email: `intruso.${runId}@alumno.com`, password: 'clave-larga-123', password_confirm: 'clave-larga-123', sprint_role: 'teacher', is_superadmin: true }],
    ['admin_update_user', { id: 1, name: 'Cambiado', sprint_role: 'frontend', learning_mode: 'free', is_superadmin: false }],
    ['admin_delete_user', { id: 2, confirm: true }],
    ['admin_create_sprint', { sprint_name: 'Sprint intruso', starts_on: '2026-12-25', ends_on: '2027-01-08', sprint_status: 'planned' }],
    ['admin_activate_sprint', { id: 1 }]
  ];
  for (const [action, json] of attempts) {
    const res = await juan.api(action, { method: 'POST', csrf: juanCsrf, json });
    assert.equal(res.status, 403, action + ': ' + res.text);
    assert.match(res.data.message, /superadministrador/i, action);
  }
});

await test('superadmin: vista visible y bootstrap con usuarios y sprints', async () => {
  const idx = await admin.req('/index.php');
  assert.equal(idx.status, 200);
  assert.ok(idx.text.includes('data-view="admin"'), 'pestaña admin');
  assert.ok(idx.text.includes('id="view-admin"'), 'sección admin');
  assert.ok(idx.text.includes('id="adminCreateUserForm"'));
  assert.ok(idx.text.includes('id="adminCreateSprintForm"'));
  const boot = await admin.api('bootstrap');
  assert.equal(boot.status, 200);
  const data = boot.data.data;
  assert.equal(data.user.is_superadmin, 1);
  assert.ok(data.admin && Array.isArray(data.admin.users), 'admin.users');
  assert.ok(Array.isArray(data.admin.sprints), 'admin.sprints');
  assert.ok(data.admin.users.length >= 3, 'usuarios seed');
  assert.ok(data.admin.sprints.length >= 1, 'sprints seed');
  const me = data.admin.users.find(u => u.email === 'admin@alumno.com');
  assert.ok(me && me.is_superadmin === 1, 'admin seed superadmin');
  const active = data.admin.sprints.filter(s => s.status === 'active');
  assert.equal(active.length, 1, 'un sprint activo');
  activeSprintBefore = active[0];
});

await test('crear cuenta: rechaza contraseñas distintas, email duplicado y superadmin no docente', async () => {
  const base = {
    name: 'Docente Nueva',
    email: createdEmail,
    password: 'docente-clave-123',
    password_confirm: 'docente-clave-123',
    sprint_role: 'teacher',
    learning_mode: 'guided',
    is_superadmin: true
  };
  let res = await admin.api('admin_create_user', { method: 'POST', csrf: adminCsrf, json: { ...base, password_confirm: 'otra-clave-123' } });
  assert.equal(res.status, 422, 'contraseñas distintas');
  assert.match(res.data.message, /no coinciden/i);

  res = await admin.api('admin_create_user', { method: 'POST', csrf: adminCsrf, json: { ...base, sprint_role: 'frontend' } });
  assert.equal(res.status, 422, 'superadmin no docente');
  assert.match(res.data.message, /docente/i);

  res = await admin.api('admin_create_user', { method: 'POST', csrf: adminCsrf, json: { ...base, email: 'admin@alumno.com' } });
  assert.equal(res.status, 422, 'email duplicado');
  assert.match(res.data.message, /correo/i);

  res = await admin.api('admin_create_user', { method: 'POST', csrf: adminCsrf, json: { ...base, password: 'corta', password_confirm: 'corta' } });
  assert.equal(res.status, 422, 'contraseña corta');

  res = await admin.api('admin_create_user', { method: 'POST', csrf: adminCsrf, json: { ...base, email: 'no-es-un-correo' } });
  assert.equal(res.status, 422, 'email inválido');
});

await test('crear cuenta: alta de docente superadmin y acceso con su contraseña', async () => {
  const res = await admin.api('admin_create_user', {
    method: 'POST',
    csrf: adminCsrf,
    json: {
      name: 'Docente Nueva',
      email: createdEmail,
      password: 'docente-clave-123',
      password_confirm: 'docente-clave-123',
      sprint_role: 'teacher',
      learning_mode: 'guided',
      is_superadmin: true
    }
  });
  assert.equal(res.status, 201, res.text);
  assert.equal(res.data.user.email, createdEmail);
  assert.equal(res.data.user.is_superadmin, 1);
  assert.equal(res.data.user.sprint_role, 'teacher');
  createdTeacherId = res.data.user.id;

  const boot = await admin.api('bootstrap');
  const found = boot.data.data.admin.users.find(u => u.id === createdTeacherId);
  assert.ok(found, 'aparece en la lista');

  const newTeacher = await loggedClient(createdEmail, 'docente-clave-123');
  const newBoot = await newTeacher.c.api('bootstrap');
  assert.equal(newBoot.status, 200);
  assert.equal(newBoot.data.data.user.is_superadmin, 1);
  assert.equal(newBoot.data.data.admin.users.length >= 4, true);
});

await test('crear cuenta: alta de alumnado y cambio de nombre/modo sin tocar contraseña', async () => {
  let res = await admin.api('admin_create_user', {
    method: 'POST',
    csrf: adminCsrf,
    json: {
      name: 'Alumno Nuevo',
      email: studentEmail,
      password: 'alumno-clave-123',
      password_confirm: 'alumno-clave-123',
      sprint_role: 'frontend',
      learning_mode: 'guided',
      is_superadmin: false
    }
  });
  assert.equal(res.status, 201, res.text);
  createdStudentId = res.data.user.id;

  res = await admin.api('admin_update_user', {
    method: 'POST',
    csrf: adminCsrf,
    json: {
      id: createdStudentId,
      name: 'Alumno Renombrado',
      sprint_role: 'qa',
      learning_mode: 'free',
      is_superadmin: false,
      new_password: '',
      new_password_confirm: ''
    }
  });
  assert.equal(res.status, 200, res.text);
  assert.equal(res.data.password_changed, false);
  assert.equal(res.data.user.name, 'Alumno Renombrado');
  assert.equal(res.data.user.sprint_role, 'qa');
  assert.equal(res.data.user.learning_mode, 'free');

  const student = await loggedClient(studentEmail, 'alumno-clave-123');
  const boot = await student.c.api('bootstrap');
  assert.equal(boot.status, 200);
  assert.equal(boot.data.data.user.name, 'Alumno Renombrado');
  assert.equal(boot.data.data.admin, null);

  const bad = await admin.api('admin_update_user', {
    method: 'POST',
    csrf: adminCsrf,
    json: {
      id: createdStudentId,
      name: 'Alumno Renombrado',
      sprint_role: 'qa',
      learning_mode: 'free',
      is_superadmin: false,
      new_password: 'nueva-clave-123',
      new_password_confirm: 'otra-clave-123'
    }
  });
  assert.equal(bad.status, 422, 'confirmación distinta');
});

await test('restablecer contraseña revoca las sesiones abiertas de esa cuenta', async () => {
  const student = await loggedClient(studentEmail, 'alumno-clave-123');
  const before = await student.c.api('bootstrap');
  assert.equal(before.status, 200);

  const res = await admin.api('admin_update_user', {
    method: 'POST',
    csrf: adminCsrf,
    json: {
      id: createdStudentId,
      name: 'Alumno Renombrado',
      sprint_role: 'qa',
      learning_mode: 'free',
      is_superadmin: false,
      new_password: 'nueva-clave-456',
      new_password_confirm: 'nueva-clave-456'
    }
  });
  assert.equal(res.status, 200, res.text);
  assert.equal(res.data.password_changed, true);
  assert.ok(res.data.user.session_version >= 2, 'session_version incrementada');

  const after = await student.c.api('bootstrap');
  assert.equal(after.status, 401, 'sesión antigua revocada');

  const oldLogin = await new Client().login(studentEmail, 'alumno-clave-123');
  assert.equal(oldLogin.res.status, 401, 'contraseña antigua rechazada');
  const newLogin = await new Client().login(studentEmail, 'nueva-clave-456');
  assert.equal(newLogin.res.status, 200, 'contraseña nueva válida');
});

await test('protecciones: no puede degradarse ni eliminarse a sí mismo', async () => {
  let res = await admin.api('admin_update_user', {
    method: 'POST',
    csrf: adminCsrf,
    json: { id: 1, name: 'Admin Docente', sprint_role: 'frontend', learning_mode: 'free', is_superadmin: false }
  });
  assert.equal(res.status, 403, res.text);

  res = await admin.api('admin_update_user', {
    method: 'POST',
    csrf: adminCsrf,
    json: { id: 1, name: 'Admin Docente', sprint_role: 'teacher', learning_mode: 'free', is_superadmin: true, new_password: 'admin123' }
  });
  // Restablecer la propia contraseña en la misma sesión está permitido y no cierra la sesión actual.
  assert.equal(res.status, 422, 'contraseña corta rechazada');

  res = await admin.api('admin_delete_user', { method: 'POST', csrf: adminCsrf, json: { id: 1, confirm: true } });
  assert.equal(res.status, 403, res.text);

  res = await admin.api('admin_update_user', {
    method: 'POST',
    csrf: adminCsrf,
    json: { id: createdTeacherId, name: 'Docente Nueva', sprint_role: 'frontend', learning_mode: 'guided', is_superadmin: true }
  });
  assert.equal(res.status, 422, 'superadmin debe ser docente');
});

await test('sprints: validaciones, creación planificada y activación exclusiva', async () => {
  let res = await admin.api('admin_create_sprint', {
    method: 'POST',
    csrf: adminCsrf,
    json: { sprint_name: 'Fechas mal', starts_on: '2027-02-10', ends_on: '2027-02-01', sprint_status: 'planned' }
  });
  assert.equal(res.status, 422, 'fin anterior a inicio');

  res = await admin.api('admin_create_sprint', {
    method: 'POST',
    csrf: adminCsrf,
    json: { sprint_name: 'Estado mal', starts_on: '2027-02-01', ends_on: '2027-02-10', sprint_status: 'raro' }
  });
  assert.equal(res.status, 422, 'estado inválido');

  res = await admin.api('admin_create_sprint', {
    method: 'POST',
    csrf: adminCsrf,
    json: {
      sprint_name: 'Sprint Planificado ' + runId,
      sprint_goal: 'Preparar la siguiente iteración',
      starts_on: '2027-02-01',
      ends_on: '2027-02-14',
      sprint_status: 'planned'
    }
  });
  assert.equal(res.status, 201, res.text);
  assert.equal(res.data.sprint.status, 'planned');
  const plannedId = res.data.sprint.id;

  let boot = await admin.api('bootstrap');
  let active = boot.data.data.admin.sprints.filter(s => s.status === 'active');
  assert.equal(active.length, 1, 'sigue habiendo un único activo');
  assert.equal(active[0].id, activeSprintBefore.id);

  res = await admin.api('admin_create_sprint', {
    method: 'POST',
    csrf: adminCsrf,
    json: {
      sprint_name: 'Sprint Activo ' + runId,
      sprint_goal: '',
      starts_on: '2027-01-01',
      ends_on: '2027-01-14',
      sprint_status: 'active'
    }
  });
  assert.equal(res.status, 201, res.text);
  assert.equal(res.data.sprint.status, 'active');
  const newActiveId = res.data.sprint.id;

  boot = await admin.api('bootstrap');
  let sprints = boot.data.data.admin.sprints;
  active = sprints.filter(s => s.status === 'active');
  assert.equal(active.length, 1, 'un único activo tras crear activo');
  assert.equal(active[0].id, newActiveId);
  assert.equal(sprints.find(s => s.id === activeSprintBefore.id).status, 'closed', 'anterior cerrado');
  assert.equal(boot.data.data.sprint.id, newActiveId, 'sprint activo del panel');

  res = await admin.api('admin_activate_sprint', { method: 'POST', csrf: adminCsrf, json: { id: plannedId } });
  assert.equal(res.status, 200, res.text);
  assert.equal(res.data.sprint.status, 'active');

  boot = await admin.api('bootstrap');
  sprints = boot.data.data.admin.sprints;
  active = sprints.filter(s => s.status === 'active');
  assert.equal(active.length, 1);
  assert.equal(active[0].id, plannedId);

  res = await admin.api('admin_activate_sprint', { method: 'POST', csrf: adminCsrf, json: { id: 999999 } });
  assert.equal(res.status, 404, 'sprint inexistente');
});

await test('eliminar cuenta exige confirmación y borra el acceso', async () => {
  let res = await admin.api('admin_delete_user', {
    method: 'POST',
    csrf: adminCsrf,
    json: { id: createdStudentId, confirm: false }
  });
  assert.equal(res.status, 422, 'sin confirmación');

  res = await admin.api('admin_delete_user', {
    method: 'POST',
    csrf: adminCsrf,
    json: { id: createdStudentId, confirm: true }
  });
  assert.equal(res.status, 200, res.text);

  const boot = await admin.api('bootstrap');
  assert.ok(!boot.data.data.admin.users.some(u => u.id === createdStudentId), 'ya no aparece');

  const login = await new Client().login(studentEmail, 'nueva-clave-456');
  assert.equal(login.res.status, 401, 'cuenta eliminada no puede entrar');

  res = await admin.api('admin_delete_user', { method: 'POST', csrf: adminCsrf, json: { id: 999999, confirm: true } });
  assert.equal(res.status, 404, 'cuenta inexistente');
});

console.log(`\nADMIN RESULT: ${passed} passed, ${failures.length} failed`);
for (const f of failures) console.log(f.name, '\n', f.error.stack || f.error);
process.exitCode = failures.length ? 1 : 0;
