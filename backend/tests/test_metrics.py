from datetime import date, timedelta

from anchor.services.metrics import (
    GoalData,
    HabitData,
    goal_streak,
    hold_rate,
    longest_streak,
    overview,
    sea_state,
    streak,
    zone_info,
)

TODAY = date(2026, 11, 24)


def habit(done_offsets, start=-30, end=None, hid=1, goal=None):
    return HabitData(
        id=hid, title=f"H{hid}", notes="", start=TODAY + timedelta(days=start),
        end=TODAY + timedelta(days=end) if end is not None else None, color="#5EC8E5",
        done={TODAY + timedelta(days=o) for o in done_offsets}, goal_id=goal,
    )


def test_streak_counts_through_yesterday_when_today_not_logged():
    assert streak(habit([-1, -2, -3]), TODAY) == 3


def test_streak_includes_today_when_logged():
    assert streak(habit([0, -1, -2]), TODAY) == 3


def test_streak_stops_at_gap():
    assert streak(habit([0, -1, -3, -4]), TODAY) == 2


def test_streak_stops_at_start_date():
    assert streak(habit([0, -1, -2, -3], start=-1), TODAY) == 2


def test_longest_streak():
    assert longest_streak(habit([-10, -9, -8, -2, -1])) == 3


def test_hold_rate_ignores_unlogged_today():
    h = habit([-1, -2, -3, -4, -5, -6])
    assert hold_rate([h], TODAY, 7) == 1.0


def test_hold_rate_counts_today_once_done():
    h = habit([0, -1])
    assert hold_rate([h], TODAY, 3) == 2 / 3


def test_hold_rate_none_when_nothing_due():
    assert hold_rate([habit([], start=5)], TODAY, 7) is None


def test_sea_state_thresholds():
    assert sea_state(None) == "calm"
    assert sea_state(0.8) == "calm"
    assert sea_state(0.75) == "calm"
    assert sea_state(0.6) == "open"
    assert sea_state(0.44) == "storm"


def test_overview_summary():
    habits = [habit([0, -1, -2], hid=1), habit([-1], hid=2), habit([], start=-3, end=-1, hid=3)]
    ov = overview(habits, [], TODAY)
    s = ov["summary"]
    assert s["due_today"] == 2
    assert s["done_today"] == 1
    assert not s["all_done"]
    assert s["best"] == {"habit_id": 1, "title": "H1", "days": 3}
    assert ov["habits"][2]["due_today"] is False


def test_zones():
    assert zone_info(0)["key"] == "sunlight"
    z = zone_info(150)
    assert (z["next"], z["to_next"], z["progress"]) == ("Twilight zone", 50, 0.75)
    assert zone_info(1000)["key"] == "midnight"
    assert zone_info(7000)["next"] == "Challenger Deep"
    assert zone_info(11000)["next"] is None and zone_info(11000)["progress"] == 1.0


def test_goal_streak_needs_every_habit():
    a = habit([0, -1, -2, -3], hid=1, goal=1)
    b = habit([-1, -2], hid=2, goal=1)  # missed day -3, today not done yet
    assert goal_streak([a, b], TODAY) == 2
    assert goal_streak([a], TODAY) == 4
    # days where nothing was due don't break it
    c = habit([-1], start=-5, end=-1, hid=3, goal=1)
    d = habit([-6, -7], start=-8, end=-6, hid=4, goal=1)
    assert goal_streak([c, d], TODAY) == 1
    assert goal_streak([], TODAY) == 0


def test_overview_goals_and_depth():
    goals = [GoalData(id=1, title="Runner", color="#FF7A59"), GoalData(id=2, title="Reader")]
    habits = [habit([0, -1, -2], hid=1, goal=1), habit([-1], hid=2, goal=1), habit([0], hid=3, goal=2)]
    ov = overview(habits, [], TODAY, goals)
    g1, g2 = ov["goals"]
    assert g1["habit_ids"] == [1, 2] and g1["depth"] == 40 and g1["week"] == 40
    assert (g1["due_today"], g1["done_today"], g1["all_done"]) == (2, 1, False)
    assert g2["all_done"] and g2["depth"] == 10
    s = ov["summary"]
    assert s["depth"] == 50 and s["today_metres"] == 20 and s["goals_anchored"] == 1
    assert s["deepest"] == {"goal_id": 1, "title": "Runner", "depth": 40}


# ---- weekday schedules (TODAY, 2026-11-24, is a Tuesday) ----
MON_WED_FRI = 0b0010101


def scheduled(done_offsets, days=MON_WED_FRI, **kw):
    h = habit(done_offsets, **kw)
    h.days = days
    return h


def test_rest_days_are_not_due():
    h = scheduled([])
    assert not h.is_due(TODAY)  # tuesday
    assert h.is_due(TODAY - timedelta(days=1))  # monday


def test_rest_days_dont_break_a_streak():
    # mon -1, fri -4, wed -6 all held; tue/thu/sat/sun are rest days
    assert streak(scheduled([-1, -4, -6]), TODAY) == 3
    # a missed scheduled day (fri -4) still breaks it
    assert streak(scheduled([-1, -6]), TODAY) == 1


def test_bonus_rest_day_counts_towards_streak():
    assert streak(scheduled([0, -1, -4]), TODAY) == 3


def test_longest_streak_skips_rest_days():
    assert longest_streak(scheduled([-1, -4, -6, -8, -13])) == 4


def test_hold_rate_only_counts_scheduled_days():
    # last 7 days (wed -6 .. tue 0): wed, fri, mon are due. two held
    assert hold_rate([scheduled([-1, -6])], TODAY, 7) == 2 / 3


def test_partial_amount_counts_in_todays_metres():
    h = habit([])
    h.target, h.amounts = 20, {TODAY: 10}
    assert overview([h], [], TODAY)["summary"]["today_metres"] == 5
