import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate as tick } from 'node:timers/promises';
import { fixture, game, slot, past, reply } from './account-fixture.mjs';

// Destructive operations must stay bound to the user who saw the confirmation.
function accountFixture() {
  const f = fixture();
  f.users.a.server = true;
  f.users.a.games[game] = true;
  f.users.b.games[game] = true;
  f.put('dsh.accounts.v1', { users: f.users });
  f.seed(8);
  f.put('dsh.saves.v1.b.' + game, { main: { updatedAt: past } });
  f.put('dsh.save.v1.b.' + game + '.main', { data: { level: 22 }, updatedAt: past });
  f.state.respond = () => reply({ ok: true });
  return f;
}

test('a rejected, offline or malformed deletion response keeps the profile, session, key and saves', async () => {
  for (const respond of [
    () => reply({error:'unavailable'}, 503), () => { throw Error('offline'); },
    () => reply({}), () => reply({ok:false}), () => reply(null),
  ]) {
    const f = accountFixture();
    f.state.respond = respond;
    const r = await f.a.deleteAccount('a');
    assert.equal(r.ok, false);
    assert.ok(r.err);
    assert.equal(f.a.current().uid, 'a');
    assert.equal(f.a.saveGet(game, slot).level, 8);
    assert.equal(f.a.cryptoInfo().locked, false);
    assert.equal(f.a.sessionToken(), 'fixture-a');
  }
});
test('wrong name, different owner, stale cloud scope and a changed login during discovery stop before POST', async () => {
  const f = accountFixture();
  assert.equal((await f.a.deleteAccount('wrong')).ok, false);
  assert.equal((await f.a.deleteAccount('a', {uid:'b',server:true})).ok, false);
  assert.equal((await f.a.deleteAccount('a', {uid:'a',server:false})).ok, false);
  f.state.health = () => { f.login('b'); return reply({ok:true}); };
  assert.equal((await f.a.deleteAccount('a')).ok, false);
  assert.equal(f.requests.length, 0);
  assert.equal(f.a.current().uid, 'b');
  assert.equal(f.a.saveGet(game,slot).level, 22);
});
test('a late account deletion cannot clear a second user or a renewed session for the same user', async () => {
  for (const uid of ['b', 'a']) {
    const f = accountFixture();
    f.state.respond = () => {
      f.put('dsh.session.v1', {uid,token:'new'});
      f.put('dsh.eckey.v1', {name:uid,k:'new'});
      return reply({ok:true});
    };
    const r = await f.a.deleteAccount('a');
    assert.equal(r.ok, false);
    assert.equal(f.a.current().uid, uid);
    assert.equal(f.a.sessionToken(), 'new');
    assert.equal(f.a.cryptoInfo().name, uid);
    assert.equal(f.a.saveGet(game, slot).level, uid==='b' ? 22 : 8);
    f.login('a');
    assert.equal(f.a.saveGet(game,slot).level,8);
  }
});
test('intervening local progress and failed local writes are preserved during deletion', async () => {
  for (const kind of ['progress','quota']) {
    const f = accountFixture();
    f.state.respond = () => {
      if (kind==='progress') f.seed(88); // same manifest and timestamp, different contents
      else f.store.setItem = () => { throw Error('quota'); };
      return reply({ok:true});
    };
    assert.equal((await f.a.deleteAccount('a')).ok, false);
    assert.equal(f.a.current().uid,'a');
    assert.equal(f.a.saveGet(game,slot).level,kind==='progress'?88:8);
  }
});
test('a confirmed deletion issues one POST and cleans up only that account', async () => {
  const f = accountFixture();
  f.put('dsh.ghtok.v1',{a:'a', b:'b'});
  f.put('dsh.ghtok.keep.v1',{uid:'b',token:'other'});
  f.state.respond = () => {
    f.users.b.name = 'updated';
    f.put('dsh.accounts.v1', {users:f.users});
    return reply({ok:true});
  };
  const first = f.a.deleteAccount('a', {uid:'a',server:true});
  const second = f.a.deleteAccount('a', {uid:'a',server:true});
  assert.equal((await first).ok,true);
  assert.equal((await second).ok,false);
  assert.equal(f.requests.length,1);
  assert.equal(f.requests[0].method,'POST');
  assert.equal(f.requests[0].pathname,'/api/deleteAccount');
  assert.deepEqual(f.requests[0].body,{confirm:'a'});
  assert.equal(f.a.current(),null);
  assert.equal(f.siteWrites.length,0);
  for (const key of ['dsh.session.v1','dsh.eckey.v1','dsh.saves.v1.a.'+game,'dsh.save.v1.a.'+game+'.main']) {
    assert.equal(f.store.getItem(key),null);
  }
  assert.equal(JSON.parse(f.store.getItem('dsh.accounts.v1')).users.a,undefined);
  assert.deepEqual(JSON.parse(f.store.getItem('dsh.ghtok.v1')),{b:'b'});
  assert.equal(JSON.parse(f.store.getItem('dsh.ghtok.keep.v1')).uid,'b');
  f.login('b');
  assert.equal(f.a.current().name,'updated');
  assert.equal(f.a.saveGet(game,slot).level,22);
});
test('explicit local-only deletion never calls the server',async()=>{
  const f = accountFixture();
  f.put('dsh.session.v1',{uid:'a'});
  assert.equal((await f.a.deleteAccount('a')).ok,false);
  assert.equal((await f.a.deleteAccount('a',{uid:'a',server:false})).ok,true);
  assert.equal(f.requests.length,0);
  assert.equal(f.a.current(),null);
});
test('logout and site logout cannot terminate a login completed while waiting',async()=>{
  for(const method of ['logout','siteSignOut']){
    const f = accountFixture();
    const switchLogin = () => {f.login('b');f.put('dsh.eckey.v1',{name:'b',k:'new'});return reply({ok:true});};
    f.ctx.SiteAuth.signOut = switchLogin;
    f.state.respond = switchLogin;
    await f.a[method]();
    assert.equal(f.a.currentUid(),'b');
    assert.equal(f.a.cryptoInfo().name,'b');
    if(method==='siteSignOut')assert.equal(f.requests.length,0);
  }
});
test('switching or expiring a session does not transfer the previous key or recovery status',async()=>{
  const f=accountFixture();
  f.put('dsh.session.v1',{uid:'a',token:'fixture',hasRecovery:true});
  f.a._setSession('b');
  assert.equal(f.a.serverInfo().hasRecovery,undefined);
  assert.equal(f.a.cryptoInfo().locked,true);
  f.put('dsh.session.v1',{uid:'a',token:'expired',exp:1});
  f.put('dsh.eckey.v1',{name:'a',k:'old'});
  assert.equal(f.a.serverInfo().loggedIn,false);
  assert.equal(f.a.currentUid(),null);
  assert.equal(f.store.getItem('dsh.eckey.v1'),null);
});
test('GitHub unbind requires confirmation and cannot clear a changed binding or account',async()=>{
  for(const action of ['reject','malformed','rebind','switch','ok']){
    const f=accountFixture();
    f.users.a.providers.github={serverSide:true,login:'initial'};
    f.put('dsh.accounts.v1',{users:f.users});
    f.state.respond=()=>{
      if(action==='rebind')f.a._bind('github',{serverSide:true,login:'second'});
      if(action==='switch')f.login('b');
      if(action==='reject')return reply({},503);
      return reply(action==='malformed'?{}:{ok:true});
    };
    const result=await f.a.unbind('github');
    assert.equal(result.ok,action==='ok');
    assert.equal(f.a.currentUid(),action==='switch'?'b':'a');
    f.login('a');
    assert.equal(f.a.current().providers.github?.login,action==='ok'?undefined:action==='rebind'?'second':'initial');
  }
});

