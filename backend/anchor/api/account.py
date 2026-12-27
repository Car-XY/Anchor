from __future__ import annotations

import csv
import io
from datetime import datetime, timezone

from flask import Response, jsonify, session
from sqlalchemy import delete, or_, select
from werkzeug.security import generate_password_hash

from ..auth import ApiError, current_user, login_required, password_mark, password_ok, valid_timezone
from ..extensions import db
from ..models import ANIMALS, Cheer, CrewLink, Entry, Goal, GoalWeek, Habit, HabitLog
from ..repository import build_overview
from . import body, bp, text


@bp.patch("/account")
@login_required
def update_account():
    """update timezone and/or companion settings"""
    user = current_user()
    data = body()
    if "timezone" in data:
        tz = valid_timezone(data.get("timezone"))
        if not tz:
            raise ApiError("That timezone isn't recognised.", field="timezone")
        user.timezone = tz
    companion = data.get("companion")
    companion = companion if isinstance(companion, dict) else {}
    if "animal" in companion:
        if companion["animal"] not in ANIMALS:
            raise ApiError("Pick one of the listed companions.", field="animal")
        user.companion_animal = companion["animal"]
        user.nudge_key = None  # new character, new tip
    if "name" in companion:
        user.companion_name = text(companion, "name", "name for your companion", max_len=32)
        user.nudge_key = None
    if "roam" in companion:
        user.companion_roam = bool(companion["roam"])
    db.session.commit()
    return jsonify(user=user.to_dict())


def _check_password(user, data: dict, key: str = "password") -> None:
    if not password_ok(user.username, user.password_hash, data.get(key)):
        raise ApiError("That password isn't right.", 403, field=key)


@bp.post("/account/password")
@login_required
def change_password():
    """{"current": "...", "new": "...", "confirmation": "..."}"""
    user = current_user()
    data = body()
    _check_password(user, data, "current")
    new = data.get("new")
    if not isinstance(new, str) or len(new) < 8:
        raise ApiError("Use at least 8 characters for your new password.", field="new")
    if new != (data.get("confirmation") or ""):
        raise ApiError("The new passwords don't match.", field="confirmation")
    user.password_hash = generate_password_hash(new)
    db.session.commit()
    session["mark"] = password_mark(user)  # stay signed in here. every other device has to sign in again
    return jsonify(ok=True)


@bp.get("/account/export")
@login_required
def export_data():
    """everything Anchor holds about you. ?format=csv gives one row per logged day instead"""
    from flask import request

    user = current_user()
    stamp = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    if request.args.get("format") == "csv":
        rows = db.session.execute(
            select(Habit.title, HabitLog.completed_on, HabitLog.amount, Habit.unit)
            .join(HabitLog, HabitLog.habit_id == Habit.id)
            .where(Habit.user_id == user.id)
            .order_by(HabitLog.completed_on, Habit.title)
        ).all()
        out = io.StringIO()
        w = csv.writer(out)
        w.writerow(["date", "habit", "amount", "unit"])
        for title, day, amount, unit in rows:
            w.writerow([day.isoformat(), title, "" if amount is None else amount, unit or ""])
        return Response(
            out.getvalue(), mimetype="text/csv",
            headers={"Content-Disposition": f"attachment; filename=anchor-logs-{stamp}.csv"},
        )
    ov = build_overview(user)
    # full history, not just the overview's window
    logs = db.session.execute(
        select(HabitLog.habit_id, HabitLog.completed_on, HabitLog.amount)
        .join(Habit, Habit.id == HabitLog.habit_id)
        .where(Habit.user_id == user.id)
        .order_by(HabitLog.completed_on)
    ).all()
    data = {
        "exported_at": datetime.now(timezone.utc).isoformat(),
        "account": user.to_dict(),
        "goals": ov["goals"],
        "weeks": [
            {"goal_id": w.goal_id, "monday": w.monday.isoformat(), "due": w.due, "held": w.held,
             "on_course": w.on_course, "miles": w.miles, "bonus": w.bonus, "waypoint": w.waypoint}
            for w in db.session.scalars(
                select(GoalWeek).join(Goal, Goal.id == GoalWeek.goal_id)
                .where(Goal.user_id == user.id).order_by(GoalWeek.goal_id, GoalWeek.monday))
        ],
        "anchors": ov["anchors"],
        "logbook": [
            {"date": e.day.isoformat(), "goal_id": e.goal_id, "habit_id": e.habit_id, "waypoint_id": e.waypoint_id, "kind": e.kind, "text": e.text, "file": e.name}
            for e in db.session.scalars(
                select(Entry).where(Entry.user_id == user.id, Entry.status == "saved").order_by(Entry.day, Entry.id))
        ],
        "habits": [{k: h[k] for k in ("id", "goal_id", "title", "notes", "start", "end", "days", "per_week", "target", "unit", "remind_at")} for h in ov["habits"]],
        "logs": [{"habit_id": hid, "date": d.isoformat(), "amount": a} for hid, d, a in logs],
        "journal": ov["reflections"],
        "chat": [m.to_dict() for m in user.messages],
    }
    res = jsonify(data)
    res.headers["Content-Disposition"] = f"attachment; filename=anchor-export-{stamp}.json"
    return res


@bp.delete("/account")
@login_required
def delete_account():
    """{"password": "..."}: deletes the account and everything in it"""
    user = current_user()
    data = body()
    _check_password(user, data)
    if data.get("check_only"):
        # lets the app check the password before it asks "are you sure?"
        return jsonify(ok=True, checked=True)
    from .entries import doom, drop_doomed, file_keys

    doom(file_keys(Entry.user_id == user.id))
    # crew links and cheers point at you from other accounts too
    db.session.execute(delete(CrewLink).where(or_(CrewLink.user_id == user.id, CrewLink.friend_id == user.id)))
    db.session.execute(delete(Cheer).where(or_(Cheer.from_id == user.id, Cheer.to_id == user.id)))
    db.session.delete(user)
    db.session.commit()
    drop_doomed()
    session.clear()
    return jsonify(ok=True)
