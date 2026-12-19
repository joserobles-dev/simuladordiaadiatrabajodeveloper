// app/public/assets/js/app.js
/**
 * Simulador de Equipo Fullstack - Main Application
 */

const App = {
    state: {},
    
    /**
     * Inicializa la aplicación
     */
    async initialize() {
        console.log('Inicializando aplicación...');
        
        // Cargar datos del usuario en sesión
        this.state.user = await this.loadUserSession();
        this.state.currentUser = App.getRoleName(this.state.user.sprint_role);
        this.state.learningMode = this.state.user.learning_mode;
        this.state.modeLocked = this.state.user.mode_locked_by_teacher === 1;
        this.state.dailyStep = this.state.user.daily_step;
        
        // Inicializar módulos
        app.initDeps();
        
        // Cargar estado actual del usuario
        await App.setupCurrentUser();
        
        // Renderizar componentes en navegación
        const navItem = document.querySelector(`.tab-link[data-page='${App.currentPage}']`);
        if (navItem) {
            App.pageLoaded(navItem.dataset.page);
        } else {
            // Cambiar a tab activo automáticamente
            await App.changeActiveTab('dashboard');
        }
    },
    
    /**
     * Cargar datos del usuario en sesión
     */
    async loadUserSession() {
        try {
            const response = await fetch('/api.php', {
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify({ action: 'get_profile' })
            });
            
            const data = await response.json();
            if (data.status === 'success') {
                return data.user;
            }
        } catch (error) {
            console.error('Error cargando perfil usuario:', error);
        }
        return null;
    },
    
    /**
     * Configurar datos del usuario actual de sesión
     */
    async setupCurrentUser() {
        try {
            const response = await fetch('/api.php', {
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify({ action: 'get_profile' })
            });
            
            const data = await response.json();
            if (data.status === 'success') {
                this.state.currentUser = App.getRoleName(data.user.sprint_role);
                this.state.learningMode = data.user.learning_mode;
                this.state.modeLocked = data.user.mode_locked_by_teacher === 1;
                this.state.dailyStep = data.user.daily_step;
            }
        } catch (error) {
            console.error('Error actualizando perfil:', error);
        }
    },
    
    /**
     * Obtener nombre de rol para UI
     */
    getRoleName(role) {
        const roles = {
            'teacher': 'Profesor',
            'product_owner': 'Product Owner',
            'tech_lead': 'Tech Lead',
            'backend': 'Backend Developer',
            'frontend': 'Frontend Developer',
            'qa': 'QA / Tester'
        };
        return roles[role] || role;
    },
    
    /**
     * Inicializar librerías de dependencias
     */
    initDeps() {
        // Cargar compatibilidad ECMAScript 2026
        if (typeof Compat !== 'undefined') {
            Compat.load();
        }
        
        // Módulos específicos
        const modules = {
            'board': () => import('./board.js'),
            'chat': () => import('./chat.js'),
            'api': () => import('./api.js'),
            'guided-mode': () => import('./guided-mode.js')
        };
        
        Object.values(modules).forEach(async (importFn) => {
            try {
                await importFn();
            } catch (error) {
                console.warn('Módulo no cargado:', error);
            }
        });
    },
    
    /**
     * Obtener nombre de paso diario
     */
    getStepName(step) {
        const steps = {
            'daily': 'Standup diario',
            'pick_ticket': 'Seleccionar tickets',
            'create_branch': 'Crear rama (branch push)',
            'commit_work': 'Hacer commit',
            'open_pr': 'Abrir PR interna',
            'close_day': 'Cerrar día'
        };
        return steps[step] || step;
    },
    
    /**
     * Cambiar tab activa
     */
    async changeActiveTab(page) {
        document.querySelectorAll('.tab-link').forEach(link => link.classList.remove('active'));
        const activeLink = document.querySelector(`.tab-link[data-page='${page}']`);
        if (activeLink) activeLink.classList.add('active');
        
        App.currentPage = page;
        
        // Renderizar página si existe
        App.setupPageHandlers(page);
    },
    
    /**
     * Configurar handlers de eventos por página
     */
    setupPageHandlers(page) {
        const handlers = {
            'dashboard': [App.initDashboard, App.initBoard],
            'standup': [App.initStandupModal],
            'tickets': [App.initTickets],
            'chat': [App.initChat],
            'video': [App.initVideoContainer],
            'settings': []
        };
        
        handlers[page]?.forEach(fn => { fn(); });
    },
    
    /**
     * Página cargada
     */
    pageLoaded(page) {
        // Actualizar UI según modo de aprendizaje y perfil
        this.checkUserLearningMode(this.state.learningMode);
        this.setupCurrentUser();
        
        // Ejecutar handlers específicos
        const handlers = [
            App.initDashboard,
            App.initBoardsHandler,
            App.initTicketsHandler
        ];
        
        if (this.pageLoaded) {
            this.checkUserLearningMode(this.state.learningMode);
            document.querySelectorAll(`.tab-link[data-page='.${page}']`).forEach(link => {
                link.classList.add('active');
                App.setupPageHandlers(page);
            });
        }
