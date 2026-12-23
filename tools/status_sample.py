"""One anonymous public probe per minute. Publish only minute numbers and outcomes."""
import concurrent.futures
import json
import os
import re
from pathlib import Path
import subprocess
import time

ROOT = 'https://bobbycn.cc'
OUTPUT = Path('/var/www/portal/status-data/day.json')


CATALOG = Path(__file__).resolve().with_name('services.json')
if not CATALOG.exists() and Path(__file__).parent.name == 'tools':
    CATALOG = Path(__file__).resolve().parents[1]/'status/services.json'
SERVICES = json.loads(CATALOG.read_bytes())


def request(path):
    if not path.startswith('/') or path.startswith('//'):
        raise ValueError('not a local service path')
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
    config = json.loads(request(SERVICES['tank']['paths'][0]))
    board = json.loads(request(SERVICES['tank']['paths'][1]))
    return (config['site'] is True and config['script'] is True and
            config['schedule']['matchesPerEntry'] == board['matchesPerEntry'] and
            isinstance(board['rows'], list) and
            not any(board.get(k) for k in ('failed', 'archived', 'unavailable')))


def blog():
    health = json.loads(request(SERVICES['blog']['paths'][0]))
    if health['service'] != 'bobbycn-blog' or health['status'] != 'ok':
        return False
    index = json.loads(request(SERVICES['blog']['paths'][1]))
    if not isinstance(index, list):
        return False
    # Zero published posts is valid after withdrawing the last article.
    path = '/posts/'
    if index:
        slug = index[0]['slug']
        if not isinstance(slug, str) or not re.fullmatch(r'[a-zA-Z0-9][a-zA-Z0-9-]{0,119}', slug):
            return False
        path += slug + '/'
    page = request(path)
    canonical = f'<link rel="canonical" href="{ROOT}{path}">'.encode()
    if canonical not in page or b'</html>' not in page:
        return False
    if index:
        return b'<article ' in page and b'</article>' in page and f'data-slug="{slug}"'.encode() in page
    main = re.search(rb'<main class="journal-index">(.*?)</main>', page, re.S)
    return bool(main and b'<span>0</span>' in main[1]
                and re.search(rb'<ul class="journal-entries">\s*</ul>', main[1])
                and b'class="journal-entry"' not in main[1])


CHECKS = {
    'home': lambda: b'id="intro-title"' in request(SERVICES['home']['paths'][0]),
    'blog': blog,
    'games': lambda: b'id="hall-title"' in request(SERVICES['games']['paths'][0]),
    'tank': tank,
    'racing': lambda: request(SERVICES['racing']['paths'][0]).strip() == b'oval-relay-v1',
}


PROBES = {key: CHECKS[key] for key in SERVICES}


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
        old = previous['keys']
        if not old or not all(isinstance(k,str) for k in old) or len(set(old)) != len(old):
            raise ValueError('invalid service identifiers')
        for t, codes in previous['rows']:
            if type(t) != int or not isinstance(codes,str) or len(codes) != len(old) or set(codes) - set('+-?'):
                raise ValueError('invalid history')
            if minute - 1440 < t <= minute:
                by_id = dict(zip(old,codes))
                history[t] = ''.join(by_id.get(k,'?') for k in keys)
    if len(results)!=len(keys) or set(results)-set('+-?'):
        raise ValueError('invalid results')
    history[minute] = results
    tmp = path.with_suffix('.tmp')
    tmp.write_text(json.dumps(dict(keys=keys, rows=sorted(history.items())),
                              separators=(',', ':')), encoding='ascii')
    os.replace(tmp, path)


if __name__ == '__main__':
    with concurrent.futures.ThreadPoolExecutor(max_workers=len(PROBES)) as pool:
        results = ''.join(pool.map(sample, PROBES.values()))
    record(OUTPUT, int(time.time() // 60), results)
