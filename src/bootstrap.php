<?php

declare(strict_types=1);

// src/config.php - Placeholder for configuration (to be filled later)
return [
    'db_host' => 'localhost',
    'db_name' => 'simulador_db',
    'db_user' => 'root',
    'db_pass' => 'password',
    'github_secret_key' => 'YOUR_GITHUB_TOKEN_ENCRYPTION_KEY' // Key for openssl encryption
];

// src/db.php - Placeholder for database connection logic
function getDbConnection(array $dbConfig): PDO
{
    $dsn = "mysql:host={$dbConfig['db_host']};dbname={$dbConfig['db_name']};charset=utf8mb4";
    $options = [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_DEFAULT_SET_VALUES => [
            // Setting default values for cleaner handling, although session handling is done separately
            PDO::PARAM_INT => true,
        ]
    ];
    try {
        return new PDO($dsn, $dbConfig['db_user'], $dbConfig['db_pass'], $options);
    } catch (PDOException $e) {
        error_log("Database connection failed: " . $e->getMessage());
        die("Database connection failed.");
    }
}


// src/auth.php - Placeholder for authentication logic
function authenticateUser(PDO $pdo, string $email, ?string $passwordHash): ?array
{
    // In a real app, this would fetch user data and verify password_hash
    // For now, we simulate a successful login response structure
    if ($email === 'test@user.com' && $passwordHash === '$2y$10$xxxxxxxxxxxxxxxxxxxxxx') { // Placeholder hash validation
        // Simulate fetching user data
        return [
            'id' => 1,
            'name' => 'Student A',
            'sprint_role' => 'frontend',
            'learning_mode' => 'guided',
            'mode_locked_by_teacher' => 0,
            'daily_step' => 'daily',
            'github_owner' => null,
            'github_repo' => null,
            'github_base_branch' => 'main',
            'github_token_enc' => null,
            'created_at' => '2026-12-19 10:00:00'
        ];
    }
    return null;
}


// src/helpers.php - Helper functions (PHP 8.5/8.6 compatibility focus)
function clamp(float $value, float $min, float $max): float
{
    return max($min, min($max, $value));
}

/**
 * Encrypts data using AES-256-CBC (or similar). This must be implemented here or in a separate file.
 * @param string $data The data to encrypt
 * @param string $key The encryption key (from config)
 * @return string The encrypted data
 */
function encryptData(string $data, string $key): string
{
    // *** Placeholder: Actual openssl_encrypt implementation goes here ***
    return base64_encode($data); // SIMULATION ONLY
}

/**
 * Decrypts data
 * @param string $data The encrypted data
 * @param string $key The encryption key (from config)
 * @return string|false The decrypted data or false on failure
 */
function decryptData(string $data, string $key): string|false
{
    // *** Placeholder: Actual openssl_decrypt implementation goes here ***
    if (substr($data, 0, 10) === 'mock_cipher') {
        return 'mock_decrypted_data'; // SIMULATION ONLY
    }
    return false;
}


// src/bootstrap.php
// 1. Session Configuration for PHP 8.5 / 8.6 compatibility
ini_set('session.use_strict_mode', '1');
session_set_cookie_params([
    'lifetime' => 0,
    'path' => '/',
    'secure' => isset($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off',
    'httponly' => true,
    'samesite' => 'Lax',
]);
// session_start(); // Start only when a user is authenticated

// Include necessary files
require_once __DIR__ . '/config.php';
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/helpers.php';
require_once __DIR__ . '/auth.php';

// Example usage for demonstration (would be in public/index.php or similar entry point)
/*
try {
    $pdo = getDbConnection([
        'db_host' => $config['db_host'],
        'db_name' => $config['db_name'],
        'db_user' => $config['db_user'],
        'db_pass' => $config['db_pass'],
    ]);

    $user = authenticateUser($pdo, 'test@user.com', '$2y$10$xxxxxxxxxxxxxxxxxxxxxx');

    if ($user) {
        $_SESSION['user_logged_in'] = true;
        $_SESSION['user'] = $user;
        header('Location: index.php');
        exit;
    }
} catch (Exception $e) {
    echo "Error: " . $e->getMessage();
}
*/

// Function to update learning mode, as specified in the spec
/**
 * @param PDO $pdo The database connection
 * @param array $actor User data array
 * @param int $targetUserId ID of the user to modify
 * @param string $mode New mode ('guided' or 'free')
 * @param bool|null $lock If true, sets mode_locked_by_teacher = 1, false otherwise. Use null to unset lock.
 * @throws RuntimeException if user not found or permission denied
 */
function updateLearningMode(PDO $pdo, array $actor, int $targetUserId, string $mode, ?bool $lock = null): void
{
    if (!in_array($mode, ['guided', 'free'], true)) {
        throw new InvalidArgumentException('Modo no válido.');
    }

    // Select target user data
    $stmt = $pdo->prepare('SELECT id, mode_locked_by_teacher FROM users WHERE id = :id');
    $stmt->execute([':id' => $targetUserId]);
    $target = $stmt->fetch(PDO::FETCH_ASSOC);

    if ($target === false) {
        throw new RuntimeException('Alumno no encontrado.');
    }

    $isTeacher = ($actor['sprint_role'] ?? '') === 'teacher';
    $isSelf = (int) $actor['id'] === $targetUserId;

    $currentMode = $target['learning_mode'];

    // Check permission logic
    if (!$isTeacher && (!$isSelf || $target['mode_locked_by_teacher'] === 1)) {
        throw new RuntimeException('No tienes permiso para cambiar este modo.');
    }

    if ($isTeacher && $lock !== null) {
        // Teacher action: Lock mode
        $upd = $pdo->prepare(
            'UPDATE users SET learning_mode = :mode, mode_locked_by_teacher = :locked WHERE id = :id'
        );
        $upd->execute([
            ':mode' => $mode,
            ':locked' => $lock ? 1 : 0,
            ':id' => $targetUserId,
        ]);
        return;
    }

    // User action or Teacher action: Change mode
    $upd = $pdo->prepare('UPDATE users SET learning_mode = :mode WHERE id = :id');
    $upd->execute([
        ':mode' => $mode,
        ':id' => $targetUserId,
    ]);
}

// Example calls would go here once environment is set up.
