"""the logbook: photos, videos, documents and notes added to a habit or a waypoint on a day.

a file takes three steps: start (checks it and says where to send it), the upload itself (straight to
the bucket, or to PUT .../data locally), and finish (checks what arrived and saves the entry)
"""
from __future__ import annotations

import base64
import binascii
import hashlib
import logging
import secrets
from datetime import timedelta

from flask import current_app, jsonify, redirect, request, send_file
from sqlalchemy import and_, delete, func, or_, select

from ..auth import ApiError, current_user, login_required
from ..extensions import db
from ..models import DoomedFile, Entry, Habit, User, utcnow
from ..repository import settle, user_today
from ..services.demo import FILES
from ..services.storage import INCOMING, JPEG, SHARED, LocalStore, StoreError, disposition, make_store, sniff
from . import body, bp, clean, overview_response, parse_date, text

log = logging.getLogger(__name__)

MB = 1024 * 1024
MAX_SIZE = {"photo": 15 * MB, "video": 100 * MB, "file": 20 * MB}
MAX_THUMB = 200 * 1024
PER_DAY = 10  # entries on one habit in one day
SPACE = 5 * 1024 * MB  # per person
PAGE = 48
WORDS = {"photo": "photo", "video": "video", "file": "document"}


def store():
    if "uploads" not in current_app.extensions:
        current_app.extensions["uploads"] = make_store(current_app.config)
    return current_app.extensions["uploads"]


def files_store():
    s = store()
    if s is None:
        raise ApiError("Files can't be saved on this server yet. You can still write a note.", 503)
    return s


def doom(keys: list[str]) -> None:
    """call before the commit that removes the entries, then drop_doomed() after it"""
    db.session.add_all(DoomedFile(key=k) for k in keys)


def drop_doomed() -> None:
    """deletes the files, newest first. any that can't be reached wait for the next time this runs"""
    if store() is None:
        return
    for _ in range(5):  # a delete never takes longer than this, however much there is
        rows = db.session.execute(select(DoomedFile.id, DoomedFile.key).order_by(DoomedFile.id.desc()).limit(1000)).all()
        if not rows:
            return
        try:
            store().delete([key for _, key in rows])
        except (StoreError, OSError):
            log.exception("Couldn't delete %d logbook files yet", len(rows))
            return
        db.session.execute(delete(DoomedFile).where(DoomedFile.id.in_([i for i, _ in rows])))
        db.session.commit()


def file_keys(where) -> list[str]:
    rows = db.session.execute(select(Entry.key, Entry.thumb, Entry.status).where(where, Entry.key.is_not(None))).all()
    return [k for row in rows if not row.key.startswith(SHARED) for k in _keys(*row)]


def _keys(key: str, thumb: bool, status: str) -> list[str]:
    if status == "pending":  # it may have got as far as its final place
        return [INCOMING + key, key, key + ".thumb"]
    return [key, key + ".thumb"] if thumb else [key]


def _lock() -> User:
    """one change to a person's logbook at a time, so limits and "is this file new" can't be raced"""
    return db.session.scalar(select(User).where(User.id == current_user().id).with_for_update())


def _own(entry_id: int, status: str = "saved") -> Entry:
    e = db.session.get(Entry, entry_id)
    if e is None or e.user_id != current_user().id or e.status != status:
        raise ApiError("That logbook entry doesn't exist.", 404)
    return e


def entry_dict(e: Entry) -> dict:
    return {
        "id": e.id, "goal_id": e.goal_id, "habit_id": e.habit_id, "waypoint_id": e.waypoint_id,
        "habit": e.habit.title if e.habit else e.waypoint.title if e.waypoint else e.habit_title,
        "day": e.day.isoformat(), "kind": e.kind, "text": e.text, "name": e.name, "mime": e.mime, "size": e.size,
        # the token makes the address unguessable, so a cached picture can't be asked for by number
        "thumb": f"/api/entries/{e.id}/thumb?v={e.key[-8:]}" if e.thumb else None,
        "file": f"/api/entries/{e.id}/file" if e.key else None,
    }


