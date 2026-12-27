from __future__ import annotations

import re

from sqlalchemy import delete, func, select, update
from sqlalchemy.exc import IntegrityError

from ..auth import ApiError, current_user, login_required
from ..extensions import db
from ..models import Entry, Habit, HabitLog
from ..repository import settle, user_today
from . import body, bp, overview_response, parse_date, text
from .goals import own_goal


def _own_habit(habit_id: int) -> Habit:
    habit = db.session.get(Habit, habit_id)
    if habit is None or habit.user_id != current_user().id:
        raise ApiError("That habit doesn't exist.", 404)
    return habit


def _days(data: dict) -> int:
    """{"days": [0, 2, 4]} (monday = 0) -> a weekday bitmask. missing means every day"""
    raw = data.get("days")
    if raw is None:
        return 127
    if not isinstance(raw, list) or not all(isinstance(d, int) and not isinstance(d, bool) and 0 <= d <= 6 for d in raw):
        raise ApiError("Pick the days of the week for this habit.", field="days")
    if not raw:
        raise ApiError("Pick at least one day of the week.", field="days")
    return sum(1 << d for d in set(raw))


def _int(data: dict, key: str, label: str, lo: int, hi: int) -> int | None:
    raw = data.get(key)
    if raw in (None, ""):
        return None
    if isinstance(raw, bool) or not isinstance(raw, (int, float, str)):
        raise ApiError(f"The {label} needs to be a number.", field=key)
    try:
        number = float(raw)
    except ValueError:
        raise ApiError(f"The {label} needs to be a number.", field=key)
    if number != int(number):
        raise ApiError(f"The {label} needs to be a whole number.", field=key)
    value = int(number)
    if not lo <= value <= hi:
        raise ApiError(f"The {label} needs to be between {lo} and {hi}.", field=key)
    return value


def _remind(data: dict) -> str | None:
    raw = data.get("remind_at")
    if not raw:
        return None
    if not isinstance(raw, str) or not re.fullmatch(r"([01]\d|2[0-3]):[0-5]\d", raw):
        raise ApiError("Pick a reminder time like 08:30.", field="remind_at")
    return raw


def _fields(data: dict) -> dict:
    title = text(data, "title", "title", max_len=120)
    if data.get("goal_id") in (None, ""):
        raise ApiError("Pick the goal this habit builds towards.", field="goal_id")
    goal = own_goal(data.get("goal_id"))
    start = parse_date(data, "start", "start date")
    end = parse_date(data, "end", "end date", required=False)
    if end and end < start:
        raise ApiError("The end date needs to be on or after the start date.", field="end")
    per_week = _int(data, "per_week", "times a week", 1, 6)
    return {
        "per_week": per_week,
        "target": _int(data, "target", "daily target", 1, 100_000),
        "unit": text(data, "unit", "unit", required=False, max_len=24),
        "remind_at": _remind(data),
        "days": 127 if per_week else _days(data),
        "title": title,
        "description": text(data, "notes", "note", required=False, max_len=500),
        "start_date": start,
        "end_date": end,
        "goal_id": goal.id,
        "colour": goal.colour,  # habits wear their goal's colour
    }


@bp.get("/overview")
@login_required
def get_overview():
    return overview_response()


def _no_duplicate(fields: dict, habit_id: int | None = None) -> None:
    """two habits with the same name under one goal can't be told apart anywhere in the app"""
    clash = select(Habit.id).where(
        Habit.goal_id == fields["goal_id"], func.lower(Habit.title) == fields["title"].lower()
    )
    if habit_id is not None:
        clash = clash.where(Habit.id != habit_id)
    if db.session.scalar(clash.limit(1)):
        raise ApiError(f"This goal already has a habit called \u201c{fields['title']}\u201d.", field="title")


@bp.post("/habits")
@login_required
def create_habit():
    fields = _fields(body())
    _no_duplicate(fields)
    settle(current_user())
    last = db.session.scalar(select(func.max(Habit.position)).where(Habit.goal_id == fields["goal_id"]))
    db.session.add(Habit(user_id=current_user().id, position=(last or 0) + 1, **fields))
    db.session.commit()
    return overview_response(201)


