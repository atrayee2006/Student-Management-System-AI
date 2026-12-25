/**
 * Authentication Pages Controller — Login & Student Registration (Flask API)
 */
(function () {
  function initLogin() {
    const form = document.getElementById('loginForm');
    if (!form) return;

    EduValidate.bindLiveClear(form);
    const emailInput = document.getElementById('loginEmail');
    const passwordInput = document.getElementById('loginPassword');
    const rememberInput = document.getElementById('rememberMe');
    const alertBox = document.getElementById('loginAlert');
    const demoBtn = document.getElementById('fillDemoBtn');

    if (demoBtn) {
      demoBtn.addEventListener('click', () => {
        emailInput.value = 'admin@educore.edu';
        passwordInput.focus();
        EduValidate.clearFieldError(emailInput, true);
        if (alertBox) alertBox.style.display = 'none';
        EduUI.showToast('Email filled', 'Enter the admin password configured in your .env file.', 'info', 3000);
      });
    }

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (alertBox) alertBox.style.display = 'none';

      let valid = true;
      if (!EduValidate.isValidEmail(emailInput.value)) {
        EduValidate.setFieldError(emailInput, 'Please enter a valid university email address.');
        valid = false;
      }
      if (!passwordInput.value || passwordInput.value.length < 6) {
        EduValidate.setFieldError(passwordInput, 'Password must be at least 6 characters.');
        valid = false;
      }
      if (!valid) return;

      const submitBtn = form.querySelector('button[type="submit"]');
      const originalLabel = submitBtn ? submitBtn.innerHTML : '';
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = 'Signing in...';
      }

      const res = await EduAPI.login(
        emailInput.value.trim(),
        passwordInput.value,
        rememberInput ? rememberInput.checked : false
      );

      if (!res.ok) {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.innerHTML = originalLabel;
        }
        if (alertBox) {
          alertBox.textContent = res.error;
          alertBox.style.display = 'flex';
        }
        return;
      }

      EduUI.showToast('Welcome back!', `Signed in as ${res.user.name}.`);
      setTimeout(() => {
        window.location.href = '../dashboard/index.html';
      }, 450);
    });
  }

  async function initRegister() {
    const form = document.getElementById('registerForm');
    if (!form) return;

    EduValidate.bindLiveClear(form);
    const pwdInput = document.getElementById('regPassword');
    const strengthBars = document.querySelectorAll('.strength-bar');
    const strengthLabel = document.getElementById('strengthLabel');
    const alertBox = document.getElementById('registerAlert');
    const studentIdPreview = document.getElementById('regStudentId');

    if (studentIdPreview) {
      const nextId = await EduAPI.getNextStudentId();
      if (nextId) studentIdPreview.value = nextId;
    }

    if (pwdInput) {
      pwdInput.addEventListener('input', () => {
        const result = EduValidate.getPasswordStrength(pwdInput.value);
        strengthBars.forEach((bar, i) => {
          bar.style.background = i < result.score ? result.color : '#e2e8f0';
        });
        if (strengthLabel) {
          strengthLabel.textContent = result.label;
          strengthLabel.style.color = result.score ? result.color : '#64748b';
        }
      });
    }

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (alertBox) alertBox.style.display = 'none';

      const fullName = document.getElementById('regFullName');
      const email = document.getElementById('regEmail');
      const phone = document.getElementById('regPhone');
      const department = document.getElementById('regDepartment');
      const semester = document.getElementById('regSemester');
      const gender = document.getElementById('regGender');
      const dob = document.getElementById('regDob');
      const confirmPwd = document.getElementById('regConfirmPassword');
      const terms = document.getElementById('regTerms');

      let valid = true;
      if (fullName.value.trim().length < 2) {
        EduValidate.setFieldError(fullName, 'Please enter your full name.');
        valid = false;
      }
      if (!EduValidate.isValidEmail(email.value)) {
        EduValidate.setFieldError(email, 'Please enter a valid email address.');
        valid = false;
      }
      if (!EduValidate.isValidPhone(phone.value)) {
        EduValidate.setFieldError(phone, 'Please enter a valid phone number.');
        valid = false;
      }
      if (!department.value) {
        EduValidate.setFieldError(department, 'Select your department.');
        valid = false;
      }
      if (pwdInput.value.length < 8) {
        EduValidate.setFieldError(pwdInput, 'Password must be at least 8 characters.');
        valid = false;
      }
      if (confirmPwd.value !== pwdInput.value) {
        EduValidate.setFieldError(confirmPwd, 'Passwords do not match.');
        valid = false;
      }
      if (terms && !terms.checked) {
        if (alertBox) {
          alertBox.textContent = 'Please accept the University Terms & Academic Policy to register.';
          alertBox.style.display = 'flex';
        }
        valid = false;
      }
      if (!valid) return;

      const submitBtn = form.querySelector('button[type="submit"]');
      const originalLabel = submitBtn ? submitBtn.textContent : '';
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = 'Registering...';
      }

      const res = await EduAPI.registerStudent({
        id: studentIdPreview ? studentIdPreview.value : undefined,
        fullName: fullName.value.trim(),
        email: email.value.trim(),
        phone: phone.value.trim(),
        department: department.value,
        semester: semester.value,
        gender: gender.value,
        dob: dob.value,
        password: pwdInput.value
      });

      if (!res.ok) {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = originalLabel;
        }
        if (alertBox) {
          alertBox.textContent = res.error;
          alertBox.style.display = 'flex';
        }
        return;
      }

      EduUI.showToast(
        'Registration complete!',
        `Student ID ${res.student.id} has been saved.`,
        'success',
        4500
      );
      setTimeout(() => {
        window.location.href = 'login.html';
      }, 900);
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    initLogin();
    initRegister();
  });
})();
