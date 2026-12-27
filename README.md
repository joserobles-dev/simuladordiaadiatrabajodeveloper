# Simulador de Equipo Fullstack

Simulador de aula para practicar el flujo **Agile/Scrum** de un equipo fullstack: standup diario, tablero Kanban, ramas y commits locales, Pull Requests, chat de equipo, modo guiado/libre y cierre de jornada.

El proyecto está portabilizado para funcionar igual en la raíz de un dominio o en un subdirectorio, como `https://puntomalgratdemar.com/simuladordiaadiatrabajodeveloper/`, y mantiene una estética editorial propia (papel `#F4F1EA`, tinta `#16171A`, acento `#1E6B52`).

La interfaz está disponible en **catalán (idioma principal y por defecto), castellano e inglés**: portada, acceso, panel, mensajes del servidor, errores de JavaScript y selector de idioma persistente. Incluye favicon SVG propio (`app/public/assets/favicon.svg`) y, en producción, oculta las cuentas demo locales.

## Estado del proyecto

Estado actual (diciembre de 2026): **funcional, probado y desplegable en cdmon**.

- **Listo y probado**: portada, acceso, panel docente/alumnado con 8 vistas (incluida **Videollamada** WebRTC), guía paso a paso, modo Práctica (200 casos), modo guiado/libre, reinicio de base de datos con copia previa y endurecimiento para producción, asistente web de primera instalación, panel de Administración para el superadministrador, MFA TOTP opcional (obligatorio para superadministrador) con códigos de recuperación, auto-registro como solicitud aprobada por el superadministrador, recuperación de contraseña por correo configurable o enlace manual, copias de seguridad automáticas por CLI con retención y restauración desde Administración con doble confirmación, rate limit compartido en base de datos con respaldo temporal, generador SQL alternativo para phpMyAdmin, multidioma completo (ca/es/en), favicon, auditoría WCAG 2.2 AA con axe-core, CI y 19 suites E2E.
- **Comprobado en local**: `npm run check` OK y `npm test` con **19 suites E2E OK y 0 fallos** sobre PHP 8.5 + MariaDB 11.4 (incluye instalación web, Administración, permisos, reset endurecido, restauración de copia real, MFA, alta y recuperación, copias CLI y restauración, WebRTC, rate limit compartido, i18n, reflow 320 px y axe-core).
- **Limitaciones conocidas y pendientes recomendados**: revisión manual con lector de pantalla real (NVDA/JAWS/VoiceOver), auditoría externa de seguridad/accesibilidad antes de un uso crítico, y verificación del workflow de CI tras el push. La videollamada es P2P y depende de HTTPS, permisos de cámara/micrófono y conectividad STUN/TURN (ver [`DESPLIEGUE.md`](DESPLIEGUE.md)). El envío real de correo requiere configurar `MAIL_*`; sin ello se usa el enlace manual desde Administración.

## Puesta en marcha rápida

### Docker (recomendado)

Requisitos: Docker Desktop en marcha.

```powershell
Copy-Item .env.example .env   # opcional: cambia puertos, credenciales y versión de PHP
docker compose up -d --build
```

- Portada: <http://localhost:8080/simuladordiaadiatrabajodeveloper/>
- Panel: <http://localhost:8080/simuladordiaadiatrabajodeveloper/app/public/login.php>

La imagen usa por defecto `php:8.5-apache` con `pdo_mysql`; se puede cambiar a PHP 8.6 con `PHP_VERSION=8.6` en `.env`. La base de datos es MariaDB 11.4 y se inicializa sola con `app/sql/schema.sql` y `docker/mysql/seed.sql`.

Cuentas de ejemplo (solo entorno local):

| Rol | Correo | Contraseña |
|---|---|---|
| Docente superadministrador | `admin@alumno.com` | `admin123` |
| Alumno (guiado) | `juan.perez@alumno.com` | `juan123` |
| Alumno (guiado) | `juan.dev@empresa.com` | `devJuanPass` |

La tabla de cuentas demo de la pantalla de acceso solo se muestra en desarrollo; con `environment => 'production'` desaparece (y el reinicio no carga el seed demo).

Para reiniciar la base de datos desde cero: `docker compose down -v && docker compose up -d --build`.

