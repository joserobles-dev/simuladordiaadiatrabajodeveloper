#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let failed = 0;

function walk(dir, extension, skip = new Set()) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (skip.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full, extension, skip));
    else if (entry.isFile() && entry.name.toLowerCase().endsWith(extension)) out.push(full);
  }
  return out;
}

function rel(file) {
  return path.relative(root, file).replace(/\\/g, '/');
}

function run(command, args, label) {
  const res = spawnSync(command, args, { cwd: root, encoding: 'utf8' });
  const ok = res.status === 0;
  if (!ok) {
    failed++;
    console.log(`FAIL ${label}`);
    const output = `${res.stdout || ''}${res.stderr || ''}`.trim();
    if (output) console.log(output.split('\n').slice(0, 30).join('\n'));
  }
  return ok;
}

const phpSkip = new Set(['node_modules', '.git', 'storage', 'vendor']);
const phpFiles = [
  path.join(root, 'index.php'),
  ...walk(path.join(root, 'app'), '.php', phpSkip),
  ...walk(path.join(root, 'tools'), '.php'),
];
console.log(`PHP lint: ${phpFiles.length} archivos`);
for (const file of phpFiles) {
  if (!run('php', ['-l', file], `php -l ${rel(file)}`)) break;
}

const jsSkip = new Set(['node_modules', '.git']);
const jsFiles = [
  ...walk(path.join(root, 'app/public/assets/js'), '.js', jsSkip),
  ...walk(path.join(root, 'tests'), '.mjs', jsSkip),
  ...walk(path.join(root, 'tools'), '.mjs', jsSkip),
];
console.log(`JS syntax: ${jsFiles.length} archivos`);
for (const file of jsFiles) {
  if (!run(process.execPath, ['--check', file], `node --check ${rel(file)}`)) break;
}

const validators = [
  ['php', ['tools/check-keys.php'], 'claves i18n'],
  [process.execPath, ['tools/scan-literals.mjs'], 'literales sin traducir'],
  [process.execPath, ['tools/check-ids.mjs'], 'IDs HTML/JS'],
  ['php', ['tools/gen-i18n.php', '--check'], 'i18n.js actualizado'],
];
for (const [command, args, label] of validators) {
  if (run(command, args, label)) console.log(`OK ${label}`);
}

if (failed > 0) {
  console.log(`\n${failed} comprobaciones fallidas`);
  process.exit(1);
}
console.log('\nTodas las comprobaciones estáticas han pasado');
