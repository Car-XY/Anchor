"""logging out has to stick, and the next person has to be able to sign up straight after"""
import pytest

from anchor import create_app
from anchor.config import TestConfig


class CsrfConfig(TestConfig):
    WTF_CSRF_ENABLED = True


@pytest.fixture
def csrf_client():
    return create_app(CsrfConfig).test_client()


def _register(client, name, token):
    return client.post(
        "/api/auth/register",
        json={"username": name, "password": "password1", "confirmation": "password1"},
        headers={"X-CSRFToken": token},
    )


def test_register_after_logout(csrf_client):
    token = csrf_client.get("/api/session").get_json()["csrf"]
    token = _register(csrf_client, "first", token).get_json()["csrf"]
    token = csrf_client.post("/api/auth/logout", json={}, headers={"X-CSRFToken": token}).get_json()["csrf"]
    res = _register(csrf_client, "second", token)
    assert res.status_code == 201, res.get_json()
    assert csrf_client.get("/api/session").get_json()["user"]["username"] == "second"


@pytest.mark.parametrize("path", ["/api/overview", "/api/companion", "/api/companion/nudge", "/api/companion/messages"])
def test_reads_do_not_resend_the_cookie(client, user, path):
    # a slow read that lands after logout would sign the old user back in
    res = client.get(path)
    assert res.status_code == 200
    assert "Set-Cookie" not in res.headers


def test_opening_the_app_renews_the_login(client, user):
    assert "Expires=" in client.get("/api/session").headers["Set-Cookie"]