El profesorado también dispone del botón **Reiniciar la base de datos** en la cabecera del panel: pide confirmación explícita en un diálogo modal, crea antes una copia de seguridad SQL completa en `app/storage/backups/` (carpeta bloqueada por web) y solo después reconstruye la base de datos. En desarrollo (Docker, `environment` distinto de `production`) recarga `app/sql/schema.sql` y el seed de ejemplo; en producción está **desactivado por defecto**. Para habilitarlo hay que configurarlo en `app/src/config.local.php` con `'enabled' => true` y un `seed_file` propio o `'preserve_users' => true` (nunca ambos): con `preserve_users` se conservan `users` y `sprints` y no se ejecuta seed. El reinicio solo elimina tablas declaradas en el esquema (`app/sql/schema.sql`); las tablas ajenas a la app quedan intactas y las vistas solo se borran si figuran en `allowed_views`. Además invalida las sesiones del resto de usuarios mediante un fichero de época en `app/storage/session_epoch`, conserva la sesión del docente que reinicia, rota el token CSRF y registra la auditoría en el log. La copia SQL puede restaurarse desde **Administración** (restauración con doble confirmación y copia previa de seguridad) o con phpMyAdmin / el cliente `mariadb`/`mysql` (ver [`DESPLIEGUE.md`](DESPLIEGUE.md)). Para copias automáticas programadas usa `php tools/backup.php` desde cron.

### Hosting compartido (cdmon u otro Apache + PHP)

1. Sube el proyecto a la carpeta pública del dominio dentro de `simuladordiaadiatrabajodeveloper/`: en cdmon suele ser `web/simuladordiaadiatrabajodeveloper/` y en otros hostings `public_html/simuladordiaadiatrabajodeveloper/`. Debe incluir `index.php`, `.htaccess` y `app/` completa (con sus `.htaccess` ocultos); no subas `.git`, `node_modules`, `docker`, `tests`, `tools` ni documentación.
2. Selecciona PHP **8.5 o 8.6** para ese dominio/subdirectorio con la extensión `pdo_mysql` activa.
3. Crea la base de datos y el usuario MySQL/MariaDB en el panel.
4. Configura la conexión en `app/src/config.local.php` (no versionado) e incluye un token aleatorio de al menos 16 caracteres para el asistente web:

```php
<?php
return [
    'environment' => 'production',
    'db' => [
        'host' => 'localhost',
        'port' => 3306,
        'name' => 'tu_base_de_datos',
        'user' => 'tu_usuario',
        'pass' => 'tu_contraseña',
    ],
    'setup' => [
        // Solo para la primera instalación; elimínalo después.
        'token' => 'una-cadena-aleatoria-de-16-o-mas-caracteres',
    ],
];
```

5. Abre `https://tu-dominio/simuladordiaadiatrabajodeveloper/app/public/setup.php` e introduce el token, tu cuenta docente y el primer sprint. El asistente crea el esquema, tu cuenta docente **superadministradora** y el sprint activo, y se bloquea solo al terminar; después elimina el token de `config.local.php` y comprueba que `setup.php` devuelve `404`. Como alternativa sin asistente, `tools/make-install-sql.php` genera un `.sql` completo para importar una sola vez en phpMyAdmin (ver [`DESPLIEGUE.md`](DESPLIEGUE.md)).
6. Activa MFA TOTP en tu cuenta nada más entrar (panel → **Equipo y modo** → **Autenticación en dos pasos**). Con `REQUIRE_SUPERADMIN_MFA=1` (valor por defecto en producción), un superadministrador sin MFA puede iniciar sesión pero no acceder a Administración hasta completar el alta; guarda los códigos de recuperación en lugar seguro.
7. Configura el correo saliente (`MAIL_*` en `config.local.php` o entorno) si quieres recuperación automática por contraseña; sin correo, genera enlaces de recuperación desde **Administración**. Añade una tarea cron para `php tools/backup.php` y ajusta `BACKUP_RETENTION_COUNT`/`BACKUP_RETENTION_DAYS`.
8. Desde la pestaña **Administración** del panel (solo para superadministradores con MFA) crea las cuentas del aula y los sprints, aprueba o rechaza solicitudes de alta, restablece contraseñas, lanza copias y restaura copias sin volver a tocar SQL. En producción la pantalla de acceso oculta las cuentas demo locales.
9. Activa HTTPS en el panel, entra en `https://tu-dominio/simuladordiaadiatrabajodeveloper/` y comprueba el acceso y los `403` de la lista de [`DESPLIEGUE.md`](DESPLIEGUE.md). La videollamada necesita HTTPS (excepto `localhost`) para que el navegador permita cámara y micrófono.

