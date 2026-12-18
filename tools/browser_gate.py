"""Render actual tracked entry pages with an anonymous local session before shipping."""
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
import json
import os
import shutil
import subprocess
import tempfile
import threading
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
PAGES = {
    '/': ['#intro-title','#hosted a[href="/hosted/"]'],
    '/games/': ['#game-shelf','#game-preview[open] a[href="/games/tank-arena/"]',
                '.catalog-tools a[href="/games/feedback/"]','#game-preview[open] a[href="/games/feedback/?game=tank-arena"]'],
    '/games/feedback/': ['#game','#message','#publish','#send'],
    '/login/': ['#id','#pw','#btn'],
    '/hosted/': ['a[href="/hosted/'+row['slug']+'/"]' for row in json.loads((ROOT/'hosted/projects.json').read_bytes())],
}
CHECK = """
<script>
addEventListener('load',()=>{
 if(location.pathname==='/games/') document.querySelector('#tank-arena a[href="#tank-arena"]').click();
 const controls=SELECTORS.map(x=>document.querySelector(x));
 if(controls.every(x=>x && x.getClientRects().length && getComputedStyle(x).visibility!=='hidden' && !x.disabled)){
   document.documentElement.setAttribute("data-smoke","passed");
 }
});
</script>"""


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def do_GET(self):
        route=urlsplit(self.path).path
        if route.startswith('/api/'):
            self.send_error(401)
        elif route in PAGES:
            import json
            page=(ROOT/route[1:]/'index.html').read_text(encoding='utf8')
            check=CHECK.replace('SELECTORS',json.dumps(PAGES[route]))
            self.send_response(200)
            self.send_header('Content-Type','text/html; charset=utf-8')
            self.send_header('Content-Security-Policy',"default-src 'self' 'unsafe-inline' data: blob:")
            self.end_headers()
            self.wfile.write(page.replace('</body>',check+'</body>').encode())
        elif route.startswith(('/assets/','/i18n/','/games/')) and Path(self.translate_path(route)).resolve().is_relative_to(ROOT):
            super().do_GET()
        else:
            self.send_error(404)


if __name__=='__main__':
    os.chdir(ROOT)
    browser=os.environ.get('BROWSER_EXE') or shutil.which('google-chrome')
    if not browser:
        raise RuntimeError('Chrome required')
    with ThreadingHTTPServer(('127.0.0.1',0),Handler) as server, tempfile.TemporaryDirectory() as profile:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        for route in PAGES:
            out=subprocess.run([browser,'--headless','--disable-background-networking','--no-first-run',
                '--user-data-dir='+profile,'--virtual-time-budget=4000','--dump-dom',
                'http://127.0.0.1:'+str(server.server_port)+route],capture_output=True,timeout=45,check=True)
            if b'data-smoke="passed"' not in out.stdout:
                raise RuntimeError('Missing visible controls on '+route)
            print('Rendered',route,flush=True)
        server.shutdown()
