# api tests against an in-memory sqlite db
# run from the project root: python -m pytest backend/tests
from datetime import date, timedelta


def today_iso(client):
    return client.get("/api/overview").get_json()["today"]


def test_session_and_auth_flow(client):
    assert client.get("/api/session").get_json()["user"] is None
    res = client.post("/api/auth/register", json={"username": "a", "password": "short", "confirmation": "short"})
    assert res.status_code == 400 and res.get_json()["field"] == "password"
    res = client.post("/api/auth/register", json={"username": "a", "password": "password1", "confirmation": "password1"})
    assert res.status_code == 201
    assert client.get("/api/session").get_json()["user"]["username"] == "a"
    client.post("/api/auth/logout")
    assert client.get("/api/overview").status_code == 401
    assert client.post("/api/auth/login", json={"username": "A", "password": "nope"}).status_code == 401
    assert client.post("/api/auth/login", json={"username": "A", "password": "password1"}).status_code == 200


def test_duplicate_username(client, user):
    client.post("/api/auth/logout")
    res = client.post("/api/auth/register", json={"username": "CARY", "password": "password1", "confirmation": "password1"})
    assert res.status_code == 409


def make_goal(client, title="Become a runner", **extra):
    res = client.post("/api/goals", json={"title": title, "style": "classic", "color": "#5ec8e5", **extra})
    assert res.status_code == 201, res.get_json()
    return res.get_json()["created"]


def test_goal_crud(client, user):
    res = client.post("/api/goals", json={
        "title": "Become a runner", "identity": "I move every day", "style": "danforth", "color": "#ff7a59",
        "habits": ["Morning run", "  ", "Stretch"],
    })
    assert res.status_code == 201
    ov = res.get_json()
    goal = ov["goals"][0]
    assert goal["id"] == ov["created"]
    assert (goal["title"], goal["identity"], goal["style"], goal["color"]) == ("Become a runner", "I move every day", "danforth", "#FF7A59")
    assert [h["title"] for h in ov["habits"]] == ["Morning run", "Stretch"]
    assert all(h["goal_id"] == goal["id"] and h["color"] == "#FF7A59" for h in ov["habits"])
    assert goal["habit_ids"] == [h["id"] for h in ov["habits"]]
    assert goal["depth"] == 0 and goal["zone"]["key"] == "sunlight"

    assert client.post("/api/goals", json={"title": "x", "style": "kite"}).status_code == 400
    assert client.post("/api/goals", json={"style": "classic"}).status_code == 400

    ov = client.patch(f"/api/goals/{goal['id']}", json={"title": "Run a 10k", "style": "grapnel", "color": "#3DBE8B"}).get_json()
    assert ov["goals"][0]["title"] == "Run a 10k" and ov["goals"][0]["style"] == "grapnel"
    assert all(h["color"] == "#3DBE8B" for h in ov["habits"])

    # deleting a goal takes its habits (and their logs) with it
    ov = client.delete(f"/api/goals/{goal['id']}").get_json()
    assert ov["goals"] == [] and ov["habits"] == []


def test_habit_crud_and_logs(client, user):
    gid = make_goal(client)
    today = today_iso(client)
    start = (date.fromisoformat(today) - timedelta(days=5)).isoformat()
    assert client.post("/api/habits", json={"title": "Run", "start": start}).status_code == 400  # needs a goal
    res = client.post("/api/habits", json={"title": "Run", "start": start, "goal_id": gid})
    assert res.status_code == 201
    hid = res.get_json()["habits"][0]["id"]
    assert res.get_json()["habits"][0]["color"] == "#5EC8E5"

    yesterday = (date.fromisoformat(today) - timedelta(days=1)).isoformat()
    for day in (yesterday, today):
        ov = client.put(f"/api/habits/{hid}/logs/{day}", json={"done": True}).get_json()
    assert ov["habits"][0]["streak"] == 2
    assert ov["summary"]["all_done"] is True
    goal = ov["goals"][0]
    assert goal["depth"] == 20 and goal["all_done"] and goal["streak"] == 2
    assert ov["summary"]["depth"] == 20 and ov["summary"]["today_metres"] == 10

    ov = client.put(f"/api/habits/{hid}/logs/{today}", json={"done": False}).get_json()
    assert ov["habits"][0]["done_today"] is False
    assert ov["goals"][0]["all_done"] is False

    tomorrow = (date.fromisoformat(today) + timedelta(days=1)).isoformat()
    assert client.put(f"/api/habits/{hid}/logs/{tomorrow}", json={"done": True}).status_code == 400

    # moving the start date later would delete the older logs, so it has to be confirmed first
    later = {"title": "Run far", "start": today, "goal_id": gid}
    res = client.patch(f"/api/habits/{hid}", json=later)
    assert res.status_code == 409 and res.get_json()["field"] == "history"
    kept = client.get("/api/overview").get_json()["habits"][0]
    assert kept["done"] and kept["start"] != today
    res = client.patch(f"/api/habits/{hid}", json={**later, "drop_logs": True})
    assert res.get_json()["habits"][0]["done"] == []

    # moving a habit to another goal
    other = make_goal(client, "Read more")
    ov = client.patch(f"/api/habits/{hid}", json={"title": "Run far", "start": today, "goal_id": other}).get_json()
    assert ov["habits"][0]["goal_id"] == other
    assert next(g for g in ov["goals"] if g["id"] == gid)["habit_ids"] == []

    assert client.patch(f"/api/habits/{hid}", json={"title": "x", "start": today, "end": start, "goal_id": gid}).status_code == 400
    assert client.delete(f"/api/habits/{hid}").get_json()["habits"] == []


