"""
EduCore Student Management System — Flask Backend Application.

Database: MySQL (`student_management`) via `database.py`.
Core `students` table columns:
    id, name, email, phone, department, semester, created_at
Extended UI attributes live in `student_profiles` (1:1 FK -> students.id).
Works identically with local MySQL and TLS-secured cloud MySQL.
"""

from __future__ import annotations

import datetime as dt
import html
import logging
import os
import re
import secrets
from functools import wraps
from typing import Any, Callable, Optional

from dotenv import load_dotenv
from flask import (
    Flask,
    jsonify,
    redirect,
    render_template,
    request,
    session,
)
from werkzeug.security import check_password_hash, generate_password_hash

import database as db

load_dotenv()

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("educore")

# ----------------------------------------------------------------------------
# Flask App Initialization & Security Configuration
# ----------------------------------------------------------------------------
app = Flask(
    __name__,
    template_folder="app/templates",
    static_folder="app/static",
    static_url_path="/static",
)

app.config["SECRET_KEY"] = os.getenv("SECRET_KEY") or secrets.token_hex(32)
app.config["SESSION_COOKIE_HTTPONLY"] = True
app.config["SESSION_COOKIE_SAMESITE"] = "Lax"
app.config["SESSION_COOKIE_SECURE"] = os.getenv("FLASK_ENV") == "production"
app.config["MAX_CONTENT_LENGTH"] = int(os.getenv("MAX_CONTENT_LENGTH", str(2 * 1024 * 1024)))
app.config["PERMANENT_SESSION_LIFETIME"] = dt.timedelta(days=7)

EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
PHONE_RE = re.compile(r"^[+]?[\d\s\-()]{7,20}$")
VALID_GENDERS = {"Male", "Female", "Other"}
VALID_STATUSES = {"Active", "On Leave", "Graduated", "Inactive"}
VALID_ATTENDANCE_STATUSES = {"Present", "Late", "Absent"}

STUDENT_SELECT_SQL = """
    SELECT
        s.id AS db_id,
        s.name,
        s.email,
        s.phone,
        s.department,
        s.semester,
        s.created_at,
        p.student_code,
        p.dob,
        p.gender,
        p.program,
        p.gpa,
        p.attendance,
        p.enrollment_date,
        p.status,
        p.address,
        p.guardian_name,
        p.guardian_phone,
        p.photo
    FROM students s
    LEFT JOIN student_profiles p ON p.student_id = s.id
"""

if not os.getenv("SECRET_KEY"):
    logger.warning(
        "SECRET_KEY is not set in environment; generated an ephemeral key for this process."
    )


# ----------------------------------------------------------------------------
# Serialization & Helper Utilities
# ----------------------------------------------------------------------------
def _iso_date(value: Any) -> str:
    if isinstance(value, (dt.date, dt.datetime)):
        return value.strftime("%Y-%m-%d")
    return str(value) if value else ""


def _split_name(full_name: str) -> tuple[str, str]:
    parts = str(full_name or "").strip().split(None, 1)
    if not parts:
        return "", ""
    return parts[0], (parts[1] if len(parts) > 1 else "")


def _serialize_student(row: dict[str, Any]) -> dict[str, Any]:
    full_name = row.get("name") or ""
    first_name, last_name = _split_name(full_name)
    student_code = row.get("student_code") or f"STU-{row['db_id']:03d}"
    return {
        "dbId": int(row["db_id"]),
        "id": student_code,
        "name": full_name,
        "firstName": first_name,
        "lastName": last_name,
        "email": row["email"],
        "phone": row.get("phone") or "",
        "dob": _iso_date(row.get("dob")),
        "gender": row.get("gender") or "Other",
        "department": row["department"],
        "program": row.get("program") or "",
        "semester": int(row.get("semester") or 1),
        "gpa": float(row.get("gpa") or 0.0),
        "attendance": int(row.get("attendance") if row.get("attendance") is not None else 100),
        "enrollmentDate": _iso_date(row.get("enrollment_date") or row.get("created_at")),
        "createdAt": _iso_date(row.get("created_at")),
        "status": row.get("status") or "Active",
        "address": row.get("address") or "",
        "guardianName": row.get("guardian_name") or "",
        "guardianPhone": row.get("guardian_phone") or "",
        "photo": row.get("photo") or "",
    }


def _find_student_row(identifier: str) -> Optional[dict[str, Any]]:
    """Resolve a student by numeric `students.id` OR `student_profiles.student_code`."""
    ident = str(identifier or "").strip()
    if not ident:
        return None
    if ident.isdigit():
        return db.query_one(
            f"{STUDENT_SELECT_SQL} WHERE s.id = %s LIMIT 1",
            (int(ident),),
        )
    return db.query_one(
        f"{STUDENT_SELECT_SQL} WHERE p.student_code = %s LIMIT 1",
        (ident,),
    )


def _resolve_student_db_id(identifier: str) -> Optional[int]:
    row = _find_student_row(identifier)
    return int(row["db_id"]) if row else None


def _serialize_course(row: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": row["id"],
        "code": row["code"],
        "title": row["title"],
        "department": row["department"],
        "faculty": row["faculty"],
        "credits": int(row.get("credits") or 3),
        "semester": int(row.get("semester") or 1),
        "enrolled": int(row.get("enrolled") or 0),
        "schedule": row.get("schedule") or "TBA",
        "status": row.get("status") or "Active",
    }


def _serialize_faculty(row: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": row["faculty_code"],
        "name": row["name"],
        "email": row["email"],
        "department": row["department"],
        "designation": row["designation"],
        "phone": row.get("phone") or "",
        "courses": int(row.get("courses_count") or 0),
        "status": row.get("status") or "Active",
    }


