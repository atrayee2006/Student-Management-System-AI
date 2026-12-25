"""
MySQL Database Connection & Auto-Initialization for EduCore Student Management System.

Supports:
- Local MySQL 8.0+ (localhost / 127.0.0.1)
- Aiven MySQL & other managed cloud MySQL services (AWS RDS, Railway, Azure,
  Google Cloud SQL, TiDB Cloud) with enforced TLS/SSL & CA cert verification.

Environment variables (loaded from project-root .env — never hardcoded):
    DB_HOST                 MySQL hostname (default: localhost)
    DB_PORT                 MySQL port (default: 3306)
    DB_USER                 MySQL username (required)
    DB_PASSWORD             MySQL password (required)
    DB_NAME                 Database name (default: student_management)
    DB_SSL_MODE             disabled | preferred | required | verify_ca | verify_identity
    DB_SSL_CA               Path to CA .pem file OR inline PEM cert string (Aiven/cloud)
    DB_SSL_CA_CONTENT       Optional inline PEM cert string (alternative to DB_SSL_CA)
    DB_SSL_VERIFY_CERT      true | false
    DB_SSL_VERIFY_IDENTITY  true | false
    DB_CONNECT_TIMEOUT      Seconds before timeout (default: 10)
    DB_POOL_SIZE            Connection pool size (default: 5)
    DB_AUTO_CREATE_DB       Auto-create DB_NAME if missing (default: true on local, false on cloud)
    DATABASE_URL / DB_URI   Optional MySQL URI fallback (e.g. Aiven Service URI)

CLI helpers:
    python database.py --check
    python database.py --init
    python database.py --init --create-db
"""

from __future__ import annotations

import argparse
import atexit
import logging
import os
import tempfile
import threading
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Generator, Iterable, Optional
from urllib.parse import parse_qs, unquote, urlparse

from dotenv import load_dotenv

# Always load .env from the project root regardless of current working directory
_PROJECT_ROOT = Path(__file__).resolve().parent
load_dotenv(_PROJECT_ROOT / ".env")

logger = logging.getLogger(__name__)

try:
    import mysql.connector
    from mysql.connector import Error as MySQLError
    from mysql.connector import pooling
except ImportError as exc:  # pragma: no cover
    mysql = None
    MySQLError = Exception  # type: ignore[assignment,misc]
    pooling = None
    _IMPORT_ERROR = exc
else:
    _IMPORT_ERROR = None


class DatabaseError(RuntimeError):
    """Sanitized database exception safe to surface without leaking secrets."""


_pool: Optional[Any] = None
_pool_lock = threading.Lock()
_init_lock = threading.Lock()
_schema_initialized = False
_temp_ca_files: list[str] = []
_LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1"}


def _cleanup_temp_ca_files() -> None:
    for path in _temp_ca_files:
        try:
            if os.path.exists(path):
                os.unlink(path)
        except OSError:
            pass


atexit.register(_cleanup_temp_ca_files)


def _parse_bool(value: Optional[str], default: bool = False) -> bool:
    if value is None or value.strip() == "":
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


def _is_local_host(host: str) -> bool:
    return host.strip().lower() in _LOCAL_HOSTS


def _is_aiven_host(host: str) -> bool:
    h = host.strip().lower()
    return "aivencloud.com" in h or "aiven.io" in h


def _parse_uri_fallback() -> dict[str, str]:
    """
    Parse optional DATABASE_URL or DB_URI (e.g. Aiven Service URI:
    mysql://user:pass@host.aivencloud.com:12345/defaultdb?ssl-mode=REQUIRED).
    Values are never logged.
    """
    uri = (os.getenv("DATABASE_URL") or os.getenv("DB_URI") or "").strip()
    if not uri:
        return {}
    parsed = urlparse(uri)
    if parsed.scheme not in {"mysql", "mysql+pymysql", "mysql+mysqlconnector"}:
        return {}

    qs = parse_qs(parsed.query)
    ssl_mode = ""
    for key in ("ssl-mode", "ssl_mode", "sslmode"):
        if key in qs and qs[key]:
            ssl_mode = qs[key][0]
            break

    result: dict[str, str] = {}
    if parsed.hostname:
        result["host"] = parsed.hostname
    if parsed.port:
        result["port"] = str(parsed.port)
    if parsed.username:
        result["user"] = unquote(parsed.username)
    if parsed.password is not None:
        result["password"] = unquote(parsed.password)
    if parsed.path and parsed.path.strip("/"):
        result["database"] = parsed.path.strip("/")
    if ssl_mode:
        result["ssl_mode"] = ssl_mode
    return result