Los pasos detallados, la lista de comprobación de producción y las reglas equivalentes para Nginx están en [`DESPLIEGUE.md`](DESPLIEGUE.md).

## Para personas que no programan

El manual de uso en lenguaje sencillo está en [`MANUAL_DE_USO.md`](MANUAL_DE_USO.md): explica el problema que resuelve el simulador, para qué sirve, cómo ayuda al alumnado, al profesorado y a personas visitantes o responsables del centro, el recorrido guiado paso a paso, los roles, un glosario y preguntas frecuentes.

Para empezar sin leer nada largo hay **manuales visuales** en la carpeta `manuales/`, pensados para alumnado, profesorado y superadministración. Son guías HTML de una página por hoja A4 con PDF listo para imprimir y un póster de la jornada:

- [`manuales/index.html`](manuales/index.html) — índice visual con acceso a todo.
- [`manuales/guia-alumno.html`](manuales/guia-alumno.html) y `guia-alumno.pdf` — qué es la web, cómo entrar y el día en 5 pasos.
- [`manuales/guia-docente.html`](manuales/guia-docente.html) y `guia-docente.pdf` — cómo acompañar sin resolver, modos y señales del aula.
- [`manuales/guia-administracion.html`](manuales/guia-administracion.html) y `guia-administracion.pdf` — MFA, altas, accesos, sprints, copias y restauración.
- [`manuales/poster-jornada.html`](manuales/poster-jornada.html) y `poster-jornada.pdf` — póster A4 horizontal o A3 para la pared del aula.

Los manuales son documentación interna: no hace falta subirlos al hosting (`.htaccess` bloquea `manuales/` por web, igual que el resto de documentación).

## Qué incluye

