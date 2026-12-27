"""miles and the voyage: what makes a goal's boat grow.

depth (services/metrics.py) is the plain record, 10 m for every habit held. miles are the reward
on top of it: they also grow with every week a goal stays on course, so sticking with one goal
beats piling up easy habits. no db or flask in here, like metrics.py.

a goal's week runs monday to sunday. it settles SETTLE_AFTER days after its monday, and from
then on its miles never change, even if a habit is deleted or rescheduled.
"""
from __future__ import annotations

from dataclasses import dataclass, replace
from datetime import date, timedelta
from itertools import combinations
from math import ceil

from .metrics import HabitData

MILES_PER_HOLD = 10
HOLDS_PER_DAY = 3  # the first three holds a day earn miles, so padding a goal with habits doesn't pay
ENTRY_MILES = {"photo": 10, "video": 10, "file": 10, "note": 5}  # for adding to a held habit's logbook
ENTRIES_PER_WEEK = 3  # only the best three a week pay, so the logbook stays a record and not a chore
WEEK_FLOOR = 30  # an on-course week is worth at least this, for goals with little scheduled
MIN_ACTIVE_DAYS = 4  # a week with fewer days than this (just started, paused) isn't judged
WAYPOINT_MILES, WAYPOINT_WITH_FILE = 50, 100
MAX_WAYPOINTS = 8  # per goal, and only this many ever pay, however many are deleted and written again
LAUREL_WEEKS, LAUREL_MILES = 12, 250  # for completing a goal after this many weeks on course
SETTLE_AFTER = 14  # days after its monday that a week settles: 7 days after its sunday

# (weeks on course, miles paid on arrival, multiplier from then on)
LEGS = ((4, 50, 1.1), (12, 200, 1.25), (26, 550, 1.5), (52, 1700, 2.0))
LATER_EVERY, LATER_BONUS = 13, 500  # after the last leg


@dataclass
class Week:
    monday: date
    due: int = 0
    held: float = 0.0
    need: int = 0
    active_days: int = 0
    on_course: bool = False
    miles: float = 0.0  # from habits and logbook entries, multiplier included
    entries: int = 0  # logbook entries that earned something
    bonus: int = 0  # paid for finishing a leg this week

    @property
    def judged(self) -> bool:
        return self.due > 0 and self.active_days >= MIN_ACTIVE_DAYS


def monday_of(day: date) -> date:
    return day - timedelta(days=day.weekday())


def multiplier(weeks: int) -> float:
    return next((m for at, _, m in reversed(LEGS) if weeks >= at), 1.0)


def leg_bonus(weeks: int) -> int:
    """what reaching exactly this many weeks on course pays"""
    for at, bonus, _ in LEGS:
        if weeks == at:
            return bonus
    past = weeks - LEGS[-1][0]
    return LATER_BONUS if past > 0 and past % LATER_EVERY == 0 else 0


def next_leg(weeks: int) -> dict:
    start = 0
    for at, bonus, mult in LEGS:
        if weeks < at:
            return {"from": start, "at": at, "bonus": bonus, "multiplier": mult}
        start = at
    start += (weeks - start) // LATER_EVERY * LATER_EVERY
    return {"from": start, "at": start + LATER_EVERY, "bonus": LATER_BONUS, "multiplier": LEGS[-1][2]}


