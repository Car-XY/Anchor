from __future__ import annotations

from ..auth import ApiError, current_user, login_required
from ..extensions import db
from ..models import Reflection
from ..repository import user_today
from . import body, bp, overview_response, parse_date, text


def _own(reflection_id: int) -> Reflection:
    ref = db.session.get(Reflection, reflection_id)
    if ref is None or ref.user_id != current_user().id:
        raise ApiError("That reflection doesn't exist.", 404)
    return ref


def _fields(data: dict) -> dict:
    day = parse_date(data, "date", "date")
    if day > user_today(current_user()):
        raise ApiError("Journal entries are for days that have already happened.", field="date")
    return {
        "title": text(data, "title", "title", required=False, max_len=160),  # optional
        "entry_date": day,
        "content": text(data, "content", "few words about how it went", max_len=20_000),
        "mood": _mood(data),
        "tags": _tags(data),
    }


def _mood(data: dict) -> int | None:
    raw = data.get("mood")
    if raw in (None, ""):
        return None
    if not isinstance(raw, int) or isinstance(raw, bool) or not 1 <= raw <= 5:
        raise ApiError("Pick a mood from 1 to 5.", field="mood")
    return raw


def _tags(data: dict) -> str:
    """["sleep", "work"] or "sleep, work" -> "sleep,work" (lowercase, no repeats)"""
    raw = data.get("tags") or []
    if isinstance(raw, str):
        raw = raw.split(",")
    if not isinstance(raw, list):
        raise ApiError("Send the tags as a list.", field="tags")
    tags: list[str] = []
    for t in raw:
        t = str(t).strip().lstrip("#").lower()[:24]
        if t and t not in tags:
            tags.append(t.replace(",", " "))
    joined = ",".join(tags[:8])
    if len(joined) > 200:
        raise ApiError("That's a lot of tags. Keep it to a few short ones.", field="tags")
    return joined


@bp.post("/reflections")
@login_required
def create_reflection():
    db.session.add(Reflection(user_id=current_user().id, **_fields(body())))
    db.session.commit()
    return overview_response(201)


@bp.patch("/reflections/<int:reflection_id>")
@login_required
def update_reflection(reflection_id: int):
    ref = _own(reflection_id)
    for key, value in _fields(body()).items():
        setattr(ref, key, value)
    db.session.commit()
    return overview_response()


@bp.delete("/reflections/<int:reflection_id>")
@login_required
def delete_reflection(reflection_id: int):
    db.session.delete(_own(reflection_id))
    db.session.commit()
    return overview_response()