- **Portada editorial** (`app/public/inicio.html`) servida por el `index.php` raíz con CSP por `nonce`, `<base>` dinámico y demostración local-first del motor guiado/libre y de la cola de commits. Totalmente traducida y con selector de idioma.
- **Acceso** (`app/public/login.php`) con formulario accesible, selector de idioma, cuentas demo plegables solo en entorno local (ocultas con `environment => 'production'`) y feedback de errores. Si la cuenta tiene MFA TOTP activo, el acceso pide un segundo paso con código de la app autenticadora o código de recuperación.
- **Cuenta, auto-registro y recuperación** (`app/public/{register,forgot,reset}.php`, `account.js`, `app/src/onboarding.php`): el alta pública crea una **solicitud** que el superadministrador aprueba o rechaza desde Administración (no da acceso inmediato ni revela si un correo ya existe); la recuperación de contraseña envía por correo un enlace de un solo uso con caducidad (`PASSWORD_RESET_TTL`, 1 hora por defecto) si `MAIL_ENABLED=1` y `MAIL_*` están configurados, o bien el superadministrador genera un enlace manual. Todos los formularios tienen límite de intentos compartido y CSRF.
- **MFA TOTP** (`app/src/totp.php`, `mfa.php`): alta con código QR/URI `otpauth://` y secreto visible, confirmación con código, 10 códigos de recuperación de un solo uso (hash en BD), desactivación con contraseña + código y bloqueo de reutilización del mismo código. Es opcional para cualquier cuenta, obligatorio para superadministración con `REQUIRE_SUPERADMIN_MFA=1` (valor por defecto; `docker-compose.yml` lo fuerza a `0` para las suites E2E locales) y siempre se exige para desactivarlo en un superadministrador.
- **Copias automáticas y restauración** (`tools/backup.php`, `app/src/backup.php`): CLI para cron que crea una copia SQL en `app/storage/backups/` y aplica la retención configurable (`BACKUP_RETENTION_COUNT`, `BACKUP_RETENTION_DAYS`); desde Administración se listan, borran y restauran copias con doble confirmación, copia de seguridad previa obligatoria, rotación de sesiones y CSRF y sin tocar tablas ajenas al esquema.
- **Videollamada WebRTC** (`app/src/webrtc.php`, vista **Llamada**): sala única del equipo con vídeo/audio P2P real (`RTCPeerConnection` + `getUserMedia`), señalización por polling HTTP sobre la BD, detección de participantes, botones de silenciar micrófono y detener cámara y configuración de servidores ICE (STUN por defecto; añade TURN en `webrtc.ice_servers` si hace falta).
- **Rate limit compartido** (`app/src/rate_limit.php`): login, MFA, alta y recuperación usan contadores en la tabla `rate_limits` (clave `sha256(scope|identifier)`), con respaldo en ficheros temporales si la BD no está disponible.
- **Asistente web de primera instalación y panel de Administración** (`app/public/setup.php`, `app/src/setup.php`, `app/src/admin.php`): `setup.php` solo existe con `setup.token`/`SETUP_TOKEN` (mínimo 16 caracteres), base de datos sin usuarios y sin `app/storage/setup.lock`; con límite de intentos, crea esquema + docente `is_superadmin` + sprint activo, rota la época de sesiones y queda bloqueado para siempre. Después, las cuentas con `is_superadmin = 1` disponen de la vista **Administración** para crear/editar/eliminar usuarios (con confirmación en dos pasos), restablecer contraseñas (revocando sus sesiones vía `session_version`), y crear o activar sprints; la API responde `403` al resto de roles y protege al propio superadministrador y al último que quede. `tools/make-install-sql.php` ofrece un SQL equivalente para phpMyAdmin.
- **Panel** (`app/public/index.php`) con ocho vistas para todo el equipo: Resumen, Tablero, Standup diario, Commits y PRs, Chat del equipo, Equipo y modo, Videollamada y Cierre de jornada. Las cuentas superadministradoras con MFA completado ven además la vista **Administración** (solicitudes de alta, copias, enlaces manuales de recuperación, usuarios y sprints).
- **Asistente paso a paso («Guía»)** (`app/public/index.php`, `app.js`, `app.css`): tarjeta flotante accesible con recorridos distintos para alumnado y profesorado, lenguaje llano y analogías para personas no programadoras, resaltado del elemento explicado, navegación automática entre vistas, atajos de teclado (`Esc`), autoarranque desactivable por cuenta (`users.assistant_enabled` vía `set_assistant`) y botón **Guía** en la cabecera para reabrirlo cuando se quiera. Si el autoarranque está desactivado, aparece además un botón visible **Reactivar guía** al lado de **Guía**; al completar los 9 pasos se ofrece practicar con un caso de ejemplo.
- **Modo práctica («Práctica»)** (`app/public/assets/js/training-cases.js`, `app.js`): entrenamiento guiado con **200 casos deterministas** sobre el día a día de un programador (crear y mover tickets, asignar, standup, commits, sincronización, Pull Requests, chat, cambio de modo y cierre de jornada). Cada caso indica la pantalla, la tarea y los datos exactos que hay que introducir, valida antes de llamar a la API, corrige los errores sin modificar datos y cuenta como superado el caso que ya estuviera registrado. El progreso se guarda por usuario en `localStorage` (`sim-training-v1:<userId>`) y hay botones para **Siguiente caso**, **Otro caso** y **Empezar de nuevo**.
- **Reinicio de base de datos con copia previa (solo docente)** (`app/src/reset.php`, `api.php`, `app.js`, `app.css`): botón visible en la cabecera solo para el rol docente, diálogo modal accesible con confirmación obligatoria (casilla + botón), aviso de pérdida de datos y de sesión, y endpoint `reset_database` protegido con CSRF, rol docente en servidor y confirmación booleana estricta. Antes de tocar la base de datos genera un volcado SQL completo con PDO en `app/storage/backups/` (bloqueado por `.htaccess` y por regla del `.htaccess` raíz); si la copia falla, aborta sin modificar la BD. Tras un reinicio correcto rota el token CSRF, recarga los datos y muestra el nombre del archivo de copia. En producción no carga el seed demo por defecto.
- **API REST JSON** (`app/public/api.php`) con PDO y consultas preparadas, CSRF, control de permisos, validación en servidor, límite de intentos de login y respuestas traducidas al idioma activo.
- **Backend** (`app/src/`) sin frameworks: configuración por entorno, conexión PDO única, helpers de validación, autenticación con `password_hash`/`password_verify`, sesiones estrictas e i18n (`i18n.php` + diccionarios en `src/lang/`).
- **Base de datos** (`app/sql/schema.sql`): usuarios, sprints, tickets, standups, commits locales, Pull Requests, mensajes, despliegues, wiki/ADR y retrospectiva.
- **Frontend vanilla** (`app/public/assets/`): sin CDN ni Bundler, DOM construido con `textContent`, formularios nativos accesibles, CSS con foco visible, contraste AA y reflow hasta 320 px, y `i18n.js` con los diccionarios de catalán, castellano e inglés.

