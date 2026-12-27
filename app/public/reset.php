<?php
declare(strict_types=1);

/* app/public/reset.php - Nueva contrasena con enlace de un solo uso */

require_once __DIR__ . '/../src/bootstrap.php';

start_app_session();
init_locale();
send_security_headers('auth');

$token = isset($_GET['token']) && is_string($_GET['token']) ? trim($_GET['token']) : '';
$validToken = password_reset_token_valid(db(), $token);
$csrf = csrf_token();
?>
<!DOCTYPE html>
<html lang="<?php echo e(locale_bcp47()); ?>">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta name="description" content="<?php echo te('meta.reset_desc'); ?>">
    <title><?php echo te('meta.reset_title', ['app' => t('app.name')]); ?></title>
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
            <p class="eyebrow mono"><?php echo te('reset_password.eyebrow'); ?></p>
            <h1><?php echo te('reset_password.heading'); ?></h1>
            <p class="lead"><?php echo te('reset_password.lead'); ?></p>

            <noscript><p class="alert alert-error"><?php echo te('login.noscript'); ?></p></noscript>
            <p class="alert alert-error" id="accountError" role="alert" tabindex="-1" hidden><?php echo $validToken ? '' : te('reset_password.token_invalid'); ?></p>
            <p class="alert alert-success" id="accountStatus" role="status" hidden></p>

            <?php if ($validToken): ?>
            <form id="resetForm" action="api.php?action=password_reset_complete" method="post" accept-charset="UTF-8">
                <input type="hidden" name="csrf_token" value="<?php echo e($csrf); ?>">
                <input type="hidden" name="token" value="<?php echo e($token); ?>">
                <div class="field">
                    <label for="resetPassword"><?php echo te('reset_password.password'); ?></label>
                    <input type="password" id="resetPassword" name="new_password" required minlength="10" maxlength="200" autocomplete="new-password" aria-describedby="resetPasswordHint">
                    <p class="field-hint" id="resetPasswordHint"><?php echo te('register.password_hint'); ?></p>
                </div>
                <div class="field">
                    <label for="resetPasswordConfirm"><?php echo te('reset_password.password_confirm'); ?></label>
                    <input type="password" id="resetPasswordConfirm" name="new_password_confirm" required minlength="10" maxlength="200" autocomplete="new-password">
                </div>
                <button type="submit" class="btn btn-primary" id="accountSubmit">
                    <span class="btn-label"><?php echo te('reset_password.submit'); ?></span>
                    <span aria-hidden="true">&#8594;</span>
                </button>
            </form>
            <?php else: ?>
            <p class="alert alert-error" role="alert"><?php echo te('reset_password.token_invalid'); ?></p>
            <?php endif; ?>

            <p class="auth-links"><a href="login.php"><?php echo te('account.back_login'); ?></a></p>
        </main>

        <footer class="auth-foot">
            <p class="mono"><?php echo te('reset_password.footer'); ?></p>
        </footer>
    </div>
</body>
</html>
