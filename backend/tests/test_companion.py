import time
from datetime import date, datetime

import pytest

from anchor.services import companion as c
from anchor.services.demo import GOALS, JOURNAL, day_of, logs
from anchor.services.metrics import GoalData, HabitData, ReflectionData, overview

TODAY = date(2026, 11, 24)


def demo_overview(last_week=1.0):
    goals, habits = [], []
    for g in GOALS:
        goals.append(GoalData(id=len(goals) + 1, title=g.title, identity=g.identity, style=g.style, color=g.colour, status=g.status))
        for h in g.habits:
            days = logs(g, h, TODAY, last_week)
            habits.append(HabitData(
                id=len(habits) + 1, title=h.title, notes=h.notes, start=day_of(TODAY, h.from_week, 0), end=None, color=g.colour,
                done={d for d, n in days.items() if n is None or n >= h.target}, goal_id=len(goals), days=h.days,
                per_week=h.per_week, target=h.target, unit=h.unit, active=g.status == "active",
            ))
    refs = [ReflectionData(id=i + 1, title=title, day=day_of(TODAY, week, weekday), content=content)
            for i, (week, weekday, _, _, title, content) in enumerate(JOURNAL)]
    return overview(habits, refs, TODAY, goals)


def test_context_mentions_real_data():
    ov = demo_overview()
    text = c.build_context(ov, datetime(2026, 11, 24, 21, 5), "America/Toronto")
    assert "Read 20 pages" in text
    assert "Four months" in text
    assert "Sea state:" in text
    assert "Become a runner (\"I am someone who moves every day\")" in text
    assert "[goal: Read more books]" in text
    # 14 day marks per habit line
    line = next(l for l in text.splitlines() if l.startswith("- Stretch for 10 minutes"))
    assert len(line.rsplit(" ", 1)[1]) == 14


def test_system_prompt_has_safety_and_identity():
    p = c.system_prompt("Pip", "seal")
    assert "Pip" in p and "harbour seal" in p
    assert "988" in p
    assert "not a licensed professional" in p


@pytest.mark.parametrize("hour", [7, 13, 21])
@pytest.mark.parametrize("scale", [1.0, 0.2])
def test_local_nudges_are_short_and_present(hour, scale):
    tips = c.local_nudges(demo_overview(scale), hour)
    assert tips
    assert all(len(t) < 160 for t in tips)


def test_local_nudges_mention_goals():
    tips = c.local_nudges(demo_overview(), 10)
    titles = [g["title"] for g in demo_overview()["goals"]]
    assert any(any(t in tip for t in titles) for tip in tips)


def test_local_nudges_without_goals():
    ov = overview([], [], TODAY, [])
    assert "goal" in c.local_nudges(ov, 10)[0]


def test_parse_tips_strips_list_markers_only():
    reply = (
        "1. Log your run before class today, it keeps the runner anchor dropping.\n"
        "- 20 pages tonight gets Read more books past 300 m.\n\nok"
    )
    assert c.parse_tips(reply) == [
        "Log your run before class today, it keeps the runner anchor dropping.",
        "20 pages tonight gets Read more books past 300 m.",
    ]


def test_storm_gets_a_gentle_tip():
    ov = demo_overview(0.1)
    assert ov["summary"]["sea_state"] == "storm"
    assert any("smallest habit" in t for t in c.local_nudges(ov, 10))


def test_nudge_key_changes_with_progress():
    ov = demo_overview()
    k1 = c.nudge_key(ov, 10, "seal", "Pip")
    habit = next(h for h in ov["habits"] if h["due_today"] and not h["done_today"])
    habit["done_today"] = True
    assert c.nudge_key(ov, 10, "seal", "Pip") != k1


def test_openrouter_requires_key():
    with pytest.raises(c.CompanionUnavailable):
        c.openrouter_chat([], api_key="", model="x")


def test_openrouter_parses_reply(monkeypatch):
    class Res:
        status_code, ok = 200, True

        def iter_content(self, _size):
            return iter([b'{"choices": [{"message": ', b'{"content": " Hello there "}}]}'])

    seen = {}

    def fake_post(url, headers, json, **_):
        seen.update(url=url, auth=headers["Authorization"], model=json["model"])
        return Res()

    monkeypatch.setattr(c.requests, "post", fake_post)
    assert c.openrouter_chat([{"role": "user", "content": "hi"}], api_key="k", model="m") == "Hello there"
    assert seen == {"url": "https://openrouter.ai/api/v1/chat/completions", "auth": "Bearer k", "model": "m"}


def test_openrouter_maps_errors(monkeypatch):
    class Res:
        status_code, ok = 401, False

        def iter_content(self, _size):
            return iter([])

    monkeypatch.setattr(c.requests, "post", lambda *a, **k: Res())
    with pytest.raises(c.CompanionError, match="unavailable") as failed:
        c.openrouter_chat([], api_key="bad", model="m")
    assert "rejected" in failed.value.detail  # the reason is for the log, not for whoever is chatting


def _answer(monkeypatch, *parts, wait=0.0):
    class Res:
        status_code, ok = 200, True

        def iter_content(self, _size):
            for part in parts:
                time.sleep(wait)
                yield part

        def close(self):
            pass

    monkeypatch.setattr(c.requests, "post", lambda *a, **k: Res())


def test_a_cut_off_answer_says_so(monkeypatch):
    _answer(monkeypatch, b'{"choices": [{"message": {"content": "Start with"}, "finish_reason": "length"}]}')
    assert c.openrouter_chat([], api_key="k", model="m").startswith("Start with…")


def test_an_answer_that_drips_in_is_given_up_on(monkeypatch):
    _answer(monkeypatch, *[b" "] * 50, wait=0.02)
    with pytest.raises(c.CompanionError, match="too long"):
        c.openrouter_chat([], api_key="k", model="m", deadline=0.1)
