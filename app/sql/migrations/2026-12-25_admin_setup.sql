-- Simulador de Equipo Fullstack - migración para instalaciones existentes
-- Añade el flag de superadministrador y la versión de sesión por usuario.
--
-- Ejecutar UNA sola vez en bases de datos creadas antes de la incorporación
-- del asistente web (setup.php) y del panel de administración.
-- Si las columnas ya existen, MariaDB/MySQL devolverá un aviso de columna
-- duplicada y no hay que hacer nada más.
--
-- Después, marca tu cuenta docente de confianza como superadministradora:
--   UPDATE users SET is_superadmin = 1 WHERE email = 'tu-correo@dominio.com';

ALTER TABLE users
    ADD COLUMN is_superadmin TINYINT(1) NOT NULL DEFAULT 0 AFTER sprint_role,
    ADD COLUMN session_version INT UNSIGNED NOT NULL DEFAULT 1 AFTER daily_step;