def _serialize_grade(row: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": row["id"],
        "studentId": row.get("student_code") or str(row["student_id"]),
        "studentDbId": int(row["student_id"]),
        "courseCode": row["course_code"],
        "exam": row["exam"],
        "marks": float(row["marks"]),
        "maxMarks": float(row["max_marks"]),
    }


def _format_relative_time(value: Any) -> str:
    if not isinstance(value, dt.datetime):
        return "Recently"
    seconds = int((dt.datetime.now() - value).total_seconds())
    if seconds < 60:
        return "Just now"
    if seconds < 3600:
        return f"{seconds // 60} min ago"
    if seconds < 86400:
        return f"{seconds // 3600} hours ago"
    return value.strftime("%b %d, %Y")


def _log_activity(safe_text_html: str, color: str = "#4f46e5") -> None:
    try:
        db.execute_query(
            "INSERT INTO activities (text_html, color) VALUES (%s, %s)",
            (safe_text_html[:490], color),
        )
    except Exception:
        logger.warning("Could not write activity log entry.")


def _generate_next_student_code() -> str:
    year = dt.date.today().year
    prefix = f"STU-{year}-"
    rows = db.query_all(
        "SELECT student_code FROM student_profiles WHERE student_code LIKE %s",
        (f"{prefix}%",),
    )
    max_num = 0
    for r in rows:
        match = re.search(r"(\d+)$", r["student_code"])
        if match:
            max_num = max(max_num, int(match.group(1)))
    return f"{prefix}{max_num + 1:03d}"


def _ensure_csrf_token() -> str:
    token = session.get("csrf_token")
    if not token:
        token = secrets.token_urlsafe(32)
        session["csrf_token"] = token
    return token


def _verify_csrf() -> bool:
    expected = session.get("csrf_token")
    provided = request.headers.get("X-CSRF-Token", "")
    return bool(expected and provided and secrets.compare_digest(expected, provided))


def _get_json_body() -> dict[str, Any]:
    data = request.get_json(silent=True)
    return data if isinstance(data, dict) else {}


def _current_user() -> Optional[dict[str, Any]]:
    return session.get("user")


def _validate_student_payload(data: dict[str, Any]) -> tuple[dict[str, Any], Optional[str]]:
    """
    Validate both simple payloads ({name, email, phone, department, semester})
    and rich UI payloads ({firstName, lastName, email, phone, department, ...}).
    """
    raw_name = str(data.get("name") or "").strip()
    if not raw_name:
        first_name = str(data.get("firstName") or "").strip()
        last_name = str(data.get("lastName") or "").strip()
        raw_name = f"{first_name} {last_name}".strip()

    email = str(data.get("email") or "").strip().lower()
    phone = str(data.get("phone") or "").strip()
    department = str(data.get("department") or "").strip()
    student_code = str(data.get("id") or data.get("studentCode") or "").strip()
    dob = str(data.get("dob") or "").strip() or None
    gender = str(data.get("gender") or "Other").strip()
    program = str(data.get("program") or "").strip()
    enrollment_date = str(data.get("enrollmentDate") or "").strip() or dt.date.today().isoformat()
    status = str(data.get("status") or "Active").strip()
    address = str(data.get("address") or "").strip()
    guardian_name = str(data.get("guardianName") or "").strip()
    guardian_phone = str(data.get("guardianPhone") or "").strip()
    photo = str(data.get("photo") or "")

    if len(raw_name) < 2 or len(raw_name) > 160:
        return {}, "Student name is required (2–160 characters)."
    if not EMAIL_RE.match(email):
        return {}, "Please provide a valid email address."
    if phone and not PHONE_RE.match(phone):
        return {}, "Please provide a valid phone number."
    if guardian_phone and not PHONE_RE.match(guardian_phone):
        return {}, "Please provide a valid guardian phone number."
    if not department or len(department) > 100:
        return {}, "Department is required (max 100 characters)."
    if gender not in VALID_GENDERS:
        gender = "Other"
    if status not in VALID_STATUSES:
        return {}, "Invalid enrollment status."

    try:
        semester = int(data.get("semester", 1))
        if not 1 <= semester <= 8:
            return {}, "Semester must be between 1 and 8."
    except (TypeError, ValueError):
        return {}, "Semester must be a valid integer between 1 and 8."

    try:
        gpa = float(data.get("gpa", 0.0) or 0.0)
        if not 0.0 <= gpa <= 4.0:
            return {}, "GPA must be between 0.00 and 4.00."
    except (TypeError, ValueError):
        return {}, "GPA must be a number between 0.00 and 4.00."

    try:
        attendance_val = data.get("attendance")
        attendance = 100 if attendance_val in (None, "") else int(round(float(attendance_val)))
        if not 0 <= attendance <= 100:
            return {}, "Attendance must be between 0 and 100%."
    except (TypeError, ValueError):
        return {}, "Attendance must be a valid percentage between 0 and 100."

    if dob:
        try:
            dt.date.fromisoformat(dob)
        except ValueError:
            return {}, "Date of birth must be in YYYY-MM-DD format."

    try:
        dt.date.fromisoformat(enrollment_date)
    except ValueError:
        return {}, "Enrollment date must be in YYYY-MM-DD format."

    if photo and not (photo.startswith("data:image/") or photo.startswith("/static/")):
        return {}, "Invalid profile photo format."
    if len(photo) > 2_800_000:
        return {}, "Profile photo exceeds maximum allowed size (2 MB)."

    return (
        {
            "name": raw_name,
            "email": email,
            "phone": phone,
            "department": department,
            "semester": semester,
            "student_code": student_code,
            "dob": dob,
            "gender": gender,
            "program": program,
            "gpa": round(gpa, 2),
            "attendance": attendance,
            "enrollment_date": enrollment_date,
            "status": status,
            "address": address,
            "guardian_name": guardian_name,
            "guardian_phone": guardian_phone,
            "photo": photo,
        },
        None,
    )


