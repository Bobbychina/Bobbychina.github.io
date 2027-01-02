"""Verify what the public hostname actually serves. Do not use a loopback address."""
import argparse
import hashlib
from html.parser import HTMLParser
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import time


BLOG_SHARED = ('assets/site.css','assets/atelier.css','assets/tidal.css',
               'assets/tidal-journal.css','assets/site.js','i18n/i18n.js','assets/blog.js')
# This verifier also runs over SSH on stdin without the checkout. A contract
# test keeps these URLs aligned with portal_release.REPOSITORY_DOCS.
PRIVATE_ROUTES = ('/README.md', '/CHANGELOG.md')
ROUTES = {
    "/portal-version.json": "portal-version.json",
    "/": "index.html",
    "/assets/site.css": "assets/site.css",
    "/assets/cookie-session.js": "assets/cookie-session.js",
    "/games/": "games/index.html",
    "/login/": "login/index.html",
    "/account/": "account/index.html",
    "/hosted/": "hosted/index.html",
}


FEEDBACK_ROUTES = {
    "/games/feedback/": "games/feedback/index.html",
    "/games/feedback.js": "games/feedback.js",
    "/assets/game-feedback.css": "assets/game-feedback.css",
}


def feedback_routes(root, restored):
    # Only a rollback to a pre-feedback release may omit all three probes.
    if restored and not any((root/name).exists() for name in FEEDBACK_ROUTES.values()):
        return {}
    return FEEDBACK_ROUTES


class Document(HTMLParser):
    """A CDN may add its own markup. The title and referenced site scripts must survive."""
    def __init__(self, data, region="main"):
        self.region = region
        super().__init__()
        self.title = ""
        self.in_title = False
        self.styles = set()
        self.scripts = set()
        self.ids = {}
        self.feedback_forms = []
        self.consent = []
        self.links = set()
        self.words = []
        self.in_main = self.ignored = False
        self.feed(data.decode("utf-8"))
        self.close()

    def handle_starttag(self, tag, attrs):
        attr = dict(attrs)
        if tag == self.region:
            self.in_main = True
        if tag in ("script","style","template"):
            self.ignored = True
        if "id" in attr:
            self.ids[attr["id"]] = (tag,attr.get("type"))
        if tag == 'form' and attr.get('id') == 'feedback':
            self.feedback_forms.append((attr.get('method', '').lower(), attr.get('action')))
        if tag == 'input' and attr.get('id') == 'publish':
            self.consent.append((attr.get('type'), attr.get('name'), 'required' in attr, 'checked' in attr))
        if tag == "a" and attr.get("href"):
            href = attr["href"]
            # Cloudflare randomizes the mask on each public mailto link.
            match = re.fullmatch(r"/cdn-cgi/l/email-protection#([a-fA-F0-9]{4,512})", href)
            if match and len(match[1]) % 2 == 0:
                raw = bytes.fromhex(match[1])
                href = "mailto:" + bytes(x ^ raw[0] for x in raw[1:]).decode("utf-8")
            self.links.add(href)
        if tag == "title":
            self.in_title = True
        if tag == 'link' and attr.get('rel') == 'stylesheet':
            self.styles.add(attr.get('href'))
        if tag == "script":
            source = dict(attrs).get("src") or ""
            if source.startswith("/") and not source.startswith(("//", "/cdn-cgi/")):
                self.scripts.add(source)

    def handle_endtag(self, tag):
        if tag == self.region:
            self.in_main = False
        if tag in ("script","style","template"):
            self.ignored = False
        if tag == "title":
            self.in_title = False

    def handle_data(self, data):
        if self.in_main and not self.ignored and data.strip():
            self.words.append(data.strip())
        if self.in_title:
            self.title += data


def request(path):
    with tempfile.TemporaryDirectory(prefix="portal-check-") as directory:
        discard = path in PRIVATE_ROUTES
        output = os.devnull if discard else Path(directory) / "response"
        result = subprocess.run([
            "curl", "-q", "-sS", "--max-time", "45", "--proto", "=https",
            "--noproxy", "*", "-D", "-", "-o", str(output), "-w", "%{http_code}",
            "https://bobbycn.cc" + path,
        ], capture_output=True, timeout=52, check=True)
        blocks = result.stdout.decode("latin1").replace("\r\n", "\n").rstrip().split("\n\n")
        if len(blocks) < 2:
            raise ValueError("missing headers")
        headers = {}
        for line in blocks[-2].splitlines()[1:]:
            name, _, value = line.partition(":")
            headers[name.lower()] = value.strip().lower()
        return int(blocks[-1]), headers, b'' if discard else output.read_bytes()


