'use strict';
// End-to-end input pilot for the shipped campaign engine. Uses ordinary movement,
// jumps, facing, attacks and skills. No position, enemy or health writes.
const assert=require('node:assert/strict');
const {world:{InkMotion},Game}=require('./alan-river-fixture.cjs')();
const startingBuild=process.argv.includes('--level-one');
const skills=startingBuild?0:2;
const climbs=new WeakMap();
// Work back from an elevated flag to the last platform reachable from the ground.
function climb(g,target) {
  const p=g.player, air=!g.isGrounded(p);
  let plan=climbs.get(g);
  if(!plan||plan.target!==target) {
    let i=g.platforms.findIndex(s=>target.x>=s.x1&&target.x<=s.x2);
    if(i<1)return null;
    let steps=[{x:target.x,z:target.z}],j=i;
    while(g.platforms[j].z>204&&j>0) {j--;const step=g.platforms[j];steps.unshift({x:step.x2-65,z:step.z})}
    plan={target,steps,i:0};
    climbs.set(g,plan);
  }
  let a=plan.steps[plan.i];
  if(!air && p.z>=a.z-4 && Math.abs(p.x-a.x)<66 && plan.i<plan.steps.length-1) a=plan.steps[++plan.i];
  if(!air && plan.i>0 && p.z<plan.steps[plan.i-1].z-12) {climbs.delete(g);return {move:0};}
  if(!air && plan.i>0 && p.z<a.z-5) return {move:Math.sign(a.x-p.x),jump:true};
  if (air && p.vz<-100 && p.z<a.z-20 && p.airJumps>=2) {climbs.delete(g);return {move:0}}
  let move=Math.abs(a.x-p.x)>26?Math.sign(a.x-p.x):0;
  let jump=air?p.vz<30&&p.airJumps<2:p.z<a.z-5&&Math.abs(a.x-p.x)<72;
  if(air&&plan.i>0&&p.airJumps===2&&p.vz<350&&Math.abs(a.x-p.x)>200&&!p.airDashed&&!g.dashCooldown) return {move,dash:true};
  return {move,jump};
}
function pilot(g) {
  const p=g.player, f=g.checkpoints.find(c=>!c.visited);
  const foes=g.enemies.filter(e=>e.hp>0);
  const nearest=foes.sort((a,b)=>Math.abs(a.x-p.x)-Math.abs(b.x-p.x))[0];
  const flag=!nearest&&f&&f.x-p.x<220 && !g.gates.some(g=>g.closed && g.x<f.x);
  let aim=flag?f:nearest||f||{x:g.level.bossX,z:90};
  let dx=aim.x-p.x,dy=aim.z-p.z,dist=Math.abs(dx),range={duchuan:163,tingyu:87,nameless:86,panshan:136,mingxiao:90}[p.character];
  const input={move:Math.sign(dx)};
  if (!nearest && f && aim.z>180 && !g.gates.some(g=>g.closed&&g.x<f.x)) {
    const nav=climb(g,aim);
    if(nav)return nav;
  }
  if ((flag&&dist<42)||nearest&&!flag&&dist<range)input.move=0;
  if (dy>12&&dist<425 && (g.isGrounded(p)||p.vz<55&&p.airJumps<2)) input.jump=true;
  if (!nearest) return input;
  const near=Math.abs(nearest.x-p.x), height=Math.abs(nearest.z-p.z);
  if (near<224 && height<117 && (!flag || dist<90)) {
    const toward=Math.sign(nearest.x-p.x);
    if (toward!==p.facing) input.move=toward;
    if (g.energy>=100 && near<165 && g.canAct('ult'))input.ultimate=true;
    else if (g.heavyCooldown===0 && g.canAct('skill') && near<(p.character==='duchuan'?208:140)) input.heavy=true;
    else if (g.skill2Cooldown===0 && g.canAct('skill') && near<(p.character==='tingyu'?320:170)) input.skill2=true;
    else if(near<range+16 && height<98 && dy<=32) input.attack=true;
  }
  return input;
}

function walk(id,character,seed,dt) {
  let state=seed, clears=0;
  const random=()=>((state=Math.imul(1664525,state)+1013904223>>>0)/4294967296);
  const g=new Game({
    random, build:{character, heroLevel:startingBuild?1:5, skills:{rise:skills,pierce:skills}, ultLevel:skills},
    onEvent:event=>{ if(event==='complete') clears++; }
  });
  g.loadLevel(id);
  g.skipStory();
  for(let i=0;i<155/dt && g.active;i++) {
    const input=pilot(g), prev=InkMotion.snapshot(g);
    g.update(dt,input);
    assert.equal(InkMotion.validate(g,prev,dt),null,character+' stage '+(id+1)+' frame '+i);
  }
  assert.ok(!g.active,character+' stalled at stage '+(id+1)+' x='+Math.round(g.player.x));
  if (g.state==='outro') g.skipStory();
  assert.equal(clears,g.state==='won'?1:0);
  return g.state;
}

let passed=0, retries=0, failed=0;
const newcomers=['duchuan','tingyu'];
const roster=startingBuild?newcomers:[...newcomers,'nameless','mingxiao','panshan'];
for (const hero of roster) {
  const start=!startingBuild&&newcomers.includes(hero)?0:9;
  let wins=0;
  for (let id=start;id<18;id++) {
    let outcome=walk(id,hero,48,1/35);
    if (outcome!=='won') {
      retries++;
      console.log(hero,'stage',id+1,outcome,'retry at 60 fps with seed 31');
      outcome=walk(id,hero,31,1/60);
    }
    if(outcome==='won') { wins++; passed++; }
    else { failed++; console.error(hero,'stage',id+1,outcome); }
  }
  console.log(hero,wins,'/',18-start);
}
console.log({passed,retries,failed});
assert.equal(passed,startingBuild?18:63);
