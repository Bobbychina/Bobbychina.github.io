import {Vector3} from './vendor/three.module.min.js'
import {blocks,ladders,solids,near} from './layout.js'
import {clearLine} from './grapple.js'
import {dry} from './geography.js'
import {sides,skeleton,walkPose,launch,simulate} from './ragdoll.js'
import {step} from './motion.js'

const clamp=(n,a,b)=>Math.min(b,Math.max(a,n))
const peopleRange=115,shotRange=68
export const visibleDistance=d=>d>=.62&&d<=108
const obstaclesAtStreetLevel=solids.filter(b=>b.bottom<2&&b.top>.14)
const gap=(x,z,b)=>Math.hypot(Math.max(0,b.x0-x,x-b.x1),Math.max(0,b.z0-z,z-b.z1))
function onPath(x,z){
  return !near(x,z).some(b=>b.bottom<2&&b.top>.14&&gap(x,z,b)<.33) && dry(x,z)
}

// Each route is tied to a real frontage. Trim paths around trees, ladders,
// street lights and hydrants, keeping both ends on the same pavement.
function footpaths(){
  const paths=[]
  function path(x,z,dx,dz,length,phase,ground=.078){
    const obstacles=obstaclesAtStreetLevel.filter(b=>gap(x+dx*length*.5,z+dz*length*.5,b)<length*.5+1)
    const blocked=(u,v)=>obstacles.some(b=>gap(u,v,b)<.44)||ladders.some(l=>Math.abs(l.x-u)<.42&&Math.abs(l.z-v)<.88)
    let from=0,longest=0,best=0
    for(let t=0;t<=length+.25;t+=.25){
      if(t>length || blocked(x+dx*t,z+dz*t)){
        if(t-.25-from>longest){longest=t-.25-from;best=from}
        from=t+.25
      }
    }
    if(longest>=9)paths.push({x:x+best*dx,z:z+best*dz,dx,dz,length:longest,phase,ground})
  }
  for(const [i,b] of blocks.entries()){
    if(i<4){
      const side=i%2?1:-1
      const x=side>0?b.x0:b.x1
      path(x-side*1.19,b.z0+.9,0,1,b.d-1.8,[.72,.34,.56,1.7][i])
      path(x-side*2.35,b.z0+.9,0,1,b.d-1.8,[1.67,1.16,.05,.32][i])
    }
    const north=i%2===0||i===5
    const z=north?b.z0-1.34:b.z1+1.34
    path(b.x0+.6,z,1,0,b.w-1.2,(i*.719+.26)%2)
    if(i>=4 && i%3!==2){
      const x=i%2?b.x1+1.18:b.x0-1.18
      path(x,b.z0+.8,0,1,b.d-1.6,(i*.818+1.05)%2)
    }
  }
  for(const [x,z] of [[-35,-91.7],[7,-92.1],[48,-92.2],[-310,-351],[-261,-352],[-194,-350]]){
    path(x,z,1,0,38,Math.abs(x*.17)%2,.026)
  }
  return paths
}
const paths=footpaths()
function pedestrian(path,id){
  const {x,z,dx,dz,length,phase,ground}=path
  const t=length*(phase<=1?phase:2-phase),dir=phase<1?1:-1
  return {path,id,t,dir,ground,x:x+t*dx,z:z+t*dz,angle:Math.atan2(dx*dir,dz*dir),
    mode:'walk',speed:1.18+id%7*.061,scale:.965+id%5*.024,stride:id*1.72,age:0,joints:skeleton()}
}
function turnToward(c,angle,dt){
  const diff=angle-c.angle
  c.angle+=clamp(Math.atan2(Math.sin(diff),Math.cos(diff)),-dt*7,dt*7)
}
function stroll(c,dt,visible){
  const path=c.path
  c.t+=dt*c.speed*c.dir
  if(c.t>=path.length||c.t<=0){
    c.dir=c.t<=0?1:-1
    c.t=clamp(c.t,0,path.length)
  }
  c.x=path.x+path.dx*c.t
  c.z=path.z+path.dz*c.t
  const angle=Math.atan2(path.dx*c.dir,path.dz*c.dir)
  const stride=dt*c.speed*4.93
  c.stride+=stride
  if(!visible){c.angle=angle;return}
  turnToward(c,angle,dt)
  walkPose(c.joints,c.x,c.ground,c.z,c.angle,c.stride,c.scale)
}

