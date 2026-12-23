import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

import status_sample as s


class Sampling(unittest.TestCase):
    def test_installed_pair(self):
        import runpy
        from shutil import copyfile
        with TemporaryDirectory() as directory:
            script = Path(directory)/'status_sample.py'
            copyfile(s.__file__, script)
            with self.assertRaises(FileNotFoundError):
                runpy.run_path(str(script))
            copyfile(s.CATALOG, script.with_name('services.json'))
            self.assertEqual(runpy.run_path(str(script))['SERVICES'], s.SERVICES)

    def test_window_and_missing_minutes(self):
        with TemporaryDirectory() as directory:
            path = Path(directory)/'day.json'
            for t in (99,100,101,1539,1539):
                s.record(path,t,'+++++')
            s.record(path,1540,'+?+-+')
            self.assertEqual(json.loads(path.read_bytes())['rows'],
                             [[101,'+++++'],[1539,'+++++'],[1540,'+?+-+']])

    def test_reorder_and_missing_service(self):
        with TemporaryDirectory() as directory:
            path=Path(directory)/'day.json'
            path.write_text(json.dumps({'keys':['tank','home','old'],'rows':[[100,'+-+']]}))
            s.record(path,101,'+++++')
            self.assertEqual(json.loads(path.read_bytes())['rows'][0],[100,'-??+?'])

    def test_blocked(self):
        with patch.object(s,'request',side_effect=PermissionError):
            self.assertEqual(s.sample(s.blog),'?')

    def test_transport(self):
        for rc, body, expected in [(28,b'000','?'),(22,b'403','?'),(22,b'503','-'),
                                   (0,b'challenge200','-'),(0,b'id="intro-title"200','+')]:
            with patch.object(s.subprocess,'run') as run:
                run.return_value.returncode=rc
                run.return_value.stdout=body
                self.assertEqual(s.sample(s.PROBES['home']),expected)

    def test_outer_timeout(self):
        with patch.object(s.subprocess,'run',side_effect=s.subprocess.TimeoutExpired('curl',10)):
            self.assertEqual(s.sample(s.blog),'?')

    def test_tank(self):
        with patch.object(s,'request',side_effect=[
            b'{"site":true,"script":true,"schedule":{"matchesPerEntry":8}}',
            b'{"matchesPerEntry":10,"rows":[]}']):
            self.assertEqual(s.sample(s.tank),'-')

    def test_blog(self):
        health=b'{"service":"bobbycn-blog","status":"ok","writingProtocol":3}'
        for index, code in [(b'[]','+'),(b'<html>','-'),(b'{}','-')]:
            with patch.object(s,'request',side_effect=[health,index,
                    b'<link rel="canonical" href="https://bobbycn.cc/posts/"><main class="journal-index"><span>0</span><ul class="journal-entries"></ul></main></html>']):
                self.assertEqual(s.sample(s.blog),code)


    def test_missing_list_body(self):
        for body in [b'', b'<main></main>', b'<main class="journal-index"><span>1</span></main>']:
            page = b'<link rel="canonical" href="https://bobbycn.cc/posts/">' + body + b'</html>'
            with patch.object(s, 'request', side_effect=[b'{"service":"bobbycn-blog","status":"ok"}',b'[]',page]):
                self.assertEqual(s.sample(s.blog), '-')

    def test_article_chain(self):
        health = b'{"service":"bobbycn-blog","status":"ok"}'
        index = b'[{"slug":"demo"}]'
        article = b'<link rel="canonical" href="https://bobbycn.cc/posts/demo/"><body data-slug="demo"><article data-i18n-ignore></article></body></html>'
        for page, expected in [(article, '+'), (article[:-10], '-'), (b'home', '-'),
                               (OSError(), '-'), (PermissionError(), '?')]:
            with patch.object(s,'request',side_effect=[health,index,page]) as probe:
                self.assertEqual(s.sample(s.blog), expected)
                probe.assert_called_with('/posts/demo/')
        with patch.object(s,'request',side_effect=[health,b'[{"slug":"../admin"}]']) as probe:
            self.assertEqual(s.sample(s.blog), '-')
            self.assertEqual(probe.call_count,2)


if __name__ == '__main__':
    unittest.main()
