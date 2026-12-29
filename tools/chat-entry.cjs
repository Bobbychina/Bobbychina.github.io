// Only the chat API and event stream are synthetic. No message is sent.
const assert=require('node:assert/strict');
const {base,visit,run}=require('./portal-fixture.cjs');

run(async browser=>{
  for (const mode of ['missing','throws']) {
    const {page:p,close}=await visit(browser,{},u=>{
      if (u.pathname==='/api/chat/access')return {json:{allowed:true,me:{id:'me'},peer:{id:'peer'},online:true}};
      if (u.pathname==='/api/chat/messages')return false;
    });
    await p.addInitScript(mode=>{window.EventSource=mode==='missing'?undefined:class { constructor(){throw Error('unavailable');} };},mode);
    await p.goto(base+'/chat/?lang=en');
    await p.waitForSelector('#composer');
    assert.match(await p.innerText('#statusText'),/unknown/);
    assert.ok(await p.isHidden('#pulse'));
    await close();
  }
  for(const width of [360,1280]) {
    let status=401;
    const {page:p,close}=await visit(browser,{viewport:{width,height:800}},u=>{
      if(u.pathname==='/api/chat/access')return {status,json:status===200
        ? {allowed:true,me:{id:'1',username:'Me'},peer:{id:'2',username:'Peer'},online:true}
        : {message:'fixture-server-diagnostic'}};
      if(u.pathname==='/api/chat/messages')return {json:{messages:[]}};
    });
    await p.addInitScript(()=>{
      window.EventSource=class extends EventTarget {
        constructor(){super();window.stream=this;}
        close(){}
      };
    });
    const text=id=>p.locator('#'+id).innerText();
    for (const [code,heading] of [[401,/sign in/i],[403,/not open/i],[409,/no invited/i],[503,/could not connect/i]]) {
      status=code;
      await p.goto(base+'/chat/?lang=zh-CN');
      await p.waitForSelector('#gate');
      assert.doesNotMatch(await text('statusText'),/离线|在线/);
      await p.click('[data-i18n-switch] [aria-label="en"]');
      await p.waitForFunction(()=>document.documentElement.lang==='en');
      assert.match(await text('gateTitle'),heading);
      assert.doesNotMatch(await text('gateText'),/fixture-server|role=/i);
      assert.match(await text('statusText'),code===503?/unknown/i:/invitation/i);
      assert.equal(await p.isVisible('#composer'),false);
      assert.equal(await p.isVisible('#pulse'),false);
      assert.equal(await p.isVisible('#gateLogin'),code===401);
    }
    status=200;
    await p.locator('#btnReload').click();
    await p.waitForSelector('#composer');
    assert.equal(await text('peerName'),'Peer');
    assert.match(await text('statusText'),/online/);
    await p.fill('#input','unsent');
    await p.evaluate(()=>stream.onerror());
    assert.match(await text('statusText'),/unknown/);
    const presence=online=>p.evaluate(online=>stream.dispatchEvent(
      new MessageEvent('presence',{data:JSON.stringify({online})})),online);
    await presence('false');
    assert.match(await text('statusText'),/unknown/);
    await presence(false);
    assert.match(await text('statusText'),/offline/);
    await p.click('[data-i18n-switch] [aria-label="zh-TW"]');
    await p.waitForFunction(()=>document.documentElement.lang==='zh-TW');
    assert.match(await text('statusText'),/離線/);
    await presence(true);
    assert.ok(await p.isVisible('#pulse.on'));
    assert.equal(await p.inputValue('#input'),'unsent');
    await close();
    console.log('PASS chat',width,'401 403 409 503, retry, SSE loss and recovery, language switch');
  }
}).catch(err=>{console.error(err);process.exitCode=1;});
