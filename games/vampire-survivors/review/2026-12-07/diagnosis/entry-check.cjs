/* Probe the genuine camp UI without replacing random or animation. Scores are
   submitted only to an isolated browser context's local leaderboard. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {createServer} = require('../../../tools/vs-expedition-serve.cjs');
async function main() {
  const matrix = process.argv[2];
  if (!matrix) throw Error('Pass the completed campaign matrix folder');
  const games = fs.readdirSync(matrix).map(name=>JSON.parse(fs.readFileSync(path.join(matrix,name,'run.json'),'utf8')));
  const winners = games.filter(g=>g.reason==='victory' && g.t===1560).sort((a,b)=>a.kills-b.kills);
  if (winners.length<6) throw Error('Six natural victories required');
  let pw;
  for (const mod of [process.env.VS_PLAYWRIGHT,'playwright','D:/npm-global/node_modules/@playwright/cli/node_modules/playwright'].filter(Boolean)) {
    try { pw=require(mod); break; } catch(e) { if(e.code!=='MODULE_NOT_FOUND')throw e; }
  }
  if (!pw) throw Error('Provide the VS_PLAYWRIGHT module path');
  const folder='C:/Program Files (x86)/Microsoft/EdgeCore';
  const bin=process.env.VS_BROWSER || (fs.existsSync(folder) && fs.readdirSync(folder).sort((a,b)=>b.localeCompare(a,undefined,{numeric:true})).map(v=>path.join(folder,v,'msedge.exe')).find(fs.existsSync)) || undefined;
  const app=createServer();
  await new Promise(r=>app.listen(0,'127.0.0.1',r));
  const origin='http://127.0.0.1:'+app.address().port;
  let browser;
  try {
    browser=await pw.chromium.launch({headless:true,executablePath:bin});
    const tests=[],errors=[];
    let scores;
    for(let i=0;i<8;i++) {
      const ctx=await browser.newContext({viewport:{width:1100,height:720},serviceWorkers:'block'});
      try {
        const page=await ctx.newPage();
        page.on('pageerror',e=>errors.push(String(e)));
        await ctx.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
        await page.goto(origin+'/games/vampire-survivors/');
        await page.waitForFunction(()=>window.VS?.Assets?.allReady() && !document.querySelector('#startBtn').disabled);
        await page.selectOption('#startHunter','wanderer');
        await page.selectOption('#startMode','campaign');
        await page.selectOption('#startWeapon','bolt');
        await page.locator('.camp-options > summary').click();
        await page.fill('#expeditionSeed','61103');
        await page.locator('.camp-options > summary').click();
        await page.click('#startBtn');
        await page.waitForFunction(()=>VS.Game.current.state==='playing');
        tests.push(await page.evaluate(()=>{
          const g=VS.Game.current;
          return {seed:g.expedition.seed,rules:g.expedition.rules,hunter:g.hunter,offers:g.shop.offers.map(o=>o?.choice.kind+'/'+o?.choice.id)};
        }));
        if (!i) {
          const six=winners.slice(0,5).concat(winners.at(-1)).map(g=>({mode:'campaign',time:g.t,kills:g.kills,level:g.lv,seed:g.seed,id:g.id}));
          scores=await page.evaluate(runs=>({attempts:runs.map(run=>({...run,...VS.Scores.add(run)})),kept:VS.Scores.list('campaign')}),six);
        }
      } finally { await ctx.close(); }
    }
    if(errors.length) throw Error(errors.join('\n'));
    const out={browser:browser.version(),tests,scores};
    fs.writeFileSync(path.join(__dirname,'entry-check.json'),JSON.stringify(out,null,2));
    console.log('Fresh camp starts',tests.length,'distinct stock sequences',new Set(tests.map(p=>p.offers.join('|'))).size,'distinct chapter orders',new Set(tests.map(p=>p.rules.join('|'))).size,'rank of sixth',scores.attempts[5].rank);
  } finally { if(browser)await browser.close(); await new Promise(r=>app.close(r)); }
}
main().catch(e=>{console.error(e);process.exitCode=1;});
