<?php
declare(strict_types=1);

/**
 * Script legado de instalación.
 *
 * Ya NO crea usuarios ni ejecuta SQL desde la web. La base de datos se
 * inicializa con app/sql/schema.sql y, solo en desarrollo, docker/mysql/seed.sql
 * (ver DESPLIEGUE.md). Se conserva únicamente como ayuda por CLI.
 */

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    header('Content-Type: text/plain; charset=utf-8');
    echo "No encontrado.\n";
    exit;
}

fwrite(STDOUT, "Este proyecto ya no se instala desde el navegador.\n\n");
fwrite(STDOUT, "Puesta en marcha:\n");
fwrite(STDOUT, "  - Docker: docker compose up -d --build\n");
fwrite(STDOUT, "  - Hosting: importa app/sql/schema.sql desde phpMyAdmin\n");
fwrite(STDOUT, "    y configura la conexión en app/src/config.local.php o variables de entorno.\n");
fwrite(STDOUT, "  - Usuarios de ejemplo (solo desarrollo): docker/mysql/seed.sql\n\n");
fwrite(STDOUT, "Más detalles en DESPLIEGUE.md.\n");
