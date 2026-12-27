import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { repoRoot } from './config.mjs';
import { resetToSeed } from './fresh-seed.mjs';
import { clearLoginThrottle, dbQuery, listBackupsOnHost, readBackup, removeBackup } from './docker.mjs';
import { Client, createChecks } from './scope-helpers.mjs';

const { test, finish } = createChecks();
const CONTAINER_REPO = '/var/www/html/simuladordiaadiatrabajodeveloper';

function runBackupCli(args = ['--json'], extraEnv = {}) {
  const envArgs = [];
  for (const [k, v] of Object.entries(extraEnv)) envArgs.push('-e', `${k}=${v}`);
  const res = spawnSync(
    'docker',
    ['compose', 'exec', '-T', '--user', 'www-data', ...envArgs, '-w', CONTAINER_REPO, 'web', 'php', 'tools/backup.php', ...args],
    { cwd: repoRoot, encoding: 'utf8' }
  );
  if (res.status !== 0) {
    throw new Error(`backup CLI (${res.status}): ${res.stderr || res.stdout}`);
  }
  return res.stdout.trim();
}

const created = new Set();
function track(name) { if (name) created.add(name); }

try {
  clearLoginThrottle();
  await resetToSeed();

  const admin = new Client('es');
  let adminCsrf = await admin.loggedIn('admin@alumno.com', 'admin123');

  await test('Copias: el CLI crea una copia SQL valida y respeta --no-prune', async () => {
    const out = runBackupCli(['--no-prune', '--json']);
    const result = JSON.parse(out.split('\n').pop());
    assert.equal(result.status, 'success', out);
    assert.match(result.backup.name, /^db-backup-\d{8}-\d{6}-[0-9a-f]{8}\.sql$/);
    assert.ok(result.backup.size > 0);
    assert.ok(result.backup.tables >= 17, 'tablas volcadas: ' + result.backup.tables);
    assert.ok(result.backup.rows > 0);
    assert.deepEqual(result.deleted, []);
    track(result.backup.name);

    assert.ok(listBackupsOnHost().includes(result.backup.name), 'copia en disco');
    const sql = readBackup(result.backup.name);
    assert.match(sql, /CREATE TABLE `users`/);
    assert.match(sql, /CREATE TABLE `rate_limits`/);
    assert.match(sql, /CREATE TABLE `webrtc_signals`/);
    assert.match(sql, /INSERT INTO `users`/);

    const bad = spawnSync(
      'docker',
      ['compose', 'exec', '-T', '-w', CONTAINER_REPO, 'web', 'php', 'tools/backup.php', '--desconocida'],
      { cwd: repoRoot, encoding: 'utf8' }
    );
    assert.equal(bad.status, 2, 'opcion no reconocida');
  });

  await test('Copias: la retencion por numero y antiguedad funciona en un directorio aislado', async () => {
    const php = `
      require 'app/src/bootstrap.php';
      $dir = sys_get_temp_dir() . '/simulador-retention-' . bin2hex(random_bytes(4));
      mkdir($dir, 0700, true);
      $names = [];
      for ($i = 0; $i < 5; $i++) {
        $name = 'db-backup-2026010' . ($i + 1) . '-00000' . $i . '-0000000' . $i . '.sql';
        file_put_contents($dir . '/' . $name, 'SELECT 1;');
        touch($dir . '/' . $name, time() - (10 - $i) * 86400);
        $names[] = $name;
      }
      $deleted = prune_database_backups($dir, 2, 0);
      $left = array_values(array_map(static fn($x) => $x['name'], list_database_backups($dir)));
      echo json_encode(['deleted' => count($deleted), 'left' => count($left), 'names' => $names, 'left_names' => $left]);
      array_map('unlink', glob($dir . '/*.sql') ?: []);
      rmdir($dir);
    `;
    const res = spawnSync(
      'docker',
      ['compose', 'exec', '-T', '-w', CONTAINER_REPO, 'web', 'php', '-r', php],
      { cwd: repoRoot, encoding: 'utf8' }
    );
    assert.equal(res.status, 0, res.stderr || res.stdout);
    const data = JSON.parse(res.stdout.trim());
    assert.equal(data.deleted, 3);
    assert.equal(data.left, 2);
    assert.deepEqual(data.left_names, [data.names[4], data.names[3]], 'se conservan las mas recientes');
  });

  await test('Copias: la retencion por antiguedad elimina solo las caducadas', async () => {
    const php = `
      require 'app/src/bootstrap.php';
      $dir = sys_get_temp_dir() . '/simulador-retention-age-' . bin2hex(random_bytes(4));
      mkdir($dir, 0700, true);
      $old = 'db-backup-20200101-000000-aaaaaaaa.sql';
      $new = 'db-backup-20261226-000000-bbbbbbbb.sql';
      file_put_contents($dir . '/' . $old, 'SELECT 1;');
      touch($dir . '/' . $old, time() - 40 * 86400);
      file_put_contents($dir . '/' . $new, 'SELECT 1;');
      $deleted = prune_database_backups($dir, 10, 30);
      echo json_encode(['deleted' => $deleted, 'left' => array_map(static fn($x) => $x['name'], list_database_backups($dir))]);
      array_map('unlink', glob($dir . '/*.sql') ?: []);
      rmdir($dir);
    `;
    const res = spawnSync(
      'docker',
      ['compose', 'exec', '-T', '-w', CONTAINER_REPO, 'web', 'php', '-r', php],
      { cwd: repoRoot, encoding: 'utf8' }
    );
    assert.equal(res.status, 0, res.stderr || res.stdout);
    const data = JSON.parse(res.stdout.trim());
    assert.deepEqual(data.deleted, ['db-backup-20200101-000000-aaaaaaaa.sql']);
    assert.deepEqual(data.left, ['db-backup-20261226-000000-bbbbbbbb.sql']);
  });

  let targetBackup = '';
  await test('Copias: el superadmin ve el listado, la retencion y el estado del correo', async () => {
    targetBackup = runBackupCli(['--no-prune', '--json']);
    const parsed = JSON.parse(targetBackup.split('\n').pop());
    targetBackup = parsed.backup.name;
    track(targetBackup);

    const boot = await admin.api('bootstrap');
    const adminData = boot.data.data.admin;
    assert.ok(adminData.backups.some(b => b.name === targetBackup), 'copia listada en bootstrap');
    const item = adminData.backups.find(b => b.name === targetBackup);
    assert.ok(item.size > 0 && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(item.modified));
    assert.equal(adminData.mail_configured, false, 'correo desactivado en desarrollo');
    assert.equal(adminData.backup_retention.count, 14);
    assert.equal(adminData.backup_retention.days, 90);
  });

  await test('Copias: borrado exige confirmacion, valida el nombre y comprueba existencia', async () => {
    const noConfirm = await admin.api('admin_delete_backup', {
      method: 'POST', csrf: adminCsrf, json: { name: targetBackup }
    });
    assert.equal(noConfirm.status, 422, noConfirm.text);

    const invalid = await admin.api('admin_delete_backup', {
      method: 'POST', csrf: adminCsrf, json: { name: '../config.php', confirm: true }
    });
    assert.equal(invalid.status, 422, invalid.text);

    const missing = await admin.api('admin_delete_backup', {
      method: 'POST', csrf: adminCsrf, json: { name: 'db-backup-20000101-000000-00000000.sql', confirm: true }
    });
    assert.equal(missing.status, 404, missing.text);

    const temp = JSON.parse(runBackupCli(['--no-prune', '--json']).split('\n').pop()).backup.name;
    track(temp);
    assert.ok(listBackupsOnHost().includes(temp));
    const deleted = await admin.api('admin_delete_backup', {
      method: 'POST', csrf: adminCsrf, json: { name: temp, confirm: true }
    });
    assert.equal(deleted.status, 200, deleted.text);
    assert.equal(deleted.data.status, 'success');
    assert.ok(!listBackupsOnHost().includes(temp), 'archivo eliminado');
  });

  await test('Copias: restaurar exige doble confirmacion y crea copia previa', async () => {
    const another = new Client('es');
    await another.loggedIn('juan.perez@alumno.com', 'juan123');

    dbQuery("INSERT INTO messages (channel, user_id, body) SELECT 'general', id, 'marcador-restauracion-e2e' FROM users ORDER BY id LIMIT 1;");
    dbQuery('CREATE TABLE IF NOT EXISTS e2e_foreign_table (id INT PRIMARY KEY);');
    dbQuery('INSERT IGNORE INTO e2e_foreign_table (id) VALUES (7);');
    const checkMarker = dbQuery("SELECT COUNT(*) AS n FROM messages WHERE body = 'marcador-restauracion-e2e';");
    assert.match(checkMarker, /\n1\n/, 'marcador insertado');

    const wrongName = await admin.api('admin_restore_backup', {
      method: 'POST', csrf: adminCsrf, json: { name: targetBackup, confirm: true, confirm_name: targetBackup + '.x' }
    });
    assert.equal(wrongName.status, 422, wrongName.text);

    const noCheck = await admin.api('admin_restore_backup', {
      method: 'POST', csrf: adminCsrf, json: { name: targetBackup, confirm: false, confirm_name: targetBackup }
    });
    assert.equal(noCheck.status, 422, noCheck.text);

    const restored = await admin.api('admin_restore_backup', {
      method: 'POST', csrf: adminCsrf, json: { name: targetBackup, confirm: true, confirm_name: targetBackup }
    });
    assert.equal(restored.status, 200, restored.text);
    assert.equal(restored.data.restore.restored_from, targetBackup);
    assert.equal(restored.data.sessions_revoked, true);
    assert.match(restored.data.csrf_token, /^[0-9a-f]{64}$/);
    const safety = restored.data.safety_backup?.name;
    assert.match(safety, /^db-backup-\d{8}-\d{6}-[0-9a-f]{8}\.sql$/);
    track(safety);
    assert.ok(listBackupsOnHost().includes(safety), 'copia de seguridad previa en disco');

    const markerAfter = dbQuery("SELECT COUNT(*) AS n FROM messages WHERE body = 'marcador-restauracion-e2e';");
    assert.match(markerAfter, /\n0\n/, 'estado restaurado');
    const foreign = dbQuery('SELECT COUNT(*) AS n FROM e2e_foreign_table;');
    assert.match(foreign, /\n1\n/, 'las tablas ajenas al esquema no se tocan');

    const oldSession = await another.api('bootstrap');
    assert.equal(oldSession.status, 401, 'sesion de otro usuario invalidada');

    const oldCsrf = await admin.api('bootstrap', {
      method: 'GET', headers: { 'x-csrf-token': adminCsrf }
    });
    assert.equal(oldCsrf.status, 200, 'bootstrap sigue funcionando (GET no exige CSRF)');

    adminCsrf = restored.data.csrf_token;
    const csrfWorks = await admin.api('bootstrap');
    assert.equal(csrfWorks.status, 200);
    assert.equal(csrfWorks.data.data.admin.backups.length > 0, true);

    const postWithNewCsrf = await admin.api('admin_reject_registration', {
      method: 'POST', csrf: adminCsrf, json: { id: 999999 }
    });
    assert.equal(postWithNewCsrf.status, 404, 'nuevo CSRF valido: ' + postWithNewCsrf.text);
  });

  await test('Copias: un no superadmin no puede gestionar copias', async () => {
    const alumno = new Client('es');
    const csrf = await alumno.loggedIn('juan.perez@alumno.com', 'juan123');
    const del = await alumno.api('admin_delete_backup', {
      method: 'POST', csrf, json: { name: targetBackup, confirm: true }
    });
    assert.equal(del.status, 403, del.text);
    const restore = await alumno.api('admin_restore_backup', {
      method: 'POST', csrf, json: { name: targetBackup, confirm: true, confirm_name: targetBackup }
    });
    assert.equal(restore.status, 403, restore.text);
  });
} finally {
  try {
    dbQuery('DROP TABLE IF EXISTS e2e_foreign_table;');
  } catch { /* ignorado */ }
  for (const name of created) {
    try { removeBackup(name); } catch { /* ignorado */ }
  }
}

clearLoginThrottle();
finish();
