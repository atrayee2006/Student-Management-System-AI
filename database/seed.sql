-- ============================================================================
-- EduCore Student Management System — Sample Seed Data
-- Database: student_management
-- Run after schema.sql: mysql -u root -p < database/seed.sql
-- ============================================================================

USE student_management;

-- Core students table
INSERT IGNORE INTO students (name, email, phone, department, semester) VALUES
  ('Aarav Sharma', 'aarav.sharma@educore.edu', '+91 98765 43210', 'Computer Science', 6),
  ('Maya Patel', 'maya.patel@educore.edu', '+91 98111 22334', 'Data Science', 4),
  ('Liam O''Connor', 'liam.oconnor@educore.edu', '+1 415 555 0142', 'Electrical Engineering', 8),
  ('Sofia Martinez', 'sofia.martinez@educore.edu', '+1 312 555 0174', 'Business Administration', 5),
  ('Noah Kim', 'noah.kim@educore.edu', '+1 206 555 0138', 'Computer Science', 3),
  ('Priya Nair', 'priya.nair@educore.edu', '+91 99001 44556', 'Mechanical Engineering', 6),
  ('Ethan Brooks', 'ethan.brooks@educore.edu', '+1 617 555 0153', 'Data Science', 2),
  ('Zara Al-Mansoor', 'zara.almansoor@educore.edu', '+971 50 555 0192', 'Computer Science', 7),
  ('Rohan Verma', 'rohan.verma@educore.edu', '+91 97654 32109', 'Business Administration', 4),
  ('Chloe Dubois', 'chloe.dubois@educore.edu', '+33 6 12 34 56 78', 'Electrical Engineering', 2),
  ('Daniel Boateng', 'daniel.boateng@educore.edu', '+44 7700 900421', 'Mechanical Engineering', 5),
  ('Ananya Iyer', 'ananya.iyer@educore.edu', '+91 98450 66778', 'Data Science', 3);

-- Extended profiles matched by email
INSERT IGNORE INTO student_profiles (
  student_id, student_code, dob, gender, program, gpa, attendance,
  enrollment_date, status, address, guardian_name, guardian_phone
)
SELECT s.id, p.code, p.dob, p.gender, p.program, p.gpa, p.attendance,
       p.enrollment_date, p.status, p.address, p.guardian_name, p.guardian_phone
FROM students s
JOIN (
  SELECT 'aarav.sharma@educore.edu' AS email, 'STU-2026-001' AS code, '2004-03-14' AS dob, 'Male' AS gender, 'B.Tech Computer Science' AS program, 3.84 AS gpa, 94 AS attendance, '2023-08-01' AS enrollment_date, 'Active' AS status, '42 Park Avenue, Sector 14, Bengaluru' AS address, 'Rajesh Sharma' AS guardian_name, '+91 98765 11100' AS guardian_phone UNION ALL
  SELECT 'maya.patel@educore.edu', 'STU-2026-002', '2005-07-22', 'Female', 'B.Sc Data Science & AI', 3.92, 97, '2024-08-05', 'Active', '18 Lakeview Residency, Pune', 'Nitin Patel', '+91 98111 99887' UNION ALL
  SELECT 'liam.oconnor@educore.edu', 'STU-2026-003', '2003-11-09', 'Male', 'B.E. Electrical & Electronics', 3.48, 86, '2022-08-12', 'Active', '710 Oakridge Blvd, Austin', 'Sarah O''Connor', '+1 415 555 0199' UNION ALL
  SELECT 'sofia.martinez@educore.edu', 'STU-2026-004', '2004-09-30', 'Female', 'BBA Management', 3.71, 91, '2023-08-10', 'Active', '215 Maple Street, Chicago', 'Carlos Martinez', '+1 312 555 0108' UNION ALL
  SELECT 'noah.kim@educore.edu', 'STU-2026-005', '2005-01-19', 'Male', 'B.Tech Software Engineering', 3.65, 89, '2024-08-05', 'Active', '89 Cedar Terrace, Seattle', 'Hannah Kim', '+1 206 555 0181' UNION ALL
  SELECT 'priya.nair@educore.edu', 'STU-2026-006', '2004-05-06', 'Female', 'B.Tech Robotics & Mech', 3.55, 78, '2023-08-01', 'On Leave', '14 Palm Grove, Kochi', 'Suresh Nair', '+91 99001 77889' UNION ALL
  SELECT 'ethan.brooks@educore.edu', 'STU-2026-007', '2002-12-03', 'Male', 'M.Sc Applied Analytics', 3.88, 95, '2025-08-04', 'Active', '54 Beacon Hill, Boston', 'David Brooks', '+1 617 555 0162' UNION ALL
  SELECT 'zara.almansoor@educore.edu', 'STU-2026-008', '2003-04-27', 'Female', 'B.Tech Cybersecurity', 3.79, 92, '2022-08-12', 'Active', '102 Marina Walk, Dubai', 'Tariq Al-Mansoor', '+971 50 555 0114' UNION ALL
  SELECT 'rohan.verma@educore.edu', 'STU-2026-009', '2003-08-15', 'Male', 'MBA Finance', 3.42, 82, '2024-08-05', 'Graduated', '63 Connaught Place, New Delhi', 'Anil Verma', '+91 97654 90011' UNION ALL
  SELECT 'chloe.dubois@educore.edu', 'STU-2026-010', '2005-02-11', 'Female', 'B.E. Embedded Systems', 3.69, 93, '2025-08-04', 'Active', '12 Rue de Rivoli, Lyon', 'Marc Dubois', '+33 6 98 76 54 32' UNION ALL
  SELECT 'daniel.boateng@educore.edu', 'STU-2026-011', '2004-10-08', 'Male', 'B.Tech Mechanical Eng.', 3.28, 74, '2023-08-01', 'Inactive', '77 Kensington Rd, London', 'Grace Boateng', '+44 7700 900118' UNION ALL
  SELECT 'ananya.iyer@educore.edu', 'STU-2026-012', '2005-06-25', 'Female', 'B.Sc Machine Learning', 3.95, 98, '2024-08-05', 'Active', '9 Adyar Main Rd, Chennai', 'Krishnan Iyer', '+91 98450 11223'
) AS p ON s.email = p.email;

