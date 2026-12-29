import { test } from 'node:test';
import assert from 'node:assert/strict';
import { text, version, readCatalog, translations, validateCatalog } from './catalog.mjs';
import { injectSiteAuth } from './site-shell.mjs';

const games = readCatalog();
const { dictionaries } = translations();

test('each game has a translated, directly linked static card and changelog', () => {
  validateCatalog(games, dictionaries);
  const html = text('games/index.html');
  assert.deepEqual([...html.matchAll(/class="game" id="([^"]+)"/g)].map(match => match[1]), games.map(g => g.id));
  for (const g of games) {
    const changelog = g.id + '-changelog';
    assert.ok(html.includes(`href="#${changelog}"`) && html.includes(`id="${changelog}"`));
    const start = html.indexOf(`class="game" id="${g.id}"`);
    const card = html.slice(start, html.indexOf('<div class="game', start + 1));
    for (const action of g.actions) assert.ok(card.includes(`href="${action.href.replaceAll('&','&amp;')}"`), g.id);
    for (const date of g.updates) assert.ok(card.includes(`games.changes.${g.id}.${date}.text`), g.id);
    assert.equal((card.match(/class="shot-choice"/g) || []).length, g.shots.length);
    assert.ok(card.indexOf('data-launch=') > 0 && card.indexOf('data-launch=') < card.indexOf('class="desc"'), g.id);
  }
});

test('cards, homepage and the guest list use the same conditions', () => {
  const hall=text('games/index.html'), home=text('index.html');
  const byId = id => games.find(g=>g.id===id);
  assert.match(hall,/id="tank-arena"[^>]+data-play="touch guest pair"/);
  assert.match(hall,/id="manhattan-blue"[^>]+data-play="guest"/);
  assert.equal(byId('lexicon-arena').actions[0].label,'games.lexicon.signIn');
  const quick=[...home.matchAll(/class="quick-game" href="\/games\/#([\w-]+)"[\s\S]*?<h3/g)];
  assert.equal(quick.length,3);
  for(const [content,id] of quick) {
    const {input,access}=byId(id).play;
    assert(content.includes('games.input.'+input));
    assert(content.includes('games.access.'+access));
  }
});

test('a stale racing source cannot undo the site leaderboard fixes on the next sync', () => {
  const html = text('games/racing3d/index.html');
  for (const hook of ['function onlineBoardReady(', 'return onlineAfterRace();']) {
    assert.throws(()=>injectSiteAuth(html.replace(hook,'')), /75_online/);
  }
});

test('all games point to the guest form with matching localized options', () => {
  const hall = text('games/index.html');
  const page = text('games/feedback/index.html');
  assert.ok(hall.includes('href="/games/feedback/"'));
  assert.equal(hall.match(/href="\/games\/feedback\/\?game=/g).length, games.length);
  assert.deepEqual([...page.matchAll(/<option value="([^"]+)"/g)].map(m => m[1]), ['hall', ...games.map(g => g.id)]);
  for (const { id } of games) assert.ok(hall.includes('href="/games/feedback/?game=' + id + '"'));
  assert.match(page, /<input type="checkbox" id="publish" name="publish" required/);
  assert.ok(!page.includes('ARCADE_FEEDBACK_GITHUB_TOKEN'));
  assert.ok(!hall.includes('github.com/Bobbychina/zombie-survival/issues'));
});

test('invalid inputs fail before overwriting a generated page', () => {
  const invalid = (mutate, expected) => {
    const copy = structuredClone(games);
    mutate(copy);
    assert.throws(() => validateCatalog(copy, dictionaries), expected);
  };
  invalid(list => list.push(list[0]), /duplicate game/);
  invalid(list => { list[0].play.input='unknown'; }, /Unknown play requirements/);
  invalid(list => { delete list[0].play; }, /Unknown play requirements/);
  invalid(list => { list[0].title = 'games.missing.sentinel'; }, /missing games/);
  invalid(list => { list[0].shots[0].image = '/missing.webp'; }, /Missing local asset/);
  invalid(list => { list[0].updates.push(list[0].updates[0]); }, /Invalid update/);
  invalid(list => { list.find(g => g.legacyMigration).shell.saves = false; }, /migration target/);
});

test('online games retain their specific save support and script order across re-generation', () => {
  const byId = id => games.find(g => g.id === id);
  assert.equal(byId('vampire-survivors').shell.saves, false);
  const camp = text('games/vampire-survivors/index.html').split('<div class="camp-archive">')[1].split('</section>')[0];
  assert.match(camp, /<aside id="site-language"[^>]*data-i18n-switch[^>]*><\/aside>/);
  assert.doesNotMatch(camp, /<aside[^>]*position:\s*fixed/);
  assert.equal(byId('racing3d').shell.saves, true);
  assert.equal(byId('zombie-survival').legacyMigration, true);
  for (const { id, shell } of games.filter(game => game.shell)) {
    const html = text('games/' + id + '/index.html');
    for (const page of [html, html.replaceAll('\n','\r\n')]) {
      assert.ok(injectSiteAuth(page, shell) === page, id + ' changed on a second pass');
    }
    assert.equal((html.match(/src="\/games\/site-saves\.js/g) || []).length, Number(shell.saves), id);
    assert.equal((html.match(/src="\/games\/site-auth\.js/g) || []).length, 1, id);
    assert.equal((html.match(/src="\/games\/account\.js/g) || []).length, 1, id);
    assert.ok(html.includes('/games/account.js?v=' + version(text('games/account.js'))), id);
    assert.ok(!html.includes('data-zsv-account') && !html.includes('serverSavePut:'), id);
    assert.match(html, /id="site-language"[^>]+aria-label:common\.language/);
    assert.ok(html.includes('/games/site-auth.js?v=' + version(text('games/site-auth.js'))), id);
  }
  const standalone = '<head></head><body><script defer src="/games/account.js"></script></body>';
  const imported = injectSiteAuth(standalone);
  assert.match(imported, /<script defer src="\/games\/site-saves\.js\?v=/);
  assert.ok(imported.indexOf('site-auth.js') < imported.indexOf('account.js'));
  assert.equal(injectSiteAuth(imported), imported);
});
