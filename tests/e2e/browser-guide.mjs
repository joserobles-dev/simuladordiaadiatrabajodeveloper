import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { BASE, APP, CHROME, ORIGIN } from './config.mjs';
const PORT = 9225;
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'sim-guide-chrome-'));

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
  throw new Error('Chrome DevTools no respondió: ' + url);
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

async function waitFor(expression, label, timeout = 10000) {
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
  // Primer pulsació real perquè Chrome headless entregui les tecles CDP a la pestanya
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
  await waitFor(`location.pathname.endsWith('/index.php')`, 'redirección al panel');
  await waitFor(`!!document.querySelector('#resumenContent .card-grid')`, 'datos del panel');
}

async function guideSnapshot() {
  return evaluate(`(() => {
    const card = document.getElementById('guideCard');
    const active = document.querySelector('main .view:not([hidden])');
    return {
      open: !card.hidden,
      role: document.getElementById('guideRole').textContent,
      progress: document.getElementById('guideProgress').textContent,
      title: document.getElementById('guideTitle').textContent,
      body: document.getElementById('guideBody').textContent,
      analogy: document.getElementById('guideAnalogy').textContent,
      next: document.getElementById('guideNext').textContent,
      backHidden: document.getElementById('guideBack').hidden,
      pref: document.getElementById('guidePref').textContent,
      autoNoteHidden: document.getElementById('guideAutoNote').hidden,
      view: active ? active.getAttribute('data-view') : null,
      highlights: [...document.querySelectorAll('.guide-focus')].map(n => n.id),
      activeId: document.activeElement && document.activeElement.id || ''
    };
  })()`);
}

const STUDENT_STEPS = [
  { title: 'Bienvenida al simulador', view: null, target: null },
  { title: 'El cuaderno de bitácora', view: 'resumen', target: 'resumenContent' },
  { title: 'El tablero de tareas', view: 'tablero', target: 'kanbanBoard' },
  { title: 'La reunión de cinco minutos', view: 'standup', target: 'standupForm' },
  { title: 'Guardar y pedir revisión', view: 'commits', target: 'commitForm' },
  { title: 'El canal del equipo', view: 'chat', target: 'chatForm' },
  { title: 'Tu ritmo de trabajo', view: 'equipo', target: 'modeControls' },
  { title: 'Cerrar la jornada', view: 'cierre', target: 'closeDayButton' },
  { title: 'Ya conoces el recorrido', view: 'cierre', target: null }
];

const TEACHER_STEPS = [
  { title: 'Bienvenida, docente', view: null, target: null },
  { title: 'La vista general de la clase', view: 'resumen', target: 'resumenContent' },
  { title: 'El tablero compartido', view: 'tablero', target: 'kanbanBoard' },
  { title: 'El diario del alumnado', view: 'standup', target: 'standupList' },
  { title: 'Seguimiento de commits y revisiones', view: 'commits', target: 'commitList' },
  { title: 'Los canales de conversación', view: 'chat', target: 'chatMessages' },
  { title: 'Guiar o dejar libertad', view: 'equipo', target: 'teamList' },
  { title: 'Cerrar la jornada', view: 'cierre', target: 'closeDayButton' },
  { title: 'Guía a mano', view: 'cierre', target: null }
];

