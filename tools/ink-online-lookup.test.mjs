import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../games/alan/online/transport.js', import.meta.url), 'utf8');
function setup() {
  const delays = [];
  const sandbox = { window: { InkOnlineLocal: { close() {} } }, EventTarget, CustomEvent, clearTimeout() {},
    setTimeout(callback, ms) { delays.push(ms); queueMicrotask(callback); } };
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

test('a rejected guest sees one failure even if the host speaks v2',async()=>{
  const { EventEmitter }=await import('node:events');
  const { default: protocol }=await import('../games/alan/online/protocol.js');
  for (const version of [2,protocol.VERSION]) {
    const connection=Object.assign(new EventEmitter(),{close(){}});
    const peer=Object.assign(new EventEmitter(),{connect:()=>connection,destroy(){}});
    const sandbox={window:{InkOnlineProtocol:protocol,InkOnlineLocal:{close(){}}},EventTarget,CustomEvent,setTimeout,clearTimeout};
    vm.runInNewContext(source,sandbox);
    const t=new sandbox.window.InkOnlineTransport(),reasons=[];
    t.openPeer=async()=>peer;
    t.getSession=()=>'0'.repeat(32);
    t.addEventListener('failure',e=>reasons.push(e.detail));
    const request=t.start('guest',{}, {},'ABCD234567');
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(connection.listenerCount('data'),1);
    connection.emit('data',{v:version,type:'rejected',text:'房间已满'});
    const reason=version===2?/双方的论剑版本不同/:/房间已满/;
    await assert.rejects(request,reason);
    assert.equal(reasons.length,1);
    assert.match(reasons[0],reason);
    assert.equal(t.closed,true);
    assert.equal(t.timers.size,0);
  }
});
