"""streaks, hold rates, depth and the sea state.

no db or flask in here so it's easy to test. used by the api, the companion and the cli.

goals are who you want to be, habits are how you get there. every habit you hold
drops that goal's anchor METRES_PER_HOLD deeper, and the depth passes through the
real ocean zones on the way down.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date, timedelta
from math import ceil
from typing import Iterable

# % of due habits held over the last 7 days
CALM_AT = 0.75
OPEN_AT = 0.45
TIMELINE_DAYS = 400  # timeline only needs about a year of logs

METRES_PER_HOLD = 10
EVERY_DAY = 0b1111111  # weekday bitmask, bit 0 = Monday ... bit 6 = Sunday
# (key, name, starts at metres). the real ocean zones
ZONES = (
    ("sunlight", "Sunlight zone", 0),
    ("twilight", "Twilight zone", 200),
    ("midnight", "Midnight zone", 1000),
    ("abyss", "Abyss", 4000),
    ("trenches", "Trenches", 6000),
)
CHALLENGER_DEEP = 10935  # the deepest point we know of, the last milestone


@dataclass
class HabitData:
    id: int
    title: str
    notes: str
    start: date
    end: date | None
    color: str
    done: set[date] = field(default_factory=set)
    goal_id: int | None = None
    days: int = EVERY_DAY  # which weekdays it's scheduled on
    per_week: int | None = None  # flexible: this many times a week, any days
    target: int | None = None  # quantity target ("20 pages"); less gets partial credit
    unit: str = ""
    amounts: dict[date, int] = field(default_factory=dict)  # logged amounts, held or partial
    active: bool = True  # False while its goal is paused, completed or archived
    # when its goal was paused: (first day, day it resumed), the second None while it still is
    pauses: list[tuple[date, date | None]] = field(default_factory=list)
    remind_at: str | None = None
    position: int = 0
    entries: list[tuple[date, int]] = field(default_factory=list)  # logbook entries: (day, miles it's worth)
    entry_days: dict[date, int] = field(default_factory=dict)  # how many are in the logbook for a day

    def in_range(self, day: date) -> bool:
        return self.start <= day and (self.end is None or day <= self.end)

    def paused_on(self, day: date) -> bool:
        return any(a <= day and (b is None or day < b) for a, b in self.pauses)

    def scheduled(self, day: date) -> bool:
        """one of its weekdays (habits on set days only)"""
        return bool(self.days >> day.weekday() & 1)

    def partial(self, day: date) -> float:
        """0..1 credit for a day that wasn't fully held (quantity habits only)"""
        if day in self.done or not self.target:
            return 0.0
        return min(1.0, self.amounts.get(day, 0) / self.target)

    def week_done(self, day: date) -> int:
        """times held in day's week (monday to sunday) up to and including day"""
        monday = day - timedelta(days=day.weekday())
        return sum(1 for k in range(day.weekday() + 1) if monday + timedelta(days=k) in self.done)

    def is_due(self, day: date) -> bool:
        """inside its dates and on one of its weekdays. other days are rest days.

        a flexible habit (per_week) is only due once it can't be skipped any more: when the
        times still needed this week fill every day that's left. so 3 a week held on mon, wed
        and fri never has a missed day, but holding it zero times shows misses on fri, sat, sun
        """
        if not self.in_range(day) or self.paused_on(day):
            return False
        if not self.active and not self.pauses:
            return False
        if self.per_week:
            if day in self.done:
                return True
            monday = day - timedelta(days=day.weekday())
            before = sum(1 for k in range(day.weekday()) if monday + timedelta(days=k) in self.done)
            # a week that was partly paused asks for its share of the count
            paused = sum(1 for k in range(7) if self.paused_on(monday + timedelta(days=k)))
            needed = ceil(self.per_week * (7 - paused) / 7) - before
            if needed <= 0:
                return False
            last = monday + timedelta(days=6)
            if self.end and self.end < last:
                last = self.end
            return needed >= (last - day).days + 1
        return self.scheduled(day)


def weekdays(mask: int) -> list[int]:
    """bitmask -> [0..6], monday first"""
    return [i for i in range(7) if mask >> i & 1]


@dataclass
class GoalData:
    id: int
    title: str
    identity: str = ""
    style: str = "classic"
    color: str = "#5EC8E5"
    status: str = "active"
    completed_on: date | None = None
    paused_until: date | None = None  # the day a pause with an end date finishes
    pauses: list[tuple[date, date | None]] = field(default_factory=list)
    entries: int = 0  # in its logbook
    target_on: date | None = None
    laurel_on: date | None = None
    waypoints: list[dict] = field(default_factory=list)
    waypoints_left: int = 0  # how many more can still earn miles
    then_now: list[dict] | None = None  # two logbook photos, as the logbook sends them
    voyage: dict | None = None  # miles and weeks on course (services/voyage.py)
    mastery: dict | None = None  # what its boat wears on top of its tier


