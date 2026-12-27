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
| `admin@alumno.com` | `admin123` | Docente superadministrador |
| `juan.perez@alumno.com` | `juan123` | Alumno, modo guiado |
| `juan.dev@empresa.com` | `devJuanPass` | Alumno, modo guiado |

La tabla de cuentas demo de la pantalla de acceso solo se muestra en desarrollo; con `environment => 'production'` (o `MODE=production`) desaparece.

Comandos útiles:

```powershell
docker compose logs -f web      # errores PHP/Apache
docker compose logs -f db       # errores MariaDB
docker compose down             # detener (conserva la BD)
docker compose down -v          # detener y borrar la BD (se re-inicializa)
```

El contenedor monta el proyecto en `/var/www/html/simuladordiaadiatrabajodeveloper`, de modo que Apache aplica el `.htaccess` raíz igual que en el hosting.

En local `docker-compose.yml` fija `REQUIRE_SUPERADMIN_MFA=0` para que las suites E2E puedan entrar con la cuenta seed sin TOTP. Si quieres probar en local el comportamiento de producción, arranca con `REQUIRE_SUPERADMIN_MFA=1 docker compose up -d` (en PowerShell: `$env:REQUIRE_SUPERADMIN_MFA='1'; docker compose up -d`) y activa MFA en el superadministrador desde **Equipo y modo**; sin MFA completado el superadministrador puede iniciar sesión pero no entra en Administración.

### Correo saliente y enlaces de recuperación

Para que la recuperación de contraseña envíe correos reales, define `MAIL_ENABLED=1` y el transporte elegido (`MAIL_TRANSPORT=mail` usa `mail()` de PHP, que en este contenedor no hay MTA; usa `smtp` con `MAIL_HOST`, `MAIL_PORT`, `MAIL_ENCRYPTION=tls|ssl|none`, `MAIL_USERNAME`, `MAIL_PASSWORD`, `MAIL_FROM` y `MAIL_FROM_NAME`, o bien `log` para desarrollo). Si prefieres no tocar variables de entorno, declara el bloque `mail` en `app/src/config.local.php` (ver sección 2). Sin correo configurado (`mail_is_configured()` devuelve `false`), la recuperación pública responde igual de genérica pero no envía nada y el superadministrador debe generar el enlace desde **Administración**; el panel muestra `mail_configured: false` en el estado de correo.

### Copias de seguridad automáticas y retención

El script CLI `tools/backup.php` crea una copia SQL completa en `app/storage/backups/` y aplica la retención configurada (`BACKUP_RETENTION_COUNT`, por defecto 14 copias; `BACKUP_RETENTION_DAYS`, por defecto 90 días; `0` desactiva el límite de días). Opciones: `--json` (salida en JSON) y `--no-prune` (crea la copia sin borrar antiguas). Devuelve código 0 si todo va bien, 1 si falla la copia y 2 si recibe una opción desconocida.

```powershell
# En Docker, como el usuario de Apache para que las copias sean legibles por PHP
docker compose exec --user www-data -T web php tools/backup.php
docker compose exec --user www-data -T web php tools/backup.php --no-prune --json
```

En hosting compartido (cdmon), la tarea cron debe ejecutarse con el mismo usuario propietario de `app/storage/backups/` que atiende Apache/PHP; si cron corre como otro usuario, las copias quedan con permisos `0600` y PHP no podrá leerlas ni restaurarlas desde **Administración**. Ejemplo de crontab diaria a las 03:00:

```cron
0 3 * * * cd /ruta/a/simuladordiaadiatrabajodeveloper && /usr/local/bin/php tools/backup.php >/dev/null 2>&1
```

Comprueba el resultado con `docker compose exec web sh -c 'ls -la app/storage/backups'` o ejecutando el script con `--json`. Las copias contienen datos personales y hashes de contraseñas: no las descargues por web (están bloqueadas con `403`) y aplícales la política de copias externas del centro.

### Restauración de copias desde Administración

Además de importar un `.sql` con `mariadb`/`phpMyAdmin`, el superadministrador puede listar, borrar y **restaurar** las copias desde **Administración → Copias de seguridad**:

- La restauración exige doble confirmación en la interfaz y validación en servidor (nombre con formato `db-backup-AAAA-MM-DD-HHMMSS-xxxxxxxx.sql`, CSRF y `confirm`).
- Antes de restaurar se crea automáticamente una **copia previa de seguridad**; si falla, no se toca la base de datos.
- Solo se restauran las tablas declaradas en el esquema de la app; las tablas ajenas al esquema quedan intactas.
- Al terminar se invalidan las sesiones del resto de usuarios (rotación de `session_epoch`), se rota el token CSRF y se registra la auditoría en el log.
- El borrado de copias también exige confirmación y validación del nombre.

### Videollamada WebRTC y limitaciones en hosting compartido