# ----------------------------------------------------------------------------
# Auth Decorators
# ----------------------------------------------------------------------------
def login_required_page(view: Callable[..., Any]) -> Callable[..., Any]:
    @wraps(view)
    def wrapped(*args: Any, **kwargs: Any) -> Any:
        if not _current_user():
            return redirect("/auth/login.html")
        return view(*args, **kwargs)

    return wrapped


def login_required_api(view: Callable[..., Any]) -> Callable[..., Any]:
    @wraps(view)
    def wrapped(*args: Any, **kwargs: Any) -> Any:
        if not _current_user():
            return jsonify({"ok": False, "error": "Authentication required. Please sign in."}), 401
        if request.method in {"POST", "PUT", "PATCH", "DELETE"} and not _verify_csrf():
            return jsonify({"ok": False, "error": "Invalid or missing CSRF token. Refresh and try again."}), 403
        return view(*args, **kwargs)

    return wrapped


def admin_required_api(view: Callable[..., Any]) -> Callable[..., Any]:
    @wraps(view)
    def wrapped(*args: Any, **kwargs: Any) -> Any:
        user = _current_user()
        if not user:
            return jsonify({"ok": False, "error": "Authentication required. Please sign in."}), 401
        if user.get("role") not in {"Admin", "Faculty"}:
            return jsonify({"ok": False, "error": "Administrator or faculty privileges required."}), 403
        if request.method in {"POST", "PUT", "PATCH", "DELETE"} and not _verify_csrf():
            return jsonify({"ok": False, "error": "Invalid or missing CSRF token. Refresh and try again."}), 403
        return view(*args, **kwargs)

    return wrapped


# ----------------------------------------------------------------------------
# Security Headers & Error Handlers
# ----------------------------------------------------------------------------
@app.before_request
def bootstrap_database_once() -> None:
    """Auto-create students & supporting tables once on first request (any WSGI runner)."""
    if request.path.startswith("/static/") or request.path == "/api/health":
        return
    if not db._schema_initialized:
        try:
            db.ensure_initialized(generate_password_hash)
        except db.DatabaseError:
            # Let the actual route handler return a clean sanitized 503 response
            pass


@app.after_request
def add_security_headers(response: Any) -> Any:
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "SAMEORIGIN"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    return response


@app.errorhandler(404)
def handle_404(_err: Any) -> Any:
    if request.path.startswith("/api/"):
        return jsonify({"ok": False, "error": "Requested resource was not found."}), 404
    return redirect("/dashboard/index.html" if _current_user() else "/auth/login.html")


@app.errorhandler(413)
def handle_413(_err: Any) -> Any:
    return jsonify({"ok": False, "error": "Uploaded payload is too large (max 2 MB)."}), 413


@app.errorhandler(db.DatabaseError)
def handle_db_error(err: db.DatabaseError) -> Any:
    logger.error("DatabaseError on %s: %s", request.path, err)
    if request.path.startswith("/api/"):
        return jsonify({"ok": False, "error": str(err)}), 503
    return "Database service is temporarily unavailable.", 503


@app.errorhandler(Exception)
def handle_unexpected_error(err: Exception) -> Any:
    logger.exception("Unhandled error on %s: %s", request.path, err)
    if request.path.startswith("/api/"):
        return jsonify({"ok": False, "error": "An unexpected server error occurred."}), 500
    return "An unexpected server error occurred.", 500


# ----------------------------------------------------------------------------
# Frontend Page Routes
# ----------------------------------------------------------------------------
@app.route("/")
def index_redirect() -> Any:
    return redirect("/dashboard/index.html" if _current_user() else "/auth/login.html")


@app.route("/login")
def login_alias() -> Any:
    return redirect("/auth/login.html")


@app.route("/register")
def register_alias() -> Any:
    return redirect("/auth/register.html")


@app.route("/dashboard")
def dashboard_alias() -> Any:
    return redirect("/dashboard/index.html")


@app.route("/students")
def students_alias() -> Any:
    return redirect("/students/list.html")


@app.route("/auth/login.html")
def login_page() -> Any:
    _ensure_csrf_token()
    return render_template("auth/login.html")


@app.route("/auth/register.html")
def register_page() -> Any:
    _ensure_csrf_token()
    return render_template("auth/register.html")


@app.route("/dashboard/index.html")
@login_required_page
def dashboard_page() -> Any:
    return render_template("dashboard/index.html")


@app.route("/students/list.html")
@login_required_page
def students_list_page() -> Any:
    return render_template("students/list.html")


@app.route("/students/form.html")
@login_required_page
def students_form_page() -> Any:
    return render_template("students/form.html")


@app.route("/students/detail.html")
@login_required_page
def students_detail_page() -> Any:
    return render_template("students/detail.html")


@app.route("/courses/list.html")
@login_required_page
def courses_list_page() -> Any:
    return render_template("courses/list.html")


@app.route("/faculty/list.html")
@login_required_page
def faculty_list_page() -> Any:
    return render_template("faculty/list.html")


@app.route("/attendance/mark.html")
@login_required_page
def attendance_mark_page() -> Any:
    return render_template("attendance/mark.html")


@app.route("/grades/manage.html")
@login_required_page
def grades_manage_page() -> Any:
    return render_template("grades/manage.html")