test('password and recovery operations cannot use a login that replaced their owner during derivation',async()=>{
  for(const method of ['setRecovery','changePassword']){
    const f = accountFixture();
    const result = f.a[method]('first fixture', 'second fixture');
    f.login('b');
    assert.equal((await result).ok,false);
    assert.equal(f.requests.length,0);
    assert.equal(f.a.currentUid(),'b');
    assert.equal(f.a.serverInfo().hasRecovery,undefined);
  }
});
test('switching while unlocking or logging in preserves the newer user and key',async()=>{
  for(const action of ['login','unlock']){
    const f=accountFixture();
    f.state.respond=req=>{
      if (req.pathname==='/api/salt') return reply({salt:'01'.repeat(16)});
      f.login('b');
      f.put('dsh.eckey.v1',{name:'b',k:'kept'});
      return reply({uid:'a',name:'a',token:'delayed',exp:Date.now()+100000});
    };
    const result=await (action==='login'?f.a.login({name:'a',password:'fake example'}):f.a.unlock('fake example'));
    assert.equal(result.ok,false);
    assert.equal(f.a.currentUid(),'b');
    assert.equal(f.a.cryptoInfo().name,'b');
    assert.equal(f.a.sessionToken(),'fixture-b');
  }
});
test('cloud login rejects a new account with the same name, and never replaces local progress',async()=>{
  const f=accountFixture();
  f.state.respond=req=>req.pathname==='/api/salt' ? reply({salt:'02'.repeat(16)}) :
    reply({uid:'different',name:'a',token:'changed',exp:Date.now()+100000});
  assert.equal((await f.a.login({name:'a',password:'fake example'})).ok,false);
  assert.equal(f.a.sessionToken(),'fixture-a');
  assert.equal(f.a.saveGet(game,slot).level,8);
});
test('cancelled provider binding does not write to a newly selected login',async()=>{
  const f=accountFixture();
  f.state.respond = () => { f.login('b');return reply({login:'first'}); };
  const result = await f.a.bindGitHubToken('ghp_fixture');
  assert.equal(result.ok,false);
  assert.equal(f.a.currentUid(),'b');
  assert.equal(f.a.current().providers.github,undefined);
});
test('a failed session write cannot advertise a successful login or save a new key',async()=>{
  const f=accountFixture();
  const previous=f.store.setItem;
  f.store.setItem=(k,v)=>{if(k==='dsh.session.v1')throw Error('quota');previous(k,v);};
  f.state.respond=req=>req.pathname==='/api/salt'?reply({salt:'01'.repeat(16)}):
    reply({uid:'a', name:'a', token:'failed', exp:Date.now()+100000});
  const before=f.store.getItem('dsh.eckey.v1');
  assert.equal((await f.a.login({name:'a',password:'fake example'})).ok,false);
  assert.equal(f.a.sessionToken(),'fixture-a');
  assert.equal(f.store.getItem('dsh.eckey.v1'),before);
});
test('a stale site profile response never tags an intervening arcade login',async()=>{
  const f=accountFixture();
  f.store.removeItem('dsh.session.v1');
  f.a.siteMe=async()=>{f.login('b');return {id:'different'};};
  f.a.siteCredential=async()=>({name:'b',password:'fake example'});
  let attempts=0;
  f.a.login=async()=>{attempts++;return {ok:true,uid:'b'};};
  assert.equal((await f.a.signInSite()).ok,false);
  assert.equal(attempts,0);
  assert.equal(f.a.siteIdentity(),'profile');
});

