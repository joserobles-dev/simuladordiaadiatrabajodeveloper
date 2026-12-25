import assert from 'node:assert/strict';
import { APP } from './config.mjs';
import { dbQuery, readBackup, removeBackup } from './docker.mjs';
import { resetToSeed } from './fresh-seed.mjs';

class Client {
  constructor(lang = 'es') { this.jar = new Map([['simulador_lang', lang]]); }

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
    try { data = text ? JSON.parse(text) : null; } catch {}
    return { status: res.status, headers: res.headers, text, data };
  }

  async api(action, { method = 'GET', json, csrf } = {}) {
    const headers = {};
    if (csrf) headers['x-csrf-token'] = csrf;
    return this.req(`/api.php?action=${encodeURIComponent(action)}`, { method, headers, json });
  }

  async login() {
    const page = await this.req('/login.php?rol=docente');
    const m = page.text.match(/name="csrf_token"\s+value="([0-9a-f]{64})"/);
    assert.ok(m, 'login csrf');
    const res = await this.req('/api.php?action=login', {
      method: 'POST',
      form: { csrf_token: m[1], email: 'admin@alumno.com', password: 'admin123' }
    });
    assert.equal(res.status, 200, res.text);
  }
}

function csrf(html) {
  const m = html.match(/<meta name="csrf-token" content="([0-9a-f]{64})">/);
  assert.ok(m, 'csrf meta');
  return m[1];
}

let backupName = '';
try {
  await resetToSeed();
  const teacher = new Client('es');
  await teacher.login();
  const idx = await teacher.req('/index.php');
  assert.equal(idx.status, 200);
  const token = csrf(idx.text);

  const ticket = await teacher.api('create_ticket', {
    method: 'POST', csrf: token,
    json: { title: 'MARCADOR-RESTAURACION-REAL', story_points: 2, status: 'todo' }
  });
  assert.equal(ticket.status, 201, ticket.text);
  const message = await teacher.api('send_message', {
    method: 'POST', csrf: token, json: { channel: 'general', body: 'MENSAJE-RESTAURACION-REAL' }
  });
  assert.equal(message.status, 201, message.text);

  const reset = await teacher.api('reset_database', { method: 'POST', csrf: token, json: { confirm: true } });
  assert.equal(reset.status, 200, reset.text);
  backupName = reset.data.backup.name;
  assert.ok(backupName, 'nombre de copia');
  const sql = readBackup(backupName);
  assert.ok(sql.includes('MARCADOR-RESTAURACION-REAL'), 'la copia incluye el ticket');
  assert.ok(sql.includes('MENSAJE-RESTAURACION-REAL'), 'la copia incluye el mensaje');

  const clean = await teacher.api('bootstrap');
  assert.equal(clean.status, 200, clean.text);
  assert.ok(!clean.data.data.tickets.some(t => t.title === 'MARCADOR-RESTAURACION-REAL'), 'tras el reinicio el marcador no está');
  const cleanMessages = await teacher.req('/api.php?action=messages&channel=general');
  assert.equal(cleanMessages.status, 200, cleanMessages.text);
  assert.ok(!cleanMessages.text.includes('MENSAJE-RESTAURACION-REAL'), 'tras el reinicio el mensaje no está');

  // Restauración real: se importa el volcado en la base de datos del contenedor.
  dbQuery(sql);

  const restored = await teacher.api('bootstrap');
  assert.equal(restored.status, 200, restored.text);
  assert.ok(restored.data.data.tickets.some(t => t.title === 'MARCADOR-RESTAURACION-REAL'), 'el ticket vuelve tras importar la copia');
  const restoredMessages = await teacher.req('/api.php?action=messages&channel=general');
  assert.equal(restoredMessages.status, 200, restoredMessages.text);
  assert.ok(restoredMessages.text.includes('MENSAJE-RESTAURACION-REAL'), 'el mensaje vuelve tras importar la copia');
  console.log('PASS restauración real de la copia SQL verificada');
} finally {
  if (backupName) {
    try { removeBackup(backupName); } catch {}
  }
  try {
    await resetToSeed();
  } catch (error) {
    console.error('No se pudo restaurar el seed final:', error);
    process.exitCode = 1;
  }
}
