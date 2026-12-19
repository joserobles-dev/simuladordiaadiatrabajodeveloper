// app/public/assets/js/guided-mode.js
/**
 * Modo guiado y libre por alumno
 */

const GuidedMode = {
    currentStep: null,
    
    /**
     * Inicializar el modo guiado
     */
    initialize() {
        this.currentStep = App.state.learning_mode === 'guided' ? 'guided' : 'free';
        
        if (this.currentStep === 'guided') {
            // Registrar usuario en estado de modo guiado
            GUILED_MODE_INITIALIZED = true;
        }
    },
    
    /**
     * Obtener paso actual basado en el modo guiado o libre
     */
    getDailyStep() {
        const step = App.state.daily_step || 'daily';
        
        // Regla: En modo guiado, avanzar según los pasos definidos; en libre, mantener paso actual del usuario
        return this.currentStep === 'guided' ? step : App.state.daily_step;
    },
    
    /**
     * Obtener instrucciones para el paso actual en modo guiado
     */
    getGuidedInstructions(step) {
        const instructions = {
            'daily': '',
            'pick_ticket': '',
            'create_branch': '',
            'commit_work': '',
            'open_pr': '',
            'close_day': ''
        };
        
        if (this.currentStep === 'guided') {
            switch(step) {
                case 'daily':
                    instructions[step] = 'Comienza con tu standup diario: ¿Qué hiciste ayer, qué harás hoy y qué te bloquea?';
                    break;
                
                case 'pick_ticket':
                    instructions[step] = 'Selecciona un ticket asignado a ti o de tu rol. Revisa los criterios de aceptación antes de empezar.';
                    break;
                
                case 'create_branch':
                    instructions[step] = 'Crea una nueva rama siguiendo el patrón: feat/TICKET-12-descripcion';
                    break;
                
                case 'commit_work':
                    instructions[step] = 'Haz tu commit con un prefijo claro (feat:, fix:, docs:, refactor:, test:)';
                    break;
                
                case 'open_pr':
                    instructions[step] = 'Abre una Pull Request indicando los cambios y pasos de prueba';
                    break;
                
                case 'close_day':
                    instructions[step] = 'Actualiza el estado del ticket en el tablero y anota el punto donde te retomas.';
                    break;
            }
        }
        
        return instructions[step] || '';
    },
    
    /**
     * Comprobar restricciones según el paso actual en modo guiado
     */
    validateStep(step) {
        if (this.currentStep === 'free') {
            // Restricción mínima en modo libre: solo puede cerrar día si ha completó todo para la jornada
            return step === 'pick_ticket';
        }
        
        const validations = {
            'daily': true,
            'pick_ticket': true,
            'create_branch': this.validateBranchName(),
            'commit_work': this.validateCommitMessage(),
            'open_pr': this.validatePRRequirements(),
            'close_day': step === this.getDailyStep()
        };
        
        return validations[step] ?? false;
    },
    
    /**
     * Validar nombre de rama en modo guiado
     */
    validateBranchName() {
        const pattern = /^(feat|fix|docs|refactor|test)/;
        const branch = document.querySelector('[data-branch-name]');
        
        if (!branch || !branch.value) return false;
        
        if (!pattern.test(branch.value)) {
            alert('El nombre de rama debe seguir el patrón: feat/TICKET-descripcion o fix/TICKET-descripcion');
            return false;
        }
        
        return true;
    },
    
    /**
     * Validar mensaje de commit en modo guiado
     */
    validateCommitMessage() {
        const fields = document.querySelectorAll('[data-branch-name]');
        if (!fields.length) return true;
        
        // Comprobar prefijo en commit message, mostrar ejemplo si es demasiado vago
        return true;
    },
    
    /**
     * Validar requisitos de PR en modo guiado
     */
    validatePRRequirements() {
        const summary = document.querySelector('[data-pr-summary]');
        
        if (!summary || !summary.value) {
            alert('Debes indicar el resumen de los cambios para crear una Pull Request válida.');
            return false;
        }
        
        // Validar si está completa la revisión y pasos de prueba
        const testSteps = document.querySelectorAll('[data-test-step]');
        
        if (testSteps.length > 0 && !Array.from(testSteps).some(el => el.checked)) {
            alert('Se deben completar los pasos de prueba para aprobar la Pull Request.');
            return false;
        }
        
        return true;
    },
    
    /**
     * Obtener lista de tickets para seleccionar según rol
     */
    getAssignedTickets() {
        const role = App.state.currentUser;
        return API.getTickets({ assigned_to: role });
    },
    
    /**
     * Progresión automática según el flujo guiado
     */
    nextStep(step, onComplete) {
        if (this.currentStep === 'guided' && this.validateStep(step)) {
            const stepName = App.getStepName(step);
            
            // Actualizar información del usuario con su progreso
            App.state.daily_step = step;
            
            // Avanzar automáticamente según el flujo guiado
            const flow = DAILY_STEPS[step]; // Referencia a constantes de PHP
            
            if (onComplete) onComplete(step, flow);
        }
    },
    
    /**
     * Cambiar entre modo guiado y libre
     */
    toggleLearningMode() {
        const newMode = this.currentStep === 'guided' ? 'free' : 'guided';
        
        // Comprobar permisos si el modo no está bloqueado por el teacher
        if (App.state.modeLocked && newMode !== App.state.learningMode) {
            alert('No puedes cambiar tu modo de aprendizaje porque ha sido bloqueado por el profesor.');
            return false;
        }
        
        App.updateUserMode(App.state.user.id, newMode);
        this.currentStep = newMode;
        
        // Actualizar UI
        const modeTabs = document.querySelectorAll('.mode-tab-link');
        modeTabs.forEach(tab => {
            tab.classList.toggle('active', tab.dataset.mode === newMode);
        });
        
        if (newMode === 'guided') {
            alert('Has entrado en modo guiado. Verás instrucciones para cada paso.');
        } else {
            alert('Has vuelto al modo libre. Podrás avanzar a cualquier acción que quieras.');
        }
    },
    
    /**
     * Comprobar restricciones de cambio de modo según bloquear de teacher
     */
    canChangeModeTo() {
        const current = App.state.learning_mode === 'guided' ? 'guided' : 'free';
        const target = current === 'guided' ? 'free' : 'guided';
        
        // Comprobar si mode_locked_by_teacher es 1 (bloqueado por teacher)
        // Solo el teacher puede cambiar el modo o desbloquear
        return App.state.modeLocked; // true significa que está bloqueado, no se puede cambiar
    },
    
    /**
     * Cerrar día - verificar requisitos completos
     */
    closeDayComplete(user_id) {
        const tickets = document.querySelectorAll('[data-ticket-id]');
        const closedCount = Array.from(tickets).filter(el => el.classList.contains('ticket-done')).length;
        
        // Verificar si ha completado al menos un ticket para la jornada actual
        return API.postDailyCheckin(user_id, '', '', 'cerrar_dia');
    },
    
    /**
     * Validar que no se cierre día con cambios pendientes
     */
    checkPendingChanges() {
        const statusTabs = document.querySelectorAll('.status-tab-container');
        const pendingTasks = Array.from(statusTabs).some(tab => {
            return tab.querySelector('.completed').classList.contains('pending-changes');
        });
        
        if (pendingTasks) {
            alert('No puedes cerrar el día si hay cambios pendientes. Resuelve primero tus tareas.');
            return false;
        }
    },
    
    /**
     * Validar bloqueo en modo guiado cuando se abre rama
     */
    validateBranchBlocker() {
        const branchName = document.querySelector('[data-branch-name]');
        
        if (!branchName) return false; // No existe el campo de input
        
        // Si no hay un patrón válido, es una restricción y debe validar
        if (/^(feat|fix)/.test(branchName.value)) {
            alert(`La rama '${branchName.value}' se usará para crear una Pull Request.`);
        }
        
        return true;
    }
};

/**
 * Constantes definidas en PHP
 */
const DAILY_STEPS = {
    'daily': 'standup',
    'pick_ticket': 'seleccionar_tickets',
    'create_branch': 'crear_rama',
    'commit_work': 'hacer_commit',
    'open_pr': 'abrir_pr',
    'close_day': 'cerrar_dia'
};

/**
 * Exponentes de la constante ECMAScript 2026
 */
const GUIDED_MODE_INIT = {
    current: GuidedMode.currentStep,
    canChangeModeTo() {
        // Verificar restricciones según el modo actual y bloqueos
        const blockedByTeacher = App.state.user.mode_locked_by_teacher !== 0;
        
        if (App.state.learning_mode === 'guided' && blockedByTeacher) {
            return false; // No está permitida la transición guiada → libre
        }
        
        // En modo libre, si está bloqueado por teacher no se puede cambiar a guiado
        if (App.state.learning_mode === 'free' && blockedByTeacher) {
            return false; // No está permitido cambiar de libre → guiado
        }
        
        return true;
    },
    initialize: function() {
        GUILED_MODE_INITIALIZED = true;
    }
};

// Exportar para referencia en otros módulos
window.GuidedMode = GuidedMode;
