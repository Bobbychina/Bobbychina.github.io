// Run with the sibling exchange's built web/dist directory. No real accounts or trades.
// The API redirect contract itself is covered by the backend session-context test.
const {base,visit,run}=require('./portal-fixture.cjs');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const market='https://game.bobbycn.cc';
const dist=path.resolve(process.argv[2]);
const transfer=destination=>({contentType:'text/html',body:'<script>location.replace('+JSON.stringify(destination)+')</script>'});

run(async browser=>{
  for(const width of [360,1280]) {
    let signed=false, returned=0, submitted=0, checks=0;
    const writes=[];
    const {page,close}=await visit(browser,{viewport:{width,height:800},serviceWorkers:'block'},(url,req)=>{
      const route=url.pathname;
      if(url.origin===base) {
        if(route==='/stock/')return transfer(market+'/login');
        if(route==='/api/auth/identity/login' && req.method()==='POST') {
          signed=true;
          submitted++;
          return {json:{ok:true}};
        }
        if(route==='/api/auth/identity/game-return' && signed && url.searchParams.get('origin')===market) {
          returned++;
          return transfer(market+'/login');
        }
        return;
      }
      if(url.origin!==market)return false;
      if(route==='/api/v2/config')return {json:{sandbox:false,unified:true}};
      if(route==='/api/v2/auth/session')return {status:401,json:{}};
      if(route==='/api/v2/auth/site-status') {
        ++checks;
        return signed?{json:{name:'Player',needsAccountSetup:false}}:{status:401,json:{}};
      }
      if(req.method()!=='GET') { writes.push(route);return false; }
      const file=path.resolve(dist,route==='/login'?'index.html':'.'+route);
      return file.startsWith(dist+path.sep) && fs.existsSync(file) && fs.statSync(file).isFile()?{path:file}:false;
    });
    page.setDefaultTimeout(10000);
    await page.goto(base+'/games/#stock');
    await page.locator('#game-preview [data-launch=stock]').click();
    await page.locator('a[href^="https://bobbycn.cc/login/"]').click();
    await page.fill('#id','Market-fixture');
    await page.fill('#pw','synthetic-only');
    await page.click('#btn');
    const hk=page.locator('[name=realm][value=HK]');
    await hk.waitFor({state:'attached'});
    await hk.locator('..').click();
    assert.equal(await hk.isChecked(),true);
    assert.equal(page.url(),market+'/login');
    assert.equal(submitted,1);
    assert.equal(returned,1);
    assert(checks>=2);
    assert.deepEqual(writes,[]);
    await close();
    console.log('PASS',width,'hall → exchange → login → return → HK, zero role creation or trades');
  }
}).catch(e=>{console.error(e);process.exitCode=1;});
