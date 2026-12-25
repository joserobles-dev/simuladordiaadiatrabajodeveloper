import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { BASE, APP, CHROME, ORIGIN, repoRoot } from './config.mjs';
import { readBackup } from './docker.mjs';
const PORT = 9231;
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'sim-reset-chrome-'));

const chrome = spawn(CHROME, [
  '--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--disable-extensions',
  '--disable-background-networking', '--disable-sync', '--mute-audio', '--window-size=1280,900',
  'about:blank'
], { stdio: 'ignore' });

const sleep = ms => new Promise(r => setTimeout(r, ms));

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
const consoleErrors = [];
const exceptions = [];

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
      exceptions.push(msg.params.exceptionDetails.text + ' ' + (msg.params.exceptionDetails.exception?.description || ''));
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
}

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
    throw new Error('Evaluate error: ' + (res.exceptionDetails.exception?.description || res.exceptionDetails.text));
  }
  return res.result.value;
}

async function waitFor(expression, label, timeout = 12000) {
  const start = Date.now();
  let last;
  while (Date.now() - start < timeout) {
    try { last = await evaluate(expression); if (last) return last; } catch (e) { last = e.message; }
    await sleep(100);
  }
  throw new Error(`Timeout esperando ${label}: ${JSON.stringify(last)}`);
}

async function navigate(url) {
  await send('Page.navigate', { url });
  await waitFor(`document.readyState === 'complete'`, 'load ' + url);
}

async function setViewport(width, height) {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 600 });
}

async function pressKey(key, code, vk) {
  const text = key === 'Enter' ? '\r' : undefined;
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, text, unmodifiedText: text });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
}

async function hookErrors() {
  return evaluate(`(() => {
    window.__errs = [];
    window.addEventListener('error', e => window.__errs.push(String(e.message)));
    window.addEventListener('unhandledrejection', e => window.__errs.push('rejection: ' + String(e.reason)));
    window.__csp = [];
    document.addEventListener('securitypolicyviolation', e => window.__csp.push(e.violatedDirective + ' ' + e.blockedURI));
    return true;
  })()`);
}

let passed = 0;
const failures = [];
async function test(name, fn) {
  try { await fn(); passed++; console.log('PASS', name); }
  catch (error) { failures.push({ name, error }); console.log('FAIL', name, '-', error.message); }
}

async function login(email, password) {
  await evaluate(`(() => { const input = document.getElementById('email'); input.focus(); return true; })()`);
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65, nativeVirtualKeyCode: 65, text: 'a', unmodifiedText: 'a' });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65, nativeVirtualKeyCode: 65 });
  await sleep(80);
  await evaluate(`(() => {
    document.getElementById('email').value = ${JSON.stringify(email)};
    document.getElementById('password').value = ${JSON.stringify(password)};
    document.getElementById('loginSubmit').click();
    return true;
  })()`);
  await waitFor(`location.pathname.endsWith('/index.php')`, 'redireccion al panel');
  await waitFor(`!!document.querySelector('#resumenContent .card-grid')`, 'datos del panel');
}

async function dialogSnapshot() {
  return evaluate(`(() => {
    const dialog = document.getElementById('resetDialog');
    const panel = document.getElementById('resetDialogPanel');
    const title = document.getElementById('resetDialogTitle');
    const confirm = document.getElementById('resetConfirmButton');
    const check = document.getElementById('resetConfirmCheck');
    const main = document.querySelector('.app-main');
    return {
      hidden: dialog ? dialog.hidden : null,
      role: panel ? panel.getAttribute('role') : null,
      modal: panel ? panel.getAttribute('aria-modal') : null,
      labelledby: panel ? panel.getAttribute('aria-labelledby') : null,
      describedby: panel ? panel.getAttribute('aria-describedby') : null,
      title: title ? title.textContent : '',
      body: document.getElementById('resetDialogBody') ? document.getElementById('resetDialogBody').textContent : '',
      points: [...document.querySelectorAll('.reset-points li')].map(li => li.textContent),
      checkLabel: document.querySelector('.reset-check span') ? document.querySelector('.reset-check span').textContent : '',
      checkChecked: check ? check.checked : null,
      confirmDisabled: confirm ? confirm.disabled : null,
      confirmText: confirm ? confirm.textContent : '',
      activeId: document.activeElement && document.activeElement.id || '',
      mainInert: main ? main.hasAttribute('inert') : null,
      mainAriaHidden: main ? main.getAttribute('aria-hidden') : null,
      bodyLocked: document.body.classList.contains('modal-open'),
      errorHidden: document.getElementById('resetError').hidden,
      errorText: document.getElementById('resetError').textContent,
      guideHidden: document.getElementById('guideCard').hidden
    };
  })()`);
}

