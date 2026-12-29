const {base,visit,run}=require('./portal-fixture.cjs');
const assert=require('node:assert/strict');
const services=require('../status/services.json');

async function check(browser,width) {
  let t=29000000, failed=false, partial=false;
  const failedMinute=t-1439+60;
  const {page:p,close}=await visit(browser,{viewport:{width,height:800},hasTouch:true},url=>{
    if(url.pathname!=='/status-data/day.json')return;
    if(failed)return {status:503,json:{}};
    const keys=Object.keys(services),rows=Array.from({length:1440},(_,i)=>[t-1439+i,
      partial? (i===1439?'-+?++':'++?++') : t-1439+i===failedMinute?'-++++':'+++++']);
    return {json:{keys,rows}};
  });
  await p.addInitScript(start=>{window.minuteNow=start;Date.now=()=>window.minuteNow*60000;},t);
  await p.goto(base+'/status/');
  const tracks=p.locator('.track'),first=tracks.first().locator('button').first();
  const detail=p.locator('#inspection');
  await first.tap();
  const r=await first.boundingBox(),info=await detail.boundingBox();
  assert.ok(info.y>=r.y+r.height-1 && info.y<=r.y+r.height+20 && info.y+info.height<800,JSON.stringify({r,info}));
  assert.equal(await tracks.count(),5);
  assert.equal(await p.locator('.track button').count(),120);
  assert.match(await p.innerText('#summary'),/5 项检查通过/);
  await first.focus();
  await p.keyboard.press('ArrowRight');
  const selected=await detail.innerText();
  assert.match(selected,/主站.*正常 59，失败 1/);
  const marker=p.locator('[aria-pressed="true"]');
  async function checkMinute(){
    assert.equal(await marker.getAttribute('data-state'),'-');
    assert.equal(await marker.getAttribute('aria-label'),selected);
    await marker.focus();
    assert.equal(await detail.innerText(),selected);
    assert.match(await p.locator('article small').first().innerText(),/99\.93%（1440 次）/);
  }
  await checkMinute();
  const refresh=async(n,auto=false)=>{
    t+=n;
    await p.evaluate(now=>{window.minuteNow=now;},t);
    const loaded=p.waitForResponse('**/status-data/day.json');
    if(auto)await p.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
    else await p.click('#refresh');
    await loaded;
    await p.waitForSelector('#refresh:enabled');
  };
  await refresh(1,true);
  // The first and last cells cover only the minutes still inside the window.
  // A full set of those samples must not look like a gap in monitoring.
  assert.equal(await tracks.nth(1).locator('button').count(),25);
  assert.equal(await tracks.nth(1).locator('[data-partial]').count(),0);
  assert.equal(await detail.innerText(),selected);
  await checkMinute();
  assert.ok(await p.evaluate(()=>document.activeElement.matches('.track button[aria-pressed=true]')));
  await refresh(1);
  assert.equal(await detail.innerText(),selected);
  await checkMinute();
  failed=true;
  await refresh(0);
  assert.equal(await detail.innerText(),selected);
  assert.match(await p.innerText('#summary'),/暂不可用/);
  assert.match(await p.locator('article').first().innerText(),/99\.93%[\s\S]*未知/);
  failed=false;
  await refresh(60);
  assert.equal(await detail.innerText(),selected.replace('正常 59，失败 1','正常 58，失败 0')+'，已移出 2');
  await refresh(60);
  assert.match(await detail.innerText(),/移出/);
  partial=true;
  await refresh(0);
  assert.match(await p.innerText('#summary'),/1 项检查失败/);
  assert.match(await p.locator('article').nth(2).innerText(),/无有效样本/);
  const track=tracks.nth(1),box=await track.boundingBox();
  const y=box.y+box.height/2;
  await p.mouse.move(box.x+2,y);
  await p.mouse.down();
  await p.mouse.move(box.x+box.width-3,y,{steps:10});
  await p.mouse.up();
  assert.equal(await track.locator('button').last().getAttribute('aria-pressed'),'true');
  assert.equal(await p.locator('article').nth(1).locator('#inspection').count(),1);
  assert.equal(await p.locator('[aria-pressed="true"]').count(),1);
  await track.locator('button').first().tap();
  assert.equal(await track.locator('button').first().getAttribute('aria-pressed'),'true');
  if (width<500) {
    const touch=await p.context().newCDPSession(p);
    const {x,y,width:w,height:h}=await track.boundingBox();
    const dispatch=(type,percent)=>touch.send('Input.dispatchTouchEvent',{
      type,touchPoints:percent===null?[]:[{x:x+w*percent,y:y+h/2}]
    });
    await dispatch('touchStart',.02);
    for (const point of [.2,.4,.6,.75,.98]) await dispatch('touchMove',point);
    await dispatch('touchEnd',null);
    await p.waitForFunction(()=>document.querySelectorAll('.track')[1].lastElementChild.getAttribute('aria-pressed')==='true');
    await touch.detach();
  }
  console.log('PASS',width,'detail at',Math.round(info.y),'keyboard, pinned hour, minute refresh, outage, expiry and drag');
  await close();
}
async function localized(browser,lang,width) {
  const en=lang==='en';
  let stale=false,down=false;
  const {page:p,close}=await visit(browser,{viewport:{width,height:740},hasTouch:true},u=>{
    if (u.pathname!=='/status-data/day.json')return;
    return down?{status:503,json:{}}:{json:{keys:Object.keys(services),rows:[[Math.floor(Date.now()/60000)-(stale?6:0),'-+?++']]}};
  });
  await p.addInitScript(()=>localStorage.setItem('bobbychina.lang','zh-CN'));
  await p.goto(base+'/status/?lang='+(en?'en-GB':'zh-Hant-HK'));
  await p.waitForSelector('#refresh:enabled');
  assert.equal(await p.locator('html').getAttribute('lang'),lang);
  assert.equal(await p.locator('.track').nth(1).locator('[data-partial]').count(),1);
  assert.match(await p.innerText('#summary'),en?/1 check failed/:/1 項檢查失敗/);
  assert.match(await p.innerText('#updated'),en?/Last sample/:/最近採樣/);
  assert.match(await p.innerText('#guide'),en?/arrow keys/:/方向鍵/);
  await p.locator('.track').first().locator('button').last().tap();
  assert.match(await p.innerText('#inspection'),en?/Main site.*failed 1/:/主站.*失敗 1/);
  assert.match(await p.locator('.row small').nth(2).innerText(),en?/No valid samples/:/無有效樣本/);
  await p.click('summary');
  assert.match(await p.innerText('details p'),en?/one location/:/單一採樣點/);
  const over=await p.evaluate(()=>[...document.querySelectorAll('header,footer,main,article,.row,.heading,.track')].filter(x=>x.scrollWidth>x.clientWidth+1).map(x=>x.className||x.localName));
  assert.deepEqual(over,[]);
  stale=true;
  await p.click('#refresh');
  await p.waitForSelector('#refresh:enabled');
  assert.match(await p.innerText('#updated'),en?/out of date/:/過期/);
  down=true;
  await p.click('#refresh');
  await p.waitForSelector('#refresh:enabled');
  assert.match(await p.innerText('#updated'),en?/Refresh failed/:/讀取失敗/);
  assert.match(await p.innerText('#summary'),en?/unavailable/:/暫不可用/);
  assert.equal(await p.locator('script[src]').count(),1);
  await close();
  console.log('PASS',lang,width,'localized, failed, unknown, stale, inspection and outage');
}
run(async browser=>{
  for (const width of [320,360,1440])await check(browser,width);
  for (const width of [320,690,1366])await localized(browser,'en',width);
  await localized(browser,'zh-TW',360);
})
  .catch(e=>{console.error(e);process.exitCode=1;});