# ----------------------------------------------------------------------------
# Health Check
# ----------------------------------------------------------------------------
@app.route("/api/health", methods=["GET"])
def api_health() -> Any:
    db_ok = db.check_connection()
    return jsonify({"ok": True, "databaseConnected": db_ok}), 200 if db_ok else 503


# ----------------------------------------------------------------------------
# Authentication APIs
# ----------------------------------------------------------------------------
@app.route("/api/auth/csrf", methods=["GET"])
def api_csrf_token() -> Any:
    return jsonify({"ok": True, "csrfToken": _ensure_csrf_token()})


@app.route("/api/auth/me", methods=["GET"])
def api_me() -> Any:
    user = _current_user()
    if not user:
        return jsonify({"ok": False, "user": None, "csrfToken": _ensure_csrf_token()}), 401
    return jsonify({"ok": True, "user": user, "csrfToken": _ensure_csrf_token()})


@app.route("/api/auth/next-student-id", methods=["GET"])
def api_next_student_id() -> Any:
    return jsonify({"ok": True, "studentId": _generate_next_student_code()})


@app.route("/api/auth/login", methods=["POST"])
def api_login() -> Any:
    data = _get_json_body()
    email = str(data.get("email") or "").strip().lower()
    password = str(data.get("password") or "")
    remember = bool(data.get("remember"))

    if not EMAIL_RE.match(email):
        return jsonify({"ok": False, "error": "Please enter a valid email address."}), 400
    if len(password) < 6:
        return jsonify({"ok": False, "error": "Password must be at least 6 characters."}), 400

    user = db.query_one(
        """
        SELECT id, full_name, email, password_hash, role, title, student_id
        FROM users
        WHERE email = %s
        LIMIT 1
        """,
        (email,),
    )
    if not user or not check_password_hash(user["password_hash"], password):
        return jsonify({"ok": False, "error": "Invalid email or password."}), 401

    session.clear()
    session.permanent = remember
    user_payload = {
        "id": user["id"],
        "name": user["full_name"],
        "email": user["email"],
        "role": user["role"],
        "title": user.get("title") or user["role"],
        "studentId": user.get("student_id"),
    }
    session["user"] = user_payload
    csrf_token = _ensure_csrf_token()
    return jsonify({"ok": True, "user": user_payload, "csrfToken": csrf_token})


@app.route("/api/auth/logout", methods=["POST"])
def api_logout() -> Any:
    session.clear()
    return jsonify({"ok": True, "message": "Signed out successfully."})


@app.route("/api/auth/register", methods=["POST"])
def api_register() -> Any:
    data = _get_json_body()
    full_name = str(data.get("fullName") or data.get("name") or "").strip()
    email = str(data.get("email") or "").strip().lower()
    password = str(data.get("password") or "")
    phone = str(data.get("phone") or "").strip()
    department = str(data.get("department") or "").strip()
    gender = str(data.get("gender") or "Other").strip()
    dob = str(data.get("dob") or "").strip() or None

    if len(full_name) < 2 or len(full_name) > 160:
        return jsonify({"ok": False, "error": "Please enter your full name (2–160 characters)."}), 400
    if not EMAIL_RE.match(email):
        return jsonify({"ok": False, "error": "Please enter a valid university email address."}), 400
    if phone and not PHONE_RE.match(phone):
        return jsonify({"ok": False, "error": "Please enter a valid phone number."}), 400
    if not department:
        return jsonify({"ok": False, "error": "Please select a department."}), 400
    if len(password) < 8:
        return jsonify({"ok": False, "error": "Password must be at least 8 characters long."}), 400
    if gender not in VALID_GENDERS:
        gender = "Other"

    try:
        semester = int(data.get("semester", 1))
        if not 1 <= semester <= 8:
            return jsonify({"ok": False, "error": "Semester must be between 1 and 8."}), 400
    except (TypeError, ValueError):
        return jsonify({"ok": False, "error": "Invalid semester value."}), 400

    if dob:
        try:
            dt.date.fromisoformat(dob)
        except ValueError:
            return jsonify({"ok": False, "error": "Date of birth must be YYYY-MM-DD."}), 400

    if db.query_one("SELECT id FROM users WHERE email = %s LIMIT 1", (email,)) or db.query_one(
        "SELECT id FROM students WHERE email = %s LIMIT 1", (email,)
    ):
        return jsonify({"ok": False, "error": "An account with this email address already exists."}), 409

    student_code = str(data.get("id") or "").strip() or _generate_next_student_code()
    program = str(data.get("program") or f"B.Tech {department}").strip()
    password_hash = generate_password_hash(password)
    today = dt.date.today().isoformat()

    try:
        with db.get_db_connection() as conn:
            cursor = conn.cursor()
            try:
                cursor.execute(
                    """
                    INSERT INTO students (name, email, phone, department, semester)
                    VALUES (%s, %s, %s, %s, %s)
                    """,
                    (full_name, email, phone, department, semester),
                )
                student_db_id = cursor.lastrowid

                cursor.execute(
                    """
                    INSERT INTO student_profiles (
                        student_id, student_code, dob, gender, program,
                        gpa, attendance, enrollment_date, status
                    ) VALUES (%s, %s, %s, %s, %s, 0.00, 100, %s, 'Active')
                    """,
                    (student_db_id, student_code, dob, gender, program, today),
                )
                cursor.execute(
                    """
                    INSERT INTO users (full_name, email, password_hash, role, title, student_id)
                    VALUES (%s, %s, %s, 'Student', %s, %s)
                    """,
                    (full_name, email, password_hash, department, student_db_id),
                )
                cursor.execute(
                    """
                    INSERT INTO notifications (title, message, tone, is_read)
                    VALUES (%s, %s, 'indigo', 0)
                    """,
                    ("New student registration", f"{full_name} registered for {department}."),
                )
                cursor.execute(
                    "INSERT INTO activities (text_html, color) VALUES (%s, '#4f46e5')",
                    (f"<strong>{html.escape(full_name)}</strong> registered via portal",),
                )
                conn.commit()
            except Exception as exc:
                conn.rollback()
                if getattr(exc, "errno", None) == 1062:
                    raise ValueError("A student with that email or ID already exists.") from exc
                raise
            finally:
                cursor.close()
    except ValueError as exc:
        return jsonify({"ok": False, "error": str(exc)}), 409

    created = _find_student_row(str(student_db_id))
    return jsonify({"ok": True, "student": _serialize_student(created) if created else {"id": student_code}}), 201