// A landing sometimes leaves a passer-by on the other side of a parked car.
// Find a short walkable route back to the sidewalk, then stand up and follow it.
function wayHome(c){
  const start=c.lastDry||c.joints[0]
  // A follow-up shot can carry someone across several blocks. Rejoin a
  // nearby pavement instead of pulling the body back to its original street.
  const distanceTo=p=>{
    const dx=start.x-p.x,dz=start.z-p.z
    const t=clamp(dx*p.dx+dz*p.dz,0,p.length)
    return Math.hypot(dx-p.dx*t,dz-p.dz*t)
  }
  const nearby=paths.map(path=>({path,d:distanceTo(path)})).filter(item=>item.d<17)
  nearby.sort((a,b)=>a.d-b.d)
  const candidates=nearby.slice(0,4).map(item=>item.path)
  if(distanceTo(c.path)<12)candidates.unshift(c.path)
  const queue=[],visited=new Set()
  const spacing=.48
  function push(u,v,parent){
    const key=u*256+v
    if(visited.has(key)||Math.max(Math.abs(u),Math.abs(v))>38)return
    visited.add(key)
    const x=start.x+u*spacing,z=start.z+v*spacing
    if(onPath(x,z))queue.push({u,v,x,z,parent})
  }
  for(let r=0;r<=6&&!queue.length;r++){
    for(let u=-r;u<=r;u++)for(let v=-r;v<=r;v++)push(u,v)
  }
  for(let i=0;candidates.length && i<queue.length;i++){
    const cur=queue[i],{u,v,x,z}=cur
    for(const p of candidates){
      const t=clamp((x-p.x)*p.dx+(z-p.z)*p.dz,0,p.length)
      const tx=p.x+p.dx*t,tz=p.z+p.dz*t
      if(Math.hypot(x-tx,z-tz)<.47){
        c.path=p;c.ground=p.ground;c.t=t
        const route=[{x:tx,z:tz}]
        for(let q=cur;q;q=q.parent)route.push(q)
        return route
      }
    }
    push(u+1,v,cur);push(u-1,v,cur);push(u,v+1,cur);push(u,v-1,cur)
  }
  // With no connected sidewalk in range, walk the longest open local strip.
  const {x,z}=queue[0]||start
  let path={x,z,dx:1,dz:0,length:0,ground:c.ground}
  for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){
    let length=0
    while(length<9 && onPath(x+dx*(length+.3),z+dz*(length+.3)))length+=.3
    if(length>path.length)path={x,z,dx,dz,length,ground:c.ground}
  }
  if(path.length<.6){
    const p=c.path
    return [{x:p.x+p.dx*c.t,z:p.z+p.dz*c.t}]
  }
  c.path=path;c.t=0;c.dir=1
  return [{x,z}]
}
function recover(c,dt){
  if(c.mode==='ragdoll'){
    simulate(c,dt)
    const hip=c.joints[0]
    if(onPath(hip.x,hip.z)){
      c.lastDry.x=hip.x;c.lastDry.z=hip.z
    }
    if(c.age<2.45 || c.age<3.5&&c.joints[0].y>2.1)return
    c.mode='rise';c.age=0
    c.route=wayHome(c)
    const point=c.route.pop()
    c.x=point.x;c.z=point.z
    walkPose(c.previous,c.x,c.ground,c.z,c.angle,0,c.scale,0)
  }else if(c.mode==='rise'){
    const t=clamp(c.age/.75,0,1)
    for(let i=0;i<c.joints.length;i++)c.joints[i].lerp(c.previous[i],Math.min(1,dt*12*t*t))
    if(t===1){c.mode=c.route.length?'return':'walk';c.stride=0}
  }else{
    const next=c.route.at(-1),dx=next.x-c.x,dz=next.z-c.z
    const d=Math.hypot(dx,dz),amount=Math.min(c.speed*dt,d)
    if(d>0){
      turnToward(c,Math.atan2(dx,dz),dt)
      c.x+=dx*amount/d;c.z+=dz*amount/d
    }
    if(d===amount)c.route.pop()
    c.stride+=amount*4.93
    walkPose(c.joints,c.x,c.ground,c.z,c.angle,c.stride,c.scale)
    if(!c.route.length){c.mode='walk';c.route=null}
  }
}

