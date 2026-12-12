import { readFile, writeFile } from 'node:fs/promises';
import { injectSiteAuth } from './site-shell.mjs';
import { readCatalog } from './catalog.mjs';
import { syncAccount } from './sync-account.mjs';
const write = process.argv.includes('--write');
const source = process.argv.find(arg => arg.startsWith('--account-source='))?.slice('--account-source='.length);
await syncAccount(new URL('../', import.meta.url), source, process.argv.includes('--update-account'));
let stale = false;
for (const {id: name, shell} of readCatalog()) {
  if (!shell) continue;
  const file = new URL('../games/' + name + '/index.html', import.meta.url);
  const current = await readFile(file, 'utf8');
  if ((current.match(/<script\b[^>]*\bsrc=["']\/games\/account\.js(?:\?[^"']*)?["']/gi) || []).length !== 1 ||
      current.includes('data-zsv-account')) throw Error(name + ': expected a single external /games/account.js');
  const expected = injectSiteAuth(current, shell);
  if (current !== expected) {
    stale = true;
    if (write) await writeFile(file, expected, 'utf8');
    console.log((write ? 'updated ' : 'outdated ') + name);
  } else console.log('ok ' + name);
}
if (stale && !write) process.exitCode = 1;
