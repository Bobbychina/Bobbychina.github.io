const {base,run,visit}=require('./portal-fixture.cjs');
const assert=require('node:assert/strict');

async function test(browser,width,lang){
  const posts=[];
  const exchange='/api/auth/identity/game-return?origin='+encodeURIComponent('https://game.bobbycn.cc');
  let challenge=false,identity=401,verifyCount=0;
  const nexts=['/posts/example/#comments','/games/tank-arena/#lab','/resources/','/games/tank-arena/#opponents','/chat/'];
  const {page:p,close}=await visit(browser,{viewport:{width,height:800},locale:lang},(url,req)=>{
    if(url.host==='challenges.cloudflare.com')return challenge?{contentType:'application/javascript',
      body:'window.turnstile={render:(host,opts)=>{host.textContent=opts.action;return 1},remove(){},getResponse:()=>"mock",reset(){}}'}:false;
    if(url.origin!==base)return false;
    const route=url.pathname;
    if(route==='/api/auth/identity/game-return')return {contentType:'text/html',body:'<p>Market return</p>'};
    if(route==='/api/auth/identity/me')return {status:identity,json:{id:'fixture',username:'fixture'}};
    if(route==='/api/auth/identity/oauth/grants')return {json:{grants:[
      {clientId:'long-application-game-name-90123456789',scopes:['openid','profile','arcade','save:read','save:write']},
      {clientId:'archived',scopes:['profile'],revoked:true}
    ]}};
    if(req.method()==='POST'){
      posts.push(route);
      if (route.endsWith('/verify') && ++verifyCount===1)return {status:503,json:{}};
      return {json:{ok:true}};
    }
    if(nexts.some(n=>n.split('#')[0]===route))return {contentType:'text/html',body:'<h2 id="comments">Comments</h2>'};
  });
  const go=async(path,next)=>p.goto(base+path+'?lang='+lang+(next?'&next='+encodeURIComponent(next):''));
  const login=async next=>{
    await p.fill('#id','reader');
    await p.fill('#pw','synthetic-only');
    await p.click('#btn');
    await p.waitForURL(base+next);
  };
  const target=selector=>p.locator(selector).evaluate(a=>new URL(a.href).searchParams.get('next'));
  await go('/login/',exchange);
  assert.equal(await target('.card a[href^="/register/"]'),exchange);
  await login(exchange);
  for(const next of nexts){
    await go('/login/',next);
    const register='.card a[href^="/register/"]';
    assert.equal(await target(register),next);
    await p.click(register);
    const back='.card a[href^="/login/"]';
    assert.equal(await target(back),next);
    await p.click(back);
    await login(next);
  }
  const dest=width===390?'/chat/':width===1280?exchange:nexts[0];
  await go('/register/',dest);
  await p.fill('#em','fixture@example.invalid');
  await p.fill('#pw','synthetic-only');
  await p.fill('#pw2','synthetic-only');
  await p.waitForSelector('#verify-retry');
  challenge=true;
  await p.click('#verify-retry');
  await p.getByText('register',{exact:true}).waitFor();
  assert.equal(await p.inputValue('#em'),'fixture@example.invalid');
  await p.evaluate(()=>{turnstile.getResponse=()=>'';});
  await p.click('#btn');
  await p.waitForSelector('#verify-retry');
  assert.equal(posts.filter(path=>path.endsWith('/register')).length,0);
  await p.evaluate(()=>{turnstile.getResponse=()=>'mock';});
  await p.click('#verify-retry');
  await p.click('#btn');
  await p.waitForSelector('#mailhint');
  const resume=p.locator('#mailhint a');
  assert(await resume.isVisible(),'original registration tab must show the return link');
  assert.equal(await resume.getAttribute('href'),dest);
  const waitForMail=async flow=>p.evaluate(flow=>{
    const key='auth.return.'+flow;
    const handoff=JSON.parse(sessionStorage.getItem(key));
    handoff.at-=29*60000;
    sessionStorage.setItem(key,JSON.stringify(handoff));
  },flow);
  await waitForMail('verify');
  await p.goto(base+'/verify-email/?token=synthetic');
  await p.waitForSelector('#verify-request');
  await p.click('#verify-request');
  await p.waitForURL(base+dest);
  assert.equal(verifyCount,2);
  await go('/login/',nexts[1]);
  challenge=false;
  await p.click('#forgot');
  await p.fill('#femail','fixture@example.invalid');
  await p.waitForSelector('#verify-retry');
  challenge=true;
  await p.click('#verify-retry');
  await p.getByText('password-reset',{exact:true}).waitFor();
  await p.click('#fbtn');
  await p.waitForFunction(()=>!document.querySelector('#fbtn').disabled);
  await waitForMail('reset');
  await p.goto(base+'/reset-password/?token=synthetic');
  await p.fill('#pw','synthetic-only');
  await p.fill('#pw2','synthetic-only');
  await p.click('#btn');
  await p.waitForURL(/\/login\/\?next=/);
  await login(nexts[1]);
  assert.equal(posts.filter(path=>path.endsWith('/register')).length,1);
  assert.equal(posts.filter(path=>path.endsWith('/reset-request')).length,1);
  for(const path of ['/reset-password/','/verify-email/']){
    await go(path);
    assert.doesNotMatch(await p.innerText('main'),/token/i);
    if(path.startsWith('/reset')){
      assert.ok(await p.isHidden('#pw'));
      await p.click('#request-reset');
      await p.waitForURL(/\/login\/.*#forgot$/);
      await p.waitForSelector('#fbox');
    }
  }
  await go('/login/','https://example.invalid/');
  assert.equal(await target('.card a[href^="/register/"]'),null);
  await login('/');
  await go('/login/','/api/auth/identity/oauth/authorize?client_id=play&state=fixture');
  assert.match(await p.innerText('.sub'),/play/);
  identity=503;
  await go('/account/');
  await p.waitForSelector('#identity a[href="/account/"]');
  identity=200;
  await p.click('#identity a');
  await p.waitForSelector('#apps button[data-client]');
  assert.ok(await p.locator('#apps').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  assert.equal(await p.locator('#apps button[data-client]').count(),1);
  assert.equal(await p.locator('#apps td code').count(),2);
  console.log('PASS',width,lang,'login, register, reset, missing links, verification retry, grants');
  await close();
}
run(async browser=>{
  for(const opts of [[320,'zh-CN'],[390,'en'],[1280,'zh-TW']])await test(browser,...opts);
}).catch(e=>{console.error(e);process.exitCode=1});
