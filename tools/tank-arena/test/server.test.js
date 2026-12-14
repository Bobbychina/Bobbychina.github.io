import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {setTimeout as wait} from 'node:timers/promises';
import {createApp} from '../server/app.js';
import {League,MATCHES_PER_ENTRY} from '../server/league.js';
import {Runner} from '../server/runner.js';
import {Rooms} from '../server/rooms.js';
import {capabilities,directPeer,allowedRequest} from '../server/network.js';
import {SAMPLES} from '../../../games/tank-arena/core/samples.js';
import {playback} from '../../../games/tank-arena/core/replay.js';

async function service(mode='local',file=':memory:') {
  const app=createApp({mode,file,identity:async()=>'fixture-account'});
  const url=await app.listen();
  async function send(path,data,expected=200,headers={}) {
    const opts=data===undefined ? {headers} : {method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(data)};
    const res=await fetch(url+'/api/'+path,opts);
    const body=await res.json();
    assert.equal(res.status,expected,path+' '+(body.error??''));
    return body;
  }
  return {url,send,close:()=>app.close()};
}
async function until(check) {
  const deadline=Date.now()+9000;
  do {
    const res=await check();
    if (res) return res;
    await wait(20);
  } while(Date.now()<deadline);
  throw Error('等待裁判超时。');
}
async function tempDb(t) {
  const base=resolve(process.env.TEST_DIR||tmpdir());
  const dir=await mkdtemp(join(base,'tank-tests-'));
  t.after(async()=>{
    if (!resolve(dir).startsWith(join(base,'tank-tests-'))) throw Error('临时路径不符');
    await rm(dir,{recursive:true,force:true,maxRetries:3});
  });
  return join(dir,'赛季.sqlite');
}

test('入口文件与接口受限，JSON 大小、名称和语法有明确错误',async t=>{
  const app=await service();
  t.after(app.close);
  for(const path of ['/','/ui/board.js','/core/script.js','/style.css']) {
    const resp=await fetch(app.url+path);
    assert.equal(resp.status,200);
    assert.ok(resp.headers.get('content-security-policy').includes("default-src 'self'"));
    await resp.text();
  }
  for(const path of ['/server/main.js','/data/local.sqlite','/package.json','/%2e%2e/server/league.js']) {
    assert.equal((await fetch(app.url+path)).status,404);
  }
  await app.send('config',undefined,403,{origin:'https://other.example'});
  await app.send('rooms',{kind:'human'},403,{'X-Forwarded-For':'127.0.0.1'});
  await app.send('scripts',{name:'<>',source:'1'},400);
  await app.send('scripts',{name:'策略',source:'let x=;'},422);
  await app.send('scripts',{name:'策略',source:' '.repeat(30000)},413);
  await app.send('scripts',{name:'策略',source:SAMPLES[0].source},415,{'Content-Type':'text/plain'});
  await app.send('replays/1',undefined,404);
  assert.equal((await app.send('leaderboard')).rows.length,0);
});

test('并发报名只排一次，赛程换边，榜单和回放在数据库重开后保持一致',async t=>{
  const file=await tempDb(t);
  let app=await service('cloud',file);
  try {
    const original=SAMPLES[0];
    const submitted=await Promise.all([app.send('scripts',original),app.send('scripts',original)]);
    assert.equal(submitted[0].id,submitted[1].id);
    assert.equal(submitted.filter(r=>r.existing).length,1);
    await app.send('scripts',{name:'另一个名字',source:'// 注释不同\n'+original.source},409);
    await app.send('scripts',{name:'同一策略',source:'function step() {\n'+original.source+'\n}'},409);
    await app.send('scripts',{name:original.name,source:SAMPLES[1].source},409);
    await Promise.all(SAMPLES.slice(1).map(x=>app.send('scripts',x)));
    const table=await until(async()=>{
      const data=await app.send('leaderboard');
      return data.pending===0 && data;
    });
    assert.equal(table.failed,0);
    assert.equal(table.rows.length,4);
    assert.ok(table.rows.every(x=>x.played===8 && x.points===3*x.wins+x.draws && x.played===x.wins+x.losses+x.draws));
    assert.ok(table.rows.every((x,i,a)=>x.rank===i+1 && (!i || a[i-1].points>=x.points)));
    assert.equal(table.matchesPerEntry,MATCHES_PER_ENTRY);
    const history=await app.send('matches');
    const schedule=async id=>{
      const seeds=new Map();
      for (const m of await app.send('matches?script='+id)) {
        const fixture=m.a.startsWith('基准·')?m.a:m.b;
        const seed=(await app.send('replays/'+m.id)).seed;
        assert.ok(fixture.startsWith('基准·'));
        if (seeds.has(fixture)) assert.equal(seeds.get(fixture),seed);
        else seeds.set(fixture,seed);
      }
      return [...seeds].sort();
    };
    const common=await schedule(1);
    assert.equal(common.length,MATCHES_PER_ENTRY/2);
    assert.deepEqual(await schedule(4),common);
    assert.equal(history.length,20);
    assert.equal((await app.send('matches?script=1')).length,8);
    assert.equal((await app.send('matches?before=5')).length,4);
    const receipts=[];
    for (const m of history) {
      assert.ok(history.some(r=>r.a===m.b && r.b===m.a));
      const log=await app.send('replays/'+m.id);
      const state=playback(log).seek(log.ticks);
      assert.ok(state.done);
      assert.equal(state.winner,m.winner);
      assert.deepEqual(state.scores,[m.sa,m.sb]);
      assert.deepEqual(log.names,[m.a,m.b]);
      receipts.push(log);
    }
    assert.equal(new Set(receipts.map(r=>r.seed)).size,4);
    assert.ok(!JSON.stringify({table,history,receipts}).includes('return'));
    await app.close();
    app=await service('cloud',file);
    assert.deepEqual(await app.send('leaderboard'),table);
    assert.deepEqual(await app.send('matches'),history);
    assert.deepEqual(await app.send('replays/'+history[0].id),receipts[0]);
  } finally {await app.close();}
});

