"""crew: friends you compare depth with.

you add someone with their crew code, which they share with you, so nobody can
see your numbers unless you gave them the code. friendships go both ways. the
leaderboard only shows totals (metres, goal count), never habit names.
"""
from __future__ import annotations

import secrets
from collections import defaultdict
from datetime import timedelta

from flask import jsonify
from sqlalchemy import delete, func, or_, select
from sqlalchemy.exc import IntegrityError

from ..auth import ApiError, current_user, login_required
from ..extensions import db
from ..models import CHEERS, Cheer, CrewLink, Goal, Habit, HabitLog, User
from ..repository import user_today
from ..services.metrics import METRES_PER_HOLD, zone_info
from . import body, bp, text

ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"  # no 0/O or 1/I/L to mix up
CODE_LEN = 8
MAX_CREW = 50


def _new_code() -> str:
    while True:
        code = "".join(secrets.choice(ALPHABET) for _ in range(CODE_LEN))
        if not db.session.scalar(select(User.id).where(User.crew_code == code)):
            return code


def ensure_code(user: User) -> str:
    if not user.crew_code:
        user.crew_code = _new_code()
        db.session.commit()
    return user.crew_code


def pretty(code: str) -> str:
    return f"{code[:4]}-{code[4:]}"


def _friend_ids(user_id: int) -> list[int]:
    return list(db.session.scalars(select(CrewLink.friend_id).where(CrewLink.user_id == user_id)))


# a log only counts once a quantity habit reached its target (partial days aren't shared)
FULL = or_(HabitLog.amount.is_(None), Habit.target.is_(None), HabitLog.amount >= Habit.target)


def leaderboard(user: User) -> list[dict]:
    ids = [user.id, *_friend_ids(user.id)]
    today = user_today(user)
    week_from = today - timedelta(days=6)

    per_goal = db.session.execute(
        select(Habit.user_id, Habit.goal_id, func.count(HabitLog.id))
        .join(HabitLog, HabitLog.habit_id == Habit.id)
        .where(Habit.user_id.in_(ids), FULL)
        .group_by(Habit.user_id, Habit.goal_id)
    ).all()
    total: dict[int, int] = defaultdict(int)
    deepest: dict[int, int] = defaultdict(int)
    for uid, _gid, n in per_goal:
        total[uid] += n
        deepest[uid] = max(deepest[uid], n)

    week = dict(db.session.execute(
        select(Habit.user_id, func.count(HabitLog.id))
        .join(HabitLog, HabitLog.habit_id == Habit.id)
        .where(Habit.user_id.in_(ids), HabitLog.completed_on >= week_from, FULL)
        .group_by(Habit.user_id)
    ).all())
    today_n = dict(db.session.execute(
        select(Habit.user_id, func.count(HabitLog.id))
        .join(HabitLog, HabitLog.habit_id == Habit.id)
        .where(Habit.user_id.in_(ids), HabitLog.completed_on == today, FULL)
        .group_by(Habit.user_id)
    ).all())
    goals = dict(db.session.execute(
        select(Goal.user_id, func.count(Goal.id)).where(Goal.user_id.in_(ids)).group_by(Goal.user_id)
    ).all())
    users = db.session.scalars(select(User).where(User.id.in_(ids))).all()
    # cheers sent today, both ways
    sent = dict(db.session.execute(
        select(Cheer.to_id, Cheer.kind).where(Cheer.from_id == user.id, Cheer.day == today)
    ).all())

    rows = []
    for u in users:
        deep = deepest[u.id] * METRES_PER_HOLD
        rows.append({
            "id": u.id,
            "username": u.name,
            "you": u.id == user.id,
            "animal": u.companion_animal,
            "depth": total[u.id] * METRES_PER_HOLD,
            "week": week.get(u.id, 0) * METRES_PER_HOLD,
            "today": today_n.get(u.id, 0) * METRES_PER_HOLD,
            "deepest": deep,
            "zone": zone_info(deep)["name"],
            "goals": goals.get(u.id, 0),
            "cheered": sent.get(u.id),
        })
    rows.sort(key=lambda r: (-r["week"], -r["depth"], r["username"].lower()))
    return rows


