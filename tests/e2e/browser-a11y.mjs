import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { BASE, APP, CHROME, ORIGIN, repoRoot, sleep } from './config.mjs';

const PORT = Number(process.env.SIM_A11Y_PORT || 9241);
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'sim-a11y-chrome-'));
const axeSource = fs.readFileSync(path.join(repoRoot, 'node_modules', 'axe-core', 'axe.min.js'), 'utf8');

const chrome = spawn(CHROME, [
  '--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--disable-extensions',
  '--disable-background-networking', '--disable-sync', '--mute-audio', '--window-size=1280,900',
  'about:blank'
], { stdio: 'ignore' });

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
const exceptions = [];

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

async function waitFor(expression, label, timeout = 12000) {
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
    }
  };
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Page.addScriptToEvaluateOnNewDocument', { source: axeSource });
}

async function login(email, password) {
  await evaluate(`(() => {
    document.getElementById('email').value = ${JSON.stringify(email)};
    document.getElementById('password').value = ${JSON.stringify(password)};
    document.getElementById('loginSubmit').click();
    return true;
  })()`);
  await waitFor(`location.pathname.endsWith('/index.php')`, 'redirección al panel');
  await waitFor(`!!document.querySelector('#resumenContent .card-grid')`, 'datos del panel');
}

async function audit(label) {
  // Las animaciones/transiciones de la portada pueden dejar opacidades
  // intermedias que falsean el contraste; esperamos a que terminen.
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

let passed = 0;
const failures = [];
async function test(name, fn) {
  try { await fn(); passed++; console.log('PASS', name); }
  catch (error) { failures.push({ name, error }); console.log('FAIL', name, '-', error.message); }
}

try {
  await connect();
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await send('Network.setCookie', { name: 'simulador_lang', value: 'es', url: ORIGIN + '/', path: '/' });

  await test('Portada en catalán (por defecto) sin violaciones WCAG A/AA', async () => {
    await navigate(BASE + '/');
    await waitFor(`!!document.querySelector('.hero-lead')`, 'portada');
    await audit('portada');
  });

  await test('Acceso (login) en castellano sin violaciones WCAG A/AA', async () => {
    await navigate(APP + '/login.php?rol=alumno');
    await waitFor(`!!document.getElementById('loginForm')`, 'formulario login');
    await audit('login');
  });

  await test('Panel alumnado con guía automática y tarjeta de práctica sin violaciones', async () => {
    await login('juan.perez@alumno.com', 'juan123');
    await waitFor(`document.getElementById('guideCard') && document.getElementById('guideCard').hidden === false`, 'guía automática');
    await audit('panel alumnado con guía');
    await evaluate(`document.getElementById('guideClose').click()`);
    await waitFor(`document.getElementById('guideCard').hidden === true`, 'cerrar guía');
    await audit('panel alumnado');
    await evaluate(`document.getElementById('trainingButton').click()`);
    await waitFor(`document.getElementById('trainingCard').hidden === false`, 'tarjeta práctica');
    await audit('panel alumnado con práctica');
    await evaluate(`document.getElementById('trainingClose').click()`);
    await waitFor(`document.getElementById('trainingCard').hidden === true`, 'cerrar práctica');
  });

  await test('Panel docente, guía y diálogo modal de reinicio sin violaciones', async () => {
    await send('Network.clearBrowserCookies');
    await send('Network.setCookie', { name: 'simulador_lang', value: 'es', url: ORIGIN + '/', path: '/' });
    await navigate(APP + '/login.php?rol=docente');
    await waitFor(`!!document.getElementById('loginForm')`, 'formulario login docente');
    await login('admin@alumno.com', 'admin123');
    await waitFor(`document.getElementById('resetDatabaseButton') !== null`, 'botón de reinicio docente');
    const guideOpen = await evaluate(`document.getElementById('guideCard').hidden === false`);
    if (guideOpen) {
      await evaluate(`document.getElementById('guideClose').click()`);
      await waitFor(`document.getElementById('guideCard').hidden === true`, 'cerrar guía docente');
    }
    await audit('panel docente');
    await evaluate(`document.getElementById('resetDatabaseButton').click()`);
    await waitFor(`document.getElementById('resetDialog').hidden === false`, 'diálogo de reinicio');
    await audit('diálogo modal de reinicio');
    await evaluate(`document.getElementById('resetCancel').click()`);
    await waitFor(`document.getElementById('resetDialog').hidden === true`, 'cerrar diálogo');
  });

  await test('Panel de administración del superadmin: alta de cuenta, reflow y axe sin violaciones', async () => {
    await navigate(APP + '/index.php#admin');
    await waitFor(`document.getElementById('view-admin') && document.getElementById('view-admin').hidden === false`, 'vista Administración');
    await waitFor(`document.querySelectorAll('#adminUsers .admin-user-form').length >= 3`, 'cuentas en Administración');
    const guideOpen = await evaluate(`document.getElementById('guideCard').hidden === false`);
    if (guideOpen) {
      await evaluate(`document.getElementById('guideClose').click()`);
      await waitFor(`document.getElementById('guideCard').hidden === true`, 'cerrar guía en Administración');
    }

    const email = `a11y-${Date.now()}@alumno.com`;
    await evaluate(`(() => {
      document.getElementById('adminCreateName').value = 'Cuenta Accesible';
      document.getElementById('adminCreateEmail').value = ${JSON.stringify(email)};
      document.getElementById('adminCreatePassword').value = 'cuenta-clave-123';
      document.getElementById('adminCreatePasswordConfirm').value = 'cuenta-clave-123';
      document.getElementById('adminCreateUserSubmit').click();
      return true;
    })()`);
    await waitFor(`document.getElementById('adminUsers').textContent.includes(${JSON.stringify(email)})`, 'cuenta creada visible en la lista');
    await audit('panel de administración');

    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 720, deviceScaleFactor: 1, mobile: true });
    const reflow = await evaluate(`({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth })`);
    assert.ok(reflow.sw <= 320, 'reflow 320px en administración: ' + JSON.stringify(reflow));
    await send('Emulation.clearDeviceMetricsOverride');
  });

  await test('Sin excepciones JS durante las auditorías', async () => {
    assert.deepEqual(exceptions, []);
  });
} finally {
  try { ws && ws.close(); } catch {}
  try { chrome.kill(); } catch {}
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch {}
}

console.log(`\nA11Y RESULT: ${passed} passed, ${failures.length} failed`);
for (const f of failures) console.log(f.name, '\n', f.error.stack || f.error);
process.exitCode = failures.length ? 1 : 0;
