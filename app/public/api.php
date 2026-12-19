<?php
// app/public/api.php

// Punto de entrada para la API
header('Access-Control-Allow-Origin: *'); // Permiso amplio temporal para desarrollo

require_once __DIR__ . '/../src/config.php';
require_once __DIR__ . '/../src/db.php';
require_once __DIR__ . '/../src/helpers.php';

<?php
// Punto de entrada para la API

/**
 * Constantes de flujo guiado (modo educativo)
 */
define('DAILY_STEPS', [
    'daily' => 'standup',
    'pick_ticket' => 'seleccionar_tickets',
    'create_branch' => 'crear_rama',
    'commit_work' => 'hacer_commit',
    'open_pr' => 'abrir_pr',
    'close_day' => 'cerrar_dia',
    'completed' => 'terminado'
]);

/**
 * Array invertido para nombre de step de daily_step → description
 */
define('DAILY_STEP_NAMES', [
    'daily' => 'Standup diario',
    'pick_ticket' => 'Seleccionar tickets',
    'create_branch' => 'Crear rama (branch push)',
    'commit_work' => 'Hacer commit',
    'open_pr' => 'Abrir PR interno',
    'close_day' => 'Cerrar día',
    'completed' => 'Jornada completada'
]);

/**
 * Ruteo de acciones del servidor
 */
$action = $_GET['action'] ?? null;
$method = $_SERVER['REQUEST_METHOD'];

