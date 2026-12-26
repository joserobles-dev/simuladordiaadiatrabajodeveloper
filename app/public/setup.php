<?php
declare(strict_types=1);

/* app/public/setup.php - Asistente web de primera instalación */

require_once __DIR__ . '/../src/bootstrap.php';
require_once __DIR__ . '/../src/setup.php';

start_app_session();
init_locale();
send_security_headers('auth');

$today = new DateTimeImmutable('today');
$values = [
    'name' => '',
    'email' => '',
    'sprint_name' => '',
    'sprint_goal' => '',
    'starts_on' => $today->format('Y-m-d'),
    'ends_on' => $today->modify('+14 days')->format('Y-m-d'),
];
$errors = [];
$globalErrors = [];
$mode = 'form';
$status = 200;
$method = strtoupper((string) ($_SERVER['REQUEST_METHOD'] ?? 'GET'));

$token = setup_token();
$lockExists = setup_lock_exists();
if ($token === '' || $lockExists) {
    $mode = 'unavailable';
    $status = 404;
    if ($token === '' && !$lockExists) {
        log_app('setup.php: falta un token de instalación válido (setup.token / SETUP_TOKEN, mínimo ' . SETUP_MIN_TOKEN_LENGTH . ' caracteres).');
    }
} else {
    try {
        $pdo = db();
    } catch (Throwable $e) {
        $mode = 'db_error';
        $status = 503;
        log_app('setup.php: no se pudo conectar con la base de datos: ' . $e->getMessage());
        $pdo = null;
    }

    if ($pdo instanceof PDO) {
        try {
            if (setup_has_any_user($pdo)) {
                $mode = 'unavailable';
                $status = 404;
            }
        } catch (Throwable $e) {
            $mode = 'db_error';
            $status = 503;
            log_app('setup.php: error comprobando usuarios existentes: ' . $e->getMessage());
        }
    }
}

if ($mode === 'form' && $method === 'POST') {
    if (!empty($_POST)) {
        foreach (['name', 'email', 'sprint_name', 'sprint_goal', 'starts_on', 'ends_on'] as $field) {
            if (isset($_POST[$field]) && is_string($_POST[$field])) {
                $values[$field] = trim($_POST[$field]);
            }
        }
    }

    $expectedCsrf = $_SESSION['csrf_token'] ?? '';
    $sentCsrf = $_POST['csrf_token'] ?? '';
    if (!is_string($expectedCsrf) || $expectedCsrf === '' || !is_string($sentCsrf) || !hash_equals($expectedCsrf, $sentCsrf)) {
        $mode = 'form';
        $status = 403;
        $globalErrors[] = t('setup.error_csrf');
    } elseif (setup_is_throttled()) {
        $status = 429;
        $globalErrors[] = t('setup.error_throttled');
    } elseif (!setup_token_matches($_POST['setup_token'] ?? null)) {
        setup_record_failure();
        log_app('setup.php: intento con token de instalación incorrecto');
        $status = 403;
        $errors['setup_token'] = t('setup.error_token');
    } else {
        $clean = [];
        $requiredText = [
            'name' => ['field.name', 2, 100],
            'sprint_name' => ['field.sprint_name', 2, 100],
        ];
        foreach ($requiredText as $field => [$key, $min, $max]) {
            try {
                $clean[$field] = require_text($_POST[$field] ?? null, t($key), $min, $max);
            } catch (InvalidArgumentException $e) {
                $errors[$field] = $e->getMessage();
            }
        }

        try {
            $clean['email'] = require_email($_POST['email'] ?? null, t('field.email'));
        } catch (InvalidArgumentException $e) {
            $errors['email'] = $e->getMessage();
        }

        $password = null;
        try {
            $password = require_new_password($_POST['password'] ?? null, t('field.password'));
            $clean['password'] = $password;
        } catch (InvalidArgumentException $e) {
            $errors['password'] = $e->getMessage();
        }
        if (!isset($errors['password'])) {
            $confirm = $_POST['password_confirm'] ?? null;
            if (!is_string($confirm) || !hash_equals((string) $password, $confirm)) {
                $errors['password_confirm'] = t('setup.error_password_mismatch');
            }
        }

        try {
            $clean['sprint_goal'] = optional_text($_POST['sprint_goal'] ?? null, t('field.sprint_goal'), 2000);
        } catch (InvalidArgumentException $e) {
            $errors['sprint_goal'] = $e->getMessage();
        }

        foreach (['starts_on' => 'field.starts_on', 'ends_on' => 'field.ends_on'] as $field => $key) {
            try {
                $clean[$field] = require_iso_date($_POST[$field] ?? null, t($key));
            } catch (InvalidArgumentException $e) {
                $errors[$field] = $e->getMessage();
            }
        }
        if (!isset($errors['starts_on']) && !isset($errors['ends_on']) && $clean['ends_on'] < $clean['starts_on']) {
            $errors['ends_on'] = t('validation.date_order', ['field' => t('field.ends_on')]);
        }

        if ($errors === []) {
            try {
                setup_create_installation($pdo, [
                    'name' => $clean['name'],
                    'email' => $clean['email'],
                    'password' => $clean['password'],
                    'sprint_name' => $clean['sprint_name'],
                    'sprint_goal' => $clean['sprint_goal'],
                    'starts_on' => $clean['starts_on'],
                    'ends_on' => $clean['ends_on'],
                ]);
                setup_clear_failures();
                header('Location: login.php?installed=1', true, 303);
                exit;
            } catch (AppException $e) {
                if ($e->status === 404) {
                    $mode = 'unavailable';
                    $status = 404;
                } else {
                    $status = $e->status >= 400 ? $e->status : 503;
                    $globalErrors[] = $e->getMessage();
                }
            } catch (Throwable $e) {
                $status = 500;
                $globalErrors[] = t('setup.error_generic');
                log_app('setup.php: fallo creando la instalación: ' . $e->getMessage() . ' @ ' . $e->getFile() . ':' . $e->getLine());
            }
        } else {
            $status = 422;
        }
    }
}

