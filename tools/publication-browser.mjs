// Invoked by the blog-only Jest fixture with a temporary database and blog-dist.
// Every API write goes to that fixture. All hosts and identities here are synthetic.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import { resolve, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mirrorHost, mirrorHosts } from './mirror-host.mjs';
import { main, verifyArticleRoutes } from './mirror-articles.mjs';

const [base,admin,dist,mirror]=process.argv.slice(2);
assert(/^http:\/\/127\.0\.0\.1:\d+$/.test(base));
const root=fileURLToPath(new URL('../',import.meta.url));
const serve=await mirrorHost(mirror);
await verifyArticleRoutes(mirror);
const slug='Mirror-Lifecycle42';
const post='/posts/'+slug+'/';
const browser=await createRequire(import.meta.url)('playwright').chromium.launch({
  executablePath:process.env.BROWSER_EXE,args:['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']
});
const errors=[];
let image, commentGate;

async function session(author=false) {
  const ctx=await browser.newContext({viewport:{width:author?1320:390,height:844},serviceWorkers:'block'});
  ctx.setDefaultTimeout(8500);
  await ctx.route('**/*',async route=>{
    const req=route.request(), url=new URL(req.url()), path=url.pathname;
    if (url.hostname==='challenges.cloudflare.com')return route.fulfill({contentType:'application/javascript',
      body:'window.turnstile={render:()=>0,getResponse:()=>"fixture",reset(){},remove(){}}'});
    if(mirrorHosts.includes(url.hostname)){
      if(path.startsWith('/api/'))return route.fulfill({status:401,json:{}});
      return serve(route,url);
    }
    if(url.origin!==main)return route.abort();
    if(path==='/admin/' && author)return route.fulfill({path:join(admin,'index.html')});
    if(path==='/api/auth/identity/me')return route.fulfill({json:{
      id:author?'fixture':'visitor',username:'test',isOwner:author,status:'active'}});
    if(path.startsWith('/api/blog/') || (author && path.startsWith('/api/admin/blog/'))){
      const headers={...req.headers(),authorization:'Bearer '+(author?'owner':'visitor')};
      const response=await route.fetch({url:base+path+url.search,headers,maxRedirects:0});
      if(path==='/api/blog/comments' && req.method()==='POST' && commentGate){
        const hold=commentGate;
        commentGate=null;
        hold.arrived(await response.json());
        if(hold.lose)return route.abort();
        await hold.resume;
      }
      return route.fulfill({response});
    }
    const published=/^\/(posts\/|media\/|feed\.xml$|sitemap\.xml$)/.test(path);
    const parent=resolve(published?dist:root);
    const file=resolve(parent,'.'+path+(path.endsWith('/')?'index.html':''));
    if(file.startsWith(parent+sep) && existsSync(file) &&
       (published || /^\/(?:assets\/|i18n\/|[^/]*\.(?:js|ico|svg|png)$|$)/.test(path)))
      return route.fulfill({path:file,...(path.endsWith('.xml')?{contentType:'application/xml'}:{})});
    return route.fulfill({status:404,contentType:'text/html',body:'<h1>404</h1>'});
  });
  const page=await ctx.newPage();
  page.on('pageerror',e=>errors.push(e.message));
  return page;
}

async function retryAfterLostReply(page){
  const text=page.locator('.cmt-text'),send=page.locator('.cmt-send');
  await text.fill('来读测试文章');
  await page.waitForFunction(()=>window.turnstile);
  let first;
  for(const lose of [true,false]){
    let signal, release;
    const arrived=new Promise(resolve=>{signal=resolve});
    commentGate={arrived:signal,lose,resume:new Promise(resolve=>{release=resolve})};
    await send.click();
    const receipt=await Promise.race([arrived,new Promise((_,reject)=>{
      setTimeout(()=>reject(Error('No comment receipt')),6500).unref();
    })]);
    assert.equal(receipt.comment?.body,'来读测试文章',JSON.stringify(receipt));
    if(lose)first=receipt.comment.id;
    else {
      assert.equal(receipt.comment.id,first);
      await text.focus();
      await page.keyboard.press('Control+End');
      await page.keyboard.insertText('补写保留');
    }
    release();
    await page.waitForFunction(()=>!document.querySelector('.cmt-send').disabled);
    assert.equal(await text.inputValue(),lose?'来读测试文章':'补写保留');
  }
  await page.waitForFunction(()=>document.querySelector('#cmt-count').textContent==='1');
  assert.equal(await page.locator('#cmt-list .cmt').count(),1);
}

