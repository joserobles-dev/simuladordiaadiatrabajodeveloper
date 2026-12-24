# Despliegue: Docker (PHP 8.5/8.6) y hosting compartido

## 1. Docker

Requisitos: Docker Desktop en marcha.

```powershell
# Opcional: personalizar versión de PHP, puerto y credenciales de la BD
Copy-Item .env.example .env

# Construir y levantar (web + MariaDB)
docker compose up -d --build

# Comprobar estado y versión real de PHP
docker compose ps
docker compose exec web php -v
```

URL local (misma ruta relativa que en producción):

- Portada: <http://localhost:8080/simuladordiaadiatrabajodeveloper/>
- Acceso: <http://localhost:8080/simuladordiaadiatrabajodeveloper/app/public/login.php>

### Cambiar a PHP 8.6

En `.env`:

```dotenv
PHP_VERSION=8.6
```

Y reconstruir:

```powershell
docker compose build --no-cache
docker compose up -d
```

La imagen base es `php:${PHP_VERSION}-apache` (etiquetas oficiales `8.5` y `8.6`) con `pdo_mysql`, `mod_rewrite` y `mod_headers`.

### Base de datos de desarrollo

La primera vez que se crea el volumen `db_data`, MariaDB ejecuta:

1. `app/sql/schema.sql` → tablas.
2. `docker/mysql/seed.sql` → cuentas, sprint, tickets y mensajes de ejemplo.

El seed es idempotente y **solo para desarrollo/demo**. No debe cargarse en un entorno real.

| Correo | Contraseña | Rol |
|---|---|---|
| `admin@alumno.com` | `admin123` | Docente |
| `juan.perez@alumno.com` | `juan123` | Alumno, modo guiado |
| `juan.dev@empresa.com` | `devJuanPass` | Alumno, modo guiado |

Comandos útiles:

```powershell
docker compose logs -f web      # errores PHP/Apache
docker compose logs -f db       # errores MariaDB
docker compose down             # detener (conserva la BD)
docker compose down -v          # detener y borrar la BD (se re-inicializa)
```

El contenedor monta el proyecto en `/var/www/html/simuladordiaadiatrabajodeveloper`, de modo que Apache aplica el `.htaccess` raíz igual que en el hosting.

### Reinicio de base de datos desde el panel docente

Con la aplicación levantada, el docente también puede reiniciar la BD con el botón **Reiniciar la base de datos** de la cabecera. Antes de borrar nada crea un volcado SQL en `app/storage/backups/` dentro del proyecto montado; el archivo también queda disponible en el host en `app/storage/backups/db-backup-AAAA-MM-DD-HHMMSS-xxxxxxxx.sql`. En Docker el usuario de Apache puede escribir esa carpeta sin ajustes. Comprueba el resultado con:

```powershell
docker compose exec web sh -c 'ls -la app/storage/backups'
```

La carpeta está bloqueada por web (`.htaccess` propio y regla `^app/(?:src|sql|storage)` del `.htaccess` raíz) y los `.sql` están ignorados por Git. El reinicio local (`MODE` distinto de `production`) recarga `app/sql/schema.sql` y `docker/mysql/seed.sql`; con `MODE=production` solo aplica el esquema salvo que definas `reset.seed_file` en `config.local.php`.

## 2. Publicar en hosting compartido (cdmon u otro Apache)

Objetivo: `https://puntomalgratdemar.com/simuladordiaadiatrabajodeveloper/`

1. Sube el contenido del proyecto a `public_html/simuladordiaadiatrabajodeveloper/` (debe existir `.../simuladordiaadiatrabajodeveloper/index.php`).
2. Selecciona **PHP 8.5 o 8.6** para ese dominio/subdirectorio.
3. Crea una base de datos y un usuario MySQL/MariaDB desde el panel.
4. Importa `app/sql/schema.sql` con phpMyAdmin sobre esa base de datos. No importes `docker/mysql/seed.sql` en producción.
5. Configura la conexión. Recomendado: crea `app/src/config.local.php` (fuera de Git y bloqueado por `.htaccess`):

```php
<?php
declare(strict_types=1);

return [
    'environment' => 'production',
    'db' => [
        'host' => 'localhost',
        'port' => 3306,
        'name' => 'tu_base_de_datos',
        'user' => 'tu_usuario',
        'pass' => 'tu_contraseña_segura',
    ],
];
```

También se pueden usar variables de entorno (`DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASS`, `MODE`, `APP_TIMEZONE`) si el hosting las permite.

Configuración opcional del reinicio de base de datos (si no se indica, se usan los valores por defecto seguros):

