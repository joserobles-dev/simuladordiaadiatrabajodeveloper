import assert from 'node:assert/strict';
import { resetToSeed } from './fresh-seed.mjs';
import { clearLoginThrottle, dbQuery } from './docker.mjs';
import { Client, createChecks } from './scope-helpers.mjs';

const { test, finish } = createChecks();

clearLoginThrottle();
await resetToSeed();

const admin = new Client('es');
let adminCsrf = await admin.loggedIn('admin@alumno.com', 'admin123');

await test('Alta: validacion de contrasena corta y confirmacion distinta', async () => {
  const pub = new Client('es');
  const csrf = await pub.csrfFrom('/register.php');
  const short = await pub.api('register', {
    method: 'POST',
    form: { csrf_token: csrf, name: 'Ana Lopez', email: 'ana@example.com', password: 'corta', password_confirm: 'corta' }
  });
  assert.equal(short.status, 422, short.text);
  const mismatch = await pub.api('register', {
    method: 'POST',
    form: { csrf_token: csrf, name: 'Ana Lopez', email: 'ana@example.com', password: 'PasswordSegura1', password_confirm: 'PasswordSegura2' }
  });
  assert.equal(mismatch.status, 422, mismatch.text);
});

await test('Alta: solicitud pendiente visible para superadmin y oculta para alumno', async () => {
  const pub = new Client('es');
  const csrf = await pub.csrfFrom('/register.php');
  const res = await pub.api('register', {
    method: 'POST',
    form: { csrf_token: csrf, name: 'Ana Lopez', email: 'Ana@Example.com', password: 'PasswordSegura1', password_confirm: 'PasswordSegura1' }
  });
  assert.equal(res.status, 201, res.text);
  assert.equal(res.data.status, 'success');

  const boot = await admin.api('bootstrap');
  const requests = boot.data.data.admin.registration_requests;
  assert.ok(Array.isArray(requests), 'lista de solicitudes');
  const found = requests.find(r => r.email === 'ana@example.com');
  assert.ok(found, 'solicitud visible');
  assert.equal(found.name, 'Ana Lopez');

  const alumno = new Client('es');
  await alumno.loggedIn('juan.perez@alumno.com', 'juan123');
  const bootAlumno = await alumno.api('bootstrap');
  assert.equal(bootAlumno.data.data.admin, null, 'alumno no ve Administracion');
});

await test('Alta: un correo ya existente responde igual pero no crea solicitud', async () => {
  const pub = new Client('es');
  const csrf = await pub.csrfFrom('/register.php');
  const res = await pub.api('register', {
    method: 'POST',
    form: { csrf_token: csrf, name: 'Duplicado', email: 'juan.perez@alumno.com', password: 'PasswordSegura1', password_confirm: 'PasswordSegura1' }
  });
  assert.equal(res.status, 201, res.text);
  const boot = await admin.api('bootstrap');
  assert.ok(!boot.data.data.admin.registration_requests.some(r => r.email === 'juan.perez@alumno.com'));
});

await test('Alta: un alumno no puede aprobar ni rechazar solicitudes', async () => {
  const alumno = new Client('es');
  const csrf = await alumno.loggedIn('juan.perez@alumno.com', 'juan123');
  const boot = await admin.api('bootstrap');
  const req = boot.data.data.admin.registration_requests.find(r => r.email === 'ana@example.com');
  assert.ok(req, 'solicitud disponible');
  const approve = await alumno.api('admin_approve_registration', {
    method: 'POST', csrf, json: { id: req.id }
  });
  assert.equal(approve.status, 403, approve.text);
  const reject = await alumno.api('admin_reject_registration', {
    method: 'POST', csrf, json: { id: req.id }
  });
  assert.equal(reject.status, 403, reject.text);
});

let anaRequestId = null;

