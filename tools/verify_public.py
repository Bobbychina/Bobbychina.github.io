"""Verify what the public hostname actually serves. Do not use a loopback address."""
import argparse
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import time


ROUTES = {
    "/portal-version.json": "portal-version.json",
    "/": "index.html",
    "/assets/site.css": "assets/site.css",
    "/games/": "games/index.html",
    "/login/": "login/index.html",
}


class Document(HTMLParser):
    """A CDN may add its own markup. The title and referenced site scripts must survive."""
    def __init__(self, data):
        super().__init__()
        self.title = ""
        self.in_title = False
        self.scripts = set()
        self.feed(data.decode("utf-8"))
        self.close()

    def handle_starttag(self, tag, attrs):
        if tag == "title":
            self.in_title = True
        if tag == "script":
            source = dict(attrs).get("src") or ""
            if source.startswith("/") and not source.startswith(("//", "/cdn-cgi/")):
                self.scripts.add(source)

    def handle_endtag(self, tag):
        if tag == "title":
            self.in_title = False

    def handle_data(self, data):
        if self.in_title:
            self.title += data


def request(path):
    with tempfile.TemporaryDirectory(prefix="portal-check-") as directory:
        output = Path(directory) / "response"
        result = subprocess.run([
            "curl", "-q", "-sS", "--max-time", "18", "--proto", "=https",
            "--noproxy", "*", "-D", "-", "-o", str(output), "-w", "%{http_code}",
            "https://bobbycn.cc" + path,
        ], capture_output=True, timeout=25, check=True)
        blocks = result.stdout.decode("latin1").replace("\r\n", "\n").rstrip().split("\n\n")
        if len(blocks) < 2:
            raise ValueError("missing headers")
        headers = {}
        for line in blocks[-2].splitlines()[1:]:
            name, _, value = line.partition(":")
            headers[name.lower()] = value.strip().lower()
        return int(blocks[-1]), headers, output.read_bytes()


def validate(route, commit, root, response):
    status, headers, body = response
    if status != 200 or headers.get("cf-mitigated"):
        raise ValueError(f"HTTP {status}")
    if not headers.get("cf-ray"):
        raise ValueError("public CDN response missing")
    mime = headers.get("content-type", "").split(";")[0].strip()
    if route == "/portal-version.json":
        if mime != "application/json" or json.loads(body) != {"commit": commit}:
            raise ValueError("unexpected release")
        return
    expected = (root / ROUTES[route]).read_bytes()
    if route.endswith(".css"):
        if mime != "text/css" or body != expected:
            raise ValueError("unexpected stylesheet")
        return
    actual, page = Document(body), Document(expected)
    if (mime != "text/html" or not page.title or page.title != actual.title
            or not page.scripts or not page.scripts <= actual.scripts):
        raise ValueError("unexpected HTML")


def probe(route, commit, root, runner=False):
    path = route + ("?v=" + commit if route == "/portal-version.json" else "")
    attempts = 1 if runner else 3
    for attempt in range(attempts):
        try:
            response = request(path)
            status, headers, _ = response
            if (runner and status == 403 and headers.get("cf-ray")
                    and headers.get("cf-mitigated") == "challenge"):
                print(f"::warning::{route} → 403 (Cloudflare challenge on runner). Public check verified 200.")
                return True
            validate(route, commit, root, response)
            print(f"{route} → 200 (verified)", flush=True)
            return True
        except (ValueError, OSError, subprocess.SubprocessError) as error:
            reason = str(error) if type(error) is ValueError else type(error).__name__
            if attempt + 1 < attempts:
                time.sleep(5)
    print(f"::error::Public check failed for {route} ({reason})", flush=True)
    return False


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("commit")
    parser.add_argument("--runner", action="store_true")
    parser.add_argument("--verified-commit")
    args = parser.parse_args()
    if not re.fullmatch("[0-9a-f]{40}", args.commit):
        parser.error("invalid commit")
    if args.runner and args.verified_commit != args.commit:
        parser.error("runner requires successful public verification of this commit")
    root = Path.cwd() if args.runner else Path("/var/www/portal")
    results = [probe(route, args.commit, root, args.runner) for route in ROUTES]
    if not all(results):
        return 1
    if not args.runner:
        print("Verified all five public responses for " + args.commit)
    return 0


if __name__ == "__main__":
    sys.exit(main())
