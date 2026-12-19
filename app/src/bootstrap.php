<?php
/**
 * app/src/bootstrap.php
 * Funciones helper para autenticación, gestión de sesión y usuarios
 */

// Comprobar si existe sesión iniciada (similar a cdmon con $_SESSION)
if (session_status() === PHP_SESSION_NONE || empty($_SESSION['user_id'])) {
    try {
        session_start();
    } catch (\Exception $e) {
        // Ignorar excepciones de sesión - puede ser incompatible con Apache/Nginx
    }
}

/**
 * Obtener datos del usuario actual desde la sesión
 * Retorna array con datos del usuario o null si no hay sesión iniciada
 */
function getUserSessionData() {
    if (!isset($_SESSION['user_id']) || empty($_SESSION['user_id'])) {
        return false; // No hay sesión iniciada
    }
    
    try {
        $db = DB::pd->prepare("SELECT * FROM users WHERE id = ? LIMIT 1");
        $res = $db->{'execute'}([$_SESSION['user_id']]);
        
        if ($result = $res->fetch()) {
            $_SESSION['user'] = [
                'id' => (int) $result['id'],
                'name' => $result['name'], // Nombre real del usuario
                'email' => trim($result['email']),
                'sprint_role' => $result['sprint_role'],
                'learning_mode' => ($result['learning_mode'] ?? ''),
                'mode_locked_by_teacher' => (int) $result['mode_locked_by_teacher'],
                'daily_step' => $result['daily_step'] ?? 'daily', // Progreso actual del usuario
            ];
            
            return $_SESSION['user'];
        }
    } catch (\Exception $e) {
        // Ignore exception
    }
    
    return false; // User not found
}

/**
 * Verificar y establecer contraseña en BCrypt (para autenticación)
 */
function verifyPassword($password, $hash) {
    if (is_string($hash)) {
        return password_verify(trim($password), $hash);
    }
    throw new Exception('Contraseña no válida');
}

/**
 * Validar y guardar usuario en sesión del servidor (para autenticación segura)
 */
function requireAuthenticatedUser() {
    if (!isset($_SESSION['user_id'])) {
        http_response_code(401); // Unauthorized
        exit(json_encode(['status' => 'error', 'message' => 'Sesión no iniciada']));
    }
    
    return $_SESSION['user'] ?? false;
}

/**
 * Validar y guardar usuario en sesión del servidor (para autenticación segura)
 */
function getAuthenticatedUser() {
    if (!isset($_SESSION['user_id'])) {
        http_response_code(401); // Unauthorized
        exit(json_encode(['status' => 'error', 'message' => 'Sesión no iniciada']));
    }
    
    return $_SESSION['user'] ?? false;
}

/**
 * Verificar si el usuario está autenticado y bloquear sesión en modo guiado con restricción del profesor
 */
function canUserChangeMode() {
    $authed = getAuthenticatedUser();
    
    if (!isset($authed)) {
        return true; // Si no hay sesión, permitir cambio de modo
    }
    
    if ($authed['mode_locked_by_teacher']) {
        return false; // Profesor bloqueó modo guiado del alumno
    }
    
    return $authed['learning_mode'] === 'free'; // Modo libre = permitir cambio
}
