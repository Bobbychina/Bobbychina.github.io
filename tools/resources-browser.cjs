const {base,run,visit}=require('./portal-fixture.cjs');
const assert=require('node:assert/strict');

const demo=Array.from({length:5},(_,i)=>({
  title:(i<2?'DeepSeek':'Tools')+' '+i,description:'Fixture '.repeat(12),
  tags:[i<3?'Desktop':'Mobile',i?'x64':'arm64'],url:'/demo/'+i
}));
const roomModule="export const generateRoomCode=()=> 'ROOM-A',normalizeRoomCode=v=>v;"+
  "export function joinRoom(code,hooks){window.roomHooks=hooks;return {close(){}}}";
async function exercise(browser,width,lang){
  let down=false;
  const {page:p,close}=await visit(browser,{locale:lang,viewport:{width,height:760}},url=>{
    if(url.origin!==base)return false;
    if(url.pathname==='/api/resources')return down?{status:503,json:{}}:{json:{items:demo}};
    if(url.pathname==='/p2p/room.js')return {contentType:'text/javascript',body:roomModule};
  });
  const list=p.locator('#res-list li');
  const transfer='a.res-act[href="/p2p/"]';
  await p.goto(base+'/resources/?lang='+lang);
  await list.last().waitFor();
  assert.equal(await list.count(),5);
  const top=(await p.locator('#res-search').boundingBox()).y;
  await p.fill('#res-search','DeepSeek');
  await p.click('[data-tag="Desktop"]');
  assert.equal(await list.count(),2);
  async function check() {
    await p.waitForSelector('[data-tag="Desktop"]');
    assert.equal(await p.inputValue('#res-search'),'DeepSeek');
    assert.equal(await list.count(),2);
    assert.equal(await p.getAttribute('[data-tag="Desktop"]','aria-pressed'),'true');
    assert.match(await p.innerText('#res-status'),/5.*2|2.*5/);
    assert.ok(!p.url().includes('DeepSeek'));
  }
  await p.evaluate(()=>scrollTo(0,100));
  const y=await p.evaluate(()=>scrollY);
  await p.click(transfer);
  await p.evaluate(()=>{
    const key='resources.loginFilters',saved=JSON.parse(sessionStorage.getItem(key));
    saved.at-=65*60000;
    sessionStorage.setItem(key,JSON.stringify(saved));
  });
  await p.click('.back');
  await check();
  await p.waitForFunction(y=>Math.abs(scrollY-y)<=2,y);
  await p.click(transfer);
  await p.waitForSelector('#join');
  await p.goBack();
  await check();
  assert.ok(top<500,'search begins at '+top);
  await p.click(transfer);
  await p.waitForSelector('#create');
  await p.click('#create');
  const files=Array.from({length:3},(_,i)=>({name:'sample-'+i+'.txt',mimeType:'text/plain',buffer:Buffer.from('sample')}));
  async function timeout(){
    await p.setInputFiles('#picker',files);
    assert.equal(await p.locator('#local-list li').count(),3);
    await p.evaluate(()=>window.roomHooks.onEnd('timeout'));
    await p.waitForSelector('#held-files');
    assert.equal(await p.locator('#held-files li').count(),3);
    assert.equal(await p.inputValue('#join-code'),'ROOM-A');
    assert.ok(await p.isHidden('#offer-again'));
  }
  await timeout();
  await p.click('#join');
  await p.waitForSelector('#offer-again');
  assert.equal(await p.locator('#local-list li').count(),0);
  // Another selection and timeout must not replace the unconfirmed batch.
  await p.setInputFiles('#picker',{...files[0],name:'second-selection.txt'});
  await p.evaluate(()=>window.roomHooks.onEnd('timeout'));
  assert.equal(await p.locator('#held-files li').count(),4);
  await p.click('#join');
  assert.equal(await p.locator('#local-list li').count(),0);
  // A peer can disconnect after reconnecting but before consent.
  const changes=await p.evaluate(()=>{
    const sends=[];
    const channel=Object.assign(new EventTarget(),{send(data){sends.push(data);},close(){},readyState:'open',bufferedAmount:0});
    window.roomHooks.onChannel(channel);
    window.roomHooks.onEnd('disconnected');
    return sends;
  });
  assert.doesNotMatch(JSON.stringify(changes),/sample-|second-selection/);
  assert.equal(await p.locator('#held-files li').count(),4);
  await p.click('#join');
  assert.equal(await p.locator('#local-list li').count(),0);
  await p.click('#offer-again');
  assert.equal(await p.locator('#local-list li').count(),4);
  assert.ok(await p.isHidden('#held-files'));
  await p.evaluate(()=>window.roomHooks.onEnd('timeout'));
  await p.fill('#join-code','ROOM-B');
  await p.click('#join');
  await p.waitForSelector('#active-room');
  assert.ok(await p.isHidden('#held-files'));
  assert.equal(await p.locator('#local-list li').count(),0);
  await p.click('#leave');
  await p.click('#create');
  await timeout();
  await p.click('#forget-files');
  assert.equal(await p.locator('#held-files li').count(),0);
  await p.click('.back');
  await p.waitForSelector('#res-search');
  down=true;
  await p.goto(base+'/resources/');
  await p.waitForSelector('#res-retry');
  assert.equal(await list.count(),1);
  down=false;
  await p.click('#res-retry');
  await p.waitForFunction(()=>document.querySelectorAll('#res-list li').length===5);
  await p.goto(base+'/');
  await p.locator('a[href^="/p2p/"]').first().click();
  await p.waitForSelector('.back[href="/"]');
  await p.click('.back');
  await p.waitForURL(base+'/');
  console.log('PASS',width,lang,'5→2, link/back, offline→5, search top',Math.round(top),'3+1 pending, explicit same room only');
  await close();
}
run(async browser=>{
  for(const opts of [[360,'zh-CN'],[320,'en'],[1440,'zh-TW']])await exercise(browser,...opts);
}).catch(e=>{console.error(e);process.exitCode=1});
