# Manual de uso del Simulador de Equipo Fullstack

Guía pensada para personas que no programan: alumnado, profesorado y personas visitantes o responsables del centro que quieran entender qué es esta herramienta, para qué sirve y cómo se usa.

> **¿Prefieres empezar por algo visual?** En [`manuales/index.html`](manuales/index.html) tienes tres guías gráficas (alumnado, docente y administración) y un póster de la jornada, también en PDF listo para imprimir.

## 1. ¿Qué problema resuelve?

Cuando se aprende a desarrollar software en equipo, no basta con escribir código. También hay que aprender a organizarse: contar qué se hizo ayer, acordar qué se hará hoy, repartir tareas, avisar de bloqueos, trabajar en una rama propia, guardar cambios, revisar el trabajo de otras personas y cerrar la jornada.

En un aula esto suele ser difícil de coordinar:

- Unas personas trabajan más rápido y otras se quedan esperando.
- Las tareas se pierden entre mensajes, apuntes y archivos sueltos.
- Cuesta ver quién está bloqueado o qué ha terminado cada grupo.
- El profesorado necesita seguir el progreso sin interrumpir constantemente.
- Quien empieza no siempre entiende el orden del flujo Agile/Scrum ni el significado de conceptos como sprint, tablero, commit o Pull Request.

El **Simulador de Equipo Fullstack** convierte el aula en un pequeño equipo de desarrollo. Todo ocurre en una web sencilla, sin instalar programas en los ordenadores del alumnado, y el profesorado puede seguir el trabajo desde cualquier navegador.

## 2. ¿Para qué sirve?

Sirve para **practicar el día a día de un equipo de desarrollo** dentro de un entorno seguro y guiado. En una misma sesión se pueden vivir las situaciones típicas de un proyecto real:

- Abrir el día con una reunión breve de coordinación.
- Organizar tareas en un tablero visible para todo el equipo.
- Asumir un rol de desarrollo, producto, calidad o coordinación.
- Crear una rama de trabajo y guardar un commit en local.
- Abrir una Pull Request para pedir revisión.
- Comunicarse por canales de equipo.
- Cerrar la jornada cuando el trabajo está ordenado.

La herramienta no sustituye a un equipo real de programación ni enseña a programar por sí sola: es un **laboratorio de práctica** para entender el método de trabajo, coordinarse y equivocarse sin consecuencias.

## 3. ¿Cómo ayuda a cada tipo de usuario?

### 3.1. Alumnado

El alumnado es el usuario principal. La herramienta le ayuda a:

- Saber en cada momento **qué paso toca** si trabaja en modo guiado.
- Practicar con el **modo Práctica**: 200 casos de ejemplo variados, explicados paso a paso y con corrección inmediata si algo no coincide.
- Seguir la **guía paso a paso** del panel, que explica cada sección con lenguaje llano y analogías cotidianas.
- Ver sus tareas y las del resto del equipo en un tablero común.
- Practicar con roles reales: producto, liderazgo técnico, frontend, backend y calidad (QA).
- Aprender a escribir un standup claro: qué hice ayer, qué haré hoy y qué me bloquea.
- Registrar ramas y commits en local, sincronizarlos cuando corresponde y abrir Pull Requests.
- Comunicarse con el equipo sin salir de la herramienta.
- Comprobar su propio progreso y el de la clase.

No necesita conocimientos técnicos previos para entrar: solo un correo y una contraseña facilitados por el centro o el profesorado.

### 3.2. Docente

El profesorado usa la herramienta para acompañar y supervisar la práctica. Le ayuda a:

- Ver de un vistazo el estado del sprint, los tickets, los commits y las Pull Requests.
- Recorrer una **guía para docentes** que explica cada pantalla y cómo acompañar al grupo.
- Practicar con el **modo Práctica**, incluidos los casos de acompañamiento al alumnado y de cambio de modo.
- Decidir qué alumnado trabaja en **modo guiado** (paso a paso) y quién puede usar el **modo libre**.
- Bloquear el cambio de modo cuando quiere que el grupo mantenga un mismo ritmo.
- Reasignar tickets y corregir el estado del tablero.
- **Reiniciar la base de datos** desde la cabecera, con confirmación explícita y copia de seguridad previa, para dejar el aula en el estado inicial entre grupos o al empezar un taller.
- Revisar el standup del día y los mensajes de los canales del equipo.
- Cambiar el estado de una Pull Request o acompañar su revisión.
- Abrir una **videollamada** con el equipo desde la propia herramienta, si el centro lo permite.
- Cerrar la jornada y detectar quién necesita ayuda.

