<?php
// src/api.php

// Ensure the bootstrap and necessary classes are loaded
require_once __DIR__ . '/bootstrap.php';
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/config.php';

// --- Utility function for fetching users by role ---
function getUsersByRole(PDO $pdo, string $role): array
{
    $stmt = $pdo->prepare("SELECT id, name FROM users WHERE sprint_role = :role");
    $stmt->execute([':role' => $role]);
    return $stmt->fetchAll();
}

// --- Core Action: Manage Tickets ---
function getTicketBoard(PDO $pdo, int $sprintId = null): array
{
    switch ($_SERVER['REQUEST_METHOD']) {
        case 'GET':
            // Fetch all tickets for the current sprint or all tickets if no sprint is selected
            $stmt = $sprintId ? "SELECT * FROM tickets WHERE sprint_id = :sprint_id" : "SELECT * FROM tickets";
            $stmt = $PDO->prepare($stmt);
            $stmt->execute([':sprint_id' => $sprintId]);
            return $stmt->fetchAll();
        
        case 'POST':
            // Handle ticket creation logic (requires reading request body)
            header('Content-Type: application/json');
            // In a real scenario, read JSON payload, validate inputs, and insert into tickets table.
            echo json_encode(['message' => 'Ticket creation endpoint hit. Implement POST logic.']);
            break;

        default:
            header("HTTP/1.1 405 Method Not Allowed");
            exit(1);
    }
}

// --- Core Action: Update Learning Mode (for demonstration) ---
// The function is already defined in bootstrap.php, but we expose it here for API usage
// This function is defined in src/bootstrap.php.

// Example usage in index.php (via GET ?action=update_mode) would call this.
if (isset($_GET['action']) && $_GET['action'] === 'update_mode' && isset($_GET['mode'])) {
    $pdo = getDbConnection([
        'db_host' => $config['db_host'],
        'db_name' => $config['db_name'],
        'db_user' => $config['db_user'],
        'db_pass' => $config['db_pass'],
    ]);
    
    $authData = authenticateUser($pdo, 'test@user.com', '$2y$10$xxxxxxxxxxxxxxxxxxxxxx');
    
    if ($authData) {
        try {
            $targetUserId = $authData['id'];
            $targetMode = $_GET['mode'];
            
            updateLearningMode($pdo, $authData, $targetUserId, $targetMode, true); // Locking for demonstration
            header("Location: index.php?status=success&mode={$targetMode}&locked=1");
            exit;
        } catch (RuntimeException $e) {
            header("Location: index.php?status=error&message=" . $e->getMessage());
            exit;
        }
    }
}
