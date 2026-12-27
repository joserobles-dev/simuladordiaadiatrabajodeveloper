<?php
declare(strict_types=1);

require_once __DIR__ . '/config.php';
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/helpers.php';
require_once __DIR__ . '/i18n.php';
require_once __DIR__ . '/rate_limit.php';
require_once __DIR__ . '/mail.php';
require_once __DIR__ . '/totp.php';
require_once __DIR__ . '/mfa.php';
require_once __DIR__ . '/reset.php';
require_once __DIR__ . '/backup.php';
require_once __DIR__ . '/onboarding.php';
require_once __DIR__ . '/webrtc.php';

date_default_timezone_set(app_config()['timezone']);
ini_set('display_errors', '0');
ini_set('display_startup_errors', '0');
ini_set('log_errors', '1');
error_reporting(E_ALL);

/**
 * Ruta pública de la aplicación (directorio que contiene api.php/login.php).
 * Funciona igual en la raíz del dominio o en un subdirectorio.
 */
function app_base_path(): string
{
    static $path = null;
    if (is_string($path)) {
        return $path;
    }

    $script = str_replace('\\', '/', (string) ($_SERVER['SCRIPT_NAME'] ?? ''));
    $dir = rtrim(str_replace('\\', '/', dirname($script)), '/');
    if ($dir === '' || $dir === '.' || $dir[0] !== '/') {
        $dir = $dir === '' || $dir === '.' ? '' : '/' . $dir;
    }
    $path = $dir . '/';
    return $path;
}

/** ¿La petición llega por HTTPS (directa o tras proxy)? */
function is_https(): bool
{
    if (!empty($_SERVER['HTTPS']) && strtolower((string) $_SERVER['HTTPS']) !== 'off') {
        return true;
    }
    if (($_SERVER['SERVER_PORT'] ?? '') === '443') {
        return true;
    }
    if (strtolower((string) ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '')) === 'https') {
        return true;
    }
    return false;
}

