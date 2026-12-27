<?php
declare(strict_types=1);

/* app/public/register.php - Solicitud de alta (pendiente de aprobacion) */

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
    <meta name="description" content="<?php echo te('meta.register_desc'); ?>">
    <title><?php echo te('meta.register_title', ['app' => t('app.name')]); ?></title>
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
            <p class="eyebrow mono"><?php echo te('register.eyebrow'); ?></p>
            <h1><?php echo te('register.heading'); ?></h1>
            <p class="lead"><?php echo te('register.lead'); ?></p>

            <noscript><p class="alert alert-error"><?php echo te('login.noscript'); ?></p></noscript>
            <p class="alert alert-error" id="accountError" role="alert" tabindex="-1" hidden></p>
            <p class="alert alert-success" id="accountStatus" role="status" hidden></p>

            <form id="registerForm" action="api.php?action=register" method="post" accept-charset="UTF-8">
                <input type="hidden" name="csrf_token" value="<?php echo e($csrf); ?>">
                <div class="field">
                    <label for="regName"><?php echo te('register.name'); ?></label>
                    <input type="text" id="regName" name="name" required minlength="2" maxlength="100" autocomplete="name">
                </div>
                <div class="field">
                    <label for="regEmail"><?php echo te('register.email'); ?></label>
                    <input type="email" id="regEmail" name="email" required maxlength="160" autocomplete="email" inputmode="email" spellcheck="false">
                </div>
                <div class="field">
                    <label for="regPassword"><?php echo te('register.password'); ?></label>
                    <input type="password" id="regPassword" name="password" required minlength="10" maxlength="200" autocomplete="new-password" aria-describedby="regPasswordHint">
                    <p class="field-hint" id="regPasswordHint"><?php echo te('register.password_hint'); ?></p>
                </div>
                <div class="field">
                    <label for="regPasswordConfirm"><?php echo te('register.password_confirm'); ?></label>
                    <input type="password" id="regPasswordConfirm" name="password_confirm" required minlength="10" maxlength="200" autocomplete="new-password">
                </div>
                <button type="submit" class="btn btn-primary" id="accountSubmit">
                    <span class="btn-label"><?php echo te('register.submit'); ?></span>
                    <span aria-hidden="true">&#8594;</span>
                </button>
            </form>

            <p class="auth-links"><a href="login.php"><?php echo te('account.back_login'); ?></a></p>
        </main>

        <footer class="auth-foot">
            <p class="mono"><?php echo te('register.footer'); ?></p>
        </footer>
    </div>
</body>
</html>
