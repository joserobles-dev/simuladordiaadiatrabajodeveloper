<?php
declare(strict_types=1);

/**
 * Gestión de cuentas y sprints reservada al superadministrador.
 * Todas las funciones asumen que el llamador ya ha verificado el rol y el CSRF.
 */

function require_superadmin(array $user): void
{
    if (((int) ($user['is_superadmin'] ?? 0)) !== 1) {
        throw new AppException(t('api.admin_forbidden'), 403);
    }
    if (!empty($user['mfa_setup_required'])) {
        throw new AppException(t('api.mfa_superadmin_setup_required'), 403);
    }
}

function admin_require_bool(mixed $value, string $label): bool
{
    if (!is_bool($value)) {
        throw new InvalidArgumentException(t('validation.boolean', ['field' => $label]));
    }
    return $value;
}

function admin_require_role(mixed $value): string
{
    if (!is_string($value) || !in_array($value, valid_roles(), true)) {
        throw new InvalidArgumentException(t('api.admin_invalid_role'));
    }
    return $value;
}

function admin_require_learning_mode(mixed $value): string
{
    if (!is_string($value) || !in_array($value, ['guided', 'free'], true)) {
        throw new InvalidArgumentException(t('api.invalid_mode'));
    }
    return $value;
}

function admin_find_user(PDO $pdo, int $id): array
{
    $stmt = $pdo->prepare(
        'SELECT id, name, email, sprint_role, is_superadmin, learning_mode, mode_locked_by_teacher,
                assistant_enabled, daily_step, totp_enabled, session_version, created_at
         FROM users WHERE id = :id LIMIT 1'
    );
    $stmt->execute([':id' => $id]);
    $row = $stmt->fetch();
    if ($row === false) {
        throw new AppException(t('api.admin_user_not_found'), 404);
    }
    return $row;
}

function admin_count_superadmins(PDO $pdo): int
{
    return (int) $pdo->query('SELECT COUNT(*) FROM users WHERE is_superadmin = 1')->fetchColumn();
}

/**
 * Crea una cuenta de usuario (docente o alumnado).
 *
 * @throws InvalidArgumentException 422
 */
function admin_create_user_account(PDO $pdo, array $data, int $actorId): array
{
    $name = require_text($data['name'] ?? null, t('field.name'), 2, 100);
    $email = require_email($data['email'] ?? null, t('field.email'));
    $password = require_new_password($data['password'] ?? null, t('field.password'));
    $confirm = $data['password_confirm'] ?? null;
    if (!is_string($confirm) || !hash_equals($password, $confirm)) {
        throw new InvalidArgumentException(t('api.admin_password_mismatch'));
    }
    $role = admin_require_role($data['sprint_role'] ?? null);
    $mode = admin_require_learning_mode($data['learning_mode'] ?? 'guided');
    $isSuper = array_key_exists('is_superadmin', $data)
        ? admin_require_bool($data['is_superadmin'], t('field.is_superadmin'))
        : false;

    if ($isSuper && $role !== 'teacher') {
        throw new InvalidArgumentException(t('api.admin_superadmin_teacher'));
    }

    $check = $pdo->prepare('SELECT 1 FROM users WHERE email = :email LIMIT 1');
    $check->execute([':email' => $email]);
    if ($check->fetchColumn() !== false) {
        throw new InvalidArgumentException(t('api.admin_email_exists'));
    }

    $hash = password_hash($password, PASSWORD_DEFAULT);
    if (!is_string($hash)) {
        throw new RuntimeException('No se pudo generar el hash de la contraseña.');
    }

    try {
        $stmt = $pdo->prepare(
            "INSERT INTO users
                (name, email, password_hash, sprint_role, is_superadmin, learning_mode, mode_locked_by_teacher, assistant_enabled, daily_step)
             VALUES
                (:name, :email, :hash, :role, :is_superadmin, :mode, 0, 1, 'daily')"
        );
        $stmt->execute([
            ':name' => $name,
            ':email' => $email,
            ':hash' => $hash,
            ':role' => $role,
            ':is_superadmin' => $isSuper ? 1 : 0,
            ':mode' => $mode,
        ]);
    } catch (PDOException $e) {
        if (($e->getCode() === '23000' || str_contains($e->getMessage(), 'Duplicate'))) {
            throw new InvalidArgumentException(t('api.admin_email_exists'));
        }
        throw $e;
    }

    $newId = (int) $pdo->lastInsertId();
    log_app('Superadmin #' . $actorId . ' creó usuario #' . $newId . ' (' . $role . ($isSuper ? ', superadmin' : '') . ')');
    return normalize_user(admin_find_user($pdo, $newId));
}

