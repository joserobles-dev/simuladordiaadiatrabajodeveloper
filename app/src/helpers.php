<?php
declare(strict_types=1);

/**
 * Error de aplicación con código HTTP asociado.
 * Su mensaje es seguro para mostrarse al usuario.
 */
final class AppException extends RuntimeException
{
    public readonly int $status;

    public function __construct(string $message, int $status = 400)
    {
        parent::__construct($message);
        $this->status = $status;
    }
}

/** Roles válidos del sprint. */
function valid_roles(): array
{
    return ['teacher', 'product_owner', 'tech_lead', 'frontend', 'backend', 'qa'];
}

/** Estados válidos de un ticket. */
function valid_ticket_statuses(): array
{
    return ['backlog', 'todo', 'in_progress', 'in_review', 'blocked', 'done'];
}

/** Estados válidos de una pull request. */
function valid_pr_statuses(): array
{
    return ['open', 'changes_requested', 'approved', 'merged'];
}

/** Canales de chat permitidos. */
function valid_channels(): array
{
    return ['general', 'frontend', 'backend', 'qa', 'random'];
}

/** Pasos del modo guiado, en orden. */
function valid_daily_steps(): array
{
    return ['daily', 'pick_ticket', 'create_branch', 'commit_work', 'open_pr', 'close_day', 'completed'];
}

function require_superadmin_mfa(): bool
{
    $security = app_config()['security'] ?? [];
    $value = $security['require_superadmin_mfa'] ?? true;
    if (is_bool($value)) {
        return $value;
    }
    return filter_var($value, FILTER_VALIDATE_BOOL);
}

function normalize_user(array $user): array
{
    $isSuperadmin = ((int) ($user['is_superadmin'] ?? 0)) === 1 ? 1 : 0;
    $totpEnabled = ((int) ($user['totp_enabled'] ?? 0)) === 1 ? 1 : 0;
    $superadminNeedsSetup = $isSuperadmin === 1 && require_superadmin_mfa() && $totpEnabled !== 1;
    return [
        'id' => (int) $user['id'],
        'name' => (string) $user['name'],
        'email' => (string) $user['email'],
        'sprint_role' => in_array($user['sprint_role'] ?? '', valid_roles(), true)
            ? (string) $user['sprint_role']
            : 'frontend',
        'is_superadmin' => $isSuperadmin,
        'learning_mode' => in_array($user['learning_mode'] ?? '', ['guided', 'free'], true)
            ? (string) $user['learning_mode']
            : 'guided',
        'mode_locked_by_teacher' => (int) ($user['mode_locked_by_teacher'] ?? 0),
        'assistant_enabled' => (int) ($user['assistant_enabled'] ?? 1),
        'daily_step' => in_array($user['daily_step'] ?? '', valid_daily_steps(), true)
            ? (string) $user['daily_step']
            : 'daily',
        'session_version' => max(1, (int) ($user['session_version'] ?? 1)),
        'totp_enabled' => $totpEnabled,
        'mfa_required' => $totpEnabled === 1 || $superadminNeedsSetup,
        'mfa_setup_required' => $superadminNeedsSetup,
        'created_at' => $user['created_at'] ?? null,
    ];
}

/** Posición numérica de un paso guiado (-1 si es desconocido). */
function daily_step_rank(string $step): int
{
    $order = ['daily' => 0, 'pick_ticket' => 1, 'create_branch' => 2, 'commit_work' => 2, 'open_pr' => 3, 'close_day' => 4, 'completed' => 5];
    return $order[$step] ?? -1;
}

/**
 * En modo guiado exige haber alcanzado un paso mínimo.
 *
 * @throws AppException 409 si el alumno aún no ha llegado a ese paso.
 */
function assert_guided_progress(array $actor, int $requiredRank, string $message): void
{
    if (($actor['learning_mode'] ?? 'guided') !== 'guided') {
        return;
    }
    if (daily_step_rank((string) ($actor['daily_step'] ?? 'daily')) < $requiredRank) {
        throw new AppException($message, 409);
    }
}

/**
 * Avanza un paso del modo guiado (solo si sigue en modo guiado y en el paso esperado).
 */
function advance_guided_step(PDO $pdo, int $userId, string $fromStep, string $toStep): void
{
    $stmt = $pdo->prepare(
        "UPDATE users
         SET daily_step = :to_step
         WHERE id = :id AND learning_mode = 'guided' AND daily_step = :from_step"
    );
    $stmt->execute([
        ':to_step' => $toStep,
        ':id' => $userId,
        ':from_step' => $fromStep,
    ]);
}

/**
 * Valida y normaliza texto de entrada.
 *
 * @throws InvalidArgumentException si no cumple la longitud o contiene caracteres no válidos.
 */
