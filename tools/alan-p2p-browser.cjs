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
const lag=process.argv.includes('--lag');
const fiveKOs=process.argv.includes('--five-kos');
if(external&&(lag||process.argv.includes('--seats')))throw new Error('Run lag and seat-expiry exercises with local signalling');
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
  if(lag)await p.addInitScript(()=>{
    // Delay the sender in the test profile, leaving SCTP and the application
    // unchanged. Keep FIFO order even when the next delay is shorter.
    const send=RTCDataChannel.prototype.send, queues=new WeakMap();
    const delays=[36,48,63,87,44,55,79,38,61];
    RTCDataChannel.prototype.send=function(data){
      if(this.readyState!=='open')return send.call(this,data);
      let q=queues.get(this);
      if(!q){q={due:0,index:0};queues.set(this,q);}
      const now=performance.now();
      q.due=Math.max(q.due,now+delays[q.index++%delays.length]);
      setTimeout(()=>{if(this.readyState==='open')send.call(this,data)},Math.ceil(q.due-now));
    };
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
  // Data may be flowing before both browsers finish nominating their
  // final candidate pair. Require succeeded on both ends within five seconds.
  const deadline=Date.now()+5000;
  let pair;
  do {
    pair=await Promise.all(pages.map(stats));
    if(pair.every(r=>r.selected==='succeeded'&&r.sent>0&&r.received>0))break;
    await new Promise(done=>setTimeout(done,100));
  } while(Date.now()<deadline);
  console.log(stage,JSON.stringify(pair));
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
// An alternative full set. Both players use normal controls; every round
// must end at zero HP. No test data is written into either game.
async function knockouts(host,guest,play,end){
  const pairs=[['duchuan','tingyu'],['panshan','mingxiao'],['nameless','zhaoxue'],
    ['zhaoxue','yanhui'],['yanhui','zhaoxue']];
  const sizes=[[960,710],[820,620],[1024,768],[1280,800],[751,560]];
  const score=[0,0];
  const view=()=>host.evaluate(()=>{
    const s=InkOnline.snapshot;
    return {over:s.over,hp:s.players.map(a=>a.hp),x:s.players.map(a=>a.x),time:s.time};
  });
  async function advance(seconds){
    const {time}=await view();
    await host.waitForFunction(t=>InkOnline.snapshot.over||InkOnline.snapshot.time>=t,time+seconds);
  }
  const settled=()=>host.waitForFunction(()=>{
    const s=InkOnline.snapshot;
    return s.over||s.players.every(a=>a.z<1&&a.action==='idle');
  });
  async function approach(slot,range,together=false){
    const {x,over}=await view();
    if(over||Math.abs(x[0]-x[1])<=range)return;
    const moving=together?[0,1]:[slot];
    const keys=x.map((pos,n)=>pos<x[1-n]?'d':'a');
    try {
      await Promise.all(moving.map(n=>pages[n].keyboard.down(keys[n])));
      await host.waitForFunction(r=>{
        const s=InkOnline.snapshot;
        return s.over||Math.abs(s.players[0].x-s.players[1].x)<=r;
      },range);
    } finally {
      await Promise.all(moving.map(n=>pages[n].keyboard.up(keys[n])));
    }
  }
  async function strike(slot,key){
    const touch={j:'heavy',i:'skill2',l:'ultimate',w:'jump'}[key];
    if(slot===1&&touch)await guest.tap('#touch [data-edge='+touch+']');
    else await pages[slot].keyboard.press(key);
    await advance(0.26);
    await settled();
  }
  for(const [i,win] of [0,1,1,0,0].entries()){
    phase='knockout '+(i+1);
    const [width,height]=sizes[i];
    await guest.setViewportSize({width,height});
    if(i){
      for(const [slot,hero] of pairs[i].entries())await pages[slot].selectOption('#result-character',hero);
      for(const p of pages)await p.waitForFunction(ids=>InkOnline.room.players.every((q,n)=>q.character===ids[n]),pairs[i]);
    }
    const initial=await play(i?'#rematch':'#ready');
    assert.deepEqual(initial.roster,pairs[i]);
    await advance(.16);
    await shot(guest,'touch-'+width);
    const clipped=await guest.evaluate(()=>{
      const nodes=document.querySelectorAll('#invite-code,#leave,#score-0,#score-1,#arena,#touch button,#surrender');
      return [...nodes].flatMap(el=>{
        const {top,bottom,left,right,width}=el.getBoundingClientRect();
        return width>0&&top>=0&&bottom<=innerHeight&&left>=0&&right<=innerWidth?[]:[el.id||el.textContent];
      });
    });
    assert.deepEqual(clipped,[],'Controls outside '+width+'x'+height+': '+clipped);
    const guard=1-win;
    if(i===0||i===2)await pages[guard].keyboard.press('w');
    await approach(win,i<2?115:155,true);
    await settled();
    await strike(guard,i===4?'i':'k');
    await approach(win,93);
    await strike(win,i===3?'j':'k');
    if(!(await view()).over){
      await approach(win,i===4?273:107);
      await strike(win,'l');
    }
    for(let attempt=0;attempt<12&&!(await view()).over;attempt++){
      await approach(win,83);
      await pages[win].keyboard.down('k');
      await advance(.78);
      await pages[win].keyboard.up('k');
      await settled();
    }
    const done=await view();
    assert.equal(done.over,true);
    assert.equal(done.hp[guard],0);
    score[win]++;
    await end(null,score);
    assert.equal(await guest.evaluate(()=>InkOnline.snapshot.reason),'击败对手');
    await proof('KO '+(i+1));
    await shot(host,'host-'+(i+1));await shot(guest,'guest-'+(i+1));
  }
  assert.deepEqual(score,[3,2]);
}
async function main() {
  if(!external)await startLocalSignal();
  console.log('Signalling:',external?'public via page default':'loopback');
  phase='load';
  const host=await tab(0);
  let guest=await tab(1);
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
  const bestOf=fiveKOs?5:3;
  await host.click('[data-format="'+bestOf+'"]');
  await guest.waitForFunction(n=>InkOnline.room.series.bestOf===n&&!InkOnline.room.players[1].ready,bestOf);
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
  // The two health bars describe this fight even when a player has already
  // chosen a different character for the next one. Count the just-finished win.
  async function checkScoreboard() {
    for(const page of pages) {
      const view=await page.evaluate(()=>{
        const {series,players,slot}=InkOnline.room;
        const headers=players.map((_,i)=>document.querySelector('#score-'+i+' strong').textContent);
        const names=InkOnline.snapshot.players.map(a=>InkOnlineProtocol.CHARACTERS[a.character]);
        return {headers,names,slot,wins:series.wins,single:series.bestOf===1,
          result:document.querySelector('#result-score').innerText.replace(/\s+/g,'')};
      });
      view.headers.forEach((text,i)=>{
        assert.ok(text.endsWith(' · '+view.names[i]),text+' should show '+view.names[i]);
        if(!view.single)assert.ok(text.startsWith(view.wins[i]+' 胜'),text+' should show '+view.wins[i]+' wins');
      });
      if(!view.single)assert.equal(view.result,'你'+view.wins[view.slot]+'∶'+view.wins[1-view.slot]+'对方');
    }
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
    await checkScoreboard();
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
    if(expected==='result')await checkScoreboard();
    console.log('Restored',expected,'in',Date.now()-start,'ms');
    await proof('restored');
  }
  if(fiveKOs){
    phase='five knockouts';
    await knockouts(host,guest,play,end);
    return closeRoom();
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
  await checkScoreboard();
  phase='round 2: keyboard';
  const second=await play('#rematch');
  assert.deepEqual(second.roster,['mingxiao','panshan']);
  await host.keyboard.down('d');await host.keyboard.down('ArrowRight');
  await host.keyboard.up('d');await guest.waitForFunction(()=>InkOnline.snapshot.players[0].x>535);
  await host.keyboard.up('ArrowRight');
  await guest.waitForFunction(()=>InkOnline.snapshot.players[0].runV===0);
  if(lag){
    phase='delayed guest: release and three strikes';
    await guest.keyboard.down('d');
    await host.waitForFunction(()=>InkOnline.snapshot.players[1].x>891);
    await guest.keyboard.up('d');
    await Promise.all(pages.map(p=>p.waitForFunction(()=>{
      const b=InkOnline.snapshot.players[1];return b.x>891&&b.runV===0;
    })));
    const position=()=>Promise.all(pages.map(p=>p.evaluate(()=>InkOnline.snapshot.players[1].x)));
    const [a,b]=await position();assert.equal(a,b);assert.ok(a<1050);
    const views=await proof('delayed guest stopped');
    assert.ok(views.every(s=>s.rtt>=65));
    await guest.keyboard.down('k');
    await host.waitForFunction(()=>InkOnline.snapshot.players[1].action==='p3');
    await guest.keyboard.up('k');
    await Promise.all(pages.map(p=>p.waitForFunction(()=>{
      const b=InkOnline.snapshot.players[1];return b.action==='idle'&&b.moveSeq===3;
    })));
    const [x,y]=await position();assert.equal(x,y);
    console.log('Delayed release and K chain',a,x);
  }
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
  if(process.argv.includes('--seats')){
    phase='reload during play';
    await guest.setViewportSize({width:1280,height:800});
    await host.click('[data-format="3"]');
    await guest.waitForFunction(()=>InkOnline.room.series.bestOf===3);
    await host.selectOption('#room-character','yanhui');
    await guest.selectOption('#room-character','zhaoxue');
    await guest.waitForFunction(()=>InkOnline.room.players.map(p=>p.character).join('/')==='yanhui/zhaoxue');
    await play('#ready');await end(0,[0,1]);
    await play('#rematch');
    await host.keyboard.down('d');
    await host.waitForFunction(()=>InkOnline.snapshot.players[0].x>580);
    await host.keyboard.up('d');await host.keyboard.press('k');
    await guest.waitForFunction(()=>{
      const [a,b]=InkOnline.snapshot.players;
      return b.hp<255&&a.action==='idle'&&b.action==='idle';
    });
    const saved=await state(host);
    const at=Date.now();
    await guest.reload();
    await waitState(host,'paused');
    await guest.click('#connection-settings summary');
    await guest.fill('#signal-url',signalURL);
    await guest.click('#connection-settings summary');
    await guest.fill('#room-code',code);
    await guest.click('#join');
    await both('playing');await waitForSnapshot(false);
    for(const p of pages)assert.deepEqual(await state(p),saved);
    console.log('Rejoined after reload in',Date.now()-at,'ms with',saved.hp,saved.series.wins);
    await proof('after reload');
    phase='empty seat timeout';
    await guest.close();pages.pop();
    await waitState(host,'paused');
    const from=Date.now();
    guest=await tab(1);
    await guest.fill('#room-code',code);
    await guest.click('#join');
    await guest.waitForFunction(()=>document.querySelector('#status').textContent.includes('保留座位'));
    assert.equal(await host.evaluate(()=>InkOnline.room.state),'paused');
    await host.waitForFunction(()=>InkOnline.room.state==='waiting'&&!InkOnline.room.players[1]);
    const expired=Date.now()-from;
    console.log('Released seat after',expired,'ms');
    assert.ok(expired>=18500&&expired<25500);
    await guest.click('#join');
    await both('waiting');
    await Promise.all(pages.map(p=>p.waitForFunction(()=>InkOnline.room?.players[1]&&InkOnline.transport.remote?.open)));
    for(const p of pages)assert.deepEqual((await state(p)).series.wins,[0,0]);
    await proof('new player after timeout');
  }
  if(process.argv.includes('--snow')){
    phase='third volume on both seats';
    await guest.setViewportSize({width:1280,height:800});
    await host.click('[data-format="3"]');
    await guest.waitForFunction(()=>InkOnline.room.series.bestOf===3);
    await host.selectOption('#room-character','yanhui');
    await guest.selectOption('#room-character','zhaoxue');
    await Promise.all(pages.map(p=>p.waitForFunction(()=>InkOnline.room.players.map(x=>x.character).join('/')==='yanhui/zhaoxue')));
    await shot(host,'new-seats');
    const newDuel=await play('#ready');
    assert.deepEqual(newDuel.hp,[235,255]);
    const approach=async(p,key,gap)=>{
      await p.keyboard.down(key);
      await p.waitForFunction(g=>{
        const [a,b]=InkOnline.snapshot.players;
        return Math.abs(a.x-b.x)<g;
      },gap);
      await p.keyboard.up(key);
    };
    await approach(host,'d',284);
    await host.keyboard.press('k');
    await guest.waitForFunction(()=>InkOnline.snapshot.players[1].hp<=218);
    await shot(guest,'arrow');
    await guest.waitForFunction(()=>InkOnline.snapshot.players[1].action==='idle');
    await approach(guest,'a',136);
    await guest.keyboard.press('i');
    await host.waitForFunction(()=>InkOnline.snapshot.players[0].hp<235);
    await host.waitForFunction(()=>InkOnline.snapshot.over||InkOnline.snapshot.players[1].action==='idle');
    await proof('arrow and return cut');
    if(!await guest.evaluate(()=>InkOnline.snapshot.over))await guest.keyboard.press('l');
    await end(null,[0,1]);
    phase='rings ultimate after swapping';
    await host.selectOption('#result-character','zhaoxue');
    await guest.selectOption('#result-character','yanhui');
    await guest.waitForFunction(()=>InkOnline.room.players.map(x=>x.character).join('/')==='zhaoxue/yanhui');
    assert.deepEqual((await play('#rematch')).roster,['zhaoxue','yanhui']);
    await approach(host,'d',161);
    await host.keyboard.press('l');
    await guest.waitForFunction(()=>InkOnline.snapshot.players[1].hp<235);
    await shot(guest,'full-moon');
    await end(null,[1,1]);
    phase='archer ultimate from spawn';
    await play('#rematch');
    await guest.keyboard.press('l');
    await host.waitForFunction(()=>InkOnline.snapshot.players[0].hp<255);
    await shot(host,'sky');
    await end(null,[1,2]);
    for(const p of pages) {
      assert.doesNotMatch(await p.textContent('#status'),/画面加载失败/);
      assert.equal(await p.evaluate(()=>InkOnline.transport.diagnostics.uploadState),'disabled');
    }
    await proof('newcomers final');
  }
  await closeRoom();
}
async function closeRoom(){
  const [host,guest]=pages;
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