# ----------------------------------------------------------------------------
# Student CRUD & Search APIs (uses core `students` table + `student_profiles`)
# ----------------------------------------------------------------------------
@app.route("/api/students", methods=["GET"])
@login_required_api
def api_list_students() -> Any:
    q = str(request.args.get("q") or "").strip()
    department = str(request.args.get("department") or "").strip()
    semester = str(request.args.get("semester") or "").strip()
    status = str(request.args.get("status") or "").strip()

    conditions: list[str] = []
    params: list[Any] = []

    if q:
        like = f"%{q}%"
        conditions.append(
            "(s.name LIKE %s OR s.email LIKE %s OR s.phone LIKE %s "
            "OR s.department LIKE %s OR p.student_code LIKE %s OR p.program LIKE %s)"
        )
        params.extend([like, like, like, like, like, like])
    if department:
        conditions.append("s.department = %s")
        params.append(department)
    if semester:
        try:
            conditions.append("s.semester = %s")
            params.append(int(semester))
        except ValueError:
            return jsonify({"ok": False, "error": "Semester filter must be a number."}), 400
    if status:
        conditions.append("COALESCE(p.status, 'Active') = %s")
        params.append(status)

    where_sql = f"WHERE {' AND '.join(conditions)}" if conditions else ""
    rows = db.query_all(f"{STUDENT_SELECT_SQL} {where_sql} ORDER BY s.id DESC", params)
    return jsonify({"ok": True, "students": [_serialize_student(r) for r in rows]})


@app.route("/api/students/search", methods=["GET"])
@login_required_api
def api_search_students() -> Any:
    return api_list_students()


@app.route("/api/students/<identifier>", methods=["GET"])
@login_required_api
def api_get_student(identifier: str) -> Any:
    row = _find_student_row(identifier)
    if not row:
        return jsonify({"ok": False, "error": "Student record not found."}), 404
    return jsonify({"ok": True, "student": _serialize_student(row)})


@app.route("/api/students", methods=["POST"])
@admin_required_api
def api_create_student() -> Any:
    data = _get_json_body()
    cleaned, error = _validate_student_payload(data)
    if error:
        return jsonify({"ok": False, "error": error}), 400

    student_code = cleaned["student_code"] or _generate_next_student_code()

    try:
        with db.get_db_connection() as conn:
            cursor = conn.cursor()
            try:
                cursor.execute(
                    """
                    INSERT INTO students (name, email, phone, department, semester)
                    VALUES (%s, %s, %s, %s, %s)
                    """,
                    (
                        cleaned["name"],
                        cleaned["email"],
                        cleaned["phone"],
                        cleaned["department"],
                        cleaned["semester"],
                    ),
                )
                student_db_id = cursor.lastrowid
                cursor.execute(
                    """
                    INSERT INTO student_profiles (
                        student_id, student_code, dob, gender, program, gpa,
                        attendance, enrollment_date, status, address,
                        guardian_name, guardian_phone, photo
                    ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                    """,
                    (
                        student_db_id,
                        student_code,
                        cleaned["dob"],
                        cleaned["gender"],
                        cleaned["program"],
                        cleaned["gpa"],
                        cleaned["attendance"],
                        cleaned["enrollment_date"],
                        cleaned["status"],
                        cleaned["address"],
                        cleaned["guardian_name"],
                        cleaned["guardian_phone"],
                        cleaned["photo"],
                    ),
                )
                conn.commit()
            except Exception as exc:
                conn.rollback()
                if getattr(exc, "errno", None) == 1062:
                    raise ValueError("A student with this email or student ID already exists.") from exc
                raise
            finally:
                cursor.close()
    except ValueError as exc:
        return jsonify({"ok": False, "error": str(exc)}), 409

    _log_activity(
        f"Added student <strong>{html.escape(cleaned['name'])}</strong> ({html.escape(student_code)})",
        "#059669",
    )
    created = _find_student_row(str(student_db_id))
    return jsonify({"ok": True, "student": _serialize_student(created)}), 201


