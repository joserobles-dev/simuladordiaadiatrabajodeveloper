// app/public/assets/js/api.js
/**
 * Cliente de la API del Simulador de Equipo Fullstack.
 * - Rutas relativas a app/public/ (funciona en raíz o subdirectorio).
 * - Sesión por cookie HttpOnly (sin tokens en localStorage).
 * - Token CSRF en la cabecera X-CSRF-Token para toda mutación.
 */
(function () {
    'use strict';

    class ApiError extends Error {
        constructor(message, status, payload) {
            super(message);
            this.name = 'ApiError';
            this.status = status || 0;
            this.payload = payload || null;
        }
    }

    function tr(key, params) {
        if (window.I18n && typeof window.I18n.t === 'function') {
            return window.I18n.t(key, params);
        }
        return key;
    }

    function csrfToken() {
        var meta = document.querySelector('meta[name="csrf-token"]');
        return meta ? (meta.getAttribute('content') || '') : '';
    }

    function buildUrl(action, params) {
        var url = new URL('api.php', window.location.href);
        url.searchParams.set('action', action);
        if (params) {
            Object.keys(params).forEach(function (key) {
                var value = params[key];
                if (value !== undefined && value !== null) {
                    url.searchParams.set(key, String(value));
                }
            });
        }
        return url.toString();
    }

    async function request(action, options) {
        var opts = options || {};
        var method = (opts.method || 'GET').toUpperCase();
        var params = opts.params || null;
        var data = opts.data !== undefined ? opts.data : null;

        var headers = { 'Accept': 'application/json' };
        var init = {
            method: method,
            headers: headers,
            credentials: 'same-origin',
            cache: 'no-store'
        };

        if (method !== 'GET' && method !== 'HEAD') {
            headers['X-CSRF-Token'] = csrfToken();
            if (data !== null) {
                headers['Content-Type'] = 'application/json';
                init.body = JSON.stringify(data);
            }
        }

        var response;
        try {
            response = await fetch(buildUrl(action, params), init);
        } catch (networkError) {
            throw new ApiError(tr('js.network_error'), 0, null);
        }

        var text = await response.text();
        var payload = null;
        if (text !== '') {
            try { payload = JSON.parse(text); } catch (parseError) { payload = null; }
        }

        if (!response.ok || !payload || payload.status !== 'success') {
            var message = (payload && typeof payload.message === 'string' && payload.message !== '')
                ? payload.message
                : tr('js.http_error', { status: response.status });
            throw new ApiError(message, response.status, payload);
        }

        return payload;
    }

    window.ApiError = ApiError;
    window.Api = Object.freeze({
        bootstrap: function () {
            return request('bootstrap').then(function (res) { return res.data; });
        },
        setMode: function (mode, userId, lock) {
            var data = { mode: mode };
            if (userId !== null && userId !== undefined) data.user_id = userId;
            if (typeof lock === 'boolean') data.lock = lock;
            return request('set_mode', { method: 'POST', data: data });
        },
        setAssistant: function (enabled) {
            return request('set_assistant', { method: 'POST', data: { enabled: Boolean(enabled) } });
        },
        resetDatabase: function (confirmed) {
            return request('reset_database', { method: 'POST', data: { confirm: confirmed === true } });
        },
        createTicket: function (payload) {
            return request('create_ticket', { method: 'POST', data: payload });
        },
        updateTicket: function (payload) {
            return request('update_ticket', { method: 'POST', data: payload });
        },
        dailyCheckin: function (payload) {
            return request('daily_checkin', { method: 'POST', data: payload });
        },
        closeDay: function () {
            return request('close_day', { method: 'POST', data: {} });
        },
        createCommit: function (payload) {
            return request('create_commit', { method: 'POST', data: payload });
        },
        syncCommit: function (id) {
            return request('sync_commit', { method: 'POST', data: { id: id } });
        },
        createPr: function (payload) {
            return request('create_pr', { method: 'POST', data: payload });
        },
        updatePr: function (id, status) {
            return request('update_pr', { method: 'POST', data: { id: id, status: status } });
        },
        messages: function (channel) {
            return request('messages', { params: { channel: channel } });
        },
        sendMessage: function (channel, body) {
            return request('send_message', { method: 'POST', data: { channel: channel, body: body } });
        },
        adminCreateUser: function (payload) {
            return request('admin_create_user', { method: 'POST', data: payload });
        },
        adminUpdateUser: function (payload) {
            return request('admin_update_user', { method: 'POST', data: payload });
        },
        adminDeleteUser: function (id) {
            return request('admin_delete_user', { method: 'POST', data: { id: id, confirm: true } });
        },
        adminCreateSprint: function (payload) {
            return request('admin_create_sprint', { method: 'POST', data: payload });
        },
        adminActivateSprint: function (id) {
            return request('admin_activate_sprint', { method: 'POST', data: { id: id } });
        },
        adminApproveRegistration: function (payload) {
            return request('admin_approve_registration', { method: 'POST', data: payload });
        },
        adminRejectRegistration: function (id) {
            return request('admin_reject_registration', { method: 'POST', data: { id: id } });
        },
        adminCreatePasswordReset: function (id) {
            return request('admin_create_password_reset', { method: 'POST', data: { id: id } });
        },
        adminDeleteBackup: function (name) {
            return request('admin_delete_backup', { method: 'POST', data: { name: name, confirm: true } });
        },
        adminRestoreBackup: function (name) {
            return request('admin_restore_backup', { method: 'POST', data: { name: name, confirm: true, confirm_name: name } });
        },
        mfaSetupStart: function () {
            return request('mfa_setup_start', { method: 'POST', data: {} });
        },
        mfaSetupConfirm: function (code) {
            return request('mfa_setup_confirm', { method: 'POST', data: { code: code } });
        },
        mfaDisable: function (password, code) {
            return request('mfa_disable', { method: 'POST', data: { password: password, code: code } });
        },
        webrtcJoin: function () {
            return request('webrtc_join', { method: 'POST', data: {} });
        },
        webrtcPoll: function (peerId, after) {
            return request('webrtc_poll', { params: { peer_id: peerId, after: after } }).then(function (res) { return res.data; });
        },
        webrtcSignal: function (payload) {
            return request('webrtc_signal', { method: 'POST', data: payload });
        },
        webrtcLeave: function (peerId) {
            return request('webrtc_leave', { method: 'POST', data: { peer_id: peerId } });
        },
        logout: function () {
            return request('logout', { method: 'POST', data: {} });
        }
    });
})();
