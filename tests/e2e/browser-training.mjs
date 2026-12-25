import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { BASE, APP, CHROME, ORIGIN } from './config.mjs';
const PORT = 9249;
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'sim-training-chrome-'));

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
  await sleep(150);
}

async function setViewport(width, height) {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 600 });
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
  await waitFor(`document.getElementById('guideCard').hidden === false`, 'guía automática');
}

async function logout() {
  const guideCard = await evaluate(`document.getElementById('guideCard').hidden`);
  if (!guideCard) await evaluate(`document.getElementById('guideClose').click()`);
  await evaluate(`document.getElementById('logoutButton').click()`);
  await waitFor(`location.pathname.endsWith('/login.php')`, 'logout');
  await waitFor(`document.readyState === 'complete'`, 'login cargado');
}

async function finishGuideToOffer() {
  await waitFor(`document.getElementById('guideCard').hidden === false`, 'guía visible');
  for (let i = 0; i < 8; i++) {
    await evaluate(`document.getElementById('guideNext').click()`);
    await waitFor(`document.getElementById('guideProgress').textContent.includes(${JSON.stringify(' ' + (i + 2) + ' de 9')})`, 'paso ' + (i + 2));
  }
  await evaluate(`document.getElementById('guideNext').click()`);
  await waitFor(`document.getElementById('guideCard').hidden === true`, 'cierre guía');
  await waitFor(`document.getElementById('trainingOffer').hidden === false`, 'oferta de práctica');
}

async function trainingSnapshot() {
  return evaluate(`(() => {
    const card = document.getElementById('trainingCard');
    const offer = document.getElementById('trainingOffer');
    const active = document.activeElement;
    const dt = [...document.querySelectorAll('#trainingData dt')];
    return {
      cardOpen: !card.hidden,
      offerOpen: !offer.hidden,
      guideOpen: !document.getElementById('guideCard').hidden,
      badge: document.getElementById('trainingBadge').textContent,
      state: document.getElementById('trainingState').textContent,
      exampleHidden: document.getElementById('trainingExampleBadge').hidden,
      progress: document.getElementById('trainingProgress').textContent,
      title: document.getElementById('trainingTitle').textContent.trim(),
      instruction: document.getElementById('trainingInstruction').textContent,
      data: dt.map(d => ({ label: d.textContent, value: d.nextElementSibling.textContent })),
      feedback: document.getElementById('trainingFeedback').textContent,
      error: document.getElementById('trainingError').textContent,
      skipHidden: document.getElementById('trainingSkip').hidden,
      nextHidden: document.getElementById('trainingNext').hidden,
      count: document.getElementById('trainingSolvedCount').textContent,
      activeId: active && active.id || '',
      activeMode: active && active.getAttribute ? (active.getAttribute('data-mode') || '') : '',
      view: (document.querySelector('main .view:not([hidden])') || {}).getAttribute
        ? document.querySelector('main .view:not([hidden])').getAttribute('data-view') : null,
      highlights: [...document.querySelectorAll('.training-focus')].map(n => n.id),
      invalid: [...document.querySelectorAll('[aria-invalid="true"]')].map(n => n.id),
      cardText: card.innerText || ''
    };
  })()`);
}

async function skipUntil(predicateTitleKey, wantPending) {
  for (let i = 0; i < 190; i++) {
    const targetTitle = await evaluate(`window.I18n.t(${JSON.stringify(predicateTitleKey)})`);
    const pendingLabel = await evaluate(`window.I18n.t('training.pending_badge')`);
    const snap = await trainingSnapshot();
    if (snap.title === targetTitle && (!wantPending || snap.state === pendingLabel)) return snap;
    const before = snap.progress;
    const buttonId = snap.nextHidden ? 'trainingSkip' : 'trainingNext';
    await evaluate(`document.getElementById(${JSON.stringify(buttonId)}).click()`);
    await waitFor(`document.getElementById('trainingProgress').textContent !== ${JSON.stringify(before)}`, 'avanzar caso ' + (i + 1));
  }
  throw new Error('No se encontró el caso ' + predicateTitleKey + ' pendiente');
}

function parseCount(text) {
  const match = /(\d+)/.exec(text);
  return match ? Number(match[1]) : NaN;
}

