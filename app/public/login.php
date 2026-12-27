<?php
declare(strict_types=1);

/* app/public/login.php — Acceso al Simulador de Equipo Fullstack */

require_once __DIR__ . '/../src/bootstrap.php';

start_app_session();
init_locale();
send_security_headers('auth');

// Si ya hay sesión activa, entrar directamente al panel.
if (current_user() !== null) {
    header('Location: index.php', true, 302);
    exit;
}

$csrf = csrf_token();
$rol = isset($_GET['rol']) && is_string($_GET['rol']) ? $_GET['rol'] : '';
$esDocente = $rol === 'docente';
$esProduccion = (app_config()['environment'] ?? 'development') === 'production';
$langQuery = $rol !== '' ? ['rol' => $rol] : [];
?>
<!DOCTYPE html>
<html lang="<?php echo e(locale_bcp47()); ?>">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta name="description" content="<?php echo te('meta.login_desc'); ?>">
    <title><?php echo te('meta.login_title', ['app' => t('app.name')]); ?></title>
    <link rel="icon" type="image/svg+xml" href="assets/favicon.svg">
    <link rel="stylesheet" href="assets/css/auth.css">
    <script src="assets/js/i18n.js" defer></script>
    <script src="assets/js/login.js" defer></script>
</head>
<body>
    <a class="skip-link" href="#contenido"><?php echo te('skip.link'); ?></a>

    <div class="auth-shell">
        <header class="auth-top">
            <a class="back-link" href="../../">
                <span class="brand-mark" aria-hidden="true">SF</span>
                <span><?php echo te('app.name'); ?></span>
            </a>
            <div class="auth-top-meta">
                <span class="mono"><?php echo te('login.top_label'); ?></span>
                <?php echo language_switcher(null, $langQuery); ?>
            </div>
        </header>

        <main id="contenido" class="auth-card" tabindex="-1">
            <p class="eyebrow mono"><?php echo te($esDocente ? 'login.eyebrow_teacher' : 'login.eyebrow_student'); ?></p>
            <h1><?php echo te('login.heading'); ?></h1>
            <p class="lead"><?php echo te('login.lead'); ?></p>

            <?php if (isset($_GET['installed']) && $_GET['installed'] === '1'): ?>
            <p class="alert alert-success" role="status"><?php echo te('login.installed'); ?></p>
            <?php endif; ?>

            <noscript>
                <p class="alert alert-error"><?php echo te('login.noscript'); ?></p>
            </noscript>

            <p class="alert alert-error" id="loginError" role="alert" tabindex="-1" hidden></p>

            <form id="loginForm" action="api.php?action=login" method="post" accept-charset="UTF-8">
                <input type="hidden" name="csrf_token" value="<?php echo e($csrf); ?>">

                <div id="loginCredentials">
                <div class="field">
                    <label for="email"><?php echo te('login.email'); ?></label>
                    <input
                        type="email"
                        id="email"
                        name="email"
                        required
                        maxlength="160"
                        autocomplete="username"
                        inputmode="email"
                        spellcheck="false"
                        placeholder="<?php echo e(te('login.email_placeholder')); ?>"
                        aria-describedby="emailHint"
                    >
                    <p class="field-hint" id="emailHint"><?php echo te('login.email_hint'); ?></p>
                </div>

                <div class="field">
                    <div class="label-row">
                        <label for="password"><?php echo te('login.password'); ?></label>
                        <button type="button" class="link-button" id="togglePassword" aria-controls="password" aria-pressed="false"><?php echo te('login.show_password'); ?></button>
                    </div>
                    <input
                        type="password"
                        id="password"
                        name="password"
                        required
                        maxlength="200"
                        autocomplete="current-password"
                        placeholder="••••••••"
                    >
                </div>
                </div>

                <div id="mfaFields" hidden>
                    <div class="field">
                        <label for="mfaCode"><?php echo te('login.mfa_label'); ?></label>
                        <input
                            type="text"
                            id="mfaCode"
                            name="code"
                            maxlength="40"
                            autocomplete="one-time-code"
                            inputmode="text"
                            spellcheck="false"
                            aria-describedby="mfaHint"
                        >
                        <p class="field-hint" id="mfaHint"><?php echo te('login.mfa_hint'); ?></p>
                    </div>
                    <p><button type="button" class="link-button" id="mfaBack"><?php echo te('login.mfa_back'); ?></button></p>
                </div>

                <button type="submit" class="btn btn-primary" id="loginSubmit">
                    <span class="btn-label"><?php echo te('login.submit'); ?></span>
                    <span aria-hidden="true">→</span>
                </button>
            </form>

            <p class="auth-links">
                <a href="register.php"><?php echo te('login.register_link'); ?></a>
                <a href="forgot.php"><?php echo te('login.forgot_link'); ?></a>
            </p>

            <?php if (!$esProduccion): ?>
            <details class="demo-accounts"<?php echo $esDocente ? '' : ' open'; ?>>
                <summary><?php echo te('login.demo_summary'); ?></summary>
                <div class="accounts-wrap">
                    <table>
                        <caption class="sr-only"><?php echo te('login.demo_caption'); ?></caption>
                        <thead>
                            <tr>
                                <th scope="col"><?php echo te('login.demo_role'); ?></th>
                                <th scope="col"><?php echo te('login.demo_email'); ?></th>
                                <th scope="col"><?php echo te('login.demo_password'); ?></th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr>
                                <td><?php echo te('role.teacher'); ?></td>
                                <td><code>admin@alumno.com</code></td>
                                <td><code>admin123</code></td>
                            </tr>
                            <tr>
                                <td><?php echo te('login.demo_student'); ?></td>
                                <td><code>juan.perez@alumno.com</code></td>
                                <td><code>juan123</code></td>
                            </tr>
                            <tr>
                                <td><?php echo te('login.demo_student'); ?></td>
                                <td><code>juan.dev@empresa.com</code></td>
                                <td><code>devJuanPass</code></td>
                            </tr>
                        </tbody>
                    </table>
                </div>
                <p class="field-hint"><?php echo te('login.demo_note'); ?></p>
            </details>
            <?php endif; ?>
        </main>

        <footer class="auth-foot">
            <p class="mono"><?php echo te('login.footer'); ?></p>
        </footer>
    </div>
</body>
</html>
