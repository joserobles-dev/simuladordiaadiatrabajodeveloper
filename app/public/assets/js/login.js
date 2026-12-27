// app/public/assets/js/login.js
/**
 * Formulario de acceso: envía credenciales + token CSRF a la API,
 * gestiona el segundo paso MFA y muestra los errores de forma accesible.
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
    var mfaInput = document.getElementById('mfaCode');
    var mfaFields = document.getElementById('mfaFields');
    var credentials = document.getElementById('loginCredentials');
    var mfaBack = document.getElementById('mfaBack');
    var toggle = document.getElementById('togglePassword');
    var heading = document.querySelector('.auth-card h1');
    var lead = document.querySelector('.auth-card .lead');
    var initialHeading = heading ? heading.textContent : '';
    var initialLead = lead ? lead.textContent : '';
    var mfaStep = false;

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
        if (mfaInput) mfaInput.removeAttribute('aria-invalid');
    }

    function setBusy(busy) {
        if (submit) {
            submit.disabled = busy;
            submit.setAttribute('aria-busy', busy ? 'true' : 'false');
        }
        if (submitLabel) {
            var key = busy
                ? (mfaStep ? 'login.mfa_submitting' : 'login.submitting')
                : (mfaStep ? 'login.mfa_submit' : 'login.submit');
            submitLabel.textContent = tr(key);
        }
    }

    function enterMfaStep() {
        mfaStep = true;
        clearError();
        if (credentials) credentials.hidden = true;
        if (mfaFields) mfaFields.hidden = false;
        if (emailInput) { emailInput.required = false; emailInput.removeAttribute('aria-invalid'); }
        if (passwordInput) { passwordInput.required = false; passwordInput.removeAttribute('aria-invalid'); }
        if (mfaInput) { mfaInput.required = true; mfaInput.value = ''; }
        if (heading) heading.textContent = tr('login.mfa_heading');
        if (lead) lead.textContent = tr('login.mfa_lead');
        if (submitLabel) submitLabel.textContent = tr('login.mfa_submit');
        if (mfaInput) mfaInput.focus();
    }

    function leaveMfaStep() {
        mfaStep = false;
        clearError();
        if (mfaFields) mfaFields.hidden = true;
        if (credentials) credentials.hidden = false;
        if (mfaInput) { mfaInput.required = false; mfaInput.value = ''; }
        if (emailInput) emailInput.required = true;
        if (passwordInput) passwordInput.required = true;
        if (heading) heading.textContent = initialHeading;
        if (lead) lead.textContent = initialLead;
        if (submitLabel) submitLabel.textContent = tr('login.submit');
        if (emailInput) emailInput.focus();
    }

    if (toggle && passwordInput) {
        toggle.addEventListener('click', function () {
            var visible = passwordInput.type === 'text';
            passwordInput.type = visible ? 'password' : 'text';
            toggle.setAttribute('aria-pressed', visible ? 'false' : 'true');
            toggle.textContent = visible ? tr('login.show_password') : tr('login.hide_password');
        });
    }

    if (mfaBack) {
        mfaBack.addEventListener('click', function () {
            leaveMfaStep();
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
        var body = new URLSearchParams(new FormData(form)).toString();
        var action = mfaStep ? 'api.php?action=login_mfa' : (form.getAttribute('action') || 'api.php?action=login');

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
                    var message = (data && typeof data.message === 'string')
                        ? data.message
                        : tr(mfaStep ? 'js.login_mfa_http_error' : 'js.login_http_error', { status: response.status });
                    throw new Error(message);
                }
                if (data.mfa_required) {
                    setBusy(false);
                    enterMfaStep();
                    return;
                }
                window.location.assign('index.php');
            });
        }).catch(function (error) {
            showError(error && error.message ? error.message : tr('js.connection_error'));
            if (mfaStep) {
                if (mfaInput) mfaInput.setAttribute('aria-invalid', 'true');
            } else {
                if (emailInput) emailInput.setAttribute('aria-invalid', 'true');
                if (passwordInput) passwordInput.setAttribute('aria-invalid', 'true');
            }
            setBusy(false);
        });
    });
})();
