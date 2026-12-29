'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {world:w,Game}=require('./alan-river-fixture.cjs')();
const {InkGrowth:api,InkRiverRoad:road,InkMotion:motion,InkRiverCombat:combat}=w;
function game(id=18,character='yanhui'){
  const g=new Game({build:{character},random:()=>.91});
  g.loadLevel(id);g.skipStory();return g;
}
function step(g,dt=1/60,input={}){
  const snapshot=motion.snapshot(g);
  g.update(dt,input);
  assert.equal(motion.validate(g,snapshot,dt),null);
}
const saveAfter=count=>api.normalize({version:6,coins:7000,gems:1234,talent:17,cleared:Array(count).fill(true)});
const roundTrip=s=>api.normalize(JSON.parse(JSON.stringify(s)));

test('volume III opens sequentially from a v6 save and keeps the old qualification and both endings',()=>{
  assert.equal(api.VERSION,7);assert.equal(api.SLOT_COUNT,27);
  assert.equal(api.levelStatus(saveAfter(17),18).state,'locked');
  assert.equal(api.levelStatus(saveAfter(18),18).state,'available');
  assert.equal(api.levelStatus(saveAfter(18),19).state,'locked');
  const state=saveAfter(18);
  assert.ok(api.ownsCharacter(state,'panshan')&&api.ownsCharacter(state,'tingyu'));
  assert.ok(api.ownsCharacter(saveAfter(0),'yanhui'));
  assert.ok(!api.selectCharacter(state,'zhaoxue'));
  let s=state;
  for(let i=18;i<27;i++){
    const receipt={index:i,rank:'S',runId:'pass-'+i,bossDefeated:true,won:true};
    const before=s.coins;
    assert.equal(api.grantClear(s,{...receipt,trial:true}).granted,false);
    assert.equal(api.grantClear(s,{...receipt,won:false}).granted,false);
    assert.equal(s.coins,before);
    const r=api.grantClear(s,receipt,()=>.6);
    assert.ok(r.granted&&r.first);
    assert.equal(r.coins,road.rewards[i-9].first);
    assert.equal(r.gems,road.gems[i-9].first);
    assert.equal(r.qualifiedNow,false);
    assert.equal(api.grantClear(s,receipt).granted,false);
    s=roundTrip(s);
    assert.equal(s.completed,i+1);
    assert.equal(api.ownsCharacter(s,'zhaoxue'),i>=20);
    assert.equal(api.levelStatus(s,i).state,'cleared');
    assert.equal(api.levelStatus(s,i+1).state,i===26?'unavailable':'available');
  }
  const endings=[8,17,26].map(i=>w.InkStoryContent.chapters[i].outro.at(-1).text);
  assert.equal(new Set(endings).size,3);
  assert.match(endings[1],/河灯/);assert.match(endings[2],/三十七/);
  assert.equal(s.cleared.length,27);
  assert.equal(w.InkStoryContent.chapters.slice(18).reduce((n,c)=>n+c.intro.length+c.outro.length,0),58);
});
test('all four expansion builds persist separately, including the selected third scroll and old rewards',()=>{
  let s=saveAfter(21);
  s.scroll={selected:2,selectedLevel:20,expanded:true};
  for(const [index,key] of ['duchuan','tingyu','yanhui','zhaoxue'].entries()){
    assert.ok(api.selectCharacter(s,key));
    const part=['rise','pierce','hero','ult'][index];
    assert.ok(api.purchase(s,part).purchased);
    s=roundTrip(s);
    assert.equal(s.selectedCharacter,key);
    assert.equal(s.scroll.selected,2);
    assert.equal(s.scroll.selectedLevel,20);
  }
  assert.equal(s.duchuan.skills.rise,1);assert.equal(s.tingyu.skills.pierce,1);
  assert.equal(s.yanhui.heroLevel,2);assert.equal(s.zhaoxue.ultLevel,1);
  assert.equal(s.yanhui.ultLevel,0);assert.equal(s.zhaoxue.heroLevel,1);
  assert.ok(!api.ownsCharacter(saveAfter(20),'zhaoxue'));
  const holes=saveAfter(21);holes.cleared[15]=false;
  assert.ok(!api.ownsCharacter(holes,'zhaoxue'));
  assert.equal(api.levelStatus(holes,20).state,'locked');
  assert.equal(api.normalize({selectedCharacter:'zhaoxue'}).selectedCharacter,'nameless');
  assert.equal(api.normalize({selectedCharacter:'yanhui'}).selectedCharacter,'yanhui');
});

