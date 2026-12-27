import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { APP, CHROME, ORIGIN, repoRoot, sleep } from './config.mjs';
import { resetToSeed } from './fresh-seed.mjs';
import { clearLoginThrottle, dbQuery } from './docker.mjs';
import { Client, totp } from './scope-helpers.mjs';

const PORT = Number(process.env.SIM_SCOPE_PORT || 9246);
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'sim-scope-chrome-'));
const axeSource = fs.readFileSync(path.join(repoRoot, 'node_modules', 'axe-core', 'axe.min.js'), 'utf8');

const chrome = spawn(CHROME, [
  '--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--disable-extensions',
  '--disable-background-networking', '--disable-sync', '--mute-audio', '--window-size=1280,900',
  '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream',
  'about:blank'
], { stdio: 'ignore' });

function clearAllMfa() {
  dbQuery(
    'UPDATE users SET totp_enabled = 0, totp_secret = NULL, totp_pending_secret = NULL, '
    + 'totp_last_step = NULL, totp_confirmed_at = NULL; DELETE FROM user_recovery_codes;'
  );
}

async function getJson(url, opts) {
  for (let i = 0; i < 60; i++) {
    try { const r = await fetch(url, opts); if (r.ok) return await r.json(); } catch {}
    await sleep(250);
  }
  throw new Error('Chrome DevTools no respondio: ' + url);
}

let ws;
let nextId = 1;
const pending = new Map();
const exceptions = [];
const consoleErrors = [];

function send(method, params = {}) {
  const id = nextId++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
}

async function evaluate(expression) {
  const res = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
  if (res.exceptionDetails) {
    throw new Error('Evaluate: ' + (res.exceptionDetails.exception?.description || res.exceptionDetails.text));
  }
  return res.result.value;
}

async function waitFor(expression, label, timeout = 15000) {
  const start = Date.now();
  let last;
  while (Date.now() - start < timeout) {
    try {
      last = await evaluate(expression);
      if (last) return last;
    } catch (error) {
      last = error.message;
    }
    await sleep(100);
  }
  throw new Error(`Timeout esperando ${label}: ${JSON.stringify(last)}`);
}

async function navigate(url) {
  await send('Page.navigate', { url });
  await waitFor(`document.readyState === 'complete'`, 'load ' + url);
}

async function connect() {
  const targets = await getJson(`http://127.0.0.1:${PORT}/json/list`);
  const page = targets.find(t => t.type === 'page');
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  ws.onmessage = ev => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message)); else resolve(msg.result);
    } else if (msg.method === 'Runtime.exceptionThrown') {
      exceptions.push(msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text);
    } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
      consoleErrors.push(msg.params.args.map(a => a.value ?? a.description).join(' '));
    } else if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') {
      consoleErrors.push(msg.params.entry.text + ' ' + (msg.params.entry.url || ''));
    }
  };
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Network.enable');
  await send('Page.addScriptToEvaluateOnNewDocument', { source: axeSource });
}

async function audit(label) {
  await evaluate(`(async () => {
    const deadline = Date.now() + 2000;
    while (Date.now() < deadline) {
      const busy = document.getAnimations().some(a => {
        const timing = a.effect && a.effect.getComputedTiming ? a.effect.getComputedTiming() : null;
        return a.playState === 'running' && timing && timing.iterations !== Infinity;
      });
      if (!busy) return true;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    return true;
  })()`);
  const result = await evaluate(`(async () => {
    if (!window.axe) throw new Error('axe-core no cargado');
    const r = await window.axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }
    });
    return {
      passes: r.passes.length,
      incomplete: r.incomplete.length,
      violations: r.violations.map(v => ({
        id: v.id, impact: v.impact, help: v.help,
        nodes: v.nodes.slice(0, 4).map(n => ({ target: n.target, summary: n.failureSummary }))
      }))
    };
  })()`);
  assert.equal(result.violations.length, 0, `${label} (axe): ${JSON.stringify(result.violations, null, 2)}`);
  console.log(`PASS axe ${label} (${result.passes} reglas, ${result.incomplete} incompletas)`);
}

async function checkReflow320(label) {
  await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 720, deviceScaleFactor: 1, mobile: true });
  await sleep(100);
  const reflow = await evaluate(`({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth })`);
  await send('Emulation.clearDeviceMetricsOverride');
  assert.ok(reflow.sw <= 320 + 1, `reflow 320px en ${label}: ${JSON.stringify(reflow)}`);
}

