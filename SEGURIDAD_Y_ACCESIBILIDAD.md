# Seguridad y accesibilidad

Este documento resume los controles aplicados en el Simulador de Equipo Fullstack, su correspondencia con OWASP y WCAG 2.2 AA, y las limitaciones conocidas. No sustituye a una auditoría externa ni a un pentest.

## 1. Seguridad (OWASP Top 10:2021)

| Riesgo | Medidas aplicadas |
|---|---|
| **A01 Control de acceso roto** | Comprobación de sesión en `index.php` y en todos los endpoints de la API (`require_api_auth`). Permisos por rol y propiedad: un alumno solo gestiona tickets sin asignar o asignados a sí mismo, solo sincroniza sus commits y solo modifica sus PR; el docente puede gestionar todo. Los scripts `install.php` e `init_users.php` están desactivados para web, son solo ayuda CLI y están bloqueados por `.htaccess`. Los directorios `app/src` (incluidos los diccionarios `app/src/lang`), `app/sql`, `app/storage`, `docker`, `tests`, `node_modules` y archivos sensibles devuelven 403. El endpoint `reset_database` exige rol docente en servidor (el alumnado recibe 403), método POST, CSRF, confirmación booleana estricta (`confirm === true`) y ni siquiera se renderiza el botón para el alumnado. El idioma solo se acepta desde una lista blanca (`ca`, `es`, `en`) y nunca se usa para construir rutas ni HTML sin escapar. |
| **A02 Fallos criptográficos** | Contraseñas con `password_hash()` (bcrypt por defecto) y `password_verify()`; rehash automático con `password_needs_rehash()`. Hash ficticio para igualar tiempos cuando el correo no existe. HTTPS recomendado con HSTS; cookies `Secure` cuando la petición es HTTPS. Sin secretos ni tokens en `localStorage` (solo estado no sensible de la demo de portada y el progreso de los casos de práctica, separado por identificador de usuario). |
| **A03 Inyección** | PDO con consultas preparadas reales (`PDO::ATTR_EMULATE_PREPARES => false`). Las pocas partes dinámicas del SQL son listas fijas de columnas. Validación estricta de textos, longitudes en bytes, UTF-8, IDs positivos, ramas, estados y canales. Salidas HTML escapadas con `e()` en PHP; el frontend construye DOM con `textContent`/`createElement` y nunca usa `innerHTML`. JSON con `JSON_HEX_*` y `Content-Type: application/json`, más `nosniff` y CSP. |
| **A04 Diseño inseguro** | Límite de intentos de login por sesión (5) y por IP+email (8) con ventana de 15 minutos y `Retry-After`; errores genéricos de credenciales. Sesión con `use_strict_mode`, `use_only_cookies`, `HttpOnly`, `SameSite=Lax`, `Secure` en HTTPS, `path` limitado al directorio público, regeneración de ID y rotación de CSRF al autenticar, y caducidad por inactividad (2 h). Tamaño máximo de cuerpo JSON (64 KiB), límite de 100 mensajes/commits/PR y longitud máxima de campos. |
| **A05 Configuración incorrecta** | `display_errors`/`display_startup_errors` desactivados, `log_errors` activado y errores 500 genéricos. `.htaccess` bloquea dotfiles, documentación (`README`, `DESPLIEGUE`, `MANUAL_DE_USO`, `SEGURIDAD`, `LICENSE`), SQL, scripts, backups y configuración; `Options -Indexes`. Las copias de seguridad previas al reinicio se guardan fuera de `app/public` en `app/storage/backups/`, con `.htaccess` propio (`Require all denied`), regla `app/storage` en el `.htaccess` raíz, `.gitignore` que ignora los `.sql` y escritura atómica `.tmp-*` → `rename` con permisos `0600`. `Dockerfile` y `.dockerignore` evitan incluir `.env` y `config.local.php` en la imagen. |
| **A06 Componentes vulnerables** | Sin dependencias JS ni Composer: frontend vanilla y PHP nativo. Imagen oficial `php:8.5/8.6-apache` y `mariadb:11.4`. Las cuentas demo y sus hashes están solo en `docker/mysql/seed.sql` para desarrollo. |
| **A07 Fallos de identificación** | Login por email+contraseña con `password_verify`, mensajes que no distinguen usuario/contraseña, tiempos compensados y rate limit. Sesión destruida en logout y cookie borrada con los mismos atributos. No hay auto-registro ni restablecimiento de contraseña público. |
| **A08 Integridad de datos y software** | Validación de estado y transiciones del modo guiado en servidor (`assert_guided_progress`, `advance_guided_step`); el cliente solo es una ayuda visual. El reset de base de datos es exclusivo del docente, exige confirmación explícita en cliente y `confirm: true` en servidor, crea un volcado SQL completo con PDO antes de modificar nada y **aborta sin cambios en la BD si la copia falla**; si el fallo ocurre después de copiar, el error indica el nombre de la copia conservada. El seed demo no se carga por defecto con `MODE=production` (`seed_file => false`). No hay actualizaciones automáticas ni scripts remotos. |
| **A09 Registro y monitorización** | Eventos internos con `log_app()` sin contraseñas ni tokens. El login fallido no registra el correo completo. ELK/SIEM fuera del alcance del proyecto; en producción se recomienda revisar los logs de Apache/PHP y activar alertas. |
| **A10 SSRF** | No hay peticiones salidas a URLs proporcionadas por el usuario; no se usa `curl`/`file_get_contents` con entradas del usuario. La sincronización con GitHub es una simulación local en BD. |

