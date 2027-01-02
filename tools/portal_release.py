"""Build, verify and roll back the static files owned by the portal.

A snapshot is captured from the live paths we are about to touch. Each bundle
carries its own file hashes. Independent mounts never enter the bundle.
"""
import argparse
import hashlib
import io
import json
import os
from pathlib import Path, PurePosixPath
import re
import stat
import subprocess
import tarfile
import tempfile
from datetime import datetime, timezone


STATE = Path('/opt/stockgame/snapshots')
PORTAL = Path('/var/www/portal')
META = '.portal-package.json'
VERSION = 'portal-version.json'
TRANSITION = 'portal-transition.json'
ACTIVE = 'portal-active.json'
REPOSITORY_DOCS = ('README.md', 'CHANGELOG.md')
PUBLIC_DIRS = set((
    '.well-known account assets chat games hosted i18n login mail og p2p register '
    'reset-password resources secret sponsor status verify-email'
).split())
PUBLIC_FILES = set((
    'index.html index.next.html portal.index.html apple-touch-icon.png beta-notice.js '
    'easter-egg.js favicon.ico favicon.svg icon-192.png icon-32.png icon-512.png '
    'mac-block.js robots.txt auth.md LICENSE'
).split()) | {VERSION}
REQUIRED = {'index.html', 'games/index.html', 'assets/site.js', 'assets/site.css'}
RELEASE_REQUIRED = REQUIRED | {
    'assets/cookie-session.js', 'games/feedback/index.html', 'games/feedback.js', 'assets/game-feedback.css',
    'hosted/index.html', 'hosted/projects.json','login/index.html','account/index.html',
    'games/hall-account.js', 'games/account.js', 'games/site-auth.js', 'games/auth-config.js',
    'games/site-saves.js', 'games/showroom.js', 'i18n/i18n.js', 'i18n/zh-CN.js', 'i18n/zh-TW.js', 'i18n/en.js','i18n/errors.js',
}


def public(name):
    if name in REPOSITORY_DOCS:
        return False
    parts = PurePosixPath(name).parts
    if not parts or '/'.join(parts) != name or '\\' in name or ':' in name or '..' in parts:
        return False
    if any(part.startswith('.') and part != '.well-known' for part in parts):
        return False
    if any(part in {'node_modules', 'tools', 'test', 'tests', '__pycache__'} for part in parts):
        return False
    if 'review' in parts and not name.startswith('games/blacktop-21/review/'):
        return False  # The motion gallery and film are linked public features.
    if re.search(r'(partner-kit|id_ed25519|relay-token|prod\.env|\.(pem|key|sqlite|db|zip|tar|tgz|log|bak)$)', name, re.I):
        return False
    return name in PUBLIC_FILES or (parts[0] in PUBLIC_DIRS and len(parts) > 1)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def json_bytes(obj):
    return (json.dumps(obj, sort_keys=True, ensure_ascii=False) + '\n').encode()


def add(archive, name, data):
    entry = tarfile.TarInfo(name)
    entry.size = len(data)
    entry.mode = 0o644
    archive.addfile(entry, io.BytesIO(data))


def bundle(filename, data, version):
    hashes = {name: digest(content) for name, content in data.items()}
    with tarfile.open(filename, 'x:gz') as output:
        for name in sorted(data):
            if not public(name):
                raise ValueError(f'Not a portal file: {name}')
            add(output, name, data[name])
        add(output, META, json_bytes({'version': version, 'files': hashes}))
    return hashes


def check_versions(data):
    # Only shared site dependencies. Games and hosted projects own their bundles.
    refs = re.compile(rb"""(?:src|href)=["']/((?:assets/[\w.-]+\.(?:js|css)|i18n/i18n\.js|games/[\w.-]+\.js|(?:mac-block|easter-egg)\.js))([^"']*)["']""", re.I)
    for name, body in data.items():
        if not name.endswith('.html') or name.startswith('hosted/') and name!='hosted/index.html':
            continue
        for raw, query in refs.findall(body):
            asset=raw.decode('ascii')
            if asset not in data or query != b'?v='+digest(data[asset].replace(b'\r\n',b'\n'))[:12].encode():
                raise ValueError(f'Stale or missing asset: {name} -> {asset}')


