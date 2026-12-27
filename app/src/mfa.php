<?php
declare(strict_types=1);

require_once __DIR__ . '/totp.php';

/**
 * Verificacion en dos pasos (TOTP) y codigos de recuperacion.
 * Opcional para cualquier cuenta y obligatoria para superadministradores.
 */

function mfa_find_user(PDO $pdo, int $userId): array
{
    $stmt = $pdo->prepare(
        'SELECT id, name, email, password_hash, sprint_role, is_superadmin, learning_mode,
                mode_locked_by_teacher, assistant_enabled, daily_step, session_version,
                totp_secret, totp_pending_secret, totp_enabled, totp_last_step, totp_confirmed_at, created_at
         FROM users WHERE id = :id LIMIT 1'
    );
    $stmt->execute([':id' => $userId]);
    $row = $stmt->fetch();
    if ($row === false) {
        throw new AppException(t('user.not_found'), 404);
    }
    return $row;
}

function mfa_generate_recovery_codes(PDO $pdo, int $userId, int $count = 10): array
{
    $alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    $pdo->prepare('DELETE FROM user_recovery_codes WHERE user_id = :id')->execute([':id' => $userId]);
    $insert = $pdo->prepare('INSERT INTO user_recovery_codes (user_id, code_hash) VALUES (:uid, :hash)');
    $codes = [];
    for ($i = 0; $i < $count; $i++) {
        $raw = '';
        for ($j = 0; $j < 10; $j++) {
            $raw .= $alphabet[random_int(0, strlen($alphabet) - 1)];
        }
        $formatted = substr($raw, 0, 5) . '-' . substr($raw, 5, 5);
        $hash = password_hash($raw, PASSWORD_DEFAULT);
        if (!is_string($hash)) {
            throw new RuntimeException('No se pudo generar el codigo de recuperacion.');
        }
        $insert->execute([':uid' => $userId, ':hash' => $hash]);
        $codes[] = $formatted;
    }
    return $codes;
}

function mfa_normalize_recovery_code(string $code): string
{
    return strtoupper(preg_replace('/[^A-Za-z0-9]/', '', $code) ?? '');
}

function mfa_check_recovery_code(PDO $pdo, int $userId, string $code): bool
{
    $normalized = mfa_normalize_recovery_code($code);
    if (strlen($normalized) < 8 || strlen($normalized) > 16) {
        return false;
    }
    $stmt = $pdo->prepare(
        'SELECT id, code_hash FROM user_recovery_codes
         WHERE user_id = :uid AND used_at IS NULL ORDER BY id ASC'
    );
    $stmt->execute([':uid' => $userId]);
    foreach ($stmt->fetchAll() as $row) {
        if (password_verify($normalized, (string) $row['code_hash'])) {
            $mark = $pdo->prepare('UPDATE user_recovery_codes SET used_at = NOW() WHERE id = :id AND used_at IS NULL');
            $mark->execute([':id' => (int) $row['id']]);
            if ($mark->rowCount() === 1) {
                return true;
            }
        }
    }
    return false;
}

/**
 * Verifica un codigo TOTP o de recuperacion para un usuario ya cargado.
 */
function mfa_verify_user_code(PDO $pdo, array $user, string $code, bool $allowRecovery = true): bool
{
    if ((int) ($user['totp_enabled'] ?? 0) !== 1) {
        return false;
    }
    $secret = is_string($user['totp_secret'] ?? null) ? (string) $user['totp_secret'] : '';
    if ($secret === '') {
        return false;
    }
    $code = trim($code);
    if (preg_match('/^[0-9]{6}$/', $code) === 1) {
        $counter = totp_verify($secret, $code, null, 1);
        if ($counter === false) {
            return false;
        }
        $lastStep = $user['totp_last_step'] !== null ? (int) $user['totp_last_step'] : null;
        if ($lastStep !== null && $counter <= $lastStep) {
            return false;
        }
        $stmt = $pdo->prepare('UPDATE users SET totp_last_step = :step WHERE id = :id');
        $stmt->execute([':step' => $counter, ':id' => (int) $user['id']]);
        return true;
    }
    if (!$allowRecovery) {
        return false;
    }
    return mfa_check_recovery_code($pdo, (int) $user['id'], $code);
}

function mfa_setup_start(PDO $pdo, int $userId): array
{
    $user = mfa_find_user($pdo, $userId);
    if ((int) $user['totp_enabled'] === 1) {
        throw new AppException(t('api.mfa_already_enabled'), 409);
    }
    $secret = totp_generate_secret(20);
    $pdo->prepare('UPDATE users SET totp_pending_secret = :secret, totp_last_step = NULL WHERE id = :id')
        ->execute([':secret' => $secret, ':id' => $userId]);
    $issuer = (string) (app_config()['appName'] ?? 'Simulador');
    return [
        'secret' => $secret,
        'account' => (string) $user['email'],
        'issuer' => $issuer,
        'otpauth_uri' => totp_uri($issuer, (string) $user['email'], $secret),
    ];
}

