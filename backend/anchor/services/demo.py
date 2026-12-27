"""sample data: Robin, four months in. api/demo.py saves it, for the in-app demo and `flask seed-demo`.

everything hangs off the monday of this week, and each day is rolled from its own seed, so the
finished weeks are the same whoever opens the demo and whichever day it is. no db or flask in here.
"""
from __future__ import annotations

import random
from dataclasses import dataclass, field
from datetime import date, timedelta
from pathlib import Path

NAME = "robin"
WEEKS = 17  # finished weeks before this one
FILES = Path(__file__).parent / "demo_files"  # drawn for the demo, and shared by every copy of it

EVERY_DAY, WEEKDAYS = 127, 31
# how likely a habit is held, by week: finding a rhythm, settling in, a bad patch, then steady
_PHASES = ((3, 0.72), (9, 0.9), (10, 0.35), (11, 0.7), (WEEKS + 1, 0.95))
COLD = (9, 1), (10, 1)  # (week, weekday) the running goal was paused from and until


@dataclass
class SampleHabit:
    title: str
    notes: str = ""
    rate: float = 1.0  # on top of the phase
    days: int = EVERY_DAY
    per_week: int | None = None
    on: tuple[int, ...] = ()  # the weekdays a flexible habit usually lands on
    target: int | None = None
    unit: str = ""
    remind_at: str | None = None
    from_week: int = 0
    streak: int = 0  # held on each of the last this many days, up to yesterday
    today: bool = False  # already held today. the rest is left for whoever is looking around
    logbook: tuple[str, ...] = ()  # notes, spread over the days it was held
    files: tuple[tuple[int, int, str, str], ...] = ()  # week, weekday (or the nearest day held), file, caption


@dataclass
class SampleGoal:
    title: str
    identity: str
    style: str
    colour: str
    habits: list[SampleHabit]
    waypoints: list[tuple[str, int | None]] = field(default_factory=list)  # title, week it was reached
    target_in: int | None = None  # finish line, in days from today
    from_week: int = 0
    status: str = "active"
    ended: tuple[int, int] | None = None  # (week, weekday) it was paused, completed or archived
    back_in: int | None = None  # days until a paused goal picks up again
    paused: tuple[tuple[int, int], tuple[int, int]] | None = None  # a break it's back from
    then_now: tuple[str, str] | None = None  # two of its photos