function require_text(mixed $value, string $label, int $minBytes = 1, int $maxBytes = 2000): string
{
    if (!is_string($value)) {
        throw new InvalidArgumentException(t('validation.required', ['field' => $label]));
    }
    $text = trim($value);
    if (!preg_match('//u', $text)) {
        throw new InvalidArgumentException(t('validation.encoding', ['field' => $label]));
    }
    $length = strlen($text);
    if ($length < $minBytes) {
        throw new InvalidArgumentException(t('validation.too_short', ['field' => $label]));
    }
    if ($length > $maxBytes) {
        throw new InvalidArgumentException(t('validation.too_long', ['field' => $label, 'max' => $maxBytes]));
    }
    if (preg_match('/[\x00-\x08\x0B\x0C\x0E-\x1F]/', $text)) {
        throw new InvalidArgumentException(t('validation.forbidden_chars', ['field' => $label]));
    }
    return $text;
}

/** Texto opcional: devuelve null si está vacío. */
function optional_text(mixed $value, string $label, int $maxBytes = 2000): ?string
{
    if ($value === null) {
        return null;
    }
    if (!is_string($value)) {
        throw new InvalidArgumentException(t('validation.optional_invalid', ['field' => $label]));
    }
    if (trim($value) === '') {
        return null;
    }
    return require_text($value, $label, 1, $maxBytes);
}

/** Valida un id numérico positivo. */
function require_positive_int(mixed $value, string $label): int
{
    if (is_int($value)) {
        $id = $value;
    } elseif (is_string($value) && preg_match('/^[1-9][0-9]{0,9}$/', $value)) {
        $id = (int) $value;
    } elseif (is_float($value) && floor($value) === $value) {
        $id = (int) $value;
    } else {
        throw new InvalidArgumentException(t('validation.invalid_id', ['field' => $label]));
    }
    if ($id < 1) {
        throw new InvalidArgumentException(t('validation.invalid_id', ['field' => $label]));
    }
    return $id;
}

/**
 * Valida un correo electrónico y lo normaliza a minúsculas.
 *
 * @throws InvalidArgumentException si no es un correo válido.
 */
function require_email(mixed $value, string $label): string
{
    if (!is_string($value) || trim($value) === '') {
        throw new InvalidArgumentException(t('validation.required', ['field' => $label]));
    }
    $email = strtolower(trim($value));
    if (strlen($email) > 160 || filter_var($email, FILTER_VALIDATE_EMAIL) === false) {
        throw new InvalidArgumentException(t('validation.email', ['field' => $label]));
    }
    return $email;
}

/**
 * Valida una contraseña nueva (sin recortar espacios) con longitud mínima.
 *
 * @throws InvalidArgumentException si no cumple la política.
 */
function require_new_password(mixed $value, string $label, int $minBytes = 10, int $maxBytes = 200): string
{
    if (!is_string($value) || $value === '') {
        throw new InvalidArgumentException(t('validation.required', ['field' => $label]));
    }
    if (!preg_match('//u', $value)) {
        throw new InvalidArgumentException(t('validation.encoding', ['field' => $label]));
    }
    $length = strlen($value);
    if ($length < $minBytes) {
        throw new InvalidArgumentException(t('validation.password_short', ['field' => $label, 'min' => $minBytes]));
    }
    if ($length > $maxBytes) {
        throw new InvalidArgumentException(t('validation.too_long', ['field' => $label, 'max' => $maxBytes]));
    }
    if (trim($value) === '') {
        throw new InvalidArgumentException(t('validation.password_blank', ['field' => $label]));
    }
    if (preg_match('/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/', $value) === 1) {
        throw new InvalidArgumentException(t('validation.forbidden_chars', ['field' => $label]));
    }
    return $value;
}

/**
 * Valida una fecha ISO YYYY-MM-DD.
 *
 * @throws InvalidArgumentException si el formato o la fecha no son válidos.
 */
function require_iso_date(mixed $value, string $label): string
{
    if (!is_string($value) || trim($value) === '') {
        throw new InvalidArgumentException(t('validation.required', ['field' => $label]));
    }
    $date = trim($value);
    $parsed = DateTimeImmutable::createFromFormat('!Y-m-d', $date);
    if ($parsed === false || $parsed->format('Y-m-d') !== $date) {
        throw new InvalidArgumentException(t('validation.date_format', ['field' => $label]));
    }
    return $date;
}

/**
 * Patrón de rama exigido por el modo guiado: feat/T-204-descripcion
 */
function validate_branch_name(mixed $value): string
{
    if (!is_string($value)) {
        throw new InvalidArgumentException(t('branch.required'));
    }
    $branch = trim($value);
    if (strlen($branch) > 120) {
        throw new InvalidArgumentException(t('branch.too_long'));
    }
    if (!preg_match('/^(feat|fix|docs|refactor|test)\/[A-Z]+-[0-9]+-[a-z0-9]+(?:-[a-z0-9]+)*$/', $branch)) {
        throw new InvalidArgumentException(t('branch.pattern'));
    }
    return $branch;
}

