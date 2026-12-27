import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { APP, repoRoot } from './config.mjs';
import { listBackupsOnHost, removeBackup } from './docker.mjs';

const SUITES = [
  'browser-reset.mjs',
  'reset-e2e.mjs',
  'reset-hardening-e2e.mjs',
  'restore-e2e.mjs',
  'e2e.mjs',
  'i18n-e2e.mjs',
  'admin-e2e.mjs',
  'browser-e2e.mjs',
  'browser-i18n.mjs',
  'browser-guide.mjs',
  'browser-training.mjs',
  'browser-a11y.mjs',
  'setup-e2e.mjs',
  'rate-limit-e2e.mjs',
  'mfa-e2e.mjs',
  'onboarding-e2e.mjs',
  'backups-e2e.mjs',
  'webrtc-e2e.mjs',
  'browser-scope.mjs'
];

function runScript(script, args = []) {
  const res = spawnSync(process.execPath, [path.join(repoRoot, 'tests', 'e2e', script), ...args], {
    cwd: repoRoot,
    stdio: 'inherit'
  });
  if (res.error) throw res.error;
  return res.status ?? 1;
}

function cleanupNewBackups(before) {
  const known = new Set(before);
  for (const name of listBackupsOnHost()) {
    if (!known.has(name)) {
      try { removeBackup(name); } catch { /* se reintenta al final */ }
    }
  }
}

const initialBackups = listBackupsOnHost();
try {
  await fetch(APP + '/login.php', { redirect: 'manual' });
} catch (error) {
  console.error(`No se puede acceder a ${APP}. ¿Está levantado Docker (docker compose up -d)?`);
  console.error(error.message);
  process.exit(1);
}

const results = [];
for (const suite of SUITES) {
  console.log(`\n===== ${suite} =====`);
  const seedStatus = runScript('fresh-seed.mjs');
  if (seedStatus !== 0) {
    results.push({ suite: 'fresh-seed (antes de ' + suite + ')', status: seedStatus || 1 });
    console.error(`ABORTADO: no se pudo dejar la base de datos en el estado inicial antes de ${suite}`);
    break;
  }
  const before = listBackupsOnHost();
  let status = 1;
  try {
    status = runScript(suite);
  } catch (error) {
    console.error(error);
  } finally {
    cleanupNewBackups(before);
  }
  results.push({ suite, status });
  if (status !== 0) {
    console.error(`FALLO ${suite} (código ${status})`);
  }
}

for (const name of listBackupsOnHost()) {
  if (!initialBackups.includes(name)) {
    try { removeBackup(name); } catch {}
  }
}

const failed = results.filter(r => r.status !== 0);
console.log('\n===== RESUMEN E2E =====');
for (const r of results) {
  console.log(`${r.status === 0 ? 'OK  ' : 'FAIL'} ${r.suite}`);
}
console.log(`\n${results.length - failed.length} suites OK, ${failed.length} con fallos`);
process.exitCode = failed.length ? 1 : 0;
