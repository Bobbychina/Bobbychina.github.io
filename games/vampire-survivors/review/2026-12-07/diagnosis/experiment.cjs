/* Offline experiments on the current browser entry point. The two pilot variants
   change only their documented input decisions. The served game is unchanged. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {spawnSync} = require('node:child_process');
const game = path.resolve(__dirname, '../../..');
const runner = path.join(game, 'tools/vs-expedition-run.cjs');
const args = Object.fromEntries(process.argv.slice(2).map(v => v.split('=')));
if (!args.seed || !args.out) throw Error('Provide seed=... and a distinct out=... directory per experiment');
const cap = Number(args.cap || 2100);
const assist = args.assist === '1';
const policy = args.policy || 'normal';
if (!Number.isInteger(cap) || cap < 60 || cap > 10800 || !['normal', 'reserve'].includes(policy)) throw Error('Unsupported cap or policy');
function replaceOne(source, from, to) {
  if (source.split(from).length !== 2) throw Error('Review hook has changed: ' + from);
  return source.replace(from, () => to);
}
function observe() {
  const V = window.VS, g = V.Game.current;
  const rows = [], attempts = [], receipts = {}, cuts = [];
  const now = () => Math.round((g.totalTime + g.time) * 60) / 60;
  const choose = V.Expedition.chooseRoute;
  V.Expedition.chooseRoute = function(game, id) {
    const coins = game.shop.coins, serial = game.expedition.offers;
    const ok = choose(game, id);
    attempts.push({t:now(), serial, id, coins, ok});
    return ok;
  };
  const earn = V.Shop.earn;
  V.Shop.earn = function(game, amount) {
    const paid = earn(game, amount);
    if (paid) {
      const lines = String(new Error().stack).split('\n');
      const caller = lines.find(line => /\/js\/(?:game|core)\//.test(line));
      const match = caller && caller.match(/\/js\/(?:game|core)\/([\w-]+\.js):(\d+)/);
      const source = match ? match[1] + ':' + match[2] : 'other';
      receipts[source] = (receipts[source] || 0) + paid;
    }
    return paid;
  };
  const step = V.Game.step;
  let second = -1;
  V.Game.step = function(game, dt) {
    const s = game.expedition, before = s.bossCuts, chapter = game.level;
    const boss = game.enemies.boss, mission = s.mission && s.mission.id;
    const done = s.done;
    const result = step(game, dt);
    if (s.bossCuts !== before || (mission === 'hunt' && done !== s.done) || (game.enemies.boss && game.enemies.boss !== boss)) {
      cuts.push({t:now(), chapter:chapter+1, afterChapter:game.level+1, before, after:s.bossCuts,
        hunted:mission === 'hunt' && done !== s.done, boss:game.enemies.boss && game.enemies.boss !== boss ? game.enemies.boss.type : ''});
    }
    const sec = Math.round(now() * 60);
    if (sec % 60 === 0 && sec !== second) {
      second = sec;
      const p = game.player;
      const pool = game.mode === 'campaign' ? V.Game.upgradePool(game) : [];
      const permanent = pool.filter(x => !['supply','forge','tactic'].includes(x.kind));
      const training = permanent.filter(x => x.kind !== 'gear');
      const shelf = game.shop.offers.filter(x => x && !x.sold && !x.unavailable);
      rows.push({t:sec/60, stage:game.level+1, permanent:permanent.length, training:training.length,
        shelf:shelf.length, shelfPermanent:shelf.filter(x => !['supply','forge','tactic'].includes(x.choice.kind)).length,
        hp:p.hp, coins:game.shop.coins, equipped:Object.keys(p.gear?.worn || {}).filter(k => p.gear.worn[k]).join('/'),
        cuts:s.bossCuts, active:s.active?.id || '', rule:V.Expedition.rule(game)});
    }
    return result;
  };
  window.diagnosisResults = () => ({rows,attempts,receipts,cuts});
}
let src = fs.readFileSync(runner, 'utf8');
src = replaceOne(src, "path.resolve(__dirname,'..')", JSON.stringify(game));
src = replaceOne(src, "ceiling:mode==='campaign'?1620:2100", "ceiling:mode==='campaign'?1620:" + cap);
if (assist) {
  const readProbe = "fs.readFileSync(path.join(audit,'probe.js'),'utf8')";
  const old = "novice=cfg.id==='E',";
  replaceOne(fs.readFileSync(path.join(game,'review/2026-12-06/probe.js'),'utf8'), old, 'novice=false,');
  src = replaceOne(src,readProbe,readProbe + '.replace(' + JSON.stringify(old) + ",'novice=false,')");
}
if (policy === 'reserve') {
  src = replaceOne(src, 'const pick=prefs.find(id=>s.offer.choices.some(c=>c.id===id));',
    "const preferred=prefs.find(id=>s.offer.choices.some(c=>c.id===id)); const fee=preferred==='hunt'?18:preferred==='courier'?12:0; const pick=preferred && g.shop.coins<fee?'relay':preferred;");
}
src = replaceOne(src,'await page.evaluate(()=>window.auditStart());','await page.evaluate(()=>window.auditStart());await page.evaluate(' + observe.toString() + ');');
const meta = {cap,assist,policy,harness:crypto.createHash('sha256').update(fs.readFileSync(__filename)).digest('hex')};
src = replaceOne(src,'const meta={browser:', 'const observer=await page.evaluate(()=>window.diagnosisResults()); fs.writeFileSync(path.join(output,"diagnosis.json"),JSON.stringify(observer)); const meta={experiment:' + JSON.stringify(meta) + ',browser:');
const r = spawnSync(process.execPath,['-',...process.argv.slice(2)],{input:src,stdio:['pipe','inherit','inherit'],cwd:game});
if (r.error) throw r.error;
process.exitCode = r.status ?? 1;
