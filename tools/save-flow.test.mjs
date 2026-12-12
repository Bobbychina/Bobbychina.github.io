// Real account bridge and save SDK, synthetic storage and in-memory fetch.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto as crypto } from 'node:crypto';
import vm from 'node:vm';
import { text } from './catalog.mjs';

const game = 'zombie-survival';
const hash = 'a'.repeat(64);
const local = { slot: 'auto', updatedAt: '2026-12-01T00:00:00Z' };
const cloud = { ...local, updatedAt: '2026-11-01T00:00:00Z', sha256: hash };
const reply = (body, status = 200) => new Response(JSON.stringify(body), { status });
const listing = slots => reply({ game, conditionalWrites: true, slots });
function bridge(read, options = {}) {
  const state = { owner: 'first', localUser: 'one', client: 'bobbycn-games' };
  const writes = [], requests = [];
  const context = vm.createContext({
    URL, location: new URL('https://test.invalid/games/'), crypto, console, setTimeout, clearTimeout,
    TextEncoder, TextDecoder, Uint8Array, btoa, atob,
    SiteAuth: {
      status: () => ({ signedIn: true, clientId: state.client, user: { sub: state.owner } }),
      available: async () => true, getAccessToken: async () => 'test',
      authFetch: async (url, init) => {
        const u = new URL(url, 'https://test.invalid');
        if (u.pathname.endsWith('/key')) return reply({ key: Buffer.alloc(32, 1).toString('base64') });
        requests.push(init.method);
        if (init.method === 'GET') return read(state);
        writes.push({ method: init.method, params: Object.fromEntries(u.searchParams), body: init.body && JSON.parse(init.body) });
        return options.write ? options.write(state) : reply({ ok: true, removed: 1 });
      },
    },
  });
  context.window = context;
  for (const name of ['site-saves.js', 'account.js']) vm.runInContext(text('games/' + name), context);
  const account = context.DSHAccount;
  account.currentUid = () => state.localUser;
  account.siteIdentity = () => 'first';
  account.slots = () => options.local || [local];
  account.saveGet = () => ({ level: 17 });
  return { state, writes, requests, sdk: context.SiteSaves, migrate: () => account.migrateLegacySaves(game) };
}

test('failed, malformed or unversioned listings cannot trigger an upload', async () => {
  for (const read of [
    () => { throw Error('offline'); }, () => reply({}, 503), () => reply({}),
    () => reply({ game, slots: [] }), () => listing([{ slot: 'auto' }]),
    () => reply({ game: 'other', conditionalWrites: true, slots: [] }),
  ]) {
    const b = bridge(read);
    assert.equal((await b.migrate()).ok, false);
    assert.deepEqual(b.writes, []);
  }
});

test('migration reads one snapshot, encrypts data and binds each change to the observed slot', async () => {
  const b = bridge(() => listing([cloud]), { local: [local, { ...local, slot: 'new' }] });
  const result = await b.migrate();
  assert.equal(result.ok, true);
  assert.deepEqual([...result.migrated], ['auto', 'new']);
  assert.deepEqual(b.requests, ['GET', 'PUT', 'PUT']);
  assert.deepEqual(b.writes.map(w => w.params.expectedSha256), [hash, 'missing']);
  assert.ok(b.writes.every(w => w.params.game === game && w.body.migrated));
  assert.equal((await b.sdk.open(b.writes[0].body.data)).level, 17);
});

test('newer, equal and unknown remote times preserve cloud progress', async () => {
  for (const updatedAt of ['2026-12-06', local.updatedAt, 'bad-date']) {
    const b = bridge(() => listing([{ ...cloud, updatedAt }]));
    assert.deepEqual([...(await b.migrate()).skipped], ['auto']);
    assert.equal(b.writes.length, 0);
  }
});

test('changing either account or the OAuth client during the listing stops migration', async () => {
  for (const prop of ['owner', 'localUser', 'client']) {
    const b = bridge(state => { state[prop] = 'another'; return listing([]); });
    assert.equal((await b.migrate()).ok, false);
    assert.deepEqual(b.writes, []);
  }
});

test('a conflict stops the batch with no unconditional retry', async () => {
  const b = bridge(() => listing([cloud]), { local: [local, { ...local, slot: 'later' }], write: () => reply({}, 409) });
  const result = await b.migrate();
  assert.equal(result.ok, false);
  assert.equal(result.failed[0].slot, 'auto');
  assert.equal(b.writes.length, 1);
  assert.equal(b.writes[0].params.expectedSha256, hash);
});

test('a delete targets the displayed version only and rejects a stale identity', async () => {
  const b = bridge(() => listing([cloud]));
  const view = await b.sdk.snapshot(game);
  await assert.rejects(b.sdk.remove(game, 'other', view));
  await assert.rejects(b.sdk.remove('another-game', 'auto', view));
  assert.equal((await b.sdk.remove(game, 'auto', view)).removed, 1);
  b.state.owner = 'another';
  await assert.rejects(b.sdk.remove(game, 'auto', view));
  assert.equal(b.writes.length, 1);
  assert.equal(b.writes[0].params.expectedSha256, hash);
});

test('bulk import without a reviewed version cannot overwrite an existing save', async () => {
  const b = bridge(() => listing([cloud]));
  const result = await b.sdk.importMany(game, [{ slot: 'auto', data: {} }, { slot: 'new', data: {} }]);
  assert.equal(result.failed[0].slot, 'auto');
  assert.equal(result.ok, 1);
  assert.equal(b.writes[0].params.expectedSha256, 'missing');
});

test('older game bundles cannot overwrite an occupied slot by marking a blind PUT as migrated', async () => {
  const b = bridge(() => listing([cloud]));
  await assert.rejects(b.sdk.put(game, 'auto', { level: 2 }, null, true), /already exists/);
  assert.equal(b.writes.length, 0);
});
