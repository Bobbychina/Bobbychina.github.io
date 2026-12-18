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
        return Promise.resolve({status:204});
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
    VS.Enemies.hurt(g,boss,100,false,boss.x,boss.y,'prism');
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
  const detail=await page.evaluate(()=>{
    const G=VS.Game,g=G.current;
    G.start(g);
    const p=g.player;
    g.shop.coins=10000;
    G.openShop(g);G.closeShop(g);
    p.hp=p.maxHp-5;
    VS.Player.heal(p,500,g,'weapon');
    p.invuln=0;
    VS.Player.takeDamage(p,9999,g,p.x,p.y,{cause:'siege'});
    G.endRun(g);
    return rows.at(-1);
  });
  const extra=detail[0][25];
  assert.equal(detail[0][3],'death');
  assert.equal(extra[0][3],28);
  assert.equal(extra[6][2],5);
  assert.equal(extra[7][0],1);
  assert.equal(extra[7][4],1);
  assert.equal(extra[8][3],0);
  assert.equal(extra[8][4],extra[8][1]);
  const attacks=await page.evaluate(()=>{
    const G=VS.Game,g=G.current;
    return Object.keys(VS.Config.WEAPONS).map(id=>{
      G.start(g);
      g.player.weapons.length=0;
      VS.Weapons.add(g.player,id);
      g.player.invuln=100;
      for(let i=0;i<12;i++){
        const a=i*Math.PI/6;
        VS.Enemies.spawn(g.enemies,VS.Config.ENEMY_TYPES.zombie,g,{
          x:g.player.x+Math.cos(a)*85,y:g.player.y+Math.sin(a)*85,hpTarget:100000
        });
      }
      for(let i=0;i<600;i++)G.step(g,1/60);
      G.toMenu(g);
      return [id,rows.at(-1)];
    });
  });
  for(const [i,[id,[row]]] of attacks.entries()){
    assert(row[25][4][i]>0,id+' did not register: '+row[25][4]);
    assert.equal(row[25][4][19],0,id+' unclassified');
    assert.equal(row[25][1][0],i+1);
  }
  console.log('weapon attribution OK',attacks.length);
  const retries=await page.evaluate(async()=>{
    const G=VS.Game,g=G.current,original=window.fetch,bodies=[];
    window.fetch=async(url,opts)=>{
      if(!String(url).endsWith('/api/vs-balance'))return original(url,opts);
      bodies.push(opts.body);
      throw Error('offline');
    };
    try {
      for(const disable of [false,true]){
        G.start(g);G.toMenu(g);
        if(disable)document.querySelector('#panel-start [data-balance]').click();
        await new Promise(resolve=>setTimeout(resolve,1850));
      }
      return [bodies.length,bodies[0]===bodies[1],bodies[1]!==bodies[2]];
    } finally {window.fetch=original;}
  });
  assert.deepEqual(retries,[3,true,true]);
  if(process.env.VS_WORKER){
    const {handle}=await import(require('node:url').pathToFileURL(process.env.VS_WORKER));
    const stored=[];
    for(const [row] of [...result,detail,...attacks.map(([,item])=>item)]){
      const reply=await handle(new Request('https://local.invalid/api/vs-balance',{
        method:'POST',headers:{origin:'https://bobbycn.cc','content-type':'application/json'},body:JSON.stringify(row)
      }),{VS_BALANCE:{writeDataPoint:point=>stored.push(point)}});
      assert.equal(reply.status,204);
      const point=stored.at(-1);
      assert.deepEqual(point.doubles,row.slice(5,25));
      assert.deepEqual(point.blobs.slice(4).map(v=>v.split(',').map(Number)),row[25]);
    }
    console.log('browser -> Worker -> Analytics Engine mock OK');
  }
  console.log('settings, opt-out, retry, reload and counters OK');
  assert.deepEqual(result.map(([r])=>r[3]),['minute','boss','exit','practice']);
  assert(result.every(([r,c,p])=>r[0]==='vs2'&&r.length===26&&r[25].length===11&&r.slice(5,25).every(Number.isSafeInteger)&&c==='omit'&&p==='no-referrer'));
  assert.equal(result[0][0][11],60);
  assert.equal(result[1][0][25][10][15],1,'overkill must be discarded');
  assert.equal(result[1][0][25][5][15],1);
  assert(result[0][0][25][4].some(x=>x>0),'actual weapon output');
  assert.equal(result[0][0][25][8][5],60000);
  assert(result[0][0][13]>0 && result[0][0][20]>=59990);
  assert(result[1][0][23]<50 && result[1][0][24]>0);
  assert(result[2][0][6]>=60000 && result[2][0][1]!==result[3][0][1]);
 } finally {await browser?.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