El panel del docente muestra las mismas secciones que el alumnado, con permisos adicionales para gestionar el modo de aprendizaje y supervisar el trabajo de todo el equipo.

Además, el profesorado con el rol de **superadministrador** (una cuenta docente de confianza designada al instalar el simulador o por otra persona superadministradora) dispone de la pestaña **Administración** para aprobar o rechazar solicitudes de alta, crear y editar cuentas, restablecer contraseñas, generar enlaces manuales de recuperación, gestionar copias de seguridad y crear o activar sprints, todo desde la web y sin tocar SQL. Su cuenta debe tener activada la **autenticación en dos pasos (MFA)** para entrar en Administración.

### 3.3. Personas visitantes, familias o responsables del centro

Quien visita la web por primera vez, sin cuenta, puede entender el proyecto en pocos minutos:

- La **portada** explica qué es el simulador, qué tecnología usa y cómo se organiza una sesión tipo.
- Hay botones claros para entrar como alumno o como docente.
- La demostración de la portada muestra, sin necesidad de iniciar sesión, cómo funciona el modo guiado, el modo libre y la cola de sincronización de commits.
- El selector de idioma permite leer la portada, el acceso y el panel en catalán, castellano o inglés.

Los responsables del centro o las familias pueden así valorar el enfoque didáctico sin crear cuentas ni instalar nada. Si necesitan administrar la instalación, la guía técnica está en `DESPLIEGUE.md` y las medidas de protección en `SEGURIDAD_Y_ACCESIBILIDAD.md`.

## 4. Un recorrido guiado paso a paso

### 4.1. Entrar

1. Abre en el navegador la dirección que te haya facilitado el centro. Por ejemplo, en una instalación local o de prueba: `http://localhost:8080/simuladordiaadiatrabajodeveloper/`.
2. En la portada, elige **Entrar como alumno** o **Entrar como docente**.
3. Escribe tu correo y tu contraseña. La cuenta puede crearla la persona superadministradora o solicitarla tú mismo desde el enlace **Crear una cuenta** (el alta queda pendiente hasta que la apruebe el profesorado). En una instalación local de demostración, la pantalla de acceso muestra además unas cuentas de ejemplo que no aparecen en producción.
4. Si tu cuenta tiene activada la **autenticación en dos pasos**, aparecerá un segundo campo para escribir el código de 6 dígitos de tu app de autenticación o uno de tus códigos de recuperación.
5. Si quieres cambiar el idioma, usa el selector **CA · ES · EN** situado en la cabecera. El idioma elegido se recuerda en el navegador.
6. Pulsa **Iniciar sesión**.

Si los datos no son correctos, la página muestra un aviso claro sin indicar qué campo ha fallado. Tras varios intentos fallidos, el acceso se bloquea temporalmente por seguridad.

**¿Olvidaste la contraseña?** Pulsa **He olvidado mi contraseña** en la pantalla de acceso e indica tu correo. Si el centro tiene configurado el envío de correo, recibirás un enlace para elegir una contraseña nueva; el enlace caduca (1 hora por defecto) y solo puede usarse una vez. Si no configuras correo o no te llega, pide al profesorado o a la persona superadministradora que te genere un enlace de recuperación desde **Administración**. Por seguridad, la página siempre responde lo mismo, exista o no ese correo.

**¿Quieres solicitar una cuenta?** En la pantalla de acceso pulsa **Crear una cuenta** y rellena nombre, correo y contraseña (dos veces, mínimo 10 caracteres). Verás un mensaje de que la solicitud se ha enviado; no tendrás acceso hasta que el superadministrador la apruebe.

### 4.2. La guía paso a paso (asistente)

La primera vez que entras al panel se abre sola una tarjeta de ayuda en la esquina inferior derecha. Es una **guía conversacional** pensada para personas que nunca han programado: explica cada sección con lenguaje llano y una analogía de la vida cotidiana, y resalta en pantalla el elemento del que habla.

