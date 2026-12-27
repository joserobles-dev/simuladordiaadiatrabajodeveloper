#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const files = [
  'app/public/assets/js/app.js',
  'app/public/assets/js/api.js',
  'app/public/assets/js/login.js',
  'app/public/assets/js/account.js',
];

let bad = 0;
for (const f of files) {
  const full = path.join(root, f);
  if (!fs.existsSync(full)) {
    console.log('FALTA: ' + f);
    bad++;
    continue;
  }
  const s = fs.readFileSync(full, 'utf8');
  const re = /(['"])((?:(?!\1)[^\\\r\n]|\\.)*)\1/g;
  let m;
  const out = [];
  while ((m = re.exec(s))) {
    const v = m[2];
    const looksSpanish = /[áéíóúñüÁÉÍÓÚÑÜ]|\b(?:de|la|el|los|las|un|una|del|por|para|con|sin|que|como|más|ticket|equipo|docente|alumno|sesión|guardar|enviar|cerrar|abrir|crear|modo|paso|jornada|mensaje|canal|rama|estado|tú|ya|aún|todavía|hay|respuesta|error)\b/i.test(v);
    const isCode = /^[a-z0-9_\-.#\[\]=>| :/]+$/i.test(v) || /[{}()<>\n]/.test(v) || /^[a-z]+(\.[a-z_]+)+$/.test(v);
    if (looksSpanish && !isCode && v.length > 2) {
      out.push((s.slice(0, m.index).split('\n').length) + ': ' + JSON.stringify(v));
    }
  }
  console.log('== ' + f + ' ==');
  if (out.length) {
    console.log(out.join('\n'));
    bad += out.length;
  } else {
    console.log('OK');
  }
}

if (bad > 0) process.exitCode = 1;
