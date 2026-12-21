// app/public/assets/js/login.js
/**
 * Formulario de acceso: envía credenciales + token CSRF a la API
 * y muestra los errores de forma accesible.
 */
(function () {
    'use strict';

    function tr(key, params) {
        if (window.I18n && typeof window.I18n.t === 'function') {
            return window.I18n.t(key, params);
        }
        return key;
    }

    var form = document.getElementById('loginForm');
    var errorBox = document.getElementById('loginError');
    var submit = document.getElementById('loginSubmit');
    var submitLabel = submit ? submit.querySelector('.btn-label') : null;
    var emailInput = document.getElementById('email');
    var passwordInput = document.getElementById('password');
    var toggle = document.getElementById('togglePassword');

    function showError(message) {
        if (!errorBox) return;
        errorBox.textContent = message;
        errorBox.hidden = false;
        errorBox.focus();
    }

    function clearError() {
        if (!errorBox) return;
        errorBox.hidden = true;
        errorBox.textContent = '';
        if (emailInput) emailInput.removeAttribute('aria-invalid');
        if (passwordInput) passwordInput.removeAttribute('aria-invalid');
    }

    function setBusy(busy) {
        if (submit) {
            submit.disabled = busy;
            submit.setAttribute('aria-busy', busy ? 'true' : 'false');
        }
        if (submitLabel) {
            submitLabel.textContent = busy ? tr('login.submitting') : tr('login.submit');
        }
    }

    if (toggle && passwordInput) {
        toggle.addEventListener('click', function () {
            var visible = passwordInput.type === 'text';
            passwordInput.type = visible ? 'password' : 'text';
            toggle.setAttribute('aria-pressed', visible ? 'false' : 'true');
            toggle.textContent = visible ? tr('login.show_password') : tr('login.hide_password');
        });
    }

    if (!form) return;

    form.addEventListener('submit', function (event) {
        event.preventDefault();
        clearError();

        if (!form.checkValidity()) {
            form.reportValidity();
            return;
        }

        setBusy(true);
        var body = new FormData(form);

        fetch(form.getAttribute('action') || 'api.php?action=login', {
            method: 'POST',
            body: body,
            credentials: 'same-origin',
            headers: { 'Accept': 'application/json' }
        }).then(function (response) {
            return response.text().then(function (text) {
                var data = null;
                try { data = JSON.parse(text); } catch (error) { data = null; }

                if (!response.ok || !data || data.status !== 'success') {
                    var message = (data && typeof data.message === 'string')
                        ? data.message
                        : tr('js.login_http_error', { status: response.status });
                    throw new Error(message);
                }
                window.location.assign('index.php');
            });
        }).catch(function (error) {
            showError(error && error.message ? error.message : tr('js.connection_error'));
            if (emailInput) emailInput.setAttribute('aria-invalid', 'true');
            if (passwordInput) passwordInput.setAttribute('aria-invalid', 'true');
            setBusy(false);
        });
    });
})();
