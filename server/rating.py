"""Murin Proxy. One WSGI process behind a TLS reverse proxy, SQLite on local disk."""
import hashlib
import json
import os
import re
import sqlite3
import threading
import time
from collections import Counter
from contextlib import closing
from http import HTTPStatus
from pathlib import Path

DAY = 86400
TTL = 1800
PREFIX = "/murin-rating/v1/"
IDS = tuple(json.loads(Path(__file__).with_name("proxies.json").read_text(encoding="utf-8")))
TOKEN = re.compile(r"[a-f0-9]{32}")


class Rating:
    def __init__(self, path, origin="https://cuk3.github.io", clock=time.time):
        self.path, self.origin, self.clock = path, origin, clock
        self.lock = threading.Lock()
        self.limits = Counter()
        self.minute = self.purged = -1
        with closing(sqlite3.connect(path)) as db:
            db.executescript("""
                PRAGMA journal_mode=WAL;
                CREATE TABLE IF NOT EXISTS reports (
                    proxy TEXT NOT NULL, browser BLOB NOT NULL, ticket BLOB NOT NULL,
                    started INTEGER NOT NULL, voted INTEGER, result INTEGER,
                    PRIMARY KEY(proxy, browser), UNIQUE(ticket)
                );
                CREATE INDEX IF NOT EXISTS expiry ON reports(voted, started);
            """)

    def allow(self, addr, action, now):
        # A burst limit per network address, in memory only. Allow shared mobile networks.
        with self.lock:
            if self.minute != now // 60:
                self.limits.clear()
                self.minute = now // 60
            key = hash(addr), action
            self.limits[key] += 1
            return self.limits[key] <= {"ratings": 240, "attempt": 90, "vote": 45}[action]

    def snapshot(self, db, now):
        votes = {key: {"yes": 0, "no": 0} for key in IDS}
        for key, yes, no in db.execute(
            "SELECT proxy, sum(result), count(*)-sum(result) FROM reports "
            "WHERE voted > ? GROUP BY proxy", (now - DAY,)
        ):
            if key in votes:
                votes[key] = {"yes": yes, "no": no}
        return {"at": now * 1000, "votes": votes}

    def handle(self, action, data, addr):
        now = int(self.clock())
        if not self.allow(addr, action, now):
            return 429, {"error": "limit"}
        if action != "ratings":
            keys = {"id", "browser", "ticket"}
            if action == "vote":
                keys.add("value")
            if (not isinstance(data, dict) or set(data) != keys or data.get("id") not in IDS
                    or not all(isinstance(data[k], str) and TOKEN.fullmatch(data[k])
                               for k in ("browser", "ticket"))
                    or (action == "vote" and data["value"] not in ("yes", "no"))):
                return 400, {"error": "invalid"}
            proxy = data["id"]
            browser, ticket = (hashlib.sha256(data[k].encode()).digest() for k in ("browser", "ticket"))

        with closing(sqlite3.connect(self.path, timeout=3)) as db, db:
            if action != "ratings" or self.purged != now // 60:
                db.execute("BEGIN IMMEDIATE")
            if self.purged != now // 60:
                db.execute("DELETE FROM reports WHERE voted <= ? OR (voted IS NULL AND started <= ?)",
                           (now - DAY, now - TTL))
                self.purged = now // 60
            if action == "ratings":
                return 200, self.snapshot(db, now)

            old = db.execute("SELECT ticket, started, voted, result FROM reports "
                             "WHERE proxy=? AND browser=?", (proxy, browser)).fetchone()
            if old and old[2] is not None and old[2] > now - DAY:
                # Retrying after a lost response must not add another vote.
                return 200, dict(self.snapshot(db, now), status="recorded",
                                 value="yes" if old[3] else "no", voted=old[2]*1000)
            if action == "attempt":
                if old and ticket == old[0]:
                    return (200, {"status": "ready"}) if old[1] > now - TTL else (409, {"error": "expired"})
                try:
                    db.execute("""INSERT INTO reports(proxy,browser,ticket,started) VALUES(?,?,?,?)
                                  ON CONFLICT(proxy,browser) DO UPDATE SET ticket=excluded.ticket,
                                  started=excluded.started, voted=NULL, result=NULL""",
                               (proxy, browser, ticket, now))
                except sqlite3.IntegrityError:
                    return 409, {"error": "ticket"}
                return 200, {"status": "ready"}
            if not old or old[0] != ticket or old[1] <= now - TTL or old[2] is not None:
                return 409, {"error": "expired"}
            db.execute("UPDATE reports SET voted=?, result=? WHERE proxy=? AND browser=?",
                       (now, int(data["value"] == "yes"), proxy, browser))
            return 200, dict(self.snapshot(db, now), status="recorded", value=data["value"], voted=now*1000)

    def __call__(self, env, start_response):
        def respond(code, data=None):
            body = b"" if data is None else json.dumps(data, separators=(",", ":")).encode()
            headers = [("Content-Type", "application/json"), ("Cache-Control", "no-store"),
                       ("Content-Length", str(len(body))), ("X-Content-Type-Options", "nosniff"),
                       ("Access-Control-Allow-Origin", self.origin), ("Vary", "Origin"),
                       ("Access-Control-Allow-Methods", "GET, POST, OPTIONS"),
                       ("Access-Control-Allow-Headers", "Content-Type"), ("Access-Control-Max-Age", "3600")]
            start_response(f"{code} {HTTPStatus(code).phrase}", headers)
            return [body]

        path, method = env.get("PATH_INFO", ""), env["REQUEST_METHOD"]
        action = path.removeprefix(PREFIX)
        if not path.startswith(PREFIX) or action not in ("ratings", "attempt", "vote"):
            return respond(404, {"error": "path"})
        if env.get("HTTP_ORIGIN", self.origin if method == "GET" else "") != self.origin:
            return respond(403, {"error": "origin"})
        if method == "OPTIONS":
            return respond(204)
        if method != ("GET" if action == "ratings" else "POST"):
            return respond(405, {"error": "method"})
        data = None
        if method == "POST":
            if env.get("CONTENT_TYPE", "").split(";")[0] != "application/json":
                return respond(415, {"error": "type"})
            try:
                size = int(env.get("CONTENT_LENGTH") or "0")
                if not 0 < size <= 512:
                    return respond(413, {"error": "size"})
                data = json.loads(env["wsgi.input"].read(size))
            except (ValueError, RecursionError):
                return respond(400, {"error": "body"})
        addr = env.get("HTTP_X_MURIN_CLIENT") or env.get("REMOTE_ADDR", "")
        try:
            return respond(*self.handle(action, data, addr))
        except sqlite3.Error:
            return respond(503, {"error": "unavailable"})


def create_app():
    return Rating(os.environ["MURIN_DB"])