GOALS = [
    SampleGoal(
        "Become a runner", "I am someone who moves every day", "classic", "#CF8B70",
        [
            SampleHabit("Go for a run", "Easy pace. Slow counts.", per_week=3, on=(1, 3, 5), today=True, logbook=(
                "2 km, walked half of it. Still counts.",
                "2.5 km. Found a route along the water.",
                "First 3 km without stopping!",
                "Rained the whole way. Oddly fun.",
                "4 km. Legs heavy, head clear.",
                "5 km in 34 minutes. Never thought I'd say that.",
                "Ran with Marina. Talking pace is the right pace.",
                "First one back after the cold. Kept it to 3 km.",
                "7 km, new longest.",
                "8 km before work. Sunrise on the bridge.",
                "10 km. TEN.",
                "Easy 6 km. It's just a thing I do now.",
            ), files=(
                (0, 1, "run-first.jpg", "Day one. 2 km and most of it walking."),
                (11, 3, "run-sunrise.jpg", "The bridge at 6:40. Worth the alarm."),
                (14, 5, "run-ten.jpg", "Ten kilometres!"),
            )),
            SampleHabit("Stretch for 10 minutes", "Calves and hips", rate=0.97, remind_at="20:30", streak=6),
            SampleHabit("Strength session", "Squats, lunges, planks", per_week=2, on=(0, 4), from_week=5, rate=0.95),
        ],
        [("Run 3 km without stopping", 2), ("Run 5 km", 6), ("Run 10 km", 14), ("Finish a half marathon", None)],
        target_in=47, paused=COLD, then_now=("run-first.jpg", "run-ten.jpg"),
    ),
    SampleGoal(
        "Read more books", "I am a reader", "plough", "#9C93C9",
        [
            SampleHabit("Read 20 pages", "Before bed, phone in the kitchen", target=20, unit="pages", streak=33, today=True, logbook=(
                "Started The Old Man and the Sea.",
                "Finished it in five days. Onto Piranesi.",
                "Piranesi is strange and lovely.",
                "Quit a book I wasn't enjoying. Freeing.",
                "Two chapters on the train instead of scrolling.",
                "Book four done. The Left Hand of Darkness next.",
                "Stayed up too late reading. A better problem to have.",
                "Library card renewed after six years.",
                "Book six! That's more than all of last year.",
                "Lent Piranesi to Theo.",
            ), files=((13, 6, "books.jpg", "Six down. Running out of shelf."),)),
            SampleHabit("Note one line I liked", days=WEEKDAYS, rate=0.93, from_week=2, streak=9, today=True),
        ],
        [("Finish 3 books", 5), ("Finish 6 books", 13), ("Finish 12 books", None)],
    ),
    SampleGoal(
        "Rested and focused", "I protect my sleep and my attention", "claw", "#8DB89C",
        [
            SampleHabit("Two hours of deep work", "Phone in another room", days=WEEKDAYS, rate=0.95, today=True, logbook=(
                "Phone in the other room really works.",
                "Two full sessions. Outline finished.",
                "Only managed one hour. Meetings.",
                "Best morning in weeks.",
                "Same desk, same playlist, same time. No debate.",
            )),
            SampleHabit("Drink 8 glasses of water", target=8, unit="glasses", rate=0.96),
            SampleHabit("Lights out by 11:30", "Screens off at 11", rate=0.84, remind_at="23:00"),
        ],
        [("A full week of lights out by 11:30", 12), ("Sleep eight hours, five nights in a row", None)],
    ),
    SampleGoal(
        "Speak Spanish", "I am someone who can talk to Ana's family", "danforth", "#D4B26A",
        [
            SampleHabit("Practise for 15 minutes", "App, podcast or flashcards", target=15, unit="minutes", from_week=3, rate=0.97, logbook=(
                "Ordered coffee in Spanish. Got tea. Progress.",
                "Understood a whole podcast episode. A slow one.",
                "Past tense finally makes sense.",
                "Dreamt a sentence in Spanish. It was about bread.",
                "Watched a film without subtitles. Mostly.",
                "Rolled an R. Woke the neighbours.",
            )),
            SampleHabit("Call Ana, Spanish only", days=1 << 5, from_week=4, logbook=(
                "Four minutes before I switched to English.",
                "Twenty minutes. She only laughed twice.",
                "Told a joke. It worked!",
            )),
        ],
        [("Hold a ten minute conversation", 9), ("Read a children's book in Spanish", 15), ("Order dinner for the whole table", None)],
        from_week=3, target_in=96,
    ),
    SampleGoal(
        "Show up for my people", "I am someone who stays in touch", "northill", "#C98FA4",
        [
            SampleHabit("Message a friend first", per_week=4, on=(0, 2, 4, 6), from_week=10, logbook=(
                "Juniper is moving house. Offered to carry boxes.",
                "Called my old roommate after three years. Picked up right where we left off.",
                "Voice notes count. Decided.",
                "Got one back that made my week.",
                "Birthday remembered, for once.",
            )),
            SampleHabit("Call home", days=1 << 6, from_week=10, logbook=(
                "Mum is learning chess. She's already better than me.",
                "Long one. Glad I called.",
            )),
        ],
        [("Host a dinner", 14), ("Plan a weekend away together", None)], from_week=10,
    ),
    SampleGoal(
        "Play the guitar", "I am a musician, quietly", "grapnel", "#B5BC7C",
        [
            SampleHabit("Practise for 20 minutes", "Chords first, then something fun", per_week=4, on=(0, 2, 3, 5, 6), from_week=1, logbook=(
                "Fingers hurt. F is a rude chord.",
                "Changed from G to C without looking.",
                "Wrote down the first song I can play all the way through.",
                "Played for Marina. Hands shook, song survived.",
            ), files=((11, 2, "tabs.jpg", "The first one I know by heart"),)),
        ],
        [("Play one song all the way through", 11), ("Play for someone else", 13), ("Learn to fingerpick", None)],
        from_week=1, status="paused", ended=(16, 4), back_in=9,
    ),
    SampleGoal(
        "Finish my thesis", "I am someone who finishes what they start", "navy", "#8AA4D1",
        [
            SampleHabit("Write 300 words", "Bad words count", days=WEEKDAYS, logbook=(
                "300 bad words. 300 more than yesterday.",
                "Chapter two has a shape.",
                "Cut a whole section. It's better.",
                "Full draft. It exists!",
                "Submitted. Going for a very long walk.",
            ), files=(
                (1, 1, "chapter-plan.txt", "The plan I actually stuck to"),
                (14, 4, "thesis.jpg", "Printed. Heavier than expected."),
            )),
            SampleHabit("Read one paper", per_week=3, on=(0, 2, 4)),
        ],
        [("A first full draft", 8), ("Send it to my supervisor", 12)], status="completed", ended=(15, 3),
    ),
    SampleGoal(
        "Wake up at 5", "I am a morning person", "mushroom", "#7FA8B8",
        [SampleHabit("Out of bed at 5:00", rate=0.45, logbook=("Turns out I am not a morning person.",))],
        status="archived", ended=(4, 0),
    ),
]