/** Nombre de rama base/destino sencillo (main, develop, release/1.0...). */
function validate_target_branch(mixed $value): string
{
    if (!is_string($value)) {
        throw new InvalidArgumentException(t('branch.target_required'));
    }
    $branch = trim($value);
    if ($branch === '' || strlen($branch) > 100 || !preg_match('/^[A-Za-z0-9][A-Za-z0-9._\/-]*$/', $branch)) {
        throw new InvalidArgumentException(t('branch.target_invalid'));
    }
    return $branch;
}

/**
 * Actualiza el modo de aprendizaje de un usuario respetando permisos y bloqueo docente.
 *
 * @throws AppException 403/404
 * @throws InvalidArgumentException 422
 */
function update_learning_mode(PDO $pdo, array $actor, int $targetId, string $mode, ?bool $lock = null): array
{
    if (!in_array($mode, ['guided', 'free'], true)) {
        throw new InvalidArgumentException(t('api.invalid_mode'));
    }

    $stmt = $pdo->prepare(
        'SELECT id, name, email, sprint_role, is_superadmin, learning_mode, mode_locked_by_teacher, assistant_enabled, daily_step, totp_enabled, session_version, created_at
         FROM users WHERE id = :id LIMIT 1'
    );
    $stmt->execute([':id' => $targetId]);
    $target = $stmt->fetch();
    if ($target === false) {
        throw new AppException(t('user.not_found'), 404);
    }

    $isTeacher = ($actor['sprint_role'] ?? '') === 'teacher';
    $isSelf = (int) $actor['id'] === $targetId;
    $isLocked = (int) $target['mode_locked_by_teacher'] === 1;

    if (!$isTeacher) {
        if (!$isSelf) {
            throw new AppException(t('mode.cannot_change_other'), 403);
        }
        if ($lock !== null) {
            throw new AppException(t('mode.only_teacher_lock'), 403);
        }
        if ($isLocked) {
            throw new AppException(t('mode.locked_by_teacher_api'), 403);
        }
        $upd = $pdo->prepare('UPDATE users SET learning_mode = :mode WHERE id = :id');
        $upd->execute([':mode' => $mode, ':id' => $targetId]);
    } else {
        if ($lock !== null) {
            $upd = $pdo->prepare(
                'UPDATE users SET learning_mode = :mode, mode_locked_by_teacher = :locked WHERE id = :id'
            );
            $upd->execute([
                ':mode' => $mode,
                ':locked' => $lock ? 1 : 0,
                ':id' => $targetId,
            ]);
        } else {
            $upd = $pdo->prepare('UPDATE users SET learning_mode = :mode WHERE id = :id');
            $upd->execute([':mode' => $mode, ':id' => $targetId]);
        }
    }

    $stmt->execute([':id' => $targetId]);
    return normalize_user($stmt->fetch() ?: $target);
}

/** ¿Puede el actor gestionar este ticket (moverlo, editarlo o asignárselo)? */
function can_manage_ticket(array $actor, array $ticket): bool
{
    if (($actor['sprint_role'] ?? '') === 'teacher') {
        return true;
    }
    if ($ticket['assignee_id'] === null) {
        return true;
    }
    return (int) $ticket['assignee_id'] === (int) $actor['id'];
}

/** Normaliza un sprint y calcula el día de jornada si está vigente. */
function normalize_sprint(array $sprint): array
{
    $today = new DateTimeImmutable('today');
    $start = new DateTimeImmutable((string) $sprint['starts_on']);
    $end = new DateTimeImmutable((string) $sprint['ends_on']);
    $day = null;
    if ($today >= $start && $today <= $end) {
        $day = $start->diff($today)->days + 1;
    }

    return [
        'id' => (int) $sprint['id'],
        'name' => (string) $sprint['name'],
        'goal' => $sprint['goal'],
        'starts_on' => (string) $sprint['starts_on'],
        'ends_on' => (string) $sprint['ends_on'],
        'status' => (string) $sprint['status'],
        'day' => $day,
    ];
}

/** Sprint activo y día de jornada calculado. */
function current_sprint(PDO $pdo): ?array
{
    $stmt = $pdo->query(
        "SELECT id, name, goal, starts_on, ends_on, status
         FROM sprints WHERE status = 'active' ORDER BY id DESC LIMIT 1"
    );
    $sprint = $stmt->fetch();
    if ($sprint === false) {
        return null;
    }

    return normalize_sprint($sprint);
}

/** Lista completa de sprints, del más reciente al más antiguo. */
function all_sprints(PDO $pdo): array
{
    $rows = $pdo->query(
        'SELECT id, name, goal, starts_on, ends_on, status FROM sprints ORDER BY id DESC'
    )->fetchAll();
    return array_map('normalize_sprint', $rows);
}

/** Registra un evento interno sin datos sensibles. */
function log_app(string $message): void
{
    error_log('[simulador] ' . $message);
}
