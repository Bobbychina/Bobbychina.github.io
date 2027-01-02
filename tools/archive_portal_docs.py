"""One-off retirement of two reviewed files. Excluded from normal deployment."""
import argparse
import json
import os
import re
import stat

import portal_release as release
from portal_release import (ACTIVE, REPOSITORY_DOCS, TRANSITION, VERSION, checked_path,
                            digest, json_bytes, present, require_private_docs)


def checked_file(path, expected):
    info = path.lstat()
    if (not stat.S_ISREG(info.st_mode) or info.st_nlink != 1 or info.st_size > 1024 * 1024
            or digest(path.read_bytes()) != expected):
        raise ValueError(f'Unreviewed document: {path.name}')
    return info


def finish_move(root, folder, name, expected, original=None):
    """Recover only this commit's pending rename, including an interrupted compensation."""
    src, dst = root / name, folder / name
    incoming = folder / (name + '.moving')
    placeholder = folder / (name + '.marker')
    if not present(placeholder):
        if present(incoming):
            raise ValueError(f'Incomplete archive marker: {name}')
        return
    marker = placeholder.lstat()
    if not stat.S_ISREG(marker.st_mode) or marker.st_size:
        raise ValueError(f'Invalid archive marker: {name}')
    if present(incoming) and present(dst):
        raise ValueError(f'Conflicting archive destination: {name}')
    if present(incoming):
        if os.path.samestat(marker, incoming.lstat()):
            incoming.unlink()  # Interrupted before replace.
        else:
            try:
                moved = checked_file(incoming, expected)
                if original and not os.path.samestat(original, moved):
                    raise ValueError(f'Document replaced: {name}')
            except ValueError:
                # Only an in-flight move can be undone. Never republish a
                # completed archive or overwrite a later independent edit.
                if os.name == 'nt':
                    # Windows replace also permits directories. Its rename
                    # never overwrites an existing path.
                    incoming.rename(src)
                else:
                    if not present(src) or not os.path.samestat(src.lstat(), incoming.lstat()):
                        os.link(incoming, src, follow_symlinks=False)
                    incoming.unlink()
                placeholder.unlink()
                raise
            if present(dst) or present(src):
                raise ValueError(f'Conflicting document during archive: {name}')
            incoming.rename(dst)
    placeholder.unlink()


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

    folder = state / ('retired-docs-' + commit + '-' + digest(json_bytes(hashes)))
    transaction = state / release.ARCHIVE_PENDING
    if present(transaction) and (not stat.S_ISREG(transaction.lstat().st_mode)
                                 or transaction.read_bytes() != folder.name.encode('ascii')):
        raise ValueError('Resume the original document archival with identical arguments')
    if present(folder):
        info = folder.lstat()
        if not stat.S_ISDIR(info.st_mode) or (os.name == 'posix' and
                (info.st_uid != os.geteuid() or info.st_mode & 0o077)):
            raise ValueError('Invalid private archive directory')

    # Each original must have exactly one verified location, even on a retry.
    pending = {}
    for name in REPOSITORY_DOCS:
        finish_move(root, folder, name, hashes[name])
        src, dst = root / name, folder / name
        if present(src) == present(dst):
            raise ValueError(f'Missing or conflicting archive source: {name}')
        if present(dst):
            checked_file(dst, hashes[name])
        else:
            pending[src] = checked_file(src, hashes[name])
            if pending[src].st_dev != state.stat().st_dev:
                raise ValueError(f'Document on separate filesystem: {name}')
    if not present(folder):
        folder.mkdir(mode=0o700)
    # A process lock alone is lost on exit. Pin this release and its approved
    # digests until even the last file has been verified in its final location.
    if not present(transaction):
        release.atomic(transaction, folder.name.encode('ascii'), 0o600)
    for path, original in pending.items():
        if present(folder / path.name) or not os.path.samestat(original, checked_file(path, hashes[path.name])):
            raise ValueError(f'Document replaced: {path.name}')
        # Linux will never rename a directory over a regular file. Two names
        # for the marker distinguish an interrupted replace from an empty edit.
        marker = folder / (path.name + '.marker')
        incoming = folder / (path.name + '.moving')
        marker.touch(mode=0o600, exist_ok=False)
        os.link(marker, incoming)
        path.replace(incoming)
        finish_move(root, folder, path.name, hashes[path.name], original)
    for name in REPOSITORY_DOCS:
        checked_file(folder / name, hashes[name])
    require_private_docs(root)
    transaction.unlink()
    print(f'Verified private archive: {folder.name}', flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('current_commit')
    parser.add_argument('--readme-sha256', required=True)
    parser.add_argument('--changelog-sha256', required=True)
    args = parser.parse_args()
    with release.portal_lock(release.STATE):
        archive_docs(release.PORTAL, release.STATE, args.current_commit, {
            'README.md': args.readme_sha256,
            'CHANGELOG.md': args.changelog_sha256,
        })


if __name__ == '__main__':
    main()
