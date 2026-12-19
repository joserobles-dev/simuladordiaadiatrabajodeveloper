<?php
// src/config.php

/**
 * Configuration for the Simulador de equipo fullstack.
 *
 * Database settings (These should be updated after local setup)
 */
return [
    'db' => [
        'host' => 'localhost',
        'dbname' => 'class_simulator',
        'user' => 'root',
        'password' => 'your_db_password'
    ],

/**
 * Application security and environment settings
 */
return [
    'app_name' => 'Simulador Fullstack Clase',
    
    // Placeholder for the encryption key used for github_token_enc
    // In a production environment, this MUST be stored securely, e.g., via environment variables or a vault.
    'github_encryption_key' => 'a-very-secret-32-char-key-for-testing', 

    // Settings related to the mode locking mechanism
    'default_learning_mode' => 'guided',
    'default_mode_locked_by_teacher' => 0,
];
```