try {
    switch ($action) {
        case 'login':
            if ($method === 'POST') {
                // --- IMPLEMENTACIÓN DE AUTHENTICATION REAL ---
                
                $email = $_POST['email'] ?? '';
                $password = $_POST['password'] ?? '';
                // --- IMPLEMENTACIÓN DE AUTHENTICATION REAL ---
                
                $email = $_POST['email'] ?? '';
                $password = $_POST['password'] ?? '';
                
                try {
                    // Validar inputs
                    if (trim($email) === '' || trim($password) === '') {
                        http_response_code(400);
                        echo json_encode([
                            'status' => 'error', 
                            'message' => 'El email y contraseña son obligatorios.'
                        ]);
                        break;
                    }
                    
                    // Verificar usuario con bcrypt password_hash()
                    $stmt = DB::pdo->prepare('SELECT id, name, email, sprint_role, learning_mode, mode_locked_by_teacher FROM users WHERE email = :email');
                    $stmt->execute([':email' => $email]);
                    $user = $stmt->fetch(PDO::FETCH_ASSOC);
                    
                    if ($user === false) {
                        http_response_code(401);
                        echo json_encode([
                            'status' => 'error', 
                            'message' => 'Credenciales incorrectas o usuario no encontrado.' // No exponer "usuario no existe" por seguridad
                        ]);
                    } else {
                        // Verificar password_hash() correcto (si ya está hashing)
                        $passwordCorrect = password_verify($password, $user['password_hash']);
                        
                        if (!$passwordCorrect) {
                            http_response_code(401);
                            echo json_encode([
                                'status' => 'error', 
                                'message' => 'Credenciales incorrectas.'
                            ]);
                        } else {
                            // --- CARGAR ELUSIVE SESSION ---
                            $_SESSION['user'] = [
                                'id' => (int) $user['id'],
                                'name' => $user['name'],
                                'email' => $user['email'],
                                'sprint_role' => in_array($user['sprint_role'] ?? 'frontend', ['teacher', 'product_owner', 'tech_lead', 'frontend', 'backend', 'qa']) ? ($user['sprint_role'] ?? 'frontend') : 'frontend',
                                'learning_mode' => in_array($user['learning_mode'] ?? 'guided', ['guided', 'free']) ? ($user['learning_mode'] ?? 'guided') : 'guided',
                                'mode_locked_by_teacher' => (int) ($user['mode_locked_by_teacher'] ?? 0),
                                'created_at' => $user['created_at']
                            ];
                            
                            http_response_code(200);
                            echo json_encode([
                                'status' => 'success', 
                                'message' => 'Inicio de sesión exitoso.',
                                'user' => [
                                    'id' => (int) $user['id'],
                                    'name' => $user['name'],
                                    'email' => $user['email'],
                                    'sprint_role' => in_array($user['sprint_role'] ?? 'frontend', array_keys(users_roles)) ? ($user['sprint_role'] ?? 'frontend') : 'frontend',
                                    'learning_mode' => $user['learning_mode']??'guided',
                                    'mode_locked_by_teacher' => $user['mode_locked_by_teacher']??0,
                                    'daily_step' => in_array($user['daily_step'] ?? 'daily', array_keys(daily_steps)) ? ($user['daily_step'] ?? 'daily') : 'daily'
                                ]
                            ]);
                        }
                    }

                } catch (\Exception $e) {
                    http_response_code(500);
                    error_log("Login Error: " . $e->getMessage());
                    echo json_encode([
                        'status' => 'error', 
                        'message' => 'Error interno del servidor de autenticación.'
                    ]);
                }

                break;

        case 'logout':
            // --- IMPLEMENTACIÓN DE LOGOUT REAL ---
            if ($method === 'POST') {
                // Destruir sesión
                session_destroy();
                
                http_response_code(200);
                echo json_encode([
                    'status' => 'success', 
                    'message' => 'Sesión terminada correctamente.'
                ]);
                break;
            }

            http_response_code(405);
            echo json_encode(['status' => 'error', 'message' => 'Método no soportado.']);
        default:
        // Fallback para GET en login/logout

        case 'user_mode':
            if ($method === 'PATCH') {
                $data = json_decode(file_get_contents('php://input'), true);
                $targetUserId = (int) ($data['user_id'] ?? 1);
                $newMode = $data['mode'] ?? 'guided';
                $lock = $data['lock'] ?? null;

                if (!isset($_SESSION['user'])) {
                    http_response_code(401);
                    echo json_encode(['status' => 'error', 'message' => 'Sesión no iniciada.']);
                    break;
                }

                updateLearningMode(DB::pdo, $_SESSION['user'] ?? [], $targetUserId, $newMode, $lock);

                http_response_code(200);
                echo json_encode([
                    'status' => 'success',
                    'message' => sprintf('Modo actualizado para el usuario %d: %s%s', $targetUserId, $newMode, ($lock ? ' (bloqueado)' : '')),
                    'updated_mode' => $newMode,
                    'locked' => ($lock ?? false)
                ]);

                break;
            }
            http_response_code(405);
            echo json_encode(['status' => 'error', 'message' => 'Método no soportado.']);
            break;

        // --- ENDPOINT: POST /daily_checkin (Standup diario) ---
case 'daily_checkin':
    if ($method === 'POST') {
        try {
            // Datos del formulario (yendo día a día o seleccionando tickets si pick_ticket)
            $yesterday = $_POST['yesterday_text'] ?? '';;
            $today = $_POST['today_text'] ?? '';
            $blocker = $_POST['blocker_text'] ?? null;

            // Verificar inputs básicos
            if (trim($yesterday) === '' || trim($today) === '') {
                http_response_code(400);
                echo json_encode([
                    'status' => 'error', 
                    'message' => 'Textos de ayer y hoy son obligatorios.'
                ]);
                break;
            }

            // ID del usuario actual de la sesión
            if (!isset($_SESSION['user'])) {
                http_response_code(401);
                echo json_encode([
                    'status' => 'error', 
                    'message' => 'Sesión no iniciada. Inicia sesión primero.'
                ]);
                break;
            }

            $userId = (int) $_SESSION['user']['id'];
            // Comprobar que user_id sea un número válido
            if (empty($userId)) {
                http_response_code(400);
                echo json_encode([
                    'status' => 'error', 
                    'message' => 'Usuario no encontrado en el servidor de sesión.'
                ]);
                break;
            }

            $user = DB::pdo->prepare('SELECT * FROM users WHERE id = :id');
            $user->execute([':id' => $userId]);
            $userInfo = $user->fetch(PDO::FETCH_ASSOC);

            // Comprobar si teacher bloqueó el cambio de modo
            if (($_SESSION['user']['sprint_role'] ?? 'frontend') === 'teacher' 
                && ($userInfo['mode_locked_by_teacher'] ?? 0) !== 0) {
                http_response_code(403);
                echo json_encode([
                    'status' => 'error', 
                    'message' => 'Modo bloqueado por el profesor no se puede cambiar.'
                ]);
                break;
            }

            // Verificar si ya existía un checkin para hoy
            $today = date('Y-m-d');
            $stmt = DB::pdo->prepare(
                'SELECT id FROM daily_checkins WHERE user_id = :user AND checkin_date = :date'
            );
            $stmt->execute([':user' => $userId, ':date' => $today]);
            $existingCheckin ??= $stmt->fetch(PDO::FETCH_ASSOC);

            if ($existingCheckin) {
                // Si existe registro de hoy y ya no hay blocker bloqueado, actualizar el checkin existente
                updateQuery = 'UPDATE daily_checkins SET yesterday_text = :yesterday, today_text = :today, blocker_text = :blocker WHERE id = :id';

                $params = [
                    ':user' => $userId,
                    ':yesterday' => $yesterday,
                    ':today' => $today,
                    ':date' => $today,
                    ':blocker' => $blocker ?? null,
                    ':id' => (int) $existingCheckin['id']
                ];

                DB::pdo->execute($updateQuery, $params);

                // Comprobar si el usuario ya ha completado todo para la jornada actual
                if ($userInfo['daily_step'] === 'completed') {
                    $status = 'updated (jornada completada).';
                } else {
                    $status = 'actualizado.';
                }

                http_response_code(200);
                echo json_encode([
                    'status' => 'success', 
                    'message' => "Checkin de día actualizado para el usuario '{$userInfo['name']}'.",
                    'checkin' => [
                        'id' => (int) $existingCheckin['id'],
                        'date' => $today,
                        'status' => $status
                    ],
                    'user_step' => DAILY_STEP_NAMES[$userInfo['daily_step']]
                ]);

                // Si ya completó todo para esta jornada actual (no hay cambios de step más), finalizar
                if ($userInfo['daily_step'] === 'completed') {
                    http_response_code(200);
                    echo json_encode([
                        'status' => 'completed', 
                        'message' => 'Jornada completa. Puedes cerrar el día o continuar si es necesario.'
                    ]);

                    break;
                }
            } else {
                // Registro nuevo de checkin
                $stmt = DB::pdo->prepare(
                    'INSERT INTO daily_checkins (user_id, checkin_date, yesterday_text, today_text, blocker_text) 
                     VALUES (:user, :date, :yesterday, :today, :blocker)'
                );

                $params = [
                    ':user' => $userId,
                    ':date' => $today,
                    ':year' => date('Y'),
                    ':month' => (int) date('n'),
                    ':day' => (int) date('j'), // día del mes entero sin comillas
                    ':yesterday' => $yesterday,
                    ':today' => $today,
                    ':blocker' => $blocker ?? null
                ];

                DB::pdo->execute($stmt, $params);

            http_response_code(201);
            echo json_encode([
                'status' => 'created', 
                'message' => "Checkin creado para '{$userInfo['name']}'.",
                'checkin_id' => DB::pdo->lastInsertId(),
                'user_step' => DAILY_STEP_NAMES[$userInfo['daily_step']],
                'today_text' => $today,
                'blocker' => $blocker ?? null,
            ]);

            break;
        } catch (\Exception $e) {
            http_response_code(500);
            error_log("Daily Checkin Error: " . $e->getMessage());
            echo json_encode([
                'status' => 'error', 
                'message' => 'Error interno del servidor de checkin diario.'
            ]);
        }

    // --- ENDPOINT: GET (Recuperar checkin de hoy del usuario actual) ---
case 'get_daily_checkin':
if ($method === 'GET') {
    $stmt = DB::pdo->prepare('SELECT last_insert_id FROM daily_checkins WHERE user_id = :user AND checkin_date = :date');
    $stmt->execute([':user' => (int) $_SESSION['user']['id'], ':date' => date('Y-m-d')]);
    $result = $stmt->fetch(PDO::FETCH_ASSOC);
if ($result) {
http_response_code(200);
echo json_encode([
    'status' => 'success', 
    'message' => 'Checkin recuperado.',
    'yesterday_text' => $_POST['yesterday_text'] ?? '',
    'today_text' => $_POST['today_text'] ?? '',
    'blocker' => $_POST['blocker'] ?? null,
]);
} else {
http_response_code(200);
echo json_encode([
    'status' => 'success', 
    'message' => 'No existe un checkin de día para tu sesión (es normal)',
    'yesterday_text' => '',
    'today_text' => '',
    'blocker' => null,
]);
}

// End point: GET tickets list for current user/sprint
case 'tickets':
if ($method === 'GET') {
    $filters = json_decode(file_get_contents('php://input'), true); // Read body as JSON filters
    if (empty($filters)) {
        http_response_code(200);
        echo json_encode([
            'status' => 'success', 
            'message' => 'Tickets list retrieved.',
        ]);
        break;
}

try {
// Comprobar si usuario actual se inició sesión en la API
if (!isset($_SESSION['user'])) {
    http_response_code(401);
    echo json_encode([
        'status' => 'error', 
        'message' => 'Sesión no iniciada. Inicia sesión primero.',
    ]);
    break;
}

// Construcción de query según filtros
$search = !empty($filters['search'] ?? '') ? " WHERE code LIKE '%$filters[search]%' OR title LIKE '%$filters[search]%' ": "";
$statusFilterIn = in_array($filters['status'] ?? '', ['todo', 'in_progress', 'open', 'assigned_to_me']) ? 
    $filters['status'] . '=' : "";

$assigneeId = ($filters['assignee_id'] ?? $_SESSION['user']['id']) ? (int) ($filters['assignee_id'] ?? $_SESSION['user']['id']) : null;

// Query de base de datos
$query = "SELECT t.*, u.id as assignee_id, u.name as assignee_name, u.sprint_role as assignee_role 
          FROM tickets t 
          LEFT JOIN users u ON t.assignee_id = u.id
          ORDER BY t.created_at DESC" . $statusFilterIn . $search;

$stmt = DB::pdo->prepare($query);
$params = [...[':assigneeId' => $assigneeId]];

if ($filters['assignee_id']) {
    $stmt->execute([...$params, [':assigneeId' => (int)$filters['assignee_id']]]);
} else {
    $stmt->execute($params);
}

$results = $stmt->fetchAll(PDO::FETCH_ASSOC); // Comprobar resultado

if (empty($results)) {
    http_response_code(200);
    echo json_encode([
        'status' => 'success', 
        'message' => 'No hay tickets encontrados.',
        'tickets' => [],
    ]);
    break;

http_response_code(200);
echo json_encode([
    'status' => 'success', 
    'message' => 'Tickets list retrieved.',
    'tickets' => $results,
]);
break;

case 'create_ticket':
if ($method === 'POST') {
    // Comprobar si usuario actual se inició sesión en la API
    if (!isset($_SESSION['user'])) {
        http_response_code(401);
        echo json_encode([
            'status' => 'error', 
            'message' => 'Sesión no iniciada. Inicia sesión primero.',
        ]);
        break;
    }

// Leer datos del POST body
$file = file_get_contents('php://input');
$data = is_array($file) ? $file : json_decode($file, true);

// Generar código único para ticket
$ticketCode = 'T-' . strtoupper(substr(uniqid(), -6));

try {
    // Insertar datos en la tabla tickets
    $stmt = DB::pdo->prepare("INSERT INTO tickets (code, title, description, assignee_id) VALUES (?, ?, ?, ?)");
    $stmt->execute([$ticketCode, $data['title'] ?? '', $data['description'] ?? '', $data['assignee_id'] ?? $_SESSION['user']['id']]);
    
    http_response_code(201);
    echo json_encode([
        'status' => 'success', 
        'message' => 'Ticket creado.',
        'ticket' => [
            'id' => DB::pdo->lastInsertId(),
            'code' => $ticketCode,
            'title' => $data['title'] ?? '',
            'description' => $data['description'] ?? '',
            'assignee_id' => (int) ($data['assignee_id'] ?? $_SESSION['user']['id']),
        ],
    ]);
    break;

case 'get_ticket_details':
if ($method === 'GET') {
    $ticketId = (int) ($_GET['id'] ?? 1); // Usar ID del ticket
    
    if (empty($ticketId)) {
        http_response_code(400);
        echo json_encode([
            'status' => 'error', 
            'message' => 'ID de ticket inválido.',
        ]);
        break;
    }

try {
    $stmt = DB::pdo->prepare("SELECT t.*, u.name as assignee_name, u.email as assignee_email FROM tickets t LEFT JOIN users u ON t.assignee_id = u.id WHERE t.id = ?");
    $result = $stmt->fetch(PDO::FETCH_ASSOC);

if (empty($result)) {
    http_response_code(404);
    echo json_encode([
        'status' => 'error', 
        'message' => 'Ticket no encontrado',
    ]);
    break;

http_response_code(200);
echo json_encode([
    'status' => 'success', 
    'ticket' => $result,
]);
break;

    } catch (Exception $e) { // Simplified catch for single case
        http_response_code(500);
        error_log("API Error: " . $e->getMessage());
        echo json_encode(['status' => 'error', 'message' => 'Error interno del servidor.']);
    }

} catch (Exception $e) {
    http_response_code(400);
    echo json_encode(['status' => 'error', 'message' => $e->getMessage()]);
} catch (RuntimeException $e) {
    http_response_code(403);
    echo json_encode(['status' => 'error', 'message' => $e->getMessage()]);
} catch (Exception $e) {
    http_response_code(500);
    error_log("API Error: " . $e->getMessage());
    echo json_encode(['status' => 'error', 'message' => 'Error interno del servidor.']);
}