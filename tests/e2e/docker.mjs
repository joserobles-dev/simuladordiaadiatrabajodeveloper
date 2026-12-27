import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { repoRoot } from './config.mjs';

const CONTAINER_REPO = '/var/www/html/simuladordiaadiatrabajodeveloper';

export function backupPathOnHost(name) {
  if (!/^[A-Za-z0-9._-]+$/.test(name)) throw new Error('Nombre de copia inválido: ' + name);
  return path.join(repoRoot, 'app', 'storage', 'backups', name);
}

/** Lee una copia desde el host o, si los permisos del contenedor lo impiden, desde el contenedor web. */
export function readBackup(name) {
  const hostPath = backupPathOnHost(name);
  try {
    return fs.readFileSync(hostPath, 'utf8');
  } catch {
    const res = spawnSync(
      'docker',
      ['compose', 'exec', '-T', 'web', 'cat', `${CONTAINER_REPO}/app/storage/backups/${name}`],
      { cwd: repoRoot, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }
    );
    if (res.status !== 0) {
      throw new Error(`No se pudo leer la copia ${name}: ${res.stderr || res.stdout}`);
    }
    return res.stdout;
  }
}

export function removeBackup(name) {
  const hostPath = backupPathOnHost(name);
  try {
    fs.unlinkSync(hostPath);
    return;
  } catch {
    // Puede ser propiedad de www-data en Linux; se intenta borrar desde el contenedor.
  }
  spawnSync(
    'docker',
    ['compose', 'exec', '-T', 'web', 'rm', '-f', `${CONTAINER_REPO}/app/storage/backups/${name}`],
    { cwd: repoRoot, encoding: 'utf8' }
  );
}

/** Ejecuta SQL en la base de datos del contenedor db usando sus variables de entorno. */
export function dbQuery(sql) {
  const res = spawnSync(
    'docker',
    ['compose', 'exec', '-T', 'db', 'sh', '-c', 'exec mariadb -uroot -p"$MARIADB_ROOT_PASSWORD" "$MARIADB_DATABASE"'],
    { cwd: repoRoot, input: sql, encoding: 'utf8' }
  );
  if (res.status !== 0) {
    throw new Error(`Error ejecutando SQL en la BD: ${res.stderr || res.stdout}`);
  }
  return res.stdout;
}

export function listBackupsOnHost() {
  const dir = path.join(repoRoot, 'app', 'storage', 'backups');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter(name => name.startsWith('db-backup-') || name.startsWith('.tmp-'));
}

/** Borra los contadores del rate limit de login (BD compartida y respaldo temporal). */
export function clearLoginThrottle() {
  try {
    dbQuery('DELETE FROM rate_limits;');
  } catch {
    // Puede no existir la tabla en una BD antigua; tambien se limpia /tmp.
  }
  const res = spawnSync(
    'docker',
    ['compose', 'exec', '-T', 'web', 'sh', '-c', 'rm -f /tmp/simulador_login_*.json /tmp/simulador_rl_*.json'],
    { cwd: repoRoot, encoding: 'utf8' }
  );
  if (res.status !== 0) {
    throw new Error(`No se pudo limpiar el rate limit de login: ${res.stderr || res.stdout}`);
  }
}