def _resolve_ca_path(raw_ca: str) -> Optional[str]:
    """
    Accept either a filesystem path to a CA .pem file OR inline PEM content
    (useful for cloud platforms and Aiven CA certificates stored in env vars).
    """
    value = (raw_ca or "").strip()
    if not value:
        return None

    # Inline PEM certificate content
    if "-----BEGIN" in value:
        pem = value.replace("\\n", "\n")
        tmp = tempfile.NamedTemporaryFile(
            mode="w", suffix=".pem", prefix="educore_ca_", delete=False, encoding="utf-8"
        )
        try:
            tmp.write(pem)
            if not pem.endswith("\n"):
                tmp.write("\n")
        finally:
            tmp.close()
        _temp_ca_files.append(tmp.name)
        return tmp.name

    # Resolve relative paths against project root
    candidate = Path(value)
    if not candidate.is_absolute():
        rel_candidate = _PROJECT_ROOT / candidate
        if rel_candidate.is_file():
            return str(rel_candidate)
    if candidate.is_file():
        return str(candidate)

    raise DatabaseError("DB_SSL_CA file path does not exist or is not readable.")


def _build_ssl_config(host: str, uri_ssl_mode: str = "") -> dict[str, Any]:
    """
    Build SSL/TLS options compatible with both local MySQL and Aiven/cloud MySQL:
    - Local hosts default to 'preferred' (works with or without local SSL certs).
    - Aiven & remote cloud hosts default to 'required' TLS encryption.
    - When DB_SSL_CA (file path or inline PEM) or DB_SSL_CA_CONTENT is provided,
      certificate verification is enabled automatically.
    """
    is_local = _is_local_host(host)
    is_aiven = _is_aiven_host(host)

    ssl_mode = (os.getenv("DB_SSL_MODE") or uri_ssl_mode or "").strip().lower()
    raw_ca = os.getenv("DB_SSL_CA") or os.getenv("DB_SSL_CA_CONTENT") or ""
    ca_path = _resolve_ca_path(raw_ca)

    if not ssl_mode:
        if ca_path:
            ssl_mode = "verify_ca"
        elif is_aiven or not is_local:
            ssl_mode = "required"
        else:
            ssl_mode = "preferred"

    if ssl_mode == "disabled":
        return {"ssl_disabled": True}

    ssl_opts: dict[str, Any] = {"ssl_disabled": False}

    if ca_path:
        ssl_opts["ssl_ca"] = ca_path
        ssl_opts["ssl_verify_cert"] = _parse_bool(os.getenv("DB_SSL_VERIFY_CERT"), default=True)
        ssl_opts["ssl_verify_identity"] = _parse_bool(
            os.getenv("DB_SSL_VERIFY_IDENTITY"),
            default=(ssl_mode == "verify_identity"),
        )
    else:
        # TLS encryption without a pinned CA bundle (set DB_SSL_CA for strict Aiven CA pinning)
        ssl_opts["ssl_verify_cert"] = _parse_bool(
            os.getenv("DB_SSL_VERIFY_CERT"),
            default=(ssl_mode in {"verify_ca", "verify_identity"}),
        )
        if ssl_mode == "verify_identity":
            ssl_opts["ssl_verify_identity"] = True

    return ssl_opts