```php
<?php
return [
    'environment' => 'production',
    'db' => [/* ... */],
    'reset' => [
        // Carpeta de copias. Debe existir y ser escribible por PHP; debe quedar fuera de la web.
        'backup_dir' => dirname(__DIR__) . '/storage/backups',
        // Esquema que se recarga tras el borrado.
        'schema_file' => dirname(__DIR__) . '/sql/schema.sql',
        // false = dejar la base de datos solo con el esquema (recomendado en producción).
        // O un archivo .sql propio con los datos iniciales del aula.
        'seed_file' => false,
    ],
];
```

Antes de usar el botón en hosting compartido:

- Crea `app/storage/backups/` con permisos de escritura para el usuario de PHP (por ejemplo, `755` o `775` según el hosting, o el propietario de la cuenta). Si no es escribible, el reinicio responde con un error y **no modifica la base de datos**.
- Comprueba que `app/storage/backups/` y cualquier `.sql` no se puedan descargar por HTTP (`403`), incluso si el hosting ignora `.htaccess` anidados.
- Ten en cuenta que el reinicio borra todas las tablas y vistas de la base de datos configurada. Úsalo solo personal autorizado y conserva copias externas según la política del centro; las copias locales contienen datos personales y hashes de contraseñas.
- Si tras el reinicio tu cuenta de docente no existe en el estado inicial, la aplicación cerrará la sesión; vuelve a entrar con una cuenta presente en el esquema/seed restaurado.

6. Comprueba que el hosting tenga `AllowOverride All` (o al menos `FileInfo Options=Indexes,MultiViews` para `.htaccess`). Si no lo permite, aplica las reglas equivalentes en Nginx/LiteSpeed (ver abajo).
7. Crea las cuentas reales del aula. Los scripts web `install.php` e `init_users.php` están desactivados y bloqueados; no sirven para dar de alta usuarios.
8. Entra en `https://puntomalgratdemar.com/simuladordiaadiatrabajodeveloper/` y verifica el login.

### Actualizar una instalación existente

`app/sql/schema.sql` usa `CREATE TABLE IF NOT EXISTS`, por lo que no añade columnas nuevas a tablas que ya existen. Si actualizas una instalación anterior a la incorporación del asistente, ejecuta una vez en phpMyAdmin:

```sql
ALTER TABLE users
    ADD COLUMN assistant_enabled TINYINT(1) NOT NULL DEFAULT 1
    AFTER mode_locked_by_teacher;
```

Las cuentas existentes quedarán con la guía automática activada (`1`). Si la columna ya existe, MariaDB devolverá un aviso de columna duplicada y no hay que hacer nada más. En Docker no hace falta: `docker compose down -v && docker compose up -d` recrea la base de datos desde el esquema actual.

Si actualizas desde una versión anterior al botón de reinicio, asegúrate de que `app/storage/backups/` existe y es escribible, y de que el `.htaccess` raíz incluye la regla `RewriteRule ^app/(?:src|sql|storage)(?:/|$) - [F,L,NC]`.

### Qué hace el proyecto para funcionar en subdirectorio

- `index.php` en la raíz sirve `app/public/inicio.html`, inyecta dinámicamente `<base href=".../app/public/">` según la ruta pública y autoriza los bloques inline de la portada con un `nonce` CSP por petición.
- `login.php`, el panel, la API y el JavaScript usan rutas relativas (`api.php`, `index.php`, `login.php`, `assets/...`).
- Las cookies de sesión usan como `path` el directorio público de la app (`.../app/public/`), no la raíz del dominio.
- `.htaccess` fija `DirectoryIndex index.php index.html`, desactiva el listado de directorios y bloquea:
  - `.git`, `.env*`, `Dockerfile`, `docker-compose.yml`, `.dockerignore`, logs, SQL, scripts, backups, Markdown (incluidos `README`, `DESPLIEGUE`, `MANUAL_DE_USO`, `SEGURIDAD`), `LICENSE` y archivos de configuración.
  - Directorios internos: `app/src` (incluidos `app/src/lang`), `app/sql`, `app/storage` (copias de seguridad), `docker`, `tests`, `node_modules`.
  - Scripts y portada servida directamente: `app/public/install.php`, `app/public/init_users.php`, `app/public/inicio.html`.
- Añade HSTS bajo HTTPS y cabeceras para recursos estáticos. Las cabeceras CSP, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `Cache-Control`, etc. las envía PHP en cada página/API.

### Equivalente para Nginx / LiteSpeed (sin `.htaccess`)

