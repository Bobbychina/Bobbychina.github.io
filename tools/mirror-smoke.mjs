// Exercise the generated release at the GitHub Pages origin without publishing or logging in.
import { createRequire } from 'node:module';
import { writeFile, mkdir, stat } from 'node:fs/promises';
import { resolve, join, extname } from 'node:path';
import { githubHost as host,mirrorHost } from './mirror-host.mjs';
import assert from 'node:assert/strict';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'D:/npm-global/node_modules/@playwright/cli/node_modules/playwright');
const [root, output] = process.argv.slice(2).map(p => resolve(p));
if (!root || !output) throw new Error('Usage: node tools/mirror-smoke.mjs <release> <evidence>');
await mkdir(output, { recursive: true });
const serve=await mirrorHost(root);
const browser = await chromium.launch({ headless: true, args:['--host-resolver-rules=MAP * ~NOTFOUND'], executablePath: process.env.BROWSER_EXE || 'C:/Users/lenovo/AppData/Local/Thorium/Application/thorium.exe' });
const results = [];
try {
  const origin = 'https://' + host;
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const errors = [], missing = [], retired = [], forbidden = [], publicScores = new Set();
  context.on('request',req=>{
    if (new URL(req.url()).hostname.endsWith('.pages.dev')) retired.push('retired host');
  });
  context.on('response',response=>{
    const p=new URL(response.url()).pathname;
    if(response.status()===404 && extname(p) && extname(p)!=='.html')missing.push(p);
  });
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin === 'https://dsh-oauth-relay.bobby-minecraft.workers.dev' &&
        ['/api/score','/api/ghost'].includes(url.pathname) && route.request().method()==='GET' && !route.request().headers().authorization) {
      const headers={'access-control-allow-origin':origin};
      const game = url.searchParams.get('game');
      const rival = { name:'Fixture', lap:20000 };
      if (url.pathname==='/api/ghost') {
        assert.equal(url.searchParams.get('name'),rival.name);
        return route.fulfill({headers,json:{ghost:{...rival,data:'g1|formula|20000|0,0,0,0;20000,50,0,0'}}});
      }
      publicScores.add(game);
      return route.fulfill({headers,json:{list:game==='racing3d'?[rival]:[]}});
    }
    if (url.pathname.startsWith('/api/') || url.hostname==='api.github.com') {
      forbidden.push(url.hostname+url.pathname);
      return route.abort();
    }
    if (url.hostname === 'bobbycn.cc' || url.hostname === 'game.bobbycn.cc')
      return route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Main site destination</title><body>Main site</body>' });
    if (url.origin !== origin) return route.abort();
    return serve(route,url);
  });
  // An existing local identity must not turn on background submission.
  await context.addInitScript(()=>{
    if (/^\/games\/(racing3d|vampire-survivors)\//.test(location.pathname)) {
      window.DSHAccount={current:()=>({name:'Fixture'}),sessionToken:()=> 'local-fixture'};
      localStorage.setItem('fixture-progress','preserved');
    }
  });
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(origin + '/');
  await page.locator('#mirror-notice').waitFor();
  assert.match(await page.locator('#btnIn').getAttribute('href'), /^https:\/\/bobbycn.cc\/login\//);
  await page.screenshot({ path: join(output, host + '-home.png') });
  assert.equal(await page.locator('link[type="application/rss+xml"]').getAttribute('href'),'https://bobbycn.cc/feed.xml');
  assert.equal(await page.locator('[data-latest-posts]').count(),0);
  await page.locator('.tabs a[href="https://bobbycn.cc/posts/"]').click();
  await page.waitForURL('https://bobbycn.cc/posts/');
  for (const path of ['/posts/', '/posts/Past-42/?lang=en#comments','/posts/Case/index.html','/posts/NoSlash']) {
    await page.goto(origin+path,{waitUntil:'commit'});
    await page.waitForURL('https://bobbycn.cc'+path);
    assert.match(await page.title(),/Main site/);
  }
  for (const file of ['index.next.html','portal.index.html']) {
    await page.goto(origin+'/'+file+'?lang=en#writing',{waitUntil:'commit'});
    await page.waitForURL(origin+'/?lang=en#writing');
  }
  await page.goto(origin+'/feed.xml');
  assert.equal(await page.locator('rss item').count(),1);
  assert.equal(await page.locator('rss item link').textContent(),'https://bobbycn.cc/feed.xml');
  await page.goto(origin+'/sponsor/');
  assert.equal(await page.locator('#mirror-notice').count(),1);
  await page.goto(origin + '/games/');
  await page.screenshot({ path: join(output, host + '-games.png') });
  const login = 'https://bobbycn.cc/login/?next=%2Fgames%2F';
  assert.equal(await page.locator('#btnIn').getAttribute('href'), login);
  await page.locator('#btnIn').click();
  await page.waitForURL(login);
  await page.goto(origin + '/games/');
  if (await page.locator('#btn-acct').count()) {
    await page.click('#btn-acct');
    await page.waitForURL(login);
  }
  for (const route of ['/games/zombie-survival/', '/games/racing3d/', '/games/vampire-survivors/']) {
    await page.goto(origin + route, { waitUntil: 'load' });
    assert.equal(await page.locator('#mirror-notice').count(), 1);
    assert.deepEqual(await page.evaluate(()=>[
      window.DSH_AUTH_CONFIG.github.relay, window.DSH_AUTH_CONFIG.site.sites[location.hostname]
    ]), ['',origin],route);
    const localSave=route.includes('vampire-survivors') && await page.locator('script[src*="js/core/save.js"]').count() &&
      !(await page.locator('script[src*="/games/site-saves.js"]').count());
    assert.deepEqual(await page.evaluate(isLocal => [
      !!window.SiteAuth, isLocal ? !!window.VS?.Save : !!window.SiteSaves, !!window.DSHAccount
    ],Boolean(localSave)), [true, true, true],route);
    if (route.includes('zombie-survival')) assert.equal(await page.evaluate(() => Number.isFinite(window.baseLevel())), true);
    if (route.includes('vampire-survivors')) {
      await page.locator('#startBtn').click();
      await page.waitForFunction(()=>window.VS.Game.current.state==='playing');
    }
  }
  if(await stat(join(root,'games/blacktop-21/index.html')).catch(e=>{if(e.code!=='ENOENT')throw e;})){
    const lighting=page.waitForResponse(r=>r.url().endsWith('/street-light.hdr'),{timeout:25000});
    await page.goto(origin+'/games/blacktop-21/');
    assert.equal((await lighting).status(),200);
    await page.locator('#arena[data-screen="intro"] #start').waitFor({timeout:25000});
    await page.click('#start');
    await page.locator('#pause').waitFor({state:'visible',timeout:20000});
    assert.equal(await page.locator('#court').isVisible(),true);
    console.log('PASS',host,'Blacktop 21',await page.locator('#arena').getAttribute('data-screen'));
  }
  // Click the actual legacy entry points. Calling an SDK method directly would
  // miss the embedded account forms in these versions of the games.
  async function expectLogin(path, selector) {
    await page.click(selector);
    await page.waitForURL('https://bobbycn.cc/login/**');
    assert.equal(new URL(page.url()).searchParams.get('next'),path);
  }
  await page.goto(origin+'/games/racing3d/');
  assert.equal(await page.locator('script[src*="/games/account.js"]').count(),0);
  const garage=page.locator('details:not([open]):has(#ghostPick) > summary');
  if(await garage.count())await garage.click();
  await page.locator('#ghostPick [data-ghost="Fixture"]').click();
  await page.waitForFunction(()=>window.RACEGAME.Ghost.play?.name==='Fixture');
  const board='/games/racing3d/?lang=en#board';
  await page.goto(origin+board);
  await page.locator('#lbList').waitFor({state:'visible'});
  await page.waitForFunction(()=>window.RACEGAME.Ghost.play?.name==='Fixture');
  assert.equal(await page.evaluate(()=>window.DSHAccount.sessionToken()),'');
  assert.equal(await page.locator('#lbName,#lbPass,#btnLbReg,#btnLbLogin').count(),0);
  await expectLogin(board,'[data-mirror-login]');
  await page.goto(origin+'/games/vampire-survivors/');
  assert.equal(await page.locator('#cloudToken,#cloudUser,.cloud-form').count(),0);
  if (await page.locator('[data-mirror-login]').count()) {
    assert.equal(await page.evaluate(()=>!!window.VS?.Cloud),false);
    assert.equal(await page.locator('script[src*="/games/account.js"]').count(),0);
    assert.equal(await page.evaluate(()=>window.VS.Leaderboard.canSubmit()),false);
    assert.equal(await page.evaluate(()=>localStorage.getItem('fixture-progress')),'preserved');
    await expectLogin('/games/vampire-survivors/','[data-mirror-login]');
    await page.goto(origin+'/games/vampire-survivors/');
    await expectLogin('/games/vampire-survivors/','.lb-link');
  }
  await page.goto(origin+'/games/zombie-survival/');
  await page.click('#btn-menu');
  await expectLogin('/games/zombie-survival/','button[onclick*="V4Account.open("]');
  assert.deepEqual(forbidden,[]);
  assert(publicScores.has('racing3d') && publicScores.has('vampire-survivors'));
  await page.goto(origin + '/not-a-real-page/');
  assert.match(await page.title(), /404/);
  await page.goto(origin + '/login/?next=%2Faccount%2F');
  await page.waitForURL('https://bobbycn.cc/login/**');
  assert.equal(new URL(page.url()).searchParams.get('next'), '/account/');
  for (const route of ['/', '/games/']) {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(origin + route);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 2), false);
  }
  assert.deepEqual(retired, []);
  results.push({ host, passed: true, errors, missing, retired });
  assert.deepEqual(errors, []);
  assert.deepEqual(missing, []);
  await context.close();
} finally {
  await browser.close();
  await writeFile(join(output, 'results.json'), JSON.stringify(results, null, 2));
}
console.log(JSON.stringify(results, null, 2));