def _get_db_config(include_database: bool = True) -> dict[str, Any]:
    """Read MySQL connection configuration exclusively from environment variables."""
    uri_cfg = _parse_uri_fallback()

    host = (os.getenv("DB_HOST") or uri_cfg.get("host") or "localhost").strip()
    port_raw = (os.getenv("DB_PORT") or uri_cfg.get("port") or "3306").strip()
    database = (os.getenv("DB_NAME") or uri_cfg.get("database") or "student_management").strip()
    user = (os.getenv("DB_USER") or uri_cfg.get("user") or "").strip()
    password = os.getenv("DB_PASSWORD")
    if password is None:
        password = uri_cfg.get("password")

    try:
        port = int(port_raw)
        if not 1 <= port <= 65535:
            raise ValueError("Port out of range")
    except ValueError as exc:
        raise DatabaseError("DB_PORT environment variable must be a valid port (1–65535).") from exc

    try:
        connect_timeout = int(os.getenv("DB_CONNECT_TIMEOUT", "10"))
    except ValueError as exc:
        raise DatabaseError("DB_CONNECT_TIMEOUT must be a valid integer (seconds).") from exc

    if not user or password is None:
        raise DatabaseError(
            "Database credentials are missing. Set DB_USER and DB_PASSWORD "
            "(or DATABASE_URL) in your .env file."
        )

    config: dict[str, Any] = {
        "host": host,
        "port": port,
        "user": user,
        "password": password,
        "charset": "utf8mb4",
        "collation": "utf8mb4_unicode_ci",
        "connection_timeout": connect_timeout,
        "autocommit": False,
        "use_pure": True,
    }
    if include_database:
        config["database"] = database

    config.update(_build_ssl_config(host, uri_ssl_mode=uri_cfg.get("ssl_mode", "")))
    return config


def _create_database_if_missing(db_name: str) -> None:
    """Create DB_NAME on local MySQL if the account has CREATE DATABASE privilege."""
    if not db_name.replace("_", "").isalnum():
        raise DatabaseError("DB_NAME must contain only alphanumeric characters and underscores.")

    root_cfg = _get_db_config(include_database=False)
    conn = mysql.connector.connect(**root_cfg)
    try:
        cur = conn.cursor()
        cur.execute(
            f"CREATE DATABASE IF NOT EXISTS `{db_name}` "
            "CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
        )
        conn.commit()
        cur.close()
        logger.info("Created/verified database '%s'.", db_name)
    finally:
        conn.close()


def _get_pool() -> Any:
    """Thread-safe lazy initialization of the MySQL connection pool."""
    global _pool
    if _pool is not None:
        return _pool

    with _pool_lock:
        if _pool is not None:
            return _pool

        if _IMPORT_ERROR is not None or pooling is None:
            raise DatabaseError(
                "mysql-connector-python is not installed. Run: pip install -r requirements.txt"
            )

        config = _get_db_config(include_database=True)
        auto_create_default = _is_local_host(config["host"])
        auto_create_db = _parse_bool(os.getenv("DB_AUTO_CREATE_DB"), default=auto_create_default)
        pool_size = max(1, min(int(os.getenv("DB_POOL_SIZE", "5")), 32))

        try:
            _pool = pooling.MySQLConnectionPool(
                pool_name="educore_pool",
                pool_size=pool_size,
                pool_reset_session=True,
                **config,
            )
            return _pool
        except MySQLError as exc:
            errno = getattr(exc, "errno", None)
            # Local MySQL convenience: auto-create student_management database if missing (1049)
            if errno == 1049 and auto_create_db:
                logger.info("Database '%s' missing; creating it automatically.", config["database"])
                _create_database_if_missing(config["database"])
                _pool = pooling.MySQLConnectionPool(
                    pool_name="educore_pool",
                    pool_size=pool_size,
                    pool_reset_session=True,
                    **config,
                )
                return _pool

            logger.error(
                "Failed to initialize MySQL pool (errno=%s, host=%s, port=%s).",
                errno,
                config.get("host"),
                config.get("port"),
            )
            if errno == 1045:
                raise DatabaseError("MySQL authentication failed. Verify DB_USER and DB_PASSWORD.") from exc
            if errno == 1049:
                raise DatabaseError(
                    f"Database '{config.get('database')}' does not exist. Create it or set DB_AUTO_CREATE_DB=true."
                ) from exc
            raise DatabaseError(
                "Unable to connect to MySQL. Check DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD, and SSL settings."
            ) from exc


