# waypoints, finish lines, laurels and then and now
from datetime import date, timedelta

import pytest

from anchor.extensions import db
from anchor.models import Goal, GoalWeek, User, Waypoint
from anchor.repository import build_overview, user_today
from anchor.services import storage
from anchor.services.voyage import pay_waypoints

from test_api import make_goal, today_iso
from test_entries import JPG, THUMB
from test_voyage import old_goal, overview

MON = date(2026, 1, 5)


@pytest.fixture(autouse=True)
def uploads(app, tmp_path):
    app.extensions["uploads"] = storage.LocalStore(tmp_path)


def add(client, gid, title="Run 5 km"):
    res = client.post(f"/api/goals/{gid}/waypoints", json={"title": title})
    assert res.status_code == 201, res.get_json()
    return res.get_json()["created"]


def reach(client, wid, reached=True):
    return client.patch(f"/api/waypoints/{wid}", json={"reached": reached}).get_json()


def photo(client, data=JPG, **where):
    up = client.post("/api/entries/start", json={"kind": "photo", "name": "a.jpg", "size": len(data), **where}).get_json()
    client.put(up["upload"]["url"], data=data)
    return client.post(f"/api/entries/{up['id']}/finish", json={"thumb": THUMB}).get_json()


def goal(ov, gid=None):
    return next(g for g in ov["goals"] if gid in (None, g["id"]))


def week(n):
    return MON + timedelta(days=7 * n)


def test_one_is_paid_a_week_in_the_order_reached():
    reached = [(1, MON + timedelta(days=3), False), (2, MON, True), (3, week(5), False)]
    assert pay_waypoints(reached, MON, None, 0) == {week(0): (2, 100), week(1): (1, 50), week(5): (3, 50)}
    # the newest settled week already paid one, and one from before it is still waiting
    assert pay_waypoints(reached[:1], week(1), week(2), 1) == {week(3): (1, 50)}
    assert pay_waypoints(reached, MON, None, 7) == {week(0): (2, 100)}  # only eight ever pay
    assert pay_waypoints(reached, MON, None, 9) == {}


def test_reaching_pays_and_undo_takes_it_back(client, user):
    gid = make_goal(client)
    a, b = add(client, gid, "a"), add(client, gid, "b")
    before = goal(overview(client))["voyage"]["miles"]
    ov = reach(client, a)
    assert goal(ov)["voyage"]["miles"] == before + 50 and goal(ov)["voyage"]["week"]["miles"] == 50
    ov = reach(client, b)
    first, second = goal(ov)["waypoints"]
    assert goal(ov)["voyage"]["miles"] == before + 50  # the second one waits for next week
    assert date.fromisoformat(second["pays"]) == date.fromisoformat(first["pays"]) + timedelta(days=7)
    assert goal(reach(client, b, False))["waypoints"][1]["reached_on"] is None
    assert goal(reach(client, a, False))["voyage"]["miles"] == before


def test_a_file_doubles_it_but_a_note_or_an_old_file_does_not(client, user):
    gid = make_goal(client)
    a, b = add(client, gid, "a"), add(client, gid, "b")
    reach(client, a)
    assert client.post("/api/entries/note", json={"waypoint_id": a, "text": "did it"}).status_code == 201
    assert goal(overview(client))["waypoints"][0]["miles"] == 50
    ov = photo(client, waypoint_id=a)
    assert ov["entry"]["habit"] == "a" and ov["entry"]["goal_id"] == gid and ov["entry"]["day"] == today_iso(client)
    assert goal(ov)["waypoints"][0] | {"miles": 100, "entries": 2} == goal(ov)["waypoints"][0]
    assert goal(ov)["voyage"]["week"]["entries"] == 0  # it isn't also one of the week's three
    reach(client, b)
    assert goal(photo(client, waypoint_id=b))["waypoints"][1]["miles"] == 50
    client.delete(f"/api/entries/{ov['entry']['id']}")
    assert goal(overview(client))["waypoints"][0]["miles"] == 100


def test_settled_waypoints_keep_their_miles(app, client, user):
    gid = make_goal(client)
    a, b = add(client, gid, "a"), add(client, gid, "b")
    with app.app_context():  # both reached in the same week, long ago
        u = db.session.query(User).one()
        long_ago = user_today(u) - timedelta(days=60)
        g = db.session.get(Goal, gid)
        g.created_at -= timedelta(days=61)
        for w in db.session.query(Waypoint):
            w.reached_on = long_ago
        db.session.commit()
        assert goal(build_overview(u))["voyage"]["miles"] == 100
        paid = [w.monday for w in db.session.query(GoalWeek).filter(GoalWeek.waypoint > 0).order_by(GoalWeek.monday)]
        assert paid[1] - paid[0] == timedelta(days=7)
    assert goal(reach(client, a, False))["voyage"]["miles"] == 100
    assert goal(reach(client, a))["voyage"]["miles"] == 100
    ov = client.delete(f"/api/waypoints/{b}").get_json()
    assert goal(ov)["voyage"]["miles"] == 100 and len(goal(ov)["waypoints"]) == 1


def test_deleting_one_keeps_its_entries(client, user):
    gid = make_goal(client)
    a = add(client, gid, "a")
    photo(client, waypoint_id=a)
    client.patch(f"/api/waypoints/{a}", json={"title": "Renamed"})
    client.delete(f"/api/waypoints/{a}")
    assert client.get("/api/entries").get_json()["entries"][0]["habit"] == "Renamed"


