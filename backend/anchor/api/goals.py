from __future__ import annotations

from datetime import date, timedelta

from sqlalchemy import delete, func, select

from ..auth import ApiError, current_user, login_required
from ..extensions import db
from ..models import ANCHOR_STYLES, GOAL_STATUSES, LOCKED_ANCHORS, AnchorUnlock, Entry, Goal, Habit, Pause
from ..repository import build_overview, rest, resume, settle, user_today
from ..services import voyage
from . import body, bp, colour, overview_response, parse_date, text

MAX_GOALS = 12
MAX_STARTER_HABITS = 5
BACKDATE_DAYS = 14  # how far back a pause can start, for days already missed
MAX_PAUSE_DAYS = 365


def own_goal(goal_id) -> Goal:
    try:
        goal = db.session.get(Goal, min(int(goal_id), 2**31 - 1))
    except (TypeError, ValueError):
        goal = None
    if goal is None or goal.user_id != current_user().id:
        raise ApiError("That goal doesn't exist.", 404, field="goal_id")
    return goal


def _fields(data: dict, goal: Goal | None = None) -> dict:
    style = data.get("style") or "classic"
    if style not in ANCHOR_STYLES:
        raise ApiError("Pick one of the anchor designs.", field="style")
    if style in LOCKED_ANCHORS and (goal is None or goal.style != style):
        earned = select(AnchorUnlock.id).where(AnchorUnlock.user_id == current_user().id, AnchorUnlock.style == style)
        if db.session.scalar(earned) is None:
            what, need = LOCKED_ANCHORS[style]
            how = "weeks on course in one goal" if what == "weeks" else "days with a logbook entry"
            raise ApiError(f"That anchor unlocks after {need} {how}.", field="style")
    return {
        "title": text(data, "title", "goal", max_len=80),
        "identity": text(data, "identity", "line about who you're becoming", required=False, max_len=160),
        "style": style,
        "colour": colour(data),
        **_target(data, goal),
    }


def _target(data: dict, goal: Goal | None) -> dict:
    """the finish line, only when it was sent. one that has already passed can stay as it is"""
    if "target_on" not in data:
        return {}
    day = parse_date(data, "target_on", "finish line", required=False)
    today = user_today(current_user())
    if day and day != (goal and goal.target_on) and not today < day <= today + timedelta(days=3653):
        raise ApiError("Pick a finish line between tomorrow and ten years from now.", field="target_on")
    return {"target_on": day}


def _hand_back_laurel(goal: Goal, today: date) -> None:
    """a goal made active again the day it was completed: that was a change of mind"""
    if goal.laurel_on == today:
        goal.laurel_on = None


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
    goal = Goal(user_id=user.id, position=(last or 0) + 1, start_miles=0, **fields)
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
    fields = _fields(body(), goal)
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
    today = user_today(current_user())
    settle(current_user())
    if status == "active":
        resume(goal, today)
    elif goal.status == "active":
        rest(goal, today)
    elif goal.status == "paused" and status != "paused":
        # finishing a goal that was on a pause with an end date: it doesn't wake up again
        resume(goal, today)
        rest(goal, today)
    goal.status = status
    if status == "completed":
        goal.completed_on = goal.completed_on or user_today(current_user())
    elif status in ("active", "paused"):
        goal.completed_on = None
        _hand_back_laurel(goal, today)
    db.session.commit()
    return overview_response()


@bp.post("/goals/pause")
@login_required
def pause_goals():
    """{"goal_ids": [1, 2], "from": "...", "until": "..." or null}: rest goals for some days.

    from can be up to two weeks back, for an illness or a trip that already happened. until is
    the day they pick up again. when that's today or earlier the days are excused and the goals
    simply stay active; with no until they rest until someone resumes them
    """
    user = current_user()
    data = body()
    ids = data.get("goal_ids")
    if not isinstance(ids, list) or not ids or not all(isinstance(i, int) for i in ids):
        raise ApiError("Pick at least one goal to pause.", field="goal_ids")
    today = user_today(user)
    start = parse_date(data, "from", "first day")
    until = parse_date(data, "until", "day you're back", required=False)
    if not today - timedelta(days=BACKDATE_DAYS) <= start <= today:
        raise ApiError(f"A pause can start today or up to {BACKDATE_DAYS} days ago.", field="from")
    if until and until <= start:
        raise ApiError("The day you're back needs to be after the first day.", field="until")
    if until and until > today + timedelta(days=MAX_PAUSE_DAYS):
        raise ApiError("Pick a day within the next year, or leave it empty.", field="until")
    goals = [own_goal(i) for i in dict.fromkeys(ids)]
    if any(g.status not in ("active", "paused") for g in goals):
        raise ApiError("Only goals you're working on can be paused.", field="goal_ids")
    settle(user)
    for goal in goals:
        past = until is not None and until <= today
        if not past:
            resume(goal, today)  # a new pause replaces the one it was in
            goal.status = "paused"
        rest(goal, start, until)
    db.session.commit()
    return overview_response()


