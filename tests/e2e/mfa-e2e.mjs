import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { repoRoot } from './config.mjs';
import { resetToSeed } from './fresh-seed.mjs';
import { dbQuery } from './docker.mjs';
import { Client, createChecks, totp } from './scope-helpers.mjs';

const { test, finish } = createChecks();
const CONTAINER_REPO = '/var/www/html/simuladordiaadiatrabajodeveloper';

/** Deja todas las cuentas sin MFA para que resetToSeed pueda iniciar sesion como superadmin. */
function clearAllMfa() {
  dbQuery(
    'UPDATE users SET totp_enabled = 0, totp_secret = NULL, totp_pending_secret = NULL, '
    + 'totp_last_step = NULL, totp_confirmed_at = NULL; DELETE FROM user_recovery_codes;'
  );
}

function phpFlagCheck(flag) {
  const code = [
    "require 'app/src/bootstrap.php';",
    "require 'app/src/admin.php';",
    "$u = ['id'=>1,'name'=>'Admin','email'=>'a@b.c','sprint_role'=>'teacher','is_superadmin'=>1,'totp_enabled'=>0];",
    '$n = normalize_user($u);',
    "echo json_encode(['setup_required'=>!empty($n['mfa_setup_required']),'required'=>$n['mfa_required']]);",
    "try { require_superadmin($n); echo ':allowed'; } catch (AppException $e) { echo ':blocked:' . $e->status; }"
  ].join(' ');
  const res = spawnSync(
    'docker',
    ['compose', 'exec', '-T', '-e', `REQUIRE_SUPERADMIN_MFA=${flag}`, '-w', CONTAINER_REPO, 'web', 'php', '-r', code],
    { cwd: repoRoot, encoding: 'utf8' }
  );
  assert.equal(res.status, 0, `php CLI flag ${flag}: ${res.stderr || res.stdout}`);
  return res.stdout.trim();
}

clearAllMfa();
await resetToSeed();

const juan = new Client('es');
let juanCsrf = await juan.loggedIn('juan.perez@alumno.com', 'juan123');
let secret = '';
let recoveryCodes = [];

await test('MFA: usuario sin TOTP entra directamente y ve su estado desactivado', async () => {
  const boot = await juan.api('bootstrap');
  assert.equal(boot.status, 200, boot.text);
  assert.equal(boot.data.data.user.totp_enabled, 0);
  assert.equal(boot.data.data.user.mfa_required, false);
  assert.equal(boot.data.data.user.mfa_setup_required, false);
});

