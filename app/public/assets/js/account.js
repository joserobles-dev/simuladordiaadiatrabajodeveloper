// app/public/assets/js/account.js
/**
 * Formularios publicos de solicitud de alta, recuperacion y nueva contrasena.
 * Envia a la API con CSRF y muestra mensajes accesibles sin literales fijos.
 */
(function () {
    'use strict';

    function tr(key, params) {
        if (window.I18n && typeof window.I18n.t === 'function') {
            return window.I18n.t(key, params);
        }
        return key;
    }

    var form = document.querySelector('#registerForm, #forgotForm, #resetForm');
    if (!form) return;

    var errorBox = document.getElementById('accountError');
    var statusBox = document.getElementById('accountStatus');
    var submit = form.querySelector('button[type="submit"]');
    var submitLabel = submit ? submit.querySelector('.btn-label') : null;
    var idleLabel = submitLabel ? submitLabel.textContent : '';
    var successMessage = {
        registerForm: 'register.success',
        forgotForm: 'forgot.success',
        resetForm: 'reset_password.success'
    }[form.id] || 'account.success';

    function showError(message) {
        if (statusBox) { statusBox.hidden = true; statusBox.textContent = ''; }
        if (!errorBox) return;
        errorBox.textContent = message;
        errorBox.hidden = false;
        try { errorBox.focus({ preventScroll: false }); } catch (error) { errorBox.focus(); }
    }

    function clearError() {
        if (!errorBox) return;
        errorBox.hidden = true;
        errorBox.textContent = '';
    }

    function setBusy(busy) {
        if (submit) {
            submit.disabled = busy;
            submit.setAttribute('aria-busy', busy ? 'true' : 'false');
        }
        if (submitLabel) {
            submitLabel.textContent = busy ? tr('js.account_submitting') : idleLabel;
        }
    }

    form.addEventListener('submit', function (event) {
        event.preventDefault();
        clearError();
        if (!form.checkValidity()) {
            form.reportValidity();
            return;
        }
        setBusy(true);
        var body = new URLSearchParams(new FormData(form)).toString();
        var action = form.getAttribute('action') || 'api.php';

        fetch(action, {
            method: 'POST',
            body: body,
            credentials: 'same-origin',
            headers: {
                'Accept': 'application/json',
                'Content-Type': 'application/x-www-form-urlencoded'
            }
        }).then(function (response) {
            return response.text().then(function (text) {
                var data = null;
                try { data = JSON.parse(text); } catch (error) { data = null; }
                if (!response.ok || !data || data.status !== 'success') {
                    var message = (data && typeof data.message === 'string' && data.message !== '')
                        ? data.message
                        : tr('js.http_error', { status: response.status });
                    throw new Error(message);
                }
                form.hidden = true;
                if (statusBox) {
                    statusBox.textContent = (typeof data.message === 'string' && data.message !== '')
                        ? data.message
                        : tr(successMessage);
                    statusBox.hidden = false;
                    try { statusBox.focus({ preventScroll: false }); } catch (error) { statusBox.focus(); }
                }
                setBusy(false);
            });
        }).catch(function (error) {
            showError(error && error.message ? error.message : tr('js.connection_error'));
            setBusy(false);
        });
    });
})();