@app.route("/api/students/<identifier>", methods=["PUT", "PATCH"])
@admin_required_api
def api_update_student(identifier: str) -> Any:
    existing = _find_student_row(identifier)
    if not existing:
        return jsonify({"ok": False, "error": "Student record not found."}), 404

    incoming = _get_json_body()
    # Merge existing fields so partial PATCH updates and minimal PUT payloads both work cleanly
    existing_serialized = _serialize_student(existing)
    data = {
        "name": incoming.get("name") if "name" in incoming else (
            f"{incoming.get('firstName', '')} {incoming.get('lastName', '')}".strip()
            if ("firstName" in incoming or "lastName" in incoming)
            else existing_serialized["name"]
        ),
        "email": incoming.get("email", existing_serialized["email"]),
        "phone": incoming.get("phone", existing_serialized["phone"]),
        "department": incoming.get("department", existing_serialized["department"]),
        "semester": incoming.get("semester", existing_serialized["semester"]),
        "id": incoming.get("id", existing_serialized["id"]),
        "dob": incoming.get("dob", existing_serialized["dob"]),
        "gender": incoming.get("gender", existing_serialized["gender"]),
        "program": incoming.get("program", existing_serialized["program"]),
        "gpa": incoming.get("gpa", existing_serialized["gpa"]),
        "attendance": incoming.get("attendance", existing_serialized["attendance"]),
        "enrollmentDate": incoming.get("enrollmentDate", existing_serialized["enrollmentDate"]),
        "status": incoming.get("status", existing_serialized["status"]),
        "address": incoming.get("address", existing_serialized["address"]),
        "guardianName": incoming.get("guardianName", existing_serialized["guardianName"]),
        "guardianPhone": incoming.get("guardianPhone", existing_serialized["guardianPhone"]),
        "photo": incoming.get("photo", existing_serialized["photo"]),
    }
    cleaned, error = _validate_student_payload(data)
    if error:
        return jsonify({"ok": False, "error": error}), 400

    db_id = int(existing["db_id"])
    student_code = existing.get("student_code") or cleaned["student_code"] or f"STU-{db_id:03d}"

    try:
        db.execute_transaction(
            [
                (
                    """
                    UPDATE students
                    SET name = %s, email = %s, phone = %s, department = %s, semester = %s
                    WHERE id = %s
                    """,
                    (
                        cleaned["name"],
                        cleaned["email"],
                        cleaned["phone"],
                        cleaned["department"],
                        cleaned["semester"],
                        db_id,
                    ),
                ),
                (
                    """
                    INSERT INTO student_profiles (
                        student_id, student_code, dob, gender, program, gpa,
                        attendance, enrollment_date, status, address,
                        guardian_name, guardian_phone, photo
                    ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                    ON DUPLICATE KEY UPDATE
                        dob = VALUES(dob),
                        gender = VALUES(gender),
                        program = VALUES(program),
                        gpa = VALUES(gpa),
                        attendance = VALUES(attendance),
                        enrollment_date = VALUES(enrollment_date),
                        status = VALUES(status),
                        address = VALUES(address),
                        guardian_name = VALUES(guardian_name),
                        guardian_phone = VALUES(guardian_phone),
                        photo = VALUES(photo)
                    """,
                    (
                        db_id,
                        student_code,
                        cleaned["dob"],
                        cleaned["gender"],
                        cleaned["program"],
                        cleaned["gpa"],
                        cleaned["attendance"],
                        cleaned["enrollment_date"],
                        cleaned["status"],
                        cleaned["address"],
                        cleaned["guardian_name"],
                        cleaned["guardian_phone"],
                        cleaned["photo"],
                    ),
                ),
            ]
        )
    except ValueError as exc:
        return jsonify({"ok": False, "error": str(exc)}), 409

    _log_activity(f"Updated details for <strong>{html.escape(cleaned['name'])}</strong>", "#0284c7")
    updated = _find_student_row(str(db_id))
    return jsonify({"ok": True, "student": _serialize_student(updated)})


@app.route("/api/students/<identifier>", methods=["DELETE"])
@admin_required_api
def api_delete_student(identifier: str) -> Any:
    target = _find_student_row(identifier)
    if not target:
        return jsonify({"ok": False, "error": "Student record not found."}), 404

    db.execute_query("DELETE FROM students WHERE id = %s", (int(target["db_id"]),))
    code = target.get("student_code") or str(target["db_id"])
    _log_activity(
        f"Removed student <strong>{html.escape(target['name'])}</strong> ({html.escape(code)})",
        "#dc2626",
    )
    return jsonify({"ok": True, "message": "Student deleted successfully."})


@app.route("/api/students/bulk-delete", methods=["POST"])
@admin_required_api
def api_bulk_delete_students() -> Any:
    data = _get_json_body()
    ids = data.get("ids")
    if not isinstance(ids, list) or not ids:
        return jsonify({"ok": False, "error": "Provide a non-empty list of student IDs."}), 400

    db_ids: list[int] = []
    for raw in ids:
        resolved = _resolve_student_db_id(str(raw))
        if resolved is not None:
            db_ids.append(resolved)

    if not db_ids:
        return jsonify({"ok": False, "error": "No matching student records found."}), 404

    placeholders = ", ".join(["%s"] * len(db_ids))
    count, _ = db.execute_query(f"DELETE FROM students WHERE id IN ({placeholders})", db_ids)
    _log_activity(f"Deleted <strong>{count}</strong> student record(s)", "#dc2626")
    return jsonify({"ok": True, "count": count})


# ----------------------------------------------------------------------------
# Dashboard & Notifications APIs
# ----------------------------------------------------------------------------
@app.route("/api/dashboard", methods=["GET"])
@login_required_api
def api_dashboard() -> Any:
    students = db.query_all(f"{STUDENT_SELECT_SQL} ORDER BY s.id DESC")
    courses = db.query_all("SELECT * FROM courses ORDER BY id DESC")
    faculty = db.query_all("SELECT * FROM faculty ORDER BY id DESC")
    notifications = db.query_all("SELECT * FROM notifications ORDER BY id DESC LIMIT 15")
    activities = db.query_all("SELECT * FROM activities ORDER BY id DESC LIMIT 10")

    return jsonify(
        {
            "ok": True,
            "students": [_serialize_student(s) for s in students],
            "courses": [_serialize_course(c) for c in courses],
            "faculty": [_serialize_faculty(f) for f in faculty],
            "notifications": [
                {
                    "id": n["id"],
                    "title": n["title"],
                    "message": n["message"],
                    "time": _format_relative_time(n.get("created_at")),
                    "unread": not bool(n.get("is_read")),
                    "tone": n.get("tone") or "indigo",
                }
                for n in notifications
            ],
            "activities": [
                {
                    "text": a["text_html"],
                    "time": _format_relative_time(a.get("created_at")),
                    "color": a.get("color") or "#4f46e5",
                }
                for a in activities
            ],
        }
    )