La vista **Videollamada** implementa una llamada de vídeo/audio P2P real (`RTCPeerConnection`, `getUserMedia`) entre los miembros de la sala única del equipo:

- **HTTPS obligatorio** en producción (salvo `http://localhost`): los navegadores bloquean cámara y micrófono en orígenes inseguros. La CSP del panel incluye `media-src 'self' blob:` y la cabecera `Permissions-Policy` de la página del panel permite `camera=(self), microphone=(self)`; las páginas de cuenta y la API siguen con cámara y micrófono deshabilitados.
- **Sin WebSocket**: la señalización (ofertas, respuestas y candidatos ICE) viaja por polling HTTP contra la API y se guarda en las tablas `webrtc_peers` y `webrtc_signals` (limpieza automática por TTL: 25 s de presencia, 120 s de señal; intervalo de polling 1500 ms). Es compatible con cualquier Apache/cdmon sin procesos persistentes, a cambio de una latencia algo mayor al conectar.
- **STUN/TURN**: por defecto solo se usa `stun:stun.l.google.com:19302`. En redes de aula con NAT simétrico o cortafuegos restrictivo puede que la conexión P2P falle; añade un servidor TURN (por ejemplo coturn) en `app/src/config.local.php`:

```php
'webrtc' => [
    'ice_servers' => [
        ['urls' => ['stun:stun.l.google.com:19302']],
        ['urls' => ['turn:turn.tu-dominio.com:3478'], 'username' => 'usuario', 'credential' => 'secreto'],
    ],
],
```

- **Permisos y dispositivos**: el navegador pide permiso de cámara y micrófono al pulsar **Entrar en la llamada**. Si se deniega o no hay dispositivos, la interfaz muestra un error accesible sin romper el panel. Las llamadas son P2P entre navegadores (sin grabación ni servidor de medios); cuantos más participantes, más consumo de subida por cliente.
- **Pruebas**: `tests/e2e/browser-scope.mjs` lanza Chrome headless con `--use-fake-device-for-media-stream --use-fake-ui-for-media-stream` y verifica sala, vídeo local, botones de micrófono/cámara, salida y axe-core/reflow. `tests/e2e/webrtc-e2e.mjs` cubre la API de señalización y limpieza por TTL. Para una prueba real entre dos equipos, abre la vista en dos navegadores con HTTPS y comprueba que se ven y se oyen; si no conectan, revisa la consola de red y añade TURN.

### Reinicio de base de datos desde el panel docente

Con la aplicación levantada, el docente también puede reiniciar la BD con el botón **Reiniciar la base de datos** de la cabecera. Antes de borrar nada crea un volcado SQL en `app/storage/backups/` dentro del proyecto montado; el archivo también queda disponible en el host en `app/storage/backups/db-backup-AAAA-MM-DD-HHMMSS-xxxxxxxx.sql`. En Docker el usuario de Apache puede escribir esa carpeta sin ajustes (el `command` de `docker-compose.yml` crea la carpeta y ajusta permisos al arrancar). Comprueba el resultado con:

```powershell
docker compose exec web sh -c 'ls -la app/storage/backups'
```

La carpeta está bloqueada por web (`.htaccess` propio y regla `^app/(?:src|sql|storage)` del `.htaccess` raíz) y los `.sql` están ignorados por Git. El comportamiento cambia según el entorno:

- **Desarrollo** (`MODE` distinto de `production`, valor por defecto en Docker): el botón se muestra y el reinicio recarga `app/sql/schema.sql` y `docker/mysql/seed.sql`.
- **Producción** (`MODE=production` o `'environment' => 'production'` en `app/src/config.local.php`): el reinicio está **desactivado por defecto** (`reset.enabled=false`, `reset.seed_file=false`). El botón no se renderiza y la API responde `403` aunque se llame directamente. Para habilitarlo hay que configurarlo explícitamente (ver sección 2).

En ambos casos, antes de tocar la base de datos se valida la configuración: hace falta un `seed_file` legible o `preserve_users => true`; si faltan ambos o se combinan mal, el reinicio responde `500` sin modificar nada ni crear copia. Solo se eliminan tablas declaradas en `app/sql/schema.sql` (las tablas ajenas a la app quedan intactas; las vistas solo se borran si están en `allowed_views`). Con `preserve_users => true` se conservan `users` y `sprints` y no se ejecuta seed, de modo que las cuentas existentes siguen operativas. Tras un reinicio correcto se rota el token CSRF, se invalida el resto de sesiones abiertas (fichero de época `app/storage/session_epoch`, escribible por PHP), la sesión del docente que reinicia continúa y la operación queda auditada en el log con actor, copia, tablas, seed, usuarios conservados y sesiones invalidadas.

