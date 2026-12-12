import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate as tick } from 'node:timers/promises';
import { fixture, game, slot, past, future, reply, remote } from './account-fixture.mjs';

test('409 never counts as a successful push or retries unconditionally',async()=>{
  const f=fixture(); f.seed();
  f.state.respond = r=>r.method==='GET'?remote():reply({message:'conflict'},409);
  const result=await f.a.pushAll(game);
  assert.equal(result.ok,false);
  assert.deepEqual([...(result.pushed||[])],[]);
  assert.equal(result.status,409);
  assert.deepEqual(f.requests.map(r=>r.method),['GET','PUT']);
  assert.equal(f.requests[1].body.expectUpdatedAt,past);
  assert.equal(f.requests[1].body.enc,true);
  assert.equal(f.a.saveGet(game,slot).level,8);
});
test('local-only writes and pulls have no implicit uploads',async()=>{
  const f=fixture();
  f.a.savePut(game,slot,{level:9},{noServer:true});
  f.state.respond = r=>r.pathname==='/api/saves'?remote(future):reply({data:{level:77},updatedAt:future});
  const result=await f.a.pullAll(game);
  await tick();
  assert.equal(result.ok,true);
  assert.equal(f.a.saveGet(game,slot).level,77);
  assert.equal(f.siteWrites.length,0);
  assert.equal(f.requests.filter(r=>r.method!=='GET').length,0);
  assert.equal(f.a.saveInfo(game,slot).updatedAt,future);
});
test('an account change during download cannot populate the new local account',async()=>{
  const f=fixture(); f.seed();
  f.state.respond = r=>{
    if(r.pathname==='/api/saves')return remote(future);
    f.login('b');return reply({data:{level:77},updatedAt:future});
  };
  const result=await f.a.pullAll(game);
  assert.equal(result.ok,false);
  assert.equal(f.a.saveGet(game,slot),null);
  f.login('a');assert.equal(f.a.saveGet(game,slot).level,8);
});
test('an intervening local save wins over an in-flight pull',async()=>{
  const f=fixture(); f.seed();
  f.state.respond = r=>{
    if(r.pathname==='/api/saves')return remote(future);
    f.a.savePut(game,slot,{level:99},{noServer:true});
    return reply({data:{level:77},updatedAt:future});
  };
  assert.equal((await f.a.pullAll(game)).ok,false);
  assert.equal(f.a.saveGet(game,slot).level,99);
});
test('malformed, ambiguous and duplicate remote slots never start a write',async()=>{
  for (const listing of [{}, {game:'other',slots:[]},{slots:[{}]}, {slots:[{slot,updatedAt:'?'}]},
    {slots:[{slot,updatedAt:past},{slot,updatedAt:past}]}]) {
    const f=fixture(); f.seed(); f.state.respond=()=>reply(listing);
    assert.equal((await f.a.syncNow(game)).ok,false);
    assert.equal(f.requests.length,1);
  }
});
test('failed downloads and upload quota errors cannot report success',async()=>{
  for(const action of ['pullAll','pushAll','syncNow']){
    const f=fixture();f.seed();
    f.state.respond = r=>r.pathname==='/api/saves'?remote():reply({message:'quota'},429);
    const result=await f.a[action](game);
    assert.equal(result.ok,false);
    assert.equal((result.pulled||[]).length+(result.pushed||[]).length,0);
    assert.equal(f.a.saveGet(game,slot).level,8);
  }
});
test('site SDK cannot read into or write from a different linked account',async()=>{
  const f=fixture();f.seed();f.state.owner='different';
  assert.equal((await f.a.serverSavePut(game,slot,{level:9})).ok,false);
  assert.equal(f.siteWrites.length,0);
  assert.equal((await f.a.serverSaveGet(game,slot)).ok,false);
  assert.equal(f.a.saveGet(game,slot).level,8);
});
test('a site read cannot roll back newer local progress or follow a switched account',async()=>{
  const f=fixture();f.seed();
  const row=await f.a.serverSaveGet(game,slot);
  assert.equal(row.data.level,1);
  assert.equal(f.a.saveGet(game,slot).level,8);
  f.ctx.SiteSaves.get=async()=>{f.login('b');return {data:{level:77},updatedAt:future};};
  assert.equal((await f.a.serverSaveGet(game,slot)).ok,false);
  assert.equal(f.a.saveGet(game,slot),null);
});

