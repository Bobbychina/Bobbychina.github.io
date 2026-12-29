// Real racing client with deterministic replies. No league entries or account requests leave the browser.
const assert=require('node:assert/strict');
const {base,visit,run}=require('./portal-fixture.cjs');

async function check(browser,width,lang) {
  let outcome='failure', release, reads=0, writes=0;
  const {page,close}=await visit(browser,{viewport:{width,height:800},locale:lang},async (url,request)=>{
    if (process.argv[2] && url.pathname==='/games/racing3d/') return {path:process.argv[2]};
    if(url.pathname==='/api/score') {
      if(request.method()==='POST') {
        writes++;
        return writes===1?{status:503,json:{error:'unavailable'}}:{json:{ok:true,rank:2,best:{lap:95111}}};
      }
      reads++;
      if(outcome==='hold') {
        await new Promise(resolve=>release=resolve);
        return {json:{list:[]}};
      }
      if(outcome==='failure') return {status:503,json:{error:'unavailable'}};
      if(outcome==='offline') return false;
      if(outcome==='invalid') return {json:{ok:false,list:[]}};
      if(outcome==='wrongTrack') return {json:{ok:true,track:'other',list:[]}};
      if(outcome==='badRow') return {json:{list:[null]}};
      const list=outcome==='empty'?[]:[{name:'Test Driver',lap:90000,speed:157,total:185211}];
      return {json:{ok:true,game:'racing3d',track:url.searchParams.get('track'),list,updatedAt:'2026-12-28T00:00:00Z'}};
    }
    if(url.pathname.includes('/api/ghost'))return {status:404,json:{}};
  });
  page.setDefaultTimeout(15000);
  const path=base+'/games/racing3d/?lang='+lang;
  await page.goto(path+'#board');
  const panel=page.locator('#cardBoard');
  await panel.waitFor();
  const settle=()=>page.waitForFunction(()=>['err','offline','ok'].includes(RACEGAME.Online.state));
  const rows=page.locator('#lbList');
  const refresh=async state=>{
    outcome=state;
    const record=reads;
    await page.locator('#btnLbRefresh').click();
    await settle();
    assert(reads>record);
  };
  await settle();
  assert.equal(await page.evaluate(()=>RACEGAME.Online.state),'err');
  assert.equal(await rows.textContent(),'','failed read presented as an empty board');
  assert((await page.locator('#lbInfo').innerText()).includes(await page.evaluate(()=>I18N.t('racing.copy.e97da524dbff').trim())));
  const name=page.locator('#lbName');
  await name.fill('Pending driver');
  await refresh('empty');
  assert.equal(await name.inputValue(),'Pending driver');
  assert(await rows.locator('td[colspan]').isVisible());
  assert.equal(await page.locator('#lbInfo .dim').count(),0);
  assert.equal(await page.locator('#lbHud').textContent(),await page.evaluate(()=>I18N.t('racing.panel.empty')));
  await refresh('ok');
  assert((await rows.innerText()).includes('Test Driver'));
  await refresh('offline');
  assert.equal(await rows.textContent(),'');
  assert.equal(await page.evaluate(()=>RACEGAME.Online.state),'offline');
  for (const kind of ['invalid','badRow','wrongTrack']) {
    await refresh(kind);
    assert.equal(await rows.textContent(),'');
    assert.notEqual(await page.evaluate(()=>RACEGAME.Online.state),'ok');
  }
  // Observe the request before the click. On a software renderer the next click
  // can finish after the game has already cancelled this read at its deadline.
  outcome='hold';
  const held=page.waitForRequest(r=>r.method()==='GET' && r.url().includes('/api/score?'));
  await page.locator('#btnLbRefresh').click();
  await page.waitForFunction(()=>RACEGAME.Online.state==='loading');
  assert.equal(await rows.textContent(),'');
  assert.equal(typeof release,'function');
  const old=await held;
  try { await refresh('ok'); } finally { release(); }
  const response=await old.response();
  if (response) {
    assert.equal(response.status(),200);
    await response.finished();
  } else {
    assert.equal(old.failure()?.errorText,'net::ERR_ABORTED');
    console.log('The browser cancelled the slow request before delivery');
  }
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  assert((await rows.innerText()).includes('Test Driver'),'late empty reply replaced fresh board');
  await page.locator('#btnLbClose').click();
  await panel.waitFor({state:'hidden'});
  assert.equal(new URL(page.url()).hash,'');
  assert.equal(new URL(page.url()).search,'?lang='+lang);
  assert.equal(await name.count(),0);
  await page.reload();
  await page.waitForFunction(()=>window.RACEGAME && RACEGAME.Online.state==='ok');
  assert.equal(await panel.isVisible(),false);
  await page.evaluate(()=>{location.hash='board';});
  await panel.waitFor();
  await page.keyboard.press('l');
  await panel.waitFor({state:'hidden'});
  assert.equal(new URL(page.url()).hash,'');
  assert.equal(writes,0);
  // Only the synthetic fixture enters the post-race path.
  await page.evaluate(async()=>{
    const R=RACEGAME;
    window.DSHAccount={current:()=>({name:'Player'}),sessionToken:()=>'test-only'};
    Object.assign(R.G.player,{bestLap:95.111,topSpeed:40,finishTime:198});
    await R.onlineAfterRace();
  });
  const retry=page.locator('#btnResLbRetry');
  assert.equal(await retry.count(),1);
  await retry.evaluate(b=>b.click());
  await page.waitForSelector('#btnResLbShow',{state:'attached'});
  assert.equal(writes,2);
  assert.equal(await panel.isVisible(),false);
  // The read started after the POST must win, even if it completes last.
  const winners=await page.evaluate(async()=>{
    const R=RACEGAME;
    const original=window.fetch;
    const send=()=>R.onlineSubmit({lap:91,total:198,speed:150});
    const render=async name=>new Response(JSON.stringify({ok:true,list:[{name,lap:91000}]}));
    try {
      const pending=[];
      window.fetch=async (url,opts)=>String(url).includes('/api/score')?
        new Promise(resolve=>pending.push(resolve)):original(url,opts);
      // This race must run even if the real request above was cancelled.
      // Start both reads in one task and explicitly deliver the stale empty list last.
      const slowRead=R.onlineFetchBoard(), freshRead=R.onlineFetchBoard();
      pending.pop()(await render('Fresh'));
      await freshRead;
      pending.shift()(new Response(JSON.stringify({list:[]})));
      await slowRead;
      if (R.Online.board[0]?.name!=='Fresh' || R.Online.state!=='ok')
        throw Error('Late empty result overwrote a newer confirmed read');
      const post=send(), read=R.onlineFetchBoard();
      pending.shift()(await render('Old'));
      await post;
      pending.shift()(await render('New'));
      await read;
      const first=R.Online.board[0].name;
      const wrong=R.onlineAfterRace();
      pending.shift()(new Response(JSON.stringify({ok:true,rank:9,best:{lap:42000},track:'other-track',list:[{name:'Wrong',lap:92000}]})));
      await wrong;
      const second=R.Online.board[0].name;
      const unconfirmed=!!document.querySelector('#btnResLbRetry') && R.Online.lastRank===0 &&
        !document.querySelector('#resLb').textContent.includes('42');
      const before=R.onlineFetchBoard(), after=send();
      pending.pop()(await render('Latest'));
      await after;
      pending.pop()(await render('Late'));
      await before;
      return [first,second,R.Online.board[0].name,unconfirmed];
    } finally {window.fetch=original;}
  });
  assert.deepEqual(winners,['New','New','Latest',true]);
  await close();
  console.log('PASS',width,lang,'error/empty/scores/offline/invalid/late, form, close/reload/key and one upload retry');
}

run(async browser=>{
  await check(browser,360,'zh-CN');
  await check(browser,1366,'en');
}).catch(e=>{console.error(e);process.exitCode=1;});