Para restaurar una copia (por ejemplo tras un reinicio equivocado), puedes usar **Administración → Copias de seguridad** (superadministrador con MFA, con copia previa de seguridad y doble confirmación; ver más abajo) o importarla con phpMyAdmin / el cliente `mariadb`/`mysql`. En Docker:

```bash
docker compose exec -T db sh -c 'exec mariadb -uroot -p"$MARIADB_ROOT_PASSWORD" "$MARIADB_DATABASE"' < app/storage/backups/db-backup-AAAA-MM-DD-HHMMSS-xxxxxxxx.sql
```

En PowerShell:

```powershell
Get-Content -Raw app/storage/backups/db-backup-AAAA-MM-DD-HHMMSS-xxxxxxxx.sql |
  docker compose exec -T db sh -c 'exec mariadb -uroot -p"$MARIADB_ROOT_PASSWORD" "$MARIADB_DATABASE"'
```

La copia contiene el volcado completo de las tablas existentes en ese momento (con `DROP TABLE IF EXISTS` e `INSERT`), así que sustituye el estado actual de esas tablas. Si restauras una copia, comprueba después el acceso y, si el reinicio invalidó sesiones, vuelve a iniciar sesión.

## 2. Publicar en hosting compartido (cdmon u otro Apache)

Objetivo: `https://puntomalgratdemar.com/simuladordiaadiatrabajodeveloper/`

1. Sube el contenido del proyecto a la carpeta pública del dominio, **dentro de una carpeta `simuladordiaadiatrabajodeveloper/`**. En cdmon la carpeta pública suele llamarse `web/`, así que la ruta queda `web/simuladordiaadiatrabajodeveloper/` (en otros hostings es `public_html/`). Debe existir `.../simuladordiaadiatrabajodeveloper/index.php`. Sube `index.php`, `.htaccess` y la carpeta `app/` completa (incluidos `app/public/setup.php`, `app/public/assets/favicon.svg` y los `.htaccess` ocultos de `app/storage/` y `app/storage/backups/`). No hace falta subir `.git`, `node_modules`, `docker`, `tests`, `tools`, `.github`, `package*.json`, documentación ni el `app/storage/session_epoch` de desarrollo. Si usas un ZIP, bórralo de `web/` después de extraerlo.
2. Selecciona **PHP 8.5 o 8.6** para ese dominio/subdirectorio.
3. Crea una base de datos y un usuario MySQL/MariaDB desde el panel.
4. Configura la conexión y el token del asistente web en `app/src/config.local.php` (fuera de Git y bloqueado por `.htaccess`). El token solo hace falta durante la primera instalación: elige una cadena aleatoria de **al menos 16 caracteres** y bórrala cuando termines.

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
    'setup' => [
        // Solo para la primera instalación. Mínimo 16 caracteres. Elimínalo después.
        'token' => 'una-cadena-aleatoria-larga-y-unica',
    ],
    // URL pública de app/public: necesaria para que los enlaces de recuperación
    // por correo apunten al dominio correcto. Si se omite, se deduce de la petición.
    'public_url' => 'https://puntomalgratdemar.com/simuladordiaadiatrabajodeveloper/app/public',
    // MFA obligatorio para superadministración (por defecto ya es true).
    'security' => [
        'require_superadmin_mfa' => true,
    ],
    // Correo saliente para recuperación de contraseña (opcional).
    'mail' => [
        'enabled' => true,
        'transport' => 'smtp', // 'mail', 'smtp' o 'log'
        'host' => 'smtp.tu-proveedor.com',
        'port' => 587,
        'encryption' => 'tls', // 'tls', 'ssl' o 'none'
        'username' => 'no-reply@tu-dominio.com',
        'password' => 'tu-contraseña-smtp',
        'from' => 'no-reply@tu-dominio.com',
        'from_name' => 'Simulador de Equipo Fullstack',
    ],
    // Copias automáticas: retención por número y días (0 días = sin límite de antigüedad).
    'backups' => [
        'retention_count' => 14,
        'retention_days' => 90,
    ],
    // TTL del enlace de recuperación (segundos, mínimo 300).
    'password_reset' => [
        'ttl_seconds' => 3600,
    ],
];
```

También se pueden usar variables de entorno (`DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASS`, `MODE`, `APP_TIMEZONE`, `SETUP_TOKEN`, `APP_URL`, `REQUIRE_SUPERADMIN_MFA`, `MAIL_*`, `BACKUP_RETENTION_COUNT`, `BACKUP_RETENTION_DAYS`, `PASSWORD_RESET_TTL`) si el hosting las permite.

En hosting compartido, el correo por `mail()` suele funcionar si el dominio está configurado en el panel; para SMTP usa el host, puerto y credenciales que facilite el proveedor (y configura SPF/DKIM si quieres que los correos no caigan en spam). Si no configuras correo, la recuperación pública no envía nada y el superadministrador genera el enlace manual desde **Administración**.

Configuración del reinicio de base de datos. En producción (`'environment' => 'production'` o `MODE=production`) está **desactivado por defecto**: `reset.enabled => false`, `reset.seed_file => false`, `reset.preserve_users => false` y `reset.allowed_views => []`. El botón no se muestra y la API devuelve `403`. Si quieres habilitarlo, elige **una** de estas dos modalidades en `app/src/config.local.php`:

**A. Conservar usuarios y sprints** (recomendado para un aula real: borra el resto de datos de la app y mantiene las cuentas y el sprint activo, sin cargar ningún seed):

```php
<?php
declare(strict_types=1);

