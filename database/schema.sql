-- ============================================================================
-- EduCore Student Management System — MySQL Database Schema
-- Database: student_management
-- Compatible with local MySQL 8.0+ and managed cloud MySQL (RDS, Aiven,
-- Railway, Azure, Cloud SQL, TiDB Cloud).
--
-- Local setup:
--   mysql -u root -p < database/schema.sql
-- Cloud setup (when database is pre-created by provider):
--   python database.py --init
-- ============================================================================

CREATE DATABASE IF NOT EXISTS student_management
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE student_management;

-- ----------------------------------------------------------------------------
-- Core Students Table (exact required schema)
-- Columns: id, name, email, phone, department, semester, created_at
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS students (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(160) NOT NULL,
  email VARCHAR(160) NOT NULL,
  phone VARCHAR(32) NOT NULL DEFAULT '',
  department VARCHAR(100) NOT NULL,
  semester TINYINT UNSIGNED NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_students_email (email),
  KEY idx_students_name (name),
  KEY idx_students_department (department),
  KEY idx_students_semester (semester)
) ENGINE=InnoDB;

-- ----------------------------------------------------------------------------
-- Extended Student Profiles (optional UI fields linked 1:1 with students.id)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS student_profiles (
  student_id INT UNSIGNED NOT NULL,
  student_code VARCHAR(32) NOT NULL,
  dob DATE NULL,
  gender ENUM('Male', 'Female', 'Other') NOT NULL DEFAULT 'Other',
  program VARCHAR(140) NOT NULL DEFAULT '',
  gpa DECIMAL(3, 2) NOT NULL DEFAULT 0.00,
  attendance TINYINT UNSIGNED NOT NULL DEFAULT 100,
  enrollment_date DATE NOT NULL,
  status ENUM('Active', 'On Leave', 'Graduated', 'Inactive') NOT NULL DEFAULT 'Active',
  address TEXT NULL,
  guardian_name VARCHAR(120) NOT NULL DEFAULT '',
  guardian_phone VARCHAR(32) NOT NULL DEFAULT '',
  photo MEDIUMTEXT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (student_id),
  UNIQUE KEY uq_profiles_code (student_code),
  KEY idx_profiles_status (status),
  CONSTRAINT fk_profile_student
    FOREIGN KEY (student_id) REFERENCES students (id)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB;

-- ----------------------------------------------------------------------------
-- Users (Admin, Faculty, Student authentication accounts)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  full_name VARCHAR(120) NOT NULL,
  email VARCHAR(160) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('Admin', 'Faculty', 'Student') NOT NULL DEFAULT 'Student',
  title VARCHAR(120) NOT NULL DEFAULT '',
  student_id INT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_email (email),
  UNIQUE KEY uq_users_student_id (student_id),
  CONSTRAINT fk_user_student
    FOREIGN KEY (student_id) REFERENCES students (id)
    ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB;

-- ----------------------------------------------------------------------------
-- Courses
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS courses (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  code VARCHAR(24) NOT NULL,
  title VARCHAR(160) NOT NULL,
  department VARCHAR(100) NOT NULL,
  faculty VARCHAR(120) NOT NULL,
  credits TINYINT UNSIGNED NOT NULL DEFAULT 3,
  semester TINYINT UNSIGNED NOT NULL DEFAULT 1,
  enrolled INT UNSIGNED NOT NULL DEFAULT 0,
  schedule VARCHAR(120) NOT NULL DEFAULT 'TBA',
  status ENUM('Active', 'Inactive') NOT NULL DEFAULT 'Active',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_courses_code (code),
  KEY idx_courses_department (department)
) ENGINE=InnoDB;

-- ----------------------------------------------------------------------------
-- Faculty
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS faculty (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  faculty_code VARCHAR(32) NOT NULL,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(160) NOT NULL,
  department VARCHAR(100) NOT NULL,
  designation VARCHAR(120) NOT NULL,
  phone VARCHAR(32) NOT NULL DEFAULT '',
  courses_count TINYINT UNSIGNED NOT NULL DEFAULT 0,
  status ENUM('Active', 'On Leave', 'Inactive') NOT NULL DEFAULT 'Active',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_faculty_code (faculty_code),
  UNIQUE KEY uq_faculty_email (email)
) ENGINE=InnoDB;

-- ----------------------------------------------------------------------------
-- Daily Attendance Logs
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS attendance_logs (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  student_id INT UNSIGNED NOT NULL,
  course_code VARCHAR(24) NOT NULL,
  attendance_date DATE NOT NULL,
  status ENUM('Present', 'Late', 'Absent') NOT NULL DEFAULT 'Present',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_attendance_entry (student_id, course_code, attendance_date),
  KEY idx_attendance_date_course (attendance_date, course_code),
  CONSTRAINT fk_attendance_student
    FOREIGN KEY (student_id) REFERENCES students (id)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB;

-- ----------------------------------------------------------------------------
-- Grades / Exam Results
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS grades (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  student_id INT UNSIGNED NOT NULL,
  course_code VARCHAR(24) NOT NULL,
  exam VARCHAR(60) NOT NULL,
  marks DECIMAL(6, 2) NOT NULL,
  max_marks DECIMAL(6, 2) NOT NULL DEFAULT 100.00,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_grades_student (student_id),
  CONSTRAINT fk_grades_student
    FOREIGN KEY (student_id) REFERENCES students (id)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB;

-- ----------------------------------------------------------------------------
-- Notifications & Activity Feed
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS notifications (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  title VARCHAR(160) NOT NULL,
  message TEXT NOT NULL,
  tone VARCHAR(20) NOT NULL DEFAULT 'indigo',
  is_read TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS activities (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  text_html VARCHAR(500) NOT NULL,
  color VARCHAR(20) NOT NULL DEFAULT '#4f46e5',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id)
) ENGINE=InnoDB;
