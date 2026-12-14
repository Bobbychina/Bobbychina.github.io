import assert from 'node:assert/strict';
import {createServer,request} from 'node:http';
import {createRequire} from 'node:module';
import {createApp} from '../server/app.js';
import {createSiteIdentity} from '../server/identity.js';

const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_PATH || 'playwright');
const identity=createSiteIdentity({get:async(_,opts)=>{
  const match=/^arena_fixture=(player_a|player_b)$/.exec(opts.headers.cookie);
  return match?Response.json({id:match[1]}):new Response(null,{status:401});
}});
const app=createApp({mode:'cloud',identity});
const upstream=new URL(await app.listen());
const prefix='/games/tank-arena';
let online=true;
const proxy=createServer((req,res)=>{
  if (!req.url.startsWith(prefix+'/')) {res.writeHead(404).end();return;}
  const path=req.url.slice(prefix.length);
  if (!online && path.startsWith('/api/')) {res.writeHead(404).end();return;}
  const target=request({hostname:upstream.hostname,port:upstream.port,path,method:req.method,headers:req.headers},r=>{
    res.writeHead(r.statusCode,r.headers);r.pipe(res);
  });
  target.on('error',()=>res.writeHead(502).end());
  req.pipe(target);
});
await new Promise(resolve=>proxy.listen(0,'127.0.0.1',resolve));
const root='http://127.0.0.1:'+proxy.address().port+prefix+'/';
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true});
const errors=[];
async function open(width, account) {
  const context=await browser.newContext({viewport:{width,height:850}});
  if (account) await context.addCookies([{name:'arena_fixture',value:account,url:root}]);
  const page=await context.newPage();
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(root+'#lab');
  return page;
}
try {
  const guest=await open(390);
  await guest.locator('#league-sign-in').waitFor();
  assert.equal(new URL(await guest.locator('#league-sign-in').getAttribute('href'),root).searchParams.get('next'),prefix+'/#lab');
  assert(await guest.locator('#submit').isDisabled());
  assert(await guest.locator('#challenge').isDisabled());
  await guest.locator('#league-link').click();
  await guest.waitForURL(/#league$/);
  await guest.locator('#table .empty').waitFor();
  assert.match(await guest.locator('#table .empty').innerText(),/还没有参赛脚本/);
  await guest.close();
  const a=await open(1366,'player_a'), b=await open(390,'player_b');
  for (const p of [a,b]) {
    await p.waitForFunction(()=>!document.querySelector('#submit').disabled);
    assert(await p.locator('#league-link').isVisible());
    assert(await p.locator('[data-mode="human"]').isHidden());
    await p.locator('#manual').click();
    await p.getByRole('dialog',{name:'脚本 Docs'}).waitFor();
    await p.keyboard.press('Escape');
  }
  await a.locator('header nav a[href="#play"]').click();
  const before=await a.locator('#map-name').innerText();
  assert.match(before,/随机迷宫/);
  await a.locator('#shuffle').click();
  assert.notEqual(await a.locator('#map-name').innerText(),before);
  const preview=await a.locator('#map-name').innerText();
  await a.locator('#start').click();
  assert.equal(await a.locator('#map-name').innerText(),preview);
  await a.locator('#restart').click();
  assert.equal(await a.locator('#map-name').innerText(),preview);
  await a.locator('#exit').click();
  assert.notEqual(await a.locator('#map-name').innerText(),preview);
  await a.locator('header a[href="#lab"]').click();
  await b.locator('#sample').selectOption('1');
  await a.locator('#challenge').click();
  await a.locator('#create-room').click();
  await a.locator('#room-code').waitFor();
  const code=await a.locator('#room-code').innerText();
  assert.match(code,/^[A-Z2-9]{6}$/);
  await b.locator('#challenge').click();
  await b.locator('#code').fill(code);
  await b.locator('#join').click();
  for (const p of [a,b]) {
    await p.locator('#playing').waitFor();
    await p.locator('#speeds button').last().click();
  }
  for (const p of [a,b]) await p.locator('#veil').waitFor({timeout:30000});
  assert.equal(await a.locator('#map-name').innerText(),await b.locator('#map-name').innerText());
  const score=await Promise.all([a,b].map(p=>p.locator('#headline').innerText()));
  assert.equal(score[0],score[1]);
  assert.equal((await (await fetch(root+'api/leaderboard')).json()).rows.length,0);
  console.log('Two browser sessions: script room, shared result, no ranked entry.');
  await a.locator('header a[href="#lab"]').click();
  await a.locator('#submit').click();
  await a.locator('#confirm-entry').click();
  await a.waitForURL(/#league$/);
  await a.locator('#table tbody tr').waitFor();
  await a.waitForFunction(()=>document.querySelector('#table tbody tr')?.innerText.includes('8 / 8'));
  assert.equal(await a.locator('#table tbody tr td').first().innerText(),'1');
  assert.equal(await a.locator('#history button.match').count(),8);
  await a.locator('#history button.match').first().click();
  await a.waitForURL(/#play$/);
  await a.locator('#seek').waitFor();
  console.log('Ranked entry: real worker generated standings and match replays.');
  online=false;
  const c=await open(390);
  assert(await c.locator('#submit').isDisabled());
  assert(await c.locator('#challenge').isDisabled());
  assert(await c.locator('#league-link').isHidden());
  await c.locator('#trial').click();
  await c.waitForURL(/#play$/);
  await c.locator('#playing').waitFor();
  const first=await c.locator('#map-name').innerText();
  await c.locator('#speeds button').last().click();
  await c.locator('#veil').waitFor({timeout:45000});
  await c.locator('#again').click();
  assert.notEqual(await c.locator('#map-name').innerText(),first);
  await c.locator('#playing').waitFor();
  assert.deepEqual(errors,[]);
  console.log('Service 404: local practice starts; an actual completed rematch generates fresh terrain.');
} finally {
  await browser.close();
  await new Promise(resolve=>{proxy.close(resolve);proxy.closeAllConnections();});
  await app.close();
}
