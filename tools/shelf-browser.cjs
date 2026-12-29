const assert=require('node:assert/strict');
const {base,visit,run}=require('./portal-fixture.cjs');

async function check(browser,width,lang) {
  const height=width===320?640:800;
  const {page:p,close}=await visit(browser,{locale:lang,hasTouch:true,viewport:{width,height}});
  const dialog=p.locator('#game-preview');
  const visible=()=>p.locator('#game-shelf .game[id]:visible').evaluateAll(cards=>cards.map(c=>c.id));
  const filter=key=>p.locator('[data-filter="'+key+'"]');
  const select=async (key,count)=>{
    await filter(key).tap();
    assert.equal(await p.locator('#game-count').innerText(),count+' / 11');
    assert.equal((await visible()).length,count);
    assert.equal(await filter(key).getAttribute('aria-pressed'),'true');
  };
  await p.goto(base+'/games/?lang='+lang);
  const bounds=await p.locator('.hall-filters button').evaluateAll(buttons=>buttons.map(b=>{
    const r=b.getBoundingClientRect();
    return {x:r.left,right:r.right,y:r.top,h:r.height,bottom:r.bottom};
  }));
  assert(bounds.every(r=>r.x>=0 && r.right<=width+1 && r.h>=44 && r.bottom<=height),JSON.stringify(bounds));
  assert.equal(await p.locator('#tank-arena [data-i18n="games.pair.local"]').count(),1);
  await select('guest',9);
  await select('touch',5);
  assert(!(await visible()).includes('manhattan-blue'));
  await select('pair',2);
  assert.deepEqual(await visible(),['tank-arena','ink-fury']);
  await p.reload();
  assert.deepEqual(await visible(),['tank-arena','ink-fury']);
  await p.locator('.hall-print[href="#racing3d"]').tap();
  assert(await dialog.locator('[data-launch="racing3d"]').isVisible());
  await p.keyboard.press('Escape');
  await dialog.waitFor({state:'hidden'});
  assert.deepEqual(await visible(),['tank-arena','ink-fury']);
  const opener=p.locator('#ink-fury .store-open');
  await opener.evaluate(n=>n.scrollIntoView({block:'center'}));
  const start=(await opener.boundingBox()).y;
  await opener.tap();
  await dialog.locator('[data-favorite="ink-fury"]').tap();
  await dialog.locator('[data-view=changes]').tap();
  await dialog.locator('.store-history').waitFor();
  await dialog.locator('[data-view]:not([data-view=changes])').tap();
  await dialog.locator('[data-launch="ink-fury"]').tap();
  await p.waitForURL('**/games/alan/');
  await p.locator('#startButton').waitFor();
  await p.goBack();
  await dialog.waitFor();
  // Also force history restoration without a retained browser document.
  await p.reload();
  await dialog.waitFor();
  assert.equal(await dialog.locator('[data-favorite]').getAttribute('aria-pressed'),'true');
  await dialog.locator('.preview-close').tap();
  await dialog.waitFor({state:'hidden'});
  await p.waitForFunction(()=>document.activeElement===document.querySelector('#ink-fury .store-open'));
  await p.waitForFunction(y=>Math.abs(document.activeElement.getBoundingClientRect().top-y)<3,start);
  assert.deepEqual(await visible(),['tank-arena','ink-fury']);
  for(const id of ['recents','favorites'])assert.equal(await p.locator('#'+id+' a').getAttribute('href'),'/games/alan/');
  await select('all',11);
  await select('pair',4);
  await select('all',11);
  await p.locator('#lexicon-arena .store-open').tap();
  assert.equal(await dialog.locator('[data-launch]').getAttribute('data-i18n'),'games.lexicon.signIn');
  await p.keyboard.press('Escape');
  await dialog.waitFor({state:'hidden'});
  await p.goto(base+'/games/#manhattan-blue');
  assert(await dialog.locator('[data-launch="manhattan-blue"]').isVisible());
  await p.keyboard.press('Escape');
  await dialog.waitFor({state:'hidden'});
  assert.equal((await visible()).length,11);
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  if (width===360 || width===1366) {
    await p.locator('#blacktop-21 .store-open').tap();
    await dialog.locator('a[href$="/review/motion/"]').tap();
    await p.locator('button[data-frame="92"]').tap();
    await p.selectOption('#rate','.25');
    assert.equal(await p.locator('#film').evaluate(n=>n.playbackRate),0.25);
    await p.locator('nav a[href="../index.html"]').tap();
    const nav=p.locator('header nav');
    assert.equal(await nav.locator('a[href="../"]').evaluate(n=>n.href),base+'/games/blacktop-21/');
    await nav.locator('a[href="/games/#blacktop-21"]').tap();
    await dialog.locator('[data-launch="blacktop-21"]').waitFor();
  }
  if (width===360) {
    await p.addInitScript(()=>{HTMLDialogElement.prototype.showModal=undefined;});
    await p.goto(base+'/games/');
    assert(await p.locator('.hall-filters').isHidden());
    await p.locator('.hall-print[href="#racing3d"]').tap();
    await p.locator('#racing3d .store-detail [data-launch]').waitFor();
  }
  await close();
  console.log('PASS',width,lang,'11 → 9 → 5 → 2, favourites, log, launch, back, reload, origin',Math.round(start),'filters y',Math.round(bounds.at(-1).bottom));
}
run(async browser=>{
  for(const [w,l] of [[360,'zh-CN'],[320,'en'],[390,'zh-TW'],[1366,'en']])await check(browser,w,l);
}).catch(e=>{console.error(e);process.exitCode=1;});
