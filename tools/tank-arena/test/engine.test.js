import {test} from 'node:test';
import assert from 'node:assert/strict';
import {arenas,WIDTH,HEIGHT,COLS,ROWS} from '../../../games/tank-arena/core/maps.js';
import {game,mapOf,LEGACY_RULES,advance,trace,projectile,travel,GOAL,ROUND,BREAK,CAP,BOUNCES,MAX_TICKS} from '../../../games/tank-arena/core/engine.js';
import {clear,clamp,RADIUS,ROTATE,BALL,dist2} from '../../../games/tank-arena/core/geometry.js';
import {bot} from '../../../games/tank-arena/core/pilots.js';
import {simulate,playback} from '../../../games/tank-arena/core/replay.js';

const open={walls:[]};
test('每个迷宫实测连通、中心对称，两种起点均能通行',()=>{
  for (const map of arenas) {
    const seen=new Set([0]);
    for(const i of seen) {
      const p = map.cells[i];
      for (const j of map.cells.keys()) {
        if (Math.abs(i-j)!==COLS && !(Math.abs(i-j)===1 && Math.floor(i/COLS)===Math.floor(j/COLS))) continue;
        if (clear(map,p,map.cells[j],RADIUS)) seen.add(j);
      }
    }
    assert.equal(seen.size,COLS*ROWS,map.name);
    for (const w of map.walls) {
      assert.ok(map.walls.some(z=>z.w===w.w && z.h===w.h && z.x===WIDTH-w.x-w.w && z.y===HEIGHT-w.y-w.h));
    }
    for (const y of [200,360]) {
      assert.ok(clear(map,{x:120,y},{x:142,y},RADIUS));
      assert.ok(clear(map,{x:WIDTH-120,y},{x:WIDTH-142,y},RADIUS));
    }
  }
});

test('单轴与角落反弹保留剩余路程，超过次数消失',()=>{
  const shot=projectile({x:100,y:100,dir:64,id:0});
  assert.equal(travel(open,shot,110,[]),-1);
  assert.equal(shot.x,2*BALL+10);
  assert.equal(shot.y,100);
  assert.equal(shot.dx,1);
  assert.equal(shot.bounces,1);
  const diagonal=projectile({x:100,y:100,dir:80,id:1});
  travel(open,diagonal,150,[]);
  assert.ok(diagonal.dx>0 && diagonal.dy>0);
  assert.equal(diagonal.bounces,1);
  assert.ok(Math.abs(diagonal.x-diagonal.y)<1e-5);
  assert.equal(travel(open,shot,10000,[]),-2);
  assert.equal(shot.bounces,BOUNCES+1);
});

test('先离开自身，碰墙再命中自己，对手只加一分',()=>{
  const s=game(0,LEGACY_RULES);
  Object.assign(s.players[0],{x:60,y:360,dir:64});
  assert.deepEqual(trace(s,0,64),{hit:0,bounces:1});
  advance(s,16);
  assert.equal(s.players[0].ammo,CAP-1);
  assert.equal(s.shots[0].owner,0);
  assert.equal(s.last,null);
  while(!s.last && s.tick<35) advance(s);
  assert.deepEqual(s.last,{side:1,reason:'self'});
  assert.deepEqual(s.scores,[0,1]);
  for (let i=0;i<BREAK;i++) advance(s,31,31);
  assert.deepEqual(s.scores,[0,1]);
  assert.equal(s.round,2);
  assert.equal(s.time,0);
  assert.equal(s.players[0].ammo,CAP);
  assert.deepEqual(s.shots,[]);
});

test('同时命中记平局，三次独立胜利结束，结束后不再推进',()=>{
  const s=game(1,LEGACY_RULES);
  function shotBoth(second) {
    // Keep the fixture inside a clear corridor on every map in the rotation.
    Object.assign(s.players[0],{x:184,y:40,dir:0});
    Object.assign(s.players[1],{x:229,y:40,dir:64});
    advance(s,16,second);
  }
  shotBoth(16);
  assert.deepEqual(s.last,{side:-1,reason:'both'});
  assert.equal(s.draws,1);
  for(let n=1;n<=GOAL;n++) {
    for(let i=0;i<BREAK;i++) advance(s);
    shotBoth(0);
    assert.equal(s.scores[0],n);
    assert.equal(s.done,n===GOAL);
  }
  assert.equal(s.winner,0);
  const before=structuredClone(s);
  advance(s,16,16);
  assert.deepEqual(s,before);
});

test('超时夺中、完全对称的僵局有上限',()=>{
  const s=game(2);
  s.time=ROUND-1;
  Object.assign(s.players[1],{x:WIDTH/2,y:HEIGHT/2});
  advance(s);
  assert.deepEqual(s.last,{side:1,reason:'center'});
  const replay=simulate(1,[()=>0,()=>0],['a','b']);
  assert.equal(replay.winner,-1);
  assert.equal(replay.ticks,3*ROUND+2*BREAK);
  assert.ok(replay.ticks<=MAX_TICKS);
});

test('连续控制下不越墙、不穿越另一辆车，射弹与库存守恒',()=>{
  let v=4489;
  function input(){v=(Math.imul(v,1664525)+1013904223)>>>0;return (v>>>27);}
  for(let seed=0;seed<10;seed++) {
    const s=game(seed);
    let a,b;
    for(let tick=0;tick<6000&&!s.done;tick++) {
      if(tick%22===0){a=input();b=input();}
      advance(s,a,b);
      assert.ok(dist2(...s.players)>=(2*RADIUS-.011)**2);
      for (const p of s.players) {
        assert.ok(p.x>=RADIUS && p.x<=WIDTH-RADIUS && p.y>=RADIUS && p.y<=HEIGHT-RADIUS);
        assert.equal(p.ammo+s.shots.filter(z=>z.owner===p.id).length,CAP);
        for (const w of mapOf(s).walls) {
          const sep=Math.hypot(p.x-clamp(p.x,w.x,w.x+w.w),p.y-clamp(p.y,w.y,w.y+w.h));
          assert.ok(sep>=RADIUS-.002,seed+' @ '+s.tick);
        }
      }
    }
  }
});

test('算法能寻路赢过静止对手，回放前后拖动逐帧一致',()=>{
  assert.equal(Math.PI/ROTATE,64);
  for (let i=0; i<arenas.length; i++) for (const level of [0,1,2]) {
    const log=simulate(i,[bot(level),()=>0],['AI','idle']);
    assert.equal(log.winner,0);
    const a=playback(log), b=playback(log);
    const stop=Math.floor(log.ticks*.55);
    const midway=structuredClone(a.seek(stop));
    const end=structuredClone(a.seek(log.ticks));
    assert.ok(end.done);
    assert.deepEqual(end.scores,log.scores);
    assert.deepEqual(a.seek(stop),midway);
    for(let k=0;k<stop;k++) b.step();
    assert.deepEqual(b.state,midway);
    assert.deepEqual(a.seek(log.ticks),end);
  }
});
