// Browser regression with synthetic challenge responses. No request reaches a public service.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { root, readCatalog } from './catalog.mjs';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');
const site = 'https://bobbycn.cc';
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.webp': 'image/webp',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg' };
const check = [
  'window.turnstile = {',
  ' render(el,opts){window.proofOptions=opts; el.style.width=opts.size==="normal"?"300px":"150px";',
  '   el.style.height=opts.size==="normal"?"65px":"140px"; el.textContent=""; return 0; },',
  ' getResponse(){return window.noProof?"":"local-proof";},',
  ' remove(){},reset(){window.resets=(window.resets||0)+1;}',
  '};',
].join('\n');

test('arcade guest feedback from the hall through publication', { timeout: 60000 }, async t => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.BROWSER_EXE });
  t.after(() => browser.close());
  const context = await browser.newContext({ locale: 'zh-CN', viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  const errors = [], submissions = [];
  async function visibleDisclosure(pattern) {
    const notice = page.locator('#privacy');
    assert.match(await notice.innerText(), pattern);
    assert.match(await page.getAttribute('#message','aria-describedby'), /\bprivacy\b/);
    assert.ok(await notice.evaluate(el => {
      const rect = el.getBoundingClientRect();
      return rect.height > 0 && rect.top >= 0 && rect.bottom <= innerHeight &&
        rect.bottom < document.querySelector('#message').getBoundingClientRect().top;
    }));
  }
  let unavailable = false, reply = 201;
  const capture = async name => {
    if (process.env.FEEDBACK_SHOTS) await page.screenshot({
      path: path.join(process.env.FEEDBACK_SHOTS, name + '.png'), fullPage: true,
    });
  };
  page.on('pageerror', error => errors.push(error.message));
  await context.route('**/*', async route => {
    const req = route.request(), url = new URL(req.url());
    if (url.hostname === 'challenges.cloudflare.com') {
      return unavailable ? route.abort() : route.fulfill({ contentType: 'text/javascript', body: check });
    }
    if (url.origin !== site) return route.abort();
    if (url.pathname === '/api/games/feedback') {
      const headers = await req.allHeaders();
      submissions.push({ body: req.postDataJSON(), headers, method: req.method() });
      if (reply === 0) return route.abort();
      if (reply === 'proxy') return route.fulfill({ status: 503, contentType: 'text/html', body: 'Unavailable' });
      if (reply === 503) return route.fulfill({ status: 503, json: { statusCode: 503, message: 'unavailable' } });
      if (reply === 201 && process.env.FEEDBACK_TEST_PORT) {
        const port = Number(process.env.FEEDBACK_TEST_PORT);
        const result = await fetch('http://127.0.0.1:' + port + url.pathname, {
          method: req.method(), redirect: 'error', body: req.postData(),
          headers: { origin: headers.origin, 'content-type': headers['content-type'] },
        });
        return route.fulfill({ status: result.status, json: await result.json() });
      }
      return route.fulfill({ status: reply, json: { number: reply === 201 ? 73 : 'unsafe' } });
    }
    if (url.pathname.startsWith('/api/')) return route.fulfill({ status: 401, json: {} });
    const file = path.resolve(root, '.' + url.pathname + (url.pathname.endsWith('/') ? 'index.html' : ''));
    if (!file.startsWith(root) || !types[path.extname(file)]) return route.abort();
    const body = await readFile(file).catch(() => null);
    if (!body) return route.fulfill({ status: 404 });
    return route.fulfill({ contentType: types[path.extname(file)], body });
  });
  await context.addCookies([{ url: site, name: 'test-session', value: 'not-for-feedback' }]);
  await page.goto(site + '/games/');
  await page.locator('.catalog-tools a[href="/games/feedback/"]').click();
  await page.waitForFunction(() => window.proofOptions?.action === 'arcade-feedback');
  assert.equal(await page.inputValue('#game'), 'hall');
  assert.equal(await page.locator('#game option').count(), readCatalog().length + 1);
  assert.ok(await page.locator('#send').evaluate(el => el.getBoundingClientRect().bottom <= innerHeight));
  await visibleDisclosure(/公开在 GitHub/);
  await capture('desktop');
  for (const { id } of readCatalog()) {
    await page.selectOption('#game', id);
    await page.waitForFunction(id => document.querySelector('#cover').src.includes('/' + id + '-1-small') &&
      document.querySelector('#cover').naturalWidth > 0, id);
    assert.equal(await page.getAttribute('#back', 'href'), '/games/#' + id);
  }
  await page.goto(site + '/games/');
  await page.locator('#tank-arena .store-open').click();
  await page.locator('#game-preview .acts a[href="/games/feedback/?game=tank-arena"]').click();
  await page.waitForFunction(() => window.proofOptions);
  assert.equal(await page.inputValue('#game'), 'tank-arena');
  await page.locator('[value="idea"]').check();
  const draft = '建议在暂停时也可以调整音量';
  await page.fill('#message', draft);
  await page.click('#send');
  assert.deepEqual(submissions, []);
  assert.equal(await page.isChecked('#publish'), false);
  await page.check('#publish');
  await page.fill('#message', '   ');
  await page.click('#send');
  assert.match(await page.innerText('#error'), /填写/);
  assert.deepEqual(submissions, []);
  await page.fill('#message', draft);
  await page.click('[data-i18n-switch] [aria-label="en"]');
  await page.waitForFunction(() => window.proofOptions.language === 'en');
  assert.equal(await page.inputValue('#message'), draft);
  assert.match(await page.innerText('.consent'), /anyone can read/);
  await page.click('#btnTheme');
  await visibleDisclosure(/public on GitHub/);
  await capture('dark-en');
  await page.evaluate(() => { window.noProof = true; });
  await page.click('#send');
  assert.match(await page.innerText('#error'), /verification/);
  assert.deepEqual(submissions, []);
  await page.evaluate(() => { window.noProof = false; });
  for (const status of [429, 403, 503, 'proxy', 409, 502, 0, 200]) {
    reply = status;
    const count = submissions.length;
    await page.click('#send');
    await page.waitForFunction(n => window.resets === n, count + 1);
    assert.equal(submissions.length, count + 1);
    assert.equal(await page.inputValue('#message'), draft);
    assert.ok(await page.innerText('#error'));
    if (status === 503) assert.match(await page.innerText('#error'), /unavailable/);
    if (status === 'proxy') assert.match(await page.innerText('#error'), /confirm/);
    assert.equal(await page.isVisible('#receipt'), false);
  }
  reply = 201;
  const previous = submissions.length;
  await page.evaluate(() => {
    document.querySelector('#send').click();
    document.querySelector('#feedback').requestSubmit();
  });
  await page.waitForSelector('#receipt');
  assert.equal(submissions.length, previous + 1);
  const last = submissions.at(-1);
  const requestId = last.body.requestId;
  assert.match(requestId, /^[a-f0-9-]{36}$/);
  assert.ok(submissions.every(post => post.body.requestId === requestId));
  assert.deepEqual(last.body, { requestId, game: 'tank-arena', kind: 'idea', message: draft, publish: true, cfToken: 'local-proof' });
  assert.equal(last.headers.origin, site);
  assert.equal(last.headers.cookie, undefined);
  assert.equal(last.method, 'POST');
  assert.equal(await page.getAttribute('#issue', 'href'), 'https://github.com/Bobbychina/Bobbychina.github.io/issues/73');
  await page.click('#again');
  assert.equal(await page.inputValue('#message'), '');
  assert.equal(await page.isChecked('#publish'), false);
  assert.equal(await page.inputValue('#game'), 'tank-arena');
  await page.click('#btnTheme');
  await page.click('[data-i18n-switch] [aria-label="zh-TW"]');
  await page.waitForFunction(() => window.proofOptions.language === 'zh-tw');
  assert.match(await page.innerText('h1'), /遊戲/);
  await page.setViewportSize({ width: 390, height: 844 });
  await visibleDisclosure(/公開在 GitHub/);
  await capture('mobile-tw');
  reply = 429;
  await page.fill('#message', draft);
  await page.check('#publish');
  await page.click('#send');
  await page.waitForFunction(() => document.querySelector('#error').textContent.includes('頻繁'));
  assert.notEqual(submissions.at(-1).body.requestId, requestId);
  unavailable = true;
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto(site + '/games/feedback/?game=unknown');
  await page.waitForSelector('#reload-check');
  await visibleDisclosure(/公開在 GitHub/);
  assert.equal(await page.inputValue('#game'), 'hall');
  await page.fill('#message', draft);
  unavailable = false;
  await page.click('#reload-check');
  await page.waitForFunction(() => window.proofOptions?.size === 'compact');
  assert.equal(await page.inputValue('#message'), draft);
  const overflow = await page.locator('main :is(button,select,textarea,.choices, #verification)').evaluateAll(elements =>
    elements.filter(el => el.getBoundingClientRect().right > innerWidth).map(el => el.id || el.className));
  assert.deepEqual(overflow, []);
  assert.deepEqual(errors, []);
});
