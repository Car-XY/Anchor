# the logbook: uploads, notes, their miles and who can see them
import base64
from datetime import date, timedelta

import pytest

from anchor.extensions import db
from anchor.models import Entry, GoalWeek, User, utcnow
from anchor.services import storage

from test_api import make_goal, today_iso
from test_voyage import old_goal, overview

JPG = b"\xff\xd8\xff\xe0" + b"photo" * 50
THUMB = base64.b64encode(b"\xff\xd8\xff thumb").decode()


@pytest.fixture(autouse=True)
def uploads(app, tmp_path):
    app.extensions["uploads"] = storage.LocalStore(tmp_path)
    return tmp_path


@pytest.fixture
def habit(client, user):
    """a new goal with one habit, held today"""
    gid = make_goal(client)
    ov = client.post("/api/habits", json={"title": "Run", "start": today_iso(client), "goal_id": gid}).get_json()
    hid = ov["habits"][0]["id"]
    client.put(f"/api/habits/{hid}/logs/{ov['today']}", json={"done": True})
    return hid


def start(client, hid, data=JPG, kind="photo", name="run.jpg", day=None, **extra):
    return client.post("/api/entries/start", json={
        "habit_id": hid, "day": day or today_iso(client), "kind": kind, "name": name, "size": len(data), "mime": "image/jpeg", **extra,
    })


def upload(client, hid, data=JPG, thumb=THUMB, **kw):
    res = start(client, hid, data, **kw)
    assert res.status_code == 201, res.get_json()
    up = res.get_json()
    assert client.put(up["upload"]["url"], data=data).status_code == 200
    return client.post(f"/api/entries/{up['id']}/finish", json={"thumb": thumb})


def miles(ov):
    return ov["goals"][0]["voyage"]["miles"]


def files(folder):
    return [p for p in folder.rglob("*") if p.is_file()]


def test_a_photo_goes_in_and_comes_back(client, habit, uploads):
    before = miles(overview(client))
    res = upload(client, habit, text="5 km")
    ov, entry = res.get_json(), res.get_json()["entry"]
    assert res.status_code == 201 and miles(ov) == before + 10
    assert ov["habits"][0]["entries"] == {ov["today"]: 1} and ov["goals"][0]["entries"] == 1
    assert ov["logbook"]["used"] == len(JPG) and ov["goals"][0]["depth"] == 10
    listed = client.get("/api/entries").get_json()["entries"]
    assert listed == [entry] and entry["text"] == "5 km" and entry["habit"] == "Run"
    got = client.get(entry["file"])
    assert got.data == JPG and got.mimetype == "image/jpeg" and got.headers["Content-Disposition"].startswith("inline")
    assert client.get(entry["thumb"]).data == base64.b64decode(THUMB)
    part = client.get(entry["file"], headers={"Range": "bytes=0-3"})
    assert part.status_code == 206 and part.data == JPG[:4]


def test_only_three_a_week_pay_and_the_best_ones_do(client, habit):
    before = miles(overview(client))
    note = {"habit_id": habit, "day": today_iso(client)}
    for text in ("one", "two", "three"):
        ov = client.post("/api/entries/note", json={**note, "text": text}).get_json()
    assert miles(ov) == before + 15
    ov = upload(client, habit).get_json()
    assert miles(ov) == before + 20 and ov["goals"][0]["voyage"]["week"]["entries"] == 3


def test_the_same_file_pays_once(client, habit):
    before = miles(overview(client))
    first = upload(client, habit).get_json()["entry"]
    assert miles(upload(client, habit).get_json()) == before + 10
    ov = client.delete(f"/api/entries/{first['id']}").get_json()
    assert miles(ov) == before + 10
    assert miles(upload(client, habit).get_json()) == before + 10


def test_deleting_keeps_the_miles_and_nothing_else(app, client, habit, uploads):
    before = miles(overview(client))
    entry = upload(client, habit, text="private").get_json()["entry"]
    assert len(files(uploads)) == 2
    ov = client.delete(f"/api/entries/{entry['id']}").get_json()
    assert miles(ov) == before + 10 and ov["logbook"]["used"] == 0 and ov["logbook"]["count"] == 0
    assert files(uploads) == [] and client.get(entry["file"]).status_code == 404
    with app.app_context():
        row = db.session.query(Entry).one()
        assert (row.text, row.name, row.key, row.habit_title) == ("", "", None, "")


