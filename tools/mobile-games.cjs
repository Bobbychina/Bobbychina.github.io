const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const base='https://bobbycn.cc';
const root=path.resolve(__dirname,'..');

async function point(locator,f=.5) {
  return locator.evaluate((e,f)=>{
    const b=e.getBoundingClientRect();
    const x=b.x+b.width*f,y=b.y+b.height/2;
    const target=document.elementFromPoint(x,y);
    return {ok:b.width>=34 && b.height>=32 && b.x>=-1 && b.right<=innerWidth+1 && b.y>=-1&&b.bottom<=innerHeight+1&&e.contains(target),
      y:Math.round(y),x:Math.round(x),hit:target?.textContent?.trim().slice(0,12)};
  },f);
}

async function inspect(browser,width,height,lang){
  const p=await browser.newPage({viewport:{width,height},hasTouch:true,locale:lang,reducedMotion:'reduce'});
  const errors=[];
  p.setDefaultTimeout(5500);
  p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/*',r=>{
    const u=new URL(r.request().url());
    if(u.origin!==base)return r.abort();
    if(u.pathname.startsWith('/api/'))return r.fulfill({status:401,json:{}});
    const file=path.resolve(root,'.'+u.pathname+(u.pathname.endsWith('/')?'index.html':''));
    if(file.startsWith(root+path.sep) && fs.existsSync(file))return r.fulfill({path:file});
    return r.abort();
  });
  try{
    await p.goto(base+'/games/?lang='+lang);
    await p.waitForFunction(l=>window.I18N?.current()===l,lang);
    const ids=await p.locator('.game[id] .store-open').evaluateAll(links=>links.map(a=>a.hash.slice(1)));
    assert.equal(ids.length,11);
    const failures=[];
    const dialog=p.locator('#game-preview');
    for(const id of ids){
      await p.locator('#'+id+' .store-open').tap();
      await dialog.waitFor();
      const btn=dialog.locator('[data-launch="'+id+'"]');
      await btn.waitFor({state:'attached'});
      const launch=await point(btn);
      const inView=await btn.evaluate(el=>{
        const box=el.getBoundingClientRect(), frame=el.closest('dialog').getBoundingClientRect();
        return box.top>=frame.top&&box.bottom<=frame.bottom;
      });
      if(!launch.ok||!inView)failures.push({id,inView,...launch});
      if(!await dialog.evaluate(e=>e.scrollWidth<=e.clientWidth+1))failures.push({id,overflow:true});
      await dialog.locator('.preview-views [data-view=changes]').tap();
      await dialog.locator('.store-history').waitFor();
      await dialog.locator('.preview-close').tap();
      await dialog.waitFor({state:'hidden'});
      await p.waitForFunction(()=>!location.hash);
      await p.waitForFunction(id=>document.activeElement===document.querySelector('#'+id+' .store-open'),id);
    }
    // Observe a real activation without leaving the synthetic hall.
    const first=p.locator('#'+ids[0]+' .store-open');
    await first.focus();
    await p.keyboard.press('Enter');
    await dialog.waitFor();
    const start=dialog.locator('[data-launch]');
    await start.evaluate(el=>el.addEventListener('click',ev=>{
      ev.preventDefault();
      el.dataset.activated=el.dataset.launch;
    },{once:true}));
    if(width<1000)await start.tap();
    else {await start.focus();await p.keyboard.press('Enter');}
    assert.equal(await start.getAttribute('data-activated'),ids[0]);
    await p.keyboard.press('Escape');
    await dialog.waitFor({state:'hidden'});
    await p.waitForFunction(id=>document.activeElement===document.querySelector('#'+id+' .store-open'),ids[0]);
    if(width<=390 || height<=390){
      await p.goto(base+'/games/vampire-survivors/');
      const guide=p.locator('.field-guide summary');
      await p.waitForFunction(l=>window.I18N?.current()===l,lang);
      await p.waitForFunction(()=>window.VS?.Game?.current && !document.querySelector('#startBtn').disabled);
      const button=p.locator('#startBtn');
      assert.equal(await button.innerText(),({'zh-CN':'进入远征','zh-TW':'進入遠征',en:'Start expedition'})[lang]);
      const firstStart=await point(button);
      if(!firstStart.ok)failures.push({firstStart});
      const overflow=await p.evaluate(()=>[...document.querySelectorAll(
        '#panel-start,.camp-title,.camp-main,.camp-map,.camp-route li,.camp-loadout,.mode-choice,.starter-choice')]
        .filter(el=>el.scrollWidth>el.clientWidth+1).map(el=>[el.className,el.scrollWidth-el.clientWidth]));
      if(overflow.length)failures.push({overflow});
      const initial=await guide.boundingBox();
      if(initial.y>=0 && initial.y+initial.height<=height){
        for(const f of [.5,1-12/initial.width]){
          const hit=await point(guide,f);
          if(!hit.ok)failures.push({guideInitial:hit});
        }
      }
      await guide.scrollIntoViewIfNeeded();
      await guide.evaluate(e=>e.scrollIntoView({block:'center'}));
      for(const f of [.35,.5,.88]){
        const pos=await point(guide,f);
        if(!pos.ok)failures.push({guide:pos});
        else {
          await p.touchscreen.tap(pos.x,pos.y);
          await p.waitForFunction(()=>document.querySelector('.field-guide').open);
          await guide.tap();
        }
      }
      assert.equal(await p.evaluate(()=>I18N.current()),lang);
      await p.locator('#site-language [aria-label="zh-TW"]').tap();
      await p.waitForFunction(()=>I18N.current()==='zh-TW');
      assert.equal(await button.innerText(),'進入遠征');
      await button.tap();
      await p.waitForFunction(()=>window.VS?.Game?.current?.state==='playing');
      await p.locator('#pauseBtn').tap();
      await p.waitForFunction(()=>window.VS.Game.current.state!=='playing');
      assert(await p.locator('#pauseRestartBtn').isVisible());
      assert.equal(await p.locator('#pauseRestartBtn').innerText(),'重新開始');
      const pause=p.locator('#pauseInfo');
      const traditional=await pause.innerText();
      assert.match(traditional,/^存活 .+ · 擊殺 \d+ · 等級 \d+$/);
      await p.evaluate(()=>I18N.set('en'));
      await p.waitForFunction(()=>I18N.current()==='en');
      const english=await pause.innerText();
      assert.match(english,/^Survived .+ · Kills \d+ · Level \d+$/);
      assert.deepEqual(english.match(/\d+/g),traditional.match(/\d+/g));
    }
    console.log('CHECK',width,height,lang,'failures',failures.length,JSON.stringify(failures.slice(0,3)));
    assert.deepEqual(errors,[]);
    return failures;
  }finally{await p.close();}
}
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.BROWSER_EXE});
  try{
    const failed=[];
    const phones=[[320,640],[360,800],[390,844]].flatMap(([w,h])=>['zh-CN','en'].map(l=>[w,h,l]));
    for(const args of [...phones,[390,844,'zh-TW'],[844,390,'en'],[640,320,'en'],[1440,900,'zh-CN']])
      failed.push(...await inspect(browser,...args));
    assert.equal(failed.length,0);
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
