/* Telemetry lives inside the browser tab. Every fight uses the shipped Game.step. */
(() => {
'use strict';
function stream(seed) {
  let s=seed>>>0;
  return ()=>{s=(s+0x6D2B79F5)>>>0;let t=Math.imul(s^s>>>15,s|1);
    t^=t+Math.imul(t^t>>>7,t|61);return ((t^t>>>14)>>>0)/4294967296;};
}
const rnd=(v)=>Math.round(v*1000)/1000;
let g,V,C,cfg,decision,visual,trial,frame=0,stop='',lastHit='',events=[],rows=[],cohorts=[];
let damage=0,mainDamage=0,hitLoss=0,hits=0,spawnHP=0,spawnN=0,mainBefore=0,damageBefore=0;
let healed=0,lifeHeal=0,wardBlocks=0,shaved=0,revives=0,orbCoins=0,orbXP=0,goldXP=0,levelCoins=0;
let lastStock='',lastLevel=-1,shopDue=0,rolls=0,forgePaid=0,forgeCore=0,lastBenchBucket=-1;
let newKinds=new Set(),ports=new Map(), endInfo=null, lastSampleFrame=-1;
let maxVisible=0,screenTickMax=0;
let lastDir={x:1,y:0};
const now=()=>g.totalTime+g.time;
const event=(type,extra={})=>events.push({t:rnd(now()),type,...extra});
const key=c=>c.kind+'/'+c.id+(c.schoolId?'/'+c.schoolId:'');
const offers=()=>g.shop.offers.filter(o=>o&&!o.sold&&!o.unavailable);
function applicable(c) {
  if(c.kind==='gear')return !g.player.gear||g.player.gear.size<V.Gear.capacity;
  return c.kind!=='supply'||g.player.hp<g.player.maxHp;
}
function action(c) {
  if(c.kind==='gear')return 'equip/'+V.Gear.items[c.id].family;
  return key(c);
}
function stock(reason) {
  const signature=g.shop.offers.map(o=>o?.token||'-').join(',');
  if(signature===lastStock)return;
  lastStock=signature;event('shelf',{reason,coins:g.shop.coins,n:g.shop.purchases,
    offers:g.shop.offers.map(o=>o?{id:key(o.choice),price:o.price,token:o.token,locked:o.locked}:null)});
}
function effective() {
  return new Set(offers().filter(o=>o.price<=g.shop.coins&&applicable(o.choice)).map(o=>action(o.choice))).size;
}
function sheet() {
  const p=g.player,w=p.weapons.find(w=>w.id==='bolt'),s=V.Weapons.statsFor(g,'bolt',w.level,w);
  const m=p.damageMul*(p.gear?V.Gear.damageMul(g):1)*(p.hp<=p.maxHp*.5?1+p.lastStandBonus:1);
  const crit=Math.min(1,p.critChance+(p.gear?V.Gear.critBonus(p):0));
  return s.damage*m*(1+crit)*(s.count+p.projBonus)*p.attackSpeedMul/s.cooldown;
}
function build() {
  const p=g.player, ranks=g.forge?.ranks;
  return {p:JSON.parse(JSON.stringify(p)),level:g.level,mode:g.mode,coins:g.shop.coins,pet:g.pets.id,
    ranks:ranks?{...ranks}:null};
}
function costStats() {
  const p=g.player;
  return {power:rnd(sheet()),maxHp:rnd(p.maxHp),regen:rnd(p.gear?V.Gear.regen(p):p.regen),armor:p.armor,steal:p.lifesteal||0};
}
function seen(id) {if(!newKinds.has(id)){newKinds.add(id);event('new_content',{id});}}
function instrumentation() {
  const orig=V.Enemies.hurt;
  V.Enemies.hurt=function(game,e,amt,crit,x,y,isMain) {
    const old=Math.max(0,e.hp); const result=orig(game,e,amt,crit,x,y,isMain);
    const actual=Math.min(old,Math.max(0,old-e.hp));
    damage+=actual;if(isMain===true||isMain===game.player.weapons[0]?.id)mainDamage+=actual;
    if(old>0&&e.dead&&(e.boss||e.elite))event(e.boss?'boss_kill':'elite_kill',{id:e.type,uid:e.uid});
    return result;
  };
  const attach=V.Encounters.attach;
  V.Encounters.attach=function(e,game){
    const v=attach(e,game);
    if(!e.boss){spawnHP+=e.maxHp;spawnN++;}
    seen('enemy/'+e.type);
    if(e.boss||e.elite)event(e.boss?'boss_spawn':'elite_spawn',{id:e.type,uid:e.uid,hp:rnd(e.maxHp),damage:rnd(e.damage),speed:rnd(e.speed)});
    return v;
  };
  window.auditPickup=orb=>{orbCoins+=orb.coins;const v=orb.super?0:orb.value;orbXP+=v;if(orb.gold)goldXP+=v;};
  const take=V.Player.takeDamage;
  V.Player.takeDamage=function(p,amt,game,x,y,opt){
    const before=p.hp,wasWard=p.gear?.ward, v=take(p,amt,game,x,y,opt);
    if(wasWard&&!p.gear.ward)wardBlocks++;
    if(v>0) {
      hits++;const loss=Math.max(0,before-p.hp);hitLoss+=loss;
      const stack=new Error().stack;
      if(stack.includes('moveAndCollide')) lastHit='contact/'+(game.enemies.list.find(e=>e.x===x&&e.y===y)?.type||'enemy');
      else if(opt?.acid)lastHit=stack.includes('updatePools')?'acid_pool':'acid_shot';
      else if(stack.includes('stages.js'))lastHit='cold';
      else if(stack.includes('encounters.js'))lastHit='chapter_attack';
      else lastHit='boss_attack';
      event('hit',{src:lastHit,loss:rnd(loss),hp:rnd(p.hp)});
    }
    return v;
  };
  const heal=V.Player.heal;
  V.Player.heal=function(p,amount,game){const v=heal(p,amount,game);healed+=v;return v;};
  const movement=V.Player.update;
  V.Player.update=function(p,dt,...args){const old=p.hp;const v=movement(p,dt,...args);healed+=Math.max(0,p.hp-old);return v;};
  const onKill=V.Encounters.onKill;
  // onKill precedes the kill's own lifesteal write. Read the remaining HP capacity.
  V.Encounters.onKill=function(game,e){const v=onKill(game,e);
    if(game.player.alive)lifeHeal+=Math.min(game.player.lifesteal||0,Math.max(0,game.player.maxHp-game.player.hp));return v;};
  const revive=V.Pets.tryRevive;
  V.Pets.tryRevive=function(game){const v=revive(game);if(v){revives++;event('revive',{pet:game.pets.id});}return v;};
  for(const name of ['gainXp','grantLevel']) {
    const fn=V.Player[name];
    V.Player[name]=function(p,...args){const from=p.level;const v=fn(p,...args);
      if(p.level>from)event('level',{from,to:p.level,source:name,cardOptions:0});return v;};
  }
  const lvReward=V.Shop.levelReward;
  V.Shop.levelReward=function(game,n){const v=lvReward(game,n);levelCoins+=v;return v;};
  const oldUpdate=V.Shop.update;
  V.Shop.update=function(game){const due=oldUpdate(game);if(due)stock('free');return due;};
}
const prefs={
 A:['weapon-up/bolt','buff/proj','buff/aspd','buff/dmg','school/bolt','weapon-new/prism','weapon-new/garlic','buff/crit'],
 B:['buff/pickup','gear/magnet','gear/weight','gear/sieve','buff/luck','weapon-up/bolt','weapon-new/garlic','buff/proj'],
 C:['weapon-up/bolt','weapon-new/garlic','weapon-new/drone','buff/dmg','buff/proj','buff/regen','buff/aspd','buff/pickup'],
 D:['buff/regen','buff/maxhp','buff/armor','weapon-new/frost','weapon-new/garlic','buff/fieldDressing','gear/suture','weapon-up/bolt']
};
function ranking(c) {
  if(cfg.id==='E')return decision()*100;
  if(c.kind==='tactic')return c.id===({A:'focus',B:'survey',C:'focus',D:'ward'})[cfg.id]?99:54;
  if(c.kind==='evolution')return 125;
  const k=key(c), i=prefs[cfg.id].indexOf(k);
  if(i>=0)return 110-i*3;
  if(c.kind==='weapon-up')return 76;
  if(c.kind==='weapon-new')return 70;
  if(c.kind==='school')return 68;
  if(c.kind==='buff')return 58;
  return applicable(c)?48:25;
}
function forgeVisit() {
  if(!g.forge||g.mode!=='endless')return;
  const prefs={A:['echo','sight'],B:['sight','echo'],C:['echo','duel','vigor'],D:['vigor','duel'],E:['duel','sight','echo','vigor']};
  const ids=prefs[cfg.id],id=cfg.id==='E'?ids[Math.floor(decision()*ids.length)]:ids[g.forge.completed%ids.length];
  const price=V.EndlessForge.price(g,id);
  g.shop.view='forge';
  const pre=costStats(),rank=g.forge.ranks[id],wallet=g.shop.coins;
  if(g.forge.cores>0 && V.Shop.useCore(g,id)){
    forgeCore++;const paid=wallet-g.shop.coins;
    event('forge_core',{id,rank,waived:price-paid,...(paid?{price:paid}:{}),pre,post:costStats()});
  }else if(g.shop.coins>=price+((cfg.id==='B')?170:80)&&V.Shop.forge(g,id,price,1)){
    forgePaid++;event('forge_buy',{id,rank,price,pre,post:costStats()});
  }
  g.shop.view='stock';
}
function visit(t) {
  if(!V.Game.openShop(g))throw Error('shop entry');
  const expert=cfg.pilot==='route';
  const limit=cfg.id==='E'?1:expert?4:cfg.id==='B'?2:3;
  const actions=[],initial=offers().map(o=>key(o.choice));
  const eff=effective(), cash=g.shop.coins, affordable=offers().filter(o=>o.price<=cash).length;
  let rejected=0;
  for(let k=0;k<limit;k++) {
    let pool=offers().filter(o=>o.price<=g.shop.coins);
    if(cfg.id==='B'&&t>55&&t<600&&g.player.weapons[0].level>=3)
      pool=pool.filter(o=>g.shop.coins-o.price>=Math.min(150,Math.floor(t/3))||prefs.B.slice(0,5).includes(key(o.choice)));
    if(!pool.length)break;
    const ranked=pool.map(o=>({o,score:ranking(o.choice)})).sort((a,b)=>b.score-a.score);
    const {o}=ranked[0], before=costStats(), index=g.shop.offers.indexOf(o);
    const bucket=Math.floor(t/120), doBench=cfg.mode==='campaign'&&lastBenchBucket!==bucket;
    const preBuild=doBench?build():null;
    if(!V.Game.buyShop(g,index,o.token)){rejected++;break;}
    actions.push(key(o.choice));const rec={id:key(o.choice),price:o.price,pre:before,post:costStats(),effBefore:pool.length};
    if(doBench){lastBenchBucket=bucket;rec.benchBefore=preBuild;rec.benchAfter=build();}
    event('buy',rec);
    if(o.choice.kind==='evolution')event('evolution',{id:o.choice.id});
    if(o.choice.kind==='weapon-new'||o.choice.kind==='school'||o.choice.kind==='evolution')seen('build/'+key(o.choice));
  }
  if(g.shop.coins>(cfg.id==='B'?190:65)&&offers().filter(o=>o.price<=g.shop.coins&&applicable(o.choice)).length<2 && g.shop.refreshes<(cfg.id==='E'?0:expert?12:cfg.id==='A'?4:2)) {
    const price=V.Shop.refreshCost(g);if(V.Game.refreshShop(g)){rolls++;event('reroll',{price});stock('paid');}
  }
  forgeVisit();
  event('visit',{cash,initial,affordable,eff,actions,rejected,passed:initial.filter(x=>!actions.includes(x)).length});
  V.Game.closeShop(g);
}
function steer(t) {
  const p=g.player, novice=cfg.id==='E', center=g.world.w/2, boss=g.enemies.boss;
  let cx=center,cy=center,r=novice?425:310;
  if(boss&&!boss.dead){cx=boss.x;cy=boss.y;r=novice?320:195;}
  let dx=p.x-cx, dy=p.y-cy, dist=Math.hypot(dx,dy)||1;
  if(dist===1&&dx===0&&dy===0)dx=1;
  const radial=Math.max(-1.7,Math.min(1.7,(r-dist)/90));
  let vx=-dy/dist+radial*dx/dist, vy=dx/dist+radial*dy/dist;
  if(!novice) {
    const shrine=g.stage?.shrines.find(s=>!s.used);
    if(shrine&&Math.hypot(shrine.x-p.x,shrine.y-p.y)<530){
      const d=Math.hypot(shrine.x-p.x,shrine.y-p.y)||1;vx=(shrine.x-p.x)/d*2;vy=(shrine.y-p.y)/d*2;
    } else if(!boss) {
      let best=null,score=0;
      for(const a of g.pickups.gems){
        const d=Math.hypot(a.x-p.x,a.y-p.y);if(d<70||d>430||a.magnet)continue;
        const weight=(a.gold?2:1)*(1.1+((a.x-p.x)*vx+(a.y-p.y)*vy)/(d*2))/(d+100);
        if(weight>score){best=a;score=weight;}
      }
      if(best){const d=Math.hypot(best.x-p.x,best.y-p.y)||1;const w=cfg.id==='B'?1.25:.77;vx+=w*(best.x-p.x)/d;vy+=w*(best.y-p.y)/d;}
    }
  }
  let near=Infinity;
  if(g.auditWaypoint&&!novice){
    const x=g.auditWaypoint.x-p.x,y=g.auditWaypoint.y-p.y,d=Math.hypot(x,y)||1;
    if(d>55){vx=x/d*3;vy=y/d*3;}
    else {vx=-y/d;vy=x/d;}
  }
  for(const e of g.enemies.list){
    if(e.dead)continue;const x=p.x-e.x,y=p.y-e.y,d=Math.hypot(x,y)||1,edge=d-e.radius;
    near=Math.min(near,edge);
    if(edge<88){const w=(88-edge)/88*(novice?.48:1.15);vx+=x/d*w;vy+=y/d*w;}
  }
  if(!novice)for(const s of [...g.enemies.shots,...(g.bossShots||[]),...g.encounters.shots]){
    const x=p.x-s.x,y=p.y-s.y,d=Math.hypot(x,y)||1;if(d<90){vx+=x/d;vy+=y/d;}
  }
  if(p.x<210)vx+=1.7;if(p.x>g.world.w-210)vx-=1.7;
  if(p.y<210)vy+=1.7;if(p.y>g.world.h-210)vy-=1.7;
  const len=Math.hypot(vx,vy)||1;
  if(cfg.pilot==='route'){
    const expected=[];
    for(const e of g.enemies.list){
      if(e.dead)continue;
      const x=e.x-p.x,y=e.y-p.y,d=Math.hypot(x,y)||1;
      if(d>420)continue;
      const speed=e.speed*(e.slowT>0?e.slowMul:1);
      expected.push([x,y,-x/d*speed,-y/d*speed,e.radius+16,e.boss?2:1]);
    }
    for(const s of [...g.enemies.shots,...(g.bossShots||[]),...g.encounters.shots])
      if(Math.hypot(s.x-p.x,s.y-p.y)<430)expected.push([s.x-p.x,s.y-p.y,s.vx||0,s.vy||0,(s.r||s.radius||8)+16,1.5]);
    let best=-Infinity,dir=lastDir,canDash=p.dashCd<=0&&!novice&&near<69,dash=false;
    const speed=p.speed*(p.gear?V.Gear.moveMul(p):1)*p.stageSpeedMul;
    for(let j=0;j<24;j++){
      const a=j*Math.PI/12,x=Math.cos(a),y=Math.sin(a);
      for(let k=0;k<=(canDash?1:0);k++){
        let score=0.8*(x*vx+y*vy)/len+0.9*(x*lastDir.x+y*lastDir.y)-k*0.25;
        for(const dt of [.24,.68,1.05]){
          const travel=speed*dt+(k?110:0),nx=x*travel,ny=y*travel;
          const wall=Math.min(p.x+nx,p.y+ny,g.world.w-p.x-nx,g.world.h-p.y-ny);
          if(wall<130)score-=(130-wall)*.05;
          if(wall<32)score-=25;
          for(const [ex,ey,mx,my,r,weight] of expected){
            const ddx=ex+mx*dt-nx,ddy=ey+my*dt-ny;
            if(Math.abs(ddx)>135||Math.abs(ddy)>135)continue;
            const d=Math.hypot(ddx,ddy)-r;
            if(d<75)score-=weight*(75-d)*(d<5?.095:.016)/(dt+.5);
          }
        }
        if(score>best){best=score;dir={x,y};dash=!!k;}
      }
    }
    lastDir=dir;V.Input.setAxis(dir.x,dir.y);
    if(dash)V.Player.dash(p,dir,g);return;
  }
  const pause=novice&&t%14<2;
  V.Input.setAxis(pause?0:vx/len,pause?0:vy/len);
  if(!novice&&near<31&&p.dashCd<=0)V.Player.dash(p,V.Input.getAxis(),g);
}
function screenList() {
  const cam=g.world.camera;
  return g.enemies.list.filter(e=>!e.dead&&e.x+e.radius>=cam.x&&e.y+e.radius>=cam.y&&e.x-e.radius<=cam.x+cam.w&&e.y-e.radius<=cam.y+cam.h);
}
function cohortTick(t,screen,close=false) {
  for(let i=cohorts.length-1;i>=0;i--){
    const h=cohorts[i],k=h.list.filter(e=>e.dead).length,done=k>=Math.ceil(.8*h.list.length);
    if(done||close||h.chapter!==g.level){event('cohort',{at:h.at,n:h.list.length,k,clear:done,dt:rnd(t-h.at)});cohorts.splice(i,1);}
  }
  if(!close&&frame%900===0&&screen.length){
    const regular=screen.filter(e=>!e.boss);
    if(regular.length)cohorts.push({at:t,list:regular,chapter:g.level});
  }
}
function snap(){
  const t=now(),p=g.player,sc=screenList(),enemies=g.enemies.list.filter(e=>!e.dead),ordinary=enemies.filter(e=>!e.boss);
  const n=ordinary.length, avg=field=>n?rnd(ordinary.reduce((a,e)=>a+e[field],0)/n):null;
  const pool=offers(),prices=pool.map(o=>o.price),types={};
  for(const e of sc)types[e.type]=(types[e.type]||0)+1;
  cohortTick(t,sc);
  const stepSec=Math.max(1/60,(frame-lastSampleFrame)/60);
  const row={t:rnd(t),stage:g.level+1,local:rnd(g.time),phase:g.mode==='campaign'?V.Phases.at(g.time).id:'wave'+g.endlessWave,lv:p.level,xp:rnd(p.xp),need:Number.isFinite(p.xpNeeded)?p.xpNeeded:null,
    coins:g.shop.coins,earned:g.shop.earned,spent:g.shop.spent,purchases:g.shop.purchases,rolls,forgePaid,forgeCore,orbCoins,levelCoins,orbXP,goldXP,
    prices,stock:pool.map(o=>key(o.choice)),legal:pool.length,afford:pool.filter(o=>o.price<=g.shop.coins).length,eff:effective(),forge:g.forge?{ranks:{...g.forge.ranks},p:['duel','sight','echo','vigor'].map(id=>V.EndlessForge.price(g,id)),cores:g.forge.cores,done:g.forge.completed}:null,
    hp:rnd(p.hp),maxHP:rnd(p.maxHp),regen:rnd(p.gear?V.Gear.regen(p):p.regen),steal:p.lifesteal||0,armor:p.armor,shield:!!p.gear?.ward,wardBlocks,hits,hpLost:rnd(hitLoss),healed:rnd(healed),lifeHeal:rnd(lifeHeal),revives,
    kills:p.kills,actual:rnd(damage),main:rnd(mainDamage),dps:rnd((damage-damageBefore)/stepSec),mainDps:rnd((mainDamage-mainBefore)/stepSec),sheet:rnd(sheet()),gross:rnd(p.damageDealt),
    field:enemies.length,screen:sc.length,screenMax:Math.max(sc.length,screenTickMax),types,enemyHP:avg('maxHp'),enemyDamage:avg('damage'),enemySpeed:avg('speed'),spawnN,spawnHP:rnd(spawnHP),
    boss:g.enemies.boss?.type||'',bossHP:rnd(g.enemies.boss?.hp||0),pet:g.pets.id||'',weapons:p.weapons.map(w=>w.id+'@'+w.level+(w.evolved?'*':'')+(w.schoolId?'~'+w.schoolId:'')),owned:V.Gear.owned(p).length,unique:newKinds.size};
  maxVisible=Math.max(maxVisible,row.screenMax);screenTickMax=0;
  damageBefore=damage;mainBefore=mainDamage;lastSampleFrame=frame;rows.push(row);
}
function draw(){
  const rand=Math.random;Math.random=visual;
  try{V.Renderer.render(g.deps.renderer,g,g.animTime,1/60);V.Hud.update(g);}
  finally{Math.random=rand;}
}
window.auditPrepare=function(options) {
  cfg=options;g=VS.Game.current;V=VS;C=VS.Config;V.Audio.setMuted(true);
  V.Audio.unlock(); // initialise cosmetic audio noise before the run RNG starts
  Math.random=stream(cfg.seed);decision=stream(cfg.seed^0x8c7b);visual=stream(cfg.seed^0x7abe);
  trial=window.auditCandidate(cfg,g,stream(cfg.seed^0x3f00),event);
};
window.auditStart=function(){
  if(g.state!=='playing'||g.player.weapons[0].id!=='bolt')throw Error('start menu did not start selected loadout');
  instrumentation();lastLevel=g.level;event('start',{mode:g.mode,hunter:g.hunter,initialCoins:g.shop.coins,viewport:[g.world.camera.w,g.world.camera.h]});
  stock('start');draw();snap();
};
function stateEvents(){
  if(g.state==='petselect'||g.state==='relicselect'){
    const kind=g.state==='petselect'?'pet':'relic', choices=kind==='pet'?g.petChoices:g.relicChoices;
    const preferred=kind==='pet'?({A:'faerie',B:'lemonPig',C:'faerie',D:'pig'})[cfg.id]:'hourglass';
    const idx=cfg.id==='E'?Math.floor(decision()*choices.length):Math.max(0,choices.findIndex(x=>x.id===preferred));
    event('choice',{kind,options:choices.map(x=>x.id),picked:choices[idx].id});seen(kind+'/'+choices[idx].id);V.Game.choose(g,idx);
  }
  if(g.state==='levelclear'){cohortTick(now(),[],true);event('clear',{stage:g.level+1});V.Game.nextLevel(g);}
  if(g.level!==lastLevel){lastLevel=g.level;seen('biome/'+g.level);stock('biome');}
}
window.auditAdvance=function(batch) {
  for(let i=0;i<batch&&!endInfo;i++){
    if(g.state!=='playing')throw Error('unexpected state '+g.state);
    const t=now();
    if(t+1e-6>=shopDue){visit(t);shopDue+=cfg.id==='E'?24:cfg.pilot==='route'?4:cfg.id==='B'?12:8;}
    if(frame%(cfg.id==='E'?36:9)===0)steer(t);
    trial.tick(t);
    const oldContracts=g.forge?.completed||0;
    g.animTime+=1/60;V.Game.step(g,1/60);frame++;
    if(g.forge&&g.forge.completed!==oldContracts)event('commission',{count:g.forge.completed});
    stateEvents();
    if(frame%6===0)screenTickMax=Math.max(screenTickMax,screenList().length);
    if(frame%60===0)snap();
    if(frame%600===0)draw();
    if(g.state==='gameover'||now()+1e-6>=cfg.ceiling){
      stop=g.state==='gameover'?(g.victory?'victory':g.failedClear?'deadline':'death'):'cap';
      if(stop==='cap'&&g.mode==='endless'){V.Game.pause(g);V.Game.endRun(g,{reason:'审查预设无尽观测上限'});}
      if(lastSampleFrame!==frame)snap();
      cohortTick(now(),[],true);event('end',{reason:stop,lastHit,detail:g.failReason});
      endInfo={t:rnd(now()),reason:stop,lastHit,detail:g.failReason||'',lv:g.player.level,kills:g.player.kills,coins:g.shop.coins,
        earned:g.shop.earned,spent:g.shop.spent,buys:g.shop.purchases,rolls,forgePaid,forgeCore,maxVisible,cheated:g.cheated,stage:g.level+1};
    }
  }
  const packet={samples:rows,events,end:endInfo};rows=[];events=[];return packet;
};
})();

