import assert from 'node:assert/strict';

import { BASE, APP } from './config.mjs';

let passed = 0;
const failures = [];
async function test(name, fn) {
  try { await fn(); passed++; console.log('PASS', name); }
  catch (e) { failures.push({ name, error: e }); console.log('FAIL', name, '-', e.message); }
}

class Client {
  constructor() { this.jar = new Map(); this.lastSetCookies = []; }
  async req(url, opts = {}) {
    const headers = { ...(opts.headers || {}) };
    if (opts.json !== undefined) { headers['content-type'] = 'application/json'; headers.accept = 'application/json'; }
    if (opts.form) headers['content-type'] = 'application/x-www-form-urlencoded';
    const cookie = [...this.jar].map(([k, v]) => `${k}=${v}`).join('; ');
    if (cookie) headers.cookie = cookie;
    const res = await fetch(url.startsWith('http') ? url : APP + url, {
      method: opts.method || 'GET', headers,
      body: opts.json !== undefined ? JSON.stringify(opts.json) : (opts.form ? new URLSearchParams(opts.form).toString() : undefined),
      redirect: 'manual'
    });
    const setCookies = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
    this.lastSetCookies = setCookies;
    for (const raw of setCookies) {
      const pair = raw.split(';')[0];
      const eq = pair.indexOf('=');
      const name = pair.slice(0, eq).trim();
      const value = pair.slice(eq + 1).trim();
      const expired = /expires=thu,\s*01 jan 1970|max-age=0/i.test(raw);
      if (value === '' || expired) this.jar.delete(name); else this.jar.set(name, value);
    }
    const text = await res.text();
    let data = null; try { data = text ? JSON.parse(text) : null; } catch {}
    return { status: res.status, headers: res.headers, text, data };
  }
  async login(lang, email, password) {
    const page = await this.req(`/login.php?rol=alumno${lang ? '&lang=' + lang : ''}`);
    assert.equal(page.status, 200);
    const m = page.text.match(/name="csrf_token"\s+value="([0-9a-f]{64})"/);
    assert.ok(m, 'csrf en login');
    const res = await this.req(`/api.php?action=login${lang ? '&lang=' + lang : ''}`, {
      method: 'POST', form: { csrf_token: m[1], email, password }
    });
    return { page, res };
  }
}

// 1. Portada por defecto: catalán
await test('portada sin preferencia: catalán por defecto, lang ca-ES, selector correcto', async () => {
  const c = new Client();
  const res = await c.req(BASE + '/');
  assert.equal(res.status, 200);
  assert.match(res.text, /<html lang="ca-ES">/);
  assert.ok(res.text.includes('Simulador d’Equip Fullstack — Quadern de taller'), 'título catalán');
  assert.ok(!res.text.includes('{{'), 'sin marcadores sin resolver');
  const current = res.text.match(/hreflang="ca" lang="ca"[^>]*aria-current="true"|aria-current="true"[^>]*hreflang="ca"/);
  assert.ok(current, 'CA marcado como actual');
  assert.ok(res.text.includes('hreflang="es"') && res.text.includes('hreflang="en"'));
  assert.ok(res.text.includes('lang="ca-ES"') || res.text.includes('lang="ca"'));
  assert.ok(res.text.includes("Simulador d’equip fullstack per a classe"));
});