async function walkSteps(steps, total, doneLabel, finish) {
  for (let i = 2; i <= steps.length; i++) {
    const expected = steps[i - 1];
    await evaluate(`document.getElementById('guideNext').click()`);
    await waitFor(`document.getElementById('guideProgress').textContent.includes(${JSON.stringify(String(i) + ' de ' + total)})`, 'paso ' + i);
    const snap = await guideSnapshot();
    assert.equal(snap.open, true);
    assert.equal(snap.title, expected.title, 'título paso ' + i);
    assert.equal(snap.progress, `Paso ${i} de ${total}`);
    if (expected.view) assert.equal(snap.view, expected.view, 'vista paso ' + i);
    assert.deepEqual(snap.highlights, expected.target ? [expected.target] : [], 'resaltado paso ' + i);
    assert.equal(snap.backHidden, false, 'botón atrás visible paso ' + i);
    assert.equal(snap.next, i === steps.length ? doneLabel : 'Siguiente', 'botón siguiente paso ' + i);
    const targetOk = expected.target
      ? await evaluate(`(() => { const n = document.getElementById(${JSON.stringify(expected.target)}); return !!n && n.classList.contains('guide-focus') && !n.closest('[hidden]'); })()`)
      : true;
    assert.equal(targetOk, true, 'objetivo visible y resaltado en paso ' + i);
  }
  if (finish) {
    await evaluate(`document.getElementById('guideNext').click()`);
    await waitFor(`document.getElementById('guideCard').hidden === true`, 'cierre al terminar');
    await waitFor(`document.getElementById('trainingOffer').hidden === false`, 'oferta al terminar');
    const closed = await evaluate(`({ highlights: document.querySelectorAll('.guide-focus').length, activeId: document.activeElement && document.activeElement.id })`);
    assert.equal(closed.highlights, 0);
    assert.equal(closed.activeId, 'trainingOfferTitle');
    await evaluate(`document.getElementById('trainingOfferClose').click()`);
    await waitFor(`document.getElementById('trainingOffer').hidden === true`, 'cerrar oferta docente');
    assert.equal(await evaluate(`document.activeElement && document.activeElement.id`), 'guideButton');
  }
}

