'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const campaign=require('./alan-river-fixture.cjs');
const {world,Game}=campaign();
const {InkGrowth:api,InkRiverRoad:road,InkStoryContent:story,InkStoryTimeline:timeline,InkMotion:motion}=world;
const fresh=(clears=0)=>api.normalize({cleared:Array(clears).fill(true),coins:1500,talent:12});
const roundTrip=s=>api.normalize(JSON.parse(JSON.stringify(s)));
const receipt=(index,key='walk-'+index)=>({index,runId:key,rank:'S',won:true,bossDefeated:true,activity:{kills:3,skillHits:5}});
const player=(character,build={})=>{
  const g=new Game({random:()=>.51,build:{character,...build}});
  g.loadLevel(9);g.skipStory();return g;
};
function frames(g,n,input={}) {
  for(let i=0;i<n;i++) {
    const prev=motion.snapshot(g);
    g.update(1/60,input);
    assert.equal(motion.validate(g,prev,1/60),null);
  }
}
test('volume I retains its original unlock, old balances, ranks and gacha ownership',()=>{
  const old={version:6,coins:937,gems:53,talent:8,cleared:Array(9).fill(true),ranks:{8:'SSS'},
    selectedCharacter:'mingxiao',characters:{mingxiao:{owned:true}},mingxiao:{heroLevel:4,skills:{rise:2}}};
  const save=roundTrip(api.normalize(old));
  assert.deepEqual([save.coins,save.gems,save.talent,save.ranks[8]],[937,53,8,'SSS']);
  assert.equal(save.cleared.length,27);
  assert.equal(api.build(save).character,'mingxiao');assert.equal(api.build(save).heroLevel,4);
  assert.ok(api.scrollComplete(save));assert.ok(api.selectCharacter(save,'panshan'));
  assert.ok(!api.selectCharacter(fresh(8),'panshan'));assert.equal(api.levelStatus(save,9).state,'available');
  assert.equal(api.levelStatus(save,10).state,'locked');
  assert.equal(api.levelStatus(fresh(8),9).state,'locked');
  assert.equal(api.levelStatus(save,18).state,'locked');
  assert.equal(api.levelStatus(save,27).state,'unavailable');
  for (const id of [-1,8,9.5,27,90]) assert.equal(road.status(fresh(18),id).state,'unavailable');
  assert.equal(api.levelStatus(api.normalize({unlocked:2}),1).state,'available');
});
test('clear chain, trial, duplicate, locked, defeat, repeat and reload',()=>{
  let s=fresh(9);
  const before=JSON.stringify(s);
  for(const bad of [{trial:true},{won:false},{bossDefeated:false},{index:10},{index:18},{rank:'F'}]) {
    assert.equal(api.grantClear(s,{...receipt(9),...bad}).granted,false);
  }
  assert.equal(JSON.stringify(s),before);
  for (let i=9;i<18;i++){
    const start=s.coins, gems=s.gems;
    assert.equal(api.levelStatus(s,i).state,'available');
    const win=api.grantClear(s,receipt(i),()=>.1);
    assert.ok(win.granted&&win.first);assert.equal(win.qualifiedNow,false);
    assert.equal(s.coins-start,api.REWARDS[i].first);
    assert.equal(s.gems-gems,api.GEM_REWARDS[i].first);
    s=roundTrip(s);
    assert.equal(s.ranks[i],'S');assert.equal(s.completed,i+1);
    assert.equal(api.ownsCharacter(s,'tingyu'),i>=11);
    assert.equal(api.grantClear(s,receipt(i)).granted,false);
    const replay=api.grantClear(s,{...receipt(i,'again-'+i),rank:'B'},()=>.01);
    assert.ok(replay.granted&&!replay.first);
    assert.equal(replay.coins,api.REWARDS[i].repeat);
    assert.equal(replay.gems,api.GEM_REWARDS[i].repeat);
    assert.equal(replay.talent,1);assert.equal(s.ranks[i],'S');
  }
  assert.equal(s.completed,18);
  assert.equal(api.economyView(s).daily.clears,18);
});
test('each new hero spends the same wallet on their own build',()=>{
  assert.ok(api.selectCharacter(fresh(),'duchuan'));
  assert.ok(!api.selectCharacter(fresh(11),'tingyu'));
  let s=fresh(12);
  for(const id of ['duchuan','tingyu']){
    assert.ok(api.selectCharacter(s,id));assert.equal(api.build(s).heroLevel,1);
    assert.equal(api.build(s).skills.rise,0);
    for (const key of ['hero','rise','pierce','ult'])assert.ok(api.purchase(s,key).purchased);
    s=roundTrip(s);const b=api.build(s);
    assert.deepEqual([b.character,b.heroLevel,b.skills.rise,b.skills.pierce,b.ultLevel],[id,2,1,1,1]);
  }
  assert.deepEqual([s.coins,s.talent,s.heroLevel,s.panshan.heroLevel,s.mingxiao.heroLevel],[1260,4,1,1,1]);
  assert.equal(api.normalize({selectedCharacter:'tingyu'}).selectedCharacter,'nameless');
});
test('eighteen expansion stage layouts have reachable seals, supported spawns, and phased bosses',()=>{
  const layouts=new Set(),plans=new Set();
  for (const [i,l] of road.levels.entries()){
    const g=player('duchuan');g.loadLevel(i+9);g.skipStory();
    const supported=(x,z)=>l.platforms.some(p=>p.x1<=x&&x<=p.x2&&p.z===z);
    assert.equal(g.level.title,l.title);assert.equal(g.platforms.length,l.platforms.length);
    assert.ok(l.platforms.length>=13&&l.checkpoints.length&&l.hazards.length>=2);
    layouts.add(JSON.stringify(l.platforms.map(p=>[p.type,p.z])));
    assert.ok(l.waves.length>=3);
    for (const [j,w] of l.waves.entries()){
      assert.ok(!j||w.at>l.gates[j-1].x-22);
      assert.ok(w.enemies.every(e=>supported(e.x,e.z)&&e.x>w.at&&e.x<(l.gates[j]?.x??l.bossAt)-22));
    }
    for (const f of l.checkpoints)assert.ok(supported(f.x,f.z)&&f.x<l.bossAt-24);
    for(const h of l.hazards)assert.ok(h.x2<l.bossAt&&h.telegraph>.5&&h.active>0&&supported(h.x1,h.z));
    g.player.x=l.bossAt;g.updateMap(0);
    assert.ok(!g.bossSpawned);assert.ok(g.player.x<=l.gates[0].x-22);
    const boss=g.spawnEnemy(l.bossX,'boss');
    boss.phase2=true;
    const strings=l.turn.map(()=>g.choosePlan(boss));
    plans.add(JSON.stringify(strings));
    if (i%9===8) {
      assert.ok(l.finalBoss);
      g.choosePlan(boss);
      boss.phase3=true;
      assert.deepEqual([...g.choosePlan(boss)],[...l.last[0]]);
      for(const plan of l.last.slice(1))assert.deepEqual([...g.choosePlan(boss)],[...plan]);
    }
    for(const id of [...l.bossPlan,...strings.flat(),...(l.last||[]).flat()])assert.ok(id==='back'||Game.ENEMY_MOVES[id]);
  }
  assert.equal(layouts.size,18);assert.equal(plans.size,18);
});
test('54 scenes, exact story durations and one completion event per episode',()=>{
  assert.equal(story.chapters.length,27);
  for(const [id,ch] of story.chapters.entries()){
    const events=[];
    const g=new Game({onEvent:k=>events.push(k)});
    g.loadLevel(id);
    assert.equal(ch.title,g.level.title);assert.equal(ch.enemy,g.level.enemy);
    for(const phase of ['intro','outro']){
      const shots=ch[phase];
      assert.ok(shots.length>=3&&shots.every(f=>f.text.length>0&&f.text.length<=65&&f.duration>=5&&f.duration<=7.5));
      assert.equal(g.storyDuration,timeline.duration(shots));assert.equal(g.state,phase);
      g.skipStory();g.skipStory();
      if(phase==='intro'){
        assert.equal(g.time,0);assert.equal(g.state,'playing');g.beginOutro();assert.equal(g.state,'playing');
        g.bossDefeated=true;g.waveCleared.fill(true);
        if(id>=9){g.beginOutro();assert.equal(g.state,'playing');}
        g.checkpoints.forEach(f=>{f.visited=true});g.beginOutro();
      }
    }
    assert.equal(g.state,'won');assert.equal(events.filter(k=>k==='complete').length,1);
  }
});
test('spear tip rewards spacing. Air hits and cooldowns obey the motion limits',()=>{
  const damage=distance=>{
    const g=player('duchuan'),e=g.spawnEnemy(g.player.x+distance,'blade');
    assert.ok(g.attack(1));frames(g,9);
    return e.maxHp-e.hp;
  };
  assert.equal(damage(98),29);assert.equal(damage(150),44);assert.equal(damage(230),0);
  for(const hero of ['duchuan','tingyu']){
    const g=player(hero);frames(g,1,{jump:true});frames(g,4);
    assert.ok(g.attack());assert.ok(Game.MOVES[g.player.action].air);
    frames(g,52);assert.ok(g.heavy());frames(g,70);assert.ok(!g.heavy());
    assert.ok(g.skill2(1));frames(g,76);assert.ok(!g.skill2(1));
    assert.ok(!g.ultimate());g.energy=100;assert.ok(g.ultimate());frames(g,126);
    assert.equal(g.energy,0);assert.equal(g.player.action,'idle');
  }
});
test('umbrella turns a well-timed hit into a counter. Late attacks still hurt',()=>{
  const g=player('tingyu');const e=g.spawnEnemy(g.player.x+95,'blade');
  g.heavy();frames(g,6);
  assert.equal(g.hurtPlayer(15,e),false);assert.ok(g.player.turned);
  frames(g,20);assert.equal(e.maxHp-e.hp,278);assert.equal(g.hitsTaken,0);
  frames(g,30);assert.ok(g.hurtPlayer(15,e));assert.equal(g.hitsTaken,1);
});

