<?php
declare(strict_types=1);

require_once __DIR__ . '/reset.php';

/**
 * Copias de seguridad: listado, retencion y restauracion desde PHP/PDO.
 */

function backup_dir(): string
{
    $config = app_config();
    $dir = $config['backups']['dir'] ?? ($config['reset']['backup_dir'] ?? '');
    if (!is_string($dir) || trim($dir) === '') {
        $dir = dirname(__DIR__) . '/storage/backups';
    }
    return rtrim($dir, "/\\");
}

function backup_name_is_valid(string $name): bool
{
    return preg_match('/^db-backup-\d{8}-\d{6}-[0-9a-f]{8}\.sql$/', $name) === 1;
}

function backup_path(string $name): string
{
    if (!backup_name_is_valid($name)) {
        throw new InvalidArgumentException(t('api.admin_backup_invalid_name'));
    }
    $path = backup_dir() . DIRECTORY_SEPARATOR . $name;
    if (!is_file($path)) {
        throw new AppException(t('api.admin_backup_not_found'), 404);
    }
    return $path;
}

/**
 * @return list<array{name: string, size: int, modified_at: int, modified: string}>
 */
function list_database_backups(?string $dir = null): array
{
    $dir = $dir !== null ? rtrim($dir, "/\\") : backup_dir();
    if (!is_dir($dir)) {
        return [];
    }
    $items = [];
    foreach (@scandir($dir) ?: [] as $name) {
        if (!is_string($name) || !backup_name_is_valid($name)) {
            continue;
        }
        $path = $dir . DIRECTORY_SEPARATOR . $name;
        if (!is_file($path)) {
            continue;
        }
        $mtime = @filemtime($path);
        $size = @filesize($path);
        $mtime = $mtime === false ? 0 : (int) $mtime;
        $items[] = [
            'name' => $name,
            'size' => $size === false ? 0 : (int) $size,
            'modified_at' => $mtime,
            'modified' => date('Y-m-d H:i:s', $mtime),
        ];
    }
    usort($items, static function (array $a, array $b): int {
        return [$b['modified_at'], $b['name']] <=> [$a['modified_at'], $a['name']];
    });
    return $items;
}

/**
 * Aplica la retencion configurada (numero de copias y antiguedad maxima).
 *
 * @return list<string> nombres eliminados
 */
function prune_database_backups(?string $dir = null, ?int $keepCount = null, ?int $maxAgeDays = null): array
{
    $config = app_config();
    $keepCount = $keepCount ?? (int) ($config['backups']['retention_count'] ?? 14);
    $maxAgeDays = $maxAgeDays ?? (int) ($config['backups']['retention_days'] ?? 90);
    $keepCount = max(1, $keepCount);
    $dir = $dir !== null ? rtrim($dir, "/\\") : backup_dir();

    $items = list_database_backups($dir);
    $now = time();
    $deleted = [];
    foreach ($items as $index => $item) {
        $tooMany = $index >= $keepCount;
        $tooOld = $maxAgeDays > 0 && $index > 0 && ($now - (int) $item['modified_at']) > ($maxAgeDays * 86400);
        if (!$tooMany && !$tooOld) {
            continue;
        }
        if (@unlink($dir . DIRECTORY_SEPARATOR . $item['name'])) {
            $deleted[] = $item['name'];
        }
    }
    return $deleted;
}

function delete_database_backup(string $name): void
{
    $path = backup_path($name);
    if (!@unlink($path)) {
        throw new AppException(t('api.admin_backup_delete_failed'), 500);
    }
}

/**
 * Restaura una copia SQL. Antes crea una copia de seguridad del estado actual.
 *
 * @return array{restored_from: string, safety_backup: array{name: string, size: int, tables: int, rows: int}, statements: int}
 */
function restore_database_backup(PDO $pdo, string $name): array
{
    $path = backup_path($name);
    $sql = @file_get_contents($path);
    if (!is_string($sql) || trim($sql) === '') {
        throw new AppException(t('api.admin_backup_unreadable'), 500);
    }
    $statements = split_sql_script($sql);
    if ($statements === []) {
        throw new AppException(t('api.admin_backup_unreadable'), 500);
    }

    $dir = backup_dir();
    $safety = create_database_backup($pdo, $dir);

    $schemaFile = (string) (app_config()['reset']['schema_file'] ?? (dirname(__DIR__) . '/sql/schema.sql'));
    $schemaTables = [];
    if (is_file($schemaFile) && is_readable($schemaFile)) {
        $schemaSql = @file_get_contents($schemaFile);
        if (is_string($schemaSql)) {
            $schemaTables = schema_table_names(split_sql_script($schemaSql));
        }
    }
    $backupTables = schema_table_names($statements);
    foreach ($statements as $statement) {
        if (preg_match('/^\s*DROP\s+TABLE\s+(?:IF\s+EXISTS\s+)?`?([A-Za-z0-9_]+)`?/i', $statement, $m) === 1) {
            $backupTables[strtolower($m[1])] = $m[1];
        }
    }
    $tablesToDrop = $schemaTables + $backupTables;

    try {
        $pdo->exec('SET FOREIGN_KEY_CHECKS=0');
        $existing = [];
        foreach ($pdo->query('SHOW FULL TABLES')->fetchAll(PDO::FETCH_NUM) as $row) {
            $table = (string) ($row[0] ?? '');
            $type = strtoupper((string) ($row[1] ?? ''));
            if ($table !== '' && $type === 'BASE TABLE' && isset($tablesToDrop[strtolower($table)])) {
                $existing[] = $table;
            }
        }
        foreach ($existing as $table) {
            $pdo->exec('DROP TABLE IF EXISTS ' . quote_sql_identifier($table));
        }
        $executed = 0;
        foreach ($statements as $statement) {
            if (preg_match('/^\s*SET\s+(?:FOREIGN_KEY_CHECKS|NAMES)\b/i', $statement) === 1) {
                continue;
            }
            $pdo->exec($statement);
            $executed++;
        }
    } catch (Throwable $e) {
        log_app('Error restaurando copia ' . $name . ': ' . $e->getMessage());
        throw new AppException(t('api.admin_restore_failed', ['file' => $name]), 500);
    } finally {
        try {
            $pdo->exec('SET FOREIGN_KEY_CHECKS=1');
        } catch (Throwable $ignored) {
        }
    }

    return [
        'restored_from' => $name,
        'safety_backup' => $safety,
        'tables' => count($tablesToDrop),
        'statements' => $executed,
    ];
}