function contact(character,action,distance,aim=1){
  const g=game(18,character);
  g.player.x=452;g.player.z=65;
  const enemy=g.spawnEnemy(452+distance,'blade');enemy.z=65;
  const start=g.player.x,hits=[];
  assert.ok(g[action](aim));
  for(let i=0;i<70;i++){
    const before=enemy.hp;
    step(g);
    if(enemy.hp<before)hits.push({damage:before-enemy.hp,side:Math.sign(enemy.x-g.player.x),time:g.time});
  }
  return {g,hits,dx:g.player.x-start,damage:hits.map(h=>h.damage)};
}
test('archer rewards long shots, launches at the bow and retreats without turning',()=>{
  assert.deepEqual(contact('yanhui','attack',102).damage,[25]);
  assert.deepEqual(contact('yanhui','attack',252).damage,[37]);
  assert.deepEqual(contact('yanhui','attack',389).damage,[]);
  assert.deepEqual(contact('yanhui','heavy',100).damage,[66,116]);
  const back=contact('yanhui','skill2',100);
  assert.deepEqual(back.damage,[73,112]);
  assert.ok(Math.abs(back.dx+142)<.01);
  assert.equal(back.g.energy,3.5);
  assert.equal(back.g.skill2(),false);
  const sidestep=contact('yanhui','skill2',100,-1);
  assert.deepEqual(sidestep.damage,[73,112]);
  assert.ok(Math.abs(sidestep.dx+142)<.01);
});
test('twin rings pull from both sides and the return sweep hits behind a crossed target',()=>{
  assert.deepEqual(contact('zhaoxue','heavy',100).damage,[46,51,90]);
  assert.deepEqual(contact('zhaoxue','heavy',-100).damage,[46,51,90]);
  const cross=contact('zhaoxue','skill2',100);
  assert.deepEqual(cross.damage,[76,118]);
  assert.deepEqual(cross.hits.map(h=>h.side),[1,-1]);
  assert.ok(Math.abs(cross.dx-218)<.01);
  assert.equal(cross.g.energy,3.5);
  assert.equal(cross.g.skill2(),false);
  assert.equal(combat.passesThrough({action:'zxCross',actionTime:.5}),false);
});

