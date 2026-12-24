import test from 'node:test'
import assert from 'node:assert/strict'
import {Runner,step,fallDamage,respawnDelay} from '../motion.js'
import {Crowd} from '../crowd.js'
import {dry,viewpoints} from '../geography.js'
import {solids} from '../layout.js'
const idle={x:0,z:0}
const run={x:0,z:-1,sprint:true}
function advance(p,steps,ctrl=idle){
  for(let i=0;i<steps;i++)p.tick(ctrl)
}
function drop(h,hp=100){
  const log=[]
  const p=new Runner(k=>log.push(k))
  Object.assign(p,{x:0,y:h,z:15,hp,onGround:false,hurt:hp<100?6:0})
  for(let i=0;i<600&&!p.onGround;i++)p.tick(idle)
  return {p,log}
}
test('Impact curve is bounded and monotone. Ordinary jumps and steps do not drain health',()=>{
  for(const roll of [false,true]){
    let last=0
    for(let v=0;v<=40;v+=.1){
      const damage=fallDamage(v,roll)
      assert.ok(damage>=last&&damage<=100)
      last=damage
    }
    assert.equal(fallDamage(16,roll),0)
    assert.equal(fallDamage(30,roll),100)
  }
  const p=new Runner()
  p.jump();advance(p,120)
  assert.equal(p.hp,100)
  assert.equal(drop(5).p.hp,100)
})
test('One injury from the opening roof, cooldown then regeneration',()=>{
  const events=[]
  const p=new Runner(k=>events.push(k))
  advance(p,265,run)
  assert.equal(p.hp,64);assert.equal(p.y,0)
  advance(p,600)
  assert.equal(p.hp,64)
  assert.equal(events.filter(k=>k==='hurt').length,1)
  advance(p,185)
  assert.ok(p.hp>64&&p.hp<100)
  advance(p,550)
  assert.equal(p.hp,100)
})
test('Low health can be fatal. Lethal falls keep the last good checkpoint, clear input and respawn in three seconds',()=>{
  assert.equal(drop(12,12).p.hp,0)
  const {p,log}=drop(24)
  const safe={...p.safe}
  assert.deepEqual(log,['land','death'])
  assert.equal(p.hp,0)
  assert.equal(p.mode,'dead')
  assert.equal(p.death,respawnDelay)
  p.jump()
  assert.equal(p.queued,0)
  assert.equal(p.attach({x:8,y:28,z:2}),false)
  advance(p,respawnDelay/step-1,run)
  assert.equal(p.y,0);assert.equal(p.z,15)
  assert.deepEqual(p.safe,safe)
  advance(p,1,run)
  assert.equal(p.hp,100)
  assert.equal(p.death,0)
  assert.equal(log.at(-1),'respawn')
  assert.deepEqual([p.x,p.y,p.z],[safe.x,safe.y,safe.z])
  const q=drop(32).p
  q.reset()
  assert.equal(q.hp,100);assert.equal(q.mode,'rest')
  assert.equal(q.death,0)
})
test('Holding forward during the Chinatown 32 m fall cannot evade death at the speed cap',()=>{
  const p=new Runner()
  p.reset(true,viewpoints[1])
  for(let j=0;j<500&&!p.death;j++)p.tick({x:-1,z:0,sprint:true})
  assert.equal(p.mode,'dead')
  assert.equal(p.hp,0)
  assert.equal(p.y,0)
})
test('Winching a free fall to a stop mitigates an otherwise lethal impact',()=>{
  const p=new Runner()
  Object.assign(p,{x:0,y:11,z:4,vy:-29,onGround:false})
  assert.ok(p.attach({x:8.78,y:24,z:4}))
  for(let i=0;i<240&&!p.onGround;i++){
    if(p.vy> -9)p.release()
    p.tick(idle)
  }
  assert.ok(p.onGround&&p.hp>0)
})

function aim(p,c){
  const t=c.joints[1]
  return [Math.atan2(t.x-p.x,p.z-t.z),Math.atan2(t.y-p.y-1.63,Math.hypot(t.x-p.x,t.z-p.z))]
}
test('Pedestrians walk on dry, unobstructed paths on both banks and can be hidden',()=>{
  const crowd=new Crowd()
  for(const p of [{x:0,z:29},viewpoints[1]]){
    crowd.tick(p,0)
    assert.ok(crowd.active.length>8)
    const c=crowd.active[0],old=c.joints[1].clone()
    for(let j=0;j<60;j++)crowd.tick(p)
    assert.ok(c.joints[1].distanceTo(old)>.1)
  }
  for(const {path} of crowd.all){
    for(let s=0;s<=path.length;s+=.5){
      const x=path.x+s*path.dx,z=path.z+s*path.dz
      assert.ok(dry(x,z))
      assert.ok(!solids.some(b=>b.bottom<1.9&&b.top>.15&&x>b.x0-.22&&x<b.x1+.22&&z>b.z0-.22&&z<b.z1+.22))
    }
  }
  crowd.enabled=false;crowd.tick(idle)
  assert.equal(crowd.active.length,0)
  assert.equal(crowd.fire({x:0,y:0,z:10},0,0),false)
})
test('No shooting through brick, taxi, beyond range, or into a hidden near-camera model',()=>{
  const c=new Crowd()
  for(const [x,z,id] of [[-38,8,0],[-4.5,28,0],[0,93,0],[7.61,2.54,3]]){
    const p={x,y:0,z}
    c.tick(p,0)
    const person=c.all[id]
    if(x===-4.5)for(const v of person.joints)v.x=-4.5
    const hit=c.pick(p,...aim(p,person))
    assert.notEqual(hit?.person.id,id,String(x))
  }
})
test('Silk impulse articulates the body, respects cooldown and preserves a paused pose',()=>{
  const crowd=new Crowd(),p={x:7.65,y:0,z:10}
  crowd.tick(p,0)
  const c=crowd.all[3],start=c.joints[1].clone()
  assert.equal(crowd.fire(p,...aim(p,c)),true)
  assert.equal(crowd.shot.match.person.id,c.id)
  assert.equal(crowd.fire(p,...aim(p,c)),false)
  for(let i=0;i<36;i++)crowd.tick(p)
  assert.equal(c.mode,'ragdoll')
  assert.ok(c.joints[1].distanceTo(start)>2.5)
  assert.ok(c.joints[1].y>start.y+.3)
  assert.ok(Math.abs(c.joints[1].z-c.joints[0].z)>.16)
  assert.ok(Math.abs(c.joints[1].distanceTo(c.joints[0])-.52*c.scale)<.03)
  const copy=c.joints.map(j=>j.toArray())
  crowd.tick(p,0)
  assert.deepEqual(c.joints.map(j=>j.toArray()),copy)
})
for(const [label,x,z,id,shots] of [
  ['across multiple blocks',34.812,30.34,5,[0,75,150,225,300]],
  ['over the waterfront rail',-33.1,-89.7,239,[0,58]]
]){
  test('Repeat shots '+label+' recover to a dry walkable street',()=>{
    const crowd=new Crowd(),p={x,y:0,z}
    crowd.tick(p,0)
    const c=crowd.all[id]
    for(let i=0;i<2200;i++){
      if(shots.includes(i)){
        assert.ok(crowd.fire(p,...aim(p,c)))
        assert.equal(crowd.shot.match?.person.id,id)
      }
      crowd.tick(p)
      assert.ok(c.joints.every(v=>Number.isFinite(v.x+v.y+v.z)))
    }
    assert.equal(c.mode,'walk')
    assert.ok(dry(c.x,c.z)&&c.path.length>0)
  })
}
