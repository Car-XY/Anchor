"""a look around: a sample account anyone can open, before signing up or right after.

each visitor gets their own copy (services/sample.py), as a separate user marked `demo`, so everything
in it works and nothing in it can touch a real account. the session remembers whose account to go back
to. a copy goes when its visitor leaves, or a day later if they just close the tab.
"""
from __future__ import annotations

import secrets
from datetime import date, datetime, time, timedelta, timezone
from threading import Lock

from flask import jsonify, session
from flask_wtf.csrf import generate_csrf
from sqlalchemy import delete, func, insert, select
from sqlalchemy.orm import aliased

from ..auth import ApiError, current_user, home_user, start_session, valid_timezone
from ..extensions import db
from ..models import (
    ChatMessage, Cheer, CrewLink, Entry, Goal, Habit, HabitLog, Pause, Reflection, User, Waypoint, as_utc, utcnow,
)
from ..repository import user_now, user_today
from ..services import demo as sample
from ..services.storage import JPEG, SHARED
from . import body, bp

LASTS = timedelta(days=1)
AT_ONCE = 200  # copies kept at the same time. anyone can open one, so they can't be allowed to fill the database
_opening = Lock()  # so the count is right, and a rush of visitors is served one by one


def expired(user: User) -> bool:
    return user.demo and as_utc(user.created_at) < utcnow() - LASTS


def discard(user: User) -> None:
    """a demo account, with its made-up crew. everything else in them goes by ON DELETE CASCADE"""
    crew = select(CrewLink.friend_id).where(CrewLink.user_id == user.id)
    ids = [user.id, *db.session.scalars(select(User.id).where(User.id.in_(crew), User.demo))]
    db.session.expunge(user)
    db.session.execute(delete(User).where(User.id.in_(ids), User.demo))
    db.session.commit()


@bp.post("/demo")
def open_demo():
    """{"timezone": "..."}: signs this browser in to a fresh copy"""
    user = current_user()
    if user and user.demo:
        return jsonify(user=user.to_dict(), csrf=generate_csrf())
    zone = valid_timezone(body().get("timezone")) or (user.timezone if user else "UTC")
    with _opening:
        db.session.execute(delete(User).where(User.demo, User.created_at < utcnow() - LASTS, User.id.not_in(_seeded_crew())))
        copies = db.session.scalar(select(func.count(User.id)).where(User.demo, User.username.startswith(f"{sample.NAME} ")))
        if copies >= AT_ONCE:
            db.session.commit()
            raise ApiError("A lot of people are looking around right now. Try the demo again later.", 503)
        demo = _person(sample.NAME, secrets.token_hex(8), zone)
        fill(demo)
        db.session.commit()
    start_session(demo, home=user)
    return jsonify(user=demo.to_dict(), csrf=generate_csrf()), 201


@bp.delete("/demo")
def leave_demo():
    """back to the account it was opened from, or to the sign-in page"""
    user, home = current_user(), home_user()
    if user is None or user.demo:
        if user:
            discard(user)
        if home:
            start_session(home)
        else:
            session.clear()
        user = home
    return jsonify(user=user.to_dict() if user else None, csrf=generate_csrf())


def _seeded_crew():
    """the crew of a login made by `flask seed-demo`, which stays"""
    friend = aliased(User)
    return select(CrewLink.user_id).join(friend, friend.id == CrewLink.friend_id).where(~friend.demo)


