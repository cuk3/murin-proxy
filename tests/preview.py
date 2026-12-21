"""Local demo for two independent browsers. Python 3.10+."""
import mimetypes
import os
import sys
from pathlib import Path
from socketserver import ThreadingMixIn
from wsgiref.simple_server import make_server, WSGIServer

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root / "server"))
from rating import PREFIX, Rating

port = int(os.environ.get("MURIN_PORT", 4287))
origin = f"http://127.0.0.1:{port}"
directory = Path(os.environ.get("MURIN_DATA", root / ".local"))
directory.mkdir(exist_ok=True, parents=True)
rating = Rating(directory / "votes.sqlite", origin)
files = {"index.html", "catalog.js", "ranking.js", "style.css", "app.js", "manifest.webmanifest", "sw.js"}
files.update("assets/" + p.name for p in (root / "assets").iterdir() if p.is_file())


def demo(env, reply):
    if env["PATH_INFO"].startswith(PREFIX):
        return rating(env, reply)
    name = env["PATH_INFO"].lstrip("/") or "index.html"
    if name not in files:
        reply("404 Not Found", [])
        return [b""]
    mime = mimetypes.guess_type(name)[0] or "application/octet-stream"
    reply("200 OK", [("Content-Type", mime), ("Cache-Control", "no-store")])
    return [(root / name).read_bytes()]


class PreviewServer(ThreadingMixIn, WSGIServer):
    daemon_threads = True
    request_queue_size = 64


if __name__ == "__main__":
    with make_server("127.0.0.1", port, demo, server_class=PreviewServer) as server:
        print(origin, flush=True)
        server.serve_forever()
