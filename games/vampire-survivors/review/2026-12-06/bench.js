/* A second isolated page measures a marginal purchase under the same target panel.
   These are counterfactual bench DPS, never substituted for in-run hit telemetry. */
window.auditBench=function(data) {
 const V=VS,layout=[[48,0],[72,28],[90,-40],[110,50],[145,24],[190,-20],[245,50],[320,0]];
 function test(s,seed) {
   let rng=seed>>>0;
   Math.random=()=>{rng=(Math.imul(rng,1664525)+1013904223)>>>0;return rng/4294967296;};
   const g=V.Game.create({data:{}}),p=structuredClone(s.p);
   Object.assign(g,{player:p,mode:s.mode,level:s.level,state:'playing',levelDef:V.Levels.def(s.level)});
   if(s.ranks)g.forge={ranks:{...s.ranks},completed:0};
   g.shop.coins=s.coins;p.x=1600;p.y=1600;p.damageDealt=0;p.facing={x:1,y:0};p.kills=0;
   for(const w of p.weapons)w.cd=0;
   V.World.snapCamera(g.world,p.x,p.y,1100,720);
   const mobs=layout.map(([x,y],i)=>{
     const e=V.Enemies.spawn(g.enemies,V.Config.ENEMY_TYPES[i===7?'elite':'zombie'],g,{x:p.x+x,y:p.y+y});
     e.hp=e.maxHp=1e8;return e;
   });
   for(let i=0;i<720;i++){
     g.time+=1/60;
     mobs.forEach((e,j)=>{e.x=p.x+layout[j][0];e.y=p.y+layout[j][1];e.orbitCd=Math.max(0,e.orbitCd-1/60);});
     V.Enemies.rebuildGrid(g.enemies,g);V.Effects.beginFrame(g.fx);
     g.textBudget=0;g.sparkBudget=0;
     V.Weapons.update(g.weapons,1/60,g);V.Effects.update(g.fx,1/60);
   }
   return mobs.reduce((n,e)=>n+1e8-e.hp,0)/12;
 }
 const seeds=[1357,8741,4539];
 const avg=s=>seeds.reduce((a,seed)=>a+test(s,seed),0)/seeds.length;
 const before=avg(data.benchBefore),after=avg(data.benchAfter);
 return {before,after,dpsPerCoin:(after-before)/data.price,
   hpPerCoin:(data.post.maxHp-data.pre.maxHp)/data.price,
   regenPerCoin:(data.post.regen-data.pre.regen)/data.price,
   armorPerCoin:(data.post.armor-data.pre.armor)/data.price};
};