let oldCsrf = '';
let newCsrf = '';
let backupName = '';

try {
  await connect();
  await send('Network.setCookie', { name: 'simulador_lang', value: 'es', url: ORIGIN + '/', path: '/' });

  await test('Alumno: no ve el boton ni el dialogo de reset; sin errores', async () => {
    await navigate(APP + '/login.php?rol=alumno');
    await hookErrors();
    await login('juan.perez@alumno.com', 'juan123');
    await waitFor(`document.getElementById('guideCard') && document.getElementById('guideCard').hidden === false`, 'guia alumno');
    assert.equal(await evaluate(`document.getElementById('resetDatabaseButton') === null`), true);
    assert.equal(await evaluate(`document.getElementById('resetDialog') === null`), true);
    await evaluate(`document.getElementById('guideClose').click()`);
    await waitFor(`document.getElementById('guideCard').hidden === true`, 'cerrar guia');
  });

  await test('Docente: boton visible, dialogo modal accesible y foco inicial en el titulo', async () => {
    await send('Network.clearBrowserCookies');
    await send('Network.setCookie', { name: 'simulador_lang', value: 'es', url: ORIGIN + '/', path: '/' });
    await navigate(APP + '/login.php?rol=docente');
    await hookErrors();
    await login('admin@alumno.com', 'admin123');
    await waitFor(`document.getElementById('resetDatabaseButton') && !document.getElementById('resetDatabaseButton').hidden`, 'boton reset visible');
    const btn = await evaluate(`(() => {
      const b = document.getElementById('resetDatabaseButton');
      const s = getComputedStyle(b);
      return { text: b.textContent, controls: b.getAttribute('aria-controls'), hasPopup: b.getAttribute('aria-haspopup'), display: s.display, visibility: s.visibility, width: b.getBoundingClientRect().width, height: b.getBoundingClientRect().height };
    })()`);
    assert.equal(btn.text, 'Reiniciar la base de datos');
    assert.equal(btn.controls, 'resetDialog');
    assert.equal(btn.hasPopup, 'dialog');
    assert.notEqual(btn.display, 'none');
    assert.equal(btn.visibility, 'visible');
    assert.ok(btn.width > 40 && btn.height >= 44, 'boton visible y tactil: ' + JSON.stringify(btn));
    oldCsrf = await evaluate(`document.querySelector('meta[name="csrf-token"]').content`);

    await evaluate(`document.getElementById('resetDatabaseButton').click()`);
    await waitFor(`document.getElementById('resetDialog').hidden === false`, 'dialogo abierto');
    const snap = await dialogSnapshot();
    assert.equal(snap.role, 'dialog');
    assert.equal(snap.modal, 'true');
    assert.equal(snap.labelledby, 'resetDialogTitle');
    assert.equal(snap.describedby, 'resetDialogBody');
    assert.match(snap.title, /Reiniciar la base de datos\?/);
    assert.match(snap.body, /irreversible/);
    assert.equal(snap.points.length, 4);
    assert.match(snap.points[0], /copia de seguridad completa/);
    assert.match(snap.points[1], /Se borran todos los datos actuales/);
    assert.match(snap.points[2], /estado inicial configurado/);
    assert.match(snap.points[3], /sesiones abiertas del resto de usuarios/);
    assert.match(snap.checkLabel, /confirmo que quiero reiniciar/);
    assert.equal(snap.checkChecked, false);
    assert.equal(snap.confirmDisabled, true);
    assert.equal(snap.confirmText, 'Reiniciar y crear la copia');
    assert.equal(snap.activeId, 'resetDialogTitle');
    assert.equal(snap.mainInert, true);
    assert.equal(snap.mainAriaHidden, 'true');
    assert.equal(snap.bodyLocked, true);
    assert.equal(snap.guideHidden, true, 'la guia se cierra al abrir el dialogo');
  });

  await test('Escape cierra el dialogo y devuelve el foco al boton; libera inert', async () => {
    await pressKey('Escape', 'Escape', 27);
    await waitFor(`document.getElementById('resetDialog').hidden === true`, 'dialogo cerrado con Escape');
    const state = await evaluate(`({
      activeId: document.activeElement && document.activeElement.id || '',
      mainInert: document.querySelector('.app-main').hasAttribute('inert'),
      mainAriaHidden: document.querySelector('.app-main').getAttribute('aria-hidden'),
      bodyLocked: document.body.classList.contains('modal-open')
    })`);
    assert.equal(state.activeId, 'resetDatabaseButton');
    assert.equal(state.mainInert, false);
    assert.equal(state.mainAriaHidden, null);
    assert.equal(state.bodyLocked, false);
  });

  await test('Sin marcar la casilla no envia; al marcarla se habilita; Tab queda atrapado', async () => {
    await evaluate(`document.getElementById('resetDatabaseButton').click()`);
    await waitFor(`document.getElementById('resetDialog').hidden === false`, 'dialogo reabierto');
    // Intento de envio sin confirmar: el formulario muestra aviso y no llama a la API
    await evaluate(`document.getElementById('resetForm').requestSubmit()`);
    await waitFor(`document.getElementById('resetError').hidden === false`, 'error de confirmacion');
    const err = await evaluate(`({ text: document.getElementById('resetError').textContent, activeId: document.activeElement && document.activeElement.id, open: !document.getElementById('resetDialog').hidden })`);
    assert.match(err.text, /Marca la casilla de confirmaci\u00f3n para continuar/);
    assert.equal(err.activeId, 'resetConfirmCheck');
    assert.equal(err.open, true);

    await evaluate(`document.getElementById('resetConfirmCheck').click()`);
    const afterCheck = await evaluate(`({ checked: document.getElementById('resetConfirmCheck').checked, disabled: document.getElementById('resetConfirmButton').disabled, errorHidden: document.getElementById('resetError').hidden })`);
    assert.equal(afterCheck.checked, true);
    assert.equal(afterCheck.disabled, false);
    assert.equal(afterCheck.errorHidden, true);

    // Foco en el ultimo control y Tab: debe envolver dentro del panel
    await evaluate(`document.getElementById('resetConfirmButton').focus()`);
    await pressKey('Tab', 'Tab', 9);
    const focusInside = await evaluate(`(() => { const panel = document.getElementById('resetDialogPanel'); const a = document.activeElement; return { inside: panel.contains(a), id: a && a.id }; })()`);
    assert.equal(focusInside.inside, true, 'foco atrapado en el panel: ' + JSON.stringify(focusInside));
    assert.equal(focusInside.activeId === 'resetDialogClose' || focusInside.id === 'resetDialogClose' || focusInside.id !== '', true);
  });

  await test('Reset real desde la UI: backup, BD restaurada, CSRF rotado y aviso de exito', async () => {
    // Crear un ticket marcador con el CSRF actual
    const marker = await evaluate(`fetch('api.php?action=create_ticket', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': document.querySelector('meta[name="csrf-token"]').content },
      body: JSON.stringify({ title: 'MARCADOR-BROWSER-RESET', story_points: 1, status: 'todo' })
    }).then(r => r.json().then(d => ({ status: r.status, data: d })))`);
    assert.equal(marker.status, 201, JSON.stringify(marker));
    await evaluate(`document.getElementById('refreshBoard').click()`);
    await waitFor(`document.getElementById('kanbanBoard').textContent.includes('MARCADOR-BROWSER-RESET')`, 'marcador renderizado');

    await evaluate(`document.getElementById('resetConfirmButton').click()`);
    await waitFor(`document.getElementById('resetDialog').hidden === true`, 'dialogo cerrado tras exito', 15000);
    await waitFor(`document.getElementById('appStatus') && !document.getElementById('appStatus').hidden && /Base de datos reiniciada/.test(document.getElementById('appStatus').textContent)`, 'estado de exito', 15000);
    const state = await evaluate(`({
      status: document.getElementById('appStatus').textContent,
      alertHidden: document.getElementById('appAlert').hidden,
      activeId: document.activeElement && document.activeElement.id || '',
      csrf: document.querySelector('meta[name="csrf-token"]').content,
      board: document.getElementById('kanbanBoard').textContent,
      mainInert: document.querySelector('.app-main').hasAttribute('inert'),
      bodyLocked: document.body.classList.contains('modal-open'),
      checkChecked: document.getElementById('resetConfirmCheck').checked
    })`);
    const match = state.status.match(/db-backup-\d{8}-\d{6}-[0-9a-f]{8}\.sql/);
    assert.ok(match, 'nombre de backup en el estado: ' + state.status);
    backupName = match[0];
    assert.equal(state.alertHidden, true, 'sin alerta de error');
    assert.equal(state.activeId, 'resetDatabaseButton');
    assert.equal(state.mainInert, false);
    assert.equal(state.bodyLocked, false);
    assert.equal(state.checkChecked, false);
    assert.match(state.csrf, /^[0-9a-f]{64}$/);
    assert.notEqual(state.csrf, oldCsrf, 'CSRF rotado tras reset');
    newCsrf = state.csrf;
    assert.ok(!state.board.includes('MARCADOR-BROWSER-RESET'), 'marcador eliminado del tablero');
    assert.ok(state.board.includes('T-204'), 'seed restaurado en el tablero');
    const count = await evaluate(`document.querySelectorAll('#kanbanBoard .ticket-card').length`);
    assert.equal(count, 4, '4 tickets seed');

    const sql = readBackup(backupName);
    assert.ok(sql.includes('MARCADOR-BROWSER-RESET'), 'backup contiene el marcador previo');
    assert.ok(sql.includes('admin@alumno.com'), 'backup contiene docente');

    // El CSRF antiguo ya no sirve desde la pagina
    const oldTry = await evaluate(`fetch('api.php?action=set_assistant', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': ${JSON.stringify(oldCsrf)} },
      body: JSON.stringify({ enabled: false })
    }).then(r => ({ status: r.status }))`);
    assert.equal(oldTry.status, 403, 'token anterior rechazado');
    const newTry = await evaluate(`fetch('api.php?action=set_assistant', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': ${JSON.stringify(newCsrf)} },
      body: JSON.stringify({ enabled: true })
    }).then(r => ({ status: r.status }))`);
    assert.equal(newTry.status, 200, 'token nuevo aceptado');
  });

  await test('Reflow 320 px del dialogo sin desbordamiento horizontal', async () => {
    await setViewport(320, 640);
    await evaluate(`document.getElementById('resetDatabaseButton').click()`);
    await waitFor(`document.getElementById('resetDialog').hidden === false`, 'dialogo abierto a 320');
    const metrics = await evaluate(`(() => {
      const panel = document.getElementById('resetDialogPanel');
      const r = panel.getBoundingClientRect();
      const controls = [...panel.querySelectorAll('button, input')].filter(n => !n.hidden).map(n => { const b = n.getBoundingClientRect(); return { id: n.id, left: b.left, right: b.right, width: b.width, disabled: n.disabled }; });
      return {
        docScroll: document.documentElement.scrollWidth,
        bodyScroll: document.body.scrollWidth,
        panelScroll: panel.scrollWidth,
        panelClient: panel.clientWidth,
        rect: { left: r.left, right: r.right, top: r.top, bottom: r.bottom },
        controls,
        titleScroll: document.getElementById('resetDialogTitle').scrollWidth,
        titleClient: document.getElementById('resetDialogTitle').clientWidth
      };
    })()`);
    assert.ok(metrics.docScroll <= 320, 'doc scroll ' + metrics.docScroll);
    assert.ok(metrics.bodyScroll <= 320, 'body scroll ' + metrics.bodyScroll);
    assert.ok(metrics.panelScroll <= metrics.panelClient + 1, 'panel sin scroll horizontal: ' + JSON.stringify(metrics));
    assert.ok(metrics.rect.left >= 0 && metrics.rect.right <= 320, 'panel dentro de 320: ' + JSON.stringify(metrics.rect));
    assert.ok(metrics.rect.top >= 0 && metrics.rect.bottom <= 640, 'panel dentro de 640: ' + JSON.stringify(metrics.rect));
    assert.ok(metrics.controls.every(c => c.left >= 0 && c.right <= 320), 'controles dentro de 320: ' + JSON.stringify(metrics.controls));
    assert.ok(metrics.titleScroll <= metrics.titleClient + 1, 'titulo sin recorte horizontal');
    await evaluate(`document.getElementById('resetCancel').click()`);
    await waitFor(`document.getElementById('resetDialog').hidden === true`, 'cerrar en movil');
    assert.equal(await evaluate(`document.activeElement && document.activeElement.id`), 'resetDatabaseButton');
    await setViewport(1280, 900);
  });

  await test('Idioma ingles: boton y dialogo traducidos', async () => {
    await navigate(APP + '/index.php?lang=en');
    await hookErrors();
    await waitFor(`!!document.getElementById('resetDatabaseButton')`, 'boton en ingles');
    assert.equal(await evaluate(`document.documentElement.lang`), 'en-GB');
    assert.equal(await evaluate(`document.getElementById('resetDatabaseButton').textContent`), 'Reset database');
    await evaluate(`document.getElementById('resetDatabaseButton').click()`);
    await waitFor(`document.getElementById('resetDialog').hidden === false`, 'dialogo en ingles');
    const snap = await dialogSnapshot();
    assert.equal(snap.title, 'Reset the database?');
    assert.match(snap.body, /cannot be undone/);
    assert.equal(snap.confirmText, 'Reset and create backup');
    assert.equal(snap.checkLabel, 'I have read the notice and confirm that I want to reset the database.');
    await pressKey('Escape', 'Escape', 27);
    await waitFor(`document.getElementById('resetDialog').hidden === true`, 'cerrar ingles');
  });

  await test('Sin errores JS, CSP ni peticiones fallidas durante todo el recorrido', async () => {
    const errs = await evaluate(`window.__errs || []`);
    assert.deepEqual(errs, []);
    const csp = await evaluate(`window.__csp || []`);
    assert.deepEqual(csp, []);
    assert.deepEqual(exceptions, []);
    const relevant = consoleErrors.filter(e => !/favicon/i.test(e) && !/403 \(Forbidden\).*action=set_assistant/.test(e));
    assert.deepEqual(relevant, []);
  });
} finally {
  try { ws && ws.close(); } catch {}
  try { chrome.kill(); } catch {}
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch {}
}

console.log(`\nRESULT: ${passed} passed, ${failures.length} failed`);
for (const f of failures) console.log(f.name, '\n', f.error.stack || f.error);
console.log('BACKUP=' + backupName);
process.exitCode = failures.length ? 1 : 0;
