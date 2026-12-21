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

### Qué hace el proyecto para funcionar en subdirectorio

- `index.php` en la raíz sirve `app/public/inicio.html`, inyecta dinámicamente `<base href=".../app/public/">` según la ruta pública y autoriza los bloques inline de la portada con un `nonce` CSP por petición.
- `login.php`, el panel, la API y el JavaScript usan rutas relativas (`api.php`, `index.php`, `login.php`, `assets/...`).
- Las cookies de sesión usan como `path` el directorio público de la app (`.../app/public/`), no la raíz del dominio.
- `.htaccess` fija `DirectoryIndex index.php index.html`, desactiva el listado de directorios y bloquea:
  - `.git`, `.env*`, `Dockerfile`, `docker-compose.yml`, `.dockerignore`, logs, SQL, scripts, backups, Markdown (incluidos `README`, `DESPLIEGUE`, `MANUAL_DE_USO`, `SEGURIDAD`), `LICENSE` y archivos de configuración.
  - Directorios internos: `app/src` (incluidos `app/src/lang`), `app/sql`, `docker`, `tests`, `node_modules`.
  - Scripts y portada servida directamente: `app/public/install.php`, `app/public/init_users.php`, `app/public/inicio.html`.
- Añade HSTS bajo HTTPS y cabeceras para recursos estáticos. Las cabeceras CSP, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `Cache-Control`, etc. las envía PHP en cada página/API.

### Equivalente para Nginx / LiteSpeed (sin `.htaccess`)

```nginx
location = /simuladordiaadiatrabajodeveloper/ {
    index index.php;
}

location ^~ /simuladordiaadiatrabajodeveloper/app/src/  { deny all; }
location ^~ /simuladordiaadiatrabajodeveloper/app/sql/  { deny all; }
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
- [ ] `install.php` e `init_users.php` bloqueados (`.htaccess` o regla del servidor).
- [ ] Comprobar respuestas: `/app/src/config.php` → 403, `/docker-compose.yml` → 403, `/MANUAL_DE_USO.md` → 403, `/app/public/inicio.html` → 403, `/` → 200.
- [ ] Comprobar login, CSRF (un POST sin token debe devolver 403), logout y caducidad de sesión.
- [ ] Comprobar el multidioma: portada, acceso y panel en catalán por defecto, y cambio a castellano e inglés con `?lang=ca|es|en` y mediante el selector, verificando que se mantiene al navegar y que `html lang` cambia correctamente.
- [ ] Revisar `SEGURIDAD_Y_ACCESIBILIDAD.md` para el resto de controles.

## 4. Problemas frecuentes

- **403 en todo el subdirectorio**: revisa que el hosting permita `.htaccess` (`AllowOverride`) y que los archivos tengan permisos de lectura para el usuario de Apache/PHP.
- **500 al cargar la portada**: comprueba que `app/public/inicio.html` existe y es legible; el `index.php` raíz lo lee del sistema de archivos.
- **No inicia sesión / error de conexión**: la API devuelve JSON; revisa la consola del navegador y los logs PHP. Un 500 genérico suele ser credenciales de BD incorrectas.
- **Cookies no se guardan**: entra por la URL exacta del subdirectorio y no mezcles `http://` y `https://`; el path de la cookie es `.../app/public/`.
- **PHP de XAMPP (8.2) sirve para lint/pruebas básicas**, pero la versión de referencia es 8.5/8.6 en Docker. El código no usa funciones exclusivas de 8.5, aunque se valida en esa versión.
