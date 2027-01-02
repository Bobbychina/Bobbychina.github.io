"""Exercise a self-contained fake portal. No host service or network required."""
from pathlib import Path
import json
import os
import subprocess
import sys
import tarfile
import tempfile
import unittest
from unittest.mock import patch

import archive_portal_docs as archive_docs_tool
import portal_release as release


class PortalReleaseTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.base = Path(folder.name)
        self.root = self.base / 'portal'
        self.state = self.base / 'state'
        self.state.mkdir()
        self.root.mkdir()

    def package(self, letter, extra):
        commit = letter * 40
        files = {key: letter.encode() for key in release.RELEASE_REQUIRED}
        files.update(extra)
        files['hosted/projects.json'] = b'[{"slug":"example"}]'
        files['hosted/example/index.html'] = b'example'
        files[release.VERSION] = release.json_bytes({'commit': commit})
        archive = self.base / (letter + '.tar.gz')
        release.bundle(archive, files, commit)
        return archive, commit

    def test_public_failure_uses_only_its_own_transaction(self):
        a, first = self.package('a', {'assets/old.js': b'a'})
        b, second = self.package('b', {'assets/new.js': b'b'})
        release.apply(self.root, self.state, a, first, '1')
        release.apply(self.root, self.state, b, second, '2')
        with self.assertRaisesRegex(ValueError, 'superseded'):
            release.rollback_failed(self.root, self.state, second, 'wrong')
        release.rollback_failed(self.root, self.state, second, '2')
        self.assertEqual((self.root/'assets/old.js').read_bytes(), b'a')
        self.assertFalse((self.root/'assets/new.js').exists())
        with self.assertRaisesRegex(ValueError, 'superseded'):
            release.rollback_failed(self.root, self.state, second, '2')
        release.apply(self.root, self.state, b, second, '3')
        (self.root/'assets/new.js').write_bytes(b'independent')
        with self.assertRaisesRegex(ValueError, 'does not match'):
            release.rollback_failed(self.root, self.state, second, '3')

    def legacy_docs(self):
        self.deploy('a', {'auth.md': b'public', 'LICENSE': b'license'})
        for name in release.REPOSITORY_DOCS:
            (self.root/name).write_bytes(name.encode())
        return {name: release.digest(name.encode()) for name in release.REPOSITORY_DOCS}

    def test_untracked_documents_block_install_and_never_return_on_rollback(self):
        hashes = self.legacy_docs()
        (self.root/'other.md').write_bytes(b'other')
        active = (self.state/release.ACTIVE).read_bytes()
        package, version = self.package('b', {'auth.md': b'public', 'LICENSE': b'license'})
        with self.assertRaisesRegex(ValueError, 'Repository document'):
            release.apply(self.root, self.state, package, version, '21-1')
        self.assertEqual((self.state/release.ACTIVE).read_bytes(), active)
        self.assertFalse((self.state/release.TRANSITION).exists())
        archive_docs_tool.archive_docs(self.root, self.state, 'a'*40, hashes)
        archive_docs_tool.archive_docs(self.root, self.state, 'a'*40, hashes)
        folder, = self.state.glob('retired-docs-*')
        if os.name == 'posix':
            self.assertEqual(folder.stat().st_mode & 0o077, 0)
        self.assertEqual({p.name: release.digest(p.read_bytes()) for p in folder.iterdir()}, hashes)
        self.assertEqual((self.state/release.ACTIVE).read_bytes(), active)
        release.apply(self.root, self.state, package, version, '21-1')
        release.record_checks(self.root, self.state, version, '21-1')
        release.rollback_failed(self.root, self.state, version, '21-1')
        for name in hashes:
            self.assertFalse(release.public(name))
            self.assertFalse((self.root/name).exists())
        for name in ('auth.md', 'LICENSE'):
            self.assertTrue(release.public(name))
        for name, data in [('auth.md', b'public'), ('LICENSE', b'license'), ('other.md', b'other')]:
            self.assertEqual((self.root/name).read_bytes(), data)

    def test_archive_preflights_both_sources_and_release_before_moving_either(self):
        hashes = self.legacy_docs()
        def reject(commit='a'*40, approved=hashes):
            with self.assertRaises(ValueError):
                archive_docs_tool.archive_docs(self.root, self.state, commit, approved)
            self.assertFalse(list(self.state.glob('retired-docs-*')))
            self.assertTrue(all((self.root/name).exists() for name in hashes))
        reject('b'*40)
        reject(approved={'README.md': hashes['README.md']})
        reject(approved={**hashes, 'other.md': 'f'*64})
        (self.state/release.TRANSITION).write_bytes(b'{}')
        reject()
        (self.state/release.TRANSITION).unlink()
        second = self.root/'CHANGELOG.md'
        second.write_bytes(b'independent change')
        reject()
        self.assertEqual(second.read_bytes(), b'independent change')
        second.write_bytes(b'CHANGELOG.md')
        os.link(second, self.root/'shared')
        reject()
        (self.root/'shared').unlink()
        active = self.state/release.ACTIVE
        registered = json.loads(active.read_bytes())
        registered['files'].update(hashes)
        active.write_bytes(release.json_bytes(registered))
        reject()

    def test_interrupted_archive_is_resumable_without_overwriting_first_copy(self):
        hashes = self.legacy_docs()
        original = Path.replace
        def interrupted(src, dest):
            if src.name == 'CHANGELOG.md':
                raise OSError('unavailable')
            return original(src, dest)
        with patch.object(Path, 'replace', interrupted), self.assertRaises(OSError):
            archive_docs_tool.archive_docs(self.root, self.state, 'a'*40, hashes)
        self.assertFalse((self.root/'README.md').exists())
        self.assertTrue((self.root/'CHANGELOG.md').exists())
        archive_docs_tool.archive_docs(self.root, self.state, 'a'*40, hashes)
        copies = list(self.state.glob('retired-docs-*/*'))
        self.assertEqual(len(copies), 2)
        self.assertEqual({p.name: release.digest(p.read_bytes()) for p in copies}, hashes)
        release.require_private_docs(self.root)

    def test_retry_does_not_accept_lost_changed_or_conflicting_private_copies(self):
        hashes = self.legacy_docs()
        def archive():
            archive_docs_tool.archive_docs(self.root, self.state, 'a'*40, hashes)
        first = self.root/'README.md'
        first.unlink()
        with self.assertRaisesRegex(ValueError, 'Missing'):
            archive()
        first.write_bytes(b'README.md')
        archive()
        saved, = self.state.glob('retired-docs-*/README.md')
        first.write_bytes(b'independent')
        with self.assertRaisesRegex(ValueError, 'conflicting'):
            archive()
        self.assertEqual(first.read_bytes(), b'independent')
        first.unlink()
        saved.write_bytes(b'wrong')
        with self.assertRaisesRegex(ValueError, 'Unreviewed'):
            archive()
        saved.unlink()
        with self.assertRaisesRegex(ValueError, 'Missing'):
            archive()

    def test_interruption_on_last_document_blocks_deploy_rollback_and_receipt_until_resumed(self):
        hashes = self.legacy_docs()
        original = Path.replace
        def interrupt(src, dst):
            result = original(src, dst)
            if src.name == 'CHANGELOG.md':
                raise InterruptedError()
            return result
        with patch.object(Path, 'replace', interrupt), self.assertRaises(InterruptedError):
            archive_docs_tool.archive_docs(self.root, self.state, 'a'*40, hashes)
        release.require_private_docs(self.root)
        candidate, commit = self.package('b', {})
        with self.assertRaisesRegex(ValueError, 'interrupted document'):
            release.apply(self.root, self.state, candidate, commit)
        with self.assertRaisesRegex(ValueError, 'interrupted document'):
            release.apply(self.root, self.state, candidate)
        with self.assertRaisesRegex(ValueError, 'interrupted document'):
            release.record_checks(self.root, self.state, 'a'*40, '1-1')
        with self.assertRaisesRegex(ValueError, 'identical arguments'):
            archive_docs_tool.archive_docs(self.root, self.state, 'a'*40, {**hashes, 'README.md': 'b'*64})
        archive_docs_tool.archive_docs(self.root, self.state, 'a'*40, hashes)
        release.apply(self.root, self.state, candidate, commit)
        self.assertEqual((self.root/'index.html').read_bytes(), b'b')

    def test_independent_replacement_at_rename_is_not_archived(self):
        hashes = self.legacy_docs()
        original = Path.replace
        def replace(src, dest):
            replacement = self.root/'other'
            replacement.write_bytes(b'independent')
            original(replacement, src)
            return original(src, dest)
        with patch.object(Path, 'replace', replace), self.assertRaisesRegex(ValueError, 'Unreviewed'):
            archive_docs_tool.archive_docs(self.root, self.state, 'a'*40, hashes)
        self.assertEqual((self.root/'README.md').read_bytes(), b'independent')
        self.assertEqual((self.root/'CHANGELOG.md').read_bytes(), b'CHANGELOG.md')
        self.assertFalse(list(self.state.glob('retired-docs-*/*')))

    def test_directory_swap_never_moves_its_children(self):
        hashes = self.legacy_docs()
        original = Path.replace
        def as_directory(src, dest):
            src.rename(self.base/'prior')
            src.mkdir()
            (src/'keep').write_bytes(b'private project')
            return original(src, dest)
        # Linux rejects replacing a file with a directory. Windows can move
        # it and must undo that move before reporting the failed validation.
        refusal = ValueError if os.name == 'nt' else OSError
        with patch.object(Path, 'replace', as_directory), self.assertRaises(refusal):
            archive_docs_tool.archive_docs(self.root, self.state, 'a'*40, hashes)
        self.assertEqual((self.root/'README.md'/'keep').read_bytes(), b'private project')
        with self.assertRaisesRegex(ValueError, 'Unreviewed'):
            archive_docs_tool.archive_docs(self.root, self.state, 'a'*40, hashes)
        self.assertEqual((self.root/'README.md'/'keep').read_bytes(), b'private project')
        self.assertFalse(list(self.state.glob('retired-docs-*/*')))

    def test_interruption_after_swapping_an_independent_file_restores_it_on_retry(self):
        hashes = self.legacy_docs()
        original = Path.replace
        def interrupt(src, dest):
            src.write_bytes(b'')
            original(src, dest)
            raise InterruptedError()
        with patch.object(Path, 'replace', interrupt), self.assertRaises(InterruptedError):
            archive_docs_tool.archive_docs(self.root, self.state, 'a'*40, hashes)
        with self.assertRaisesRegex(ValueError, 'Unreviewed'):
            archive_docs_tool.archive_docs(self.root, self.state, 'a'*40, hashes)
        self.assertEqual((self.root/'README.md').read_bytes(), b'')
        self.assertFalse(list(self.state.glob('retired-docs-*/*')))

    @unittest.skipUnless(os.name == 'posix', 'Linux release host uses flock and POSIX permissions')
    def test_archive_command_shares_the_release_lock_and_refuses_links(self):
        import fcntl
        hashes = self.legacy_docs()
        args = ['archive_portal_docs.py', 'a'*40, '--readme-sha256',
                hashes['README.md'], '--changelog-sha256', hashes['CHANGELOG.md']]
        flock = fcntl.flock
        def nonblocking(file, flags):
            self.assertEqual(flags, fcntl.LOCK_EX)
            return flock(file, flags | fcntl.LOCK_NB)
        with patch.object(release, 'PORTAL', self.root), patch.object(release, 'STATE', self.state), \
             patch.object(sys, 'argv', args), patch.object(fcntl, 'flock', nonblocking):
            with (self.state/'portal.lock').open('a') as held:
                flock(held, fcntl.LOCK_EX)
                with self.assertRaises(BlockingIOError):
                    archive_docs_tool.main()
            doc = self.root/'README.md'
            doc.rename(self.base/'kept')
            doc.symlink_to(self.base/'kept')
            with self.assertRaisesRegex(ValueError, 'Unreviewed'):
                archive_docs_tool.main()
            doc.unlink()
            (self.base/'kept').rename(doc)
            archive_docs_tool.main()
            saved, = self.state.glob('retired-docs-*')
            self.assertEqual(saved.stat().st_mode & 0o077, 0)
            saved.chmod(0o755)
            with self.assertRaisesRegex(ValueError, 'private archive'):
                archive_docs_tool.main()

    def test_new_public_copy_is_never_overwritten_on_archive_conflict(self):
        hashes = self.legacy_docs()
        original = Path.replace
        def write_during_move(src, dest):
            src.write_bytes(b'first edit')
            original(src, dest)
            src.write_bytes(b'second edit')
            return dest
        with patch.object(Path, 'replace', write_during_move), self.assertRaises(FileExistsError):
            archive_docs_tool.archive_docs(self.root, self.state, 'a'*40, hashes)
        self.assertEqual((self.root/'README.md').read_bytes(), b'second edit')
        saved, = self.state.glob('retired-docs-*/README.md.moving')
        self.assertEqual(saved.read_bytes(), b'first edit')

    def test_document_created_during_install_aborts_commit_and_preserves_new_file(self):
        self.deploy('a', {})
        archive, sha = self.package('b', {})
        original = release.install
        def introduce(*args):
            original(*args)
            (self.root/'README.md').write_bytes(b'concurrent')
        with patch.object(release, 'install', introduce), self.assertRaisesRegex(ValueError, 'Repository document'):
            release.apply(self.root, self.state, archive, sha, '21-1')
        self.assertEqual((self.root/'index.html').read_bytes(), b'a')
        self.assertEqual((self.root/'README.md').read_bytes(), b'concurrent')
        self.assertFalse((self.state/release.TRANSITION).exists())

    def test_late_document_prevents_ack_without_blocking_scoped_rollback(self):
        self.deploy('a', {})
        archive, sha = self.package('b', {})
        release.apply(self.root, self.state, archive, sha, '20-1')
        unexpected = self.root/'CHANGELOG.md'
        unexpected.write_bytes(b'independent')
        with self.assertRaisesRegex(ValueError, 'Repository document'):
            release.record_checks(self.root, self.state, sha, '20-1')
        self.assertFalse((self.state/'portal-checks'/'20-1.json').exists())
        release.rollback_failed(self.root, self.state, sha, '20-1')
        self.assertEqual(unexpected.read_bytes(), b'independent')
        self.assertEqual((self.root/'index.html').read_bytes(), b'a')

    def test_receipt_is_bound_to_run_files_and_verified_rollback(self):
        self.deploy('a', {})
        archive, sha = self.package('b', {})
        release.apply(self.root, self.state, archive, sha, '20-1')
        def record(run='20-1'):
            release.record_checks(self.root, self.state, sha, run)
        for run in ('21-1', '../20-1'):
            with self.assertRaises(ValueError):
                record(run)
        folder = self.state/'portal-checks'
        self.assertFalse(folder.exists())
        record()
        proof = folder/'20-1.json'
        original = proof.read_bytes()
        data = json.loads(original)
        self.assertEqual(data['previous'], 'a'*40)
        self.assertEqual(data['commit'], sha)
        self.assertEqual(data['files'], len(json.loads((self.state/release.ACTIVE).read_bytes())['files']))
        record()
        self.assertEqual(proof.read_bytes(), original)
        proof.write_text('{}', encoding='utf-8')
        with self.assertRaisesRegex(ValueError, 'Conflicting'):
            record()
        self.assertEqual(proof.read_bytes(), b'{}')
        (self.root/'index.html').write_bytes(b'drift')
        with self.assertRaisesRegex(ValueError, 'does not match'):
            record()

    def test_bad_snapshot_cannot_produce_receipt(self):
        self.deploy('a', {})
        archive, sha = self.package('b', {})
        release.apply(self.root, self.state, archive, sha, '20-1')
        next(self.state.glob('portal-*.tar.gz')).unlink()
        with self.assertRaises(FileNotFoundError):
            release.record_checks(self.root, self.state, sha, '20-1')
        self.assertFalse((self.state/'portal-checks').exists())

    def test_pack_uses_git_bytes_or_fails(self):
        path = self.root/'index.html'
        for body in [b'abc\n', b'a\r\nb', b'image\x00\r\n']:
            blob = subprocess.check_output(['git','hash-object','--stdin'], input=body).decode().strip()
            path.write_bytes(body)
            self.assertEqual(release.tracked_bytes(path, blob), body)
            if body == b'abc\n':
                path.write_bytes(b'abc\r\n')
                self.assertEqual(release.tracked_bytes(path, blob), body)
            path.write_bytes(body+b'edited')
            with self.assertRaises(ValueError):
                release.tracked_bytes(path, blob)

    def test_new_entry_cannot_ship_stale_shared_assets(self):
        data={'assets/test.js': b'abc\r\n', 'new.html': b'<script src="/assets/test.js?v=edeaaff3f177"></script>'}
        release.check_versions(data)
        data['assets/test.js']=b'changed'
        with self.assertRaisesRegex(ValueError,'new.html'):
            release.check_versions(data)

    def test_hosted_projects(self):
        data = {'hosted/projects.json':b'[{"slug":"one"},{"slug":"two"}]',
                'hosted/one/index.html':b'x','hosted/two/index.html':b'y'}
        release.check_hosted(data)
        for invalid in [b'[]',b'[{"slug":"one"}]',b'[{"slug":"../two"}]',b'[{"slug":"one"},{"slug":"one"},{"slug":"two"}]']:
            with self.assertRaises(ValueError):
                release.check_hosted({**data,'hosted/projects.json':invalid})
        del data['hosted/two/index.html']
        with self.assertRaises(ValueError):
            release.check_hosted(data)

    def deploy(self, letter, extra):
        release.apply(self.root, self.state, *self.package(letter, extra))

    def interrupt(self, target, letter='b'):
        archive, commit = self.package(letter, {'assets/added.js': b'new'})
        # Hard exit a separate Python process so no finally handler can help.
        script = '''
import os, sys
from pathlib import Path
import archive_portal_docs as archive_docs_tool
import portal_release as release
root, state, archive = map(Path, sys.argv[1:4])
target = sys.argv[5]
original = release.atomic
def terminate_after_write(path, data, *args):
    original(path, data, *args)
    if path.name == target:
        os._exit(42)
release.atomic = terminate_after_write
release.apply(root, state, archive, sys.argv[4])
'''
        run = subprocess.run([sys.executable, '-B', '-c', script, self.root, self.state, archive, commit, target],
                             cwd=Path(__file__).resolve().parent, capture_output=True)
        self.assertEqual(run.returncode, 42, run.stderr.decode(errors='replace'))
        self.assertTrue((self.state / release.TRANSITION).exists())

    def test_kill_before_commit_recovers_on_next_invocation(self):
        self.deploy('a', {'assets/retired.js': b'original'})
        self.interrupt(release.VERSION)
        self.assertFalse((self.root / 'assets/retired.js').exists())
        self.assertTrue((self.root / 'assets/added.js').exists())
        self.assertTrue(release.recover(self.root, self.state))
        self.assertFalse(release.recover(self.root, self.state))
        self.assertEqual((self.root / 'assets/retired.js').read_bytes(), b'original')
        self.assertFalse((self.root / 'assets/added.js').exists())
        self.assertEqual(json.loads((self.root / release.VERSION).read_bytes())['commit'], 'a' * 40)
        self.assertFalse(list(self.state.glob('portal-*.tar.gz')))

    def test_next_deploy_restores_before_capturing_the_new_backup(self):
        self.deploy('a', {})
        self.interrupt('added.js')
        self.deploy('c', {})
        previous, version = release.read_bundle(next(self.state.glob('portal-*.tar.gz')))
        self.assertEqual(version, 'a' * 40)
        self.assertEqual(previous['index.html'], b'a')
        self.assertNotIn('assets/added.js', previous)

    def test_kill_after_commit_only_finishes_the_backup(self):
        self.deploy('a', {})
        self.interrupt(release.ACTIVE)
        self.assertTrue(release.recover(self.root, self.state))
        self.assertEqual((self.root / 'index.html').read_bytes(), b'b')
        previous = next(self.state.glob('portal-*.tar.gz'))
        self.assertEqual(release.read_bundle(previous)[0]['index.html'], b'a')
        self.assertFalse(release.recover(self.root, self.state))

    def test_kill_on_first_install_and_independent_edit(self):
        self.interrupt(release.VERSION)
        edited = self.root / 'index.html'
        edited.write_bytes(b'outside edit')
        with self.assertRaisesRegex(ValueError, 'Independent change'):
            release.recover(self.root, self.state)
        self.assertEqual(edited.read_bytes(), b'outside edit')
        self.assertEqual((self.root / 'assets/added.js').read_bytes(), b'new')
        self.assertTrue((self.state / release.TRANSITION).exists())
        edited.write_bytes(b'b')
        release.recover(self.root, self.state)
        self.assertFalse(any(file.is_file() for file in self.root.rglob('*')))

    def test_incomplete_restore_can_itself_be_retried(self):
        self.deploy('a', {})
        self.interrupt(release.VERSION)
        with patch.object(release, 'atomic', side_effect=OSError('write failed')), self.assertRaises(OSError):
            release.recover(self.root, self.state)
        self.assertTrue((self.state / release.TRANSITION).exists())
        self.assertTrue(release.recover(self.root, self.state))
        self.assertEqual((self.root / 'index.html').read_bytes(), b'a')


    def test_actual_snapshot_and_round_trip(self):
        for key in ('admin/index.html', 'posts/news/index.html', 'media/logo', '.deny/index.html', 'games/other/unmanaged.js'):
            release.atomic(self.root / key, b'untouched')
        self.deploy('a', {'games/old/index.html': b'old'})
        (self.root / 'index.html').write_bytes(b'actual current content')
        self.deploy('b', {'games/new/index.html': b'new'})
        self.assertFalse((self.root / 'games/old/index.html').exists())
        before = sorted(self.state.glob('portal-*.tar.gz'))[-1]
        release.apply(self.root, self.state, before)
        self.assertEqual((self.root / 'index.html').read_bytes(), b'actual current content')
        self.assertEqual((self.root / 'games/old/index.html').read_bytes(), b'old')
        self.assertFalse((self.root / 'games/new/index.html').exists())
        self.assertEqual(json.loads((self.root / release.VERSION).read_bytes())['commit'], 'a' * 40)
        self.assertEqual(len([p for p in self.root.rglob('*') if p.is_file() and p.read_bytes() == b'untouched']), 5)
        redo = sorted(self.state.glob('portal-*.tar.gz'))[-1]
        release.apply(self.root, self.state, redo)
        self.assertEqual((self.root / 'games/new/index.html').read_bytes(), b'new')

    def test_workflow_only_release_keeps_mounted_pages_and_checks_every_hash(self):
        files = {name: b"unchanged" for name in release.RELEASE_REQUIRED}
        files["resources/index.html"] = files["sponsor/index.html"] = b"same content"
        self.deploy("a", files)
        mounted = ("index.html", "games/index.html", "resources/index.html", "sponsor/index.html")
        before = {name: (self.root / name).stat().st_ino for name in mounted}
        with patch.object(release, "atomic", wraps=release.atomic) as writes:
            self.deploy("b", files)
        self.assertEqual(before, {name: (self.root / name).stat().st_ino for name in mounted})
        targets = [call.args[0] for call in writes.call_args_list if self.root in call.args[0].parents]
        self.assertEqual(targets, [self.root / release.VERSION])
        active = json.loads((self.state / release.ACTIVE).read_bytes())
        self.assertEqual(active["version"], "b" * 40)
        self.assertEqual(set(active["files"]), set(files) | {release.VERSION, 'hosted/example/index.html'})
        (self.root / "games/index.html").write_bytes(b"outdated")
        self.deploy("c", files)
        self.assertEqual((self.root / "games/index.html").read_bytes(), files["games/index.html"])

    def test_stale_manual_changes_are_retained(self):
        self.deploy('a', {'assets/old.css': b'a'})
        (self.root / 'assets/old.css').write_bytes(b'manual')
        self.deploy('b', {})
        self.assertEqual((self.root / 'assets/old.css').read_bytes(), b'manual')

    def test_recover_after_partial_install(self):
        self.deploy('a', {})
        atomic = release.atomic
        def fail_once(path, data, *args):
            if data == b'b' and path.name == 'index.html':
                raise OSError('simulated write failure')
            atomic(path, data, *args)
        with patch.object(release, 'atomic', fail_once), self.assertRaises(OSError):
            self.deploy('b', {'assets/added.css': b'added'})
        self.assertTrue(all((self.root / p).read_bytes() == b'a' for p in release.REQUIRED))
        self.assertFalse((self.root / 'assets/added.css').exists())
        self.assertEqual(json.loads((self.state / 'portal-active.json').read_bytes())['version'], 'a' * 40)

    def test_invalid_package_is_rejected_before_writes(self):
        archive = self.base / 'incomplete.tar.gz'
        with tarfile.open(archive, 'w:gz') as output:
            release.add(output, 'index.html', b'partial')
            release.add(output, release.META, b'{"version":"x","files":{}}')
        with self.assertRaises(ValueError):
            release.apply(self.root, self.state, archive, 'x')
        self.assertEqual(list(self.root.iterdir()), [])

    def test_rollback_to_incomplete_snapshot_does_not_erase_site(self):
        self.deploy('a', {})
        self.assertFalse(list(self.state.glob('portal-*.tar.gz')))
        archive = self.base / 'empty.tar.gz'
        release.bundle(archive, {}, 'initial')
        with self.assertRaisesRegex(ValueError, 'Incomplete portal'):
            release.apply(self.root, self.state, archive)
        self.assertEqual((self.root / 'index.html').read_bytes(), b'a')

    def test_legacy_backup_restores_public_paths_only(self):
        self.deploy('a', {})
        protected = self.root / 'admin/index.html'
        release.atomic(protected, b'independent')
        backup = self.base / 'legacy.tar.gz'
        with tarfile.open(backup, 'w:gz') as output:
            for name in release.REQUIRED:
                release.add(output, './' + name, b'legacy')
            release.add(output, './admin/index.html', b'ignore')
        release.apply(self.root, self.state, backup)
        self.assertEqual(protected.read_bytes(), b'independent')
        self.assertEqual((self.root / 'index.html').read_bytes(), b'legacy')
        self.assertEqual(json.loads((self.root / release.VERSION).read_bytes())['commit'], 'legacy')

    def test_protected_and_development_files_stay_out(self):
        for name in ['../index.html', '/etc/config', 'admin/index.html', 'posts/index.html',
                     'assets/.env', 'tools/script.js', 'games/x/tools/check.cjs',
                     'games/vampire-survivors/review/check.png', 'assets/../admin/index.html']:
            self.assertFalse(release.public(name))
        self.assertTrue(release.public('games/blacktop-21/review/motion/comparison.mp4'))


if __name__ == '__main__':
    unittest.main()
