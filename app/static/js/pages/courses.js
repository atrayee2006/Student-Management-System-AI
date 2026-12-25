/**
 * Courses & Faculty Pages Controller (Flask API)
 */
(function () {
  function initCoursesPage() {
    const grid = document.getElementById('coursesGrid');
    if (!grid) return;

    const search = document.getElementById('courseSearch');
    const deptFilter = document.getElementById('courseDeptFilter');
    const form = document.getElementById('courseModalForm');
    let cachedCourses = [];

    async function loadAndRender() {
      cachedCourses = await EduAPI.getCourses();
      render();
    }

    function render() {
      const q = (search ? search.value : '').trim().toLowerCase();
      const dept = deptFilter ? deptFilter.value : '';
      const courses = cachedCourses.filter((c) => {
        const matchQ = !q || c.title.toLowerCase().includes(q) || c.code.toLowerCase().includes(q) || c.faculty.toLowerCase().includes(q);
        const matchD = !dept || c.department === dept;
        return matchQ && matchD;
      });

      grid.innerHTML = courses.length
        ? courses
            .map(
              (c) => `
            <div class="entity-card">
              <div class="entity-card-top">
                <div>
                  <span class="entity-code">${escapeHTML(c.code)}</span>
                  <h3>${escapeHTML(c.title)}</h3>
                </div>
                <div class="table-actions">
                  <button type="button" class="btn-icon edit" data-edit-course="${escapeHTML(c.id)}" title="Edit course">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                  </button>
                  <button type="button" class="btn-icon delete" data-del-course="${escapeHTML(c.id)}" title="Delete course">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>
                  </button>
                </div>
              </div>
              <p>${escapeHTML(c.department)} • Semester ${escapeHTML(c.semester)} • ${escapeHTML(c.credits)} Credits</p>
              <div style="font-size:12px;color:var(--color-text-secondary);">
                <div><strong>Faculty:</strong> ${escapeHTML(c.faculty)}</div>
                <div style="margin-top:3px;"><strong>Schedule:</strong> ${escapeHTML(c.schedule)}</div>
              </div>
              <div class="entity-card-footer">
                <span>${escapeHTML(c.enrolled)} students enrolled</span>
                <span class="badge ${EduUI.statusBadgeClass(c.status)}">${escapeHTML(c.status)}</span>
              </div>
            </div>`
            )
            .join('')
        : `<div class="card empty-state" style="grid-column:1/-1;"><h3>No courses found</h3><p>Try a different search or add a new course.</p></div>`;
    }

    if (search) search.addEventListener('input', render);
    if (deptFilter) deptFilter.addEventListener('change', render);

    const addBtn = document.getElementById('addCourseBtn');
    if (addBtn && form) {
      addBtn.addEventListener('click', () => {
        form.reset();
        document.getElementById('courseId').value = '';
        document.getElementById('courseModalTitle').textContent = 'Add New Course';
        EduUI.openModal('courseModal');
      });
    }

    grid.addEventListener('click', async (e) => {
      const editBtn = e.target.closest('[data-edit-course]');
      if (editBtn) {
        const c = cachedCourses.find((x) => String(x.id) === editBtn.dataset.editCourse);
        if (!c) return;
        document.getElementById('courseId').value = c.id;
        document.getElementById('courseCode').value = c.code;
        document.getElementById('courseTitle').value = c.title;
        document.getElementById('courseDept').value = c.department;
        document.getElementById('courseFaculty').value = c.faculty;
        document.getElementById('courseCredits').value = c.credits;
        document.getElementById('courseSemester').value = c.semester;
        document.getElementById('courseSchedule').value = c.schedule;
        document.getElementById('courseModalTitle').textContent = `Edit ${c.code}`;
        EduUI.openModal('courseModal');
        return;
      }
      const delBtn = e.target.closest('[data-del-course]');
      if (delBtn) {
        const res = await EduAPI.deleteCourse(delBtn.dataset.delCourse);
        if (!res.ok) {
          EduUI.showToast('Delete failed', res.error, 'error');
          return;
        }
        EduUI.showToast('Course removed', 'The course has been deleted.', 'warning');
        await loadAndRender();
      }
    });

    if (form) {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const res = await EduAPI.saveCourse({
          id: document.getElementById('courseId').value || undefined,
          code: document.getElementById('courseCode').value.trim().toUpperCase(),
          title: document.getElementById('courseTitle').value.trim(),
          department: document.getElementById('courseDept').value,
          faculty: document.getElementById('courseFaculty').value.trim(),
          credits: Number(document.getElementById('courseCredits').value) || 3,
          semester: Number(document.getElementById('courseSemester').value) || 1,
          schedule: document.getElementById('courseSchedule').value.trim() || 'TBA',
          enrolled: 0,
          status: 'Active'
        });
        if (!res.ok) {
          EduUI.showToast('Save failed', res.error, 'error');
          return;
        }
        EduUI.closeModal('courseModal');
        EduUI.showToast('Course saved', 'Course catalog updated successfully.');
        await loadAndRender();
      });
    }

    loadAndRender();
  }

  function initFacultyPage() {
    const body = document.getElementById('facultyTableBody');
    if (!body) return;

    const search = document.getElementById('facultySearch');
    const form = document.getElementById('facultyModalForm');
    let cachedFaculty = [];

    async function loadAndRender() {
      cachedFaculty = await EduAPI.getFaculty();
      render();
    }

    function render() {
      const q = (search ? search.value : '').trim().toLowerCase();
      const list = cachedFaculty.filter(
        (f) =>
          !q ||
          f.name.toLowerCase().includes(q) ||
          f.email.toLowerCase().includes(q) ||
          f.department.toLowerCase().includes(q)
      );

      body.innerHTML = list.length
        ? list
            .map((f) => {
              const bg = EduStore.getAvatarGradient(f.id);
              return `
                <tr>
                  <td>
                    <div class="table-student-cell">
                      <div class="avatar" style="background:${bg}">${EduStore.getInitials(f.name)}</div>
                      <div>
                        <span class="table-student-name">${escapeHTML(f.name)}</span>
                        <span class="table-student-meta">${escapeHTML(f.email)}</span>
                      </div>
                    </div>
                  </td>
                  <td>${escapeHTML(f.designation)}</td>
                  <td>${escapeHTML(f.department)}</td>
                  <td>${escapeHTML(f.phone)}</td>
                  <td>${escapeHTML(f.courses)}</td>
                  <td><span class="badge ${EduUI.statusBadgeClass(f.status)}">${escapeHTML(f.status)}</span></td>
                  <td>
                    <div class="table-actions">
                      <button type="button" class="btn-icon edit" data-edit-fac="${escapeHTML(f.id)}" title="Edit">
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                      </button>
                      <button type="button" class="btn-icon delete" data-del-fac="${escapeHTML(f.id)}" title="Delete">
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>
                      </button>
                    </div>
                  </td>
                </tr>`;
            })
            .join('')
        : `<tr><td colspan="7" style="text-align:center;padding:28px;color:var(--color-text-muted);">No faculty members found.</td></tr>`;
    }

    if (search) search.addEventListener('input', render);

    const addBtn = document.getElementById('addFacultyBtn');
    if (addBtn && form) {
      addBtn.addEventListener('click', () => {
        form.reset();
        document.getElementById('facId').value = '';
        document.getElementById('facultyModalTitle').textContent = 'Add Faculty Member';
        EduUI.openModal('facultyModal');
      });
    }

    body.addEventListener('click', async (e) => {
      const editBtn = e.target.closest('[data-edit-fac]');
      if (editBtn) {
        const f = cachedFaculty.find((x) => x.id === editBtn.dataset.editFac);
        if (!f) return;
        document.getElementById('facId').value = f.id;
        document.getElementById('facName').value = f.name;
        document.getElementById('facEmail').value = f.email;
        document.getElementById('facDept').value = f.department;
        document.getElementById('facDesignation').value = f.designation;
        document.getElementById('facPhone').value = f.phone;
        document.getElementById('facStatus').value = f.status;
        document.getElementById('facultyModalTitle').textContent = 'Edit Faculty Member';
        EduUI.openModal('facultyModal');
        return;
      }
      const delBtn = e.target.closest('[data-del-fac]');
      if (delBtn) {
        const res = await EduAPI.deleteFaculty(delBtn.dataset.delFac);
        if (!res.ok) {
          EduUI.showToast('Delete failed', res.error, 'error');
          return;
        }
        EduUI.showToast('Faculty removed', 'Faculty record deleted.', 'warning');
        await loadAndRender();
      }
    });

    if (form) {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const res = await EduAPI.saveFaculty({
          id: document.getElementById('facId').value || undefined,
          name: document.getElementById('facName').value.trim(),
          email: document.getElementById('facEmail').value.trim(),
          department: document.getElementById('facDept').value,
          designation: document.getElementById('facDesignation').value.trim(),
          phone: document.getElementById('facPhone').value.trim(),
          status: document.getElementById('facStatus').value
        });
        if (!res.ok) {
          EduUI.showToast('Save failed', res.error, 'error');
          return;
        }
        EduUI.closeModal('facultyModal');
        EduUI.showToast('Faculty saved', 'Faculty directory updated.');
        await loadAndRender();
      });
    }

    loadAndRender();
  }

  document.addEventListener('DOMContentLoaded', () => {
    initCoursesPage();
    initFacultyPage();
  });
})();