- Hay una guía distinta para el **alumnado** y para el **profesorado**; se elige automáticamente según tu rol.
- La tarjeta indica **Paso X de 9** y ofrece **Anterior**, **Siguiente** y **Cerrar** (botón × o tecla `Esc`). Al avanzar, la aplicación cambia sola a la vista correspondiente y marca el control con un contorno verde.
- La guía **no bloquea** el trabajo: es una tarjeta flotante, no una ventana modal, y puedes seguir usando el panel con el teclado o el ratón.
- El botón **Guía** de la cabecera la vuelve a abrir siempre que quieras, empezando por el primer paso.
- Cuando ya te sepas la rutina, pulsa **No mostrarla más al entrar**: la preferencia se guarda en tu cuenta y la guía no volverá a abrirse automáticamente. Puedes seguir abriéndola a mano con el botón **Guía**.
- Si has desactivado el autoarranque, junto al botón **Guía** aparece un botón visible **Reactivar guía** para volver a activarlo con un solo clic. Desde la propia tarjeta también puedes pulsar **Volver a mostrarla al entrar**.
- Al terminar los 9 pasos, la guía te ofrece practicar con un caso de ejemplo real (**Registrar el standup**). Puedes aceptarlo y abrir el modo Práctica en ese mismo caso, o rechazarlo por ahora.
- La preferencia se guarda en tu cuenta, así que se mantiene aunque cambies de navegador o de idioma.
- La guía está traducida al catalán, el castellano y el inglés, como el resto de la interfaz, y respeta las preferencias de movimiento reducido, alto contraste y pantallas estrechas.

### 4.3. Conocer el panel

Al entrar verás una cabecera con el nombre del proyecto, tu nombre, tu rol, el selector de idioma, el botón **Guía**, el botón **Práctica** y el botón para cerrar sesión. Debajo hay una barra de navegación con ocho secciones:

1. **Resumen**: tu perfil, el sprint activo, el estado del equipo y el siguiente paso recomendado.
2. **Tablero**: las tareas organizadas por estado (Backlog, Por hacer, En curso, En revisión, Bloqueado y Hecho).
3. **Standup diario**: el formulario para contar qué hiciste ayer, qué harás hoy y si algo te bloquea.
4. **Commits y PRs**: donde se registra una rama, se guarda un commit local y se abre una Pull Request.
5. **Chat del equipo**: mensajes organizados por canal (General, Frontend, Backend, QA y Random).
6. **Equipo y modo**: quién está en el equipo, qué rol tiene, cómo se trabaja (modo guiado o libre) y la **autenticación en dos pasos** de tu cuenta.
7. **Videollamada**: la sala de vídeo y audio del equipo (apartado 4.12).
8. **Cierre de jornada**: la lista de comprobación final antes de cerrar el día.

Las cuentas con rol de superadministrador ven además una novena sección, **Administración**, explicada en el apartado 4.11.

### 4.4. Modo guiado: la ruta recomendada

El **modo guiado** es el más adecuado para quien empieza. La aplicación propone siempre el siguiente paso y no permite saltarse los anteriores. La ruta es:

1. **Standup diario**: escribe qué hiciste ayer, qué harás hoy y, si procede, qué te bloquea. Si un ticket te bloquea, selecciónalo.
2. **Elegir un ticket**: ve al tablero, elige un ticket libre o asignado a ti y muévelo a **En curso**.
3. **Crear rama y guardar commit**: en **Commits y PRs**, registra una rama que siga el patrón indicado, por ejemplo `feat/T-204-descripcion`, y guarda un commit local.
4. **Abrir Pull Request**: elige el ticket, la rama de origen y la rama destino, explica brevemente los cambios y abre la Pull Request.
5. **Cerrar jornada**: cuando la lista de comprobación esté completa, pulsa **Cerrar jornada**.

En todo momento el **Resumen** indica en qué paso estás y cuál es el siguiente. Si intentas adelantar un paso, la aplicación te lo explica con un mensaje.

### 4.5. Modo libre

El **modo libre** está pensado para quien ya conoce el flujo o necesita trabajar sin un orden fijo. Permite usar cualquier sección en el orden que se prefiera. El cierre de jornada sigue disponible, pero no exige completar antes toda la ruta guiada.

El profesorado puede cambiar el modo de cada estudiante o bloquear el cambio. Si tu modo está bloqueado, verás un aviso y los botones de cambio permanecerán desactivados.

### 4.6. El tablero y los tickets

Cada ticket muestra un código (por ejemplo `T-204`), un título, los puntos de historia, la persona responsable, la rama asociada si existe y los criterios de aceptación.

- Puedes mover un ticket entre estados y cambiar su responsable.
- Si un ticket está asignado a otra persona, solo esa persona o el docente pueden modificarlo.
- El botón **Nuevo ticket** permite crear una tarea nueva con título, puntos, estado inicial, responsable y criterios de aceptación.

### 4.7. Commits y Pull Requests