test('a confirmed server save stays encrypted, later quota failure preserves partial progress',async()=>{
  const f=fixture();
  for(const name of ['first','second'])f.a.savePut(game,name,{level:11},{noServer:true});
  const writes=[];
  f.state.respond=r=>{
    if(r.method==='GET')return reply({game,slots:[]});
    writes.push(r.body);
    return writes.length===1 ? reply({ok:true,slot:r.body.slot}) : reply({message:'quota'},429);
  };
  const result=await f.a.pushAll(game);
  assert.equal(result.ok,false);
  assert.equal(result.status,429);
  assert.equal(writes[0].expectUpdatedAt,'missing');
  assert.equal(writes[0].data.e,1);
  assert.deepEqual([...result.pushed],[writes[0].slot]);
});

test('Gist pull uses the complete filename and read-only discovery never creates a Gist',async()=>{
  const f=fixture('github');
  const name=game+'__main.json';
  const files={'manifest.json':{content:JSON.stringify({games:{[name]:future}})},[name]:{content:'{"level":77}'}};
  f.state.respond=()=>reply({files});
  const pull=await f.a.pullAll(game);
  assert.equal(pull.ok,true);
  assert.equal(f.a.saveGet(game,slot).level,77);
  assert.deepEqual(f.requests.map(r=>r.method),['GET','GET']);
  delete f.users.a.providers.github.gistId;
  f.put('dsh.accounts.v1',{users:f.users});
  f.state.respond=()=>reply([]);
  assert.equal((await f.a.cloudSummary(game)).remote.length,0);
  assert.equal(f.requests.some(r=>r.method!=='GET'),false);
});
test('a failed Gist read or malformed manifest cannot create or replace remote data',async()=>{
  for(const response of [()=>reply({},503),()=>reply({files:{'manifest.json':{content:'broken'}}})]){
    const f=fixture('github');f.seed();f.state.respond=response;
    assert.equal((await f.a.pushAll(game)).ok,false);
    assert.deepEqual(f.requests.map(r=>r.method),['GET']);
  }
});
test('incomplete OneDrive lists and rejected writes are surfaced',async()=>{
  for(const listing of [{},{value:[],'@odata.nextLink':'disabled'},{value:[]}]) {
    const f=fixture('microsoft'); f.seed();
    f.state.respond=r=>r.method==='GET'?reply(listing):reply({},403);
    const result=await f.a.pushAll(game);
    assert.equal(result.ok,false);
    assert.equal(result.pushed.length,0);
    assert.equal(f.requests.length,listing.value && !listing['@odata.nextLink']?2:1);
  }
});
test('a failed local slot index update keeps the last valid record',async()=>{
  const f=fixture(); f.seed();
  const set=f.store.setItem;
  f.store.setItem=(k,v)=>{if(k.startsWith('dsh.saves.'))throw Error('quota');set(k,v);};
  assert.equal(f.a.savePut(game,slot,{level:77}).ok,false);
  assert.equal(f.a.saveGet(game,slot).level,8);
  assert.equal(f.siteWrites.length,0);
});
test('a linked site mirror uses the observed version and skips a newer remote save',async()=>{
  const f=fixture();f.seed();
  const at=f.a.saveInfo(game,slot).updatedAt;
  let time=past;
  f.ctx.SiteSaves.snapshot=async()=>({slots:[{slot,updatedAt:time}]});
  const mirror=()=>f.a.serverSavePut(game,slot,{level:8},null,false,at);
  assert.equal((await mirror()).ok,true);
  assert.equal(f.siteWrites[0][5].slots[0].updatedAt,past);
  time=future;
  assert.equal((await mirror()).ok,false);
  assert.equal(f.siteWrites.length,1);
});
test('a switched grant during availability checking blocks the pending site upload',async()=>{
  const f=fixture();
  f.ctx.SiteSaves.available=async()=>{f.state.owner='other';return true;};
  assert.equal((await f.a.serverSavePut(game,slot,{level:9})).ok,false);
  assert.equal(f.siteWrites.length,0);
});
