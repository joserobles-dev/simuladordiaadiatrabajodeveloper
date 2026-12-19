<?php
/**
 * app/src/db.php
 * Singleton connection to MariaDB/MySQL 8.0+ (compatible with cdmon)
 */

// Clase de conexión de base deDatos PDO - Implementación tipo Singleton

if (!defined('DB')) {
    if (!$pdo) {
        define('DB', [
            'instance' => null, 
            'createInstance' => function() {
                $host = getenv('DB_HOST') ?? 'localhost';
                $port = intval(getenv('DB_PORT') ?? 3306);
                $dbName = getenv('DB_NAME') ?? 'simudor';
                $user = getenv('DB_USER') ?? 'root';
                $pass = getenv('DB_PASS') ?? '';

                try {
                    // Crear conexión PDO
                    $pdo = new \PDO(
                        'mysql:host=' . $host . ';port=' . $port . ';' . 
                        $dbName . ';charset=utf8mb4', 
                        $user, 
                        $pass,
                        [
                            \PDO::ATTR_ERRMODE => \PDO::ERRMODE_EXCEPTION,
                            \PDO::ATTR_DEFAULT_FETCH_MODE => \PDO::FETCH_ASSOC,
                            \PDO::ATTR_EMULATE_PREPARES => false, // Mejor seguridad contra SQLi
                        ]
                    );

                    // Log de conexión inicial (solo desarrollo)
                    log_message('db connected');
                    
                    return $pdo;
                } catch (\PDOException $e) {
                    \log_error('Connection failed: ' . $e->getMessage());
                }
            },
        ]);
    }
}

// Singleton - retornar instancia única de PDO
function getDb() {
    return $pdo ? DB::instance : null;
}