def _target(data: dict) -> dict:
    """what's being added to, as Entry fields, with the person's logbook locked"""
    user = _lock()
    # uploads that were never finished
    stale = and_(Entry.user_id == user.id, Entry.status == "pending", Entry.created_at < utcnow() - timedelta(hours=1))
    doom(file_keys(stale))
    db.session.execute(delete(Entry).where(stale))
    if data.get("waypoint_id") is not None:
        from .waypoints import own_waypoint

        waypoint = own_waypoint(data["waypoint_id"])
        if db.session.scalar(select(func.count(Entry.id)).where(Entry.waypoint_id == waypoint.id, Entry.status != "deleted")) >= PER_DAY:
            raise ApiError(f"A waypoint can hold {PER_DAY} entries. Delete one to make room.")
        return {"goal_id": waypoint.goal_id, "waypoint_id": waypoint.id, "habit_title": waypoint.title, "day": user_today(user)}
    hid = data.get("habit_id")
    habit = db.session.get(Habit, hid) if isinstance(hid, int) and 0 < hid < 2**31 else None
    if habit is None or habit.user_id != current_user().id:
        raise ApiError("That habit doesn't exist.", 404)
    day = parse_date(data, "day", "day")
    if day > user_today(current_user()):
        raise ApiError("You can't add to a day that hasn't happened yet.")
    if day < habit.start_date or (habit.end_date and day > habit.end_date):
        raise ApiError("That day is outside this habit's dates.")
    count = db.session.scalar(
        select(func.count(Entry.id)).where(Entry.habit_id == habit.id, Entry.day == day, Entry.status != "deleted")
    )
    if count >= PER_DAY:
        raise ApiError(f"A habit can hold {PER_DAY} entries a day. Delete one to make room.")
    return {"goal_id": habit.goal_id, "habit_id": habit.id, "habit_title": habit.title, "day": day}


def _is_new(user_id: int, entry_id: int | None, fingerprint: str) -> bool:
    """the same file only earns miles once, even after it's deleted and added again"""
    q = select(Entry.id).where(Entry.user_id == user_id, Entry.fingerprint == fingerprint, Entry.status != "pending")
    return db.session.scalar(q.where(Entry.id != entry_id).limit(1) if entry_id else q.limit(1)) is None


@bp.get("/entries")
@login_required
def list_entries():
    """?goal= &habit= &kind= &day= narrow it down, &before= carries on from the last page's `next`"""
    args = request.args
    q = select(Entry).where(Entry.user_id == current_user().id, Entry.status == "saved")
    for name, column in (("goal", Entry.goal_id), ("habit", Entry.habit_id)):
        if args.get(name):
            q = q.where(column == min(args.get(name, -1, type=int), 2**31 - 1))
    if args.get("kind"):
        q = q.where(Entry.kind == args["kind"])
    if args.get("day"):
        q = q.where(Entry.day == parse_date(args, "day", "day"))
    if args.get("before"):
        day, _, last = args["before"].partition("_")
        day = parse_date({"before": day}, "before", "day")
        last = int(last) if last.isdecimal() and len(last) < 10 else 0
        q = q.where(or_(Entry.day < day, and_(Entry.day == day, Entry.id < last)))
    rows = db.session.scalars(q.order_by(Entry.day.desc(), Entry.id.desc()).limit(PAGE + 1)).all()
    page = rows[:PAGE]
    after = f"{page[-1].day.isoformat()}_{page[-1].id}" if len(rows) > PAGE else None
    return jsonify(entries=[entry_dict(e) for e in page], next=after)


@bp.post("/entries/note")
@login_required
def add_note():
    """{"habit_id", "day", "text"}, or a waypoint_id instead of the first two"""
    data = body()
    note = text(data, "text", "note", max_len=2000)
    user = current_user()
    settle(user)
    to = _target(data)
    fingerprint = hashlib.md5(f"{to.get('habit_id')} {to['day']} {note}".encode(), usedforsecurity=False).hexdigest()
    entry = Entry(user_id=user.id, **to, kind="note",
                  text=note, status="saved", fingerprint=fingerprint, counts=_is_new(user.id, None, fingerprint))
    db.session.add(entry)
    db.session.commit()
    drop_doomed()
    return overview_response(201, entry=entry_dict(entry))


