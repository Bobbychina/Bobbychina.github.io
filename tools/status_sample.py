"""One anonymous public probe per minute. Publish only minute numbers and outcomes."""
import concurrent.futures
import json
import os
from pathlib import Path
import subprocess
import time

ROOT = 'https://bobbycn.cc'
OUTPUT = Path('/var/www/portal/status-data/day.json')


def request(path):
    # No cookies, redirects, environment proxy, or curl config. Bound the full response.
    result = subprocess.run(['curl', '-q', '--noproxy', '*', '--max-time', '8',
                             '--max-filesize', '2097152', '--fail', '--silent',
                             '--write-out', '%{http_code}', ROOT + path],
                            capture_output=True, timeout=10)
    if result.stdout[-3:] in (b'403', b'429') or result.returncode not in (0, 22):
        raise PermissionError('probe inconclusive')
    if result.returncode or result.stdout[-3:] != b'200':
        raise OSError('request failed')
    return result.stdout[:-3]


def tank():
    config = json.loads(request('/games/tank-arena/api/config'))
    board = json.loads(request('/games/tank-arena/api/leaderboard'))
    return (config['site'] is True and config['script'] is True and
            config['schedule']['matchesPerEntry'] == board['matchesPerEntry'] and
            isinstance(board['rows'], list) and
            not any(board.get(k) for k in ('failed', 'archived', 'unavailable')))


def blog():
    health = json.loads(request('/api/blog/health'))
    return (health['service'] == 'bobbycn-blog' and health['status'] == 'ok'
            and isinstance(json.loads(request('/posts/latest.json')), list))


PROBES = {
    'home': lambda: b'id="intro-title"' in request('/'),
    'blog': blog,
    'games': lambda: b'id="hall-title"' in request('/games/'),
    'tank': tank,
    'racing': lambda: request('/games/racing3d/relay/health').strip() == b'oval-relay-v1',
}


def sample(probe):
    try:
        return '+' if probe() else '-'
    except (PermissionError, subprocess.TimeoutExpired):
        return '?'
    except (OSError, KeyError, ValueError, TypeError):
        return '-'


def record(path, minute, results):
    keys = list(PROBES)
    history = {}
    if path.exists():
        previous = json.loads(path.read_bytes())
        if previous['keys'] != keys:
            raise ValueError('unexpected service order')
        for t, codes in previous['rows']:
            if type(t) != int or len(codes) != len(keys) or set(codes) - set('+-?'):
                raise ValueError('invalid history')
            if minute - 1440 < t <= minute:
                history[t] = codes
    history[minute] = results
    tmp = path.with_suffix('.tmp')
    tmp.write_text(json.dumps(dict(keys=keys, rows=sorted(history.items())),
                              separators=(',', ':')), encoding='ascii')
    os.replace(tmp, path)


if __name__ == '__main__':
    with concurrent.futures.ThreadPoolExecutor(max_workers=len(PROBES)) as pool:
        results = ''.join(pool.map(sample, PROBES.values()))
    record(OUTPUT, int(time.time() // 60), results)