function mfa_setup_confirm(PDO $pdo, int $userId, string $code): array
{
    $user = mfa_find_user($pdo, $userId);
    if ((int) $user['totp_enabled'] === 1) {
        throw new AppException(t('api.mfa_already_enabled'), 409);
    }
    $pending = is_string($user['totp_pending_secret'] ?? null) ? (string) $user['totp_pending_secret'] : '';
    if ($pending === '') {
        throw new AppException(t('api.mfa_setup_not_started'), 409);
    }
    $counter = totp_verify($pending, trim($code), null, 1);
    if ($counter === false) {
        throw new InvalidArgumentException(t('api.mfa_code_invalid'));
    }
    $pdo->beginTransaction();
    try {
        $pdo->prepare(
            'UPDATE users
             SET totp_secret = :secret, totp_pending_secret = NULL, totp_enabled = 1,
                 totp_last_step = :step, totp_confirmed_at = NOW()
             WHERE id = :id'
        )->execute([':secret' => $pending, ':step' => $counter, ':id' => $userId]);
        $codes = mfa_generate_recovery_codes($pdo, $userId);
        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $e;
    }
    log_app('MFA activado para usuario #' . $userId);
    return ['recovery_codes' => $codes];
}

function mfa_disable(PDO $pdo, int $userId, string $password, string $code): void
{
    $user = mfa_find_user($pdo, $userId);
    if ((int) $user['is_superadmin'] === 1) {
        throw new AppException(t('api.mfa_superadmin_required'), 409);
    }
    if ((int) $user['totp_enabled'] !== 1) {
        throw new AppException(t('api.mfa_not_enabled'), 409);
    }
    if (!is_string($user['password_hash']) || !password_verify($password, (string) $user['password_hash'])) {
        throw new AppException(t('api.credentials_invalid'), 401);
    }
    if (!mfa_verify_user_code($pdo, $user, $code, true)) {
        throw new InvalidArgumentException(t('api.mfa_code_invalid'));
    }
    $pdo->beginTransaction();
    try {
        $pdo->prepare(
            'UPDATE users
             SET totp_secret = NULL, totp_pending_secret = NULL, totp_enabled = 0,
                 totp_last_step = NULL, totp_confirmed_at = NULL
             WHERE id = :id'
        )->execute([':id' => $userId]);
        $pdo->prepare('DELETE FROM user_recovery_codes WHERE user_id = :id')->execute([':id' => $userId]);
        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $e;
    }
    log_app('MFA desactivado para usuario #' . $userId);
}

/* ---------- Segundo paso del login ---------- */

function mfa_login_begin(array $user): void
{
    start_app_session();
    $_SESSION['mfa_pending'] = [
        'user_id' => (int) $user['id'],
        'email' => (string) $user['email'],
        'started_at' => time(),
        'attempts' => 0,
    ];
}

function mfa_login_pending(): ?array
{
    start_app_session();
    $pending = $_SESSION['mfa_pending'] ?? null;
    if (!is_array($pending) || empty($pending['user_id'])) {
        return null;
    }
    $ttl = (int) (app_config()['security']['mfa_pending_seconds'] ?? 300);
    $started = (int) ($pending['started_at'] ?? 0);
    if ((time() - $started) > $ttl) {
        mfa_login_clear();
        return null;
    }
    return $pending;
}

function mfa_login_clear(): void
{
    start_app_session();
    unset($_SESSION['mfa_pending']);
}

/**
 * @return array{user: array, recovery_used: bool}
 */
function mfa_login_verify(PDO $pdo, string $code): array
{
    $pending = mfa_login_pending();
    if ($pending === null) {
        throw new AppException(t('api.mfa_session_expired'), 401);
    }
    $max = (int) (app_config()['security']['mfa_max_attempts'] ?? 5);
    $attempts = (int) ($pending['attempts'] ?? 0);
    if ($attempts >= $max) {
        mfa_login_clear();
        throw new AppException(t('api.mfa_too_many_attempts'), 429);
    }
    try {
        $row = mfa_find_user($pdo, (int) $pending['user_id']);
    } catch (Throwable $e) {
        mfa_login_clear();
        throw new AppException(t('api.mfa_session_expired'), 401);
    }
    $isRecovery = preg_match('/^[0-9]{6}$/', trim($code)) !== 1;
    if (!mfa_verify_user_code($pdo, $row, $code, true)) {
        $pending['attempts'] = $attempts + 1;
        $_SESSION['mfa_pending'] = $pending;
        if ($pending['attempts'] >= $max) {
            mfa_login_clear();
            throw new AppException(t('api.mfa_too_many_attempts'), 429);
        }
        throw new AppException(t('api.mfa_code_invalid'), 401);
    }
    mfa_login_clear();
    return ['user' => normalize_user($row), 'recovery_used' => $isRecovery];
}
