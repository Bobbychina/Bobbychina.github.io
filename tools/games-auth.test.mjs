// Browser regression checks with synthetic sessions; no production requests.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'D:/npm-global/node_modules/@playwright/cli/node_modules/playwright');
const root = fileURLToPath(new URL('../', import.meta.url));
const user = { id: 'test-user', sub: 'test-user', username: 'TestPlayer', email: 'player@example.test' };
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png' };

test('game hall uses site session and game authorization consistently', async t => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.BROWSER_EXE || 'C:/Users/lenovo/AppData/Local/Thorium/Application/thorium.exe',
    ...(process.env.AUTH_PROXY ? { proxy: { server: process.env.AUTH_PROXY } } : {}) });
  t.after(() => browser.close());

  async function visit(t, options = {}) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    t.after(() => context.close());
    const page = await context.newPage();
    const errors = [], calls = [];
    let signedIn = options.signedIn !== false;
    let readFailed = options.failRead;
    let rejectProfileDelete = options.realAccount;
    const deletions = [];
    const data = { slot: 'auto', sha256: 'a'.repeat(64), updatedAt: '2026-12-12T00:00:00Z' };
    page.on('pageerror', e => errors.push(e.message));
    await context.addInitScript(({ authorized, user, client, realAccount }) => {
      localStorage.setItem('bobbychina.lang', 'zh-CN');
      if (authorized && !sessionStorage.getItem('fixture-seeded')) {
        localStorage.setItem('siteauth.tokens.v1', JSON.stringify({ [client]: {
          access: 'test-access', refresh: 'test-refresh', exp: Date.now() + 600000, user,
        } }));
        if (realAccount) {
          const legacy = { uid:'legacy', name:'ArcadePlayer', server:true, site:user.sub,
            providers:{}, games:{'zombie-survival':true} };
          localStorage.setItem('dsh.accounts.v1', JSON.stringify({users:{legacy}}));
          localStorage.setItem('dsh.session.v1', JSON.stringify({uid:'legacy',token:'fixture'}));
          localStorage.setItem('dsh.saves.v1.legacy.zombie-survival', JSON.stringify({main:{bytes:10}}));
          localStorage.setItem('dsh.save.v1.legacy.zombie-survival.main', JSON.stringify({data:{level:31}}));
        }
        sessionStorage.setItem('fixture-seeded', 'yes');
      }
    }, { realAccount: options.realAccount, authorized: options.authorized, client: options.client || "bobbycn-games",
      user: options.mismatch ? { ...user, id: "another", sub: "another" } : user });
    await page.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin !== 'https://bobbycn.cc') return route.abort();
      const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
      if (url.pathname.startsWith('/api/')) {
        calls.push(url.pathname);
        if (url.pathname === '/api/deleteAccount' && rejectProfileDelete) {
          rejectProfileDelete = false;
          return json({message:'fixture refusal'}, 503);
        }
        if (url.pathname === '/api/auth/identity/login' && route.request().method() === 'POST') {
          signedIn = true;
          return json({ok:true});
        }
        if (url.pathname.endsWith('/identity/me')) {
          if (options.meDown) return json({}, 503);
          if (options.delay) await new Promise(resolve => setTimeout(resolve, options.delay));
          return json(signedIn ? user : {}, signedIn ? 200 : 401);
        }
        if (url.pathname.endsWith('/clients')) return json({ clients: options.unavailable ? [] : [{ clientId: 'bobbycn-games' }] });
        if (url.pathname.endsWith('/saves')) {
          if (route.request().method() === 'DELETE') {
            deletions.push(Object.fromEntries(url.searchParams));
            return options.conflict ? json({}, 409) : json({ ok: true, removed: 1 });
          }
          if (readFailed) { readFailed = false; return json({}, 503); }
          const slots = deletions.length && !options.conflict ? [] : [data];
          return json({ game: 'zombie-survival', conditionalWrites: !options.oldServer, slots });
        }
        if (url.pathname.endsWith('/logout')) {
          if(options.logoutFailure==='offline') return route.abort();
          if(options.logoutFailure===503) return json({},503);
          if(options.logoutFailure!=='still-active') signedIn=false;
        }
        return json({ ok: true });
      }
      if (url.pathname === '/games/account.js' && options.noBridge) return route.abort();
      if (url.pathname === '/games/account.js' && options.authorized && !options.realAccount) {
        return route.fulfill({ contentType: 'text/javascript', body: `
          var hall = ${options.linkFail ? 'null' : JSON.stringify({ name: user.username, server: true })};
          window.DSHAccount = {
            current: () => hall, onChange() {}, currentUid: () => hall && 'legacy',
            siteIdentity: () => 'test-user', serverInfo: () => ({ loggedIn: true }),
            serverSavesAvailable: async () => !window.legacyMode, serverSaves: () => window.SiteSaves,
            backend: () => window.legacyDisk || 'github',
            cloudSummary: async () => ({ok:true,provider:'github',remote:[{slot:"user's <save>"}]}),
            cloudDelete: async (game,slot) => {window.oldDelete = {game, slot}; return {ok:true};},
            migrateLegacySaves: async () => {window.moves = (window.moves || 0)+1; return {ok:true,note:'done'};},
            signInSite: async () => { window.linkAttempts = (window.linkAttempts || 0) + 1; return { ok: false }; },
            logout: async () => { hall = null; }
          };` });
      }
      if (process.env.AUTH_LIVE === '1') return route.continue();
      try {
        const relative = decodeURIComponent(url.pathname).replace(/^\/+/, '') + (url.pathname.endsWith('/') ? 'index.html' : '');
        const file = path.resolve(root, relative);
        if (!file.startsWith(root) || relative.split('/').some(part => part.startsWith('.'))) return route.abort();
        const body = process.env.AUTH_RELEASE_ROOT
          ? await readFile(path.join(process.env.AUTH_RELEASE_ROOT, relative)).catch(() => readFile(file))
          : await readFile(file);
        return route.fulfill({ contentType: mime[path.extname(file)] || 'application/octet-stream', body });
      } catch { return route.fulfill({ status: 404, body: '' }); }
    });
    await page.goto('https://bobbycn.cc/games/');
    await page.waitForFunction(() => !document.querySelector('#acct-who').textContent.includes('正在读'));
    t.after(() => assert.deepEqual(errors, []));
    return { page, calls, deletions };
  }

  await t.test('Cookie login without grant shows the same user and an authorization action', async t => {
    const { page, calls } = await visit(t, { delay: 100 });
    assert.equal(await page.locator('#meName').textContent(), user.username);
    assert.match(await page.locator('#acct-who').textContent(), /TestPlayer.*已登录/);
    assert.equal(await page.locator('#btn-acct').textContent(), '授权游戏厅');
    assert.match(await page.locator('#acct-prov').textContent(), /授权游戏厅后开启云存档/);
    assert.equal(calls.filter(p => p.endsWith('/identity/me')).length, 1);
    if (process.env.AUTH_SCREENSHOT_DIR) {
      await mkdir(process.env.AUTH_SCREENSHOT_DIR, { recursive: true });
      await page.screenshot({ path: path.join(process.env.AUTH_SCREENSHOT_DIR, 'games-auth-fixed.png') });
    }
    await page.evaluate(() => I18N.set('en'));
    await page.waitForFunction(() => document.querySelector('#btn-acct').textContent === 'Authorize arcade');
    assert.match(await page.locator('#acct-who').textContent(), /Signed in.*TestPlayer/);
    await page.locator('#btn-acct').click();
    await page.waitForURL('**/api/auth/identity/oauth/authorize?**');
    assert.equal(new URL(page.url()).searchParams.get('client_id'), 'bobbycn-games');
  });

  await t.test('guest remains signed out', async t => {
    const { page } = await visit(t, { signedIn: false });
    assert.equal(await page.locator('#meBox').isHidden(), true);
    assert.match(await page.locator('#acct-who').textContent(), /未登录/);
    assert.equal(await page.locator('#btn-acct').textContent(), '用站点账号登录');
  });

  await t.test('games can request account scopes without saves while default authorization stays compatible', async t => {
    const { page } = await visit(t, { signedIn: false });
    const scopes = await page.evaluate(async () => {
      const limited = new URL(await SiteAuth.signIn({ game: 'vampire-survivors', scope: 'openid profile arcade', popup: true }));
      const standard = new URL(await SiteAuth.signIn({ clientId: 'bobbycn-games', popup: true }));
      return { client: limited.searchParams.get('client_id'), limited: limited.searchParams.get('scope'), standard: standard.searchParams.get('scope') };
    });
    assert.equal(scopes.client, 'vampire-survivors');
    assert.equal(scopes.limited, 'openid profile arcade');
    assert.equal(scopes.standard, 'openid profile email saves arcade');
  });

  await t.test('unavailable authorization does not mislabel a Cookie login', async t => {
    const { page } = await visit(t, { unavailable: true });
    assert.match(await page.locator('#acct-who').textContent(), /TestPlayer.*已登录/);
    assert.equal(await page.locator('#btn-acct').isDisabled(), true);
    assert.match(await page.locator('#acct-prov').textContent(), /暂不可用/);
  });

  await t.test('authorization changes immediately update the hall', async t => {
    const { page } = await visit(t, { authorized: true });
    assert.match(await page.locator('#acct-who').textContent(), /已登录 TestPlayer/);
    assert.equal(await page.locator('#btn-acct').textContent(), '账号与云存档');
    await page.evaluate(() => SiteAuth.signOut());
    assert.equal(await page.locator('#btn-acct').textContent(), '授权游戏厅');
    assert.match(await page.locator('#acct-who').textContent(), /TestPlayer.*已登录/);
  });

  await t.test('failed legacy connection stops loading and can retry without another login form', async t => {
    const { page } = await visit(t, { authorized: true, linkFail: true });
    await page.waitForFunction(() => document.querySelector('#acct-who').textContent.includes('连接失败'));
    assert.equal(await page.locator('#btn-acct').isEnabled(), true);
    assert.equal(await page.evaluate(() => window.linkAttempts), 1);
    await page.locator('#btn-acct').click();
    await page.waitForFunction(() => window.linkAttempts === 2);
    assert.equal(await page.locator('#ov').isVisible(), false);
  });

  async function returnToAccount(page) {
    const next = new URL(page.url()).searchParams.get('next');
    assert.equal(next, '/games/#acct');
    await page.fill('#id','fixture-name');
    await page.fill('#pw','synthetic-test-only');
    await page.click('#btn');
    await page.waitForURL('https://bobbycn.cc/games/#acct');
    await page.waitForFunction(() => document.querySelector('#meName')?.textContent.includes('TestPlayer'));
    assert.ok(await page.locator('#acct').evaluate(el=>{
      const rect=el.getBoundingClientRect();
      return rect.height>0 && rect.top>=-1 && rect.bottom<=innerHeight+1;
    }));
  }

  await t.test('guest can use site login with a return path when authorization is offline', async t => {
    const { page } = await visit(t, { signedIn: false, unavailable: true });
    await page.locator('#btn-acct').click();
    await page.waitForURL('**/login/?**');
    await returnToAccount(page);
    assert.equal(await page.locator('#i-name').count(), 0);
  });

  await t.test('a grant from a different game does not authorize the hall', async t => {
    const { page } = await visit(t, { authorized: true, client: 'racing3d' });
    assert.equal(await page.locator('#btn-acct').textContent(), '授权游戏厅');
    assert.equal(await page.evaluate(() => SiteAuth.status('racing3d').signedIn), true);
  });

  await t.test('saved game authorization after Cookie logout cannot reopen old saves', async t => {
    const { page } = await visit(t, { signedIn: false, authorized: true, linkFail: true });
    assert.match(await page.locator('#acct-who').textContent(), /站点未登录/);
    assert.equal(await page.evaluate(() => window.linkAttempts), undefined);
    await page.locator('#btn-acct').click();
    await page.waitForURL('**/login/?**');
    await returnToAccount(page);
  });

  await t.test('a mismatched grant never enters the legacy linking flow', async t => {
    const { page } = await visit(t, { authorized: true, mismatch: true, linkFail: true });
    assert.match(await page.locator('#acct-who').textContent(), /不一致/);
    assert.equal(await page.evaluate(() => window.linkAttempts), undefined);
    assert.equal(await page.locator('#ov').isVisible(), false);
  });

  await t.test('home and account center share the Cookie-only identity and do not read game saves', async t => {
    const { page, calls } = await visit(t);
    await page.goto('https://bobbycn.cc/');
    await page.waitForFunction(() => document.querySelector('#meName').textContent === 'TestPlayer');
    await page.goto('https://bobbycn.cc/account/');
    await page.waitForFunction(() => document.querySelector('#identity').textContent.includes('TestPlayer'));
    assert.equal(await page.locator('#btnOut').isVisible(), true);
    assert.equal(calls.filter(p => p.endsWith('/identity/me')).length, 3);
    assert.equal(calls.some(p => p.endsWith('/saves/summary')), false);
  });

  await t.test('identity API failure is distinguishable from a guest session', async t => {
    const { page } = await visit(t, { meDown: true });
    assert.match(await page.locator('#acct-who').textContent(), /无法确认/);
    await page.goto('https://bobbycn.cc/account/');
    await page.waitForFunction(() => document.querySelector('#identity').textContent.includes('无法确认'));
    assert.equal(await page.locator('#btnOut').isHidden(), true);
  });

  const action = (page, name) => page.locator('#ov [data-hall-action="' + name + '"]').last();
  await t.test('a missing legacy bridge leaves the site identity, retry and privacy dialog usable', async t => {
    const { page } = await visit(t, { authorized: true, noBridge: true });
    assert.equal(await page.locator('#meName').innerText(), user.username);
    assert.match(await page.locator('#acct-who').innerText(), /连接失败/);
    assert.equal(await page.locator('#btn-acct').innerText(), '重试连接');
    await page.locator('.account-details > summary').click();
    await page.locator('.account-details [data-hall-privacy]').click();
    await action(page,'close').click();
    assert.ok(await page.locator('#ov').isHidden());
  });

  await t.test('a failed listing can be retried, cancel keeps a save, and deletion stays on its original provider', async t => {
    const { page, deletions } = await visit(t, { authorized: true, failRead: true });
    await page.locator('#btn-acct').click();
    await action(page,'loadSaves').waitFor();
    assert.match(await page.locator('#saves').innerText(), /未能读取/);
    assert.equal(await action(page,'doMigrate').isDisabled(), true);
    await action(page,'loadSaves').click();
    await action(page,'deleteSave').waitFor();
    await action(page,'doMigrate').click();
    await page.waitForFunction(() => window.moves === 1);
    const messages = [];
    page.once('dialog', d => { messages.push(d.message()); return d.dismiss(); });
    await action(page,'deleteSave').click();
    assert.match(messages[0], /站点云存档.*auto/);
    assert.equal(deletions.length, 0);
    await page.evaluate(() => { window.legacyMode = true; });
    page.once('dialog', d => d.accept());
    await action(page,'deleteSave').click();
    await page.waitForFunction(() => document.querySelector('#saves code')?.textContent.includes("user's"));
    assert.deepEqual(deletions, [{ game: 'zombie-survival', slot: 'auto', expectedSha256: 'a'.repeat(64) }]);
    assert.equal(await page.evaluate(() => window.oldDelete), undefined);
    assert.equal(await page.locator('#saves save').count(), 0);
    await page.evaluate(() => { window.legacyDisk = 'microsoft'; });
    page.once('dialog', d => d.accept());
    await action(page,'deleteSave').click();
    await page.waitForFunction(() => document.querySelector('#mo-bd .msg').textContent.includes('已变化'));
    assert.equal(await page.evaluate(() => window.oldDelete), undefined);
  });

  await t.test('an older API permits viewing saves but does not offer unguarded migration or deletion', async t => {
    const { page } = await visit(t, { authorized: true, oldServer: true });
    await page.locator('#btn-acct').click();
    await page.locator('#saves code').waitFor();
    assert.match(await page.locator('#saves').innerText(), /只能查看/);
    assert.equal(await action(page,'deleteSave').count(), 0);
    assert.equal(await action(page,'doMigrate').isDisabled(), true);
  });

  await t.test('a new cloud revision is reported without retrying delete or switching to the legacy drive', async t => {
    const { page, deletions } = await visit(t, { authorized: true, conflict: true });
    await page.locator('#btn-acct').click();
    page.once('dialog', d => d.accept());
    await action(page,'deleteSave').click();
    await page.waitForFunction(() => document.querySelector('#mo-bd .msg').textContent.includes('已变化'));
    assert.equal(deletions.length, 1);
    assert.equal(await page.evaluate(() => window.oldDelete), undefined);
  });

  await t.test('dialog actions, return, escape and translated privacy links use local handlers', async t => {
    const { page } = await visit(t, { authorized: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('#btn-acct').click();
    await page.locator('#saves code').waitFor();
    assert.equal(await page.locator('#ov [onclick]').count(), 0);
    assert.equal(await page.evaluate(() => ['panel','changePass','privacy','delCloud','closeAcct'].some(k => typeof window[k] === 'function')), false);
    if (process.env.AUTH_SCREENSHOT_DIR) await page.screenshot({path:path.join(process.env.AUTH_SCREENSHOT_DIR,'hall-panel.png')});
    await action(page,'changePass').click();
    assert.ok(await page.locator('#i-old').isVisible());
    await action(page,'panel').click();
    await action(page,'deletePanel').click();
    await action(page,'panel').click();
    await page.keyboard.press('Escape');
    assert.ok(await page.locator('#ov').isHidden());
    assert.ok(await page.locator('#btn-acct').evaluate(el => el === document.activeElement));
    await page.locator('.account-details > summary').click();
    for (const lang of ['zh-CN','en','zh-TW']) {
      await page.evaluate(lang => I18N.set(lang), lang);
      await page.waitForFunction(lang => document.documentElement.lang === lang,lang);
      await page.locator('.account-details [data-hall-privacy]').click();
      assert.ok(await page.locator('#ov').isVisible());
      await action(page,'close').click();
    }
  });

  await t.test('the real hall keeps the site session and site saves separate from a legacy profile removal', async t => {
    const { page, calls, deletions } = await visit(t, {authorized:true, realAccount:true});
    await page.setViewportSize({width:390, height:844});
    await page.evaluate(() => {
      window.DSH_AUTH_CONFIG = {api:location.origin};
    });
    await page.locator('#btn-acct').click();
    await action(page, 'deletePanel').click();
    const dialog = page.locator('#mo-bd');
    assert.match(await dialog.innerText(), /ArcadePlayer/);
    assert.match(await dialog.innerText(), /旧游戏厅服务器/);
    assert.match(await dialog.innerText(), /站点云存档/);
    assert.equal(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1), true);
    await page.locator('#i-del').fill('wrong');
    await action(page, 'doDelete').click();
    await dialog.locator('.msg.err').waitFor({timeout:5000});
    assert.equal(calls.filter(p => p === '/api/deleteAccount').length, 0);
    await page.locator('#i-del').fill('ArcadePlayer');
    await action(page, 'doDelete').click();
    await dialog.locator('.msg.err').waitFor({timeout:5000});
    assert.equal(calls.filter(p => p === '/api/deleteAccount').length, 1);
    assert.equal(await page.evaluate(() => DSHAccount.saveGet('zombie-survival', 'main')?.level), 31);
    if (process.env.AUTH_SCREENSHOT_DIR) await page.screenshot({path:path.join(process.env.AUTH_SCREENSHOT_DIR,'hall-confirm.png')});
    await action(page, 'doDelete').click();
    await page.locator('#i-del').waitFor({state:'detached', timeout:5000});
    assert.match(await dialog.innerText(), /旧服务器和本机删除/);
    assert.equal(await page.evaluate(() => DSHAccount.currentUid()),null);
    assert.equal(await page.evaluate(() => SiteAuth.status('bobbycn-games').signedIn),true);
    assert.equal(calls.filter(p => p === '/api/deleteAccount').length,2);
    assert.equal(calls.some(p => p.endsWith('/logout')),false);
    assert.deepEqual(deletions, []);
  });

  for (const logoutFailure of [503,'offline','still-active']) {
    await t.test('logout must not navigate on '+logoutFailure, async t=>{
      const {page}=await visit(t,{authorized:true,logoutFailure});
      const dialog=page.waitForEvent('dialog',{timeout:5000});
      const click=page.locator('#btnOut').click();
      const notice=await dialog;
      assert.match(notice.message(),/退出/);
      await notice.accept();
      await click;
      assert.equal(await page.evaluate(()=>location.pathname),'/games/');
    });
  }
  await t.test('hosted projects, login controls and failed account sign-out', async t=>{
    const {page}=await visit(t,{logoutFailure:503});
    await page.goto('https://bobbycn.cc/');
    await page.locator('#hosted a[href="/hosted/"]').click();
    await page.waitForURL('**/hosted/');
    for(const {slug} of JSON.parse(await readFile(path.join(root,'hosted/projects.json'),'utf8'))){
      assert.ok(await page.locator('main a[href="/hosted/'+slug+'/"]').isVisible());
    }
    await page.goto('https://bobbycn.cc/login/');
    for(const key of ['id','pw','btn']) assert.ok(await page.locator('#'+key).isVisible());
    await page.goto('https://bobbycn.cc/account/');
    await page.locator('#btnOut').click();
    await page.waitForFunction(()=>document.querySelector('#msg').textContent.includes('退出'));
    assert.equal(await page.evaluate(()=>location.pathname),'/account/');
  });
  await t.test('header logout clears site session and active game authorization', async t => {
    const { page, calls } = await visit(t, { authorized: true });
    await page.locator('#btnOut').click();
    await page.waitForFunction(() => document.querySelector('#acct-who')?.textContent.includes('未登录'));
    assert.equal(await page.locator('#meBox').isHidden(), true);
    assert.equal(await page.evaluate(() => SiteAuth.status().signedIn), false);
    assert.ok(calls.some(p => p.endsWith('/revoke')));
    assert.ok(calls.some(p => p.endsWith('/logout')));
  });
});

