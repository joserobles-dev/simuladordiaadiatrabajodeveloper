<?php
declare(strict_types=1);

require_once __DIR__ . '/mail.php';

/**
 * Solicitudes de alta, aprobacion por superadministrador y recuperacion de
 * contrasena mediante enlace de un solo uso con caducidad.
 */

/* ---------- Solicitudes de alta ---------- */

function registration_request_submit(PDO $pdo, array $data): void
{
    $name = require_text($data['name'] ?? null, t('field.name'), 2, 100);
    $email = require_email($data['email'] ?? null, t('field.email'));
    $password = require_new_password($data['password'] ?? null, t('field.password'));
    $confirm = $data['password_confirm'] ?? null;
    if (!is_string($confirm) || !hash_equals($password, $confirm)) {
        throw new InvalidArgumentException(t('api.admin_password_mismatch'));
    }

    $checkUser = $pdo->prepare('SELECT 1 FROM users WHERE email = :email LIMIT 1');
    $checkUser->execute([':email' => $email]);
    if ($checkUser->fetchColumn() !== false) {
        // No se revela si el correo ya existe: la respuesta es generica.
        return;
    }

    $hash = password_hash($password, PASSWORD_DEFAULT);
    if (!is_string($hash)) {
        throw new RuntimeException('No se pudo generar el hash de la contrasena.');
    }

    $stmt = $pdo->prepare(
        'INSERT INTO registration_requests (name, email, password_hash)
         VALUES (:name, :email, :hash)
         ON DUPLICATE KEY UPDATE name = VALUES(name), password_hash = VALUES(password_hash), created_at = CURRENT_TIMESTAMP'
    );
    $stmt->execute([':name' => $name, ':email' => $email, ':hash' => $hash]);
    log_app('Solicitud de alta registrada para ' . substr(hash('sha256', $email), 0, 12));
}

/** @return list<array{id: int, name: string, email: string, created_at: string}> */
function admin_list_registration_requests(PDO $pdo): array
{
    $rows = $pdo->query('SELECT id, name, email, created_at FROM registration_requests ORDER BY id DESC')->fetchAll();
    return array_map(static fn(array $r): array => [
        'id' => (int) $r['id'],
        'name' => (string) $r['name'],
        'email' => (string) $r['email'],
        'created_at' => (string) $r['created_at'],
    ], $rows);
}

function admin_approve_registration(PDO $pdo, array $data, int $actorId): array
{
    $id = require_positive_int($data['id'] ?? null, t('field.id'));
    $role = is_string($data['sprint_role'] ?? null) && in_array($data['sprint_role'], valid_roles(), true)
        ? $data['sprint_role']
        : 'frontend';
    $mode = is_string($data['learning_mode'] ?? null) && in_array($data['learning_mode'], ['guided', 'free'], true)
        ? $data['learning_mode']
        : 'guided';

    $pdo->beginTransaction();
    try {
        $stmt = $pdo->prepare('SELECT id, name, email, password_hash FROM registration_requests WHERE id = :id LIMIT 1 FOR UPDATE');
        $stmt->execute([':id' => $id]);
        $request = $stmt->fetch();
        if ($request === false) {
            throw new AppException(t('api.admin_request_not_found'), 404);
        }
        $exists = $pdo->prepare('SELECT 1 FROM users WHERE email = :email LIMIT 1');
        $exists->execute([':email' => $request['email']]);
        if ($exists->fetchColumn() !== false) {
            throw new AppException(t('api.admin_email_exists'), 409);
        }
        $insert = $pdo->prepare(
            "INSERT INTO users
                (name, email, password_hash, sprint_role, is_superadmin, learning_mode, mode_locked_by_teacher, assistant_enabled, daily_step)
             VALUES (:name, :email, :hash, :role, 0, :mode, 0, 1, 'daily')"
        );
        $insert->execute([
            ':name' => $request['name'],
            ':email' => $request['email'],
            ':hash' => $request['password_hash'],
            ':role' => $role,
            ':mode' => $mode,
        ]);
        $newId = (int) $pdo->lastInsertId();
        $pdo->prepare('DELETE FROM registration_requests WHERE id = :id')->execute([':id' => $id]);
        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        if ($e instanceof PDOException && ($e->getCode() === '23000' || str_contains($e->getMessage(), 'Duplicate'))) {
            throw new AppException(t('api.admin_email_exists'), 409);
        }
        throw $e;
    }

    $stmt = $pdo->prepare(
        'SELECT id, name, email, sprint_role, is_superadmin, learning_mode, mode_locked_by_teacher,
                assistant_enabled, daily_step, totp_enabled, session_version, created_at
         FROM users WHERE id = :id LIMIT 1'
    );
    $stmt->execute([':id' => $newId]);
    $fresh = $stmt->fetch();
    log_app('Superadmin #' . $actorId . ' aprobo solicitud #' . $id . ' -> usuario #' . $newId);
    return normalize_user($fresh ?: ['id' => $newId, 'name' => $request['name'], 'email' => $request['email'], 'sprint_role' => $role]);
}

function admin_reject_registration(PDO $pdo, array $data, int $actorId): void
{
    $id = require_positive_int($data['id'] ?? null, t('field.id'));
    $stmt = $pdo->prepare('DELETE FROM registration_requests WHERE id = :id');
    $stmt->execute([':id' => $id]);
    if ($stmt->rowCount() === 0) {
        throw new AppException(t('api.admin_request_not_found'), 404);
    }
    log_app('Superadmin #' . $actorId . ' rechazo solicitud #' . $id);
}

/* ---------- Recuperacion de contrasena ---------- */

/**
 * @return array{token: string, expires_at: string, link: string}
 */