- Un **commit local** es un guardado de tu trabajo en tu rama. Queda registrado en la aplicación y puedes sincronizarlo cuando quieras.
- La **sincronización** simula el envío a GitHub: primero queda pendiente en la cola y después pasa a sincronizado con un identificador.
- Una **Pull Request** es una petición de revisión: se abre desde tu rama hacia la rama principal y puede cambiar de estado (Abierta, Cambios solicitados, Aprobada o Integrada).

En el aula, estas acciones representan el flujo real sin necesidad de configurar cuentas externas ni repositorios reales.

### 4.8. Chat y cierre

El chat sirve para coordinarse por canales. Se muestran los mensajes más recientes de cada canal.

La lista de comprobación del cierre repasa si has registrado el standup, si tienes un ticket en curso o terminado, si has guardado un commit y si has abierto una Pull Request. En modo guiado también comprueba que hayas llegado al último paso.

### 4.9. Modo Práctica: 200 casos para entrenar

El botón **Práctica** de la cabecera abre una tarjeta de entrenamiento con **200 casos de ejemplo** sobre el trabajo diario de un programador (crear un ticket, mover su estado, asignarlo, registrar el standup, guardar un commit, sincronizarlo, abrir o actualizar una Pull Request, enviar un mensaje, cambiar de modo, acompañar a un miembro o cerrar la jornada). La lista de casos es fija y variada; no necesitas preparar datos.

Cada caso funciona así:

- La tarjeta indica la **pantalla** en la que estás, **qué tienes que hacer** y los **datos exactos** que debes introducir en el formulario o control correspondiente. También cambia sola a la vista adecuada y resalta el elemento con el que vas a trabajar.
- Si un dato no coincide o usas un formulario que no toca, la aplicación **no envía nada**: te muestra el error, marca el campo y te dice exactamente qué corregir. Cuando lo corriges, la acción se aplica de verdad en el simulador.
- Cuando un caso ya estaba registrado en la aplicación (por ejemplo, un standup o un ticket que ya existe con esos mismos datos), se marca como **superado** sin repetir la acción ni duplicar información.
- Puedes avanzar con **Siguiente caso**, saltar a **Otro caso** o pulsar **Empezar de nuevo** para vaciar tu progreso. El contador superior muestra cuántos casos llevas superados.
- El progreso se guarda en tu navegador, separado por cuenta, así que puedes cerrar y volver más tarde en el mismo equipo sin perderlo.
- El botón **Cerrar** (o la tecla `Esc`) cierra la práctica y devuelve el foco a la cabecera.

El alumnado en modo guiado recibe casos compatibles con el momento de la ruta en el que se encuentra, y los casos de cambio de modo se ocultan si el profesorado ha bloqueado esa opción. El profesorado dispone además de casos para cambiar el modo de un miembro del equipo.

### 4.10. Reiniciar la base de datos (solo docente)

En la cabecera del panel, el profesorado puede ver el botón **Reiniciar la base de datos**. Es una acción reservada al rol docente: el alumnado no ve el botón y, aunque intentara llamar a la API, el servidor lo rechaza. En instalaciones de producción el botón está **desactivado por defecto**: solo aparece si la persona responsable técnica lo ha habilitado expresamente en la configuración (con un estado inicial propio o conservando las cuentas y el sprint actuales). En la demostración local sí aparece.

Al pulsarlo se abre un diálogo que explica lo que va a ocurrir y pide una confirmación explícita:

- Se crea **primero una copia de seguridad SQL completa** en el servidor, en la carpeta protegida `app/storage/backups/`. La web no permite descargar ni listar esas copias (responden `403`).
- Si la copia de seguridad falla, **no se toca nada**: la base de datos queda exactamente como estaba y se muestra el error.
- Solo si la copia se crea correctamente se borran los datos de la aplicación y se recarga el estado inicial configurado. Solo se borran las tablas del simulador: si la base de datos se comparte con otras aplicaciones, esas tablas ajenas no se tocan.
- En la demostración local se recargan el esquema y los datos de ejemplo. En producción, según cómo lo haya configurado la persona responsable técnica, se puede recargar un archivo inicial propio o **conservar las cuentas de usuario y el sprint** y borrar solo el resto (tickets, standups, commits, PR, mensajes, etc.).
- Las sesiones abiertas del resto de usuarios se cierran: el alumnado (y cualquier otra persona conectada) tendrá que volver a iniciar sesión. Tú conservas tu sesión si tu cuenta sigue existiendo en el estado restaurado; si no existe, también se cierra la tuya y tendrás que entrar con una cuenta válida.
- El resultado queda anotado en el registro del servidor para saber quién lo hizo y qué copia se creó.