const eye=new Vector3(),ray=new Vector3(),difference=new Vector3()
function sight(p,yaw,pitch){
  eye.set(p.x,p.y+1.63+(p.stepOffset||0)-(p.land||0),p.z)
  ray.set(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),-Math.cos(yaw)*Math.cos(pitch))
}
function visible(point){
  return point.y>=0 && clearLine({x:eye.x,y:eye.y-1.44,z:eye.z},point)
}
const targets=[1,0,2,...sides.flatMap(s=>[s.knee,s.elbow,s.ankle])]
export class Crowd{
  constructor(){
    this.all=paths.map(pedestrian)
    this.active=[]
    this.enabled=true
    this.shot=null
  }
  tick(p,dt=step){
    if(this.shot && (this.shot.age+=dt)>.36)this.shot=null
    this.active.length=0
    if(!this.enabled)return
    for(const c of this.all){
      const pos=c.mode==='walk'?c:c.joints[0]
      const show=(p.x-pos.x)**2+(p.z-pos.z)**2<peopleRange**2
      if(c.mode==='walk')stroll(c,dt,show)
      else if(dt>0){c.age+=dt;recover(c,dt)}
      if(show)this.active.push(c)
    }
  }
  // Only snap a small margin around a visible body. Resolve the closest
  // intersection, including a second hit on an airborne target.
  pick(p,yaw,pitch){
    sight(p,yaw,pitch)
    let best=null,depth=shotRange
    for(const c of this.active){
      if(!visibleDistance(c.joints[1].distanceTo(eye)))continue
      for(const i of targets){
        const pos=c.joints[i]
        difference.subVectors(pos,eye)
        const t=difference.dot(ray)
        if(t<.25 || t>depth)continue
        const r=(i<2?.33:.215)+t*.009
        if(difference.lengthSq()-t*t>r*r||!visible(pos))continue
        // A shoulder or head close to the reticle must not attract a shot
        // whose actual sightline ends on a car or wall.
        if(!visible(difference.copy(eye).addScaledVector(ray,t-.12)))continue
        depth=t;best={person:c,joint:i}
      }
    }
    return best
  }
  fire(p,yaw,pitch){
    if(this.shot||p.death||!this.enabled)return false
    const match=this.pick(p,yaw,pitch)
    let end
    if(match){
      const {person:c,joint}=match
      end=c.joints[joint].clone()
      const dx=end.x-p.x,dz=end.z-p.z,d=Math.hypot(dx,dz)
      if(c.mode!=='ragdoll')c.lastDry={x:c.x,z:c.z}
      launch(c,d>.01?dx/d:Math.sin(yaw),d>.01?dz/d:-Math.cos(yaw),step)
    }else{
      let lo=0,hi=shotRange
      end=new Vector3()
      for(let i=0;i<10;i++){
        const t=(lo+hi)*.5
        if(visible(end.copy(eye).addScaledVector(ray,t)))lo=t
        else hi=t
      }
      end.copy(eye).addScaledVector(ray,lo)
    }
    this.shot={age:0,end,match}
    return true
  }
  snapshot(){
    return this.active.map(c=>{
      const {x,y,z}=c.joints[1]
      return {id:c.id,x,y,z,mode:c.mode,age:c.mode==='walk'?0:c.age}
    })
  }
}