### Cabeceras de seguridad

- **CSP portada** (`index.php` raíz): `default-src 'none'`, `style-src/script-src 'nonce-...'` generados por petición, `img-src 'self' data:`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'`. Sin `unsafe-inline`.
- **CSP login/panel**: `default-src 'self'`, `script-src 'self'`, `style-src 'self'`, `connect-src 'self'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'`.
- **CSP API**: `default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`.
- `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` restrictiva, `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Resource-Policy: same-origin`, `X-Permitted-Cross-Domain-Policies: none`, `X-XSS-Protection: 0`.
- `Cache-Control: no-store, max-age=0`, `Pragma: no-cache` y `Expires` de sesión en páginas/API.
- `Strict-Transport-Security: max-age=31536000; includeSubDomains` cuando la petición es HTTPS (PHP y `.htaccess` con `env=HTTPS`).
- Sin `X-Powered-By` (se elimina en PHP y en `.htaccess`).

### CSRF y sesiones

- Token CSRF aleatorio de 256 bits en sesión. Obligatorio en todas las mutaciones (`login`, `logout`, `set_mode`, `set_assistant`, `reset_database`, `create_ticket`, `update_ticket`, `daily_checkin`, `close_day`, `create_commit`, `sync_commit`, `create_pr`, `update_pr`, `send_message`).
- Se envía en la cabecera `X-CSRF-Token` (fetch JSON) o en el campo `csrf_token` (formulario de login) y se compara con `hash_equals()`.
- El token se rota al autenticar, tras un reinicio de base de datos correcto y al cerrar sesión; el token previo deja de ser válido.
- Las cookies se emiten con `HttpOnly`, `SameSite=Lax`, `Secure` en HTTPS y `path` acotado al subdirectorio de la app.

### Secretos y despliegue

- No hay credenciales de producción en el repositorio. `app/src/config.local.php` y `.env` están en `.gitignore`/`.dockerignore` y bloqueados por `.htaccess`.
- El seed de desarrollo contiene contraseñas conocidas: **no debe importarse en producción**. Con `environment=production` el reinicio de base de datos no carga el seed demo; aplica solo `app/sql/schema.sql` salvo que se configure un `seed_file` propio en `config.local.php`.
- Las copias `db-backup-*.sql` de `app/storage/backups/` contienen los datos del alumnado y los hashes de contraseñas. Están bloqueadas por web, ignoradas por Git y se crean con permisos `0600`; en el hosting pueden requerir revisión de propietario/permisos para que PHP escriba (ver `DESPLIEGUE.md`). Conviene aplicar una política de retención y no dejarlas accesibles desde el panel de control o descargas públicas.
- Antes de publicar, revisa la checklist de [`DESPLIEGUE.md`](DESPLIEGUE.md).

## 2. Accesibilidad (WCAG 2.2 AA)

