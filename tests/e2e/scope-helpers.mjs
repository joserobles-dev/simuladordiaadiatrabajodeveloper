import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { APP } from './config.mjs';

/** Cliente HTTP minimo con cookies y CSRF, usado por las suites de alcance. */
export class Client {
  constructor(lang = 'es') {
    this.jar = new Map([['simulador_lang', lang]]);
  }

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
      body: opts.json !== undefined
        ? JSON.stringify(opts.json)
        : (opts.form ? new URLSearchParams(opts.form).toString() : undefined),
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
    try { data = text ? JSON.parse(text) : null; } catch { /* HTML o vacio */ }
    return { status: res.status, headers: res.headers, text, data };
  }

  async api(action, { method = 'GET', json, csrf, params, form } = {}) {
    let url = `/api.php?action=${encodeURIComponent(action)}`;
    if (params) {
      for (const [k, v] of Object.entries(params)) {
        url += `&${encodeURIComponent(k)}=${encodeURIComponent(v)}`;
      }
    }
    const headers = {};
    if (csrf) headers['x-csrf-token'] = csrf;
    return this.req(url, { method, headers, json, form });
  }

  async csrfFrom(url = '/login.php?rol=alumno') {
    const page = await this.req(url);
    assert.equal(page.status, 200, 'GET ' + url + ': ' + page.status);
    return csrfFromHtml(page.text);
  }

  async login(email, password) {
    const csrf = await this.csrfFrom('/login.php?rol=alumno');
    return this.req('/api.php?action=login', {
      method: 'POST',
      form: { csrf_token: csrf, email, password }
    });
  }

  async loggedIn(email, password) {
    const res = await this.login(email, password);
    assert.equal(res.status, 200, `login ${email}: ${res.status} ${res.text}`);
    assert.ok(!res.data?.mfa_required, `login ${email} pide MFA inesperadamente`);
    return this.dashboardCsrf();
  }

  async dashboardCsrf() {
    const idx = await this.req('/index.php');
    assert.equal(idx.status, 200, 'index.php: ' + idx.status);
    return csrfFromHtml(idx.text);
  }
}

export function csrfFromHtml(html) {
  const m = html.match(/<meta name="csrf-token" content="([0-9a-f]{64})">/)
    || html.match(/name="csrf_token"\s+value="([0-9a-f]{64})"/);
  assert.ok(m, 'token CSRF en HTML');
  return m[1];
}

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Decode(secret) {
  const clean = String(secret).toUpperCase().replace(/\s+/g, '').replace(/=+$/, '');
  let buffer = 0;
  let bits = 0;
  const out = [];
  for (const ch of clean) {
    const value = B32.indexOf(ch);
    assert.ok(value >= 0, 'secreto base32 valido');
    buffer = (buffer << 5) | value;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      out.push((buffer >> bits) & 0xff);
    }
  }
  return Buffer.from(out);
}

/** Codigo TOTP RFC 6238 compatible con app/src/totp.php. */
export function totp(secret, { stepOffset = 0, now = Date.now(), period = 30, digits = 6 } = {}) {
  const counter = BigInt(Math.floor(now / 1000 / period) + stepOffset);
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(counter);
  const hash = crypto.createHmac('sha1', base32Decode(secret)).update(buf).digest();
  const offset = hash[hash.length - 1] & 0x0f;
  const binary = ((hash[offset] & 0x7f) << 24)
    | ((hash[offset + 1] & 0xff) << 16)
    | ((hash[offset + 2] & 0xff) << 8)
    | (hash[offset + 3] & 0xff);
  return String(binary % (10 ** digits)).padStart(digits, '0');
}

/** Utilidades de asercion con contador y fallos acumulados. */
export function createChecks() {
  let passed = 0;
  const failures = [];
  async function test(name, fn) {
    try {
      await fn();
      passed++;
      console.log('PASS', name);
    } catch (error) {
      failures.push({ name, error });
      console.log('FAIL', name, '-', error.message);
    }
  }
  function finish() {
    console.log(`\n${passed} pruebas OK, ${failures.length} con fallos`);
    if (failures.length) process.exitCode = 1;
  }
  return { test, finish, failures };
}