return [
    'environment' => 'production',
    'db' => [/* ... */],
    'reset' => [
        'enabled' => true,
        // Carpeta de copias. Debe existir y ser escribible por PHP; fuera de la web.
        'backup_dir' => dirname(__DIR__) . '/storage/backups',
        // Esquema que se aplica tras el borrado.
        'schema_file' => dirname(__DIR__) . '/sql/schema.sql',
        'seed_file' => false,
        'preserve_users' => true,
        // Opcional: vistas propias que sí se pueden eliminar. Por defecto no se toca ninguna.
        'allowed_views' => [],
    ],
];
```

**B. Recargar un seed propio** (por ejemplo, datos iniciales del taller; nunca `docker/mysql/seed.sql` en producción). El archivo debe ser legible por PHP y quedar fuera de `app/public`:

```php
<?php
declare(strict_types=1);

return [
    'environment' => 'production',
    'db' => [/* ... */],
    'reset' => [
        'enabled' => true,
        'backup_dir' => dirname(__DIR__) . '/storage/backups',
        'schema_file' => dirname(__DIR__) . '/sql/schema.sql',
        'seed_file' => dirname(__DIR__) . '/storage/seed_aula.sql',
        'preserve_users' => false,
    ],
];
```

Reglas de seguridad del reinicio:

- `seed_file` y `preserve_users => true` son excluyentes; si no hay ninguno de los dos, o se combinan, el reinicio responde `500` sin tocar la BD ni crear copia.
- Solo se borran tablas declaradas en `app/sql/schema.sql`. Las tablas ajenas a la aplicación que compartan la misma base de datos quedan intactas; las vistas solo se eliminan si aparecen en `allowed_views`.
- Con `preserve_users => true` se conservan `users` y `sprints` (y no se ejecuta seed); es necesario que la tabla `users` exista y tenga al menos un docente o el reinicio responde `409` sin cambios.
- Antes de borrar se crea y valida la copia SQL completa; si falla, no se modifica la BD.
- Al terminar se rota el token CSRF y la época de sesiones (`security.session_epoch_file`, por defecto `app/storage/session_epoch`): se invalidan las sesiones del resto de usuarios, mientras que el docente que ejecutó el reinicio conserva la suya. El resultado (`sessions_revoked`) y el intento fallido quedan en el log con el actor.
- Para que la rotación de sesiones funcione, `app/storage/` debe ser escribible por PHP (además de `app/storage/backups/`). Si no se puede escribir `session_epoch`, el reinicio se completa pero se registra el aviso y las sesiones antiguas no se invalidan de inmediato.
- Las copias `db-backup-*.sql` pueden restaurarse con phpMyAdmin o el cliente `mariadb`/`mysql` (ver sección 1). Contienen datos personales y hashes de contraseñas.

Antes de usar el botón en hosting compartido:

- Crea `app/storage/backups/` con permisos de escritura para el usuario de PHP (por ejemplo, `755` o `775` según el hosting, o el propietario de la cuenta) y asegúrate de que `app/storage/` permite crear/renombrar `session_epoch`. Si `backups/` no es escribible, el reinicio responde con un error y **no modifica la base de datos**.
- Comprueba que `app/storage/backups/`, `app/storage/session_epoch` y cualquier `.sql` no se puedan descargar por HTTP (`403`), incluso si el hosting ignora `.htaccess` anidados. La regla raíz `^app/(?:src|sql|storage)` ya bloquea todo `app/storage`.
- Si tras el reinicio tu cuenta de docente no existe en el estado inicial (modalidad B con otro seed), la aplicación cerrará tu sesión; vuelve a entrar con una cuenta presente en el esquema/seed restaurado.
- Conserva copias externas según la política del centro; la copia previa del botón no sustituye a las copias de seguridad del hosting.

5. Comprueba que el hosting tenga `AllowOverride All` (o al menos `FileInfo Options=Indexes,MultiViews` para `.htaccess`). Si no lo permite, aplica las reglas equivalentes en Nginx/LiteSpeed (ver abajo).
6. Instala la aplicación. Elige **una** de estas dos vías:

   **A. Asistente web (recomendado, sin phpMyAdmin ni SQL a mano).** La base de datos puede estar vacía; el asistente crea el esquema, tu cuenta docente **superadministradora** y un sprint activo. Abre:

   `https://puntomalgratdemar.com/simuladordiaadiatrabajodeveloper/app/public/setup.php`

   Introduce el token de `config.local.php`, tus datos de docente y los del primer sprint. Al enviar el formulario verás la pantalla de acceso con el aviso de instalación completada. El asistente:

   - Crea las tablas de `app/sql/schema.sql` y la cuenta docente con `is_superadmin = 1` y rol `teacher`.
   - Crea el sprint inicial en estado `active`.
   - Escribe el bloqueo `app/storage/setup.lock` y rota la época de sesiones; la instalación queda registrada en el log.
   - Deja de estar disponible para siempre en cuanto existe algún usuario, aunque el archivo de bloqueo no se pueda escribir.
   - Aplica un límite de intentos fallidos de token (8 cada 15 minutos por sesión) y comprueba que la contraseña tenga al menos 10 caracteres y que las fechas del sprint sean coherentes.

   Requisitos: `app/storage/` debe ser escribible por PHP (para `setup.lock` y `session_epoch`). Cuando termines, **elimina el bloque `setup` de `config.local.php`** (o `SETUP_TOKEN`) y comprueba que `.../app/public/setup.php` devuelve `404`. Sin token configurado el asistente tampoco muestra el formulario.

   **B. SQL de instalación para phpMyAdmin.** Si no puedes usar el asistente, genera desde el proyecto local un `.sql` completo (esquema + sprint activo + docente superadministrador con hash real):

   ```powershell
   docker compose exec web php tools/make-install-sql.php `
     --name="Tu Nombre" --email="tu-correo@dominio.com" --password="contraseña-larga" `
     --sprint="Sprint 01" --goal="Objetivo del aula" `
     --start=2026-09-01 --end=2026-09-15 --output=cdmon-install.sql
   ```

   El archivo `*-install.sql` está ignorado por Git porque contiene el hash de la contraseña. Impórtalo en phpMyAdmin sobre la base de datos y **bórralo** después (también del equipo si quieres). Si ya importaste `app/sql/schema.sql` a mano, no pasa nada: las tablas usan `CREATE TABLE IF NOT EXISTS`. No uses `docker/mysql/seed.sql` en producción.

7. Entra en `https://puntomalgratdemar.com/simuladordiaadiatrabajodeveloper/` con la cuenta creada y verifica el login. Esa cuenta verá la pestaña **Administración** en el panel.