try {
  await connect();
  await send('Network.setCookie', { name: 'simulador_lang', value: 'es', url: ORIGIN + '/', path: '/' });

  await test('Alumno: la guía se abre sola en español, sin robar foco y con estructura accesible', async () => {
    await navigate(APP + '/login.php?rol=alumno');
    await hookErrors();
    await login('juan.perez@alumno.com', 'juan123');
    await waitFor(`document.getElementById('guideCard') && document.getElementById('guideCard').hidden === false`, 'guía automática visible');
    const snap = await guideSnapshot();
    assert.equal(snap.open, true);
    assert.equal(snap.role, 'Para el alumnado');
    assert.equal(snap.progress, 'Paso 1 de 9');
    assert.equal(snap.title, 'Bienvenida al simulador');
    assert.match(snap.body, /simulador de vuelo/);
    assert.match(snap.analogy, /ensayo general/);
    assert.equal(snap.next, 'Siguiente');
    assert.equal(snap.backHidden, true);
    assert.equal(snap.pref, 'No mostrarla más al entrar');
    assert.equal(snap.autoNoteHidden, true);
    assert.equal(snap.activeId, '', 'no debe robar el foco al abrirse sola');
    const dom = await evaluate(`(() => {
      const card = document.getElementById('guideCard');
      const btn = document.getElementById('guideButton');
      const rect = card.getBoundingClientRect();
      return {
        role: card.getAttribute('role'),
        modal: card.getAttribute('aria-modal'),
        labelled: card.getAttribute('aria-labelledby'),
        described: card.getAttribute('aria-describedby'),
        live: !!card.querySelector('.guide-live[aria-live="polite"]'),
        buttonText: btn.textContent,
        buttonTitle: btn.getAttribute('title'),
        buttonControls: btn.getAttribute('aria-controls'),
        buttonPopup: btn.getAttribute('aria-haspopup'),
        position: getComputedStyle(card).position,
        inViewport: rect.left >= 0 && rect.top >= 0 && rect.right <= window.innerWidth && rect.bottom <= window.innerHeight,
        highlight: document.querySelectorAll('.guide-focus').length
      };
    })()`);
    assert.equal(dom.role, 'dialog');
    assert.equal(dom.modal, 'false');
    assert.equal(dom.labelled, 'guideTitle');
    assert.equal(dom.described, 'guideBody');
    assert.equal(dom.live, true);
    assert.equal(dom.buttonText, 'Guía');
    assert.match(dom.buttonTitle, /paso a paso/);
    assert.equal(dom.buttonControls, 'guideCard');
    assert.equal(dom.buttonPopup, 'dialog');
    assert.equal(dom.position, 'fixed');
    assert.equal(dom.inViewport, true);
    assert.equal(dom.highlight, 0);
    assert.deepEqual(await evaluate('window.__errs || []'), []);
    assert.deepEqual(await evaluate('window.__csp || []'), []);
  });

  await test('Alumno: recorrido completo de 9 pasos con vistas, resaltados, atrás y final', async () => {
    const snap = await guideSnapshot();
    assert.equal(snap.title, STUDENT_STEPS[0].title);
    await walkSteps(STUDENT_STEPS, 9, 'Hecho, vamos allá', false);
    // Atrás desde el último paso vuelve al 8 con su resaltado
    await evaluate(`document.getElementById('guideBack').click()`);
    await waitFor(`document.getElementById('guideProgress').textContent === 'Paso 8 de 9'`, 'atrás al paso 8');
    const back = await guideSnapshot();
    assert.equal(back.title, 'Cerrar la jornada');
    assert.deepEqual(back.highlights, ['closeDayButton']);
    assert.equal(back.next, 'Siguiente');
    // Siguiente vuelve al 9 y el botón final cierra devolviendo el foco
    await evaluate(`document.getElementById('guideNext').click()`);
    await waitFor(`document.getElementById('guideProgress').textContent === 'Paso 9 de 9'`, 'avance al paso 9');
    const last = await guideSnapshot();
    assert.equal(last.title, 'Ya conoces el recorrido');
    assert.deepEqual(last.highlights, []);
    // El botón final cierra la guía y ofrece el primer caso de práctica
    await evaluate(`document.getElementById('guideNext').click()`);
    await waitFor(`document.getElementById('guideCard').hidden === true`, 'cierre final');
    await waitFor(`document.getElementById('trainingOffer').hidden === false`, 'oferta de práctica al terminar');
    const closed = await evaluate(`({
      highlights: document.querySelectorAll('.guide-focus').length,
      activeId: document.activeElement && document.activeElement.id,
      offerTitle: document.getElementById('trainingOfferTitle').textContent,
      offerBody: document.getElementById('trainingOfferBody').textContent,
      startLabel: document.getElementById('trainingOfferStart').textContent,
      dismissLabel: document.getElementById('trainingOfferDismiss').textContent
    })`);
    assert.equal(closed.highlights, 0);
    assert.equal(closed.activeId, 'trainingOfferTitle', 'el foco va a la oferta');
    assert.equal(closed.offerTitle, '¿Quieres practicar con un caso de ejemplo?');
    assert.match(closed.offerBody, /Registrar el standup/);
    assert.match(closed.offerBody, /ya estaba registrado/);
    assert.equal(closed.startLabel, 'Practica el caso de ejemplo');
    assert.equal(closed.dismissLabel, 'Ahora no');
    // Cerrar la oferta devuelve el foco al botón de la guía
    await evaluate(`document.getElementById('trainingOfferDismiss').click()`);
    await waitFor(`document.getElementById('trainingOffer').hidden === true`, 'cerrar oferta');
    assert.equal(await evaluate(`document.activeElement && document.activeElement.id`), 'guideButton');
    const offerDismissed = await evaluate(`({ highlights: document.querySelectorAll('.guide-focus').length, training: document.getElementById('trainingCard').hidden })`);
    assert.equal(offerDismissed.highlights, 0);
    assert.equal(offerDismissed.training, true);
  });

  await test('Reapertura manual, foco inicial, Escape y cierre con retorno de foco', async () => {
    await evaluate(`document.getElementById('guideButton').click()`);
    await waitFor(`document.getElementById('guideCard').hidden === false`, 'reapertura manual');
    let snap = await guideSnapshot();
    assert.equal(snap.progress, 'Paso 1 de 9');
    assert.equal(snap.title, 'Bienvenida al simulador');
    assert.equal(snap.activeId, 'guideTitle', 'foco en el título al abrir manualmente');

    // Orden de tabulación: Siguiente -> preferencia -> cerrar (Atrás oculto en el paso 1)
    const order = await evaluate(`(() => {
      const card = document.getElementById('guideCard');
      return [...card.querySelectorAll('button')].filter(b => !b.hidden && !b.disabled).map(b => b.id);
    })()`);
    assert.deepEqual(order, ['guideNext', 'guidePref', 'guideClose']);

    await pressKey('Escape', 'Escape', 27);
    await waitFor(`document.getElementById('guideCard').hidden === true`, 'cierre con Escape');
    assert.equal(await evaluate(`document.activeElement && document.activeElement.id`), 'guideButton');

    // Escape con el foco fuera de la tarjeta no roba el foco
    await evaluate(`document.getElementById('guideButton').click()`);
    await waitFor(`document.getElementById('guideCard').hidden === false`, 'reapertura');
    await evaluate(`document.querySelector('.nav-link[data-view="cierre"]').focus()`);
    const beforeEscape = await evaluate(`document.activeElement && document.activeElement.getAttribute('data-view')`);
    assert.equal(beforeEscape, 'cierre');
    await pressKey('Escape', 'Escape', 27);
    await waitFor(`document.getElementById('guideCard').hidden === true`, 'cierre Escape externo');
    assert.equal(await evaluate(`document.activeElement && document.activeElement.getAttribute('data-view')`), 'cierre');

    // Cierre con el botón X
    await evaluate(`document.getElementById('guideButton').click()`);
    await waitFor(`document.getElementById('guideCard').hidden === false`, 'reapertura 2');
    await evaluate(`document.getElementById('guideNext').click()`);
    await waitFor(`document.getElementById('guideProgress').textContent === 'Paso 2 de 9'`, 'paso 2');
    await evaluate(`document.getElementById('guideClose').click()`);
    await waitFor(`document.getElementById('guideCard').hidden === true`, 'cierre con X');
    assert.equal(await evaluate(`document.activeElement && document.activeElement.id`), 'guideButton');
    assert.equal(await evaluate(`document.querySelectorAll('.guide-focus').length`), 0);
  });

  await test('Teclado real: Tab recorre la tarjeta y Enter avanza y cierra', async () => {
    await evaluate(`document.getElementById('guideButton').click()`);
    await waitFor(`document.getElementById('guideCard').hidden === false`, 'reapertura teclado');
    assert.equal(await evaluate(`document.activeElement && document.activeElement.id`), 'guideTitle');
    await pressKey('Tab', 'Tab', 9);
    assert.equal(await evaluate(`document.activeElement && document.activeElement.id`), 'guideNext', 'Tab 1');
    await pressKey('Enter', 'Enter', 13);
    await waitFor(`document.getElementById('guideProgress').textContent === 'Paso 2 de 9'`, 'Enter avanza');
    assert.deepEqual((await guideSnapshot()).highlights, ['resumenContent']);
    await pressKey('Tab', 'Tab', 9);
    const afterNext = await evaluate(`document.activeElement && document.activeElement.id`);
    // Tras avanzar, el foco sigue en Siguiente; el siguiente Tab va a la preferencia
    assert.ok(['guideNext', 'guidePref'].includes(afterNext), 'foco tras avanzar: ' + afterNext);
    if (afterNext === 'guideNext') {
      await pressKey('Tab', 'Tab', 9);
    }
    assert.equal(await evaluate(`document.activeElement && document.activeElement.id`), 'guidePref');
    await pressKey('Tab', 'Tab', 9);
    assert.equal(await evaluate(`document.activeElement && document.activeElement.id`), 'guideClose');
    await pressKey('Enter', 'Enter', 13);
    await waitFor(`document.getElementById('guideCard').hidden === true`, 'Enter cierra la guía');
    assert.equal(await evaluate(`document.activeElement && document.activeElement.id`), 'guideButton');
  });

  await test('Desactivar la guía automática: persiste en servidor y se reactiva', async () => {
    await evaluate(`document.getElementById('guideButton').click()`);
    await waitFor(`document.getElementById('guideCard').hidden === false`, 'abrir para desactivar');
    await evaluate(`document.getElementById('guidePref').click()`);
    await waitFor(`/Guía automática desactivada/.test(document.getElementById('appStatus').textContent)`, 'estado desactivada');
    await waitFor(`document.getElementById('guidePref').textContent === 'Volver a mostrarla al entrar'`, 'etiqueta reactivar');
    assert.equal(await evaluate(`document.getElementById('guideAutoNote').hidden`), false);
    const autoOff = await evaluate(`window.Api.bootstrap().then(r => r.user.assistant_enabled)`);
    assert.equal(autoOff, 0);

    await send('Page.reload');
    await waitFor(`!!document.querySelector('#resumenContent .card-grid')`, 'recarga panel');
    await sleep(600);
    assert.equal(await evaluate(`document.getElementById('guideCard').hidden`), true, 'no debe abrirse sola tras recargar');
    assert.equal(await evaluate(`document.getElementById('guideReactivate').hidden`), false, 'botón de reactivar visible en cabecera');

    // Abrir manualmente: aviso visible y opción de reactivar
    await evaluate(`document.getElementById('guideButton').click()`);
    await waitFor(`document.getElementById('guideCard').hidden === false`, 'reapertura manual desactivada');
    let snap = await guideSnapshot();
    assert.equal(snap.pref, 'Volver a mostrarla al entrar');
    assert.equal(snap.autoNoteHidden, false);
    await evaluate(`document.getElementById('guideClose').click()`);
    await waitFor(`document.getElementById('guideCard').hidden === true`, 'cerrar guía');

    // Reactivar
    await evaluate(`document.getElementById('guideButton').click()`);
    await waitFor(`document.getElementById('guideCard').hidden === false`, 'abrir para reactivar');
    await evaluate(`document.getElementById('guidePref').click()`);
    await waitFor(`/Guía automática activada/.test(document.getElementById('appStatus').textContent)`, 'estado activada');
    await waitFor(`document.getElementById('guidePref').textContent === 'No mostrarla más al entrar'`, 'etiqueta desactivar');
    assert.equal(await evaluate(`document.getElementById('guideAutoNote').hidden`), true);
    const autoOn = await evaluate(`window.Api.bootstrap().then(r => r.user.assistant_enabled)`);
    assert.equal(autoOn, 1);
    assert.equal(await evaluate(`document.getElementById('guideReactivate').hidden`), true, 'botón de reactivar oculto con la guía activa');
    await evaluate(`document.getElementById('guideClose').click()`);
    await waitFor(`document.getElementById('guideCard').hidden === true`, 'cerrar guía reactivada');

    await send('Page.reload');
    await waitFor(`document.getElementById('guideCard') && document.getElementById('guideCard').hidden === false`, 'autoarranque tras reactivar');
    const again = await guideSnapshot();
    assert.equal(again.progress, 'Paso 1 de 9');
    assert.equal(again.title, 'Bienvenida al simulador');
  });

  await test('API set_assistant: exige CSRF, valida booleano y mantiene el estado', async () => {
    const result = await evaluate(`(async () => {
      const token = document.querySelector('meta[name="csrf-token"]').content;
      const noCsrf = await fetch('api.php?action=set_assistant', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: false })
      });
      const badType = await fetch('api.php?action=set_assistant', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': token },
        body: JSON.stringify({ enabled: 'no' })
      });
      const badJson = await badType.json();
      const ok = await fetch('api.php?action=set_assistant', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': token },
        body: JSON.stringify({ enabled: false })
      });
      const okJson = await ok.json();
      const back = await fetch('api.php?action=set_assistant', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': token },
        body: JSON.stringify({ enabled: true })
      });
      const backJson = await back.json();
      const boot = await window.Api.bootstrap();
      return { noCsrf: noCsrf.status, badStatus: badType.status, badJson, okStatus: ok.status, okJson, backJson, enabled: boot.user.assistant_enabled };
    })()`);
    assert.equal(result.noCsrf, 403);
    assert.equal(result.badStatus, 422);
    assert.match(result.badJson.message, /booleano/);
    assert.equal(result.okStatus, 200);
    assert.equal(result.okJson.enabled, false);
    assert.match(result.okJson.message, /actualizada/);
    assert.equal(result.backJson.enabled, true);
    assert.equal(result.enabled, 1);
  });

  await test('Docente: recorrido propio de 9 pasos y cierre final', async () => {
    // Cerrar la guía abierta y salir
    if (!(await evaluate(`document.getElementById('guideCard').hidden`))) {
      await evaluate(`document.getElementById('guideClose').click()`);
      await waitFor(`document.getElementById('guideCard').hidden === true`, 'cerrar guía alumno');
    }
    await evaluate(`document.getElementById('logoutButton').click()`);
    await waitFor(`location.pathname.endsWith('/login.php')`, 'logout');
    await waitFor(`document.readyState === 'complete'`, 'login cargado');
    await hookErrors();
    await login('admin@alumno.com', 'admin123');
    await waitFor(`document.getElementById('guideCard') && document.getElementById('guideCard').hidden === false`, 'guía docente automática');
    const snap = await guideSnapshot();
    assert.equal(snap.role, 'Para el profesorado');
    assert.equal(snap.progress, 'Paso 1 de 9');
    assert.equal(snap.title, 'Bienvenida, docente');
    assert.match(snap.body, /laboratorio de prácticas/);
    assert.match(snap.analogy, /cuaderno del profesor/);
    assert.equal(snap.next, 'Siguiente');
    await walkSteps(TEACHER_STEPS, 9, 'Hecho, vamos allá', true);
    assert.deepEqual(await evaluate('window.__errs || []'), []);
  });

  await test('Idiomas: guía docente en catalán por defecto y en inglés, con API traducida', async () => {
    await navigate(APP + '/index.php?lang=ca');
    await waitFor(`document.getElementById('guideCard') && document.getElementById('guideCard').hidden === false`, 'guía en catalán');
    let snap = await guideSnapshot();
    assert.equal(await evaluate(`document.documentElement.lang`), 'ca-ES');
    assert.equal(snap.role, 'Per al professorat');
    assert.equal(snap.progress, 'Pas 1 de 9');
    assert.equal(snap.title, 'Benvinguda, docent');
    assert.match(snap.body, /laboratori de pràctiques/);
    assert.match(snap.analogy, /quadern del professor/);
    assert.equal(snap.next, 'Següent');
    assert.equal(snap.pref, 'No mostrar-la més en entrar');
    const caLabel = await evaluate(`document.querySelector('.guide-analogy-label').textContent`);
    assert.equal(caLabel, 'En paraules planeres');
    await evaluate(`document.getElementById('guideNext').click()`);
    await waitFor(`document.getElementById('guideProgress').textContent === 'Pas 2 de 9'`, 'pas 2 català');
    snap = await guideSnapshot();
    assert.equal(snap.title, 'La vista general de la classe');
    assert.equal(snap.view, 'resumen');
    assert.deepEqual(snap.highlights, ['resumenContent']);
    assert.equal(snap.next, 'Següent');

    await navigate(APP + '/index.php?lang=en');
    await waitFor(`document.getElementById('guideCard') && document.getElementById('guideCard').hidden === false`, 'guía en inglés');
    snap = await guideSnapshot();
    assert.equal(await evaluate(`document.documentElement.lang`), 'en-GB');
    assert.equal(snap.role, 'For teachers');
    assert.equal(snap.progress, 'Step 1 of 9');
    assert.equal(snap.title, 'Welcome, teacher');
    assert.match(snap.body, /practice lab/);
    assert.equal(snap.next, 'Next');
    assert.equal(snap.pref, 'Don’t show it again on entry');
    await evaluate(`document.getElementById('guideNext').click()`);
    await waitFor(`document.getElementById('guideProgress').textContent === 'Step 2 of 9'`, 'step 2 anglès');
    snap = await guideSnapshot();
    assert.equal(snap.title, 'The class overview');
    assert.deepEqual(snap.highlights, ['resumenContent']);
    // API traducida en inglés
    const apiMsg = await evaluate(`(async () => {
      const token = document.querySelector('meta[name="csrf-token"]').content;
      const r = await fetch('api.php?action=set_assistant', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': token },
        body: JSON.stringify({ enabled: 'nope' })
      });
      return { status: r.status, body: await r.json() };
    })()`);
    assert.equal(apiMsg.status, 422);
    assert.equal(apiMsg.body.message, 'The enabled field must be a boolean.');
    await evaluate(`document.getElementById('guideClose').click()`);
    await waitFor(`document.getElementById('guideCard').hidden === true`, 'cerrar guía inglés');

    // Volver a español para las pruebas móviles
    await navigate(APP + '/index.php?lang=es');
    await waitFor(`document.getElementById('guideCard') && document.getElementById('guideCard').hidden === false`, 'guía en español de nuevo');
  });

  await test('Móvil 320 px: la tarjeta y el resaltado caben sin desbordamiento horizontal', async () => {
    await setViewport(320, 640);
    await navigate(APP + '/index.php?lang=es');
    await waitFor(`document.getElementById('guideCard') && document.getElementById('guideCard').hidden === false`, 'guía móvil');
    const metrics = await evaluate(`(() => {
      const card = document.getElementById('guideCard');
      const r = card.getBoundingClientRect();
      const buttons = [...card.querySelectorAll('button')].filter(b => !b.hidden).map(b => {
        const br = b.getBoundingClientRect();
        return { id: b.id, inside: br.left >= r.left - 0.5 && br.right <= r.right + 0.5 && br.width >= 24 };
      });
      const title = document.getElementById('guideTitle');
      return {
        scrollWidth: document.documentElement.scrollWidth,
        bodyScrollWidth: document.body.scrollWidth,
        innerWidth: window.innerWidth,
        rect: { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height },
        buttons,
        titleClipped: title.scrollWidth > title.clientWidth + 1
      };
    })()`);
    assert.ok(metrics.scrollWidth <= 320, 'scrollWidth ' + metrics.scrollWidth);
    assert.ok(metrics.bodyScrollWidth <= 320, 'bodyScrollWidth ' + metrics.bodyScrollWidth);
    assert.ok(metrics.rect.left >= 0 && metrics.rect.right <= 320, 'tarjeta dentro del ancho');
    assert.ok(metrics.rect.top >= 0 && metrics.rect.bottom <= 640, 'tarjeta dentro del alto');
    assert.ok(metrics.buttons.every(b => b.inside), 'botones dentro de la tarjeta: ' + JSON.stringify(metrics.buttons));
    assert.equal(metrics.titleClipped, false);
    await evaluate(`document.getElementById('guideNext').click()`);
    await waitFor(`document.getElementById('guideProgress').textContent === 'Paso 2 de 9'`, 'paso 2 móvil');
    const after = await evaluate(`({
      scrollWidth: document.documentElement.scrollWidth,
      highlights: [...document.querySelectorAll('.guide-focus')].map(n => n.id),
      card: (() => { const r = document.getElementById('guideCard').getBoundingClientRect(); return { left: r.left, right: r.right, bottom: r.bottom }; })()
    })`);
    assert.ok(after.scrollWidth <= 320, 'scrollWidth tras avanzar ' + after.scrollWidth);
    assert.deepEqual(after.highlights, ['resumenContent']);
    assert.ok(after.card.left >= 0 && after.card.right <= 320 && after.card.bottom <= 640);
    await setViewport(1280, 900);
    await evaluate(`document.getElementById('guideClose').click()`);
    await waitFor(`document.getElementById('guideCard').hidden === true`, 'cerrar guía móvil');
  });

  await test('Sin errores JS, CSP ni peticiones fallidas durante todo el recorrido', async () => {
    const errs = await evaluate(`window.__errs || []`);
    assert.deepEqual(errs, []);
    assert.deepEqual(exceptions, []);
    const relevant = consoleErrors.filter(e => !/favicon/i.test(e) && !/api\.php\?action=set_assistant/.test(e));
    assert.deepEqual(relevant, []);
  });

  console.log(`\nRESULT: ${passed} passed, ${failures.length} failed`);
  for (const f of failures) console.log(f.name, '\n', f.error.stack || f.error);
} finally {
  try { ws && ws.close(); } catch {}
  try { chrome.kill(); } catch {}
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch {}
}
process.exitCode = failures.length ? 1 : 0;
