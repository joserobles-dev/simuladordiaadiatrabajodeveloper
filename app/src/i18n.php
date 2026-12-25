<?php
declare(strict_types=1);

/**
 * Soporte multiidioma (catalán por defecto, castellano e inglés).
 *
 * Resolución: ?lang= válido > cookie > sesión > catalán (por defecto).
 * El idioma elegido se guarda en cookie (path /) y, si hay sesión activa,
 * también en la sesión para que la API responda en el mismo idioma.
 */

const APP_LOCALES = ['ca', 'es', 'en'];
const APP_DEFAULT_LOCALE = 'ca';
const APP_LOCALE_COOKIE = 'simulador_lang';

/** Nombres nativos de los idiomas disponibles. */
function locale_native_names(): array
{
    return [
        'ca' => 'Català',
        'es' => 'Castellano',
        'en' => 'English',
    ];
}

/** Código BCP-47 para <html lang>, fechas y cabeceras. */
function locale_bcp47(?string $locale = null): string
{
    $locale = $locale ?? current_locale();
    return match ($locale) {
        'es' => 'es-ES',
        'en' => 'en-GB',
        default => 'ca-ES',
    };
}

/** Normaliza un código de idioma recibido del cliente. */
function normalize_locale(mixed $value): ?string
{
    if (!is_string($value)) {
        return null;
    }
    $value = strtolower(trim($value));
    if ($value === '') {
        return null;
    }
    $value = str_replace('_', '-', $value);
    $parts = explode('-', $value);
    $base = $parts[0] ?? '';
    if ($base === 'ca' || $base === 'cat') {
        return 'ca';
    }
    if ($base === 'es' || $base === 'spa') {
        return 'es';
    }
    if ($base === 'en' || $base === 'eng') {
        return 'en';
    }
    return null;
}

/** Idioma activo en esta petición. */
function current_locale(): string
{
    $locale = $GLOBALS['__app_locale'] ?? null;
    if (is_string($locale) && in_array($locale, APP_LOCALES, true)) {
        return $locale;
    }
    return APP_DEFAULT_LOCALE;
}

function set_current_locale(string $locale): void
{
    if (!in_array($locale, APP_LOCALES, true)) {
        $locale = APP_DEFAULT_LOCALE;
    }
    $GLOBALS['__app_locale'] = $locale;
}

/** Guarda la preferencia de idioma en cookie y en la sesión activa (si existe). */
function persist_locale(string $locale): void
{
    if (!in_array($locale, APP_LOCALES, true)) {
        return;
    }
    set_current_locale($locale);

    if (session_status() === PHP_SESSION_ACTIVE) {
        $_SESSION['locale'] = $locale;
    }

    if (!headers_sent()) {
        $secure = function_exists('is_https') ? is_https() : false;
        setcookie(APP_LOCALE_COOKIE, $locale, [
            'expires' => time() + 31536000,
            'path' => '/',
            'secure' => $secure,
            'httponly' => true,
            'samesite' => 'Lax',
        ]);
    }
}

/**
 * Resuelve el idioma de la petición.
 * Llama a persist_locale cuando llega un ?lang= válido.
 * En páginas públicas sin sesión (portada) puede llamarse con false.
 */
function init_locale(bool $withSession = true): string
{
    if ($withSession) {
        start_app_session();
    }

    $fromQuery = null;
    if (isset($_GET['lang'])) {
        $fromQuery = normalize_locale($_GET['lang']);
    }
    if ($fromQuery !== null) {
        persist_locale($fromQuery);
        return $fromQuery;
    }

    $fromCookie = normalize_locale($_COOKIE[APP_LOCALE_COOKIE] ?? null);
    if ($fromCookie !== null) {
        set_current_locale($fromCookie);
        if (session_status() === PHP_SESSION_ACTIVE && (($_SESSION['locale'] ?? null) !== $fromCookie)) {
            $_SESSION['locale'] = $fromCookie;
        }
        return $fromCookie;
    }

    if (session_status() === PHP_SESSION_ACTIVE) {
        $fromSession = normalize_locale($_SESSION['locale'] ?? null);
        if ($fromSession !== null) {
            set_current_locale($fromSession);
            return $fromSession;
        }
    }

    // El catalán es el idioma principal y por defecto si no hay preferencia guardada.
    set_current_locale(APP_DEFAULT_LOCALE);
    return APP_DEFAULT_LOCALE;
}

