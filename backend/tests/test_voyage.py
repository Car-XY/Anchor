# miles, weeks on course, dated pauses and earned anchors
from datetime import date, datetime, timedelta, timezone

import pytest

from anchor.extensions import db
from anchor.models import Goal, GoalWeek, Habit, HabitLog, Pause, User
from anchor.services import voyage
from anchor.services.metrics import HabitData, goal_streak, hold_rate, streak

from test_api import make_goal, today_iso

MONDAY = date(2026, 11, 23)


def habit(done=(), start=MONDAY - timedelta(days=700), **kw):
    return HabitData(id=1, title="Run", notes="", start=start, end=None, color="#5EC8E5",
                     done={MONDAY + timedelta(days=o) for o in done}, **kw)


@pytest.mark.parametrize("due,need", [(0, 0), (1, 1), (2, 1), (3, 2), (4, 3), (7, 5), (10, 7), (20, 14), (21, 15)])
def test_needed(due, need):
    assert voyage.needed(due) == need


def test_five_days_of_seven_is_on_course():
    assert voyage.score_week([habit(range(5))], MONDAY, 0).on_course
    assert not voyage.score_week([habit(range(4))], MONDAY, 0).on_course


def test_only_three_holds_a_day_pay():
    week = voyage.score_week([habit(range(7)) for _ in range(10)], MONDAY, 0)
    assert week.miles == 7 * 30


def test_once_a_week_habit_gets_the_floor():
    week = voyage.score_week([habit([2], per_week=1)], MONDAY, 0)
    assert week.on_course and week.miles == voyage.WEEK_FLOOR
    assert voyage.score_week([habit([], per_week=1)], MONDAY, 0).miles == 0


def test_partial_amounts_count_towards_the_week():
    h = habit(range(4), target=20, amounts={MONDAY + timedelta(days=d): 10 for d in (4, 5)})
    week = voyage.score_week([h], MONDAY, 0)
    assert week.held == 5 and week.on_course and week.miles == 50


def test_short_weeks_arent_judged():
    friday = habit(range(4, 7), start=MONDAY + timedelta(days=4))
    week = voyage.score_week([friday], MONDAY, 0)
    assert not week.judged and not week.on_course and week.miles == 30
    thursday = habit(range(3, 7), start=MONDAY + timedelta(days=3))
    assert voyage.score_week([thursday], MONDAY, 0).on_course


def test_legs_and_multiplier():
    weeks = voyage.sail([habit(range(7 * 80))], MONDAY, MONDAY + timedelta(days=7 * 79))
    assert {i + 1: w.bonus for i, w in enumerate(weeks) if w.bonus} == {4: 50, 12: 200, 26: 550, 52: 1700, 65: 500, 78: 500}
    assert [weeks[i].miles for i in (3, 4, 12, 26, 52)] == pytest.approx([70, 77, 87.5, 105, 140])
    assert voyage.next_leg(52) == {"from": 52, "at": 65, "bonus": 500, "multiplier": 2.0}
    assert voyage.next_leg(3)["at"] == 4 and voyage.next_leg(70)["at"] == 78


def test_a_bad_week_never_resets_the_count():
    done = [*range(7), *range(14, 21)]
    weeks = voyage.sail([habit(done)], MONDAY, MONDAY + timedelta(days=14))
    assert [w.on_course for w in weeks] == [True, False, True]


def test_paused_days_dont_break_streaks():
    today = MONDAY + timedelta(days=20)
    done = [d for d in range(21) if not 8 <= d < 18]
    h = habit(done, start=MONDAY)
    assert goal_streak([h], today) == 3
    h.pauses = [(MONDAY + timedelta(days=8), MONDAY + timedelta(days=18))]
    assert streak(h, today) == 11 and goal_streak([h], today) == 11
    assert hold_rate([h], today, 21) == 1.0


def test_flexible_habit_after_a_part_paused_week():
    # 3 a week, away monday to thursday: two of the last three days is its share
    h = habit([4, 5], per_week=3, pauses=[(MONDAY, MONDAY + timedelta(days=4))])
    assert not h.is_due(MONDAY + timedelta(days=6))
    # two of three is on course anyway, so the pause changes nothing
    assert voyage.score_week([h], MONDAY, 0).on_course