# week, weekday, mood, tags, title, what they wrote
JOURNAL = [
    (0, 6, 3, "first-week", "First week aboard",
     "Set up Anchor with a few small habits. Probably too many at once, but we'll see. Two runs, mostly walking."),
    (2, 6, 4, "running", "Three kilometres!",
     "Didn't stop once. A month ago I got out of breath on the stairs. Keeping the pace embarrassingly slow is what did it."),
    (4, 6, 3, "sleep", "Late nights cost me twice",
     "Every habit I missed this week traces back to going to bed late. Trying screens off at 11 instead of just “lights out”."),
    (6, 6, 5, "running,proud", "5 km",
     "I wrote that waypoint down as a joke. 34 minutes, no walking. Told everyone."),
    (8, 6, 4, "thesis,focus", "A full draft",
     "Writing 300 words a day sounded too small to matter. It turned into a thesis."),
    (9, 5, 1, "sick,rough", "Flat on my back",
     "Caught a cold and everything slipped. Paused running so it doesn't nag me. Being kind to myself about it, mostly."),
    (10, 6, 3, "restart", "Starting small again",
     "One page, one glass, one short run. The storm on the home screen was honest, and watching it clear felt good."),
    (11, 2, 4, "guitar", "One whole song",
     "Start to finish, no stopping. Nobody was home, which helped."),
    (12, 6, 4, "sleep", "Seven nights in a row",
     "Lights out on time all week. Mornings feel like they belong to me again. Deep work is twice as easy."),
    (14, 6, 5, "running,proud", "Ten",
     "Ten kilometres along the water. I'm looking at half marathons. Who is this person?"),
    (15, 3, 5, "thesis,proud", "Submitted",
     "Done. Fifteen weeks of small mornings. Moving the anchor to the shelf felt better than the submit button."),
    (16, 4, 3, "guitar", "Something had to give",
     "Six things at once is one too many before the holidays. Paused guitar for a bit. It'll be there, streaks and all."),
    (16, 6, 4, "grateful", "Four months",
     "It doesn't feel like effort most days now. Reading is just what happens before bed. Sleep is still the one to watch."),
]

CHAT = [
    ("user", "Why do I keep missing lights out?"),
    ("assistant", "Looking at your last few months, **lights out** is the habit you miss most, and the day after a miss "
     "tends to be a harder one for deep work too.\n\nTwo things you've written that seem to help:\n\n- Screens off at 11, "
     "not just lights out at 11:30\n- Phone in the kitchen while you read\n\nWant to try pairing it with your 20 pages? "
     "That one hardly ever slips."),
    ("user", "Good idea. I'll read in bed and put the phone in the kitchen first."),
    ("assistant", "That's a solid plan. Your reading streak is doing the heavy lifting, so let it pull this one along. "
     "Tell me tomorrow how it went."),
]

# crewmates for the leaderboard: name, companion, habits, hold rate, days aboard
CREW = [
    ("marina", "turtle", 6, 0.9, 118),
    ("theo", "shark", 4, 0.62, 61),
    ("juniper", "octopus", 7, 0.94, 33),
    ("sam", "fish", 3, 0.5, 84),
]
CHEERS = [("marina", "fire", 0), ("juniper", "star", 1)]  # from, kind, days ago


def monday(today: date) -> date:
    return today - timedelta(days=today.weekday())


def day_of(today: date, week: int, weekday: int) -> date:
    """week 0 is the first, WEEKS is this one"""
    return monday(today) + timedelta(weeks=week - WEEKS, days=weekday)


def _phase(week: int) -> float:
    return next(rate for before, rate in _PHASES if week < before)


def logs(goal: SampleGoal, habit: SampleHabit, today: date, last_week: float = 1.0) -> dict[date, int | None]:
    """{day: amount}, where the amount is None unless the habit counts something.
    last_week under 1 makes the last 7 days worse, to see the storm"""
    calm = last_week >= 1
    out: dict[date, int | None] = {}
    stop = day_of(today, *goal.ended) if goal.ended else today
    rest = [day_of(today, *d) for d in goal.paused] if goal.paused else None
    for week in range(habit.from_week, WEEKS + 1):
        for weekday in range(7):
            day = day_of(today, week, weekday)
            if day >= stop or (rest and rest[0] <= day < rest[1]):
                continue
            if not (weekday in habit.on if habit.on else habit.days >> weekday & 1):
                continue
            roll = random.Random(f"{habit.title} {week} {weekday}")
            ago = (today - day).days
            chance = _phase(week) * habit.rate * (last_week if ago <= 7 else 1)
            held = roll.random() < chance or (calm and ago <= habit.streak)
            if not habit.target:
                if held:
                    out[day] = None
            elif held:
                out[day] = habit.target + (roll.choice((0, 0, 2, 5, 11, 18)) if habit.target > 10 else roll.choice((0, 0, 1)))
            elif roll.random() < 0.6:  # some of it, which still sinks the anchor a little
                out[day] = roll.randint(habit.target // 4, habit.target - 1)
    if calm and stop == today:
        if habit.today:
            out[today] = habit.target
        elif habit.target:
            out[today] = habit.target // 2
    return out


def notebook(habit: SampleHabit, held: list[date]) -> list[tuple[date, str]]:
    """its logbook notes, spread evenly over the days it was held"""
    n = len(habit.logbook)
    return [(held[(len(held) - 1) * i // max(1, n - 1)], text) for i, text in enumerate(habit.logbook)]


def crew_logs(name: str, habit: int, rate: float, days: int, today: date) -> list[date]:
    rng = random.Random(f"{name} {habit}")
    return [today - timedelta(days=k) for k in range(days) if rng.random() < rate]
