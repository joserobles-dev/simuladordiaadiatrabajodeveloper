<?php
declare(strict_types=1);

/**
 * Asistente web de primera instalación.
 *
 * Solo está operativo si:
 *  - existe un token de configuración (setup.token / SETUP_TOKEN) de >= 16 caracteres,
 *  - no existe el archivo de bloqueo (app/storage/setup.lock),
 *  - la base de datos todavía no tiene ningún usuario.
 *
 * Crea el esquema si no existe, la primera cuenta docente superadministradora
 * y un sprint activo. Después queda bloqueado de forma permanente.
 */

const SETUP_MIN_TOKEN_LENGTH = 16;
const SETUP_MAX_ATTEMPTS = 8;
const SETUP_ATTEMPT_WINDOW = 900;

function setup_lock_file(): string
{
    $config = app_config();
    $file = $config['setup']['lock_file'] ?? '';
    if (is_string($file) && $file !== '') {
        return $file;
    }
    return dirname(__DIR__) . '/storage/setup.lock';
}

/** Token configurado, o cadena vacía si falta o es demasiado corto. */
function setup_token(): string
{
    $config = app_config();
    $token = $config['setup']['token'] ?? '';
    if (!is_string($token)) {
        return '';
    }
    $token = trim($token);
    return strlen($token) >= SETUP_MIN_TOKEN_LENGTH ? $token : '';
}

function setup_lock_exists(): bool
{
    return is_file(setup_lock_file());
}

function setup_token_matches(mixed $input): bool
{
    $expected = setup_token();
    if ($expected === '' || !is_string($input)) {
        return false;
    }
    $given = trim($input);
    if ($given === '') {
        return false;
    }
    return hash_equals($expected, $given);
}

function setup_users_table_exists(PDO $pdo): bool
{
    $stmt = $pdo->query("SHOW TABLES LIKE 'users'");
    return $stmt !== false && $stmt->fetchColumn() !== false;
}

function setup_has_any_user(PDO $pdo): bool
{
    if (!setup_users_table_exists($pdo)) {
        return false;
    }
    $stmt = $pdo->query('SELECT 1 FROM users LIMIT 1');
    return $stmt !== false && $stmt->fetchColumn() !== false;
}

function setup_is_available(PDO $pdo): bool
{
    return setup_token() !== '' && !setup_lock_exists() && !setup_has_any_user($pdo);
}

/** @return int[] */
function setup_attempts_recent(): array
{
    start_app_session();
    $attempts = $_SESSION['setup_attempts'] ?? [];
    if (!is_array($attempts)) {
        $attempts = [];
    }
    $now = time();
    $recent = [];
    foreach ($attempts as $ts) {
        if (is_int($ts) && ($now - $ts) < SETUP_ATTEMPT_WINDOW) {
            $recent[] = $ts;
        }
    }
    $_SESSION['setup_attempts'] = $recent;
    return $recent;
}

function setup_is_throttled(): bool
{
    return count(setup_attempts_recent()) >= SETUP_MAX_ATTEMPTS;
}

function setup_record_failure(): void
{
    $attempts = setup_attempts_recent();
    $attempts[] = time();
    $_SESSION['setup_attempts'] = $attempts;
}

function setup_clear_failures(): void
{
    start_app_session();
    unset($_SESSION['setup_attempts']);
}

/**
 * Ejecuta las sentencias CREATE TABLE del esquema (idempotente).
 *
 * @return int número de sentencias ejecutadas
 */
function setup_install_schema(PDO $pdo): int
{
    require_once __DIR__ . '/reset.php';

    $config = app_config();
    $schemaFile = $config['reset']['schema_file'] ?? '';
    if (!is_string($schemaFile) || $schemaFile === '') {
        $schemaFile = dirname(__DIR__) . '/sql/schema.sql';
    }
    if (!is_file($schemaFile) || !is_readable($schemaFile)) {
        throw new RuntimeException('No se puede leer el esquema de la base de datos.');
    }
    $sql = file_get_contents($schemaFile);
    if (!is_string($sql) || trim($sql) === '') {
        throw new RuntimeException('El esquema de la base de datos está vacío.');
    }

    $executed = 0;
    foreach (split_sql_script($sql) as $statement) {
        if (preg_match('/^\s*CREATE\s+TABLE\s+/i', $statement) !== 1) {
            continue;
        }
        $pdo->exec($statement);
        $executed++;
    }
    if ($executed === 0) {
        throw new RuntimeException('El esquema no contiene tablas CREATE TABLE.');
    }
    return $executed;
}

