import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { EventEmitter } from 'node:events';
import protocol from '../games/alan/online/protocol.js';
import { webcrypto } from 'node:crypto';

const latencySource=fs.readFileSync(new URL('../games/alan/online/latency.js', import.meta.url),'utf8');
const diagnosticsSource = fs.readFileSync(new URL('../games/alan/online/diagnostics.js', import.meta.url), 'utf8');
const source = fs.readFileSync(new URL('../games/alan/online/transport.js', import.meta.url), 'utf8');
function setup({ realTimers = false } = {}) {
  const delays = [];
  const sandbox = { window: { InkOnlineProtocol: protocol, crypto: webcrypto, InkOnlineLocal: { close() {} } }, EventTarget, CustomEvent, clearTimeout() {},
    setTimeout(callback, ms) { delays.push(ms); queueMicrotask(callback); } };
  if (realTimers) Object.assign(sandbox, { setTimeout, clearTimeout });
  vm.runInNewContext(diagnosticsSource, sandbox);
  vm.runInNewContext(latencySource, sandbox);
  vm.runInNewContext(source, sandbox);
  const transport = new sandbox.window.InkOnlineTransport();
  transport.closed = false;
  return { transport, delays };
}
const missing = () => Object.assign(new Error('not found'), { type: 'peer-unavailable' });

test('automatically retries a transient lookup miss, then joins', async () => {
  const { transport, delays } = setup();
  let attempts = 0;
  transport.connectGuest = async () => { if (++attempts === 1) throw missing(); };
  await transport.joinWithLookupRetry(transport.epoch);
  assert.equal(attempts, 2);
  assert.deepEqual(delays, [850]);
});
test('a permanently missing room stops after three lookups', async () => {
  const { transport, delays } = setup();
  let attempts = 0;
  transport.connectGuest = async () => { attempts++; throw missing(); };
  await assert.rejects(transport.joinWithLookupRetry(transport.epoch), {type: 'peer-unavailable'});
  assert.equal(attempts, 3);
  assert.deepEqual(delays, [850, 1700]);
});
test('a transport failure is not retried as a room lookup', async () => {
  const { transport, delays } = setup();
  transport.connectGuest = async () => { throw new Error('ICE timeout'); };
  await assert.rejects(transport.joinWithLookupRetry(transport.epoch), /ICE timeout/);
  assert.deepEqual(delays, []);
});
test('cancelling while a retry is queued prevents another lookup', async () => {
  const { transport, delays } = setup();
  let attempts = 0;
  transport.connectGuest = async () => { attempts++; throw missing(); };
  transport.addEventListener('status', () => transport.close(), { once: true });
  await assert.rejects(transport.joinWithLookupRetry(transport.epoch), /连接已取消/);
  assert.equal(attempts, 1);
});

