"""Test the public response contract without contacting the live website."""
from pathlib import Path
import json
import tempfile
import unittest
from unittest.mock import patch

import verify_public as check
import portal_release as release


class PublicTests(unittest.TestCase):
    def test_status_feed(self):
        import time, json
        now=int(time.time()//60)
        def verify(rows):
            body=json.dumps(dict(keys=['home','blog','games','tank','racing'],rows=rows)).encode()
            check.validate('/status-data/day.json', '', self.root,
                           (200,{'cf-ray':'fixture','content-type':'application/json'},body))
        verify([[now,'+?--+']])
        for bad in ([],[[now-3,'+++++']],[[now,'bad']],[[now,'+++++']]*2):
            with self.assertRaises(ValueError):
                verify(bad)

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.sha = 'a' * 40
        self.html = b'<title>Lobby</title><script src="/assets/site.js?v=a"></script><body><main>Demo<a href="/games/">Games</a><h1 id="intro-title">Welcome</h1><div id="hosted"><h2 id="hosted-title">Projects</h2></div><div id="game-shelf"><div id="tank-arena"></div></div><input id="id"><input id="pw" type="password"><button id="btn">Login</button><div id="identity"></div><button id="btnOut">Logout</button></main></body>'
        self.css = b'body { margin: 0 }'
        for route, name in check.ROUTES.items():
            file = self.root / name
            file.parent.mkdir(parents=True, exist_ok=True)
            file.write_bytes(self.css if route.endswith('.css') else self.html)

    def verify(self, route, body, mime='text/html', code=200, headers=None):
        base = {'cf-ray': 'fixture', 'content-type': mime + '; charset=UTF-8'}
        check.validate(route, self.sha, self.root, (code, {**base, **(headers or {})}, body))

    def test_expected_release_and_content(self):
        self.verify('/portal-version.json', json.dumps({'commit': self.sha}).encode(), 'application/json')
        self.verify('/assets/site.css', self.css, 'text/css')
        for page in ('/', '/login/', '/games/'):
            self.verify(page, self.html + b'<script src="/cdn-cgi/extra.js"></script>')

    def test_blog_shared_versions(self):
        import hashlib
        body = '<title>Blog</title>'
        for name in check.BLOG_SHARED:
            file = self.root/name
            file.parent.mkdir(exist_ok=True)
            file.write_bytes(b'test')
            url='/'+name+'?v='+hashlib.sha256(b'test').hexdigest()[:12]
            body += ('<script src="'+url+'"></script>' if name.endswith('.js')
                     else '<link rel="stylesheet" href="'+url+'">')
        self.verify('/posts/',body.encode())
        with self.assertRaisesRegex(ValueError,'stale blog'):
            self.verify('/posts/',body.replace('blog.js?v=', 'blog.js?old=').encode())

    def test_session_module(self):
        route = '/assets/cookie-session.js'
        self.verify(route, self.html, 'application/javascript')
        with self.assertRaises(ValueError):
            self.verify(route, self.html, 'text/html')
        with self.assertRaises(ValueError):
            self.verify(route, b'stale', 'application/javascript')

    def test_public_contact(self):
        html = self.html.replace(b'/games/', b'mailto:contact@example.org')
        (self.root / 'index.html').write_bytes(html)
        for key in (12, 203):
            masked = bytes([key] + [key ^ x for x in b'contact@example.org']).hex().encode()
            public = self.html.replace(b'/games/', b'/cdn-cgi/l/email-protection#' + masked)
            self.verify('/', public)
            with self.assertRaises(ValueError):
                self.verify('/', public.replace(masked, masked[:-2] + b'00'))

    def test_account_body(self):
        html = self.html.replace(b'main>', b'div>')
        (self.root / 'account/index.html').write_bytes(html)
        self.verify('/account/', html)
        for missing in (b'Demo', b'btnOut', b'identity'):
            with self.assertRaises(ValueError):
                self.verify('/account/', html.replace(missing, b''))

    def test_schedule_must_match_the_actual_board(self):
        headers={'cf-ray':'fixture','content-type':'application/json'}
        board=(200,headers,b'{"rows":[],"matchesPerEntry":10}')
        route='/games/tank-arena/api/leaderboard'
        check.validate(route,self.sha,self.root,board,{'active':3,'matchesPerEntry':10})
        with self.assertRaises(ValueError):
            check.validate(route,self.sha,self.root,board,{'active':3,'matchesPerEntry':8})
        check.validate(route+'?season=2',self.sha,self.root,
                       (200,headers,b'{"rows":[],"archived":true}'))

    def test_external_game(self):
        self.verify('/games/tank-arena/api/config',b'{"site":true,"script":true,"human":false,"archive":true,"schedule":{"active":3,"matchesPerEntry":10}}', 'application/json')
        with self.assertRaises(ValueError):
            self.verify('/games/tank-arena/api/config',b'{"site":true,"script":true,"human":false}', 'application/json')
        self.verify('/games/tank-arena/api/leaderboard?season=1',b'{"rows":[],"archived":true,"failed":1}', 'application/json')
        with self.assertRaises(ValueError):
            self.verify('/games/tank-arena/api/leaderboard',b'{"rows":[],"matchesPerEntry":8,"failed":1}', 'application/json')
        for suffix, body in [('',b'{"rows":[],"matchesPerEntry":8}'),('?season=1',b'{"rows":[],"archived":true}')]:
            route='/games/tank-arena/api/leaderboard'+suffix
            self.verify(route,body,'application/json')
            with self.assertRaises(ValueError):
                self.verify(route,b'{"rows":[]}', 'application/json')
        with self.assertRaises(ValueError):
            self.verify('/games/tank-arena/api/config',b'{"script":false}', 'application/json')

    def test_visible_content_and_controls(self):
        for route, removed in [('/',b'Welcome'),('/games/',b'id="tank-arena"'),('/login/',b'id="pw"'),
                               ('/account/',b'id="btnOut"'),('/hosted/',b'href="/games/"')]:
            self.verify(route,self.html)
            with self.assertRaises(ValueError):
                self.verify(route,self.html.replace(removed,b''))
            with self.assertRaises(ValueError):
                self.verify(route,self.html.split(b'<main>')[0])

    def test_wrong_release_is_rejected_even_on_200(self):
        for body in (b'{"commit":"stale"}', b'{}', b'not-json'):
            with self.assertRaises(ValueError):
                self.verify('/portal-version.json', body, 'application/json')
        with self.assertRaises(ValueError):
            self.verify('/assets/site.css', b'body {}', 'text/css')

    def test_private_documents_require_confirmed_absence(self):
        self.assertEqual(set(check.PRIVATE_ROUTES), {'/README.md', '/CHANGELOG.md'})
        self.assertEqual(set(check.PRIVATE_ROUTES), {'/'+name for name in release.REPOSITORY_DOCS})
        for route in check.PRIVATE_ROUTES:
            for status in (404, 410):
                self.verify(route, b'', code=status)
                for headers in ({'cf-ray': ''}, {'cf-mitigated': 'challenge'}):
                    with self.assertRaises(ValueError):
                        self.verify(route, b'', code=status, headers=headers)
            for status in (200, 204, 301, 302, 401, 403, 429, 500):
                with self.assertRaises(ValueError):
                    self.verify(route, self.html, code=status)

    def test_document_checks_run_for_origin_runner_and_rollback(self):
        (self.root/'hosted/projects.json').write_bytes(b'[]')
        for args in ([], ['--restored'], ['--runner', '--verified-commit', self.sha]):
            with patch('sys.argv', ['verify_public.py', self.sha, *args]), \
                 patch.object(check, 'Path', return_value=self.root) as path, \
                 patch.dict(check.ROUTES), patch.object(check, 'probe', return_value=True) as probe:
                path.cwd.return_value = self.root
                self.assertEqual(check.main(), 0)
                for route in check.PRIVATE_ROUTES:
                    self.assertEqual([c.args[0] for c in probe.call_args_list].count(route), 1)
        with patch.object(check, 'request', return_value=(404, {'cf-ray': 'fixture'}, b'')) as req, \
             patch('builtins.print') as logs:
            self.assertTrue(check.probe('/README.md', self.sha, self.root))
            req.assert_called_once_with('/README.md')
            self.assertIn('404', logs.call_args.args[0])

    def test_new_origin_file_fails_rollback_verification_despite_cached_404(self):
        (self.root/'hosted/projects.json').write_bytes(b'[]')
        (self.root/'README.md').write_bytes(b'independent')
        with patch('sys.argv', ['verify_public.py', self.sha, '--restored']), \
             patch.object(check, 'Path', return_value=self.root), patch.dict(check.ROUTES), \
             patch.object(check, 'probe', return_value=True), patch('builtins.print') as messages:
            self.assertEqual(check.main(), 1)
            self.assertIn('Unexpected document', messages.call_args.args[0])

    def test_html_must_match_title_and_scripts(self):
        for body in (self.html.replace(b'Lobby', b'Maintenance'), b'<title>Lobby</title>',
                     self.html.replace(b'?v=a', b'?v=b')):
            with self.assertRaises(ValueError):
                self.verify('/', body)

    def test_origin_or_challenge_cannot_replace_public_response(self):
        for headers in ({'cf-ray': ''}, {'cf-mitigated': 'challenge'}):
            with self.assertRaises(ValueError):
                self.verify('/', self.html, headers=headers)
        for code in (301, 401, 403, 429, 502):
            with self.assertRaises(ValueError):
                self.verify('/', self.html, code=code)

    def test_only_tagged_runner_challenge_is_nonfatal(self):
        tagged = {"cf-mitigated": "challenge", "cf-ray": "fixture"}
        with patch.object(check, 'request') as request, patch.object(check.time, 'sleep'), patch('builtins.print') as logs:
            request.return_value = (403, tagged, b"")
            self.assertFalse(check.probe("/", self.sha, self.root))
            self.assertTrue(check.probe("/", self.sha, self.root, runner=True))
            self.assertIn("::warning::", logs.call_args.args[0])
            for route in check.PRIVATE_ROUTES:
                self.assertFalse(check.probe(route, self.sha, self.root, runner=True))
            for code, headers in [(403, {}), (403, {"cf-ray": "fixture"}), (403, {"cf-mitigated": "challenge"}),
                                  (401, tagged), (404, tagged), (200, tagged), (429, tagged), (503, tagged)]:
                request.return_value = (code, headers, b"")
                self.assertFalse(check.probe("/", self.sha, self.root, runner=True))

    def test_runner_requires_the_same_public_commit(self):
        with patch.object(check, 'request') as request, patch('sys.stderr'):
            for extra in ([], ["--verified-commit", "b" * 40]):
                with patch('sys.argv', ["verify_public.py", self.sha, "--runner", *extra]):
                    with self.assertRaises(SystemExit):
                        check.main()
            request.assert_not_called()

    def test_legacy_rollback_requires_all_feedback_files_absent(self):
        self.assertEqual(check.feedback_routes(self.root, True), {})
        self.assertEqual(len(check.feedback_routes(self.root, False)), 3)
        (self.root/'games/feedback.js').write_bytes(b'a')
        self.assertEqual(len(check.feedback_routes(self.root, True)), 3)

    def test_feedback_public_contract_never_submits(self):
        self.enterContext(patch.dict(check.ROUTES, check.FEEDBACK_ROUTES))
        (self.root/'games/feedback').mkdir(exist_ok=True)
        route = '/games/feedback/'
        page = (b'<title>Feedback</title><script src="/games/feedback.js"></script><main>'
                b'<form id="feedback" method="post" action="/api/games/feedback">'
                b'<input id="publish" name="publish" type="checkbox" required>'
                b'<textarea id="message"></textarea><button id="send">Post</button></form></main>')
        (self.root/check.ROUTES[route]).write_bytes(page)
        self.verify(route, page)
        for bad in [page.replace(b'required', b'checked required'), page.replace(b'required', b''),
                    page.replace(b'/api/games/feedback', b'/other'), page.replace(b'post', b'get')]:
            with self.assertRaises(ValueError):
                self.verify(route, bad)

    def test_windows_checkout_does_not_mask_a_changed_public_response(self):
        (self.root/'assets/site.css').write_bytes(b'a\r\nb')
        with patch('sys.platform', 'win32'):
            self.verify('/assets/site.css', b'a\nb', 'text/css')
            with self.assertRaises(ValueError):
                self.verify('/assets/site.css', b'a\r\nb', 'text/css')

    def test_failed_request_cannot_pass(self):
        with patch.object(check, 'request', side_effect=TimeoutError()), patch.object(check.time, 'sleep'):
            with patch('builtins.print'):
                self.assertFalse(check.probe('/login/', self.sha, self.root))


if __name__ == '__main__':
    unittest.main()
