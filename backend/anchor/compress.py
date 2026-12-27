"""gzip for answers that shrink a lot. three years of habits is 344 kB of JSON on every tick"""
from __future__ import annotations

import gzip
from functools import lru_cache
from pathlib import Path

from flask import Response, request

KINDS = {
    "application/json", "text/html", "text/css", "text/javascript", "application/javascript",
    "image/svg+xml", "application/manifest+json",
}
SMALLEST = 1400  # about one network packet, so there's nothing to win below this


@lru_cache(maxsize=32)
def _file(path: str, _changed: int) -> bytes:
    return gzip.compress(Path(path).read_bytes(), 9)


def shrink(resp: Response) -> Response:
    if resp.mimetype not in KINDS or request.path == "/api/session":  # that one carries the csrf token
        return resp
    resp.vary.add("Accept-Encoding")
    if (
        request.method == "HEAD"
        or resp.status_code not in (200, 201)
        or "Content-Encoding" in resp.headers
        or (resp.content_length or 0) < SMALLEST
        or not request.accept_encodings["gzip"]
    ):
        return resp
    if resp.direct_passthrough:
        source = resp.response  # gunicorn and flask's own server wrap files differently
        name = getattr(getattr(source, "filelike", None) or getattr(source, "file", None), "name", None)
        if not isinstance(name, str) or request.path.startswith("/api/"):  # logbook files go out as they are
            return resp
        small = _file(name, Path(name).stat().st_mtime_ns)
        resp.response.close()
        resp.direct_passthrough = False
    else:
        small = gzip.compress(resp.get_data(), 5)
    resp.set_data(small)
    resp.headers["Content-Encoding"] = "gzip"
    resp.headers.pop("Accept-Ranges", None)
    if tag := resp.get_etag()[0]:
        resp.set_etag(tag, weak=True)
    return resp
