import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compile} from '../../../games/tank-arena/core/script.js';
import {SAMPLES,BENCHMARK} from '../../../games/tank-arena/core/samples.js';
import {game,advance} from '../../../games/tank-arena/core/engine.js';
import {simulate,playback} from '../../../games/tank-arena/core/replay.js';

const idle='return {drive:0,turn:0,fire:false};';
test('语法错误定位，拒绝宿主能力、无界执行和不完整的返回',()=>{
  for (const sample of ['', 'if (visible) '+idle,'return {drive:1,turn:0};','return {};',
    'while (true) {}','return fetch(1);','return {drive: window, turn: 0, fire: 0};',
    'let x = me.x = 8;'+idle,'let x = me.__proto__;'+idle,'let x = Math.random();'+idle,
    'if (true) { let x=0; } '+idle, 'return {drive:1, drive:0,turn:0,fire:0};',
    'if (visible) { return {drive:0,turn:0,fire:false} }',
    'let y = '+'!'.repeat(60)+'0;'+idle,' '.repeat(6500)+idle,
    'mem.count = '+Array(15).fill('probe(0)').join('+')+';'+idle
  ]) assert.throws(()=>compile(sample),SyntaxError);
  assert.throws(()=>compile('// 合法注释\nlet a=unknown;\n'+idle),/第 2 行，第 7 列/);
  assert.throws(()=>compile('const x=0; x = 1;'+idle),/不能修改/);
  assert.equal(compile(idle).canonical,compile('function step(){'+idle.slice(0,-1)+'}').canonical);
});

test('表达式优先级、短路、回合内存、数据读取和三帧操作',()=>{
  const program=compile(`
    function step() {
      let safe = (4/0 == 0) && (sqrt(-1) === 0) && abs(-2+4*3)==10;
      let ready = (frame < 3 || visible) && width==880 && height==560;
      mem.count=mem.count+1;
      if (safe && ready && mem.count==1 && wallCount>0 && wallW(0)>0 && ray(0)>0) {
        return {drive:2,turn:steer(-PI/64),fire:me.id != enemy.id};
      } else { return {drive:mem.count == 2 ? -1 : 0,turn:0,fire:false}; }
    }`);
  const pilot=program.pilot(), s=game();
  const run=[];
  for(let n=0;n<7;n++) {
    const v=pilot(s,0);
    run.push(v);
    advance(s,v);
  }
  assert.deepEqual(run,[21,17,17,2,2,2,0]);
  const other=program.pilot();
  assert.equal(other(game(),0),21);
  const next=game();next.round=2;
  assert.equal(pilot(next,0),21);
});

test('合法内存键与无效索引均无法改变游戏或共享变量',()=>{
  const src='mem.constructor=mem.constructor+1; mem.__proto__=2; return { drive: mem.constructor, turn: bulletVX(400), fire:mem.__proto__==2 };';
  const s=game(3),before=structuredClone(s);
  assert.equal(compile(src).pilot()(s,1),17);
  assert.deepEqual(s,before);
});

test('示例脚本与基准车全程可复现，录制只含对局数据',()=>{
  const entries=[...SAMPLES,BENCHMARK];
  for (const [i,a] of entries.entries()) for (const [j,b] of entries.entries()) {
    const play=()=>simulate(i*10+j,[compile(a.source).pilot(),compile(b.source).pilot()],[a.name,b.name]);
    const log=play();
    assert.deepEqual(play(),log);
    assert.ok(!JSON.stringify(log).includes('return'));
    const replay=playback(JSON.parse(JSON.stringify(log)));
    const end=replay.seek(log.ticks);
    assert.ok(end.done);
    assert.deepEqual(end.scores,log.scores);
    assert.equal(end.winner,log.winner);
  }
});

test('受限遍历的执行次数、下标作用域、计算上限和提前返回',()=>{
  const output=action=>'return {drive:'+action+',turn:0,fire:false};';
  const source='let sum=0; for(let i=0;i<5;i++){sum=sum+i;}'+output('sum==10');
  assert.equal(compile(source).pilot()(game(),0),1);
  const each='for(let i=0; i<wallCount; i++){if(wallW(i)>0){'+output('-1')+'}}'+idle;
  assert.equal(compile(each).pilot()(game(),1),2);
  const scan='for(let i=0;i<bulletCount;i++){'+output('1')+'}'+idle;
  const s=game(0);
  assert.equal(compile(scan).pilot()(s,1),0);
  advance(s,16);
  assert.equal(compile(scan).pilot()(s,1),1);
  const loop='for (let i=0; i<32; i++)';
  for(const body of ['{ i = 1; }','{ mem.a=ray(i); }','{'+loop+'{}}','{mem.a=1'+'+1'.repeat(52)+';}']) {
    assert.throws(()=>compile(loop+body+idle),SyntaxError);
  }
  for(const max of ['33','-1','1.5','frame','me.x','PI','1+2']) {
    assert.throws(()=>compile(loop.replace('32',max)+'{}'+idle),SyntaxError);
  }
  assert.throws(()=>compile(loop+'{}'+output('i')),SyntaxError);
});

test('对称地图上相同且不依赖绝对坐标的示例逐帧决策一致',()=>{
  for (const example of SAMPLES) {
    const program=compile(example.source);
    for (let seed=0;seed<5;seed++) {
      const log=simulate(seed,[program.pilot(),program.pilot()],['a','b']);
      assert.equal(log.winner,-1,example.name+' seed '+seed);
      assert.ok(log.changes.every(([,key])=>(key&31)===(key>>5)));
    }
  }
});
test('随附的四个文件和工坊示例内容一致',async()=>{
  const {readFile}=await import('node:fs/promises');
  for(const {name,source} of SAMPLES) {
    const data=await readFile(new URL('../examples/'+name+'.tank',import.meta.url),'utf8');
    assert.equal(data.trim().replaceAll('\r\n','\n'),source);
  }
});
