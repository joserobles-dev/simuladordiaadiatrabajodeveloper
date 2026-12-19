<!DOCTYPE html>
<html lang="es">
<head>
    <meta charset="UTF-8">
    <title>Dashboard - Simulador de Equipo Fullstack</title>
    
    <!-- CSS Estilos -->
    <link href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.2/dist/css/bootstrap.min.css" rel="stylesheet">
    <link rel="stylesheet" href="/app/public/assets/css/app.css">
    
    <!-- JS Scripts -->
    <script src="/app/public/assets/js/compat.js"></script>
    <script src="/app/public/assets/js/main.js"></script>
    <script src="/app/public/assets/js/board.js"></script>
    <script src="/app/public/assets/js/chat.js"></script>
    <script src="/app/public/assets/js/video-container.js"></script>
    
    <style>
        body { background: rgb(128, 130, 135); font-family: sans-serif; }
        
        h2.nav-logo { font-size: 1.4rem; font-weight: bold; text-decoration: underline; margin-bottom: 0.5rem; }
        
        .tab-link[aria-selected="true"] { color: var(--active-color, #198754 ); }
        .tab-link:not([aria-selected]) { color: var(--inactive-color, #6c757d); }
        .tab-link:hover { background: var(--tab-hover-bg, rgba(59, 59, 69, 0.1)); }
        
        .kanban-column-container { display: flex; flex-wrap: wrap; padding-block: 2rem; margin:auto; }
        
        .kanban-column { flex: 1; min-width: 300px; max-width: 45%; }
        @media (max-width:960px) { .kanban-column { width: 100%; } }
        
        .kanban-column h3 { border-bottom: 2px solid #f8f9fa; padding-block-end: 0.7rem; margin-block-end: 0; font-size: 1.1rem; }
        
        .tickets-column { background: white; border-radius: 0.4rem; padding: 1.5rem 1.5rem 2rem; overflow-y: auto; margin-top: 1.25rem; max-height: 50vh; }
        
        .ticket-card { background: var(--card-bg, #fff); border-radius: 0.4rem !important; margin-bottom: 1rem; padding: 1.25rem 1rem 0 ; }
        .ticket-card .ticket-code { font-size: 0.85rem; color: var(--text-muted, #6c757d); background: var(--bg-secondary, #e9ecef) !important; padding: 0.35rem 0.65rem; border-radius: 0.2rem; display: inline-block; margin-bottom: 0.5rem; }
        .ticket-card h4 { font-size: 1rem; margin: 0.5rem 0 0 !important; line-height: 1.3 !important; word-wrap: break-word; color: var(--text-color, #212529); }
        .ticket-card p { font-size: 0.85rem; color: var(--text-muted, #6c757d); margin: 0 !important; line-height: 1.3 !important; padding-bottom: 0.85rem; word-wrap: break-word; }
        
        .btn { border-radius: 0.4rem; font-size: 0.9rem; padding-block: 0.5rem !important; }
        
        .ticket-actions .btn { margin-inline-start: 0.5rem; }
        .modal-header h2.btn-close { color: var(--border-color, #dee2e6); }
    </style>
</head>
<body class="py-3 px-4 d-flex flex-column min-vh-100">
    
    <!-- Navegación del Dashboard -->
    <nav class="bg-dark rounded-3 text-white mb-4 pb-3">
        <div class="container-fluid px-2 d-flex flex-row align-items-center justify-content-between p-px">
            
            <!-- Logo/Dashboard -->
            <h2 class="d-flex align-items-center justify-content-end me-auto vh-100">Dashboard - Simulador Fullstack</h2>
            
            <!-- Tabs de navegación -->
            <div class="tab-nav d-flex flex-column mx-3 align-items-start text-decoration-none rounded"></div>
        </div>
    </nav>
    
    <!-- Contenido Principal del Dashboard -->
    <main class="container-fluid px-4 flex-grow-1">
        
        <!-- Tab: Inicio (Dashboard) -->
        <div class="row g-4 mt-2" id="dashboard">
            <!-- Columna 1: Estado y Resumen -->
            <div class="col-lg-3">
                <div class="card h-100 mb-3">
                    <div class="card-body p-3">
                        <h2 class="d-flex align-items-center justify-content-between mb-3">📊 Estado del Sprint</h2>
                        <p><strong>Día:</strong> <span id="current-day">1</span></p>
                        <p><strong>Total Usuarios:</strong> <span id="user-count">0</span></p>
                        <p><strong>Tickets Abiertos:</strong> <span id="open-tickets">0</span></p>
                    </div>
                </div>
                
                <div class="card h-100 mb-3">
                    <div class="card-body p-3">
                        <h2 class="d-flex align-items-center justify-content-between mb-3">🛠️ Rutas del Sprint</h2>
                        <ul class="list-group list-group-flush" id="route-list"></ul>
                    </div>
                </div>
            </div>
            
            <!-- Columna 2: Tablero Kanban -->
            <div class="col-lg-9">
                <h3 class="mb-4">📋 Sprint Board / Tickets (Fullstack)</h3>
                
                <div class="kanban-column-container d-flex flex-wrap" id="kanban-board"></div>
                
                <button class="btn btn-outline-primary mt-3" onclick="Board.render()">↻ Renovar vista</button>
            </div>
        </div>

        <!-- Tab: Tickets -->
        <div class="row g-4 mt-2 d-none" id="tickets"></div>

        <!-- Tab: Chat del Equipo -->
        <div class="row g-4 mt-2 d-none" id="chat"></div>

        <!-- Tab: Presentación/Debrief -->
        <div class="row g-4 mt-2 d-none" id="video-container"></div>

    </main>

    <!-- Footer con información de autenticación -->
    <footer class="bg-dark text-white rounded-3 py-2 mt-auto px-3">
        <small class="d-block w-100 fw-bold mb-1">Sesión iniciada: juan.dev@empresa.com (DevJuan) | Role: Frontend | Modo: Guided</small>
    </footer>

</body>
</html>
