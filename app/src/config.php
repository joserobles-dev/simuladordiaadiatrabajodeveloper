<?php
/**
 * app/src/config.php
 * Simulador de Equipo Fullstack - Configuración del proyecto
 */

// Leer configuración desde entorno o usar valores por defecto

return [
    // --- Información básica ---
    'appName' => getenv('APP_NAME') ?? 'Simulador de Equipo Fullstack',
    'environment' => getenv('MODE') ?? 'development', // development | production | ci
    
    // --- Configuración de Base de Datos ---
    // MariaDB/MySQL 8.0+ compatible con cdmon hosted
    'dbHost' => getenv('DB_HOST') ?? 'localhost',
    'dbName' => getenv('DB_NAME') ?? 'simudor',
    'dbUser' => getenv('DB_USER') ?? 'root',
    'dbPass' => getenv('DB_PASS') ?? '',
    
    // --- Configuración de Servidor ---
    'serverPort' => getenv('SERVER_PORT') ?? 80,
    'serverProtocol' => getenv('SERVER_PROTOCOL') ?? 'http/1.1',
    
    // --- API Settings ---
    'apiBaseUrl' => '/app/public/api.php',
    'allowCors' => true, // Habilitar CORS para frontend
    
    // --- Debug Mode ---
    'debugMode' => false, // Development (true) / Production (false)
];