try {
  await connect();
  await send('Network.setCookie', { name: 'simulador_lang', value: 'es', url: ORIGIN + '/', path: '/' });
  await navigate(APP + '/login.php?rol=alumno');
  await hookErrors();

  await test('Alumno: guía visible, oferta tras terminar y primer caso de ejemplo accesible', async () => {
    await login('juan.perez@alumno.com', 'juan123');
    const header = await evaluate(`(() => {
      const ids = ['guideButton', 'trainingButton', 'logoutButton'];
      const buttons = ids.map(id => {
        const b = document.getElementById(id);
        const r = b.getBoundingClientRect();
        return { id, text: b.textContent.trim(), hidden: b.hidden, inside: r.left >= 0 && r.right <= window.innerWidth && r.top >= 0, width: r.width, height: r.height, cls: b.className };
      });
      return {
        buttons,
        reactivateHidden: document.getElementById('guideReactivate').hidden,
        guideText: document.getElementById('guideButton').textContent.trim(),
        trainingText: document.getElementById('trainingButton').textContent.trim(),
        guideClass: document.getElementById('guideButton').className
      };
    })()`);
    assert.equal(header.guideText, 'Guía');
    assert.equal(header.trainingText, 'Práctica');
    assert.equal(header.reactivateHidden, true);
    assert.match(header.guideClass, /btn-guide/);
    assert.ok(header.buttons.every(b => !b.hidden && b.inside && b.width >= 24 && b.height >= 24), JSON.stringify(header.buttons));

    await finishGuideToOffer();
    const offer = await evaluate(`(() => ({
      title: document.getElementById('trainingOfferTitle').textContent,
      body: document.getElementById('trainingOfferBody').textContent,
      start: document.getElementById('trainingOfferStart').textContent.trim(),
      dismiss: document.getElementById('trainingOfferDismiss').textContent.trim(),
      active: document.activeElement && document.activeElement.id,
      role: document.getElementById('trainingOffer').getAttribute('role'),
      modal: document.getElementById('trainingOffer').getAttribute('aria-modal'),
      guideHidden: document.getElementById('guideCard').hidden
    }))()`);
    assert.equal(offer.role, 'dialog');
    assert.equal(offer.modal, 'false');
    assert.equal(offer.title, '¿Quieres practicar con un caso de ejemplo?');
    assert.match(offer.body, /Registrar el standup/);
    assert.match(offer.body, /ya estaba registrado/);
    assert.equal(offer.start, 'Practica el caso de ejemplo');
    assert.equal(offer.dismiss, 'Ahora no');
    assert.equal(offer.active, 'trainingOfferTitle');
    assert.equal(offer.guideHidden, true);

    await evaluate(`document.getElementById('trainingOfferStart').click()`);
    await waitFor(`document.getElementById('trainingCard').hidden === false`, 'tarjeta de práctica');
    const snap = await trainingSnapshot();
    assert.equal(snap.cardOpen, true);
    assert.equal(snap.offerOpen, false);
    assert.equal(snap.title, 'Registrar el standup');
    assert.equal(snap.progress, 'Caso 1 de 200');
    assert.equal(snap.badge, 'Entrenamiento');
    assert.equal(snap.state, 'En práctica');
    assert.equal(snap.exampleHidden, false);
    assert.equal(snap.count, 'Superados: 0');
    assert.equal(snap.nextHidden, true);
    assert.equal(snap.skipHidden, false);
    assert.equal(snap.activeId, 'trainingTitle');
    assert.equal(snap.view, 'standup');
    assert.deepEqual(snap.highlights, ['standupForm']);
    assert.match(snap.instruction, /Standup diario/);
    assert.match(snap.instruction, /formulario de standup diario/);
    const expectedYesterday = await evaluate(`window.I18n.t('training.standup_yesterday.1')`);
    const expectedToday = await evaluate(`window.I18n.t('training.standup_today.1')`);
    assert.deepEqual(snap.data, [
      { label: '¿Qué hiciste ayer?', value: expectedYesterday },
      { label: '¿Qué harás hoy?', value: expectedToday }
    ]);
    const aria = await evaluate(`(() => ({
      cardRole: document.getElementById('trainingCard').getAttribute('role'),
      modal: document.getElementById('trainingCard').getAttribute('aria-modal'),
      labelled: document.getElementById('trainingCard').getAttribute('aria-labelledby'),
      described: document.getElementById('trainingCard').getAttribute('aria-describedby'),
      feedbackRole: document.getElementById('trainingFeedback').getAttribute('role'),
      feedbackLive: document.getElementById('trainingFeedback').getAttribute('aria-live'),
      errorRole: document.getElementById('trainingError').getAttribute('role'),
      titleTab: document.getElementById('trainingTitle').getAttribute('tabindex'),
      buttonLabel: document.getElementById('trainingButton').getAttribute('aria-label'),
      buttonControls: document.getElementById('trainingButton').getAttribute('aria-controls')
    }))()`);
    assert.equal(aria.cardRole, 'dialog');
    assert.equal(aria.modal, 'false');
    assert.equal(aria.labelled, 'trainingTitle');
    assert.equal(aria.described, 'trainingInstruction');
    assert.equal(aria.feedbackRole, 'status');
    assert.equal(aria.feedbackLive, 'polite');
    assert.equal(aria.errorRole, 'alert');
    assert.equal(aria.titleTab, '-1');
    assert.match(aria.buttonLabel, /práctica/i);
    assert.equal(aria.buttonControls, 'trainingCard');
    assert.doesNotMatch(snap.cardText, /training\.|form\.|commits\.|standup\./);
    assert.deepEqual(await evaluate(`window.__errs || []`), []);
    assert.deepEqual(await evaluate(`window.__csp || []`), []);
  });

  await test('Catálogo de 200 casos variados y sin claves de traducción sin resolver', async () => {
    const catalog = await evaluate(`(() => {
      const all = window.TrainingCases.all();
      const counts = {};
      all.forEach(c => { counts[c.category] = (counts[c.category] || 0) + 1; });
      const ids = all.map(c => c.id);
      return {
        total: window.TrainingCases.total,
        count: window.TrainingCases.count,
        len: all.length,
        unique: new Set(ids).size,
        first: ids[0],
        roles: all.every(c => Array.isArray(c.roles) && c.roles.length > 0),
        counts
      };
    })()`);
    assert.equal(catalog.total, 200);
    assert.equal(catalog.count, 200);
    assert.equal(catalog.len, 200);
    assert.equal(catalog.unique, 200);
    assert.equal(catalog.first, 'case-001');
    assert.equal(catalog.roles, true);
    assert.deepEqual(catalog.counts, {
      create_ticket: 32, update_ticket_status: 18, assign_ticket: 14, standup: 22,
      create_commit: 24, sync_commit: 10, create_pr: 24, update_pr: 14,
      send_message: 20, set_own_mode: 8, set_member_mode: 8, close_day: 6
    });

    const texts = await evaluate(`(async () => {
      const data = await window.Api.bootstrap();
      const all = window.TrainingCases.all();
      const keyLike = /(?:^|\\s)(?:training|form|commits|chat|equipo|cierre|ticket_status|pr_status|mode|nav|channel|standup|common)\\.[a-z_0-9.]+/i;
      let feasible = 0, resolved = 0;
      const bad = [];
      all.forEach(spec => {
        if (!window.TrainingCases.isFeasible(spec, data)) return;
        feasible++;
        const r = window.TrainingCases.resolve(spec, data, { channel: 'general', messages: [] });
        if (!r) return;
        resolved++;
        [r.title, r.instruction, r.dataRows.map(x => x.label + ' ' + x.value).join(' ')].forEach(t => {
          if (keyLike.test(t)) bad.push(r.id + ': ' + t);
        });
      });
      return { feasible, resolved, bad };
    })()`);
    assert.ok(texts.feasible > 100, 'casos factibles ' + texts.feasible);
    assert.ok(texts.resolved >= 90, 'casos resueltos ' + texts.resolved);
    assert.deepEqual(texts.bad, []);
  });

  await test('Corrección al equivocarse, superación del caso y guardado del progreso por usuario', async () => {
    const before = await trainingSnapshot();
    const expectedYesterday = before.data[0].value;
    const expectedToday = before.data[1].value;
    await evaluate(`(() => {
      document.getElementById('yesterdayText').value = 'Texto equivocado';
      document.getElementById('todayText').value = 'Otro texto';
      document.getElementById('blockerText').value = '';
      document.getElementById('blockedTicket').value = '';
      document.getElementById('standupForm').requestSubmit();
      return true;
    })()`);
    await waitFor(`document.getElementById('trainingError').textContent !== ''`, 'error de corrección');
    let snap = await trainingSnapshot();
    assert.equal(snap.error, `Casi. En «¿Qué hiciste ayer?» el caso pide «${expectedYesterday}» y has puesto «Texto equivocado». Corrígelo y vuelve a intentarlo.`);
    assert.equal(snap.feedback, '');
    assert.equal(snap.activeId, 'yesterdayText');
    assert.deepEqual(snap.invalid, ['yesterdayText']);
    assert.equal(snap.state, 'En práctica');
    assert.equal(snap.nextHidden, true);
    const afterWrong = await evaluate(`window.Api.bootstrap().then(d => ({ checkin: d.today_checkin, alertHidden: document.getElementById('appAlert').hidden, standups: document.querySelectorAll('#standupList .item').length }))`);
    assert.equal(afterWrong.checkin, null);
    assert.equal(afterWrong.alertHidden, true);
    assert.equal(afterWrong.standups, 0);

    await evaluate(`(() => {
      document.getElementById('yesterdayText').value = ${JSON.stringify(expectedYesterday)};
      document.getElementById('todayText').value = ${JSON.stringify(expectedToday)};
      document.getElementById('blockerText').value = '';
      document.getElementById('blockedTicket').value = '';
      document.getElementById('standupForm').requestSubmit();
      return true;
    })()`);
    await waitFor(`document.getElementById('trainingState').textContent === '¡Caso superado!'`, 'caso superado');
    await waitFor(`document.getElementById('trainingNext').hidden === false`, 'botón siguiente visible');
    snap = await trainingSnapshot();
    assert.equal(snap.error, '');
    assert.equal(snap.feedback, '¡Muy bien! El caso está resuelto. Pulsa «Siguiente caso» para continuar.');
    assert.equal(snap.count, 'Superados: 1');
    assert.equal(snap.skipHidden, true);
    assert.equal(snap.nextHidden, false);
    assert.equal(snap.activeId, 'trainingNext');
    assert.deepEqual(snap.invalid, []);
    const boot = await evaluate(`window.Api.bootstrap()`);
    assert.equal(boot.today_checkin.yesterday_text, expectedYesterday);
    assert.equal(boot.today_checkin.today_text, expectedToday);
    const stored = await evaluate(`(() => {
      const raw = localStorage.getItem('sim-training-v1:' + ${JSON.stringify(boot.user.id)});
      return { raw: raw ? JSON.parse(raw) : null, legacy: localStorage.getItem('sim-training-v1') };
    })()`);
    assert.equal(stored.raw.lastId, 'case-001');
    assert.equal(stored.raw.solved['case-001'], true);
    assert.equal(stored.legacy, null);
  });

  await test('Siguiente caso: corrección de ticket, acción equivocada, acierto y «Otro caso»', async () => {
    await evaluate(`document.getElementById('trainingNext').click()`);
    await waitFor(`document.getElementById('trainingProgress').textContent === 'Caso 3 de 200'`, 'caso 3');
    let snap = await trainingSnapshot();
    assert.equal(snap.title, 'Asignar un ticket');
    assert.equal(snap.state, 'En práctica');
    assert.equal(snap.error, '');
    assert.equal(snap.activeId, 'trainingTitle');
    assert.equal(snap.view, 'tablero');
    assert.equal(snap.highlights.length, 1);
    assert.match(snap.highlights[0], /^ticket-assignee-\d+$/);
    const targetId = snap.highlights[0];
    const ticketId = Number(targetId.replace('ticket-assignee-', ''));
    const rowByLabel = label => (snap.data.find(row => row.label === label) || {}).value;
    const ticketLabel = rowByLabel('Ticket');
    const code = /T-\d+/.exec(ticketLabel)[0];
    const assigneeLabel = rowByLabel('Responsable');
    assert.ok(code && assigneeLabel);

    const beforeTickets = await evaluate(`window.Api.bootstrap().then(d => d.tickets)`);
    const otherForm = await evaluate(`(() => {
      const form = [...document.querySelectorAll('.ticket-form')].find(f => Number(f.getAttribute('data-ticket-id')) !== ${ticketId});
      if (!form) return null;
      const id = Number(form.getAttribute('data-ticket-id'));
      const select = form.querySelector('select[name="assignee_id"]');
      select.value = '';
      form.requestSubmit();
      return id;
    })()`);
    assert.ok(otherForm, 'otro ticket disponible');
    await waitFor(`document.getElementById('trainingError').textContent !== ''`, 'error de ticket');
    snap = await trainingSnapshot();
    assert.equal(snap.error, `Ese no es el ticket del caso. Busca el ticket ${code} en el tablero.`);
    assert.equal(snap.activeId, targetId);
    assert.deepEqual(snap.invalid, [targetId]);
    assert.equal(snap.state, 'En práctica');
    const afterOther = await evaluate(`window.Api.bootstrap().then(d => d.tickets)`);
    assert.deepEqual(afterOther, beforeTickets, 'el envío equivocado no debe modificar tickets');

    // Acción equivocada: intentar crear un ticket mientras el caso pide asignar
    await evaluate(`(() => {
      document.getElementById('toggleTicketForm').click();
      const form = document.getElementById('ticketForm');
      document.getElementById('ticketTitle').value = 'Ticket que no toca';
      document.getElementById('ticketPoints').value = '3';
      document.getElementById('ticketStatus').value = 'todo';
      document.getElementById('ticketAssignee').value = '';
      document.getElementById('ticketCriteria').value = 'Criterio de prueba';
      form.requestSubmit();
      return true;
    })()`);
    await waitFor(`document.getElementById('trainingError').textContent.includes('no es el del caso')`, 'error de acción');
    snap = await trainingSnapshot();
    assert.equal(snap.error, 'Este formulario no es el del caso. Vuelve a leer la instrucción y usa el formulario o botón indicado.');
    assert.equal(snap.state, 'En práctica');
    assert.equal(snap.activeId, targetId);
    const afterWrongAction = await evaluate(`window.Api.bootstrap().then(d => ({ hasNew: d.tickets.some(t => t.title === 'Ticket que no toca'), alertHidden: document.getElementById('appAlert').hidden }))`);
    assert.equal(afterWrongAction.hasNew, false);
    assert.equal(afterWrongAction.alertHidden, true);
    await evaluate(`document.getElementById('cancelTicketForm').click()`);
    await waitFor(`document.getElementById('newTicketPanel').hidden === true`, 'cerrar panel tickets');

    await evaluate(`(() => {
      const form = document.querySelector('.ticket-form[data-ticket-id="${ticketId}"]');
      const select = form.querySelector('select[name="assignee_id"]');
      const option = [...select.options].find(o => o.textContent.trim() === ${JSON.stringify(assigneeLabel)});
      if (!option) return false;
      select.value = option.value;
      form.requestSubmit();
      return true;
    })()`);
    await waitFor(`document.getElementById('trainingState').textContent === '¡Caso superado!'`, 'asignación superada');
    await waitFor(`document.getElementById('trainingNext').hidden === false`, 'siguiente visible');
    snap = await trainingSnapshot();
    assert.equal(snap.error, '');
    assert.equal(snap.feedback, '¡Muy bien! El caso está resuelto. Pulsa «Siguiente caso» para continuar.');
    assert.equal(snap.count, 'Superados: 2');
    assert.equal(snap.activeId, 'trainingNext');
    const assigned = await evaluate(`window.Api.bootstrap().then(d => {
      const ticket = d.tickets.find(t => Number(t.id) === ${ticketId});
      const label = ${JSON.stringify(assigneeLabel)};
      if (label === window.I18n.t('form.unassigned')) return { ticket, expectedId: null };
      const member = d.team.find(m => m.name === label);
      return { ticket, expectedId: member ? Number(member.id) : -1 };
    })`);
    assert.equal(assigned.ticket.assignee_id, assigned.expectedId);

    // «Otro caso» avanza sin dejar el caso pendiente como superado
    await evaluate(`document.getElementById('trainingNext').click()`);
    await waitFor(`document.getElementById('trainingProgress').textContent !== 'Caso 3 de 200'`, 'siguiente tras caso 3');
    const beforeSkip = await trainingSnapshot();
    const progressBefore = beforeSkip.progress;
    const countBefore = parseCount(beforeSkip.count);
    await evaluate(`document.getElementById('trainingSkip').click()`);
    await waitFor(`document.getElementById('trainingProgress').textContent !== ${JSON.stringify(progressBefore)}`, 'caso saltado');
    const afterSkip = await trainingSnapshot();
    assert.notEqual(afterSkip.progress, progressBefore);
    assert.ok(parseCount(afterSkip.count) >= countBefore);
    assert.equal(afterSkip.error, '');
  });

  await test('Modo propio: clic equivocado, corrección y cambio real de modo', async () => {
    const snap = await skipUntil('training.title.set_own_mode', true);
    assert.equal(snap.view, 'equipo');
    assert.deepEqual(snap.highlights, ['modeControls']);
    const modeRow = snap.data.find(row => row.label === 'Modo');
    assert.equal(modeRow.value, 'Modo libre');
    const before = await evaluate(`window.Api.bootstrap().then(d => ({ mode: d.user.learning_mode, count: document.getElementById('trainingSolvedCount').textContent }))`);
    assert.equal(before.mode, 'guided');
    const countBefore = parseCount(before.count);

    await evaluate(`document.querySelector('#modeControls .mode-btn[data-mode="guided"]').click()`);
    await waitFor(`document.getElementById('trainingError').textContent !== ''`, 'error de modo');
    let after = await trainingSnapshot();
    assert.equal(after.error, 'Para este caso el modo debe ser «Modo libre».');
    assert.equal(after.state, 'En práctica');
    assert.equal(after.activeMode, 'free');
    assert.equal(await evaluate(`window.Api.bootstrap().then(d => d.user.learning_mode)`), 'guided');

    await evaluate(`document.querySelector('#modeControls .mode-btn[data-mode="free"]').click()`);
    await waitFor(`document.getElementById('trainingState').textContent === '¡Caso superado!'`, 'modo superado');
    await waitFor(`document.getElementById('trainingNext').hidden === false`, 'siguiente visible modo');
    after = await trainingSnapshot();
    assert.equal(after.error, '');
    assert.equal(after.feedback, '¡Muy bien! El caso está resuelto. Pulsa «Siguiente caso» para continuar.');
    assert.equal(after.count, `Superados: ${countBefore + 1}`);
    assert.equal(after.activeId, 'trainingNext');
    assert.equal(await evaluate(`window.Api.bootstrap().then(d => d.user.learning_mode)`), 'free');
  });

  await test('Persistencia tras recargar, oferta con caso ya registrado y «Empezar de nuevo»', async () => {
    const beforeReload = await trainingSnapshot();
    const userId = await evaluate(`window.Api.bootstrap().then(d => d.user.id)`);
    await send('Page.reload');
    await waitFor(`!!document.querySelector('#resumenContent .card-grid')`, 'panel recargado');
    await waitFor(`document.getElementById('guideCard').hidden === false`, 'guía tras recargar');
    await hookErrors();
    assert.equal(await evaluate(`document.getElementById('trainingCard').hidden`), true);
    await evaluate(`document.getElementById('trainingButton').click()`);
    await waitFor(`document.getElementById('trainingCard').hidden === false`, 'práctica reabierta');
    let snap = await trainingSnapshot();
    assert.equal(snap.progress, beforeReload.progress);
    assert.equal(snap.title, beforeReload.title);
    assert.equal(snap.state, '¡Caso superado!');
    assert.equal(snap.count, beforeReload.count);
    assert.equal(snap.nextHidden, false);
    assert.equal(snap.activeId, 'trainingTitle');
    await evaluate(`document.getElementById('trainingClose').click()`);
    await waitFor(`document.getElementById('trainingCard').hidden === true`, 'cerrar práctica');
    assert.equal(await evaluate(`document.activeElement && document.activeElement.id`), 'trainingButton');

    // Vaciar el progreso local para comprobar que un caso ya registrado en el servidor no rompe
    await evaluate(`localStorage.removeItem(${JSON.stringify('sim-training-v1:' + userId)})`);
    await send('Page.reload');
    await waitFor(`!!document.querySelector('#resumenContent .card-grid')`, 'panel recargado 2');
    await waitFor(`document.getElementById('guideCard').hidden === false`, 'guía tras recargar 2');
    await hookErrors();
    await finishGuideToOffer();
    await evaluate(`document.getElementById('trainingOfferStart').click()`);
    await waitFor(`document.getElementById('trainingCard').hidden === false`, 'práctica ya registrada');
    await waitFor(`document.getElementById('trainingState').textContent === '¡Caso superado!'`, 'estado superado ya registrado');
    snap = await trainingSnapshot();
    assert.equal(snap.title, 'Registrar el standup');
    assert.equal(snap.progress, 'Caso 1 de 200');
    assert.equal(snap.error, '');
    assert.match(snap.feedback, /ya estaba registrado/);
    assert.equal(snap.count, 'Superados: 1');
    assert.equal(snap.nextHidden, false);
    assert.equal(snap.skipHidden, true);
    const checkin = await evaluate(`window.Api.bootstrap().then(d => d.today_checkin)`);
    assert.equal(checkin.yesterday_text, await evaluate(`window.I18n.t('training.standup_yesterday.1')`));
    assert.equal(checkin.today_text, await evaluate(`window.I18n.t('training.standup_today.1')`));

    await evaluate(`document.getElementById('trainingNext').click()`);
    await waitFor(`document.getElementById('trainingProgress').textContent !== 'Caso 1 de 200'`, 'siguiente tras ya registrado');
    snap = await trainingSnapshot();
    assert.equal(snap.count, 'Superados: 1');
    assert.equal(snap.state, 'En práctica');

    await evaluate(`document.getElementById('trainingRestart').click()`);
    await waitFor(`document.getElementById('trainingProgress').textContent === 'Caso 1 de 200'`, 'reinicio');
    await waitFor(`document.getElementById('trainingState').textContent === '¡Caso superado!'`, 'reinicio con ya registrado');
    snap = await trainingSnapshot();
    assert.equal(snap.count, 'Superados: 1');
    assert.match(snap.feedback, /ya estaba registrado/);
    assert.equal(snap.error, '');
    const stored = await evaluate(`JSON.parse(localStorage.getItem(${JSON.stringify('sim-training-v1:' + userId)}))`);
    assert.deepEqual(Object.keys(stored.solved), ['case-001']);
    await evaluate(`document.getElementById('trainingClose').click()`);
    await waitFor(`document.getElementById('trainingCard').hidden === true`, 'cerrar práctica final');
  });

  await test('Caso de mensaje ya registrado al cambiar de canal: se marca superado sin duplicar', async () => {
    const setup = await evaluate(`(async () => {
      const data = await window.Api.bootstrap();
      const all = window.TrainingCases.all();
      let current = null;
      for (const spec of all) {
        if (spec.category !== 'send_message') continue;
        if (!window.TrainingCases.isFeasible(spec, data)) continue;
        const resolved = window.TrainingCases.resolve(spec, data, { channel: 'general', messages: [] });
        if (!resolved || resolved.already) continue;
        if (resolved.expected.channel === 'general') continue;
        current = resolved;
        break;
      }
      if (!current) return { error: 'sin caso de mensaje' };
      const before = await window.Api.messages(current.expected.channel);
      const existing = before.messages.some(m => Number(m.user_id) === Number(data.user.id) && String(m.body).trim() === current.expected.body);
      if (!existing) await window.Api.sendMessage(current.expected.channel, current.expected.body);
      const after = await window.Api.messages(current.expected.channel);
      const key = 'sim-training-v1:' + data.user.id;
      const stored = JSON.parse(localStorage.getItem(key) || '{"solved":{},"lastId":null}');
      stored.lastId = current.id;
      localStorage.setItem(key, JSON.stringify(stored));
      const count = after.messages.filter(m => Number(m.user_id) === Number(data.user.id) && String(m.body).trim() === current.expected.body).length;
      return { id: current.id, channel: current.expected.channel, body: current.expected.body, count, userId: data.user.id };
    })()`);
    assert.ok(setup && setup.id, JSON.stringify(setup));
    assert.ok(setup.count >= 1);

    await send('Page.reload');
    await waitFor(`!!document.querySelector('#resumenContent .card-grid')`, 'panel recargado mensaje');
    await waitFor(`document.getElementById('guideCard').hidden === false`, 'guía tras recargar mensaje');
    await hookErrors();
    await evaluate(`document.getElementById('trainingButton').click()`);
    await waitFor(`document.getElementById('trainingCard').hidden === false`, 'práctica mensaje');
    await waitFor(`document.getElementById('trainingTitle').textContent === window.I18n.t('training.title.send_message')`, 'caso de mensaje');
    let snap = await trainingSnapshot();
    assert.equal(snap.state, 'En práctica');
    assert.equal(snap.error, '');
    assert.equal(snap.highlights.includes('chatChannel'), true);
    const countBefore = parseCount(snap.count);

    const changed = await evaluate(`(() => {
      const select = document.getElementById('chatChannel');
      const option = [...select.options].find(o => o.value === ${JSON.stringify(setup.channel)});
      if (!option) return false;
      select.value = option.value;
      select.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()`);
    assert.equal(changed, true);
    await waitFor(`document.getElementById('trainingState').textContent === '¡Caso superado!'`, 'mensaje ya registrado superado');
    await waitFor(`document.getElementById('trainingNext').hidden === false`, 'siguiente visible mensaje');
    snap = await trainingSnapshot();
    assert.equal(snap.error, '');
    assert.match(snap.feedback, /ya estaba registrado/);
    assert.equal(parseCount(snap.count), countBefore + 1);
    assert.equal(snap.skipHidden, true);
    assert.equal(snap.activeId, 'trainingNext');
    const after = await evaluate(`window.Api.messages(${JSON.stringify(setup.channel)})`);
    const duplicates = (after.messages || []).filter(m => Number(m.user_id) === Number(setup.userId) && String(m.body).trim() === setup.body).length;
    assert.equal(duplicates, setup.count, 'no se duplica el mensaje');
    await evaluate(`document.getElementById('trainingClose').click()`);
    await waitFor(`document.getElementById('trainingCard').hidden === true`, 'cerrar práctica mensaje');
  });

  await test('Reactivar la guía desde la cabecera tras desactivarla', async () => {
    await evaluate(`document.getElementById('guideButton').click()`);
    await waitFor(`document.getElementById('guideCard').hidden === false`, 'abrir guía');
    await evaluate(`document.getElementById('guidePref').click()`);
    await waitFor(`document.getElementById('guideReactivate').hidden === false`, 'botón reactivar visible');
    await waitFor(`/Guía automática desactivada/.test(document.getElementById('appStatus').textContent)`, 'estado desactivada');
    assert.equal(await evaluate(`window.Api.bootstrap().then(d => d.user.assistant_enabled)`), 0);
    assert.equal(await evaluate(`document.getElementById('guideAutoNote').hidden`), false);
    await evaluate(`document.getElementById('guideClose').click()`);
    await waitFor(`document.getElementById('guideCard').hidden === true`, 'cerrar guía');
    assert.equal(await evaluate(`document.getElementById('guideReactivate').hidden`), false);
    await evaluate(`document.getElementById('guideReactivate').click()`);
    await waitFor(`/Guía automática activada/.test(document.getElementById('appStatus').textContent)`, 'estado activada');
    await waitFor(`document.getElementById('guideReactivate').hidden === true`, 'botón reactivar oculto');
    assert.equal(await evaluate(`window.Api.bootstrap().then(d => d.user.assistant_enabled)`), 1);
    assert.equal(await evaluate(`document.activeElement && document.activeElement.id`), 'guideButton');
    await send('Page.reload');
    await waitFor(`document.getElementById('guideCard') && document.getElementById('guideCard').hidden === false`, 'guía automática de nuevo');
    await hookErrors();
    await evaluate(`document.getElementById('guideClose').click()`);
    await waitFor(`document.getElementById('guideCard').hidden === true`, 'cerrar guía automática');
  });

  await test('Docente: práctica propia, corrección de miembro y cambio aplicado', async () => {
    await logout();
    await login('admin@alumno.com', 'admin123');
    await finishGuideToOffer();
    const offerBody = await evaluate(`document.getElementById('trainingOfferBody').textContent`);
    assert.match(offerBody, /Registrar el standup/);
    await evaluate(`document.getElementById('trainingOfferStart').click()`);
    await waitFor(`document.getElementById('trainingCard').hidden === false`, 'práctica docente');
    let snap = await trainingSnapshot();
    assert.equal(snap.title, 'Registrar el standup');
    assert.equal(snap.progress, 'Caso 1 de 200');
    assert.equal(snap.state, 'En práctica');
    assert.equal(snap.count, 'Superados: 0', 'el progreso del alumnado no se mezcla con el del profesorado');
    assert.equal(snap.activeId, 'trainingTitle');

    snap = await skipUntil('training.title.set_member_mode', true);
    assert.equal(snap.view, 'equipo');
    assert.match(snap.highlights[0], /^member-mode-\d+$/);
    const rowValue = label => (snap.data.find(row => row.label === label) || {}).value;
    const person = rowValue('Persona');
    const modeLabel = rowValue('Modo');
    const lockLabel = rowValue('Bloqueo');
    assert.ok(person && modeLabel && lockLabel);
    const targetUserId = Number(snap.highlights[0].replace('member-mode-', ''));
    const expectedLock = lockLabel === 'activado';
    const teamBefore = await evaluate(`window.Api.bootstrap().then(d => d.team)`);
    const wrongId = (teamBefore.find(m => Number(m.id) !== targetUserId) || {}).id;
    assert.ok(wrongId);

    // Formulario de otra persona: error de persona y sin cambios
    await evaluate(`(() => {
      const form = document.querySelector('.member-form[data-user-id="${wrongId}"]');
      const select = form.querySelector('select[name="mode"]');
      select.value = select.value === 'guided' ? 'free' : 'guided';
      form.requestSubmit();
      return true;
    })()`);
    await waitFor(`document.getElementById('trainingError').textContent !== ''`, 'error de miembro');
    snap = await trainingSnapshot();
    assert.equal(snap.error, `Este caso es sobre «${person}». Usa el formulario de esa persona en la lista.`);
    assert.equal(snap.activeId, `member-mode-${targetUserId}`);
    assert.deepEqual(snap.invalid, [`member-mode-${targetUserId}`]);
    assert.equal(snap.state, 'En práctica');
    const teamAfterWrong = await evaluate(`window.Api.bootstrap().then(d => d.team)`);
    assert.deepEqual(teamAfterWrong, teamBefore, 'el envío a otra persona no cambia nada');

    const countBeforeSolve = parseCount((await trainingSnapshot()).count);

    // Formulario correcto: datos exactos del caso
    const filled = await evaluate(`(() => {
      const article = [...document.querySelectorAll('#teamList article')].find(a => {
        const title = a.querySelector('.item-title');
        return title && title.textContent.trim() === ${JSON.stringify(person)};
      });
      if (!article) return false;
      const form = article.querySelector('.member-form');
      const select = form.querySelector('select[name="mode"]');
      const option = [...select.options].find(o => o.textContent.trim() === ${JSON.stringify(modeLabel)});
      if (!option) return false;
      select.value = option.value;
      form.querySelector('input[name="lock"]').checked = ${expectedLock ? 'true' : 'false'};
      form.requestSubmit();
      return true;
    })()`);
    assert.equal(filled, true);
    await waitFor(`document.getElementById('trainingState').textContent === '¡Caso superado!'`, 'miembro superado');
    await waitFor(`document.getElementById('trainingNext').hidden === false`, 'siguiente visible docente');
    snap = await trainingSnapshot();
    assert.equal(snap.error, '');
    assert.equal(snap.feedback, '¡Muy bien! El caso está resuelto. Pulsa «Siguiente caso» para continuar.');
    assert.equal(snap.count, `Superados: ${countBeforeSolve + 1}`);
    assert.equal(snap.activeId, 'trainingNext');
    const member = await evaluate(`window.Api.bootstrap().then(d => d.team.find(m => Number(m.id) === ${targetUserId}))`);
    assert.equal(member.learning_mode, modeLabel === 'Libre' ? 'free' : 'guided');
    assert.equal(Boolean(Number(member.mode_locked_by_teacher)), expectedLock);
  });

  await test('Móvil 320 px: cabecera, tarjeta de práctica y oferta sin desbordamiento', async () => {
    await setViewport(320, 640);
    let metrics = await evaluate(`(() => {
      const card = document.getElementById('trainingCard');
      const r = card.getBoundingClientRect();
      const buttons = [...card.querySelectorAll('button')].filter(b => !b.hidden).map(b => {
        const br = b.getBoundingClientRect();
        return { id: b.id, inside: br.left >= r.left - 0.5 && br.right <= r.right + 0.5 && br.width >= 24 && br.height >= 24 };
      });
      const headerButtons = ['guideButton', 'trainingButton', 'logoutButton'].map(id => {
        const b = document.getElementById(id);
        const br = b.getBoundingClientRect();
        return { id, visible: !b.hidden, inside: br.left >= 0 && br.right <= 320 && br.width >= 24 };
      });
      return {
        scrollWidth: document.documentElement.scrollWidth,
        bodyScrollWidth: document.body.scrollWidth,
        innerWidth: window.innerWidth,
        rect: { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height },
        innerOverflow: card.scrollWidth - card.clientWidth,
        buttons,
        headerButtons,
        dataOverflow: [...document.querySelectorAll('#trainingData dd')].some(dd => dd.scrollWidth > dd.clientWidth + 1)
      };
    })()`);
    assert.ok(metrics.scrollWidth <= 320, 'scrollWidth ' + metrics.scrollWidth);
    assert.ok(metrics.bodyScrollWidth <= 320, 'bodyScrollWidth ' + metrics.bodyScrollWidth);
    assert.ok(metrics.rect.left >= 0 && metrics.rect.right <= 320, 'tarjeta dentro del ancho ' + JSON.stringify(metrics.rect));
    assert.ok(metrics.rect.top >= 0 && metrics.rect.bottom <= 640, 'tarjeta dentro del alto ' + JSON.stringify(metrics.rect));
    assert.ok(metrics.innerOverflow <= 1, 'sin scroll horizontal interno ' + metrics.innerOverflow);
    assert.ok(metrics.buttons.length >= 2 && metrics.buttons.every(b => b.inside), JSON.stringify(metrics.buttons));
    assert.ok(metrics.headerButtons.every(b => b.visible && b.inside), JSON.stringify(metrics.headerButtons));
    assert.equal(metrics.dataOverflow, false);

    await evaluate(`document.getElementById('trainingClose').click()`);
    await waitFor(`document.getElementById('trainingCard').hidden === true`, 'cerrar práctica móvil');
    await evaluate(`document.getElementById('guideButton').click()`);
    await waitFor(`document.getElementById('guideCard').hidden === false`, 'guía móvil');
    await finishGuideToOffer();
    metrics = await evaluate(`(() => {
      const offer = document.getElementById('trainingOffer');
      const r = offer.getBoundingClientRect();
      const buttons = [...offer.querySelectorAll('button')].filter(b => !b.hidden).map(b => {
        const br = b.getBoundingClientRect();
        return { id: b.id, inside: br.left >= r.left - 0.5 && br.right <= r.right + 0.5 && br.width >= 24 && br.height >= 24 };
      });
      return {
        scrollWidth: document.documentElement.scrollWidth,
        rect: { left: r.left, right: r.right, top: r.top, bottom: r.bottom },
        innerOverflow: offer.scrollWidth - offer.clientWidth,
        buttons,
        active: document.activeElement && document.activeElement.id
      };
    })()`);
    assert.ok(metrics.scrollWidth <= 320, 'scrollWidth oferta ' + metrics.scrollWidth);
    assert.ok(metrics.rect.left >= 0 && metrics.rect.right <= 320 && metrics.rect.top >= 0 && metrics.rect.bottom <= 640, JSON.stringify(metrics.rect));
    assert.ok(metrics.innerOverflow <= 1);
    assert.ok(metrics.buttons.every(b => b.inside), JSON.stringify(metrics.buttons));
    assert.equal(metrics.active, 'trainingOfferTitle');
    await evaluate(`document.getElementById('trainingOfferDismiss').click()`);
    await waitFor(`document.getElementById('trainingOffer').hidden === true`, 'cerrar oferta móvil');
    await setViewport(1280, 900);
  });

  await test('Idiomas inglés y catalán en el modo práctica', async () => {
    const solvedExpected = await evaluate(`window.Api.bootstrap().then(d => {
      const raw = localStorage.getItem('sim-training-v1:' + d.user.id);
      return raw ? Object.keys((JSON.parse(raw) || {}).solved || {}).length : 0;
    })`);
    assert.ok(solvedExpected >= 1, 'progreso docente persistido ' + solvedExpected);
    await navigate(APP + '/index.php?lang=en');
    await waitFor(`document.getElementById('guideCard').hidden === false`, 'guía inglés');
    await hookErrors();
    let labels = await evaluate(`({
      lang: document.documentElement.lang,
      guide: document.getElementById('guideButton').textContent.trim(),
      training: document.getElementById('trainingButton').textContent.trim(),
      close: document.getElementById('guideClose').textContent.trim()
    })`);
    assert.equal(labels.lang, 'en-GB');
    assert.equal(labels.guide, 'Guide');
    assert.equal(labels.training, 'Practice');
    await evaluate(`document.getElementById('guideClose').click()`);
    await waitFor(`document.getElementById('guideCard').hidden === true`, 'cerrar guía inglés');
    await evaluate(`document.getElementById('trainingButton').click()`);
    await waitFor(`document.getElementById('trainingCard').hidden === false`, 'práctica inglés');
    let snap = await trainingSnapshot();
    const enTitle = await evaluate(`window.I18n.t('training.title.set_member_mode')`);
    assert.equal(snap.title, enTitle);
    assert.equal(snap.badge, 'Training');
    assert.equal(snap.state, 'Case completed!');
    assert.equal(snap.count, `Completed: ${solvedExpected}`);
    assert.equal(snap.feedback, await evaluate(`window.I18n.t('training.already_done')`));
    assert.match(snap.feedback, /already recorded/);
    assert.equal(snap.nextHidden, false);
    assert.doesNotMatch(snap.cardText, /training\.|equipo\.|mode\./);
    await evaluate(`document.getElementById('trainingClose').click()`);
    await waitFor(`document.getElementById('trainingCard').hidden === true`, 'cerrar práctica inglés');

    await navigate(APP + '/index.php?lang=ca');
    await waitFor(`document.getElementById('guideCard').hidden === false`, 'guía catalán');
    await hookErrors();
    labels = await evaluate(`({
      lang: document.documentElement.lang,
      guide: document.getElementById('guideButton').textContent.trim(),
      training: document.getElementById('trainingButton').textContent.trim()
    })`);
    assert.equal(labels.lang, 'ca-ES');
    assert.equal(labels.guide, 'Guia');
    assert.equal(labels.training, 'Pràctica');
    await evaluate(`document.getElementById('guideClose').click()`);
    await waitFor(`document.getElementById('guideCard').hidden === true`, 'cerrar guía catalán');
    await evaluate(`document.getElementById('trainingButton').click()`);
    await waitFor(`document.getElementById('trainingCard').hidden === false`, 'práctica catalán');
    snap = await trainingSnapshot();
    assert.equal(snap.title, await evaluate(`window.I18n.t('training.title.set_member_mode')`));
    assert.equal(snap.badge, 'Entrenament');
    assert.equal(snap.state, 'Cas superat!');
    assert.equal(snap.count, `Superats: ${solvedExpected}`);
    assert.equal(snap.feedback, await evaluate(`window.I18n.t('training.already_done')`));
    assert.match(snap.feedback, /ja estava registrat/);
    assert.doesNotMatch(snap.cardText, /training\.|equipo\.|mode\./);
    await evaluate(`document.getElementById('trainingClose').click()`);
    await waitFor(`document.getElementById('trainingCard').hidden === true`, 'cerrar práctica catalán');
  });

  await test('Sin errores JS, CSP ni peticiones fallidas durante todo el recorrido', async () => {
    const errs = await evaluate(`window.__errs || []`);
    assert.deepEqual(errs, []);
    assert.deepEqual(exceptions, []);
    const relevant = consoleErrors.filter(e => !/favicon/i.test(e));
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