def test_cannot_touch_other_users_habits(client, user):
    gid = make_goal(client)
    hid = client.post("/api/habits", json={"title": "Mine", "start": today_iso(client), "goal_id": gid}).get_json()["habits"][0]["id"]
    client.post("/api/auth/logout")
    client.post("/api/auth/register", json={"username": "other", "password": "password1", "confirmation": "password1"})
    assert client.delete(f"/api/habits/{hid}").status_code == 404
    assert client.delete(f"/api/goals/{gid}").status_code == 404
    # can't hang a habit off someone else's goal either
    assert client.post("/api/habits", json={"title": "Sneaky", "start": today_iso(client), "goal_id": gid}).status_code == 404


def register(client, name):
    client.post("/api/auth/logout")
    res = client.post("/api/auth/register", json={"username": name, "password": "password1", "confirmation": "password1"})
    assert res.status_code == 201


def test_crew_leaderboard(client, user):
    gid = make_goal(client, habits=["Run"])
    ov = client.get("/api/overview").get_json()
    client.put(f"/api/habits/{ov['habits'][0]['id']}/logs/{ov['today']}", json={"done": True})
    crew = client.get("/api/crew").get_json()
    my_code = crew["code"]
    assert len(my_code) == 9 and my_code[4] == "-"
    assert [m["username"] for m in crew["members"]] == ["cary"]
    assert crew["members"][0]["depth"] == 10 and crew["members"][0]["you"]

    register(client, "nora")
    assert client.post("/api/crew", json={"code": "NOPE-NOPE"}).status_code == 404
    res = client.post("/api/crew", json={"code": my_code.lower().replace("-", " ")})
    assert res.status_code == 201 and res.get_json()["added"] == "cary"
    rows = res.get_json()["members"]
    assert [r["username"] for r in rows] == ["cary", "nora"]  # cary is deeper this week
    assert rows[0]["week"] == 10 and rows[0]["goals"] == 1 and "Run" not in str(rows)  # no habit names leak
    assert client.post("/api/crew", json={"code": my_code}).status_code == 409
    nora_code = client.get("/api/crew").get_json()["code"]
    assert client.post("/api/crew", json={"code": nora_code}).status_code == 400  # own code

    # it goes both ways
    client.post("/api/auth/logout")
    client.post("/api/auth/login", json={"username": "cary", "password": "password1"})
    rows = client.get("/api/crew").get_json()["members"]
    assert {r["username"] for r in rows} == {"cary", "nora"}
    nora = next(r for r in rows if r["username"] == "nora")

    # a new code stops working for new people but keeps the crew
    new = client.post("/api/crew/code").get_json()["code"]
    assert new != my_code
    rows = client.delete(f"/api/crew/{nora['id']}").get_json()["members"]
    assert [r["username"] for r in rows] == ["cary"]
    assert gid


def test_schema_upgrade_adopts_old_habits(app):
    """databases from before goals: habits get a goal_id column and a starter goal"""
    from sqlalchemy import inspect, text

    from anchor.extensions import db
    from anchor.models import Goal, Habit, User
    from anchor.schema import upgrade

    with app.app_context():
        user = User(username="old", password_hash="x")
        db.session.add(user)
        db.session.commit()
        # swap in the habits table as it was before goals existed
        with db.engine.begin() as conn:
            conn.execute(text("PRAGMA foreign_keys=OFF"))
            conn.execute(text("DROP TABLE habits"))
            conn.execute(text(
                "CREATE TABLE habits (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users (id) "
                "ON DELETE CASCADE, title VARCHAR(120) NOT NULL, description TEXT NOT NULL, start_date DATE NOT NULL, "
                "end_date DATE, colour VARCHAR(7) NOT NULL, created_at DATETIME NOT NULL)"
            ))
            conn.execute(text(
                "INSERT INTO habits (user_id, title, description, start_date, colour, created_at) "
                "VALUES (:u, 'Old habit', '', :s, '#F08A6C', :s)"
            ), {"u": user.id, "s": "2025-01-01"})
            conn.execute(text("PRAGMA foreign_keys=ON"))
        assert "goal_id" not in {c["name"] for c in inspect(db.engine).get_columns("habits")}
        db.session.expire_all()

        upgrade()
        upgrade()  # twice is fine

        habit = db.session.scalar(db.select(Habit))
        goal = db.session.get(Goal, habit.goal_id)
        assert goal.title == "My anchor" and goal.user_id == user.id and goal.colour == "#F08A6C"


