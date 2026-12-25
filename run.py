"""Convenience entry point to launch the EduCore Flask server."""

import os

from database import ensure_initialized
from werkzeug.security import generate_password_hash

# Load Flask app instance from root app.py explicitly (avoids colliding with app/ package)
import importlib.util
from pathlib import Path

_spec = importlib.util.spec_from_file_location("educore_app", Path(__file__).parent / "app.py")
_mod = importlib.util.module_from_spec(_spec)
assert _spec and _spec.loader
_spec.loader.exec_module(_mod)
flask_app = _mod.app

if __name__ == "__main__":
    try:
        ensure_initialized(generate_password_hash)
    except Exception as exc:
        print(f"Warning: startup DB init skipped ({exc}). Check .env settings.")
    flask_app.run(
        host="127.0.0.1",
        port=int(os.getenv("PORT", "5000")),
        debug=os.getenv("FLASK_DEBUG", "false").lower() in {"1", "true", "yes"},
    )
