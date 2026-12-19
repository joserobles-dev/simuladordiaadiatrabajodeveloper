// app/public/assets/js/board.js
/**
 * Kanban Board Management Module
 */

const Board = {
    columns: ['todo', 'in_progress', 'open', 'done'],
    
    /**
     * Renderizar el tablero de Kanban
     */
    render() {
        const container = document.querySelector('[data-kanban-container]');
        
        if (container) {
            // Limpiar contenido previo
            Container.innerHTML = '';
            
            this.columns.forEach(col => {
                const columnContainer = document.createElement('div');
                columnContainer.className = 'kanban-column';
                columnContainer.dataset.column = col;
                
                const header = document.createElement('h3');
                const labelMap = {
                    'todo': 'Toda Pendiente',
                    'in_progress': 'En Progreso',
                    'open': 'Abierto',
                    'done': 'Completado'
                };
                
                header.textContent = labelMap[col] || col;
                columnContainer.appendChild(header);
                
                const ticketsColumn = document.createElement('div');
                ticketsColumn.className = 'tickets-column';
                
                // Obtener tickets para esta columna
                const tickets = Board.getTicketsForColumn(col);
                tickets.forEach(ticket => {
                    ticketElement.appendChild(tickets);
                });
                
                columnContainer.appendHeader();
                columnContainer.appendChild(ticketsColumn);
            
            containerContainer = document.createElement('div');
            containerContainer.className = 'kanban-column-container';
            // ... renderizado más...
        }
    },

    /**
     * Obtener tickets filtrados por columna
     */
    getTicketsForColumn(column, filters = {}) {
        const res = await API.getTickets({...filters, column});
        
        if (res.length) {
            return res;
        }
        
        return [];
    },

    /**
     * Crear nuevo ticket en tablero
     */
    async createTicketInBoard(ticketData) {
        try {
            const res = await API.request({
                method: 'POST',
                url: '/app/public/api.php?action=create_ticket',
                body: JSON.stringify(ticketData),
                headers: {'Content-Type': 'application/json'}
            });

            if (res.status === 'success') {
                console.log('✅ Ticket creado:', ticketData);
                await Board.render(); // Refrescar vista
                return true;
            } else {
                alert('Error al crear el ticket: ' + (res.message || 'Error desconocido'));
                return false;
            }
        } catch (err) {
            console.error('Error creando ticket:', err);
            alert('Error de red al crear ticket');
            return false;
        }
    },

    /**
     * Editar ticket existente
     */
    async editTicket(ticketId, newData) {
        try {
            const res = await fetch('/app/public/api.php?action=update_ticket', {
                method: 'PATCH',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify({ ticket_id: ticketId, ...newData })
            });

            if (res.status === 'success') {
                console.log('✅ Ticket actualizado');
                await Board.render();
                return true;
            } else {
                alert('Error al actualizar el ticket: ' + res.message);
                return false;
            }
        } catch (err) {
            console.error('Error editando ticket:', err);
            return false;
        }
    }

// ... más funciones del módulo de tablero
};
