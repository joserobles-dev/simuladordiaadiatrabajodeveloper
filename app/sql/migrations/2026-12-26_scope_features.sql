-- Simulador de Equipo Fullstack - migracion de alcance (diciembre 2026)
-- Anade: MFA TOTP, solicitudes de alta, recuperacion de contraseña,
-- limitacion de intentos compartida en BD y senalizacion WebRTC.
-- Es idempotente en MariaDB/MySQL 8+ (IF NOT EXISTS / ADD COLUMN IF NOT EXISTS).

ALTER TABLE users
    ADD COLUMN IF NOT EXISTS totp_secret VARCHAR(64) NULL AFTER session_version,
    ADD COLUMN IF NOT EXISTS totp_pending_secret VARCHAR(64) NULL AFTER totp_secret,
    ADD COLUMN IF NOT EXISTS totp_enabled TINYINT(1) NOT NULL DEFAULT 0 AFTER totp_pending_secret,
    ADD COLUMN IF NOT EXISTS totp_last_step BIGINT NULL AFTER totp_enabled,
    ADD COLUMN IF NOT EXISTS totp_confirmed_at DATETIME NULL AFTER totp_last_step;

CREATE TABLE IF NOT EXISTS user_recovery_codes (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id INT UNSIGNED NOT NULL,
    code_hash VARCHAR(255) NOT NULL,
    used_at DATETIME NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS registration_requests (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    email VARCHAR(160) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS password_resets (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id INT UNSIGNED NOT NULL,
    token_hash CHAR(64) NOT NULL UNIQUE,
    expires_at DATETIME NOT NULL,
    used_at DATETIME NULL,
    created_by_admin TINYINT(1) NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS rate_limits (
    bucket_key CHAR(64) PRIMARY KEY,
    attempts INT UNSIGNED NOT NULL,
    window_started_at INT UNSIGNED NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS webrtc_peers (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    room VARCHAR(40) NOT NULL DEFAULT 'equipo',
    user_id INT UNSIGNED NOT NULL,
    peer_id CHAR(32) NOT NULL UNIQUE,
    display_name VARCHAR(100) NOT NULL,
    joined_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    last_seen DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_webrtc_room_seen (room, last_seen),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS webrtc_signals (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    room VARCHAR(40) NOT NULL DEFAULT 'equipo',
    from_peer CHAR(32) NOT NULL,
    to_peer CHAR(32) NOT NULL,
    kind ENUM('offer', 'answer', 'ice') NOT NULL,
    payload MEDIUMTEXT NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_webrtc_to (to_peer, id),
    INDEX idx_webrtc_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
