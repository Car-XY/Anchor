from __future__ import annotations

import re
from datetime import date
from threading import Lock
from weakref import WeakValueDictionary

from flask import Blueprint, g, jsonify, request, session

from ..auth import ApiError, current_user
from ..extensions import db
from ..repository import build_overview

bp = Blueprint("api", __name__, url_prefix="/api")

HEX = re.compile(r"#[0-9a-fA-F]{6}")


# one person's changes go one at a time. a double click or two open tabs otherwise race each other: the
# second one passes a check the first is about to break. the server is one process with threads (see the
# Dockerfile), so a lock in memory is enough. these take too long to hold everything else up
SLOW = {"api.send_message", "api.upload_entry", "api.finish_entry"}
_locks: WeakValueDictionary[int, Lock] = WeakValueDictionary()
_locks_lock = Lock()


@bp.before_request
def take_turns():
    uid = session.get("user_id")
    if uid is None or request.endpoint in SLOW or (request.method == "GET" and request.endpoint != "api.get_overview"):
        return
    with _locks_lock:
        lock = _locks.get(uid)
        if lock is None:
            lock = _locks[uid] = Lock()
    if lock.acquire(timeout=20):
        g.turn = lock


@bp.teardown_request
def end_turn(_exc):
    if lock := g.pop("turn", None):
        db.session.remove()  # nothing half done is left open when the next one starts
        lock.release()


def body() -> dict:
    request.max_content_length = 1024 * 1024  # uploads don't come through here
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        raise ApiError("Send the request body as JSON.")
    return data


def clean(value: str) -> str:
    """without what a database can't store: zero bytes, and halves of an emoji"""
    return value.replace("\0", "").encode("utf-8", "ignore").decode()


def text(data: dict, key: str, label: str, *, required: bool = True, max_len: int = 200) -> str:
    value = data.get(key)
    value = clean(value).strip() if isinstance(value, str) else ""
    if required and not value:
        raise ApiError(f"Add a {label}.", field=key)
    if len(value) > max_len:
        raise ApiError(f"Keep the {label} under {max_len} characters.", field=key)
    return value


def parse_date(data: dict, key: str, label: str, *, required: bool = True) -> date | None:
    raw = data.get(key)
    if not raw:
        if required:
            raise ApiError(f"Pick a {label}.", field=key)
        return None
    try:
        return date.fromisoformat(str(raw))
    except ValueError:
        raise ApiError(f"The {label} isn't a valid date.", field=key)


def colour(data: dict, key: str = "color") -> str:
    value = data.get(key) or "#5EC8E5"
    if not isinstance(value, str) or not HEX.fullmatch(value):
        raise ApiError("Pick a colour from the palette.", field=key)
    return value.upper()


def overview_response(status: int = 200, **extra):
    """writes send back the updated overview so the frontend doesn't recalc anything"""
    return jsonify({**build_overview(current_user()), **extra}), status


# importing these registers their routes on bp
from . import account, companion, crew, demo, entries, goals, habits, reflections, waypoints  # noqa: E402,F401
