"""limits on asking the model: per person, per hour and all together"""
import pytest

from anchor.api import companion as api
from anchor.services.companion import CompanionError


@pytest.fixture(autouse=True)
def model(app, monkeypatch):
    app.config.update(OPENROUTER_API_KEY="k", COMPANION_MESSAGES_PER_HOUR=3)
    api._asked.clear()
    monkeypatch.setattr(api, "openrouter_chat", lambda *a, **k: "ok")


def say(client):
    return client.post("/api/companion/messages", json={"content": "hi"}).status_code


def test_clearing_the_chat_does_not_reset_the_limit(client, user):
    assert [say(client) for _ in range(4)] == [201, 201, 201, 429]
    client.delete("/api/companion/messages")
    assert say(client) == 429


def test_a_failed_answer_does_not_count(client, user, monkeypatch):
    def fail(*a, **k):
        raise CompanionError("no")

    with monkeypatch.context() as m:
        m.setattr(api, "openrouter_chat", fail)
        assert [say(client) for _ in range(5)] == [502] * 5
    assert say(client) == 201


def test_chat_leaves_threads_for_everything_else(app, client, user, monkeypatch):
    monkeypatch.setattr(api, "_waiting", {("chat", -n) for n in range(api.AT_ONCE)})
    assert say(client) == 503
    assert client.get("/api/companion/nudge").get_json()["source"] == "local"


def test_one_question_at_a_time(client, user, monkeypatch):
    monkeypatch.setattr(api, "_waiting", {("chat", user["id"])})
    assert say(client) == 429
