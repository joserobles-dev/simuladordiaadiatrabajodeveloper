import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { BASE, APP, CHROME } from './config.mjs';
const PORT = 9224;
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'sim-i18n-'));
const chrome = spawn(CHROME, [
  '--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--disable-extensions',
  '--disable-background-networking', '--disable-sync', '--mute-audio', '--window-size=1280,900', 'about:blank'
], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function getJson(url) {
  for (let i = 0; i < 60; i++) {
    try { const r = await fetch(url); if (r.ok) return await r.json(); } catch {}
    await sleep(250);
  }
  throw new Error('Chrome no respondió');
}
let ws; let nextId = 1; const pending = new Map(); const exceptions = []; const consoleErrors = [];
function send(method, params = {}) {
  const id = nextId++;
  return new Promise((resolve, reject) => { pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params })); });
}
async function evaluate(expression) {
  const res = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
  if (res.exceptionDetails) throw new Error('Evaluate: ' + (res.exceptionDetails.exception?.description || res.exceptionDetails.text));
  return res.result.value;
}
async function waitFor(expression, label, timeout = 12000) {
  const start = Date.now(); let last;
  while (Date.now() - start < timeout) {
    try { last = await evaluate(expression); if (last) return last; } catch (e) { last = e.message; }
    await sleep(100);
  }
  throw new Error(`Timeout ${label}: ${JSON.stringify(last)}`);
}
async function navigate(url) {
  await send('Page.navigate', { url });
  await waitFor(`document.readyState === 'complete'`, 'load ' + url);
}
let passed = 0; const failures = [];
async function test(name, fn) {
  try { await fn(); passed++; console.log('PASS', name); }
  catch (e) { failures.push({ name, error: e }); console.log('FAIL', name, '-', e.message); }
}

