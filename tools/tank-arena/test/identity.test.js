import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createSiteIdentity} from '../server/identity.js';
import {createApp} from '../server/app.js';
import {SAMPLES} from '../../../games/tank-arena/core/samples.js';

test('身份查询只走固定第一方 HTTPS；只信任成功返回的账号 ID',async()=>{
  const calls=[];
  const identity=createSiteIdentity({get:async(url,opts)=>{
    calls.push({url,opts});
    return Response.json({sub:'test-account',email:'fixture@example.invalid'});
  }});
  assert.equal(await identity({headers:{}}),null);
  assert.equal(calls.length,0);
  assert.equal(await identity({headers:{cookie:'fixture=valid',authorization:'unused'}}),'test-account');
  const [{url,opts}]=calls;
  assert.equal(url,'https://bobbycn.cc/api/auth/identity/me');
  assert.deepEqual(opts.headers,{accept:'application/json',cookie:'fixture=valid'});
  assert.equal(opts.redirect,'error');
});
test('无有效会话、服务异常和不完整响应分开处理',async()=>{
  const req={headers:{cookie:'fixture=expired'}};
  for(const status of [401,403]) {
    const identity=createSiteIdentity({get:async()=>new Response(null,{status})});
    assert.equal(await identity(req),null);
  }
  for(const response of [new Response(null,{status:502}),new Response('<p>offline</p>'),Response.json({email:'x@example.invalid'})]) {
    const identity=createSiteIdentity({get:async()=>response});
    await assert.rejects(identity(req),{status:503});
  }
});
test('公开看榜；只有验证过的会话能报名、建房、加入；房内继续使用席位凭证',async t=>{
  let checks=0;
  const identity=createSiteIdentity({get:async(_,opts)=>{
    checks++;
    if (opts.headers.cookie==='fixture=owner') return Response.json({id:'owner-fixture'});
    if (opts.headers.cookie==='fixture=friend') return Response.json({id:'friend-fixture'});
    if (opts.headers.cookie==='fixture=outage') return new Response(null,{status:503});
    return new Response(null,{status:401});
  }});
  const app=createApp({mode:'cloud',identity});
  const root=await app.listen();
  t.after(()=>app.close());
  const get=(path,headers={})=>fetch(root+'/api/'+path,{headers});
  const send=(path,data,headers={})=>fetch(root+'/api/'+path,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(data)});
  const owner={Cookie:'fixture=owner'};
  const friend={Cookie:'fixture=friend'};
  const entry={...SAMPLES[0],kind:'script'};
  assert.equal((await get('leaderboard')).status,200);
  assert.equal((await get('matches')).status,200);
  assert.equal(checks,0);
  assert.deepEqual(await (await get('session')).json(),{signedIn:false});
  assert.equal((await send('scripts',entry)).status,401);
  assert.equal((await send('rooms',entry)).status,401);
  assert.equal((await send('scripts',entry,{Cookie:'fixture=expired'})).status,401);
  assert.equal((await send('scripts',entry,{Cookie:'fixture=outage'})).status,503);
  assert.deepEqual(await (await get('session',owner)).json(),{signedIn:true});
  assert.equal((await send('scripts',entry,owner)).status,200);
  const r=await send('rooms',entry,owner);
  assert.equal(r.status,200);
  const {code,token}=await r.json();
  assert.equal((await send('rooms/'+code+'/join',{...SAMPLES[1],kind:'script'})).status,401);
  assert.equal((await send('rooms/'+code+'/sync',{}, {'X-Player-Token':token})).status,200);
  assert.equal((await send('rooms/'+code+'/join',{...SAMPLES[1],kind:'script'},friend)).status,200);
  assert.equal((await send('rooms',{kind:'human'},owner)).status,403);
});
