/* Local trial overlay loaded before the start button. The shipping build does not import it. */
window.auditCandidate = function (cfg, g, rng, event) {
  if (cfg.profile === 'old') return {tick() {}};
  const V=window.VS,C=V.Config;
  const originalGold=V.Shop.pickupValue;
  C.DROP.GOLD_ORB_MULT=12;
  C.DROP.GOLD_ORB_CHANCE_EARLY=.045;
  C.DROP.GOLD_ORB_CHANCE_AFTER_BOSS=.09;
  V.Shop.pickupValue=function(xp,kind) {
    if (kind==='gold') return Math.ceil(xp/C.DROP.GOLD_ORB_MULT)*2;
    if (kind==='super') return 20;
    return originalGold(xp,kind);
  };
  V.Shop.levelReward=(game,count)=>Number.isInteger(count)&&count>0?V.Shop.earn(game,6*count):0;
  for(const [id,attr] of [['dmg','damageMul'],['aspd','attackSpeedMul']])
    C.UPGRADES.find(x=>x.id===id).apply=p=>{p[attr]*=1.08;};
  C.PET.FAERIE_REGEN=6;
  const bolt=C.WEAPONS.bolt.stats;
  C.WEAPONS.bolt.stats=function(level) {
    const s=bolt(level);
    s.damage=13+4.5*(level-1); s.cooldown=1.15-.075*(level-1); return s;
  };
  const original=V.Shop.price;
  V.Shop.price=function(game,choice){
    if(choice.kind==='forge')return V.EndlessForge.price(game,choice.id);
    const noInflation=Object.assign({},game,{shop:Object.assign({},game.shop,{purchases:0})});
    return Math.ceil(original(noInflation,choice)*(1+.014*Math.min(25,game.shop.purchases)));
  };
  V.EndlessForge.price=function(game,id,n=1){
    if(!['duel','sight','echo','vigor'].includes(id)||![1,5].includes(n))return 0;
    const rank=game.forge?.ranks[id]||0;
    return Array.from({length:n},(_,k)=>Math.ceil(70+18*Math.min(rank+k,10)+8*Math.max(0,rank+k-10))).reduce((a,b)=>a+b,0);
  };
  // Shorter lull followed by low-intensity spawns. The first boss retains its time.
  const rest=C.PHASES.find(p=>p.id==='rest'), boss=C.PHASES.find(p=>p.id==='boss');
  rest.until=258;
  C.PHASES.splice(C.PHASES.indexOf(boss),0,{id:'regroup',from:258,until:300,spawnMul:1.35,batchMul:.55,typeBias:null,noSpawn:false});
  // Stable event RNG separate from hit/drop draws. Event actors obey the normal cap.
  const events=[
    {id:'escort',types:['brute','skeleton'],count:5, hp:1.6, pay:48},
    {id:'intercept',types:['wraith','bat'],count:7,hp:1.25,pay:42},
    {id:'siege',types:['elite','zombie'],count:4,hp:1.35,pay:60},
    {id:'pursuit',types:['ghost','brute'],count:6,hp:1.45,pay:54}
  ];
  let next=365, active=null, last='';
  function tick(t) {
    if(active){
      const cleared=active.actors.every(e=>e.dead);
      if(cleared||t>=active.until||g.level!==active.chapter){
        const pay=cleared?V.Shop.earn(g,active.pay):0;
        event('contract_end',{id:active.id,win:cleared,pay});active=null;
      }
    }
    if(t<next||active||g.state!=='playing'||g.enemies.boss)return;
    const pool=events.filter(x=>x.id!==last), select=pool[Math.floor(rng()*pool.length)];
    last=select.id; next=t+95+Math.floor(rng()*26);
    const risk=cfg.id==='A'||cfg.id==='B'||(cfg.id==='C'&&g.player.hp/g.player.maxHp>.65)||(cfg.id==='E'&&rng()<.5);
    event('contract_offer',{id:select.id,risk,options:2});
    if(!risk)return;
    const actors=[];
    for(let i=0;i<select.count&&g.enemies.list.length<C.SPAWN.MAX_ENEMIES;i++)
      actors.push(V.Enemies.spawn(g.enemies,C.ENEMY_TYPES[select.types[i%2]],g,{hpMult:select.hp}));
    if(actors.length)active={id:select.id,actors,pay:select.pay,until:t+30,chapter:g.level};
  }
  return {tick};
};

