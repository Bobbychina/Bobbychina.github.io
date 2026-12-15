const {createServer,home}=require('./vs-expedition-serve.cjs');
const {chromium}=require(process.env.VS_PLAYWRIGHT||'playwright');
const assert=require('node:assert/strict');
(async()=>{
 const server=createServer();
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 let browser;
 try {
  browser=await chromium.launch({executablePath:process.env.VS_BROWSER});
  const page=await browser.newPage();
  const url='http://127.0.0.1:'+server.address().port;
  await page.route('**/*',route=>route.request().url().startsWith(url+'/')?route.continue():route.abort());
  await page.addInitScript(()=>{
    window.rows=[];
    const original=window.fetch;
    window.fetch=(url,opts)=>{
      if(String(url).endsWith('/api/vs-balance')){
        rows.push([JSON.parse(opts.body),opts.credentials,opts.referrerPolicy]);
        return Promise.reject(Error('offline'));
      }
      return original(url,opts);
    };
  });
  await page.goto(url+home);
  await page.waitForFunction(()=>window.VS?.Game?.current);
  await page.locator('#startBtn').click({timeout:5000});
  const result=await page.evaluate(()=>{
    const G=VS.Game,g=G.current;
    if(!document.querySelector('[data-balance]').checked)throw Error('expected on');
    g.player.invuln=100; // isolate the counter test from random early deaths
    G.pause(g);
    for(let i=0;i<3600;i++)G.step(g,1/60);
    G.resume(g);
    for(let i=0;i<3600;i++)G.step(g,1/60);
    const boss=VS.Enemies.spawnBoss(g.enemies,g);
    boss.hp=1;
    VS.Enemies.hurt(g,boss,100,false,boss.x,boss.y);
    G.step(g,1/60);
    G.start(g);
    g.cheated=true;
    G.step(g,1/60);
    G.toMenu(g);
    return rows;
  });
  await page.evaluate(()=>{const G=VS.Game,g=G.current;G.start(g);G.pause(g);});
  await page.locator('#panel-pause summary').click({timeout:3000});
  await page.locator('#panel-pause [data-balance]').uncheck({timeout:3000});
  assert.equal(await page.evaluate(()=>{
    const G=VS.Game,g=G.current;
    G.resume(g);G.toMenu(g);G.start(g);G.toMenu(g);
    return rows.length;
  }),4);
  await page.reload();
  await page.waitForFunction(()=>window.VS?.Game?.current);
  assert.equal(await page.locator('[data-balance]:checked').count(),0);
  assert.equal(await page.evaluate(()=>{
    const G=VS.Game,g=G.current;
    G.start(g);G.toMenu(g);
    return rows.length;
  }),0);
  await page.locator('#panel-start .balance-settings summary').click({timeout:3000});
  await page.locator('#panel-start [data-balance]').check({timeout:3000});
  assert.equal(await page.evaluate(()=>{
    const G=VS.Game,g=G.current;
    G.start(g);G.toMenu(g);
    return rows.length;
  }),1);
  console.log('settings, opt-out, retry, reload and counters OK');
  assert.deepEqual(result.map(([r])=>r[3]),['minute','boss','exit','practice']);
  assert(result.every(([r,c,p])=>r.length===25&&r.slice(5).every(Number.isSafeInteger)&&c==='omit'&&p==='no-referrer'));
  assert.equal(result[0][0][11],60);
  assert(result[0][0][13]>0 && result[0][0][20]>=59990);
  assert(result[1][0][23]<50 && result[1][0][24]>0);
  assert(result[2][0][6]>=60000 && result[2][0][1]!==result[3][0][1]);
 } finally {await browser?.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