@dataclass
class ReflectionData:
    id: int
    title: str
    day: date
    content: str
    mood: int | None = None
    tags: list[str] = field(default_factory=list)


def streak(habit: HabitData, today: date) -> int:
    """scheduled days in a row that were held, ending today.

    if today isn't ticked yet, count from yesterday instead. the old version
    started at today, so every streak showed 0 until you logged something.
    rest days (weekdays the habit isn't scheduled on) are skipped, so they never
    break a streak, and a rest day that got done anyway counts as a bonus
    """
    day = today if today in habit.done or not habit.is_due(today) else today - timedelta(days=1)
    count = 0
    while day >= habit.start:
        if day in habit.done:
            count += 1
        elif habit.is_due(day):
            break
        day -= timedelta(days=1)
    return count


def longest_streak(habit: HabitData) -> int:
    if not habit.done:
        return 0
    best = run = 0
    day, last = min(habit.start, min(habit.done)), max(habit.done)
    while day <= last:
        if day in habit.done:
            run += 1
            best = max(best, run)
        elif habit.is_due(day):
            run = 0
        day += timedelta(days=1)
    return best


def hold_rate(habits: Iterable[HabitData], today: date, days: int) -> float | None:
    """fraction of due habit-days that got done in the last `days` days.

    today only counts once it's done. None if nothing was due
    """
    habits = list(habits)
    due = held = 0
    for offset in range(days):
        day = today - timedelta(days=offset)
        for h in habits:
            if not h.is_due(day):
                continue
            done = day in h.done
            if offset == 0 and not done:
                continue
            due += 1
            held += done
    return held / due if due else None


def days_counted(habits: Iterable[HabitData], today: date, days: int) -> int:
    """how many of the last `days` days actually had something due (and so count towards the sea)"""
    habits = list(habits)
    n = 0
    for offset in range(days):
        day = today - timedelta(days=offset)
        due = [h for h in habits if h.is_due(day)]
        if offset == 0:
            due = [h for h in due if day in h.done]
        n += bool(due)
    return n


def sea_state(rate: float | None) -> str:
    if rate is None or rate >= CALM_AT:
        return "calm"
    return "open" if rate >= OPEN_AT else "storm"


def holds(habits: Iterable[HabitData], since: date | None = None) -> float:
    """habits held, counting partial days (quantity habits) as a fraction"""
    total = 0.0
    for h in habits:
        total += sum(1 for d in h.done if since is None or d >= since)
        if h.target:
            total += sum(h.partial(d) for d in h.amounts if since is None or d >= since)
    return total


def metres(n: float) -> int:
    return int(round(n * METRES_PER_HOLD))


def zone_info(depth: int) -> dict:
    """which zone a depth is in, and how far to the next one"""
    idx = max(i for i, z in enumerate(ZONES) if depth >= z[2])
    key, name, top = ZONES[idx]
    if idx + 1 < len(ZONES):
        nxt_name, nxt_at = ZONES[idx + 1][1], ZONES[idx + 1][2]
    elif depth < CHALLENGER_DEEP:
        nxt_name, nxt_at = "Challenger Deep", CHALLENGER_DEEP
    else:
        nxt_name, nxt_at = None, None
    return {
        "key": key,
        "name": name,
        "index": idx,
        "next": nxt_name,
        "next_at": nxt_at,
        "to_next": None if nxt_at is None else nxt_at - depth,
        "progress": 1.0 if nxt_at is None else round((depth - top) / (nxt_at - top), 4),
    }


def goal_streak(habits: list[HabitData], today: date) -> int:
    """days in a row where every due habit under the goal held (the anchor touched the floor).

    days with nothing due don't break it. like streak(), today only counts once it's complete
    """
    count = 0
    for offset in range(TIMELINE_DAYS):
        day = today - timedelta(days=offset)
        due = [h for h in habits if h.is_due(day)]
        if not due:
            if not any(h.start <= day for h in habits):
                break  # before the goal had any habits
            continue
        if all(day in h.done for h in due):
            count += 1
        elif offset == 0:
            continue
        else:
            break
    return count