def validate(route, commit, root, response, schedule=None):
    status, headers, body = response
    if headers.get("cf-mitigated"):
        raise ValueError(f"HTTP {status}")
    if not headers.get("cf-ray"):
        raise ValueError("public CDN response missing")
    if route in PRIVATE_ROUTES:
        if status not in (404, 410):
            raise ValueError(f"expected missing document, HTTP {status}")
        return
    if status != 200:
        raise ValueError(f"HTTP {status}")
    mime = headers.get("content-type", "").split(";")[0].strip()
    if route == '/status/services.json':
        if mime != 'application/json' or body != (root/'status/services.json').read_bytes().replace(b'\r\n',b'\n'):
            raise ValueError('unexpected status catalog')
        return
    if route == '/status-data/day.json':
        catalog = root/'status/services.json'
        keys = list(json.loads(catalog.read_bytes())) if catalog.exists() else ['home','blog','games','tank','racing']  # pre-catalog rollback
        data = json.loads(body)
        if (mime != 'application/json' or not isinstance(data,dict)
                or set(data) != {'keys','rows'} or data['keys'] != keys
                or not isinstance(data['rows'],list) or not 1 <= len(data['rows']) <= 1440):
            raise ValueError('invalid status feed')
        now = int(time.time()//60)
        last = now - 1443
        for row in data['rows']:
            if (not isinstance(row,list) or len(row)!=2 or type(row[0]) is not int
                    or row[0]<=last or not isinstance(row[1],str) or len(row[1])!=len(keys) or not re.fullmatch(r'[+?-]+',row[1])):
                raise ValueError('invalid status sample')
            last = row[0]
        if not -1 <= now-last <= 2:
            raise ValueError('stale status feed')
        return
    if route.startswith("/games/tank-arena/api/leaderboard"):
        board = json.loads(body)
        if (mime != 'application/json' or not isinstance(board,dict) or not isinstance(board.get('rows'),list)
                or board.get('unavailable')):
            raise ValueError("league unavailable")
        if '?season=' in route:
            if board.get('archived') is not True:
                raise ValueError("missing archive")
        elif (type(board.get('matchesPerEntry')) is not int or board['matchesPerEntry']<2
              or (schedule and board['matchesPerEntry']!=schedule['matchesPerEntry'])
              or board.get('archived') or board.get('failed')):
            raise ValueError("unexpected schedule")
        return
    if route == "/games/tank-arena/api/config":
        caps = json.loads(body)
        if mime!="application/json" or not isinstance(caps,dict) or caps.get("archive") is not True or caps.get("site") is not True or caps.get("script") is not True or caps.get("human") is not False:
            raise ValueError("wrong tank service")
        info=caps.get('schedule')
        if (not isinstance(info,dict) or type(info.get('active')) is not int or not 2<=info['active']<=999
                or type(info.get('matchesPerEntry')) is not int or info['matchesPerEntry']<2):
            raise ValueError("invalid schedule")
        if schedule is not None:
            schedule.update(info)
        return
    if route == '/posts/':
        page = Document(body)
        if mime != 'text/html' or not page.title:
            raise ValueError('missing public blog')
        for name in BLOG_SHARED:
            data = (root/name).read_bytes().replace(b'\r\n', b'\n')
            url = '/' + name + '?v=' + hashlib.sha256(data).hexdigest()[:12]
            if url not in (page.styles if name.endswith('.css') else page.scripts):
                raise ValueError('stale blog dependency ' + name)
        return
    if route == "/portal-version.json":
        if mime != "application/json" or json.loads(body) != {"commit": commit}:
            raise ValueError("unexpected release")
        return
    expected = (root / ROUTES[route]).read_bytes()
    if sys.platform == 'win32' and route.endswith(('.js', '.css')):
        # Convert local checkout bytes only. Never normalize the CDN response.
        expected = expected.replace(b'\r\n', b'\n')
    if route.endswith(".js"):
        if mime not in ("application/javascript", "text/javascript") or body != expected:
            raise ValueError("unexpected session module")
        return
    if route.endswith(".css"):
        if mime != "text/css" or body != expected:
            raise ValueError("unexpected stylesheet")
        return
    region = "body" if route == "/account/" else "main"
    actual, page = Document(body, region), Document(expected, region)
    if route.startswith('/hosted/') and route != '/hosted/':
        if mime!='text/html' or not page.title or actual.title!=page.title or len(body)<len(expected)*0.95:
            raise ValueError('missing project')
        return
    if route == '/games/feedback/':
        if (actual.feedback_forms != [('post', '/api/games/feedback')] or
                actual.consent != [('checkbox', 'publish', True, False)] or
                not page.styles <= actual.styles):
            raise ValueError('unexpected feedback form or consent')
    required = {"/games/feedback/": ["feedback", "message", "publish", "send"], "/": ["intro-title","hosted"], "/games/": ["game-shelf","tank-arena"],
                "/login/": ["id","pw","btn"], "/account/": ["identity","btnOut"],
                "/hosted/": ["hosted-title"], "/status/": ["summary","refresh","services"]}[route]
    if not actual.words or actual.words != page.words:
        raise ValueError("missing or stale main content")
    if any(key not in actual.ids or actual.ids[key] != page.ids.get(key) for key in required):
        raise ValueError("missing controls")
    if not page.links <= actual.links:
        raise ValueError("missing destinations")
    if (mime != "text/html" or not page.title or page.title != actual.title
            or not page.scripts or not page.scripts <= actual.scripts):
        raise ValueError("unexpected HTML")


def probe(route, commit, root, runner=False, schedule=None):
    path = route + ("?v=" + commit if route == "/portal-version.json" else "")
    legacy_status = (route == '/status/status.js' and
                     b'/status/status.js?v=' not in (root/'status/index.html').read_bytes())
    if route.endswith(('.js','.css')) and not legacy_status:
        content=(root/ROUTES[route]).read_bytes().replace(b'\r\n',b'\n')
        path+='?v='+hashlib.sha256(content).hexdigest()[:12]
    attempts = 1 if runner else 3
    for attempt in range(attempts):
        try:
            response = request(path)
            status, headers, _ = response
            if (runner and route not in PRIVATE_ROUTES and status == 403 and headers.get("cf-ray")
                    and headers.get("cf-mitigated") == "challenge"):
                print(f"::warning::{route} → 403 (Cloudflare challenge on runner). Prior public check passed.")
                return True
            validate(route, commit, root, response, schedule)
            print(f"{route} → {status} (verified)", flush=True)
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
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--runner", action="store_true")
    mode.add_argument("--restored", action="store_true")
    parser.add_argument("--verified-commit")
    args = parser.parse_args()
    if not re.fullmatch("[0-9a-f]{40}", args.commit):
        parser.error("invalid commit")
    if args.runner and args.verified_commit != args.commit:
        parser.error("runner requires successful public verification of this commit")
    root = Path.cwd() if args.runner else Path("/var/www/portal")
    ROUTES.update(feedback_routes(root, args.restored))
    status = {'/status/':'status/index.html','/status/status.js':'status/status.js'}
    if not args.restored or any((root/name).exists() for name in status.values()):
        ROUTES.update(status)
        if not args.restored or (root/'status/services.json').exists():
            ROUTES['/status/services.json']='status/services.json'
    for project in json.loads((root/'hosted/projects.json').read_bytes()):
        slug = project['slug']
        if not re.fullmatch('[a-z0-9]+(?:-[a-z0-9]+)*', slug):
            raise ValueError('invalid hosted project')
        ROUTES[f'/hosted/{slug}/'] = f'hosted/{slug}/index.html'
    # Restored versions may predate one or more shared modules.
    for asset in ('assets/chat.js', 'assets/submitted-text.js', 'assets/comment-form.js', 'assets/verification.js', 'assets/auth-return.js',
                  'assets/reader.css', 'assets/article-viewer.js', 'p2p/app.js', 'p2p/pending-files.js'):
        if not args.restored or (root/asset).is_file():
            ROUTES['/'+asset]=asset
    for asset in (*BLOG_SHARED,'games/site-auth.js'):
        ROUTES['/'+asset]=asset
    schedule={}
    api='/games/tank-arena/api/'
    results=[probe(api+'config',args.commit,root,args.runner,schedule)]
    routes=[*PRIVATE_ROUTES,*ROUTES,api+'leaderboard']
    if '/status/' in ROUTES:
        routes.append('/status-data/day.json')
    if args.commit and (args.runner or (root/'assets/blog-assets.json').exists()):
        routes.append('/posts/')
    routes.extend(api+'leaderboard?season='+str(n) for n in range(1,schedule.get('active',1)))
    results.extend(probe(route,args.commit,root,args.runner,schedule) for route in routes)
    if not args.runner:
        # A cached 404 must not conceal a new file at the origin after rollback.
        for route in PRIVATE_ROUTES:
            try:
                (root / route[1:]).lstat()
            except FileNotFoundError:
                continue
            print(f"::error::Unexpected document at origin: {route}", flush=True)
            return 1
    if not all(results):
        return 1
    if not args.runner:
        print("Verified all public responses for " + args.commit)
    return 0


if __name__ == "__main__":
    sys.exit(main())
