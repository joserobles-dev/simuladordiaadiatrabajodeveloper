<?php
declare(strict_types=1);

/**
 * Configuración de la aplicación.
 *
 * Precedencia:
 *   1. app/src/config.local.php (opcional, no versionado; ideal para hosting)
 *   2. Variables de entorno (DB_HOST, DB_NAME, DB_USER, DB_PASS, DB_PORT, MODE...)
 *   3. Valores por defecto para desarrollo local
 */
function app_config(): array
{
    static $config = null;
    if (is_array($config)) {
        return $config;
    }

    $env = static function (string $key, string $default): string {
        $value = getenv($key);
        return ($value !== false && $value !== '') ? $value : $default;
    };

    $environment = $env('MODE', 'development');
    $demoSeed = dirname(__DIR__, 2) . '/docker/mysql/seed.sql';

    $config = [
        'appName' => $env('APP_NAME', 'Simulador de Equipo Fullstack'),
        'environment' => $environment,
        'timezone' => $env('APP_TIMEZONE', 'Europe/Madrid'),
        'db' => [
            'host' => $env('DB_HOST', 'localhost'),
            'port' => (int) $env('DB_PORT', '3306'),
            'name' => $env('DB_NAME', 'simudor'),
            'user' => $env('DB_USER', 'root'),
            'pass' => getenv('DB_PASS') !== false ? (string) getenv('DB_PASS') : '',
        ],
        'security' => [
            'session_name' => 'simulador_session',
            'session_idle_seconds' => 7200,
            'login_max_attempts' => 5,
            'login_ip_max_attempts' => 8,
            'login_window_seconds' => 900,
            'max_body_bytes' => 65536,
        ],
        // Reinicio de la BD desde el panel docente. En desarrollo/demo local se
        // recargan esquema y seed de ejemplo; en producción solo se aplica el
        // esquema salvo que se configure un 'seed_file' propio explícitamente.
        'reset' => [
            'backup_dir' => dirname(__DIR__) . '/storage/backups',
            'schema_file' => __DIR__ . '/../sql/schema.sql',
            'seed_file' => $environment === 'production' ? false : $demoSeed,
        ],
    ];

    $localFile = __DIR__ . '/config.local.php';
    if (is_file($localFile)) {
        $local = require $localFile;
        if (is_array($local)) {
            $config = array_replace_recursive($config, $local);
        }
    }

    return $config;
}

return app_config();
