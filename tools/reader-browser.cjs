// Usage: node tools/reader-browser.cjs /path/to/blog. Only synthetic posts are built.
const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {base,visit,run}=require('./portal-fixture.cjs');

async function read(browser,out,width,lang) {
  const {page,close}=await visit(browser,{viewport:{width,height:760},locale:lang,hasTouch:true},url=>{
    if(url.origin!==base)return false;
    if(url.pathname.startsWith('/posts/')) {
      const file=path.join(out,url.pathname,url.pathname.endsWith('/')?'index.html':'');
      if(fs.existsSync(file))return {path:file};
    }
    if(url.pathname.startsWith('/api/blog/'))return {json:{views:{},total:0,comments:[]}};
  });
  await page.goto(base+'/posts/?lang='+lang);
  const card=page.locator('.journal-entry');
  assert.equal(await card.locator('p').count(),0,'placeholder summary in list');
  await card.locator('.journal-tag').tap();
  assert.match(page.url(),/#tag-short$/);
  assert(await page.locator('.journal-tag:target').evaluate(n=>getComputedStyle(n).outlineStyle!=='none'));
  await card.locator('h3 a').click();
  const url=page.url();
  assert.equal(url,base+'/posts/check/');
  assert.equal(await page.locator('.journal-abstract').count(),0);
  const openers=page.locator('#post article button');
  await openers.nth(2).waitFor();
  assert.equal(await openers.count(),3);
  await openers.first().evaluate(n=>n.scrollIntoView({block:'center'}));
  await page.waitForFunction(()=>document.querySelector('article img').naturalWidth>0);
  const y=await page.evaluate(()=>scrollY);
  assert(y>400);
  const dialog=page.getByRole('dialog');
  const image=dialog.locator('img');
  const zoom=dialog.locator('[data-photo="zoom"]');
  const next=dialog.locator('[data-photo="next"]');
  const count=dialog.locator('[role="status"]');
  await openers.first().tap();
  await dialog.waitFor();
  assert.equal(await count.innerText(),'1 / 3');
  assert.equal(await dialog.locator('figcaption').innerText(),'服务对比');
  await page.waitForFunction(()=>document.querySelector('dialog img').naturalWidth>0);
  const small=await image.boundingBox();
  await zoom.tap();
  const big=await image.boundingBox();
  assert(big.width>small.width && big.width>=await image.evaluate(n=>n.naturalWidth));
  assert(await image.evaluate(n=>{const box=n.parentElement; box.scrollLeft=130; return box.scrollLeft>0;}));
  await next.tap();
  assert.equal(await count.innerText(),'2 / 3');
  assert.equal(await dialog.locator('figcaption').isVisible(),false,'generic alt must not become a caption');
  assert.equal(await zoom.getAttribute('aria-pressed'),'false');
  await page.keyboard.press('ArrowRight');
  assert.equal(await count.innerText(),'3 / 3');
  await page.keyboard.press('ArrowLeft');
  assert.equal(await count.innerText(),'2 / 3');
  await page.goBack();
  await dialog.waitFor({state:'hidden'});
  await page.waitForFunction(y=>Math.abs(scrollY-y)<2,y);
  assert.equal(page.url(),url);
  assert(await openers.first().evaluate(n=>n===document.activeElement));
  await page.goForward();
  await dialog.waitFor();
  assert.equal(await count.innerText(),'2 / 3');
  await page.keyboard.press('Escape');
  await dialog.waitFor({state:'hidden'});
  await openers.first().focus();
  await page.keyboard.press('Enter');
  await dialog.locator('[data-photo="close"]').tap();
  await dialog.waitFor({state:'hidden'});
  await page.goBack();
  await page.waitForURL('**/posts/**#tag-short');
  if (width===360) {
    await page.route('**/assets/article-viewer.js*',route=>route.abort());
    await card.locator('h3 a').click();
    await page.locator('#post article img').first().scrollIntoViewIfNeeded();
    await page.waitForFunction(()=>document.querySelector('article img').naturalWidth>0);
    assert.equal(await openers.count(),0);
    assert.equal(await page.locator('#post article img').count(),3);
  }
  await close();
  console.log('PASS',width,lang,'article → zoom/pan → next/keys → back, forward, Escape → same card, scroll',y);
}

run(async browser=>{
  const builder=path.resolve(process.argv[2],'build.mjs');
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'ux-read-'));
  try {
    const out=path.join(folder,'dist');
    const body=Array(16).fill('模拟文章的段落。').join('\n\n');
    const photos=['服务对比','image','数据'].map((label,i)=>'!['+label+'](/assets/games/screens/'+
      ['blacktop-21-1','blockline-1','blockline-2'][i]+'.webp)');
    const header=['---','title: 标题','tags: [short]','summary: 同标题','date: 2026-12-12','---'].join('\n');
    fs.writeFileSync(path.join(folder,'check.md'),[header,body,...photos,body].join('\n\n'));
    execFileSync(process.execPath,[builder,'--posts',folder,'--out',out],{stdio:'pipe'});
    for(const file of ['posts/latest.json','feed.xml'])assert(!fs.readFileSync(path.join(out,file),'utf8').includes('同标题'),file);
    for(const [w,l] of [[320,'en'],[360,'zh-CN'],[1366,'zh-TW']])await read(browser,out,w,l);
  } finally { fs.rmSync(folder,{force:true,recursive:true}); }
}).catch(e=>{console.error(e);process.exitCode=1;});