test('a profile index failure rolls back a new game slot and prevents an implicit upload',async()=>{
  const f=fixture();
  const set=f.store.setItem;
  f.store.setItem=(k,v)=>{if(k==='dsh.accounts.v1')throw Error('quota');set(k,v);};
  const result=f.a.savePut(game,slot,{level:99});
  assert.equal(result.ok,false);
  assert.equal(f.a.saveGet(game,slot),null);
  assert.equal(f.a.slots(game).length,0);
  await tick();
  assert.equal(f.siteWrites.length,0);
  assert.equal(f.requests.length,0);
});
test('a failure halfway through local deletion restores records and does not signal success',async()=>{
  for(const action of ['deleteAccount','saveDelete','logout']){
    const f=accountFixture();
    const remove=f.store.removeItem;
    f.store.removeItem=k=>{
      if(k===(action==='logout'?'dsh.session.v1':'dsh.saves.v1.a.'+game))throw Error('unavailable');
      remove(k);
    };
    const result=action==='deleteAccount'?await f.a.deleteAccount('a'):
      action==='saveDelete'?f.a.saveDelete(game,slot):await f.a.logout();
    assert.equal(result.ok,false);
    assert.equal(f.a.current().uid,'a');
    assert.equal(f.a.cryptoInfo().locked,false);
    assert.equal(f.a.saveGet(game,slot).level,8);
    assert.equal(f.a.slots(game).length,1);
  }
});
test('a damaged wrapped key cannot replace a working key with a different derived key',async()=>{
  const f=accountFixture();
  const before=f.store.getItem('dsh.eckey.v1');
  f.state.respond=req=>req.pathname==='/api/salt' ? reply({salt:'03'.repeat(16)}) :
    reply({uid:'a',name:'a',token:'delayed',exp:Date.now()+100000,wrap:{pw:'damaged'}});
  assert.equal((await f.a.login({name:'a',password:'fake example'})).ok,false);
  assert.equal(f.store.getItem('dsh.eckey.v1'),before);
});
test('an old cached key is never used for a different active profile',async()=>{
  const f=accountFixture();
  f.login('b');
  assert.equal(f.a.cryptoInfo().locked,true);
  f.state.respond=()=>reply({game,slots:[]});
  assert.equal((await f.a.pushAll(game)).ok,false);
  assert.equal(f.requests.filter(r=>r.method==='PUT').length,0);
});

test('a changed site grant during linking cannot attach the other profile',async()=>{
  const f=accountFixture();
  f.store.removeItem('dsh.session.v1');
  f.a.siteMe=async()=>({id:'profile'});
  f.a.siteCredential=async()=>{f.state.owner='another';return {name:'a',password:'fixture'};};
  let attempts=0;
  f.a.login=async()=>{attempts++;f.login('a');return {ok:true,uid:'a'};};
  assert.equal((await f.a.signInSite()).ok,false);
  assert.equal(attempts,0);
  assert.equal(f.a.currentUid(),null);
});