## Configuración

Precedencia de configuración (`app/src/config.php`): `app/src/config.local.php` (opcional, no versionado) → variables de entorno → valores por defecto de desarrollo. En Docker se puede usar `.env`; en cdmon lo habitual es crear `config.local.php` en el servidor. El archivo se fusiona de forma recursiva con los valores por defecto y está bloqueado por `.htaccess`.

| Clave | Variables de entorno | Valor por defecto | Uso |
|---|---|---|---|
| `environment` | `MODE` | `development` | Con `production` se desactiva el reset por defecto y se ocultan las cuentas demo del login. |
| `appName` | `APP_NAME` | `Simulador de Equipo Fullstack` | Nombre visible. |
| `timezone` | `APP_TIMEZONE` | `Europe/Madrid` | Zona horaria de fechas y horas. |
| `db` | `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASS` | `localhost`, `3306`, `simudor`, `root`, vacío | Conexión PDO a MariaDB/MySQL. |
| `setup.token` | `SETUP_TOKEN` | vacío | Token del asistente web (`setup.php`), mínimo 16 caracteres. Solo para la primera instalación; eliminarlo después. |
| `setup.lock_file` | — | `app/storage/setup.lock` | Archivo de bloqueo que deja el asistente tras instalar. |
| `reset.enabled` | — | `true` en desarrollo, `false` en producción | Habilita el botón y el endpoint de reinicio docente. |
| `reset.backup_dir` | — | `app/storage/backups` | Carpeta de copias previas al reinicio (escribible por PHP y bloqueada por web). |
| `reset.schema_file` | — | `app/sql/schema.sql` | Esquema que se reaplica tras el borrado. |
| `reset.seed_file` | — | seed demo en desarrollo, `false` en producción | Seed propio a recargar. Excluyente con `preserve_users`. |
| `reset.preserve_users` | — | `false` | Si es `true`, conserva `users` y `sprints` y no ejecuta seed. Excluyente con `seed_file`. |
| `reset.allowed_views` | — | `[]` | Vistas propias que el reinicio puede eliminar; por defecto no toca ninguna. |
| `security.session_epoch_file` | — | `app/storage/session_epoch` | Época para invalidar sesiones tras un reinicio o instalación. |
| `security.session_idle_seconds`, `login_max_attempts`, `login_ip_max_attempts`, `login_window_seconds`, `max_body_bytes` | — | `7200`, `5`, `8`, `900`, `65536` | Caducidad de sesión, límites de intentos de login y tamaño máximo del cuerpo JSON. |
| `security.require_superadmin_mfa` | `REQUIRE_SUPERADMIN_MFA` | `1` | Exige MFA TOTP a los superadministradores para acceder a Administración. En Docker local se fija a `0` en `docker-compose.yml` para las suites E2E. |
| `public_url` | `APP_URL` | vacío (se deduce de la petición) | URL base de `app/public` usada en los enlaces de recuperación, p. ej. `https://tu-dominio/simuladordiaadiatrabajodeveloper/app/public`. |
| `password_reset.ttl_seconds` | `PASSWORD_RESET_TTL` | `3600` | Caducidad del enlace de recuperación (mínimo 300 s). Un solo uso. |
| `mail.*` | `MAIL_ENABLED`, `MAIL_TRANSPORT`, `MAIL_HOST`, `MAIL_PORT`, `MAIL_ENCRYPTION`, `MAIL_USERNAME`, `MAIL_PASSWORD`, `MAIL_TIMEOUT`, `MAIL_FROM`, `MAIL_FROM_NAME` | `false`, `mail`, vacío, `587`, `tls`, vacío, vacío, `10`, `no-reply@localhost`, nombre de la app | Correo saliente (`mail`, `smtp` o `log` para desarrollo). Sin `MAIL_ENABLED=1` la recuperación pública no envía correo y se usa el enlace manual. |
| `backups.dir`, `backups.retention_count`, `backups.retention_days` | `BACKUP_RETENTION_COUNT`, `BACKUP_RETENTION_DAYS` | `app/storage/backups`, `14`, `90` | Carpeta de copias y retención por número de copias y antigüedad (0 días = sin límite de antigüedad). |
| `webrtc.*` (`poll_interval_ms`, `peer_ttl_seconds`, `signal_ttl_seconds`, `ice_servers`) | — | `1500`, `25`, `120`, STUN de Google | Señalización de la videollamada y servidores ICE; añade entradas TURN con credenciales si el aula está detrás de NAT restrictivo. |

