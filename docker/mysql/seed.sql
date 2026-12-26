-- Datos de ejemplo SOLO para desarrollo local (Docker) o para una demo controlada.
-- No cargar este archivo en producción.
--
-- Cuentas:
--   admin@alumno.com        -> admin123      (docente, modo libre)
--   juan.perez@alumno.com   -> juan123       (frontend, modo guiado)
--   juan.dev@empresa.com    -> devJuanPass   (frontend, modo guiado)
--
-- Requiere app/sql/schema.sql importado antes. El archivo es idempotente:
-- puede ejecutarse varias veces sin duplicar cuentas, sprint, tickets ni mensajes.

INSERT IGNORE INTO users
    (name, email, password_hash, sprint_role, is_superadmin, learning_mode, mode_locked_by_teacher, daily_step)
VALUES
    ('Admin Docente', 'admin@alumno.com', '$2y$10$mWYvPWrclY5VveMPXOPxaOUaY6wJDj0OLNkACDRwiDD6OJr5UHKki', 'teacher', 1, 'free', 0, 'daily'),
    ('Juan Pérez', 'juan.perez@alumno.com', '$2y$10$mhw82/v02gT7oxzG/n8dNetTZEtuC8mJTbVm.put2qvi9vDcAIIw2', 'frontend', 0, 'guided', 0, 'daily'),
    ('DevJuan', 'juan.dev@empresa.com', '$2y$10$lXxffWW5ctOHHlHpIEmAD.eq3RwRqUEz/piRDEeWE2Z2pwh2.tUkO', 'frontend', 0, 'guided', 0, 'daily');

SET @admin_id := (SELECT id FROM users WHERE email = 'admin@alumno.com' ORDER BY id LIMIT 1);
SET @juan_id := (SELECT id FROM users WHERE email = 'juan.perez@alumno.com' ORDER BY id LIMIT 1);
SET @dev_id := (SELECT id FROM users WHERE email = 'juan.dev@empresa.com' ORDER BY id LIMIT 1);

-- Sprint activo (vigente hoy, para que el panel muestre el día de jornada).
INSERT INTO sprints (name, goal, starts_on, ends_on, status)
SELECT
    'Sprint 03 · Equipo 2.º DAW',
    'Completar el flujo de inscripción y estabilizar el acceso del aula.',
    DATE_SUB(CURDATE(), INTERVAL 2 DAY),
    DATE_ADD(CURDATE(), INTERVAL 11 DAY),
    'active'
WHERE NOT EXISTS (
    SELECT 1 FROM sprints WHERE name = 'Sprint 03 · Equipo 2.º DAW'
);

SET @sprint_id := (
    SELECT id FROM sprints
    WHERE name = 'Sprint 03 · Equipo 2.º DAW'
    ORDER BY id DESC LIMIT 1
);

-- Tickets de ejemplo (los códigos coinciden con los de la portada).
INSERT IGNORE INTO tickets
    (code, sprint_id, title, acceptance_criteria, status, story_points, assignee_id)
VALUES
    ('T-204', @sprint_id, 'Validar formulario de inscripción',
     'El formulario debe validar campos obligatorios en cliente y servidor, mostrar errores accesibles y conservar los datos válidos.',
     'in_progress', 3.0, @juan_id),
    ('T-198', @sprint_id, 'Sesión caducada en login',
     'Al caducar la sesión, la API responde 401 y la interfaz redirige al acceso con un aviso comprensible.',
     'todo', 2.0, @dev_id),
    ('T-201', @sprint_id, 'Documentar sincronización diferida',
     'La decisión debe quedar registrada como ADR con contexto, opciones, decisión y consecuencias.',
     'backlog', 2.0, NULL),
    ('T-205', @sprint_id, 'Revisar contraste de la portada',
     'Todo texto informativo debe cumplir WCAG 2.2 AA sobre el fondo papel y mantener foco visible.',
     'in_review', 1.0, @juan_id);

-- Mensajes de ejemplo en el chat del equipo.
INSERT INTO messages (channel, user_id, body)
SELECT 'general', @admin_id, 'Bienvenidos al sprint. Recordad registrar el standup antes de mover tickets en modo guiado.'
WHERE @admin_id IS NOT NULL
  AND NOT EXISTS (
      SELECT 1 FROM messages
      WHERE channel = 'general'
        AND user_id = @admin_id
        AND body = 'Bienvenidos al sprint. Recordad registrar el standup antes de mover tickets en modo guiado.'
  );

INSERT INTO messages (channel, user_id, body)
SELECT 'frontend', @juan_id, 'Estoy con la validación del formulario de inscripción en T-204; mañana abro la Pull Request.'
WHERE @juan_id IS NOT NULL
  AND NOT EXISTS (
      SELECT 1 FROM messages
      WHERE channel = 'frontend'
        AND user_id = @juan_id
        AND body = 'Estoy con la validación del formulario de inscripción en T-204; mañana abro la Pull Request.'
  );

INSERT INTO messages (channel, user_id, body)
SELECT 'qa', @dev_id, 'Cuando esté la PR de T-204 preparo las pruebas de accesibilidad y teclado.'
WHERE @dev_id IS NOT NULL
  AND NOT EXISTS (
      SELECT 1 FROM messages
      WHERE channel = 'qa'
        AND user_id = @dev_id
        AND body = 'Cuando esté la PR de T-204 preparo las pruebas de accesibilidad y teclado.'
  );
