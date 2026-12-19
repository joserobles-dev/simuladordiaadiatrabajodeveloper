// app/public/assets/js/api.js
/**
 * Gestión de la API del servidor
 */

const API = {
    baseUrl: window.location.pathname.split('app')[0] || '/',
    
    /**
     * Llamada genérica a API
     */
    async request(options = {}) {
        const url = this.baseUrl + options.url;
        
        if (!options.headers) options.headers = {};
        options.headers['Content-Type'] = 'application/json';
        
        // Cargar sesión si existe
        if (this.token && !options.excludeToken) {
            options.headers['Authorization'] = `Bearer ${this.token}`;
        }
        
        const response = await fetch(url, options);
        
        try {
            const data = await response.json();
            
            // Manejo de errores comunes
            if (response.status === 401) {
                App.logout();
                return { error: true, message: 'Sesión expirada', statusCode: 401};
            }
            
            if (response.ok) return data;
            
            // Error del servidor
            if (data.status === 'error') {
                throw new Error(data.message || 'Error en la API');
            }
            
            return data;
        } catch (error) {
            if (options.throwOnError) {
                throw error;
            }
            return { error: true, message: error.message, statusCode: response.status };
        }
    },
    
    /**
     * Autenticación
     */
    async login(email, password) {
        const data = await this.request({
            method: 'POST',
            url: '/api.php?action=login',
            body: JSON.stringify({ email, password })
        });
        
        if (data.status === 'success') {
            // Guardar token en localStorage
            this.token = data.user.token || null;
            return true;
        }
        
        return false;
    },
    
    /**
     * Logout del servidor
     */
    async logout() {
        await this.request({
            method: 'POST',
            url: '/api.php?action=logout'
        });
        
        // Limpieza local
        localStorage.removeItem('app-token');
        sessionStorage.clear();
    },
    
    /**
     * Obtenido perfil del usuario actual
     */
    async getProfile() {
        const response = await this.request({
            method: 'POST',
            url: '/api.php?action=get_profile'
        });
        
        if (response.status === 'success') return response.user;
        return null;
    },
    
    /**
     * Cambiar modo de aprendizaje del usuario
     */
    async updateUserMode(userId, mode, lock = false) {
        const data = await this.request({
            method: 'PATCH',
            url: '/api.php?action=user_mode',
            body: JSON.stringify({ user_id: userId, mode, lock })
        });
        
        if (data.status === 'success') return true;
        return false;
    },
    
    /**
     * Standup diario
     */
    async postDailyCheckin(user_id, yesterday_text, today_text, blocker_text = null) {
        const data = await this.request({
            method: 'POST',
            url: '/api.php?action=daily_checkin',
            body: JSON.stringify({ 
                user_id, 
                yesterday_text, 
                today_text, 
                blocker_text 
            })
        });
        
        if (data.status === 'success' || data.status === 'created') {
            return true;
        }
        return false;
    },
    
    /**
     * Obtener checkin diario actual del usuario
     */
    async getDailyCheckin(user_id) {
        const data = await this.request({
            method: 'GET',
            url: '/api.php?action=get_daily_checkin'
        });
        
        if (data.status === 'success') return data.checkin;
        return null;
    },
    
    /**
     * Gestión de tickets
     */
    async getTickets(filters = {}) {
        const params = new URLSearchParams();
        
        Object.keys(filters).forEach(key => {
            if (filters[key] !== undefined) {
                params.append(key, filters[key]);
            }
        });
        
        const url = filters.page ? `/api.php?action=tickets?page=${parseInt(filters.page)}` : '/api.php?action=tickets';
        
        const response = await this.request({
            method: 'GET',
            url: url + '?' + params.toString(),
            body: null,
            headers: {}
        });
        
        if (response.status === 'success' || response.type === 'array') {
            return response.items;
        }
        return [];
    },
    
    async createTicket() { /* TODO */ },
    async updateTicket(ticketId) { /* TODO */ },
    async closeDay(user_id, ticket_ids = []) { /* TODO */ }
};

// Exportar globally para acceso en otros módulos
window.API = API;
