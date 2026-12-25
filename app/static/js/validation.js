/**
 * Client-Side Form Validation Helpers
 */
(function (global) {
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const PHONE_RE = /^[+]?[\d\s\-()]{7,20}$/;

  function setFieldError(inputEl, message) {
    if (!inputEl) return;
    inputEl.classList.add('is-invalid');
    inputEl.classList.remove('is-valid');
    const group = inputEl.closest('.form-group');
    if (!group) return;
    const errEl = group.querySelector('.form-error');
    if (errEl) {
      errEl.textContent = message;
      errEl.classList.add('show');
    }
  }

  function clearFieldError(inputEl, markValid) {
    if (!inputEl) return;
    inputEl.classList.remove('is-invalid');
    if (markValid && inputEl.value.trim()) {
      inputEl.classList.add('is-valid');
    } else {
      inputEl.classList.remove('is-valid');
    }
    const group = inputEl.closest('.form-group');
    if (!group) return;
    const errEl = group.querySelector('.form-error');
    if (errEl) {
      errEl.textContent = '';
      errEl.classList.remove('show');
    }
  }

  function isValidEmail(value) {
    return EMAIL_RE.test(String(value || '').trim());
  }

  function isValidPhone(value) {
    if (!String(value || '').trim()) return true;
    return PHONE_RE.test(String(value).trim());
  }

  function getPasswordStrength(password) {
    let score = 0;
    const val = String(password || '');
    if (val.length >= 8) score++;
    if (/[A-Z]/.test(val)) score++;
    if (/[0-9]/.test(val)) score++;
    if (/[^A-Za-z0-9]/.test(val)) score++;

    const meta = [
      { label: 'Enter at least 8 characters', color: '#e2e8f0' },
      { label: 'Weak password', color: '#dc2626' },
      { label: 'Fair password', color: '#d97706' },
      { label: 'Good password', color: '#0284c7' },
      { label: 'Strong password', color: '#059669' }
    ];
    return { score, label: meta[score].label, color: meta[score].color };
  }

  function bindLiveClear(formEl) {
    if (!formEl) return;
    formEl.querySelectorAll('input, select, textarea').forEach((el) => {
      el.addEventListener('input', () => clearFieldError(el, false));
      el.addEventListener('change', () => clearFieldError(el, false));
    });
  }

  global.EduValidate = {
    setFieldError,
    clearFieldError,
    isValidEmail,
    isValidPhone,
    getPasswordStrength,
    bindLiveClear
  };
})(window);
