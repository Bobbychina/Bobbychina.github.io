"""Private, bounded receiver for Ink Online operational diagnostics."""
import argparse
import datetime as dt
import json
import sqlite3
import re
import time
from contextlib import closing
from http.server import BaseHTTPRequestHandler, HTTPServer

MAX_BODY = 8192
MAX_ROWS = 10000
RETENTION_SECONDS = 7 * 86400
EVENTS = frozenset("""attempt config-invalid room-code-invalid engine-start engine-ready engine-error engine-timeout
signal-start signal-open signal-error signal-timeout signal-disconnected signal-reconnect signal-reconnect-exhausted
lookup-start lookup-miss lookup-retry incoming incoming-rejected peer-state ice-state ice-gathering ice-candidate
ice-candidate-error channel-open channel-error channel-timeout channel-close welcome-sent welcome-received
welcome-rejected first-room first-snapshot route connection-lost reconnect-start reconnect-timeout attempt-failed leave""".split())
STATES = frozenset("""host guest default custom relay all new connecting connected disconnected failed closed
checking completed gathering complete srflx prflx unknown direct network server-error socket-error socket-closed
peer-unavailable unavailable-id browser-incompatible invalid-id invalid-key ssl-unavailable webrtc version busy engine timeout error udp tcp""".split())
ATTEMPT_KEYS = {"attemptId", "role", "signal", "turnConfigured", "icePolicy", "webRTC", "startedUtcMinute", "events", "dropped"}

def validate(data):
    if not isinstance(data, dict) or set(data) != {"schema", "build", "revision", "attempt"}:
        return False
    if type(data["schema"]) is not int or data["schema"] != 1 or data["build"] not in ("2.1.3", "2.1.4", "2.1.5", "2.1.6", "3.0.0", "4.0.0"):
        return False
    if type(data["revision"]) is not int or not 1 <= data["revision"] <= 1000000:
        return False
    a = data["attempt"]
    if not isinstance(a, dict) or set(a) != ATTEMPT_KEYS:
        return False
    if not isinstance(a["attemptId"], str) or not re.fullmatch(r"[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}", a["attemptId"]):
        return False
    if a["role"] not in ("host", "guest") or a["signal"] not in ("default", "custom") or a["icePolicy"] not in ("all", "relay"):
        return False
    if any(type(a[key]) is not bool for key in ("turnConfigured", "webRTC")):
        return False
    if type(a["dropped"]) is not int or not 0 <= a["dropped"] <= 100000:
        return False
    try:
        value = dt.datetime.strptime(a["startedUtcMinute"], "%Y-%m-%dT%H:%MZ")
        if value.strftime("%Y-%m-%dT%H:%MZ") != a["startedUtcMinute"]:
            return False
    except (ValueError, TypeError):
        return False
    rows = a["events"]
    if not isinstance(rows, list) or not 1 <= len(rows) <= 60:
        return False
    for row in rows:
        if not isinstance(row, dict) or set(row) not in ({"ms", "event"}, {"ms", "event", "value"}):
            return False
        if type(row["ms"]) is not int or not 0 <= row["ms"] <= 7 * 86400 * 1000:
            return False
        if not isinstance(row["event"], str) or row["event"] not in EVENTS:
            return False
        if "value" in row:
            v = row["value"]
            if isinstance(v, str) and v in STATES:
                continue
            if row["event"] == "ice-candidate-error" and type(v) is int and 300 <= v <= 799:
                continue
            return False
    return True

class Storage:
    def __init__(self, path):
        self.path = path
        with closing(sqlite3.connect(self.path)) as conn, conn:
            conn.execute("CREATE TABLE IF NOT EXISTS reports (id INTEGER PRIMARY KEY, attempt_id TEXT UNIQUE NOT NULL, revision INTEGER NOT NULL, received INTEGER NOT NULL, report TEXT NOT NULL)")
            conn.execute("CREATE INDEX IF NOT EXISTS reports_received ON reports(received)")
        self.prune()
    def prune(self):
        with closing(sqlite3.connect(self.path)) as conn, conn:
            conn.execute("PRAGMA secure_delete=ON")
            conn.execute("DELETE FROM reports WHERE received < ?", (int(time.time()) - RETENTION_SECONDS,))
    def append(self, data):
        with closing(sqlite3.connect(self.path)) as conn, conn:
            conn.execute("PRAGMA secure_delete=ON")
            conn.execute("DELETE FROM reports WHERE received < ?", (int(time.time()) - RETENTION_SECONDS,))
            conn.execute("""INSERT INTO reports(attempt_id,revision,received,report) VALUES (?,?,?,?)
                ON CONFLICT(attempt_id) DO UPDATE SET revision=excluded.revision, received=excluded.received,
                report=excluded.report WHERE excluded.revision > reports.revision""",
                (data["attempt"]["attemptId"], data["revision"], int(time.time()), json.dumps(data, separators=(",", ":"))))
            conn.execute("DELETE FROM reports WHERE id IN (SELECT id FROM reports ORDER BY received DESC,id DESC LIMIT -1 OFFSET ?)", (MAX_ROWS,))

class Receiver(BaseHTTPRequestHandler):
    timeout = 5
    def log_message(self, *_):
        pass  # Do not retain request IPs or bodies.
    def finish_response(self, status):
        self.send_response(status)
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", "0")
        self.end_headers()
    def do_GET(self):
        self.finish_response(405)
    def do_POST(self):
        if self.path != "/api/alan/diagnostics":
            self.finish_response(404)
            return
        if self.headers.get("Origin") != "https://bobbycn.cc":
            self.finish_response(403)
            return
        if self.headers.get("Content-Type", "").split(";")[0].strip().lower() != "application/json":
            self.finish_response(415)
            return
        try:
            length = int(self.headers.get("Content-Length", ""))
        except ValueError:
            self.finish_response(411)
            return
        if length < 1 or length > MAX_BODY:
            self.finish_response(413)
            return
        if not self.server.take_token():
            self.finish_response(429)
            return
        try:
            data = json.loads(self.rfile.read(length))
            if not validate(data):
                self.finish_response(400)
                return
        except (ValueError, TypeError, OSError, RecursionError):
            self.finish_response(400)
            return
        try:
            self.server.storage.append(data)
        except sqlite3.Error:
            self.finish_response(503)
            return
        self.finish_response(204)

class Server(HTTPServer):
    def __init__(self, address, storage):
        super().__init__(address, Receiver)
        self.storage = storage
        self.bucket = 60.0
        self.last = time.monotonic()
        self.last_prune = self.last
    def service_actions(self):
        now = time.monotonic()
        if now - self.last_prune >= 3600:
            try:
                self.storage.prune()
                self.last_prune = now
            except sqlite3.Error:
                self.last_prune = now
    def take_token(self):
        now = time.monotonic()
        self.bucket = min(60, self.bucket + (now - self.last))
        self.last = now
        if self.bucket < 1:
            return False
        self.bucket -= 1
        return True

def main():
    import os
    os.umask(0o077)
    parser = argparse.ArgumentParser()
    parser.add_argument("--db", required=True)
    parser.add_argument("--port", type=int, default=8787)
    parser.add_argument("--prune-only", action="store_true")
    args = parser.parse_args()
    storage = Storage(args.db)
    if not args.prune_only:
        Server(("127.0.0.1", args.port), storage).serve_forever()

if __name__ == "__main__":
    main()
