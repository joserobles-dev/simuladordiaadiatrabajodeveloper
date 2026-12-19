# 🚀 Simulador de Equipo Fullstack v1.0

## Descripción
Simulador interactivo del flujo de trabajo **Agile/Scrum** completo para estudiantes que aprenden a trabajar en equipos fullstack (frontend, backend, QA, tech lead, product owner).

Similar conceptualmente a herramientas como:
- Classroom OS (cdmon)
- Simulators educativos Agile/DevOps

## 📁 Estructura del Proyecto

```
simuladordiaadiatrabajodeveloper/
├── app/
│   ├── public/                    # Frontend + API REST
│   │   ├── assets/
│   │   │   ├── css/app.css       # Estilos responsivos
│   │   │   ├── js/
│   │   │   │   ├── compat.js     # ECMAScript 2026 compatibility layer
│   │   │   │   ├── app.js         # Main app state manager
│   │   │   │   ├── api.js         # API client
│   │   │   │   ├── guided-mode.js # Modo guiado por alumno
│   │   │   └── main.js            # Entry point
│   │   ├── index.php              # Dashboard principal
│   │   ├── login.php              # Login form
│   │   ├── api.php                # REST API endpoints
│   │   └── init_users.php         # Inicializar usuarios de ejemplo
│   ├── src/                       # Backend PHP + lógica
│   │   ├── config.php             # Configuración del proyecto
│   │   ├── db.php                 # Connection PDO singleton
│   │   ├── bootstrap.php          # Helper functions (getUserSessionData)
│   │   └── ...                    # Más módulos...
│   └── sql/
│       └── schema.sql             # MySQL/MariaDB 8.0+ schema
└── README.md                       # Esta documentación
```

## 🎯 Características Principales

### ✨ Módulos y Funciones Clave:

1. **👤 Autenticación** (PHP + bcrypt)
   - Login con email/password
   - Tokens en sesión (`$_SESSION`)
   - Protección de rutas API

2. **♿ Modo Guiado vs Libre** (ECMAScript 2026)
   - **Modo Guiado**: Avanza paso a paso según reglas predefinidas
   - **Modo Libre**: El usuario decide la acción
   - Restricciones controladas por el profesor (`mode_locked_by_teacher`)

3. **📋 Tickets/PRs (Kanban)**
   - Gestión de tickets assignados
   - Creación y actualización de Pull Requests
   - Validaciones según reglas semánticas

4. **💾 Base de Datos** (MariaDB 8.0+)
   - Tabla `users`: info del profesor/alumno, roles
   - Tabla `tickets`: lista de tareas pendientes
   - `daily_checkins`: Standup diario de cada alumno

## 🛠️ Instalación y Ejemplo

### Paso 1: Inicializar Base de Datos

```bash
mysql -u root -p simudor
source sql/schema.sql
exit
```

O desde el proyecto:

```powershell
C:/Users/jrobl/Desktop/proyectos2027/simuladordiaadiatrabajodeveloper > app/public/init_users.php
```

Esto creará usuarios por defecto como:
- **DevJuan** (`juan.dev@empresa.com`) - rol: `frontend`, mode: `guided`
- Usuario backend, QA, tech lead, product owner... (puedes añadir más)

### Paso 2: Configurar Proyecto

El archivo `config.php` debe tener:

```php
<?php
// app/src/config.php
return [
    'appName' => 'Simulador de Equipo Fullstack',
    'dbHost' => getenv('DB_HOST') ?? 'localhost',
    'dbName' => 'simudor',
    'dbUser' => getenv('DB_USER') ?? 'root',
    'dbPass' => getenv('DB_PASS') ?? '',
];
```

### Paso 3: Iniciar Servidor PHP (comandos para servidor Apache/php-fpm)

Cambia la configuración del `php.ini` o usa el servicio en Windows Service:

- Asegúrate que `allow_url_fopen = On` y `pdo.allow_persistent = On`
- Verifica que la ruta al script se pueda acceder desde web (`http://localhost/...`)

### Paso 4: Iniciar Navegador (cargado automáticamente)

El dashboard en `/app/public/index.php`:
1. Abre un navegador
2. Redirige automáticamente a **Login** si no hay sesión activa
3. Poner email `juan.dev@empresa.com` y contraseña `devJuanPass`
4. Iniciar sesión → redirigir al Dashboard (`dashboard` tab)

Desde aquí puedes probar:
- **Tablero**: ver tickets asignados
- **Tickets**: ver/crear nuevos tickets
- **Chat**: chat del equipo fullstack
- **Standup diario**: registrar avance del día
- **Abrir PR**: validaciones de código semánticista