Hay que marcar la casilla de confirmación para habilitar el botón de reinicio. La lista de avisos indica dónde se guardará la copia, que se perderán los datos actuales y que el resto de usuarios tendrá que volver a iniciar sesión. Se puede cerrar sin hacer nada con **Cancelar**, con la `X` o con la tecla `Esc`. Al terminar correctamente se muestra el nombre del archivo de copia para poder localizarlo si hace falta restaurar un estado anterior; restaurar una copia puede hacerse desde **Administración → Copias de seguridad** (si eres superadministrador y la copia es accesible para la web) o importarla con herramientas de administración de la base de datos (por ejemplo, phpMyAdmin).

En un aula, una rutina recomendable es reiniciar entre grupos y guardar las copias fuera de la carpeta pública o descargarlas por un canal administrativo seguro, ya que pueden contener correos y datos del alumnado.

### 4.11. Administración de cuentas y sprints (solo superadministrador)

Si tu cuenta tiene el rol de **superadministrador** (siempre una cuenta docente de confianza), en la barra de navegación del panel aparece una pestaña más, **Administración**. El resto de cuentas —incluido el profesorado normal y el alumnado— no ven esa pestaña y el servidor rechaza cualquier intento de usar sus funciones.

Desde **Administración** se gestiona el aula completa sin tocar la base de datos:

- **Crear una cuenta**: nombre, correo, contraseña (con confirmación), rol del equipo (Docente, Producto, Liderazgo técnico, Frontend, Backend o QA), modo inicial (guiado o libre) y, si procede, marcar la cuenta como superadministradora. Solo una cuenta con rol Docente puede ser superadministradora. La contraseña debe tener al menos 10 caracteres.
- **Editar una cuenta**: cambiar nombre, rol, modo guiado/libre o el permiso de superadministrador. Si se deja la contraseña en blanco, no se toca. Si se escribe una contraseña nueva, esa cuenta se actualiza y se cierran todas sus sesiones abiertas; tendrá que entrar con la contraseña nueva.
- **Eliminar una cuenta**: el botón pide una confirmación en dos pasos (primer clic para confirmar y un segundo clic antes de 6 segundos). Al eliminar una cuenta se borran también sus datos asociados según el esquema (standups, mensajes, commits propios, etc.), así que conviene usarlo solo cuando la cuenta no deba conservar historia.
- **Crear un sprint**: nombre, objetivo, fechas de inicio y fin coherentes (el fin no puede ser anterior al inicio) y estado inicial planificado, activo o cerrado. Si se marca como activo, el sprint activo anterior pasa a cerrado.
- **Activar un sprint existente**: solo puede haber un sprint activo a la vez; al activar uno, el anterior se cierra automáticamente. Los sprints cerrados se conservan como histórico.
- **Solicitudes de alta**: las personas que se registran desde la pantalla pública aparecen como solicitudes pendientes; puedes aprobarlas eligiendo rol y modo, o rechazarlas.
- **Enlace manual de recuperación**: si el correo no está configurado o alguien no recibe el mensaje, genera un enlace de un solo uso para otra cuenta y entrégaselo por un canal seguro; caduca en una hora por defecto y al usarlo se cierran las sesiones anteriores de esa persona.
- **Copias de seguridad**: lista las copias disponibles, permite borrar una copia con confirmación y **restaurarla** con doble confirmación. Antes de restaurar se guarda automáticamente una copia del estado actual; al terminar se cierran las sesiones del resto de usuarios.

Protecciones pensadas para evitar errores graves:

- Nadie puede quitarse a sí mismo el papel de superadministrador ni eliminar su propia cuenta desde el panel.
- No se puede dejar el sistema sin ningún superadministrador: si solo queda uno, no se puede degradar ni eliminar.
- Una cuenta de alumnado no puede ser superadministradora.
- El superadministrador debe tener activada la **autenticación en dos pasos** para entrar en **Administración**; si no, puede iniciar sesión pero solo ve el panel normal hasta activarla en **Equipo y modo**.
- Todas las acciones quedan anotadas en el registro del servidor (quién crea, edita, restablece contraseñas, aprueba solicitudes, restaura copias, elimina o activa sprints), sin guardar contraseñas.

