"""big answers go out gzipped, small ones and the csrf token don't"""
import gzip
import json


def test_big_json_is_gzipped(client, user):
    res = client.get("/api/overview", headers={"Accept-Encoding": "gzip"})
    plain = client.get("/api/overview")
    assert res.headers["Content-Encoding"] == "gzip" and "Content-Encoding" not in plain.headers
    assert json.loads(gzip.decompress(res.data)) == plain.get_json()
    assert int(res.headers["Content-Length"]) == len(res.data) < len(plain.data)


def test_the_session_is_left_alone(client, user):
    assert "Content-Encoding" not in client.get("/api/session", headers={"Accept-Encoding": "gzip"}).headers


def test_files_are_gzipped_and_can_be_checked_again(tmp_path):
    from anchor import create_app
    from anchor.config import TestConfig

    class Config(TestConfig):
        FRONTEND_DIST = tmp_path

    (tmp_path / "assets").mkdir()
    (tmp_path / "assets" / "a.js").write_text("let a = 1;\n" * 500)
    (tmp_path / "index.html").write_text("<p>hi</p>")
    client = create_app(Config).test_client()
    res = client.get("/assets/a.js", headers={"Accept-Encoding": "gzip"})
    assert gzip.decompress(res.data) == b"let a = 1;\n" * 500
    again = client.get("/assets/a.js", headers={"Accept-Encoding": "gzip", "If-None-Match": res.headers["ETag"]})
    assert again.status_code == 304 and not again.data