### Panel de Administración (solo superadministrador)

Las cuentas con `users.is_superadmin = 1` tienen una vista **Administración** (pestaña solo visible para ellas; la API responde `403` al resto, aunque conozcan el endpoint) desde la que se hace todo sin tocar SQL:

- **Cuentas**: crear docentes o alumnado, cambiar nombre, rol de sprint, modo guiado/libre, marcar o quitar superadministrador, restablecer la contraseña, generar un **enlace manual de recuperación** y eliminar cuentas con confirmación en dos pasos. Al restablecer una contraseña se incrementa `session_version` y se cierran las sesiones abiertas de esa cuenta. No se puede degradar ni eliminar la propia cuenta de superadministrador, ni dejar el sistema sin ningún superadministrador, ni marcar como superadministrador a un rol que no sea `teacher`.
- **Solicitudes de alta**: el formulario público `app/public/register.php` crea una solicitud pendiente (sin dar acceso ni reservar el correo de forma visible); desde Administración se aprueba indicando rol y modo, o se rechaza. La aprobación crea la cuenta con la contraseña elegida por la persona solicitante y registra la acción.
- **Sprints**: crear sprints planificados o activos y activar uno existente. Solo puede haber un sprint activo; al activar otro, el anterior pasa a `closed`. Las fechas deben ser coherentes (`starts_on <= ends_on`).
- **Copias de seguridad**: listar copias, borrar una copia con confirmación o restaurarla con **doble confirmación** (la restauración crea antes una copia de seguridad, solo toca tablas del esquema y rota las sesiones del resto de usuarios y el CSRF).
- **Baja de cuentas**: al eliminar un usuario se borran en cascada sus datos asociados según el esquema (tickets asignados quedan sin asignar, standups/mensajes/commits propios se eliminan). Si prefieres conservar su histórico, cambia su contraseña en lugar de eliminarlo.

Para convertir en superadministrador una cuenta docente ya existente (por ejemplo, tras una actualización) ejecuta una vez en phpMyAdmin: `UPDATE users SET is_superadmin = 1 WHERE email = 'tu-correo@dominio.com';`. Solo las cuentas con `sprint_role = 'teacher'` deberían tener ese flag. Con `REQUIRE_SUPERADMIN_MFA=1` (por defecto), el superadministrador debe activar antes el MFA TOTP desde **Equipo y modo**; hasta entonces puede iniciar sesión pero la pestaña Administración permanece oculta y la API responde `409`/`api.mfa_superadmin_setup_required`. Para desactivar el MFA de un superadministrador hace falta contraseña y código, y la API rechaza la desactivación mientras el flag esté activo o la cuenta siga siendo superadministradora.

