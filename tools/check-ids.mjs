#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const js = fs.readFileSync(path.join(root, 'app/public/assets/js/app.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'app/public/index.php'), 'utf8');
const idsHtml = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]));
const idsJs = new Set([...js.matchAll(/(?:byId|getElementById)\(\s*['"]([^'"]+)['"]/g)].map(m => m[1]));

const dyn = new Set([...js.matchAll(/el\([^)]*?id:\s*['"]([^'"]+)['"]/g)].map(m => m[1]));
for (const [m] of js.matchAll(/id:\s*([a-zA-Z0-9_]+(?:\s*\+\s*[^,}]+)?)/g)) dyn.add(m[1]);

const missing = [...idsJs].filter(id => !idsHtml.has(id) && !js.includes("id: '" + id + "'"));
console.log('IDs en HTML:', idsHtml.size, 'IDs consultados JS:', idsJs.size);
console.log('Posibles faltantes:', missing.join(', ') || 'ninguno');

if (missing.length > 0) {
  for (const id of missing) {
    const lines = js.split('\n').map((l, i) => [i + 1, l]).filter(([, l]) => l.includes("'" + id + "'") || l.includes('"' + id + '"'));
    console.log(id, lines.map(([n]) => n).join(','));
  }
  process.exitCode = 1;
}