@bp.put("/goals/<int:goal_id>/rest")
@login_required
def restore_rest(goal_id: int):
    """{"status": ..., "completed_on": ..., "pauses": [[from, until or null], ...]}

    puts a goal back the way it was: Undo after a pause or a status change
    """
    user = current_user()
    goal = own_goal(goal_id)
    data = body()
    status = data.get("status")
    if status not in GOAL_STATUSES:
        raise ApiError("Pick active, paused, completed or archived.", field="status")
    today = user_today(user)
    bad = ApiError("Those pause dates aren't valid.", field="pauses")
    raw = data.get("pauses")
    if not isinstance(raw, list) or len(raw) > 500:
        raise bad
    pauses = []
    for item in raw:
        try:
            start, until = item
            start = date.fromisoformat(start)
            until = date.fromisoformat(until) if until else None
        except (TypeError, ValueError):
            raise bad
        if start > today or (until and until <= start):
            raise bad
        if status == "active" and (until is None or until > today):
            raise bad
        pauses.append(Pause(goal_id=goal.id, start=start, until=until))
    done = parse_date(data, "completed_on", "finish date", required=False)
    settle(user)
    db.session.execute(delete(Pause).where(Pause.goal_id == goal.id))
    db.session.add_all(pauses)
    goal.status = status
    goal.completed_on = done if status in ("completed", "archived") else None
    if status in ("active", "paused"):
        _hand_back_laurel(goal, today)
    db.session.commit()
    return overview_response()


@bp.put("/goals/<int:goal_id>/then-now")
@login_required
def set_then_now(goal_id: int):
    """{"then": entry id, "now": entry id}: two logbook photos to show side by side, or nulls to stop"""
    goal = own_goal(goal_id)
    data = body()
    ids = [data.get("then"), data.get("now")]
    if ids != [None, None]:
        if not all(type(i) is int and 0 < i < 2**31 for i in ids) or ids[0] == ids[1]:
            raise ApiError("Pick two different photos.")
        found = db.session.scalar(select(func.count(Entry.id)).where(
            Entry.id.in_(ids), Entry.goal_id == goal.id, Entry.kind == "photo", Entry.status == "saved"))
        if found != 2:
            raise ApiError("Pick two photos from this goal's logbook.")
    goal.then_id, goal.now_id = ids
    db.session.commit()
    return overview_response()


@bp.put("/goals/<int:goal_id>/mastery")
@login_required
def set_mastery(goal_id: int):
    """{"finish": 2, "wake": 0, "masthead": null}: what its boat wears. a level it has earned, 0 for none,
    or null to always wear the best one. tracks that aren't sent stay as they are"""
    goal = own_goal(goal_id)
    data = body()
    picks = {track: data[track] for track in voyage.MASTERY if track in data}
    if not picks or not all(v is None or (type(v) is int and 0 <= v <= 3) for v in picks.values()):
        raise ApiError("Pick a finish, a wake or a masthead.")
    now = next(g for g in build_overview(current_user())["goals"] if g["id"] == goal.id)["mastery"]
    for track, level in picks.items():
        if level and level > now[track]["earned"]:
            raise ApiError("Your boat hasn't earned that yet.", field=track)
        setattr(goal, track, level)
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
    from .entries import doom, drop_doomed, file_keys

    goal = own_goal(goal_id)
    doom(file_keys(Entry.goal_id == goal.id))
    db.session.delete(goal)
    db.session.commit()
    drop_doomed()
    return overview_response()