test('diagnostics track all retry stages without storing room IDs or arbitrary errors', async () => {
  const { transport } = setup();
  const d = transport.diagnostics;
  d.begin('guest', { host: 'private.example', config: { iceServers: [{ urls: 'turn:private.example', username:'secret-user', credential:'secret-pass' }] } });
  let tries = 0;
  transport.connectGuest = async () => { if (++tries < 3) throw missing(); };
  await transport.joinWithLookupRetry(transport.epoch);
  d.error('signal-error', { type:'peer-unavailable', message:'192.0.2.1 room ABCDEFGHJK secret-pass' });
  d.record('ice-candidate', '192.0.2.1');
  d.record('unexpected-private-data', 'secret-pass');
  const serialized = d.export();
  const report = JSON.parse(serialized);
  assert.equal(report.build, '4.0.0');
  assert.equal(report.attempts[0].signal, 'custom');
  assert.equal(report.attempts[0].turnConfigured, true);
  assert.equal(report.attempts[0].events.filter(e => e.event === 'lookup-retry').length, 2);
  assert.equal(report.attempts[0].events.find(e => e.event === 'signal-error').value, 'peer-unavailable');
  assert.doesNotMatch(serialized, /private\.example|secret-user|secret-pass|192\.0\.2\.1|ABCDEFGHJK|unexpected-private-data/);
});
test('diagnostics are bounded and survive closure for player export', () => {
  const { transport } = setup(); const d = transport.diagnostics;
  for (let i=0;i<5;i++) {
    d.begin('host', {host:'0.peerjs.com',port:443,secure:true,path:'/'});
    for (let j=0;j<70;j++) d.record('ice-state', 'checking');
    d.record('channel-timeout');
  }
  transport.close();
  const report = JSON.parse(d.export());
  assert.equal(report.attempts.length, 3);
  assert.equal(report.attempts[2].events.length, 60);
  assert.equal(report.attempts[2].dropped, 12);
  assert.equal(report.attempts[2].events.at(-1).event, 'channel-timeout');
});
test('ICE and peer-state observation keeps category only and ignores obsolete connections', () => {
  const { transport } = setup(); const d = transport.diagnostics;
  d.begin('guest');
  const pc = new EventTarget();
  pc.connectionState = 'new'; pc.iceConnectionState = 'new'; pc.iceGatheringState = 'new';
  const connection = {peerConnection:pc};
  transport.remote = connection;
  transport.observeChannel(connection, transport.epoch);
  pc.iceConnectionState = 'checking';
  pc.dispatchEvent(new Event('iceconnectionstatechange'));
  const candidate = Object.assign(new Event('icecandidate'), {candidate:{type:'srflx', address:'192.0.2.1', candidate:'sensitive'}});
  pc.dispatchEvent(candidate); pc.dispatchEvent(candidate);
  const error = Object.assign(new Event('icecandidateerror'), {errorCode:701, url:'turn:secret.example', errorText:'private'});
  pc.dispatchEvent(error); pc.dispatchEvent(error);
  transport.remote = null;
  pc.connectionState = 'failed'; pc.dispatchEvent(new Event('connectionstatechange'));
  const raw = d.export(), rows = JSON.parse(raw).attempts[0].events;
  assert.equal(rows.filter(e=>e.event==='ice-candidate').length,1);
  assert.equal(rows.filter(e=>e.event==='ice-candidate-error').length,1);
  assert.ok(rows.some(e=>e.event==='ice-state'&&e.value==='checking'));
  assert.ok(!rows.some(e=>e.value==='failed'));
  assert.doesNotMatch(raw,/192\.0\.2\.1|sensitive|secret\.example|private/);
});

