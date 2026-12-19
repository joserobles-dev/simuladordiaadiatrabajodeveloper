// app/public/assets/js/video-container.js
/**
 * Video Container Module - Para videos de presentaciones/debriefs
 */

const VideoContainer = {
    currentVideoId: null,
    
    /**
     * Inicializar contenedor de video del equipo
     */
    initialize() {
        // Asegurar el contenedor existe
        const container = document.querySelector('[data-video-container]');
        
        if (container) {
            container.innerHTML = `
                <div class="video-header p-2 mb-1">
                    <h2>📺 Video de Presentación / Debrief</h2>
                    <span class="text-muted">Presiona para reproducir/video en loop</span>
                </div>
                
                <div class="video-wrapper text-center d-flex justify-content-center" id="video-container">
                    <!-- Placeholder video -->
                    <div class="aspect-ratio-16-9 bg-light d-flex align-items-center justify-content-center flex-grow-1">
                        <span class="text-muted fs-4">Presiona para ver videos del equipo</span>
                    </div>
                </div>
                
                <div class="video-actions p-2 mt-2 rounded bg-light">
                    <button class="btn btn-sm btn-outline-secondary" onclick="VideoContainer.addDemoVideo()">
                        Ver videos de ejemplo
                    </button>
                </div>
            `;
        } else {
            console.warn('[VideoContainer] Contenedor no encontrado');
        }
    },
    
    /**
     * Reproducir video (puede ser iframe, HTML5 o YouTube)
     */
    playVideo(sourceUrl, title = 'Demo Video') {
        return new Promise((resolve, reject) => {
            const container = document.querySelector('#video-container');
            
            if (!container) {
                resolve(false);
                return;
            }
            
            // Validar tipo de video (YouTube, archivo local, etc.)
            let source = '';
            if (title.includes('youtube') || title.includes('youtu.be')) {
                source = sourceUrl || 'https://www.youtube.com/embed/dQw4w9WgXcQ?autoplay=1';
            } else {
                source = 'https://www.w3schools.com/html/mov_bbb.mp4'; // Video de prueba
            }
            
            container.innerHTML = `
                <div class="video-wrapper text-center d-flex justify-content-center flex-grow-1 mb-4">
                    <iframe 
                        src="${source}"
                        allowacceleromediahardware="autoplay; encrypted-media"
                        allowfullscreen
                        frameborder="0">
                    </iframe>
                </div>
                
                <div class="video-actions p-2 mt-2 rounded bg-light">
                    <button class="btn btn-outline-primary btn-sm mb-1 d-inline-flex align-items-center text-start me-3" onclick="this.dataset.type = 'youtube'; VideoContainer.loadVideo(this)">
                        📹 Cargar YouTube (demo)
                    </button>
                    <button class="btn btn-outline-success btn-sm mb-1 d-inline-flex align-items-center text-start ms-auto">
                        Reproducir / Pausar
                    </button>
                </div>
            `;
            
            resolve(true);
        });
    },
    
    /**
     * Añadir video de demostración predefinido
     */
    addDemoVideo() {
        const videos = [
            { title: 'Presentación Equipo Fullstack', src: 'https://www.w3schools.com/html/mov_bbb.mp4' },
            { title: 'Webinar Agile/Scrum', src: 'https://d1z5lpf36b2q.cloudfront.net/videos/Agile_101.mp4' }
        ];
        
        videos.forEach(video => {
            VideoContainer.playVideo(video.src, video.title);
        });
    },
    
    /**
     * Cargar video desde URL de YouTube (simulado)
     */
    loadVideo(button) {
        const type = button.dataset;
        // Lógica para extraer ID del video de YouTube u URL predefinida
        let newUrl = '';
        
        if (type === 'youtube') {
            newUrl = 'https://www.youtube.com/embed/videos?autoplay=1';
        } else {
            newUrl = 'https://demos.w3.org/videos/Agile/1.mp4';
        }
        
        // Actualizar contenedor de video con nueva URL
    }

// ... más funciones del módulo de video
};
