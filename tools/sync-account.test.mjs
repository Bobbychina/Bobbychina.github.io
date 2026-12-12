import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { join, sep } from 'node:path';
import { createHash } from 'node:crypto';
import { syncAccount } from './sync-account.mjs';

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'portal-account-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const folder of ['tools', 'games']) mkdirSync(join(root, folder));
  const local = join(root, 'games/account.js');
  const source = join(root, 'source.js');
  const pin = join(root, 'tools/account-source.sha256');
  const old = 'old\n';
  writeFileSync(local, old);
  writeFileSync(pin, createHash('sha256').update(old).digest('hex') + '\n');
  const incoming = readFileSync(new URL('../games/account.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  writeFileSync(source, incoming.replaceAll('\n','\r\n'));
  return { local, source, pin, incoming, old, root: pathToFileURL(root + sep) };
}
test('read-only validation never copies the source and detects portal-only edits', async t => {
  const {local, source, root, old} = fixture(t);
  await syncAccount(root);
  await assert.rejects(syncAccount(root, source), /differs/);
  assert.equal(readFileSync(local,'utf8'),old);
  writeFileSync(local,'independent edit');
  await assert.rejects(syncAccount(root), /Unreviewed/);
  await assert.rejects(syncAccount(root, source, true), /independent edits/);
  assert.equal(readFileSync(local,'utf8'),'independent edit');
});
test('updating a checked copy supports both line endings and interruption recovery', async t => {
  const {local, source, root, pin, incoming} = fixture(t);
  const previous = readFileSync(pin);
  await syncAccount(root, source, true);
  assert.equal(readFileSync(local,'utf8'),incoming);
  await syncAccount(root, source);
  writeFileSync(pin,previous);
  await assert.rejects(syncAccount(root));
  await syncAccount(root, source, true);
  await syncAccount(root);
});
test('missing or incomplete sources stop before touching the shared copy', async t => {
  const {local, source, root, old} = fixture(t);
  await assert.rejects(syncAccount(root, undefined, true));
  writeFileSync(source, 'not an account library');
  await assert.rejects(syncAccount(root, source, true));
  assert.equal(readFileSync(local,'utf8'),old);
});

test('raw module sources and invalid scripts cannot replace the browser bundle', async t => {
  const { local, source, root, old, pin, incoming } = fixture(t);
  const previous = readFileSync(pin);
  for (const prefix of ["import './account.js';", 'function (']) {
    writeFileSync(source, prefix + '\n' + incoming);
    await assert.rejects(syncAccount(root, source, true), /built classic script/);
    assert.equal(readFileSync(local, 'utf8'), old);
    assert.deepEqual(readFileSync(pin), previous);
  }
});
