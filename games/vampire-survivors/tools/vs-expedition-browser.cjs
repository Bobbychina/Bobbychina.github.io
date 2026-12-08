/* 正常浏览器帧循环的键鼠与触屏冒烟。独立浏览器存档，外部请求关闭。 */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {createServer,home}=require('./vs-expedition-serve.cjs');
const common='D:/npm-global/node_modules/@playwright/cli/node_modules/playwright';
const {chromium}=require(process.env.VS_PLAYWRIGHT||[common,'playwright'].find(p=>{try{return !!require.resolve(p);}catch{return false;}}));
const root='C:/Program Files (x86)/Microsoft/EdgeCore';
const binary=process.env.VS_BROWSER||(fs.existsSync(root)?fs.readdirSync(root).sort((a,b)=>b.localeCompare(a,undefined,{numeric:true})).map(k=>path.join(root,k,'msedge.exe')).find(fs.existsSync):undefined);
const out=process.argv[2]||path.resolve(__dirname,'../review/2026-12-07');
async function benchmark(browser,url,folder) {
  const page=await browser.newPage({viewport:{width:1100,height:720}}),origin=new URL(url).origin;
  try {
    await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
    await page.goto(url);await page.waitForFunction(()=>window.VS?.Game?.current&&VS.Assets.allReady());
    await page.evaluate(fs.readFileSync(path.resolve(__dirname,'../review/2026-12-06/bench.js'),'utf8'));
    const rows=[];
    for(const file of fs.readdirSync(folder)) {
      if(!/^campaign-route-[A-E]-6110[1-5]-240$/.test(file))continue;
      const m=JSON.parse(fs.readFileSync(path.join(folder,file,'run.json'),'utf8'));
      if(m.seed!==61101+'ABCDE'.indexOf(m.id))continue;
      const events=fs.readFileSync(path.join(folder,file,'events.jsonl'),'utf8').trim().split('\n').map(line=>JSON.parse(line));
      for(const e of events.filter(e=>e.benchBefore)){
        const measured=await page.evaluate(args=>window.auditBench(args),e);
        rows.push({run:file,t:e.t,item:e.id,price:e.price,...measured});
      }
    }
    if(!rows.length)throw Error('No sampled purchases');
    fs.writeFileSync(path.join(folder,'bench.jsonl'),rows.map(x=>JSON.stringify(x)+'\n').join(''));
    console.log(rows.length+' paired purchase panels');
  }finally{await page.close();}
}
async function exercise(browser,url,mobile,landscape=false) {
  const ctx=await browser.newContext({viewport:landscape?{width:844,height:390}:mobile?{width:390,height:844}:{width:1280,height:800},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1});
  const errors=[],origin=new URL(url).origin,name=landscape?'landscape':mobile?'mobile':'desktop';
  try {
    await ctx.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
    await ctx.addInitScript(()=>localStorage.setItem('vampire_survivors_save_v1',JSON.stringify({bestTime:3240,endless:{bestTime:777},runs:9,playerSkin:'witch',muted:true})));
    const p=await ctx.newPage();
    p.on('pageerror',e=>errors.push(String(e)));
    await p.goto(url,{waitUntil:'domcontentloaded'});
    await p.waitForFunction(()=>window.VS?.Game?.current && !document.querySelector('#startBtn').disabled && VS.Assets.allReady());
    const state=()=>p.evaluate(()=>VS.Game.current.state);
    const click=selector=>mobile?p.locator(selector).tap():p.locator(selector).click();
    const box=await p.locator('#startBtn').boundingBox();
    assert.ok(box&&box.y>=0&&box.y+box.height<=p.viewportSize().height,'departure in viewport');
    assert.equal(await p.locator('#startBest').innerText(),'--:--');
    assert.ok(await p.evaluate(()=>VS.Game.current.data.muted&&VS.Game.current.data.legacyBestTime===3240));
    await p.screenshot({path:path.join(out,'camp-'+name+'.png')});
    await click('.camp-options summary');
    await p.fill('#expeditionSeed','0');
    assert.ok(await p.locator('#expeditionChallenge option[value="surge"]').isDisabled());
    await click('.camp-options summary');
    if(mobile)await p.selectOption('#startMode','endless');
    await click('#startBtn');
    await p.waitForFunction(()=>VS.Game.current.time>.15);
    assert.equal(await p.evaluate(()=>VS.Game.current.expedition.seed),0);
    const before=await p.evaluate(()=>({x:VS.Game.current.player.x,y:VS.Game.current.player.y}));
    if(mobile){
      const y=landscape?240:530;
      const c=await ctx.newCDPSession(p);
      await c.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:64,y:y}]});
      await c.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:127,y:y+20}]});
      await p.waitForTimeout(260);
      await c.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      await click('#dashBtn');
    }else{
      await p.keyboard.down('KeyD');await p.waitForTimeout(260);await p.keyboard.up('KeyD');
      await p.keyboard.press('Shift');
    }
    assert.ok(await p.evaluate(a=>{let p=VS.Game.current.player;return Math.hypot(p.x-a.x,p.y-a.y)>4&&p.dashCd>0;},before),'movement and dash');
    if(mobile)await click('#shopBtn');else await p.keyboard.press('KeyB');
    assert.equal(await state(),'shop');
    await click('[data-view="supplies"]');
    await p.waitForFunction(()=>!document.querySelector('#expeditionSupply1').disabled);
    const cash=await p.evaluate(()=>VS.Game.current.shop.coins);
    await click('#expeditionSupply1');
    assert.equal(await p.evaluate(()=>VS.Game.current.shop.coins),cash-44);
    assert.ok(await p.locator('#expeditionSupply1').isDisabled());
    await p.screenshot({path:path.join(out,'shop-'+name+'.png')});
    await click('#shopCloseBtn');
    await p.evaluate(()=>{
      const g=VS.Game.current,input=g.deps.input,original=input.getAxis;
      try{
        input.getAxis=()=>({x:Math.cos(g.time*.38),y:Math.sin(g.time*.38)});
        while(g.time<35&&g.state==='playing')VS.Game.step(g,1/60);
      }finally{input.getAxis=original;}
      VS.ExpeditionUI.update(g);
    });
    assert.equal(await state(),'playing');await p.locator('#expeditionChoice0').waitFor({state:'visible'});
    const chosen=await p.evaluate(()=>{let g=VS.Game.current;return g.expedition.offer.choices.findIndex(c=>c.id==='relay');});
    const btn='#expeditionChoice'+chosen;
    assert.ok(await p.locator(btn).evaluate(n=>{const b=n.getBoundingClientRect();return n.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2));}),'route button reachable');
    await p.screenshot({path:path.join(out,'field-'+name+'.png')});
    if(mobile)await click(btn);else await p.keyboard.press(chosen?'KeyH':'KeyG');
    assert.equal(await p.evaluate(()=>VS.Game.current.expedition.mission.id),'relay');
    // 单独验证引灯按钮：将一个存活普通怪放在圈内，人工夹具不计入比赛数据。
    await p.evaluate(()=>{let g=VS.Game.current;VS.Enemies.spawn(g.enemies,VS.Config.ENEMY_TYPES.zombie,g,{x:g.player.x+24,y:g.player.y});g.expedition.nextFlare=0;});
    if(mobile)await click('#flareBtn');else await p.keyboard.press('KeyF');
    assert.ok(await p.evaluate(()=>VS.Game.current.expedition.flares>0));
    if(mobile){
      await click('#pauseBtn');await click('#endEndlessBtn');assert.equal(await state(),'gameover');
      await p.locator('#expeditionResult').waitFor({state:'visible'});assert.match(await p.locator('#expeditionResultText').innerText(),/路线种子 0/);
      await click('#retryBtn');await p.waitForFunction(()=>VS.Game.current.state==='playing'&&VS.Game.current.time>0);
      assert.equal(await p.evaluate(()=>VS.Game.current.expedition.seed),0);
      assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('vampire_survivors_save_v1')).bestTime),3240);
    }else{
      await p.keyboard.press('Escape');assert.equal(await state(),'paused');await click('#resumeBtn');assert.equal(await state(),'playing');
    }
    // Layout/input fixture only. The full campaign matrix reaches these chapters from the menu.
    await p.reload();await p.waitForFunction(()=>window.VS?.Game?.current&&VS.Assets.allReady()&&!document.querySelector('#startBtn').disabled);
    await p.selectOption('#startMode','campaign');await click('#startBtn');
    await p.evaluate(()=>{const g=VS.Game.current;VS.Game.startLevel(g,4);g.time=3;});
    await p.waitForFunction(()=>VS.Game.current.field?.phase==='switch');
    await p.evaluate(()=>{
      const g=VS.Game.current,pt=g.field.targets[0];
      g.player.x=pt.x-pt.radius-10;g.player.y=pt.y;
      VS.World.snapCamera(g.world,g.player.x,g.player.y,g.world.camera.w,g.world.camera.h);
      VS.Panels.hideBanner();
    });
    if(mobile){
      const y=landscape?240:530,c=await ctx.newCDPSession(p);
      await c.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:64,y}]});
      await c.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:130,y}]});
      await p.waitForTimeout(300);await c.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    }else{
      await p.keyboard.down('KeyD');await p.waitForTimeout(300);await p.keyboard.up('KeyD');
    }
    await p.waitForFunction(()=>VS.Game.current.field.phase==='travel',null,{timeout:7000});
    await p.waitForFunction(()=>document.getElementById('expeditionCaption').textContent.includes('护送灯车'));
    const card=await p.locator('#expeditionHud').boundingBox(),v=p.viewportSize();
    assert.ok(card&&card.x>=0&&card.y>=0&&card.x+card.width<=v.width+1&&card.y+card.height<=v.height+1,'field HUD in viewport');
    await p.screenshot({path:path.join(out,'convoy-'+name+'.png')});
    if(mobile)await click('#pauseBtn');else await p.keyboard.press('Escape');
    assert.equal(await state(),'paused');await click('#resumeBtn');assert.equal(await state(),'playing');
    assert.deepEqual(errors,[]);return {profile:name,viewport:v,gameSeed:0,fieldRoute:'breach',errors};
  }finally{await ctx.close();}
}
(async()=>{fs.mkdirSync(out,{recursive:true});const server=createServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));
  let browser;
  try{browser=await chromium.launch({executablePath:binary,headless:true});let rows=[];
    for(const [m,l] of [[false,false],[true,false],[true,true]])rows.push(await exercise(browser,'http://127.0.0.1:'+server.address().port+home,m,l));
    if(process.argv[3])await benchmark(browser,'http://127.0.0.1:'+server.address().port+home,process.argv[3]);
    fs.writeFileSync(path.join(out,'interface.json'),JSON.stringify({browser:browser.version(),rows},null,2));console.log('Desktop and touch interactions passed.');
  }finally{if(browser)await browser.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});
