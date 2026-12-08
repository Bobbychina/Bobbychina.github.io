/* Second trial. All hooks are scoped to the audit page and its private save. */
(() => {
const first=window.auditCandidate;
window.auditCandidate=function(cfg,g,rng,event){
  if(cfg.profile!=='loop')return first(cfg,g,rng,event);
  first({...cfg,profile:'trial'},g,rng,event);
  const V=VS,C=V.Config,time=()=>g.totalTime+g.time,settings=cfg.tune;
  const originalCreate=V.Shop.create;
  V.Shop.create=()=>({...originalCreate(),coins:settings.start});
  C.PHASES.find(p=>p.id==='horde').batchMul=settings.hordeBatch;C.SPAWN.BATCH_GROWTH=settings.batchGrowth;
  window.auditWaveClock=game=>game.mode==='campaign'&&game.level>0?Math.max(settings.chapterEntryClock,game.time):game.time;
  window.auditXp=level=>Math.round(6+3*(level-1)+1.2*(level-1)**2);
  C.DROP.SUPER_ORB_CHANCE=settings.superChance;
  let bucket=42,last=0;
  window.auditCoin=function(game,coins){
    const t=time(),rate=settings.incomePerSecond[t<300?0:t<900?1:2];
    bucket=Math.min(settings.reserve,bucket+Math.max(0,t-last)*rate);last=t;
    const grant=Math.min(Math.floor(bucket),coins);bucket-=grant;return grant;
  };
  window.auditBounty=f=>16+Math.min(12,Math.floor(f.completed/3));
  window.auditCoreDrop=f=>(f.completed+1)%3===0;
  V.EndlessForge.price=function(game,id,n=1){
    if(!['duel','sight','echo','vigor'].includes(id)||![1,5].includes(n))return 0;
    const rank=game.forge?.ranks[id]||0;
    return Array.from({length:n},(_,i)=>70+settings.forgeSlope[0]*Math.min(rank+i,10)+settings.forgeSlope[1]*Math.max(0,rank+i-10)).reduce((a,b)=>a+b,0);
  };
  const useCore=V.Shop.useCore;
  V.Shop.useCore=function(game,id){
    const price=Math.ceil(settings.coreCashFraction*V.EndlessForge.price(game,id));
    if(game.shop.coins<price||!useCore(game,id))return false;
    game.shop.coins-=price;game.shop.spent+=price;return true;
  };
  const tactics={focus:['集中火力','55 秒内攻击速度提高 18%'],ward:['随身护符','55 秒内抵消下一次实际伤害的 55%'],survey:['拾荒信标','55 秒内拾取半径提高 45%']};
  let active='',until=0,discount=false;
  const origPool=V.Game.upgradePool,apply=V.Game._applyChoice,price=V.Shop.price;
  V.Game.upgradePool=function(game){
    let pool=origPool(game);
    const t=time(),maxRank=Math.min(8,3+Math.floor(t/settings.weaponGateSeconds));
    pool=pool.filter(c=>c.kind!=='weapon-up'||(game.player.weapons.find(w=>w.id===c.id)?.level||0)<maxRank);
    if(t>=300&&t>=until)for(const [id,[name,desc]] of Object.entries(tactics))
      pool.push({kind:'tactic',id,name,desc:desc.replace('55',String(settings.tacticSeconds)),icon:'◆',tag:'本轮战术 · 三选一',color:'#6ea6c0',weight:14});
    return pool;
  };
  V.Shop.price=function(game,c){
    if(c.kind!=='tactic')return price(game,c);
    return Math.ceil(settings.tacticPrices[time()<900?0:1]*(discount?.65:1));
  };
  V.Game._applyChoice=function(game,c){
    if(c.kind!=='tactic')return apply(game,c);
    if(!Object.hasOwn(tactics,c.id)||time()<until)return false;
    active=c.id;until=time()+settings.tacticSeconds;discount=false;event('tactic',{id:c.id,until});return true;
  };
  const weapons=V.Weapons.update,pick=V.Pickups.update,hurt=V.Player.takeDamage;
  V.Weapons.update=function(state,dt,game){
    const p=game.player,old=p.attackSpeedMul;if(active==='focus'&&time()<until)p.attackSpeedMul*=1.18;
    try{return weapons(state,dt,game);}finally{p.attackSpeedMul=old;}
  };
  V.Pickups.update=function(state,dt,game){
    const p=game.player,old=p.pickupRadius;if(active==='survey'&&time()<until)p.pickupRadius*=1.45;
    try{return pick(state,dt,game);}finally{p.pickupRadius=old;}
  };
  V.Player.takeDamage=function(p,amt,game,...args){
    const charged=active==='ward'&&time()<until;
    const result=hurt(p,charged?amt*.45:amt,game,...args);
    if(charged&&result>0)active='';return result;
  };
  const jobs=[
    {id:'灯阵',types:['brute','skeleton'],speed:1,hp:2},
    {id:'截击',types:['wraith','bat'],speed:1.28,hp:1.45},
    {id:'破围',types:['elite','zombie'],speed:1.02,hp:2.25},
    {id:'追猎',types:['ghost','brute'],speed:1.15,hp:1.75}
  ];
  let next=330,challenge=null,lastJob='';
  function tick(t){
    if(challenge){
      const c=challenge,p=g.player,inside=Math.hypot(p.x-c.x,p.y-c.y)<92;
      if(inside)c.dwell+=1/60;
      const win=c.dwell>=3&&c.mobs.every(e=>e.dead);
      if(win||t>=c.until||g.level!==c.chapter){
        const gain=win?V.Shop.earn(g,c.pay):0;
        if(win)discount=true;
        event('contract_end',{id:c.id,win,pay:gain,dwell:+c.dwell.toFixed(2),fee:c.fee});
        challenge=null;g.auditWaypoint=null;
      }
    }
    if(t<next||challenge||g.state!=='playing'||g.enemies.boss)return;
    const pool=jobs.filter(j=>j.id!==lastJob),j=pool[Math.floor(rng()*pool.length)];
    lastJob=j.id;next=t+90+Math.floor(rng()*31);
    const wants=cfg.id==='A'||cfg.id==='B'||(cfg.id==='C'&&g.player.hp/g.player.maxHp>.65)||(cfg.id==='E'&&rng()<.45);
    const fee=t<900?24:36,pay=fee+48, risk=wants&&g.shop.coins>=fee;
    event('contract_offer',{id:j.id,risk,options:g.shop.coins>=fee?2:1,fee,pay});
    if(!risk)return;
    g.shop.coins-=fee;g.shop.spent+=fee;
    const angle=rng()*2*Math.PI,dist=260+140*rng(),p=g.player;
    const x=Math.max(210,Math.min(g.world.w-210,p.x+dist*Math.cos(angle)));
    const y=Math.max(210,Math.min(g.world.h-210,p.y+dist*Math.sin(angle)));
    g.auditWaypoint={x,y};const mobs=[];
    for(let i=0;i<6&&g.enemies.list.length<C.SPAWN.MAX_ENEMIES;i++){
      const a=i*Math.PI/3,e=V.Enemies.spawn(g.enemies,C.ENEMY_TYPES[j.types[i%2]],g,{x:x+120*Math.cos(a),y:y+120*Math.sin(a),hpMult:j.hp});
      e.speed*=j.speed;mobs.push(e);
    }
    challenge={id:j.id,mobs,x,y,dwell:0,until:t+24,chapter:g.level,pay,fee};
  }
  return {tick};
};
})();

