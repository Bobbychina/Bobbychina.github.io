/* Accelerated, isolated browser runs of the production entry point. Each strategy
   uses the same controller and RNG as the archived baseline. Timing observers
   never change the combat step, camera or entity lifetimes. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),crypto=require('node:crypto');
const args=Object.fromEntries(process.argv.slice(2).map(k=>k.split('=')));
const game=path.resolve(__dirname,'..'),site=path.resolve(game,'../..'),audit=path.join(game,'review/2026-12-06');
const root=path.resolve(args.out||path.join(process.env.USERPROFILE||process.cwd(),'.codex/task-artifacts/vs-expedition-20261207'));
const mode=args.mode||'campaign',pilot=args.pilot||'route',batch=Number(args.batch||240);
const challenge=args.challenge||'standard';
let journal=[];
if(challenge==='surge'){
  const donor=JSON.parse(fs.readFileSync(args.unlockFrom,'utf8'));
  if(donor.cheated || new Set(donor.marks).size<2 || donor.reason!=='victory')throw Error('Provide a verified completed campaign with two different actions');
  journal=donor.marks;
}
let pw;
for(const p of [process.env.VS_PLAYWRIGHT,'playwright','D:/npm-global/node_modules/@playwright/cli/node_modules/playwright'].filter(Boolean)){
  try{pw=require(p);break;}catch(e){if(e.code!=='MODULE_NOT_FOUND')throw e;}
}
if(!pw)throw Error('Set VS_PLAYWRIGHT to an existing Playwright installation');
const edgeRoot='C:/Program Files (x86)/Microsoft/EdgeCore';
const binary=process.env.VS_BROWSER||(fs.existsSync(edgeRoot)?fs.readdirSync(edgeRoot).sort((a,b)=>b.localeCompare(a,undefined,{numeric:true})).map(k=>path.join(edgeRoot,k,'msedge.exe')).find(fs.existsSync):undefined);
const mime={'.js':'application/javascript','.css':'text/css','.html':'text/html','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.json':'application/json'};
const serve=http.createServer((req,res)=>{
  let f=path.resolve(site,'.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname));
  if(!f.startsWith(site+path.sep)||!fs.existsSync(f)){res.writeHead(404);res.end();return;}
  if(fs.statSync(f).isDirectory())f=path.join(f,'index.html');
  if(!fs.existsSync(f)){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',mime[path.extname(f)]||'application/octet-stream');
  if(f===path.join(game,'js/game/weapons.js')){
    const source=fs.readFileSync(f,'utf8');
    const anchors=["kind: 'bolt',",'pr.vx * 0.12, pr.vy * 0.12);'];
    if(anchors.some(k=>source.split(k).length!==2))throw Error('Damage attribution hook changed');
    res.end(source.replace(anchors[0],"kind: 'bolt', auditMain: !st.noProjBonus,").replace(anchors[1],'pr.vx * 0.12, pr.vy * 0.12, pr.auditMain);'));
  }else if(f===path.join(game,'js/game/pickups.js')){
    const source=fs.readFileSync(f,'utf8'),anchor='VS.Shop.collectCoins(game, g.coins);';
    if(source.split(anchor).length!==2)throw Error('Pickup attribution hook changed');
    res.end(source.replace(anchor,'var credited = '+anchor+' if(window.auditPickup)window.auditPickup({coins:credited,super:g.super,value:g.value,gold:g.gold});'));
  }else fs.createReadStream(f).on('error',()=>res.destroy()).pipe(res);
});
function driver(){
  window.auditCandidate=(cfg,g,rng,event)=>{
    let lastOffer=0,nextBuy=90,lastActions=0,lastCompleted=0,lastFlares=0,lastChapter=-1;
    return {tick(t){
      const s=g.expedition;
      if(!s)throw Error('Expedition not active');
      if(lastChapter!==g.level){lastChapter=g.level;event('chapter_rule',{chapter:g.level+1,id:VS.Expedition.rule(g)});}
      if(s.offer&&lastOffer!==s.offers){
        lastOffer=s.offers;
        const offered=s.offer.choices.map(c=>c.id);
        const prefs=cfg.id==='D'?['relay']:cfg.id==='B'?['courier','hunt','relay']:cfg.id==='E'?(rng()<.45?s.offer.choices.map(x=>x.id):[]):['hunt','courier','relay'];
        const pick=prefs.find(id=>s.offer.choices.some(c=>c.id===id));
        const ok=pick?VS.Expedition.chooseRoute(g,pick):false;
        event('route_offer',{serial:s.offers,choices:offered,chosen:ok?pick:null});
        if(ok)event('route_start',{id:pick,fee:s.mission.fee,reward:s.mission.reward});
      }
      g.auditWaypoint=s.mission?{x:s.mission.x,y:s.mission.y}:null;
      if(s.done+s.failed!==lastCompleted){
        lastCompleted=s.done+s.failed;
        event('route_end',{done:s.done,failed:s.failed,detail:s.result});
      }
      if(s.flares!==lastFlares){lastFlares=s.flares;event('lantern',{count:s.flares});}
      if(s.actions!==lastActions){lastActions=s.actions;event('vanguard_action',{count:s.actions});}
      if(t>=nextBuy){
        nextBuy=t+65;
        const id={A:'focus',B:'survey',C:(Math.floor(t/65)%2?'focus':'ward'),D:'ward',E:'survey'}[cfg.id];
        if(g.shop.coins>(cfg.id==='B'?98:65)&&VS.Game.openShop(g)){
          g.shop.view='supplies';
          const a=VS.Expedition.tactics(g).find(x=>x.id===id);
          if(a&&a.available&&VS.Expedition.buyTactic(g,id))event('supply',{id,price:a.price});
          VS.Game.closeShop(g);
        }
      }
    }};
  };
}
function jsonl(arr){return arr.map(a=>JSON.stringify(a)+'\n').join('');}
async function one(browser,origin,id){
  const ctx=await browser.newContext({viewport:{width:1100,height:720},serviceWorkers:'block'}),page=await ctx.newPage(),errors=[];
  try{
    await ctx.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
    page.on('pageerror',e=>errors.push(String(e)));
    await ctx.addInitScript(()=>{const raf=window.requestAnimationFrame;window.requestAnimationFrame=function(fn){if(fn.name==='frame'&&String(fn).includes('MAX_SUBSTEPS'))return 1;return raf.call(this,fn);};});
    if(journal.length)await ctx.addInitScript(marks=>localStorage.setItem('vampire_survivors_expedition_v1',JSON.stringify({fieldJournal:marks})),journal);
    await page.goto(origin+'/games/vampire-survivors/',{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>window.VS?.Game?.current&&!!VS.ExpeditionUI&&VS.Assets.allReady()&&!document.querySelector('#startBtn').disabled,null,{timeout:30000});
    const seed=Number(args.seed||61101+'ABCDE'.indexOf(id)),hunter={A:'gunner',B:'broker',C:'wanderer',D:'warden',E:'wanderer'}[id];
    await page.evaluate(fs.readFileSync(path.join(audit,'probe.js'),'utf8'));await page.evaluate(driver);
    await page.selectOption('#startHunter',hunter);await page.selectOption('#startMode',mode);await page.selectOption('#startWeapon','bolt');
    await page.locator('.camp-options > summary').click();
    await page.fill('#expeditionSeed',String(seed));
    await page.selectOption('#expeditionChallenge',challenge);
    await page.evaluate(o=>window.auditPrepare(o),{id,seed,profile:'expedition',mode,pilot,batch,ceiling:mode==='campaign'?1620:2100});
    await page.locator('.camp-options > summary').click();
    await page.click('#startBtn');
    await page.evaluate(()=>window.auditStart());await page.evaluate(fs.readFileSync(path.join(audit,'frame-timing.js'),'utf8'));
    await page.evaluate(()=>{window.finishTiming=window.startFrameTiming(VS.Game.current);});
    const start=performance.now(),samples=[],events=[];let end;
    while(!end){
      const result=await page.evaluate(b=>window.auditAdvance(b),batch);
      samples.push(...result.samples);events.push(...result.events);end=result.end;
    }
    if(errors.length)throw Error(errors.join(' / '));
    const wall=(performance.now()-start)/1000,detail=await page.evaluate(()=>window.finishTiming());
    const result=await page.evaluate(()=>{const g=VS.Game.current,s=g.expedition;return {challenge:s.challenge,seed:s.seed,rules:s.rules,skipped:s.skipped,routes:s.offers,done:s.done,failed:s.failed,actions:s.actions,flares:s.flares,lastHit:s.lastHit,marks:s.marks,chapter:g.level+1};});
    if(result.seed!==seed||result.challenge!==challenge||end.cheated)throw Error('Seed or isolation mismatch');
    const init=events.find(e=>e.type==='start').initialCoins;
    if(end.coins!==init+end.earned-end.spent)throw Error('Wallet imbalance '+id);
    const output=path.join(root,[mode,pilot,id,seed,batch].join('-')+(challenge==='standard'?'':'-'+challenge));fs.mkdirSync(output,{recursive:true});
    const sampleText=jsonl(samples),eventText=jsonl(events),sha=x=>crypto.createHash('sha256').update(x).digest('hex');
    const scripts=[...fs.readFileSync(path.join(game,'index.html'),'utf8').matchAll(/<script[^>]+src="(js\/[^"?]+)[^"]*"/g)].map(m=>m[1]);
    const files=['index.html',...scripts,'tools/vs-expedition-run.cjs','review/2026-12-06/probe.js','review/2026-12-06/frame-timing.js'];
    files.push(...[...fs.readFileSync(path.join(game,'index.html'),'utf8').matchAll(/href="(css\/[^"?]+)[^"]*"/g)].map(m=>m[1]));
    const sourceHashes=Object.fromEntries(files.map(file=>[file,sha(fs.readFileSync(path.join(game,file)))]));
    const meta={browser:browser.version(),sourceHashes,id,mode,pilot,hunter,seed,batch,step:1/60,wall,speed:end.t/wall,...end,...result,samples:samples.length,events:events.length,sampleHash:sha(sampleText),eventHash:sha(eventText)};
    for(const [name,t] of [['seconds.jsonl',sampleText],['events.jsonl',eventText],['lifetimes.jsonl',jsonl(detail.lives)],['screen-cohorts.jsonl',jsonl(detail.snapshots)],['run.json',JSON.stringify(meta,null,2)]])fs.writeFileSync(path.join(output,name),t);
    console.log(mode,pilot,id,meta.reason,meta.t,meta.chapter,'kills',meta.kills,'wallet',meta.coins,'routes',meta.done+'/'+meta.routes,'vanguard actions',meta.actions,'speed',meta.speed.toFixed(1)+'x');
  }finally{await ctx.close();}
}
(async()=>{
  await new Promise(resolve=>serve.listen(0,'127.0.0.1',resolve));
  let browser;
  try{browser=await pw.chromium.launch({executablePath:binary,headless:true});const ids=[...(args.ids||'ABCDE')];
    const res=await Promise.allSettled(Array.from({length:Math.min(ids.length,Number(args.jobs||2))},async()=>{while(ids.length)await one(browser,'http://127.0.0.1:'+serve.address().port,ids.shift());}));
    for(const r of res)if(r.status==='rejected')throw r.reason;
  }finally{if(browser)await browser.close();await new Promise(resolve=>serve.close(resolve));}
})().catch(e=>{console.error(e);process.exitCode=1;});