def check_hosted(data):
    projects = json.loads(data['hosted/projects.json'])
    if not isinstance(projects, list) or not projects:
        raise ValueError('empty hosted projects')
    destinations = set()
    for item in projects:
        slug = item['slug']
        if not re.fullmatch('[a-z0-9]+(?:-[a-z0-9]+)*', slug) or slug in destinations:
            raise ValueError('invalid hosted project')
        destinations.add(slug)
    tracked = {k.split('/')[1] for k in data if re.fullmatch('hosted/[^/]+/index.html', k)}
    if tracked != destinations:
        raise ValueError('hosted directory and package disagree')


BLOG_FILES = ('assets/site.css','assets/atelier.css','assets/tidal.css','assets/tidal-journal.css',
              'i18n/i18n.js','assets/site.js','assets/blog.js')


def blog_assets(data):
    versions = {name: digest(data[name].replace(b'\r\n', b'\n'))[:12] for name in BLOG_FILES}
    return json_bytes({'schema': 1, 'files': versions})


def tracked_bytes(path, blob):
    """Use the committed bytes even with a CRLF checkout. Reject other edits."""
    data = path.read_bytes()
    def matches(content):
        header = f'blob {len(content)}\0'.encode()
        return hashlib.sha1(header + content, usedforsecurity=False).hexdigest() == blob
    if matches(data):
        return data
    if b'\r\n' in data:
        normalized = data.replace(b'\r\n', b'\n')
        if matches(normalized):
            return normalized
    raise ValueError(f'Content differs from approved commit: {path.name}')


def pack(root, filename, version):
    if not re.fullmatch('[0-9a-f]{40}', version):
        raise ValueError('A full commit SHA is required')
    if subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=root).decode().strip() != version:
        raise ValueError('Commit is not checked out')
    files = subprocess.check_output(['git', 'ls-tree', '-rz', version], cwd=root)
    data = {}
    for row in files.decode().split('\0'):
        if not row:
            continue
        meta, name = row.split('\t', 1)
        mode, kind, blob = meta.split()
        # Only the independent service owns this route. Keep legacy bundles readable for rollback.
        if not public(name) or name.startswith('games/tank-arena/'):
            continue
        if kind != 'blob' or mode not in ('100644', '100755'):
            raise ValueError(f'Not a regular tracked file: {name}')
        data[name] = tracked_bytes(checked_path(root, name), blob)
    missing = (RELEASE_REQUIRED | {'status/index.html','status/status.js','status/services.json'}) - data.keys()
    if missing:
        raise ValueError('Missing tracked site files: ' + ', '.join(sorted(missing)))
    check_hosted(data)
    check_versions(data)
    dependencies = {
        'assets/submitted-text.js': ('assets/comment-form.js','assets/chat.js'),
        'assets/comment-form.js': ('assets/blog.js',),
        'assets/reader.css': ('assets/blog.js',),
        'assets/article-viewer.js': ('assets/blog.js',),
        'p2p/pending-files.js': ('p2p/app.js',),
        'assets/verification.js': ('assets/comment-form.js', 'login/index.html', 'register/index.html'),
        'assets/auth-return.js': ('login/index.html', 'register/index.html', 'verify-email/index.html', 'reset-password/index.html'),
    }
    for path, callers in dependencies.items():
        source = data.get(path)
        if not source:
            raise ValueError('Missing shared module ' + path)
        revision = digest(source.replace(b'\r\n', b'\n'))[:12]
        ref = f"/{path}?v={revision}".encode()
        for caller in callers:
            if ref not in data.get(caller, b''):
                raise ValueError(f'Stale reference to {path} in {caller}')
    data['assets/blog-assets.json'] = blog_assets(data)
    data[VERSION] = json_bytes({'commit': version})
    bundle(filename, data, version)
    print(f'Packed {len(data)} static files, {sum(map(len, data.values()))} bytes, commit {version}')


