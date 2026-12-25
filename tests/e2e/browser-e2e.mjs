import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { BASE, APP, CHROME, ORIGIN } from './config.mjs';
const PORT = 9223;
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'sim-chrome-'));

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

let passed = 0;
const failures = [];
async function test(name, fn) {
  try { await fn(); passed++; console.log('PASS', name); }
  catch (error) { failures.push({ name, error }); console.log('FAIL', name, '-', error.message); }
}

function hookErrors() {
  return evaluate(`(() => { window.__errs = []; window.addEventListener('error', e => window.__errs.push(String(e.message))); window.addEventListener('unhandledrejection', e => window.__errs.push('rejection: ' + String(e.reason))); return true; })()`);
}
async function pageErrors() { return evaluate(`window.__errs || []`); }

try {
  await connect();
  await send('Network.setCookie', { name: 'simulador_lang', value: 'es', url: ORIGIN + '/', path: '/' });

  await test('portada carga sin errores CSP/JS y enlaces apuntan al login', async () => {
    await navigate(BASE + '/');
    await hookErrors();
    const info = await evaluate(`({
      title: document.title,
      links: [...document.querySelectorAll('.access a')].map(a => a.getAttribute('href')),
      style: getComputedStyle(document.body).backgroundColor,
      ls: document.querySelectorAll('script').length
    })`);
    assert.match(info.title, /Cuaderno de taller/);
    assert.deepEqual(info.links, ['login.php?rol=alumno', 'login.php?rol=docente']);
    assert.equal(info.style, 'rgb(244, 241, 234)');
    // Interacción del demo local-first de la portada
    const demo = await evaluate(`(async () => {
      const free = document.getElementById('mode-free'); free.click();
      const freeHidden = document.querySelector('.step-view[data-view="guided"]').hidden;
      const slides = [...document.querySelectorAll('.step-view[data-view="free"] .open-list li')].length;
      document.getElementById('resetBtn').click();
      return { freeHidden, slides, log: document.getElementById('sessionLog').textContent };
    })()`);
    assert.equal(demo.freeHidden, true);
    assert.ok(demo.slides >= 3);
    assert.match(demo.log, /local\.save ok/);
    assert.deepEqual(await pageErrors(), []);
  });

  await test('login: CSS aplicado, error accesible y login correcto como alumno', async () => {
    await navigate(APP + '/login.php?rol=alumno');
    await hookErrors();
    const styles = await evaluate(`({
      font: getComputedStyle(document.querySelector('h1')).fontFamily,
      bg: getComputedStyle(document.body).backgroundColor,
      toggle: !!document.getElementById('togglePassword')
    })`);
    assert.match(styles.font, /Iowan|Palatino|Georgia/i);
    assert.equal(styles.bg, 'rgb(244, 241, 234)');

    // Error de credenciales (correo único para no agotar el rate limit entre ejecuciones)
    await evaluate(`(() => {
      document.getElementById('email').value = 'nadie-${Date.now()}@example.invalid';
      document.getElementById('password').value = 'mala-clave';
      document.getElementById('loginSubmit').click();
      return true;
    })()`);
    const err = await waitFor(`(() => { const e = document.getElementById('loginError'); return !e.hidden && e.textContent ? { text: e.textContent, active: document.activeElement === e, invalid: document.getElementById('password').getAttribute('aria-invalid') } : null; })()`, 'error login');
    assert.match(err.text, /Credenciales incorrectas/);
    assert.equal(err.active, true, 'foco en el error');
    assert.equal(err.invalid, 'true');

    // Mostrar contraseña
    const shown = await evaluate(`(() => { const b = document.getElementById('togglePassword'); b.click(); return { type: document.getElementById('password').type, pressed: b.getAttribute('aria-pressed'), text: b.textContent }; })()`);
    assert.equal(shown.type, 'text');
    assert.equal(shown.pressed, 'true');
    assert.match(shown.text, /Ocultar/);

    // Login correcto
    await evaluate(`(() => {
      document.getElementById('email').value = 'juan.perez@alumno.com';
      document.getElementById('password').value = 'juan123';
      document.getElementById('loginSubmit').click();
      return true;
    })()`);
    await waitFor(`location.pathname.endsWith('/index.php')`, 'redirección al panel');
    await waitFor(`!!document.querySelector('#resumenContent .card-grid')`, 'datos del panel');
    const dash = await evaluate(`({
      title: document.title,
      role: document.getElementById('userRoleBadge').textContent,
      cards: document.querySelectorAll('#resumenContent .card').length,
      tickets: document.querySelectorAll('#kanbanBoard .ticket-card').length,
      team: document.querySelectorAll('#teamList > *').length,
      user: document.getElementById('footerUser').textContent,
      errs: window.__errs || []
    })`);
    assert.equal(dash.role, 'Frontend');
    assert.ok(dash.cards >= 5, 'tarjetas resumen');
    assert.ok(dash.tickets >= 4, 'tickets en tablero');
    assert.ok(dash.team >= 1);
    assert.match(dash.user, /Juan Pérez/);
    assert.deepEqual(dash.errs, []);
  });

  await test('vista Resumen: sprint, ruta guiada y siguiente paso', async () => {
    const text = await evaluate(`document.getElementById('resumenContent').innerText`);
    assert.match(text, /Sprint 03/);
    assert.match(text, /Elegir y mover un ticket/);
    assert.match(text, /Ruta del modo guiado/);
    assert.match(text, /Paso actual/i);
    assert.match(text, /Standup diario/);
  });

  await test('Standup diario: formulario accesible, envío y actualización de estado', async () => {
    await evaluate(`document.querySelector('.nav-link[data-view="standup"]').click()`);
    await waitFor(`!document.getElementById('view-standup').hidden`, 'vista standup');
    const date = await evaluate(`document.getElementById('standupDate').textContent`);
    assert.match(date, /^\d{4}-\d{2}-\d{2}$/);
    await evaluate(`(() => {
      document.getElementById('yesterdayText').value = 'Configuré el entorno y revisé el tablero.';
      document.getElementById('todayText').value = 'Trabajo en la validación del formulario.';
      document.getElementById('blockerText').value = 'Ninguno';
      document.querySelector('#standupForm button[type="submit"]').click();
      return true;
    })()`);
    await waitFor(`/Standup guardado/.test(document.getElementById('appStatus').textContent)`, 'estado standup');
    await waitFor(`document.querySelectorAll('#standupList .item').length >= 1`, 'lista standups');
    const list = await evaluate(`document.getElementById('standupList').innerText`);
    assert.match(list, /Juan Pérez/);
    assert.match(list, /Configuré el entorno/);
    const step = await evaluate(`document.getElementById('resumenContent').innerText`);
    assert.match(step, /Paso actual[\s\S]*Elegir y mover un ticket/i);
  });

  await test('Tablero: mover ticket propio avanza el modo guiado', async () => {
    await evaluate(`document.querySelector('.nav-link[data-view="tablero"]').click()`);
    await waitFor(`!document.getElementById('view-tablero').hidden`, 'vista tablero');
    const setup = await evaluate(`(() => {
      const card = [...document.querySelectorAll('#kanbanBoard .ticket-card')].find(c => c.querySelector('.ticket-code')?.textContent === 'T-204');
      if (!card) return { ok: false, reason: 'sin T-204' };
      const form = card.querySelector('form.ticket-form');
      if (!form) return { ok: false, reason: 'sin formulario T-204' };
      const status = form.querySelector('select[name="status"]');
      const assignee = form.querySelector('select[name="assignee_id"]');
      status.value = 'in_progress';
      assignee.value = [...assignee.options].find(o => o.textContent.includes('Juan Pérez')).value;
      form.querySelector('button[type="submit"]').click();
      return { ok: true, locked: !!card.querySelector('.ticket-lock') };
    })()`);
    assert.equal(setup.ok, true, JSON.stringify(setup));
    assert.equal(setup.locked, false);
    await waitFor(`/Ticket T-204 actualizado/.test(document.getElementById('appStatus').textContent)`, 'estado ticket');
    const step = await waitFor(`(() => { const t = document.getElementById('resumenContent').innerText; return /Paso actual[\\s\\S]*Crear rama/i.test(t) ? t : null; })()`, 'paso crear rama');
    assert.match(step, /Crear rama/);
    // Ticket bloqueado para otro alumno: DevJuan no ve formulario en T-204
  });

  await test('Nuevo ticket: panel accesible y creación real', async () => {
    const opened = await evaluate(`(() => { const b = document.getElementById('toggleTicketForm'); b.click(); return { expanded: b.getAttribute('aria-expanded'), hidden: document.getElementById('newTicketPanel').hidden }; })()`);
    assert.equal(opened.expanded, 'true');
    assert.equal(opened.hidden, false);
    await evaluate(`(() => {
      document.getElementById('ticketTitle').value = 'Ticket creado desde navegador';
      document.getElementById('ticketPoints').value = '2';
      document.getElementById('ticketStatus').value = 'todo';
      document.querySelector('#ticketForm button[type="submit"]').click();
      return true;
    })()`);
    await waitFor(`/creado\./.test(document.getElementById('appStatus').textContent)`, 'estado crear ticket');
    await waitFor(`document.getElementById('newTicketPanel').hidden === true`, 'panel cerrado');
    const board = await evaluate(`document.getElementById('kanbanBoard').innerText`);
    assert.match(board, /Ticket creado desde navegador/);
  });

  await test('Commits y PRs: validación rama, commit, sincronización, PR y estado', async () => {
    await evaluate(`document.querySelector('.nav-link[data-view="commits"]').click()`);
    await waitFor(`!document.getElementById('view-commits').hidden`, 'vista commits');
    // Rama inválida: el navegador no bloquea el patrón, la API responde 422 y se muestra alerta
    await evaluate(`(() => {
      document.getElementById('commitBranch').value = 'rama-mala';
      document.getElementById('commitMessage').value = 'Intento inválido';
      document.querySelector('#commitForm button[type="submit"]').click();
      return true;
    })()`);
    const alertText = await waitFor(`(() => { const a = document.getElementById('appAlert'); return !a.hidden && a.textContent ? a.textContent : null; })()`, 'alerta rama inválida');
    assert.match(alertText, /patrón|rama/i);
    await evaluate(`(() => {
      document.getElementById('commitBranch').value = 'feat/T-204-formulario';
      const t = document.getElementById('commitTicket');
      t.value = [...t.options].find(o => o.textContent.startsWith('T-204 ')).value;
      document.getElementById('commitMessage').value = 'Validar formulario de inscripción';
      document.querySelector('#commitForm button[type="submit"]').click();
      return true;
    })()`);
    await waitFor(`/Commit guardado en local/.test(document.getElementById('appStatus').textContent)`, 'estado commit');
    await waitFor(`document.getElementById('commitList').innerText.includes('feat/T-204-formulario')`, 'lista commits');
    const commitText = await evaluate(`document.getElementById('commitList').innerText`);
    assert.match(commitText, /Solo en local/);
    assert.match(commitText, /Validar formulario/);

    // Sincronizar el commit recién creado
    const syncClicked = await evaluate(`(() => {
      const item = [...document.querySelectorAll('#commitList .item')].find(i => i.innerText.includes('feat/T-204-formulario'));
      const btn = item && item.querySelector('button[data-action="sync-commit"]');
      if (!btn) return false;
      btn.click();
      return true;
    })()`);
    assert.equal(syncClicked, true);
    await waitFor(`/Commit sincronizado/.test(document.getElementById('appStatus').textContent)`, 'estado sync');
    await waitFor(`document.getElementById('commitList').innerText.includes('Sincronizado')`, 'commit sincronizado');

    // Abrir PR
    await evaluate(`(() => {
      const t = document.getElementById('prTicket');
      t.value = [...t.options].find(o => o.textContent.startsWith('T-204 ')).value;
      document.getElementById('prSource').value = 'feat/T-204-formulario';
      document.getElementById('prSummary').value = 'Implementa la validación accesible del formulario.';
      document.getElementById('prTestNotes').value = 'Probado con teclado.';
      document.querySelector('#prForm button[type="submit"]').click();
      return true;
    })()`);
    await waitFor(`/Pull request abierta/.test(document.getElementById('appStatus').textContent)`, 'estado PR');
    await waitFor(`document.getElementById('prList').innerText.includes('Validar formulario de inscripción')`, 'lista PR');
    const prText = await evaluate(`document.getElementById('prList').innerText`);
    assert.match(prText, /Abierta/);
    const step = await evaluate(`document.getElementById('resumenContent').innerText`);
    assert.match(step, /Paso actual[\s\S]*Cerrar jornada/i);

    // Cambiar estado de la PR
    const prUpdate = await evaluate(`(() => {
      const form = document.querySelector('#prList .pr-status-form');
      if (!form) return false;
      form.querySelector('select[name="status"]').value = 'approved';
      form.querySelector('button[type="submit"]').click();
      return true;
    })()`);
    assert.equal(prUpdate, true);
    await waitFor(`/Pull request actualizada/.test(document.getElementById('appStatus').textContent)`, 'estado update PR');
    await waitFor(`(() => { const f = document.querySelector('#prList .pr-status-form select'); return f && f.value === 'approved'; })()`, 'PR aprobada');
  });

  await test('Chat: cambio de canal, mensajes y envío', async () => {
    await evaluate(`document.querySelector('.nav-link[data-view="chat"]').click()`);
    await waitFor(`!document.getElementById('view-chat').hidden`, 'vista chat');
    await evaluate(`(() => { const s = document.getElementById('chatChannel'); s.value = 'frontend'; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
    await waitFor(`document.getElementById('chatMessages').innerText.includes('validación del formulario')`, 'mensajes frontend');
    await evaluate(`(() => {
      document.getElementById('chatBody').value = 'Mensaje enviado desde el navegador E2E.';
      document.querySelector('#chatForm button[type="submit"]').click();
      return true;
    })()`);
    await waitFor(`/Mensaje enviado/.test(document.getElementById('appStatus').textContent)`, 'estado chat');
    await waitFor(`document.getElementById('chatMessages').innerText.includes('Mensaje enviado desde el navegador E2E.')`, 'mensaje en lista');
    assert.equal(await evaluate(`document.getElementById('chatChannelName').textContent`), 'Frontend');
  });

  await test('Equipo y modo: cambiar a libre y volver a guiado', async () => {
    await evaluate(`document.querySelector('.nav-link[data-view="equipo"]').click()`);
    await waitFor(`!document.getElementById('view-equipo').hidden`, 'vista equipo');
    await evaluate(`(() => { const b = [...document.querySelectorAll('#modeControls button')].find(x => /Modo libre/.test(x.textContent)); b.click(); return true; })()`);
    await waitFor(`/Modo de aprendizaje actualizado/.test(document.getElementById('appStatus').textContent)`, 'estado modo libre');
    await waitFor(`(() => { const b = [...document.querySelectorAll('#modeControls button')].find(x => /Modo libre/.test(x.textContent)); return b && b.getAttribute('aria-pressed') === 'true'; })()`, 'modo libre activo');
    await evaluate(`(() => { const b = [...document.querySelectorAll('#modeControls button')].find(x => /Modo guiado/.test(x.textContent)); b.click(); return true; })()`);
    await waitFor(`(() => { const b = [...document.querySelectorAll('#modeControls button')].find(x => /Modo guiado/.test(x.textContent)); return b && b.getAttribute('aria-pressed') === 'true'; })()`, 'modo guiado activo');
    const team = await evaluate(`document.getElementById('teamList').innerText`);
    assert.match(team, /Juan Pérez/);
  });

  await test('Cierre de jornada: checklist y cierre efectivo', async () => {
    await evaluate(`document.querySelector('.nav-link[data-view="cierre"]').click()`);
    await waitFor(`!document.getElementById('view-cierre').hidden`, 'vista cierre');
    const before = await evaluate(`({ checks: document.querySelectorAll('#closeChecklist .check-item').length, disabled: document.getElementById('closeDayButton').disabled, hint: document.getElementById('closeHint').textContent })`);
    assert.ok(before.checks >= 4);
    assert.equal(before.disabled, false, 'debe poder cerrarse: ' + before.hint);
    await evaluate(`document.getElementById('closeDayButton').click()`);
    await waitFor(`/Jornada cerrada/.test(document.getElementById('appStatus').textContent)`, 'estado cierre');
    await waitFor(`document.getElementById('closeDayButton').disabled === true`, 'botón cierre deshabilitado');
    assert.equal(await evaluate(`document.getElementById('closeDayButton').textContent`), 'Jornada cerrada');
    // Resumen marca jornada completada
    const summary = await evaluate(`document.getElementById('resumenContent').innerText`);
    assert.match(summary, /Jornada completada/);
  });

  await test('Logout desde el panel vuelve al login', async () => {
    await evaluate(`document.getElementById('logoutButton').click()`);
    await waitFor(`location.pathname.endsWith('/login.php')`, 'redirección tras logout');
    await waitFor(`document.readyState === 'complete'`, 'login cargado');
    const hasForm = await evaluate(`!!document.getElementById('loginForm')`);
    assert.equal(hasForm, true);
  });

  await test('Docente: equipo editable, bloqueo y desbloqueo de alumno', async () => {
    await evaluate(`(() => {
      document.getElementById('email').value = 'admin@alumno.com';
      document.getElementById('password').value = 'admin123';
      document.getElementById('loginSubmit').click();
      return true;
    })()`);
    await waitFor(`location.pathname.endsWith('/index.php')`, 'login docente');
    await waitFor(`!!document.querySelector('#resumenContent .card-grid')`, 'panel docente');
    const dash = await evaluate(`({ role: document.getElementById('userRoleBadge').textContent, resumen: document.getElementById('resumenContent').innerText })`);
    assert.equal(dash.role, 'Docente');
    assert.match(dash.resumen, /Modo/);

    await evaluate(`document.querySelector('.nav-link[data-view="equipo"]').click()`);
    await waitFor(`!document.getElementById('view-equipo').hidden`, 'vista equipo docente');
    const formInfo = await evaluate(`(() => {
      const item = [...document.querySelectorAll('#teamList .item')].find(i => i.innerText.includes('Juan Pérez'));
      if (!item) return { ok: false };
      const form = item.querySelector('form.member-form');
      if (!form) return { ok: false, reason: 'sin form' };
      const mode = form.querySelector('select[name="mode"]');
      const lock = form.querySelector('input[name="lock"]');
      lock.checked = true;
      form.querySelector('button[type="submit"]').click();
      return { ok: true, mode: mode.value };
    })()`);
    assert.equal(formInfo.ok, true, JSON.stringify(formInfo));
    await waitFor(`/Modo de Juan Pérez actualizado/.test(document.getElementById('appStatus').textContent)`, 'estado bloqueo');
    await waitFor(`(() => { const item = [...document.querySelectorAll('#teamList .item')].find(i => i.innerText.includes('Juan Pérez')); return item && /Bloqueo: activado/.test(item.innerText); })()`, 'bloqueo visible');
    // Desbloquear
    await evaluate(`(() => {
      const item = [...document.querySelectorAll('#teamList .item')].find(i => i.innerText.includes('Juan Pérez'));
      const form = item.querySelector('form.member-form');
      form.querySelector('input[name="lock"]').checked = false;
      form.querySelector('button[type="submit"]').click();
      return true;
    })()`);
    await waitFor(`(() => { const item = [...document.querySelectorAll('#teamList .item')].find(i => i.innerText.includes('Juan Pérez')); return item && /Bloqueo: desactivado/.test(item.innerText); })()`, 'desbloqueo visible');
    // Cerrar sesión docente
    await evaluate(`document.getElementById('logoutButton').click()`);
    await waitFor(`location.pathname.endsWith('/login.php')`, 'logout docente');
  });

  await test('Reflow 320px: portada, login y panel sin scroll horizontal', async () => {
    await setViewport(320, 720);
    await navigate(BASE + '/');
    const landing = await evaluate(`({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth })`);
    assert.ok(landing.sw <= landing.cw + 1, 'landing ' + JSON.stringify(landing));
    await navigate(APP + '/login.php?rol=alumno');
    const login = await evaluate(`({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth })`);
    assert.ok(login.sw <= login.cw + 1, 'login ' + JSON.stringify(login));
    // Login en móvil y revisar panel
    await evaluate(`(() => { document.getElementById('email').value = 'juan.dev@empresa.com'; document.getElementById('password').value = 'devJuanPass'; document.getElementById('loginSubmit').click(); return true; })()`);
    await waitFor(`location.pathname.endsWith('/index.php')`, 'login móvil');
    await waitFor(`!!document.querySelector('#resumenContent .card-grid')`, 'panel móvil');
    const dash = await evaluate(`({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth })`);
    assert.ok(dash.sw <= dash.cw + 1, 'panel ' + JSON.stringify(dash));
    for (const view of ['tablero', 'standup', 'commits', 'chat', 'equipo', 'cierre']) {
      await evaluate(`document.querySelector('.nav-link[data-view="${view}"]').click()`);
      const r = await evaluate(`({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth })`);
      assert.ok(r.sw <= r.cw + 1, view + ' ' + JSON.stringify(r));
    }
    await determineExtra();
  });

  await test('Sin errores JS, CSP ni promesas rechazadas en todo el recorrido', async () => {
    const errs = await evaluate(`window.__errs || []`);
    assert.deepEqual(errs, [], 'errores de página');
    assert.deepEqual(exceptions, [], 'excepciones JS');
    // Los 401/422 provocados a propósito en las pruebas son peticiones esperadas, no errores de la app.
    const relevant = consoleErrors.filter(x => !/favicon\.ico/.test(x) && !/Failed to load resource: the server responded with a status of (401|422)/.test(x));
    assert.deepEqual(relevant, [], 'errores de consola/CSP');
  });

} finally {
  try { if (ws) ws.close(); } catch {}
  chrome.kill();
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch {}
}

async function determineExtra() {}
console.log(`\nRESULT: ${passed} passed, ${failures.length} failed`);
if (failures.length) {
  for (const f of failures) console.error('\n', f.name, '\n', f.error);
  process.exit(1);
}
