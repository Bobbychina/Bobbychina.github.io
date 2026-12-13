import test from 'node:test'
import assert from 'node:assert/strict'
import { Runner, target, clearLine, step, radius } from '../motion.js'
import { start, solids, anchors, blocks, deckBottom, deckTop, bridge } from '../layout.js'
const idle={x:0,z:0},run={x:0,z:-1,sprint:true}
const position=p=>[p.x,p.y,p.z]
const velocity=p=>[p.vx,p.vy,p.vz]
function advance(p,n,c=idle){
  for(let i=0;i<n;i++)p.tick(c)
}
function fixture(x,y,z,options={}){
  return Object.assign(new Runner(),{x,y,z},options)
}
function outside(p){
  assert.ok([...position(p),...velocity(p)].every(Number.isFinite),'Nonfinite state')
  const r=radius-.0001
  const overlap=solids.find(b=>b.kind!=='escape' && b.top>p.y+.0001 && b.bottom<p.y+1.7399
    && b.x0<p.x+r && b.x1>p.x-r && b.z0<p.z+r && b.z1>p.z-r)
  assert.equal(overlap,undefined,JSON.stringify({body:position(p),overlap}))
}
test('Roof to street to opposite roof under ordinary controls, no hook or release impulses',()=>{
  const events=[]
  const p=new Runner(k=>events.push(k))
  assert.equal(target(p,-.17,.395,54,16/9),anchors[0])
  for(let i=0;i<260;i++){p.tick(run);outside(p)}
  assert.ok(events.includes('vault'))
  assert.equal(p.y,0);assert.equal(p.onGround,true)
  const chosen=target(p,0,.57,66,16/9)
  assert.equal(chosen,anchors[1])
  const before=[...position(p),...velocity(p)]
  assert.ok(p.attach(chosen))
  assert.deepEqual([...position(p),...velocity(p)],before)
  for(let i=0;i<300 && p.y<15.55;i++){
    const pos=position(p)
    p.tick(p.y<1.1?run:idle)
    outside(p)
    assert.ok(Math.hypot(...position(p).map((v,j)=>v-pos[j]))<=33*step+1e-6)
  }
  assert.ok(p.rope&&p.vy>20)
  const flight=velocity(p)
  p.release()
  assert.deepEqual(velocity(p),flight)
  for(let i=0;i<500 && !p.onGround;i++){p.tick(idle);outside(p)}
  assert.ok(p.x>9&&p.x<35&&p.z< -29&&p.z> -61)
  assert.equal(p.y,18)
  assert.ok(p.vz< -7)
  advance(p,90)
  assert.deepEqual(velocity(p),[0,0,0])
  const last=position(p)
  p.jump();advance(p,26,run);p.reset()
  assert.deepEqual(position(p),last)
  p.reset(true);assert.deepEqual(position(p),[start.x,start.y,start.z])
})
test('Signal only anchors inside the view and in front of opaque geometry',()=>{
  const p=fixture(0,0,27)
  assert.equal(target(p,0,-.48,60,16/9),undefined)
  assert.equal(clearLine(p,{x:26,y:19,z:11}),false)
  assert.equal(clearLine(p,anchors[1]),true)
  assert.equal(clearLine({x:85,y:0,z:-47},{x:85,y:42,z:-47}),false)
})
test('Fixed step misses neither a wall at 33 m/s nor a sliding corner',()=>{
  const p=fixture(-4,5,15,{vx:-33,onGround:false})
  advance(p,20)
  assert.equal(p.x,blocks[0].x1+radius)
  for(let i=0;i<300;i++){p.tick({x:-.6,z:.8,sprint:true});outside(p)}
  assert.ok(p.z>29 && p.x< -9)
})
test('Wall run has a time budget and jump kicks away',()=>{
  const begin=()=>fixture(-8.41,8,23,{vx:-1,vz:-8,vy:-6,onGround:false,coyote:-1})
  const slide={x:-.6,z:-.8,sprint:true}
  const p=begin()
  advance(p,23,slide)
  assert.equal(p.mode,'wall')
  p.jump();p.tick(slide)
  assert.ok(p.vy>7&&p.vx>6)
  const q=begin()
  advance(q,105,slide)
  assert.ok(q.wallTime>=.76 && q.vy<0 && !q.wall)
})
test('Climb from street along a fire ladder onto the roof with held input',()=>{
  const p=fixture(0,0,6)
  let climbed=false
  for(let i=0;i<540;i++){
    p.tick({x:-1,z:0,sprint:true,hold:true})
    climbed||=p.climbing
    outside(p)
  }
  assert.ok(climbed&&p.y===21&&p.onGround&&p.x< -9)
})
test('Catch a near miss at the roof lip, time a landing jump and use coyote time',()=>{
  const p=fixture(-8.38,19.75,13,{vx:-5,vy:-2,onGround:false,coyote:-1})
  let caught=false
  for(let i=0;i<120;i++){
    p.tick({x:-1,z:0,hold:true})
    caught||=!!p.mantle
    outside(p)
  }
  assert.ok(caught && p.y===21 && p.onGround)
  const q=fixture(0,.1,0,{vy:-2,onGround:false,coyote:-1})
  q.jump();advance(q,10)
  assert.ok(q.vy>7&&!q.onGround)
  const r=fixture(0,12.76,44.58,{vz:-7})
  advance(r,7,run);r.jump();r.tick(run)
  assert.ok(r.vy>9)
})
test('Changing direction under the grate at jump apex cannot eject the runner into a wall',()=>{
  for(const direction of [{x:1,z:0},{x:-1,z:0},{x:0,z:1},run]){
    const p=fixture(-7.25,0,6)
    p.jump();advance(p,48)
    for(let i=0;i<40;i++){
      const pos=position(p)
      p.tick(i<10?direction:run)
      assert.ok(Math.hypot(...position(p).map((v,j)=>v-pos[j]))<=33*step+1e-6)
      outside(p)
    }
  }
})
test('Each of the twelve illuminated water-tower masts can be selected from the roof',()=>{
  let count=0
  for(const b of solids.filter(b=>b.kind==='tank')){
    const x=(b.x0+b.x1)/2,z=(b.z0+b.z1)/2
    const a=anchors.find(a=>Math.abs(a.x-x)<.001 && Math.abs(a.z-z)<.001)
    let hits=0
    for(let i=0;i<24;i++){
      const yaw=i*Math.PI/12
      const p=fixture(x-Math.sin(yaw)*12,b.bottom,z+Math.cos(yaw)*12)
      if(target(p,yaw,Math.atan2(a.y-p.y-1.44,12),63,16/9)===a)hits++
    }
    assert.ok(hits>0,JSON.stringify(a));count++
  }
  assert.equal(count,12)
})
test('Bridge blocks upward launch, supports a landing and rejects a cable crossing the deck',()=>{
  const x=68,z=bridge.z+x*bridge.sin/bridge.cos
  const p=fixture(x,deckBottom-3,z,{vy:31,onGround:false})
  advance(p,6)
  assert.ok(p.vy<=0 && p.y<=deckBottom-1.74)
  const q=fixture(x,deckTop+2,z,{vy:-29,onGround:false})
  advance(q,22)
  assert.equal(q.y,deckTop)
  assert.ok(q.onGround)
})
test('Pushing run from spawn without a modifier also clears the first wall',()=>{
  const p=new Runner()
  advance(p,370,{x:0,z:-1})
  assert.equal(p.y,0)
})
