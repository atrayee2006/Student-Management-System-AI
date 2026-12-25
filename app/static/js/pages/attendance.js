/**
 * Attendance Marking Controller (Flask API)
 */
(function () {
  async function init() {
    const tbody = document.getElementById('attendanceTableBody');
    if (!tbody) return;

    const dateInput = document.getElementById('attDate');
    const courseSelect = document.getElementById('attCourse');
    const markAllBtn = document.getElementById('markAllPresentBtn');
    const saveBtn = document.getElementById('saveAttendanceBtn');

    if (dateInput) dateInput.value = new Date().toISOString().slice(0, 10);

    const [courses, allStudents] = await Promise.all([
      EduAPI.getCourses(),
      EduAPI.getStudents()
    ]);

    if (courseSelect) {
      courseSelect.innerHTML = courses
        .map((c) => `<option value="${escapeHTML(c.code)}">${escapeHTML(c.code)} — ${escapeHTML(c.title)}</option>`)
        .join('');
    }

    const students = allStudents.filter((s) => s.status !== 'Graduated');
    let statuses = {};

    async function loadExisting() {
      const saved = courseSelect && courseSelect.value
        ? await EduAPI.getAttendance(dateInput.value, courseSelect.value)
        : null;
      statuses = {};
      students.forEach((s) => {
        statuses[s.id] = (saved && saved[s.id]) || 'Present';
      });
      render();
    }

    function updateSummary() {
      const vals = Object.values(statuses);
      const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
      set('attCountPresent', vals.filter((v) => v === 'Present').length);
      set('attCountAbsent', vals.filter((v) => v === 'Absent').length);
      set('attCountLate', vals.filter((v) => v === 'Late').length);
    }

    function render() {
      tbody.innerHTML = students
        .map((s) => {
          const current = statuses[s.id] || 'Present';
          const fullName = `${s.firstName} ${s.lastName}`.trim();
          return `
            <tr>
              <td>
                <div class="table-student-cell">
                  <div class="avatar" style="background:${EduStore.getAvatarGradient(s.id)}">${EduStore.getInitials(fullName)}</div>
                  <div>
                    <span class="table-student-name">${escapeHTML(fullName)}</span>
                    <span class="table-student-meta">${escapeHTML(s.id)}</span>
                  </div>
                </div>
              </td>
              <td>${escapeHTML(s.department)}</td>
              <td>Sem ${escapeHTML(s.semester)}</td>
              <td>${s.attendance}%</td>
              <td>
                <div class="status-toggle-group" data-student="${escapeHTML(s.id)}">
                  <button type="button" class="status-pill-btn present ${current === 'Present' ? 'active' : ''}" data-status="Present">Present</button>
                  <button type="button" class="status-pill-btn late ${current === 'Late' ? 'active' : ''}" data-status="Late">Late</button>
                  <button type="button" class="status-pill-btn absent ${current === 'Absent' ? 'active' : ''}" data-status="Absent">Absent</button>
                </div>
              </td>
            </tr>`;
        })
        .join('');
      updateSummary();
    }

    tbody.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-status]');
      if (!btn) return;
      const group = btn.closest('[data-student]');
      statuses[group.dataset.student] = btn.dataset.status;
      group.querySelectorAll('.status-pill-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      updateSummary();
    });

    if (markAllBtn) {
      markAllBtn.addEventListener('click', () => {
        students.forEach((s) => { statuses[s.id] = 'Present'; });
        render();
        EduUI.showToast('All marked present', 'Click Save Attendance to record.', 'info', 2500);
      });
    }

    if (saveBtn) {
      saveBtn.addEventListener('click', async () => {
        const res = await EduAPI.saveAttendance(dateInput.value, courseSelect.value, statuses);
        if (!res.ok) {
          EduUI.showToast('Save failed', res.error, 'error');
          return;
        }
        EduUI.showToast('Attendance saved!', `Recorded ${courseSelect.value} for ${dateInput.value}.`);
      });
    }

    if (dateInput) dateInput.addEventListener('change', loadExisting);
    if (courseSelect) courseSelect.addEventListener('change', loadExisting);

    await loadExisting();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
