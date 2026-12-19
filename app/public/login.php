<?php
/* app/public/login.php */
/* Punto de entrada del login */

require_once __DIR__ . '/../src/bootstrap.php';

$userData = getUserSessionData();

// Redirigir si ya está logueado
if (!empty($userData?['id'])) {
    $_SESSION['redirect'] ??= '/app/public/index.php?page=dashboard';
    $userData = null;
}

?>
<!DOCTYPE html>
<html lang="es">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Login - Simulador de Equipo Fullstack</title>
    <style>
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background-color: #f8fafc; }
        .login-container { max-width: 400px; margin: 50px auto; padding: 20px; text-align: center; }
        .login-box { background-color: white; padding: 30px; border-radius: 10px; box-shadow: 0 2px 10px rgba(0,0,0,0.1); }
        h2 { margin-top: 0; color: #1e293b; }
        .form-group { margin-bottom: 15px; text-align: left; }
        label { display: block; margin-bottom: 5px; font-weight: 600; color: #475569; }
        input[type="text"], input[type="email"], input[type="password"] { width: 100%; padding: 10px; border: 1px solid #cbd5e1; border-radius: 6px; font-size: 16px; }
        .btn-login { background-color: #2563eb; color: white; padding: 12px; border: none; border-radius: 6px; cursor: pointer; width: 100%; font-weight: 600; font-size: 18px; }
        .btn-login:hover { background-color: #1e40af; }
    </style>
</head>
<body>
    <div class="login-container">
        <div class="login-box">
            <h2>Simulador de Equipo Fullstack</h2>
            
            <?php if (!empty($userData)): ?>
                <p>Ya iniciaste sesión como <strong><?php echo htmlspecialchars($userData['name'] ?? '?'); ?></strong></p>
                <a href="<?php echo $_SESSION['redirect'] ?? '/app/public/index.php'; ?>" class="btn btn-login" style="margin-top: 20px;">Ir al panel</a>
            <?php else: ?>
                <form action="/app/public/api.php?action=login" method="POST">
                    <div class="form-group">
                        <label for="email">Email:</label>
                        <input type="email" id="email" name="email" required placeholder="johng.doe@empresa.com">
                        <small style="color: #64748b; font-size: 12px;">Ejemplo: johng.doe@empresa.com</small>
                    </div>
                    <div class="form-group">
                        <label for="password">Contraseña:</label>
                        <input type="password" id="password" name="password" required placeholder="******">
                    </div>
                    
                    <?php if (!empty($userData)): ?>
                    <button type="submit" class="btn btn-login">Iniciar sesión</button>
                    <?php else: ?>
                    </form>
                    <!-- Botón para obtener datos de un usuario -->
                    <details style="margin-top: 20px;">
                        <summary style="cursor: pointer; color: #2563eb; font-weight: 600;">Ver usuarios disponibles (para testing)</summary>
                        <div style="color: #64748b; margin-top: 10px;">
                            Selecciona una cuenta de ejemplo del archivo /app/public/init_users.php para pruebas
                        </div>
                    </details>
                    <?php endif; ?>
                </form>
            <?php endif; ?>
        </div>
    </div>
</body>
</html>
