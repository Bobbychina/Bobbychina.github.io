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
    G.toMenu(g);
    if(rows.length)throw Error('opt-out leak');
    document.querySelector('#vsBalance').checked=true;
    G.start(g);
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
  console.log(result);
  assert.deepEqual(result.map(([r])=>r[3]),['minute','boss','exit','practice']);
  assert(result.every(([r,c,p])=>r.length===25&&r.slice(5).every(Number.isSafeInteger)&&c==='omit'&&p==='no-referrer'));
  assert.equal(result[0][0][11],60);
  assert(result[0][0][13]>0 && result[0][0][20]>=59990);
  assert(result[1][0][23]<50 && result[1][0][24]>0);
  assert(result[2][0][6]>=60000 && result[2][0][1]!==result[3][0][1]);
 } finally {await browser?.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
