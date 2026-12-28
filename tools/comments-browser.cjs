// Pass one article HTML file built by the independent blog renderer with synthetic data.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {chromium}=require('playwright');
const article=fs.readFileSync(process.argv[2],'utf8');
const host='https://bobbycn.cc';
const slug=article.match(/data-slug="([^"]+)"/)[1];
const origin=host+'/posts/'+slug+'/';

async function check(browser,width) {
  const page=await browser.newPage({viewport:{width,height:800}});
  const errors=[],writes=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(5000);
  let identity=200, unavailable=false, delayed, lose=false;
  const replies=Array.from({length:51},(_,n)=>({id:'old'+n,body:'Old '+n,author:'Reader',createdAt:'2026-12-22'}));
  await page.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname;
    if(url.hostname==='challenges.cloudflare.com'){
      if(unavailable)return route.abort();
      return route.fulfill({contentType:'text/javascript',body:
        'window.turnstile={render:()=>0, getResponse:()=>"fixture", remove(){}, reset(){}};'});
    }
    if(url.origin!==host)return route.abort();
    if(path==='/posts/'+slug+'/')return route.fulfill({contentType:'text/html; charset=utf-8',body:article});
    if(path==='/api/auth/identity/me')return route.fulfill({status:identity,json:{id:'test',username:'fixture'}});
    if(path==='/api/blog/view')return route.fulfill({json:{views:3}});
    if(path==='/api/blog/comments'){
      if(req.method()==='GET'){
        const start=Number(url.searchParams.get('skip'))||0;
        return route.fulfill({json:{slug,comments:replies.slice(start,start+50),total:replies.length}});
      }
      const data=req.postDataJSON();
      writes.push(data);
      if(delayed)await delayed;
      if(data.body==='冷却拒绝')return route.fulfill({status:400,json:{message:'冷却中'}});
      const prior=replies.find(item=>data.requestId && item.id===data.requestId);
      const comment=prior||{id:data.requestId||'old-form',body:data.body,author:'Test',createdAt:'2026-12-26'};
      if(!prior)replies.unshift(comment);
      if(lose)return route.abort();
      return route.fulfill({json:{comment}});
    }
    if(/^\/(i18n|assets)\/[\w.-]+\.(js|css)$/.test(path) && fs.existsSync('.'+path))return route.fulfill({path:'.'+path});
    return route.abort();
  });
  try{
    await page.goto(origin);
    const ta=page.locator('.cmt-text');
    const send=page.locator('.cmt-send');
    const once=()=>page.waitForFunction(()=>!document.querySelector('.cmt-send').disabled);
    const ready=()=>page.waitForFunction(()=>window.turnstile);
    await ready();
    const cdp=await page.context().newCDPSession(page);
    const cases=['append','edit','paste','same-prefix','ime','erase','ime-cancel','unchanged'];
    for(const change of cases){
      const old='一条反馈'+change;
      const n=writes.length;
      let release;
      delayed=new Promise(done=>{release=done});
      await ta.fill(old);
      const sent=page.waitForRequest(r=>r.method()==='POST'&&r.url().endsWith('/comments'));
      await send.click();
      await sent;
      await page.evaluate(()=>document.querySelector('.cmt-form').requestSubmit());
      let expected='';
      if(change==='append'){
        await ta.focus();
        await page.keyboard.press('Control+End');
        expected='，还有一句补充。';
        await page.keyboard.insertText(expected);
      } else if(change==='same-prefix'){
        expected=old+'。这是本文替代稿';
        await ta.focus();
        await page.keyboard.press('Control+a');
        await page.keyboard.insertText(expected);
      } else if(change==='erase'){
        await ta.focus();
        await page.keyboard.press('Control+End');
        await page.keyboard.insertText('B');
        await page.keyboard.press('Backspace');
      } else if(change.startsWith('ime')){
        expected=change==='ime'?'拼音':'';
        await ta.focus();
        await page.keyboard.press('Control+End');
        await cdp.send('Input.imeSetComposition',{text:'pin',selectionStart:3,selectionEnd:3});
      } else if(change==='edit'){
        expected='改了开头。'+old;
        await ta.fill(expected);
      } else if(change==='paste'){
        expected='粘贴第一行\n粘贴第二行';
        await ta.focus();
        await page.keyboard.press('Control+a');
        await page.keyboard.insertText(expected);
      }
      const ack=page.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/comments'));
      release();
      await (await ack).finished();
      if(change.startsWith('ime')){
        await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
        assert(await send.isDisabled());
        if(expected)await cdp.send('Input.insertText',{text:expected});
        else await cdp.send('Input.imeSetComposition',{text:'',selectionStart:0,selectionEnd:0});
      }
      delayed=null;
      await once();
      assert.equal(await ta.inputValue(),expected,'reply erased '+change);
      assert.equal(writes.length,n+1);
      assert.equal(writes[n].body,old);
      assert.equal(writes[n].slug,slug);
      if(change==='append')assert.equal(await ta.evaluate(e=>e.selectionStart),expected.length);
    }
    const count=replies.length;
    lose=true;
    await ta.fill('一次提交');
    await send.click();
    await once();
    assert.equal(await ta.inputValue(),'一次提交');
    lose=false;
    const uncertain=writes.at(-1).requestId;
    page.once('dialog',d=>d.accept());
    await ta.fill('冷却拒绝');
    await send.click();
    await once();
    assert.equal(await ta.inputValue(),'冷却拒绝');
    await ta.fill('一次提交');
    await send.click();
    await once();
    assert(writes.at(-1).requestId);
    assert.equal(uncertain,writes.at(-1).requestId);
    assert.equal(replies.length,count+1);
    assert.equal(await ta.inputValue(),'');
    await page.waitForFunction(n=>document.querySelector('#cmt-count').textContent===String(n),replies.length);
    assert.match(await page.textContent('#toc a[href="#comments"]'),new RegExp(String(replies.length)));
    replies.unshift({id:'newest',author:'other',body:'changed while reading',createdAt:'2026-12-28'});
    await page.click('#cmt-more');
    await page.waitForFunction(n=>document.querySelectorAll('.cmt').length===n,replies.length);
    identity=503;
    await page.reload();
    await page.waitForSelector('#cmt-account-retry');
    assert.equal(await page.locator('.cmt-login a').count(),0);
    identity=401;
    await page.click('#cmt-account-retry');
    await page.waitForSelector('.cmt-login a');
    const target=await page.locator('.cmt-login a').getAttribute('href');
    assert.equal(new URL(target,host).searchParams.get('next'),'/posts/'+slug+'/#comments');
    identity=200;
    unavailable=true;
    await page.reload();
    await ta.fill('验证重试草稿');
    await page.waitForSelector('#cmt-verify-retry');
    unavailable=false;
    await page.click('#cmt-verify-retry');
    await ready();
    assert.equal(await ta.inputValue(),'验证重试草稿');
    identity=401;
    await send.click();
    await page.waitForSelector('.cmt-form a[href^="/login/"]');
    assert.equal(await ta.inputValue(),'验证重试草稿');
    assert.equal(writes.length,cases.length+3);
    assert.deepEqual(errors,[]);
    console.log('PASS comments',width,'append, edit, paste, duplicate, pagination, identity, verification');
  } finally {await page.close();}
}
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.BROWSER_EXE});
  try {for(const width of [360,1440])await check(browser,width);}
  finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