@bp.post("/entries/start")
@login_required
def start_entry():
    """{"habit_id", "day", "kind", "name", "size", "mime", "text"} -> where to send the file"""
    files = files_store()
    if current_user().demo:
        raise ApiError("Files can't be added in the demo. You can still write a note.", 403)
    data = body()
    kind = data.get("kind")
    if kind not in MAX_SIZE:
        raise ApiError("Pick a photo, a video, or a PDF, Word or text file.")
    size = data.get("size")
    if not isinstance(size, int) or isinstance(size, bool) or size <= 0:
        raise ApiError("That file is empty.")
    if size > MAX_SIZE[kind]:
        raise ApiError(f"That {WORDS[kind]} is too big. The limit is {MAX_SIZE[kind] // MB} MB.")
    to = _target(data)
    user = current_user()
    if used_space(user.id) + size > SPACE:
        raise ApiError("Your logbook is full (5 GB). Delete some files to make room.")
    mime = clean(str(data.get("mime") or "application/octet-stream"))[:100]
    entry = Entry(
        user_id=user.id, **to, kind=kind,
        text=text(data, "text", "caption", required=False, max_len=300), name=clean(str(data.get("name") or ""))[-160:],
        mime=mime, size=size, status="pending", counts=False, key=f"u{user.id}/{secrets.token_urlsafe(18)}",
    )
    db.session.add(entry)
    db.session.commit()
    drop_doomed()
    return jsonify(id=entry.id, upload=files.upload(entry.id, INCOMING + entry.key, mime, size)), 201


@bp.put("/entries/<int:entry_id>/data")
@login_required
def upload_entry(entry_id: int):
    """the file itself, only when files are kept on this machine"""
    entry = _own(entry_id, "pending")
    files = files_store()
    if not isinstance(files, LocalStore):
        raise ApiError("Files go straight to the bucket.", 404)
    if not files.receive(INCOMING + entry.key, request.stream, entry.size):
        raise ApiError("The upload was cut short. Try again.")
    return jsonify(ok=True)


@bp.post("/entries/<int:entry_id>/finish")
@login_required
def finish_entry(entry_id: int):
    """{"thumb": base64 jpeg or null}: checks the file that arrived and puts it in the logbook"""
    user = current_user()
    entry = db.session.get(Entry, entry_id)
    if entry and entry.user_id == user.id and entry.status == "saved":
        return overview_response(entry=entry_dict(entry))  # the answer got lost and it was sent again
    entry = _own(entry_id, "pending")
    key, kind, name, said = entry.key, entry.kind, entry.name, entry.size
    thumb = _thumb(body().get("thumb"))
    db.session.commit()  # nothing stays open while the bucket is being talked to
    files = files_store()
    incoming = files.check(INCOMING + key)
    # already moved: an earlier try got that far before something failed
    arrived = incoming or files.check(key)
    if arrived:
        size, fingerprint, head = arrived
        mime = sniff(kind, head, name)
        if size != said or mime is None:
            _forget(entry_id)
            raise ApiError("Anchor can't use that file. It takes JPEG, PNG and WebP photos, MP4, MOV and WebM videos, and PDF, Word and text files.")
        # the upload link still works for a few minutes, so what was checked moves out of its reach
        if incoming and not files.move(INCOMING + key, key, fingerprint):
            arrived = None
    if arrived and thumb:
        files.put(key + ".thumb", thumb, JPEG)

    settle(user)
    _lock()
    entry = db.session.get(Entry, entry_id, populate_existing=True)
    if entry is None or entry.status == "deleted":  # deleted while this ran
        if arrived:
            doom([key, key + ".thumb"])
        db.session.commit()
        drop_doomed()
        raise ApiError("That logbook entry doesn't exist.", 404)
    if entry.status == "saved":  # sent twice at once, and the other one was quicker
        return overview_response(entry=entry_dict(entry))
    if not arrived:
        db.session.rollback()
        raise ApiError("The file didn't arrive. Try again.")
    entry.mime, entry.fingerprint, entry.thumb = mime, fingerprint, bool(thumb)
    entry.counts = _is_new(user.id, entry.id, fingerprint)
    entry.status = "saved"
    db.session.commit()
    return overview_response(201, entry=entry_dict(entry))


