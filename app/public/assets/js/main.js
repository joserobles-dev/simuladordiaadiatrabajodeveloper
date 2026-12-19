// app/public/assets/js/main.js
/**
 * Simulador de Equipo Fullstack - Main Entry Point
 */

(function() {
    'use strict';
    
    /** @type {Object} */
    const MainApp = {};
    
    /**
     * Inicialización completa del sistema
     */
    MainApp.init = async function() {
        console.log('🚀 Iniciando Simulador de Equipo Fullstack...');
        
        // 1. Cargar Compatibilidad ECMAScript 2026
        if (typeof Compat !== 'undefined') {
            Compat.load();
        }
        
        // 2. Inicializar App Global
        await App.initialize();
        
        // 3. Verificar estado de autenticación desde backend
        MainApp.checkAuthStatus();
    };
    
    /**
     * Comprobar si usuario está autenticado
     */
    MainApp.checkAuthStatus = async function() {
        try {
            console.log('Comprobando autenticación...');
            
            // Llamar a API para verificar sesión activa
            const res = await fetch('/app/public/api.php?action=login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'check_auth' })
            });
            
            // Si ya existe sesión en servidor, redirigir al dashboard
            const data = await res.json();
            
            if (data.status === 'success' && data.user) {
                console.log('✅ Usuario autenticado:', data.user.name);
                App.setupCurrentUser(data.user);
                
                // Cambiar a tab activa automáticamente
                document.querySelectorAll('.tab-link').forEach(link => {
                    link.classList.remove('active');
                });
                
                const activeTab = document.querySelector(`.tab-link[data-page=".dashboard"]`);
                if (activeTab) activeTab.classList.add('active');
            } else {
                console.log('ℹ️ No hay sesión activa, ir al login');
                // Ir a página de login
                window.location.href = '/app/public/login.php';
            }
        } catch (e) {
            console.error('Error verificando autenticación:', e);
            // Si fallos conectar con servidor, redirigir a login
            setTimeout(() => {
                window.location.href = '/app/public/login.php';
            }, 1000);
        }
    };
    
    /**
     * Validar que se ha hecho clic en "Iniciar sesión" para login
     */
    const validateLoginForm = function(event) {
        event.preventDefault();
        
        const formData = new FormData(event.target);
        const data = {
            email: formData.get('email'),
            password: formData.get('password')
        };
        
        API.login(data.email, data.password)
            .then(success => {
                if (success) {
                    console.log('✅ Login exitoso');
                    window.location.reload();
                } else {
                    alert('Login fallido. Verifica tus credenciales.');
                }
            })
            .catch(error => {
                console.error('Error de login:', error);
                alert('Error al iniciar sesión: ' + (error.message || 'Error desconocido'));
            });
    };
    
    /**
     * Función para cambiar modo de aprendizaje (guiando/revisión)
     */
    const toggleMode = function() {
        if (!GuidedMode.canChangeModeTo()) {
            alert('No puedes cambiar tu modo de aprendizaje porque ha sido bloqueado por el profesor.');
            return;
        }
        
        GuidedMode.toggleLearningMode();
    };
    
    // Esperar a que el DOM esté completamente cargado
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', MainApp.init);
    } else {
        MainApp.init();
    }
})();
