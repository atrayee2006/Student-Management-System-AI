# Student Management System (EduCore)

A full-stack Student Management System built with **HTML5**, **CSS3**, **JavaScript**, **Python (Flask)**, and **MySQL**.

## Database Schema (`student_management`)

The core `students` table contains the exact fields:

- `id` (`INT UNSIGNED AUTO_INCREMENT PRIMARY KEY`)
- `name` (`VARCHAR(160) NOT NULL`)
- `email` (`VARCHAR(160) NOT NULL UNIQUE`)
- `phone` (`VARCHAR(32)`)
- `department` (`VARCHAR(100) NOT NULL`)
- `semester` (`TINYINT UNSIGNED NOT NULL`)
- `created_at` (`TIMESTAMP DEFAULT CURRENT_TIMESTAMP`)

Extended profile fields (`student_code`, `dob`, `gender`, `program`, `gpa`, `attendance`, `status`, `address`, guardian info, `photo`) are stored in the companion `student_profiles` table linked 1:1 to `students.id` with `ON DELETE CASCADE`.

## Setup (Local MySQL & Cloud MySQL)

1. **Create and activate a virtual environment**
   ```powershell
   python -m venv venv
   .\venv\Scripts\Activate.ps1
   ```

2. **Install dependencies**
   ```powershell
   pip install -r requirements.txt
   ```

3. **Configure environment variables**
   ```powershell
   Copy-Item .env.example .env
   ```
   Fill in `SECRET_KEY`, `DEFAULT_ADMIN_EMAIL`, `DEFAULT_ADMIN_PASSWORD`, and your MySQL settings:

   - **Local MySQL**
     ```env
     DB_HOST=localhost
     DB_PORT=3306
     DB_USER=root
     DB_PASSWORD=your_local_password
     DB_NAME=student_management
     ```
     Initialize DB & optional sample data:
     ```powershell
     python database.py --init --create-db
     # Or via mysql CLI:
     mysql -u root -p < database/schema.sql
     mysql -u root -p < database/seed.sql
     ```

   - **Cloud MySQL (AWS RDS, Aiven, Railway, Azure, Google Cloud SQL, TiDB Cloud)**
     ```env
     DB_HOST=your-cloud-host.example.com
     DB_PORT=3306
     DB_USER=your_cloud_user
     DB_PASSWORD=your_cloud_password
     DB_NAME=student_management
     DB_SSL_MODE=verify_ca
     DB_SSL_CA=C:\path\to\ca-certificate.pem
     ```
     > Remote hosts automatically enforce TLS encryption even if `DB_SSL_MODE` is left blank. Providing `DB_SSL_CA` enables strict CA certificate verification.

     Verify connection and create tables (no `CREATE DATABASE` privilege needed):
     ```powershell
     python database.py --check
     python database.py --init
     ```

4. **Start the Flask server**
   ```powershell
   python app.py
   ```
   Open `http://127.0.0.1:5000` and sign in with `DEFAULT_ADMIN_EMAIL` and `DEFAULT_ADMIN_PASSWORD` from `.env`.
## 🌐 Live Demo

🚀 **Live Website:**https://student-management-system-ai.onrender.com

Click the link above to explore the Student Management System.
