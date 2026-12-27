<?php
declare(strict_types=1);

require_once __DIR__ . '/bootstrap.php';

/**
 * Verifica credenciales contra la base de datos.
 * Devuelve el usuario normalizado o null (sin distinguir email/contraseña).
 */
function authenticate_user(PDO $pdo, string $email, string $password): ?array
{
    $stmt = $pdo->prepare(
        'SELECT id, name, email, password_hash, sprint_role, is_superadmin, learning_mode, mode_locked_by_teacher, assistant_enabled, daily_step, totp_enabled, session_version, created_at
         FROM users WHERE email = :email LIMIT 1'
    );
    $stmt->execute([':email' => $email]);
    $user = $stmt->fetch();

    // Hash ficticio para igualar tiempos cuando el usuario no existe.
    $dummyHash = '$2y$10$usesomesillystringfore7hnbRJHxXVLeakoG8K30oukPsA.ztMG';
    $hash = ($user !== false && is_string($user['password_hash'])) ? $user['password_hash'] : $dummyHash;
    $valid = password_verify($password, $hash);

    if ($user === false || !$valid) {
        return null;
    }

    if (password_needs_rehash($user['password_hash'], PASSWORD_DEFAULT)) {
        $newHash = password_hash($password, PASSWORD_DEFAULT);
        $upd = $pdo->prepare('UPDATE users SET password_hash = :hash WHERE id = :id');
        $upd->execute([':hash' => $newHash, ':id' => (int) $user['id']]);
    }

    return normalize_user($user);
}

/** Guarda la sesión autenticada con regeneración de id y nuevo CSRF. */
function establish_user_session(array $user): void
{
    start_app_session();
    session_regenerate_id(true);
    $_SESSION['user_id'] = (int) $user['id'];
    $_SESSION['last_activity'] = time();
    $_SESSION['session_epoch'] = current_session_epoch();
    $_SESSION['session_version'] = (int) ($user['session_version'] ?? 1);
    clear_login_failures();
    rotate_csrf_token();
}
