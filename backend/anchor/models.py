from __future__ import annotations

from datetime import date, datetime, timezone

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, String, Text, UniqueConstraint, false
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .extensions import db

ANIMALS = ("seal", "fish", "shark", "turtle", "octopus")
ANCHOR_STYLES = ("classic", "navy", "mushroom", "grapnel", "danforth", "plough", "killick",
                 "claw", "stockless", "northill", "trotman", "northstar")
# not on offer until they're earned: weeks on course in one goal, or days with a logbook entry over all goals
LOCKED_ANCHORS = {
    "killick": ("weeks", 2), "claw": ("weeks", 8), "stockless": ("weeks", 12),
    "northill": ("days", 40), "trotman": ("weeks", 26), "northstar": ("weeks", 52),
}
GOAL_STATUSES = ("active", "paused", "completed", "archived")
CHEERS = ("wave", "anchor", "star", "fire")


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def as_utc(value: datetime) -> datetime:
    """sqlite loses the timezone but everything is saved in utc anyway"""
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value


class User(db.Model):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    username: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    timezone: Mapped[str] = mapped_column(String(64), default="UTC")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    # companion settings
    companion_animal: Mapped[str] = mapped_column(String(16), default="seal")
    companion_name: Mapped[str] = mapped_column(String(32), default="Pip")
    # off by default: a companion chasing the cursor covered nav labels and form fields in testing
    companion_roam: Mapped[bool] = mapped_column(default=False)
    # last tip, so we don't call the model on every page load
    nudge_key: Mapped[str | None] = mapped_column(String(64))
    nudge_text: Mapped[str | None] = mapped_column(Text)
    # shared with friends so they can add you to their crew (leaderboard)
    crew_code: Mapped[str | None] = mapped_column(String(12), unique=True, index=True)
    # a sample account someone is looking around in, or one of its crewmates (api/demo.py)
    demo: Mapped[bool] = mapped_column(default=False, server_default=false())

    goals: Mapped[list[Goal]] = relationship(
        back_populates="user", cascade="all, delete-orphan", order_by="Goal.position, Goal.id"
    )
    habits: Mapped[list[Habit]] = relationship(
        back_populates="user", cascade="all, delete-orphan", order_by="Habit.id"
    )
    reflections: Mapped[list[Reflection]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )
    messages: Mapped[list[ChatMessage]] = relationship(
        back_populates="user", cascade="all, delete-orphan", order_by="ChatMessage.id"
    )

    __table_args__ = (CheckConstraint(f"companion_animal IN {ANIMALS!r}", name="animal"),)

    @property
    def name(self) -> str:
        """the username to show. a demo's has a tag after a space, to keep it unique"""
        return self.username.split(" ")[0] if self.demo else self.username

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "username": self.name,
            "demo": self.demo,
            "timezone": self.timezone,
            "companion": {
                "animal": self.companion_animal,
                "name": self.companion_name,
                "roam": self.companion_roam,
            },
        }


class Goal(db.Model):
    """an anchored goal: who you want to be. habits hang off it"""

    __tablename__ = "goals"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(80))
    identity: Mapped[str] = mapped_column(String(160), default="")  # "I am someone who..."
    style: Mapped[str] = mapped_column(String(16), default="classic")
    colour: Mapped[str] = mapped_column(String(7), default="#5EC8E5")
    position: Mapped[int] = mapped_column(default=0)
    # active, paused (habits rest, nothing is due), completed (on the trophy shelf) or archived (hidden)
    status: Mapped[str] = mapped_column(String(12), default="active", server_default="active")
    completed_on: Mapped[date | None]
    # miles the goal set sail with. None = made before miles existed, worked out once from its
    # logs so its boat never drops a tier (see services/voyage.py and repository.settle)
    start_miles: Mapped[int | None]
    target_on: Mapped[date | None]  # a finish line to aim for. it earns nothing by itself
    laurel_on: Mapped[date | None]  # completed after enough weeks on course (services/voyage.py). kept for good
    # "then and now": two photos from its logbook, by entry id
    then_id: Mapped[int | None]
    now_id: Mapped[int | None]
    # mastery its boat wears: 0 for none, 1 to 3 for a level, None for the best one earned (services/voyage.py)
    finish: Mapped[int | None]
    wake: Mapped[int | None]
    masthead: Mapped[int | None]
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    user: Mapped[User] = relationship(back_populates="goals")
    habits: Mapped[list[Habit]] = relationship(
        back_populates="goal", cascade="all", passive_deletes=True, order_by="Habit.id"
    )