### Actualizar una instalación existente

`app/sql/schema.sql` usa `CREATE TABLE IF NOT EXISTS`, por lo que no añade columnas nuevas a tablas que ya existen. Si actualizas una instalación creada antes del paquete de alcance (MFA, auto-registro, recuperación, rate limit compartido y WebRTC), ejecuta una vez en phpMyAdmin el contenido de `app/sql/migrations/2026-12-26_scope_features.sql` (es idempotente con `IF NOT EXISTS`): añade columnas TOTP a `users` y crea las tablas `user_recovery_codes`, `registration_requests`, `password_resets`, `rate_limits`, `webrtc_peers` y `webrtc_signals`. En Docker no hace falta migrar: `docker compose down -v && docker compose up -d` recrea la base de datos desde el esquema actual.

Si actualizas una instalación creada antes del panel de Administración, ejecuta una vez en phpMyAdmin el contenido de `app/sql/migrations/2026-12-25_admin_setup.sql`:

```sql
ALTER TABLE users
    ADD COLUMN is_superadmin TINYINT(1) NOT NULL DEFAULT 0 AFTER sprint_role,
    ADD COLUMN session_version INT UNSIGNED NOT NULL DEFAULT 1 AFTER daily_step;
```

Después marca tu cuenta docente de confianza como superadministradora (`UPDATE users SET is_superadmin = 1 WHERE email = 'tu-correo@dominio.com';`). Si las columnas ya existen, MariaDB devolverá un aviso de columna duplicada y no hay que hacer nada más. Las instalaciones muy antiguas pueden necesitar además `assistant_enabled` (`ADD COLUMN assistant_enabled TINYINT(1) NOT NULL DEFAULT 1 AFTER mode_locked_by_teacher;`); el esquema actual ya la incluye. En Docker no hace falta migrar: `docker compose down -v && docker compose up -d` recrea la base de datos desde el esquema actual.

#### Actualización incremental por FTP

Para actualizar una instalación ya existente sin volver a subir todo:

- Sube solo los archivos de `app/` (y `index.php`/`.htaccess` si han cambiado) que correspondan a la versión nueva, respetando las rutas. No subas nunca `app/src/config.local.php`, `app/storage/setup.lock`, `app/storage/session_epoch` ni copias de `app/storage/backups/`.
- Si el cambio incluye textos, sube a la vez `app/src/lang/{ca,es,en}.php` y `app/public/assets/js/i18n.js` (van juntos).
- Si el cambio incluye el esquema, ejecuta antes/después la migración correspondiente de `app/sql/migrations/` según se indique. Los cambios de PHP/CSS/JS no necesitan migración.
- Tras subir, fuerza recarga (`Ctrl+F5`) y comprueba la consola del navegador y los `403` de la checklist.

Los cambios de esta revisión de alcance que afectan a producción: `app/sql/migrations/2026-12-26_scope_features.sql` (nuevo), `app/public/{register,forgot,reset}.php` (nuevos), `app/public/assets/js/account.js` (nuevo), `app/public/assets/js/i18n.js`, `app/public/login.php`, `app/public/index.php`, `app/public/api.php`, `app/src/{mfa,totp,onboarding,mail,backup,webrtc,rate_limit}.php` (nuevos), cambios en el resto de `app/src/` y `app/public/assets/{css,js}/`, y `tools/backup.php` (solo si quieres programar copias por cron; no se sirve por web). Sube también los `.htaccess` si han cambiado y no subas `app/storage/mail.log`, `app/storage/backups/` ni `app/storage/session_epoch`.

Si actualizas desde una versión anterior al botón de reinicio, asegúrate de que `app/storage/backups/` existe y es escribible, y de que el `.htaccess` raíz incluye la regla `RewriteRule ^app/(?:src|sql|storage)(?:/|$) - [F,L,NC]`.

### Qué hace el proyecto para funcionar en subdirectorio

