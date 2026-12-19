-- app/src/schema.sql
-- Simulador de Equipo Fullstack v1 - Schema MySQL/MariaDB 8.0+ (cdmon)

CREATE DATABASE IF NOT EXISTS `simudor` 
CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
ENGINE=InnoDB,
DEFAULT CHARSET=utf8mb4;

USE `simudor`;

-- ============================================================================
-- TABLA USERS - Usuarios del simulador (profe/asum con rol Agile/DevOps)
-- ============================================================================

CREATE TABLE IF NOT EXISTS `users` (
    `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    `name` VARCHAR(100) NOT NULL COMMENT 'Nombre real del usuario',
    `email` VARCHAR(160) NOT NULL UNIQUE COMMENT 'Email único de usuario',
    `password_hash` VARCHAR(255) NOT NULL COMMENT 'Hash BCrypt (php_password_hash)',
    `sprint_role` ENUM('teacher', 'product_owner', 'tech_lead', 'frontend', 'backend', 'qa') NOT NULL DEFAULT 'frontend' 
        COMMENT 'Rol Agile/Scrum en sprint: teacher/prod-owner/tl/front/back/qa',

    `learning_mode` ENUM('guided', 'free') NOT NULL DEFAULT 'guided' COMMENT 'Modo guiado o libre del usuario',
    
    `mode_locked_by_teacher` TINYINT(1) NOT NULL DEFAULT 0 COMMENT 'Prohibir cambio de modo si profesor desbloquea restriction',

    `daily_step` ENUM('daily', 'pick_ticket', 'create_branch', 'open_pr', 'review_pr', 'merge_pr', 'completed') 
        NOT NULL DEFAULT 'daily' COMMENT 'Progreso actual del alumno (modo guiado)',

    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENTTimestamp(3),
    
    INDEX idx_sprint_role (`sprint_role`),
    INDEX idx_learning_mode (`learning_mode`),
    INDEX idx_locked_by_teacher (`mode_locked_by_teacher`)
);

-- ============================================================================
-- TABLA TICKETS - Tickets de tareas pendientes para fullstack sprint
-- ============================================================================

CREATE TABLE IF NOT EXISTS `tickets` (
    `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    `code` VARCHAR(10) NOT NULL UNIQUE COMMENT 'Código ticket (ej. T-123456)',
    `title` VARCHAR(255) NOT NULL COMMENT 'Título de tarea',
    `description` TEXT COMMENT 'Descripción detallada de tarea',
    
    `assignee_id` INT UNSIGNED NULL COMMENT 'El usuario asignado (null="todo equipo")',

    INDEX idx_assignee (`assignee_id`),
    INDEX idx_code (`code`)
);

-- ============================================================================
-- DATOS DE EJEMPLO - Inicializar usuarios por defecto
-- ============================================================================

-- DevJuan - rol frontend, modo guiado (protegido inicialmente)
INSERT INTO `users` (name, email, password_hash, sprint_role, learning_mode, mode_locked_by_teacher, daily_step) 
VALUES ('DevJuan', 'juan.dev@empresa.com', '$6$rounds=5000$cH4j1Y3a2b3c4d5e$fghij6klmn7opqr8st', 'frontend', 'guided', 0, 'daily');

-- AliceTechLead - rol tech_lead, modo libre
INSERT INTO `users` (name, email, password_hash, sprint_role, learning_mode, mode_locked_by_teacher, daily_step) 
VALUES ('AliceTechLead', 'alice.tech@empresa.com', '$6$rounds=5000$cH4j1Y3a2b3c4d5e$fghij6klmn7opqr8st', 'tech_lead', 'free', 0, 'daily');

-- BackendPedro - rol backend
INSERT INTO `users` (name, email, password_hash, sprint_role, learning_mode, mode_locked_by_teacher, daily_step) 
VALUES ('BackendPedro', 'pedro.backend@empresa.com', '$6$rounds=5000$cH4j1Y3a2b3c4d5e$fghij6klmn7opqr8st', 'backend', 'guided', 0, 'daily');

-- QAMaria - rol QA (testing)
INSERT INTO `users` (name, email, password_hash, sprint_role, learning_mode, mode_locked_by_teacher, daily_step) 
VALUES ('QAMaria', 'maria.qa@empresa.com', '$6$rounds=5000$cH4j1Y3a2b3c4d5e$fghij6klmn7opqr8st', 'qa', 'free', 0, 'daily');

-- Usuario Product Owner - rol prod-owner
INSERT INTO `users` (name, email, password_hash, sprint_role, learning_mode, mode_locked_by_teacher, daily_step) 
VALUES ('ProductOwner', 'prod.owner@empresa.com', '$6$rounds=5000$cH4j1Y3a2b3c4d5e$fghij6klmn7opqr8st', 'product_owner', 'free', 0, 'daily');

-- ============================================================================
-- DATOS DE EJEMPLO - Tickets iniciales
-- ============================================================================

INSERT INTO `tickets` (code, title, description, assignee_id) 
VALUES ('T101', 'Configurar ambiente Backend + DB connection', 'Instalar Node.js y conectar servidor API al backend (MariaDB)', NULL);

INSERT INTO `tickets` (code, title, description, assignee_id) 
VALUES ('T102', 'Crear Frontend REST API con endpoints GET/POST', 'Proveer endpoints básicos para usuarios', NULL);

INSERT INTO `tickets` (code, title, description, assignee_id) 
VALUES ('T103', 'Standup diario #1 - Registro de progreso', '¿Qué hiciste ayer? ¿Qué harás hoy?', NULL);