/**
 * Actualiza nombre, rol, modo y permisos de una cuenta; opcionalmente
 * restablece la contraseña e invalida las sesiones abiertas de esa cuenta.
 *
 * @return array{user: array, password_changed: bool}
 * @throws AppException 403/404/409
 * @throws InvalidArgumentException 422
 */
function admin_update_user_account(PDO $pdo, array $data, int $actorId): array
{
    $id = require_positive_int($data['id'] ?? null, t('field.id'));
    $target = admin_find_user($pdo, $id);

    $name = require_text($data['name'] ?? null, t('field.name'), 2, 100);
    $role = admin_require_role($data['sprint_role'] ?? null);
    $mode = admin_require_learning_mode($data['learning_mode'] ?? null);
    $isSuper = array_key_exists('is_superadmin', $data)
        ? admin_require_bool($data['is_superadmin'], t('field.is_superadmin'))
        : ((int) $target['is_superadmin'] === 1);

    if ($isSuper && $role !== 'teacher') {
        throw new InvalidArgumentException(t('api.admin_superadmin_teacher'));
    }

    $wasSuper = (int) $target['is_superadmin'] === 1;
    $isSelf = $id === $actorId;
    if ($isSelf && ($role !== (string) $target['sprint_role'] || $isSuper !== $wasSuper)) {
        throw new AppException(t('api.admin_self_role_forbidden'), 403);
    }
    if ($wasSuper && !$isSuper && admin_count_superadmins($pdo) <= 1) {
        throw new AppException(t('api.admin_last_superadmin'), 409);
    }

    $rawPassword = $data['new_password'] ?? null;
    $rawConfirm = $data['new_password_confirm'] ?? null;
    $wantsPassword = !($rawPassword === null || $rawPassword === '')
        || !($rawConfirm === null || $rawConfirm === '');
    $passwordChanged = false;
    $hash = null;
    if ($wantsPassword) {
        $newPassword = require_new_password($rawPassword ?? null, t('field.password'));
        if (!is_string($rawConfirm) || !hash_equals($newPassword, $rawConfirm)) {
            throw new InvalidArgumentException(t('api.admin_password_mismatch'));
        }
        $hash = password_hash($newPassword, PASSWORD_DEFAULT);
        if (!is_string($hash)) {
            throw new RuntimeException('No se pudo generar el hash de la contraseña.');
        }
        $passwordChanged = true;
    }

    $sets = [
        'name = :name',
        'sprint_role = :role',
        'is_superadmin = :is_superadmin',
        'learning_mode = :mode',
    ];
    $params = [
        ':name' => $name,
        ':role' => $role,
        ':is_superadmin' => $isSuper ? 1 : 0,
        ':mode' => $mode,
        ':id' => $id,
    ];
    if ($passwordChanged) {
        $sets[] = 'password_hash = :hash';
        $sets[] = 'session_version = session_version + 1';
        $params[':hash'] = $hash;
    }
    $stmt = $pdo->prepare('UPDATE users SET ' . implode(', ', $sets) . ' WHERE id = :id');
    $stmt->execute($params);

    $fresh = admin_find_user($pdo, $id);
    if ($passwordChanged && $isSelf) {
        // La sesión actual del superadministrador sigue siendo válida; las demás se invalidan.
        $_SESSION['session_version'] = max(1, (int) $fresh['session_version']);
    }

    log_app(
        'Superadmin #' . $actorId . ' actualizó usuario #' . $id
        . ($isSuper ? ' (superadmin)' : '')
        . ($passwordChanged ? '; contraseña restablecida y sesiones revocadas' : '')
    );
    return ['user' => normalize_user($fresh), 'password_changed' => $passwordChanged];
}

/**
 * Elimina una cuenta (nunca la propia). Los datos asociados se borran en
 * cascada o quedan sin asignar según las claves foráneas del esquema.
 *
 * @throws AppException 403/404
 * @throws InvalidArgumentException 422
 */
