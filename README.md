# Simulador de Equipo Fullstack

Simulador de aula para practicar el flujo **Agile/Scrum** de un equipo fullstack: standup diario, tablero Kanban, ramas y commits locales, Pull Requests, chat de equipo, modo guiado/libre y cierre de jornada.

El proyecto está portabilizado para funcionar igual en la raíz de un dominio o en un subdirectorio, como `https://puntomalgratdemar.com/simuladordiaadiatrabajodeveloper/`, y mantiene una estética editorial propia (papel `#F4F1EA`, tinta `#16171A`, acento `#1E6B52`).

La interfaz está disponible en **catalán (idioma principal y por defecto), castellano e inglés**: portada, acceso, panel, mensajes del servidor, errores de JavaScript y selector de idioma persistente.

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
| Docente | `admin@alumno.com` | `admin123` |
| Alumno (guiado) | `juan.perez@alumno.com` | `juan123` |
| Alumno (guiado) | `juan.dev@empresa.com` | `devJuanPass` |

Para reiniciar la base de datos desde cero: `docker compose down -v && docker compose up -d --build`.

El profesorado también dispone del botón **Reiniciar la base de datos** en la cabecera del panel: pide confirmación explícita en un diálogo modal, crea antes una copia de seguridad SQL completa en `app/storage/backups/` (carpeta bloqueada por web) y solo después recarga `app/sql/schema.sql` y el seed configurado. En Docker (entorno `development`) recarga el seed de ejemplo; en producción (`MODE=production`) solo aplica el esquema salvo que se configure un `seed_file` propio.

### Hosting compartido (cdmon u otro Apache + PHP)

1. Sube el proyecto a `public_html/simuladordiaadiatrabajodeveloper/`.
2. Selecciona PHP **8.5 o 8.6** para ese dominio/subdirectorio.
3. Crea la base de datos y el usuario MySQL/MariaDB en el panel.
4. Importa `app/sql/schema.sql` desde phpMyAdmin. No importes `docker/mysql/seed.sql` en producción salvo que quieras una demo controlada.
5. Configura las credenciales con variables de entorno o creando `app/src/config.local.php` (no versionado):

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
];
```

6. Entra en `https://tu-dominio/simuladordiaadiatrabajodeveloper/`.

Los pasos detallados, la lista de comprobación de producción y las reglas equivalentes para Nginx están en [`DESPLIEGUE.md`](DESPLIEGUE.md).

## Para personas que no programan

El manual de uso en lenguaje sencillo está en [`MANUAL_DE_USO.md`](MANUAL_DE_USO.md): explica el problema que resuelve el simulador, para qué sirve, cómo ayuda al alumnado, al profesorado y a personas visitantes o responsables del centro, el recorrido guiado paso a paso, los roles, un glosario y preguntas frecuentes.

## Qué incluye

- **Portada editorial** (`app/public/inicio.html`) servida por el `index.php` raíz con CSP por `nonce`, `<base>` dinámico y demostración local-first del motor guiado/libre y de la cola de commits. Totalmente traducida y con selector de idioma.
- **Acceso** (`app/public/login.php`) con formulario accesible, selector de idioma, cuentas demo plegables solo en entorno local y feedback de errores.
- **Panel** (`app/public/index.php`) con siete vistas: Resumen, Tablero, Standup diario, Commits y PRs, Chat del equipo, Equipo y modo, y Cierre de jornada.
- **Asistente paso a paso («Guía»)** (`app/public/index.php`, `app.js`, `app.css`): tarjeta flotante accesible con recorridos distintos para alumnado y profesorado, lenguaje llano y analogías para personas no programadoras, resaltado del elemento explicado, navegación automática entre vistas, atajos de teclado (`Esc`), autoarranque desactivable por cuenta (`users.assistant_enabled` vía `set_assistant`) y botón **Guía** en la cabecera para reabrirlo cuando se quiera. Si el autoarranque está desactivado, aparece además un botón visible **Reactivar guía** al lado de **Guía**; al completar los 9 pasos se ofrece practicar con un caso de ejemplo.
- **Modo práctica («Práctica»)** (`app/public/assets/js/training-cases.js`, `app.js`): entrenamiento guiado con **200 casos deterministas** sobre el día a día de un programador (crear y mover tickets, asignar, standup, commits, sincronización, Pull Requests, chat, cambio de modo y cierre de jornada). Cada caso indica la pantalla, la tarea y los datos exactos que hay que introducir, valida antes de llamar a la API, corrige los errores sin modificar datos y cuenta como superado el caso que ya estuviera registrado. El progreso se guarda por usuario en `localStorage` (`sim-training-v1:<userId>`) y hay botones para **Siguiente caso**, **Otro caso** y **Empezar de nuevo**.
- **Reinicio de base de datos con copia previa (solo docente)** (`app/src/reset.php`, `api.php`, `app.js`, `app.css`): botón visible en la cabecera solo para el rol docente, diálogo modal accesible con confirmación obligatoria (casilla + botón), aviso de pérdida de datos y de sesión, y endpoint `reset_database` protegido con CSRF, rol docente en servidor y confirmación booleana estricta. Antes de tocar la base de datos genera un volcado SQL completo con PDO en `app/storage/backups/` (bloqueado por `.htaccess` y por regla del `.htaccess` raíz); si la copia falla, aborta sin modificar la BD. Tras un reinicio correcto rota el token CSRF, recarga los datos y muestra el nombre del archivo de copia. En producción no carga el seed demo por defecto.
- **API REST JSON** (`app/public/api.php`) con PDO y consultas preparadas, CSRF, control de permisos, validación en servidor, límite de intentos de login y respuestas traducidas al idioma activo.
- **Backend** (`app/src/`) sin frameworks: configuración por entorno, conexión PDO única, helpers de validación, autenticación con `password_hash`/`password_verify`, sesiones estrictas e i18n (`i18n.php` + diccionarios en `src/lang/`).
- **Base de datos** (`app/sql/schema.sql`): usuarios, sprints, tickets, standups, commits locales, Pull Requests, mensajes, despliegues, wiki/ADR y retrospectiva.
- **Frontend vanilla** (`app/public/assets/`): sin CDN ni Bundler, DOM construido con `textContent`, formularios nativos accesibles, CSS con foco visible, contraste AA y reflow hasta 320 px, y `i18n.js` con los diccionarios de catalán, castellano e inglés.

