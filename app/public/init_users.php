<?php
declare(strict_types=1);

/**
 * Script legado de inicialización de usuarios.
 *
 * Desactivado: no inserta usuarios ni acepta peticiones web. Los usuarios de
 * ejemplo se cargan con docker/mysql/seed.sql únicamente en desarrollo.
 */

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    header('Content-Type: text/plain; charset=utf-8');
    echo "No encontrado.\n";
    exit;
}

fwrite(STDOUT, "Desactivado: usa docker/mysql/seed.sql en desarrollo o crea las cuentas del aula con la API/BD.\n");
