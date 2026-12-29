'use strict';
// Two separate Chromium processes. By default the page and matching server
// are local, but the data channels and the worker are always real.
// --public-signal explicitly opts into the page's normal PeerJS and STUN services.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
const http=require('node:http');
const {WebSocketServer}=require(process.env.WS_MODULE||'ws');
const local='http://127.0.0.1:'+Number(process.argv[2]||4178);
const url=local+'/games/alan/online/';
const external=process.argv.includes('--public-signal');
const screens=process.env.ALAN_SHOTS;
const browsers=[],pages=[],errors=[];
let phase='start',signal,wss,signalURL;
async function startLocalSignal() {
  const peers=new Map();
  signal=http.createServer((req,res)=>{res.setHeader('Access-Control-Allow-Origin','*');res.end('p2p-guest');});
  wss=new WebSocketServer({server:signal});
  wss.on('connection',(socket,req)=>{
    const key=new URL(req.url,local).searchParams.get('id');
    peers.set(key,socket);
    socket.send(JSON.stringify({type:'OPEN'}));
    socket.on('message',s=>{
      const msg=JSON.parse(s);
      if (msg.dst) peers.get(msg.dst)?.send(JSON.stringify({...msg,src:key}));
    });
    socket.on('close',()=>{if(peers.get(key)===socket) peers.delete(key);});
  });
  await new Promise(ok=>signal.listen(0,'127.0.0.1',ok));
  signalURL='http://127.0.0.1:'+signal.address().port;
}
async function tab(i) {
  const b=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,
    args:['--mute-audio','--disable-background-networking','--disable-gpu']});
  browsers.push(b);
  const p=await b.newPage({viewport:{width:1280,height:800},hasTouch:i===1,locale:'zh-CN'});
  pages.push(p);
  p.setDefaultTimeout(35000);
  p.on('pageerror',e=>errors.push(e.name));
  await p.route('**/*',r=>{
    const target=new URL(r.request().url());
    if (target.origin===local||target.origin===signalURL||external&&target.hostname==='0.peerjs.com') return r.continue();
    return r.abort();
  });
  if(!external) await p.addInitScript(()=>{
    const Native=window.RTCPeerConnection;
    window.RTCPeerConnection=class extends Native { constructor(config){super({...config,iceServers:[]})} };
  });
  await p.goto(url);
  assert.equal(await p.locator('#diagnostics-auto').isChecked(),false);
  if(!external){
    await p.click('#connection-settings summary');
    await p.fill('#signal-url',signalURL);
    await p.click('#connection-settings summary');
  }
  await p.fill('#player-name',i?'北风':'南桥');
  await p.selectOption('#character',i?'tingyu':'duchuan');
  return p;
}
async function stats(p) {
  return p.evaluate(async()=>{
    const t=window.InkOnline?.transport, conn=t?.remote, pc=conn?.peerConnection;
    if(!pc) return {connection:'missing'};
    const reports=await pc.getStats();
    let pair;
    for (const row of reports.values()) {
      if(row.type==='transport'&&row.selectedCandidatePairId)pair=reports.get(row.selectedCandidatePairId);
    }
    if(!pair) return {connection:pc.connectionState};
    const a=reports.get(pair.localCandidateId), b=reports.get(pair.remoteCandidateId);
    return {connection:pc.connectionState, channel:conn.dataChannel?.readyState,
      selected:pair.state, local:a?.candidateType,remote:b?.candidateType,protocol:a?.protocol,
      sent:pair.bytesSent,received:pair.bytesReceived,rtt:t.latency.result().p95};
  });
}
async function proof(stage) {
  const pair=await Promise.all(pages.map(stats));console.log(stage,JSON.stringify(pair));
  for(const r of pair) {
    assert.equal(r.connection,'connected');assert.equal(r.channel,'open');
    assert.equal(r.selected,'succeeded');
    for(const type of [r.local,r.remote])assert.ok(['host','srflx','prflx'].includes(type));
    assert.ok(r.sent>0&&r.received>0);
  }
  return pair;
}
const shot=async(p,name)=>{if(screens)await p.screenshot({path:path.join(screens,name+'.jpg'),quality:90})};
const waitState=(p,state)=>p.waitForFunction(s=>InkOnline.room?.state===s,state);
const both=state=>Promise.all(pages.map(p=>waitState(p,state)));
const press=async(selector)=>{for(const p of pages)await p.click(selector)};
async function main() {
  if(!external)await startLocalSignal();
  console.log('Signalling:',external?'public via page default':'loopback');
  phase='load';
  const host=await tab(0),guest=await tab(1);
  await shot(host,'entry');
  phase='host';
  const started=Date.now();
  await host.click('#create');
  await host.waitForFunction(()=>window.InkOnline?.transport?.peer?.open&&InkOnline.room?.slot===0);
  phase='guest';
  const code=await host.evaluate(()=>InkOnline.transport.code);
  await guest.fill('#room-code',code);
  await guest.click('#join');
  await Promise.all(pages.map(p=>p.waitForFunction(()=>InkOnline.room?.players[1]&&InkOnline.transport.remote?.open)));
  console.log('Connected ms',Date.now()-started);
  await proof('welcome');
  await shot(host,'waiting');
  phase='format';
  await guest.click('#ready');
  await host.waitForFunction(()=>InkOnline.room.players[1].ready);
  await host.click('[data-format="3"]');
  await guest.waitForFunction(()=>InkOnline.room.series.bestOf===3 && !InkOnline.room.players[1].ready);
  await host.waitForFunction(()=>InkOnline.route?.relay===false);
  await guest.waitForFunction(()=>InkOnline.route?.relay===false);
  await shot(host,'series');
  const state=p=>p.evaluate(()=>({
    series:InkOnline.room.series,id:InkOnline.room.roundId,
    roster:InkOnline.room.players.map(x=>x?.character),
    hp:InkOnline.snapshot?.players.map(x=>x.hp),
    ready:InkOnline.room.players.map(x=>x?.ready),
    over:InkOnline.snapshot?.over,winner:InkOnline.snapshot?.winner
  }));
  const waitForSnapshot=async over=>Promise.all(pages.map(p=>p.waitForFunction(done=>
    InkOnline.snapshot?.roundId===InkOnline.room?.roundId && InkOnline.snapshot?.over===done,over)));
  async function play(button) {
    await press(button);await both('playing');await waitForSnapshot(false);
    const [h,g]=await Promise.all(pages.map(state));
    assert.deepEqual(h,g);
    for(const p of pages){
      assert.equal(await p.evaluate(()=>InkOnline.snapshot.players.every((a,i)=>
        a.hp===a.maxHp&&a.character===InkOnline.room.players[i].character)),true);
    }
    return h;
  }
  async function end(loser,wins) {
    if(loser!==null)await pages[loser].click('#surrender');
    await both('result');await waitForSnapshot(true);
    const [h,g]=await Promise.all(pages.map(state));
    assert.deepEqual(h,g);
    assert.deepEqual(h.series.wins,wins);
    const complete=wins.includes(h.series.target);
    assert.equal(h.series.complete,complete);
    if(loser!==null){
      assert.equal(h.winner,1-loser);
      assert.match(await pages[loser].textContent('#result-reason'),/你已认输/);
      assert.match(await pages[1-loser].textContent('#result-reason'),/对手认输/);
    }
    console.log('Round',h.id,h.roster.join('/'),'hp',h.hp.join('/'),'wins',wins.join('/'),complete?'final':'');
  }
  async function restore(p,expected) {
    const before=await state(host);
    const start=Date.now();
    const seen=p.waitForFunction(()=>!document.querySelector('#recovery').hidden);
    // Drop the active WebRTC channel, without sending a leave or touching the worker.
    await p.evaluate(()=>InkOnline.transport.remote.close());
    await seen;
    if(expected==='playing')await waitState(host,'paused');
    await Promise.all(pages.map(t=>t.waitForFunction(s=>InkOnline.room?.state===s&&
      document.querySelector('#recovery').hidden&&InkOnline.transport.remote?.open,expected)));
    const [a,b]=await Promise.all(pages.map(state));
    assert.deepEqual(a,b);
    assert.deepEqual(before,a);
    console.log('Restored',expected,'in',Date.now()-start,'ms');
    await proof('restored');
  }
  phase='round 1: exchange hits';
  await play('#ready');
  await host.keyboard.press('i');
  await guest.waitForFunction(()=>InkOnline.snapshot.players[0].x>620);
  await guest.keyboard.press('i');
  await Promise.all(pages.map(p=>p.waitForFunction(()=>InkOnline.snapshot.players[0].hp<=74)));
  const link=await proof('after hits');
  await shot(host,'hits');
  if(!process.argv.includes('--quick')){
    phase='signal loss while playing';
    await guest.evaluate(()=>InkOnline.transport.peer.disconnect());
    await guest.waitForFunction(()=>InkOnline.transport.peer.disconnected);
    await guest.keyboard.press('w');
    await host.waitForFunction(()=>InkOnline.snapshot.players[1].z>0);
    await guest.waitForFunction(()=>InkOnline.transport.peer.open);
    const connected=await proof('after signalling restart');
    assert.ok(connected[0].sent>link[0].sent && connected[1].sent>link[1].sent);
  }
  phase='guest drop mid-fight';
  await restore(guest,'playing');
  await end(0,[0,1]);
  await shot(host,'between');
  phase='switch & withdraw';
  await guest.click('#rematch');
  await host.waitForFunction(()=>InkOnline.room.players[1].ready);
  await guest.selectOption('#result-character','panshan');
  await host.waitForFunction(()=>InkOnline.room.players[1].character==='panshan'&&!InkOnline.room.players[1].ready);
  await host.selectOption('#result-character','mingxiao');
  await guest.waitForFunction(()=>InkOnline.room.players[0].character==='mingxiao');
  await host.click('#rematch');
  await guest.waitForFunction(()=>InkOnline.room.players[0].ready);
  await host.click('#rematch');
  await guest.waitForFunction(()=>!InkOnline.room.players[0].ready);
  phase='round 2: keyboard';
  const second=await play('#rematch');
  assert.deepEqual(second.roster,['mingxiao','panshan']);
  await host.keyboard.down('d');await host.keyboard.down('ArrowRight');
  await host.keyboard.up('d');await guest.waitForFunction(()=>InkOnline.snapshot.players[0].x>535);
  await host.keyboard.up('ArrowRight');
  await guest.waitForFunction(()=>InkOnline.snapshot.players[0].runV===0);
  await end(1,[1,1]);
  phase='host drop between rounds';
  await restore(host,'result');
  await shot(guest,'tied');
  await host.selectOption('#result-character','duchuan');
  await guest.selectOption('#result-character','tingyu');
  phase='decider: KO';
  await play('#rematch');
  await host.keyboard.down('d');
  await host.waitForFunction(()=>InkOnline.snapshot.players[0].x>700);
  await host.keyboard.up('d');await host.keyboard.press('l');
  await end(null,[2,1]);
  await shot(host,'decided');
  await host.click('#reformat');await both('waiting');
  await host.click('[data-format="5"]');
  await guest.waitForFunction(()=>InkOnline.room.series.bestOf===5);
  assert.equal((await state(guest)).series.number,1);
  await guest.setViewportSize({width:390,height:844});await shot(guest,'mobile-seats');
  if(!process.argv.includes('--quick')){
    phase='five-game series';
    const wins=[0,0];
    for(const [i,loser]of [1,0,0,1,1].entries()) {
      await play(i?'#rematch':'#ready');
      if(i===0)await shot(guest,'mobile-duel');
      if(i===1||i===2) {
        await guest.setViewportSize(i===1?{width:844,height:390}:{width:568,height:320});
        await guest.evaluate(()=>window.scrollTo(0,0));
        await shot(guest,'landscape-'+i);
        const inside=await guest.evaluate(()=>{
          const canvas=document.querySelector('#arena').getBoundingClientRect();
          return [...document.querySelectorAll('#touch button')].every(el=>{
            const r=el.getBoundingClientRect();
            return r.width>38&&r.height>=37&&r.top>0&&r.bottom<=innerHeight&&
              (r.left>=canvas.right||r.right<=canvas.left);
          });
        });
        assert.equal(inside,true);
        await guest.tap('#touch [data-edge=jump]');
        await host.waitForFunction(()=>InkOnline.snapshot.players[1].z>24);
      }
      wins[1-loser]++;
      await end(loser,wins);
      const layout=await guest.evaluate(()=>{
        const el=document.querySelector('#rematch').getBoundingClientRect();
        return [document.documentElement.scrollWidth<=innerWidth,el.width>70,el.left>=0&&el.right<=innerWidth];
      });
      assert.ok(layout.every(Boolean));
      if(i===0)await shot(guest,'mobile-result');
      if(i===2)await shot(guest,'landscape-result');
    }
    phase='new set';
    const fresh=await play('#rematch');
    assert.deepEqual(fresh.series.wins,[0,0]);assert.equal(fresh.series.number,1);
    await end(0,[0,1]);
    await play('#rematch');await end(1,[1,1]);
  }
  phase='release seats';
  const leaveAt=Date.now();
  await guest.click('#leave');
  await host.waitForFunction(()=>!InkOnline.room.players[1]&&InkOnline.room.state==='waiting');
  assert.deepEqual((await state(host)).series.wins,[0,0]);
  await guest.waitForSelector('#setup',{state:'visible'});
  assert.ok(Date.now()-leaveAt<3500);
  phase='rejoin then host ends room';
  await guest.click('#join');
  await Promise.all(pages.map(p=>p.waitForFunction(()=>InkOnline.room?.players[1]&&InkOnline.transport.remote?.open)));
  await proof('rejoined');
  await host.click('#leave');
  await Promise.all(pages.map(p=>p.waitForSelector('#setup',{state:'visible',timeout:4500})));
  assert.match(await guest.textContent('#status'),/房主已结束/);
  for(const p of pages)assert.equal(await p.evaluate(()=>localStorage.getItem('ink-fury-road-progress')),null);
  assert.deepEqual(errors,[]);console.log('Passed');
}
main().catch(async err=>{
  process.exitCode=1;
  console.error('Failed during',phase,err.name,err.code||'',(err.stack?.split('\n').find(s=>s.includes('alan-p2p-browser.cjs:'))||'').trim());
  for(const page of pages) try{
    const trace=await page.evaluate(()=>{
      const o=window.InkOnline;
      if(!o)return 'page did not load';
      const d=JSON.parse(o.transport.diagnostics.export());
      return [o.version,o.room?.state,o.snapshot?.seq,d.attempts.at(-1)?.events.slice(-9).map(x=>[x.event,x.value])];
    });
    console.log('Last events',JSON.stringify(trace),await stats(page));
  }catch{}
}).finally(async()=>{
  await Promise.allSettled(browsers.map(b=>b.close()));
  if(wss)for(const c of wss.clients)c.terminate();
  wss?.close();signal?.close();
});
