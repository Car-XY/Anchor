from __future__ import annotations

from sqlalchemy import func, select

from ..auth import ApiError, current_user, login_required
from ..extensions import db
from ..models import ANCHOR_STYLES, GOAL_STATUSES, Goal, Habit
from ..repository import user_today
from . import body, bp, colour, overview_response, text

MAX_GOALS = 12
MAX_STARTER_HABITS = 5


def own_goal(goal_id) -> Goal:
    try:
        goal = db.session.get(Goal, int(goal_id))
    except (TypeError, ValueError):
        goal = None
    if goal is None or goal.user_id != current_user().id:
        raise ApiError("That goal doesn't exist.", 404, field="goal_id")
    return goal


def _fields(data: dict) -> dict:
    style = data.get("style") or "classic"
    if style not in ANCHOR_STYLES:
        raise ApiError("Pick one of the anchor designs.", field="style")
    return {
        "title": text(data, "title", "goal", max_len=80),
        "identity": text(data, "identity", "line about who you're becoming", required=False, max_len=160),
        "style": style,
        "colour": colour(data),
    }


def _no_duplicate(user_id: int, title: str, goal_id: int | None = None) -> None:
    """two live goals with the same name look identical in the tabs, Progress and Calendar"""
    clash = select(Goal.id).where(
        Goal.user_id == user_id, Goal.status.in_(("active", "paused")), func.lower(Goal.title) == title.lower()
    )
    if goal_id is not None:
        clash = clash.where(Goal.id != goal_id)
    if db.session.scalar(clash.limit(1)):
        raise ApiError(f"You already have a goal called \u201c{title}\u201d.", field="title")


@bp.post("/goals")
@login_required
def create_goal():
    user = current_user()
    data = body()
    fields = _fields(data)
    _no_duplicate(user.id, fields["title"])
    count = db.session.scalar(
        select(func.count(Goal.id)).where(Goal.user_id == user.id, Goal.status.in_(("active", "paused")))
    )
    if count >= MAX_GOALS:
        raise ApiError(f"You can hold up to {MAX_GOALS} anchors at once. Complete or archive one to make room.")
    last = db.session.scalar(select(func.max(Goal.position)).where(Goal.user_id == user.id))
    goal = Goal(user_id=user.id, position=(last or 0) + 1, **fields)
    db.session.add(goal)
    db.session.flush()

    # the creation screen can add a few habits in the same step
    starters = data.get("habits") or []
    if not isinstance(starters, list):
        raise ApiError("Send the habits as a list.", field="habits")
    today = user_today(user)
    seen = set()
    for raw in starters[:MAX_STARTER_HABITS]:
        title = text({"t": raw if isinstance(raw, str) else ""}, "t", "habit", required=False, max_len=120)
        if title and title.lower() not in seen:  # the same starter typed twice is kept once
            seen.add(title.lower())
            db.session.add(Habit(
                user_id=user.id, goal_id=goal.id, title=title, description="",
                start_date=today, end_date=None, colour=goal.colour,
            ))
    db.session.commit()
    return overview_response(201, created=goal.id)


@bp.patch("/goals/<int:goal_id>")
@login_required
def update_goal(goal_id: int):
    goal = own_goal(goal_id)
    fields = _fields(body())
    _no_duplicate(goal.user_id, fields["title"], goal.id)
    for key, value in fields.items():
        setattr(goal, key, value)
    for habit in goal.habits:
        habit.colour = goal.colour
    db.session.commit()
    return overview_response()


@bp.patch("/goals/<int:goal_id>/status")
@login_required
def set_goal_status(goal_id: int):
    """{"status": "active" | "paused" | "completed" | "archived"}. keeps every log, unlike delete"""
    goal = own_goal(goal_id)
    status = body().get("status")
    if status not in GOAL_STATUSES:
        raise ApiError("Pick active, paused, completed or archived.", field="status")
    if status in ("active", "paused") and goal.status not in ("active", "paused"):
        count = db.session.scalar(
            select(func.count(Goal.id)).where(Goal.user_id == goal.user_id, Goal.status.in_(("active", "paused")))
        )
        if count >= MAX_GOALS:
            raise ApiError(f"You can hold up to {MAX_GOALS} anchors at once. Complete or archive one first.")
    goal.status = status
    if status == "completed":
        goal.completed_on = goal.completed_on or user_today(current_user())
    elif status in ("active", "paused"):
        goal.completed_on = None
    db.session.commit()
    return overview_response()


@bp.post("/goals/order")
@login_required
def order_goals():
    """{"ids": [3, 1, 2]}: the new order of goals"""
    ids = body().get("ids")
    if not isinstance(ids, list) or not all(isinstance(i, int) for i in ids):
        raise ApiError("Send the goal ids as a list.", field="ids")
    for pos, gid in enumerate(ids):
        own_goal(gid).position = pos
    db.session.commit()
    return overview_response()


@bp.delete("/goals/<int:goal_id>")
@login_required
def delete_goal(goal_id: int):
    db.session.delete(own_goal(goal_id))
    db.session.commit()
    return overview_response()