let passed = 0;
const failures = [];
async function test(name, fn) {
  try { await fn(); passed++; console.log('PASS', name); }
  catch (error) { failures.push({ name, error }); console.log('FAIL', name, '-', error.message); }
}

try {
  clearLoginThrottle();
  clearAllMfa();
  await resetToSeed();

  await connect();
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await send('Network.setCookie', { name: 'simulador_lang', value: 'es', url: ORIGIN + '/', path: '/' });

  const registrationEmail = `navegador-${Date.now()}@alumno.com`;

  await test('Alta desde el navegador: formulario, envio y mensaje accesible', async () => {
    await navigate(APP + '/register.php');
    await waitFor(`!!document.getElementById('registerForm')`, 'formulario de alta');
    await audit('pagina de solicitud de alta');
    await checkReflow320('pagina de solicitud de alta');
    await evaluate(`(() => {
      document.getElementById('regName').value = 'Alumna Navegador';
      document.getElementById('regEmail').value = ${JSON.stringify(registrationEmail)};
      document.getElementById('regPassword').value = 'ClaveNavegador1';
      document.getElementById('regPasswordConfirm').value = 'ClaveNavegador1';
      document.getElementById('accountSubmit').click();
      return true;
    })()`);
    await waitFor(`!document.getElementById('accountStatus').hidden && !document.getElementById('registerForm').hidden === false`, 'mensaje de solicitud enviada');
    const info = await evaluate(`({ text: document.getElementById('accountStatus').textContent, formHidden: document.getElementById('registerForm').hidden, error: document.getElementById('accountError').hidden })`);
    assert.equal(info.formHidden, true, 'formulario oculto tras enviar');
    assert.equal(info.error, true, 'sin error');
    assert.match(info.text, /Solicitud enviada/i);
  });

  await test('Recuperacion desde el navegador: enlace manual y nueva contrasena', async () => {
    await navigate(APP + '/forgot.php');
    await waitFor(`!!document.getElementById('forgotForm')`, 'formulario recuperacion');
    await audit('pagina de recuperacion');
    await checkReflow320('pagina de recuperacion');
    await evaluate(`(() => {
      document.getElementById('forgotEmail').value = 'juan.perez@alumno.com';
      document.getElementById('accountSubmit').click();
      return true;
    })()`);
    await waitFor(`!document.getElementById('accountStatus').hidden`, 'mensaje generico de recuperacion');
    const forgotText = await evaluate(`document.getElementById('accountStatus').textContent`);
    assert.match(forgotText, /correo existe|enlace/i);

    const admin = new Client('es');
    const csrf = await admin.loggedIn('admin@alumno.com', 'admin123');
    const boot = await admin.api('bootstrap');
    const dev = boot.data.data.admin.users.find(u => u.email === 'juan.dev@empresa.com');
    assert.ok(dev, 'usuario dev en administracion');
    const link = await admin.api('admin_create_password_reset', { method: 'POST', csrf, json: { id: dev.id } });
    assert.equal(link.status, 200, link.text);
    const token = link.data.link.split('token=')[1];

    await navigate(APP + '/reset.php?token=' + token);
    await waitFor(`!!document.getElementById('resetForm')`, 'formulario nueva contrasena');
    await audit('pagina de nueva contrasena');
    await checkReflow320('pagina de nueva contrasena');
    await evaluate(`(() => {
      document.getElementById('resetPassword').value = 'NavegadorNueva1';
      document.getElementById('resetPasswordConfirm').value = 'NavegadorNueva1';
      document.getElementById('accountSubmit').click();
      return true;
    })()`);
    await waitFor(`!document.getElementById('accountStatus').hidden`, 'contrasena restablecida');
    const resetText = await evaluate(`document.getElementById('accountStatus').textContent`);
    assert.match(resetText, /Contraseña restablecida/i);
    const loginNew = await new Client('es').login('juan.dev@empresa.com', 'NavegadorNueva1');
    assert.equal(loginNew.status, 200, 'login con la nueva contrasena: ' + loginNew.text);

    await navigate(APP + '/reset.php?token=' + 'f'.repeat(64));
    await waitFor(`!!document.getElementById('accountError')`, 'aviso de token invalido');
    const invalid = await evaluate(`({ msg: document.getElementById('accountError').textContent, form: !!document.getElementById('resetForm') })`);
    assert.equal(invalid.form, false);
    assert.match(invalid.msg, /no es válido|ha caducado/i);
  });

  let recoveryCodes = [];
  await test('MFA en el navegador: alta TOTP, codigos de recuperacion y login en dos pasos', async () => {
    await navigate(APP + '/login.php?rol=alumno');
    await waitFor(`!!document.getElementById('loginForm')`, 'login');
    await evaluate(`(() => {
      document.getElementById('email').value = 'juan.perez@alumno.com';
      document.getElementById('password').value = 'juan123';
      document.getElementById('loginSubmit').click();
      return true;
    })()`);
    await waitFor(`location.pathname.endsWith('/index.php') && !!document.querySelector('#resumenContent .card-grid')`, 'panel de juan');
    await evaluate(`document.querySelector('.nav-link[data-view="equipo"]').click()`);
    await waitFor(`!document.getElementById('view-equipo').hidden && document.getElementById('mfaState').textContent.length > 0`, 'panel MFA');
    await evaluate(`document.getElementById('mfaStartButton').click()`);
    await waitFor(`!document.getElementById('mfaSetupArea').hidden`, 'alta MFA iniciada');
    const secret = await evaluate(`document.getElementById('mfaSecret').textContent.trim()`);
    assert.match(secret, /^[A-Z2-7]{32}$/);
    assert.match(await evaluate(`document.getElementById('mfaUri').textContent`), /^otpauth:\/\/totp\//);
    await audit('panel MFA en alta');

    await evaluate(`(() => {
      document.getElementById('mfaConfirmCode').value = ${JSON.stringify(totp(secret))};
      document.querySelector('#mfaConfirmForm button[type="submit"]').click();
      return true;
    })()`);
    await waitFor(`!document.getElementById('mfaRecoveryArea').hidden`, 'codigos de recuperacion visibles');
    recoveryCodes = await evaluate(`[...document.querySelectorAll('#mfaRecoveryCodes .recovery-code')].map(x => x.textContent.trim())`);
    assert.equal(recoveryCodes.length, 10, '10 codigos de recuperacion');
    for (const code of recoveryCodes) assert.match(code, /^[A-Z2-9]{5}-[A-Z2-9]{5}$/);
    await audit('panel MFA con codigos de recuperacion');
    await evaluate(`document.getElementById('mfaRecoveryDismiss').click()`);
    await waitFor(`document.getElementById('mfaRecoveryArea').hidden && !document.getElementById('mfaDisableArea').hidden`, 'panel MFA activo');

    await evaluate(`document.getElementById('logoutButton').click()`);
    await waitFor(`location.pathname.endsWith('/login.php')`, 'logout');
    await evaluate(`(() => {
      document.getElementById('email').value = 'juan.perez@alumno.com';
      document.getElementById('password').value = 'juan123';
      document.getElementById('loginSubmit').click();
      return true;
    })()`);
    await waitFor(`!document.getElementById('mfaFields').hidden`, 'segundo paso MFA');
    await audit('login en dos pasos');
    await evaluate(`(() => {
      document.getElementById('mfaCode').value = ${JSON.stringify(recoveryCodes[0])};
      document.getElementById('loginSubmit').click();
      return true;
    })()`);
    await waitFor(`location.pathname.endsWith('/index.php') && !!document.querySelector('#resumenContent .card-grid')`, 'panel tras MFA');
    await evaluate(`document.querySelector('.nav-link[data-view="equipo"]').click()`);
    await waitFor(`!document.getElementById('view-equipo').hidden && !document.getElementById('mfaDisableArea').hidden`, 'formulario desactivar MFA');
    assert.match(await evaluate(`document.getElementById('mfaState').textContent`), /activa/i);

    await evaluate(`(() => {
      document.getElementById('mfaDisablePassword').value = 'juan123';
      document.getElementById('mfaDisableCode').value = ${JSON.stringify(recoveryCodes[1])};
      document.querySelector('#mfaDisableForm button[type="submit"]').click();
      return true;
    })()`);
    await waitFor(`!document.getElementById('mfaStartArea').hidden && /desactivada/i.test(document.getElementById('mfaState').textContent)`, 'MFA desactivada');
  });

  await test('Videollamada en el navegador: sala, camara/micro y auditoria', async () => {
    await evaluate(`document.querySelector('.nav-link[data-view="llamada"]').click()`);
    await waitFor(`!document.getElementById('view-llamada').hidden`, 'vista videollamada');
    await audit('vista de videollamada');
    await evaluate(`document.getElementById('callJoinButton').click()`);
    await waitFor(`!document.getElementById('callLeaveButton').hidden`, 'entrada en la sala');
    await waitFor(`!!document.getElementById('callLocalVideo').srcObject`, 'video local con MediaStream');
    await waitFor(`document.getElementById('callStatus').textContent.trim().length > 0`, 'estado de llamada');
    const joined = await evaluate(`({
      status: document.getElementById('callStatus').textContent,
      errorHidden: document.getElementById('callError').hidden,
      noPeers: document.getElementById('callNoPeers').hidden
    })`);
    assert.match(joined.status, /Dentro de la sala|Participantes|Demanant/i);
    assert.equal(joined.errorHidden, true, 'sin error al entrar');
    await audit('videollamada activa');

    await evaluate(`document.getElementById('callMicButton').click()`);
    await waitFor(`/Micrófono silenciado/i.test(document.getElementById('callStatus').textContent)`, 'microfono silenciado');
    await evaluate(`document.getElementById('callMicButton').click()`);
    await waitFor(`/Micrófono activado/i.test(document.getElementById('callStatus').textContent)`, 'microfono activado');
    await evaluate(`document.getElementById('callCamButton').click()`);
    await waitFor(`/Cámara detenida/i.test(document.getElementById('callStatus').textContent)`, 'camara detenida');
    await evaluate(`document.getElementById('callCamButton').click()`);
    await waitFor(`/Cámara activada/i.test(document.getElementById('callStatus').textContent)`, 'camara activada');
    await checkReflow320('videollamada activa');

    await evaluate(`document.getElementById('callLeaveButton').click()`);
    await waitFor(`!document.getElementById('callJoinButton').hidden && /Has salido/i.test(document.getElementById('callStatus').textContent)`, 'salida de la llamada');
    assert.equal(await evaluate(`document.getElementById('callLeaveButton').hidden`), true);
    assert.equal(await evaluate(`!document.getElementById('callLocalVideo').srcObject`), true, 'camara liberada al salir');
  });

  await test('Administracion en el navegador: solicitud pendiente visible y axe/reflow', async () => {
    await evaluate(`document.getElementById('logoutButton').click()`);
    await waitFor(`location.pathname.endsWith('/login.php')`, 'logout juan');
    await evaluate(`(() => {
      document.getElementById('email').value = 'admin@alumno.com';
      document.getElementById('password').value = 'admin123';
      document.getElementById('loginSubmit').click();
      return true;
    })()`);
    await waitFor(`location.pathname.endsWith('/index.php') && !!document.querySelector('#resumenContent .card-grid')`, 'panel admin');
    await evaluate(`document.querySelector('.nav-link[data-view="admin"]').click()`);
    await waitFor(`!document.getElementById('view-admin').hidden && document.querySelectorAll('#adminRequests .admin-request-form').length >= 1`, 'solicitudes en administracion');
    const reqText = await evaluate(`document.getElementById('adminRequests').textContent`);
    assert.ok(reqText.includes(registrationEmail), 'solicitud del navegador visible');
    const mailStatus = await evaluate(`document.getElementById('adminMailStatus').textContent`);
    assert.match(mailStatus, /correo/i);
    await audit('administracion con solicitud pendiente');
    await checkReflow320('administracion con solicitud pendiente');
  });

  await test('Sin excepciones JS ni errores de consola en el recorrido de alcance', async () => {
    assert.deepEqual(exceptions, []);
    const relevant = consoleErrors.filter(x => !/favicon\.ico/.test(x));
    assert.deepEqual(relevant, []);
  });
} finally {
  try { ws && ws.close(); } catch {}
  try { chrome.kill(); } catch {}
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch {}
  try {
    clearAllMfa();
    await resetToSeed();
  } catch (error) {
    console.error('No se pudo restaurar el seed al final de browser-scope:', error.message);
  }
}

console.log(`\nSCOPE RESULT: ${passed} passed, ${failures.length} failed`);
for (const f of failures) console.log(f.name, '\n', f.error.stack || f.error);
process.exitCode = failures.length ? 1 : 0;
