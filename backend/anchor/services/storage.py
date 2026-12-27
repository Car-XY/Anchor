"""where logbook files live: a folder on this machine, or an s3 style bucket (a Railway Storage Bucket).

both have the same few methods, so the api doesn't care which one it's talking to. files go straight
from the browser to the bucket and back with short-lived signed links. locally they go through flask
"""
from __future__ import annotations

import hashlib
from contextlib import contextmanager
from pathlib import Path
from threading import BoundedSemaphore
from urllib.parse import quote

LINK_SECONDS = 15 * 60
INCOMING = "incoming/"  # where uploads land until they've been checked
SHARED = "demo/"  # the demo's own files. they ship with the app, so they're never in a store or deleted


class StoreError(Exception):
    """the bucket didn't answer, or refused"""


JPEG, PNG, WEBP = "image/jpeg", "image/png", "image/webp"
DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"


def sniff(kind: str, head: bytes, name: str) -> str | None:
    """the file's real type from its first bytes, or None when it isn't one we take. what the
    browser says it is, or how it's named, isn't proof of anything"""
    if kind == "photo":
        if head.startswith(b"\xff\xd8\xff"):
            return JPEG
        if head.startswith(b"\x89PNG\r\n\x1a\n"):
            return PNG
        if head[:4] == b"RIFF" and head[8:12] == b"WEBP":
            return WEBP
    elif kind == "video":
        if head[4:8] == b"ftyp" and head[8:12] not in (b"heic", b"heix", b"mif1", b"msf1", b"avif"):
            return "video/quicktime" if head[8:12] == b"qt  " else "video/mp4"
        if head.startswith(b"\x1a\x45\xdf\xa3"):
            return "video/webm"
    elif kind == "file":
        ext = name.rsplit(".", 1)[-1].lower() if "." in name else ""
        if head.startswith(b"%PDF-"):
            return "application/pdf"
        if head.startswith(b"PK\x03\x04") and ext == "docx":
            return DOCX
        if head.startswith(b"\xd0\xcf\x11\xe0") and ext == "doc":
            return "application/msword"
        if ext in ("txt", "md") and head[:2] in (b"\xff\xfe", b"\xfe\xff"):  # notepad's "unicode"
            return "text/plain; charset=utf-16"
        if ext in ("txt", "md") and b"\0" not in head:
            return "text/plain; charset=utf-8"
    return None


def disposition(name: str, download: bool) -> str:
    return f"{'attachment' if download else 'inline'}; filename*=UTF-8''{quote(name or 'file', safe='')}"


class LocalStore:
    def __init__(self, folder: Path):
        self.folder = Path(folder)

    def path(self, key: str) -> Path:
        return self.folder / key

    def upload(self, entry_id: int, key: str, mime: str, size: int) -> dict:
        return {"method": "PUT", "url": f"/api/entries/{entry_id}/data", "fields": None}

    def receive(self, key: str, stream, size: int) -> bool:
        """saves an upload, stopping if it's longer than it said it would be"""
        path = self.path(key)
        path.parent.mkdir(parents=True, exist_ok=True)
        part = path.with_name(path.name + ".part")
        got = 0
        with part.open("wb") as out:
            while chunk := stream.read(64 * 1024):
                got += len(chunk)
                if got > size:
                    break
                out.write(chunk)
        if got != size:
            part.unlink(missing_ok=True)
            return False
        part.replace(path)
        return True

    def put(self, key: str, data: bytes, mime: str) -> None:
        path = self.path(key)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)

    def check(self, key: str) -> tuple[int, str, bytes] | None:
        """(size, fingerprint, first bytes) of a file that arrived"""
        path = self.path(key)
        if not path.is_file():
            return None
        md5 = hashlib.md5(usedforsecurity=False)
        with path.open("rb") as f:
            head = f.read(4096)
            md5.update(head)
            while chunk := f.read(1024 * 1024):
                md5.update(chunk)
        return path.stat().st_size, md5.hexdigest(), head

    def move(self, key: str, to: str, fingerprint: str) -> bool:
        path = self.path(to)
        path.parent.mkdir(parents=True, exist_ok=True)
        try:
            self.path(key).replace(path)
        except FileNotFoundError:
            return False
        return True

    def delete(self, keys: list[str]) -> None:
        for key in keys:
            self.path(key).unlink(missing_ok=True)