def _forget(entry_id: int) -> None:
    where = and_(Entry.id == entry_id, Entry.status == "pending")
    doom(file_keys(where))
    db.session.execute(delete(Entry).where(where))
    db.session.commit()
    drop_doomed()


def _thumb(raw) -> bytes | None:
    if not isinstance(raw, str) or len(raw) > MAX_THUMB * 4 // 3 + 4:
        return None
    try:
        data = base64.b64decode(raw, validate=True)
    except (binascii.Error, ValueError):
        return None
    return data if data.startswith(b"\xff\xd8\xff") else None


@bp.patch("/entries/<int:entry_id>")
@login_required
def edit_entry(entry_id: int):
    entry = _own(entry_id)
    note = entry.kind == "note"
    entry.text = text(body(), "text", "note" if note else "caption", required=note, max_len=2000 if note else 300)
    db.session.commit()
    return jsonify(entry=entry_dict(entry))


@bp.delete("/entries/<int:entry_id>")
@login_required
def delete_entry(entry_id: int):
    """removes the file and everything written about it. an empty row stays so its miles do too"""
    _lock()
    entry = db.session.get(Entry, entry_id)
    if entry is None or entry.user_id != current_user().id or entry.status == "deleted":
        raise ApiError("That logbook entry doesn't exist.", 404)
    doom(file_keys(Entry.id == entry.id))
    if entry.status == "pending":  # an upload that was cancelled
        db.session.delete(entry)
    else:
        entry.status = "deleted"
        entry.text = entry.name = entry.mime = entry.habit_title = ""
        entry.key, entry.size, entry.thumb = None, 0, False
    db.session.commit()
    drop_doomed()
    return overview_response()


@bp.get("/entries/<int:entry_id>/thumb")
@login_required
def entry_thumb(entry_id: int):
    entry = _own(entry_id)
    if not entry.thumb:
        raise ApiError("No picture for this entry.", 404)
    if entry.key.startswith(SHARED):
        return send_file(FILES / entry.name, mimetype=JPEG)
    files = files_store()
    if not isinstance(files, LocalStore):
        res = redirect(files.link(entry.key + ".thumb", JPEG, "", False))
        res.headers["Cache-Control"] = "private, max-age=600"  # shorter than the link lasts
        return res
    path = files.path(entry.key + ".thumb")
    if not path.is_file():
        raise ApiError("No picture for this entry.", 404)
    return send_file(path, mimetype=JPEG)


@bp.get("/entries/<int:entry_id>/file")
@login_required
def entry_file(entry_id: int):
    """?download=1 saves it. documents always download, so nothing uploaded ever runs as a page"""
    entry = _own(entry_id)
    if not entry.key:
        raise ApiError("There's no file on this entry.", 404)
    download = entry.kind == "file" or bool(request.args.get("download"))
    if entry.key.startswith(SHARED):
        path = FILES / entry.name
    else:
        files = files_store()
        if not isinstance(files, LocalStore):
            return redirect(files.link(entry.key, entry.mime, entry.name, download))
        path = files.path(entry.key)
    if not path.is_file():
        raise ApiError("That file is missing.", 404)
    res = send_file(path, mimetype=entry.mime, conditional=True)  # conditional: videos need byte ranges to seek
    res.headers["Content-Disposition"] = disposition(entry.name, download)
    res.headers["Content-Security-Policy"] = "sandbox; default-src 'none'; img-src 'self'; media-src 'self'"
    return res


@bp.errorhandler(StoreError)
def bucket_down(err):
    log.warning("The logbook's bucket didn't answer: %s", err.__cause__ or err)
    db.session.rollback()
    return jsonify(error="The logbook's files can't be reached right now. Try again in a minute."), 503


def used_space(user_id: int) -> int:
    return db.session.scalar(select(func.coalesce(func.sum(Entry.size), 0)).where(Entry.user_id == user_id))


def logbook_summary(user: User) -> dict:
    user_id = user.id
    count = db.session.scalar(select(func.count(Entry.id)).where(Entry.user_id == user_id, Entry.status == "saved"))
    return {"files": store() is not None and not user.demo, "count": count, "used": used_space(user_id), "limit": SPACE}