def test_pausing_cant_undo_a_good_week():
    away = [(MONDAY + timedelta(days=2), None)]
    assert voyage.score_week([habit([0], per_week=1, pauses=away)], MONDAY, 51).bonus == 1700
    assert not voyage.score_week([habit([0, 1], pauses=away)], MONDAY, 0).on_course


# ---------- through the api ----------
def overview(client):
    return client.get("/api/overview").get_json()


def old_goal(app, days, start_miles=None, **kw):
    """a goal with one habit held on the given days-ago offsets"""
    with app.app_context():
        user = db.session.query(User).one()
        from anchor.repository import user_today

        today = user_today(user)
        goal = Goal(user_id=user.id, title="Old goal", style="classic", colour="#5EC8E5", start_miles=start_miles,
                    created_at=datetime.now(timezone.utc) - timedelta(days=max(days) + 1), **kw)
        db.session.add(goal)
        db.session.flush()
        h = Habit(user_id=user.id, goal_id=goal.id, title="Run", start_date=today - timedelta(days=max(days)), description="")
        h.logs = [HabitLog(completed_on=today - timedelta(days=d)) for d in days]
        db.session.add(h)
        db.session.commit()
        return goal.id, h.id


def test_goals_from_before_miles_never_start_below_their_depth(app, client, user):
    old_goal(app, range(0, 300, 3))  # one day in three: never on course
    g = overview(client)["goals"][0]
    assert g["depth"] == 1000 and g["voyage"]["miles"] == 1000 and g["voyage"]["weeks"] == 0


def test_goals_from_before_miles_get_credit_for_past_weeks(app, client, user):
    old_goal(app, range(200))
    g = overview(client)["goals"][0]
    assert g["voyage"]["miles"] > g["depth"] and g["voyage"]["weeks"] >= 27
    assert overview(client)["goals"][0]["voyage"] == g["voyage"]  # settling twice changes nothing


def test_deleting_a_habit_keeps_settled_miles(app, client, user):
    _, hid = old_goal(app, range(60))
    before = overview(client)["goals"][0]
    after = client.delete(f"/api/habits/{hid}").get_json()["goals"][0]
    assert after["depth"] == 0
    assert after["voyage"]["miles"] == before["voyage"]["miles"] - before["voyage"]["unsettled"]


def test_old_ticks_add_depth_but_no_miles(app, client, user):
    _, hid = old_goal(app, [1, 40])
    before = overview(client)
    day = (date.fromisoformat(before["today"]) - timedelta(days=30)).isoformat()
    after = client.put(f"/api/habits/{hid}/logs/{day}", json={"done": True}).get_json()
    assert after["goals"][0]["depth"] == before["goals"][0]["depth"] + 10
    assert after["goals"][0]["voyage"]["miles"] == before["goals"][0]["voyage"]["miles"]


def test_new_goal_gets_no_miles_for_backdated_days(client, user):
    gid = make_goal(client)
    today = date.fromisoformat(today_iso(client))
    start = today - timedelta(days=60)
    ov = client.post("/api/habits", json={"title": "Run", "start": start.isoformat(), "goal_id": gid}).get_json()
    hid = ov["habits"][0]["id"]
    ov = client.put(f"/api/habits/{hid}/logs/{(today - timedelta(days=30)).isoformat()}", json={"done": True}).get_json()
    assert ov["goals"][0]["depth"] == 10 and ov["goals"][0]["voyage"]["miles"] == 0
    ov = client.put(f"/api/habits/{hid}/logs/{today.isoformat()}", json={"done": True}).get_json()
    assert ov["goals"][0]["voyage"]["miles"] == 10


def test_completing_keeps_weeks_and_miles(app, client, user):
    gid, _ = old_goal(app, range(100))
    before = overview(client)["goals"][0]["voyage"]
    after = client.patch(f"/api/goals/{gid}/status", json={"status": "completed"}).get_json()["goals"][0]
    assert after["voyage"]["weeks"] >= before["weeks"] and after["voyage"]["miles"] >= before["miles"]