| Criterio | Medidas |
|---|---|
| **1.1.1 Contenido no textual** | Marca `SF`, iconos y símbolos decorativos con `aria-hidden="true"`; botones con nombre accesible (incluidos `aria-label` en acciones de tarjetas). |
| **1.3.1 Información y relaciones** | `header`, `nav`, `main`, `section`, `article`, `footer`; encabezados jerárquicos (`h1` → `h2` → `h3` → `h4`); listas y `dl/dt/dd`; `fieldset`/`legend`; etiquetas `label for` en todos los campos. |
| **1.3.2 Orden significativo** | El orden del DOM coincide con la lectura visual; las vistas del panel se ocultan con `hidden` y se navega por enlaces de sección. |
| **3.1.1 Idioma de la página** | `<html lang="ca|es|en">` en portada, acceso y panel según el idioma activo (BCP-47). El catalán es el idioma por defecto. |
| **3.1.2 Idioma de las partes** | El selector de idioma usa `lang` y `hreflang` en cada opción (`CA`, `ES`, `EN`) y `aria-current="true"` en la activa; los mensajes dinámicos del servidor y del JS se renderizan en el idioma activo. |
| **1.4.1 Uso del color** | Estados del modo guiado y checklist combinan color con símbolos (`✓`, `●`, `○`) y texto (`Hecho`, `Ahora`, `Pendiente`); alertas con borde y texto, no solo color. |
| **1.4.3 Contraste mínimo** | Todos los textos informativos cumplen ≥ 4,5:1 (ver tabla). Se cambió el neutro de la portada de `#8A857B` (3,25:1, insuficiente) a `#5C574F` (6,35:1). |
| **1.4.4 Redimensionar texto** | Tamaños en `rem`/`clamp()`; el layout usa grid y `minmax()`; sin alturas fijas en texto. |
| **1.4.10 Reflow** | Ancho mínimo probado a 320 px en portada, login y las siete vistas del panel sin scroll horizontal. |
| **1.4.11 Contraste no textual** | Bordes de campos, botones, foco y estados con contraste suficiente sobre el fondo; los controles deshabilitados están exentos y aun así mantienen texto legible. |
| **2.1.1 Teclado** | Todos los controles son enlaces, botones, campos nativos o `details/summary`; probado el flujo completo con activación programática de formularios y botones. No hay trampas de foco. |
| **2.2.2 Pausar, detener, ocultar** | Sin animaciones imprescindibles; la cola de sincronización de la portada solo avanza a pulsar un botón. `prefers-reduced-motion` reduce animaciones y transiciones. |
| **2.4.1 Evitar bloques** | Skip link al inicio de portada, login y panel; regiones principales identificadas. |
| **2.4.2 Título de página** | Títulos descriptivos en portada, login y panel; el título del panel cambia según la vista activa. |
| **2.4.3 Orden del foco** | Foco lógico según el DOM; al cambiar de vista se enfoca el `h2` correspondiente; los errores críticos reciben foco y, en el modo práctica, el control que hay que corregir o el botón **Siguiente caso** al superar el caso. |
| **2.4.7 Foco visible** | `:focus-visible` con contorno de 3 px (`#175744`) y `outline-offset: 2px`; campos con foco visible; estilos para `forced-colors`. |
| **2.5.8 Tamaño del objetivo** | Botones y enlaces principales con altura mínima de 44 px (`2.75rem`) y padding amplio; en móvil los botones de formulario ocupan el ancho disponible. |
| **3.2.2 Al cambiar un campo no cambia el contexto** | Los cambios de `select` (canal de chat) solo actualizan la lista de mensajes; no envían formularios ni navegan solos. |
| **3.3.1 Identificación de errores** | Alertas con `role="alert"` y texto claro; el error de login recibe foco y marca los campos con `aria-invalid="true"`; los errores de la API se muestran en una región de alerta. En el modo práctica, el error indica el campo o la acción equivocada, marca `aria-invalid="true"` y mueve el foco al control a corregir. |
| **3.3.2 Etiquetas o instrucciones** | Etiquetas visibles, textos de ayuda (`aria-describedby`), marcadores `(opcional)` y placeholders de ejemplo que no sustituyen a la etiqueta. La tarjeta de práctica está descrita por su instrucción y muestra los datos del caso en una lista `dl/dt/dd`. |
| **3.3.3 Sugerencia ante errores** | Los mensajes de validación indican qué corregir (p. ej. patrón de rama `feat/T-204-descripcion`). En el modo práctica se muestra el valor esperado y el introducido, o la pantalla/Control correcto, y se permite reintentar sin haber enviado la acción errónea. |
| **4.1.2 Nombre, función, valor** | Controles nativos con nombre accesible; `aria-pressed` en botones de modo y mostrar contraseña; `aria-expanded`/`aria-controls` en el panel de nuevo ticket; `aria-current="page"` en la navegación. Los botones **Guía** y **Práctica** declaran `aria-haspopup="dialog"`, `aria-controls` y `aria-label` descriptivo. |
| **4.1.3 Mensajes de estado** | Región de estado `role="status" aria-live="polite"` para confirmaciones y región de alerta `role="alert"` para errores; sin depender de cambios visuales efímeros. La guía paso a paso anuncia cada cambio de paso en una región `aria-live="polite"` con `aria-atomic="true"`. El modo práctica anuncia aciertos y errores con `role="status"` y `role="alert"`, además de texto en las etiquetas de estado. |
| **Guía paso a paso (asistente)** | Tarjeta no modal `role="dialog" aria-modal="false"` etiquetada por su título y descrita por su texto; no roba el foco al abrirse automáticamente, lo sitúa en el título al abrirse a mano y lo devuelve al botón **Guía** al cerrar. `Esc` la cierra (dentro o fuera de la tarjeta), los botones siguen el orden lógico del DOM, el paso activo se resalta con contorno además de texto y el estado de activación se guarda por usuario con validación booleana en servidor. Al terminar se ofrece un caso de práctica y, si el autoarranque está desactivado, la cabecera muestra **Reactivar guía** (con `aria-label` descriptivo) junto al botón **Guía**. |
| **Modo práctica (entrenamiento)** | Tarjeta no modal `role="dialog" aria-modal="false"` etiquetada por `#trainingTitle` (`tabindex="-1"`) y descrita por la instrucción; al abrirla manualmente el foco va al título, al cerrarla vuelve al botón **Práctica** y `Esc` respeta el foco de origen. El panel de oferta tras la guía tiene su propio diálogo no modal con foco en el título y retorno de foco a **Guía**. Los casos se resaltan con contorno `.training-focus`, funcionan a 320 px sin scroll horizontal, respetan `prefers-reduced-motion` y `forced-colors`, y los textos de estado (`En práctica` / `¡Caso superado!`) no dependen solo del color. |
| **Diálogo de reinicio de base de datos** | Modal `role="dialog" aria-modal="true"` etiquetado por `#resetDialogTitle` (`tabindex="-1"`) y descrito por el texto de aviso, con 4 puntos en lista, casilla obligatoria para habilitar el botón de confirmación y error en `role="alert"` con foco. Foco inicial en el título, trampa de foco con `Tab`, `Esc` cancela salvo mientras se envía, `Cancelar`/`X`/clic en el fondo cierran, el foco vuelve al botón de la cabecera, el fondo recibe `inert` + `aria-hidden="true"` y se bloquea el desplazamiento del documento. Respeta `prefers-reduced-motion`, `forced-colors` y reflow a 320 px. |