test('consent is explicit, persistent and recoverable without identity', () => {
  const {transport}=setup(), D=transport.diagnostics.constructor;
  const storage=new Map(), fake={getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)};
  assert.equal(D.readConsent(fake),false);
  D.writeConsent(fake,true); assert.equal(D.readConsent(fake),true);
  D.writeConsent(fake,false); assert.equal(D.readConsent(fake),false);
  assert.equal(D.readConsent({getItem(){throw Error('blocked')}}),false);
});
test('later failures still upload after four earlier snapshots, with page-wide rate limit', async () => {
  const {transport}=setup(); let now=0, enabled=false;
  const payloads=[], jobs=new Map(); let next=0;
  const d=new transport.diagnostics.constructor({
    enabled:()=>enabled,clock:()=>now,schedule:(fn,delay)=>{jobs.set(++next,{fn,at:now+delay});return next;},
    cancel:id=>jobs.delete(id),send:async body=>{payloads.push(JSON.parse(body));return true;}
  });
  async function advance(ms){
    const end=now+ms;
    while(true){const due=[...jobs].filter(([,x])=>x.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];if(!due)break;
      jobs.delete(due[0]);now=due[1].at;due[1].fn();await Promise.resolve();await Promise.resolve();await Promise.resolve();}
    now=end;
  }
  d.begin('guest',{host:'secret.example',config:{iceServers:[{urls:'turn:secret.example',credential:'private'}]}});
  d.record('attempt-failed','error'); await advance(1000); assert.equal(payloads.length,0);
  enabled=true;d.consentChanged();
  for(let i=0;i<5;i++){d.record('signal-open');await advance(6000);}
  assert.equal(payloads.length,5);
  d.record('attempt-failed','error');assert.equal(d.uploadState,'queued');
  await advance(6000); assert.equal(payloads.length,6);
  assert.equal(payloads.at(-1).attempt.events.at(-1).event,'attempt-failed');
  assert.equal(d.uploadState,'sent'); assert.equal(payloads.at(-1).revision,6);
  assert.doesNotMatch(JSON.stringify(payloads),/secret\.example|private/);
  d.record('signal-open');enabled=false;d.consentChanged();await advance(10000);
  assert.equal(payloads.length,6); assert.equal(d.uploadState,'disabled');
});
test('late response cannot mark a newer pending snapshot as sent',async()=>{
  const {transport}=setup();
  let now=0, next=0; const jobs=new Map(), resolve=[];
  const d=new transport.diagnostics.constructor({enabled:()=>true,clock:()=>now,
    schedule:(fn,delay)=>{jobs.set(++next,{fn,at:now+delay});return next;},cancel:id=>jobs.delete(id),
    send:()=>new Promise(r=>resolve.push(r))});
  function runNext(){const [id,{fn,at}]=jobs.entries().next().value;jobs.delete(id);now=at;fn();}
  d.begin('host');runNext();await Promise.resolve();
  d.record('signal-open');runNext();await Promise.resolve();
  assert.equal(d.uploadState,'sending');resolve[0](true);await Promise.resolve();await Promise.resolve();
  assert.notEqual(d.uploadState,'sent');resolve[1](true);
  for(let i=0;i<4;i++)await Promise.resolve();assert.equal(d.uploadState,'sent');
});

test('a rejected guest sees one failure even if the host speaks v2',async()=>{
  for (const version of [2,3,protocol.VERSION]) {
    const connection=Object.assign(new EventEmitter(),{close(){}});
    const peer=Object.assign(new EventEmitter(),{connect:()=>connection,destroy(){}});
    const { transport: t } = setup({ realTimers: true });
    const reasons=[];
    t.openPeer=async()=>peer;
    t.getSession=()=>'0'.repeat(32);
    t.addEventListener('failure',e=>reasons.push(e.detail));
    const request=t.start('guest',{}, {},'ABCD234567');
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(connection.listenerCount('data'),1);
    connection.emit('data',{v:version,type:'rejected',text:'房间已满'});
    const reason=version!==protocol.VERSION?/双方的论剑版本不同/:/房间已满/;
    await assert.rejects(request,reason);
    assert.equal(reasons.length,1);
    assert.match(reasons[0],reason);
    assert.equal(t.closed,true);
    assert.equal(t.timers.size,0);
    const events=JSON.parse(t.diagnostics.export()).attempts[0].events;
    assert.equal(events.filter(row=>row.event==='welcome-rejected').length,1);
    assert.equal(t.diagnostics.uploadState,'disabled');
  }
});

test('the v4 host sends a readable rejection to v2 without opening a seat',async()=>{
  const {transport}=setup();
  const packets=[];
  const connection=Object.assign(new EventEmitter(),{
    open:true,metadata:{v:2,session:'0'.repeat(32)},send(value){packets.push(value);},close(){}
  });
  transport.diagnostics.begin('host');
  const before=transport.remote;
  await transport.acceptGuest(connection,transport.epoch);
  assert.equal(packets.length,1);
  assert.equal(packets[0].v,2);
  assert.equal(packets[0].type,'rejected');
  assert.match(packets[0].text,/版本不一致/);
  assert.equal(transport.remote,before);
  const events=JSON.parse(transport.diagnostics.export()).attempts[0].events;
  assert.ok(events.some(row=>row.event==='incoming-rejected' && row.value==='version'));
});

