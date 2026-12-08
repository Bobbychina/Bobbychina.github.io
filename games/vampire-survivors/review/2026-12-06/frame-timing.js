/* Passive 60 Hz observers. Original entity lifetime, start/kill events and random streams are untouched. */
window.startFrameTiming=function(g){
 const V=VS,DT=1/60,actors=new WeakMap(),lives=new Map(),finished=[],snapshots=[];
 let records=[],open=[],frame=0;
 const clock=()=>g.totalTime+g.time,T=t=>Math.round(t*60),rounded=x=>Math.round(x*1000)/1000;
 function inside(e){
   const c=g.world.camera;
   return e.x+e.radius>=c.x&&e.y+e.radius>=c.y&&e.x-e.radius<=c.x+c.w&&e.y-e.radius<=c.y+c.h;
 }
 function entered(m,t){if(m.enter===null&&inside(m.e))m.enter=t;}
 const birth=V.Encounters.attach;
 V.Encounters.attach=function(e,game){
   const result=birth(e,game);
   if(!e.boss){const m={e,birth:T(clock()),enter:null,death:null};actors.set(e,m);records.push(m);entered(m,m.birth);}
   return result;
 };
 const kill=V.Encounters.onKill;
 V.Encounters.onKill=function(game,e){
   const m=actors.get(e);
   if(m){m.death=T(clock());entered(m,m.death);}
   return kill(game,e);
 };
 function bin(kind,t){
   const minute=Math.floor((t||0)/3600),key=kind+'/'+minute;
   if(!lives.has(key))lives.set(key,{kind,minute,n:0,deaths:0,off:0,hist:new Map()});
   return lives.get(key);
 }
 function observe(kind,start,m,end){
   const b=bin(kind,start);b.n++;
   const died=m.death!==null,dt=Math.max(0,(died?m.death:end)-start);
   if(died){b.deaths++;if(m.enter===null)b.off++;}
   if(!b.hist.has(dt))b.hist.set(dt,[0,0]);
   b.hist.get(dt)[died?0:1]++;
 }
 function finish(t){
   const end=T(t);
   for(const m of records){observe('birth',m.birth,m,end);if(m.enter!==null)observe('entry',m.enter,m,end);}
   for(const s of open){
     const killed=s.list.map(m=>m.death).filter(x=>x!==null).sort((a,b)=>a-b);
     const q=Math.ceil(s.list.length*.8),clear=q>0&&killed.length>=q;
     snapshots.push({at:rounded(s.at*DT),stage:s.stage,n:s.list.length,k:killed.length,clear,
       frames:s.list.length?(clear?killed[q-1]:end)-s.at:null});
   }
   records=[];open=[];
 }
 const step=V.Game.step;
 V.Game.step=function(game,dt){
   const result=step(game,dt);frame++;
   const t=T(clock()),capture=frame%900===0,visible=capture?[]:null;
   for(const e of g.enemies.list){
     if(e.dead||e.boss)continue;const m=actors.get(e);if(!m)continue;
     if(m.enter===null||capture){const seen=inside(e);if(seen&&m.enter===null)m.enter=t;if(seen&&capture)visible.push(m);}
   }
   if(capture)open.push({at:t,stage:game.level+1,list:visible});
   if(game.state==='levelclear'||game.state==='gameover')finish(clock());
   return result;
 };
 return ()=>{
   finish(clock());
   for(const b of lives.values())finished.push({...b,hist:[...b.hist.entries()].sort((a,b)=>a[0]-b[0]).map(([t,v])=>[t,...v])});
   return {snapshots,lives:finished};
 };
};