def test_an_entry_needs_its_habit_held(client, habit):
    today = today_iso(client)
    assert miles(upload(client, habit).get_json()) == 20
    assert miles(client.put(f"/api/habits/{habit}/logs/{today}", json={"done": False}).get_json()) == 0
    assert miles(client.put(f"/api/habits/{habit}/logs/{today}", json={"done": True}).get_json()) == 20


def test_old_weeks_take_entries_but_no_miles(app, client, user):
    _, hid = old_goal(app, range(40))
    ov = overview(client)
    before = miles(ov)
    day = (date.fromisoformat(ov["today"]) - timedelta(days=30)).isoformat()
    ov = upload(client, hid, day=day).get_json()
    assert miles(ov) == before and ov["habits"][0]["entries"] == {day: 1}


def test_entry_miles_settle_with_the_week(app, client, user):
    _, hid = old_goal(app, range(40))
    overview(client)
    with app.app_context():  # the newest settled week, as if it hadn't been written down yet
        week = db.session.query(GoalWeek).order_by(GoalWeek.monday.desc()).first()
        monday, plain = week.monday, week.miles
        db.session.delete(week)
        db.session.commit()
        u = db.session.query(User).one()
        db.session.add(Entry(user_id=u.id, goal_id=1, habit_id=hid, day=monday, kind="photo", fingerprint="x"))
        db.session.commit()
    overview(client)
    with app.app_context():
        assert db.session.query(GoalWeek).filter_by(monday=monday).one().miles > plain


def test_nobody_else_can_reach_your_files(app, client, habit):
    entry = upload(client, habit).get_json()["entry"]
    other = app.test_client()
    other.post("/api/auth/register", json={"username": "mallory", "password": "password1", "confirmation": "password1"})
    for path in (entry["file"], entry["thumb"]):
        assert other.get(path).status_code == 404
        assert app.test_client().get(path).status_code == 401
    assert other.delete(f"/api/entries/{entry['id']}").status_code == 404
    assert other.patch(f"/api/entries/{entry['id']}", json={"text": "x"}).status_code == 404
    assert other.get("/api/entries").get_json()["entries"] == []
    assert start(other, habit).status_code == 404
    pending = start(client, habit).get_json()["id"]
    assert other.put(f"/api/entries/{pending}/data", data=JPG).status_code == 404
    assert other.post(f"/api/entries/{pending}/finish", json={}).status_code == 404


@pytest.mark.parametrize("kind,data,name", [
    ("photo", b"<svg xmlns='http://www.w3.org/2000/svg'>", "a.jpg"),
    ("photo", b"<html><script>alert(1)</script>", "a.png"),
    ("video", JPG, "a.mp4"),
    ("file", b"MZ\x90\0", "setup.exe"),
    ("file", b"<html>", "page.html"),
    ("file", b"PK\x03\x04", "stuff.zip"),
])
def test_other_file_types_are_refused(client, habit, uploads, kind, data, name):
    res = upload(client, habit, data, kind=kind, name=name)
    assert res.status_code == 400
    assert files(uploads) == [] and client.get("/api/entries").get_json()["entries"] == []


@pytest.mark.parametrize("kind,data,name,mime", [
    ("video", b"\0\0\0\x18ftypisom", "a.mp4", "video/mp4"),
    ("video", b"\0\0\0\x18ftypqt  ", "a.mov", "video/quicktime"),
    ("video", b"\x1a\x45\xdf\xa3", "a.webm", "video/webm"),
    ("file", b"%PDF-1.7", "a.pdf", "application/pdf"),
    ("file", b"PK\x03\x04", "a.docx", storage.DOCX),
    ("file", "dagbók".encode(), "a.txt", "text/plain; charset=utf-8"),
])
def test_file_types_it_takes(client, habit, kind, data, name, mime):
    entry = upload(client, habit, data, thumb=None, kind=kind, name=name).get_json()["entry"]
    got = client.get(entry["file"])
    assert entry["mime"] == mime and got.data == data and got.headers["X-Content-Type-Options"] == "nosniff"
    assert got.headers["Content-Disposition"].startswith("attachment" if kind == "file" else "inline")


