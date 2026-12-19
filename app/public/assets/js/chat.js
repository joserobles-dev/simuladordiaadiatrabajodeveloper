// app/public/assets/js/chat.js
/**
 * Team Chat Module
 */

const Chat = {
    connected: false,
    messages: [],
    
    /**
     * Inicializar chat del equipo
     */
    async initialize() {
        this.connected = true;
        
        // Cargar mensajes recientes
        await this.loadMessages();
        
        // Suscribirse a nuevos mensajes
        this.subscribeToEvents();
    },
    
    /**
     * Cargar mensajes desde base de datos/Redis
     */
    async loadMessages() {
        try {
            const res = await fetch('/app/public/api.php?action=team_chat', {
                method: 'GET'
            });
            
            const data = await res.json();
            
            if (data.status === 'success') {
                this.messages = data.items || [];
                this.renderMessages();
            }
        } catch(err) {
            console.error('Error cargando mensajes:', err);
        }
    },
    
    /**
     * Enviar mensaje al equipo
     */
    async sendMessage(content, authorId = null) {
        if (!content.trim() || !this.connected) return;
        
        try {
            const res = await API.request({
                method: 'POST',
                url: '/app/public/api.php?action=post_team_chat_message',
                body: JSON.stringify({ 
                    content, 
                    author_id: authorId || App.state.user.id 
                }),
                headers: {'Content-Type': 'application/json'}
            });
            
            if (res.status === 'success') {
                this.messages.push(content);
                this.renderMessages(); // Actualizar UI
                return true;
            } else {
                alert('Error al enviar mensaje');
                return false;
            }
        } catch (err) {
            console.error('Error enviando mensaje:', err);
            return false;
        }
    },
    
    /**
     * Renderizar mensajes en UI
     */
    renderMessages() {
        const container = document.querySelector('[data-team-chat-container]');
        
        if (container) {
            
Container.innerHTML = ''; // Limpiar previo
        
        this.messages.forEach(msg => {
            const messageItem = document.createElement('div');
            messageItem.className = 'message-item';
            messageItem.innerHTML = `
                <p class="author-name">${msg.author}:</p>
                <p class="message-body">${msg.content}</p>
            `;
            
            container.appendChild(messageItem);
        });
        
        // Añadir scroll automático al final
        if (container.scrollTop + 200 < container.scrollHeight) {
            container.scrollTop = container.scrollHeight;
        }
    },
    
    /**
     * Suscribirse a eventos del servidor en tiempo real
     */
    subscribeToEvents() {
        // Si estás usando eventos de socket, Server-Sent events, etc.
        const eventSource = new EventSource('/app/public/events/stream.php');
        
        eventSource.onmessage = (event) => {
            const data = JSON.parse(event.data);
            
            if (data.type === 'chat_message') {
                this.messages.push(data.message);
                this.renderMessages();
            }
        };
        
        eventSource.onerror = () => {
            console.warn('Evento de conexión desechado, intentando reconexión...');
            // Intentar reconectar si cae la conexión
        };
    },
    
    /**
     * Cerrar chat
     */
    close() {
        this.connected = false;
        document.querySelector('[data-team-chat-container]').innerHTML = '';
    }
};
