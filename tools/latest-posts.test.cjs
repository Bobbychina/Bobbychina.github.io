const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const item = slug => '<item><title>Title &amp; example</title><link>https://bobbycn.cc/posts/'+slug+'/</link></item>';
const feed = items => '<rss><channel>'+items+'</channel></rss>';
(async () => {
  const browser = await chromium.launch({executablePath:process.env.BROWSER_EXE});
  try {
    for (const [file,width] of [['index.html',390],['index.html',1366],['index.next.html',390]]) {
      const page = await browser.newPage({viewport:{width,height:840}});
      page.setDefaultTimeout(4000);
      let xml = process.env.FEED || feed(item('new'));
      await page.route('**/*', route => {
        const path = new URL(route.request().url()).pathname;
        if (path==='/feed.xml') return route.fulfill({body:xml,contentType:'application/xml'});
        const local = path==='/' ? file : path.slice(1);
        if (/^(index(\.next)?\.html|assets\/[\w.-]+\.(css|js)|i18n\/i18n\.js)$/.test(local) && fs.existsSync(local))
          return route.fulfill({path:local});
        return route.abort();
      });
      await page.goto('https://bobbycn.cc/');
      const rows = page.locator('[data-latest-posts] a');
      await rows.first().waitFor();
      const first = await rows.first().getAttribute('href');
      assert(xml.includes(first));
      console.log(file,width,first);
      xml = feed('<item><title>broken</title><link>https://[</link></item><item><title>bad</title><link>https://example.com/posts/bad/</link></item>'+['a','b','c','d'].map(item).join(''));
      await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
      await page.waitForSelector('[data-latest-posts] a[href="/posts/c/"]');
      assert.equal(await rows.count(),3);
      xml = 'unavailable';
      await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
      await rows.first().waitFor({state:'detached'});
      assert(await page.locator('a[href="/posts/"]').count());
      await page.close();
    }
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});