```nginx
location = /simuladordiaadiatrabajodeveloper/ {
    index index.php;
}

location ^~ /simuladordiaadiatrabajodeveloper/app/src/  { deny all; }
location ^~ /simuladordiaadiatrabajodeveloper/app/sql/  { deny all; }
location ^~ /simuladordiaadiatrabajodeveloper/app/storage/ { deny all; }
location ^~ /simuladordiaadiatrabajodeveloper/docker/   { deny all; }
location ^~ /simuladordiaadiatrabajodeveloper/tests/    { deny all; }

location ~* ^/simuladordiaadiatrabajodeveloper/(app/public/(install|init_users)\.php|app/public/inicio\.html)$ {
    return 403;
}

location ~* ^/simuladordiaadiatrabajodeveloper/.*\.(env|sql|sh|ini|log|md|ya?ml|bak|old|dist|example)$ {
    return 403;
}

location ~ \.php$ {
    try_files $uri =404;
    fastcgi_pass unix:/run/php/php8.5-fpm.sock;
    include fastcgi_params;
    fastcgi_param SCRIPT_FILENAME $document_root$fastcgi_script_name;
}
```

(Las cabeceras de seguridad las sigue enviando PHP; no dupliques CSP en Nginx salvo que sepas que estás sobrescribiendo la de la aplicación.)

## 3. Checklist de producción

- [ ] `MODE=production` o `'environment' => 'production'` en `config.local.php`.
- [ ] Credenciales de BD únicas y robustas; `config.local.php` o `.env` fuera de Git y con permisos restringidos.
- [ ] HTTPS activo y HSTS recibido (`Strict-Transport-Security`).
- [ ] `display_errors` desactivado y `log_errors` activado (incluido en `docker/php/custom.ini`).
- [ ] `docker/mysql/seed.sql` **no** importado; cuentas demo eliminadas o con contraseñas nuevas.
- [ ] `app/sql/schema.sql` importado y las tablas existen.
- [ ] `app/storage/backups/` existe, es escribible por PHP y no se puede descargar por web (`403`); política de copias y retención decidida. En `config.local.php`, `reset.seed_file` es `false` o un seed propio, nunca el de demo.
- [ ] `install.php` e `init_users.php` bloqueados (`.htaccess` o regla del servidor).
- [ ] Comprobar respuestas: `/app/src/config.php` → 403, `/app/storage/backups/` → 403, `/docker-compose.yml` → 403, `/MANUAL_DE_USO.md` → 403, `/app/public/inicio.html` → 403, `/` → 200.
- [ ] Comprobar el botón de reinicio solo con un usuario docente de pruebas: sin casilla no envía, `Cancelar`/`Esc` no cambia nada, con confirmación crea un `.sql` en `app/storage/backups/` y deja la BD en el estado inicial; un usuario alumno no ve el botón y la API le responde 403.
- [ ] Comprobar login, CSRF (un POST sin token debe devolver 403), logout y caducidad de sesión.
- [ ] Comprobar el multidioma: portada, acceso y panel en catalán por defecto, y cambio a castellano e inglés con `?lang=ca|es|en` y mediante el selector, verificando que se mantiene al navegar y que `html lang` cambia correctamente.
- [ ] Revisar `SEGURIDAD_Y_ACCESIBILIDAD.md` para el resto de controles.

## 4. Problemas frecuentes

- **403 en todo el subdirectorio**: revisa que el hosting permita `.htaccess` (`AllowOverride`) y que los archivos tengan permisos de lectura para el usuario de Apache/PHP.
- **500 al cargar la portada**: comprueba que `app/public/inicio.html` existe y es legible; el `index.php` raíz lo lee del sistema de archivos.
- **No inicia sesión / error de conexión**: la API devuelve JSON; revisa la consola del navegador y los logs PHP. Un 500 genérico suele ser credenciales de BD incorrectas.
- **Cookies no se guardan**: entra por la URL exacta del subdirectorio y no mezcles `http://` y `https://`; el path de la cookie es `.../app/public/`.
- **PHP de XAMPP (8.2) sirve para lint/pruebas básicas**, pero la versión de referencia es 8.5/8.6 en Docker. El código no usa funciones exclusivas de 8.5, aunque se valida en esa versión.
- **El botón de reinicio falla con «No se pudo crear la copia de seguridad»**: revisa que `app/storage/backups/` exista y que el usuario de PHP pueda escribir en ella; la base de datos no se ha modificado. En hosting compartido, ajusta propietario/permisos desde el panel o crea la carpeta con el usuario de la cuenta.
- **Error 403 en todos los `.sql` o en `app/storage`**: es el comportamiento esperado; si necesitas administrar las copias, descárgalas por FTP/SSH o desde el gestor de archivos del hosting, nunca por HTTP.
