from __future__ import annotations

import hashlib
import re
import time
from collections import defaultdict, deque
from functools import wraps
from threading import Lock
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from flask import Blueprint, g, jsonify, request, session
from flask_wtf.csrf import generate_csrf
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from werkzeug.security import check_password_hash, generate_password_hash

from .extensions import db
from .models import User

bp = Blueprint("auth", __name__, url_prefix="/api")


class ApiError(Exception):
    """raise this from a route and it turns into a json error response"""

    def __init__(self, message: str, status: int = 400, field: str | None = None):
        super().__init__(message)
        self.message, self.status, self.field = message, status, field


def password_mark(user: User) -> str:
    """kept in the session cookie. a new password changes it, which signs out every other device"""
    return hashlib.sha256(user.password_hash.encode()).hexdigest()[:16]


def current_user() -> User | None:
    if "user" not in g:
        uid = session.get("user_id")
        user = db.session.get(User, uid) if uid else None
        g.user = user if user and session.get("mark") == password_mark(user) else None
    return g.user


# wrong passwords per account. kept in memory because the server is one process (see the Dockerfile);
# with more than one, each would count for itself
MAX_WRONG = 10
WRONG_WINDOW = 10 * 60
_wrong: dict[str, deque[float]] = defaultdict(deque)
_wrong_lock = Lock()


def password_ok(username: str, password_hash: str | None, password) -> bool:
    """check a password, and stop answering for a while after too many wrong ones"""
    key, now = username.lower(), time.monotonic()
    with _wrong_lock:
        for name in [n for n, times in _wrong.items() if now - times[-1] > WRONG_WINDOW]:
            del _wrong[name]
        tries = _wrong.get(key, ())
        if sum(now - t < WRONG_WINDOW for t in tries) >= MAX_WRONG:
            raise ApiError("Too many wrong passwords. Wait 10 minutes and try again.", 429, field="password")
    if password_hash and isinstance(password, str) and check_password_hash(password_hash, password):
        with _wrong_lock:
            _wrong.pop(key, None)
        return True
    with _wrong_lock:
        _wrong[key].append(now)
        while len(_wrong[key]) > MAX_WRONG:
            _wrong[key].popleft()
    return False


def login_required(view):
    @wraps(view)
    def wrapped(*args, **kwargs):
        if current_user() is None:
            return jsonify(error="Log in to continue."), 401
        return view(*args, **kwargs)

    return wrapped


def valid_timezone(name: str | None) -> str | None:
    if not name or not isinstance(name, str) or len(name) > 64:
        return None
    try:
        ZoneInfo(name)
        return name
    except (ZoneInfoNotFoundError, ValueError):
        return None


def _credentials() -> tuple[str, str, dict]:
    data = request.get_json(silent=True)
    data = data if isinstance(data, dict) else {}
    username, password = (v if isinstance(v, str) else "" for v in (data.get("username"), data.get("password")))
    username = username.strip()
    if not username:
        raise ApiError("Enter your username.", field="username")
    if not password:
        raise ApiError("Enter your password.", field="password")
    return username, password, data


def start_session(user: User, home: User | None = None):
    """home: whose account to go back to after looking around a demo (api/demo.py)"""
    session.clear()
    session.permanent = True
    session["user_id"] = user.id
    session["mark"] = password_mark(user)
    if home:
        session["home"] = [home.id, password_mark(home)]
    g.user = user


def home_user() -> User | None:
    uid, mark = session.get("home") or (None, None)
    user = db.session.get(User, uid) if uid else None
    return user if user and mark == password_mark(user) else None


@bp.get("/session")
def get_session():
    """current user + a csrf token for the frontend to send back on POST/PATCH/DELETE"""
    from .api.demo import discard, expired  # the api imports this file

    user = current_user()
    if user and expired(user):
        discard(user)
        user = None
    if user is None and (home := home_user()):  # the demo they were in is gone
        start_session(home)
        user = home
    if user:
        session.modified = True  # opening the app restarts the 30 days (see config.py)
    return jsonify(user=user.to_dict() if user else None, csrf=generate_csrf())


@bp.post("/auth/register")
def register():
    username, password, data = _credentials()
    if len(username) > 64:
        raise ApiError("Usernames can be up to 64 characters.", field="username")
    # crewmates see your username on their leaderboard, so keep it to letters, numbers and . _ -
    if not re.fullmatch(r"[\w.\-]+", username):
        raise ApiError("Use letters, numbers, dots, dashes or underscores in your username (no spaces).", field="username")
    if len(password) < 8:
        raise ApiError("Use at least 8 characters for your password.", field="password")
    if password != (data.get("confirmation") or ""):
        raise ApiError("The passwords don't match.", field="confirmation")
    taken = db.session.scalar(select(User.id).where(func.lower(User.username) == username.lower()))
    if taken:
        raise ApiError("That username is taken.", 409, field="username")
    user = User(
        username=username,
        password_hash=generate_password_hash(password),
        timezone=valid_timezone(data.get("timezone")) or "UTC",
    )
    db.session.add(user)
    try:
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        raise ApiError("That username is taken.", 409, field="username")
    start_session(user)
    return jsonify(user=user.to_dict(), csrf=generate_csrf()), 201


@bp.post("/auth/login")
def login():
    username, password, data = _credentials()
    user = db.session.scalar(select(User).where(func.lower(User.username) == username.lower()))
    if not password_ok(username, user and user.password_hash, password):
        raise ApiError("That username and password don't match.", 401)
    tz = valid_timezone(data.get("timezone"))
    if tz and tz != user.timezone:
        user.timezone = tz
        db.session.commit()
    start_session(user)
    return jsonify(user=user.to_dict(), csrf=generate_csrf())


@bp.post("/auth/logout")
def logout():
    from .api.demo import discard

    if (user := current_user()) and user.demo:
        discard(user)
    session.clear()
    return jsonify(ok=True, csrf=generate_csrf())