test('online zombie game keeps the local save on failed pulls and sends the encrypted version', async t => {
  const browser = await chromium.launch({ headless: true,
    executablePath: process.env.BROWSER_EXE || 'C:/Users/lenovo/AppData/Local/Thorium/Application/thorium.exe' });
  t.after(() => browser.close());
  const context = await browser.newContext({ serviceWorkers: 'block', locale: 'zh-CN' });
  const page = await context.newPage();
  const errors = [], writes = [];
  page.on('pageerror', e => errors.push(e.message));
  const origin = 'https://game.test';
  let downloads = null, fail = false, accountLoads = 0;
  let deleteRequests = 0;
  let confirmDelete;
  const pendingDelete = new Promise(resolve => { confirmDelete = resolve; });
  await context.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.hostname === 'graph.microsoft.com') {
      if (fail) return route.fulfill({ status: 503, json: {} });
      if (request.method() === 'PUT') {
        writes.push(request.postDataJSON());
        return route.fulfill({ json: {} });
      }
      if (url.pathname.endsWith(':/children')) {
        const value = downloads ? [{ name: 'main.json', lastModifiedDateTime: '2099-01-01T00:00:00Z' }] : [];
        return route.fulfill({ json: { value } });
      }
      return route.fulfill({ json: downloads });
    }
    if (url.origin !== origin) return route.abort();
    if (url.pathname === '/api/health') return route.fulfill({json:{ok:true}});
    if (url.pathname === '/api/deleteAccount') {
      deleteRequests++;
      if (deleteRequests === 1) return route.fulfill({status:503,json:{message:'fixture refusal'}});
      await pendingDelete;
      return route.fulfill({json:{ok:true}});
    }
    if (url.pathname.startsWith('/api/')) return route.fulfill({ status: 401, json: {} });
    if (url.pathname === '/games/account.js') accountLoads++;
    const file = path.resolve(root, '.' + url.pathname);
    if (!file.startsWith(root) || request.method() !== 'GET') return route.abort();
    try {
      return await route.fulfill({ contentType: mime[path.extname(file)], body: await readFile(file) });
    } catch { return route.abort(); }
  });
  await page.goto(origin + '/games/zombie-survival/index.html');
  await page.waitForFunction(() => window.V4AccountVault?.status().keyReady, null, { timeout: 10000 });
  assert.equal(accountLoads, 1);
  const game = 'zombie-survival';
  const push = await page.evaluate(async game => {
    const a = window.DSHAccount;
    const providers = { microsoft: { oid: 'mock', access: 'fixture', exp: Date.now() + 600000 } };
    const user = { uid: 'u', name: 'fixture', games: {}, providers };
    localStorage.setItem('dsh.accounts.v1', JSON.stringify({ users: { u: user } }));
    localStorage.setItem('dsh.session.v1', JSON.stringify({ uid: 'u' }));
    const first = a.savePut(game, 'main', {level: 8}, {noServer: true});
    const result = await a.pushAll(game);
    return { ok: result.ok, preserved: first.updatedAt === a.saveInfo(game, 'main').updatedAt };
  }, game);
  assert.deepEqual(push, { ok: true, preserved: true });
  assert.equal(writes.length, 1);
  assert.match(writes[0], /^ZSV2:/);
  await page.evaluate(game => window.DSHAccount.savePut(game, 'main', {level:77}, {noServer:true}), game);
  const pull = () => page.evaluate(async game => {
    const a = window.DSHAccount, result = await a.pullAll(game);
    return {ok:result.ok, level:a.saveGet(game, 'main').level};
  }, game);
  downloads = 'ZSV2:damaged';
  assert.deepEqual(await pull(), {ok:false, level:77});
  downloads = writes[0];
  assert.deepEqual(await pull(), {ok:true, level:8});
  fail = true;
  await page.evaluate(() => window.V4Account.pull());
  await page.locator('#toasts .toast.bad').filter({ hasText: 'HTTP 503' }).waitFor({ timeout: 5000 });
  assert.equal(writes.length, 1);

  await t.test('the in-game dialog waits for a confirmed removal and keeps saves on refusal', async () => {
    await page.evaluate(() => {
      const db = JSON.parse(localStorage.getItem('dsh.accounts.v1'));
      db.users.u.server = true;
      localStorage.setItem('dsh.accounts.v1', JSON.stringify(db));
      localStorage.setItem('dsh.session.v1', JSON.stringify({uid:'u', token:'fixture'}));
      window.DSH_AUTH_CONFIG = {api:location.origin};
      window.V4Account.del();
    });
    const input = page.locator('#acc-del');
    const confirm = page.locator('[onclick="V4Account.doDelete()"]');
    await input.waitFor({timeout:5000});
    assert.match(await page.locator('.modal-bd').filter({has:input}).innerText(), /旧游戏厅服务器/);
    await input.fill('fixture');
    await confirm.click();
    await page.waitForFunction(() => {
      const el = document.querySelector('#acc-del')?.closest('.modal-bd')?.querySelector('#acc-msg');
      return el?.textContent && !el.textContent.includes('正在');
    }, null, {timeout:5000});
    assert.equal(deleteRequests,1);
    assert.equal(await page.evaluate(game => window.DSHAccount.saveGet(game, 'main').level, game), 8);
    const sent = page.waitForRequest('**/api/deleteAccount', {timeout:5000});
    await confirm.click();
    await sent;
    assert.ok(await confirm.isDisabled());
    assert.equal(await page.evaluate(() => window.DSHAccount.currentUid()), 'u');
    confirmDelete();
    await input.waitFor({state:'detached',timeout:5000});
    assert.equal(deleteRequests, 2);
    assert.equal(await page.evaluate(() => window.DSHAccount.currentUid()), null);
    assert.equal(await page.evaluate(game => localStorage.getItem('dsh.save.v1.u.' + game + '.main'), game), null);
    assert.equal(writes.length, 1);
  });
  assert.deepEqual(errors, []);
});
