/**
 * Admin Dashboard Page Controller (Flask API)
 */
(function () {
  const DEPT_COLORS = {
    'Computer Science': '#4f46e5',
    'Data Science': '#0284c7',
    'Electrical Engineering': '#059669',
    'Business Administration': '#d97706',
    'Mechanical Engineering': '#7c3aed'
  };

  const TREND_DATA = {
    semester: {
      labels: ['Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Jan'],
      enrollments: [74, 86, 80, 92, 88, 96],
      attendance: [88, 91, 86, 94, 90, 93]
    },
    year: {
      labels: ['Q1', 'Q2', 'Q3', 'Q4', 'Q5', 'Q6'],
      enrollments: [62, 71, 79, 84, 90, 98],
      attendance: [84, 87, 89, 91, 90, 94]
    }
  };

  let currentPeriod = 'semester';

  function renderStats(data) {
    const students = data.students || [];
    const courses = data.courses || [];
    const total = students.length;
    const active = students.filter((s) => s.status === 'Active').length;
    const avgAttendance = total
      ? Math.round(students.reduce((sum, s) => sum + (Number(s.attendance) || 0), 0) / total)
      : 0;
    const avgGpa = total
      ? (students.reduce((sum, s) => sum + (Number(s.gpa) || 0), 0) / total).toFixed(2)
      : '0.00';

    setText('statTotalStudents', total);
    setText('statActiveStudents', active);
    setText('statActiveCourses', courses.length);
    setText('statAvgAttendance', `${avgAttendance}%`);
    setText('statAvgGpa', avgGpa);

    const activeRate = total ? Math.round((active / total) * 100) : 0;
    setText('statActiveRate', `${activeRate}% active`);
  }

  function renderTrendChart() {
    const barsEl = document.getElementById('trendBars');
    const labelsEl = document.getElementById('trendLabels');
    if (!barsEl || !labelsEl) return;

    const dataset = TREND_DATA[currentPeriod] || TREND_DATA.semester;
    barsEl.innerHTML = dataset.labels
      .map(
        (label, idx) => `
        <div class="chart-col" title="${label}: Enrollment ${dataset.enrollments[idx]}%, Attendance ${dataset.attendance[idx]}%">
          <div class="bar-pair">
            <div class="bar bar-primary" style="height: ${dataset.enrollments[idx]}%;"></div>
            <div class="bar bar-secondary" style="height: ${dataset.attendance[idx]}%;"></div>
          </div>
        </div>`
      )
      .join('');

    labelsEl.innerHTML = dataset.labels.map((l) => `<span>${l}</span>`).join('');
  }

  function renderDepartmentDonut(students) {
    const svg = document.getElementById('deptDonutSvg');
    const legend = document.getElementById('deptDonutLegend');
    const totalEl = document.getElementById('donutTotal');
    if (!svg || !legend) return;

    const counts = {};
    students.forEach((s) => {
      const dept = s.department || 'Other';
      counts[dept] = (counts[dept] || 0) + 1;
    });

    const entries = Object.entries(counts).sort((a, b) => b[1] - a[1]);
    const total = students.length || 1;
    if (totalEl) totalEl.textContent = students.length;

    const r = 68;
    const circumference = 2 * Math.PI * r;
    let offset = 0;

    const circles = entries
      .map(([dept, count], idx) => {
        const fraction = count / total;
        const dash = fraction * circumference;
        const color = DEPT_COLORS[dept] || ['#4f46e5', '#0ea5e9', '#10b981', '#f59e0b', '#8b5cf6'][idx % 5];
        const seg = `<circle cx="90" cy="90" r="${r}" fill="none" stroke="${color}" stroke-width="22" stroke-dasharray="${dash.toFixed(2)} ${circumference.toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 90 90)"></circle>`;
        offset += dash;
        return seg;
      })
      .join('');

    svg.innerHTML = `<circle cx="90" cy="90" r="${r}" fill="none" stroke="#f1f5f9" stroke-width="22"></circle>${circles}`;

    legend.innerHTML = entries.length
      ? entries
          .map(([dept, count], idx) => {
            const pct = Math.round((count / total) * 100);
            const color = DEPT_COLORS[dept] || ['#4f46e5', '#0ea5e9', '#10b981', '#f59e0b', '#8b5cf6'][idx % 5];
            return `
              <div class="donut-legend-row">
                <span class="donut-legend-left">
                  <span class="legend-dot" style="background:${color};margin-right:0"></span>
                  ${escapeHTML(dept)}
                </span>
                <strong>${count} (${pct}%)</strong>
              </div>`;
          })
          .join('')
      : `<div style="text-align:center;color:var(--color-text-muted);font-size:12px;">No enrollment data yet.</div>`;
  }

  function renderRecentStudents(students) {
    const tbody = document.getElementById('recentStudentsBody');
    if (!tbody) return;

    const recent = students.slice(0, 6);
    if (!recent.length) {
      tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;padding:28px;color:var(--color-text-muted);">No students found. Click <strong>Add Student</strong> to get started.</td></tr>`;
      return;
    }

    tbody.innerHTML = recent
      .map((s) => {
        const fullName = `${s.firstName} ${s.lastName}`.trim();
        const initials = EduStore.getInitials(fullName);
        const bg = EduStore.getAvatarGradient(s.id);
        const avatarHtml = s.photo
          ? `<div class="avatar"><img src="${s.photo}" alt="${escapeHTML(fullName)}"></div>`
          : `<div class="avatar" style="background:${bg}">${initials}</div>`;
        return `
          <tr>
            <td>
              <div class="table-student-cell">
                ${avatarHtml}
                <div>
                  <a class="table-student-name" href="../students/detail.html?id=${encodeURIComponent(s.id)}">${escapeHTML(fullName)}</a>
                  <span class="table-student-meta">${escapeHTML(s.id)}</span>
                </div>
              </div>
            </td>
            <td>${escapeHTML(s.department)}</td>
            <td>Sem ${escapeHTML(s.semester)}</td>
            <td><strong>${Number(s.gpa || 0).toFixed(2)}</strong></td>
            <td><span class="badge ${EduUI.statusBadgeClass(s.status)}">${escapeHTML(s.status)}</span></td>
          </tr>`;
      })
      .join('');
  }

  function renderActivityFeed(activities) {
    const listEl = document.getElementById('activityFeed');
    if (!listEl) return;

    listEl.innerHTML = (activities || []).length
      ? activities
          .slice(0, 5)
          .map(
            (a) => `
            <div class="activity-item">
              <span class="activity-dot" style="background:${a.color || '#4f46e5'}"></span>
              <div>
                <div class="activity-text">${a.text}</div>
                <div class="activity-time">${escapeHTML(a.time)}</div>
              </div>
            </div>`
          )
          .join('')
      : `<div style="font-size:12px;color:var(--color-text-muted);">No recent activity yet.</div>`;
  }

  function setText(id, val) {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  }

  async function init() {
    renderTrendChart();
    const data = await EduAPI.getDashboardData();
    if (data.error) {
      EduUI.showToast('Connection error', data.error, 'error');
    }
    renderStats(data);
    renderDepartmentDonut(data.students || []);
    renderRecentStudents(data.students || []);
    renderActivityFeed(data.activities || []);
    EduUI.renderNotifications(data.notifications || []);

    const periodSelect = document.getElementById('chartPeriodSelect');
    if (periodSelect) {
      periodSelect.addEventListener('change', (e) => {
        currentPeriod = e.target.value;
        renderTrendChart();
      });
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