class Habit(db.Model):
    __tablename__ = "habits"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    # nullable only so older databases can be upgraded in place (see schema.py). the api always sets it
    goal_id: Mapped[int | None] = mapped_column(ForeignKey("goals.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(120))
    description: Mapped[str] = mapped_column(Text, default="")
    start_date: Mapped[date]
    end_date: Mapped[date | None]
    colour: Mapped[str] = mapped_column(String(7), default="#5EC8E5")
    # weekdays it's scheduled on: bit 0 = Monday ... bit 6 = Sunday. 127 = every day
    days: Mapped[int] = mapped_column(default=127, server_default="127")
    # flexible schedule: this many times a week, any days (overrides days when set)
    per_week: Mapped[int | None]
    # quantity target, like 20 (pages) or 8 (glasses). a day with less gets partial credit
    target: Mapped[int | None]
    unit: Mapped[str] = mapped_column(String(24), default="", server_default="")
    # a daily reminder, "HH:MM" in the user's time, shown as an OS notification
    remind_at: Mapped[str | None] = mapped_column(String(5))
    position: Mapped[int] = mapped_column(default=0, server_default="0")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    user: Mapped[User] = relationship(back_populates="habits")
    goal: Mapped[Goal | None] = relationship(back_populates="habits")
    logs: Mapped[list[HabitLog]] = relationship(
        back_populates="habit", cascade="all, delete-orphan", passive_deletes=True
    )

    __table_args__ = (
        CheckConstraint("end_date IS NULL OR end_date >= start_date", name="date_order"),
    )


class HabitLog(db.Model):
    """one row per day a habit was done"""

    __tablename__ = "habit_logs"

    id: Mapped[int] = mapped_column(primary_key=True)
    habit_id: Mapped[int] = mapped_column(ForeignKey("habits.id", ondelete="CASCADE"))
    completed_on: Mapped[date]
    # how much was done, for habits with a quantity target. None means fully done
    amount: Mapped[int | None]

    habit: Mapped[Habit] = relationship(back_populates="logs")

    __table_args__ = (
        UniqueConstraint("habit_id", "completed_on", name="uq_habit_logs_habit_day"),
        Index("ix_habit_logs_habit_day", "habit_id", "completed_on"),
    )


class Pause(db.Model):
    """days a goal was at rest (paused, completed or archived), so they never count as missed"""

    __tablename__ = "pauses"

    id: Mapped[int] = mapped_column(primary_key=True)
    goal_id: Mapped[int] = mapped_column(ForeignKey("goals.id", ondelete="CASCADE"), index=True)
    start: Mapped[date]
    until: Mapped[date | None]  # the day it resumed (or will). None = until someone resumes it


class GoalWeek(db.Model):
    """one settled week of a goal's voyage. written once and never changed, so deleting or
    rescheduling a habit can't take miles away"""

    __tablename__ = "goal_weeks"

    id: Mapped[int] = mapped_column(primary_key=True)
    goal_id: Mapped[int] = mapped_column(ForeignKey("goals.id", ondelete="CASCADE"))
    monday: Mapped[date]
    due: Mapped[int]
    held: Mapped[float]
    on_course: Mapped[bool]
    miles: Mapped[float]
    bonus: Mapped[int] = mapped_column(default=0)
    waypoint: Mapped[int] = mapped_column(default=0)  # miles from a waypoint

    __table_args__ = (UniqueConstraint("goal_id", "monday", name="uq_goal_weeks_goal_monday"),)


class Waypoint(db.Model):
    """a checkpoint someone wrote for a goal, such as running 5 km without stopping"""

    __tablename__ = "waypoints"

    id: Mapped[int] = mapped_column(primary_key=True)
    goal_id: Mapped[int] = mapped_column(ForeignKey("goals.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(120))
    reached_on: Mapped[date | None]
    # set when the week that paid it settles, and kept even if it's marked as not reached again
    paid_week: Mapped[date | None]
    miles: Mapped[int] = mapped_column(default=0)


class Entry(db.Model):
    """something added to the logbook: a photo, video, document or note for a habit or a waypoint on a day"""

    __tablename__ = "entries"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    goal_id: Mapped[int] = mapped_column(ForeignKey("goals.id", ondelete="CASCADE"), index=True)
    # deleting a habit keeps its entries, and the title it had
    habit_id: Mapped[int | None] = mapped_column(ForeignKey("habits.id", ondelete="SET NULL"), index=True)
    waypoint_id: Mapped[int | None] = mapped_column(ForeignKey("waypoints.id", ondelete="SET NULL"), index=True)  # instead of a habit
    habit_title: Mapped[str] = mapped_column(String(120), default="")  # or the waypoint's
    day: Mapped[date]
    kind: Mapped[str] = mapped_column(String(8))  # photo, video, file or note
    text: Mapped[str] = mapped_column(Text, default="")  # the note itself, or a file's caption
    name: Mapped[str] = mapped_column(String(160), default="")
    mime: Mapped[str] = mapped_column(String(100), default="")
    size: Mapped[int] = mapped_column(default=0)
    key: Mapped[str | None] = mapped_column(String(80))  # where the file is (services/storage.py)
    thumb: Mapped[bool] = mapped_column(default=False)  # has a small picture next to it, at key + ".thumb"
    fingerprint: Mapped[str] = mapped_column(String(80), default="")
    counts: Mapped[bool] = mapped_column(default=True)  # False when the same file was added before
    # pending while it uploads. a deleted entry keeps an empty row, because its miles stay
    status: Mapped[str] = mapped_column(String(8), default="saved")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    habit: Mapped[Habit | None] = relationship()
    waypoint: Mapped[Waypoint | None] = relationship()

    __table_args__ = (Index("ix_entries_user_day", "user_id", "day"),)


class DoomedFile(db.Model):
    """a logbook file whose entry is gone. listed in the same commit that removes the entry, so a bucket
    that can't be reached right now doesn't leave it behind for good"""

    __tablename__ = "doomed_files"

    id: Mapped[int] = mapped_column(primary_key=True)
    key: Mapped[str] = mapped_column(String(100))


class AnchorUnlock(db.Model):
    """an anchor design someone earned. kept for good, whatever happens to the goal"""

    __tablename__ = "anchor_unlocks"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    style: Mapped[str] = mapped_column(String(16))
    earned_on: Mapped[date]

    __table_args__ = (UniqueConstraint("user_id", "style", name="uq_anchor_unlocks_user_style"),)


class CrewLink(db.Model):
    """one row per direction, so a friendship is two rows"""

    __tablename__ = "crew_links"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    friend_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    __table_args__ = (
        UniqueConstraint("user_id", "friend_id", name="uq_crew_links_pair"),
        CheckConstraint("user_id <> friend_id", name="not_self"),
    )


class Cheer(db.Model):
    """a crewmate's encouragement. one of each kind per pair per day"""

    __tablename__ = "cheers"

    id: Mapped[int] = mapped_column(primary_key=True)
    from_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    to_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    kind: Mapped[str] = mapped_column(String(12))
    day: Mapped[date]
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    __table_args__ = (UniqueConstraint("from_id", "to_id", "day", name="uq_cheers_pair_day"),)


class Reflection(db.Model):
    __tablename__ = "reflections"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    title: Mapped[str] = mapped_column(String(160))
    entry_date: Mapped[date]
    content: Mapped[str] = mapped_column(Text)
    mood: Mapped[int | None]  # 1 (rough) .. 5 (great)
    tags: Mapped[str] = mapped_column(String(200), default="", server_default="")  # comma separated
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    user: Mapped[User] = relationship(back_populates="reflections")

    __table_args__ = (Index("ix_reflections_user_date", "user_id", "entry_date"),)


class ChatMessage(db.Model):
    """debrief chat history"""

    __tablename__ = "chat_messages"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    role: Mapped[str] = mapped_column(String(16))
    content: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    user: Mapped[User] = relationship(back_populates="messages")

    __table_args__ = (
        CheckConstraint("role IN ('user', 'assistant')", name="role"),
        Index("ix_chat_messages_user_created", "user_id", "created_at"),
    )

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "role": self.role,
            "content": self.content,
            "created_at": as_utc(self.created_at).isoformat(),
        }