def test_pause_and_resume_keeps_the_streak(app, client, user):
    gid, _ = old_goal(app, range(10, 20))
    ov = overview(client)
    assert ov["goals"][0]["streak"] == 0
    today = date.fromisoformat(ov["today"])
    ov = client.post("/api/goals/pause", json={"goal_ids": [gid], "from": (today - timedelta(days=9)).isoformat()}).get_json()
    assert ov["goals"][0]["status"] == "paused" and ov["goals"][0]["streak"] == 10
    ov = client.patch(f"/api/goals/{gid}/status", json={"status": "active"}).get_json()
    assert ov["goals"][0]["streak"] == 10 and ov["goals"][0]["due_today"] == 1


def test_excusing_past_days_keeps_the_goal_active(app, client, user):
    gid, _ = old_goal(app, [0, 1, 5, 6, 7])
    today = date.fromisoformat(overview(client)["today"])
    ov = client.post("/api/goals/pause", json={
        "goal_ids": [gid], "from": (today - timedelta(days=4)).isoformat(), "until": (today - timedelta(days=1)).isoformat(),
    }).get_json()
    assert ov["goals"][0]["status"] == "active" and ov["goals"][0]["streak"] == 5


def test_a_dated_pause_ends_by_itself(app, client, user):
    gid, _ = old_goal(app, [0, 1])
    today = date.fromisoformat(overview(client)["today"])
    ov = client.post("/api/goals/pause", json={
        "goal_ids": [gid], "from": today.isoformat(), "until": (today + timedelta(days=5)).isoformat(),
    }).get_json()
    assert ov["goals"][0]["status"] == "paused"
    assert ov["goals"][0]["paused_until"] == (today + timedelta(days=5)).isoformat()
    with app.app_context():  # five days later
        p = db.session.query(Pause).one()
        p.start, p.until = today - timedelta(days=5), today
        db.session.commit()
    assert overview(client)["goals"][0]["status"] == "active"


def test_pausing_twice_and_same_day_resume(app, client, user):
    gid, _ = old_goal(app, [1])
    for status in ("paused", "active", "paused", "active"):
        ov = client.patch(f"/api/goals/{gid}/status", json={"status": status}).get_json()
    assert ov["goals"][0]["status"] == "active" and ov["goals"][0]["due_today"] == 1
    with app.app_context():
        assert db.session.query(Pause).count() == 0


@pytest.mark.parametrize("body", [
    {"from": -15}, {"from": 1}, {"from": -2, "until": -2}, {"from": 0, "until": 400}, {"goal_ids": []}, {"goal_ids": [999]},
])
def test_bad_pauses_are_refused(client, user, body):
    gid = make_goal(client)
    today = date.fromisoformat(today_iso(client))
    data = {"goal_ids": body.get("goal_ids", [gid]), "from": today.isoformat()}
    data.update({k: (today + timedelta(days=v)).isoformat() for k, v in body.items() if k != "goal_ids"})
    assert client.post("/api/goals/pause", json=data).status_code in (400, 404)


def test_killick_is_earned(app, client, user):
    new = {"title": "Pirate", "style": "killick", "color": "#5EC8E5"}
    assert overview(client)["anchors"][0] == {"style": "killick", "unlocked": False, "what": "weeks", "need": 2, "have": 0}
    assert client.post("/api/goals", json=new).status_code == 400
    gid, _ = old_goal(app, range(30))
    assert overview(client)["anchors"][0]["unlocked"]
    client.delete(f"/api/goals/{gid}")
    assert overview(client)["anchors"][0]["unlocked"]  # kept for good
    assert client.post("/api/goals", json=new).status_code == 201


def test_deleting_a_goal_or_account_clears_its_voyage(app, client, user):
    gid, _ = old_goal(app, range(40))
    client.patch(f"/api/goals/{gid}/status", json={"status": "paused"})
    client.delete(f"/api/goals/{gid}")
    with app.app_context():
        assert db.session.query(GoalWeek).count() == 0 and db.session.query(Pause).count() == 0
    old_goal(app, range(40))
    overview(client)
    assert client.delete("/api/account", json={"password": "password1"}).status_code == 200


