<?php
declare(strict_types=1);

/* app/public/forgot.php - Solicitud de recuperacion de contrasena */

require_once __DIR__ . '/../src/bootstrap.php';

start_app_session();
init_locale();
send_security_headers('auth');

if (current_user() !== null) {
    header('Location: index.php', true, 302);
    exit;
}

$csrf = csrf_token();
?>
<!DOCTYPE html>
<html lang="<?php echo e(locale_bcp47()); ?>">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta name="description" content="<?php echo te('meta.forgot_desc'); ?>">
    <title><?php echo te('meta.forgot_title', ['app' => t('app.name')]); ?></title>
    <link rel="icon" type="image/svg+xml" href="assets/favicon.svg">
    <link rel="stylesheet" href="assets/css/auth.css">
    <script src="assets/js/i18n.js" defer></script>
    <script src="assets/js/account.js" defer></script>
</head>
<body>
    <a class="skip-link" href="#contenido"><?php echo te('skip.link'); ?></a>
    <div class="auth-shell">
        <header class="auth-top">
            <a class="back-link" href="login.php">
                <span class="brand-mark" aria-hidden="true">SF</span>
                <span><?php echo te('app.name'); ?></span>
            </a>
            <div class="auth-top-meta">
                <span class="mono"><?php echo te('account.top_label'); ?></span>
                <?php echo language_switcher(null, []); ?>
            </div>
        </header>

        <main id="contenido" class="auth-card" tabindex="-1">
            <p class="eyebrow mono"><?php echo te('forgot.eyebrow'); ?></p>
            <h1><?php echo te('forgot.heading'); ?></h1>
            <p class="lead"><?php echo te('forgot.lead'); ?></p>

            <noscript><p class="alert alert-error"><?php echo te('login.noscript'); ?></p></noscript>
            <p class="alert alert-error" id="accountError" role="alert" tabindex="-1" hidden></p>
            <p class="alert alert-success" id="accountStatus" role="status" hidden></p>

            <form id="forgotForm" action="api.php?action=password_reset_request" method="post" accept-charset="UTF-8">
                <input type="hidden" name="csrf_token" value="<?php echo e($csrf); ?>">
                <div class="field">
                    <label for="forgotEmail"><?php echo te('forgot.email'); ?></label>
                    <input type="email" id="forgotEmail" name="email" required maxlength="160" autocomplete="email" inputmode="email" spellcheck="false">
                </div>
                <button type="submit" class="btn btn-primary" id="accountSubmit">
                    <span class="btn-label"><?php echo te('forgot.submit'); ?></span>
                    <span aria-hidden="true">&#8594;</span>
                </button>
            </form>

            <p class="field-hint"><?php echo te('forgot.manual_hint'); ?></p>
            <p class="auth-links"><a href="login.php"><?php echo te('account.back_login'); ?></a></p>
        </main>

        <footer class="auth-foot">
            <p class="mono"><?php echo te('forgot.footer'); ?></p>
        </footer>
    </div>
</body>
</html>