def reset_pool() -> None:
    """Reset cached pool & initialization state (useful for tests or env reload)."""
    global _pool, _schema_initialized
    with _pool_lock:
        _pool = None
    with _init_lock:
        _schema_initialized = False


@contextmanager
def get_db_connection() -> Generator[Any, None, None]:
    """Yield a pooled MySQL connection and always return it to the pool."""
    conn = None
    try:
        pool = _get_pool()
        conn = pool.get_connection()
        yield conn
    except DatabaseError:
        raise
    except MySQLError as exc:
        logger.error("MySQL connection error (errno=%s).", getattr(exc, "errno", "unknown"))
        raise DatabaseError("Database service is temporarily unavailable.") from exc
    finally:
        if conn is not None and conn.is_connected():
            conn.close()


def query_all(sql: str, params: Optional[Iterable[Any]] = None) -> list[dict[str, Any]]:
    """Execute a parameterized SELECT query and return all rows as dicts."""
    with get_db_connection() as conn:
        cursor = conn.cursor(dictionary=True)
        try:
            cursor.execute(sql, tuple(params or ()))
            return cursor.fetchall()
        except MySQLError as exc:
            logger.error("SELECT query failed (errno=%s).", getattr(exc, "errno", "unknown"))
            raise DatabaseError("Failed to read records from the database.") from exc
        finally:
            cursor.close()


def query_one(sql: str, params: Optional[Iterable[Any]] = None) -> Optional[dict[str, Any]]:
    """Execute a parameterized SELECT query and return the first row or None."""
    with get_db_connection() as conn:
        cursor = conn.cursor(dictionary=True)
        try:
            cursor.execute(sql, tuple(params or ()))
            return cursor.fetchone()
        except MySQLError as exc:
            logger.error("SELECT single-row query failed (errno=%s).", getattr(exc, "errno", "unknown"))
            raise DatabaseError("Failed to read record from the database.") from exc
        finally:
            cursor.close()


def execute_query(sql: str, params: Optional[Iterable[Any]] = None) -> tuple[int, int]:
    """Execute a parameterized INSERT/UPDATE/DELETE statement; return (rowcount, lastrowid)."""
    with get_db_connection() as conn:
        cursor = conn.cursor()
        try:
            cursor.execute(sql, tuple(params or ()))
            conn.commit()
            return cursor.rowcount, cursor.lastrowid
        except MySQLError as exc:
            conn.rollback()
            errno = getattr(exc, "errno", None)
            if errno == 1062:
                raise ValueError("A record with that unique email or identifier already exists.") from exc
            if errno == 1452:
                raise ValueError("Referenced record does not exist.") from exc
            logger.error("Write query failed (errno=%s).", errno)
            raise DatabaseError("Failed to save changes to the database.") from exc
        finally:
            cursor.close()


def execute_transaction(statements: list[tuple[str, tuple[Any, ...]]]) -> list[int]:
    """Execute multiple parameterized write statements atomically; return lastrowid list."""
    last_ids: list[int] = []
    with get_db_connection() as conn:
        cursor = conn.cursor()
        try:
            for sql, params in statements:
                cursor.execute(sql, params)
                last_ids.append(cursor.lastrowid)
            conn.commit()
            return last_ids
        except MySQLError as exc:
            conn.rollback()
            errno = getattr(exc, "errno", None)
            if errno == 1062:
                raise ValueError("A record with that unique email or identifier already exists.") from exc
            if errno == 1452:
                raise ValueError("Referenced record does not exist.") from exc
            logger.error("Transaction failed (errno=%s).", errno)
            raise DatabaseError("Transaction failed; all changes were rolled back.") from exc
        finally:
            cursor.close()