/** Inicia la sesión con cookies seguras y modo estricto. */
function start_app_session(): void
{
    if (session_status() === PHP_SESSION_ACTIVE) {
        return;
    }

    $config = app_config();
    $idle = (int) $config['security']['session_idle_seconds'];

    ini_set('session.use_strict_mode', '1');
    ini_set('session.use_only_cookies', '1');
    ini_set('session.cookie_httponly', '1');
    ini_set('session.cookie_samesite', 'Lax');
    ini_set('session.gc_maxlifetime', (string) $idle);

    session_name($config['security']['session_name']);
    session_set_cookie_params([
        'lifetime' => 0,
        'path' => app_base_path(),
        'secure' => is_https(),
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
    session_start();
}

/** Destruye la sesión y la cookie asociada. */
function end_app_session(): void
{
    if (session_status() !== PHP_SESSION_ACTIVE) {
        start_app_session();
    }
    $_SESSION = [];
    if (ini_get('session.use_cookies')) {
        $params = session_get_cookie_params();
        $cookie = [
            'expires' => time() - 42000,
            'path' => $params['path'] ?: app_base_path(),
            'secure' => (bool) $params['secure'],
            'httponly' => (bool) $params['httponly'],
            'samesite' => $params['samesite'] ?: 'Lax',
        ];
        if (!empty($params['domain'])) {
            $cookie['domain'] = $params['domain'];
        }
        setcookie(session_name(), '', $cookie);
    }
    session_destroy();
}

/**
 * Ruta del archivo que guarda la epoca de sesiones. Se rota tras un reinicio
 * de base de datos para invalidar las sesiones abiertas del resto de usuarios.
 */
function session_epoch_file(): string
{
    $config = app_config();
    $file = $config['security']['session_epoch_file'] ?? '';
    if (is_string($file) && $file !== '') {
        return $file;
    }
    return dirname(__DIR__) . '/storage/session_epoch';
}

/** Epoca de sesiones vigente ('0' si todavia no se ha creado el archivo). */
function current_session_epoch(): string
{
    $file = session_epoch_file();
    $value = @file_get_contents($file);
    if (is_string($value)) {
        $value = trim($value);
        if ($value !== '' && preg_match('/^[0-9a-f]{32}$/', $value) === 1) {
            return $value;
        }
    }
    return '0';
}

/** Genera y guarda una nueva epoca de sesiones de forma atomica. */
function rotate_session_epoch(): string
{
    $file = session_epoch_file();
    $dir = dirname($file);
    if (!is_dir($dir) && !@mkdir($dir, 0700, true) && !is_dir($dir)) {
        throw new RuntimeException('No se pudo crear el directorio de la epoca de sesiones.');
    }

    $epoch = bin2hex(random_bytes(16));
    $tmp = $file . '.tmp-' . bin2hex(random_bytes(4));
    if (@file_put_contents($tmp, $epoch . "\n", LOCK_EX) === false) {
        @unlink($tmp);
        throw new RuntimeException('No se pudo escribir la epoca de sesiones.');
    }
    @chmod($tmp, 0600);
    if (!@rename($tmp, $file)) {
        @unlink($tmp);
        throw new RuntimeException('No se pudo mover la epoca de sesiones.');
    }
    @chmod($file, 0600);
    return $epoch;
}

/**
 * Cabeceras de seguridad según el contexto.
 * - api: respuestas JSON sin recursos.
 * - auth/page: solo recursos propios (sin estilos/scripts inline ni CDNs).
 */
function send_security_headers(string $context = 'page'): void
{
    if (headers_sent()) {
        return;
    }

    header('X-Content-Type-Options: nosniff');
    header('Referrer-Policy: strict-origin-when-cross-origin');
    header('X-Frame-Options: DENY');
    header('Cross-Origin-Opener-Policy: same-origin');
    header('Cross-Origin-Resource-Policy: same-origin');
    header('X-Permitted-Cross-Domain-Policies: none');
    header('X-XSS-Protection: 0');
    header('Cache-Control: no-store, max-age=0');
    header('Pragma: no-cache');

    if (is_https()) {
        header('Strict-Transport-Security: max-age=31536000; includeSubDomains');
    }

    if ($context === 'api') {
        header('Permissions-Policy: accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=()');
        header("Content-Security-Policy: default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
        return;
    }

    if ($context === 'page') {
        header('Permissions-Policy: accelerometer=(), camera=(self), geolocation=(), gyroscope=(), magnetometer=(), microphone=(self), payment=(), usb=()');
        // Panel: sin inline, sin CDN, sin iframes. media-src blob: para la videollamada WebRTC.
        header("Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; media-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'");
        return;
    }

    header('Permissions-Policy: accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=()');
    // Login y paginas de cuenta: sin inline, sin CDN, sin iframes.
    header("Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; media-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'");
}

/** Escapa texto para HTML. */
function e(mixed $value): string
{
    return htmlspecialchars((string) $value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

/** Respuesta JSON y fin de ejecución. */
function json_response(array $payload, int $status = 200): never
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(
        $payload,
        JSON_UNESCAPED_UNICODE
        | JSON_UNESCAPED_SLASHES
        | JSON_INVALID_UTF8_SUBSTITUTE
        | JSON_HEX_TAG
        | JSON_HEX_AMP
        | JSON_HEX_APOS
        | JSON_HEX_QUOT
    );
    exit;
}

/** Lee y valida un cuerpo JSON. */
function read_json_body(): array
{
    $max = (int) app_config()['security']['max_body_bytes'];
    $declared = (int) ($_SERVER['CONTENT_LENGTH'] ?? 0);
    if ($declared > $max) {
        json_response(['status' => 'error', 'message' => t('api.request_too_large')], 413);
    }
    $raw = file_get_contents('php://input');
    if ($raw === false || $raw === '') {
        return [];
    }
    if (strlen($raw) > $max) {
        json_response(['status' => 'error', 'message' => t('api.request_too_large')], 413);
    }
    try {
        $data = json_decode($raw, true, 16, JSON_THROW_ON_ERROR);
    } catch (JsonException) {
        json_response(['status' => 'error', 'message' => t('api.invalid_json')], 400);
    }
    if (!is_array($data)) {
        json_response(['status' => 'error', 'message' => t('api.body_must_be_object')], 400);
    }
    return $data;
}

/** Token CSRF de la sesión actual. */
function csrf_token(): string
{
    start_app_session();
    if (empty($_SESSION['csrf_token']) || !is_string($_SESSION['csrf_token'])) {
        $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
    }
    return $_SESSION['csrf_token'];
}

/** Rota el token CSRF (tras iniciar sesión). */
function rotate_csrf_token(): string
{
    start_app_session();
    $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
    return $_SESSION['csrf_token'];
}

/** Comprueba el token CSRF en cabecera X-CSRF-Token o campo csrf_token. */
function verify_csrf(): void
{
    start_app_session();
    $sent = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? ($_POST['csrf_token'] ?? '');
    $expected = $_SESSION['csrf_token'] ?? '';
    if (!is_string($sent) || !is_string($expected) || $expected === '' || !hash_equals($expected, $sent)) {
        json_response(['status' => 'error', 'message' => t('api.invalid_csrf')], 403);
    }
}

/** Usuario autenticado actual (o null). Refresca rol/modo desde la BD en cada petición. */
function current_user(): ?array
{
    start_app_session();
    if (empty($_SESSION['user_id'])) {
        return null;
    }

    $idle = (int) app_config()['security']['session_idle_seconds'];
    $last = (int) ($_SESSION['last_activity'] ?? 0);
    if ($last > 0 && (time() - $last) > $idle) {
        end_app_session();
        return null;
    }

    // Sesiones emitidas antes de un reinicio de base de datos dejan de valer.
    $currentEpoch = current_session_epoch();
    $sessionEpoch = isset($_SESSION['session_epoch']) && is_string($_SESSION['session_epoch'])
        ? $_SESSION['session_epoch']
        : '0';
    if (!hash_equals($currentEpoch, $sessionEpoch)) {
        end_app_session();
        return null;
    }
    $_SESSION['session_epoch'] = $currentEpoch;

    try {
        $stmt = db()->prepare(
            'SELECT id, name, email, sprint_role, is_superadmin, learning_mode, mode_locked_by_teacher, assistant_enabled, daily_step, totp_enabled, session_version, created_at
             FROM users WHERE id = :id LIMIT 1'
        );
        $stmt->execute([':id' => (int) $_SESSION['user_id']]);
        $row = $stmt->fetch();
    } catch (Throwable $e) {
        log_app('Error cargando usuario de sesión: ' . $e->getMessage());
        return null;
    }

    if ($row === false) {
        end_app_session();
        return null;
    }

    // Si un superadministrador restablece la contraseña, las sesiones
    // abiertas de esa cuenta dejan de ser válidas.
    $currentVersion = max(1, (int) ($row['session_version'] ?? 1));
    $sessionVersion = max(1, (int) ($_SESSION['session_version'] ?? 1));
    if ($currentVersion !== $sessionVersion) {
        end_app_session();
        return null;
    }
    $_SESSION['session_version'] = $currentVersion;

    $_SESSION['last_activity'] = time();
    return normalize_user($row);
}

/** Exige sesión activa en la API; responde 401 si no la hay. */
function require_api_auth(): array
{
    $user = current_user();
    if ($user === null) {
        json_response(['status' => 'error', 'message' => t('api.auth_required')], 401);
    }
    return $user;
}

/* ---------- Limitación de intentos de login ---------- */

function login_attempts_recent(): array
{
    start_app_session();
    $window = (int) app_config()['security']['login_window_seconds'];
    $now = time();
    $attempts = $_SESSION['login_attempts'] ?? [];
    if (!is_array($attempts)) {
        $attempts = [];
    }
    $recent = [];
    foreach ($attempts as $ts) {
        if (is_int($ts) && ($now - $ts) < $window) {
            $recent[] = $ts;
        }
    }
    $_SESSION['login_attempts'] = $recent;
    return $recent;
}

function login_is_throttled(): bool
{
    return count(login_attempts_recent()) >= (int) app_config()['security']['login_max_attempts'];
}

function record_login_failure(): void
{
    $attempts = login_attempts_recent();
    $attempts[] = time();
    $_SESSION['login_attempts'] = $attempts;
}

function clear_login_failures(): void
{
    start_app_session();
    unset($_SESSION['login_attempts']);
}

/* ---------- Limitación por IP + email (independiente de la cookie) ---------- */

function login_throttle_key(string $email): string
{
    return shared_rate_limit_key('login', strtolower(trim($email)) . '|' . request_client_ip());
}

function login_throttle_is_blocked(string $email): bool
{
    $security = app_config()['security'];
    return shared_rate_limit_blocked(
        login_throttle_key($email),
        (int) $security['login_ip_max_attempts'],
        (int) $security['login_window_seconds']
    );
}

function login_throttle_record(string $email): void
{
    $security = app_config()['security'];
    shared_rate_limit_record(login_throttle_key($email), (int) $security['login_window_seconds']);
}

function login_throttle_clear(string $email): void
{
    shared_rate_limit_clear(login_throttle_key($email));
}