Recomendaciones de uso: ten siempre al menos dos cuentas docentes superadministradoras de confianza y guarda bien sus contraseñas y códigos de recuperación. Si un docente olvida su contraseña, otro superadministrador puede restablecérsela desde **Administración** o generarle un enlace de recuperación (también puede usar **He olvidado mi contraseña** si el centro envía correo). Si la olvida el único superadministrador, habrá que recuperar el acceso con ayuda técnica sobre la base de datos.

### 4.12. Videollamada del equipo

La sección **Videollamada** permite hablar y verse por vídeo con los demás miembros conectados, sin instalar programas:

- Pulsa **Entrar en la llamada**. El navegador pedirá permiso para usar la cámara y el micrófono; si lo deniegas o el equipo no tiene dispositivos, verás un aviso claro y podrás seguir usando el resto del panel.
- Verás tu propia imagen, la lista de participantes conectados y los botones para **silenciar o activar el micrófono** y **detener o activar la cámara**. La función de silenciar solo silencia tu micrófono para los demás; la cámara detenida no envía imagen.
- La conexión es directa entre navegadores (P2P): la imagen y el sonido no pasan por servidor de grabación. Cuantos más participantes haya, más ancho de banda de subida consume cada equipo. No se graba nada.
- Al pulsar **Salir de la llamada** se liberan la cámara y el micrófono y desapareces de la lista de participantes. Si cierras el navegador o pierdes la conexión, también desapareces al cabo de unos segundos.
- Necesita una conexión segura (HTTPS); en una instalación local de prueba funciona en `http://localhost`. Si el aula está en una red muy restrictiva puede que la llamada no conecte: la persona responsable técnica puede añadir un servidor TURN en la configuración.

### 4.13. Autenticación en dos pasos (MFA) y códigos de recuperación

Cualquier persona puede reforzar su cuenta con un segundo factor:

1. Entra en **Equipo y modo**, sección **Autenticación en dos pasos**, y pulsa **Activar**.
2. La página muestra una clave y un enlace `otpauth://` para añadir la cuenta a una app de autenticación (por ejemplo, una app TOTP de tu teléfono o escritorio).
3. Escribe el código de 6 dígitos que genera la app y confirma.
4. La aplicación muestra **10 códigos de recuperación** de un solo uso. Anótalos o guárdalos en un lugar seguro: son la única forma de entrar si pierdes el dispositivo. No se volverán a mostrar.
5. Si quieres desactivar el MFA, introduce tu contraseña y un código actual de la app o uno de recuperación. El superadministrador no puede desactivar el MFA mientras siga teniendo ese rol.

En el acceso, tras escribir correo y contraseña, se pide el código de 6 dígitos o un código de recuperación. Un mismo código TOTP no puede usarse dos veces. Si pierdes los códigos de recuperación y el dispositivo, pide al superadministrador que restablezca tu acceso.

## 5. Roles del equipo

| Rol | En qué colabora |
|---|---|
| Docente | Acompaña, supervisa, ajusta modos y bloqueos, y revisa el conjunto del aula. |
| Docente superadministrador | Además de lo anterior, gestiona cuentas y sprints desde la pestaña **Administración** (crear, editar, restablecer contraseñas y eliminar). Solo debe existir en una persona de confianza. |
| Producto (Product Owner) | Ayuda a ordenar prioridades y aclarar qué aporta cada ticket. |
| Liderazgo técnico (Tech Lead) | Orienta decisiones técnicas y revisión del trabajo. |
| Frontend | Se ocupa de la parte visible e interactiva de la aplicación. |
| Backend | Se ocupa de los datos, la lógica y la comunicación con el servidor. |
| QA (calidad) | Comprueba que los cambios cumplen los criterios de aceptación. |

Los roles son orientativos y rotativos: lo importante es practicar la colaboración, no memorizar etiquetas.

## 6. Glosario para personas no programadoras

- **Sprint**: periodo breve de trabajo, normalmente una jornada o unas sesiones de clase, en el que el equipo intenta completar un conjunto de tareas.
- **Scrum**: forma de organizar el trabajo en equipo con reuniones breves, roles claros y un tablero visible.
- **Agile**: enfoque de trabajo que prioriza entregas pequeñas, comunicación y adaptación.
- **Standup diario**: reunión muy breve para compartir qué se hizo ayer, qué se hará hoy y qué bloquea el trabajo.
- **Ticket**: ficha de una tarea o necesidad. Tiene título, descripción, prioridad y responsable.
- **Tablero Kanban**: tabla donde cada columna representa un estado del trabajo.
- **Backlog**: lista de tareas pendientes que aún no se han empezado.
- **Criterios de aceptación**: condiciones que deben cumplirse para dar una tarea por terminada.
- **Repositorio**: carpeta compartida donde se guarda el código y su historia.
- **Rama (branch)**: copia de trabajo separada para hacer un cambio sin molestar al resto.
- **Commit**: guardado de un conjunto de cambios con un mensaje que explica qué se hizo.
- **Pull Request (PR)**: petición para que otras personas revisen e integren los cambios de una rama.
- **Modo guiado**: recorrido paso a paso que no permite adelantar tareas.
- **Modo libre**: recorrido abierto para trabajar en el orden que se prefiera.

