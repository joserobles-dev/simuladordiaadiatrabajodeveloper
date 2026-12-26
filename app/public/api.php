<?php
declare(strict_types=1);

/**
 * API REST del Simulador de Equipo Fullstack.
 * Todas las respuestas son JSON. Las mutaciones exigen token CSRF.
 */

require_once __DIR__ . '/../src/bootstrap.php';
require_once __DIR__ . '/../src/auth.php';
require_once __DIR__ . '/../src/reset.php';
require_once __DIR__ . '/../src/admin.php';

start_app_session();
init_locale();
send_security_headers('api');

$action = (isset($_GET['action']) && is_string($_GET['action'])) ? $_GET['action'] : '';
$method = strtoupper((string) ($_SERVER['REQUEST_METHOD'] ?? 'GET'));

function require_method(string $method, array $allowed): void
{
    if (!in_array($method, $allowed, true)) {
        header('Allow: ' . implode(', ', $allowed));
        json_response(['status' => 'error', 'message' => t('api.method_not_allowed')], 405);
    }
}

function normalize_ticket(array $t): array
{
    return [
        'id' => (int) $t['id'],
        'code' => (string) $t['code'],
        'sprint_id' => $t['sprint_id'] !== null ? (int) $t['sprint_id'] : null,
        'title' => (string) $t['title'],
        'acceptance_criteria' => $t['acceptance_criteria'] !== null ? (string) $t['acceptance_criteria'] : null,
        'status' => (string) $t['status'],
        'story_points' => (float) $t['story_points'],
        'assignee_id' => $t['assignee_id'] !== null ? (int) $t['assignee_id'] : null,
        'assignee_name' => $t['assignee_name'] ?? null,
        'branch_name' => $t['branch_name'] ?? null,
        'created_at' => $t['created_at'] ?? null,
    ];
}

function normalize_commit(array $c): array
{
    return [
        'id' => (int) $c['id'],
        'user_id' => (int) $c['user_id'],
        'author_name' => (string) $c['author_name'],
        'ticket_id' => $c['ticket_id'] !== null ? (int) $c['ticket_id'] : null,
        'ticket_code' => $c['ticket_code'] ?? null,
        'branch_name' => (string) $c['branch_name'],
        'message' => (string) $c['message'],
        'remote_sha' => $c['remote_sha'] ?? null,
        'synced_at' => $c['synced_at'] ?? null,
        'created_at' => $c['created_at'] ?? null,
    ];
}

function normalize_pr(array $p): array
{
    return [
        'id' => (int) $p['id'],
        'ticket_id' => (int) $p['ticket_id'],
        'ticket_code' => (string) $p['ticket_code'],
        'ticket_title' => (string) $p['ticket_title'],
        'author_id' => (int) $p['author_id'],
        'author_name' => (string) $p['author_name'],
        'source_branch' => (string) $p['source_branch'],
        'target_branch' => (string) $p['target_branch'],
        'summary' => (string) $p['summary'],
        'test_notes' => $p['test_notes'] !== null ? (string) $p['test_notes'] : null,
        'status' => (string) $p['status'],
        'created_at' => $p['created_at'] ?? null,
    ];
}

function normalize_checkin(array $c): array
{
    return [
        'id' => (int) $c['id'],
        'user_id' => (int) $c['user_id'],
        'author_name' => (string) $c['author_name'],
        'author_role' => (string) $c['author_role'],
        'checkin_date' => (string) $c['checkin_date'],
        'yesterday_text' => (string) $c['yesterday_text'],
        'today_text' => (string) $c['today_text'],
        'blocker_text' => $c['blocker_text'] !== null ? (string) $c['blocker_text'] : null,
        'blocked_ticket_id' => $c['blocked_ticket_id'] !== null ? (int) $c['blocked_ticket_id'] : null,
        'blocked_ticket_code' => $c['blocked_ticket_code'] ?? null,
        'created_at' => $c['created_at'] ?? null,
    ];
}

const TICKET_SELECT = 'SELECT t.id, t.code, t.sprint_id, t.title, t.acceptance_criteria, t.status,
    t.story_points, t.assignee_id, t.branch_name, t.created_at, u.name AS assignee_name
    FROM tickets t LEFT JOIN users u ON u.id = t.assignee_id';

