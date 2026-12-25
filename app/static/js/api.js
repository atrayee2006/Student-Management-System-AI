/**
 * EduCore API Client — Connected to Python Flask REST API (/api/*)
 * Sends session cookies and X-CSRF-Token on all state-changing requests.
 * Database credentials live strictly on the server inside environment variables.
 */
(function (global) {
  let csrfToken = '';

  function setCsrfToken(token) {
    if (token) csrfToken = token;
  }

  async function ensureCsrfToken() {
    if (csrfToken) return csrfToken;
    try {
      const res = await fetch('/api/auth/csrf', { credentials: 'same-origin' });
      const data = await res.json();
      if (data && data.csrfToken) csrfToken = data.csrfToken;
    } catch (err) {
      // Request will surface a clean error if backend is unreachable
    }
    return csrfToken;
  }

  async function request(url, options = {}) {
    const method = (options.method || 'GET').toUpperCase();
    const headers = Object.assign({ Accept: 'application/json' }, options.headers || {});

    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
      const token = await ensureCsrfToken();
      if (token) headers['X-CSRF-Token'] = token;
    }

    let response;
    try {
      response = await fetch(url, {
        method,
        headers,
        credentials: 'same-origin',
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined
      });
    } catch (networkErr) {
      return {
        ok: false,
        status: 0,
        error: 'Unable to reach the Flask server. Ensure python app.py is running.'
      };
    }

    let payload = {};
    try {
      payload = await response.json();
    } catch (parseErr) {
      payload = {};
    }

    if (payload.csrfToken) setCsrfToken(payload.csrfToken);

    if (response.status === 401 && !url.startsWith('/api/auth/login') && !url.startsWith('/api/auth/me')) {
      if (!window.location.pathname.includes('/auth/')) {
        window.location.href = '/auth/login.html';
      }
    }

    if (!response.ok) {
      return Object.assign({ ok: false, status: response.status }, payload, {
        error: payload.error || `Request failed (${response.status}).`
      });
    }
    return Object.assign({ ok: true, status: response.status }, payload);
  }

  const EduAPI = {
    setCsrfToken,

    /* ---------- Auth ---------- */
    async getCurrentUser() {
      const res = await request('/api/auth/me');
      if (res.ok && res.user && global.EduStore) {
        global.EduStore.setSession(res.user, true);
      }
      return res;
    },

    async getNextStudentId() {
      const res = await request('/api/auth/next-student-id');
      return res.ok ? res.studentId : '';
    },

    async login(email, password, remember) {
      const res = await request('/api/auth/login', {
        method: 'POST',
        body: { email, password, remember }
      });
      if (res.ok && res.user && global.EduStore) {
        global.EduStore.setSession(res.user, remember);
      }
      return res;
    },

    async registerStudent(payload) {
      return request('/api/auth/register', {
        method: 'POST',
        body: payload
      });
    },

    async logout() {
      const res = await request('/api/auth/logout', { method: 'POST' });
      csrfToken = '';
      if (global.EduStore) global.EduStore.clearSession();
      return res;
    },

    /* ---------- Students ---------- */
    async getStudents(params = {}) {
      const qs = new URLSearchParams();
      Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== null && String(v).trim() !== '') qs.set(k, v);
      });
      const suffix = qs.toString() ? `?${qs.toString()}` : '';
      const res = await request(`/api/students${suffix}`);
      return res.ok ? (res.students || []) : [];
    },

    async searchStudents(query, filters = {}) {
      const qs = new URLSearchParams();
      if (query) qs.set('q', query);
      Object.entries(filters).forEach(([k, v]) => {
        if (v !== undefined && v !== null && String(v).trim() !== '') qs.set(k, v);
      });
      const res = await request(`/api/students/search?${qs.toString()}`);
      return res.ok ? (res.students || []) : [];
    },

    async getStudentById(id) {
      const res = await request(`/api/students/${encodeURIComponent(id)}`);
      return res.ok ? res.student : null;
    },

    async createStudent(data) {
      return request('/api/students', {
        method: 'POST',
        body: data
      });
    },

    async updateStudent(id, data) {
      return request(`/api/students/${encodeURIComponent(id)}`, {
        method: 'PUT',
        body: data
      });
    },

    async deleteStudent(id) {
      return request(`/api/students/${encodeURIComponent(id)}`, {
        method: 'DELETE'
      });
    },

    async deleteStudentsBulk(ids) {
      return request('/api/students/bulk-delete', {
        method: 'POST',
        body: { ids }
      });
    },

    /* ---------- Courses ---------- */
    async getCourses() {
      const res = await request('/api/courses');
      return res.ok ? (res.courses || []) : [];
    },

    async saveCourse(course) {
      return request('/api/courses', {
        method: 'POST',
        body: course
      });
    },

    async deleteCourse(id) {
      return request(`/api/courses/${encodeURIComponent(id)}`, {
        method: 'DELETE'
      });
    },

    /* ---------- Faculty ---------- */
    async getFaculty() {
      const res = await request('/api/faculty');
      return res.ok ? (res.faculty || []) : [];
    },

    async saveFaculty(member) {
      return request('/api/faculty', {
        method: 'POST',
        body: member
      });
    },

    async deleteFaculty(id) {
      return request(`/api/faculty/${encodeURIComponent(id)}`, {
        method: 'DELETE'
      });
    },

    /* ---------- Attendance ---------- */
    async saveAttendance(date, courseCode, records) {
      return request('/api/attendance', {
        method: 'POST',
        body: { date, courseCode, records }
      });
    },

    async getAttendance(date, courseCode) {
      const qs = new URLSearchParams({ date, courseCode });
      const res = await request(`/api/attendance?${qs.toString()}`);
      return res.ok ? (res.records || {}) : null;
    },

    /* ---------- Grades ---------- */
    async getGrades(studentId) {
      const suffix = studentId ? `?studentId=${encodeURIComponent(studentId)}` : '';
      const res = await request(`/api/grades${suffix}`);
      return res.ok ? (res.grades || []) : [];
    },

    async saveGrade(grade) {
      return request('/api/grades', {
        method: 'POST',
        body: grade
      });
    },

    async deleteGrade(id) {
      return request(`/api/grades/${encodeURIComponent(id)}`, {
        method: 'DELETE'
      });
    },

    /* ---------- Dashboard & Notifications ---------- */
    async getDashboardData() {
      const res = await request('/api/dashboard');
      if (!res.ok) {
        return {
          students: [],
          courses: [],
          faculty: [],
          notifications: [],
          activities: [],
          error: res.error
        };
      }
      return res;
    },

    async markAllNotificationsRead() {
      return request('/api/notifications/mark-read', { method: 'POST' });
    }
  };

  function escapeText(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  global.EduAPI = EduAPI;
  global.escapeHTML = escapeText;
})(window);
