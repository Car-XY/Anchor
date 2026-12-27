"""db queries -> the plain dataclasses that services/metrics.py uses"""
from __future__ import annotations

from collections import defaultdict
from datetime import date, datetime, timedelta
from math import ceil
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from sqlalchemy import exists, func, select, update
from sqlalchemy.exc import IntegrityError

from .extensions import db
from .models import LOCKED_ANCHORS, AnchorUnlock, Entry, Goal, GoalWeek, Habit, HabitLog, Pause, Reflection, User, Waypoint, as_utc
from .services import voyage
from .services.metrics import GoalData, HabitData, ReflectionData, holds, metres, overview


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
            status=g.status or "active", completed_on=g.completed_on, target_on=g.target_on,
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
    pauses: dict[int, list[tuple[date, date | None]]] = defaultdict(list)
    for p in db.session.scalars(
        select(Pause).join(Goal, Goal.id == Pause.goal_id).where(Goal.user_id == user_id).order_by(Pause.start)
    ):
        pauses[p.goal_id].append((p.start, p.until))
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
    entries: dict[int, list[tuple[date, int]]] = defaultdict(list)
    entry_days: dict[int, dict[date, int]] = defaultdict(lambda: defaultdict(int))
    for habit_id, day, kind, counts, status in db.session.execute(
        select(Entry.habit_id, Entry.day, Entry.kind, Entry.counts, Entry.status)
        .where(Entry.user_id == user_id, Entry.habit_id.is_not(None), Entry.status != "pending")
    ):
        if counts:  # deleted ones too: deleting a photo doesn't take its miles back
            entries[habit_id].append((day, voyage.ENTRY_MILES[kind]))
        if status == "saved":
            entry_days[habit_id][day] += 1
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
            pauses=pauses[h.goal_id],
            remind_at=h.remind_at,
            position=h.position or 0,
            entries=entries[h.id],
            entry_days=entry_days[h.id],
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


def _tidy_pauses(user: User, today: date) -> None:
    """ends pauses that had an end date, and gives goals rested before pauses had dates one"""
    rows = defaultdict(list)
    for p in db.session.scalars(select(Pause).join(Goal, Goal.id == Pause.goal_id).where(Goal.user_id == user.id)):
        rows[p.goal_id].append(p)
    changed = False
    resting = [
        g for g in db.session.scalars(select(Goal).where(Goal.user_id == user.id, Goal.status != "active"))
        if not any(p.until is None or p.until > today for p in rows[g.id])
    ]
    last_log = dict(db.session.execute(
        select(Habit.goal_id, func.max(HabitLog.completed_on)).join(HabitLog, HabitLog.habit_id == Habit.id)
        .where(Habit.user_id == user.id).group_by(Habit.goal_id)
    ).all()) if resting else {}
    for goal in resting:
        changed = True
        if goal.status == "paused" and rows[goal.id]:
            goal.status = "active"  # its pause had an end date, and that day has come
        else:
            # nobody wrote down when it stopped, so take the day after it was last logged
            start = goal.completed_on or (last_log[goal.id] + timedelta(days=1) if goal.id in last_log else today)
            db.session.add(Pause(goal_id=goal.id, start=min(start, today)))
    if changed:
        db.session.commit()


def rest(goal: Goal, start: date, until: date | None = None) -> None:
    """stop the clock on a goal from start. until is the day it picks up again, None = open"""
    db.session.add(Pause(goal_id=goal.id, start=start, until=until))


def resume(goal: Goal, today: date) -> None:
    """end whatever pause a goal is in"""
    for p in db.session.scalars(select(Pause).where(Pause.goal_id == goal.id)):
        if p.until is None or p.until > today:
            if p.start >= today:
                db.session.delete(p)  # paused and resumed on the same day: it never happened
            else:
                p.until = today