def habit_payload(h: HabitData, today: date) -> dict:
    cutoff = today - timedelta(days=TIMELINE_DAYS)
    rate30 = hold_rate([h], today, 30)
    return {
        "per_week": h.per_week,
        "week_done": h.week_done(today),
        "target": h.target,
        "unit": h.unit,
        "amounts": {d.isoformat(): a for d, a in sorted(h.amounts.items()) if d >= cutoff},
        "amount_today": h.amounts.get(today),
        "remind_at": h.remind_at,
        "position": h.position,
        "active": h.active,
        "pauses": [[a.isoformat(), b.isoformat() if b else None] for a, b in h.pauses],
        # flexible habits show on Today until the week's count is met, even when not strictly due
        "open_today": h.active and h.in_range(today) and today not in h.done
        and (h.is_due(today) or bool(h.per_week and h.week_done(today) < h.per_week)),
        "id": h.id,
        "goal_id": h.goal_id,
        "title": h.title,
        "notes": h.notes,
        "start": h.start.isoformat(),
        "end": h.end.isoformat() if h.end else None,
        "color": h.color,
        "days": weekdays(h.days),
        "done": sorted(d.isoformat() for d in h.done if d >= cutoff),
        "entries": {d.isoformat(): n for d, n in sorted(h.entry_days.items()) if d >= cutoff},
        "streak": streak(h, today),
        "longest_streak": longest_streak(h),
        "rate30": None if rate30 is None else round(rate30, 4),
        "due_today": h.is_due(today),
        "done_today": today in h.done,
    }


def goal_payload(g: GoalData, habits: list[HabitData], today: date) -> dict:
    due = [h for h in habits if h.is_due(today)]
    done = [h for h in due if today in h.done]
    depth = metres(holds(habits))
    rate7 = hold_rate(habits, today, 7)
    rate30 = hold_rate(habits, today, 30)
    return {
        "id": g.id,
        "title": g.title,
        "identity": g.identity,
        "style": g.style,
        "color": g.color,
        "habit_ids": [h.id for h in sorted(habits, key=lambda h: (h.position, h.id))],
        "status": g.status,
        "completed_on": g.completed_on.isoformat() if g.completed_on else None,
        "paused_until": g.paused_until.isoformat() if g.paused_until else None,
        "pauses": [[a.isoformat(), b.isoformat() if b else None] for a, b in g.pauses],
        "voyage": g.voyage,
        "mastery": g.mastery,
        "entries": g.entries,
        "target_on": g.target_on.isoformat() if g.target_on else None,
        "laurel_on": g.laurel_on.isoformat() if g.laurel_on else None,
        "waypoints": g.waypoints,
        "waypoints_left": g.waypoints_left,
        "then_now": g.then_now,
        "depth": depth,
        "week": metres(holds(habits, today - timedelta(days=6))),
        "zone": zone_info(depth),
        "due_today": len(due),
        "done_today": len(done),
        "all_done": bool(due) and len(done) == len(due),
        "streak": goal_streak(habits, today),
        "rate7": None if rate7 is None else round(rate7, 4),
        "rate30": None if rate30 is None else round(rate30, 4),
    }


def overview(
    habits: list[HabitData],
    reflections: list[ReflectionData],
    today: date,
    goals: list[GoalData] | None = None,
) -> dict:
    """everything the frontend needs in one response"""
    goals = goals or []
    # the sea only follows goals being worked on: pausing or finishing one takes it out
    live = [h for h in habits if h.active]
    rate7 = hold_rate(live, today, 7)
    habits = sorted(habits, key=lambda h: (h.position, h.id))
    payload_habits = [habit_payload(h, today) for h in habits]
    due = [h for h in payload_habits if h["due_today"]]
    done = [h for h in due if h["done_today"]]
    best = max((h for h in payload_habits if h["streak"]), key=lambda h: h["streak"], default=None)
    first = min((h.start for h in habits), default=None)
    refs = sorted(reflections, key=lambda r: (r.day, r.id), reverse=True)
    payload_goals = [goal_payload(g, [h for h in habits if h.goal_id == g.id], today) for g in goals]
    deepest = max(payload_goals, key=lambda g: g["depth"], default=None)
    return {
        "today": today.isoformat(),
        "goals": payload_goals,
        "habits": payload_habits,
        "reflections": [
            {"id": r.id, "title": r.title, "date": r.day.isoformat(), "content": r.content, "mood": r.mood, "tags": r.tags}
            for r in refs
        ],
        "zones": [{"key": k, "name": n, "from": m} for k, n, m in ZONES],
        "summary": {
            "hold_rate_7": None if rate7 is None else round(rate7, 4),
            "sea_days": days_counted(live, today, 7),
            "sea_state": sea_state(rate7),
            "due_today": len(due),
            "done_today": len(done),
            "all_done": bool(due) and len(done) == len(due),
            "best": {"habit_id": best["id"], "title": best["title"], "days": best["streak"]} if best else None,
            "reflections_30": sum(1 for r in reflections if r.day > today - timedelta(days=30)),
            "days_aboard": (today - first).days + 1 if first and first <= today else 0,
            "depth": metres(holds(habits)),
            "week": metres(holds(habits, today - timedelta(days=6))),
            "today_metres": metres(holds(habits, today)),
            "goals_anchored": sum(1 for g in payload_goals if g["all_done"] and g["status"] == "active"),
            "goals_due": sum(1 for g in payload_goals if g["due_today"] and g["status"] == "active"),
            "deepest": {"goal_id": deepest["id"], "title": deepest["title"], "depth": deepest["depth"]}
            if deepest and deepest["depth"]
            else None,
            "metres_per_hold": METRES_PER_HOLD,
        },
        "insights": insights(habits, today, reflections),
    }


