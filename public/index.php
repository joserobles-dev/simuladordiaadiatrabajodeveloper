<?php
// public/index.php

// 1. Include necessary files: Bootstrap with session security, DB and helpers
require_once __DIR__ . '/../src/bootstrap.php';

// --- Session Start ---
session_start();

// 2. Placeholder for authentication check (In a real scenario, this would check if user is logged in)
if (!isset($_SESSION['user_logged_in'])) {
    header('Location: login.php'); // Assuming a login page exists later
    exit;
}

/**
 * Load URL parameters and determine action
 */
$action = $_GET['action'] ?? 'dashboard';

// 3. Basic routing/action handling (Simplified)
switch ($action) {
    
    case 'daily_checkin':
        // Logic to process daily_checkin endpoint (POST request)
        // In a real app, we'd read POST data and call the corresponding function.
        // For now, we'll simulate a direct execution for demonstration purposes.
        
        $pdo = getDbConnection([
            'db_host' => $config['db_host'],
            'db_name' => $config['db_name'],
            'db_user' => $config['db_user'],
            'db_pass' => $config['db_pass'],
        ]);
        
        // --- Standup Logic Simulation ---
        $checkinData = [
            'checkin_date' => date('Y-m-d'),
            'yesterday_text' => "Yesterday I finished refactoring the user_view component and updated the validation logic.",
            'today_text' => "Today I plan to merge PR #101 related to auth, and start implementing the JIRA ticket TICKET-101. I've encountered a minor issue with the database connection setup.",
            'blocker_text' => "Blocker: Waiting for API endpoints for ticket TICKET-101.",
            'blocked_ticket_id' => null
        ];

        // In a real application:
        // 1. Validate POST data
        // 2. Call a function that updates daily_checkins and checks blockers.
        
        // Simulation: Insert a dummy check-in
        try {
            $stmt = $pdo->prepare("INSERT INTO daily_checkins (user_id, checkin_date, yesterday_text, today_text, blocker_text, blocked_ticket_id) VALUES (:user_id, :date, :y_text, :t_text, :b_text, :blocked_id)");
            $stmt->execute([
                ':user_id' => $_SESSION['user']['id'],
                ':date' => $checkinData['checkin_date'],
                ':y_text' => $checkinData['yesterday_text'],
                ':t_text' => $checkinData['today_text'],
                ':b_text' => $checkinData['blocker_text'],
                ':blocked_id' => $checkinData['blocked_ticket_id']
            ]);
            header("Location: index.php?status=success&step=daily");
            exit;
        } catch (PDOException $e) {
            header("Location: index.php?status=error&message=" . $e->getMessage());
            exit;
        }


    case 'update_mode':
        // Logic to handle PATCH request in updateLearningMode
        $pdo = getDbConnection([
            'db_host' => $config['db_host'],
            'db_name' => $config['db_name'],
            'db_user' => $config['db_user'],
            'db_pass' => $config['db_pass'],
        ]);
        
        // Simulate toggling guided/free mode for user ID 1
        try {
            updateLearningMode($pdo, $_SESSION['user'], 1, 'free');
            header("Location: index.php?status=success&mode=free");
        } catch (RuntimeException $e) {
            header("Location: index.php?status=error&message=" . $e->getMessage());
        }
        exit;


    default:
        // Default landing page or dashboard would go here
        echo "<h1>Simulador Base - Bienigame</h1><p>Welcome. Current step: " . $_SESSION['user']['daily_step'] . "</p>";
        break;
}

// 4. Handle potential 'ERR_NON_EXISTENT' or other error session variables if needed
if (isset($_GET['status'])) {
    $status = $_GET['status'];
    // In a real app, redirect based on status
    // header("Location: index.php?status=$status");
}
