# goal status, ordering, quantity habits, flexible schedules, journal mood/tags,
# account export/password/delete and crew cheers
from datetime import date, timedelta

from anchor.services.metrics import HabitData, hold_rate, insights, streak

from test_api import make_goal, today_iso

TUESDAY = date(2026, 11, 24)


def flexible(done_offsets, per_week=3):
    return HabitData(
        id=1, title="Gym", notes="", start=TUESDAY - timedelta(days=60), end=None, color="#5EC8E5",
        done={TUESDAY + timedelta(days=o) for o in done_offsets}, per_week=per_week,
    )


def test_flexible_habit_only_due_when_it_cant_be_skipped():
    h = flexible([])
    sunday = TUESDAY - timedelta(days=2)  # last week: nothing held
    assert h.is_due(sunday) and h.is_due(sunday - timedelta(days=2))  # fri, sat, sun forced
    assert not h.is_due(sunday - timedelta(days=3))  # thu could still be skipped


def test_flexible_habit_held_three_times_has_no_misses():
    # last week mon (-8), wed (-6), fri (-4)
    h = flexible([-8, -6, -4])
    assert hold_rate([h], TUESDAY - timedelta(days=2), 7) == 1.0
    assert streak(h, TUESDAY) == 3


def test_partial_credit_and_insights_shape():
    h = HabitData(
        id=2, title="Read", notes="", start=TUESDAY - timedelta(days=10), end=None, color="#5EC8E5",
        done=set(), target=20, amounts={TUESDAY: 10},
    )
    assert h.partial(TUESDAY) == 0.5
    ins = insights([h], TUESDAY)
    assert len(ins["weekdays"]) == 7 and len(ins["weeks"]) == 12


def test_quantity_log_and_partial_depth(client, user):
    gid = make_goal(client)
    today = today_iso(client)
    ov = client.post("/api/habits", json={"title": "Read", "start": today, "goal_id": gid, "target": 20, "unit": "pages"}).get_json()
    hid = ov["habits"][0]["id"]
    ov = client.put(f"/api/habits/{hid}/logs/{today}", json={"amount": 10}).get_json()
    h = ov["habits"][0]
    assert h["amount_today"] == 10 and not h["done_today"]
    assert ov["goals"][0]["depth"] == 5  # half of 10 m
    ov = client.put(f"/api/habits/{hid}/logs/{today}", json={"amount": 25}).get_json()
    assert ov["habits"][0]["done_today"] and ov["goals"][0]["depth"] == 10
    ov = client.put(f"/api/habits/{hid}/logs/{today}", json={"amount": 0}).get_json()
    assert not ov["habits"][0]["done_today"] and ov["goals"][0]["depth"] == 0
    # ticking a quantity habit fills it to its target
    ov = client.put(f"/api/habits/{hid}/logs/{today}", json={"done": True}).get_json()
    assert ov["habits"][0]["amount_today"] == 20


def test_habit_validation(client, user):
    gid = make_goal(client)
    today = today_iso(client)
    base = {"title": "x", "start": today, "goal_id": gid}
    assert client.post("/api/habits", json={**base, "per_week": 9}).status_code == 400
    assert client.post("/api/habits", json={**base, "remind_at": "25:00"}).status_code == 400
    ov = client.post("/api/habits", json={**base, "per_week": 3, "remind_at": "08:30"}).get_json()
    assert ov["habits"][0]["per_week"] == 3 and ov["habits"][0]["remind_at"] == "08:30"
    assert ov["habits"][0]["open_today"]


def test_goal_status_and_order(client, user):
    a = make_goal(client, "A")
    b = make_goal(client, "B")
    today = today_iso(client)
    client.post("/api/habits", json={"title": "x", "start": today, "goal_id": a})
    ov = client.patch(f"/api/goals/{a}/status", json={"status": "paused"}).get_json()
    assert ov["goals"][0]["status"] == "paused" and ov["habits"][0]["due_today"] is False
    ov = client.patch(f"/api/goals/{a}/status", json={"status": "completed"}).get_json()
    assert ov["goals"][0]["completed_on"] == today
    assert client.patch(f"/api/goals/{a}/status", json={"status": "gone"}).status_code == 400
    ov = client.post("/api/goals/order", json={"ids": [b, a]}).get_json()
    assert [g["id"] for g in ov["goals"]] == [b, a]


def test_journal_mood_and_tags(client, user):
    ov = client.post("/api/reflections", json={"date": today_iso(client), "content": "ok", "mood": 4, "tags": "Sleep, #work, sleep"}).get_json()
    r = ov["reflections"][0]
    assert r["mood"] == 4 and r["tags"] == ["sleep", "work"]
    assert client.post("/api/reflections", json={"date": ov["today"], "content": "x", "mood": 9}).status_code == 400


def test_account_password_export_delete(client, user):
    assert client.post("/api/account/password", json={"current": "nope", "new": "newpassword", "confirmation": "newpassword"}).status_code == 403
    assert client.post("/api/account/password", json={"current": "password1", "new": "newpassword", "confirmation": "newpassword"}).status_code == 200
    gid = make_goal(client)
    today = today_iso(client)
    hid = client.post("/api/habits", json={"title": "x", "start": today, "goal_id": gid}).get_json()["habits"][0]["id"]
    client.put(f"/api/habits/{hid}/logs/{today}", json={"done": True})
    data = client.get("/api/account/export").get_json()
    assert data["logs"][0]["date"] == today and data["goals"][0]["id"] == gid
    csv = client.get("/api/account/export?format=csv").get_data(as_text=True)
    assert csv.startswith("date,habit") and today in csv
    assert client.delete("/api/account", json={"password": "password1"}).status_code == 403
    assert client.delete("/api/account", json={"password": "newpassword"}).status_code == 200
    assert client.get("/api/overview").status_code == 401
    assert client.post("/api/auth/login", json={"username": "cary", "password": "newpassword"}).status_code == 401


def test_crew_cheers(client, user):
    code = client.get("/api/crew").get_json()["code"]
    client.post("/api/auth/logout")
    client.post("/api/auth/register", json={"username": "mate", "password": "password1", "confirmation": "password1"})
    res = client.post("/api/crew", json={"code": code}).get_json()
    cary = next(m for m in res["members"] if m["username"] == "cary")
    assert client.post(f"/api/crew/{cary['id']}/cheer", json={"kind": "nope"}).status_code == 400
    res = client.post(f"/api/crew/{cary['id']}/cheer", json={"kind": "star"}).get_json()
    assert next(m for m in res["members"] if m["id"] == cary["id"])["cheered"] == "star"
    client.post("/api/auth/logout")
    client.post("/api/auth/login", json={"username": "cary", "password": "password1"})
    cheers = client.get("/api/crew").get_json()["cheers"]
    assert cheers[0]["from"] == "mate" and cheers[0]["kind"] == "star"
