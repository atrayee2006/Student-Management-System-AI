/**
 * Grades & Results Controller (Flask API)
 */
(function () {
  function letterFor(pct) {
    if (pct >= 90) return { label: 'A+', cls: 'badge-success' };
    if (pct >= 85) return { label: 'A', cls: 'badge-success' };
    if (pct >= 75) return { label: 'B+', cls: 'badge-primary' };
    if (pct >= 65) return { label: 'B', cls: 'badge-info' };
    if (pct >= 55) return { label: 'C', cls: 'badge-warning' };
    return { label: 'D', cls: 'badge-danger' };
  }

  async function init() {
    const tbody = document.getElementById('gradesTableBody');
    if (!tbody) return;

    const studentSel = document.getElementById('gradeStudent');
    const courseSel = document.getElementById('gradeCourse');
    const form = document.getElementById('gradeForm');

    const [students, courses] = await Promise.all([
      EduAPI.getStudents(),
      EduAPI.getCourses()
    ]);

    const nameMap = Object.fromEntries(students.map((s) => [s.id, `${s.firstName} ${s.lastName}`]));

    if (studentSel) {
      studentSel.innerHTML = students
        .map((s) => `<option value="${escapeHTML(s.id)}">${escapeHTML(s.id)} — ${escapeHTML(s.firstName)} ${escapeHTML(s.lastName)}</option>`)
        .join('');
    }
    if (courseSel) {
      courseSel.innerHTML = courses
        .map((c) => `<option value="${escapeHTML(c.code)}">${escapeHTML(c.code)} — ${escapeHTML(c.title)}</option>`)
        .join('');
    }

    async function render() {
      const grades = await EduAPI.getGrades();
      tbody.innerHTML = grades.length
        ? grades
            .map((g) => {
              const pct = Math.round((g.marks / g.maxMarks) * 100);
              const l = letterFor(pct);
              return `
                <tr>
                  <td>
                    <span class="table-student-name">${escapeHTML(nameMap[g.studentId] || g.studentId)}</span>
                    <span class="table-student-meta">${escapeHTML(g.studentId)}</span>
                  </td>
                  <td><strong>${escapeHTML(g.courseCode)}</strong></td>
                  <td>${escapeHTML(g.exam)}</td>
                  <td>${g.marks} / ${g.maxMarks}</td>
                  <td><strong>${pct}%</strong></td>
                  <td><span class="badge ${l.cls} badge-no-dot">${l.label}</span></td>
                  <td>
                    <button type="button" class="btn-icon delete" data-del-grade="${escapeHTML(g.id)}" title="Delete grade">
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>
                    </button>
                  </td>
                </tr>`;
            })
            .join('')
        : `<tr><td colspan="7" style="text-align:center;padding:24px;color:var(--color-text-muted);">No grade records yet.</td></tr>`;
    }

    if (form) {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const marks = Number(document.getElementById('gradeMarks').value);
        const maxMarks = Number(document.getElementById('gradeMaxMarks').value) || 100;
        if (marks < 0 || marks > maxMarks) {
          EduUI.showToast('Invalid marks', `Marks must be between 0 and ${maxMarks}.`, 'error');
          return;
        }
        const res = await EduAPI.saveGrade({
          studentId: studentSel.value,
          courseCode: courseSel.value,
          exam: document.getElementById('gradeExam').value,
          marks,
          maxMarks
        });
        if (!res.ok) {
          EduUI.showToast('Save failed', res.error, 'error');
          return;
        }
        EduUI.closeModal('gradeModal');
        EduUI.showToast('Grade recorded', 'Student exam mark saved.');
        await render();
      });
    }

    tbody.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-del-grade]');
      if (!btn) return;
      const res = await EduAPI.deleteGrade(btn.dataset.delGrade);
      if (!res.ok) {
        EduUI.showToast('Delete failed', res.error, 'error');
        return;
      }
      EduUI.showToast('Grade deleted', 'Record removed.', 'warning');
      await render();
    });

    await render();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