def received(user: User) -> list[dict]:
    """cheers from your crew in the last 3 days, newest first"""
    since = user_today(user) - timedelta(days=2)
    rows = db.session.execute(
        select(User, Cheer.kind, Cheer.day)
        .join(User, User.id == Cheer.from_id)
        # only from people still in your crew: removing someone takes their cheers with them
        .where(Cheer.to_id == user.id, Cheer.day >= since, Cheer.from_id.in_(_friend_ids(user.id)))
        .order_by(Cheer.created_at.desc())
        .limit(20)
    ).all()
    return [{"from": who.name, "kind": kind, "day": day.isoformat()} for who, kind, day in rows]


def crew_response(user: User, status: int = 200, **extra):
    return jsonify(
        code=pretty(ensure_code(user)),
        members=leaderboard(user),
        cheers=received(user),
        max=MAX_CREW,
        **extra,
    ), status


@bp.post("/crew/<int:friend_id>/cheer")
@login_required
def cheer(friend_id: int):
    """{"kind": "wave" | "anchor" | "star" | "fire"}: one cheer per crewmate per day"""
    user = current_user()
    if friend_id not in _friend_ids(user.id):
        raise ApiError("You can only cheer on people in your crew.", 404)
    kind = body().get("kind") or "wave"
    if kind not in CHEERS:
        raise ApiError("Pick one of the cheers.", field="kind")
    today = user_today(user)
    existing = db.session.scalar(select(Cheer).where(Cheer.from_id == user.id, Cheer.to_id == friend_id, Cheer.day == today))
    if existing:
        existing.kind = kind
    else:
        db.session.add(Cheer(from_id=user.id, to_id=friend_id, kind=kind, day=today))
    db.session.commit()
    return crew_response(user)


@bp.get("/crew")
@login_required
def get_crew():
    return crew_response(current_user())


@bp.post("/crew")
@login_required
def add_crewmate():
    user = current_user()
    if user.demo:  # or Robin would turn up on a real person's leaderboard
        raise ApiError("This is a demo crew. Add your friends from your own account.", field="code")
    raw = text(body(), "code", "crew code", max_len=20)
    code = "".join(ch for ch in raw.upper() if ch.isalnum())
    if code == user.crew_code:
        raise ApiError("That's your own code. Share it with a friend so they can add you.", field="code")
    friend = db.session.scalar(select(User).where(User.crew_code == code, ~User.demo)) if len(code) == CODE_LEN else None
    if friend is None:
        raise ApiError("No one has that crew code. Check it and try again.", 404, field="code")
    existing = _friend_ids(user.id)
    if friend.id in existing:
        raise ApiError(f"{friend.username} is already in your crew.", 409, field="code")
    if len(existing) >= MAX_CREW:
        raise ApiError(f"Crews can have up to {MAX_CREW} people.", field="code")
    for a, b in ((user.id, friend.id), (friend.id, user.id)):
        if not db.session.scalar(select(CrewLink.id).where(CrewLink.user_id == a, CrewLink.friend_id == b)):
            db.session.add(CrewLink(user_id=a, friend_id=b))
    added = friend.username
    try:
        db.session.commit()
    except IntegrityError:
        db.session.rollback()  # they added you at the same moment, which links you both ways too
    return crew_response(user, 201, added=added)


@bp.delete("/crew/<int:friend_id>")
@login_required
def remove_crewmate(friend_id: int):
    user = current_user()
    db.session.execute(delete(CrewLink).where(or_(
        (CrewLink.user_id == user.id) & (CrewLink.friend_id == friend_id),
        (CrewLink.user_id == friend_id) & (CrewLink.friend_id == user.id),
    )))
    db.session.commit()
    return crew_response(user)


@bp.post("/crew/code")
@login_required
def new_code():
    """new code, for when the old one got passed around too far. existing crew stays"""
    user = current_user()
    user.crew_code = _new_code()
    db.session.commit()
    return crew_response(user)