### Contraste calculado (WCAG 2.x)

| Combinación | Ratio |
|---|---|
| Texto tinta `#16171A` sobre papel `#F4F1EA` | 15,89:1 |
| Texto secundario `#403F3B` sobre papel `#F4F1EA` | 9,35:1 |
| Neutro portada `#5C574F` sobre papel `#F4F1EA` | 6,35:1 |
| Neutro login/panel `#544F48` sobre papel `#F4F1EA` | 7,19:1 |
| Acento `#1E6B52` sobre papel `#F4F1EA` | 5,68:1 |
| Acento fuerte `#175744` sobre papel `#F4F1EA` | 7,50:1 |
| Texto de alerta `#8F261A` sobre `#F7E4E0` | 6,96:1 |
| Acento fuerte `#175744` sobre `#E2ECE5` | 6,99:1 |
| Blanco `#FFFFFF` sobre acento fuerte `#175744` | 8,46:1 |
| Neutro `#544F48` sobre botón deshabilitado `#E7E2D9` | 6,29:1 |

### Pruebas realizadas

- Lint PHP de todos los archivos del backend y frontend PHP (`php -l`) y `node --check` de `i18n.js`, `api.js`, `app.js`, `training-cases.js` y `login.js`.
- Comprobación de cobertura i18n: las tres tablas (`ca`, `es`, `en`) tienen las mismas claves, todas las claves usadas por PHP y JS existen y no quedan claves sin traducir visibles en el DOM del modo práctica.
- E2E de API contra Docker (PHP 8.5 + MariaDB 11.4) en el subdirectorio `/simuladordiaadiatrabajodeveloper/`: login/CSRF, rate limit, flujo guiado completo, tickets, commits, sincronización, PR, chat, permisos alumno/docente, bloqueo de modo, logout y bloqueo de archivos internos.
- E2E de navegador real (Chrome headless vía CDP): portada, login con error accesible, recorrido completo del panel por las siete vistas, creación/movimiento de tickets, commits/PR, chat, cambio de modo, cierre de jornada, panel docente con bloqueo/desbloqueo, logout y reflow a 320 px.
- E2E de navegador del asistente: autoarranque por rol (alumno y docente), recorrido de los 9 pasos con cambio de vista y resaltado, botones Anterior/Siguiente/Cerrar, teclado real (`Tab`, `Enter`, `Esc`), foco y retorno de foco, oferta de práctica al terminar, desactivación persistente tras recargar, reactivación con el botón **Reactivar guía**, API `set_assistant` (CSRF y validación), textos en catalán, castellano e inglés y reflow de la tarjeta a 320 px.
- E2E de navegador del modo práctica: catálogo determinista de 200 casos con las 12 categorías, primer caso de ejemplo desde la oferta de la guía, corrección de datos y de acción equivocada sin llamar a la API, superación de casos de ticket, standup, modo propio y acompañamiento docente, caso ya registrado sin duplicar datos, caso de mensaje ya existente al cambiar de canal, persistencia por usuario tras recargar, reinicio del progreso, oferta y botón **Práctica**, teclado/Escape, reflow a 320 px, textos en catalán, castellano e inglés y ausencia de errores CSP/JS.
- E2E de API y navegador del reinicio de base de datos: botón y diálogo solo para docente, alumno 403, GET 405, POST sin CSRF 403, confirmación booleana estricta 422, creación real de la copia SQL con el contenido previo (tickets y mensajes marcadores), restauración del esquema y seed demo (4 tickets, sin marcadores), rotación del token CSRF, copia ilegible por web (403), aborto sin cambios cuando falla la creación de la copia, foco inicial/trampa/`Esc`/retorno de foco, `inert` del fondo, casilla obligatoria, aviso de éxito con nombre del archivo, traducciones en catalán, castellano e inglés y reflow del diálogo a 320 px sin errores JS/CSP.
- Comprobación de cabeceras HTTP y ausencia de errores CSP/JS en el recorrido.

