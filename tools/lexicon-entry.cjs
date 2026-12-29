// Pass a local Lexicon Arena checkout. No live accounts, room writes or real word lists.
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const {base, visit, run} = require('./portal-fixture.cjs');
const root = path.resolve(process.argv[2]);
const dictionary = {
  schema:'dictionary-service-1', version:'fixture', total:2, legalWords:['farm','boat'],
  words:[['farm','noun','land',1],['boat','noun','sea',1]], entries:[], recipes:[],
  posNames:{noun:'名词'}, wordPolicyVersion:'v1'
};

async function enter(browser,width) {
  let profileReads=0, dictionaryReads=0;
  const options = {locale:'zh-CN', viewport:{width,height:800},hasTouch:true,serviceWorkers:'block'};
  const {page,close}=await visit(browser,options,(url,request)=>{
    if(url.origin!==base || request.method()!=='GET')return false;
    if(!url.pathname.startsWith('/lexicon-arena/'))return;
    const relative=url.pathname.slice('/lexicon-arena/'.length)||'index.html';
    if(relative==='api/rank/profile'){
      if(++profileReads===1)return {status:401,json:{}};
      if(profileReads===2)return {status:503,json:{error:'暂时不可用'}};
      return {json:{id:'fixture',name:'Tester',rating:1200}};
    }
    if(relative==='api/dictionary/bootstrap'){
      dictionaryReads++;
      return {json:dictionary};
    }
    if(!/^(?:index\.html|(?:src\/)?[a-z0-9._/-]+\.(?:js|css))$/i.test(relative))return false;
    const file=path.resolve(root,relative);
    if(!file.startsWith(root+path.sep)||!fs.existsSync(file))return false;
    return {path:file};
  });
  try{
    await page.goto(base+'/games/');
    await page.tap('#lexicon-arena .store-open');
    const dialog=page.locator('dialog[open]');
    assert.match(await dialog.locator('.play-note').innerText(),/新手教程/);
    await dialog.locator('[data-launch="lexicon-arena"]').tap();
    await page.waitForURL(base+'/lexicon-arena/');
    await page.tap('#account-login');
    await page.locator('#account-retry').waitFor();
    assert.equal(profileReads,2);
    assert.equal(dictionaryReads,0);
    await page.tap('#account-retry');
    const control=page.locator('#account-control');
    await control.waitFor();
    assert.match(await control.innerText(),/Tester/);
    assert.equal(profileReads,3);
    assert.equal(dictionaryReads,1);
    assert.match(await page.locator('body').innerText(),/完成新手教程后，解锁练习、房间对局和排位/);
    console.log('PASS Lexicon Arena',width,'401 → 503 → retry → profile → dictionary → tutorial');
  }finally{await close();}
}
run(async browser=>{
  for(const width of [360,1280])await enter(browser,width);
}).catch(error=>{console.error(error);process.exitCode=1;});