SCHEMA_STATEMENTS: tuple[str, ...] = (
    """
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
    ) ENGINE=InnoDB
    """,
    """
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
    ) ENGINE=InnoDB
    """,
    """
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
    ) ENGINE=InnoDB
    """,
    """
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
    ) ENGINE=InnoDB
    """,
    """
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
    ) ENGINE=InnoDB
    """,
    """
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
    ) ENGINE=InnoDB
    """,
    """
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
    ) ENGINE=InnoDB
    """,
    """
    CREATE TABLE IF NOT EXISTS notifications (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT,
      title VARCHAR(160) NOT NULL,
      message TEXT NOT NULL,
      tone VARCHAR(20) NOT NULL DEFAULT 'indigo',
      is_read TINYINT(1) NOT NULL DEFAULT 0,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id)
    ) ENGINE=InnoDB
    """,
    """
    CREATE TABLE IF NOT EXISTS activities (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT,
      text_html VARCHAR(500) NOT NULL,
      color VARCHAR(20) NOT NULL DEFAULT '#4f46e5',
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id)
    ) ENGINE=InnoDB
    """,
)


def init_db(create_database: bool = False) -> None:
    """Create all required tables inside DB_NAME (works on both local & Aiven MySQL)."""
    if _IMPORT_ERROR is not None or mysql is None:
        raise DatabaseError(
            "mysql-connector-python is not installed. Run: pip install -r requirements.txt"
        )

    uri_cfg = _parse_uri_fallback()
    db_name = (os.getenv("DB_NAME") or uri_cfg.get("database") or "student_management").strip()

    if create_database:
        _create_database_if_missing(db_name)

    with get_db_connection() as conn:
        cursor = conn.cursor()
        try:
            for ddl in SCHEMA_STATEMENTS:
                cursor.execute(ddl)
            conn.commit()
        finally:
            cursor.close()
    logger.info("Database tables verified/created on '%s'.", db_name)


def ensure_initialized(hash_password_fn: Optional[Any] = None) -> bool:
    """
    Thread-safe one-time bootstrap invoked by Flask on first request or startup.
    Works across `python app.py`, `python run.py`, `flask run`, and `gunicorn`.
    """
    global _schema_initialized
    if _schema_initialized:
        return True

    with _init_lock:
        if _schema_initialized:
            return True
        init_db(create_database=False)
        if hash_password_fn is not None:
            ensure_default_admin(hash_password_fn)
        _schema_initialized = True
        return True


def ensure_default_admin(hash_password_fn: Any) -> None:
    """Bootstrap an initial Admin user from env vars if none exists yet."""
    admin_email = os.getenv("DEFAULT_ADMIN_EMAIL", "").strip().lower()
    admin_password = os.getenv("DEFAULT_ADMIN_PASSWORD", "")
    admin_name = os.getenv("DEFAULT_ADMIN_NAME", "System Administrator").strip()

    if not admin_email or not admin_password:
        return

    existing = query_one("SELECT id FROM users WHERE email = %s LIMIT 1", (admin_email,))
    if existing:
        return

    password_hash = hash_password_fn(admin_password)
    execute_query(
        """
        INSERT INTO users (full_name, email, password_hash, role, title)
        VALUES (%s, %s, %s, 'Admin', 'System Administrator')
        """,
        (admin_name, admin_email, password_hash),
    )
    logger.info("Initialized default admin account for %s.", admin_email)


def check_connection() -> bool:
    """Return True if the MySQL database responds to a lightweight ping."""
    try:
        row = query_one("SELECT 1 AS ok")
        return bool(row and row.get("ok") == 1)
    except DatabaseError:
        return False


def _main() -> None:
    parser = argparse.ArgumentParser(description="EduCore MySQL database utility")
    parser.add_argument("--check", action="store_true", help="Test MySQL connectivity")
    parser.add_argument("--init", action="store_true", help="Create tables in DB_NAME")
    parser.add_argument(
        "--create-db",
        action="store_true",
        help="Also attempt CREATE DATABASE IF NOT EXISTS (local MySQL)",
    )
    args = parser.parse_args()

    logging.basicConfig(level=logging.INFO, format="%(levelname)s: %(message)s")

    if args.init:
        init_db(create_database=args.create_db)
        print("Database schema initialized successfully.")
    elif args.check:
        if check_connection():
            print("MySQL connection OK.")
        else:
            raise SystemExit("MySQL connection failed. Verify .env variables and SSL settings.")
    else:
        parser.print_help()


if __name__ == "__main__":
    _main()
