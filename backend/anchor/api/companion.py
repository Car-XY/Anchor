from __future__ import annotations

import time
from collections import defaultdict, deque
from contextlib import contextmanager
from threading import Lock

from flask import current_app, jsonify
from sqlalchemy import delete, select

from ..auth import ApiError, current_user, login_required
from ..extensions import db
from ..models import ChatMessage, User
from ..repository import build_overview, user_now
from ..services.companion import (
    NUDGE_INSTRUCTION,
    CompanionError,
    CompanionUnavailable,
    build_context,
    nudge_key,
    openrouter_chat,
    parse_tips,
    pick_local,
    system_prompt,
)
from . import body, bp, text

HISTORY = 30  # messages of conversation sent to the model
AT_ONCE = 4  # answers being waited for at the same time, so chat can't take all 8 of the server's threads
TIPS_PER_HOUR = 12  # asked from the model. after that the tips come from Anchor itself

# in memory, which is enough for one server process (see the Dockerfile). counted here instead of from
# the saved messages, because clearing the chat would reset the limit
_asked: dict[tuple[str, int], deque[float]] = defaultdict(deque)
_waiting: set[tuple[str, int]] = set()
_lock = Lock()


@contextmanager
def _turn(kind: str, user_id: int, per_hour: int):
    """one question at a time for each person, and a limit for each hour. a failed one doesn't count"""
    key, now = (kind, user_id), time.monotonic()
    with _lock:
        for old in [k for k, times in _asked.items() if not times or now - times[-1] > 3600]:
            del _asked[old]
        if key in _waiting:
            raise ApiError("Still answering your last message. Give it a moment.", 429)
        if sum(now - t < 3600 for t in _asked.get(key, ())) >= per_hour:
            raise ApiError("That's a lot of messages for one hour. Take a breather and come back soon.", 429)
        if len(_waiting) >= AT_ONCE:
            raise ApiError("A lot of people are chatting right now. Try again in a minute.", 503)
        _waiting.add(key)
    try:
        yield
        with _lock:
            _asked[key].append(now)
            while len(_asked[key]) > per_hour:
                _asked[key].popleft()
    finally:
        with _lock:
            _waiting.discard(key)


def _configured() -> bool:
    # not in a demo: anyone can open one, and every answer costs money
    return bool(current_app.config["OPENROUTER_API_KEY"]) and not current_user().demo


def _ask(user: User, messages: list[dict], ov: dict | None = None, **kwargs) -> str:
    cfg = current_app.config
    ov = ov or build_overview(user)
    now = user_now(user)
    system = system_prompt(user.companion_name, user.companion_animal)
    context = "The user's Anchor data right now:\n\n" + build_context(ov, now, user.timezone)
    return openrouter_chat(
        [{"role": "system", "content": system}, {"role": "system", "content": context}, *messages],
        api_key=cfg["OPENROUTER_API_KEY"],
        model=cfg["OPENROUTER_MODEL"],
        base_url=cfg["OPENROUTER_BASE_URL"],
        app_url=cfg["OPENROUTER_APP_URL"],
        **kwargs,
    )


@bp.get("/companion")
@login_required
def companion_status():
    return jsonify(configured=_configured(), model=current_app.config["OPENROUTER_MODEL"])


def _tips(tips: list[str], source: str):
    return jsonify(text=tips[0], tips=tips, source=source)


@bp.get("/companion/nudge")
@login_required
def nudge():
    """a few tips for the floating companion to show over time. cached so the model
    only gets called when the data changes"""
    user = current_user()
    ov = build_overview(user)
    hour = user_now(user).hour
    key = nudge_key(ov, hour, user.companion_animal, user.companion_name)
    if user.nudge_key == key and user.nudge_text:
        return _tips(user.nudge_text.split("\n"), "cache")
    if _configured():
        try:
            with _turn("tip", user.id, TIPS_PER_HOUR):
                question = [{"role": "user", "content": NUDGE_INSTRUCTION}]
                reply = _ask(user, question, ov, max_tokens=1200, temperature=0.8, timeout=15, deadline=20)
            tips = parse_tips(reply)
            if tips:
                user.nudge_key, user.nudge_text = key, "\n".join(tips)
                db.session.commit()
                return _tips(tips, "ai")
        except CompanionError as exc:
            current_app.logger.warning("Companion nudge failed: %s", exc.detail)
        except ApiError:
            pass  # over the limit or busy: a tip of our own will do
    return _tips(pick_local(ov, hour, key), "local")


@bp.get("/companion/messages")
@login_required
def list_messages():
    rows = db.session.scalars(
        select(ChatMessage)
        .where(ChatMessage.user_id == current_user().id)
        .order_by(ChatMessage.id.desc())
        .limit(200)
    ).all()
    return jsonify(messages=[m.to_dict() for m in reversed(rows)], configured=_configured())


@bp.post("/companion/messages")
@login_required
def send_message():
    """{"content": "...", "tip": "..."}. tip is optional: when you reply to a floating tip, the
    tip is saved into the conversation first, so the companion (and the history) knows what
    you're answering"""
    user = current_user()
    data = body()
    content = text(data, "content", "message", max_len=4000)
    tip = text(data, "tip", "tip", required=False, max_len=400)
    if user.demo:
        raise ApiError("Your companion can't chat in the demo. It can in your own account.", 403)
    if not _configured():
        raise ApiError(
            "The companion isn't connected yet. Add OPENROUTER_API_KEY to your .env file and restart Anchor.", 503
        )

    history = db.session.scalars(
        select(ChatMessage).where(ChatMessage.user_id == user.id).order_by(ChatMessage.id.desc()).limit(HISTORY)
    ).all()
    messages = [{"role": m.role, "content": m.content} for m in reversed(history)]
    # don't repeat the tip if it's already the last thing the companion said
    if tip and (not messages or messages[-1] != {"role": "assistant", "content": tip}):
        messages.append({"role": "assistant", "content": tip})
    else:
        tip = ""
    messages.append({"role": "user", "content": content})

    try:
        with _turn("chat", user.id, current_app.config["COMPANION_MESSAGES_PER_HOUR"]):
            reply = _ask(user, messages)
    except CompanionUnavailable:
        raise ApiError("The companion isn't connected yet.", 503)
    except CompanionError as exc:
        current_app.logger.warning("Companion chat failed: %s", exc.detail)
        raise ApiError(str(exc), 502)

    rows = [ChatMessage(user_id=user.id, role="assistant", content=tip)] if tip else []
    rows += [
        ChatMessage(user_id=user.id, role="user", content=content),
        ChatMessage(user_id=user.id, role="assistant", content=reply),
    ]
    db.session.add_all(rows)
    db.session.commit()
    return jsonify(messages=[m.to_dict() for m in rows]), 201


@bp.delete("/companion/messages")
@login_required
def clear_messages():
    db.session.execute(delete(ChatMessage).where(ChatMessage.user_id == current_user().id))
    db.session.commit()
    return jsonify(messages=[])