def read_bundle(filename, legacy=False):
    data, manifest = {}, None
    with tarfile.open(filename, 'r:gz') as archive:
        for member in archive:
            name = member.name.removeprefix('./')
            if member.isdir():
                continue
            if not member.isfile():
                raise ValueError(f'Unexpected archive entry: {name}')
            if name == META and manifest is None:
                manifest = json.load(archive.extractfile(member))
                continue
            if not public(name):
                if legacy and '..' not in PurePosixPath(name).parts and not name.startswith('/'):
                    continue
                raise ValueError(f'Unexpected path: {name}')
            if name in data:
                raise ValueError(f'Duplicate file: {name}')
            data[name] = archive.extractfile(member).read()
    if manifest is None and legacy and REQUIRED <= data.keys():
        data[VERSION] = json_bytes({'commit': 'legacy'})
        return data, 'legacy'
    if not manifest or manifest.get('files') != {key: digest(val) for key, val in data.items()}:
        raise ValueError('Missing manifest or file digest mismatch')
    return data, manifest['version']


def checked_path(root, name):
    if not public(name):
        raise ValueError(f'Unmanaged path: {name}')
    path = root
    for part in name.split('/'):
        path = path / part
        if path.is_symlink():
            raise ValueError(f'Refusing symlink: {name}')
    if path.exists() and not path.is_file():
        raise ValueError(f'Expected regular file: {name}')
    return path


