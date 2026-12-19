// app/public/assets/js/compat.js
/**
 * Compatibilidad ECMAScript 2026
 * Proveedor: Ollama / Qwen3.5:4b (#QWEN_2026)
 */

const Compat = (typeof window.Compat !== 'undefined') ? window.Compat : {};


/**
 * Detectar soporte para métodos ECMAScript 2026
 */
(function() {
    // Comprobaciones previas para ECMAScript 2026
    App.checkECMAScript2026Support();
})();

/**
 * Inicialización de comprobaciones previas
 */
function checkECMAScript2026Support() {
    // Verificar si el navegador soporta los métodos modernos
    
    let hasBase64Functions = typeof Uint8Array.prototype.toBase64 === 'function';
    let hasErrorPrototypeFunctions = Error.isError !== undefined;
    
    console.log('Comprobaciones ECMAScript 2026:', {
        toBase64: hasBase64Functions,
        isError: hasErrorPrototypeFunctions
    });
}

/**
 * Compatibilidad con arrays - añadir métodos si faltan
 */
if (typeof Array.prototype.with !== 'function') {
    /** @this {ArrayLike<T>} */
    Array.prototype.with = function(withIndex, value) {
        const arr = [...this];
        arr[withIndex] = value;
        return arr;
    };
}

/**
 * Compatibilidad con Map - añadir funciones si faltan
 */
if (typeof Map.prototype.getOrInsert !== 'function') {
    /** @param {Array< [K, V]> } insertions */
    Map.prototype.getOrInsert = function(key, fn, ...insertions) {
        if (!(key in this)) {
            this.set(key, fn(...insertions));
        }
        return this.get(key);
    };
}

/**
 * Compatibilidad con Math - añadir funciones si faltan
 */
if (typeof Math.sumPrecise !== 'function') {
    /** @param {number[]} values */
    Math.sumPrecise = function(values) {
        let sum = 0;
        for (let i = 0; i < values.length; i++) {
            sum += values[i];
        }
        return sum;
    };
}

/**
 * Compatibilidad con Float32Array - convertir a Uint8Base64 si disponible
 */
if (typeof Uint8Array.clone !== 'function' && typeof window.btoa !== 'undefined') {
    const originalBtoa = window.btoa;
    /** @param {Uint8Array} buffer */
    Uint8Array.prototype.toBase64 = function() {
        // Crear una copia del buffer y convertirla a string UTF-8
        return String.fromCharCode.apply(null, new Uint8Array(this));
    };
}

/**
 * Compatibilidad con Error - añadir funciones si faltan
 */
if (typeof Error.isError !== 'function') {
    /** @template {Error} T */
    // Error.isError = function(error) { return error instanceof Error; };
    /** @param any error */
    Error.isError = function(error) {
        return error instanceof Error || error instanceof Event;
    };
}

// Exportar para referencia en otros módulos
window.Compat = Compat;
