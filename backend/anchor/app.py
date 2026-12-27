from __future__ import annotations

import base64
import hashlib
import logging
import mimetypes
import os
import re
from urllib.parse import urlsplit

from flask import Flask, abort, jsonify, request, send_from_directory
from flask_wtf.csrf import CSRFError
from sqlalchemy import event
from sqlalchemy.engine import Engine
from werkzeug.exceptions import HTTPException

from .compress import shrink
from .config import BACKEND_DIR, ON_RAILWAY, Config
from .extensions import csrf, db, migrate


@event.listens_for(Engine, "connect")
def _sqlite_pragmas(dbapi_conn, _record):
    # sqlite has foreign keys off by default, so ON DELETE CASCADE does nothing without this
    if type(dbapi_conn).__module__.startswith("sqlite3"):
        cur = dbapi_conn.cursor()
        cur.execute("PRAGMA foreign_keys=ON")
        cur.execute("PRAGMA journal_mode=WAL")
        cur.close()


def _page_policy(dist, bucket: str) -> str:
    """content security policy: only our own files may run. the page's small inline script (it sets the
    theme before first paint) is allowed by its hash. logbook files go to and from the bucket"""
    host = urlsplit(bucket).netloc
    files = f" https://{host} https://*.{host}" if host else ""
    page = dist / "index.html"
    inline = re.findall(r"<script>(.*?)</script>", page.read_text("utf-8"), re.S) if page.is_file() else []
    hashes = "".join(f" 'sha256-{base64.b64encode(hashlib.sha256(s.encode()).digest()).decode()}'" for s in inline)
    return (
        f"default-src 'self'; script-src 'self'{hashes}; style-src 'self' 'unsafe-inline'; "
        f"img-src 'self' data: blob:{files}; media-src 'self' blob:{files}; connect-src 'self'{files}; font-src 'self' data:; "
        "object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"
    )


def create_app(config: type[Config] = Config) -> Flask:
    app = Flask(__name__)
    app.config.from_object(config)
    if ON_RAILWAY and not os.environ.get("SECRET_KEY"):
        logging.getLogger(__name__).warning("SECRET_KEY is not set, so every deploy signs everyone out. Add it in Railway.")

    db.init_app(app)
    migrate.init_app(app, db, directory=str(BACKEND_DIR / "migrations"))
    csrf.init_app(app)

    from . import models  # noqa: F401 - models have to be imported before create_all
    from .api import bp as api_bp
    from .auth import ApiError
    from .auth import bp as auth_bp
    from .cli import register_cli

    app.register_blueprint(auth_bp)
    app.register_blueprint(api_bp)
    register_cli(app)

    with app.app_context():
        # makes missing tables, then adds the columns older databases don't have yet
        from .schema import upgrade

        db.create_all()
        upgrade()

    @app.errorhandler(ApiError)
    def _api_error(err: ApiError):
        return jsonify(error=err.message, field=err.field), err.status

    @app.errorhandler(CSRFError)
    def _csrf_error(err):
        return jsonify(error="Your session expired. Refresh the page and try again.", field="csrf"), 400

    @app.errorhandler(HTTPException)
    def _http_error(err: HTTPException):
        if request.path.startswith("/api/"):
            return jsonify(error=err.description), err.code
        return err

    policy = _page_policy(app.config["FRONTEND_DIST"], app.config["UPLOADS_BUCKET"].get("endpoint", ""))

    @app.after_request
    def _headers(resp):
        resp.headers.setdefault("X-Content-Type-Options", "nosniff")
        resp.headers.setdefault("Referrer-Policy", "same-origin")
        resp.headers.setdefault("X-Frame-Options", "DENY")
        resp.headers.setdefault("Content-Security-Policy", policy)
        if request.path.startswith("/api/"):
            resp.headers["Cache-Control"] = "no-store"
        return shrink(resp)

    @app.get("/api/health")
    def health():
        return jsonify(ok=True)

    # serve the built frontend (and the install manifest with the type browsers expect)
    mimetypes.add_type("application/manifest+json", ".webmanifest")
    dist = app.config["FRONTEND_DIST"]

    @app.get("/", defaults={"path": ""})
    @app.get("/<path:path>")
    def spa(path: str):
        if path.startswith("api/"):
            abort(404)
        if path and (dist / path).is_file():
            resp = send_from_directory(dist, path)
            if path.startswith("assets/"):  # vite hashes these names so they can be cached forever
                resp.cache_control.max_age = 31536000
                resp.cache_control.immutable = True
            elif path == "sw.js":  # the service worker has to update as soon as a new build ships
                resp.cache_control.no_cache = True
            return resp
        if path.startswith("assets/"):  # a file from another version: the page itself isn't an answer
            abort(404)
        if (dist / "index.html").is_file():
            resp = send_from_directory(dist, "index.html")
            resp.cache_control.no_cache = True
            return resp
        return (
            "<h1>Anchor</h1><p>The frontend hasn't been built yet. Run <code>npm run build</code> "
            "in the project root, or use <code>npm run dev</code> and open http://localhost:5173.</p>",
            503,
        )

    return app