def atomic(path, data, mode=0o644):
    path.parent.mkdir(exist_ok=True, parents=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as temp:
        try:
            temp.write(data)
        except OSError:
            temp.close()
            Path(temp.name).unlink(missing_ok=True)
            raise
    try:
        os.chmod(temp.name, mode)
        os.replace(temp.name, path)
    finally:
        Path(temp.name).unlink(missing_ok=True)


def install(root, data, retired):
    # Load new assets before HTML. Only remove previously managed, unmodified
    # files already captured in the snapshot. Never remove entire directories.
    for name in sorted(data, key=lambda n: (n.endswith('.html'), n)):
        if name != VERSION:
            atomic(checked_path(root, name), data[name])
    for name in sorted(retired):
        if name != VERSION:
            checked_path(root, name).unlink(missing_ok=True)
    if VERSION in data:
        atomic(checked_path(root, VERSION), data[VERSION])
    elif VERSION in retired:
        checked_path(root, VERSION).unlink(missing_ok=True)


def verify(root, hashes, absent):
    for name, sha in hashes.items():
        if digest(checked_path(root, name).read_bytes()) != sha:
            raise ValueError(f'Installed file does not match: {name}')
    for name in absent:
        if checked_path(root, name).exists():
            raise ValueError(f'Unexpected remaining file: {name}')


def present(path):
    # Treat dangling links as present and propagate permission errors.
    try:
        path.lstat()
    except FileNotFoundError:
        return False
    return True


def require_private_docs(root):
    for name in REPOSITORY_DOCS:
        if present(root / name):
            raise ValueError(f'Repository document in public root: {name}')


def archive_docs(root, state, commit, hashes):
    """Explicit migration under portal.lock. Never run as part of a deploy or rollback."""
    if present(state / TRANSITION) or not re.fullmatch('[0-9a-f]{40}', commit):
        raise ValueError('Unstable release or invalid commit')
    active = json.loads((state / ACTIVE).read_bytes())
    marker = checked_path(root, VERSION).read_bytes()
    if (active['version'] != commit or json.loads(marker) != {'commit': commit}
            or active['files'].get(VERSION) != digest(marker)
            or set(REPOSITORY_DOCS).intersection(active['files'])):
        raise ValueError('Unexpected release or document ownership')
    if state.resolve().is_relative_to(root.resolve()) or state.stat().st_dev != root.stat().st_dev:
        raise ValueError('Private snapshot directory required on the same filesystem')
    if set(hashes) != set(REPOSITORY_DOCS) or not all(re.fullmatch('[0-9a-f]{64}', h) for h in hashes.values()):
        raise ValueError('Expected both reviewed document hashes')

    folder = state / ('retired-docs-' + commit)
    if present(folder):
        info = folder.lstat()
        if not stat.S_ISDIR(info.st_mode) or (os.name == 'posix' and
                (info.st_uid != os.geteuid() or info.st_mode & 0o077)):
            raise ValueError('Invalid private archive directory')

    def checked_file(path):
        info = path.lstat()
        if (not stat.S_ISREG(info.st_mode) or info.st_nlink != 1 or info.st_size > 1024 * 1024
                or info.st_dev != state.stat().st_dev or digest(path.read_bytes()) != hashes[path.name]):
            raise ValueError(f'Unreviewed document: {path.name}')
        return info

    # Each original must have exactly one verified location, even on a retry.
    pending = {}
    for name in REPOSITORY_DOCS:
        src, dst = root / name, folder / name
        if present(src) == present(dst):
            raise ValueError(f'Missing or conflicting archive source: {name}')
        if present(dst):
            checked_file(dst)
        else:
            pending[src] = checked_file(src)
    if not present(folder):
        folder.mkdir(mode=0o700)
    for path, original in pending.items():
        archived = folder / path.name
        if present(archived) or not os.path.samestat(original, checked_file(path)):
            raise ValueError(f'Document replaced: {path.name}')
        path.rename(archived)
        try:
            if not os.path.samestat(original, checked_file(archived)):
                raise ValueError(f'Document changed during archival: {path.name}')
        except (OSError, ValueError):
            # A non-participating writer may replace the source just before rename.
            # Return that file exclusively, never overwrite a newer public copy.
            os.link(archived, path, follow_symlinks=False)
            archived.unlink()
            raise
    for name in REPOSITORY_DOCS:
        checked_file(folder / name)
    require_private_docs(root)
    print(f'Verified private archive: {folder.name}', flush=True)


def recover(root, state):
    # The active manifest is the commit point. A process exit on either side
    # of that rename must be distinguishable even for a redeploy of the same SHA.
    journal = state / TRANSITION
    if not journal.exists():
        return False
    record = json.loads(journal.read_bytes())
    stamp = record['stamp']
    if not re.fullmatch(r'\d{8}-\d{6}-\d{6}', stamp):
        raise ValueError('Invalid transition identifier')
    active = state / ACTIVE
    current = active.read_bytes() if active.exists() else None
    backup = state / f'portal-{stamp}.restore.gz'
    if current and json.loads(current).get('transaction') == stamp:
        # Installation already verified. Only snapshot promotion/cleanup remains.
        if record['before']:
            suffix = 'tar.gz' if REQUIRED <= record['before'].keys() else 'partial.gz'
            final = state / f'portal-{stamp}.{suffix}'
            if backup.exists():
                backup.rename(final)
            if not final.is_file():
                raise ValueError('Previous portal snapshot missing')
            print(f'Previous portal backed up: {final.name}')
        journal.unlink()
        if not record['before']:
            backup.unlink(missing_ok=True)
        return True

    if (digest(current) if current is not None else None) != record['active']:
        raise ValueError('Active portal version changed during recovery')
    old, _ = read_bundle(backup)
    before = record['before']
    after = record['after']
    if before != {name: digest(data) for name, data in old.items()}:
        raise ValueError('Wrong recovery snapshot')

    # Inspect every path before restoring any. A file edited outside this
    # transaction must survive, even if its path belongs to a new release.
    replace, remove = {}, set()
    for name in sorted(before.keys() | after.keys()):
        path = checked_path(root, name)
        actual = digest(path.read_bytes()) if path.is_file() else None
        if actual == before.get(name):
            continue
        if actual != after.get(name):
            raise ValueError(f'Independent change during recovery: {name}')
        if name in old:
            replace[name] = old[name]
        else:
            remove.add(name)
    install(root, replace, remove)
    verify(root, before, after.keys() - before.keys())
    journal.unlink()
    backup.unlink(missing_ok=True)
    print(f'Restored pre-install files for interrupted transition {stamp}')
    return True


def apply(root, state, filename, expected=None, run=None):
    recover(root, state)
    if expected is not None:
        require_private_docs(root)
    data, version = read_bundle(filename, legacy=expected is None)
    if not REQUIRED <= data.keys():
        raise ValueError('Incomplete portal. Cannot deploy or roll back to an empty or partial snapshot')
    if expected is not None:
        if not RELEASE_REQUIRED <= data.keys() or version != expected or VERSION not in data or json.loads(data[VERSION]) != {'commit': expected}:
            raise ValueError('Incorrect release version or incomplete package')
        check_hosted(data)
    active = state / ACTIVE
    previous_data = active.read_bytes() if active.exists() else None
    previous = json.loads(previous_data) if previous_data is not None else {'version': 'initial', 'files': {}}
    tracked = previous['files']
    old = {}
    for name in sorted(data.keys() | tracked.keys()):
        path = checked_path(root, name)
        if path.is_file():
            old[name] = path.read_bytes()
    obsolete = tracked.keys() - data.keys()
    retire = {n for n in obsolete if n in old and digest(old[n]) == tracked[n]}
    for name in obsolete - retire:
        if name in old:
            print(f'Retaining independently changed file: {name}')
            del old[name]
    stamp = datetime.now(timezone.utc).strftime('%Y%m%d-%H%M%S-%f')
    backup = state / f'portal-{stamp}.restore.gz'
    before = bundle(backup, old, previous['version'])
    if read_bundle(backup)[0] != old:
        raise ValueError('Snapshot did not verify')
    hashes = {name: digest(content) for name, content in data.items()}
    record = {'stamp': stamp, 'before': before, 'after': hashes,
              'active': digest(previous_data) if previous_data is not None else None}
    atomic(state / TRANSITION, json_bytes(record), 0o600)
    try:
        # Keep bind-mounted inodes when a workflow-only release changes the version.
        changed = {name: value for name, value in data.items() if value != old.get(name)}
        install(root, changed, retire)
        verify(root, hashes, retire)
        if expected is not None:
            require_private_docs(root)
        atomic(active, json_bytes({'version': version, 'files': hashes, 'transaction': stamp, 'run': run}), 0o600)
    finally:
        recover(root, state)
    print(f'VERIFIED commit={version} files={len(data)} updated={len(changed)} retired={len(retire)}')


def checked_release(root, state, commit, run):
    """Check the exact deployment and rollback package while holding portal.lock."""
    recover(root, state)
    active = json.loads((state / ACTIVE).read_bytes())
    if not run or active.get('run') != run or active['version'] != commit:
        raise ValueError('Release superseded or not installed')
    stamp = active['transaction']
    if not re.fullmatch(r'\d{8}-\d{6}-\d{6}', stamp):
        raise ValueError('Invalid transaction')
    snapshot = state / f'portal-{stamp}.tar.gz'
    old, previous = read_bundle(snapshot)
    if (not re.fullmatch('[a-f0-9]{40}', previous) or VERSION not in old
            or json.loads(old[VERSION]) != {'commit': previous}):
        raise ValueError('No verified predecessor')
    verify(root, active['files'], old.keys() - active['files'].keys())
    return active, snapshot, previous


def record_checks(root, state, commit, run):
    """Record passed public checks, not an assertion that this run is still live."""
    if not re.fullmatch(r'[0-9a-f]{40}', commit) or not re.fullmatch(r'[0-9]+-[0-9]+', run):
        raise ValueError('Invalid release identity')
    active, snapshot, previous = checked_release(root, state, commit, run)
    require_private_docs(root)
    files = active['files']
    if not RELEASE_REQUIRED <= files.keys() or files.get(VERSION) != digest(json_bytes({'commit': commit})):
        raise ValueError('Incomplete active release')
    record = {
        'schema': 1, 'commit': commit, 'run': run, 'transaction': active['transaction'],
        'files': len(files), 'manifestSha256': digest(json_bytes(files)),
        'previous': previous, 'rollbackSha256': digest(snapshot.read_bytes()),
    }
    # Only portal.lock writers touch this private directory. A repeated acknowledgement
    # must keep its original timestamp, even when an SSH response was lost.
    target = state / 'portal-checks' / (run + '.json')
    if target.exists():
        existing = json.loads(target.read_bytes())
        if not existing.pop('checkedAt', None) or existing != record:
            raise ValueError('Conflicting check receipt')
    else:
        atomic(target, json_bytes(dict(record, checkedAt=datetime.now(timezone.utc).isoformat())), 0o600)
    print(f"Checked {commit} ({run}), {len(files)} files, manifest {record['manifestSha256']}")


def rollback_failed(root, state, commit, run):
    """Never roll back a later run, even of the same SHA."""
    _, snapshot, previous = checked_release(root, state, commit, run)
    apply(root, state, snapshot)
    print('RESTORED=' + previous)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    tasks = parser.add_subparsers(dest='mode', required=True)
    tasks.add_parser('blog-assets')
    archive = tasks.add_parser('archive-docs', help='Move reviewed legacy documents out of the public root')
    archive.add_argument('current_commit')
    archive.add_argument('--readme-sha256', required=True)
    archive.add_argument('--changelog-sha256', required=True)
    for name in ('pack', 'deploy'):
        command = tasks.add_parser(name)
        command.add_argument('archive', type=Path)
        command.add_argument('commit')
        if name == 'deploy':
            command.add_argument('--run')
    for name in ('rollback-failed', 'record-checks'):
        command = tasks.add_parser(name)
        command.add_argument('commit')
        command.add_argument('run')
    tasks.add_parser('rollback').add_argument('target', nargs='?')
    tasks.add_parser('recover')
    args = parser.parse_args()
    if args.mode == 'blog-assets':
        print(blog_assets({name: Path(name).read_bytes() for name in BLOG_FILES}).decode())
        return
    if args.mode == 'pack':
        return pack(Path.cwd(), args.archive, args.commit)

    import fcntl  # only needed on the Linux host
    STATE.mkdir(parents=True, exist_ok=True)
    with (STATE / 'portal.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        if args.mode == 'archive-docs':
            return archive_docs(PORTAL, STATE, args.current_commit, {
                'README.md': args.readme_sha256, 'CHANGELOG.md': args.changelog_sha256,
            })
        if args.mode == 'recover':
            if not recover(PORTAL, STATE):
                print('No interrupted release')
            return
        if args.mode == 'deploy':
            return apply(PORTAL, STATE, args.archive, args.commit, args.run)
        if args.mode == 'record-checks':
            return record_checks(PORTAL, STATE, args.commit, args.run)
        if args.mode == 'rollback-failed':
            return rollback_failed(PORTAL, STATE, args.commit, args.run)
        if (STATE / TRANSITION).exists():
            if not args.target:
                print('Interrupted release. Run recovery before choosing a snapshot.')
            else:
                recover(PORTAL, STATE)
        stamps = sorted((p for p in STATE.glob('portal-*.tar.gz')
                         if re.fullmatch(r'portal-\d{8}-\d{4,6}(-\d{6})?\.tar\.gz', p.name)),
                        key=lambda p: p.stat().st_mtime_ns, reverse=True)
        if not args.target:
            for snapshot in stamps[:20]:
                print(snapshot.name[7:-7])
            return
        choices = [p for p in stamps if args.target in ('latest', p.name[7:-7])]
        if not choices:
            raise SystemExit('Requested snapshot was not found')
        apply(PORTAL, STATE, choices[0])


if __name__ == '__main__':
    main()
