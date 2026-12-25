<?php
declare(strict_types=1);

/**
 * Comprueba que los diccionarios ca/es/en tienen exactamente las mismas
 * claves y que todas las claves referenciadas por PHP y JS existen.
 */
$root = dirname(__DIR__);

$dicts = [];
foreach (['ca', 'es', 'en'] as $locale) {
    $dicts[$locale] = require $root . '/app/src/lang/' . $locale . '.php';
}
$base = $dicts['ca'];
$fail = 0;

foreach (['es', 'en'] as $locale) {
    $missing = array_diff_key($base, $dicts[$locale]);
    $extra = array_diff_key($dicts[$locale], $base);
    if ($missing) {
        echo "FALTAN en $locale: " . implode(', ', array_keys($missing)) . "\n";
        $fail++;
    }
    if ($extra) {
        echo "SOBRAN en $locale: " . implode(', ', array_keys($extra)) . "\n";
        $fail++;
    }
}

/** @return list<string> */
function scan_files(string $dir, string $extension): array
{
    $files = [];
    if (!is_dir($dir)) {
        return $files;
    }
    $iterator = new RecursiveIteratorIterator(
        new RecursiveDirectoryIterator($dir, FilesystemIterator::SKIP_DOTS)
    );
    foreach ($iterator as $file) {
        if ($file instanceof SplFileInfo && $file->isFile() && strtolower($file->getExtension()) === $extension) {
            $files[] = $file->getPathname();
        }
    }
    sort($files);
    return $files;
}

$used = [];

// PHP: t('clave'), te('clave'), tr('clave')
$phpFiles = array_merge([$root . '/index.php'], scan_files($root . '/app/src', 'php'), scan_files($root . '/app/public', 'php'));
foreach ($phpFiles as $file) {
    $contents = file_get_contents($file);
    if ($contents === false) {
        continue;
    }
    if (preg_match_all("/\\b(?:tr|t|te)\\('([a-z0-9_]+\\.[a-z0-9_]+)'/", $contents, $matches)) {
        foreach ($matches[1] as $key) {
            $used[$key][] = substr($file, strlen($root) + 1);
        }
    }
}

// JS: tr('clave'), I18n.t('clave'), {{t:clave}}
$jsFiles = scan_files($root . '/app/public/assets/js', 'js');
foreach ($jsFiles as $file) {
    if (basename($file) === 'i18n.js') {
        continue;
    }
    $contents = file_get_contents($file);
    if ($contents === false) {
        continue;
    }
    if (preg_match_all("/\\btr\\('([a-z0-9_]+\\.[a-z0-9_]+)'/", $contents, $matches)) {
        foreach ($matches[1] as $key) {
            $used[$key][] = substr($file, strlen($root) + 1);
        }
    }
    if (preg_match_all("/\\b(?:I18n\\.)?t\\('([a-z0-9_]+\\.[a-z0-9_]+)'/", $contents, $matches)) {
        foreach ($matches[1] as $key) {
            $used[$key][] = substr($file, strlen($root) + 1);
        }
    }
}
$htmlFiles = scan_files($root . '/app/public', 'html');
foreach ($htmlFiles as $file) {
    $contents = file_get_contents($file);
    if ($contents === false) {
        continue;
    }
    if (preg_match_all('/\\{\\{t:([a-z0-9_]+\\.[a-z0-9_]+)\\}\\}/', $contents, $matches)) {
        foreach ($matches[1] as $key) {
            $used[$key][] = substr($file, strlen($root) + 1);
        }
    }
}

foreach ($used as $key => $files) {
    if (!isset($base[$key])) {
        echo "CLAVE USADA NO DEFINIDA: $key (" . implode(', ', array_unique($files)) . ")\n";
        $fail++;
    }
}

echo "Claves totales: " . count($base) . " · usadas: " . count($used) . "\n";
echo $fail === 0 ? "TODO OK\n" : "FALLOS: $fail\n";
exit($fail === 0 ? 0 : 1);