def test_reflections(client, user):
    ov = client.post("/api/reflections", json={"title": "Day 1", "date": today_iso(client), "content": "Good"}).get_json()
    rid = ov["reflections"][0]["id"]
    ov = client.patch(f"/api/reflections/{rid}", json={"title": "Day one", "date": ov["today"], "content": "Fine"}).get_json()
    assert ov["reflections"][0]["title"] == "Day one"
    assert client.delete(f"/api/reflections/{rid}").get_json()["reflections"] == []
    # titles are optional, future dates aren't allowed
    ov = client.post("/api/reflections", json={"date": ov["today"], "content": "No title"}).get_json()
    assert ov["reflections"][0]["title"] == ""
    tomorrow = (date.fromisoformat(ov["today"]) + timedelta(days=1)).isoformat()
    assert client.post("/api/reflections", json={"title": "x", "date": tomorrow, "content": "y"}).status_code == 400


def test_habit_schedule(client, user):
    gid = make_goal(client)
    today = today_iso(client)
    ov = client.post("/api/habits", json={"title": "Gym", "start": today, "goal_id": gid, "days": [0, 2, 4]}).get_json()
    h = ov["habits"][0]
    assert h["days"] == [0, 2, 4]
    assert h["due_today"] == (date.fromisoformat(today).weekday() in (0, 2, 4))
    assert client.patch(f"/api/habits/{h['id']}", json={"title": "Gym", "start": today, "goal_id": gid, "days": []}).status_code == 400
    assert client.patch(f"/api/habits/{h['id']}", json={"title": "Gym", "start": today, "goal_id": gid, "days": [9]}).status_code == 400
    ov = client.patch(f"/api/habits/{h['id']}", json={"title": "Gym", "start": today, "goal_id": gid}).get_json()
    assert ov["habits"][0]["days"] == list(range(7))  # missing means every day


def test_companion_without_key(client, user):
    assert client.get("/api/companion").get_json()["configured"] is False
    nudge = client.get("/api/companion/nudge").get_json()
    assert nudge["source"] == "local" and nudge["text"]
    assert client.post("/api/companion/messages", json={"content": "hi"}).status_code == 503


def test_companion_chat_with_mocked_model(app, client, user, monkeypatch):
    from anchor.api import companion as api

    app.config["OPENROUTER_API_KEY"] = "test"
    calls = []

    def fake(messages, **kwargs):
        calls.append(messages)
        return "How did today go?"

    monkeypatch.setattr(api, "openrouter_chat", fake)
    res = client.post("/api/companion/messages", json={"content": "Debrief my day"})
    assert res.status_code == 201
    assert [m["role"] for m in res.get_json()["messages"]] == ["user", "assistant"]
    assert calls[0][0]["role"] == "system" and "Anchor" in calls[0][0]["content"]
    assert len(client.get("/api/companion/messages").get_json()["messages"]) == 2
    assert client.delete("/api/companion/messages").get_json()["messages"] == []


def test_replying_to_a_tip_saves_it_into_the_chat(app, client, user, monkeypatch):
    from anchor.api import companion as api

    app.config["OPENROUTER_API_KEY"] = "test"
    seen = []
    monkeypatch.setattr(api, "openrouter_chat", lambda messages, **kw: seen.append(messages) or "Nice, try it after dinner.")
    tip = "Read 20 pages is on a 3-day streak. Log it tonight to keep it going."
    res = client.post("/api/companion/messages", json={"content": "I'll try", "tip": tip})
    assert res.status_code == 201
    assert [(m["role"], m["content"]) for m in res.get_json()["messages"]] == [
        ("assistant", tip), ("user", "I'll try"), ("assistant", "Nice, try it after dinner."),
    ]
    # the model saw the tip right before the reply
    assert seen[0][-2:] == [{"role": "assistant", "content": tip}, {"role": "user", "content": "I'll try"}]

    # replying to the same tip again doesn't save it twice in a row
    client.post("/api/companion/messages", json={"content": "ok", "tip": "Nice, try it after dinner."})
    msgs = client.get("/api/companion/messages").get_json()["messages"]
    assert [m["role"] for m in msgs] == ["assistant", "user", "assistant", "user", "assistant"]


def test_account_preferences(client, user):
    res = client.patch("/api/account", json={"companion": {"animal": "shark", "name": "Finn", "roam": False}})
    assert res.get_json()["user"]["companion"] == {"animal": "shark", "name": "Finn", "roam": False}
    assert client.patch("/api/account", json={"companion": {"animal": "dragon"}}).status_code == 400
    assert client.patch("/api/account", json={"timezone": "Mars/Base"}).status_code == 400


def test_spa_fallback_and_api_404(client):
    assert client.get("/api/nope").get_json()["error"]
    assert client.get("/api/health").get_json() == {"ok": True}