def test_waypoint_limits_and_owner(app, client, user):
    gid = make_goal(client)
    ids = [add(client, gid, str(n)) for n in range(8)]
    assert client.post(f"/api/goals/{gid}/waypoints", json={"title": "9"}).status_code == 400
    assert client.post(f"/api/goals/{gid}/waypoints", json={"title": " "}).status_code == 400
    other = app.test_client()
    other.post("/api/auth/register", json={"username": "mallory", "password": "password1", "confirmation": "password1"})
    assert other.post(f"/api/goals/{gid}/waypoints", json={"title": "x"}).status_code == 404
    assert other.patch(f"/api/waypoints/{ids[0]}", json={"reached": True}).status_code == 404
    assert other.delete(f"/api/waypoints/{ids[0]}").status_code == 404
    assert other.post("/api/entries/note", json={"waypoint_id": ids[0], "text": "x"}).status_code == 404
    assert other.put(f"/api/goals/{gid}/then-now", json={"then": None, "now": None}).status_code == 404
    for bad in ("x", 10**30, True, [1]):
        assert client.post("/api/entries/note", json={"waypoint_id": bad, "text": "x"}).status_code == 404


def test_finish_line(client, user):
    gid = make_goal(client)
    today = date.fromisoformat(today_iso(client))
    form = {"title": "g", "style": "classic", "color": "#5EC8E5"}
    ahead = (today + timedelta(days=90)).isoformat()
    assert goal(client.patch(f"/api/goals/{gid}", json={**form, "target_on": ahead}).get_json())["target_on"] == ahead
    assert goal(client.patch(f"/api/goals/{gid}", json=form).get_json())["target_on"] == ahead  # not sent, not touched
    assert client.patch(f"/api/goals/{gid}", json={**form, "target_on": today.isoformat()}).status_code == 400
    assert goal(client.patch(f"/api/goals/{gid}", json={**form, "target_on": None}).get_json())["target_on"] is None


def test_laurel_once_after_twelve_weeks(app, client, user):
    gid, _ = old_goal(app, range(100))
    before = goal(overview(client))["voyage"]
    assert before["weeks"] >= 12
    status = lambda s: goal(client.patch(f"/api/goals/{gid}/status", json={"status": s}).get_json())
    done = status("completed")
    assert done["laurel_on"] and done["voyage"]["miles"] == before["miles"] + 250
    back = status("active")  # changed their mind the same day
    assert back["laurel_on"] is None and back["voyage"]["miles"] == before["miles"]
    status("completed")
    with app.app_context():
        db.session.get(Goal, gid).laurel_on -= timedelta(days=3)
        db.session.commit()
    assert status("active")["laurel_on"] and status("completed")["voyage"]["miles"] == done["voyage"]["miles"]


def test_no_laurel_for_a_short_voyage(app, client, user):
    gid, _ = old_goal(app, range(40))
    ov = client.patch(f"/api/goals/{gid}/status", json={"status": "completed"}).get_json()
    assert goal(ov)["laurel_on"] is None


def test_then_and_now(client, user):
    gid, gid2 = make_goal(client), make_goal(client, title="Other")
    a, b = add(client, gid, "a"), add(client, gid2, "b")
    one = photo(client, waypoint_id=a)["entry"]["id"]
    two = photo(client, JPG + b"2", waypoint_id=a)["entry"]["id"]
    elsewhere = photo(client, JPG + b"3", waypoint_id=b)["entry"]["id"]
    put = lambda **pair: client.put(f"/api/goals/{gid}/then-now", json=pair)
    assert goal(overview(client), gid)["then_now"] is None
    assert [e["id"] for e in goal(put(then=one, now=two).get_json(), gid)["then_now"]] == [one, two]
    for bad in ({"then": one, "now": one}, {"then": one, "now": elsewhere}, {"then": one, "now": None}, {"then": "1", "now": two}):
        assert put(**bad).status_code == 400
    assert goal(client.delete(f"/api/entries/{one}").get_json(), gid)["then_now"] is None
    assert put(then=None, now=None).status_code == 200


def test_the_export_has_them(client, user):
    gid = make_goal(client)
    add(client, gid, "a")
    data = client.get("/api/account/export").get_json()
    assert data["goals"][0]["waypoints"][0]["title"] == "a"


def test_undo_puts_back_the_day_it_was_reached(app, client, user):
    gid = make_goal(client)
    a = add(client, gid, "a")
    day = (date.fromisoformat(today_iso(client)) - timedelta(days=5)).isoformat()
    ov = client.patch(f"/api/waypoints/{a}", json={"reached": True, "reached_on": day}).get_json()
    assert goal(ov)["waypoints"][0]["reached_on"] == day
    reach(client, a, False)
    later = (date.fromisoformat(today_iso(client)) + timedelta(days=2)).isoformat()
    assert client.patch(f"/api/waypoints/{a}", json={"reached": True, "reached_on": later}).status_code == 400


def test_waypoints_left_to_pay(client, user):
    gid = make_goal(client)
    a = add(client, gid, "a")
    assert goal(overview(client))["waypoints_left"] == 8
    assert goal(reach(client, a))["waypoints_left"] == 7


def test_laurel_survives_undoing_an_archived_goal_waking_up(app, client, user):
    gid, _ = old_goal(app, range(100))
    client.patch(f"/api/goals/{gid}/status", json={"status": "completed"})
    was = goal(client.patch(f"/api/goals/{gid}/status", json={"status": "archived"}).get_json())
    assert was["laurel_on"]
    assert goal(client.patch(f"/api/goals/{gid}/status", json={"status": "active"}).get_json())["laurel_on"] is None
    back = client.put(f"/api/goals/{gid}/rest", json={k: was[k] for k in ("status", "completed_on", "pauses")}).get_json()
    assert goal(back)["laurel_on"] and goal(back)["voyage"]["miles"] == was["voyage"]["miles"]
