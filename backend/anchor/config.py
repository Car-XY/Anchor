import os
import secrets
from datetime import timedelta
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
REPO_DIR = BACKEND_DIR.parent


def _database_url() -> str:
    url = os.environ.get("DATABASE_URL", "").strip()
    if not url:
        instance = BACKEND_DIR / "instance"
        instance.mkdir(exist_ok=True)
        return f"sqlite:///{instance / 'anchor.db'}"
    # railway gives postgres:// urls but sqlalchemy needs the driver in the url
    if url.startswith("postgres://"):
        url = "postgresql+psycopg://" + url[len("postgres://"):]
    elif url.startswith("postgresql://"):
        url = "postgresql+psycopg://" + url[len("postgresql://"):]
    return url


def _first(*names: str) -> str:
    return next((v for n in names if (v := os.environ.get(n, "").strip())), "")


def _secret_key() -> str:
    """signs the login cookie, so it must never be something others can read. without SECRET_KEY, make a
    random one and keep it next to the local database. on Railway that file goes with every deploy, which
    signs everyone out, so set the variable there"""
    if key := os.environ.get("SECRET_KEY", "").strip():
        return key
    path = BACKEND_DIR / "instance" / "secret_key"
    path.parent.mkdir(exist_ok=True)
    try:
        with open(path, "x") as f:
            f.write(secrets.token_hex(32))
        path.chmod(0o600)
    except FileExistsError:
        pass
    return path.read_text().strip()


ON_RAILWAY = bool(os.environ.get("RAILWAY_ENVIRONMENT_NAME"))


class Config:
    SECRET_KEY = _secret_key()
    SQLALCHEMY_DATABASE_URI = _database_url()
    SQLALCHEMY_ENGINE_OPTIONS = {"pool_pre_ping": True}

    # flask's normal signed cookie sessions (no more flask_session folder)
    PERMANENT_SESSION_LIFETIME = timedelta(days=30)
    # flask re-sends the cookie on every response by default. a slow one (the companion's tip) that
    # finished after logging out then put the old login back. GET /api/session renews it instead
    SESSION_REFRESH_EACH_REQUEST = False
    SESSION_COOKIE_SAMESITE = "Lax"
    SESSION_COOKIE_HTTPONLY = True
    SESSION_COOKIE_SECURE = os.environ.get("SESSION_COOKIE_SECURE", str(ON_RAILWAY)).lower() in {"1", "true", "yes"}

    # frontend sends the token in the X-CSRFToken header
    WTF_CSRF_TIME_LIMIT = None

    FRONTEND_DIST = Path(os.environ.get("FRONTEND_DIST", REPO_DIR / "frontend" / "dist"))

    # logbook files. a Railway Storage Bucket when its variables are set, this machine's disk otherwise.
    # on Railway without a bucket files are off (None): that disk is wiped on every deploy
    UPLOADS_BUCKET = {
        "bucket": _first("UPLOADS_BUCKET", "AWS_S3_BUCKET_NAME", "BUCKET"),
        "endpoint": _first("UPLOADS_ENDPOINT", "AWS_ENDPOINT_URL", "ENDPOINT"),
        "key_id": _first("UPLOADS_ACCESS_KEY_ID", "AWS_ACCESS_KEY_ID", "ACCESS_KEY_ID"),
        "secret": _first("UPLOADS_SECRET_ACCESS_KEY", "AWS_SECRET_ACCESS_KEY", "SECRET_ACCESS_KEY"),
        "region": _first("UPLOADS_REGION", "AWS_DEFAULT_REGION", "REGION") or "auto",
        "path_style": _first("UPLOADS_PATH_STYLE").lower() in {"1", "true", "yes"},
    }
    UPLOADS_DIR = (
        Path(os.environ["UPLOADS_DIR"]) if os.environ.get("UPLOADS_DIR")
        else None if os.environ.get("RAILWAY_ENVIRONMENT_NAME") or os.environ.get("RAILWAY_ENVIRONMENT")
        else BACKEND_DIR / "instance" / "uploads"
    )

    # companion uses openrouter. key goes in .env
    OPENROUTER_API_KEY = os.environ.get("OPENROUTER_API_KEY", "").strip()
    OPENROUTER_MODEL = os.environ.get("OPENROUTER_MODEL", "anthropic/claude-sonnet-4.5").strip()
    OPENROUTER_BASE_URL = os.environ.get("OPENROUTER_BASE_URL", "https://openrouter.ai/api/v1").rstrip("/")
    OPENROUTER_APP_URL = os.environ.get("OPENROUTER_APP_URL", "https://anchor-v2-production.up.railway.app")
    COMPANION_MESSAGES_PER_HOUR = int(os.environ.get("COMPANION_MESSAGES_PER_HOUR", "40"))


class TestConfig(Config):
    TESTING = True
    SQLALCHEMY_DATABASE_URI = "sqlite://"
    WTF_CSRF_ENABLED = False
    OPENROUTER_API_KEY = ""
    UPLOADS_BUCKET = dict.fromkeys(("bucket", "endpoint", "key_id", "secret"), "")