test('同一比赛被中断只保留待赛任务，重启后两场一起提交',async t=>{
  const file=await tempDb(t);
  const frozen=new League(file,{submit:()=>new Promise(()=>{})});
  frozen.enroll(SAMPLES[0]);
  assert.equal(frozen.standings().pending,MATCHES_PER_ENTRY/2);
  assert.equal(frozen.standings().rows[0].rank,null);
  assert.equal(frozen.history().length,0);
  frozen.close();
  const app=await service('cloud',file);
  try {
    await until(async()=>(await app.send('leaderboard')).pending===0);
    assert.equal((await app.send('matches')).length,MATCHES_PER_ENTRY);
  } finally {await app.close();}
});

test('云端仅脚本，凭证隔离、禁止中途操控，相同友谊赛回放不进榜',async t=>{
  const app=await service('cloud');
  t.after(app.close);
  const {send}=app;
  assert.deepEqual(await send('config'),{mode:'cloud',script:true,human:false});
  await send('rooms',{kind:'human'},403);
  const a=await send('rooms',{kind:'script',...SAMPLES[0]});
  assert.match(a.code,/^[A-Z2-9]{6}$/);
  const path='rooms/'+a.code;
  await send(path+'/join',{kind:'human'},403);
  await send(path+'/sync',{},403);
  const auth=p=>({'X-Player-Token':p.token});
  assert.equal((await send(path+'/sync',{},200,auth(a))).phase,'waiting');
  const b=await send(path+'/join',{kind:'script',...SAMPLES[1]});
  assert.notEqual(a.token,b.token);
  await send(path+'/join',{kind:'script',...SAMPLES[2]},409);
  await send(path+'/sync',{keys:16},403,auth(b));
  const result=await until(async()=>{
    const data=await send(path+'/sync',{},200,auth(b));
    return data.phase==='done' && data;
  });
  assert.deepEqual(await send(path+'/sync',{},200,auth(a)),result);
  assert.deepEqual(result.log.names,[SAMPLES[0].name,SAMPLES[1].name]);
  assert.ok(!JSON.stringify(result).includes('source'));
  assert.equal((await send('leaderboard')).rows.length,0);
  assert.deepEqual(await send('matches'),[]);
});

test('局域网入口要求本机私网地址和同一网段直连，拒绝转发与公网',()=>{
  const network={address:'192.168.12.14',netmask:'255.255.255.0'};
  assert.ok(directPeer('192.168.12.85',network.address,network));
  for(const addr of ['127.0.0.1','192.168.13.1','198.51.100.3','10.0.0.1','::1']) {
    assert.ok(!directPeer(addr,network.address,network));
  }
  const req={headers:{host:network.address+':4179'},socket:{localAddress:network.address,localPort:4179,remoteAddress:'192.168.12.77'}};
  assert.ok(allowedRequest(req,'lan',network));
  req.headers.forwarded='for=192.168.12.77';
  assert.ok(!allowedRequest(req,'lan',network));
  delete req.headers.forwarded;
  req.headers.host='arena.example';
  assert.ok(!allowedRequest(req,'lan',network));
  const rooms=new Rooms(capabilities('lan'));
  assert.throws(()=>rooms.create({kind:'script',...SAMPLES[1]}),e=>e.status===403);
  assert.throws(()=>rooms.create({kind:'human',source:'1'}),e=>e.status===400);
});