class BucketStore:
    def __init__(self, bucket: str, endpoint: str, key_id: str, secret: str, region: str = "auto", path_style: bool = False):
        import boto3  # only needed when there's a bucket
        from botocore.config import Config

        self.bucket = bucket
        self.s3 = boto3.client(
            "s3", endpoint_url=endpoint, aws_access_key_id=key_id, aws_secret_access_key=secret, region_name=region,
            config=Config(
                signature_version="s3v4", connect_timeout=3, read_timeout=12, retries={"total_max_attempts": 1},
                s3={"addressing_style": "path" if path_style else "virtual"},
            ),
        )

        # the server answers with 8 threads. a slow bucket may hold up at most this many of them
        self.turns = BoundedSemaphore(3)

    @contextmanager
    def _ask(self):
        """around anything that talks to the bucket. signing a link doesn't"""
        from botocore.exceptions import BotoCoreError, ClientError

        if not self.turns.acquire(timeout=3):
            raise StoreError("busy")
        try:
            yield
        except (BotoCoreError, ClientError) as err:
            raise StoreError(str(err)) from err
        finally:
            self.turns.release()

    def upload(self, entry_id: int, key: str, mime: str, size: int) -> dict:
        post = self.s3.generate_presigned_post(
            self.bucket, key, Fields={"Content-Type": mime},
            Conditions=[{"Content-Type": mime}, ["content-length-range", size, size]], ExpiresIn=LINK_SECONDS,
        )
        return {"method": "POST", "url": post["url"], "fields": post["fields"]}

    def put(self, key: str, data: bytes, mime: str) -> None:
        with self._ask():
            self.s3.put_object(Bucket=self.bucket, Key=key, Body=data, ContentType=mime)

    def check(self, key: str) -> tuple[int, str, bytes] | None:
        with self._ask():
            try:
                res = self.s3.get_object(Bucket=self.bucket, Key=key, Range="bytes=0-4095")
            except self.s3.exceptions.ClientError as err:
                if _missing(err):
                    return None
                raise
            size = int(res["ContentRange"].rsplit("/", 1)[1]) if res.get("ContentRange") else res["ContentLength"]
            return size, res["ETag"].strip('"'), res["Body"].read()

    def move(self, key: str, to: str, fingerprint: str) -> bool:
        """only if it's still the file that was checked"""
        with self._ask():
            try:
                self.s3.copy_object(Bucket=self.bucket, Key=to, CopySource={"Bucket": self.bucket, "Key": key}, CopySourceIfMatch=fingerprint)
            except self.s3.exceptions.ClientError as err:
                if _missing(err):
                    return False
                raise
            self.s3.delete_object(Bucket=self.bucket, Key=key)
        return True

    def delete(self, keys: list[str]) -> None:
        with self._ask():
            res = self.s3.delete_objects(Bucket=self.bucket, Delete={"Objects": [{"Key": k} for k in keys], "Quiet": True})
        if res.get("Errors"):
            raise StoreError(f"{len(res['Errors'])} files weren't deleted")

    def link(self, key: str, mime: str, name: str, download: bool) -> str:
        return self.s3.generate_presigned_url("get_object", ExpiresIn=LINK_SECONDS, Params={
            "Bucket": self.bucket, "Key": key, "ResponseContentType": mime,
            "ResponseContentDisposition": disposition(name, download),
        })

    def allow_uploads_from(self, origins: list[str]) -> None:
        """browsers may only post to the bucket from pages it has been told about. this also has the
        bucket clear out uploads that were never finished"""
        rules = [{"AllowedOrigins": origins, "AllowedMethods": ["GET", "HEAD", "POST"], "AllowedHeaders": ["*"], "MaxAgeSeconds": 3600}]
        self.s3.put_bucket_cors(Bucket=self.bucket, CORSConfiguration={"CORSRules": rules})
        self.s3.put_bucket_lifecycle_configuration(Bucket=self.bucket, LifecycleConfiguration={"Rules": [
            {"ID": "unfinished-uploads", "Status": "Enabled", "Filter": {"Prefix": INCOMING}, "Expiration": {"Days": 1}},
        ]})


def _missing(err) -> bool:
    return err.response.get("Error", {}).get("Code") in ("NoSuchKey", "404", "NotFound", "PreconditionFailed")


def make_store(config) -> LocalStore | BucketStore | None:
    """None = files are off: a server whose disk is wiped on every deploy and has no bucket yet"""
    b = config["UPLOADS_BUCKET"]
    if b["bucket"] and b["endpoint"] and b["key_id"] and b["secret"]:
        return BucketStore(**b)
    return LocalStore(config["UPLOADS_DIR"]) if config["UPLOADS_DIR"] else None


