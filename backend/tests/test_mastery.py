# mastery: what a goal's boat wears on top of its tier, and the anchors that are earned
from datetime import timedelta

import pytest

from anchor.extensions import db
from anchor.models import Entry, User
from anchor.repository import user_today
from anchor.services.voyage import mastery

from test_api import make_goal, register
from test_voyage import old_goal, overview
from test_waypoints import add, goal, reach


def notes(app, gid, days, status="saved"):
    """an entry in the goal's logbook on each of these days ago"""
    with app.app_context():
        user = db.session.query(User).first()
        today = user_today(user)
        db.session.add_all(
            Entry(user_id=user.id, goal_id=gid, day=today - timedelta(days=d), kind="note", text="x", status=status) for d in days
        )
        db.session.commit()


def wear(client, gid, **picks):
    return client.put(f"/api/goals/{gid}/mastery", json=picks)


def test_levels_and_what_is_worn():
    have = {"finish": 26, "wake": 9, "masthead": 8}
    out = mastery(have, {"finish": None, "wake": None, "masthead": 1})
    assert out["finish"] == {"have": 26, "at": [12, 26, 52], "earned": 2, "worn": 2, "auto": True}
    assert out["wake"]["earned"] == out["wake"]["worn"] == 0
    assert (out["masthead"]["earned"], out["masthead"]["worn"], out["masthead"]["auto"]) == (3, 1, False)
    # the count fell below a level that was picked: it stays on
    out = mastery({**have, "finish": 0}, {"finish": 1, "wake": 0, "masthead": 0})
    assert out["finish"]["earned"] == out["finish"]["worn"] == 1


def test_weeks_on_course_earn_a_finish(app, client, user):
    gid, _ = old_goal(app, range(13 * 7 + 7))
    m = goal(overview(client))["mastery"]["finish"]
    assert m["have"] >= 12 and m["worn"] == 1 and m["auto"]
    assert goal(wear(client, gid, finish=0).get_json())["mastery"]["finish"]["worn"] == 0
    assert wear(client, gid, finish=2).status_code == 400
    assert goal(wear(client, gid, finish=None).get_json())["mastery"]["finish"]["worn"] == 1


def test_days_with_an_entry_earn_a_wake(app, client, user):
    gid = make_goal(client)
    notes(app, gid, [*range(9), 0, 1])  # two entries on a day count once
    notes(app, gid, [30], status="pending")
    assert goal(overview(client))["mastery"]["wake"]["have"] == 9
    notes(app, gid, [9], status="deleted")
    m = goal(overview(client))["mastery"]["wake"]
    assert m["have"] == 10 and m["worn"] == 1
    # another goal's logbook doesn't count
    other = make_goal(client, title="Another")
    assert goal(overview(client), other)["mastery"]["wake"]["have"] == 0


def test_waypoints_earn_a_masthead(client, user):
    gid = make_goal(client)
    ids = [add(client, gid, f"w{i}") for i in range(2)]
    reach(client, ids[0])
    assert goal(overview(client))["mastery"]["masthead"]["worn"] == 0
    assert goal(reach(client, ids[1]))["mastery"]["masthead"]["worn"] == 1
    wear(client, gid, masthead=1)
    after = goal(reach(client, ids[1], False))["mastery"]["masthead"]
    assert (after["have"], after["worn"]) == (1, 1)  # it was picked, so it stays


@pytest.mark.parametrize("picks", [{}, {"finish": 4}, {"finish": True}, {"wake": "1"}, {"masthead": -1}, {"hat": 1}, {"finish": 0, "wake": 3}])
def test_bad_picks_are_refused(app, client, user, picks):
    gid, _ = old_goal(app, range(13 * 7 + 7))
    assert wear(client, gid, **picks).status_code == 400
    assert goal(overview(client))["mastery"]["finish"]["auto"]  # nothing was saved


def test_someone_elses_boat_is_off_limits(client, user):
    gid = make_goal(client)
    client.post("/api/auth/logout")
    register(client, "other")
    assert wear(client, gid, finish=0).status_code == 404


def test_northill_counts_days_over_all_goals(app, client, user):
    new = {"title": "Explore", "style": "northill", "color": "#5EC8E5"}
    a, b = make_goal(client), make_goal(client, title="Second")
    notes(app, a, range(25))
    notes(app, b, range(20, 39))
    northill = next(x for x in overview(client)["anchors"] if x["style"] == "northill")
    assert northill == {"style": "northill", "unlocked": False, "what": "days", "need": 40, "have": 39}
    res = client.post("/api/goals", json=new)
    assert res.status_code == 400 and "40 days with a logbook entry" in res.get_json()["error"]
    notes(app, b, [50])
    assert next(x for x in overview(client)["anchors"] if x["style"] == "northill")["unlocked"]
    client.delete(f"/api/goals/{a}")
    client.delete(f"/api/goals/{b}")
    assert client.post("/api/goals", json=new).status_code == 201


def test_long_voyages_unlock_the_rest(app, client, user):
    old_goal(app, range(27 * 7 + 7))
    have = {a["style"]: a["unlocked"] for a in overview(client)["anchors"]}
    assert have == {"killick": True, "claw": True, "stockless": True, "northill": False, "trotman": True, "northstar": False}
