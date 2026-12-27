from datetime import date, datetime, timedelta, timezone

import pytest
from sqlalchemy import func, select

from anchor.extensions import db
from anchor.models import ChatMessage, CrewLink, Entry, Goal, HabitLog, User, utcnow
from anchor.services import demo as sample

MONDAY = date(2026, 12, 21)


def count(client, model):
    with client.application.app_context():
        return db.session.scalar(select(func.count()).select_from(model))


def age(client):
    """makes every demo two days old"""
    with client.application.app_context():
        db.session.query(User).filter(User.demo).update({"created_at": utcnow() - timedelta(days=2)})
        db.session.commit()


def on_day(monkeypatch, day: date, hour: int = 14):
    def now(user):
        return datetime(day.year, day.month, day.day, hour, tzinfo=timezone.utc)

    monkeypatch.setattr("anchor.repository.user_now", now)
    monkeypatch.setattr("anchor.api.demo.user_now", now)


@pytest.mark.parametrize("weekday", range(7))
def test_it_looks_lived_in_whatever_day_it_is(client, monkeypatch, weekday):
    on_day(monkeypatch, MONDAY + timedelta(days=weekday))
    res = client.post("/api/demo", json={"timezone": "UTC"})
    assert res.status_code == 201
    assert res.get_json()["user"]["username"] == "robin" and res.get_json()["user"]["demo"] is True
    ov = client.get("/api/overview").get_json()
    goals = {g["title"]: g for g in ov["goals"]}
    assert len(goals) == len(sample.GOALS) == 8
    assert {g["status"] for g in goals.values()} == {"active", "paused", "completed", "archived"}
    assert ov["summary"]["sea_state"] == "calm"
    assert ov["summary"]["days_aboard"] > 110
    assert not ov["summary"]["all_done"]

    runner = goals["Become a runner"]
    assert runner["due_today"] - runner["done_today"] == 1  # one tick away from dropping the anchor
    assert goals["Read more books"]["all_done"]
    assert runner["voyage"]["weeks"] >= 12 and runner["voyage"]["miles"] >= 1500
    assert [e["name"] for e in runner["then_now"]] == ["run-first.jpg", "run-ten.jpg"]
    assert all(m["earned"] for m in runner["mastery"].values())
    thesis = goals["Finish my thesis"]
    assert thesis["laurel_on"] and thesis["voyage"]["weeks"] >= 12
    # it only uses anchors it has earned
    locked = {a["style"] for a in ov["anchors"] if not a["unlocked"]}
    assert not locked & {g["style"] for g in goals.values()}
    assert "northstar" in locked  # and there's something left to earn
    assert max(r["date"] for r in ov["reflections"]) < ov["today"]
    streak = next(h for h in ov["habits"] if h["title"] == "Read 20 pages")["streak"]
    assert streak >= 30
    crew = client.get("/api/crew").get_json()
    assert {m["username"] for m in crew["members"]} == {"robin", "marina", "theo", "juniper", "sam"}
    assert len(crew["cheers"]) == 2


def test_the_real_account_is_left_alone(client, user):
    client.post("/api/goals", json={"title": "Mine", "style": "classic", "color": "#5EC8E5"})
    demo = client.post("/api/demo", json={}).get_json()["user"]
    assert demo["id"] != user["id"] and demo["timezone"] == user["timezone"]
    ov = client.get("/api/overview").get_json()
    assert "Mine" not in [g["title"] for g in ov["goals"]]
    habit = next(h for h in ov["habits"] if h["title"] == "Stretch for 10 minutes")
    assert client.put(f"/api/habits/{habit['id']}/logs/{ov['today']}", json={"done": True}).status_code == 200
    # opening it twice stays in the same copy
    assert client.post("/api/demo", json={}).get_json()["user"]["id"] == demo["id"]

    assert client.delete("/api/demo").get_json()["user"]["id"] == user["id"]
    assert [g["title"] for g in client.get("/api/overview").get_json()["goals"]] == ["Mine"]
    # nothing of it stays behind
    assert count(client, User) == 1 and count(client, Goal) == 1
    assert count(client, HabitLog) == count(client, Entry) == count(client, ChatMessage) == count(client, CrewLink) == 0
    # and leaving again does nothing to the account
    assert client.delete("/api/demo").get_json()["user"]["id"] == user["id"]
    assert count(client, User) == 1


def test_without_an_account_it_ends_at_sign_in(client):
    client.post("/api/demo", json={"timezone": "nonsense"})
    assert client.get("/api/session").get_json()["user"]["demo"] is True
    assert client.delete("/api/demo").get_json()["user"] is None
    assert client.get("/api/overview").status_code == 401
    assert count(client, User) == 0