function password_reset_issue(PDO $pdo, int $userId, bool $createdByAdmin): array
{
    $ttl = max(300, (int) (app_config()['password_reset']['ttl_seconds'] ?? 3600));
    $token = bin2hex(random_bytes(32));
    $hash = hash('sha256', $token);
    $expiresAt = date('Y-m-d H:i:s', time() + $ttl);

    $pdo->beginTransaction();
    try {
        $pdo->prepare('UPDATE password_resets SET used_at = NOW() WHERE user_id = :uid AND used_at IS NULL')
            ->execute([':uid' => $userId]);
        $stmt = $pdo->prepare(
            'INSERT INTO password_resets (user_id, token_hash, expires_at, created_by_admin)
             VALUES (:uid, :hash, :expires, :by_admin)'
        );
        $stmt->execute([
            ':uid' => $userId,
            ':hash' => $hash,
            ':expires' => $expiresAt,
            ':by_admin' => $createdByAdmin ? 1 : 0,
        ]);
        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $e;
    }

    return [
        'token' => $token,
        'expires_at' => $expiresAt,
        'link' => app_public_url() . 'reset.php?token=' . rawurlencode($token),
    ];
}

function password_reset_request(PDO $pdo, string $email): void
{
    $stmt = $pdo->prepare('SELECT id, name, email FROM users WHERE email = :email LIMIT 1');
    $stmt->execute([':email' => $email]);
    $user = $stmt->fetch();
    if ($user === false) {
        return;
    }
    $issued = password_reset_issue($pdo, (int) $user['id'], false);
    if (mail_is_configured()) {
        $ttlMinutes = (int) ceil(((int) (app_config()['password_reset']['ttl_seconds'] ?? 3600)) / 60);
        $subject = t('mail.reset_subject', ['app' => t('app.name')]);
        $body = t('mail.reset_body', [
            'name' => (string) $user['name'],
            'app' => t('app.name'),
            'link' => $issued['link'],
            'minutes' => $ttlMinutes,
        ]);
        if (!send_app_mail((string) $user['email'], $subject, $body)) {
            log_app('No se pudo enviar el correo de recuperacion a usuario #' . (int) $user['id']);
        }
    } else {
        log_app('Recuperacion solicitada sin correo configurado; usar enlace manual desde Administracion.');
    }
}

function admin_create_password_reset(PDO $pdo, array $data, int $actorId): array
{
    $id = require_positive_int($data['id'] ?? null, t('field.id'));
    $stmt = $pdo->prepare('SELECT id, email FROM users WHERE id = :id LIMIT 1');
    $stmt->execute([':id' => $id]);
    $user = $stmt->fetch();
    if ($user === false) {
        throw new AppException(t('api.admin_user_not_found'), 404);
    }
    $issued = password_reset_issue($pdo, $id, true);
    log_app('Superadmin #' . $actorId . ' genero enlace de recuperacion para usuario #' . $id);
    return $issued + ['user_id' => $id, 'email' => (string) $user['email']];
}

function password_reset_token_valid(PDO $pdo, string $token): bool
{
    if (preg_match('/^[0-9a-f]{64}$/', $token) !== 1) {
        return false;
    }
    $stmt = $pdo->prepare(
        'SELECT expires_at, used_at FROM password_resets WHERE token_hash = :hash LIMIT 1'
    );
    $stmt->execute([':hash' => hash('sha256', $token)]);
    $row = $stmt->fetch();
    if ($row === false || $row['used_at'] !== null) {
        return false;
    }
    $expires = strtotime((string) $row['expires_at']);
    return $expires !== false && $expires >= time();
}

function password_reset_complete(PDO $pdo, array $data): void
{
    $token = $data['token'] ?? null;
    if (!is_string($token) || preg_match('/^[0-9a-f]{64}$/', $token) !== 1) {
        throw new InvalidArgumentException(t('api.reset_token_invalid'));
    }
    $password = require_new_password($data['new_password'] ?? null, t('field.password'));
    $confirm = $data['new_password_confirm'] ?? null;
    if (!is_string($confirm) || !hash_equals($password, $confirm)) {
        throw new InvalidArgumentException(t('api.admin_password_mismatch'));
    }
    $hash = password_hash($password, PASSWORD_DEFAULT);
    if (!is_string($hash)) {
        throw new RuntimeException('No se pudo generar el hash de la contrasena.');
    }
    $tokenHash = hash('sha256', $token);

    $pdo->beginTransaction();
    try {
        $stmt = $pdo->prepare(
            'SELECT pr.id, pr.user_id, pr.expires_at, pr.used_at, u.email
             FROM password_resets pr JOIN users u ON u.id = pr.user_id
             WHERE pr.token_hash = :hash LIMIT 1 FOR UPDATE'
        );
        $stmt->execute([':hash' => $tokenHash]);
        $row = $stmt->fetch();
        if (
            $row === false
            || $row['used_at'] !== null
            || strtotime((string) $row['expires_at']) === false
            || strtotime((string) $row['expires_at']) < time()
        ) {
            throw new AppException(t('api.reset_token_invalid'), 400);
        }
        $userId = (int) $row['user_id'];
        $pdo->prepare('UPDATE users SET password_hash = :hash, session_version = session_version + 1 WHERE id = :id')
            ->execute([':hash' => $hash, ':id' => $userId]);
        $pdo->prepare('UPDATE password_resets SET used_at = NOW() WHERE id = :id')
            ->execute([':id' => (int) $row['id']]);
        $pdo->prepare('UPDATE password_resets SET used_at = NOW() WHERE user_id = :uid AND used_at IS NULL')
            ->execute([':uid' => $userId]);
        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $e;
    }

    login_throttle_clear((string) $row['email']);
    log_app('Contrasena restablecida con enlace para usuario #' . $userId);
}