## 🔧 Estructura Frontend (JavaScript)

### Compatibilidad ECMAScript 2026 (`compat.js`)

```javascript
const Compat = {
    // Detectar soporte en navegadores antiguos
    Array.prototype.with: fn,
    Map.prototype.getOrInsert: fn,
    Math.sumPrecise: fn,
    Uint8Array.prototype.toBase64: fn,
    Error.isError: fn,
};

// Exponible globalmente para todos los módulos
window.Compat = Compat;
```

### Main Application (`app.js`)

```javascript
const App = {
    state: {},
    
    // Cargar perfil actual de usuario desde backend
    async loadUserSession() {
        const res = await fetch('/app/public/api.php?action=get_profile', {
            method: 'POST'
        });
        const data = await res.json();
        
        if (data.status === 'success') {
            // Guardar datos en state global
            this.state.user = data.user;
        }
    },
    
    // Manejar tab activo
    async changeActiveTab(page) {
        document.querySelectorAll('.tab-link').forEach(link => 
            link.classList.remove('active')
        );
        
        const active = document.querySelector(`.tab-link[data-page="${page}"]`);
        if (active) active.classList.add('active');
        
        // Ejecutar handlers de página
        App.setupPageHandlers(page);
    }
};
```

### Módulo API (`api.js`)

```javascript
const API = {
    baseUrl: window.location.pathname.split('app')[0] || '/',
    
    // Autenticación de login
    async login(email, password) {
        const res = await fetch('/app/public/api.php?action=login', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({ email, password })
        });
        const data = await res.json();
        
        if (data.status === 'success') {
            // Guardar token en LocalStorage para futuras peticiones
            localStorage.setItem('app-token', data.user.token);
            return true;
        }
        return false;
    },
    
    // Obtenido perfil del usuario actual activo
    async getProfile() {
        const res = await fetch('/app/public/api.php?action=get_profile', {method: 'POST'});
        const data = await res.json();
        
        if (data.status === 'success') return data.user;
        return null;
    }
};
```

### Módulo guiado (`guided-mode.js`)

Control de flujo del progreso del alumno:

```javascript
const GuidedMode = {
    currentStep: null, // 'daily', 'pick_ticket', 'create_branch', etc.
    
    getDailyStep() {
        const step = App.state.daily_step || 'daily';
        
        // En modo guiado, seguir pasos predefinidos; en libre, mantener paso actual
        return this.currentStep === 'guided' ? step : App.state.daily_step;
    },
    
    validateStep(step) {
        // Comprobar restricciones según rol y modo actual
        if (this.currentStep === 'free') {
            // Mínimo: solo puede cerrar día si completó todo para la jornada
            return true; // Paso válido en modo libre
        }
        
        // En modo guiado, validación estricta según patrón de flujo predefinido
        switch(step) {
            case 'daily': 
                return true;
            case 'pick_ticket':
                return true; // Si asignado al rol o es ticket personal
            case 'create_branch':
                return this.validateBranchName(); // Validar patrón semántico
            case 'open_pr':
                return this.validatePRRequirements();
            default:
                return false;
        }
    },
    
    validateBranchName() {
        const field = document.querySelector('[data-branch-name]');
        const pattern = /^(feat|fix|docs|refactor|test)/;
        
        if (!field || !field.value) return false;
        
        if (!pattern.test(field.value)) {
            alert('El nombre de rama debe seguir el patrón: feat/TICKET-descripcion');
            return false;
        }
        
        return true;
    },
    
    // Toggle entre modo guiado y libre (solo si profesor no bloqueó)
    toggleLearningMode() {
        const newMode = this.currentStep === 'guided' ? 'free' : 'guided';
        
        if (App.state.modeLocked) {
            alert('No puedes cambiar el modo porque ha sido bloqueado por el profesor.');
            return false;
        }
        
        App.updateUserMode(App.state.user.id, newMode);
    }
};
```

## 🗄️ Schema Database (MariaDB 8.0+)

### Tabla `users`

| Column | Type | Description |
|--------|------|-------------|
| `id` | INT UNSIGNED AUTO_INCREMENT | PK |
| `name` | VARCHAR(100) | Nombre del usuario real |
| `email` | VARCHAR(160) UNIQUE | Email único |
| `password_hash` | VARCHAR(255) | Hash bcrypt de contraseña |
| `sprint_role` | ENUM('teacher', 'product_owner', 'tech_lead', 'frontend', 'backend', 'qa') | Rol en sprint |
| `learning_mode` | ENUM('guided', 'free') | Modo guiado/libre |
| `mode_locked_by_teacher` | TINYINT(1) | Restricción docente |
| `daily_step` | ENUM('daily', 'pick_ticket', ... 'completed') | Progreso actual del alumno |
| `created_at` | DATETIME | Hora de registro |

