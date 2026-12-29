'use strict';
// Run with node --test tools/alan-river-motion.test.cjs
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {Game,world}=require('./alan-river-fixture.cjs')();
const {pose,project}=world.InkRiverMotion;
const {moves}=world.InkRiverCombat;
const chains={
  duchuan:['dc1','dc2','dc3'],tingyu:['ty1','ty2','ty3','ty4'],
  yanhui:['yh1','yh2','yh3'],zhaoxue:['zx1','zx2','zx3','zx4']
};
const heroes=Object.keys(chains);
const dt=1/60;
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} != ${b}`);
const arc=a=>Math.atan2(Math.sin(a),Math.cos(a));
function campaign(character) {
  const g=new Game({random:()=>.91,build:{character}});
  g.loadLevel(0);g.skipStory();
  return g;
}

test('both feet cross the hip, stay on the ground in stance and lift on the return',()=>{
  for(const id of heroes) {
    const g=campaign(id), p=g.player, frames=[];
    for(let i=0;i<53;i++) {
      g.update(dt,{move:1});
      const q=pose(p,g.time);
      if(i>=12) frames.push({q,x:p.x,phase:p.runPhase,scale:p.visualScale/.65});
    }
    for(const [side,offset] of [['front',0],['back',.5]]) {
      let supports=0;
      const xs=frames.map(({q})=>q[side+'X']);
      assert.ok(Math.min(...xs)<-10&&Math.max(...xs)>10);
      const stance=frames.filter(({phase})=>(phase+offset)%1<p.runSt);
      for(let i=1;i<stance.length;i++) {
        const a=stance[i-1],b=stance[i];
        if(b.x-a.x>g.runSpeed*dt+.001) continue;
        near(b.q[side+'Y'],0);
        near(a.x+a.q[side+'X']*a.scale,b.x+b.q[side+'X']*b.scale);
        supports++;
      }
      assert.ok(supports>4&&frames.some(({q})=>q[side+'Y']<-10));
    }
  }
});

test('reversing keeps the weapon in place, tolerates timing corrections and settles after braking',()=>{
  for(const id of heroes) {
    const g=campaign(id), p=g.player;
    let before;
    for(let i=0;i<20;i++){
      g.update(dt,{move:1});
      before=pose(p,g.time);
    }
    g.update(dt,{move:-1});
    assert.ok(p.turnT>0&&p.facing===-1);
    const turned=pose(p,g.time);
    near(turned.handX,-before.handX);near(turned.handY,before.handY);
    near(Math.cos(turned.angle),-Math.cos(before.angle));
    near(Math.sin(turned.angle),Math.sin(before.angle));
    const view={...p};
    pose(view,g.time);
    view.facing=1;
    pose(view,g.time+dt);
    view.actionTime+=.06;
    const predicted=pose(view,g.time+.06);
    view.actionTime-=.025;
    const corrected=pose(view,g.time+.07);
    near(predicted.angle,corrected.angle);
    for(let i=0;i<30;i++) {
      g.update(dt,{move:i<14?-1:0});
      if(i===14) assert.ok(p.brakeT>0);
      pose(p,g.time);
    }
    assert.equal(p.action,'idle');
    assert.deepEqual(pose(p,g.time),pose(p,g.time,true));
  }
});

test('the same double jump and held attack keep their timing with or without drawing',()=>{
  for(const id of heroes) {
    const g=campaign(id), control=campaign(id);
    let rotation=0,prev,land=false;
    const chain=new Set();
    for(let i=0;i<255;i++) {
      const input={move:i>=12&&i<54?1:0,jump:i===76||i===92,attack:i>=166&&i<222,attackPress:i===166};
      g.update(dt,{...input});control.update(dt,{...input});
      const p=g.player, q=pose(p,g.time);
      if(p.action==='air'&&prev) rotation+=arc(q.roll-prev.roll);
      if(p.action==='land'&&q.height<30) land=true;
      if(moves[p.action]) chain.add(p.action);
      if(prev&&p.actionTime===0){
        near(q.handX,prev.handX);near(q.handY,prev.handY);
        near(arc(q.angle-prev.angle),0);
      }
      prev=q;
      assert.deepEqual(p,control.player);
    }
    near(rotation,2*Math.PI);
    assert.ok(land);
    assert.deepEqual([...chain],chains[id]);
  }
});

test('all attacks reach full extension on each original beat and recover without a reset',()=>{
  for(const [action,move] of Object.entries(moves)){
    const p={character:heroes.find(id=>chains[id][0].slice(0,2)===action.slice(0,2)),action:'idle',actionTime:0};
    pose(p,0);p.action=action;
    for(const [t]of move.beats) {
      p.actionTime=t;
      near(pose(p,t).force,1);
    }
    let prev;
    for(let i=0;i<=move.dur*120;i++){
      p.actionTime=i/120;
      const q=pose(p,p.actionTime,true);
      assert.ok(Object.values(q).every(Number.isFinite),action);
      if(prev) {
        assert.ok(Math.abs(arc(q.angle-prev.angle))<.57,action);
        assert.ok(Math.abs(q.flight-prev.flight)<.075,action);
      }
      prev=q;
    }
    p.actionTime=move.dur;
    const end=pose(p,move.dur,true);
    near(end.force,0);near(end.flight,0);
  }
});

test('twin rings alternate the leading wrist across all four K beats',()=>{
  for(const [i,action] of chains.zhaoxue.entries()){
    const at=moves[action].hit[0];
    const p={character:'zhaoxue',action,actionTime:at};
    const q=pose(p,at,true);
    near(q.offLead,i%2);
    assert.ok(i%2?q.offX>q.handX+10:q.handX>q.offX+10,action);
    assert.ok(Math.cos(i%2?q.offAngle:q.angle)>.85,action);
    let previous;
    for(let frame=0;frame<120*moves[action].dur;frame++){
      p.actionTime=frame/120;
      const current=pose(p,p.actionTime,true);
      if(previous)assert.ok(Math.abs(arc(current.offAngle-previous.offAngle))<.57,action);
      previous=current;
    }
  }
});
test('loaded arrows stay on the drawing wrist before release and only one shaft takes flight',()=>{
  const {shotLead}=world.InkRiverMotion;
  for(const [action,move] of Object.entries(moves).filter(([id])=>id.startsWith('yh'))){
    for(const [i,[at]] of move.beats.entries()){
      if(action==='yhLift'&&i===0)continue;
      const p={character:'yanhui',action,actionTime:at-shotLead-.001};
      const aim=pose(p,p.actionTime,true);
      near(aim.shaft,1);
      near(aim.offX,aim.handX-aim.string*Math.cos(aim.angle));
      near(aim.offY,aim.handY-aim.string*Math.sin(aim.angle));
      p.actionTime=at;
      const loose=pose(p,p.actionTime,true);
      near(loose.shaft,0);
      near(loose.draw,0);
      assert.ok(Math.hypot(loose.handX-loose.offX,loose.handY-loose.offY)>loose.string+15,action);
    }
  }
});
test('the umbrella stays open for the parry and does not spin again after the catch',()=>{
  const p={character:'tingyu',action:'tyGuard',actionTime:.045};
  near(pose(p,0).open,1);
  p.action='tyCast';
  for(const t of [.24,.44,.67,.83,.93]) {
    p.actionTime=t;
    const q=pose(p,t);
    if(t<.68) assert.ok(q.flight>.7);
    else near(q.flight,0);
  }
  p.action='idle';
  for(let i=0;i<9;i++) {
    p.actionTime=i*dt;
    const q=pose(p,.94+i*dt);
    near(arc(q.spin),0);
  }
});

test('pose history stays local to each actor and ignores ghosts, time resets and reused slots',()=>{
  const a={character:'duchuan',action:'run',actionTime:1,runPhase:.45,facing:1};
  const q=pose(a,1);
  a.action='tyCast';pose(a,1.01,true);
  a.action='dc1';a.actionTime=0;
  near(pose(a,1.02).angle,q.angle);
  assert.deepEqual(pose({...a},1.02),pose(a,1.02,true));
  a.character='tingyu';a.action='idle';
  assert.deepEqual(pose(a,1.03),pose(a,1.03,true));
  a.action='run';
  assert.deepEqual(pose(a,0),pose(a,0,true));
  for(const character of ['nameless','mingxiao','panshan'])
    assert.equal(world.InkRiverArt.actor(null,{character},0),false);
});

for(const pair of [heroes.slice(0,2),heroes.slice(2)])
test('duel projection follows host gait without accumulating prediction for '+pair.join('/'),()=>{
  global.InkRiverCombat=require('../games/alan/src/river-combat.js');
  require('../games/alan/online/engine.js');
  require('../games/alan/online/combat.js');
  const duel=new global.InkOnlineCombat.Duel(pair,()=>.5);
  const input=[{move:1},{move:-1}];
  for(let i=0;i<14;i++) duel.update(input);
  const before=duel.snapshot().players;
  duel.update(input);
  const after=duel.snapshot().players;
  for(const [i,packet] of before.entries()){
    const view={...packet};
    for(const key of ['runPhase','runA','runSt','turnT','brakeT','speedRatio'])
      assert.ok(Number.isFinite(packet[key]),key);
    Object.freeze(packet);
    project(view,packet,dt);
    project(view,packet,dt);
    near(view.x,after[i].x);near(view.runPhase,after[i].runPhase);
    project(view,packet,0);
    near(view.x,packet.x);near(view.runPhase,packet.runPhase);
  }
  const jump={...before[0],action:'air',z:17,vz:-400,flipT:.1};
  const view={...jump};
  project(view,jump,dt);
  near(view.flipT,.1+dt);near(view.z,17-400*dt);
  project(view,jump,.06);near(view.z,0);near(view.flipT,0);
  project(view,{...jump,z:0,vz:600,flipT:0},dt);near(view.z,10);
  const sparse={...before[0],runPhase:undefined,turnT:undefined,brakeT:undefined};
  project(view,sparse,dt);
  assert.ok(Number.isFinite(view.runPhase)&&view.brakeT===0&&view.turnT===0);
  const rush={...before[0],action:'dcRush',actionTime:.42,runV:0};
  project(view,rush,.06);near(view.x,rush.x+13);
  project(view,rush,0);near(view.x,rush.x);
});