def test_logging_out_of_it_clears_it(client, user):
    client.post("/api/demo", json={})
    client.post("/api/auth/logout", json={})
    assert client.get("/api/session").get_json()["user"] is None
    assert count(client, User) == 1


def test_an_old_copy_goes_and_you_get_your_account_back(app, client, user):
    client.post("/api/demo", json={})
    age(client)
    app.test_client().post("/api/demo", json={})  # someone else's visit clears it out
    assert count(client, User) == 1 + 5
    assert client.get("/api/overview").status_code == 401  # never writes to the real account by surprise
    assert client.get("/api/session").get_json()["user"]["id"] == user["id"]


def test_an_old_copy_ends_when_its_reopened(client):
    client.post("/api/demo", json={})
    age(client)
    assert client.get("/api/session").get_json()["user"] is None
    assert count(client, User) == 0


def test_a_changed_password_ends_the_way_back(app, client, user):
    client.post("/api/demo", json={})
    other = app.test_client()
    other.post("/api/auth/login", json={"username": "cary", "password": "password1"})
    other.post("/api/account/password", json={"current": "password1", "new": "password2", "confirmation": "password2"})
    assert client.delete("/api/demo").get_json()["user"] is None


def test_there_is_a_limit(app, client, monkeypatch):
    monkeypatch.setattr("anchor.api.demo.AT_ONCE", 1)
    assert client.post("/api/demo", json={}).status_code == 201
    assert app.test_client().post("/api/demo", json={}).status_code == 503


def test_what_a_demo_cant_do(app, client, user):
    app.config["OPENROUTER_API_KEY"] = "key"
    code = client.get("/api/crew").get_json()["code"]
    client.post("/api/demo", json={})
    # the assistant costs money
    assert client.get("/api/companion").get_json()["configured"] is False
    assert len(client.get("/api/companion/messages").get_json()["messages"]) == len(sample.CHAT)
    assert client.post("/api/companion/messages", json={"content": "hi"}).status_code == 403
    assert client.get("/api/companion/nudge").get_json()["source"] == "local"
    # it can't turn up in a real crew
    assert client.post("/api/crew", json={"code": code}).status_code == 400
    demo_code = client.get("/api/crew").get_json()["code"]
    real = app.test_client()
    real.post("/api/auth/login", json={"username": "cary", "password": "password1"})
    assert real.post("/api/crew", json={"code": demo_code}).status_code == 404
    # no password opens it
    with app.app_context():
        name = db.session.scalar(select(User.username).where(User.username.startswith("robin ")))
    assert app.test_client().post("/api/auth/login", json={"username": name, "password": "!"}).status_code == 401


def test_its_files_ship_with_the_app(client, tmp_path, app):
    app.config["UPLOADS_DIR"] = None  # like Railway without a bucket
    app.extensions.pop("uploads", None)
    client.post("/api/demo", json={})
    ov = client.get("/api/overview").get_json()
    assert ov["logbook"]["files"] is False
    entries = client.get("/api/entries?kind=photo").get_json()["entries"]
    assert len(entries) == 6
    assert client.get(entries[0]["thumb"]).mimetype == "image/jpeg"
    assert client.get(entries[0]["file"]).status_code == 200
    doc = client.get("/api/entries?kind=file").get_json()["entries"][0]
    assert "attachment" in client.get(doc["file"]).headers["Content-Disposition"]
    habit = ov["habits"][0]["id"]
    start = {"habit_id": habit, "day": ov["today"], "kind": "photo", "name": "a.jpg", "size": 9}
    assert client.post("/api/entries/start", json=start).status_code in (403, 503)
    # deleting one never touches the shared file
    client.delete(f"/api/entries/{entries[0]['id']}")
    assert (sample.FILES / entries[0]["name"]).is_file()


@pytest.mark.parametrize("rough", [False, True])
def test_seed_demo_uses_the_same_data(app, client, rough):
    res = app.test_cli_runner().invoke(args=["seed-demo", *(["--rough"] if rough else [])])
    assert res.exit_code == 0, res.output
    client.post("/api/auth/login", json={"username": "demo", "password": "demo1234"})
    ov = client.get("/api/overview").get_json()
    assert len(ov["goals"]) == 8
    assert ov["summary"]["sea_state"] == ("storm" if rough else "calm")
    # its crew isn't cleared out with the visitors' copies
    age(client)
    app.test_client().post("/api/demo", json={})
    assert len(client.get("/api/crew").get_json()["members"]) == 5