def test_limits(app, client, habit, monkeypatch):
    big = {"habit_id": habit, "day": today_iso(client), "name": "a"}
    for kind, mb in (("photo", 16), ("video", 101), ("file", 21)):
        assert client.post("/api/entries/start", json={**big, "kind": kind, "size": mb * 1024 * 1024}).status_code == 400
    for size in (0, -1, True, "9", None):
        assert client.post("/api/entries/start", json={**big, "kind": "photo", "size": size}).status_code == 400
    # an upload that isn't the size it said it would be
    up = start(client, habit).get_json()
    assert client.put(up["upload"]["url"], data=JPG + b"more").status_code == 400
    assert client.put(up["upload"]["url"], data=JPG[:9]).status_code == 400
    assert client.post(f"/api/entries/{up['id']}/finish", json={}).status_code == 400
    monkeypatch.setattr("anchor.api.entries.SPACE", 2 * len(JPG))
    assert start(client, habit).status_code == 201
    assert start(client, habit).status_code == 400
    today = date.fromisoformat(today_iso(client))
    assert start(client, habit, day=(today + timedelta(days=1)).isoformat()).status_code == 400
    assert start(client, habit, day=(today - timedelta(days=1)).isoformat()).status_code == 400


def test_ten_a_day(client, habit):
    note = {"habit_id": habit, "day": today_iso(client)}
    for n in range(10):
        assert client.post("/api/entries/note", json={**note, "text": str(n)}).status_code == 201
    assert client.post("/api/entries/note", json={**note, "text": "11"}).status_code == 400


def test_finishing_twice_saves_once(client, habit):
    up = start(client, habit).get_json()
    client.put(up["upload"]["url"], data=JPG)
    for _ in range(2):
        ov = client.post(f"/api/entries/{up['id']}/finish", json={}).get_json()
    assert ov["logbook"]["count"] == 1 and miles(ov) == 20


def test_cancelled_and_abandoned_uploads_are_cleaned_up(app, client, habit, uploads):
    up = start(client, habit).get_json()
    client.put(up["upload"]["url"], data=JPG)
    client.delete(f"/api/entries/{up['id']}")
    assert files(uploads) == []
    up = start(client, habit).get_json()
    client.put(up["upload"]["url"], data=JPG)
    with app.app_context():
        db.session.query(Entry).one().created_at -= timedelta(hours=2)
        db.session.commit()
    start(client, habit)
    assert files(uploads) == []


def test_deleting_a_habit_keeps_its_logbook_but_a_goal_takes_it(client, habit, uploads):
    ov = upload(client, habit).get_json()
    client.delete(f"/api/habits/{habit}")
    entry = client.get("/api/entries").get_json()["entries"][0]
    assert entry["habit"] == "Run" and entry["habit_id"] is None and client.get(entry["file"]).status_code == 200
    client.delete(f"/api/goals/{ov['goals'][0]['id']}")
    assert client.get("/api/entries").get_json()["entries"] == [] and files(uploads) == []


def test_moving_a_habit_moves_its_logbook(client, habit):
    upload(client, habit)
    gid = make_goal(client, "Second")
    client.patch(f"/api/habits/{habit}", json={"title": "Run", "start": today_iso(client), "goal_id": gid})
    assert client.get(f"/api/entries?goal={gid}").get_json()["entries"]


def test_deleting_the_account_removes_the_files(app, client, habit, uploads):
    upload(client, habit)
    start(client, habit)
    assert client.delete("/api/account", json={"password": "password1"}).status_code == 200
    assert files(uploads) == []
    with app.app_context():
        assert db.session.query(Entry).count() == 0


def test_filters_and_pages(client, habit, monkeypatch):
    note = {"habit_id": habit, "day": today_iso(client)}
    for n in range(5):
        client.post("/api/entries/note", json={**note, "text": str(n)})
    upload(client, habit)
    monkeypatch.setattr("anchor.api.entries.PAGE", 4)
    first = client.get("/api/entries").get_json()
    rest = client.get(f"/api/entries?before={first['next']}").get_json()
    assert len(first["entries"]) == 4 and len(rest["entries"]) == 2 and rest["next"] is None
    assert len(client.get("/api/entries?kind=photo").get_json()["entries"]) == 1
    assert client.get("/api/entries?goal=999").get_json()["entries"] == []
    for bad in ("before=x", "day=x", "before=2026-01-01_999999999999999", "goal=x"):
        assert client.get(f"/api/entries?{bad}").status_code in (200, 400)