try {
  const targets = await getJson(`http://127.0.0.1:${PORT}/json/list`);
  ws = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = ev => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id); pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message)); else resolve(msg.result);
    } else if (msg.method === 'Runtime.exceptionThrown') exceptions.push(msg.params.exceptionDetails.text);
    else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') consoleErrors.push(msg.params.args.map(a => a.value ?? a.description).join(' '));
    else if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') consoleErrors.push(msg.params.entry.text + ' ' + (msg.params.entry.url || ''));
  };
  await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable'); await send('Network.enable');

  await test('navegador nuevo: portada en catalán por defecto y cambio a castellano con el selector', async () => {
    await navigate(BASE + '/');
    const info = await evaluate(`({ lang: document.documentElement.lang, title: document.title, current: document.querySelector('.lang-switch a[aria-current="true"]').textContent })`);
    assert.equal(info.lang, 'ca-ES');
    assert.match(info.title, /Quadern de taller/);
    assert.equal(info.current, 'CA');
    // Clic real en ES
    await evaluate(`document.querySelector('.lang-switch a[hreflang="es"]').click()`);
    await waitFor(`document.documentElement.lang === 'es-ES'`, 'portada es');
    const after = await evaluate(`({ title: document.title, current: document.querySelector('.lang-switch a[aria-current="true"]').textContent, lead: document.querySelector('.hero-lead')?.textContent || '' })`);
    assert.match(after.title, /Cuaderno de taller/);
    assert.equal(after.current, 'ES');
    assert.match(after.lead, /Simulador de equipo fullstack para clase/);
  });

  await test('login y panel en castellano; cambio a inglés desde el panel actualiza textos dinámicos', async () => {
    await navigate(APP + '/login.php?rol=alumno');
    let lang = await evaluate(`document.documentElement.lang`);
    assert.equal(lang, 'es-ES', 'cookie de idioma se mantiene en login');
    await evaluate(`(() => { document.getElementById('email').value = 'juan.perez@alumno.com'; document.getElementById('password').value = 'juan123'; document.getElementById('loginSubmit').click(); return true; })()`);
    await waitFor(`location.pathname.endsWith('/index.php')`, 'panel');
    await waitFor(`!!document.querySelector('#resumenContent .card-grid')`, 'resumen');
    const es = await evaluate(`({ lang: document.documentElement.lang, nav: [...document.querySelectorAll('.nav-link')].map(a => a.textContent), cards: document.getElementById('resumenContent').innerText.slice(0, 200), title: document.title })`);
    assert.equal(es.lang, 'es-ES');
    assert.deepEqual(es.nav, ['Resumen', 'Tablero', 'Standup diario', 'Commits y PRs', 'Chat del equipo', 'Equipo y modo', 'Videollamada', 'Cierre de jornada']);
    assert.match(es.cards, /Sprint 03/);
    assert.match(es.title, /Resumen/);
    // Clic en EN dentro del panel
    await evaluate(`document.querySelector('.lang-switch a[hreflang="en"]').click()`);
    await waitFor(`document.documentElement.lang === 'en-GB'`, 'panel inglés');
    await waitFor(`!!document.querySelector('#resumenContent .card-grid')`, 'resumen EN');
    const en = await evaluate(`({ lang: document.documentElement.lang, nav: [...document.querySelectorAll('.nav-link')].map(a => a.textContent), cards: document.getElementById('resumenContent').innerText, footer: document.querySelector('.app-footer').innerText, current: document.querySelector('.lang-switch a[aria-current="true"]').textContent })`);
    assert.equal(en.lang, 'en-GB');
    assert.deepEqual(en.nav, ['Overview', 'Board', 'Daily standup', 'Commits and PRs', 'Team chat', 'Team and mode', 'Video call', 'Close the day']);
    assert.match(en.cards, /Sprint 03/);
    assert.match(en.cards, /Guided mode path|Next step/i);
    assert.match(en.footer, /Session protected/);
    assert.equal(en.current, 'EN');
    // Cambiar de vista en inglés: título dinámico traducido
    await evaluate(`document.querySelector('.nav-link[data-view="tablero"]').click()`);
    await waitFor(`!document.getElementById('view-tablero').hidden`, 'vista tablero EN');
    const board = await evaluate(`({ title: document.title, h2: document.getElementById('title-tablero').textContent, cols: [...document.querySelectorAll('#kanbanBoard .column-title')].map(x => x.textContent.replace(/\\s+/g, ' ').trim()) })`);
    assert.match(board.title, /^Board/);
    assert.match(board.h2, /Ticket board/);
    assert.ok(board.cols.some(c => /In progress/.test(c)), 'columna en inglés: ' + JSON.stringify(board.cols));
  });

  await test('inglés persiste al recargar y en logout; vuelta a catalán', async () => {
    await navigate(APP + '/index.php');
    await waitFor(`!!document.querySelector('#resumenContent .card-grid')`, 'panel EN recarga');
    assert.equal(await evaluate(`document.documentElement.lang`), 'en-GB');
    await evaluate(`document.getElementById('logoutButton').click()`);
    await waitFor(`location.pathname.endsWith('/login.php')`, 'logout');
    assert.equal(await evaluate(`document.documentElement.lang`), 'en-GB');
    assert.ok((await evaluate(`document.getElementById('loginSubmit').textContent`)).includes('Sign in'));
    await evaluate(`document.querySelector('.lang-switch a[hreflang="ca"]').click()`);
    await waitFor(`document.documentElement.lang === 'ca-ES'`, 'login catalán');
    assert.ok((await evaluate(`document.getElementById('loginSubmit').textContent`)).includes('Inicia la sessió'));
  });

  await test('reflow 320px en inglés y catalán sin scroll horizontal', async () => {
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 720, deviceScaleFactor: 1, mobile: true });
    await navigate(BASE + '/?lang=en');
    let r = await evaluate(`({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth })`);
    assert.ok(r.sw <= r.cw + 1, 'portada EN ' + JSON.stringify(r));
    await navigate(APP + '/login.php?rol=alumno');
    r = await evaluate(`({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth })`);
    assert.ok(r.sw <= r.cw + 1, 'login EN ' + JSON.stringify(r));
    await navigate(BASE + '/?lang=ca');
    r = await evaluate(`({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth })`);
    assert.ok(r.sw <= r.cw + 1, 'portada CA ' + JSON.stringify(r));
  });

  await test('sin errores JS ni CSP en el recorrido i18n', async () => {
    assert.deepEqual(exceptions, []);
    const relevant = consoleErrors.filter(x => !/favicon\.ico/.test(x));
    assert.deepEqual(relevant, []);
  });
} finally {
  try { if (ws) ws.close(); } catch {}
  chrome.kill();
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch {}
}
console.log(`\nRESULT: ${passed} passed, ${failures.length} failed`);
if (failures.length) { for (const f of failures) console.error('\n', f.name, '\n', f.error); process.exit(1); }