function find_ticket(PDO $pdo, int $id): array
{
    $stmt = $pdo->prepare(TICKET_SELECT . ' WHERE t.id = :id LIMIT 1');
    $stmt->execute([':id' => $id]);
    $row = $stmt->fetch();
    if ($row === false) {
        throw new AppException(t('api.ticket_not_found'), 404);
    }
    return normalize_ticket($row);
}

const COMMIT_SELECT = 'SELECT c.id, c.user_id, u.name AS author_name, c.ticket_id, t.code AS ticket_code,
    c.branch_name, c.message, c.remote_sha, c.synced_at, c.created_at
    FROM local_commits c JOIN users u ON u.id = c.user_id LEFT JOIN tickets t ON t.id = c.ticket_id';

function find_commit(PDO $pdo, int $id): array
{
    $stmt = $pdo->prepare(COMMIT_SELECT . ' WHERE c.id = :id LIMIT 1');
    $stmt->execute([':id' => $id]);
    $row = $stmt->fetch();
    if ($row === false) {
        throw new AppException(t('api.commit_not_found'), 404);
    }
    return normalize_commit($row);
}

const PR_SELECT = 'SELECT p.id, p.ticket_id, t.code AS ticket_code, t.title AS ticket_title,
    p.author_id, u.name AS author_name, p.source_branch, p.target_branch, p.summary, p.test_notes,
    p.status, p.created_at
    FROM pull_requests p JOIN tickets t ON t.id = p.ticket_id JOIN users u ON u.id = p.author_id';

function find_pr(PDO $pdo, int $id): array
{
    $stmt = $pdo->prepare(PR_SELECT . ' WHERE p.id = :id LIMIT 1');
    $stmt->execute([':id' => $id]);
    $row = $stmt->fetch();
    if ($row === false) {
        throw new AppException(t('api.pr_not_found'), 404);
    }
    return normalize_pr($row);
}

function ticket_exists(PDO $pdo, int $id): bool
{
    $stmt = $pdo->prepare('SELECT 1 FROM tickets WHERE id = :id LIMIT 1');
    $stmt->execute([':id' => $id]);
    return $stmt->fetchColumn() !== false;
}

function user_exists(PDO $pdo, int $id): bool
{
    $stmt = $pdo->prepare('SELECT 1 FROM users WHERE id = :id LIMIT 1');
    $stmt->execute([':id' => $id]);
    return $stmt->fetchColumn() !== false;
}

function generate_ticket_code(PDO $pdo): string
{
    for ($i = 0; $i < 20; $i++) {
        $code = 'T-' . random_int(1000, 9999);
        $stmt = $pdo->prepare('SELECT 1 FROM tickets WHERE code = :code LIMIT 1');
        $stmt->execute([':code' => $code]);
        if ($stmt->fetchColumn() === false) {
            return $code;
        }
    }
    throw new RuntimeException(t('api.ticket_code_failed'));
}

