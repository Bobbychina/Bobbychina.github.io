/* 远征操作的状态边界。快速时钟只用于此处夹具；对局数据另跑浏览器。 */
'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),context={console,innerWidth:1100,innerHeight:720};
context.window=context;vm.createContext(context);
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
for (const tag of html.matchAll(/src="(js\/(?:core\/(?:namespace|utils|save|scores)|game\/[\w-]+)\.js)[^"]*"/g))
  vm.runInContext(fs.readFileSync(path.join(root,tag[1]),'utf8'),context,{filename:tag[1]});
const V=context.VS;V.Audio={play(){},unlock(){}};
function game(seed=0,data={},challenge='standard'){
  const g=V.Game.create({data,input:{getAxis:()=>({x:0,y:0})}});
  V.Game.start(g,{seed,challenge,startWeapon:'bolt'});return g;
}
function offer(g){g.time=g.expedition.nextAt-g.totalTime;V.Expedition.tick(g,1/60);return g.expedition.offer;}
function clearOffer(g){g.time=g.expedition.offer.until-g.totalTime+.1;V.Expedition.tick(g,1/60);}
const a=game(),b=game();assert.equal(a.expedition.seed,0);
assert.equal(game(0,{fieldJournal:['relay','relay']},'surge').expedition.challenge,'standard');
assert.equal(game(4294967295,{fieldJournal:['relay','hunt']},'surge').expedition.challenge,'surge');
assert.equal(JSON.stringify(offer(a)),JSON.stringify(offer(b)));
assert.equal(new Set(a.expedition.rules.slice(1)).size,3);
assert.equal(JSON.stringify(a.expedition.rules),JSON.stringify(b.expedition.rules));
const ruleGames=Array.from({length:5},(_,i)=>game(61101+i));
assert.ok(new Set(ruleGames.map(g=>g.expedition.rules.join(','))).size>1);
const watch=ruleGames[0];watch.level=watch.expedition.rules.indexOf('watch');V.Game.openShop(watch);
assert.equal(V.Expedition.tactics(watch)[0].price,Math.round((48+6*watch.level)*.85));
const tick=a.time,cash=a.shop.coins;V.Game.pause(a);V.Game.step(a,100);
assert.equal(a.time,tick);assert.equal(V.Expedition.chooseRoute(a,'relay'),false);V.Game.resume(a);
const paid=a.expedition.offer.choices.find(c=>c.id!=='relay').id;
a.shop.coins=0;assert.equal(V.Expedition.chooseRoute(a,paid),false);a.shop.coins=cash;
assert.ok(V.Expedition.chooseRoute(a,paid));const mission=a.expedition.mission;
assert.equal(a.shop.spent,mission.fee);assert.equal(V.Expedition.chooseRoute(a,paid),false);
if(paid==='hunt')V.Enemies.kill(a,mission.enemy);
else {a.player.x=mission.x;a.player.y=mission.y;V.Expedition.tick(a,1/60);assert.equal(mission.stage,1);a.player.x=mission.x;a.player.y=mission.y;}
V.Expedition.tick(a,1/60);
assert.equal(a.expedition.done,1);assert.equal(a.shop.coins,cash-mission.fee+mission.reward);
V.Expedition.tick(a,1/60);assert.equal(a.expedition.done,1);
if(paid==='hunt'){
  const boss=V.Enemies.spawnBoss(a.enemies,a);assert.equal(boss.maxHp,2450*.88);assert.equal(a.expedition.bossCuts,0);
}
assert.ok(V.Expedition.chooseRoute(b,'relay'));let m=b.expedition.mission;
b.player.x=m.x;b.player.y=m.y;
for(let i=0;i<181;i++){b.time+=1/60;V.Expedition.tick(b,1/60);}
assert.equal(b.expedition.done,1);assert.equal(b.shop.coins,74);
offer(b);clearOffer(b);assert.equal(b.expedition.skipped,1);
offer(b);assert.ok(V.Expedition.chooseRoute(b,'relay'));V.Expedition.enter(b);
assert.equal(b.expedition.mission,null);assert.equal(b.expedition.failed,1);
b.expedition.guards.push({uid:9});V.Expedition.enter(b,true);assert.equal(b.expedition.guards.length,1);
V.Expedition.enter(b);assert.equal(b.expedition.guards.length,0);
b.cheated=true;V.Expedition.finish(b);assert.ok(!b.data.fieldJournal);b.cheated=false;V.Expedition.finish(b);
assert.ok(b.data.fieldJournal.includes('relay'));
const t=game();V.Game.openShop(t);t.shop.view='supplies';
assert.ok(V.Game.choose(t,1));assert.equal(t.shop.coins,0);assert.equal(V.Game.choose(t,1),false);
V.Game.closeShop(t);t.player.invuln=0;V.Player.takeDamage(t.player,20,t,0,0);
assert.equal(t.expedition.active.charges,1);
t.player.invuln=1;V.Player.takeDamage(t.player,20,t,0,0);assert.equal(t.expedition.active.charges,1);
t.player.invuln=0;V.Player.takeDamage(t.player,20,t,0,0);assert.equal(V.Expedition.has(t,'ward'),false);
const f=game();assert.equal(V.Expedition.flare(f,false),false);
const enemy=V.Enemies.spawn(f.enemies,V.Config.ENEMY_TYPES.zombie,f,{x:f.player.x+30,y:f.player.y,hpTarget:200});
assert.ok(V.Expedition.flare(f,false));assert.equal(enemy.hp,162);assert.equal(V.Expedition.flare(f,false),false);
console.log('Expedition state checks passed: seeds, availability, wagers, completion, renewal, retreat, journal, shield and lantern.');