## 7. Preguntas frecuentes

**¿Necesito instalar algo?**
No. Solo un navegador actualizado. El centro o quien administre la instalación se encarga de que la web esté disponible.

**¿Dónde consigo mi usuario y mi contraseña?**
Te las facilita el profesorado o la persona superadministradora, que crea las cuentas desde la pestaña **Administración** del panel, o bien las eliges tú al enviar una solicitud de alta desde **Crear una cuenta** (la cuenta no funciona hasta que el superadministrador la aprueba). En una instalación local de demostración existen cuentas de ejemplo que aparecen en la propia pantalla de acceso; no aparecen en producción y no deben usarse en un entorno real.

**¿Olvidé mi contraseña, qué hago?**
Usa **He olvidado mi contraseña** en la pantalla de acceso. Si el centro tiene configurado el envío de correo, recibirás un enlace de un solo uso para elegir una contraseña nueva; caduca en una hora por defecto y al cambiarla se cierran tus sesiones anteriores. Si no llega el correo, pide a tu docente o a la persona superadministradora que te genere un enlace manual desde **Administración** o te asigne una nueva.

**¿Puedo registrarme yo solo?**
Puedes **solicitar** una cuenta desde la pantalla de acceso, pero no tendrás acceso hasta que el profesorado o la persona superadministradora apruebe la solicitud. Así se evita que entren personas ajenas al aula.

**¿Qué es el código de 6 dígitos que me pide al entrar?**
Es la **autenticación en dos pasos (MFA)**, opcional para el alumnado y obligatoria para el superadministrador. Si la activaste, necesitas una app de autenticación o uno de los códigos de recuperación que se muestran al activarla. Puedes activarla o desactivarla desde **Equipo y modo**.

**¿La videollamada graba mi imagen o mi voz?**
No. La llamada es directa entre los navegadores de los participantes y no pasa por ningún servidor de grabación. Solo se comparte audio y vídeo mientras estás dentro de la llamada; al salir se apagan la cámara y el micrófono. Necesitas dar permiso al navegador y que la web esté en HTTPS (o `localhost`).

**¿Cómo se instala el simulador por primera vez?**
La persona responsable técnica lo instala una sola vez desde un asistente web protegido con un token secreto. Ese asistente crea las tablas, la primera cuenta docente superadministradora y el sprint inicial, y después se bloquea solo. El resto de cuentas se crean desde la pestaña **Administración** o mediante las herramientas de administración de la base de datos. Los detalles técnicos están en `DESPLIEGUE.md`.

**¿Puedo cambiar el idioma?**
Sí. En la portada, en el acceso y en el panel hay un selector con catalán, castellano e inglés. El catalán es el idioma por defecto. La elección se guarda en el navegador.

**¿Por qué no puedo cambiar de modo?**
Porque el docente ha bloqueado el cambio para tu cuenta o porque tu aprendizaje está configurado en modo guiado. En el panel verás el aviso correspondiente.

**¿Por qué no me deja mover un ticket?**
En modo guiado primero debes completar el standup del día. Además, un ticket asignado a otra persona solo puede modificarlo esa persona o el docente.

**¿Qué ocurre si cierro el día antes de tiempo?**
En modo guiado la aplicación te indica qué pasos faltan. En modo libre puedes cerrar la jornada cuando quieras.

**¿Se guardan mis datos si cierro el navegador?**
La sesión se protege con una cookie segura y caduca tras un tiempo de inactividad. En el aula, la información del sprint y de las tareas queda guardada en la base de datos del centro. La pequeña demostración de la portada (la cola de commits) y el progreso del modo Práctica se guardan solo en el navegador; este último por cuenta, para que no se mezcle entre alumnado y profesorado.

**¿Es accesible?**
La interfaz se ha diseñado para funcionar con teclado, lectores de pantalla, tamaños de pantalla pequeños y preferencias de movimiento reducido, siguiendo criterios WCAG 2.2 AA. Si encuentras una barrera, avisa a la persona responsable del centro.

