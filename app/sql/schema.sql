-- Simulador de Equipo Fullstack - Schema MySQL/MariaDB 8.0+
-- Compatible con cdmon hosting compartido

CREATE TABLE IF NOT EXISTS users (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    email VARCHAR(160) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    sprint_role ENUM('teacher', 'product_owner', 'tech_lead', 'frontend', 'backend', 'qa') NOT NULL DEFAULT 'frontend',
    is_superadmin TINYINT(1) NOT NULL DEFAULT 0,
    learning_mode ENUM('guided', 'free') NOT NULL DEFAULT 'guided',
    mode_locked_by_teacher TINYINT(1) NOT NULL DEFAULT 0,
    assistant_enabled TINYINT(1) NOT NULL DEFAULT 1,
    daily_step ENUM('daily', 'pick_ticket', 'create_branch', 'commit_work', 'open_pr', 'close_day', 'completed') NOT NULL DEFAULT 'daily',
    session_version INT UNSIGNED NOT NULL DEFAULT 1,
    totp_secret VARCHAR(64) NULL,
    totp_pending_secret VARCHAR(64) NULL,
    totp_enabled TINYINT(1) NOT NULL DEFAULT 0,
    totp_last_step BIGINT NULL,
    totp_confirmed_at DATETIME NULL,
    github_owner VARCHAR(100) NULL,
    github_repo VARCHAR(120) NULL,
    github_base_branch VARCHAR(100) NOT NULL DEFAULT 'main',
    github_token_enc TEXT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sprints (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    goal TEXT NULL,
    starts_on DATE NOT NULL,
    ends_on DATE NOT NULL,
    status ENUM('planned', 'active', 'closed') NOT NULL DEFAULT 'planned'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS tickets (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    code VARCHAR(24) NOT NULL UNIQUE,
    sprint_id INT UNSIGNED NULL,
    title VARCHAR(180) NOT NULL,
    acceptance_criteria TEXT NULL,
    status ENUM('backlog', 'todo', 'in_progress', 'in_review', 'blocked', 'done') NOT NULL DEFAULT 'todo',
    story_points DECIMAL(4,1) NOT NULL DEFAULT 1.0,
    assignee_id INT UNSIGNED NULL,
    branch_name VARCHAR(120) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (sprint_id) REFERENCES sprints(id) ON DELETE SET NULL,
    FOREIGN KEY (assignee_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS daily_checkins (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id INT UNSIGNED NOT NULL,
    checkin_date DATE NOT NULL,
    yesterday_text TEXT NOT NULL,
    today_text TEXT NOT NULL,
    blocker_text TEXT NULL,
    blocked_ticket_id INT UNSIGNED NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uniq_user_date (user_id, checkin_date),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (blocked_ticket_id) REFERENCES tickets(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS local_commits (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id INT UNSIGNED NOT NULL,
    ticket_id INT UNSIGNED NULL,
    branch_name VARCHAR(120) NOT NULL,
    message VARCHAR(255) NOT NULL,
    remote_sha VARCHAR(64) NULL,
    synced_at DATETIME NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (ticket_id) REFERENCES tickets(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS local_commit_files (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    commit_id INT UNSIGNED NOT NULL,
    file_path VARCHAR(255) NOT NULL,
    content MEDIUMTEXT NOT NULL,
    FOREIGN KEY (commit_id) REFERENCES local_commits(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS pull_requests (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    ticket_id INT UNSIGNED NOT NULL,
    author_id INT UNSIGNED NOT NULL,
    reviewer_id INT UNSIGNED NULL,
    source_branch VARCHAR(120) NOT NULL,
    target_branch VARCHAR(120) NOT NULL DEFAULT 'main',
    summary TEXT NOT NULL,
    test_notes TEXT NULL,
    status ENUM('open', 'changes_requested', 'approved', 'merged') NOT NULL DEFAULT 'open',
    github_pr_url VARCHAR(255) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (ticket_id) REFERENCES tickets(id) ON DELETE CASCADE,
    FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (reviewer_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS messages (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    channel VARCHAR(60) NOT NULL,
    user_id INT UNSIGNED NOT NULL,
    body TEXT NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS deployments (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    env_name ENUM('dev', 'staging', 'prod') NOT NULL,
    version_tag VARCHAR(40) NOT NULL,
    triggered_by INT UNSIGNED NOT NULL,
    status ENUM('passed', 'failed') NOT NULL,
    pipeline_log MEDIUMTEXT NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (triggered_by) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS wiki_docs (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    doc_type ENUM('wiki', 'adr', 'postmortem') NOT NULL DEFAULT 'wiki',
    title VARCHAR(180) NOT NULL,
    markdown_body MEDIUMTEXT NOT NULL,
    author_id INT UNSIGNED NOT NULL,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS retro_items (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    sprint_id INT UNSIGNED NOT NULL,
    column_type ENUM('went_well', 'improve', 'action') NOT NULL,
    text_body VARCHAR(255) NOT NULL,
    votes INT UNSIGNED NOT NULL DEFAULT 0,
    FOREIGN KEY (sprint_id) REFERENCES sprints(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Codigos de recuperacion de MFA (TOTP). Se guardan como hash y un solo uso.
CREATE TABLE IF NOT EXISTS user_recovery_codes (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id INT UNSIGNED NOT NULL,
    code_hash VARCHAR(255) NOT NULL,
    used_at DATETIME NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Solicitudes de alta pendientes de aprobacion del superadministrador.
CREATE TABLE IF NOT EXISTS registration_requests (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    email VARCHAR(160) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Tokens de recuperacion de contraseña (hash SHA-256, caducidad y un solo uso).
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

-- Limitacion de intentos compartida entre peticiones (sustituye archivos locales).
CREATE TABLE IF NOT EXISTS rate_limits (
    bucket_key CHAR(64) PRIMARY KEY,
    attempts INT UNSIGNED NOT NULL,
    window_started_at INT UNSIGNED NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Sala de videollamada WebRTC: presencia por peer y senalizacion por polling HTTP.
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