test('rejecting a reconnect clears the prior session without another retry', async () => {
  const { transport } = setup({ realTimers: true });
  const connection = Object.assign(new EventEmitter(), { close() { this.emit('close'); } });
  transport.peer = Object.assign(new EventEmitter(), { connect: () => connection, destroy() {} });
  transport.code = 'ABCD234567';
  transport.everConnected = true;
  transport.reconnectUntil = Date.now() + 10000;
  transport.diagnostics.begin('guest');
  const events = [];
  for (const type of ['lost', 'failure']) transport.addEventListener(type, () => events.push(type));
  const pending = transport.connectGuest(transport.epoch, true);
  connection.emit('data', { v: protocol.VERSION, type: 'rejected', text: '座位已释放' });
  await assert.rejects(pending, /座位已释放/);
  assert.deepEqual(events, ['failure']);
  assert.equal(transport.everConnected, false);
  assert.equal(transport.remote, null);
  assert.equal(transport.reconnectUntil, 0);
  assert.equal(transport.timers.size, 0);
});


test('a slow link drops only superseded live frames, never result, pause or controls',()=>{
  const {transport:t}=setup();
  const sent=[];
  const connection={open:true,dataChannel:{bufferedAmount:100000},send(x){sent.push(x.packet);}};
  const wire=(packet,live=true)=>t.wire(connection,{type:'packet',packet},live);
  assert.equal(wire({type:'snapshot',seq:1}),false);
  assert.equal(wire({type:'snapshot',seq:2,over:true}),true);
  assert.equal(wire({type:'room',state:'paused'},false),true);
  assert.equal(wire({type:'snapshot',seq:3},false),true);
  connection.dataChannel.bufferedAmount=0;
  assert.equal(wire({type:'snapshot',seq:4}),true);
  assert.deepEqual(sent.map(x=>x.seq||x.state),[2,'paused',3,4]);
});

test('a failed reconnect handshake has exactly one retry owner and preserves the original deadline',async()=>{
  const {transport:t}=setup({realTimers:true});
  const peer=t.peer=Object.assign(new EventEmitter(),{
    connect:()=>Object.assign(new EventEmitter(),{close(){this.emit('close');}}),destroy(){}
  });
  t.everConnected=true;
  const deadline=t.reconnectUntil=Date.now()+18000;
  const events=[];
  for(const type of ['lost','failure','restored'])t.addEventListener(type,()=>events.push(type));
  try {
    t.scheduleReconnect=()=>events.push('retry');
    const attempt=t.connectGuest(t.epoch,true);
    t.remote.emit('close');
    await assert.rejects(attempt,/通道关闭/);
    const busy=t.connectGuest(t.epoch,true);
    t.remote.emit('data',{type:'rejected',v:protocol.VERSION,text:'座位正在恢复',retryable:true});
    await assert.rejects(busy,/座位正在恢复/);
    assert.deepEqual(events,[]);
    assert.equal(t.remote,null);
    assert.equal(t.reconnectUntil,deadline);
    assert.equal(peer.listenerCount('error'),0);
    const ready=t.connectGuest(t.epoch,true);
    const active=t.remote;
    active.emit('data',{type:'welcome',v:protocol.VERSION});
    await ready;
    assert.equal(t.reconnectUntil,0);
    active.emit('close');active.emit('close');
    assert.deepEqual(events,['restored','lost','retry']);
    assert.equal(peer.listenerCount('error'),0);
    assert.equal(t.timers.size,0);
  }finally{t.close();}
});


test('refresh retries a settling former channel for the same seat, with a fixed cap',async()=>{
  for (const tries of [2,100]) {
    const {transport,delays}=setup();
    let seen=0;
    transport.connectGuest=async()=>{
      if (++seen<=tries) throw Object.assign(new Error('reserved'),{type:'seat-wait'});
    };
    const join=transport.joinWithLookupRetry(transport.epoch);
    if (tries===2) {await join;assert.deepEqual(delays,[600,1200]);}
    else {await assert.rejects(join,/reserved/);assert.equal(seen,7);}
  }
});