/** Carga (en memoria) el diccionario de un idioma. */
function locale_dictionary(string $locale): array
{
    static $dictionaries = [];
    if (!in_array($locale, APP_LOCALES, true)) {
        $locale = APP_DEFAULT_LOCALE;
    }
    if (!isset($dictionaries[$locale])) {
        $file = __DIR__ . '/lang/' . $locale . '.php';
        $data = is_file($file) ? require $file : [];
        $dictionaries[$locale] = is_array($data) ? $data : [];
    }
    return $dictionaries[$locale];
}

/** Traduce una clave con sustitución de parámetros {nombre}. */
function t(string $key, array $params = []): string
{
    $locale = current_locale();
    $dictionary = locale_dictionary($locale);
    $value = $dictionary[$key] ?? null;

    if (!is_string($value)) {
        $fallback = locale_dictionary(APP_DEFAULT_LOCALE);
        $value = $fallback[$key] ?? null;
    }
    if (!is_string($value)) {
        return $key;
    }
    if ($params === []) {
        return $value;
    }

    $replacements = [];
    foreach ($params as $name => $param) {
        $replacements['{' . $name . '}'] = (string) $param;
    }
    return strtr($value, $replacements);
}

/** Atajo para escapar texto traducido dentro de HTML. */
function te(string $key, array $params = []): string
{
    return htmlspecialchars(t($key, $params), ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

/** Selector de idioma accesible. */
function language_switcher(?string $baseUrl = null, array $query = [], string $class = 'lang-switch'): string
{
    $current = current_locale();
    $names = locale_native_names();
    $aria = t('lang.switch_aria');

    $html = '<nav class="' . htmlspecialchars($class, ENT_QUOTES, 'UTF-8') . '" aria-label="' . htmlspecialchars($aria, ENT_QUOTES, 'UTF-8') . '">';
    foreach (APP_LOCALES as $locale) {
        $params = $query;
        $params['lang'] = $locale;
        $href = ($baseUrl ?? '') . '?' . http_build_query($params);
        $attrs = ' href="' . htmlspecialchars($href, ENT_QUOTES, 'UTF-8') . '"'
            . ' hreflang="' . $locale . '"'
            . ' lang="' . $locale . '"'
            . ' aria-label="' . te('lang.switch_item_aria', ['name' => $names[$locale] ?? $locale, 'code' => strtoupper($locale)]) . '"';
        if ($locale === $current) {
            $attrs .= ' aria-current="true"';
        }
        $html .= '<a' . $attrs . '>' . strtoupper($locale) . '</a>';
    }
    $html .= '</nav>';
    return $html;
}

/** Diccionario JSON (seguro para <script>) con las claves de la portada. */
function landing_i18n_json(): string
{
    $dictionary = locale_dictionary(current_locale());
    $landing = [];
    foreach ($dictionary as $key => $value) {
        if (str_starts_with((string) $key, 'landing.') && is_string($value)) {
            $landing[substr($key, 8)] = $value;
        }
    }
    $json = json_encode(
        $landing,
        JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT
    );
    return is_string($json) ? $json : '{}';
}

/**
 * Renderiza la plantilla de la portada sustituyendo marcadores:
 *   {{locale}}, {{html_lang}}, {{base_path}}, {{base_public}}, {{lang_switch}},
 *   {{landing_i18n_json}}, {{t:clave}} (escapado) y {{html:clave}} (confianza).
 */
function render_landing_template(string $template, string $basePath): string
{
    $replacements = [
        '{{locale}}' => current_locale(),
        '{{html_lang}}' => locale_bcp47(),
        '{{base_path}}' => htmlspecialchars($basePath, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'),
        '{{base_public}}' => htmlspecialchars($basePath . '/app/public/', ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'),
        '{{lang_switch}}' => language_switcher($basePath . '/', [], 'lang-switch'),
        '{{landing_i18n_json}}' => landing_i18n_json(),
    ];

    $html = strtr($template, $replacements);

    $html = preg_replace_callback(
        '/\{\{t:([a-zA-Z0-9_.]+)\}\}/',
        static function (array $m): string {
            return htmlspecialchars(t($m[1]), ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
        },
        $html
    ) ?? $html;

    $html = preg_replace_callback(
        '/\{\{html:([a-zA-Z0-9_.]+)\}\}/',
        static function (array $m): string {
            $allowed = ['landing.story_p1', 'landing.story_p2', 'landing.story_p3'];
            return in_array($m[1], $allowed, true) ? t($m[1]) : '';
        },
        $html
    ) ?? $html;

    return $html;
}