## Multidioma

- **Idiomas**: catalán (`ca`, principal y por defecto), castellano (`es`) e inglés (`en`).
- **Resolución del idioma** (`app/src/i18n.php`): parámetro válido `?lang=ca|es|en` → cookie `simulador_lang` → idioma guardado en sesión → catalán por defecto.
- **Persistencia**: al cambiar de idioma desde el selector se guarda en cookie (`path=/`) y en sesión, de modo que se mantiene al pasar de la portada al acceso y al panel.
- **Selector**: `CA · ES · EN` en la portada, el acceso y el panel, con `aria-current`, `lang` y `hreflang` correctos.
- **Traducción del servidor**: `t()` / `te()` en PHP para títulos, textos, mensajes de la API, validaciones y errores.
- **Traducción del navegador**: `app/public/assets/js/i18n.js` expone `window.I18n.t(key, params)`; `app.js`, `api.js` y `login.js` traducen textos dinámicos, errores de red y formatos de fecha según el `lang` del documento.
- **Al añadir o cambiar textos**: actualiza los tres archivos `app/src/lang/{ca,es,en}.php` y regenera `app/public/assets/js/i18n.js` con el mismo contenido de los diccionarios. Los archivos PHP de idioma son UTF-8 sin BOM.

## Estructura

```text
.
├── index.php                     # Entrada pública: sirve la portada con CSP nonce, <base> e i18n
├── .htaccess                     # Bloqueo de directorios internos, docs y cabeceras de seguridad
├── Dockerfile / docker-compose.yml
├── docker/                       # Apache, php.ini y seed de desarrollo
├── app/
│   ├── src/                      # config, db, helpers, bootstrap, auth, i18n, reset (no accesible por web)
│   │   └── lang/                 # Diccionarios ca.php, es.php, en.php
│   ├── sql/schema.sql            # Esquema MySQL/MariaDB
│   ├── storage/backups/          # Copias SQL del reinicio (bloqueado por .htaccess, ignorado por Git)
│   └── public/
│       ├── inicio.html           # Portada (se sirve a través de index.php)
│       ├── login.php             # Acceso
│       ├── index.php             # Panel protegido
│       ├── api.php               # API JSON
│       └── assets/               # css/app.css, css/auth.css, js/i18n.js, js/api.js, js/app.js, js/training-cases.js, js/login.js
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
- CSP estricta: `'self'` en login/panel/API y `nonce` por petición para la portada; sin `unsafe-inline`, sin CDNs.
- Cabeceras `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-*` y HSTS en HTTPS.
- Rate limit de login por sesión e IP+email, mensajes de error genéricos y `display_errors` desactivado.
- Scripts legados `install.php` e `init_users.php` desactivados para web (solo ayuda CLI) y bloqueados por `.htaccess`.
- WCAG 2.2 AA: skip link, landmarks, jerarquía de encabezados, foco visible, errores con `role="alert"`, estados con `aria-live`, `aria-current`, `lang`/`hreflang` en el selector de idioma, objetivos táctiles de al menos 44 px, `prefers-reduced-motion` y reflow sin scroll horizontal a 320 px.
- La guía paso a paso es un diálogo no modal (`role="dialog"`, `aria-modal="false"`) con región `aria-live="polite"`, foco inicial en el título solo al abrirla a mano, retorno de foco al botón **Guía** al cerrarla y cierre con `Esc`.
- El modo práctica reutiliza el mismo patrón de diálogo no modal (`aria-modal="false"`), anuncia los aciertos en una región `role="status"` y los errores en `role="alert"`, enfoca el campo o control que hay que corregir y guarda el progreso sin datos sensibles. Las validaciones de práctica son una ayuda didáctica en cliente: la API sigue validando permisos, CSRF y reglas del modo guiado en servidor.
- El reinicio de base de datos es una acción destructiva solo para docentes: el botón ni siquiera se renderiza para el alumnado, la API responde `403` a roles no docentes, exige `POST`, CSRF y `confirm: true`, crea la copia de seguridad antes de borrar nada y la guarda fuera de `app/public` en `app/storage/backups/` con reglas de denegación web. El diálogo modal usa `role="dialog" aria-modal="true"`, foco inicial en el título, trampa de foco, `Esc` para cancelar, foco devuelto al botón y refuerzo de confirmación con casilla. El token CSRF se rota tras el reinicio correcto.

## Notas de desarrollo

- PHP de XAMPP (8.2) sirve para lint/pruebas locales básicas, pero el entorno de referencia es Docker con PHP 8.5/8.6.
- No uses `app/public/install.php` ni `app/public/init_users.php` desde el navegador: están bloqueados y ya no crean usuarios.
- Si cambias el esquema, actualiza `app/sql/schema.sql` y, si afecta a la demo, `docker/mysql/seed.sql`. En instalaciones existentes, aplica el `ALTER TABLE` correspondiente (ver [`DESPLIEGUE.md`](DESPLIEGUE.md)).
- Si cambias textos de interfaz, actualiza los tres diccionarios de `app/src/lang/` y regenera `app/public/assets/js/i18n.js`.