## 3. Limitaciones conocidas y recomendaciones

- **Sin auditoría externa**: las pruebas son automatizadas y de desarrollo; antes de un uso real con datos de menores o producción se recomienda revisión de seguridad y accesibilidad independiente.
- **Rate limit en ficheros temporales**: el límite por IP+email usa `sys_get_temp_dir()`; en un entorno con varios servidores de aplicaciones no se comparte. En hosting único es suficiente.
- **Sin MFA, recuperación de contraseña ni auto-registro**: las cuentas se gestionan por el docente/administrador de la base de datos. Si se añade auto-registro, habrá que incorporar verificación de correo y política de contraseñas.
- **Seed de desarrollo**: las cuentas demo tienen contraseñas públicas; no deben existir en producción. El botón de reinicio docente elimina todas las tablas/vistas de la base de datos configurada y después aplica el esquema (y seed si está configurado): en producción debe restringirse su uso a personal autorizado y mantenerse copias fuera del servidor; el propio botón crea una copia previa, pero no sustituye a las copias de seguridad del hosting.
- **Videollamada P2P**: la portada la describe como parte del concepto, pero el panel actual no implementa WebRTC ni compartición de vídeo; no hay superficie de riesgo asociada en el código desplegado.
- **Contenido de la portada**: se conserva el diseño editorial original; algunos rótulos decorativos usan tipografía monoespaciada pequeña. Aunque el contraste cumple AA, conviene revisar la legibilidad en pantallas muy modestas si se amplía el diseño.
- **Dependencia de `.htaccess` en Apache**: si el hosting no permite `AllowOverride`, hay que trasladar las reglas de bloqueo a la configuración del servidor (ver `DESPLIEGUE.md`).