- `index.php` en la raíz sirve `app/public/inicio.html`, inyecta dinámicamente `<base href=".../app/public/">` según la ruta pública y autoriza los bloques inline de la portada con un `nonce` CSP por petición.
- `login.php`, el panel, la API y el JavaScript usan rutas relativas (`api.php`, `index.php`, `login.php`, `assets/...`).
- Las cookies de sesión usan como `path` el directorio público de la app (`.../app/public/`), no la raíz del dominio.
- `.htaccess` fija `DirectoryIndex index.php index.html`, desactiva el listado de directorios y bloquea:
  - `.git`, `.env*`, `Dockerfile`, `docker-compose.yml`, `.dockerignore`, logs, SQL, scripts, backups, Markdown (incluidos `README`, `DESPLIEGUE`, `MANUAL_DE_USO`, `SEGURIDAD`), `LICENSE`, `package.json`/`package-lock.json` y archivos de configuración.
  - Directorios internos: `app/src` (incluidos `app/src/lang`), `app/sql`, `app/storage` (copias de seguridad y época de sesiones), `docker`, `tests`, `tools`, `node_modules`.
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
location ^~ /simuladordiaadiatrabajodeveloper/tools/    { deny all; }
location ~* ^/simuladordiaadiatrabajodeveloper/(package(-lock)?\.json|README|DESPLIEGUE|MANUAL|SEGURIDAD|LICENSE) {
    return 403;
}

location ~* ^/simuladordiaadiatrabajodeveloper/(app/public/(install|init_users)\.php|app/public/inicio\.html)$ {
    return 403;
}

