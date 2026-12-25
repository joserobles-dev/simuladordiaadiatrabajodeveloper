<?php
declare(strict_types=1);

/**
 * Genera app/public/assets/js/i18n.js a partir de app/src/lang/{ca,es,en}.php.
 * Uso:
 *   php tools/gen-i18n.php          -> regenera el archivo
 *   php tools/gen-i18n.php --check  -> solo comprueba que esta actualizado
 */
$root = dirname(__DIR__);
$checkOnly = in_array('--check', $argv ?? [], true);

$dictionaries = [];
foreach (['ca', 'es', 'en'] as $locale) {
    $dictionaries[$locale] = require $root . '/app/src/lang/' . $locale . '.php';
}

$json = json_encode(
    $dictionaries,
    JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT
);

$js = <<<'JS'
// app/public/assets/js/i18n.js
/**
 * Diccionario de interfaz para el panel y el acceso.
 * Generado a partir de app/src/lang/{ca,es,en}.php.
 * El idioma se toma de <html lang="ca-ES|es-ES|en-GB">, con catalán por defecto.
 */
(function () {
    'use strict';

    var DICTIONARIES = __DICTIONARIES__;

    function detectLocale() {
        var lang = String(document.documentElement.lang || '').toLowerCase();
        if (lang.indexOf('es') === 0) return 'es';
        if (lang.indexOf('en') === 0) return 'en';
        return 'ca';
    }

    var LOCALE = detectLocale();

    function lookup(locale, key) {
        var dictionary = DICTIONARIES[locale] || DICTIONARIES.ca || {};
        var value = dictionary[key];
        return typeof value === 'string' ? value : null;
    }

    function t(key, params) {
        var template = lookup(LOCALE, key);
        if (template === null) template = lookup('ca', key);
        if (template === null) template = String(key);
        if (!params) return template;
        return template.replace(/\{(\w+)\}/g, function (match, name) {
            return Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : match;
        });
    }

    window.I18n = Object.freeze({
        locale: LOCALE,
        bcp47: LOCALE === 'es' ? 'es-ES' : (LOCALE === 'en' ? 'en-GB' : 'ca-ES'),
        t: t
    });
})();
JS;

$js = str_replace('__DICTIONARIES__', $json, $js);
$target = $root . '/app/public/assets/js/i18n.js';

if ($checkOnly) {
    $current = is_file($target) ? file_get_contents($target) : false;
    if ($current !== $js) {
        fwrite(STDERR, "i18n.js no está actualizado. Ejecuta: php tools/gen-i18n.php\n");
        exit(1);
    }
    echo "i18n.js actualizado (" . strlen($js) . " bytes)\n";
    exit(0);
}

file_put_contents($target, $js);
echo "written " . strlen($js) . " bytes\n";