await test('Alta: superadmin aprueba con rol y modo; la cuenta inicia sesion', async () => {
  const boot = await admin.api('bootstrap');
  const req = boot.data.data.admin.registration_requests.find(r => r.email === 'ana@example.com');
  assert.ok(req, 'solicitud disponible');
  anaRequestId = req.id;

  const approve = await admin.api('admin_approve_registration', {
    method: 'POST', csrf: adminCsrf, json: { id: req.id, sprint_role: 'backend', learning_mode: 'free' }
  });
  assert.equal(approve.status, 201, approve.text);
  assert.equal(approve.data.user.email, 'ana@example.com');
  assert.equal(approve.data.user.sprint_role, 'backend');
  assert.equal(approve.data.user.learning_mode, 'free');

  const boot2 = await admin.api('bootstrap');
  assert.ok(!boot2.data.data.admin.registration_requests.some(r => r.email === 'ana@example.com'), 'solicitud consumida');

  const ana = new Client('es');
  const login = await ana.login('ana@example.com', 'PasswordSegura1');
  assert.equal(login.status, 200, login.text);
  assert.ok(!login.data.mfa_required);

  const reappear = await admin.api('admin_approve_registration', {
    method: 'POST', csrf: adminCsrf, json: { id: anaRequestId }
  });
  assert.equal(reappear.status, 404, reappear.text);
});

await test('Alta: rechazar elimina la solicitud sin crear cuenta', async () => {
  clearLoginThrottle();
  const pub = new Client('es');
  const csrf = await pub.csrfFrom('/register.php');
  const res = await pub.api('register', {
    method: 'POST',
    form: { csrf_token: csrf, name: 'Bruno Diaz', email: 'bruno@example.com', password: 'PasswordSegura1', password_confirm: 'PasswordSegura1' }
  });
  assert.equal(res.status, 201, res.text);
  const boot = await admin.api('bootstrap');
  const req = boot.data.data.admin.registration_requests.find(r => r.email === 'bruno@example.com');
  assert.ok(req);
  const reject = await admin.api('admin_reject_registration', {
    method: 'POST', csrf: adminCsrf, json: { id: req.id }
  });
  assert.equal(reject.status, 200, reject.text);
  const again = await admin.api('admin_reject_registration', {
    method: 'POST', csrf: adminCsrf, json: { id: req.id }
  });
  assert.equal(again.status, 404, again.text);
  const login = await new Client('es').login('bruno@example.com', 'PasswordSegura1');
  assert.equal(login.status, 401, login.text);
});

await test('Alta: rate limit compartido devuelve 429 al superar intentos', async () => {
  clearLoginThrottle();
  const pub = new Client('es');
  const csrf = await pub.csrfFrom('/register.php');
  for (let i = 0; i < 5; i++) {
    const res = await pub.api('register', {
      method: 'POST',
      form: { csrf_token: csrf, name: 'Spam ' + i, email: `spam${i}@example.com`, password: 'PasswordSegura1', password_confirm: 'PasswordSegura1' }
    });
    assert.equal(res.status, 201, `intento ${i + 1}: ${res.text}`);
  }
  const blocked = await pub.api('register', {
    method: 'POST',
    form: { csrf_token: csrf, name: 'Spam final', email: 'spam6@example.com', password: 'PasswordSegura1', password_confirm: 'PasswordSegura1' }
  });
  assert.equal(blocked.status, 429, blocked.text);
  const rows = dbQuery('SELECT COALESCE(MAX(attempts), 0) AS n FROM rate_limits;');
  assert.match(rows, /\n5\n/, 'contador compartido en BD: ' + rows);
  clearLoginThrottle();
});

await test('Recuperacion: solicitud generica exista o no el correo, con rate limit', async () => {
  clearLoginThrottle();
  const pub = new Client('es');
  const csrf = await pub.csrfFrom('/forgot.php');
  const known = await pub.api('password_reset_request', {
    method: 'POST', form: { csrf_token: csrf, email: 'juan.perez@alumno.com' }
  });
  assert.equal(known.status, 200, known.text);
  const unknown = await pub.api('password_reset_request', {
    method: 'POST', form: { csrf_token: csrf, email: 'nadie@example.com' }
  });
  assert.equal(unknown.status, 200, unknown.text);
  assert.equal(known.data.message, unknown.data.message, 'mensaje generico');
  const row = dbQuery("SELECT COUNT(*) AS n FROM password_resets;");
  assert.match(row, /\b1\b/, 'solo se emite enlace para usuario real');

  for (let i = 0; i < 4; i++) {
    const res = await pub.api('password_reset_request', {
      method: 'POST', form: { csrf_token: csrf, email: 'juan.perez@alumno.com' }
    });
    assert.equal(res.status, 200, `intento ${i + 2}: ${res.text}`);
  }
  const blocked = await pub.api('password_reset_request', {
    method: 'POST', form: { csrf_token: csrf, email: 'juan.perez@alumno.com' }
  });
  assert.equal(blocked.status, 429, blocked.text);
  clearLoginThrottle();
});

