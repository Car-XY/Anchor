"""db queries -> the plain dataclasses that services/metrics.py uses"""
from __future__ import annotations

from collections import defaultdict
from datetime import date, datetime
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from sqlalchemy import select

from .extensions import db
from .models import Goal, Habit, HabitLog, Reflection, User
from .services.metrics import GoalData, HabitData, ReflectionData, overview


def user_now(user: User) -> datetime:
    try:
        return datetime.now(ZoneInfo(user.timezone or "UTC"))
    except (ZoneInfoNotFoundError, ValueError):
        return datetime.now(ZoneInfo("UTC"))


def user_today(user: User) -> date:
    """today's date for the user (railway runs in UTC so date.today() is wrong at night)"""
    return user_now(user).date()


def load_goals(user_id: int) -> list[GoalData]:
    rows = db.session.scalars(
        select(Goal).where(Goal.user_id == user_id).order_by(Goal.position, Goal.id)
    ).all()
    return [
        GoalData(
            id=g.id, title=g.title, identity=g.identity or "", style=g.style, color=g.colour,
            status=g.status or "active", completed_on=g.completed_on,
        )
        for g in rows
    ]


def load_habits(user_id: int, goals: list[GoalData] | None = None) -> list[HabitData]:
    habits = db.session.scalars(
        select(Habit).where(Habit.user_id == user_id).order_by(Habit.id)
    ).all()
    colours = {g.id: g.color for g in goals or []}
    active = {g.id: g.status == "active" for g in goals or []}
    targets = {h.id: h.target for h in habits}
    done: dict[int, set[date]] = defaultdict(set)
    amounts: dict[int, dict[date, int]] = defaultdict(dict)
    # all logs in one query (the old version did one query per habit)
    rows = db.session.execute(
        select(HabitLog.habit_id, HabitLog.completed_on, HabitLog.amount)
        .join(Habit, Habit.id == HabitLog.habit_id)
        .where(Habit.user_id == user_id)
    )
    for habit_id, day, amount in rows:
        target = targets.get(habit_id)
        if amount is not None:
            amounts[habit_id][day] = amount
        # a quantity habit is only held once the amount reaches its target
        if amount is None or not target or amount >= target:
            done[habit_id].add(day)
    return [
        HabitData(
            id=h.id,
            title=h.title,
            notes=h.description or "",
            start=h.start_date,
            end=h.end_date,
            # habits wear their goal's colour
            color=colours.get(h.goal_id, h.colour),
            done=done[h.id],
            goal_id=h.goal_id,
            days=h.days if h.days is not None else 127,
            per_week=h.per_week,
            target=h.target,
            unit=h.unit or "",
            amounts=amounts[h.id],
            active=active.get(h.goal_id, True),
            remind_at=h.remind_at,
            position=h.position or 0,
        )
        for h in habits
    ]


def load_reflections(user_id: int) -> list[ReflectionData]:
    rows = db.session.scalars(
        select(Reflection)
        .where(Reflection.user_id == user_id)
        .order_by(Reflection.entry_date.desc(), Reflection.id.desc())
    ).all()
    return [
        ReflectionData(
            id=r.id, title=r.title, day=r.entry_date, content=r.content, mood=r.mood,
            tags=[t for t in (r.tags or "").split(",") if t],
        )
        for r in rows
    ]


def build_overview(user: User) -> dict:
    goals = load_goals(user.id)
    return overview(load_habits(user.id, goals), load_reflections(user.id), user_today(user), goals)