INSERT IGNORE INTO courses (
  code, title, department, faculty, credits, semester, enrolled, schedule, status
) VALUES
  ('CS301', 'Database Management Systems', 'Computer Science', 'Dr. Alan Grant', 4, 6, 48, 'Mon, Wed • 10:00 AM', 'Active'),
  ('DS204', 'Machine Learning Foundations', 'Data Science', 'Prof. Elena Rostova', 4, 4, 42, 'Tue, Thu • 11:30 AM', 'Active'),
  ('EE402', 'Embedded Microcontrollers', 'Electrical Engineering', 'Dr. Vikram Mehta', 3, 6, 31, 'Mon, Fri • 02:00 PM', 'Active'),
  ('CS205', 'Web Engineering & Flask', 'Computer Science', 'Prof. Marcus Reid', 3, 4, 55, 'Tue, Thu • 09:00 AM', 'Active'),
  ('BA310', 'Strategic Financial Analysis', 'Business Administration', 'Dr. Claire Bennett', 3, 5, 37, 'Wed, Fri • 01:00 PM', 'Active'),
  ('ME308', 'Robotics & Control Systems', 'Mechanical Engineering', 'Prof. Kenji Tanaka', 4, 6, 29, 'Mon, Wed • 03:30 PM', 'Active');

INSERT IGNORE INTO faculty (
  faculty_code, name, email, department, designation, phone, courses_count, status
) VALUES
  ('FAC-001', 'Dr. Alan Grant', 'alan.grant@educore.edu', 'Computer Science', 'Professor & HoD', '+1 617 555 0211', 3, 'Active'),
  ('FAC-002', 'Prof. Elena Rostova', 'elena.rostova@educore.edu', 'Data Science', 'Associate Professor', '+1 617 555 0244', 2, 'Active'),
  ('FAC-003', 'Dr. Vikram Mehta', 'vikram.mehta@educore.edu', 'Electrical Engineering', 'Professor', '+91 98220 55411', 2, 'Active'),
  ('FAC-004', 'Prof. Marcus Reid', 'marcus.reid@educore.edu', 'Computer Science', 'Senior Lecturer', '+1 415 555 0287', 3, 'Active'),
  ('FAC-005', 'Dr. Claire Bennett', 'claire.bennett@educore.edu', 'Business Administration', 'Associate Professor', '+1 312 555 0291', 2, 'On Leave'),
  ('FAC-006', 'Prof. Kenji Tanaka', 'kenji.tanaka@educore.edu', 'Mechanical Engineering', 'Professor', '+81 90 5555 0144', 2, 'Active');

INSERT INTO grades (student_id, course_code, exam, marks, max_marks)
SELECT s.id, g.course_code, g.exam, g.marks, g.max_marks
FROM (
  SELECT 'aarav.sharma@educore.edu' AS email, 'CS301' AS course_code, 'Midterm' AS exam, 91.00 AS marks, 100.00 AS max_marks UNION ALL
  SELECT 'aarav.sharma@educore.edu', 'CS205', 'Midterm', 88.00, 100.00 UNION ALL
  SELECT 'maya.patel@educore.edu', 'DS204', 'Midterm', 95.00, 100.00 UNION ALL
  SELECT 'liam.oconnor@educore.edu', 'EE402', 'Midterm', 82.00, 100.00 UNION ALL
  SELECT 'sofia.martinez@educore.edu', 'BA310', 'Midterm', 87.00, 100.00 UNION ALL
  SELECT 'noah.kim@educore.edu', 'CS205', 'Final', 84.00, 100.00 UNION ALL
  SELECT 'ananya.iyer@educore.edu', 'DS204', 'Final', 97.00, 100.00
) AS g
JOIN students s ON s.email = g.email
WHERE NOT EXISTS (SELECT 1 FROM grades LIMIT 1);

INSERT INTO notifications (title, message, tone, is_read)
SELECT * FROM (
  SELECT 'New student registered', 'Ananya Iyer completed onboarding for B.Sc Machine Learning.', 'indigo', 0 UNION ALL
  SELECT 'Attendance threshold alert', 'Daniel Boateng dropped below 75% attendance in Sem 5.', 'amber', 0 UNION ALL
  SELECT 'Midterm grades published', 'CS301 Database Management Systems marks are ready to review.', 'emerald', 1
) AS seed_notifs
WHERE NOT EXISTS (SELECT 1 FROM notifications LIMIT 1);

INSERT INTO activities (text_html, color)
SELECT * FROM (
  SELECT '<strong>Ananya Iyer</strong> enrolled in <strong>B.Sc Machine Learning</strong>', '#4f46e5' UNION ALL
  SELECT '<strong>Dr. Alan Grant</strong> updated midterm grades for <strong>CS301</strong>', '#059669' UNION ALL
  SELECT 'Daily attendance submitted for <strong>Semester 6 (CS)</strong>', '#0284c7' UNION ALL
  SELECT '<strong>Priya Nair</strong> status changed to <strong>On Leave</strong>', '#d97706'
) AS seed_activities
WHERE NOT EXISTS (SELECT 1 FROM activities LIMIT 1);