test('the updraft only accelerates a rising jump in its column. Physics and validation agree',()=>{
  const g=game(19);
  const lift=g.snow.signs.find(s=>s.kind==='lift');
  const x=(lift.x1+lift.x2)/2;
  g.player.x=x;g.player.z=lift.z;
  step(g,1/60,{jump:true});
  const v=g.player.vz;
  step(g);
  assert.ok(Math.abs(g.player.vz-(v-510/60))<.002);
  const actor={x,z:lift.z+16,vz:200,action:'air'};
  assert.equal(w.InkSnowPass.gravity(19,actor),510);
  assert.equal(w.InkSnowPass.gravity(19,actor,lift.x1-1),1500);
  assert.equal(w.InkSnowPass.gravity(17,actor),1500);
  assert.equal(w.InkSnowPass.gravity(19,{...actor,vz:-10}),2050);
  const snap=motion.snapshot(g);
  g.update(1/60,{});g.player.vz+=5;
  assert.equal(motion.validate(g,snap,1/60),'air-gravity-mismatch');
  g.loadLevel(0);assert.equal(g.snow,null);
});
test('bolt telegraphs, hits only once, can be cut by every K and can be jumped',()=>{
  function enter(character='yanhui'){
    const g=game(18,character),s=g.snow.signs[0];
    g.player.x=(s.x1+s.x2)/2;g.player.z=s.z;
    const advance=elapsed=>{g.time=elapsed+s.startsAt;g.updateHazards(1/60);};
    return {g,s,advance};
  }
  const direct=enter();
  direct.advance(.8);
  assert.equal(direct.s.phase,'warning');assert.equal(direct.g.hitsTaken,0);
  direct.advance(direct.s.warning+direct.s.duration/2);
  assert.equal(direct.g.hitsTaken,1);
  direct.advance(direct.s.warning+direct.s.duration/2+.01);
  assert.equal(direct.g.hitsTaken,1);
  const high=enter();
  high.g.player.z+=80;high.advance(high.s.warning+high.s.duration/2);
  assert.equal(high.g.hitsTaken,0);
  for(const id of Object.keys(api.CHARACTERS)){
    const {g,s,advance}=enter(id);
    assert.ok(g.attack(1));
    g.player.actionTime=Game.MOVES[g.player.action].hit[0];
    advance(s.warning+s.duration/2-.055);
    assert.equal(g.snow.intercepts,1,id);
    assert.equal(g.hitsTaken,0);assert.equal(g.energy,8);
    advance(s.warning+s.duration/2);
    assert.equal(g.energy,8);assert.equal(g.hitsTaken,0);
    g.energy=97;
    advance(s.period+s.warning+s.duration/2);
    assert.equal(g.energy,100);
  }
});
test('every route bolt waits for its own full first warning',()=>{
  for(let id=18;id<27;id++){
    const g=game(id);
    const shots=g.snow.signs.filter(s=>s.kind==='bolt');
    for(let i=0;i<5*60;i++){
      g.time=i/60;g.updateHazards(1/60);
      for(const s of shots){
        if(g.time<s.startsAt)assert.equal(s.phase,'idle');
        else if(g.time<s.startsAt+s.warning-.00001)assert.equal(s.phase,'warning');
        else if(g.time<s.startsAt+s.warning+.1&&g.time>s.startsAt+s.warning+.00001)assert.equal(s.phase,'flying');
      }
    }
  }
});
test('all nine route signals align to real ledges. Every boss warns before firing and leaves no active bolts on retry',()=>{
  const scenes=new Set();
  for(let id=18;id<27;id++){
    const g=game(id,'zhaoxue');
    scenes.add(g.level.scene);
    for(const s of g.snow.signs){
      assert.ok(g.platforms.some(p=>p.z===s.z&&p.x1<(s.x1+s.x2)/2&&p.x2>(s.x1+s.x2)/2));
      if(s.kind==='bolt')assert.ok(s.warning>.7&&s.duration<s.period-s.warning);
    }
    const boss=g.spawnEnemy(g.level.bossX,'boss');
    boss.phase2=true;g.time=20;g.updateHazards(1/60);
    const first=g.snow.arena;
    assert.equal(first.phase,'warning');assert.equal(g.snow.volleyIndex,1);
    g.time=21.26;g.updateHazards(1/60);assert.equal(first.phase,'flying');
    g.time=26;g.updateHazards(1/60);
    assert.equal(g.snow.volleyIndex,2);assert.equal(g.snow.arena.phase,'warning');
    g.loadLevel(id);assert.equal(g.snow.arena,null);assert.equal(g.snow.intercepts,0);
  }
  assert.equal(scenes.size,9);
});
test('duel has the two new loadouts, full cross and reversed rear hit on either seat',()=>{
  global.InkRiverCombat=require('../games/alan/src/river-combat.js');
  require('../games/alan/online/engine.js');require('../games/alan/online/combat.js');
  const {Duel}=global.InkOnlineCombat;
  for(const slot of [0,1]){
    const pair=['zhaoxue','yanhui'];if(slot)pair.reverse();
    const duel=new Duel(pair,()=>.9);
    for(const {player} of duel.games){
      const {hp,scale}=combat.hero(player.character);
      assert.deepEqual([player.hp,player.maxHp,player.visualScale],[hp,hp,scale]);
    }
    duel.games[1].player.x=duel.games[0].player.x+118;
    const keys=[{},{}];keys[slot].skill2=true;
    duel.update(keys);for(let i=0;i<77;i++)duel.update([{},{}]);
    const result=duel.snapshot().players;
    assert.equal(result[1-slot].hp,235-194);
    assert.ok(result[0].x>result[1].x);
  }
});
