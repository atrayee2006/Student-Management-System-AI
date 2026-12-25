/**
 * Students Module Controller — Connected to Python Flask REST API
 * Powers:
 *  - list.html   (server-backed search, filter, sort, pagination, bulk delete, CSV export, quick edit, delete)
 *  - form.html   (add & edit student full form, photo upload preview, validation)
 *  - detail.html (student profile, tabbed academic view, edit/delete/print)
 */
(function () {
  /* ========================================================================
     LIST PAGE (students/list.html)
     ======================================================================== */
  function initListPage() {
    const tableBody = document.getElementById('studentsTableBody');
    if (!tableBody) return;

    const searchInput = document.getElementById('studentSearch');
    const searchClear = document.getElementById('searchClearBtn');
    const deptFilter = document.getElementById('filterDepartment');
    const semFilter = document.getElementById('filterSemester');
    const statusFilter = document.getElementById('filterStatus');
    const resetBtn = document.getElementById('resetFiltersBtn');
    const pageSizeSelect = document.getElementById('pageSizeSelect');
    const selectAllCheckbox = document.getElementById('selectAllStudents');
    const bulkBar = document.getElementById('bulkActionBar');
    const bulkCountEl = document.getElementById('bulkSelectedCount');
    const bulkDeleteBtn = document.getElementById('bulkDeleteBtn');
    const exportCsvBtn = document.getElementById('exportCsvBtn');
    const paginationInfo = document.getElementById('paginationInfo');
    const paginationControls = document.getElementById('paginationControls');
    const countSubtitle = document.getElementById('studentsCountSubtitle');

    const deleteNameEl = document.getElementById('deleteStudentName');
    const confirmDeleteBtn = document.getElementById('confirmDeleteBtn');
    let pendingDeleteIds = [];

    const quickModalForm = document.getElementById('quickEditForm');
    const quickModalTitle = document.getElementById('quickModalTitle');
    if (quickModalForm) EduValidate.bindLiveClear(quickModalForm);

    let allLoadedStudents = [];
    let searchTimer = null;

    const state = {
      query: new URLSearchParams(window.location.search).get('q') || '',
      department: '',
      semester: '',
      status: '',
      sortBy: 'id',
      sortDir: 'asc',
      page: 1,
      pageSize: Number(pageSizeSelect ? pageSizeSelect.value : 8) || 8,
      selected: new Set()
    };

    if (searchInput && state.query) {
      searchInput.value = state.query;
      if (searchClear) searchClear.classList.add('visible');
    }

    async function fetchAndRender() {
      tableBody.innerHTML = `<tr><td colspan="8" style="text-align:center;padding:28px;color:var(--color-text-muted);">Loading students...</td></tr>`;
      allLoadedStudents = await EduAPI.searchStudents(state.query, {
        department: state.department,
        semester: state.semester,
        status: state.status
      });
      render();
    }

    function getSortedStudents() {
      return allLoadedStudents.slice().sort((a, b) => {
        let va;
        let vb;
        if (state.sortBy === 'name') {
          va = `${a.firstName} ${a.lastName}`.toLowerCase();
          vb = `${b.firstName} ${b.lastName}`.toLowerCase();
        } else if (state.sortBy === 'gpa' || state.sortBy === 'semester' || state.sortBy === 'attendance') {
          va = Number(a[state.sortBy]) || 0;
          vb = Number(b[state.sortBy]) || 0;
        } else {
          va = String(a[state.sortBy] || '').toLowerCase();
          vb = String(b[state.sortBy] || '').toLowerCase();
        }
        if (va < vb) return state.sortDir === 'asc' ? -1 : 1;
        if (va > vb) return state.sortDir === 'asc' ? 1 : -1;
        return 0;
      });
    }

    function updateBulkBar() {
      const count = state.selected.size;
      if (bulkBar) bulkBar.classList.toggle('visible', count > 0);
      if (bulkCountEl) bulkCountEl.textContent = `${count} selected`;
    }

    function render() {
      const filtered = getSortedStudents();
      const total = filtered.length;
      const totalPages = Math.max(1, Math.ceil(total / state.pageSize));
      if (state.page > totalPages) state.page = totalPages;

      const start = (state.page - 1) * state.pageSize;
      const pageItems = filtered.slice(start, start + state.pageSize);

      if (countSubtitle) {
        countSubtitle.textContent = `Showing ${total} matching student record(s)`;
      }

      if (!pageItems.length) {
        tableBody.innerHTML = `
          <tr>
            <td colspan="8">
              <div class="empty-state">
                <div class="empty-state-icon">
                  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
                </div>
                <h3>No matching students found</h3>
                <p>Try adjusting your search query or filters, or add a new student record.</p>
                <a href="form.html" class="btn btn-primary btn-sm">Add New Student</a>
              </div>
            </td>
          </tr>`;
      } else {
        tableBody.innerHTML = pageItems
          .map((s) => {
            const fullName = `${s.firstName} ${s.lastName}`.trim();
            const initials = EduStore.getInitials(fullName);
            const grad = EduStore.getAvatarGradient(s.id);
            const checked = state.selected.has(s.id) ? 'checked' : '';
            const avatar = s.photo
              ? `<div class="avatar"><img src="${s.photo}" alt="${escapeHTML(fullName)}"></div>`
              : `<div class="avatar" style="background:${grad}">${initials}</div>`;
            const attClass = s.attendance >= 85 ? 'success' : s.attendance >= 75 ? 'warning' : 'danger';

            return `
              <tr data-id="${escapeHTML(s.id)}">
                <td><input type="checkbox" class="checkbox row-checkbox" data-id="${escapeHTML(s.id)}" ${checked} aria-label="Select ${escapeHTML(fullName)}"></td>
                <td>
                  <div class="table-student-cell">
                    ${avatar}
                    <div>
                      <a href="detail.html?id=${encodeURIComponent(s.id)}" class="table-student-name">${escapeHTML(fullName)}</a>
                      <span class="table-student-meta">${escapeHTML(s.email)}</span>
                    </div>
                  </div>
                </td>
                <td><span style="font-weight:600;font-size:13px;">${escapeHTML(s.id)}</span></td>
                <td>
                  <div>${escapeHTML(s.department)}</div>
                  <div class="table-student-meta">${escapeHTML(s.program || '')}</div>
                </td>
                <td>Sem ${escapeHTML(s.semester)}</td>
                <td>
                  <div style="display:flex;align-items:center;gap:8px;min-width:95px;">
                    <div class="progress" style="flex:1;"><div class="progress-bar ${attClass}" style="width:${Math.min(100, Number(s.attendance) || 0)}%"></div></div>
                    <span style="font-size:12px;font-weight:600;">${Number(s.attendance) || 0}%</span>
                  </div>
                </td>
                <td><strong>${Number(s.gpa || 0).toFixed(2)}</strong></td>
                <td>
                  <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
                    <span class="badge ${EduUI.statusBadgeClass(s.status)}">${escapeHTML(s.status)}</span>
                    <div class="table-actions">
                      <a href="detail.html?id=${encodeURIComponent(s.id)}" class="btn-icon view" title="View profile" aria-label="View ${escapeHTML(fullName)}">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                      </a>
                      <button type="button" class="btn-icon edit" data-action="quick-edit" data-id="${escapeHTML(s.id)}" title="Quick edit" aria-label="Edit ${escapeHTML(fullName)}">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                      </button>
                      <button type="button" class="btn-icon delete" data-action="delete" data-id="${escapeHTML(s.id)}" data-name="${escapeHTML(fullName)}" title="Delete student" aria-label="Delete ${escapeHTML(fullName)}">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>
                      </button>
                    </div>
                  </div>
                </td>
              </tr>`;
          })
          .join('');
      }

      if (selectAllCheckbox) {
        selectAllCheckbox.checked = pageItems.length > 0 && pageItems.every((s) => state.selected.has(s.id));
      }

      if (paginationInfo) {
        const end = Math.min(start + pageItems.length, total);
        paginationInfo.textContent = total
          ? `Showing ${start + 1}–${end} of ${total} students`
          : 'No students to display';
      }

      if (paginationControls) {
        let html = `<button type="button" class="page-btn" data-page="${state.page - 1}" ${state.page <= 1 ? 'disabled' : ''}>Prev</button>`;
        for (let p = 1; p <= totalPages; p++) {
          html += `<button type="button" class="page-btn ${p === state.page ? 'active' : ''}" data-page="${p}">${p}</button>`;
        }
        html += `<button type="button" class="page-btn" data-page="${state.page + 1}" ${state.page >= totalPages ? 'disabled' : ''}>Next</button>`;
        paginationControls.innerHTML = html;
      }

      document.querySelectorAll('th.sortable').forEach((th) => {
        th.classList.remove('sort-asc', 'sort-desc');
        if (th.dataset.sort === state.sortBy) {
          th.classList.add(state.sortDir === 'asc' ? 'sort-asc' : 'sort-desc');
        }
      });

      updateBulkBar();
      EduUI.refreshSidebarCount();
    }

    if (searchInput) {
      searchInput.addEventListener('input', () => {
        state.query = searchInput.value;
        state.page = 1;
        if (searchClear) searchClear.classList.toggle('visible', Boolean(state.query));
        clearTimeout(searchTimer);
        searchTimer = setTimeout(fetchAndRender, 240);
      });
    }
    if (searchClear) {
      searchClear.addEventListener('click', () => {
        searchInput.value = '';
        state.query = '';
        state.page = 1;
        searchClear.classList.remove('visible');
        fetchAndRender();
        searchInput.focus();
      });
    }

    if (deptFilter) deptFilter.addEventListener('change', () => { state.department = deptFilter.value; state.page = 1; fetchAndRender(); });
    if (semFilter) semFilter.addEventListener('change', () => { state.semester = semFilter.value; state.page = 1; fetchAndRender(); });
    if (statusFilter) statusFilter.addEventListener('change', () => { state.status = statusFilter.value; state.page = 1; fetchAndRender(); });
    if (pageSizeSelect) pageSizeSelect.addEventListener('change', () => { state.pageSize = Number(pageSizeSelect.value); state.page = 1; render(); });

    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        state.query = '';
        state.department = '';
        state.semester = '';
        state.status = '';
        state.page = 1;
        if (searchInput) searchInput.value = '';
        if (searchClear) searchClear.classList.remove('visible');
        if (deptFilter) deptFilter.value = '';
        if (semFilter) semFilter.value = '';
        if (statusFilter) statusFilter.value = '';
        fetchAndRender();
      });
    }

    document.querySelectorAll('th.sortable').forEach((th) => {
      th.addEventListener('click', () => {
        const key = th.dataset.sort;
        if (state.sortBy === key) state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc';
        else { state.sortBy = key; state.sortDir = 'asc'; }
        render();
      });
    });

    if (paginationControls) {
      paginationControls.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-page]');
        if (!btn || btn.disabled) return;
        state.page = Number(btn.dataset.page);
        render();
      });
    }

    tableBody.addEventListener('change', (e) => {
      if (e.target.classList.contains('row-checkbox')) {
        const id = e.target.dataset.id;
        if (e.target.checked) state.selected.add(id);
        else state.selected.delete(id);
        updateBulkBar();
      }
    });

    if (selectAllCheckbox) {
      selectAllCheckbox.addEventListener('change', () => {
        const filtered = getSortedStudents();
        const start = (state.page - 1) * state.pageSize;
        const pageItems = filtered.slice(start, start + state.pageSize);
        pageItems.forEach((s) => {
          if (selectAllCheckbox.checked) state.selected.add(s.id);
          else state.selected.delete(s.id);
        });
        render();
      });
    }

    tableBody.addEventListener('click', async (e) => {
      const delBtn = e.target.closest('[data-action="delete"]');
      if (delBtn) {
        pendingDeleteIds = [delBtn.dataset.id];
        if (deleteNameEl) deleteNameEl.textContent = `${delBtn.dataset.name} (${delBtn.dataset.id})`;
        EduUI.openModal('deleteModal');
        return;
      }

      const editBtn = e.target.closest('[data-action="quick-edit"]');
      if (editBtn && quickModalForm) {
        const s = await EduAPI.getStudentById(editBtn.dataset.id);
        if (!s) {
          EduUI.showToast('Not found', 'Could not load student record.', 'error');
          return;
        }
        quickModalTitle.textContent = `Edit Student — ${s.id}`;
        document.getElementById('qeId').value = s.id;
        document.getElementById('qeFirstName').value = s.firstName;
        document.getElementById('qeLastName').value = s.lastName;
        document.getElementById('qeEmail').value = s.email;
        document.getElementById('qePhone').value = s.phone || '';
        document.getElementById('qeDepartment').value = s.department;
        document.getElementById('qeProgram').value = s.program || '';
        document.getElementById('qeSemester').value = s.semester;
        document.getElementById('qeGpa').value = s.gpa;
        document.getElementById('qeAttendance').value = s.attendance;
        document.getElementById('qeStatus').value = s.status;
        document.getElementById('qeFullFormLink').href = `form.html?id=${encodeURIComponent(s.id)}`;
        EduUI.openModal('quickEditModal');
      }
    });

    if (quickModalForm) {
      quickModalForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const id = document.getElementById('qeId').value;
        const existing = allLoadedStudents.find((s) => s.id === id) || {};

        const firstName = document.getElementById('qeFirstName');
        const lastName = document.getElementById('qeLastName');
        const email = document.getElementById('qeEmail');
        let valid = true;

        if (!firstName.value.trim()) { EduValidate.setFieldError(firstName, 'First name is required.'); valid = false; }
        if (!lastName.value.trim()) { EduValidate.setFieldError(lastName, 'Last name is required.'); valid = false; }
        if (!EduValidate.isValidEmail(email.value)) { EduValidate.setFieldError(email, 'Enter a valid email address.'); valid = false; }
        if (!valid) return;

        const res = await EduAPI.updateStudent(id, Object.assign({}, existing, {
          firstName: firstName.value,
          lastName: lastName.value,
          email: email.value,
          phone: document.getElementById('qePhone').value,
          department: document.getElementById('qeDepartment').value,
          program: document.getElementById('qeProgram').value,
          semester: document.getElementById('qeSemester').value,
          gpa: document.getElementById('qeGpa').value,
          attendance: document.getElementById('qeAttendance').value,
          status: document.getElementById('qeStatus').value
        }));

        if (!res.ok) {
          EduUI.showToast('Update failed', res.error, 'error');
          return;
        }
        EduUI.closeModal('quickEditModal');
        EduUI.showToast('Student updated', `${res.student.firstName} ${res.student.lastName}'s details were saved.`);
        await fetchAndRender();
      });
    }

    if (bulkDeleteBtn) {
      bulkDeleteBtn.addEventListener('click', () => {
        if (!state.selected.size) return;
        pendingDeleteIds = Array.from(state.selected);
        if (deleteNameEl) deleteNameEl.textContent = `${pendingDeleteIds.length} selected student record(s)`;
        EduUI.openModal('deleteModal');
      });
    }

    if (confirmDeleteBtn) {
      confirmDeleteBtn.addEventListener('click', async () => {
        if (!pendingDeleteIds.length) return;
        const res = pendingDeleteIds.length === 1
          ? await EduAPI.deleteStudent(pendingDeleteIds[0])
          : await EduAPI.deleteStudentsBulk(pendingDeleteIds);

        if (!res.ok) {
          EduUI.showToast('Delete failed', res.error, 'error');
          return;
        }
        pendingDeleteIds.forEach((id) => state.selected.delete(id));
        const count = pendingDeleteIds.length;
        pendingDeleteIds = [];
        EduUI.closeModal('deleteModal');
        EduUI.showToast('Deleted successfully', `Removed ${count} student record(s).`, 'warning');
        await fetchAndRender();
      });
    }

    if (exportCsvBtn) {
      exportCsvBtn.addEventListener('click', () => {
        const rows = getSortedStudents();
        if (!rows.length) {
          EduUI.showToast('Nothing to export', 'No students match the current filter.', 'warning');
          return;
        }
        const headers = ['ID', 'First Name', 'Last Name', 'Email', 'Phone', 'Department', 'Program', 'Semester', 'GPA', 'Attendance %', 'Status'];
        const csvLines = [headers.join(',')].concat(
          rows.map((s) =>
            [s.id, s.firstName, s.lastName, s.email, s.phone, s.department, s.program, s.semester, s.gpa, s.attendance, s.status]
              .map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`)
              .join(',')
          )
        );
        const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `students_export_${new Date().toISOString().slice(0, 10)}.csv`;
        link.click();
        URL.revokeObjectURL(url);
        EduUI.showToast('CSV exported', `Downloaded ${rows.length} student record(s).`, 'success');
      });
    }

    fetchAndRender();
  }

  /* ========================================================================
     ADD / EDIT FORM PAGE (students/form.html)
     ======================================================================== */
  async function initFormPage() {
    const form = document.getElementById('studentFullForm');
    if (!form) return;

    EduValidate.bindLiveClear(form);
    const params = new URLSearchParams(window.location.search);
    const editId = params.get('id');
    const isEdit = Boolean(editId);

    const photoInput = document.getElementById('photoUploadInput');
    const photoPreview = document.getElementById('photoPreview');
    const removePhotoBtn = document.getElementById('removePhotoBtn');
    let photoData = '';

    function renderPhotoPreview() {
      const f = document.getElementById('firstName').value.trim();
      const l = document.getElementById('lastName').value.trim();
      if (photoData) {
        photoPreview.innerHTML = `<img src="${photoData}" alt="Student photo">`;
        if (removePhotoBtn) removePhotoBtn.style.display = 'inline-flex';
      } else {
        photoPreview.textContent = EduStore.getInitials(`${f} ${l}`.trim() || 'ST');
        if (removePhotoBtn) removePhotoBtn.style.display = 'none';
      }
    }

    if (isEdit) {
      const s = await EduAPI.getStudentById(editId);
      if (!s) {
        EduUI.showToast('Student not found', 'Redirecting to student directory.', 'error');
        setTimeout(() => { window.location.href = 'list.html'; }, 900);
        return;
      }
      document.title = `Edit ${s.firstName} ${s.lastName} — EduCore`;
      const heading = document.getElementById('formPageHeading');
      const subtitle = document.getElementById('formPageSubtitle');
      const submitBtn = document.getElementById('submitStudentBtn');
      const saveAnotherBtn = document.getElementById('saveAndAddAnotherBtn');
      if (heading) heading.textContent = 'Edit Student Details';
      if (subtitle) subtitle.textContent = `Updating record ${s.id} for ${s.firstName} ${s.lastName}.`;
      if (submitBtn) submitBtn.textContent = 'Save Changes';
      if (saveAnotherBtn) saveAnotherBtn.style.display = 'none';

      document.getElementById('studentId').value = s.id;
      document.getElementById('studentId').readOnly = true;
      document.getElementById('firstName').value = s.firstName;
      document.getElementById('lastName').value = s.lastName;
      document.getElementById('email').value = s.email;
      document.getElementById('phone').value = s.phone || '';
      document.getElementById('dob').value = s.dob || '';
      document.getElementById('gender').value = s.gender || 'Male';
      document.getElementById('department').value = s.department;
      document.getElementById('program').value = s.program || '';
      document.getElementById('semester').value = s.semester;
      document.getElementById('gpa').value = s.gpa;
      document.getElementById('attendance').value = s.attendance;
      document.getElementById('enrollmentDate').value = s.enrollmentDate || '';
      document.getElementById('status').value = s.status;
      document.getElementById('address').value = s.address || '';
      document.getElementById('guardianName').value = s.guardianName || '';
      document.getElementById('guardianPhone').value = s.guardianPhone || '';
      photoData = s.photo || '';
    } else {
      const nextId = await EduAPI.getNextStudentId();
      if (nextId) document.getElementById('studentId').value = nextId;
      document.getElementById('enrollmentDate').value = new Date().toISOString().slice(0, 10);
    }

    renderPhotoPreview();
    ['firstName', 'lastName'].forEach((id) => {
      document.getElementById(id).addEventListener('input', () => {
        if (!photoData) renderPhotoPreview();
      });
    });

    if (photoInput) {
      photoInput.addEventListener('change', () => {
        const file = photoInput.files[0];
        if (!file) return;
        if (!file.type.startsWith('image/')) {
          EduUI.showToast('Invalid file', 'Please select a PNG, JPG, or WEBP image.', 'error');
          return;
        }
        if (file.size > 2 * 1024 * 1024) {
          EduUI.showToast('File too large', 'Profile photo must be under 2 MB.', 'error');
          return;
        }
        const reader = new FileReader();
        reader.onload = (ev) => {
          photoData = ev.target.result;
          renderPhotoPreview();
        };
        reader.readAsDataURL(file);
      });
    }

    if (removePhotoBtn) {
      removePhotoBtn.addEventListener('click', () => {
        photoData = '';
        if (photoInput) photoInput.value = '';
        renderPhotoPreview();
      });
    }

    let addAnotherMode = false;
    const saveAnotherBtn = document.getElementById('saveAndAddAnotherBtn');
    if (saveAnotherBtn) {
      saveAnotherBtn.addEventListener('click', () => {
        addAnotherMode = true;
        form.requestSubmit();
      });
    }

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const firstName = document.getElementById('firstName');
      const lastName = document.getElementById('lastName');
      const email = document.getElementById('email');
      const phone = document.getElementById('phone');
      const department = document.getElementById('department');
      const gpa = document.getElementById('gpa');
      const attendance = document.getElementById('attendance');

      let valid = true;
      if (!firstName.value.trim()) { EduValidate.setFieldError(firstName, 'First name is required.'); valid = false; }
      if (!lastName.value.trim()) { EduValidate.setFieldError(lastName, 'Last name is required.'); valid = false; }
      if (!EduValidate.isValidEmail(email.value)) { EduValidate.setFieldError(email, 'Please enter a valid email address.'); valid = false; }
      if (!EduValidate.isValidPhone(phone.value)) { EduValidate.setFieldError(phone, 'Please enter a valid phone number.'); valid = false; }
      if (!department.value) { EduValidate.setFieldError(department, 'Select a department.'); valid = false; }
      if (gpa.value !== '' && (Number(gpa.value) < 0 || Number(gpa.value) > 4)) {
        EduValidate.setFieldError(gpa, 'GPA must be between 0.00 and 4.00.');
        valid = false;
      }
      if (attendance.value !== '' && (Number(attendance.value) < 0 || Number(attendance.value) > 100)) {
        EduValidate.setFieldError(attendance, 'Attendance must be between 0 and 100%.');
        valid = false;
      }

      if (!valid) {
        addAnotherMode = false;
        EduUI.showToast('Check highlighted fields', 'Please fix the validation errors before saving.', 'error');
        return;
      }

      const payload = {
        id: document.getElementById('studentId').value,
        firstName: firstName.value,
        lastName: lastName.value,
        email: email.value,
        phone: phone.value,
        dob: document.getElementById('dob').value,
        gender: document.getElementById('gender').value,
        department: department.value,
        program: document.getElementById('program').value,
        semester: document.getElementById('semester').value,
        gpa: gpa.value,
        attendance: attendance.value,
        enrollmentDate: document.getElementById('enrollmentDate').value,
        status: document.getElementById('status').value,
        address: document.getElementById('address').value,
        guardianName: document.getElementById('guardianName').value,
        guardianPhone: document.getElementById('guardianPhone').value,
        photo: photoData
      };

      const submitBtn = document.getElementById('submitStudentBtn');
      if (submitBtn) submitBtn.disabled = true;

      const result = isEdit
        ? await EduAPI.updateStudent(editId, payload)
        : await EduAPI.createStudent(payload);

      if (submitBtn) submitBtn.disabled = false;

      if (!result.ok) {
        addAnotherMode = false;
        EduUI.showToast('Could not save student', result.error, 'error');
        return;
      }

      if (addAnotherMode && !isEdit) {
        addAnotherMode = false;
        form.reset();
        photoData = '';
        const nextId = await EduAPI.getNextStudentId();
        if (nextId) document.getElementById('studentId').value = nextId;
        document.getElementById('enrollmentDate').value = new Date().toISOString().slice(0, 10);
        renderPhotoPreview();
        EduUI.refreshSidebarCount();
        EduUI.showToast('Student added!', 'Ready to add another student.', 'success');
      } else {
        EduUI.showToast(
          isEdit ? 'Changes saved!' : 'Student created!',
          `${result.student.firstName} ${result.student.lastName} has been saved.`
        );
        setTimeout(() => {
          window.location.href = 'list.html';
        }, 550);
      }
    });
  }

  /* ========================================================================
     DETAIL PROFILE PAGE (students/detail.html)
     ======================================================================== */
  async function initDetailPage() {
    const profileRoot = document.getElementById('studentDetailRoot');
    if (!profileRoot) return;

    const id = new URLSearchParams(window.location.search).get('id');
    const student = id ? await EduAPI.getStudentById(id) : (await EduAPI.getStudents())[0];

    if (!student) {
      profileRoot.innerHTML = `
        <div class="card empty-state">
          <h3>Student record not found</h3>
          <p>This student may have been deleted or the ID is invalid.</p>
          <a href="list.html" class="btn btn-primary">Back to Students</a>
        </div>`;
      return;
    }

    const fullName = `${student.firstName} ${student.lastName}`.trim();
    document.title = `${fullName} — Student Profile — EduCore`;

    const avatarEl = document.getElementById('profileAvatar');
    if (avatarEl) {
      if (student.photo) {
        avatarEl.innerHTML = `<img src="${student.photo}" alt="${escapeHTML(fullName)}">`;
      } else {
        avatarEl.textContent = EduStore.getInitials(fullName);
        avatarEl.style.background = EduStore.getAvatarGradient(student.id);
      }
    }

    const set = (elId, val) => {
      const el = document.getElementById(elId);
      if (el) el.textContent = val || '—';
    };

    set('profileName', fullName);
    set('profileId', student.id);
    set('profileDept', student.department);
    set('profileProgram', student.program);
    set('profileEmail', student.email);
    set('profilePhone', student.phone);
    set('profileDob', student.dob);
    set('profileGender', student.gender);
    set('profileSemester', `Semester ${student.semester}`);
    set('profileEnrollment', student.enrollmentDate);
    set('profileGpa', Number(student.gpa || 0).toFixed(2));
    set('profileAttendance', `${Number(student.attendance) || 0}%`);
    set('profileAddress', student.address);
    set('profileGuardianName', student.guardianName);
    set('profileGuardianPhone', student.guardianPhone);

    const statusBadge = document.getElementById('profileStatusBadge');
    if (statusBadge) {
      statusBadge.textContent = student.status;
      statusBadge.className = `badge ${EduUI.statusBadgeClass(student.status)}`;
    }

    const editLink = document.getElementById('profileEditLink');
    if (editLink) editLink.href = `form.html?id=${encodeURIComponent(student.id)}`;

    const confirmDeleteBtn = document.getElementById('confirmProfileDeleteBtn');
    const delName = document.getElementById('deleteStudentName');
    if (delName) delName.textContent = `${fullName} (${student.id})`;
    if (confirmDeleteBtn) {
      confirmDeleteBtn.addEventListener('click', async () => {
        const res = await EduAPI.deleteStudent(student.id);
        if (!res.ok) {
          EduUI.showToast('Delete failed', res.error, 'error');
          return;
        }
        EduUI.closeModal('deleteModal');
        EduUI.showToast('Student deleted', `${fullName} has been removed.`, 'warning');
        setTimeout(() => { window.location.href = 'list.html'; }, 500);
      });
    }

    const gradesBody = document.getElementById('profileGradesBody');
    if (gradesBody) {
      const grades = await EduAPI.getGrades(student.id);
      gradesBody.innerHTML = grades.length
        ? grades
            .map((g) => {
              const pct = Math.round((g.marks / g.maxMarks) * 100);
              const letter = pct >= 90 ? 'A+' : pct >= 85 ? 'A' : pct >= 75 ? 'B+' : pct >= 65 ? 'B' : pct >= 55 ? 'C' : 'D';
              return `
                <tr>
                  <td><strong>${escapeHTML(g.courseCode)}</strong></td>
                  <td>${escapeHTML(g.exam)}</td>
                  <td>${g.marks} / ${g.maxMarks}</td>
                  <td>${pct}%</td>
                  <td><span class="badge badge-primary badge-no-dot">${letter}</span></td>
                </tr>`;
            })
            .join('')
        : `<tr><td colspan="5" style="text-align:center;padding:24px;color:var(--color-text-muted);">No exam records logged for this student yet.</td></tr>`;
    }

    const attContainer = document.getElementById('profileAttendanceBars');
    if (attContainer) {
      const base = Number(student.attendance) || 85;
      const months = [
        ['August', Math.min(100, base + 2)],
        ['September', Math.min(100, base - 1)],
        ['October', Math.min(100, base + 1)],
        ['November', Math.max(50, base - 3)],
        ['December', base]
      ];
      attContainer.innerHTML = months
        .map(([month, pct]) => {
          const cls = pct >= 85 ? 'success' : pct >= 75 ? 'warning' : 'danger';
          return `
            <div style="margin-bottom:14px;">
              <div style="display:flex;justify-content:space-between;font-size:13px;font-weight:600;margin-bottom:6px;">
                <span>${month}</span>
                <span>${pct}%</span>
              </div>
              <div class="progress"><div class="progress-bar ${cls}" style="width:${pct}%"></div></div>
            </div>`;
        })
        .join('');
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    initListPage();
    initFormPage();
    initDetailPage();
  });
})();
