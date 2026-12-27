"""password guessing, sessions after a password change, and what the page lets run"""
import pytest

from anchor import auth, create_app
from anchor.config import TestConfig


@pytest.fixture(autouse=True)
def no_wrong_passwords_yet():
    auth._wrong.clear()


def _login(client, password="password1", username="cary"):
    return client.post("/api/auth/login", json={"username": username, "password": password})


def test_password_guessing_stops(client, user, monkeypatch):
    for _ in range(auth.MAX_WRONG):
        assert _login(client, "nope").status_code == 401
    assert _login(client).status_code == 429  # even the right one has to wait
    assert _login(client, username="CARY").status_code == 429
    assert _login(client, username="someone").status_code == 401  # other accounts aren't affected
    now = auth.time.monotonic()
    monkeypatch.setattr(auth.time, "monotonic", lambda: now + auth.WRONG_WINDOW + 1)
    assert _login(client).status_code == 200


def test_a_right_password_clears_the_count(client, user):
    for _ in range(3):
        for _ in range(auth.MAX_WRONG - 1):
            assert _login(client, "nope").status_code == 401
        assert _login(client).status_code == 200


def test_delete_account_cannot_be_used_to_guess(client, user):
    codes = [client.delete("/api/account", json={"password": "nope", "check_only": True}).status_code for _ in range(11)]
    assert codes == [403] * 10 + [429]


def test_new_password_signs_out_other_devices(app, client, user):
    other = app.test_client()
    assert _login(other).status_code == 200
    res = client.post("/api/account/password", json={"current": "password1", "new": "password2", "confirmation": "password2"})
    assert res.status_code == 200
    assert client.get("/api/overview").status_code == 200
    assert other.get("/api/overview").status_code == 401
    assert other.get("/api/session").get_json()["user"] is None


@pytest.mark.parametrize("bad", [5, True, [1], {"a": 1}])
def test_wrong_types_are_refused_politely(client, user, bad):
    assert client.post("/api/auth/login", json={"username": bad, "password": bad}).status_code == 400
    assert client.post("/api/auth/login", json=bad).status_code == 400
    assert client.patch("/api/account", json={"timezone": bad}).status_code == 400
    assert client.patch("/api/account", json={"companion": bad}).status_code == 200
    assert client.post("/api/account/password", json={"current": bad}).status_code == 403
    assert client.post("/api/goals", json={"title": "x", "color": bad}).status_code == 400


def test_page_policy_allows_only_the_theme_script(tmp_path):
    (tmp_path / "index.html").write_text("<script>one()</script><script type=\"module\" src=\"/a.js\"></script>")

    class Dist(TestConfig):
        FRONTEND_DIST = tmp_path

    headers = create_app(Dist).test_client().get("/").headers
    script = next(p for p in headers["Content-Security-Policy"].split("; ") if p.startswith("script-src"))
    assert script.count("'sha256-") == 1 and "unsafe" not in script
    assert "frame-ancestors 'none'" in headers["Content-Security-Policy"]
    assert headers["X-Frame-Options"] == "DENY"