function admin_delete_user_account(PDO $pdo, array $data, int $actorId): void
{
    $id = require_positive_int($data['id'] ?? null, t('field.id'));
    if (($data['confirm'] ?? null) !== true) {
        throw new InvalidArgumentException(t('api.admin_delete_confirm_required'));
    }
    if ($id === $actorId) {
        throw new AppException(t('api.admin_delete_self_forbidden'), 403);
    }
    $target = admin_find_user($pdo, $id);
    if ((int) $target['is_superadmin'] === 1 && admin_count_superadmins($pdo) <= 1) {
        throw new AppException(t('api.admin_last_superadmin'), 409);
    }

    $stmt = $pdo->prepare('DELETE FROM users WHERE id = :id');
    $stmt->execute([':id' => $id]);
    log_app('Superadmin #' . $actorId . ' eliminó usuario #' . $id);
}

/**
 * Crea un sprint. Si se crea como activo, los demás sprints activos pasan a cerrados.
 *
 * @throws InvalidArgumentException 422
 */
function admin_create_sprint(PDO $pdo, array $data, int $actorId): array
{
    $name = require_text($data['sprint_name'] ?? null, t('field.sprint_name'), 2, 100);
    $goal = optional_text($data['sprint_goal'] ?? null, t('field.sprint_goal'), 2000);
    $startsOn = require_iso_date($data['starts_on'] ?? null, t('field.starts_on'));
    $endsOn = require_iso_date($data['ends_on'] ?? null, t('field.ends_on'));
    if ($endsOn < $startsOn) {
        throw new InvalidArgumentException(t('validation.date_order', ['field' => t('field.ends_on')]));
    }
    $status = $data['sprint_status'] ?? 'planned';
    if (!is_string($status) || !in_array($status, ['planned', 'active', 'closed'], true)) {
        throw new InvalidArgumentException(t('api.admin_invalid_sprint_status'));
    }

    $pdo->beginTransaction();
    try {
        if ($status === 'active') {
            $pdo->exec("UPDATE sprints SET status = 'closed' WHERE status = 'active'");
        }
        $stmt = $pdo->prepare(
            'INSERT INTO sprints (name, goal, starts_on, ends_on, status)
             VALUES (:name, :goal, :starts_on, :ends_on, :status)'
        );
        $stmt->execute([
            ':name' => $name,
            ':goal' => $goal,
            ':starts_on' => $startsOn,
            ':ends_on' => $endsOn,
            ':status' => $status,
        ]);
        $id = (int) $pdo->lastInsertId();
        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $e;
    }

    log_app('Superadmin #' . $actorId . ' creó sprint #' . $id . ' (' . $status . ')');
    $stmt = $pdo->prepare('SELECT id, name, goal, starts_on, ends_on, status FROM sprints WHERE id = :id LIMIT 1');
    $stmt->execute([':id' => $id]);
    return normalize_sprint($stmt->fetch() ?: ['id' => $id, 'name' => $name, 'goal' => $goal, 'starts_on' => $startsOn, 'ends_on' => $endsOn, 'status' => $status]);
}

/**
 * Activa un sprint existente y cierra el resto de sprints activos.
 *
 * @throws AppException 404
 * @throws InvalidArgumentException 422
 */
function admin_activate_sprint(PDO $pdo, array $data, int $actorId): array
{
    $id = require_positive_int($data['id'] ?? null, t('field.id'));

    $pdo->beginTransaction();
    try {
        $stmt = $pdo->prepare('SELECT id, name, goal, starts_on, ends_on, status FROM sprints WHERE id = :id LIMIT 1 FOR UPDATE');
        $stmt->execute([':id' => $id]);
        $sprint = $stmt->fetch();
        if ($sprint === false) {
            $pdo->rollBack();
            throw new AppException(t('api.admin_sprint_not_found'), 404);
        }
        $close = $pdo->prepare("UPDATE sprints SET status = 'closed' WHERE status = 'active' AND id <> :id");
        $close->execute([':id' => $id]);
        $activate = $pdo->prepare("UPDATE sprints SET status = 'active' WHERE id = :id");
        $activate->execute([':id' => $id]);
        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $e;
    }

    log_app('Superadmin #' . $actorId . ' activó sprint #' . $id);
    $sprint['status'] = 'active';
    return normalize_sprint($sprint);
}
