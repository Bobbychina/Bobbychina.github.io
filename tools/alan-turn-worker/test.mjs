import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createHandler,IssueBudget,STOP_BYTES} from './worker.mjs';
const origin='https://bobbycn.cc';
const fixture=()=>({
  iceServers:[{urls:['stun:stun.cloudflare.com:3478']},
    {urls:['turn:turn.cloudflare.com:3478?transport=udp','turns:turn.cloudflare.com:443?transport=tcp'],username:'synthetic-user',credential:'synthetic-password'}]
});
function req(proof='fake-proof',{originValue=origin, method='POST'}={}){
 return new Request('https://ink-test.workers.dev/turn-credentials',
   {method, headers:{Origin:originValue,'Content-Type':'application/json','CF-Connecting-IP':'192.0.2.1'},
   ...(method==='POST'?{body:JSON.stringify({proof})}:{})});
}
function setup({verify=true,limit=true,quota=200}={}){
 const calls=[];
 const handler=createHandler(async(url,opts)=>{
   calls.push({url,body:JSON.parse(opts.body)});
   if(url.includes('siteverify'))return Response.json({success:verify,hostname:'bobbycn.cc',action:'ink-online-turn'});
   if(url.includes('generate-ice-servers'))return Response.json(fixture(),{status:201});
   throw Error('unexpected endpoint');
 });
 const env={TURN_ENABLED:'yes',TURN_KEY_ID:'test-id',TURN_KEY_API_TOKEN:'test-key',TURNSTILE_SECRET:'test-secret',
  DAILY_ISSUES:'10',EDGE_LIMITER:{limit:async()=>({success:limit})},
  ISSUE_BUDGET:{idFromName:()=>1,get:()=>({fetch:async()=>quota===200?Response.json({...fixture(),ttl:1800}):new Response(null,{status:quota})})}};
 return {handler,env,calls};
}
test('broker rejects wrong origin, disabled provision and invalid verification before credential issuance',async()=>{
 const x=setup({verify:false});
 assert.equal((await x.handler.fetch(req('x',{originValue:'https://example.org'}),x.env)).status,403);
 assert.equal((await x.handler.fetch(req(),{...x.env,TURN_ENABLED:'no'})).status,503);
 assert.equal((await x.handler.fetch(req(),x.env)).status,403);
 assert.equal(x.calls.length,1);
 assert.match(x.calls[0].url,/siteverify/);
});
test('broker grants only after verification and bounded quota, sends no game information',async()=>{
 const limited=setup({quota:429});assert.equal((await limited.handler.fetch(req(),limited.env)).status,429);assert.equal(limited.calls.length,1);
 const good=setup();const r=await good.handler.fetch(req(),good.env);
 assert.equal(r.status,200);assert.equal(r.headers.get('Cache-Control'),'no-store');
 assert.equal((await r.json()).ttl,1800); assert.equal(good.calls.length,1);
});
function meterSetup({bytes=0,limit='10'}={}) {
 let now=Date.parse('2026-12-24T03:00:00Z'), alarm=null, failures=false, revokeFails=false, sequence=0;
 const map=new Map(), calls=[], state={storage:{get:async key=>map.get(key),put:async(key,val)=>map.set(key,val),
   getAlarm:async()=>alarm,setAlarm:async v=>{alarm=v}},blockConcurrencyWhile:fn=>fn()};
 const env={TURN_ENABLED:'yes', TURN_KEY_ID:'test-id',TURN_KEY_API_TOKEN:'test-key',DAILY_ISSUES:limit,
   TURN_USAGE_ONLY:'verified',CF_ACCOUNT_ID:'a'.repeat(32), CF_ANALYTICS_TOKEN:'fake-analytics',
   USAGE_PERIOD_START:'2026-12-01T00:00:00Z',USAGE_PERIOD_END:'2027-01-01T00:00:00Z'};
 const fetcher=async(url,options)=>{
   calls.push(url);
   if (url.includes('graphql')) {
     assert.match(JSON.parse(options.body).query,/egressBytes/);
     return failures?Response.json({errors:[{message:'test'}]}):Response.json({data:{viewer:{accounts:[{callsTurnUsageAdaptiveGroups:[{sum:{egressBytes:bytes}}]}]}}});
   }
   if(url.endsWith('/revoke'))return new Response(null,{status:revokeFails?503:204});
   if(url.endsWith('/generate-ice-servers')) {const f=fixture();f.iceServers[1].username='synthetic-'+(++sequence);return Response.json(f,{status:201});}
   throw Error('unexpected endpoint');
 };
 const budget=new IssueBudget(state,env,fetcher,()=>now);
 const issue=()=>budget.fetch(new Request('https://quota.invalid/issue',{method:'POST'}));
 return {budget,issue,calls,map,env,setBytes:b=>bytes=b,fail:b=>failures=b,failRevoke:b=>revokeFails=b,advance:ms=>now+=ms,getAlarm:()=>alarm};
}
test('global daily budget and active credential registration',async()=>{
 const x=meterSetup({limit:'2'});
 assert.equal((await x.issue()).status,200);assert.equal((await x.issue()).status,200);assert.equal((await x.issue()).status,429);
 assert.equal(x.map.get('active').length,2);
 assert.doesNotMatch(JSON.stringify(x.map.get('active')),/synthetic-password/);
 assert.ok(x.getAlarm());
});
test('950 decimal GB stops new credentials, revokes active handles, and remains latched despite lower sample',async()=>{
 const x=meterSetup({bytes:STOP_BYTES-1});
 assert.equal((await x.issue()).status,200);
 x.setBytes(STOP_BYTES);
 await x.budget.alarm();
 assert.equal(x.map.get('active').length,0);
 assert.equal(x.calls.filter(s=>s.endsWith('/revoke')).length,1);
 x.setBytes(1);
 assert.equal((await x.issue()).status,503);
 assert.equal(x.calls.filter(s=>s.endsWith('/generate-ice-servers')).length,1);
});
test('unverified billing window, analytics failure and revocation failure fail closed',async()=>{
 const x=meterSetup();
 assert.equal((await x.issue()).status,200);
 x.fail(true);x.failRevoke(true);
 await x.budget.alarm();
 assert.equal(x.map.get('active').length,1);
 assert.equal((await x.issue()).status,503);
 x.fail(false);assert.equal((await x.issue()).status,503);
 x.failRevoke(false);await x.budget.alarm();
 assert.equal(x.map.get('active').length,0);
 x.fail(false);x.env.TURN_USAGE_ONLY='unknown';
 assert.equal((await x.issue()).status,503);
});
test('missing period and 4-active global cap, no credentials across billing boundary',async()=>{
 const x=meterSetup();
 for(let i=0;i<4;i++)assert.equal((await x.issue()).status,200);
 assert.equal((await x.issue()).status,429);
 x.advance(31*60000);
 assert.equal((await x.issue()).status,200);
 x.env.USAGE_PERIOD_END=new Date(Date.parse('2026-12-24T03:00:00Z')+31*60000+120_000).toISOString();
 assert.equal((await x.issue()).status,503);
});
function loadBrowser(path) {
 const sandbox={window:{},URL,Date,AbortSignal,performance:{now:()=>0}};
 vm.runInNewContext(fs.readFileSync(new URL(path,import.meta.url),'utf8'),sandbox);
 return sandbox.window;
}
test('provider blocks arbitrary relay destinations or owner-server broker, accepts only short-lived Cloudflare endpoints',async()=>{
 const {InkOnlineTurnProvider:P}=loadBrowser('../../games/alan/online/turn-provider.js');
 const disabled=new P(); assert.equal(disabled.configured,false);
 const owner=new P({endpoint:'https://bobbycn.cc/turn-credentials',siteKey:'test'});assert.equal(owner.configured,false);
 const body=fixture();body.iceServers[1].urls.push('turn:example.org:3478?transport=udp');
 const p=new P({endpoint:'https://ink-test.workers.dev/turn-credentials',siteKey:'test',clock:()=>0,
   request:async(url,options)=>{assert.ok(url.endsWith('.workers.dev/turn-credentials'));assert.equal(options.credentials,'omit');return Response.json({...body,ttl:1800});}});
 assert.equal(p.configured,true);const sanitized=await p.authorize('fake-proof');
 assert.doesNotMatch(JSON.stringify(sanitized),/example\.org/);assert.ok(p.current());
 p.clear();assert.equal(p.current(),null);
});
test('actual DataChannel probe/ack timing reports p95, loss and strict under-100ms target',()=>{
 const {InkOnlineLatency:L}=loadBrowser('../../games/alan/online/latency.js');let now=0,last;
 const l=new L(()=>now),wire=x=>{last=x;return true;};
 for(let i=0;i<5;i++){l.send(wire);now+=80;l.receive({type:'latency-ack',seq:last.seq},wire);now+=3000;}
 assert.equal(l.result().pass,true);assert.equal(l.result().p95,80);
 l.send(wire);now+=100;l.receive({type:'latency-ack',seq:last.seq},wire);assert.equal(l.result().pass,false);
 l.send(wire);now+=6000;l.send(wire);assert.equal(l.result().lost,1);
 let acknowledgements=0;const sendAck=()=>{acknowledgements++;};
 for(let i=1;i<20;i++)l.receive({type:'latency-probe',seq:i},sendAck);
 assert.equal(acknowledgements,1);
});

test('failed wire sends count as loss and path invalidation preserves probe sequence',()=>{
 const {InkOnlineLatency:L}=loadBrowser('../../games/alan/online/latency.js');let now=0,seq;
 const l=new L(()=>now);
 const wire=p=>{seq=p.seq;return true;};
 for(let i=0;i<5;i++){l.send(wire);now+=40;l.receive({type:'latency-ack',seq},wire);now+=3000;}
 assert.equal(l.result().pass,true);
 l.send(()=>false);assert.equal(l.result().lost,1);assert.equal(l.result().pass,false);
 l.resetSamples();assert.equal(l.result().n,0);
 l.send(wire);assert.equal(seq,7);
});