def test_editing_a_caption(client, habit):
    entry = upload(client, habit).get_json()["entry"]
    assert client.patch(f"/api/entries/{entry['id']}", json={"text": "better"}).get_json()["entry"]["text"] == "better"
    note = client.post("/api/entries/note", json={"habit_id": habit, "day": entry["day"], "text": "x"}).get_json()["entry"]
    assert client.patch(f"/api/entries/{note['id']}", json={"text": ""}).status_code == 400


def test_notes_still_work_where_files_are_off(app, client, habit):
    app.extensions["uploads"] = None
    assert start(client, habit).status_code == 503
    assert client.post("/api/entries/note", json={"habit_id": habit, "day": today_iso(client), "text": "x"}).status_code == 201
    assert overview(client)["logbook"]["files"] is False


def test_the_companion_never_sees_the_logbook(app, client, habit):
    from datetime import datetime

    from anchor.services.companion import build_context

    client.post("/api/entries/note", json={"habit_id": habit, "day": today_iso(client), "text": "secret words"})
    upload(client, habit, text="secret caption")
    assert "secret" not in build_context(overview(client), datetime.now(), "UTC")


def age_pending(app):
    with app.app_context():
        db.session.query(Entry).filter_by(status="pending").update({"created_at": utcnow() - timedelta(days=1)})
        db.session.commit()


def files_in(app):
    return [p for p in app.extensions["uploads"].folder.rglob("*") if p.is_file()]


def test_abandoned_uploads_make_room_again(app, client, habit):
    for _ in range(10):
        res = start(client, habit)
        assert client.put(res.get_json()["upload"]["url"], data=JPG).status_code == 200
    assert start(client, habit).status_code == 400
    age_pending(app)
    assert client.post("/api/entries/note", json={"habit_id": habit, "day": today_iso(client), "text": "hi"}).status_code == 201
    assert files_in(app) == []


def test_a_failed_file_delete_is_tried_again(app, client, habit, monkeypatch):
    store = app.extensions["uploads"]
    entry = upload(client, habit).get_json()["entry"]

    def down(keys):
        raise storage.StoreError("down")

    with monkeypatch.context() as m:
        m.setattr(store, "delete", down)
        assert client.delete(f"/api/goals/{entry['goal_id']}").status_code == 200
    assert len(files_in(app)) == 2
    goal = client.post("/api/goals", json={"title": "next", "habits": ["x"]}).get_json()
    client.delete(f"/api/goals/{goal['goals'][-1]['id']}")
    assert files_in(app) == []


def test_the_bucket_being_down_is_a_503(app, client, habit, monkeypatch):
    def down(*_):
        raise storage.StoreError("down")

    res = start(client, habit).get_json()
    client.put(res["upload"]["url"], data=JPG)
    with monkeypatch.context() as m:
        m.setattr(app.extensions["uploads"], "put", down)  # after the file has already moved
        assert client.post(f"/api/entries/{res['id']}/finish", json={"thumb": THUMB}).status_code == 503
    assert client.post(f"/api/entries/{res['id']}/finish", json={"thumb": THUMB}).status_code == 201


def test_odd_input_is_refused_politely(client, habit):
    day = today_iso(client)
    assert client.post("/api/entries/note", json={"habit_id": 10**30, "day": day, "text": "x"}).status_code == 404
    assert client.post("/api/entries/note", json={"habit_id": habit, "day": day, "text": "a\0b\ud800c"}).get_json()["entry"]["text"] == "abc"
    assert client.get(f"/api/entries?goal={10**30}").get_json()["entries"] == []


def test_a_deleted_habit_keeps_its_newest_name(client, habit):
    upload(client, habit)
    client.patch(f"/api/habits/{habit}", json={"title": "New name", "start": today_iso(client), "goal_id": 1})
    client.delete(f"/api/habits/{habit}")
    assert client.get("/api/entries").get_json()["entries"][0]["habit"] == "New name"
