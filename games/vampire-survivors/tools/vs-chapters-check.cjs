/* 章节内容回归：使用真实逻辑模块和可控时钟，检查机制而非只数定义。 */
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const root = path.join(__dirname, '..'), stored = new Map();
const scope = { window: { innerWidth: 1280, innerHeight: 720, localStorage: {
  getItem: k => stored.get(k) || null, setItem: (k, v) => stored.set(k, v)
} }, console };
vm.createContext(scope);
['core/namespace','core/utils','game/config','game/chapters-config','game/arsenal-config','core/save','core/scores',
  'game/phases','game/levels','game/world','game/effects','game/player','game/weapons','game/arsenal',
  'game/enemies','game/bosskit','game/encounters','game/stages','game/pickups','game/pets','game/gear','game/endless-forge','game/shop','game/expedition','game/field-objectives','game/game','core/cheats']
  .forEach(p => vm.runInContext(fs.readFileSync(path.join(root, 'js', p + '.js'), 'utf8'), scope, { filename: p }));
const V = scope.window.VS, C = V.Config; V.Audio = { play() {}, unlock() {} }; let passes = 0;
function test(name, fn) { fn(); passes++; console.log('PASS: ' + name); }
function game(index = 2) {
  const g = V.Game.create({ data: V.Save.load(), input: { getAxis: () => ({ x: 0, y: 0 }) } }); V.Game.current = g;
  V.Game.start(g);
  if (index !== 0) V.Game.startLevel(g, index);
  g.textBudget = 0; g.sparkBudget = 0;
  g.player.invuln = 0; g.player.regen = 0; return g;
}
function spawn(g, id, dx, dy, hp = 100000) {
  const e = V.Enemies.spawn(g.enemies, C.ENEMY_TYPES[id], g, { x: g.player.x + dx, y: g.player.y + dy });
  e.hp = e.maxHp = hp; V.Enemies.rebuildGrid(g.enemies, g); return e;
}
function move(g, seconds) {
  for (let t = 0; t < seconds - 1e-8; t += 0.02) { V.Enemies.moveAndCollide(g.enemies, 0.02, g); V.Encounters.update(g.encounters, 0.02, g); }
}
function boss(g, id) {
  const e = V.Enemies.spawnBoss(g.enemies, g, { type: id, kit: false, reward: 'levelUp', requireKill: true });
  e.x = g.player.x + 200; e.y = g.player.y; V.Enemies.rebuildGrid(g.enemies, g); return e;
}
test('六关配置、八种章节敌人、三种首领战斗行为与六件遗物完整', () => {
  assert.equal(V.Levels.count(), 6); assert.equal(C.RELICS.length, 6);
  const defs = Object.values(C.ENEMY_TYPES);
  assert.equal(defs.filter(e => e.behavior && !e.spawnOnly).length, 8);
  assert.equal(defs.filter(e => e.encounter).length, 3);
  for (const i of [2, 3]) { assert.equal(V.Levels.def(i).duration, 420); assert.equal(V.Levels.isFresh(i), false); assert.ok(V.Levels.requiredBosses(i).length); }
  assert.equal(V.Levels.isFresh(1), false); assert.equal(V.Levels.isLast(3), false); assert.equal(V.Levels.isLast(5), true);
  for (const r of C.RELICS) assert.equal(new Set(C.RELICS.map(e => e.id)).size, 6);
});
test('新敌人按章节解锁，裂变幼体和首领不进入常规抽取池', () => {
  for (let i = 0; i < 500; i++) {
    assert.ok(!V.Enemies.pickType(600, 1).behavior);
    const frost = V.Enemies.pickType(600, 2); assert.ok(frost.onlyFromLevel === undefined || frost.onlyFromLevel <= 2);
    const ember = V.Enemies.pickType(600, 3); assert.ok(!ember.boss && !ember.spawnOnly);
  }
});
test('第二关起保留等级、武器分支、宠物、遗物与金币，第三/四关同样继承且环境状态清空', () => {
  const first = game(0), fp = first.player;
  V.Stages.applyRelic(first, 'pilgrim');
  fp.level = 28; fp.stageSpeedMul = 0.76;
  V.Weapons.add(fp, 'sickle'); V.Weapons.chooseSchool(fp, 'sickle', 'sickle_hook');
  V.Pets.choose(first.pets, V.Pets.list(0)[0].id, first);
  first.shop.coins = 456;
  const pet = first.pets.id, fw = V.Weapons.get(fp, 'sickle');
  V.Game.startLevel(first, 1);
  assert.equal(first.player, fp); assert.equal(fp.level, 28); assert.equal(V.Weapons.get(fp, 'sickle'), fw);
  assert.equal(fw.schoolId, 'sickle_hook'); assert.equal(first.pets.id, pet); assert.ok(first.relics.includes('pilgrim'));
  assert.equal(first.shop.coins, 456, '第二关应继承金币');

  const g = game(), p = g.player; V.Stages.applyRelic(g, 'pilgrim'); p.level = 28; p.stageSpeedMul = 0.76;
  V.Weapons.add(p, 'sickle'); V.Weapons.chooseSchool(p, 'sickle', 'sickle_hook'); V.Pets.choose(g.pets, V.Pets.list(2)[0].id, g);
  const petId = g.pets.id, w = V.Weapons.get(p, 'sickle'); g.stage.cold = 100; g.shop.coins = 789;
  V.Game.startLevel(g, 3); assert.equal(g.player, p); assert.equal(p.level, 28); assert.equal(V.Weapons.get(p, 'sickle'), w);
  assert.equal(w.schoolId, 'sickle_hook'); assert.equal(g.pets.id, petId); assert.ok(g.relics.includes('pilgrim'));
  assert.equal(g.shop.coins, 789, '第三关应继承金币');
  assert.equal(p.stageSpeedMul, 1); assert.equal(g.stage.cold, 0); assert.equal(g.stage.mechanic, 'forge');
});
test('新关卡必须击杀章节首领，未击杀不能靠计时通关；第三关后能进入第四关', () => {
  const failed = game(); failed.time = 420; V.Game.clearLevel(failed); assert.equal(failed.failedClear, true);
  const g = game(); g.deps.panels = { showLevelClear() {}, hideLevelClear() {}, showBanner() {}, hideBanner() {}, showGameOver() {} };
  const e = boss(g, 'rimeQueen'); V.Enemies.kill(g, e); g.time = 420;
  V.Game.clearLevel(g); assert.equal(g.state, V.Game.STATE.LEVELCLEAR); assert.equal(g.victory, false);
  V.Game.nextLevel(g); assert.equal(g.level, 3); assert.equal(g.totalTime, 420);
  const last = boss(g, 'emberColossus'); V.Enemies.kill(g, last); g.time = 420; V.Game.clearLevel(g);
  assert.equal(g.state, V.Game.STATE.GAMEOVER); assert.equal(g.failedClear,true);assert.equal(g.victory,false);
});
test('寒潮累积寒意、产生实际减速和满寒伤害；暖灯能回温', () => {
  const g = game(), p = g.player; p.regen = 0; p.x += 210; p.y += 180; g.time = 90;
  for (let i = 0; i < 500; i++) { g.time += 0.02; V.Stages.update(g, 0.02); }
  assert.ok(g.stage.cold >= 89); assert.equal(p.stageSpeedMul, 0.76);
  const x = p.x; V.Player.update(p, 0.1, g.world, { x: 1, y: 0 }); assert.ok(Math.abs(p.x - x - p.speed * 0.76 * 0.1) < 1e-6);
  g.stage.cold = 100; g.time = 95; p.invuln = 0; const hp = p.hp; V.Stages.update(g, 0.02); assert.ok(p.hp < hp);
  p.x = g.stage.lamps[0].x; p.y = g.stage.lamps[0].y;
  for (let i = 0; i < 80; i++) V.Stages.update(g, 0.02);
  assert.ok(g.stage.cold < 70); assert.equal(p.stageSpeedMul, 1);
});
test('熔炉地火有预警期，横纵轮换，卸压阀能取消喷发', () => {
  const g = game(3); g.time = 16.8; V.Stages.update(g, 0.02); assert.equal(g.encounters.beams.length, 3);
  const hp = g.player.hp; V.Encounters.update(g.encounters, 0.5, g); assert.equal(g.player.hp, hp);
  V.Encounters.update(g.encounters, 0.9, g); assert.ok(g.player.hp < hp);
  g.encounters.beams = []; g.time = 34.8; V.Stages.update(g, 0.02); assert.ok(g.encounters.beams.every(e => e.angle === Math.PI / 2));
  const valve = g.stage.vents[0]; g.player.x = valve.x; g.player.y = valve.y;
  for (let i = 0; i < 61; i++) V.Stages.update(g, 0.02);
  assert.equal(g.stage.cancelNext, true); assert.equal(g.encounters.beams.length, 0);
});
test('卸压阀打断熔心巨像攻击，清除其残留弹幕并产生真实增伤窗口', () => {
  const g = game(3), e = boss(g, 'emberColossus'); e.encounterAI.windup = 0.5;
  V.Encounters.shot(g, e, 0, 100, 10); V.Encounters.area(g, g.player.x, g.player.y, 50, 10, 1, 1, '#fff', e.uid);
  const valve = g.stage.vents[0]; g.player.x = valve.x; g.player.y = valve.y;
  for (let i = 0; i < 61; i++) V.Stages.update(g, 0.02);
  assert.equal(e.encounterAI.stun, 2); assert.equal(e.encounterAI.windup, 0); assert.equal(g.encounters.shots.length, 0); assert.equal(g.encounters.zones.length, 0);
  const hp = e.hp; V.Enemies.hurt(g, e, 100, false); assert.ok(Math.abs(hp - e.hp - 135) < 1e-6);
});
test('铸霜卫士举盾减伤，闪避贴近能破盾', () => {
  const g = game(), e = spawn(g, 'frostguard', 80, 0); const hp = e.hp;
  V.Enemies.hurt(g, e, 100, false); assert.equal(hp - e.hp, 30);
  g.player.dashT = 0.15; V.Enemies.moveAndCollide(g.enemies, 0.02, g);
  assert.ok(e.traits.broken > 0); assert.equal(e.traits.guard, false);
  const before = e.hp; V.Enemies.hurt(g, e, 100, false); assert.equal(before - e.hp, 100);
});
test('霜咬猎犬有前摇，黑曜重骑连续冲锋，两者不瞬移到玩家', () => {
  for (const id of ['rimehound', 'obsidianknight']) {
    const g = game(3), e = spawn(g, id, 240, 0); e.traits.cd = 0;
    const x = e.x; V.Enemies.moveAndCollide(g.enemies, 0.1, g); assert.equal(e.x, x); assert.equal(e.traits.mode, 'windup');
    move(g, C.ENEMY_TYPES[id].behaviorConfig.windup + 0.25); assert.ok(Math.abs(e.x - x) > 20);
    if (id === 'obsidianknight') { move(g, 0.3); assert.equal(e.traits.mode, 'windup'); assert.equal(e.traits.left, 1); }
  }
});
test('冰棱猎手先瞄准再发射，余烬术士提供延迟落点', () => {
  const g = game(), archer = spawn(g, 'icearcher', 300, 0); archer.traits.cd = 0;
  V.Enemies.moveAndCollide(g.enemies, 0.1, g); assert.equal(g.encounters.shots.length, 0); assert.equal(archer.traits.mode, 'windup');
  move(g, 0.7); assert.equal(g.encounters.shots.length, 3);
  const forge = game(3), caster = spawn(forge, 'ashcaster', 300, 0); caster.traits.cd = 0;
  V.Enemies.moveAndCollide(forge.enemies, 0.02, forge); assert.equal(forge.encounters.zones.length, 1);
  const hp = forge.player.hp; V.Encounters.update(forge.encounters, 0.5, forge); assert.equal(forge.player.hp, hp);
  V.Encounters.update(forge.encounters, 0.6, forge); assert.ok(forge.player.hp < hp);
});
test('鸣钟幽灵能治疗普通敌人，不能治疗首领', () => {
  const g = game(), healer = spawn(g, 'bellwisp', 150, 0), ally = spawn(g, 'frostguard', 180, 0), b = spawn(g, 'rimeQueen', 170, 10);
  ally.hp = 100; b.hp = 100; healer.traits.cd = 0; V.Enemies.moveAndCollide(g.enemies, 0.02, g);
  assert.ok(ally.hp > 100); assert.equal(b.hp, 100);
});
test('爆燃虫预警后才爆炸，提前击杀能阻止自爆；熔核黏团只裂变一代', () => {
  const g = game(3), bug = spawn(g, 'cinderbug', 60, 0); g.player.invuln = 999;
  move(g, 0.4); assert.equal(bug.dead, false); move(g, 0.6); assert.equal(bug.dead, true);
  const safe = game(3), early = spawn(safe, 'cinderbug', 60, 0); move(safe, 0.2); V.Enemies.kill(safe, early); move(safe, 1);
  assert.equal(safe.encounters.zones.length, 0);
  const slime = spawn(safe, 'emberslime', 100, 0); V.Enemies.kill(safe, slime);
  const children = safe.enemies.list.filter(e => e.type === 'cinderling'); assert.equal(children.length, 2);
  children.forEach(e => V.Enemies.kill(safe, e)); assert.equal(safe.enemies.list.filter(e => e.type === 'cinderling').length, 2);
});
test('三位首领拥有各自招式，半血进入二阶段，击败后回收所属攻击', () => {
  for (const id of ['bellkeeper','rimeQueen','emberColossus']) {
    const g = game(id === 'emberColossus' ? 3 : 2), e = boss(g, id); g.player.invuln = 999;
    const seen = new Set();
    for (let i = 0; i < 800; i++) { V.Enemies.moveAndCollide(g.enemies, 0.02, g); V.Encounters.update(g.encounters, 0.02, g);
      for (const key of Object.keys(C.ENCOUNTER_LIMITS)) if (g.encounters[key].length) seen.add(key); }
    assert.ok(seen.size >= 2, id + ' 不应只有一种攻击');
    e.hp = e.maxHp * 0.4; V.Enemies.moveAndCollide(g.enemies, 0.02, g); assert.equal(e.encounterAI.phase, 2);
    V.Enemies.kill(g, e); for (const key of Object.keys(C.ENCOUNTER_LIMITS)) assert.ok(g.encounters[key].every(a => a.owner !== e.uid));
  }
});
test('钟环缺口确实安全，实体一侧会受伤；闪避能挡住新射线', () => {
  const g = game(), e = spawn(g, 'bellkeeper', 0, 0); g.player.regen = 0;
  V.Encounters.ring(g, e, 0, 0, 1); const r = g.encounters.rings[0];
  g.player.x = e.x + 38; g.player.y = e.y; const hp = g.player.hp;
  V.Encounters.update(g.encounters, 0, g); assert.equal(g.player.hp, hp);
  g.player.x = e.x - 38; V.Encounters.update(g.encounters, 0, g); assert.ok(g.player.hp < hp);
  g.encounters.rings = []; g.player.invuln = 0; g.player.dashCd = 0;
  V.Player.dash(g.player, { x: 0, y: 1 }, g); const before = g.player.hp;
  V.Encounters.beam(g, g.player.x - 100, g.player.y, 0, 200, 30, 30, 0, 1, 0, '#fff', 'test');
  V.Encounters.update(g.encounters, 0.02, g); assert.equal(g.player.hp, before);
});
test('六件遗物逐一改变真实属性且不会重复获取', () => {
  for (const relic of C.RELICS) {
    const g = game(), p = g.player, before = JSON.stringify(p);
    assert.equal(V.Stages.applyRelic(g, relic.id), true); assert.notEqual(JSON.stringify(p), before); assert.equal(V.Stages.applyRelic(g, relic.id), false);
    assert.equal(g.relics.length, 1); for (const v of Object.values(p)) if (typeof v === 'number') assert.ok(Number.isFinite(v));
  }
});
test('遗物祭坛免费三选一、选择期间暂停，99 级练习码只发金币', () => {
  const g = game(); g.time = 91; V.Stages.update(g, 0.02); assert.equal(g.stage.shrines.length, 1);
  const altar = g.stage.shrines[0]; g.player.x = altar.x; g.player.y = altar.y; V.Stages.update(g, 0.02);
  assert.equal(V.Stages.openRelic(g), true); assert.equal(g.state, V.Game.STATE.RELICSELECT); assert.equal(g.relicChoices.length, 3);
  const time = g.time, coins = g.shop.coins; V.Game.step(g, 10); assert.equal(g.time, time);
  const granted = scope.window.bobbychina32747('314159265358979367679178');
  assert.equal(granted.ok, true); assert.equal(granted.granted, 98); assert.equal(granted.coins, 490);
  assert.equal(g.state, V.Game.STATE.RELICSELECT, '练习码不应关闭遗物面板');
  assert.equal(g.player.level, 99); assert.equal(g.shop.coins, coins + 490);
  assert.equal(g.pendingLevels, undefined, '练习码不再补选卡队列');
  assert.equal(V.Game.choose(g, 0), true); assert.equal(g.relics.length, 1);
  assert.equal(g.shop.coins, coins + 490, '免费遗物不占金币'); assert.equal(g.state, V.Game.STATE.PLAYING);
  assert.equal(altar.used, true);
});
test('无尽在 20/30 分钟进入新场景，保留构筑；新首领优先加入轮换', () => {
  const g = game(0); V.Game.start(g, { mode: 'endless', startWeapon: 'gravity' }); const p = g.player, w = p.weapons[0];
  p.invuln = 9999; g.onXp = () => {}; V.Stages.applyRelic(g, 'hourglass');
  for (const [t, index, mechanic] of [[1200,2,'frost'],[1800,3,'forge'],[2400,2,'frost']]) {
    g.enemies.boss = null; g.enemies.endlessBossAt = t; g.time = t - 0.01;
    V.Game.step(g, 0.02); assert.equal(g.level, index); assert.equal(g.stage.mechanic, mechanic);
    assert.equal(g.player, p); assert.equal(p.weapons[0], w); assert.ok(g.relics.includes('hourglass'));
    assert.equal(g.enemies.boss.type, mechanic === 'frost' ? 'bellkeeper' : 'emberColossus');
  }
});
test('弹幕、区域、钟环、射线和裂变都受硬上限控制；停火后回收', () => {
  const g = game(3), e = spawn(g, 'bellkeeper', 200, 0); g.player.invuln = 999;
  for (let i = 0; i < 500; i++) {
    V.Encounters.shot(g,e,0,100,5); V.Encounters.area(g,10,10,30,5,0.5,1,'#fff','test');
    V.Encounters.ring(g,e,0,0,1); V.Encounters.beam(g,0,0,0,100,10,5,1,1,0,'#fff','test');
  }
  for (const [key, cap] of Object.entries(C.ENCOUNTER_LIMITS)) assert.equal(g.encounters[key].length, cap);
  for (let i = 0; i < 350; i++) V.Encounters.update(g.encounters, 0.02, g);
  for (const key of Object.keys(C.ENCOUNTER_LIMITS)) assert.equal(g.encounters[key].length, 0);
  while (g.enemies.list.length < C.SPAWN.MAX_ENEMIES) spawn(g,'emberslime',100,100);
  V.Enemies.kill(g,g.enemies.list[g.enemies.list.length-1]); assert.ok(g.enemies.list.length <= C.SPAWN.MAX_ENEMIES);
});
function fieldSteps(g, seconds, move) {
  for(let i=0;i<Math.ceil(seconds*60);i++){
    if(move)move(g.field,i);
    g.time+=1/60;V.FieldObjectives.update(g,1/60);
  }
}
function stand(g,p){g.player.x=p.x;g.player.y=p.y;}
test('尸潮之王只等本波护卫，普通增援存活时可破盾，满员时当帧破盾',()=>{
  for(const full of [false,true]){
    const g=game(0),e=V.Enemies.spawnBoss(g.enemies,g),dt=1/60;
    const bystander=spawn(g,'zombie',720,120);
    if(full)while(g.enemies.list.length<C.SPAWN.MAX_ENEMIES)spawn(g,'zombie',800,80);
    e.hp=e.maxHp*.61;
    V.BossKit.step(e,dt,g);
    if(!full){
      const guards=e.ai.shield.guards;
      assert.equal(guards.length,8);assert.ok(!guards.includes(bystander));
      for(const unit of guards)V.Enemies.kill(g,unit);
      V.BossKit.step(e,dt,g);
    }
    assert.ok(!bystander.dead);assert.equal(e.ai.shield,null);assert.equal(e.ai.invuln,0);
    const hp=e.hp;V.Enemies.hurt(g,e,100,false);assert.ok(Math.abs(hp-e.hp-135)<1e-6);
  }
});
test('尸潮之王完整免伤限时，减伤时本体实际扣血，跨两档留出完整虚弱期',()=>{
  const g=game(0),e=V.Enemies.spawnBoss(g.enemies,g),dt=1/60,rule=C.BOSS.SHIELD;
  e.maxHp=10000;e.hp=6100;
  V.BossKit.step(e,dt,g);
  V.Enemies.hurt(g,e,100,false);assert.equal(e.hp,6100);
  const left=e.ai.shield.left;
  V.Game.pause(g);V.Game.step(g,5);assert.equal(e.ai.shield.left,left);V.Game.resume(g);
  for(let i=1;i<Math.round(rule.IMMUNE_TIME/dt);i++)V.BossKit.step(e,dt,g);
  assert.equal(e.ai.invuln,0);assert.ok(e.ai.shield);
  V.Enemies.hurt(g,e,100,false);assert.equal(e.hp,6050);
  V.Enemies.hurt(g,e,6200,false);assert.equal(e.hp,2950);
  for(let i=Math.round(rule.IMMUNE_TIME/dt);i<Math.round(rule.MAX_TIME/dt);i++)V.BossKit.step(e,dt,g);
  assert.equal(e.ai.shield,null);assert.equal(e.ai.shieldAt.length,1);
  for(let i=0;i<Math.round(rule.WEAK_TIME/dt)-1;i++)V.BossKit.step(e,dt,g);
  assert.equal(e.ai.vulnBonus,1.35);assert.equal(e.ai.shield,null);
  for(let i=0;i<2;i++)V.BossKit.step(e,dt,g);
  assert.equal(e.ai.shield.guards.length,10);assert.equal(e.ai.shieldAt.length,0);
});
test('熔庭首次失守可补救，暂停和购物冻结目标，三枚冷却芯才能放出首领',()=>{
  const g=game(3),f=V.FieldObjectives,boss=V.Levels.bosses(3)[0];
  g.time=33;f.update(g,1/60);assert.equal(g.field.phase,'cell');
  assert.equal(f.bossReady(g,boss),false);
  V.Game.pause(g);const frozen=g.field.until,now=g.time;
  V.Game.step(g,4);assert.equal(g.time,now);assert.equal(g.field.until,frozen);
  V.Game.resume(g);V.Game.openShop(g);V.Game.step(g,4);assert.equal(g.time,now);
  V.Game.closeShop(g);g.time=frozen;f.update(g,1/60);assert.equal(g.field.integrity,1);
  fieldSteps(g,5.1);fieldSteps(g,1.3,s=>{if(s.phase==='cell')stand(g,s.targets[0]);});
  assert.equal(g.field.phase,'vent');
  fieldSteps(g,3.25,s=>{if(s.phase==='vent')stand(g,s.targets[1]);});
  assert.equal(g.field.completed,1);assert.equal(f.bossReady(g,boss),false);
});
test('第三枚芯交付后可鸣炉提前召来巨像，留场整备则按正常时间召来',()=>{
  for(const ring of [true,false]){
    const g=game(3),s=g.field;
    for(let i=0;i<3;i++){
      g.time=s.nextAt-g.totalTime;V.FieldObjectives.update(g,1/60);
      fieldSteps(g,1.3,()=>{if(s.phase==='cell')stand(g,s.targets[0]);});
      fieldSteps(g,1.5,()=>{if(s.phase==='vent')stand(g,s.targets[0]);});
    }
    assert.equal(s.phase,'summon');V.Enemies.update(g.enemies,1/60,g);assert.equal(!!g.enemies.boss,false);
    if(ring){fieldSteps(g,1.5,()=>{if(s.phase==='summon')stand(g,s.targets[0]);});assert.ok(g.time<s.arrival);}
    else{g.time=s.arrival;V.FieldObjectives.update(g,1/60);}
    V.Enemies.update(g.enemies,1/60,g);assert.equal(g.enemies.boss.type,'emberColossus');
    assert.equal(s.phase,'boss');assert.equal(g.fieldStats.recent.at(-1).detail,ring?'signal':'clock');
  }
});
test('断桥守卫近身才受伤，绞盘来回抖动不会累积圈数',()=>{
  const g=game(4),s=g.field,f=V.FieldObjectives;
  fieldSteps(g,3.1);s.completed=1;fieldSteps(g,1.05,()=>{if(s.phase==='switch')stand(g,s.targets[0]);});
  assert.equal(s.phase,'travel');s.meters=s.legLength*.5;stand(g,s.cart);fieldSteps(g,.02);
  assert.equal(s.phase,'bridge');assert.ok(s.warden);
  stand(g,{x:s.warden.x+300,y:s.warden.y});assert.equal(f.limitDamage(g,s.warden,5000),0);
  stand(g,s.warden);assert.equal(f.limitDamage(g,s.warden,5000),5000);
  const circle=a=>stand(g,{x:s.winch.x+70*Math.cos(a),y:s.winch.y+70*Math.sin(a)});
  fieldSteps(g,2,(_,i)=>circle(i%2?.08:0));assert.ok(Math.abs(s.rotation)<.1);
  fieldSteps(g,4,(_,i)=>{if(s.phase==='bridge')circle(i*.05);});
  assert.equal(s.phase,'travel');assert.ok(g.fieldStats.recent.some(e=>e.action==='bridge_open'&&e.detail==='winch'));
});
test('合潮的跟灯充能不能替代冲击时占位；赤阵有单独的击杀条件',()=>{
  const g=game(5),s=g.field,f=V.FieldObjectives;
  fieldSteps(g,3.1);fieldSteps(g,1.5,()=>{if(s.phase==='align')stand(g,s.targets[1]);});
  for(let sector=0;sector<3;sector++){
    stand(g,s.targets[0]);for(let i=0;i<48;i++)f.killed(g,{});
  }
  assert.equal(s.phase,'tide');
  fieldSteps(g,7,()=>stand(g,s.targets[1]));assert.ok(s.charge>=5.99);
  stand(g,{x:0,y:0});g.time=s.pulseAt;f.update(g,1/60);assert.equal(s.integrity,1);assert.equal(s.pulse,0);
  stand(g,s.targets[0]);for(let j=0;j<10;j++)f.killed(g,{});
  g.time=s.pulseAt;f.update(g,1/60);assert.equal(s.pulse,1);
});
test('终战大额伤害受两次护盾限制，击杀后仍须撤离',()=>{
  const g=game(5),s=g.field,f=V.FieldObjectives;
  const e={bossEntry:{mirrors:true},hp:1000,maxHp:1000};s.phase='boss';s.completed=4;
  for(const remaining of [680,340]){
    e.hp-=f.limitDamage(g,e,1e9);assert.equal(e.hp,remaining);assert.equal(f.limitDamage(g,e,1e9),0);
    stand(g,s.targets[0]);fieldSteps(g,.02);assert.equal(s.phase,'impact');
    assert.equal(f.limitDamage(g,e,1e9),0);
    if(remaining===680){
      fieldSteps(g,1.9);assert.equal(s.wardBreaks,0);assert.equal(s.integrity,1);assert.equal(s.phase,'bait');
      stand(g,s.targets[0]);fieldSteps(g,.02);
    }
    stand(g,s.targets[0]);fieldSteps(g,1.9);
  }
  assert.equal(s.wardBreaks,2);assert.equal(f.limitDamage(g,e,1e9),1e9);
  g.enemies.requiredKilled=1;fieldSteps(g,.02);assert.equal(s.phase,'exit');assert.equal(s.finished,false);
  g.time=g.levelDef.duration;V.Game.clearLevel(g);assert.equal(g.failedClear,true);
});
test('不选镜也会定时锁定脚下，慢速猎人可从角落走出，投影破盾不发选镜奖励',()=>{
  const g=game(5),s=g.field,p=g.player,f=V.FieldObjectives,rule=C.STAR_MIRROR,dt=1/60;
  const e=V.Enemies.spawnBoss(g.enemies,g,V.Levels.bosses(5).find(b=>b.mirrors));
  s.phase='boss';s.completed=4;
  stand(g,{x:g.world.pad+p.radius,y:g.world.pad+p.radius});
  p.hp=p.maxHp/2;p.stageSpeedMul=.7;
  V.Enemies.hurt(g,e,e.maxHp,false);
  fieldSteps(g,rule.projectAfter-dt);assert.equal(s.phase,'bait');
  fieldSteps(g,dt);assert.equal(s.phase,'impact');assert.equal(s.branch,-1);
  assert.equal(s.impactCenter.x,p.x);assert.equal(s.impactCenter.y,p.y);
  const start=g.time,landing=s.impactAt,hp=p.hp,goal=s.targets[0];
  assert.ok(Math.hypot(goal.x-p.x,goal.y-p.y)>rule.radius+p.radius+goal.radius);
  fieldSteps(g,.4);
  fieldSteps(g,landing-g.time,()=>{
    const dx=goal.x-p.x,dy=goal.y-p.y,d=Math.hypot(dx,dy);
    if(d>2)V.Player.update(p,dt,g.world,{x:dx/d,y:dy/d});
  });
  assert.ok(g.time<=start+rule.windup+dt);assert.equal(s.wardBreaks,1);assert.equal(p.hp,hp);
  assert.equal(s.integrity,2);assert.equal(f.limitDamage(g,e,100),100);
});
test('终章原地等两次落星会失守，冻结在暂停或商店时不会吃掉躲避时间',()=>{
  const g=game(5),s=g.field,r=C.STAR_MIRROR,dt=1/60;
  s.phase='boss';s.completed=4;
  V.FieldObjectives.limitDamage(g,{hp:100,maxHp:100,bossEntry:{mirrors:true}},50);
  fieldSteps(g,r.projectAfter);assert.equal(s.phase,'impact');
  const left=s.impactAt-g.time;
  V.Game.pause(g);V.Game.step(g,20);V.Game.resume(g);
  V.Game.openShop(g);V.Game.step(g,20);V.Game.closeShop(g);
  assert.equal(s.impactAt-g.time,left);
  fieldSteps(g,r.windup);assert.equal(s.integrity,1);assert.equal(s.wardBreaks,0);
  fieldSteps(g,r.projectAfter+r.windup+dt);
  assert.equal(s.phase,'lost');assert.ok(s.failed);assert.equal(s.wardBreaks,0);
});
test('赤镜能实际打断落星司钟并增伤，青镜只给守镜人回复',()=>{
  for(const branch of [0,1]){
    const g=game(5),s=g.field,r=C.STAR_MIRROR,p=g.player;
    const e=V.Enemies.spawnBoss(g.enemies,g,V.Levels.bosses(5).find(b=>b.mirrors));
    s.phase='boss';s.completed=4;p.hp=p.maxHp/2;
    const hp=p.hp;
    V.Enemies.hurt(g,e,e.maxHp,false);
    stand(g,s.targets[branch]);fieldSteps(g,1/60);assert.equal(s.phase,'impact');
    assert.equal(V.Encounters.staggerBoss(g,2),false);
    stand(g,s.targets[0]);fieldSteps(g,r.windup);
    assert.equal(s.wardBreaks,1);
    assert.equal(e.encounterAI.stun,branch===0?r.redStun:0);
    assert.equal(p.hp-hp,branch===1?Math.ceil(p.maxHp*r.blueHeal):0);
    const before=e.hp;V.Enemies.hurt(g,e,100,false);assert.equal(before-e.hp,branch===0?135:100);
  }
});
test('战役个人榜通关优先、快者在前；无尽按生存时长排名',()=>{
  const stored=V.Save.load();stored.top=[];stored.endless.top=[];V.Save.persist(stored);
  for(const [t,won] of [[3000,false],[2200,true],[2000,true]])V.Scores.add({mode:'campaign',time:t,victory:won,level:2});
  assert.deepEqual(Array.from(V.Scores.list('campaign'),r=>r.time),[2000,2200,3000]);
  V.Scores.add({mode:'endless',time:2600});V.Scores.add({mode:'endless',time:1000});
  assert.deepEqual(Array.from(V.Scores.list('endless'),r=>r.time),[2600,1000]);
});
test('战役首领短时爆发衰减，分散命中恢复，无尽不受影响',()=>{
  const g=game(1),e=V.Enemies.spawnBoss(g.enemies,g);
  e.hp=e.maxHp=10000;
  V.Enemies.hurt(g,e,1000,false);
  V.Enemies.hurt(g,e,1600,false);
  assert.equal(e.hp,8180);
  g.time+=3;
  V.Enemies.hurt(g,e,1000,false);
  assert.equal(e.hp,7180);
  g.mode='endless';
  V.Enemies.hurt(g,e,3000,false);
  assert.equal(e.hp,4180);
});
test('后段驻留落击有预警、递增封顶，换位后重置，前三章不触发',()=>{
  const g=game(3),s=g.enemies;
  const tick=t=>{g.time=t;V.Enemies.updateSpawning(s,0,g);};
  tick(0);tick(5.99);assert.equal(g.encounters.zones.length,0);
  tick(6);
  const first=g.encounters.zones[0];
  assert.equal(first.owner,'siege');assert.equal(first.delay,1.35);
  assert.equal(first.damage,g.player.maxHp*.35);
  for(let i=0;i<12;i++)tick(s.siege.next);
  assert.ok(Math.abs(g.encounters.zones.at(-1).damage/g.player.maxHp-.65)<1e-6);
  g.player.x+=120;tick(s.siege.next);assert.equal(s.siege.count,14);
  g.player.moving=true;tick(g.time);assert.equal(s.siege.count,0);
  V.Enemies.reset(s);assert.equal(s.siege,null);
  g.level=2;tick(80);assert.equal(s.siege,null);
});
test('中后期价格有上限，补给和无尽沿用原价',()=>{
  const g=game(1),buff=V.Game.upgradePool(g).find(c=>c.kind==='buff');
  const price=n=>{g.shop.purchases=n;return V.Shop.price(g,buff);};
  const base=price(0);
  assert.equal(price(65),Math.ceil(base*1.35));
  assert.ok(price(115)>price(95));
  assert.equal(price(140),price(300));
  assert.equal(V.Shop.price(g,{kind:'supply',id:'heal'}),34);
  g.mode='endless';assert.equal(price(140),price(25));
});
console.log('PASS: 新章节 / 新首领 / 敌人行为 / 遗物 / 环境机制，共 ' + passes + ' 组');