function build_bootstrap_data(PDO $pdo, array $user): array
{
    $isTeacher = $user['sprint_role'] === 'teacher';

    $team = [];
    foreach ($pdo->query('SELECT id, name, email, sprint_role, is_superadmin, learning_mode, mode_locked_by_teacher, assistant_enabled, daily_step FROM users ORDER BY id') as $member) {
        if ($isTeacher) {
            $team[] = normalize_user($member + ['created_at' => null]);
        } else {
            $team[] = [
                'id' => (int) $member['id'],
                'name' => (string) $member['name'],
                'sprint_role' => (string) $member['sprint_role'],
            ];
        }
    }

    $tickets = [];
    foreach ($pdo->query(TICKET_SELECT . ' ORDER BY t.id DESC') as $row) {
        $tickets[] = normalize_ticket($row);
    }

    $today = date('Y-m-d');
    $checkinSelect = 'SELECT c.id, c.user_id, u.name AS author_name, u.sprint_role AS author_role,
        c.checkin_date, c.yesterday_text, c.today_text, c.blocker_text, c.blocked_ticket_id,
        t.code AS blocked_ticket_code, c.created_at
        FROM daily_checkins c JOIN users u ON u.id = c.user_id
        LEFT JOIN tickets t ON t.id = c.blocked_ticket_id';

    $stmt = $pdo->prepare($checkinSelect . ' WHERE c.user_id = :uid AND c.checkin_date = :day LIMIT 1');
    $stmt->execute([':uid' => (int) $user['id'], ':day' => $today]);
    $own = $stmt->fetch();
    $todayCheckin = $own !== false ? normalize_checkin($own) : null;

    $stmt = $pdo->prepare($checkinSelect . ' WHERE c.checkin_date = :day ORDER BY c.id ASC');
    $stmt->execute([':day' => $today]);
    $checkinsToday = array_map('normalize_checkin', $stmt->fetchAll());

    $commits = array_map(
        'normalize_commit',
        $pdo->query(COMMIT_SELECT . ' ORDER BY c.id DESC LIMIT 100')->fetchAll()
    );
    $prs = array_map(
        'normalize_pr',
        $pdo->query(PR_SELECT . ' ORDER BY p.id DESC LIMIT 100')->fetchAll()
    );

    $admin = null;
    if (((int) ($user['is_superadmin'] ?? 0)) === 1) {
        $adminUsers = [];
        $stmt = $pdo->query(
            'SELECT id, name, email, sprint_role, is_superadmin, learning_mode, mode_locked_by_teacher,
                    assistant_enabled, daily_step, session_version, created_at
             FROM users ORDER BY id'
        );
        foreach ($stmt->fetchAll() as $row) {
            $adminUsers[] = normalize_user($row);
        }
        $admin = [
            'users' => $adminUsers,
            'sprints' => all_sprints($pdo),
        ];
    }

    return [
        'user' => $user,
        'team' => $team,
        'sprint' => current_sprint($pdo),
        'tickets' => $tickets,
        'today_checkin' => $todayCheckin,
        'checkins_today' => $checkinsToday,
        'commits' => $commits,
        'pull_requests' => $prs,
        'today' => $today,
        'admin' => $admin,
    ];
}