await test('MFA: alta de TOTP con secreto, URI otpauth y codigo de confirmacion', async () => {
  const start = await juan.api('mfa_setup_start', { method: 'POST', csrf: juanCsrf, json: {} });
  assert.equal(start.status, 200, start.text);
  secret = start.data.setup.secret;
  assert.match(secret, /^[A-Z2-7]{32}$/);
  assert.match(start.data.setup.otpauth_uri, /^otpauth:\/\/totp\//);
  assert.ok(start.data.setup.otpauth_uri.includes(encodeURIComponent('juan.perez@alumno.com')));

  const before = await juan.api('bootstrap');
  assert.equal(before.data.data.user.totp_enabled, 0, 'aun no esta confirmado');

  const bad = await juan.api('mfa_setup_confirm', { method: 'POST', csrf: juanCsrf, json: { code: '12' } });
  assert.equal(bad.status, 422, bad.text);

  const confirm = await juan.api('mfa_setup_confirm', {
    method: 'POST', csrf: juanCsrf, json: { code: totp(secret) }
  });
  assert.equal(confirm.status, 200, confirm.text);
  recoveryCodes = confirm.data.recovery_codes;
  assert.ok(Array.isArray(recoveryCodes) && recoveryCodes.length === 10, '10 codigos de recuperacion');
  for (const code of recoveryCodes) assert.match(code, /^[A-Z2-9]{5}-[A-Z2-9]{5}$/);

  const after = await juan.api('bootstrap');
  assert.equal(after.data.data.user.totp_enabled, 1);
  assert.equal(after.data.data.user.mfa_required, true);
  assert.equal(after.data.data.user.mfa_setup_required, false);
});

await test('MFA: segundo intento de alta devuelve 409', async () => {
  const again = await juan.api('mfa_setup_start', { method: 'POST', csrf: juanCsrf, json: {} });
  assert.equal(again.status, 409, again.text);
});

await test('MFA: login en dos pasos; sin codigo no hay sesion y codigo incorrecto falla', async () => {
  const c2 = new Client('es');
  const login = await c2.login('juan.perez@alumno.com', 'juan123');
  assert.equal(login.status, 200, login.text);
  assert.equal(login.data.mfa_required, true);
  const pendingCsrf = await c2.csrfFrom('/login.php?rol=alumno');

  const noSession = await c2.api('bootstrap');
  assert.equal(noSession.status, 401, 'sin segundo paso no hay sesion');

  const wrong = await c2.api('login_mfa', {
    method: 'POST', form: { csrf_token: pendingCsrf, code: '123' }
  });
  assert.equal(wrong.status, 401, wrong.text);
  assert.match(wrong.data.message, /c[oó]digo/i);

  const goodCode = totp(secret, { stepOffset: 1 });
  const good = await c2.api('login_mfa', {
    method: 'POST', form: { csrf_token: pendingCsrf, code: goodCode }
  });
  assert.equal(good.status, 200, good.text);
  assert.equal(good.data.recovery_used, false);
  const boot = await c2.api('bootstrap');
  assert.equal(boot.status, 200, boot.text);
  assert.equal(boot.data.data.user.email, 'juan.perez@alumno.com');
});

await test('MFA: un codigo TOTP ya usado no se acepta dos veces', async () => {
  const usedCode = totp(secret, { stepOffset: 1 });
  const c3 = new Client('es');
  const login = await c3.login('juan.perez@alumno.com', 'juan123');
  assert.equal(login.status, 200);
  assert.equal(login.data.mfa_required, true);
  const csrf = await c3.csrfFrom('/login.php?rol=alumno');
  // Avanza hasta estar seguro de que el codigo actual sea distinto del ya consumido.
  const res = await c3.api('login_mfa', { method: 'POST', form: { csrf_token: csrf, code: usedCode } });
  // Si el reloj ya cambio de ventana, el codigo antiguo queda fuera de ventana y tambien falla.
  assert.equal(res.status, 401, 'codigo reutilizado: ' + res.text);
});

await test('MFA: codigos de recuperacion de un solo uso', async () => {
  const c4 = new Client('es');
  const login = await c4.login('juan.perez@alumno.com', 'juan123');
  assert.equal(login.data.mfa_required, true);
  const csrf = await c4.csrfFrom('/login.php?rol=alumno');

  const first = await c4.api('login_mfa', {
    method: 'POST', form: { csrf_token: csrf, code: recoveryCodes[0] }
  });
  assert.equal(first.status, 200, first.text);
  assert.equal(first.data.recovery_used, true);
  assert.equal((await c4.api('bootstrap')).status, 200);

  const c5 = new Client('es');
  await c5.login('juan.perez@alumno.com', 'juan123');
  const csrf5 = await c5.csrfFrom('/login.php?rol=alumno');
  const reused = await c5.api('login_mfa', {
    method: 'POST', form: { csrf_token: csrf5, code: recoveryCodes[0] }
  });
  assert.equal(reused.status, 401, 'codigo de recuperacion reutilizado: ' + reused.text);

  const second = await c5.api('login_mfa', {
    method: 'POST', form: { csrf_token: csrf5, code: recoveryCodes[1] }
  });
  assert.equal(second.status, 200, second.text);
  assert.equal(second.data.recovery_used, true);
});

await test('MFA: desactivar exige contrasena y codigo; despues el login vuelve a ser directo', async () => {
  const c6 = new Client('es');
  await c6.loggedIn('juan.perez@alumno.com', 'juan123').catch(() => null);
  // La sesion de c6 requiere MFA; usamos otra sesion autenticada (login completo).
  const c7 = new Client('es');
  await c7.login('juan.perez@alumno.com', 'juan123');
  const csrfLogin = await c7.csrfFrom('/login.php?rol=alumno');
  const ok = await c7.api('login_mfa', {
    method: 'POST', form: { csrf_token: csrfLogin, code: recoveryCodes[2] }
  });
  assert.equal(ok.status, 200, ok.text);
  const csrf = await c7.dashboardCsrf();

  const wrongPass = await c7.api('mfa_disable', {
    method: 'POST', csrf, json: { password: 'incorrecta', code: recoveryCodes[3] }
  });
  assert.equal(wrongPass.status, 401, wrongPass.text);

  const disabled = await c7.api('mfa_disable', {
    method: 'POST', csrf, json: { password: 'juan123', code: recoveryCodes[3] }
  });
  assert.equal(disabled.status, 200, disabled.text);

  const boot = await c7.api('bootstrap');
  assert.equal(boot.data.data.user.totp_enabled, 0);
  assert.equal(boot.data.data.user.mfa_required, false);

  const c8 = new Client('es');
  const direct = await c8.login('juan.perez@alumno.com', 'juan123');
  assert.equal(direct.status, 200, direct.text);
  assert.ok(!direct.data.mfa_required, 'login directo tras desactivar');
});

await test('MFA: el superadministrador no puede desactivar la verificacion en dos pasos', async () => {
  const admin = new Client('es');
  const csrf = await admin.loggedIn('admin@alumno.com', 'admin123');
  const start = await admin.api('mfa_setup_start', { method: 'POST', csrf, json: {} });
  assert.equal(start.status, 200, start.text);
  const adminSecret = start.data.setup.secret;
  const confirm = await admin.api('mfa_setup_confirm', {
    method: 'POST', csrf, json: { code: totp(adminSecret) }
  });
  assert.equal(confirm.status, 200, confirm.text);
  const codes = confirm.data.recovery_codes;

  const disable = await admin.api('mfa_disable', {
    method: 'POST', csrf, json: { password: 'admin123', code: codes[0] }
  });
  assert.equal(disable.status, 409, disable.text);
  assert.match(disable.data.message, /dos passos|obligatori/i);

  const boot = await admin.api('bootstrap');
  assert.equal(boot.data.data.user.totp_enabled, 1);
  clearAllMfa();
});

await test('MFA: REQUIRE_SUPERADMIN_MFA controla el bloqueo de administracion', async () => {
  const off = phpFlagCheck(0);
  assert.ok(off.includes('"setup_required":false'), off);
  assert.ok(off.endsWith(':allowed'), off);

  const on = phpFlagCheck(1);
  assert.ok(on.includes('"setup_required":true'), on);
  assert.ok(on.includes('"required":true'), on);
  assert.ok(on.endsWith(':blocked:403'), on);
});

void juanCsrf;
finish();