location ~* ^/simuladordiaadiatrabajodeveloper/.*\.(env|sql|sh|ini|log|md|txt|ya?ml|json|lock|bak|old|dist|example)$ {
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
- [ ] `docker/mysql/seed.sql` **no** importado; cuentas demo eliminadas o con contraseñas nuevas. La pantalla de acceso en producción no debe mostrar la tabla de cuentas demo (se oculta automáticamente con `environment => 'production'`).
- [ ] Esquema creado por el asistente web o `app/sql/schema.sql` importado, y las tablas existen.
- [ ] Si se usó el asistente web: `setup.php` devuelve `404`, el bloque `setup`/`SETUP_TOKEN` ya no está en la configuración y no queda ningún formulario de instalación accesible. En `users` hay al menos un docente con `is_superadmin = 1` y ninguna cuenta de alumnado lo tiene.
- [ ] Panel de Administración: solo visible y accesible para superadministradores con MFA completado; una cuenta docente normal no ve la pestaña y la API le responde `403`; se comprueba crear/editar una cuenta, aprobar/rechazar una solicitud de alta, restablecer una contraseña (revoca la sesión antigua), generar un enlace manual de recuperación y activar un sprint (queda un único activo).
- [ ] Migración `2026-12-26_scope_features.sql` aplicada si la instalación existía antes del paquete de alcance; comprobar que existen las tablas `rate_limits`, `webrtc_peers`, `webrtc_signals`, `registration_requests`, `password_resets` y `user_recovery_codes` y las columnas `totp_*` en `users`.
- [ ] `REQUIRE_SUPERADMIN_MFA=1` (valor por defecto) y superadministrador con MFA TOTP activo y códigos de recuperación guardados; comprobar que sin MFA no aparece Administración y que la API bloquea acciones admin.
- [ ] `APP_URL` configurado con la URL pública de `app/public` si se usa recuperación por correo; `MAIL_ENABLED=1` y transporte probado (envío real o `log` en desarrollo). Comprobar que `forgot.php` responde siempre de forma genérica y que el enlace caduca y es de un solo uso; si no hay correo, verificar el enlace manual desde Administración.
- [ ] `app/storage/backups/` existe, es escribible por PHP y no se puede descargar por web (`403`); política de copias y retención decidida. `app/storage/` permite escribir `session_epoch` para invalidar sesiones tras un reinicio.
- [ ] Tarea cron de `php tools/backup.php` ejecutada con el mismo usuario que Apache/PHP, probada con `--json` y con la retención configurada; comprobar que las copias creadas por CLI son legibles/restaurables desde Administración y que la restauración pide doble confirmación y crea copia previa.
- [ ] Videollamada: acceder por HTTPS (o `localhost`), comprobar permiso de cámara/micrófono, presencia de dos participantes y, si el aula lo necesita, añadir servidor TURN en `webrtc.ice_servers`.
- [ ] `reset.enabled` es `false` (por defecto en producción) o, si se ha habilitado a propósito, existe un `seed_file` propio o `preserve_users => true` (nunca ambos y nunca el seed demo).
- [ ] `install.php`, `init_users.php`, `tools/` y `tests/` bloqueados (`.htaccess` o regla del servidor).
- [ ] Comprobar respuestas: `/app/src/config.php` → 403, `/app/storage/backups/` → 403, `/app/storage/session_epoch` → 403, `/app/public/setup.php` → 404 (tras instalar y quitar el token), `/docker-compose.yml` → 403, `/package.json` → 403, `/tools/check.mjs` → 403, `/tests/e2e/e2e.mjs` → 403, `/MANUAL_DE_USO.md` → 403, `/app/public/inicio.html` → 403, `/` → 200, `/app/public/assets/favicon.svg` → 200 (sin 404 de favicon en consola).
- [ ] Comprobar el botón de reinicio solo con un usuario docente de pruebas: sin casilla no envía, `Cancelar`/`Esc` no cambia nada, sin confirmación en API responde `422`, un usuario alumno no ve el botón y la API le responde `403`. Si el reinicio está desactivado, el botón no aparece y la API responde `403`. Si está habilitado, con confirmación crea un `.sql` en `app/storage/backups/`, deja la BD en el estado configurado (seed o `preserve_users`), rota el token CSRF, invalida la sesión de otro usuario y conserva la del docente; comprueba también que las tablas ajenas a la app no se han tocado y que la copia se puede restaurar.
- [ ] Revisar el log de PHP tras una prueba de reinicio: debe figurar la auditoría con actor, copia, tablas y sesiones invalidadas.
- [ ] Si se despliega con CI, ejecutar `npm test` o el workflow `.github/workflows/ci.yml` (PHP 8.5, Node 22, Docker y Chrome) antes de publicar.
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
- **La restauración o el listado no ven las copias creadas por cron**: ejecuta `tools/backup.php` como el usuario de Apache/PHP (en Docker: `docker compose exec --user www-data ...`). Si se ejecutó como root, las copias quedan `0600` y PHP no puede leerlas; corrige el propietario/permisos (`chown`/`chmod`) o vuelve a crearlas con el usuario correcto.
- **No llegan los correos de recuperación**: comprueba `MAIL_ENABLED=1`, `MAIL_*` y el `log` de PHP; en Docker `mail()` no tiene MTA, usa `transport => 'smtp'` o `'log'`. Revisa también que `APP_URL` apunte al dominio real (si no, el enlace sale con `localhost`). Sin correo, genera el enlace desde **Administración**.
- **No aparece la pestaña Administración siendo superadministrador**: además de `is_superadmin` y `sprint_role = 'teacher'`, con `REQUIRE_SUPERADMIN_MFA=1` hay que activar MFA TOTP desde **Equipo y modo**; hasta entonces la UI la oculta y la API responde `409` (`api.mfa_superadmin_setup_required`).
- **La videollamada pide permisos y falla o no se ve el vídeo**: entra por HTTPS (o `localhost`), acepta los permisos de cámara/micrófono y revisa la consola; si conecta a medias en una red de aula, añade un servidor TURN en `webrtc.ice_servers`. En pruebas automáticas se usan `--use-fake-device-for-media-stream --use-fake-ui-for-media-stream`.
- **El botón de reinicio no aparece en producción**: es lo esperado. El reinicio está desactivado por defecto con `environment=production`; actívalo con `enabled => true` y un `seed_file` propio o `preserve_users => true` como se indica en la sección 2. Si aparece un error `500` de configuración inválida, faltan ambos o se han puesto los dos a la vez.
- **Tras un reinicio siguen abiertas sesiones antiguas**: comprueba que `app/storage/` sea escribible por PHP para poder rotar `app/storage/session_epoch`; el log registra el aviso si falla la rotación.
- **Error 403 en todos los `.sql` o en `app/storage`**: es el comportamiento esperado; si necesitas administrar las copias, descárgalas por FTP/SSH o desde el gestor de archivos del hosting, nunca por HTTP. Para restaurar una copia puedes usar **Administración → Copias de seguridad** (superadministrador con MFA) o importarla con phpMyAdmin / el cliente `mariadb`/`mysql`.
- **En producción siguen apareciendo las cuentas demo en el login**: comprueba que `app/src/config.local.php` tenga `'environment' => 'production'` (o `MODE=production`). OPcache puede tardar unos segundos en revalidar `config.local.php`; si acabas de cambiarlo, espera y recarga. La tabla demo solo se renderiza cuando el entorno no es `production`.
- **`setup.php` devuelve 404**: es lo esperado con el token eliminado, con `app/storage/setup.lock` presente o en cuanto existe algún usuario. Si ocurre durante la primera instalación, revisa que el token tenga al menos 16 caracteres, que la BD esté vacía (sin tabla `users` con filas), que no exista `app/storage/setup.lock` y que `app/storage/` sea escribible. Si has perdido el token, añade de nuevo el bloque `setup` en `config.local.php`, instala y vuelve a quitarlo.
- **No aparece la pestaña Administración**: solo se muestra a cuentas con `users.is_superadmin = 1` y `sprint_role = 'teacher'`. Comprueba la columna y ejecuta `UPDATE users SET is_superadmin = 1 WHERE email = 'tu-correo@dominio.com';` si actualizaste una instalación antigua sin ejecutar la migración. Si no ves la columna `is_superadmin`, aplica `app/sql/migrations/2026-12-25_admin_setup.sql`.
- **El favicon no se actualiza**: sube `app/public/assets/favicon.svg` y recarga con `Ctrl+F5`; el enlace está en portada, login, panel y setup. El archivo debe responder `200` con `Content-Type: image/svg+xml`.
