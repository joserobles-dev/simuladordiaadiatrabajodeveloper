<?php
declare(strict_types=1);

/**
 * Copia de seguridad automatica por CLI para cron.
 *
 * Uso:
 *   php tools/backup.php [--no-prune] [--json]
 *
 * Lee la configuracion de app/src/config.php, config.local.php y variables de
 * entorno (DB_HOST, DB_NAME, DB_USER, DB_PASS, BACKUP_RETENTION_COUNT,
 * BACKUP_RETENTION_DAYS). Crea una copia SQL en app/storage/backups y aplica
 * la retencion configurada. Pensado para ejecutarse desde cron:
 *
 *   0 3 * * * cd /ruta/app && php tools/backup.php >/dev/null 2>&1
 */

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

require_once __DIR__ . '/../app/src/bootstrap.php';

$args = array_slice($argv ?? [], 1);
$noPrune = in_array('--no-prune', $args, true);
$json = in_array('--json', $args, true);
foreach ($args as $arg) {
    if (!in_array($arg, ['--no-prune', '--json'], true)) {
        fwrite(STDERR, "Opcion no reconocida: {$arg}\n");
        exit(2);
    }
}

try {
    $pdo = db();
    $dir = backup_dir();
    $backup = create_database_backup($pdo, $dir);
    $deleted = $noPrune ? [] : prune_database_backups($dir);
    $result = [
        'status' => 'success',
        'backup' => $backup,
        'deleted' => $deleted,
        'retention' => [
            'count' => (int) (app_config()['backups']['retention_count'] ?? 14),
            'days' => (int) (app_config()['backups']['retention_days'] ?? 90),
        ],
    ];
    if ($json) {
        echo json_encode($result, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) . "\n";
    } else {
        echo 'Copia creada: ' . $backup['name'] . ' (' . $backup['size'] . " bytes, {$backup['tables']} tablas, {$backup['rows']} filas)\n";
        echo 'Copias antiguas eliminadas: ' . (count($deleted) > 0 ? implode(', ', $deleted) : 'ninguna') . "\n";
    }
    exit(0);
} catch (Throwable $e) {
    log_app('Error en backup CLI: ' . $e->getMessage());
    if ($json) {
        echo json_encode(['status' => 'error', 'message' => $e->getMessage()], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) . "\n";
    } else {
        fwrite(STDERR, 'Error creando la copia: ' . $e->getMessage() . "\n");
    }
    exit(1);
}
