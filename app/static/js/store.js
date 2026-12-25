/**
 * EduCore Frontend Session & UI Utility Helpers
 * Note: All application data and credentials are stored securely on the backend
 * (Flask + MySQL). No passwords or database credentials exist in frontend code.
 */
(function (global) {
  const SESSION_KEY = 'educore_sms_session_v1';

  const AVATAR_GRADIENTS = [
    'linear-gradient(135deg, #4f46e5, #6366f1)',
    'linear-gradient(135deg, #0284c7, #38bdf8)',
    'linear-gradient(135deg, #059669, #34d399)',
    'linear-gradient(135deg, #d97706, #fbbf24)',
    'linear-gradient(135deg, #7c3aed, #a78bfa)',
    'linear-gradient(135deg, #e11d48, #fb7185)',
    'linear-gradient(135deg, #0d9488, #2dd4bf)'
  ];

  function getSession() {
    try {
      const raw = localStorage.getItem(SESSION_KEY) || sessionStorage.getItem(SESSION_KEY);
      if (raw) return JSON.parse(raw);
    } catch (err) {
      // ignore storage errors
    }
    return {
      id: '',
      name: 'Account',
      email: '',
      role: 'User'
    };
  }

  function setSession(user, remember) {
    if (!user) return;
    const payload = JSON.stringify({
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role || 'Student'
    });
    try {
      if (remember) {
        localStorage.setItem(SESSION_KEY, payload);
        sessionStorage.removeItem(SESSION_KEY);
      } else {
        sessionStorage.setItem(SESSION_KEY, payload);
        localStorage.removeItem(SESSION_KEY);
      }
    } catch (err) {
      // ignore storage errors
    }
  }

  function clearSession() {
    try {
      localStorage.removeItem(SESSION_KEY);
      sessionStorage.removeItem(SESSION_KEY);
    } catch (err) {
      // ignore storage errors
    }
  }

  function getAvatarGradient(seedStr) {
    let hash = 0;
    const str = String(seedStr || 'A');
    for (let i = 0; i < str.length; i++) {
      hash = (hash << 5) - hash + str.charCodeAt(i);
      hash |= 0;
    }
    return AVATAR_GRADIENTS[Math.abs(hash) % AVATAR_GRADIENTS.length];
  }

  function getInitials(name) {
    const parts = String(name || 'U').trim().split(/\s+/);
    if (!parts[0]) return 'U';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  global.EduStore = {
    getSession,
    setSession,
    clearSession,
    getAvatarGradient,
    getInitials
  };
})(window);
