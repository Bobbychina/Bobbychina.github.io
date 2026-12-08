'use strict';
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
// The December 6 instrumentation targets the original combat code.
const gameDir = path.resolve(process.env.VS_BASELINE_GAME || path.resolve(__dirname, '../..'));
if (fs.existsSync(path.join(gameDir,'js/game/expedition.js'))) {
  throw Error('Set VS_BASELINE_GAME to games/vampire-survivors in a detached checkout of 037f8e90fd0247f9a4a222805106a877f884dfdc');
}
const siteDir = path.resolve(gameDir, '../..');
const options = Object.fromEntries(process.argv.slice(2).map(x => x.split('=')));
const defaultOut=path.join(process.env.USERPROFILE || '.', '.codex/task-artifacts/vs-balance-20261206');
const presets=JSON.parse(fs.readFileSync(path.join(__dirname,'presets.json'),'utf8'));
const preset=options.preset||'base';
if(!Object.hasOwn(presets,preset)||(preset!=='base'&&options.profile!=='loop'))throw Error('Use profile=loop and a named preset.');
const aim=options.aim||'world';
if(!['world','visible'].includes(aim)||(aim==='visible'&&(options.profile!=='loop'||preset!=='base')))throw Error('Visible acquisition diagnostic requires the base loop profile.');
const out = path.resolve(options.out || (aim==='visible'?path.join(defaultOut,'aim-visible'):preset==='base'?defaultOut:path.join(defaultOut,'presets',preset)));
const profile = options.profile || 'old', mode = options.mode || 'campaign';
const batch = Number(options.batch || 240);
const ceiling = Number(options.cap || (mode === 'campaign' ? 3300 : 2100));
const keys = (options.ids || 'ABCDE').split('');
const configs = { A: ['gunner', 61101], B: ['broker', 61102], C: ['wanderer', 61103], D: ['warden', 61104], E: ['wanderer', 61105] };
const scripts = ['probe.js', 'candidate.js','loop.js'];
let pw;
for (const id of [process.env.VS_PLAYWRIGHT, 'playwright', 'D:/npm-global/node_modules/@playwright/cli/node_modules/playwright'].filter(Boolean)) {
  try { pw = require(id); break; } catch {}
}
if (!pw) throw Error('Set VS_PLAYWRIGHT to an installed playwright module');
function edgePath() {
  if (process.env.VS_BROWSER) return process.env.VS_BROWSER;
  const dir = 'C:/Program Files (x86)/Microsoft/EdgeCore';
  if (fs.existsSync(dir)) return fs.readdirSync(dir).sort((a,b) => b.localeCompare(a,undefined,{numeric:true})).map(x=>path.join(dir,x,'msedge.exe')).find(fs.existsSync);
}
const sha = a => crypto.createHash('sha256').update(a).digest('hex');
function once(source, match, replacement) {
  if (source.split(match).length !== 2) throw Error('Source instrument mismatch: ' + match);
  return source.replace(match,replacement);
}
function instrument(name, data) {
  if (name.endsWith('/weapons.js')) {
    let s = once(data, "kind: 'bolt',", "kind: 'bolt', auditMain: !st.noProjBonus,");
    if(aim==='visible'){
      s=once(s,'function nearestEnemies(game, x, y, n, maxD2) {','function nearestEnemies(game, x, y, n, maxD2, visibleAtLock) {');
      const check='if (visibleAtLock) { var c=game.world.camera; if(e.x+e.radius<c.x || e.y+e.radius<c.y || e.x-e.radius>c.x+c.w || e.y-e.radius>c.y+c.h) continue; }';
      s=once(s,'var d = U.dist2(x, y, e.x, e.y);',check+'\n      var d = U.dist2(x, y, e.x, e.y);');
      s=once(s,'nearestEnemies(game, sx, sy, count, maxRange * maxRange)','nearestEnemies(game, sx, sy, count, maxRange * maxRange, true)');
    }
    return once(s, 'pr.vx * 0.12, pr.vy * 0.12);','pr.vx * 0.12, pr.vy * 0.12, pr.auditMain);');
  }
  if (name.endsWith('/pickups.js')) return once(data,'VS.Shop.earn(game, g.coins);','if (window.auditCoin) g.coins=window.auditCoin(game,g.coins); if (window.auditPickup) window.auditPickup(g); VS.Shop.earn(game, g.coins);');
  if(name.endsWith('/player.js'))return once(data,'function xpForLevel(level, endless) {','function xpForLevel(level, endless) { if(window.auditXp) return window.auditXp(level,endless);');
  if(name.endsWith('/endless-forge.js')){
    let s=once(data,'function bounty(f) { return','function bounty(f) { if(window.auditBounty) return window.auditBounty(f); return');
    return once(s,'f.cores++;','if(!window.auditCoreDrop || window.auditCoreDrop(f)) f.cores++;');
  }
  if(name.endsWith('/enemies.js')){
    const t='(window.auditWaveClock ? window.auditWaveClock(game) : t)';
    let s=once(data,'C.SPAWN.START_INTERVAL - t * C.SPAWN.INTERVAL_DECAY','C.SPAWN.START_INTERVAL - '+t+' * C.SPAWN.INTERVAL_DECAY');
    return once(s,'Math.floor(t * C.SPAWN.BATCH_GROWTH)','Math.floor('+t+' * C.SPAWN.BATCH_GROWTH)');
  }
  return data;
}
const mime = {'.js':'application/javascript','.html':'text/html','.css':'text/css','.png':'image/png','.woff2':'font/woff2','.json':'application/json','.svg':'image/svg+xml','.webp':'image/webp'};
const server = http.createServer((req,res)=>{
  try {
    let file = path.resolve(siteDir, '.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname));
    if (!file.startsWith(siteDir+path.sep) || !fs.existsSync(file)) {res.writeHead(404);res.end();return;}
    if (fs.statSync(file).isDirectory()) file = path.join(file,'index.html');
    const ext = path.extname(file); res.writeHead(200,{'content-type':(mime[ext]||'application/octet-stream')+(ext==='.html'||ext==='.js' ? '; charset=utf-8':'')});
    if (/[/\\]game[/\\](weapons|pickups|player|endless-forge|enemies)\.js$/.test(file)) res.end(instrument(file.replaceAll('\\','/'), fs.readFileSync(file,'utf8')));
    else fs.createReadStream(file).on('error',()=>res.destroy()).pipe(res);
  } catch(e){ res.destroy(e); }
});
async function run(browser, origin, id) {
  const ctx = await browser.newContext({viewport:{width:1100,height:720},deviceScaleFactor:1,serviceWorkers:'block',locale:'zh-CN'});
  const page = await ctx.newPage(), errors=[];
  page.on('pageerror', e=>errors.push(String(e)));
  await ctx.route('**/*', route=>new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  await ctx.addInitScript(()=>{
    const native = window.requestAnimationFrame;
    window.requestAnimationFrame = function(cb) {
      if (cb.name === 'frame' && String(cb).includes('MAX_SUBSTEPS')) { window.auditNativeFrame = cb; return 1; }
      return native.call(window,cb);
    };
  });
  const [hunter, defaultSeed]=configs[id];
  const seed=Number(options.seed||defaultSeed);
  const pilot=options.pilot||'circle';
  const runId=[profile,mode,id,seed,'b'+batch,pilot==='circle'?'':pilot,preset==='base'?'':preset,aim==='visible'?'aim-visible':'',options.tag].filter(Boolean).join('-');
  const timing=options.timing==='1';
  const dir=timing?path.join(out,'timing',runId):path.join(out,runId);
  fs.mkdirSync(dir,{recursive:true});
  try {
    await page.goto(origin+'/games/vampire-survivors/',{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>window.VS?.Game?.current && window.auditNativeFrame && !document.querySelector('#startBtn').disabled && VS.Assets.allReady(),null,{timeout:35000});
    for(const file of scripts) await page.evaluate(fs.readFileSync(path.join(__dirname,file),'utf8'));
    await page.selectOption('#startWeapon','bolt'); await page.selectOption('#startHunter',hunter); await page.selectOption('#startMode',mode);
    await page.evaluate(opts=>window.auditPrepare(opts),{id,seed,profile,mode,ceiling,batch,pilot,tune:presets[preset]});
    await page.locator('#startBtn').click();
    await page.evaluate(()=>window.auditStart());
    if(timing){
      await page.evaluate(fs.readFileSync(path.join(__dirname,'frame-timing.js'),'utf8'));
      await page.evaluate(()=>{window.finishFrameTiming=window.startFrameTiming(VS.Game.current);});
    }
    const started=performance.now(), samples=[], events=[];
    let end;
    while(!end) {
      const packet=await page.evaluate(n=>window.auditAdvance(n),batch);
      samples.push(...packet.samples);events.push(...packet.events);end=packet.end;
    }
    const wall=(performance.now()-started)/1000;
    if (errors.length) throw Error(errors.join('\n'));
    const jsonl=a=>a.map(x=>JSON.stringify(x)+'\n').join('');
    const ts=jsonl(samples), es=jsonl(events);
    if(timing){
      const reference=JSON.parse(fs.readFileSync(path.join(out,runId,'run.json')));
      if(reference.sampleHash!==sha(ts)||reference.eventHash!==sha(es))throw Error('Observer changed the replay '+runId);
      const detail=await page.evaluate(()=>window.finishFrameTiming());
      fs.writeFileSync(path.join(dir,'screen-cohorts.jsonl'),jsonl(detail.snapshots));
      fs.writeFileSync(path.join(dir,'lifetimes.jsonl'),jsonl(detail.lives));
      fs.writeFileSync(path.join(dir,'check.json'),JSON.stringify({runId,t:end.t,sampleMatch:true,eventMatch:true,births:detail.lives.filter(x=>x.kind==='birth').reduce((s,x)=>s+x.n,0),groups:detail.snapshots.length,wall},null,2));
      console.log('frame timing',runId,end.t,detail.snapshots.length,'windows, replay matched');return;
    }
    fs.writeFileSync(path.join(dir,'seconds.jsonl'),ts);
    fs.writeFileSync(path.join(dir,'events.jsonl'),es);
    const sourceHash=Object.fromEntries(['js/game/config.js','js/game/game.js','js/game/shop.js','js/game/endless-forge.js','js/game/enemies.js','js/game/weapons.js','js/game/pickups.js','js/main.js'].map(s=>[s,sha(fs.readFileSync(path.join(gameDir,s)))]));
    const result={runId,id,seed,hunter,mode,profile,ceiling,batch,step:1/60,wall,measuredSpeed:end.t/wall,browser:browser.version(),commit:execFileSync('git',['rev-parse','HEAD'],{cwd:gameDir,encoding:'utf8'}).trim(),sourceHash,sampleHash:sha(ts),eventHash:sha(es),probeHash:sha(fs.readFileSync(path.join(__dirname,'probe.js'))),candidateHash:sha(fs.readFileSync(path.join(__dirname,'candidate.js'))),samples:samples.length,events:events.length,errors,...end};
    result.pilot=pilot;
    result.preset=preset;
    result.aim=aim;
    result.loopHash=sha(fs.readFileSync(path.join(__dirname,'loop.js')));
    fs.writeFileSync(path.join(dir,'run.json'),JSON.stringify(result,null,2));
    if(options.shot==='1') await page.screenshot({path:path.join(dir,'result.png')});
    console.log([runId,end.reason,end.t,end.lv,end.kills,end.buys,end.coins,result.measuredSpeed.toFixed(1)+'x'].join(' '));
  } finally {await ctx.close();}
}
(async()=>{
  if(!Number.isInteger(batch)||batch<1||!keys.every(k=>configs[k])||!['campaign','endless'].includes(mode)||!['old','trial','loop'].includes(profile)) throw Error('Invalid arguments');
  await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
  const origin='http://127.0.0.1:'+server.address().port;
  const browser=await pw.chromium.launch({executablePath:edgePath(),headless:true,args:['--mute-audio','--disable-background-timer-throttling']});
  try {
    if(options.live==='1'){
      const page=await browser.newPage({viewport:{width:1100,height:720}});
      await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
      await page.goto(origin+'/games/vampire-survivors/');
      await page.waitForFunction(()=>window.VS?.Assets?.allReady()&&!document.querySelector('#startBtn').disabled);
      await page.locator('#startBtn').click();
      await page.keyboard.press('b');
      const price=await page.evaluate(()=>VS.Game.current.shop.offers[0].price);
      await page.keyboard.press('1');await page.keyboard.press('b');
      await page.evaluate(()=>{window.liveCount=0;function tick(){window.liveCount++;requestAnimationFrame(tick);}requestAnimationFrame(tick);});
      const start=await page.evaluate(()=>({t:VS.Game.current.time,x:VS.Game.current.player.x,wall:performance.now()}));
      await page.keyboard.down('d');await page.waitForFunction(t=>VS.Game.current.time>=t+2,start.t);await page.keyboard.up('d');
      await page.waitForFunction(t=>VS.Game.current.time>=t+10,start.t);
      const live=await page.evaluate(()=>{const g=VS.Game.current;return {t:g.time,x:g.player.x,wall:performance.now(),frames:window.liveCount,buys:g.shop.purchases,spent:g.shop.spent,state:g.state,actors:g.enemies.list.length};});
      if(live.state!=='playing'||live.buys!==1||live.spent!==price||live.x<=start.x)throw Error('Native smoke failed');
      fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,'native.json'),JSON.stringify({start,live,price,wallFps:live.frames*1000/(live.wall-start.wall)},null,2));
      await page.screenshot({path:path.join(out,'native.png')});await page.close();console.log('native smoke',live);return;
    }
    if(options.lab==='1') {
      const page=await browser.newPage({viewport:{width:1100,height:720}});
      await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
      await page.goto(origin+'/games/vampire-survivors/');
      await page.waitForFunction(()=>window.VS?.Game?.current&&VS.Assets.allReady());
      await page.evaluate(fs.readFileSync(path.join(__dirname,'candidate.js'),'utf8'));
      await page.evaluate(fs.readFileSync(path.join(__dirname,'loop.js'),'utf8'));
      await page.evaluate(fs.readFileSync(path.join(__dirname,'bench.js'),'utf8'));
      await page.evaluate(options=>{VS.Audio.setMuted(true);window.auditCandidate(options,VS.Game.current,()=>.5,()=>{});},{profile,tune:presets[preset]});
      const found=[];
      for(const dir of fs.readdirSync(out)) {
        const meta=path.join(out,dir,'run.json');if(!fs.existsSync(meta))continue;
        const m=JSON.parse(fs.readFileSync(meta));if(m.profile!==profile||m.mode!=='campaign'||m.batch!==240)continue;
        for(const line of fs.readFileSync(path.join(out,dir,'events.jsonl'),'utf8').trim().split('\n')) {
          const e=JSON.parse(line);if(!e.benchBefore||e.id.startsWith('tactic/'))continue;
          const result=await page.evaluate(x=>window.auditBench(x),e);
          found.push({run:dir,t:e.t,id:e.id,price:e.price,...result});
        }
      }
      fs.writeFileSync(path.join(out,'bench-'+profile+'.jsonl'),found.map(x=>JSON.stringify(x)+'\n').join(''));
      console.log(profile,found.length,'paired purchase panels');await page.close();return;
    }
    const queue=[...keys], workers=Math.min(queue.length,Number(options.jobs||2));
    const runs=await Promise.allSettled(Array.from({length:workers},async()=>{while(queue.length)await run(browser,origin,queue.shift());}));
    for(const r of runs) if(r.status==='rejected') throw r.reason;
  } finally {await browser.close();server.close();}
})().catch(e=>{console.error(e);server.close();process.exitCode=1;});

