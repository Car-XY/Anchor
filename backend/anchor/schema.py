"""small in-place upgrades for databases made before goals and crews existed.

create_all() only makes missing tables, it never adds columns to existing ones,
so the new columns are added here. every step checks first, so this is safe
to run on every start (and on a brand new database it does nothing).
"""
from __future__ import annotations

import logging

from sqlalchemy import inspect, select, text
from sqlalchemy.exc import OperationalError, ProgrammingError

from .extensions import db

log = logging.getLogger(__name__)

# column name -> sql to add it. both work on sqlite and postgres
_COLUMNS = {
    "habits": {
        "goal_id": "ALTER TABLE habits ADD COLUMN goal_id INTEGER REFERENCES goals (id) ON DELETE CASCADE",
        "days": "ALTER TABLE habits ADD COLUMN days INTEGER NOT NULL DEFAULT 127",
        "per_week": "ALTER TABLE habits ADD COLUMN per_week INTEGER",
        "target": "ALTER TABLE habits ADD COLUMN target INTEGER",
        "unit": "ALTER TABLE habits ADD COLUMN unit VARCHAR(24) NOT NULL DEFAULT ''",
        "remind_at": "ALTER TABLE habits ADD COLUMN remind_at VARCHAR(5)",
        "position": "ALTER TABLE habits ADD COLUMN position INTEGER NOT NULL DEFAULT 0",
    },
    "habit_logs": {
        "amount": "ALTER TABLE habit_logs ADD COLUMN amount INTEGER",
    },
    "goals": {
        "status": "ALTER TABLE goals ADD COLUMN status VARCHAR(12) NOT NULL DEFAULT 'active'",
        "completed_on": "ALTER TABLE goals ADD COLUMN completed_on DATE",
        "start_miles": "ALTER TABLE goals ADD COLUMN start_miles INTEGER",
        "target_on": "ALTER TABLE goals ADD COLUMN target_on DATE",
        "laurel_on": "ALTER TABLE goals ADD COLUMN laurel_on DATE",
        "then_id": "ALTER TABLE goals ADD COLUMN then_id INTEGER",
        "now_id": "ALTER TABLE goals ADD COLUMN now_id INTEGER",
        "finish": "ALTER TABLE goals ADD COLUMN finish INTEGER",
        "wake": "ALTER TABLE goals ADD COLUMN wake INTEGER",
        "masthead": "ALTER TABLE goals ADD COLUMN masthead INTEGER",
    },
    # only databases that ran an unfinished version of the logbook lack these two
    "entries": {
        "waypoint_id": "ALTER TABLE entries ADD COLUMN waypoint_id INTEGER REFERENCES waypoints (id) ON DELETE SET NULL",
    },
    "goal_weeks": {
        "waypoint": "ALTER TABLE goal_weeks ADD COLUMN waypoint INTEGER NOT NULL DEFAULT 0",
    },
    "reflections": {
        "mood": "ALTER TABLE reflections ADD COLUMN mood INTEGER",
        "tags": "ALTER TABLE reflections ADD COLUMN tags VARCHAR(200) NOT NULL DEFAULT ''",
    },
    "users": {
        "crew_code": "ALTER TABLE users ADD COLUMN crew_code VARCHAR(12)",
        "demo": "ALTER TABLE users ADD COLUMN demo BOOLEAN NOT NULL DEFAULT false",
    },
}
# same names create_all would give them (see the naming convention in extensions.py)
_INDEXES = (
    "CREATE INDEX IF NOT EXISTS ix_habits_goal_id ON habits (goal_id)",
    "CREATE UNIQUE INDEX IF NOT EXISTS ix_users_crew_code ON users (crew_code)",
)

DEFAULT_GOAL = {"title": "My anchor", "identity": "", "style": "classic"}


def upgrade() -> None:
    engine = db.engine
    insp = inspect(engine)
    for table, columns in _COLUMNS.items():
        have = {c["name"] for c in insp.get_columns(table)}
        for name, sql in columns.items():
            if name in have:
                continue
            try:
                with engine.begin() as conn:
                    conn.execute(text(sql))
                log.info("Added %s.%s", table, name)
            except (OperationalError, ProgrammingError):
                # another worker got there first
                if name not in {c["name"] for c in inspect(engine).get_columns(table)}:
                    raise
    with engine.begin() as conn:
        for sql in _INDEXES:
            conn.execute(text(sql))
    adopt_orphan_habits()


def adopt_orphan_habits() -> int:
    """habits from before goals existed go under one starter goal per user"""
    from .models import Goal, Habit

    rows = db.session.execute(select(Habit).where(Habit.goal_id.is_(None)).order_by(Habit.id)).scalars().all()
    if not rows:
        return 0
    goals: dict[int, Goal] = {}
    for habit in rows:
        goal = goals.get(habit.user_id)
        if goal is None:
            goal = Goal(user_id=habit.user_id, colour=habit.colour or "#5EC8E5", **DEFAULT_GOAL)
            db.session.add(goal)
            db.session.flush()
            goals[habit.user_id] = goal
        habit.goal_id = goal.id
    db.session.commit()
    log.info("Moved %d habits under starter goals for %d users", len(rows), len(goals))
    return len(rows)