@app.route("/api/notifications/mark-read", methods=["POST"])
@login_required_api
def api_mark_notifications_read() -> Any:
    db.execute_query("UPDATE notifications SET is_read = 1 WHERE is_read = 0")
    return jsonify({"ok": True})


# ----------------------------------------------------------------------------
# Courses APIs
# ----------------------------------------------------------------------------
@app.route("/api/courses", methods=["GET"])
@login_required_api
def api_list_courses() -> Any:
    rows = db.query_all("SELECT * FROM courses ORDER BY id DESC")
    return jsonify({"ok": True, "courses": [_serialize_course(r) for r in rows]})


@app.route("/api/courses", methods=["POST"])
@admin_required_api
def api_save_course() -> Any:
    data = _get_json_body()
    course_id = data.get("id")
    code = str(data.get("code") or "").strip().upper()
    title = str(data.get("title") or "").strip()
    department = str(data.get("department") or "").strip()
    faculty_name = str(data.get("faculty") or "").strip()
    schedule = str(data.get("schedule") or "TBA").strip()
    status = str(data.get("status") or "Active").strip()

    if not code or not title or not department or not faculty_name:
        return jsonify({"ok": False, "error": "Code, title, department, and faculty are required."}), 400

    try:
        credits = int(data.get("credits", 3))
        semester = int(data.get("semester", 1))
        enrolled = int(data.get("enrolled", 0))
    except (TypeError, ValueError):
        return jsonify({"ok": False, "error": "Credits, semester, and enrolled count must be integers."}), 400

    if status not in {"Active", "Inactive"}:
        status = "Active"

    try:
        if course_id:
            db.execute_query(
                """
                UPDATE courses
                SET code=%s, title=%s, department=%s, faculty=%s, credits=%s,
                    semester=%s, schedule=%s, status=%s
                WHERE id=%s
                """,
                (code, title, department, faculty_name, credits, semester, schedule, status, int(course_id)),
            )
        else:
            db.execute_query(
                """
                INSERT INTO courses (code, title, department, faculty, credits, semester, enrolled, schedule, status)
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                (code, title, department, faculty_name, credits, semester, enrolled, schedule, status),
            )
    except ValueError as exc:
        return jsonify({"ok": False, "error": str(exc)}), 409

    _log_activity(f"Saved course <strong>{html.escape(code)}</strong> — {html.escape(title)}", "#0284c7")
    return jsonify({"ok": True})


@app.route("/api/courses/<int:course_id>", methods=["DELETE"])
@admin_required_api
def api_delete_course(course_id: int) -> Any:
    db.execute_query("DELETE FROM courses WHERE id = %s", (course_id,))
    return jsonify({"ok": True})


# ----------------------------------------------------------------------------
# Faculty APIs
# ----------------------------------------------------------------------------
@app.route("/api/faculty", methods=["GET"])
@login_required_api
def api_list_faculty() -> Any:
    rows = db.query_all("SELECT * FROM faculty ORDER BY id DESC")
    return jsonify({"ok": True, "faculty": [_serialize_faculty(r) for r in rows]})


@app.route("/api/faculty", methods=["POST"])
@admin_required_api
def api_save_faculty() -> Any:
    data = _get_json_body()
    fac_code = str(data.get("id") or "").strip()
    name = str(data.get("name") or "").strip()
    email = str(data.get("email") or "").strip().lower()
    department = str(data.get("department") or "").strip()
    designation = str(data.get("designation") or "").strip()
    phone = str(data.get("phone") or "").strip()
    status = str(data.get("status") or "Active").strip()

    if not name or not EMAIL_RE.match(email) or not department or not designation:
        return jsonify({"ok": False, "error": "Name, valid email, department, and designation are required."}), 400
    if status not in {"Active", "On Leave", "Inactive"}:
        status = "Active"

    try:
        if fac_code and db.query_one("SELECT id FROM faculty WHERE faculty_code = %s", (fac_code,)):
            db.execute_query(
                """
                UPDATE faculty
                SET name=%s, email=%s, department=%s, designation=%s, phone=%s, status=%s
                WHERE faculty_code=%s
                """,
                (name, email, department, designation, phone, status, fac_code),
            )
        else:
            new_code = fac_code or f"FAC-{secrets.randbelow(9000) + 1000}"
            db.execute_query(
                """
                INSERT INTO faculty (faculty_code, name, email, department, designation, phone, courses_count, status)
                VALUES (%s, %s, %s, %s, %s, %s, 0, %s)
                """,
                (new_code, name, email, department, designation, phone, status),
            )
    except ValueError as exc:
        return jsonify({"ok": False, "error": str(exc)}), 409

    _log_activity(f"Saved faculty profile for <strong>{html.escape(name)}</strong>", "#4f46e5")
    return jsonify({"ok": True})


@app.route("/api/faculty/<faculty_code>", methods=["DELETE"])
@admin_required_api
def api_delete_faculty(faculty_code: str) -> Any:
    db.execute_query("DELETE FROM faculty WHERE faculty_code = %s", (faculty_code.strip(),))
    return jsonify({"ok": True})


# ----------------------------------------------------------------------------
# Attendance APIs
# ----------------------------------------------------------------------------
@app.route("/api/attendance", methods=["GET"])
@login_required_api
def api_get_attendance() -> Any:
    date_str = str(request.args.get("date") or "").strip()
    course_code = str(request.args.get("courseCode") or "").strip()
    if not date_str or not course_code:
        return jsonify({"ok": False, "error": "Both date and courseCode are required."}), 400

    rows = db.query_all(
        """
        SELECT a.student_id, p.student_code, a.status
        FROM attendance_logs a
        LEFT JOIN student_profiles p ON p.student_id = a.student_id
        WHERE a.attendance_date = %s AND a.course_code = %s
        """,
        (date_str, course_code),
    )
    return jsonify(
        {
            "ok": True,
            "records": {(r.get("student_code") or str(r["student_id"])): r["status"] for r in rows},
        }
    )


@app.route("/api/attendance", methods=["POST"])
@admin_required_api
def api_save_attendance() -> Any:
    data = _get_json_body()
    date_str = str(data.get("date") or "").strip()
    course_code = str(data.get("courseCode") or "").strip()
    records = data.get("records")

    if not date_str or not course_code or not isinstance(records, dict):
        return jsonify({"ok": False, "error": "date, courseCode, and records map are required."}), 400

    try:
        dt.date.fromisoformat(date_str)
    except ValueError:
        return jsonify({"ok": False, "error": "date must be in YYYY-MM-DD format."}), 400

    statements: list[tuple[str, tuple[Any, ...]]] = []
    for identifier, status in records.items():
        if status not in VALID_ATTENDANCE_STATUSES:
            continue
        db_id = _resolve_student_db_id(str(identifier))
        if db_id is None:
            continue
        statements.append(
            (
                """
                INSERT INTO attendance_logs (student_id, course_code, attendance_date, status)
                VALUES (%s, %s, %s, %s)
                ON DUPLICATE KEY UPDATE status = VALUES(status)
                """,
                (db_id, course_code, date_str, status),
            )
        )

    if statements:
        db.execute_transaction(statements)
    _log_activity(
        f"Submitted attendance for <strong>{html.escape(course_code)}</strong> ({html.escape(date_str)})",
        "#059669",
    )
    return jsonify({"ok": True, "saved": len(statements)})


# ----------------------------------------------------------------------------
# Grades APIs
# ----------------------------------------------------------------------------
@app.route("/api/grades", methods=["GET"])
@login_required_api
def api_list_grades() -> Any:
    identifier = str(request.args.get("studentId") or "").strip()
    if identifier:
        db_id = _resolve_student_db_id(identifier)
        if db_id is None:
            return jsonify({"ok": True, "grades": []})
        rows = db.query_all(
            """
            SELECT g.*, p.student_code
            FROM grades g
            LEFT JOIN student_profiles p ON p.student_id = g.student_id
            WHERE g.student_id = %s
            ORDER BY g.id DESC
            """,
            (db_id,),
        )
    else:
        rows = db.query_all(
            """
            SELECT g.*, p.student_code
            FROM grades g
            LEFT JOIN student_profiles p ON p.student_id = g.student_id
            ORDER BY g.id DESC
            """
        )
    return jsonify({"ok": True, "grades": [_serialize_grade(r) for r in rows]})


@app.route("/api/grades", methods=["POST"])
@admin_required_api
def api_create_grade() -> Any:
    data = _get_json_body()
    student_ident = str(data.get("studentId") or "").strip()
    course_code = str(data.get("courseCode") or "").strip().upper()
    exam = str(data.get("exam") or "").strip()

    if not student_ident or not course_code or not exam:
        return jsonify({"ok": False, "error": "Student, course, and exam type are required."}), 400

    db_id = _resolve_student_db_id(student_ident)
    if db_id is None:
        return jsonify({"ok": False, "error": "Selected student does not exist."}), 404

    try:
        marks = float(data.get("marks"))
        max_marks = float(data.get("maxMarks", 100))
    except (TypeError, ValueError):
        return jsonify({"ok": False, "error": "Marks must be valid numbers."}), 400

    if max_marks <= 0 or marks < 0 or marks > max_marks:
        return jsonify({"ok": False, "error": f"Marks must be between 0 and {max_marks}."}), 400

    _, new_id = db.execute_query(
        """
        INSERT INTO grades (student_id, course_code, exam, marks, max_marks)
        VALUES (%s, %s, %s, %s, %s)
        """,
        (db_id, course_code, exam, round(marks, 2), round(max_marks, 2)),
    )
    _log_activity(
        f"Recorded marks for <strong>{html.escape(student_ident)}</strong> in <strong>{html.escape(course_code)}</strong>",
        "#059669",
    )
    return jsonify({"ok": True, "id": new_id}), 201


@app.route("/api/grades/<int:grade_id>", methods=["DELETE"])
@admin_required_api
def api_delete_grade(grade_id: int) -> Any:
    db.execute_query("DELETE FROM grades WHERE id = %s", (grade_id,))
    return jsonify({"ok": True})


# ----------------------------------------------------------------------------
# Entry Point
# ----------------------------------------------------------------------------
if __name__ == "__main__":
    try:
        db.ensure_initialized(generate_password_hash)
    except Exception as exc:
        logger.warning(
            "Startup DB init skipped (%s). Verify .env credentials and SSL settings.",
            exc,
        )

    debug_mode = os.getenv("FLASK_DEBUG", "false").lower() in {"1", "true", "yes"}
    port = int(os.getenv("PORT", "5000"))
    app.run(host="127.0.0.1", port=port, debug=debug_mode)