### Tabla `tickets`

| Column | Type | Description |
|--------|------|-------------|
| `id` | INT UNSIGNED AUTO_INCREMENT | PK |
| `code` | VARCHAR(10) UNIQUE | Código ticket (T-XXXXXX) |
| `title` | VARCHAR(255) | Título de tarea |
| `description` | TEXT | Descripción |
| `assignee_id` | INT | ID del usuario asignado |

## 🔐 Autenticación PHP (PHP PDO + bcrypt)

### Archivo `api.php`:

```php
<?php
header('Content-Type: application/json');

require_once 'src/config.php';
require_once 'src/db.php';
require_once 'src/bootstrap.php'; // Funciones de autenticación

$action = $_POST['action'] ?? '';
$method = $_SERVER['REQUEST_METHOD'];
$user = getUserSessionData(); // Comprobar sesión, retorna usuario o null

http_response_code(200); // Por defecto OK

switch ($action) {
    case 'login':
        if ($method === 'POST') {
            try {
                $email = $_POST['email'] ?? '';
                $password = $_POST['password'] ?? '';
                
                if (empty($email) || empty($password)) {
                    http_response_code(400);
                    echo json_encode([
                        'status' => 'error', 
                        'message' => 'Email y contraseña son obligatorios.'
                    ]);
                    break;
                }
                
                // Buscar usuario en base de datos
                $stmt = DB::pdo->prepare("SELECT * FROM users WHERE email = ? LIMIT 1");
                $result = $stmt->execute([$email]);
                $row = $result->fetch(PDO::FETCH_ASSOC);
                
                if (empty($row)) {
                    http_response_code(404);
                    echo json_encode([
                        'status' => 'error', 
                        'message' => 'Usuario no encontrado.'
                    ]);
                    break;
                }
                
                // Verificar Password Hash en BCrypt (PHP's password_hash())
                $passwordHash = password_verify($password, $row['password_hash']);
                
                if ($passwordHash) {
                    http_response_code(200);
                    echo json_encode([
                        'status' => 'success', 
                        'user' => [
                            'id' => (int)$row['id'],
                            'name' => $row['name'],
                            'email' => $row['email'],
                            'sprint_role' => $row['sprint_role'],
                            'learning_mode' => $row['learning_mode'],
                            'mode_locked_by_teacher' => (int)$row['mode_locked_by_teacher'],
                            'daily_step' => $row['daily_step'],
                        ]
                    ]);
                    break;
                }
                
                http_response_code(401);
                echo json_encode([
                    'status' => 'error', 
                    'message' => 'Contraseña incorrecta.'
                ]);
                break;
            } catch (Exception $e) {
                http_response_code(500);
                echo json_encode([
                    'status' => 'error', 
                    'message' => 'Error de autenticación del servidor.'
                ]);
                break;
            }
        }
        break; // FIN CASE 'login'
        
    case 'get_profile':
        if (isset($user)) {
            http_response_code(200);
            echo json_encode([
                'status' => 'success', 
                'user' => $user
            ]);
            break;
        } else {
            http_response_code(401);
            echo json_encode([
                'status' => 'error', 
                'message' => 'Sesión no iniciada.'
            ]);
            break;
        }
        break; // FIN CASE 'get_profile'
        
    // ... más cases (case 'tickets', case 'create_pr', etc.)
}

// Fallback por defecto / error si acción inválida
http_response_code(500);
echo json_encode([
    'status' => 'error', 
    'message' => 'Acción no soportada o API desconocida.'
]);
?>
```

## 🌟 Próximas Mejoras (v2.0)

- [ ] **GitHub Integration**: Conexión real con GitHub API para repositorios y commits
- [ ] **Notificaciones en tiempo real** (Socket.io/Server-Sent events)
- [ ] **Migrations de base de datos** automáticas
- [ ] **Dashboard de analíticas** por profesor/administrador
- [ ] **Importación/exportación** proyectos completas
- [ ] **Sprints múltiples** - soporte para sprints consecutivas

## 📧 Contacto & Soporte

Proyecto desarrollado con:
- PHP 8.x + MariaDB 8.0+ (o MySQL 8.0+)
- ECMAScript 2026 (compatibility layer)
- Ollama/Qwen3.5:4b en backend para lógica compleja (opcional)

---

**¡Bienvenido al Simulador de Equipo Fullstack!** 🎉  
Comienza aprendiendo desde el primer día con **modo guiado**.
