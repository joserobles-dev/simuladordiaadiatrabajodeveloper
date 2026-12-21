<?php
declare(strict_types=1);

/**
 * Entrada pública del proyecto.
 * Sirve la portada (plantilla app/public/inicio.html) en catalán por defecto,
 * castellano o inglés, tanto en la raíz de un dominio como en un subdirectorio:
 * /simuladordiaadiatrabajodeveloper/
 *
 * La portada usa un <style> y un <script> inline propios; se autorizan con un
 * nonce aleatorio por petición (CSP estricta, sin unsafe-inline).
 */

require_once __DIR__ . '/app/src/bootstrap.php';

init_locale(false);

$landingFile = __DIR__ . '/app/public/inicio.html';

header_remove('X-Powered-By');

$isHttps = is_https();

if (!is_file($landingFile)) {
    http_response_code(500);
    header('Content-Type: text/plain; charset=utf-8');
    header('X-Content-Type-Options: nosniff');
    echo 'No se encuentra la portada.';
    exit;
}

$nonce = base64_encode(random_bytes(18));

header('Content-Type: text/html; charset=UTF-8');
header('Content-Language: ' . locale_bcp47());
header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: DENY');
header('Referrer-Policy: strict-origin-when-cross-origin');
header('Cross-Origin-Opener-Policy: same-origin');
header('Cross-Origin-Resource-Policy: same-origin');
header('X-Permitted-Cross-Domain-Policies: none');
header('X-XSS-Protection: 0');
header('Permissions-Policy: accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=()');
header('Cache-Control: no-store, max-age=0');
header('Pragma: no-cache');
header(
    "Content-Security-Policy: default-src 'none'; style-src 'nonce-{$nonce}'; script-src 'nonce-{$nonce}'; "
    . "img-src 'self' data:; font-src 'none'; connect-src 'none'; media-src 'none'; object-src 'none'; "
    . "base-uri 'self'; form-action 'self'; frame-ancestors 'none'"
);
if ($isHttps) {
    header('Strict-Transport-Security: max-age=31536000; includeSubDomains');
}

$scriptName = str_replace('\\', '/', (string) ($_SERVER['SCRIPT_NAME'] ?? '/index.php'));
$basePath = rtrim(dirname($scriptName), '/');
$assetBase = $basePath . '/app/public/';

$template = file_get_contents($landingFile);
if ($template === false) {
    http_response_code(500);
    header('Content-Type: text/plain; charset=utf-8');
    echo 'No se puede leer la portada.';
    exit;
}

$html = render_landing_template($template, $basePath);

$baseTag = '<base href="' . htmlspecialchars($assetBase, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8') . '">';

// Inyecta <base> para que los enlaces relativos de la portada resuelvan
// desde app/public/ aunque la URL pública sea la raíz del subdirectorio.
$html = preg_replace('/<head>/i', "<head>\n" . $baseTag, $html, 1) ?? $html;

// Autoriza únicamente los bloques inline propios mediante nonce.
$html = preg_replace_callback(
    '/<(style|script)(\s[^>]*)?>/i',
    static function (array $m) use ($nonce): string {
        $tag = strtolower($m[1]);
        $attrs = $m[2] ?? '';
        $attrs = preg_replace('/\snonce="[^"]*"/i', '', $attrs) ?? $attrs;
        return '<' . $tag . $attrs . ' nonce="' . $nonce . '">';
    },
    $html
) ?? $html;

echo $html;
