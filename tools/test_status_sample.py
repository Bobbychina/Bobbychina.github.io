import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

import status_sample as s


class Sampling(unittest.TestCase):
    def test_window_and_missing_minutes(self):
        with TemporaryDirectory() as directory:
            path = Path(directory)/'day.json'
            for t in (99,100,101,1539,1539):
                s.record(path,t,'+++++')
            s.record(path,1540,'+?+-+')
            self.assertEqual(json.loads(path.read_bytes())['rows'],
                             [[101,'+++++'],[1539,'+++++'],[1540,'+?+-+']])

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
            with patch.object(s,'request',side_effect=[health,index]):
                self.assertEqual(s.sample(s.blog),code)


if __name__ == '__main__':
    unittest.main()