def fill(robin: User, last_week: float = 1.0) -> None:
    """gives an empty account the sample data, without committing it. last_week: see services/demo.py"""
    today = user_today(robin)
    here = user_now(robin).tzinfo

    def at(day: date, hour: int = 9) -> datetime:
        return datetime.combine(day, time(hour), here).astimezone(timezone.utc)  # sqlite drops the timezone

    logs: list[dict] = []
    files: dict[str, Entry] = {}
    for i, g in enumerate(sample.GOALS):
        ended = sample.day_of(today, *g.ended) if g.ended else None
        done_on = ended if g.status == "completed" else None
        goal = Goal(
            user_id=robin.id, title=g.title, identity=g.identity, style=g.style, colour=g.colour, position=i,
            start_miles=0, created_at=at(sample.day_of(today, g.from_week, 0)), status=g.status, completed_on=done_on,
            laurel_on=done_on, target_on=today + timedelta(days=g.target_in) if g.target_in else None,
        )
        db.session.add(goal)
        db.session.flush()
        if ended:
            back = today + timedelta(days=g.back_in) if g.back_in else None
            db.session.add(Pause(goal_id=goal.id, start=ended, until=back))
        if g.paused:
            first, back = (sample.day_of(today, *d) for d in g.paused)
            db.session.add(Pause(goal_id=goal.id, start=first, until=back))
        db.session.add_all(
            Waypoint(goal_id=goal.id, title=title, reached_on=sample.day_of(today, week, 5) if week is not None else None)
            for title, week in g.waypoints
        )
        for h in g.habits:
            habit = Habit(
                user_id=robin.id, goal_id=goal.id, title=h.title, description=h.notes, colour=g.colour,
                start_date=sample.day_of(today, h.from_week, 0), days=h.days, per_week=h.per_week,
                target=h.target, unit=h.unit, remind_at=h.remind_at,
            )
            db.session.add(habit)
            db.session.flush()
            days = sample.logs(g, h, today, last_week)
            logs += [{"habit_id": habit.id, "completed_on": d, "amount": n} for d, n in days.items()]
            held = sorted(d for d, n in days.items() if d < today and (n is None or n >= h.target))
            about = {"user_id": robin.id, "goal_id": goal.id, "habit_id": habit.id, "habit_title": h.title}
            db.session.add_all(
                Entry(**about, day=day, kind="note", text=text, fingerprint=f"demo {habit.id} {day}", created_at=at(day, 20))
                for day, text in sample.notebook(h, held)
            )
            for week, weekday, name, caption in h.files:
                want = sample.day_of(today, week, weekday)
                day = min(held, key=lambda d: abs((d - want).days))
                photo = name.endswith(".jpg")
                files[name] = Entry(
                    **about, day=day, kind="photo" if photo else "file", text=caption, name=name, thumb=photo,
                    mime=JPEG if photo else "text/plain; charset=utf-8", size=(sample.FILES / name).stat().st_size,
                    key=SHARED + name, fingerprint=f"demo {name}", created_at=at(day, 20),
                )
                db.session.add(files[name])
        if g.then_now:
            db.session.flush()
            goal.then_id, goal.now_id = (files[name].id for name in g.then_now)
    db.session.add_all(
        Reflection(user_id=robin.id, title=title, entry_date=sample.day_of(today, week, weekday), content=content,
                   mood=mood, tags=tags, created_at=at(sample.day_of(today, week, weekday), 21))
        for week, weekday, mood, tags, title, content in sample.JOURNAL
    )
    talked = at(today - timedelta(days=1), 21)
    db.session.add_all(
        ChatMessage(user_id=robin.id, role=role, content=content, created_at=talked + timedelta(minutes=i))
        for i, (role, content) in enumerate(sample.CHAT)
    )

    crew = {}
    for name, animal, habits, rate, days in sample.CREW:
        mate = crew[name] = _person(name, secrets.token_hex(8), robin.timezone, companion_animal=animal)
        start = today - timedelta(days=days)
        goal = Goal(user_id=mate.id, title="Steady habits", start_miles=0, created_at=at(start))
        db.session.add(goal)
        db.session.flush()
        rows = [Habit(user_id=mate.id, goal_id=goal.id, title=f"Habit {k + 1}", start_date=start) for k in range(habits)]
        db.session.add_all(rows)
        db.session.flush()
        logs += [
            {"habit_id": habit.id, "completed_on": d, "amount": None}
            for k, habit in enumerate(rows) for d in sample.crew_logs(name, k, rate, days, today)
        ]
        db.session.add_all([CrewLink(user_id=robin.id, friend_id=mate.id), CrewLink(user_id=mate.id, friend_id=robin.id)])
    db.session.add_all(
        Cheer(from_id=crew[name].id, to_id=robin.id, kind=kind, day=today - timedelta(days=ago))
        for name, kind, ago in sample.CHEERS
    )
    db.session.execute(insert(HabitLog), logs)


def _person(name: str, tag: str, zone: str, **settings) -> User:
    # nobody can register a name with a space in it, so these never take one someone wants. "!" isn't
    # a hash, so no password opens them
    user = User(username=f"{name} {tag}", password_hash=f"!{secrets.token_urlsafe(24)}", timezone=zone, demo=True, **settings)
    db.session.add(user)
    db.session.flush()
    return user
