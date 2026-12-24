import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';

const diagnosticsSource = fs.readFileSync(new URL('../games/alan/online/diagnostics.js', import.meta.url), 'utf8');
const source = fs.readFileSync(new URL('../games/alan/online/transport.js', import.meta.url), 'utf8');
function setup() {
  const delays = [];
  const sandbox = { window: { crypto: webcrypto, InkOnlineLocal: { close() {} } }, EventTarget, CustomEvent, clearTimeout() {},
    setTimeout(callback, ms) { delays.push(ms); queueMicrotask(callback); } };
  vm.runInNewContext(diagnosticsSource, sandbox);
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
  assert.equal(report.build, '2.1.2');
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

test('automatic upload is bounded, consent-gated, asynchronous and sanitized', async () => {
  const {transport} = setup();
  let enabled = false;
  const payloads = [];
  const d = new transport.diagnostics.constructor({enabled:()=>enabled,send:async body=>{payloads.push(JSON.parse(body)); return true;}});
  d.begin('guest',{host:'secret.example',config:{iceServers:[{urls:'turn:secret.example',credential:'private'}]}});
  d.record('attempt-failed','error');
  await Promise.resolve();
  assert.equal(payloads.length,0);
  enabled = true;
  for (let i=0;i<6;i++) d.flush(d.current);
  await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
  assert.equal(payloads.length,4);
  assert.deepEqual(payloads.map(x=>x.revision),[1,2,3,4]);
  assert.equal(new Set(payloads.map(x=>x.attempt.attemptId)).size,1);
  assert.doesNotMatch(JSON.stringify(payloads),/secret\.example|private/);
  enabled=false;
  d.begin('host'); d.flush(d.current);
  assert.equal(payloads.length,4);
});