// 2. Portada en castellano e inglés + cookie persistente
await test('portada ?lang=es: castellano, cookie simulador_lang=es persistente', async () => {
  const c = new Client();
  const res = await c.req(BASE + '/?lang=es');
  assert.equal(res.status, 200);
  assert.match(res.text, /<html lang="es-ES">/);
  assert.ok(res.text.includes('Simulador de Equipo Fullstack — Cuaderno de taller'), 'título español');
  assert.ok(res.text.includes('Simulador de equipo fullstack para clase'), 'hero español');
  assert.ok(res.text.includes('aria-current="true"'), 'actual');
  assert.equal(c.jar.get('simulador_lang'), 'es');
  const cookieRaw = c.lastSetCookies.find(x => x.startsWith('simulador_lang='));
  assert.ok(cookieRaw && /path=\//i.test(cookieRaw) && /httponly/i.test(cookieRaw) && /samesite=lax/i.test(cookieRaw), 'atributos cookie idioma');
  // Sin ?lang: la cookie mantiene castellano
  const res2 = await c.req(BASE + '/');
  assert.match(res2.text, /<html lang="es-ES">/);
  assert.ok(res2.text.includes('Simulador de equipo fullstack para clase'));
  // Cambio a inglés
  const res3 = await c.req(BASE + '/?lang=en');
  assert.match(res3.text, /<html lang="en-GB">/);
  assert.ok(res3.text.includes('Fullstack Team Simulator — Workshop Notebook'));
  assert.equal(c.jar.get('simulador_lang'), 'en');
  const res4 = await c.req(BASE + '/');
  assert.match(res4.text, /<html lang="en-GB">/);
});

await test('portada ?lang inválido: no rompe, cae al idioma por defecto/cookie', async () => {
  const c = new Client();
  const res = await c.req(BASE + '/?lang=xx');
  assert.equal(res.status, 200);
  assert.match(res.text, /<html lang="ca-ES">/);
  assert.ok(!res.text.includes('{{'));
});

// 3. Login en los 3 idiomas
await test('login: textos traducidos y html lang en ca/es/en', async () => {
  const expectations = {
    ca: { lang: 'ca-ES', submit: 'Inicia la sessió' },
    es: { lang: 'es-ES', submit: 'Iniciar sesión' },
    en: { lang: 'en-GB', submit: 'Sign in' }
  };
  for (const [lang, exp] of Object.entries(expectations)) {
    const c = new Client();
    const res = await c.req('/login.php?lang=' + lang);
    assert.equal(res.status, 200, lang);
    assert.ok(res.text.includes(`<html lang="${exp.lang}">`), `html lang ${lang}`);
    assert.ok(res.text.includes(exp.submit), `botón ${lang}`);
    assert.ok(res.text.includes('assets/js/i18n.js'), 'i18n.js');
    assert.ok(res.text.includes(`hreflang="${lang}"`), 'selector');
    assert.ok(res.text.includes('aria-current="true"'), 'actual ' + lang);
  }
});

await test('API login incorrecto responde en el idioma activo (ca/es/en)', async () => {
  const expectations = {
    ca: 'Credencials incorrectes.',
    es: 'Credenciales incorrectas.',
    en: 'Incorrect credentials.'
  };
  const disabledEmail = `nadie-${Date.now()}@example.invalid`;
  for (const [lang, msg] of Object.entries(expectations)) {
    const c = new Client();
    const { res } = await c.login(lang, disabledEmail, 'mala');
    assert.equal(res.status, 401, lang);
    assert.equal(res.data.message, msg, lang);
  }
});

// 4. Panel autenticado en cada idioma, sesión y API
await test('panel + API: idioma persiste tras login y navegación (es/en)', async () => {
  for (const [lang, expected] of Object.entries({
    es: { lang: 'es-ES', nav: 'Resumen', mode: 'Modo de aprendizaje actualizado.', action: 'Acción no soportada.' },
    en: { lang: 'en-GB', nav: 'Overview', mode: 'Learning mode updated.', action: 'Unsupported action.' }
  })) {
    const c = new Client();
    const { res } = await c.login(lang, 'juan.perez@alumno.com', 'juan123');
    assert.equal(res.status, 200, lang + ' login ' + JSON.stringify(res.data));
    assert.equal(res.data.status, 'success', lang + ' login');
    assert.equal(c.jar.get('simulador_lang'), lang);
    const panel = await c.req('/index.php');
    assert.equal(panel.status, 200);
    assert.ok(panel.text.includes(`<html lang="${expected.lang}">`), 'html lang panel ' + lang);
    assert.ok(panel.text.includes('>' + expected.nav + '</a>'), 'nav traducido ' + lang);
    assert.ok(panel.text.includes('assets/js/i18n.js'), 'i18n.js en panel');
    assert.ok(panel.text.includes('assets/js/app.js'), 'app.js en panel');
    assert.ok(panel.text.includes(`hreflang="${lang}"`), 'selector panel');
    // Acción desconocida en API: mensaje traducido
    const unsupported = await c.req('/api.php?action=accion_inexistente');
    assert.equal(unsupported.status, 404);
    assert.equal(unsupported.data.message, expected.action, lang + ' api');
    // Cambiar idioma en panel con ?lang=ca y volver a en para no dejar estado
    const switched = await c.req('/index.php?lang=en');
    assert.ok(switched.text.includes('<html lang="en-GB">'));
  }
});

await test('cambio de idioma en panel con sesión activa: ?lang=ca actualiza cookie y sesión', async () => {
  const c = new Client();
  const { res } = await c.login('en', 'juan.perez@alumno.com', 'juan123');
  assert.equal(res.status, 200);
  const panel = await c.req('/index.php?lang=ca');
  assert.equal(panel.status, 200);
  assert.match(panel.text, /<html lang="ca-ES">/);
  assert.ok(panel.text.includes('>Resum</a>'), 'nav catalán');
  assert.equal(c.jar.get('simulador_lang'), 'ca');
  // La API usa el idioma de sesión/cookie
  const boot = await c.req('/api.php?action=bootstrap');
  assert.equal(boot.status, 200);
  // Volver a catalán por defecto para el resto de pruebas
});

// 5. Seguridad básica de la portada y selector
await test('portada: CSP nonce, sin unsafe-inline, selector con hreflang/lang/aria-current', async () => {
  const res = await fetch(BASE + '/?lang=ca');
  const text = await res.text();
  const csp = res.headers.get('content-security-policy') || '';
  assert.ok(/'nonce-/.test(csp) && !/unsafe-inline/.test(csp));
  assert.ok(text.includes('<base href="/simuladordiaadiatrabajodeveloper/app/public/">'));
  assert.ok(text.includes('const I18N = '));
  const navMatch = text.match(/<nav class="lang-switch"[\s\S]*?<\/nav>/);
  assert.ok(navMatch, 'selector portada');
  assert.ok((navMatch[0].match(/hreflang=/g) || []).length === 3);
  assert.ok((navMatch[0].match(/aria-current="true"/g) || []).length === 1);
});

await test('archivos nuevos bloqueados: MANUAL_DE_USO.md, lang, i18n.php -> 403/404', async () => {
  for (const p of ['/MANUAL_DE_USO.md', '/app/src/lang/es.php', '/app/src/i18n.php', '/README.md', '/DESPLIEGUE.md', '/SEGURIDAD_Y_ACCESIBILIDAD.md', '/app/public/assets/js/i18n.js']) {
    const res = await fetch(BASE + p);
    if (p.endsWith('i18n.js')) { assert.equal(res.status, 200, p); continue; }
    assert.ok([403, 404].includes(res.status), p + ' -> ' + res.status);
    if (p.startsWith('/app/src')) assert.equal(res.status, 403, p + ' debe ser 403');
  }
});

console.log(`\nRESULT: ${passed} passed, ${failures.length} failed`);
if (failures.length) { for (const f of failures) console.log('\n', f.name, '\n', f.error); process.exit(1); }
