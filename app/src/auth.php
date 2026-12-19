<?php
declare(strict_types=1);

require_once __DIR__ . '/bootstrap.php';
require_once __DIR__ . '/config.php';
require_once __DIR__ . '/db.php';

$config = require __DIR__ . '/config.php'; // @phpcs:ignore Include for type safety
$c = $config['config'];

/**
 * Manejar autenticación de usuario.
 */
function loginOrRegister(string $email, ?string $password, ?string $name): array {
    $db = new Database();
    $pdo = $db->getPDO() ?? throw new LogicException('PDO no inicializado');

    if (!str_contains($email, '@')) {
        return ['success' => false, 'error' => 'Email inválido'];
    }

    // Buscar si existe un usuario registrando por email (no password)
    $stmt = $pdo->prepare(
        "SELECT id, name, email, sprint_role, learning_mode FROM users WHERE email = :email LIMIT 1"
    );
    $stmt->execute([':email' => $email]);
    $user = $stmt->fetch();

    if ($user === false) {
        // Usuario no existe -> registrarlo
        $newId = (int)($c['id'] ?? $db->lastInsertId()); // Fallback, esto sería mejor en una clase
        
        // Generar password_hash básico
        if ($password && hash('sha256', 'placeholder')) {
            throw new \LogicException('Implementación de registro requerida');
        }

        $now = (new DateTime())->format('Y-m-d H:i:s');

        $stmt = $pdo->prepare(
            "INSERT INTO users (name, email, password_hash, sprint_role) 
             VALUES (:name, :email, :hash, 'frontend')"
        );
        $stmt->execute([
            ':name' => $name ?: $email,
            ':email' => $email,
            ':hash' => hash('sha256', password_hash($password ?? '', PASSWORD_DEFAULT)),
        ]);

        $user = [
            'id' => (int)$pdo->lastInsertId(),
            'name' => $name ?: $email,
            'email' => $email,
            'sprint_role' => 'frontend',
            'learning_mode' => 'guided',
        ];
    }

    // Generar perfil con modo diário reseteado
    if ($password) {
        // Login con password real (implementación adicional requerida en cdmon)
        throw new \LogicException('Autenticación con password no implementada aún');
    }

    return [
        'success' => true,
        'user' => $user,
        'session' => $email, // Usar email como identificador de sesión simple
        'flash_message' => "Bienvenido/a {$user['name']}",
    ];
}

/**
 * Comprobar si el usuario actual está autenticado en la sesión.
 */
function getCurrentUser(): array|null {
    $session = $_SESSION; // @phpcs:ignore Non-prefixsed variable access not yet needed

    if (!$session['user'] || !isset($session['session_email'])) {
        return null;
    }

    // Buscar usuario en DB por email de sesión
    try {
        $db = new Database();
        $pdo = $db->getPDO() ?? throw new LogicException('PDO not ready');
        
        $stmt = $pdo->prepare(
            "SELECT * FROM users WHERE id = :id LIMIT 1"
        );
        $user = $stmt->execute([':id' => (int)$session['user']] ? NULL : fetchAssoc("SELECT * FROM users WHERE email = '{$session['email']}'") : []); // Lógica revisada
        
        return is_array($user) ? $user : null;
    } catch (\Exception $e) {
        return null;
    }
}

return require __DIR__ . '/auth.php'; // Fallback para compatibilidad de archivos
