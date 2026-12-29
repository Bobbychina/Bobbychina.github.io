import copy
import http.client
import json
import pathlib
import sqlite3
import tempfile
import threading
import time
import unittest
import uuid
from contextlib import closing
import server

def report(revision=1):
    return {"schema":1,"build":"2.1.3","revision":revision,"attempt":{
        "attemptId":str(uuid.uuid4()),"role":"guest","signal":"default","turnConfigured":False,
        "icePolicy":"all","webRTC":True,"startedUtcMinute":"2026-12-24T02:25Z","dropped":0,
        "events":[{"ms":0,"event":"attempt"},{"ms":450,"event":"lookup-miss"},{"ms":700,"event":"ice-candidate-error","value":701}]}}

class TestReceiver(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.db=pathlib.Path(self.tmp.name)/"d.sqlite"
        self.storage=server.Storage(self.db)
        self.http=server.Server(("127.0.0.1",0),self.storage)
        self.thread=threading.Thread(target=self.http.serve_forever,daemon=True)
        self.thread.start()
    def tearDown(self):
        self.http.shutdown(); self.http.server_close(); self.thread.join(); self.tmp.cleanup()
    def request(self, body=None, method="POST", origin="https://bobbycn.cc", path="/api/alan/diagnostics"):
        c=http.client.HTTPConnection("127.0.0.1",self.http.server_port,timeout=3)
        data = json.dumps(body).encode() if body is not None else None
        c.request(method,path,data,{"Content-Type":"application/json","Origin":origin})
        response=c.getresponse(); status=response.status; response.read(); c.close(); return status
    def test_accept_dedupe_and_ignore_older(self):
        first=report(); second=copy.deepcopy(first); second["revision"]=2
        second["attempt"]["events"].append({"ms":999,"event":"attempt-failed","value":"error"})
        self.assertEqual(self.request(first),204)
        self.assertEqual(self.request(second),204)
        self.assertEqual(self.request(first),204)
        with closing(sqlite3.connect(self.db)) as c, c:
            rows=c.execute("SELECT revision,report FROM reports").fetchall()
        self.assertEqual(len(rows),1);self.assertEqual(rows[0][0],2)
        self.assertEqual(json.loads(rows[0][1]),second)
    def test_compatible_opt_in_builds(self):
        for build in ("2.1.3", "2.1.4", "2.1.5", "2.1.6", "3.0.0", "4.0.0"):
            with self.subTest(build=build):
                self.assertEqual(self.request({**report(), "build": build}), 204)
        self.assertEqual(self.request({**report(), "build": "unlisted"}), 400)

    def test_reject_private_fields_and_public_reads(self):
        data=report(); data["build"]="2.1.2"; self.assertEqual(self.request(data),400)
        data=report(); data["attempt"]["ip"]="192.0.2.1"
        self.assertEqual(self.request(data),400)
        data=report(); data["attempt"]["events"][0]["value"]="turn:secret"
        self.assertEqual(self.request(data),400)
        self.assertEqual(self.request(report(),origin="https://example.org"),403)
        self.assertEqual(self.request(report(),path="/another"),404)
        self.assertEqual(self.request(method="GET"),405)
        self.assertEqual(self.request({"body":"x"*9000}),413)
        with closing(sqlite3.connect(self.db)) as c, c: self.assertEqual(c.execute("SELECT COUNT(*) FROM reports").fetchone()[0],0)
    def test_retention_and_cap(self):
        data=report();self.storage.append(data)
        with closing(sqlite3.connect(self.db)) as c, c: c.execute("UPDATE reports SET received=?",(int(time.time())-server.RETENTION_SECONDS-10,))
        self.storage.prune()
        old=server.MAX_ROWS; server.MAX_ROWS=2
        try:
            for _ in range(3): self.storage.append(report())
            with closing(sqlite3.connect(self.db)) as c, c: self.assertEqual(c.execute("SELECT COUNT(*) FROM reports").fetchone()[0],2)
        finally: server.MAX_ROWS=old
        self.storage.prune()
        with closing(sqlite3.connect(self.db)) as c, c: c.execute("DELETE FROM reports")
        with closing(sqlite3.connect(self.db)) as c, c:self.assertEqual(c.execute("SELECT COUNT(*) FROM reports").fetchone()[0],0)
    def test_rate_limit(self):
        self.http.bucket=0
        self.assertEqual(self.request(report()),429)

if __name__=="__main__":
    unittest.main()