/**
 * Crea el esquema (si falta), la cuenta superadministradora y el sprint activo.
 * Serializa la operación con un bloqueo de la base de datos y comprueba de
 * nuevo que no haya usuarios antes de insertar.
 *
 * @param array{name:string,email:string,password:string,sprint_name:string,sprint_goal:?string,starts_on:string,ends_on:string} $data
 * @return array{user_id:int,sprint_id:int,tables:int}
 */
function setup_create_installation(PDO $pdo, array $data): array
{
    $dbName = (string) (app_config()['db']['name'] ?? 'simulador');
    $lockName = 'simulador_setup_' . substr(hash('sha256', $dbName), 0, 24);
    $lockStmt = $pdo->prepare('SELECT GET_LOCK(:name, 10)');
    $lockStmt->execute([':name' => $lockName]);
    if ((int) $lockStmt->fetchColumn() !== 1) {
        throw new AppException(t('setup.error_busy'), 503);
    }

    try {
        $tables = setup_install_schema($pdo);

        $hash = password_hash($data['password'], PASSWORD_DEFAULT);
        if (!is_string($hash)) {
            throw new RuntimeException('No se pudo generar el hash de la contraseña.');
        }

        $pdo->beginTransaction();
        try {
            $existing = $pdo->query('SELECT id FROM users LIMIT 1 FOR UPDATE')->fetchColumn();
            if ($existing !== false) {
                $pdo->rollBack();
                throw new AppException(t('setup.error_unavailable'), 404);
            }

            $insertUser = $pdo->prepare(
                "INSERT INTO users
                    (name, email, password_hash, sprint_role, is_superadmin, learning_mode, mode_locked_by_teacher, assistant_enabled, daily_step)
                 VALUES
                    (:name, :email, :hash, 'teacher', 1, 'free', 0, 1, 'daily')"
            );
            $insertUser->execute([
                ':name' => $data['name'],
                ':email' => $data['email'],
                ':hash' => $hash,
            ]);
            $userId = (int) $pdo->lastInsertId();

            $insertSprint = $pdo->prepare(
                "INSERT INTO sprints (name, goal, starts_on, ends_on, status)
                 VALUES (:name, :goal, :starts_on, :ends_on, 'active')"
            );
            $insertSprint->execute([
                ':name' => $data['sprint_name'],
                ':goal' => $data['sprint_goal'],
                ':starts_on' => $data['starts_on'],
                ':ends_on' => $data['ends_on'],
            ]);
            $sprintId = (int) $pdo->lastInsertId();

            $pdo->commit();
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }

        $lockFile = setup_lock_file();
        $dir = dirname($lockFile);
        if (!is_dir($dir) && !@mkdir($dir, 0700, true) && !is_dir($dir)) {
            log_app('Aviso: no se pudo crear el directorio del bloqueo de instalación.');
        }
        if (@file_put_contents($lockFile, date('c') . "\n", LOCK_EX) === false) {
            log_app('Aviso: no se pudo escribir el bloqueo de instalación (la tabla users ya impide repetirla).');
        } else {
            @chmod($lockFile, 0600);
        }

        try {
            rotate_session_epoch();
        } catch (Throwable $e) {
            log_app('Aviso: no se pudo rotar la época de sesiones tras la instalación: ' . $e->getMessage());
        }

        log_app(
            'Primera instalación completada: usuario #' . $userId . ' (superadmin), sprint #' . $sprintId
            . ', tablas=' . $tables
        );

        return ['user_id' => $userId, 'sprint_id' => $sprintId, 'tables' => $tables];
    } finally {
        try {
            $release = $pdo->prepare('SELECT RELEASE_LOCK(:name)');
            $release->execute([':name' => $lockName]);
        } catch (Throwable $e) {
            log_app('Aviso: no se pudo liberar el bloqueo de instalación: ' . $e->getMessage());
        }
    }
}
