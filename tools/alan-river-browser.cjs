'use strict';
// Run against tools/alan-preview.cjs. Each page gets a fresh browser context.
// The small signal relay exchanges local PeerJS offers only. No public ICE servers.
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const {WebSocketServer} = require(process.env.WS_MODULE || 'ws');
const url = 'http://127.0.0.1:' + Number(process.argv[2] || 4178) + '/games/alan/';

async function campaign(tab, shot) {
  const p=await tab();
  await p.goto(url);
  await shot(p,'lobby2');await p.click('#startButton');await p.click('#riverBook');
  await p.click('#tryRiver');
  assert.equal(await p.locator('#chapterTitle').textContent(),'芦汀倒火');
  await p.keyboard.press('Space');await p.waitForTimeout(650);
  await p.keyboard.press('Escape');await p.click('#retryButton');await p.waitForTimeout(350);
  assert.equal(await p.locator('#chapterTitle').textContent(),'芦汀倒火');
  assert.match(await p.locator('.player-panel .fighter-label').innerText(),/试用/);
  await p.click('#skipStoryButton');await p.keyboard.press('Escape');await p.click('#lobbyButton');await p.click('#characterButton');
  assert.ok(await p.locator('[data-character=tingyu]').isDisabled());
  assert.ok(await p.locator('[data-character=panshan]').isDisabled());
  await p.click('[data-character=duchuan]');
  assert.equal(await p.locator('#heroWeaponTitle').innerText(),'枪势与身法');
  await shot(p,'spear');
  await p.click('[data-character=nameless]');
  assert.equal(await p.locator('#heroWeaponTitle').innerText(),'刀锋与身法');
  await p.click('[data-river-trial=tingyu]');
  assert.equal(await p.locator('#chapterTitle').innerText(),'雨巷听更');
  assert.match(await p.locator('.player-panel .fighter-label').innerText(),/试用/);
  console.log('trial and retry OK');
  await p.goto(url+'story-preview.html');
  const total=await p.evaluate(()=>{
   const canvas=document.querySelector('#previewCanvas');
   let shots=0;
   for(const chapter of InkStoryContent.chapters)for(const phase of ['intro','outro']){
    let t=0;
    for(const f of chapter[phase]){
      InkStoryRenderer.draw(canvas,chapter,phase,InkStoryTimeline.sample(chapter[phase],t+f.duration*.5),{character:'tingyu'});t+=f.duration;shots++;
    }
   }
   return shots;
  });
  assert.equal(total,112+58);
  console.log('rendered shots',total);
  await p.close();
  const s=await tab(1440,900);
  await s.addInitScript(()=>{if(!localStorage.getItem('ink-fury-road-progress'))localStorage.setItem('ink-fury-road-progress',JSON.stringify({version:6,cleared:Array(12).fill(true),ranks:{'8':'SS','11':'SSS'},coins:3300,talent:17,selectedCharacter:'tingyu'}))});
  await s.goto(url);
  await s.click('#characterButton');await shot(s,'umbrella');
  assert.equal(await s.locator('#selectedCharacterName').textContent(),'听雨');
  assert.match(await s.locator('#characterSkill1Damage').textContent(),/125 .*反击 278/);
  await s.click('#characterTabSkills');await s.click('[data-skill-choice=pierce]');await s.click('[data-upgrade=pierce]');
  await s.reload();await s.click('#characterButton');await s.click('#characterTabSkills');await s.click('[data-skill-choice=pierce]');
  assert.match(await s.locator('.growth-pierce .growth-rank').innerText(),/1 \/ 2/);
  await s.click('#characterToRoad');await s.click('#riverBook');await s.click('#unfoldScrollButton');await s.waitForTimeout(690);
  assert.deepEqual(await s.locator('#chaptersList .scroll-level:not(:disabled)').evaluateAll(v=>v.map(e=>e.dataset.level)),['9','10','11','12']);
  await s.click('[data-level="12"]');await s.click('#routeEnter');await s.click('#skipStoryButton');
  await s.waitForTimeout(830);await shot(s,'wheel');
  await s.keyboard.press('Escape');await s.click('#lobbyButton');await s.click('#startButton');await s.click('#chooseScrollButton');await s.waitForTimeout(750);
  assert.equal(await s.locator('.scroll-level').count(),9);
  assert.equal(await s.locator('.scroll-level.is-selected').count(),0);
  await s.click('[data-level="0"]');await s.click('#routeEnter');await s.click('#skipStoryButton');await s.keyboard.press('i');await s.waitForTimeout(350);
  assert.match(await s.locator('#skill2Status').textContent(),/去还/);
  console.log('unlock, reload, book switch OK');
  await s.close();
  for(const [w,h] of [[390,844],[1024,768],[1280,720]]){
   const m=await tab(w,h);await m.goto(url);await m.click('#chaptersButton');await m.click('#riverBook');await m.click('#unfoldScrollButton');await m.waitForTimeout(850);
   const size=await m.evaluate(()=>{let el=document.querySelector('#chaptersOverlay');return [el.clientWidth,el.scrollWidth,el.scrollHeight,document.querySelector('#tryRiver').getBoundingClientRect().width]});
   console.log('road',w,size);
   assert.ok(size[0]>=size[1]-1);
   if(w===390)await shot(m,'mobile-road');
   await m.close();
  }
}

