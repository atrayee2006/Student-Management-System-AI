/**
 * EduCore Global UI Controller
 * Handles responsive sidebar, dropdowns, notifications, toasts, modals, tabs,
 * live session sync, and logout via Flask backend.
 */
(function (global) {
  const SIDEBAR_PREF_KEY = 'educore_sidebar_collapsed';

  function ensureToastContainer() {
    let container = document.querySelector('.toast-container');
    if (!container) {
      container = document.createElement('div');
      container.className = 'toast-container';
      container.setAttribute('aria-live', 'polite');
      document.body.appendChild(container);
    }
    return container;
  }

  function showToast(title, message, type = 'success', duration = 3800) {
    const container = ensureToastContainer();
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.innerHTML = `
      <div class="toast-body">
        <div class="toast-title">${escapeHTML(title)}</div>
        ${message ? `<div class="toast-message">${escapeHTML(message)}</div>` : ''}
      </div>
      <button type="button" class="toast-close" aria-label="Dismiss notification">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
      </button>
    `;

    const dismiss = () => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(8px)';
      toast.style.transition = 'all 180ms ease';
      setTimeout(() => toast.remove(), 190);
    };

    toast.querySelector('.toast-close').addEventListener('click', dismiss);
    container.appendChild(toast);
    if (duration > 0) setTimeout(dismiss, duration);
  }

  function openModal(idOrEl) {
    const el = typeof idOrEl === 'string' ? document.getElementById(idOrEl) : idOrEl;
    if (!el) return;
    el.classList.add('open');
    document.body.style.overflow = 'hidden';
  }

  function closeModal(idOrEl) {
    const el = typeof idOrEl === 'string' ? document.getElementById(idOrEl) : idOrEl;
    if (!el) return;
    el.classList.remove('open');
    if (!document.querySelector('.modal-backdrop.open')) {
      document.body.style.overflow = '';
    }
  }

  function initModals() {
    document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) closeModal(backdrop);
      });
    });
    document.querySelectorAll('[data-modal-close]').forEach((btn) => {
      btn.addEventListener('click', () => {
        closeModal(btn.closest('.modal-backdrop'));
      });
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        document.querySelectorAll('.modal-backdrop.open').forEach((m) => closeModal(m));
      }
    });
  }

  async function refreshSidebarCount() {
    const badge = document.getElementById('sidebarStudentCount');
    if (!badge || !global.EduAPI) return;
    const students = await global.EduAPI.getStudents();
    badge.textContent = students.length;
  }

  function initSidebar() {
    const toggleBtn = document.getElementById('sidebarToggle');
    const closeBtn = document.getElementById('sidebarClose');
    const backdrop = document.getElementById('sidebarBackdrop');

    if (window.innerWidth > 1024 && localStorage.getItem(SIDEBAR_PREF_KEY) === '1') {
      document.body.classList.add('sidebar-collapsed');
    }

    function closeMobile() {
      document.body.classList.remove('sidebar-mobile-open');
      if (backdrop) backdrop.classList.remove('show');
    }

    if (toggleBtn) {
      toggleBtn.addEventListener('click', () => {
        if (window.innerWidth <= 1024) {
          const isOpen = document.body.classList.toggle('sidebar-mobile-open');
          if (backdrop) backdrop.classList.toggle('show', isOpen);
        } else {
          const collapsed = document.body.classList.toggle('sidebar-collapsed');
          localStorage.setItem(SIDEBAR_PREF_KEY, collapsed ? '1' : '0');
        }
      });
    }

    if (closeBtn) closeBtn.addEventListener('click', closeMobile);
    if (backdrop) backdrop.addEventListener('click', closeMobile);

    window.addEventListener('resize', () => {
      if (window.innerWidth > 1024) closeMobile();
    });

    if (!window.location.pathname.includes('/auth/')) {
      refreshSidebarCount();
    }
  }

  function initDropdowns() {
    document.querySelectorAll('[data-dropdown-toggle]').forEach((trigger) => {
      trigger.addEventListener('click', (e) => {
        e.stopPropagation();
        const targetId = trigger.getAttribute('data-dropdown-toggle');
        const menu = document.getElementById(targetId);
        if (!menu) return;
        const wasOpen = menu.classList.contains('open');
        document.querySelectorAll('.dropdown-menu.open').forEach((m) => m.classList.remove('open'));
        if (!wasOpen) menu.classList.add('open');
      });
    });

    document.addEventListener('click', (e) => {
      if (!e.target.closest('.dropdown')) {
        document.querySelectorAll('.dropdown-menu.open').forEach((m) => m.classList.remove('open'));
      }
    });
  }

  async function renderNotifications(prefetched) {
    const listEl = document.getElementById('notifList');
    const dotEl = document.getElementById('notifDot');
    const markAllBtn = document.getElementById('markAllReadBtn');
    if (!listEl || !global.EduAPI) return;

    let notifications = prefetched;
    if (!notifications) {
      const data = await global.EduAPI.getDashboardData();
      notifications = data.notifications || [];
    }

    const hasUnread = notifications.some((n) => n.unread);
    if (dotEl) dotEl.style.display = hasUnread ? 'block' : 'none';

    const toneBg = {
      indigo: 'background:#eef2ff;color:#4f46e5',
      amber: 'background:#fffbeb;color:#d97706',
      emerald: 'background:#ecfdf5;color:#059669'
    };

    listEl.innerHTML = notifications.length
      ? notifications
          .map(
            (n) => `
          <div class="notif-item ${n.unread ? 'unread' : ''}">
            <div class="notif-icon" style="${toneBg[n.tone] || toneBg.indigo}">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 8v4l2 2"/></svg>
            </div>
            <div class="notif-content">
              <strong>${escapeHTML(n.title)}</strong>
              <div>${escapeHTML(n.message)}</div>
              <div class="notif-time">${escapeHTML(n.time)}</div>
            </div>
          </div>`
          )
          .join('')
      : `<div style="padding:20px;text-align:center;color:var(--color-text-muted);font-size:12px;">You're all caught up!</div>`;

    if (markAllBtn && !markAllBtn.dataset.bound) {
      markAllBtn.dataset.bound = '1';
      markAllBtn.addEventListener('click', async () => {
        await global.EduAPI.markAllNotificationsRead();
        await renderNotifications();
        showToast('Notifications cleared', 'All notifications marked as read.', 'info', 2500);
      });
    }
  }

  function applySessionToUI(session) {
    if (!session || !global.EduStore) return;
    const initials = global.EduStore.getInitials(session.name);
    document.querySelectorAll('[data-user-name]').forEach((el) => {
      el.textContent = session.name;
    });
    document.querySelectorAll('[data-user-role]').forEach((el) => {
      el.textContent = session.role;
    });
    document.querySelectorAll('[data-user-initials]').forEach((el) => {
      el.textContent = initials;
    });
  }

  async function initSessionUI() {
    if (global.EduStore) applySessionToUI(global.EduStore.getSession());

    if (global.EduAPI && !window.location.pathname.includes('/auth/')) {
      const me = await global.EduAPI.getCurrentUser();
      if (me.ok && me.user) {
        applySessionToUI(me.user);
      }
    }

    document.querySelectorAll('[data-logout-btn]').forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        e.preventDefault();
        if (global.EduAPI) await global.EduAPI.logout();
        const target = btn.getAttribute('href') || '/auth/login.html';
        window.location.href = target;
      });
    });
  }

  function initTopbarSearch() {
    const input = document.getElementById('globalSearchInput');
    if (!input) return;
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && input.value.trim()) {
        const listTarget = input.dataset.target || '../students/list.html';
        window.location.href = `${listTarget}?q=${encodeURIComponent(input.value.trim())}`;
      }
    });
  }

  function initPasswordToggles() {
    document.querySelectorAll('[data-password-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const input = document.getElementById(btn.getAttribute('data-password-toggle'));
        if (!input) return;
        const isPwd = input.type === 'password';
        input.type = isPwd ? 'text' : 'password';
        btn.setAttribute('aria-label', isPwd ? 'Hide password' : 'Show password');
        btn.innerHTML = isPwd
          ? `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/></svg>`
          : `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>`;
      });
    });
  }

  function initTabs() {
    document.querySelectorAll('[data-tabs]').forEach((wrapper) => {
      const buttons = wrapper.querySelectorAll('.tab-btn');
      const panels = wrapper.querySelectorAll('.tab-panel');
      buttons.forEach((btn) => {
        btn.addEventListener('click', () => {
          const target = btn.getAttribute('data-tab');
          buttons.forEach((b) => b.classList.remove('active'));
          panels.forEach((p) => p.classList.remove('active'));
          btn.classList.add('active');
          const panel = wrapper.querySelector(`[data-tab-panel="${target}"]`);
          if (panel) panel.classList.add('active');
        });
      });
    });
  }

  function statusBadgeClass(status) {
    const map = {
      Active: 'badge-success',
      Present: 'badge-success',
      'On Leave': 'badge-warning',
      Late: 'badge-warning',
      Inactive: 'badge-danger',
      Absent: 'badge-danger',
      Graduated: 'badge-info'
    };
    return map[status] || 'badge-neutral';
  }

  document.addEventListener('DOMContentLoaded', () => {
    initSidebar();
    initDropdowns();
    initModals();
    initSessionUI();
    initTopbarSearch();
    initPasswordToggles();
    initTabs();
    if (!window.location.pathname.includes('/auth/')) {
      renderNotifications();
    }
  });

  global.EduUI = {
    showToast,
    openModal,
    closeModal,
    statusBadgeClass,
    renderNotifications,
    refreshSidebarCount
  };
})(window);
