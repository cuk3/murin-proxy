import io
import json
import sys
import tempfile
import unittest
import uuid
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root / "server"))
from rating import Rating, DAY, TTL, IDS, PREFIX


class VoteTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.t = 1900000000
        self.app = Rating(Path(folder.name) / "test.sqlite", clock=lambda: self.t)
        self.a = dict(id=IDS[1], browser=uuid.uuid4().hex, ticket=uuid.uuid4().hex)

    def send(self, action, data=None, code=200, origin="https://cuk3.github.io", method=None):
        raw = json.dumps(data).encode()
        env = {"HTTP_ORIGIN": origin, "REQUEST_METHOD": method or ("GET" if not data else "POST"),
               "PATH_INFO": PREFIX + action, "CONTENT_LENGTH": str(len(raw)), "wsgi.input": io.BytesIO(raw),
               "CONTENT_TYPE": "application/json", "REMOTE_ADDR": "127.0.0.1"}
        response = []
        body = self.app(env, lambda status, headers: response.extend([status, dict(headers)]))[0]
        self.assertEqual(int(response[0][:3]), code)
        self.assertEqual(response[1]["Access-Control-Allow-Origin"], self.app.origin)
        return json.loads(body) if body else {}

    def test_catalog(self):
        script = (root / "catalog.js").read_text(encoding="utf-8")
        self.assertEqual(list(IDS), [p["id"] for p in json.loads(script.split("=", 1)[1].strip()[:-1])])

    def test_attempt_required_and_scoped(self):
        self.send("vote", dict(self.a, value="yes"), 409)
        self.send("attempt", self.a)
        self.send("vote", dict(self.a, id=IDS[2], value="yes"), 409)
        self.send("vote", dict(self.a, browser=uuid.uuid4().hex, value="yes"), 409)
        self.assertEqual(self.send("ratings")["votes"][IDS[1]], {"yes": 0, "no": 0})
        self.t += TTL
        self.send("vote", dict(self.a, value="yes"), 409)

    def test_parallel_retries_and_expiry(self):
        self.send("attempt", self.a)
        with ThreadPoolExecutor(max_workers=5) as pool:
            results = list(pool.map(lambda _: self.send("vote", dict(self.a, value="yes")), range(8)))
        self.assertTrue(all(r["votes"][IDS[1]]["yes"] == 1 for r in results))
        self.assertEqual(self.send("vote", dict(self.a, value="no"))["value"], "yes")
        self.t += DAY - 1
        self.assertEqual(self.send("attempt", dict(self.a, ticket=uuid.uuid4().hex))["status"], "recorded")
        self.t += 1
        self.assertEqual(self.send("ratings")["votes"][IDS[1]], {"yes": 0, "no": 0})
        self.a["ticket"] = uuid.uuid4().hex
        self.send("attempt", self.a)
        self.assertEqual(self.send("vote", dict(self.a, value="no"))["value"], "no")

    def test_shared_results(self):
        for result in ("yes", "yes", "no"):
            record = dict(self.a, ticket=uuid.uuid4().hex, browser=uuid.uuid4().hex)
            self.send("attempt", record)
            self.send("vote", dict(record, value=result))
        public = self.send("ratings")
        self.assertEqual(set(public), {"at", "votes"})
        self.assertEqual(public["votes"][IDS[1]], {"yes": 2, "no": 1})
        self.assertNotIn(record["browser"], json.dumps(public))

    def test_protocol(self):
        self.send("vote", method="OPTIONS", code=204)
        self.send("attempt", self.a, 403, origin="https://other.invalid")
        self.send("attempt", dict(self.a, id="unknown"), 400)
        self.send("vote", dict(self.a, value=1), 400)
        self.send("ratings", self.a, 405)
        self.send("attempt", dict(self.a, link="other"), 400)
        self.send("attempt", dict(self.a, id="x"*800), 413)

    def test_limit(self):
        for _ in range(90):
            self.send("attempt", self.a)
        self.send("attempt", self.a, 429)
        self.t += 60
        self.send("attempt", self.a)


if __name__ == "__main__":
    unittest.main()
