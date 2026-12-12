"""Test the public response contract without contacting the live website."""
from pathlib import Path
import json
import tempfile
import unittest
from unittest.mock import patch

import verify_public as check


class PublicTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.sha = 'a' * 40
        self.html = b'<title>Lobby</title><script src="/assets/site.js?v=a"></script>'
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

    def test_wrong_release_is_rejected_even_on_200(self):
        for body in (b'{"commit":"stale"}', b'{}', b'not-json'):
            with self.assertRaises(ValueError):
                self.verify('/portal-version.json', body, 'application/json')
        with self.assertRaises(ValueError):
            self.verify('/assets/site.css', b'body {}', 'text/css')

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

    def test_failed_request_cannot_pass(self):
        with patch.object(check, 'request', side_effect=TimeoutError()), patch.object(check.time, 'sleep'):
            with patch('builtins.print'):
                self.assertFalse(check.probe('/login/', self.sha, self.root))


if __name__ == '__main__':
    unittest.main()
