import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createHandler,IssueBudget} from './worker.mjs';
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
function setup({verify=true,limit=true,quota=204}={}){
 const calls=[];
 const handler=createHandler(async(url,opts)=>{
   calls.push({url,body:JSON.parse(opts.body)});
   if(url.includes('siteverify'))return Response.json({success:verify,hostname:'bobbycn.cc',action:'ink-online-turn'});
   if(url.includes('generate-ice-servers'))return Response.json(fixture(),{status:201});
   throw Error('unexpected endpoint');
 });
 const env={TURN_ENABLED:'yes',TURN_KEY_ID:'test-id',TURN_KEY_API_TOKEN:'test-key',TURNSTILE_SECRET:'test-secret',
  DAILY_ISSUES:'10',EDGE_LIMITER:{limit:async()=>({success:limit})},
  ISSUE_BUDGET:{idFromName:()=>1,get:()=>({fetch:async()=>new Response(null,{status:quota})})}};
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
 assert.equal((await r.json()).ttl,1800); assert.deepEqual(good.calls[1].body,{ttl:1800});
 assert.ok(!JSON.stringify(good.calls[1].body).includes('fake-proof'));
});
test('global budget refuses further issuance for the same UTC day',async()=>{
 let counter;
 const storage={transaction:async fn=>fn({get:async()=>counter,put:async(_,v)=>{counter=v}})};
 const budget=new IssueBudget({storage});
 const ticket=()=>budget.fetch(new Request('https://quota.invalid/issue',{method:'POST',body:'2'}));
 assert.equal((await ticket()).status,204);assert.equal((await ticket()).status,204);assert.equal((await ticket()).status,429);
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
