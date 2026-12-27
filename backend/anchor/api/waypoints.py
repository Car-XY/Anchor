"""waypoints: up to eight checkpoints someone writes for a goal. what they pay is in services/voyage.py"""
from __future__ import annotations

from sqlalchemy import func, select, update

from ..auth import ApiError, current_user, login_required
from ..extensions import db
from ..models import Entry, Goal, Waypoint
from ..repository import settle, user_today
from ..services.voyage import MAX_WAYPOINTS
from . import body, bp, overview_response, parse_date, text
from .goals import own_goal


def own_waypoint(waypoint_id) -> Waypoint:
    ok = type(waypoint_id) is int and 0 < waypoint_id < 2**31
    waypoint = db.session.get(Waypoint, waypoint_id) if ok else None
    if waypoint is None or db.session.get(Goal, waypoint.goal_id).user_id != current_user().id:
        raise ApiError("That waypoint doesn't exist.", 404)
    return waypoint


@bp.post("/goals/<int:goal_id>/waypoints")
@login_required
def create_waypoint(goal_id: int):
    """{"title"}"""
    goal = own_goal(goal_id)
    title = text(body(), "title", "waypoint", max_len=120)
    db.session.scalar(select(Goal.id).where(Goal.id == goal.id).with_for_update())
    if db.session.scalar(select(func.count(Waypoint.id)).where(Waypoint.goal_id == goal.id)) >= MAX_WAYPOINTS:
        raise ApiError(f"A goal can have {MAX_WAYPOINTS} waypoints. Delete one to make room.", field="title")
    waypoint = Waypoint(goal_id=goal.id, title=title)
    db.session.add(waypoint)
    db.session.commit()
    return overview_response(201, created=waypoint.id)


@bp.patch("/waypoints/<int:waypoint_id>")
@login_required
def update_waypoint(waypoint_id: int):
    """{"title"} and/or {"reached": true | false}. reached_on is the date it had, when Undo puts it back"""
    waypoint = own_waypoint(waypoint_id)
    data = body()
    title = text(data, "title", "waypoint", max_len=120) if "title" in data else None
    user = current_user()
    settle(user)
    if title:
        waypoint.title = title
    if data.get("reached") is True:
        today = user_today(user)
        day = parse_date(data, "reached_on", "date it was reached", required=False) or today
        if day > today:
            raise ApiError("That day hasn't happened yet.")
        waypoint.reached_on = waypoint.reached_on or day
    elif data.get("reached") is False:
        waypoint.reached_on = None
    db.session.commit()
    return overview_response()


@bp.delete("/waypoints/<int:waypoint_id>")
@login_required
def delete_waypoint(waypoint_id: int):
    """its logbook entries stay, under the name it had"""
    waypoint = own_waypoint(waypoint_id)
    settle(current_user())
    db.session.execute(
        update(Entry).where(Entry.waypoint_id == waypoint.id, Entry.status == "saved").values(habit_title=waypoint.title, waypoint_id=None)
    )
    db.session.delete(waypoint)
    db.session.commit()
    return overview_response()