try {
    switch ($action) {
        case 'login':
            require_method($method, ['POST']);
            verify_csrf();

            $email = trim((string) ($_POST['email'] ?? ''));
            $password = (string) ($_POST['password'] ?? '');

            if (login_is_throttled() || login_throttle_is_blocked($email)) {
                header('Retry-After: 900');
                usleep(200000);
                json_response(['status' => 'error', 'message' => t('api.login_throttled')], 429);
            }

            if ($email === '' || $password === '' || strlen($email) > 160 || strlen($password) > 200) {
                json_response(['status' => 'error', 'message' => t('api.credentials_missing')], 422);
            }

            if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
                record_login_failure();
                login_throttle_record($email);
                usleep(150000);
                json_response(['status' => 'error', 'message' => t('api.credentials_invalid')], 401);
            }

            $user = authenticate_user(db(), $email, $password);
            if ($user === null) {
                record_login_failure();
                login_throttle_record($email);
                usleep(150000);
                log_app('Login fallido');
                json_response(['status' => 'error', 'message' => t('api.credentials_invalid')], 401);
            }

            establish_user_session($user);
            login_throttle_clear($email);
            log_app('Login correcto: usuario #' . $user['id']);
            json_response(['status' => 'success', 'user' => $user]);

        case 'logout':
            require_method($method, ['POST']);
            verify_csrf();
            end_app_session();
            json_response(['status' => 'success', 'message' => t('api.session_closed')]);

        case 'bootstrap':
            require_method($method, ['GET']);
            $user = require_api_auth();
            json_response(['status' => 'success', 'data' => build_bootstrap_data(db(), $user)]);

        case 'set_mode':
            require_method($method, ['POST']);
            verify_csrf();
            $user = require_api_auth();
            $data = read_json_body();

            $mode = $data['mode'] ?? '';
            if (!is_string($mode)) {
                throw new InvalidArgumentException(t('api.invalid_mode'));
            }
            $targetId = array_key_exists('user_id', $data) && $data['user_id'] !== null
                ? require_positive_int($data['user_id'], t('field.user_id'))
                : (int) $user['id'];
            $lock = null;
            if (array_key_exists('lock', $data) && $data['lock'] !== null) {
                if (!is_bool($data['lock'])) {
                    throw new InvalidArgumentException(t('api.lock_boolean'));
                }
                $lock = $data['lock'];
            }

            $updated = update_learning_mode(db(), $user, $targetId, $mode, $lock);
            json_response(['status' => 'success', 'message' => t('api.mode_updated'), 'user' => $updated]);

        case 'set_assistant':
            require_method($method, ['POST']);
            verify_csrf();
            $user = require_api_auth();
            $data = read_json_body();

            if (!array_key_exists('enabled', $data) || !is_bool($data['enabled'])) {
                throw new InvalidArgumentException(t('api.assistant_boolean'));
            }
            $enabled = $data['enabled'] ? 1 : 0;
            $stmt = db()->prepare('UPDATE users SET assistant_enabled = :enabled WHERE id = :id');
            $stmt->execute([':enabled' => $enabled, ':id' => (int) $user['id']]);

            json_response(['status' => 'success', 'message' => t('api.assistant_updated'), 'enabled' => $enabled === 1]);

        case 'reset_database':
            require_method($method, ['POST']);
            verify_csrf();
            $user = require_api_auth();

            if (($user['sprint_role'] ?? '') !== 'teacher') {
                throw new AppException(t('api.reset_forbidden'), 403);
            }
            $data = read_json_body();
            if (!array_key_exists('confirm', $data) || $data['confirm'] !== true) {
                throw new InvalidArgumentException(t('api.reset_confirm_required'));
            }

            $config = app_config();
            $resetConfig = isset($config['reset']) && is_array($config['reset']) ? $config['reset'] : [];
            try {
                $result = reset_database_with_backup(db(), $resetConfig);
            } catch (Throwable $e) {
                log_app('Reinicio de BD fallido por docente #' . (int) $user['id'] . ': ' . $e->getMessage());
                throw $e;
            }

            // Invalida las sesiones del resto de usuarios y conserva la del
            // docente que ha ejecutado el reinicio (si su cuenta sigue existiendo).
            $epochRotated = false;
            try {
                $_SESSION['session_epoch'] = rotate_session_epoch();
                $epochRotated = true;
            } catch (Throwable $e) {
                log_app('No se pudo rotar la epoca de sesiones tras el reinicio: ' . $e->getMessage());
            }
            $newCsrf = rotate_csrf_token();

            log_app(
                'Reinicio de BD ejecutado por docente #' . (int) $user['id']
                . '; copia=' . $result['backup']['name']
                . '; tablas_esquema=' . (int) $result['tables']
                . '; seed=' . ($result['seeded'] ? '1' : '0')
                . '; usuarios_conservados=' . ($result['preserved_users'] ? '1' : '0')
                . '; sesiones_invalidadas=' . ($epochRotated ? '1' : '0')
            );

            json_response([
                'status' => 'success',
                'message' => t('api.database_reset', ['file' => $result['backup']['name']]),
                'backup' => $result['backup'],
                'tables' => $result['tables'],
                'seeded' => $result['seeded'],
                'preserved_users' => $result['preserved_users'],
                'sessions_revoked' => $epochRotated,
                'csrf_token' => $newCsrf,
            ]);

        case 'create_ticket':
            require_method($method, ['POST']);
            verify_csrf();
            $user = require_api_auth();
            $data = read_json_body();
            $pdo = db();

            $title = require_text($data['title'] ?? null, t('field.title'), 3, 180);
            $criteria = optional_text($data['acceptance_criteria'] ?? null, t('field.acceptance_criteria'), 2000);
            $points = 1.0;
            if (array_key_exists('story_points', $data) && $data['story_points'] !== null) {
                if (!is_numeric($data['story_points'])) {
                    throw new InvalidArgumentException(t('api.story_points_numeric'));
                }
                $points = round((float) $data['story_points'], 1);
                if ($points < 0.5 || $points > 50) {
                    throw new InvalidArgumentException(t('api.story_points_range'));
                }
            }
            $status = is_string($data['status'] ?? null) ? $data['status'] : 'todo';
            if (!in_array($status, ['backlog', 'todo'], true)) {
                throw new InvalidArgumentException(t('api.initial_status_invalid'));
            }
            $assigneeId = null;
            if (array_key_exists('assignee_id', $data) && $data['assignee_id'] !== null && $data['assignee_id'] !== '') {
                $assigneeId = require_positive_int($data['assignee_id'], t('field.assignee'));
                if (!user_exists($pdo, $assigneeId)) {
                    throw new InvalidArgumentException(t('api.assignee_not_found'));
                }
            }

            $code = generate_ticket_code($pdo);
            $stmt = $pdo->prepare(
                'INSERT INTO tickets (code, sprint_id, title, acceptance_criteria, status, story_points, assignee_id)
                 VALUES (:code, :sprint_id, :title, :criteria, :status, :points, :assignee_id)'
            );
            $sprint = current_sprint($pdo);
            $stmt->execute([
                ':code' => $code,
                ':sprint_id' => $sprint !== null ? $sprint['id'] : null,
                ':title' => $title,
                ':criteria' => $criteria,
                ':status' => $status,
                ':points' => $points,
                ':assignee_id' => $assigneeId,
            ]);
            $ticket = find_ticket($pdo, (int) $pdo->lastInsertId());
            json_response(['status' => 'success', 'message' => t('api.ticket_created', ['code' => $ticket['code']]), 'ticket' => $ticket], 201);

        case 'update_ticket':
            require_method($method, ['POST']);
            verify_csrf();
            $user = require_api_auth();
            $data = read_json_body();
            $pdo = db();

            $id = require_positive_int($data['id'] ?? null, t('field.id'));
            $ticket = find_ticket($pdo, $id);
            if (!can_manage_ticket($user, $ticket)) {
                throw new AppException(t('api.ticket_not_owned'), 403);
            }

            $sets = [];
            $params = [':id' => $id];

            if (array_key_exists('status', $data)) {
                $status = $data['status'];
                if (!is_string($status) || !in_array($status, valid_ticket_statuses(), true)) {
                    throw new InvalidArgumentException(t('api.ticket_status_invalid'));
                }
                assert_guided_progress($user, 1, t('api.guided_standup_moving'));
                $sets[] = 'status = :status';
                $params[':status'] = $status;
            }

            $assigneeProvided = array_key_exists('assignee_id', $data);
            if ($assigneeProvided) {
                $assignee = $data['assignee_id'];
                if ($assignee === null || $assignee === '') {
                    $assigneeId = null;
                } else {
                    $assigneeId = require_positive_int($assignee, t('field.assignee'));
                    if (!user_exists($pdo, $assigneeId)) {
                        throw new InvalidArgumentException(t('api.assignee_not_found'));
                    }
                }
                assert_guided_progress($user, 1, t('api.guided_standup_assign'));
                $sets[] = 'assignee_id = :assignee_id';
                $params[':assignee_id'] = $assigneeId;
            }

            if (array_key_exists('title', $data)) {
                $sets[] = 'title = :title';
                $params[':title'] = require_text($data['title'], t('field.title'), 3, 180);
            }
            if (array_key_exists('acceptance_criteria', $data)) {
                $sets[] = 'acceptance_criteria = :criteria';
                $params[':criteria'] = optional_text($data['acceptance_criteria'], t('field.acceptance_criteria'), 2000);
            }
            if (array_key_exists('story_points', $data)) {
                if (!is_numeric($data['story_points'])) {
                    throw new InvalidArgumentException(t('api.story_points_numeric'));
                }
                $points = round((float) $data['story_points'], 1);
                if ($points < 0.5 || $points > 50) {
                    throw new InvalidArgumentException(t('api.story_points_range'));
                }
                $sets[] = 'story_points = :points';
                $params[':points'] = $points;
            }

            if ($sets === []) {
                throw new InvalidArgumentException(t('api.no_changes'));
            }

            $stmt = $pdo->prepare('UPDATE tickets SET ' . implode(', ', $sets) . ' WHERE id = :id');
            $stmt->execute($params);

            $updated = find_ticket($pdo, $id);

            // Progresión del modo guiado: al trabajar un ticket asignado se avanza a "crear rama".
            if (
                $user['learning_mode'] === 'guided'
                && $user['daily_step'] === 'pick_ticket'
                && $updated['assignee_id'] === (int) $user['id']
                && in_array($updated['status'], ['in_progress', 'in_review'], true)
            ) {
                advance_guided_step($pdo, (int) $user['id'], 'pick_ticket', 'create_branch');
            }

            json_response(['status' => 'success', 'message' => t('api.ticket_updated', ['code' => $updated['code']]), 'ticket' => $updated]);

        case 'daily_checkin':
            require_method($method, ['POST']);
            verify_csrf();
            $user = require_api_auth();
            $data = read_json_body();
            $pdo = db();

            $yesterday = require_text($data['yesterday_text'] ?? null, t('field.yesterday'), 1, 2000);
            $todayText = require_text($data['today_text'] ?? null, t('field.today'), 1, 2000);
            $blocker = optional_text($data['blocker_text'] ?? null, t('field.blocker'), 2000);
            $blockedTicketId = null;
            if (array_key_exists('blocked_ticket_id', $data) && $data['blocked_ticket_id'] !== null && $data['blocked_ticket_id'] !== '') {
                $blockedTicketId = require_positive_int($data['blocked_ticket_id'], t('field.blocked_ticket'));
                if (!ticket_exists($pdo, $blockedTicketId)) {
                    throw new InvalidArgumentException(t('api.blocked_ticket_not_found'));
                }
            }

            $day = date('Y-m-d');
            $stmt = $pdo->prepare(
                'INSERT INTO daily_checkins (user_id, checkin_date, yesterday_text, today_text, blocker_text, blocked_ticket_id)
                 VALUES (:uid, :day, :yesterday, :today, :blocker, :blocked_ticket)
                 ON DUPLICATE KEY UPDATE
                    yesterday_text = VALUES(yesterday_text),
                    today_text = VALUES(today_text),
                    blocker_text = VALUES(blocker_text),
                    blocked_ticket_id = VALUES(blocked_ticket_id)'
            );
            $stmt->execute([
                ':uid' => (int) $user['id'],
                ':day' => $day,
                ':yesterday' => $yesterday,
                ':today' => $todayText,
                ':blocker' => $blocker,
                ':blocked_ticket' => $blockedTicketId,
            ]);

            advance_guided_step($pdo, (int) $user['id'], 'daily', 'pick_ticket');

            json_response(['status' => 'success', 'message' => t('api.standup_saved'), 'date' => $day]);

        case 'close_day':
            require_method($method, ['POST']);
            verify_csrf();
            $user = require_api_auth();
            $pdo = db();

            assert_guided_progress($user, 4, t('api.guided_close_day'));
            $stmt = $pdo->prepare("UPDATE users SET daily_step = 'completed' WHERE id = :id");
            $stmt->execute([':id' => (int) $user['id']]);

            json_response(['status' => 'success', 'message' => t('api.day_closed')]);

        case 'create_commit':
            require_method($method, ['POST']);
            verify_csrf();
            $user = require_api_auth();
            $data = read_json_body();
            $pdo = db();

            $branch = validate_branch_name($data['branch_name'] ?? null);
            $message = require_text($data['message'] ?? null, t('field.commit_message'), 3, 255);
            $ticketId = null;
            if (array_key_exists('ticket_id', $data) && $data['ticket_id'] !== null && $data['ticket_id'] !== '') {
                $ticketId = require_positive_int($data['ticket_id'], t('field.ticket'));
                if (!ticket_exists($pdo, $ticketId)) {
                    throw new InvalidArgumentException(t('api.ticket_selected_not_found'));
                }
            }

            assert_guided_progress($user, 2, t('api.guided_commit_before_ticket'));

            $stmt = $pdo->prepare(
                'INSERT INTO local_commits (user_id, ticket_id, branch_name, message)
                 VALUES (:uid, :ticket_id, :branch, :message)'
            );
            $stmt->execute([
                ':uid' => (int) $user['id'],
                ':ticket_id' => $ticketId,
                ':branch' => $branch,
                ':message' => $message,
            ]);
            $commitId = (int) $pdo->lastInsertId();
            if ($ticketId !== null) {
                $pdo->prepare('UPDATE tickets SET branch_name = :branch WHERE id = :id')
                    ->execute([':branch' => $branch, ':id' => $ticketId]);
            }

            advance_guided_step($pdo, (int) $user['id'], 'create_branch', 'open_pr');
            advance_guided_step($pdo, (int) $user['id'], 'commit_work', 'open_pr');

            $commit = find_commit($pdo, $commitId);
            json_response(['status' => 'success', 'message' => t('api.commit_saved'), 'commit' => $commit], 201);

        case 'sync_commit':
            require_method($method, ['POST']);
            verify_csrf();
            $user = require_api_auth();
            $data = read_json_body();
            $pdo = db();

            $id = require_positive_int($data['id'] ?? null, t('field.id'));
            $commit = find_commit($pdo, $id);
            if ($commit['user_id'] !== (int) $user['id'] && $user['sprint_role'] !== 'teacher') {
                throw new AppException(t('api.sync_commit_forbidden'), 403);
            }
            if ($commit['synced_at'] === null) {
                $stmt = $pdo->prepare('UPDATE local_commits SET synced_at = NOW(), remote_sha = :sha WHERE id = :id');
                $stmt->execute([':sha' => bin2hex(random_bytes(20)), ':id' => $id]);
                $commit = find_commit($pdo, $id);
            }
            json_response(['status' => 'success', 'message' => t('api.commit_synced'), 'commit' => $commit]);

        case 'create_pr':
            require_method($method, ['POST']);
            verify_csrf();
            $user = require_api_auth();
            $data = read_json_body();
            $pdo = db();

            $ticketId = require_positive_int($data['ticket_id'] ?? null, t('field.ticket'));
            if (!ticket_exists($pdo, $ticketId)) {
                throw new InvalidArgumentException(t('api.ticket_selected_not_found'));
            }
            $source = validate_branch_name($data['source_branch'] ?? null);
            $target = validate_target_branch($data['target_branch'] ?? 'main');
            $summary = require_text($data['summary'] ?? null, t('field.summary'), 3, 2000);
            $testNotes = optional_text($data['test_notes'] ?? null, t('field.test_notes'), 2000);

            assert_guided_progress($user, 3, t('api.guided_pr_before_commit'));

            $stmt = $pdo->prepare(
                'INSERT INTO pull_requests (ticket_id, author_id, source_branch, target_branch, summary, test_notes)
                 VALUES (:ticket_id, :author_id, :source, :target, :summary, :test_notes)'
            );
            $stmt->execute([
                ':ticket_id' => $ticketId,
                ':author_id' => (int) $user['id'],
                ':source' => $source,
                ':target' => $target,
                ':summary' => $summary,
                ':test_notes' => $testNotes,
            ]);
            $prId = (int) $pdo->lastInsertId();

            advance_guided_step($pdo, (int) $user['id'], 'open_pr', 'close_day');

            json_response(['status' => 'success', 'message' => t('api.pr_created'), 'pull_request' => find_pr($pdo, $prId)], 201);

        case 'update_pr':
            require_method($method, ['POST']);
            verify_csrf();
            $user = require_api_auth();
            $data = read_json_body();
            $pdo = db();

            $id = require_positive_int($data['id'] ?? null, t('field.id'));
            $pr = find_pr($pdo, $id);
            if ($pr['author_id'] !== (int) $user['id'] && $user['sprint_role'] !== 'teacher') {
                throw new AppException(t('api.pr_update_forbidden'), 403);
            }
            $status = $data['status'] ?? '';
            if (!is_string($status) || !in_array($status, valid_pr_statuses(), true)) {
                throw new InvalidArgumentException(t('api.pr_status_invalid'));
            }
            $pdo->prepare('UPDATE pull_requests SET status = :status WHERE id = :id')
                ->execute([':status' => $status, ':id' => $id]);

            json_response(['status' => 'success', 'message' => t('api.pr_updated'), 'pull_request' => find_pr($pdo, $id)]);

        case 'messages':
            require_method($method, ['GET']);
            require_api_auth();
            $channel = isset($_GET['channel']) && is_string($_GET['channel']) ? $_GET['channel'] : 'general';
            if (!in_array($channel, valid_channels(), true)) {
                throw new InvalidArgumentException(t('api.invalid_channel'));
            }
            $stmt = db()->prepare(
                'SELECT m.id, m.channel, m.user_id, u.name AS author_name, u.sprint_role AS author_role, m.body, m.created_at
                 FROM messages m JOIN users u ON u.id = m.user_id
                 WHERE m.channel = :channel ORDER BY m.id DESC LIMIT 100'
            );
            $stmt->execute([':channel' => $channel]);
            $messages = array_reverse($stmt->fetchAll());
            $items = array_map(static fn(array $m): array => [
                'id' => (int) $m['id'],
                'channel' => (string) $m['channel'],
                'user_id' => (int) $m['user_id'],
                'author_name' => (string) $m['author_name'],
                'author_role' => (string) $m['author_role'],
                'body' => (string) $m['body'],
                'created_at' => (string) $m['created_at'],
            ], $messages);
            json_response(['status' => 'success', 'channel' => $channel, 'messages' => $items]);

        case 'send_message':
            require_method($method, ['POST']);
            verify_csrf();
            $user = require_api_auth();
            $data = read_json_body();
            $pdo = db();

            $channel = $data['channel'] ?? 'general';
            if (!is_string($channel) || !in_array($channel, valid_channels(), true)) {
                throw new InvalidArgumentException(t('api.invalid_channel'));
            }
            $body = require_text($data['body'] ?? null, t('field.message'), 1, 1000);

            $stmt = $pdo->prepare('INSERT INTO messages (channel, user_id, body) VALUES (:channel, :uid, :body)');
            $stmt->execute([':channel' => $channel, ':uid' => (int) $user['id'], ':body' => $body]);
            $id = (int) $pdo->lastInsertId();
            $stmt = $pdo->prepare(
                'SELECT m.id, m.channel, m.user_id, u.name AS author_name, u.sprint_role AS author_role, m.body, m.created_at
                 FROM messages m JOIN users u ON u.id = m.user_id WHERE m.id = :id'
            );
            $stmt->execute([':id' => $id]);
            $m = $stmt->fetch();
            json_response([
                'status' => 'success',
                'message' => t('api.message_sent'),
                'message_item' => [
                    'id' => (int) $m['id'],
                    'channel' => (string) $m['channel'],
                    'user_id' => (int) $m['user_id'],
                    'author_name' => (string) $m['author_name'],
                    'author_role' => (string) $m['author_role'],
                    'body' => (string) $m['body'],
                    'created_at' => (string) $m['created_at'],
                ],
            ], 201);

        case 'admin_create_user':
            require_method($method, ['POST']);
            verify_csrf();
            $user = require_api_auth();
            require_superadmin($user);
            $data = read_json_body();
            $created = admin_create_user_account(db(), $data, (int) $user['id']);
            json_response([
                'status' => 'success',
                'message' => t('api.admin_user_created'),
                'user' => $created,
            ], 201);

        case 'admin_update_user':
            require_method($method, ['POST']);
            verify_csrf();
            $user = require_api_auth();
            require_superadmin($user);
            $data = read_json_body();
            $result = admin_update_user_account(db(), $data, (int) $user['id']);
            $message = $result['password_changed']
                ? t('api.admin_user_updated_password')
                : t('api.admin_user_updated');
            json_response([
                'status' => 'success',
                'message' => $message,
                'user' => $result['user'],
                'password_changed' => $result['password_changed'],
            ]);

        case 'admin_delete_user':
            require_method($method, ['POST']);
            verify_csrf();
            $user = require_api_auth();
            require_superadmin($user);
            $data = read_json_body();
            admin_delete_user_account(db(), $data, (int) $user['id']);
            json_response(['status' => 'success', 'message' => t('api.admin_user_deleted')]);

        case 'admin_create_sprint':
            require_method($method, ['POST']);
            verify_csrf();
            $user = require_api_auth();
            require_superadmin($user);
            $data = read_json_body();
            $sprint = admin_create_sprint(db(), $data, (int) $user['id']);
            json_response([
                'status' => 'success',
                'message' => t('api.admin_sprint_created'),
                'sprint' => $sprint,
            ], 201);

        case 'admin_activate_sprint':
            require_method($method, ['POST']);
            verify_csrf();
            $user = require_api_auth();
            require_superadmin($user);
            $data = read_json_body();
            $sprint = admin_activate_sprint(db(), $data, (int) $user['id']);
            json_response([
                'status' => 'success',
                'message' => t('api.admin_sprint_activated'),
                'sprint' => $sprint,
            ]);

        default:
            json_response(['status' => 'error', 'message' => t('api.action_unsupported')], 404);
    }
} catch (AppException $e) {
    json_response(['status' => 'error', 'message' => $e->getMessage()], $e->status);
} catch (InvalidArgumentException $e) {
    json_response(['status' => 'error', 'message' => $e->getMessage()], 422);
} catch (Throwable $e) {
    log_app('API error [' . $action . ']: ' . $e->getMessage() . ' @ ' . $e->getFile() . ':' . $e->getLine());
    json_response(['status' => 'error', 'message' => t('api.internal_error')], 500);
}