test('all eighteen expansion bosses can take all four full ultimates, then recover normally',()=>{
  for (const [character,damage] of [['duchuan',750],['tingyu',702],['yanhui',706],['zhaoxue',716]]) {
    for (let i=9;i<27;i++) {
      const g=new Game({random:()=>.91,build:{character}});
      g.loadLevel(i);g.skipStory();
      g.waveCleared.fill(true);
      g.waveProgress=g.waveMarkers.length;
      g.checkpoints.forEach(flag=>{flag.visited=true;});
      g.player.x=g.level.bossAt;
      g.updateMap(1/60);
      frames(g,85);
      const foe=g.enemies.find(e=>e.boss);
      g.player.x=foe.x-170;
      g.player.z=foe.z=86;
      g.energy=100;
      frames(g,1,{ultimate:true});frames(g,169);
      assert.equal(foe.maxHp-foe.hp,damage,character+' vs '+g.level.enemy);
      assert.equal(foe.held,false);
      assert.equal(g.energy,0);
    }
  }
});
test('the last hit of multi-hit skills earns ink once',()=>{
  for (const key of ['duchuan','tingyu']) {
    const g=player(key);
    g.spawnEnemy(g.player.x+130,'blade');g.energy=0;
    frames(g,1,key==='duchuan'?{heavy:true}:{skill2:true});
    frames(g,64);
    assert.equal(g.energy,3.5);
  }
});

test('the campaign fills in absent skill levels before either hero attacks',()=>{
  for (const character of ['duchuan','tingyu']) {
    const g=player(character,{skills:{pierce:1}});
    assert.equal(g.build.skills.rise,0);
    assert.equal(g.build.ultLevel,0);
    const foe=g.spawnEnemy(g.player.x+100,'blade');
    frames(g,1,{heavy:true});frames(g,45);
    assert.ok(foe.hp<foe.maxHp);
  }
});