**¿Puedo usar el simulador desde el móvil o la tableta?**
Sí. El diseño se adapta a pantallas estrechas, aunque para escribir textos largos suele ser más cómodo un ordenador.

**¿Cómo quito la guía que se abre sola al entrar?**
Abre la guía con el botón **Guía**, pulsa **No mostrarla más al entrar** y ciérrala. No volverá a abrirse automáticamente, pero puedes reabrirla cuando quieras con el botón **Guía**. Para que vuelva a abrirse sola, pulsa el botón **Reactivar guía** que aparece en la cabecera cuando el autoarranque está desactivado, o **Volver a mostrarla al entrar** dentro de la propia guía.

**¿Qué pasa si un caso de Práctica ya estaba hecho?**
Se marca como superado automáticamente y no se vuelve a enviar, de modo que no se duplican tickets, mensajes ni cambios. Puedes pasar al **Siguiente caso** o pulsar **Otro caso** si prefieres cambiar.

**¿La guía es la misma para alumnado y profesorado?**
No. El alumnado recibe una guía centrada en su recorrido diario (Resumen, Tablero, Standup, Commits, Chat, Equipo y Cierre) y el profesorado otra centrada en el seguimiento de la clase y la gestión de modos. Se elige automáticamente según el rol de la cuenta.

**¿Quién puede reiniciar la base de datos y qué pasa con mis datos?**
Solo el profesorado, siempre que la instalación tenga el reinicio habilitado (en producción suele estar desactivado por defecto por seguridad). Al reiniciar se guarda antes una copia SQL de seguridad en el servidor y después se borran los datos de la aplicación del simulador (los tickets, mensajes, commits, PR y cambios de modo); las tablas de otras aplicaciones que compartan la base de datos no se tocan. Según la configuración, se recargan los datos iniciales o se conservan las cuentas y el sprint actuales. Si la copia falla, el reinicio se cancela. Las sesiones abiertas del alumnado y del resto de usuarios se cierran y tendrán que volver a iniciar sesión; si tu cuenta no vuelve a existir en el estado inicial, la sesión del docente también se cierra. Si sois alumnado y necesitáis recuperar algo, pedídselo al profesorado, que puede consultar la copia si la conserva.

## 8. Seguridad y buen uso

- No compartas tu contraseña ni la escribas delante de otras personas.
- La cuenta de **superadministrador** tiene privilegios para crear, modificar y eliminar cuentas, aprobar solicitudes, restaurar copias y gestionar sprints: úsala solo la persona responsable de confianza, con una contraseña larga y única, y no la uses para el trabajo diario del aula si existe otra cuenta docente.
- Activa la **autenticación en dos pasos** si tu cuenta es superadministradora (es obligatoria para entrar en Administración) y guarda los códigos de recuperación en lugar seguro. Si eres superadministrador, mantén al menos dos cuentas docentes superadministradoras de confianza.
- Los enlaces de recuperación de contraseña son de un solo uso y caducan: no los reenvíes por canales públicos.
- Si restauras una copia de seguridad, ten en cuenta que se pierden los cambios posteriores a esa copia: por eso la restauración pide una doble confirmación y guarda antes una copia del estado actual.
- Cierra sesión al terminar, especialmente en ordenadores compartidos.
- Los mensajes del chat y los textos de los tickets los ve el equipo y el profesorado: evita incluir datos personales innecesarios.
- Las cuentas de demostración son solo para pruebas locales. En un entorno real deben utilizarse cuentas propias con contraseñas robustas; en producción la pantalla de acceso oculta la tabla de cuentas demo.
- Si eres docente, antes de **Reiniciar la base de datos** asegúrate de que no hay trabajo del grupo pendiente de guardar: la copia de seguridad previa permite recuperarlo si la conservas (puedes restaurarla desde **Administración** si eres superadministrador o importarla con herramientas de administración), pero el reinicio borra los datos de la aplicación del simulador y cierra las sesiones del alumnado.
- Las copias de seguridad de la base de datos contienen datos personales del alumnado: no las compartas ni las dejes en equipos públicos. El centro puede programarlas automáticamente y decidir cuántas conserva.

## 9. Créditos y licencia

El proyecto se distribuye como software libre para talleres de desarrollo web. Consulta el archivo `LICENSE` incluido en el proyecto para conocer las condiciones de uso, copia y modificación. La documentación técnica de instalación, seguridad y accesibilidad está en `DESPLIEGUE.md`, `SEGURIDAD_Y_ACCESIBILIDAD.md` y `README.md`.
