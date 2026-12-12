import { createHash, randomUUID } from 'node:crypto';
import { readFile, writeFile, rename, unlink } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { Script } from 'node:vm';

const digest = text => createHash('sha256').update(text.replace(/\r\n/g, '\n')).digest('hex');

async function replace(file, before, after) {
  const temp = file + '.' + randomUUID() + '.tmp';
  try {
    await writeFile(temp, after, { flag: 'wx' });
    if (await readFile(file, 'utf8') !== before) throw Error('File changed during sync: ' + file);
    await rename(temp, file);
  } finally {
    await unlink(temp).catch(err => { if (err.code !== 'ENOENT') throw err; });
  }
}

// The portal can verify a pinned copy without checking out the source game.
// If interrupted between renames, re-running the same update completes the pin.
export async function syncAccount(root, source, update = false) {
  const local = fileURLToPath(new URL('games/account.js', root));
  const pin = fileURLToPath(new URL('tools/account-source.sha256', root));
  const current = await readFile(local, 'utf8');
  const prior = await readFile(pin, 'utf8');
  const actual = digest(current);
  if (!update) {
    if (actual !== prior.trim()) throw Error('Unreviewed change to games/account.js');
    if (source && actual !== digest(await readFile(source, 'utf8'))) throw Error('Shared games/account.js differs from ' + source);
    return;
  }
  if (!source) throw Error('--update-account requires --account-source=<file>');
  const incoming = await readFile(source, 'utf8');
  // Compile without executing it. Copying the ESM entry would break every classic script consumer.
  try { new Script(incoming, { filename: 'games/account.js' }); }
  catch (error) { throw Error('Expected a built classic script from npm run build:account', { cause: error }); }
  for (const api of ['siteSignIn:', 'serverSavePut:', 'migrateLegacySaves:', 'window.DSHAccount = Account']) {
    if (!incoming.includes(api)) throw Error('Incomplete account source: ' + api);
  }
  const next = digest(incoming);
  if (actual !== next) {
    if (actual !== prior.trim()) throw Error('Portal account library has independent edits. Merge into the source first.');
    await replace(local, current, incoming.replace(/\r\n/g, '\n'));
  }
  if (next !== prior.trim()) await replace(pin, prior, next + '\n');
}