WEEKDAY_NAMES = ("Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday")


def insights(habits: list[HabitData], today: date, reflections: list[ReflectionData] | None = None) -> dict:
    """patterns in the last few months: best and worst weekdays, a weekly trend, and which
    habits tend to be held (or missed) on the same days"""
    habits = [h for h in habits if h.active]
    # weekday hold rates over the last 12 weeks (today only once it's done)
    due = [0] * 7
    held = [0] * 7
    for offset in range(84):
        day = today - timedelta(days=offset)
        for h in habits:
            if not h.is_due(day):
                continue
            done = day in h.done
            if offset == 0 and not done:
                continue
            due[day.weekday()] += 1
            held[day.weekday()] += done
    weekdays = [
        {"day": WEEKDAY_NAMES[i], "rate": round(held[i] / due[i], 4) if due[i] else None, "due": due[i]}
        for i in range(7)
    ]
    rated = [w for w in weekdays if w["rate"] is not None and w["due"] >= 4]
    best = max(rated, key=lambda w: w["rate"], default=None)
    worst = min(rated, key=lambda w: w["rate"], default=None)
    if best and worst and best["rate"] - worst["rate"] < 0.1:
        best = worst = None  # no real difference between days

    # weekly hold rate, oldest first, for the last 12 weeks (each ends on a monday-sunday boundary)
    monday = today - timedelta(days=today.weekday())
    weeks = []
    for k in range(11, -1, -1):
        start = monday - timedelta(weeks=k)
        end = min(start + timedelta(days=6), today)
        n_due = n_held = 0
        d = start
        while d <= end:
            for h in habits:
                if h.is_due(d) and not (d == today and d not in h.done):
                    n_due += 1
                    n_held += d in h.done
            d += timedelta(days=1)
        weeks.append({"start": start.isoformat(), "rate": round(n_held / n_due, 4) if n_due else None})
    recent = [w["rate"] for w in weeks[-4:] if w["rate"] is not None]
    before = [w["rate"] for w in weeks[-8:-4] if w["rate"] is not None]
    trend = None
    if recent and before:
        trend = round(sum(recent) / len(recent) - sum(before) / len(before), 4)

    # habits that move together: agreement on the last 60 days both were due
    pairs = []
    last60 = [today - timedelta(days=k) for k in range(1, 61)]
    due_days = [{d for d in last60 if h.is_due(d)} for h in habits]  # once each, not once per pair
    for i, a in enumerate(habits):
        for j, b in enumerate(habits[i + 1:], i + 1):
            both = due_days[i] & due_days[j]
            if len(both) < 14:
                continue
            xa = [d in a.done for d in both]
            xb = [d in b.done for d in both]
            corr = _phi(xa, xb)
            if corr is not None:
                pairs.append({"a": a.title, "b": b.title, "corr": round(corr, 3), "days": len(both)})
    pairs.sort(key=lambda p: -p["corr"])
    together = [p for p in pairs if p["corr"] >= 0.3][:3]

    moods = [r for r in reflections or [] if r.mood and r.day > today - timedelta(days=30)]
    return {
        "weekdays": weekdays,
        "best_day": best["day"] if best else None,
        "worst_day": worst["day"] if worst else None,
        "weeks": weeks,
        "trend": trend,
        "together": together,
        "mood_30": round(sum(r.mood for r in moods) / len(moods), 2) if moods else None,
    }


def _phi(xa: list[bool], xb: list[bool]) -> float | None:
    """correlation between two yes/no series"""
    n11 = sum(a and b for a, b in zip(xa, xb))
    n10 = sum(a and not b for a, b in zip(xa, xb))
    n01 = sum(b and not a for a, b in zip(xa, xb))
    n00 = sum(not a and not b for a, b in zip(xa, xb))
    denom = ((n11 + n10) * (n01 + n00) * (n11 + n01) * (n10 + n00)) ** 0.5
    return (n11 * n00 - n10 * n01) / denom if denom else None
