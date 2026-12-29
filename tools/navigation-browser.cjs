const assert=require('node:assert/strict');
const {base,run,visit}=require('./portal-fixture.cjs');

const labels={
  'zh-CN':['赞助','返回首页','古诗词意象研习'],
  'zh-TW':['贊助','返回首頁','古詩詞意象研習'],
  en:['Support','Back home','Explore imagery in classical Chinese poetry']
};
async function walk(browser,width,lang,dark) {
  const height=width===320?640:800;
  const {page:p,close}=await visit(browser,{viewport:{width,height},hasTouch:true},url=>{
    if(url.pathname==='/posts/latest.json')return {json:[{title:'Synthetic',slug:'synthetic',date:'2026-12-28'}]};
  });
  const [sponsor,home,description]=labels[lang];
  const checkNav=async()=>{
    const links=p.locator('.tabs a');
    const items=await links.evaluateAll(nodes=>nodes.map(el=>{
      const r=el.getBoundingClientRect();
      const hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
      return {title:el.innerText,visible:r.left>=0&&r.right<=innerWidth&&el.contains(hit)};
    }));
    assert.equal(new Set(items.map(i=>i.title)).size,6);
    assert.equal(items.length,6);
    assert.equal(items.at(-1).title,sponsor);
    assert.ok(items.every(i=>i.visible),JSON.stringify(items));
    assert.equal(await p.locator('html').getAttribute('data-theme'),dark?'dark':'light');
  };
  const tap=selector=>p.locator(selector).tap();
  await p.goto(base+'/');
  await tap('[data-i18n-switch] [aria-label="'+lang+'"]');
  await p.waitForFunction(code=>document.documentElement.lang===code,lang);
  if(dark)await tap('#btnTheme');
  await checkNav();
  await p.waitForSelector('[data-latest-date]');
  const actionRects=await p.locator('.intro-actions a').evaluateAll(nodes=>nodes.map(el=>{
    const r=el.getBoundingClientRect();
    return {top:Math.round(r.top),height:r.height,inside:r.bottom<=innerHeight&&r.right<=innerWidth};
  }));
  assert.equal(actionRects.length,3);
  assert(actionRects.every(i=>i.inside&&i.height>=44),JSON.stringify(actionRects));
  for (const selector of ['.section-heading .text-link','.project-card h3 a','.project-bottom a']) {
    assert.ok(await p.locator(selector).evaluateAll(ns=>ns.length>0&&ns.every(n=>n.getBoundingClientRect().height>=44)),selector);
  }
  assert.equal(await p.locator('.project-card').first().locator('h3 a').getAttribute('href'),'/p2p/?from=home');
  const stock=p.locator('.project-card').nth(1);
  assert.match(await stock.locator('.project-bottom a').getAttribute('href'),/^https:\/\/github.com\//);
  await tap('.tabs a[href="/#about"]');
  await p.waitForSelector('.tabs a[href="/#about"].on[aria-current="location"]');
  assert.equal(await p.locator('.tabs [aria-current]').count(),1);
  assert.equal(new URL(p.url()).hash,'#about');
  await tap('#hosted .text-link');
  await p.waitForURL(base+'/hosted/');
  await checkNav();
  assert.equal(await p.locator('.tabs [aria-current]').count(),0);
  assert.equal(await p.locator('#hosted .text-link').innerText(),home);
  assert.deepEqual(await p.locator('#hosted h3').allInnerTexts(),['诗境','Varkhaal','彩陶罐']);
  assert.equal(await p.locator('.writing-row p').first().innerText(),description);
  await tap('#hosted .text-link');
  await p.waitForURL(base+'/');
  await p.waitForSelector('.tabs a[href="/"].on[aria-current="page"]');
  await tap('.intro-actions a[href="/status/"]');
  await p.waitForURL(base+'/status/');
  assert.equal(await p.locator('html').getAttribute('data-theme'),dark?'dark':'light');
  await p.waitForSelector('#refresh:enabled');
  assert.equal(await p.locator('html').getAttribute('lang'),lang);
  assert.equal(await p.locator('header a:last-child').innerText(),lang==='en'?'Back home':lang==='zh-TW'?'返回首頁':'返回主页');
  assert.equal(await p.innerText('#summary'),lang==='en'?'Status unavailable':lang==='zh-TW'?'狀態暫不可用':'状态暂不可用');
  await tap('header a:last-child');
  await p.waitForURL(base+'/');
  assert.equal(await p.locator('html').getAttribute('lang'),lang);
  await tap('.project-card:first-child h3 a');
  await p.waitForURL(base+'/p2p/?from=home');
  for(const alias of ['index.next.html','portal.index.html']) {
    await p.goto(base+'/'+alias+'?lang='+lang+'#about');
    await p.waitForURL(base+'/?lang='+lang+'#about');
    await p.waitForSelector('.tabs a[href="/#about"].on');
  }
  await close();
  console.log('PASS',width,lang,dark?'dark':'light','nav, about, hosted, status, tool, bookmarks, actions y',actionRects.map(i=>i.top));
}

run(async browser=>{
  for(const row of [[320,'en',false],[360,'en',true],[360,'zh-CN',false],[390,'zh-TW',true],[1366,'en',false]])await walk(browser,...row);
}).catch(err=>{console.error(err);process.exitCode=1;});