async function visitorChecks(stage,visible) {
  const live=!!visible;
  for(const host of mirrorHosts){
    const origin='https://'+host;
    const page=await session();
    try{
      await page.goto(origin+'/');
      await page.locator('.tabs a[href="'+main+'/posts/"]').click();
      await page.waitForURL(main+'/posts/');
      assert.equal(await page.locator('a[href="'+post+'"]').count()>0,live);
      const response=page.waitForResponse(r=>r.url().startsWith(main+post));
      await page.goto(origin+post+'?lang=zh-CN#comments',{waitUntil:'commit'});
      assert.equal((await response).status(),live?200:404);
      await page.waitForURL(main+post+'?lang=zh-CN#comments');
      if(live){
        assert((await page.locator('#post').textContent()).includes(visible));
        assert(!(await page.locator('#post').textContent()).includes('unpublished edit'));
        const photo=page.locator('#post img[src="'+image+'"]');
        await photo.scrollIntoViewIfNeeded();
        await photo.evaluate(el=>el.decode());
        if(stage==='publish' && host===mirrorHosts[0])await retryAfterLostReply(page);
      } else assert.equal(await page.locator('#post').count(),0);
      const result=await page.evaluate(async ({slug,image,post})=>{
        const [index,media,xml,map,comments]=await Promise.all([
          '/posts/latest.json',image,'/feed.xml','/sitemap.xml','/api/blog/comments?slug='+slug
        ].map(path=>fetch(path)));
        const xmlDoc=new DOMParser().parseFromString(await xml.text(),'application/xml');
        return [(await index.json()).some(row=>row.slug===slug),media.status,
          !!xmlDoc.querySelector('rss') && [...xmlDoc.querySelectorAll('item link')].some(el=>el.textContent===location.origin+post),
          (await map.text()).includes(post),(await comments.json()).total];
      },{slug,image,post});
      assert.deepEqual(result,[live,live?200:404,live,live,live?1:0],host+' '+stage);
      await page.goto(origin+'/feed.xml',{waitUntil:'commit'});
      if(host===mirrorHosts[0]){
        const link=page.locator('rss item link');
        await link.first().waitFor({state:'attached'});
        assert.equal(await link.count(),1);
        assert.equal(await link.textContent(),main+'/feed.xml');
        await page.goto(await link.textContent());
      }
      await page.waitForURL(main+'/feed.xml');
      await page.locator('rss channel').waitFor({state:'attached'});
      assert.equal((await page.locator('rss item link').allTextContents()).includes(main+post),live);
      console.log('PASS',stage,host,'article, media, index, comments, RSS and sitemap');
    }finally{await page.context().close();}
  }
}

try{
  const desk=await session(true);
  desk.on('dialog',d=>d.accept());
  await desk.goto(main+'/admin/');
  await desk.fill('#fTitle',slug);
  await desk.click('.post-settings summary');
  await desk.fill('#fSlug',slug);
  await desk.click('.post-settings summary');
  await desk.locator('#richBody').fill('original draft');
  const png=await desk.evaluate(()=>{
    const canvas=document.createElement('canvas');
    canvas.width=960;canvas.height=510;
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#31699c';ctx.fillRect(0,0,960,510);
    return canvas.toDataURL().split(',')[1];
  });
  const [picker]=await Promise.all([desk.waitForEvent('filechooser'),desk.click('#btnImage')]);
  await picker.setFiles({name:'fixture.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
  await desk.waitForFunction(()=>document.querySelector('#fBody').value.includes('/media/desk/'));
  image=(await desk.inputValue('#fBody')).match(/\/media\/desk\/[a-f0-9]+\.png/)[0];
  async function submit(option,content){
    await desk.bringToFront();
    await desk.locator('#accountCheck').waitFor({state:'hidden'});
    if(!await desk.isVisible('#fBody'))await desk.click('#btnSource');
    await desk.fill('#fBody',content+'\n\n![fixture]('+image+')');
    await desk.selectOption('#fDraft',option);
    const [response]=await Promise.all([
      desk.waitForResponse(r=>r.url().endsWith('/api/admin/blog/posts')&&r.request().method()==='POST'),
      desk.click('#btnSave')
    ]);
    assert.equal(response.status(),201);
    const {post:saved,build}=await response.json();
    assert.equal(saved.slug,slug);
    if(build)assert.equal(build.ok,true);
    await desk.waitForFunction(()=>!document.querySelector('#btnSave').disabled);
    return saved;
  }
  assert.equal((await submit('1','original draft')).draft,true);
  await visitorChecks('draft',null);
  await submit('0','first edition');
  await visitorChecks('publish','first edition');
  assert.equal((await submit('private','unpublished edit')).status,'revision');
  await visitorChecks('private','first edition');
  await submit('0','second edition');
  await visitorChecks('republish','second edition');
  assert.equal((await submit('1','archive only')).draft,true);
  await visitorChecks('withdraw',null);
  assert(!existsSync(join(dist,'posts',slug,'index.html')));
  assert(!existsSync(join(dist,image)));
  assert(!readFileSync(join(dist,'feed.xml'),'utf8').includes(post));
  await verifyArticleRoutes(mirror);
  assert.deepEqual(errors,[]);
  console.log('PASS published, revised and withdrawn on both mirrors');
}finally{await browser.close();}