@bp.patch("/habits/<int:habit_id>")
@login_required
def update_habit(habit_id: int):
    habit = _own_habit(habit_id)
    settle(current_user())  # finished weeks keep the miles they earned under the old schedule
    data = body()
    fields = _fields(data)
    _no_duplicate(fields, habit.id)
    if fields["goal_id"] != habit.goal_id:  # its logbook moves with it
        db.session.execute(update(Entry).where(Entry.habit_id == habit.id).values(goal_id=fields["goal_id"]))
    for key, value in fields.items():
        setattr(habit, key, value)
    # if the dates got narrower, logs that are now outside them go. that can't be undone, so the
    # app has to come back with drop_logs once the person has said yes
    outside = HabitLog.completed_on < habit.start_date
    if habit.end_date:
        outside = outside | (HabitLog.completed_on > habit.end_date)
    lost = db.session.scalar(select(func.count()).select_from(HabitLog).where(HabitLog.habit_id == habit.id, outside))
    if lost and not data.get("drop_logs"):
        db.session.rollback()
        days = "1 logged day falls" if lost == 1 else f"{lost} logged days fall"
        raise ApiError(f"{days} outside the new dates and would be deleted for good, along with the depth earned.", 409, "history")
    db.session.execute(delete(HabitLog).where(HabitLog.habit_id == habit.id, outside))
    db.session.commit()
    return overview_response()


@bp.delete("/habits/<int:habit_id>")
@login_required
def delete_habit(habit_id: int):
    habit = _own_habit(habit_id)
    settle(current_user())
    db.session.execute(update(Entry).where(Entry.habit_id == habit.id, Entry.status == "saved").values(habit_title=habit.title))
    db.session.delete(habit)
    db.session.commit()
    return overview_response()


def _commit_log() -> None:
    """a double tap can send the same tick twice at once. the day is only stored once, so the second is a no-op"""
    try:
        db.session.commit()
    except IntegrityError:
        db.session.rollback()


@bp.put("/habits/<int:habit_id>/logs/<day>")
@login_required
def set_log(habit_id: int, day: str):
    """{"done": true} ticks the day, {"done": false} unticks it"""
    habit = _own_habit(habit_id)
    on = parse_date({"day": day}, "day", "day")
    if on > user_today(current_user()):
        raise ApiError("You can't log a day that hasn't happened yet.")
    if on < habit.start_date or (habit.end_date and on > habit.end_date):
        raise ApiError("That day is outside this habit's dates.")
    settle(current_user())  # an old day can still be ticked for depth, but its week's miles are fixed
    data = body()
    existing = db.session.scalar(
        select(HabitLog).where(HabitLog.habit_id == habit.id, HabitLog.completed_on == on)
    )
    if "amount" in data and habit.target:
        # quantity habits: {"amount": 12}. 0 clears the day, the target or more holds it
        amount = _int(data, "amount", "amount", 0, 1_000_000) or 0
        if amount == 0:
            if existing is not None:
                db.session.delete(existing)
        elif existing is None:
            db.session.add(HabitLog(habit_id=habit.id, completed_on=on, amount=amount))
        else:
            existing.amount = amount
        _commit_log()
        return overview_response()
    done = bool(data.get("done"))
    if done and existing is None:
        db.session.add(HabitLog(habit_id=habit.id, completed_on=on, amount=habit.target))
    elif done and existing is not None and habit.target and (existing.amount or 0) < habit.target:
        existing.amount = habit.target  # ticking a partial day fills it up
    elif not done and existing is not None:
        db.session.delete(existing)
    _commit_log()
    return overview_response()


@bp.post("/habits/order")
@login_required
def order_habits():
    """{"ids": [3, 1, 2]}: the new order of habits (within their goals)"""
    ids = body().get("ids")
    if not isinstance(ids, list) or not all(isinstance(i, int) for i in ids):
        raise ApiError("Send the habit ids as a list.", field="ids")
    for pos, hid in enumerate(ids):
        _own_habit(hid).position = pos
    db.session.commit()
    return overview_response()