def test_upgrade_never_starts_below_the_depth(app, client, user):
    # a goal made two days ago whose habits were backdated further than that
    gid, hid = old_goal(app, range(11))
    with app.app_context():
        goal = db.session.get(Goal, gid)
        goal.created_at = datetime.now(timezone.utc) - timedelta(days=2)
        h = db.session.get(Habit, hid)
        for n in range(4):
            db.session.add(Habit(user_id=h.user_id, goal_id=gid, title=f"More {n}", start_date=h.start_date, description="",
                                 logs=[HabitLog(completed_on=log.completed_on) for log in h.logs]))
        db.session.commit()
    for _ in range(2):
        g = overview(client)["goals"][0]
        assert g["depth"] == 550 and g["voyage"]["miles"] >= 550


def test_goal_paused_before_pauses_had_dates(app, client, user):
    old_goal(app, range(10, 60), status="paused")
    ov = overview(client)
    assert ov["habits"][0]["streak"] == 50 and ov["goals"][0]["streak"] == 50


def test_undo_puts_a_pause_back(app, client, user):
    gid, _ = old_goal(app, range(3))
    today = date.fromisoformat(overview(client)["today"])
    until = (today + timedelta(days=5)).isoformat()
    before = client.post("/api/goals/pause", json={"goal_ids": [gid], "from": today.isoformat(), "until": until}).get_json()["goals"][0]
    client.patch(f"/api/goals/{gid}/status", json={"status": "completed"})
    undo = {k: before[k] for k in ("status", "completed_on", "pauses")}
    after = client.put(f"/api/goals/{gid}/rest", json=undo).get_json()["goals"][0]
    assert after["status"] == "paused" and after["paused_until"] == until and after["completed_on"] is None
    # and undoing the pause itself leaves nothing behind
    after = client.put(f"/api/goals/{gid}/rest", json={"status": "active", "pauses": []}).get_json()["goals"][0]
    assert after["status"] == "active" and after["pauses"] == []


@pytest.mark.parametrize("pauses", [None, "x", [1], [["2026-01-02", "2026-01-01"]], [["2026-01-01", None]], [["9999-01-01", None]]])
def test_bad_undo_is_refused(client, user, pauses):
    gid = make_goal(client)
    assert client.put(f"/api/goals/{gid}/rest", json={"status": "active", "pauses": pauses}).status_code == 400


def test_odd_goal_ids_are_refused(client, user):
    make_goal(client)
    for ids in ([{}], [[1]], ["x"]):
        assert client.post("/api/goals/pause", json={"goal_ids": ids, "from": today_iso(client)}).status_code == 400


def test_finished_goals_get_no_tips(app, client, user):
    from anchor.services.companion import local_nudges

    gid, _ = old_goal(app, [30])
    ov = overview(client)
    assert any("drifting" in t for t in local_nudges(ov, 10))
    ov = client.patch(f"/api/goals/{gid}/status", json={"status": "completed"}).get_json()
    assert not any("Old goal" in t or "Run" in t for t in local_nudges(ov, 10))


def test_a_new_habit_doesnt_touch_finished_weeks(app, client, user):
    gid, _ = old_goal(app, range(60))
    before = overview(client)
    with app.app_context():  # as if nobody had opened the app since the last week finished
        db.session.delete(db.session.query(GoalWeek).order_by(GoalWeek.monday.desc()).first())
        db.session.commit()
    start = (date.fromisoformat(before["today"]) - timedelta(days=40)).isoformat()
    client.post("/api/habits", json={"title": "Second", "start": start, "goal_id": gid})
    with app.app_context():
        newest = db.session.query(GoalWeek).order_by(GoalWeek.monday.desc()).first()
        assert newest.on_course and newest.due == 7


def test_export_has_the_voyage(app, client, user):
    old_goal(app, range(40))
    data = client.get("/api/account/export").get_json()
    assert data["weeks"] and data["anchors"] and "pauses" in data["goals"][0]


def test_a_second_pause_in_a_week_cannot_undo_it():
    day = [MONDAY + timedelta(days=k) for k in range(7)]
    rested = habit([0, 1, 2], pauses=[(day[3], day[6])])
    before = voyage.score_week([rested], MONDAY, 0)
    rested.pauses.append((day[6], None))
    after = voyage.score_week([rested], MONDAY, 0)
    assert before.on_course and after.on_course
    assert after.miles == before.miles
