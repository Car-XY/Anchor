# regressions from the December QA pass: duplicates, whole-number targets, the delete-account
# password check, username characters, cheers from removed crewmates and the sea's day count
from test_api import make_goal, today_iso


def test_duplicate_goal_and_habit_names_are_refused(client, user):
    gid = make_goal(client, title="Become a runner")
    res = client.post("/api/goals", json={"title": "become a RUNNER", "style": "classic", "color": "#5EC8E5"})
    assert res.status_code == 400 and res.get_json()["field"] == "title"
    today = today_iso(client)
    assert client.post("/api/habits", json={"title": "Run", "start": today, "goal_id": gid}).status_code == 201
    res = client.post("/api/habits", json={"title": "run", "start": today, "goal_id": gid})
    assert res.status_code == 400 and res.get_json()["field"] == "title"


def test_starter_habits_typed_twice_are_kept_once(client, user):
    ov = client.post("/api/goals", json={"title": "Read more", "style": "classic", "color": "#5EC8E5", "habits": ["Read", "read", "Write"]}).get_json()
    assert sorted(h["title"] for h in ov["habits"]) == ["Read", "Write"]


def test_daily_target_must_be_a_whole_number(client, user):
    gid = make_goal(client)
    res = client.post("/api/habits", json={"title": "Read", "start": today_iso(client), "goal_id": gid, "target": 2.5})
    assert res.status_code == 400 and res.get_json()["field"] == "target"


def test_delete_account_check_only_keeps_the_account(client, user):
    assert client.delete("/api/account", json={"password": "nope", "check_only": True}).status_code == 403
    res = client.delete("/api/account", json={"password": "password1", "check_only": True})
    assert res.status_code == 200 and res.get_json()["checked"]
    assert client.get("/api/session").get_json()["user"] is not None


def test_usernames_are_letters_numbers_and_punctuation(client):
    bad = client.post("/api/auth/register", json={"username": "<b>x</b> me", "password": "password1", "confirmation": "password1"})
    assert bad.status_code == 400 and bad.get_json()["field"] == "username"
    ok = client.post("/api/auth/register", json={"username": "José.r-1_", "password": "password1", "confirmation": "password1"})
    assert ok.status_code == 201


def test_sea_days_counts_only_days_with_something_due(client, user):
    gid = make_goal(client)
    today = today_iso(client)
    ov = client.post("/api/habits", json={"title": "Run", "start": today, "goal_id": gid}).get_json()
    hid = ov["habits"][0]["id"]
    ov = client.put(f"/api/habits/{hid}/logs/{today}", json={"done": True}).get_json()
    assert ov["summary"]["sea_days"] == 1
