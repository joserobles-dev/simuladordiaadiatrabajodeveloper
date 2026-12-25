import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { APP } from './config.mjs';
import { clearLoginThrottle, removeBackup } from './docker.mjs';

class Client {
  constructor() { this.jar = new Map([['simulador_lang', 'es']]); }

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

  async login(email, password) {
    const page = await this.req('/login.php?rol=alumno');
    const m = page.text.match(/name="csrf_token"\s+value="([0-9a-f]{64})"/);
    assert.ok(m, 'login csrf');
    const res = await this.req('/api.php?action=login', {
      method: 'POST',
      form: { csrf_token: m[1], email, password }
    });
    assert.equal(res.status, 200, `login ${email}: ${res.text}`);
  }
}

export async function resetToSeed({ keepBackup = false } = {}) {
  clearLoginThrottle();
  const client = new Client();
  await client.login('admin@alumno.com', 'admin123');
  const index = await client.req('/index.php');
  assert.equal(index.status, 200, 'index docente');
  const csrf = index.text.match(/<meta name="csrf-token" content="([0-9a-f]{64})">/);
  assert.ok(csrf, 'csrf docente');
  const res = await client.req('/api.php?action=reset_database', {
    method: 'POST',
    headers: { 'x-csrf-token': csrf[1] },
    json: { confirm: true }
  });
  assert.equal(res.status, 200, `reset_database: ${res.status} ${res.text}`);
  const backupName = res.data?.backup?.name;
  assert.ok(backupName, 'nombre de copia');
  if (!keepBackup) removeBackup(backupName);
  return backupName;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  resetToSeed().then(() => console.log('fresh seed OK')).catch(error => {
    console.error(error);
    process.exit(1);
  });
}
