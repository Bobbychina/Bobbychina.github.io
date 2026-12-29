const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const item = slug => ({slug,title:'Title & example',summary:'同标题',date:'2026-12-27'});
(async () => {
  const browser = await chromium.launch({executablePath:process.env.BROWSER_EXE});
  try {
    for (const [file,width] of [['index.html',390],['index.html',1366],['index.next.html',390],['portal.index.html',390]]) {
      const page = await browser.newPage({viewport:{width,height:840}});
      page.setDefaultTimeout(4000);
      let posts = [item('new')];
      await page.route('**/*', route => {
        const path = new URL(route.request().url()).pathname;
        if (path==='/posts/latest.json') return route.fulfill({json:posts,status:posts===null?503:200});
        const local = path==='/' ? 'index.html' : path.slice(1);
        if (/^(index(\.next)?\.html|portal\.index\.html|assets\/[\w.-]+\.(css|js)|i18n\/i18n\.js)$/.test(local) && fs.existsSync(local))
          return route.fulfill({path:local});
        return route.abort();
      });
      const bookmark=file==='index.html'?'':file+'?lang=zh-CN#writing';
      await page.goto('https://bobbycn.cc/'+bookmark);
      if(bookmark)await page.waitForURL('https://bobbycn.cc/?lang=zh-CN#writing');
      const rows = page.locator('[data-latest-posts] a');
      await rows.first().waitFor();
      const first = await rows.first().getAttribute('href');
      assert.equal(first,'/posts/new/');
      assert.equal(await rows.locator('time').innerText(),'2026-12-27');
      const stamp = page.locator('.intro-actions [data-latest-date]');
      assert.equal(await stamp.innerText(),'2026-12-27');
      assert.equal(await stamp.getAttribute('datetime'),'2026-12-27');
      assert.equal(await rows.locator('p').count(),0);
      console.log(file,width,first);
      posts = [null,item('../'),item('https://example.com/posts/bad/'),...['a','b','c','d'].map(item)];
      await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
      await page.waitForSelector('[data-latest-posts] a[href="/posts/c/"]');
      assert.equal(await rows.count(),3);
      posts = [{...item('undated'),date:null},item('older')];
      await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
      await page.waitForSelector('[data-latest-posts] a[href="/posts/undated/"]');
      assert.ok(await stamp.isHidden());
      posts = [item('back')];
      await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
      await stamp.waitFor({state:'visible'});
      posts = null;
      await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
      await rows.first().waitFor({state:'detached'});
      assert.ok(await stamp.isHidden());
      assert.equal(await stamp.getAttribute('datetime'),null);
      posts = [];
      const retry=page.locator('[data-latest-posts] button');
      await retry.click();
      await retry.waitFor({state:'detached'});
      assert.equal(await rows.count(),0);
      assert.ok(await stamp.isHidden());
      assert(await page.locator('a[href="/posts/"]').count());
      await page.close();
    }
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});