def settle(user: User) -> None:
    """writes down every finished week that hasn't been yet. nothing runs on a timer, so this
    happens when the overview loads and right before anything that could change an old week"""
    today = user_today(user)
    _tidy_pauses(user, today)
    last = voyage.last_settled(today)
    goals = db.session.scalars(select(Goal).where(Goal.user_id == user.id)).all()
    newest = dict(db.session.execute(
        select(GoalWeek.goal_id, func.max(GoalWeek.monday)).where(GoalWeek.goal_id.in_([g.id for g in goals])).group_by(GoalWeek.goal_id)
    ).all())
    behind = [g for g in goals if g.start_miles is None or newest.get(g.id, date.min) < last]
    if not behind:
        return
    marks = Marks(user.id)
    by_goal = defaultdict(list)
    for h in load_habits(user.id, load_goals(user.id)):
        by_goal[h.goal_id].append(h)
    try:
        for goal in behind:
            habits = by_goal[goal.id]
            first = _first_week(user, goal, habits, newest.get(goal.id))
            before = _weeks_on_course(goal.id)
            weeks = voyage.sail(habits, first, last, before)
            due = marks.pay(goal.id, first)
            db.session.add_all(
                GoalWeek(goal_id=goal.id, monday=w.monday, due=w.due, held=w.held, on_course=w.on_course,
                         miles=w.miles, bonus=w.bonus, waypoint=due[w.monday][1] if w.monday in due else 0)
                for w in weeks
            )
            for w in weeks:
                if w.monday in due:
                    wid, worth = due[w.monday]
                    db.session.execute(update(Waypoint).where(Waypoint.id == wid).values(paid_week=w.monday, miles=worth))
            if goal.start_miles is None:
                # the same live weeks later loads will count: with nothing settled they start at its creation
                live_from = last + timedelta(days=7) if weeks else _made(user, goal)
                live = voyage.sail(habits, live_from, voyage.monday_of(today),
                                   before + sum(w.on_course for w in weeks))
                earned = sum(w.miles + w.bonus for w in [*weeks, *live])
                goal.start_miles = max(0, ceil(metres(holds(habits)) - earned))
        db.session.commit()
    except IntegrityError:
        db.session.rollback()  # another request settled the same weeks first


class Marks:
    """a person's waypoints, and which week each one is paid in (voyage.pay_waypoints)"""

    def __init__(self, user_id: int):
        on_it = Entry.waypoint_id == Waypoint.id
        has_file = exists().where(on_it, Entry.kind != "note", Entry.counts, Entry.status != "pending")
        entries = select(func.count()).where(on_it, Entry.status == "saved").scalar_subquery()
        self.rows = defaultdict(list)
        for row in db.session.execute(
            select(Waypoint, has_file, entries).join(Goal, Goal.id == Waypoint.goal_id)
            .where(Goal.user_id == user_id).order_by(Waypoint.id)
        ):
            self.rows[row[0].goal_id].append(row)
        self.paid = {gid: (last, n) for gid, last, n in db.session.execute(
            select(GoalWeek.goal_id, func.max(GoalWeek.monday), func.count()).join(Goal, Goal.id == GoalWeek.goal_id)
            .where(Goal.user_id == user_id, GoalWeek.waypoint > 0).group_by(GoalWeek.goal_id)
        )}

    def pay(self, goal_id: int, first: date) -> dict[date, tuple[int, int]]:
        reached = [(w.id, w.reached_on, has_file) for w, has_file, _ in self.rows[goal_id] if w.reached_on and not w.paid_week]
        return voyage.pay_waypoints(reached, first, *self.paid.get(goal_id, (None, 0)))

    def reached(self, goal_id: int) -> int:
        """how many were ever reached: the paid ones count for good, even deleted ones"""
        return self.paid.get(goal_id, (None, 0))[1] + sum(bool(w.reached_on and not w.paid_week) for w, _, _ in self.rows[goal_id])

    def add_to(self, g: GoalData, due: dict[date, tuple[int, int]]) -> None:
        pays = {wid: (monday, worth) for monday, (wid, worth) in due.items()}
        g.waypoints_left = max(0, voyage.MAX_WAYPOINTS - self.paid.get(g.id, (None, 0))[1] - len(due))
        for w, _, entries in self.rows[g.id]:
            monday, worth = (w.paid_week, w.miles) if w.paid_week else pays.get(w.id, (None, 0))
            g.waypoints.append({
                "id": w.id, "title": w.title, "reached_on": w.reached_on.isoformat() if w.reached_on else None,
                # pays: the monday of the week its miles land in, which is later when others came first
                "miles": worth, "pays": monday.isoformat() if monday else None, "settled": w.paid_week is not None,
                "entries": entries,
            })


def _made(user: User, goal: Goal) -> date:
    """the monday of the week a goal was created"""
    return voyage.monday_of(as_utc(goal.created_at).astimezone(user_now(user).tzinfo).date())


def _first_week(user: User, goal: Goal, habits: list[HabitData], newest: date | None) -> date:
    if newest:
        return newest + timedelta(days=7)
    made = _made(user, goal)
    if goal.start_miles is None:  # from before miles existed: count everything it ever logged
        made = min([made, *(h.start for h in habits), *(d for h in habits for d in h.done)])
    return voyage.monday_of(made)


def _weeks_on_course(goal_id: int) -> int:
    return db.session.scalar(
        select(func.count(GoalWeek.id)).where(GoalWeek.goal_id == goal_id, GoalWeek.on_course)
    )