async function versus(tab, shot) {
  const signal=http.createServer((req,res)=>{res.setHeader('Access-Control-Allow-Origin','*');res.end('guest-test-id')});
  const wss=new WebSocketServer({server:signal}),socks=new Map();
  wss.on('connection',(ws,req)=>{
   const id=new URL(req.url,'http://127.0.0.1').searchParams.get('id');
   socks.set(id,ws);ws.send(JSON.stringify({type:'OPEN'}));
   ws.on('message',raw=>{const m=JSON.parse(raw);if (m.dst) socks.get(m.dst)?.send(JSON.stringify({...m,src:id}));});
   ws.on('close',()=>socks.delete(id));
  });
  await new Promise(ok=>signal.listen(0,'127.0.0.1',ok));
  try {
    const host=await tab(1280,720),guest=await tab();
    for(const p of [host,guest]){
      p.setDefaultTimeout(15000);
      await p.addInitScript(()=>{const RTC=RTCPeerConnection;window.RTCPeerConnection=class extends RTC{constructor(opts){super({...opts,iceServers:[]});}};});
      await p.goto(url+'online/');
      assert.equal(await p.locator('#diagnostics-auto').isChecked(),false);
      assert.equal(await p.locator('#managed-turn-panel').isHidden(),true);
      const build=await p.locator('meta[name=ink-online-version]').getAttribute('content');
      assert.equal(build,'4.0.0');
      assert.equal(await p.evaluate(()=>InkOnline.version),build);
      for(const selector of ['#character','#room-character']) {
        const roster=await p.locator(selector+' option').evaluateAll(list=>list.map(el=>el.value));
        assert.deepEqual(roster,['nameless','panshan','mingxiao','duchuan','tingyu','yanhui','zhaoxue']);
      }
      await p.click('#connection-settings summary');await p.fill('#signal-url','http://127.0.0.1:'+signal.address().port);
      await p.click('#connection-settings summary');
    }
    await host.selectOption('#character','duchuan');await guest.selectOption('#character','tingyu');
    assert.match(await host.locator('#styleHint').innerText(),/渡川/);
    assert.match(await guest.locator('#styleHint').innerText(),/听雨/);
    await host.click('#create');await host.locator('#invite-code').waitFor();
    const code=await host.evaluate(()=>InkOnline.transport.code);
    await guest.fill('#room-code',code);await guest.click('#join');
    await guest.locator('#ready').waitFor();await host.waitForFunction(()=>!!window.InkOnline.room?.players[1]);
    await host.selectOption('#room-character','panshan');await guest.waitForFunction(()=>InkOnline.room.players[0].character==='panshan');
    await host.selectOption('#room-character','duchuan');await guest.waitForFunction(()=>InkOnline.room.players[0].character==='duchuan');
    for(const p of [host,guest])await p.click('#ready');
    await guest.waitForFunction(()=>InkOnline.room?.state==='playing'&&!!InkOnline.snapshot);
    for (const p of [host,guest]) {
      await p.waitForFunction(()=>InkOnline.transport.latency.result().p95!==null);
      assert.ok(await p.locator('#surrender').evaluate(el=>el.getBoundingClientRect().bottom<=window.innerHeight));
      assert.match(await p.locator('#latency-status').innerText(),/RTT/);
      assert.equal(await p.evaluate(()=>InkOnline.transport.diagnostics.uploadState),'disabled');
    }
    const report=await guest.evaluate(()=>JSON.parse(InkOnline.transport.diagnostics.export()));
    const events=report.attempts.at(-1).events.map(row=>row.event);
    for (const event of ['welcome-received','first-room','first-snapshot']) {
      assert.equal(events.filter(key=>key===event).length,1);
    }
    const read=p=>p.evaluate(()=>InkOnline.snapshot.players.map(a=>[a.character,Math.round(a.hp),Math.round(a.x),a.action]));
    let first=await read(host);console.log('start',first);assert.deepEqual(first.map(a=>a.slice(0,2)),[['duchuan',280],['tingyu',230]]);
    await shot(host,'duel');await host.keyboard.press('i');await guest.waitForFunction(()=>InkOnline.snapshot.players[0].x>620);await guest.keyboard.press('i');
    await shot(guest,'duel2');await host.waitForFunction(()=>InkOnline.snapshot.players[0].hp<280);
    console.log('after I',await read(host),await read(guest));
    // 94 + 112 on the outbound and return hits, possibly more with criticals.
    await guest.waitForFunction(()=>InkOnline.snapshot.players[0].hp<=74);
    await host.waitForFunction(()=>InkOnline.snapshot.players[0].hp<=74);
    assert.deepEqual((await read(host)).map(a=>a[1]),(await read(guest)).map(a=>a[1]));
    await host.click('#surrender');await guest.locator('#result').waitFor();
    for (const p of [host,guest])await p.click('#rematch');
    await guest.waitForFunction(()=>InkOnline.room?.state==='playing'&&InkOnline.snapshot?.players[0]?.hp===280);
    await host.keyboard.down('d');
    await guest.waitForFunction(()=>InkOnline.snapshot.players[0].action==='run');
    const stride=await guest.evaluate(()=>{
      const runner=InkOnline.snapshot.players[0], next={...runner};
      InkRiverMotion.project(next,runner,1/60);
      return [runner.runPhase,next.runPhase,runner.brakeT,runner.turnT,runner.speedRatio];
    });
    assert.ok(stride.every(Number.isFinite));
    assert.notEqual(stride[0],stride[1]);
    await host.waitForFunction(()=>InkOnline.snapshot.players[0].x>700);await host.keyboard.up('d');await host.keyboard.press('l');
    await guest.locator('#result').waitFor();console.log('rematch',await read(guest),await guest.locator('#result-reason').textContent());
    assert.equal((await read(guest))[1][1],0);
    for (const p of [host,guest])assert.equal(await p.evaluate(()=>localStorage.getItem('ink-fury-road-progress')),null);
  } finally {for(const sock of socks.values())sock.terminate();wss.close();signal.close()}
}

async function main(){
  const errors=[];
  const browser=await chromium.launch({
    executablePath:process.env.CHROMIUM_PATH || undefined,
    headless:true, args:['--disable-background-networking','--mute-audio','--disable-gpu']
  });
  async function tab(width=1280,height=760){
    const page=await browser.newPage({viewport:{width,height},locale:'zh-CN'});
    await page.route('**/*',r=>r.request().url().startsWith('http://127.0.0.1:')?r.continue():r.abort());
    page.on('pageerror',e=>errors.push(e.message));
    page.setDefaultTimeout(10000);
    return page;
  }
  async function shot(page,name){
    await page.waitForTimeout(330);
    if (process.env.ALAN_SHOTS) {
      await page.screenshot({path:path.join(process.env.ALAN_SHOTS,name+'.jpg'),quality:90});
    }
  }
  try {
    if(!process.argv.includes('--snow-only')){
      await campaign(tab,shot);
      await versus(tab,shot);
    }
    await require('./alan-snow-browser.cjs')(tab,shot,url);
    assert.deepEqual(errors,[]);
    console.log('Browser checks passed');
  } finally { await browser.close(); }
}

main().catch(error=>{console.error(error);process.exitCode=1;});
