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

    $localFile = __DIR__ . '/config.local.php';
    $local = [];
    if (is_file($localFile)) {
        $loaded = require $localFile;
        if (is_array($loaded)) {
            $local = $loaded;
        }
    }

    $environment = isset($local['environment']) && is_string($local['environment']) && $local['environment'] !== ''
        ? $local['environment']
        : $env('MODE', 'development');
    $isProduction = $environment === 'production';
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
            'require_superadmin_mfa' => filter_var($env('REQUIRE_SUPERADMIN_MFA', '1'), FILTER_VALIDATE_BOOL),
            'mfa_max_attempts' => 5,
            'mfa_pending_seconds' => 300,
            'register_max_attempts' => 5,
            'register_window_seconds' => 3600,
            'password_reset_max_attempts' => 5,
            'password_reset_window_seconds' => 3600,
            'max_body_bytes' => 65536,
            'session_epoch_file' => dirname(__DIR__) . '/storage/session_epoch',
        ],
        // URL publica base de la aplicacion (directorio app/public), por ejemplo
        // https://misitio.com/simuladordiaadiatrabajodeveloper/app/public
        // Si esta vacia se deduce de la peticion actual.
        'public_url' => trim($env('APP_URL', '')),
        'backups' => [
            'dir' => dirname(__DIR__) . '/storage/backups',
            'retention_count' => max(1, (int) $env('BACKUP_RETENTION_COUNT', '14')),
            'retention_days' => max(0, (int) $env('BACKUP_RETENTION_DAYS', '90')),
        ],
        'password_reset' => [
            'ttl_seconds' => max(300, (int) $env('PASSWORD_RESET_TTL', '3600')),
        ],
        // Correo saliente para recuperacion de contrasena. Si mail.enabled es
        // false, la recuperacion publica no envia nada y el superadmin puede
        // generar un enlace manual desde Administracion.
        'mail' => [
            'enabled' => filter_var($env('MAIL_ENABLED', '0'), FILTER_VALIDATE_BOOL),
            'transport' => strtolower($env('MAIL_TRANSPORT', 'mail')),
            'host' => $env('MAIL_HOST', ''),
            'port' => (int) $env('MAIL_PORT', '587'),
            'encryption' => strtolower($env('MAIL_ENCRYPTION', 'tls')),
            'username' => $env('MAIL_USERNAME', ''),
            'password' => $env('MAIL_PASSWORD', ''),
            'timeout' => max(3, (int) $env('MAIL_TIMEOUT', '10')),
            'from' => $env('MAIL_FROM', 'no-reply@localhost'),
            'from_name' => $env('MAIL_FROM_NAME', 'Simulador de Equipo Fullstack'),
            'log_file' => dirname(__DIR__) . '/storage/mail.log',
        ],
        // Videollamada WebRTC P2P: senalizacion por polling HTTP y servidores
        // ICE configurables (STUN publico por defecto; anade TURN si hace falta).
        'webrtc' => [
            'room' => 'equipo',
            'peer_ttl_seconds' => 25,
            'signal_ttl_seconds' => 120,
            'max_signals_per_poll' => 100,
            'poll_interval_ms' => 1500,
            'ice_servers' => [
                ['urls' => ['stun:stun.l.google.com:19302']],
            ],
        ],
        // Reinicio de la BD desde el panel docente. Desactivado por defecto en
        // producción: para permitirlo hay que activarlo explícitamente y
        // configurar un seed propio o 'preserve_users' => true. En desarrollo
        // se recargan esquema y seed de ejemplo.
        'setup' => [
            // Asistente web de primera instalación (app/public/setup.php).
            // Solo se activa si hay un token de al menos 16 caracteres y la
            // base de datos aún no tiene usuarios ni el archivo de bloqueo.
            'token' => trim($env('SETUP_TOKEN', '')),
            'lock_file' => dirname(__DIR__) . '/storage/setup.lock',
        ],
        'reset' => [
            'enabled' => !$isProduction,
            'backup_dir' => dirname(__DIR__) . '/storage/backups',
            'schema_file' => __DIR__ . '/../sql/schema.sql',
            'seed_file' => $isProduction ? false : $demoSeed,
            'preserve_users' => false,
            'allowed_views' => [],
        ],
    ];

    if ($local !== []) {
        $config = array_replace_recursive($config, $local);
    }

    return $config;
}

return app_config();