http_response_code($status);
$errorSummary = array_values(array_unique(array_merge($globalErrors, array_values($errors))));
$invalid = static fn(string $field): string => isset($errors[$field]) ? ' aria-invalid="true" aria-describedby="err-' . $field . '"' : '';
?>
<!DOCTYPE html>
<html lang="<?php echo e(locale_bcp47()); ?>">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta name="robots" content="noindex, nofollow">
    <meta name="description" content="<?php echo te('meta.setup_desc'); ?>">
    <title><?php echo te('meta.setup_title', ['app' => t('app.name')]); ?></title>
    <link rel="icon" type="image/svg+xml" href="assets/favicon.svg">
    <link rel="stylesheet" href="assets/css/auth.css">
</head>
<body>
    <a class="skip-link" href="#contenido"><?php echo te('skip.link'); ?></a>

    <div class="auth-shell setup-shell">
        <header class="auth-top">
            <a class="back-link" href="../../">
                <span class="brand-mark" aria-hidden="true">SF</span>
                <span><?php echo te('app.name'); ?></span>
            </a>
            <div class="auth-top-meta">
                <span class="mono"><?php echo te('setup.top_label'); ?></span>
                <?php echo language_switcher(null, [], 'lang-switch'); ?>
            </div>
        </header>

        <?php if ($mode === 'unavailable'): ?>
        <main id="contenido" class="auth-card" tabindex="-1">
            <p class="eyebrow mono"><?php echo te('setup.eyebrow'); ?></p>
            <h1><?php echo te('setup.unavailable_title'); ?></h1>
            <p class="lead"><?php echo te('setup.unavailable_lead'); ?></p>
            <p><a class="btn btn-primary" href="login.php"><span><?php echo te('setup.back_login'); ?></span><span aria-hidden="true">&rarr;</span></a></p>
        </main>
        <?php elseif ($mode === 'db_error'): ?>
        <main id="contenido" class="auth-card" tabindex="-1">
            <p class="eyebrow mono"><?php echo te('setup.eyebrow'); ?></p>
            <h1><?php echo te('setup.db_error_title'); ?></h1>
            <p class="lead"><?php echo te('setup.db_error_lead'); ?></p>
            <p><a class="btn btn-primary" href="setup.php"><span><?php echo te('setup.retry'); ?></span><span aria-hidden="true">&rarr;</span></a></p>
        </main>
        <?php else: ?>
        <main id="contenido" class="auth-card" tabindex="-1">
            <p class="eyebrow mono"><?php echo te('setup.eyebrow'); ?></p>
            <h1><?php echo te('setup.heading'); ?></h1>
            <p class="lead"><?php echo te('setup.lead'); ?></p>

            <?php if ($errorSummary !== []): ?>
            <div class="alert alert-error" id="setupErrors" role="alert" tabindex="-1">
                <p class="alert-title"><?php echo te('setup.errors_title'); ?></p>
                <ul>
                    <?php foreach ($errorSummary as $message): ?>
                    <li><?php echo e($message); ?></li>
                    <?php endforeach; ?>
                </ul>
            </div>
            <?php endif; ?>

            <form method="post" action="setup.php" accept-charset="UTF-8">
                <input type="hidden" name="csrf_token" value="<?php echo e(csrf_token()); ?>">

                <div class="field">
                    <label for="setupToken"><?php echo te('setup.token'); ?></label>
                    <input
                        type="password"
                        id="setupToken"
                        name="setup_token"
                        required
                        maxlength="200"
                        autocomplete="off"
                        spellcheck="false"
                        aria-describedby="setupTokenHint<?php echo isset($errors['setup_token']) ? ' err-setup_token' : ''; ?>"
                        <?php echo isset($errors['setup_token']) ? 'aria-invalid="true"' : ''; ?>
                    >
                    <p class="field-hint" id="setupTokenHint"><?php echo te('setup.token_hint'); ?></p>
                    <?php if (isset($errors['setup_token'])): ?>
                    <p class="field-hint field-error" id="err-setup_token"><?php echo e($errors['setup_token']); ?></p>
                    <?php endif; ?>
                </div>

                <h2 class="setup-section-title"><?php echo te('setup.owner_title'); ?></h2>
                <div class="auth-grid">
                    <div class="field">
                        <label for="setupName"><?php echo te('setup.name'); ?></label>
                        <input type="text" id="setupName" name="name" required minlength="2" maxlength="100" autocomplete="name" value="<?php echo e($values['name']); ?>"<?php echo $invalid('name'); ?>>
                        <?php if (isset($errors['name'])): ?><p class="field-hint field-error" id="err-name"><?php echo e($errors['name']); ?></p><?php endif; ?>
                    </div>
                    <div class="field">
                        <label for="setupEmail"><?php echo te('setup.email'); ?></label>
                        <input type="email" id="setupEmail" name="email" required maxlength="160" autocomplete="username" inputmode="email" spellcheck="false" value="<?php echo e($values['email']); ?>"<?php echo $invalid('email'); ?>>
                        <?php if (isset($errors['email'])): ?><p class="field-hint field-error" id="err-email"><?php echo e($errors['email']); ?></p><?php endif; ?>
                    </div>
                    <div class="field">
                        <label for="setupPassword"><?php echo te('setup.password'); ?></label>
                        <input type="password" id="setupPassword" name="password" required minlength="10" maxlength="200" autocomplete="new-password" aria-describedby="setupPasswordHint<?php echo isset($errors['password']) ? ' err-password' : ''; ?>"<?php echo isset($errors['password']) ? ' aria-invalid="true"' : ''; ?>>
                        <p class="field-hint" id="setupPasswordHint"><?php echo te('setup.password_hint'); ?></p>
                        <?php if (isset($errors['password'])): ?><p class="field-hint field-error" id="err-password"><?php echo e($errors['password']); ?></p><?php endif; ?>
                    </div>
                    <div class="field">
                        <label for="setupPasswordConfirm"><?php echo te('setup.password_confirm'); ?></label>
                        <input type="password" id="setupPasswordConfirm" name="password_confirm" required minlength="10" maxlength="200" autocomplete="new-password"<?php echo $invalid('password_confirm'); ?>>
                        <?php if (isset($errors['password_confirm'])): ?><p class="field-hint field-error" id="err-password_confirm"><?php echo e($errors['password_confirm']); ?></p><?php endif; ?>
                    </div>
                </div>

                <h2 class="setup-section-title"><?php echo te('setup.sprint_title'); ?></h2>
                <div class="auth-grid">
                    <div class="field">
                        <label for="setupSprintName"><?php echo te('setup.sprint_name'); ?></label>
                        <input type="text" id="setupSprintName" name="sprint_name" required minlength="2" maxlength="100" value="<?php echo e($values['sprint_name']); ?>"<?php echo $invalid('sprint_name'); ?>>
                        <?php if (isset($errors['sprint_name'])): ?><p class="field-hint field-error" id="err-sprint_name"><?php echo e($errors['sprint_name']); ?></p><?php endif; ?>
                    </div>
                    <div class="field">
                        <label for="setupSprintGoal"><?php echo te('setup.sprint_goal'); ?> <span class="optional"><?php echo te('common.optional'); ?></span></label>
                        <input type="text" id="setupSprintGoal" name="sprint_goal" maxlength="2000" value="<?php echo e($values['sprint_goal']); ?>"<?php echo $invalid('sprint_goal'); ?>>
                        <?php if (isset($errors['sprint_goal'])): ?><p class="field-hint field-error" id="err-sprint_goal"><?php echo e($errors['sprint_goal']); ?></p><?php endif; ?>
                    </div>
                    <div class="field">
                        <label for="setupStart"><?php echo te('setup.starts_on'); ?></label>
                        <input type="date" id="setupStart" name="starts_on" required value="<?php echo e($values['starts_on']); ?>"<?php echo $invalid('starts_on'); ?>>
                        <?php if (isset($errors['starts_on'])): ?><p class="field-hint field-error" id="err-starts_on"><?php echo e($errors['starts_on']); ?></p><?php endif; ?>
                    </div>
                    <div class="field">
                        <label for="setupEnd"><?php echo te('setup.ends_on'); ?></label>
                        <input type="date" id="setupEnd" name="ends_on" required value="<?php echo e($values['ends_on']); ?>"<?php echo $invalid('ends_on'); ?>>
                        <?php if (isset($errors['ends_on'])): ?><p class="field-hint field-error" id="err-ends_on"><?php echo e($errors['ends_on']); ?></p><?php endif; ?>
                    </div>
                </div>

                <button type="submit" class="btn btn-primary" id="setupSubmit">
                    <span><?php echo te('setup.submit'); ?></span>
                    <span aria-hidden="true">&rarr;</span>
                </button>
                <p class="field-hint"><?php echo te('setup.blocked_after'); ?></p>
            </form>
        </main>
        <?php endif; ?>

        <footer class="auth-foot">
            <p class="mono"><?php echo te('setup.footer'); ?></p>
        </footer>
    </div>
</body>
</html>