def _add_voyages(user: User, goals: list[GoalData], habits: list[HabitData], today: date) -> None:
    rows = {
        gid: (miles, weeks, newest)
        for gid, miles, weeks, newest in db.session.execute(
            select(
                GoalWeek.goal_id, func.sum(GoalWeek.miles + GoalWeek.bonus + GoalWeek.waypoint),
                func.count().filter(GoalWeek.on_course), func.max(GoalWeek.monday),
            ).join(Goal, Goal.id == GoalWeek.goal_id).where(Goal.user_id == user.id).group_by(GoalWeek.goal_id)
        )
    }
    models = {g.id: g for g in db.session.scalars(select(Goal).where(Goal.user_id == user.id))}
    marks = Marks(user.id)
    # deleted entries keep their day, the same as they keep their miles
    entry_days = dict(db.session.execute(
        select(Entry.goal_id, func.count(Entry.day.distinct()))
        .where(Entry.user_id == user.id, Entry.status != "pending").group_by(Entry.goal_id)
    ).all())
    earned = []
    for g in goals:
        own = [h for h in habits if h.goal_id == g.id]
        miles, weeks, newest = rows.get(g.id, (0, 0, None))
        first = _first_week(user, models[g.id], own, newest)
        live = voyage.sail(own, first, voyage.monday_of(today), weeks)
        goal = models[g.id]
        due = marks.pay(g.id, first)
        g.voyage = voyage.payload((goal.start_miles or 0) + miles, weeks, live, today, due)
        g.laurel_on = goal.laurel_on
        # archived after it was completed still counts
        if g.laurel_on is None and goal.completed_on and goal.status in ("completed", "archived") and g.voyage["weeks"] >= voyage.LAUREL_WEEKS:
            g.laurel_on = today
            earned.append(g.id)
        if g.laurel_on:
            g.voyage["miles"] += voyage.LAUREL_MILES
        marks.add_to(g, due)
        have = {"finish": g.voyage["weeks"], "wake": entry_days.get(g.id, 0), "masthead": marks.reached(g.id)}
        g.mastery = voyage.mastery(have, {track: getattr(goal, track) for track in have})
    if earned:  # checked again in the same step, in case it was just made active somewhere else
        db.session.execute(update(Goal).where(
            Goal.id.in_(earned), Goal.laurel_on.is_(None), Goal.status.in_(("completed", "archived"))).values(laurel_on=today))
        db.session.commit()


def _add_then_now(user: User, goals: dict[int, GoalData]) -> None:
    from .api.entries import entry_dict  # the api imports this file

    for goal in db.session.scalars(select(Goal).where(Goal.user_id == user.id, Goal.then_id.is_not(None), Goal.now_id.is_not(None))):
        pair = [db.session.get(Entry, i) for i in (goal.then_id, goal.now_id)]
        if all(e and e.goal_id == goal.id and e.status == "saved" and e.kind == "photo" for e in pair):
            goals[goal.id].then_now = [entry_dict(e) for e in pair]


def _anchors(user: User, goals: list[GoalData], today: date) -> list[dict]:
    """the anchors that have to be earned, unlocking any that just were"""
    have = {u.style for u in db.session.scalars(select(AnchorUnlock).where(AnchorUnlock.user_id == user.id))}
    days = select(func.count(Entry.day.distinct())).where(Entry.user_id == user.id, Entry.status != "pending")
    best = {"weeks": max((g.voyage["weeks"] for g in goals), default=0), "days": db.session.scalar(days)}
    fresh = [s for s, (what, need) in LOCKED_ANCHORS.items() if best[what] >= need and s not in have]
    if fresh:
        try:
            db.session.add_all(AnchorUnlock(user_id=user.id, style=s, earned_on=today) for s in fresh)
            db.session.commit()
        except IntegrityError:
            db.session.rollback()
        have.update(fresh)
    return [
        {"style": s, "unlocked": s in have, "what": what, "need": need, "have": min(best[what], need)}
        for s, (what, need) in LOCKED_ANCHORS.items()
    ]


def build_overview(user: User) -> dict:
    settle(user)
    today = user_today(user)
    goals = load_goals(user.id)
    habits = load_habits(user.id, goals)
    _add_voyages(user, goals, habits, today)
    by_id = {g.id: g for g in goals}
    for p in db.session.scalars(
        select(Pause).join(Goal, Goal.id == Pause.goal_id).where(Goal.user_id == user.id).order_by(Pause.start)
    ):
        g = by_id[p.goal_id]
        g.pauses.append((p.start, p.until))
        if g.status == "paused" and p.until and p.until > today:
            g.paused_until = p.until
    for goal_id, count in db.session.execute(
        select(Entry.goal_id, func.count()).where(Entry.user_id == user.id, Entry.status == "saved").group_by(Entry.goal_id)
    ):
        by_id[goal_id].entries = count
    _add_then_now(user, by_id)
    from .api.entries import logbook_summary  # the api imports this file

    return {**overview(habits, load_reflections(user.id), today, goals), "anchors": _anchors(user, goals, today), "logbook": logbook_summary(user.id)}