await test('Recuperacion: enlace manual del superadmin, un solo uso y cierre de sesiones', async () => {
  const before = new Client('es');
  const beforeCsrf = await before.loggedIn('juan.dev@empresa.com', 'devJuanPass');
  const boot = await admin.api('bootstrap');
  const dev = boot.data.data.admin.users.find(u => u.email === 'juan.dev@empresa.com');
  assert.ok(dev);
  const linkRes = await admin.api('admin_create_password_reset', {
    method: 'POST', csrf: adminCsrf, json: { id: dev.id }
  });
  assert.equal(linkRes.status, 200, linkRes.text);
  assert.match(linkRes.data.link, /\/reset\.php\?token=[0-9a-f]{64}$/);
  const token = linkRes.data.link.split('token=')[1];
  assert.equal(linkRes.data.email, 'juan.dev@empresa.com');

  const pub = new Client('es');
  await pub.req('/reset.php?token=' + token);
  const csrf = await pub.csrfFrom('/reset.php?token=' + token);

  const short = await pub.api('password_reset_complete', {
    method: 'POST', form: { csrf_token: csrf, token, new_password: 'corta', new_password_confirm: 'corta' }
  });
  assert.equal(short.status, 422, short.text);

  const mismatch = await pub.api('password_reset_complete', {
    method: 'POST', form: { csrf_token: csrf, token, new_password: 'NuevaPassword1', new_password_confirm: 'NuevaPassword2' }
  });
  assert.equal(mismatch.status, 422, mismatch.text);

  const done = await pub.api('password_reset_complete', {
    method: 'POST', form: { csrf_token: csrf, token, new_password: 'NuevaPassword1', new_password_confirm: 'NuevaPassword1' }
  });
  assert.equal(done.status, 200, done.text);

  const oldSession = await before.api('bootstrap');
  assert.equal(oldSession.status, 401, 'sesion anterior invalidada: ' + oldSession.text);

  const oldPass = await new Client('es').login('juan.dev@empresa.com', 'devJuanPass');
  assert.equal(oldPass.status, 401, 'contrasena antigua rechazada');

  const newPass = await new Client('es').login('juan.dev@empresa.com', 'NuevaPassword1');
  assert.equal(newPass.status, 200, newPass.text);

  const reuse = await pub.api('password_reset_complete', {
    method: 'POST', form: { csrf_token: csrf, token, new_password: 'OtraPassword1', new_password_confirm: 'OtraPassword1' }
  });
  assert.equal(reuse.status, 400, 'token reutilizado: ' + reuse.text);
  assert.ok(beforeCsrf);
});

await test('Recuperacion: token invalido y token caducado se rechazan', async () => {
  clearLoginThrottle();
  const pub = new Client('es');
  const csrf = await pub.csrfFrom('/forgot.php');
  const invalid = await pub.api('password_reset_complete', {
    method: 'POST', form: { csrf_token: csrf, token: 'a'.repeat(64), new_password: 'NuevaPassword1', new_password_confirm: 'NuevaPassword1' }
  });
  assert.equal(invalid.status, 400, invalid.text);

  const boot = await admin.api('bootstrap');
  const u = boot.data.data.admin.users.find(x => x.email === 'ana@example.com');
  const linkRes = await admin.api('admin_create_password_reset', {
    method: 'POST', csrf: adminCsrf, json: { id: u.id }
  });
  const token = linkRes.data.link.split('token=')[1];
  dbQuery(`UPDATE password_resets SET expires_at = '2020-01-01 00:00:00' WHERE used_at IS NULL ORDER BY id DESC LIMIT 1;`);
  const expired = await pub.api('password_reset_complete', {
    method: 'POST', form: { csrf_token: csrf, token, new_password: 'NuevaPassword1', new_password_confirm: 'NuevaPassword1' }
  });
  assert.equal(expired.status, 400, expired.text);
  assert.match(expired.data.message, /caduc|v[aá]lid/i);
});

clearLoginThrottle();
finish();