test('真人房倒计时、双端一致、乱序输入过滤、松键保护和断线回收',()=>{
  const room=new Rooms(capabilities('lan'));
  const a=room.create({kind:'human'},0);
  const b=room.join(a.code,{kind:'human'},60);
  function read(who,time,keys={}) {
    room.update(time);
    return structuredClone(room.sync(a.code,who.token,keys,time));
  }
  const start=read(a,60);
  assert.equal(start.countdown,2200);
  read(a,2260,{keys:1,seq:1});
  read(b,2260,{keys:2,seq:1});
  read(a,2300,{keys:2,seq:0});
  const p=read(a,2370);
  assert.deepEqual(p,read(b,2370));
  assert.ok(p.state.players[0].x>start.state.players[0].x);
  assert.ok(p.state.players[1].x>start.state.players[1].x);
  const stopped=read(a,2650);
  assert.equal(stopped.state.players[0].vx,0);
  assert.throws(()=>read(b,2660,{keys:99,seq:2}),e=>e.status===400);
  assert.equal(read(a,16000).phase,'left');
  room.update(800000);
  assert.throws(()=>read(b,800001),e=>e.status===404);
});

test('友谊赛队列饱和时，自动排位仍能获得席位并完成双方对局',async()=>{
  const runner=new Runner();
  const tasks=Array.from({length:64},(_,id)=>runner.submit(SAMPLES.slice(0,2),id).catch(()=>null));
  try {
    await assert.rejects(runner.submit(SAMPLES.slice(0,2),66),/已满/);
    const logs=await runner.submit(SAMPLES.slice(0,2),1,true);
    assert.equal(logs.length,2);
    assert.deepEqual(logs[0].names,logs[1].names.slice().reverse());
  } finally {
    await runner.close();
    await Promise.all(tasks);
  }
});
test('真人主动退出后保留短期通知窗口，双方确认即可释放',()=>{
  const r=new Rooms(capabilities('lan'));
  for (const both of [false,true]) {
    const a=r.create({kind:'human'},0),b=r.join(a.code,{kind:'human'},1);
    r.sync(a.code,a.token,{leave:true},2);
    assert.equal(r.sync(a.code,b.token,{},3).phase,'left');
    if (both) r.sync(a.code,b.token,{leave:true},4);
    else r.update(30003);
    assert.throws(()=>r.sync(a.code,b.token,{},30004),e=>e.status===404);
  }
});


test('固定赛程：256 份只排 1024 组；新报名不会和已有玩家互撞队列',()=>{
  const l=new League(':memory:',{submit:()=>new Promise(()=>{})});
  try {
    for (let i=1;i<=256;i++) {
      assert.deepEqual(l.enroll({name:'选手'+i,source:`return {drive: ${i}/1000, turn: 0, fire: 0};`}),
        {id:i,name:'选手'+i,scheduled:MATCHES_PER_ENTRY});
      if ([1,48,128,256].includes(i)) {
        assert.equal(l.standings().pending,i*MATCHES_PER_ENTRY/2);
      }
    }
    assert.throws(()=>l.enroll({name:'超额',source:'return {drive: -1, turn: 0, fire: 0};'}),e=>e.status===409);
    const data=l.standings();
    assert.equal(data.rows.length,256);
    assert.ok(data.rows.every(x=>x.rank===null && x.played===0));
    assert.equal(l.db.prepare('SELECT COUNT(*) AS total FROM pairs WHERE b>=0').get().total,0);
  } finally {l.close();}
});

test('旧 v2 全循环记录仍可读，只归档未赛任务；重开不会重复补排',async t=>{
  const file=await tempDb(t);
  const stub={submit:()=>new Promise(()=>{})};
  const first=new League(file,stub);
  const addPlayer=(id,name,source,digest)=>first.db.prepare('INSERT INTO scripts VALUES(?,?,?,?)').run(id,name,source,digest);
  addPlayer(0,'旧基准车',SAMPLES[0].source,'legacy0');
  addPlayer(1,'旧选手甲',SAMPLES[1].source,'legacy1');
  addPlayer(2,'旧选手乙',SAMPLES[2].source,'legacy2');
  first.db.exec(`INSERT INTO pairs VALUES(1,1,0,'done'),(2,2,0,'pending'),(3,2,1,'failed');`);
  const log={version:2,names:['旧选手甲','旧基准车'],scores:[3,1],winner:0,seed:14};
  first.db.prepare('INSERT INTO matches VALUES(1,1,1,0,3,1,0,?)').run(JSON.stringify(log));
  first.close();
  for (let i=0;i<2;i++) {
    const league=new League(file,stub);
    try {
      assert.deepEqual(league.replay(1),log);
      assert.equal(league.history(1).length,1);
      assert.deepEqual(league.db.prepare('SELECT status FROM pairs WHERE id<=3 ORDER BY id').all().map(x=>x.status),['done','archived','archived']);
      const table=league.standings();
      assert.equal(table.pending,MATCHES_PER_ENTRY);
      assert.ok(table.rows.every(r=>r.rank===null&&r.points===0&&r.played===0));
    } finally {league.close();}
  }
});
