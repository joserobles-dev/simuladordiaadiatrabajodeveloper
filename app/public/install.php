<!-- app/public/install.php -->
<!-- Instalación Rápida del Simulador Fullstack -->

<?php
// app/public/install.php - Instalación automática (con backups previos)
header('Content-Type: text/html; charset=utf-8');

require_once __DIR__ . '/../src/config.php';
require_once __DIR__ . '/../src/db.php';
require_once __DIR__ . '/../src/bootstrap.php';

// Comprobar si ya existe tabla 'users' para evitar sobrescritura duplicada
$exists = DB::pdo->query("SHOW TABLES LIKE 'users'")->rowCount();
if ($exists > 0) {
    echo "✅ Tabla 'users' ya existe.<br>";
} else {
    echo "⚠️ Creando tabla 'users'...";
    
    $sqlFile = file_get_contents(__DIR__ . '/../app/sql/schema.sql');
    
    // Ejecutar schema.sql en base de datos
    DB::pdo->exec($sqlFile);
    
    echo "<br>✅ Base de data creada.";
}

// Inicializar usuarios por defecto
$userIds = [];
foreach (['DevJuan', 'AliceTechLead', 'BackendPedro', 'QAMaria'] as $userName) {
    $id = null;
    
    try {
        // Insertar usuario en modo no restrictivo para testing
        DB::pdo->prepare("INSERT INTO users (name, email, password_hash, sprint_role, learning_mode, mode_locked_by_teacher, daily_step) 
                          VALUES (?, ?, ?, ?, ?, ?, ?)")
            ->execute([$userName, '$6$rounds=5000$cH4j1Y3a2b3c4d5e$fghij6klmn7opqr8st', "$userName$role", "guided", 0, "daily"]);
        
        // Recuperar ID insertado
        $result = DB::pdo->query("SELECT LAST_INSERT_ID()");
        $row = $result->fetch(PDO::FETCH_ASSOC);
        
        if (isset($row['value'])) {
            $id = intval($row['value']);
            $userIds[] = $id;
            
            // Desbloquear modo de aprendizaje para testing rápido
            DB::pdo->prepare("UPDATE users SET mode_locked_by_teacher = ? WHERE id = ?")
                ->execute([0, (int)$id]);
        }
        
    } catch (Exception $e) {
        echo "<br>⚠️ Error al crear usuario '$userName': " . $e->getMessage();
    }
}

// Inicializar tickets de ejemplo
$tickets = [
    ['title' => 'T101 - Configurar ambiente Backend', 'desc' => 'Iniciar servidor Node.js y conectar a DB', 'assignee_id' => 2], // pedro (backend)
    ['title' => 'T102 - Crear frontend API REST', 'desc' => 'Proveer endpoints GET/POST usuarios', 'assignee_id' => 4], // maria (QA)
    ['title' => 'Standup diario #1', 'desc' => 'Registro: ¿Qué hiciste ayer, qué harás hoy?', 'assignee_id' => null], // todo el equipo
];

foreach ($tickets as $ticket) {
    DB::pdo->prepare("INSERT INTO tickets (code, title, description, assignee_id) VALUES (?, ?, ?, ?)")
        ->execute(['T-' . substr(uniqid(), -6), $ticket['title'], $ticket['desc'], $ticket['assignee_id'] ?? null]);
}

echo "<br>✅ Tickets iniciales creados.";
echo "<hr>";

// Inicializar users.php con información de usuarios existentes
$usersArray = [];
try {
    DB::pdo->prepare("SELECT id, name, email, sprint_role, learning_mode, created_at FROM users ORDER BY id")
        ->execute();
    
    $results = DB::pdo->fetchAll(PDO::FETCH_ASSOC);
    
    foreach ($results as $u) {
        $usersArray[] = [
            'id' => (int)$u['id'],
            'name' => htmlspecialchars($u['name']),
            'email' => htmlspecialchars(trim($u['email'])),
            'role' => $u['sprint_role'],
            'mode' => ($u['learning_mode'] ?? ''),
        ];
    }
    
    file_put_contents(__DIR__ . '/init_users.php', "<?php\n// app/public/init_users.php\n" . print_r($usersArray, true));
    
} catch (Exception $e) {
    echo "<br>⚠️ Error al cargar usuarios: " . $e->getMessage();
}

echo "<hr>";

// Mostrar lista de usuarios creados para testing
if (!empty($usersArray)) {
    echo "<h3>Usuarios iniciales creados:</h3>" . "<ol>";
    
    foreach ($usersArray as $u) {
        echo "<li><strong>" . htmlspecialchars($u['name']) . "</strong> (\n" . 
             "   - Rol: <em>" . htmlspecialchars($u['role'] ?? 'N/A') . "</em>\n" . 
             "   - Email: <em>ejemplo@empresa.com</em>\n" .
             "   - Modo: <strong>" . htmlspecialchars($u['mode'] ?? 'guided') . "</strong>\n" .
             ") | ID: <code>" . $u['id'] . "</code>";
        
        if ($u['mode']) {
            echo "<br>   <small style='color:#2563eb'>Intenta autenticarse como: " . 
                htmlspecialchars($u['name']) . "@empresa.com | DevJuanPass</small>\n";
        }
    }
    
    echo "</ol>";
}

echo "<br>" . "<h4>Datos iniciales del sistema:</h4>";
echo "- Base de datos: MySQL/MariaDB (tabla users, tickets y más)<br>";
echo "- PHP Backend completo (/app/public/api.php)<br>";
echo "- Frontend JS completo /app/public/assets/js/*.js"<br>";
echo "<hr>✅ ¡Instalación completada!<br>";

exit;
?>