def needed(due: int) -> int:
    """holds that put a week on course: 70% of what's due, or all but one when only 2 or 3 are"""
    if due <= 1:
        return due
    if due <= 3:
        return due - 1
    return -(-due * 7 // 10)


def _due_and_held(h: HabitData, days: list[date]) -> tuple[int, float]:
    open_days = [d for d in days if h.in_range(d) and not h.paused_on(d)]
    # a hold on a rest day makes up for a missed one, but never counts for more than was due
    credit = sum(1.0 if d in h.done else h.partial(d) for d in days if h.in_range(d))
    if h.per_week:
        due = min(len(open_days), ceil(h.per_week * len(open_days) / 7))
    else:
        due = sum(1 for d in open_days if h.scheduled(d))
    return due, min(credit, due)


def score_week(habits: list[HabitData], monday: date, weeks_before: int) -> Week:
    """one goal's week. weeks_before: how many weeks on course the goal had going into it"""
    week = _score(habits, monday, weeks_before)
    if not week.on_course and any(h.paused_on(monday + timedelta(days=k)) for h in habits for k in range(7)):
        # pausing or finishing a goal can't undo a week that had already come good. with more than one
        # pause in the week, it may have come good after the first and before the second
        days = [monday + timedelta(days=k) for k in range(7)]
        rests = list({p for h in habits for p in h.pauses if any(replace(h, pauses=[p]).paused_on(d) for d in days)})[:5]
        for n in range(len(rests) - 1, -1, -1):
            for some in combinations(rests, n):
                other = _score([replace(h, pauses=list(some)) for h in habits], monday, weeks_before)
                if other.on_course:
                    return other
    return week


def _score(habits: list[HabitData], monday: date, weeks_before: int) -> Week:
    days = [monday + timedelta(days=k) for k in range(7)]
    week = Week(monday)
    for h in habits:
        due, held = _due_and_held(h, days)
        week.due += due
        week.held += held
    week.need = needed(week.due)
    week.active_days = sum(1 for d in days if any(h.in_range(d) and not h.paused_on(d) for h in habits))
    week.on_course = week.judged and week.held + 1e-9 >= week.need
    raw = 0.0
    for d in days:
        credit = sum(1.0 if d in h.done else h.partial(d) for h in habits if h.in_range(d))
        raw += MILES_PER_HOLD * min(HOLDS_PER_DAY, credit)
    if week.on_course:
        raw = max(raw, WEEK_FLOOR)
        week.bonus = leg_bonus(weeks_before + 1)
    paid = sorted((worth for h in habits for d, worth in h.entries if d in days and d in h.done and worth), reverse=True)
    paid = paid[:ENTRIES_PER_WEEK]
    week.entries = len(paid)
    week.miles = (raw + sum(paid)) * multiplier(weeks_before)
    return week


def sail(habits: list[HabitData], first: date, last: date, weeks_before: int = 0) -> list[Week]:
    """every week from first to last (both mondays), oldest first"""
    out = []
    monday = first
    while monday <= last:
        week = score_week(habits, monday, weeks_before)
        weeks_before += week.on_course
        out.append(week)
        monday += timedelta(days=7)
    return out


def pay_waypoints(reached: list[tuple[int, date, bool]], first: date, last_paid: date | None, paid: int) -> dict[date, tuple[int, int]]:
    """{monday: (waypoint id, miles)}: one waypoint is paid a week, in the order they were reached.

    reached: (id, day, has a file) of the ones no settled week has paid. first: the first week that
    hasn't settled. last_paid and paid: the newest week that paid one, and how many have been paid
    """
    out = {}
    free = max(first, last_paid + timedelta(days=7)) if last_paid else first
    for wid, day, has_file in sorted(reached, key=lambda r: (r[1], r[0]))[:max(0, MAX_WAYPOINTS - paid)]:
        week = max(monday_of(day), free)
        out[week] = (wid, WAYPOINT_WITH_FILE if has_file else WAYPOINT_MILES)
        free = week + timedelta(days=7)
    return out


# mastery changes how a goal's boat looks, on any tier. each track counts one thing the goal has done:
# weeks on course, days with a logbook entry, and waypoints reached
MASTERY = {"finish": (12, 26, 52), "wake": (10, 40, 120), "masthead": (2, 5, 8)}


def mastery(have: dict[str, int], chosen: dict[str, int | None]) -> dict:
    """what each track has earned and what the boat wears.

    chosen: a level, 0 for none, or None to wear the best one earned. a chosen level stays on even
    if the count drops below it later, like an anchor that was earned
    """
    out = {}
    for track, at in MASTERY.items():
        level = sum(have[track] >= n for n in at)
        worn = level if chosen[track] is None else chosen[track]
        out[track] = {"have": have[track], "at": list(at), "earned": max(level, worn), "worn": worn, "auto": chosen[track] is None}
    return out


def last_settled(today: date) -> date:
    """the monday of the newest week that can't change any more"""
    return monday_of(today - timedelta(days=SETTLE_AFTER))


def payload(settled_miles: float, settled_weeks: int, live: list[Week], today: date, waypoints: dict[date, tuple[int, int]] | None = None) -> dict:
    """what the app shows: settled miles plus the last week or two, which can still move"""
    marks = {monday: worth for monday, (_, worth) in (waypoints or {}).items() if monday <= monday_of(today)}
    weeks = settled_weeks + sum(w.on_course for w in live)
    fresh = sum(w.miles + w.bonus for w in live) + sum(marks.values())
    this = next((w for w in live if w.monday == monday_of(today)), None) or Week(monday_of(today))
    leg = next_leg(weeks)
    return {
        # rounded down, so a tier never shows as earned a fraction early
        "miles": int(settled_miles + fresh + 1e-6),
        "unsettled": int(fresh + 1e-6),
        "weeks": weeks,
        "multiplier": multiplier(weeks),
        "leg": {**leg, "progress": round((weeks - leg["from"]) / (leg["at"] - leg["from"]), 4)},
        "week": {
            "start": this.monday.isoformat(),
            "due": this.due,
            "held": round(this.held, 2),
            "need": this.need,
            "judged": this.judged,
            "on_course": this.on_course,
            "entries": this.entries,
            "entries_max": ENTRIES_PER_WEEK,
            "miles": int(this.miles + this.bonus + marks.get(this.monday, 0) + 1e-6),
        },
    }
