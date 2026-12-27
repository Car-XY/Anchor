# run from backend/:
#   flask --app wsgi import-legacy goal_tracker.db
#   flask --app wsgi seed-demo --username demo --password demo1234
from __future__ import annotations

import secrets
import sqlite3
from datetime import date, timedelta
from pathlib import Path

import click
from flask import Flask
from sqlalchemy import func, select
from werkzeug.security import generate_password_hash

from .extensions import db
from .models import CrewLink, Goal, Habit, HabitLog, Reflection, User
from .schema import adopt_orphan_habits
from .services.demo import CREW, crew_logs, demo_goals, demo_habits, demo_reflections


def register_cli(app: Flask) -> None:
    @app.cli.command("bucket-cors")
    @click.argument("origins", nargs=-1, required=True)
    def bucket_cors(origins: tuple[str, ...]):
        """Let pages at these addresses upload to the logbook's bucket, like https://my-anchor.example"""
        from .services.storage import BucketStore, make_store

        store = make_store(app.config)
        if not isinstance(store, BucketStore):
            raise click.ClickException("No bucket is set up. Add its variables to this service first.")
        store.allow_uploads_from([o.rstrip("/") for o in origins])
        click.echo(f"Uploads allowed from {', '.join(origins)}")

    @app.cli.command("import-legacy")
    @click.argument("path", type=click.Path(exists=True, dir_okay=False, path_type=Path))
    def import_legacy(path: Path):
        """Copy users, habits, logs and reflections over from the old goal_tracker.db"""
        src = sqlite3.connect(path)
        src.row_factory = sqlite3.Row
        user_map: dict[int, int] = {}
        habit_map: dict[int, int] = {}
        counts = dict(users=0, skipped=0, habits=0, logs=0, reflections=0)

        for row in src.execute("SELECT id, username, hash FROM users"):
            exists = db.session.scalar(
                select(User).where(func.lower(User.username) == row["username"].lower())
            )
            if exists:
                counts["skipped"] += 1
                continue
            # old db used werkzeug hashes too so passwords carry over
            user = User(username=row["username"], password_hash=row["hash"])
            db.session.add(user)
            db.session.flush()
            user_map[row["id"]] = user.id
            counts["users"] += 1

        for row in src.execute("SELECT * FROM habits"):
            if row["user_id"] not in user_map:
                continue
            start = date.fromisoformat(row["start_date"])
            end = date.fromisoformat(row["end_date"]) if row["end_date"] else None
            if end and end < start:
                end = None
            colour = row["colour"] if row["colour"] and row["colour"].lower() != "#ffffff" else "#5EC8E5"
            habit = Habit(
                user_id=user_map[row["user_id"]],
                title=row["habit"],
                description=row["description"] or "",
                start_date=start,
                end_date=end,
                colour=colour.upper(),
            )
            db.session.add(habit)
            db.session.flush()
            habit_map[row["id"]] = habit.id
            counts["habits"] += 1

        for row in src.execute("SELECT habit_id, completed_date FROM habit_logs"):
            if row["habit_id"] in habit_map:
                db.session.add(HabitLog(habit_id=habit_map[row["habit_id"]], completed_on=date.fromisoformat(row["completed_date"])))
                counts["logs"] += 1

        for row in src.execute("SELECT * FROM reflections"):
            if row["user_id"] in user_map:
                db.session.add(Reflection(
                    user_id=user_map[row["user_id"]],
                    title=row["title"],
                    entry_date=date.fromisoformat(row["date"]),
                    content=row["content"],
                ))
                counts["reflections"] += 1

        db.session.commit()
        adopt_orphan_habits()  # the old app had no goals, so each user gets a starter one
        click.echo(
            "Imported {users} users ({skipped} already existed), {habits} habits, "
            "{logs} logged days and {reflections} reflections.".format(**counts)
        )

    @app.cli.command("seed-demo")
    @click.option("--username", default="demo", show_default=True)
    @click.option("--password", default="demo1234", show_default=True)
    @click.option("--timezone", "tz", default="America/Toronto", show_default=True)
    @click.option("--rough", is_flag=True, help="Give the last week a rough patch to see the storm.")
    def seed_demo(username: str, password: str, tz: str, rough: bool):
        """Make a demo account with ~6 weeks of fake goals, habits, reflections and a small crew"""
        if db.session.scalar(select(User).where(func.lower(User.username) == username.lower())):
            raise click.ClickException(f"User {username!r} already exists.")
        user = User(username=username, password_hash=generate_password_hash(password), timezone=tz)
        db.session.add(user)
        db.session.flush()
        from .repository import user_today

        today = user_today(user)
        goals = {}
        for i, g in enumerate(demo_goals()):
            goal = Goal(user_id=user.id, title=g["title"], identity=g["identity"], style=g["style"],
                        colour=g["color"], position=i)
            db.session.add(goal)
            db.session.flush()
            goals[g["key"]] = goal
        for h in demo_habits(today, rate_scale=0.35 if rough else 1.0):
            habit = Habit(
                user_id=user.id, goal_id=goals[h["goal"]].id, title=h["title"], description=h["notes"],
                start_date=h["start"], end_date=h["end"], colour=h["color"],
            )
            habit.logs = [HabitLog(completed_on=d) for d in sorted(h["done"])]
            db.session.add(habit)
        for r in demo_reflections(today):
            db.session.add(Reflection(user_id=user.id, title=r["title"], entry_date=r["date"], content=r["content"]))

        # a few crewmates so the leaderboard has someone on it. they get random
        # passwords, so nobody can log in as them
        for n, (name, animal, rate, days) in enumerate(CREW):
            mate = db.session.scalar(select(User).where(func.lower(User.username) == name))
            if mate is None:
                mate = User(username=name, password_hash=generate_password_hash(secrets.token_urlsafe(24)),
                            timezone=tz, companion_animal=animal)
                db.session.add(mate)
                db.session.flush()
                goal = Goal(user_id=mate.id, title="Steady habits", style="classic", colour="#5EC8E5")
                db.session.add(goal)
                db.session.flush()
                for k in range(2):
                    habit = Habit(user_id=mate.id, goal_id=goal.id, title=f"Habit {k + 1}", description="",
                                  start_date=today - timedelta(days=days), end_date=None, colour="#5EC8E5")
                    habit.logs = [HabitLog(completed_on=d) for d in crew_logs(today, rate, days, seed=n * 10 + k)]
                    db.session.add(habit)
            db.session.add_all([CrewLink(user_id=user.id, friend_id=mate.id), CrewLink(user_id=mate.id, friend_id=user.id)])
        db.session.commit()
        click.echo(f"Created {username!r} with password {password!r} and a crew of {len(CREW)}.")
