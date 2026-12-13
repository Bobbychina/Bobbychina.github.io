import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {game,mapOf,RULES,LEGACY_RULES,advance,ROUND,BREAK} from '../../../games/tank-arena/core/engine.js';
import {generatedMap,roundMapSeed,HEIGHT,WIDTH,COLS,ROWS,MAX_MAP_WALLS} from '../../../games/tank-arena/core/maps.js';
import {clear,RADIUS} from '../../../games/tank-arena/core/geometry.js';
import {simulate,playback} from '../../../games/tank-arena/core/replay.js';
import {bot} from '../../../games/tank-arena/core/pilots.js';

const halves=new Set();
test('512 个地图：边界、中心旋转对称、留出出生点和中心、坦克实际能通行',()=>{
  for(let i=0;i<512;i++) {
    const seed=roundMapSeed(i,1);
    const {walls,cells,dist}=generatedMap(seed);
    assert.ok(walls.length>=18 && walls.length<=MAX_MAP_WALLS,seed);
    halves.add(JSON.stringify(walls.map(w=>[w.x,w.y,w.w,w.h]).sort()));
    for(const w of walls) {
      assert.ok(walls.some(z=>z.w===w.w && z.h===w.h && z.x===WIDTH-w.x-w.w && z.y===HEIGHT-w.y-w.h),seed);
      assert.ok(w.x>=-7 && w.y>=-7 && w.x+w.w<=WIDTH+7 && w.y+w.h<=HEIGHT+7,seed);
    }
    const todo=[0], seen=new Set(todo);
    for(const j of todo) {
      for(const k of cells[j].links) {
        assert.ok(clear({walls},cells[j],cells[k],RADIUS),seed);
        if(!seen.has(k)) { seen.add(k); todo.push(k); }
      }
    }
    assert.equal(seen.size,COLS*ROWS,seed);
    assert.ok(dist[0].every(Number.isFinite),seed);
    for(const y of [200,360]) for(const x of [120,WIDTH-120]) {
      for(const [dx,dy] of [[20,0],[-20,0],[0,20],[0,-20]]) {
        assert.ok(clear({walls},{x,y},{x:x+dx,y:y+dy},RADIUS),seed);
      }
    }
    const x=WIDTH/2,y=HEIGHT/2;
    for(const [dx,dy] of [[20,0],[-20,0],[0,20],[0,-20]]) {
      assert.ok(clear({walls},{x,y},{x:x+dx,y:y+dy},RADIUS),seed);
    }
  }
  assert.equal(halves.size,512);
});

test('同种子同局用同图；缓存淘汰后重建完全一致；进入下一局换图',()=>{
  const a=game(17), b=game(17);
  const name=mapOf(a).name;
  const walls=structuredClone(mapOf(a).walls);
  for(let i=90;i<130;i++) generatedMap(i);
  assert.deepEqual(mapOf(b).walls,walls);
  assert.deepEqual(mapOf(a).walls,walls);
  assert.equal(mapOf(a).name,name);
  a.time=b.time=ROUND-1;
  for(let i=0;i<=BREAK;i++) {advance(a);advance(b);}
  assert.equal(a.round,2);
  assert.notDeepEqual(mapOf(a).walls,walls);
  assert.deepEqual(mapOf(a).walls,mapOf(b).walls);
});

test('v2 新回放与实际仿真一致，v1 原始回放仍用旧地图',async()=>{
  const v2=simulate(42,[bot(1),bot(2)],['甲','乙']);
  assert.equal(v2.version,RULES);
  const r=playback(v2);
  const end=structuredClone(r.seek(v2.ticks));
  assert.deepEqual([end.tick,end.scores,end.winner],[v2.ticks,v2.scores,v2.winner]);
  assert.equal(end.rules,RULES);
  r.seek(Math.floor(v2.ticks/3));
  assert.deepEqual(r.seek(v2.ticks),end);
  const legacy=JSON.parse(await readFile(new URL('./replay-v1-seed2.json',import.meta.url),'utf8'));
  assert.equal(legacy.version,LEGACY_RULES);
  const old=playback(legacy);
  assert.equal(mapOf(old.state).name,'错位街区');
  const s=old.seek(legacy.ticks);
  assert.deepEqual([s.tick,s.scores,s.winner],[1080,[3,0],0]);
  assert.throws(()=>playback({...legacy,version:99}),/版本不兼容/);
});
