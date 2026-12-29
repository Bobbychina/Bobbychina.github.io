'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const crypto=require('node:crypto');
const ROOT=path.resolve(__dirname,'../games/alan/online');
function worker(){
  let now=1000,interval=null,receive;
  const packets=[];
  class Clock extends Date{static now(){return now;}}
  const sandbox={console,Uint8Array,Uint32Array,crypto:crypto.webcrypto,Date:Clock,performance:{now:()=>now},setInterval:fn=>{interval=fn;return 1;},clearInterval:()=>{interval=null;},postMessage:value=>packets.push(JSON.parse(JSON.stringify(value))),addEventListener:(type,fn)=>{if(type==='message')receive=fn;}};
  sandbox.self=sandbox;
  const context=vm.createContext(sandbox);
  sandbox.importScripts=(...files)=>{for(const file of files)vm.runInContext(fs.readFileSync(path.join(ROOT,file),'utf8'),context,{filename:file,timeout:10000});};
  vm.runInContext(fs.readFileSync(path.join(ROOT,'worker.js'),'utf8'),context,{filename:'worker.js'});
  const send=(id,message)=>receive({data:{op:'message',id,message}});
  const open=id=>receive({data:{op:'open',id}});
  const last=(type,id=1)=>packets.filter(packet=>packet.id===id&&packet.packet?.type===type).at(-1)?.packet;
  const tick=(count=1)=>{for(let index=0;index<count;index++){now+=1000/60;interval?.();}};
  const connect=()=>{open(1);send(1,{type:'create',name:'房主',character:'nameless'});const code=last('room').code;open(2);send(2,{type:'join',code,name:'来客',character:'panshan'});return code;};
  const play=()=>{connect();send(1,{type:'ready',ready:true});send(2,{type:'ready',ready:true});tick(185);assert.equal(last('room').state,'playing');};
  return{packets,send,open,last,tick,connect,play,visibility:hidden=>receive({data:{op:'visibility',hidden}})};
}
test('browser engine and worker create/join without Node dependencies',()=>{
  const app=worker();const code=app.connect();
  assert.match(code,/^[A-F0-9]{6}$/);assert.equal(app.last('room',2).slot,1);
  assert.equal(app.last('room').players[1].character,'panshan');
});
test('worker simulates real movement, ignores state writes and releases stale input',()=>{
  const app=worker();app.play();const before=app.last('snapshot').players[0];
  app.send(1,{type:'input',input:{move:1,hp:999999,x:999999}});app.tick(12);
  const moved=app.last('snapshot').players[0];assert.ok(moved.x>before.x);assert.equal(moved.hp,before.hp);
  app.tick(90);const still=app.last('snapshot').players[0].x;app.tick(30);assert.equal(app.last('snapshot').players[0].x,still);
});
test('background pause and lost-connection pause must both clear before resuming',()=>{
  const app=worker();app.play();app.visibility(true);assert.equal(app.last('room').pauseReason,'host-hidden');
  const time=app.last('snapshot').time;app.send(1,{type:'pause',paused:true});app.visibility(false);app.tick(60);assert.equal(app.last('snapshot').time,time);assert.equal(app.last('room').state,'paused');
  app.send(2,{type:'pause',paused:false});assert.equal(app.last('room').state,'paused');
  app.send(1,{type:'pause',paused:false});app.tick(4);assert.equal(app.last('room').state,'playing');assert.ok(app.last('snapshot').time>time);
});
test('worker can settle and rematch a real duel',()=>{
  const app=worker();app.play();app.send(2,{type:'surrender'});assert.equal(app.last('room').state,'result');assert.equal(app.last('snapshot').winner,0);
  app.send(1,{type:'rematch'});app.send(2,{type:'rematch'});app.tick(185);assert.equal(app.last('room').state,'playing');assert.equal(app.last('snapshot').players[1].hp,340);
});
test('leaving releases the guest seat for a different browser session',()=>{
  const app=worker();const code=app.connect();app.send(2,{type:'leave'});assert.equal(app.last('room').players[1],null);
  app.open(3);app.send(3,{type:'join',code,name:'新来客'});assert.equal(app.last('room',3).players[1].name,'新来客');
});
test('invalid room and third slot produce errors without replacing participants',()=>{
  const app=worker();const code=app.connect();app.open(3);app.send(3,{type:'join',code:'NOT-A-ROOM'});assert.match(app.last('error',3).text,/房间码/);
  app.send(3,{type:'join',code});assert.match(app.last('error',3).text,/满/);assert.equal(app.last('room').players[1].name,'来客');
});
test('online HTML uses relative assets and does not load local services',()=>{
  const html=fs.readFileSync(path.join(ROOT,'index.html'),'utf8');
  assert.doesNotMatch(html,/(?:src|href)="\/(?:assets|vendor|game-data)/);
  assert.match(html,/local-authority\.js/);
  const transport=fs.readFileSync(path.join(ROOT,'transport.js'),'utf8');
  assert.doesNotMatch(transport,/new WebSocket\(/);assert.match(transport,/new window\.InkOnlineLocal\.Socket\(/);
});

test('worker uses both new characters for creation, selection, snapshots and rematches',()=>{
  const app=worker();
  app.open(1);
  app.send(1,{type:'create',character:'duchuan'});
  app.open(2);
  app.send(2,{type:'join',code:app.last('room').code,character:'tingyu'});
  assert.deepEqual(app.last('room',2).players.map(p=>p.character),['duchuan','tingyu']);
  app.send(1,{type:'select',character:'tingyu'});
  app.send(2,{type:'select',character:'duchuan'});
  app.send(2,{type:'select',character:'unknown'});
  assert.match(app.last('error',2).text,/不支持/);
  const check=()=>{
    assert.equal(app.last('room').state,'playing');
    for(const id of [1,2]) {
      const players=app.last('snapshot',id).players;
      assert.deepEqual(players.map(p=>[p.character,p.maxHp,p.hp]),[['tingyu',230,230],['duchuan',280,280]]);
    }
  };
  for(const id of [1,2])app.send(id,{type:'ready',ready:true});
  app.tick(185);check();
  app.send(1,{type:'input',input:{skill2:true}});
  app.tick(4);
  assert.equal(app.last('snapshot',2).players[0].action,'tyCast');
  app.send(2,{type:'surrender'});
  assert.equal(app.last('snapshot').winner,0);
  for(const id of [1,2])app.send(id,{type:'rematch'});
  app.tick(185);check();
});
function duelClass(){
  global.InkRiverCombat=require('../games/alan/src/river-combat.js');
  require('../games/alan/online/engine.js');
  require('../games/alan/online/combat.js');
  const {Duel}=global.InkOnlineCombat;
  return Duel;
}
test('all seven fighters can finish mixed-input duels on either side, with finite snapshots',()=>{
  const Duel=duelClass();
  const ids=Object.keys(require('../games/alan/online/protocol.js').CHARACTERS);
  const valid=p=>['x','z','hp','maxHp','actionTime','visualScale'].every(k=>Number.isFinite(p[k]))
    &&p.hp>=0&&p.hp<=p.maxHp&&p.x>=0&&p.x<=1280&&p.z>=0;
  for(const a of ids)for(const b of ids)for(let seed=1;seed<=5;seed++){
    let state=seed;
    const random=()=>((state=Math.imul(state,1664525)+1013904223>>>0)/4294967296);
    const duel=new Duel([a,b],random);
    const label=a+' vs '+b+', seed '+seed;
    // Approach, interrupt, jump and spend ink. Keep initial positions and
    // sample all five seeded fights, including mirrored loadouts.
    for(let i=0;i<60*200&&!duel.over;i++){
      const controls=duel.games.map((g,n)=>{
        const dx=duel.games[1-n].player.x-g.player.x,d=Math.abs(dx),r=random();
        return {move:d>79?Math.sign(dx):0,attack:r<.43&&d<170,
          skill2:r>.94&&d<340,heavy:r>.6&&r<.65&&d<175,
          jump:r>.5&&r<.506,dash:r>.65&&r<.661&&d>170,
          ultimate:i>(n===0?250:226)&&r>.87&&d<155};
      });
      duel.update(controls);
      assert.ok(duel.games.every(g=>valid(g.player)),label);
      if(i%60===0)assert.ok(JSON.parse(JSON.stringify(duel.snapshot())).players.every(valid),label);
    }
    assert.ok(duel.over,label);
    assert.ok(duel.time>=180||duel.games[1-duel.winner].player.hp===0,label);
  }
});
test('all character pairings work in the duel engine and the umbrella can counter a spear',()=>{
  const Duel=duelClass();
  const ids=Object.keys(require('../games/alan/online/protocol.js').CHARACTERS);
  assert.equal(ids.length,7);
  for(const a of ids)for(const b of ids){
    const duel=new Duel([a,b],()=>.5);
    duel.games[1].player.x=duel.games[0].player.x+75;
    duel.update([{attack:true},{heavy:true}]);
    for(let i=0;i<48&&!duel.over;i++)duel.update([{},{}]);
    const players=duel.snapshot().players;
    assert.deepEqual(players.map(p=>p.character),[a,b]);
    assert.ok(players.some(p=>p.hp<p.maxHp));
    if(a==='duchuan'&&b==='tingyu') {
      assert.deepEqual(players.map(p=>p.hp),[100,230]);
      assert.equal(players[1].turned,true);
    }
  }
});

test('a critical umbrella counter leaves even an unhurt light character a chance to answer',()=>{
  const Duel=duelClass();
  const duel=new Duel(['tingyu','tingyu'],()=>.01);
  duel.games[1].player.x=duel.games[0].player.x+72;
  duel.update([{attack:true},{heavy:true}]);
  for(let i=0;i<48&&!duel.over;i++)duel.update([{},{}]);
  assert.deepEqual(duel.snapshot().players.map(p=>p.hp),[5,230]);
});


test('series selection is host-only and stale votes cannot start a different format',()=>{
  const a=worker();a.connect();
  const state=()=>a.last('room');
  a.send(2,{type:'format',bestOf:5});
  assert.equal(state().series.bestOf,1);assert.match(a.last('error',2).text,/房主/);
  a.send(1,{type:'ready',ready:true});
  const revision=state().revision;
  a.send(1,{type:'format',bestOf:3});
  a.send(2,{type:'ready',ready:true,revision});
  assert.deepEqual(state().players.map(p=>p.ready),[false,false]);
  assert.equal(a.last('room',2).series.target,2);
  a.send(1,{type:'format',bestOf:2});assert.equal(state().series.bestOf,3);
  for(const id of [1,2])a.send(id,{type:'ready',ready:true});
  a.send(1,{type:'format',bestOf:1});
  a.tick(185);
  assert.equal(state().series.bestOf,3);
  assert.deepEqual(a.packets.filter(m=>m.id===1&&m.packet?.state==='countdown').map(m=>m.packet.countdown),[3,2,1]);
});

test('five-game series tracks both scores, swaps, cancelled votes and late commands',()=>{
  const a=worker();a.connect();
  a.send(1,{type:'format',bestOf:5});
  const state=()=>a.last('room');
  const wins=[0,0];
  for(const [i,loser] of [2,1,1,2,2].entries()) {
    const old=state().roundId;
    if(i>0) {
      a.send(1,{type:'rematch'});
      a.send(1,{type:'select',character:i%2?'tingyu':'panshan'});
      assert.equal(state().players[0].ready,false);
      a.send(2,{type:'rematch'});a.send(2,{type:'rematch',ready:false});
      assert.equal(state().players[1].ready,false);
      a.send(1,{type:'lobby'});assert.equal(state().state,'result');
    }
    for(const id of [1,2])a.send(id,{type:i?'rematch':'ready',ready:true,roundId:old});
    assert.equal(state().series.number,i+1);
    a.tick(185);
    assert.equal(state().state,'playing');
    assert.equal(a.last('snapshot').players[0].character,state().players[0].character);
    assert.ok(a.last('snapshot').players.every(p=>p.hp===p.maxHp));
    a.send(1,{type:'surrender',roundId:old});
    assert.equal(state().state,'playing');
    a.send(1,{type:'select',character:'duchuan'});
    assert.match(a.last('error').text,/换人/);
    a.send(loser,{type:'surrender'});a.send(loser,{type:'surrender'});
    wins[2-loser]++;
    assert.equal(state().state,'result');
    assert.deepEqual(state().series.wins,wins);
    assert.equal(state().series.complete,i===4);
    assert.deepEqual(state().series,a.last('room',2).series);
    assert.equal(state().series.history.length,i+1);
  }
  assert.deepEqual(state().series.wins,[3,2]);
  a.send(2,{type:'lobby'});assert.equal(state().state,'result');
  a.send(1,{type:'lobby'});assert.equal(state().state,'waiting');
  assert.deepEqual(state().series.wins,[0,0]);
  a.send(1,{type:'format',bestOf:1});assert.equal(a.last('room',2).series.target,1);
});

test('paused series preserves result and slot replacement does not inherit points',()=>{
  const a=worker(),code=a.connect();
  a.send(1,{type:'format',bestOf:3});
  for(const id of [1,2])a.send(id,{type:'ready',ready:true});
  a.tick(185);
  a.send(2,{type:'surrender'});
  for(const id of [1,2])a.send(id,{type:'rematch'});
  a.tick(45);a.visibility(true);a.tick(43);
  assert.equal(a.last('room').state,'paused');
  a.visibility(false);a.tick(150);
  a.send(1,{type:'pause',paused:true});a.tick(80);
  assert.deepEqual(a.last('room',2).series.wins,[1,0]);
  a.send(1,{type:'pause',paused:false});a.tick(14);
  assert.equal(a.last('room').series.number,2);
  a.send(2,{type:'leave'});
  a.open(3);a.send(3,{type:'join',code,character:'duchuan'});
  assert.deepEqual(a.last('room',3).series.wins,[0,0]);
  assert.equal(a.last('room',3).series.number,1);
  assert.equal(a.last('room',3).series.bestOf,3);
});

test('a new action is broadcast on the odd tick, and older inputs cannot cancel it',()=>{
  const a=worker();a.connect();
  for(const id of [1,2])a.send(id,{type:'ready',ready:true});
  while(a.last('room').state!=='playing')a.tick();
  const prev=a.last('snapshot',2);
  a.send(2,{type:'input',input:{move:-1},seq:2});
  a.send(2,{type:'input',input:{move:1},seq:1});
  a.tick();
  const next=a.last('snapshot',2);
  assert.ok(next.seq>prev.seq);
  assert.equal(next.players[1].action,'run');
  assert.ok(next.players[1].x<prev.players[1].x);
  assert.equal(next.roundId,a.last('room').roundId);
});


test('equal health percentages at the 180s bell award no point and allow an extra round',()=>{
  const a=worker();a.connect();
  a.send(1,{type:'format',bestOf:3});
  for(const id of [1,2])a.send(id,{type:'ready',ready:true});
  a.tick(185);
  for(let i=0;i<18;i++){
    // Discard old video snapshots as a live client would.
    a.packets.length=0;
    a.tick(600);
  }
  const room=a.last('room');
  assert.equal(room.state,'result');
  assert.equal(a.last('snapshot').winner,null);
  assert.deepEqual(room.series.wins,[0,0]);
  assert.equal(room.series.complete,false);
  for(const id of [1,2])a.send(id,{type:'rematch'});
  assert.equal(a.last('room').series.number,2);
});

test('render projection is bounded, idempotent and stops smoothing for critical state changes',()=>{
  const scope=vm.createContext({InkRiverCombat:require('../games/alan/src/river-combat.js')});
  for(const file of ['../src/river-motion.js','frames.js']) {
    vm.runInContext(fs.readFileSync(path.join(ROOT,file),'utf8'),scope);
  }
  const frames=new scope.InkDuelFrames();
  const make=(seq,x,extra={})=>({
    seq,roundId:1,time:seq/30,over:false,
    players:['nameless','duchuan'].map(character=>Object.freeze({
      x,z:0,actionTime:seq/30,character,hp:280,facing:1,action:'run',
      moveSeq:0,runV:300,runPhase:.9,runA:17,runSt:.42,visualScale:.65,...extra
    }))
  });
  const first=make(1,500,{swords:[1]});
  assert.equal(frames.accept(first,0,true),true);
  const actor=frames.actors[0];
  frames.sample(22,true);assert.equal(actor.x,506.6);
  frames.sample(22,true);assert.equal(actor.x,506.6);
  frames.sample(200,true);assert.equal(actor.x,515);
  assert.equal(first.players[0].x,500);
  frames.accept(make(2,507),33,true);
  assert.equal(actor.swords,undefined);
  frames.sample(33,true);assert.ok(actor.x>509&&actor.x<511);
  assert.equal(frames.accept(make(1,880),34,true),false);
  frames.sample(45,false);assert.equal(actor.x,507);
  frames.accept(make(3,520,{hp:100}),70,true);
  frames.sample(70,true);assert.equal(actor.x,520);
  frames.accept({...make(4,530),hitStop:1},100,true);
  frames.sample(115,true);assert.equal(actor.x,530);
  frames.accept({...make(5,535),over:true},130,true);
  frames.sample(240,true);assert.equal(actor.x,535);
  assert.equal(frames.actors[0],actor);
  frames.reset();assert.notEqual(frames.actors[0],actor);
  assert.equal(frames.sample(260,true),0);
});


test('a late selection after simultaneous readiness reports the locked character and does not restart a round',()=>{
  const a=worker();a.connect();
  const {revision,roundId}=a.last('room');
  a.send(1,{type:'format',bestOf:3});
  a.send(2,{type:'select',character:'tingyu',revision,roundId});
  assert.match(a.last('error',2).text,/重新准备/);
  for (const id of [1,2]) a.send(id,{type:'ready',ready:true,roundId});
  a.send(2,{type:'select',character:'duchuan',roundId});
  assert.match(a.last('error',2).text,/锁定，使用磐山/);
  assert.equal(a.last('room').state,'countdown');
  a.tick(187);
  assert.equal(a.last('snapshot').players[1].character,'panshan');
});