Ejemplo mínimo de producción en `app/src/config.local.php`:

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
        'pass' => 'tu_contraseña',
    ],
    'setup' => [
        // Solo durante la primera instalación; bórralo después.
        'token' => 'una-cadena-aleatoria-de-16-o-mas-caracteres',
    ],
];
```

Los detalles del reinicio (modalidades A y B), la configuración de copias y la checklist de producción están en [`DESPLIEGUE.md`](DESPLIEGUE.md).

## Multidioma

- **Idiomas**: catalán (`ca`, principal y por defecto), castellano (`es`) e inglés (`en`).
- **Resolución del idioma** (`app/src/i18n.php`): parámetro válido `?lang=ca|es|en` → cookie `simulador_lang` → idioma guardado en sesión → catalán por defecto.
- **Persistencia**: al cambiar de idioma desde el selector se guarda en cookie (`path=/`) y en sesión, de modo que se mantiene al pasar de la portada al acceso y al panel.
- **Selector**: `CA · ES · EN` en la portada, el acceso y el panel, con `aria-current`, `lang` y `hreflang` correctos.
- **Traducción del servidor**: `t()` / `te()` en PHP para títulos, textos, mensajes de la API, validaciones y errores.
- **Traducción del navegador**: `app/public/assets/js/i18n.js` expone `window.I18n.t(key, params)`; `app.js`, `api.js`, `login.js` y `account.js` traducen textos dinámicos, errores de red y formatos de fecha según el `lang` del documento.
- **Al añadir o cambiar textos**: actualiza los tres archivos `app/src/lang/{ca,es,en}.php` y regenera `app/public/assets/js/i18n.js` con el mismo contenido de los diccionarios. Los archivos PHP de idioma son UTF-8 sin BOM.

## Estructura

```text
.
├── index.php                     # Entrada pública: sirve la portada con CSP nonce, <base> e i18n
├── .htaccess                     # Bloqueo de directorios internos, docs y cabeceras de seguridad
├── Dockerfile / docker-compose.yml
├── docker/                       # Apache, php.ini y seed de desarrollo
├── app/
│   ├── src/                      # config, db, helpers, bootstrap, auth, i18n, reset, admin y setup (no accesible por web)
│   │   └── lang/                 # Diccionarios ca.php, es.php, en.php
│   ├── sql/schema.sql            # Esquema MySQL/MariaDB
│   │   └── migrations/           # Migraciones para instalaciones existentes
│   ├── storage/                  # backups/, session_epoch, setup.lock y mail.log (bloqueado por .htaccess, ignorado por Git)
│   └── public/
│       ├── inicio.html           # Portada (se sirve a través de index.php)
│       ├── login.php             # Acceso (con segundo paso MFA)
│       ├── register.php          # Solicitud de alta
│       ├── forgot.php            # Solicitud de recuperación de contraseña
│       ├── reset.php             # Nueva contraseña con token de un solo uso
│       ├── setup.php             # Asistente web de primera instalación (gateado por token)
│       ├── index.php             # Panel protegido
│       ├── api.php               # API JSON
│       └── assets/               # css/app.css, css/auth.css, favicon.svg, js/i18n.js, js/api.js, js/app.js, js/account.js, js/training-cases.js, js/login.js
├── tools/                        # check.mjs (lint PHP/JS), validadores i18n/literales/IDs, backup.php (CLI de copias) y make-install-sql.php (SQL para phpMyAdmin)
├── tests/e2e/                    # E2E de API, navegador, reset, restauración, MFA, alta, copias, WebRTC, rate limit, i18n, admin, instalación y axe-core
├── package.json                  # Scripts npm y axe-core (solo desarrollo)
├── .github/workflows/ci.yml      # CI: lint, validadores, Docker y E2E
├── manuales/                     # Guías visuales HTML/CSS, PDF imprimibles y póster A4/A3 (bloqueado por .htaccess)
├── MANUAL_DE_USO.md              # Manual en lenguaje sencillo para personas no programadoras
├── DESPLIEGUE.md                 # Docker, hosting y checklist de producción
├── SEGURIDAD_Y_ACCESIBILIDAD.md  # Controles OWASP y WCAG 2.2 AA
├── LICENSE
└── README.md
```

## Flujo del modo guiado

1. **Standup diario** (`daily_checkin`): obligatorio antes de mover tickets.
2. **Elegir ticket** (`update_ticket`): el alumno se asigna un ticket y lo mueve a «En curso» o «En revisión».
3. **Rama y commit** (`create_commit`): la rama debe seguir `feat|fix|docs|refactor|test/T-204-descripcion`.
4. **Pull Request** (`create_pr`): se abre una PR interna desde la rama de trabajo.
5. **Cierre de jornada** (`close_day`): disponible al completar la ruta.

El docente puede cambiar el modo de cualquier alumno y bloquear o desbloquear el cambio de modo (`set_mode`). En modo libre no se exige el orden anterior.

## Seguridad y accesibilidad

Resumen de lo aplicado (detalle y checklist en [`SEGURIDAD_Y_ACCESIBILIDAD.md`](SEGURIDAD_Y_ACCESIBILIDAD.md)):

- Consultas preparadas reales (`PDO::ATTR_EMULATE_PREPARES => false`) y validación de tipos/longitudes en servidor.
- CSRF en todas las mutaciones (cabecera `X-CSRF-Token` o campo `csrf_token`) y rotación del token al iniciar sesión.
- Cookies de sesión `HttpOnly`, `SameSite=Lax`, `Secure` bajo HTTPS y `path` limitado al directorio público de la app.
- CSP estricta: `'self'` en login/panel/API (el panel añade `media-src 'self' blob:` para la videollamada) y `nonce` por petición para la portada; sin `unsafe-inline`, sin CDNs.
- Cabeceras `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy` (cámara y micrófono solo permitidos en el panel; deshabilitados en páginas de cuenta y API), `Cross-Origin-*` y HSTS en HTTPS.
- Rate limit de login por sesión e IP+email (compartido en BD con respaldo en ficheros temporales), límites para MFA, alta y recuperación, mensajes de error genéricos y `display_errors` desactivado.
- MFA TOTP propio sin dependencias (`totp.php` verifica HMAC-SHA1, ventana ±1 paso y último paso usado), códigos de recuperación con hash y de un solo uso, secreto pendiente separado hasta confirmar, y exigencia de MFA para superadministración según `REQUIRE_SUPERADMIN_MFA`.
- Auto-registro como solicitud sin acceso ni enumeración de correos; recuperación con token aleatorio de 256 bits hasheado en BD, caducidad, un solo uso, rotación de `session_version` y CSRF; enlaces manuales solo para superadministradores.
- Copias con nombre validado (`db-backup-AAAA-MM-DD-HHMMSS-xxxxxxxx.sql`), escritura atómica con permisos `0600`, restauración solo con extensión validada y copia de seguridad previa, sin tocar tablas ajenas al esquema.
- Scripts legados `install.php` e `init_users.php` desactivados para web (solo ayuda CLI) y bloqueados por `.htaccess`.
- Asistente de instalación `setup.php` gateado por token de configuración (≥16 caracteres), solo operativo con la BD vacía y sin `setup.lock`; límite de intentos, validación de contraseña/fechas, log de auditoría y bloqueo permanente tras instalar. El panel de Administración exige `is_superadmin = 1` en servidor, con CSRF en todas las mutaciones y protecciones contra auto-degradación y contra dejar el sistema sin superadministrador.
- WCAG 2.2 AA: skip link, landmarks, jerarquía de encabezados, foco visible, errores con `role="alert"`, estados con `aria-live`, `aria-current`, `lang`/`hreflang` en el selector de idioma, objetivos táctiles de al menos 44 px, `prefers-reduced-motion` y reflow sin scroll horizontal a 320 px.
- La guía paso a paso es un diálogo no modal (`role="dialog"`, `aria-modal="false"`) con región `aria-live="polite"`, foco inicial en el título solo al abrirla a mano, retorno de foco al botón **Guía** al cerrarla y cierre con `Esc`.
- El modo práctica reutiliza el mismo patrón de diálogo no modal (`aria-modal="false"`), anuncia los aciertos en una región `role="status"` y los errores en `role="alert"`, enfoca el campo o control que hay que corregir y guarda el progreso sin datos sensibles. Las validaciones de práctica son una ayuda didáctica en cliente: la API sigue validando permisos, CSRF y reglas del modo guiado en servidor.
- El reinicio de base de datos es una acción destructiva solo para docentes: el botón ni siquiera se renderiza para el alumnado ni en producción si `reset.enabled` no es `true`, la API responde `403` a roles no docentes o si está desactivado, exige `POST`, CSRF y `confirm: true`, crea la copia de seguridad antes de borrar nada y la guarda fuera de `app/public` en `app/storage/backups/` con reglas de denegación web. Solo borra tablas declaradas en el esquema (las tablas ajenas quedan intactas; las vistas solo si están en `allowed_views`) y exige un seed válido o `preserve_users` (que conserva `users` y `sprints`). El diálogo modal usa `role="dialog" aria-modal="true"`, foco inicial en el título, trampa de foco, `Esc` para cancelar, foco devuelto al botón y refuerzo de confirmación con casilla. El token CSRF se rota tras el reinicio correcto, se invalida el resto de sesiones abiertas rotando la época en `app/storage/session_epoch` y la operación o el fallo quedan registrados en el log.

## Calidad y pruebas

Requisitos: Node.js 20+ (probado con 22 y 24), PHP 8.2+ para el lint local (la app se ejecuta en PHP 8.5/8.6) y Docker para los E2E.

```powershell
npm ci                 # instala axe-core (solo desarrollo)
npm run check          # lint PHP/JS + claves i18n, literales, IDs e i18n.js actualizado
npm test               # check + todos los E2E contra Docker (deja la BD en seed limpio)
npm run test:e2e       # solo E2E (requiere docker compose up -d)
npm run test:a11y      # solo auditoría axe-core WCAG 2.2 AA
npm run i18n:build     # regenera app/public/assets/js/i18n.js desde app/src/lang/*.php
```

Los E2E de `tests/e2e/` cubren API, navegador real (Chrome headless por CDP), multidioma, reinicio y endurecimiento del reset, restauración real de una copia SQL, instalación web con token y restauración del seed, panel de Administración del superadmin (permisos, contraseñas, sprints, bajas), MFA TOTP y códigos de recuperación, solicitudes de alta y recuperación de contraseña, copias CLI con retención y restauración desde Administración, señalización WebRTC, rate limit compartido con respaldo temporal, y auditoría axe-core de portada, login, páginas de cuenta, paneles, guía, práctica, videollamada, Administración y diálogo de reinicio. El runner `tests/e2e/run-all.mjs` deja la base de datos en seed limpio antes de cada suite y borra las copias generadas durante las pruebas. El workflow `.github/workflows/ci.yml` ejecuta lo mismo en Ubuntu con PHP 8.5, Node 22, Docker y Chrome (con dispositivos multimedia simulados para la prueba de WebRTC).

## Notas de desarrollo

- PHP de XAMPP (8.2) sirve para lint/pruebas locales básicas, pero el entorno de referencia es Docker con PHP 8.5/8.6.
- No uses `app/public/install.php` ni `app/public/init_users.php` desde el navegador: están bloqueados y ya no crean usuarios.
- Si cambias el esquema, actualiza `app/sql/schema.sql` y, si afecta a la demo, `docker/mysql/seed.sql`. En instalaciones existentes, aplica el `ALTER TABLE` correspondiente (ver [`DESPLIEGUE.md`](DESPLIEGUE.md)).
- Si cambias textos de interfaz, actualiza los tres diccionarios de `app/src/lang/` y regenera `app/public/assets/js/i18n.js` con `npm run i18n:build`; `npm run check` falla si falta alguna clave, literal o el `i18n.js` está desactualizado.
- `tools/` y `tests/` son solo de desarrollo: no se sirven por web (`.htaccess` devuelve `403`) y no son necesarios en el hosting de producción.
