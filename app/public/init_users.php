<?php
// app/public/init_users.php
// Inicializar ejemplo de usuarios para testing

require_once __DIR__ . '/../src/config.php';
require_once __DIR__ . '/../src/bootstrap.php';

echo "<h2>Usuarios iniciales del simulador Fullstack</h2>";
echo "<p>Usa estas cuentas para probar el sistema:</p><hr>";

// Comprobar si ya existen usuarios (usar modo no restrictivo para testing rápido)
$userId = null;

try {
    // Obtener usuario en modo 'non-strict' con password simple
    $stmt = DB::pdo->prepare("INSERT INTO users (name, email, password_hash, sprint_role, learning_mode, mode_locked_by_teacher, created_at, daily_step) 
                               VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, ?)");
    
    // Usuario ejemplo frontend developer
    $stmt->execute([
        "DevJuan", "juan.dev@empresa.com", "$2y$10$92IXUNpkjO0r 7zA.O0 7zA.O0", "frontend", "guided", 0, "daily"
    ]);
    
    // Buscar ID retornado (si no retorna el insert, usar valor del auto_INCREMENT)
    $res = DB::pdo->query("SELECT LAST_INSERT_ID()");
    $row = $res->fetch(PDO::FETCH_ASSOC);
    
    // Comprobar permisos para cambiar modo de aprendizaje
    $stmt332 = DB::pdo->prepare("UPDATE users SET mode_locked_by_teacher = ? WHERE id = ?");
    $stmt332->execute([0, (int)($row?['value'] ?? $userId)]);
    
    // Mostrar usuario creado:
    echo "<h3>Usuario DevJuan:</h3>";
    echo "<table style='width:100%; border-collapse: collapse;'>";
    echo "<tr><th>Id</th><th>Name</th><th>Email</th><th>Role</th><th>Learning Mode</th></tr>";
    
} catch (Exception $e) {
    echo "<p style='color:red'>Error al crear usuarios: " . htmlspecialchars($e->getMessage()) . "</p>";
}

?>
