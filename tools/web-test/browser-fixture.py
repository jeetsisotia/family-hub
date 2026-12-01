#!/usr/bin/env python3
"""Serve the real PWA with local test adapters; never contact Firebase or an AI provider.

Run: python3 tools/web-test/browser-fixture.py --port 8765
Open http://127.0.0.1:8765/ and press Run account tests.
"""
import argparse
import json
import mimetypes
import re
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

TESTS = Path(__file__).resolve().parent
WEB = TESTS.parents[1] / "web"
FIREBASE_IMPORT = re.compile(r'https://www\.gstatic\.com/firebasejs/[0-9.]+/firebase-(?:app|auth|firestore)\.js')
ASSETS = {
    "/": TESTS / "browser-fixture.html",
    "/_fixture/runner.mjs": TESTS / "browser-fixture-runner.mjs",
    "/_fixture/firebase.mjs": TESTS / "browser-fixture-firebase.mjs",
}


class Handler(BaseHTTPRequestHandler):
    offline = False

    def do_GET(self):
        route = unquote(urlsplit(self.path).path)
        if route.startswith("/fixture/"):
            if type(self).offline:
                # Simulate a network failure so the actual service worker must use its shell cache.
                self.close_connection = True
                return
            name = route.removeprefix("/fixture/") or "index.html"
            path = (WEB / name).resolve()
            if not path.is_relative_to(WEB) or not path.is_file():
                self.send_error(404)
                return
        else:
            path = ASSETS.get(route)
            if path is None:
                self.send_error(404)
                return
        data = path.read_bytes()
        if path == WEB / "app.js":
            source, count = FIREBASE_IMPORT.subn("/_fixture/firebase.mjs", data.decode())
            if count != 3:
                self.send_error(500, "Expected exactly three explicit Firebase imports")
                return
            data = source.encode()
        self.send_response(200)
        self.send_header("Content-Type", mimetypes.guess_type(path.name)[0] or "application/octet-stream")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'; worker-src 'self'; frame-src 'self'")
        self.end_headers()
        self.wfile.write(data)

    def do_POST(self):
        if self.path != "/_fixture/offline":
            self.send_error(404)
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if length > 100:
                raise ValueError("body too long")
            setting = json.loads(self.rfile.read(length))
            if type(setting.get("offline")) is not bool:
                raise ValueError("expected boolean")
            type(self).offline = setting["offline"]
        except (ValueError, TypeError):
            self.send_error(400)
            return
        self.send_response(204)
        self.end_headers()

    def log_message(self, message, *args):
        # Request paths only; fake credentials are never sent to this server.
        super().log_message(message, *args)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8765)
    options = parser.parse_args()
    server = ThreadingHTTPServer(("127.0.0.1", options.port), Handler)
    print(f"Fixture only: http://127.0.0.1:{server.server_port}/", flush=True)
    server.serve_forever()
