import { anchors, solids, grid } from './layout.js'
import { spans, bridge } from './geography.js'

// Clip an open segment against an axis-aligned box in either coordinate space.
// A contact on the endpoint itself must not block the cord.
function cuts(x,y,z,dx,dy,dz,x0,x1,y0,y1,z0,z1){
  const a=(x0-x)*dx,b=(x1-x)*dx,c=(y0-y)*dy,d=(y1-y)*dy,e=(z0-z)*dz,f=(z1-z)*dz
  return Math.max(.00001,Math.min(a,b),Math.min(c,d),Math.min(e,f)) <
    Math.min(.99999,Math.max(a,b),Math.max(c,d),Math.max(e,f))
}
const inverse=d=>1/(d||1e-10)
export function clearLine(p,a){
  const y=p.y+1.44,dx=a.x-p.x,dy=a.y-y,dz=a.z-p.z
  const ix=inverse(dx),iy=inverse(dy),iz=inverse(dz)
  for(const road of spans){
    const s=road.along(p.x,p.z),t=road.across(p.x,p.z)
    const ds=inverse(road.along(a.x,a.z)-s),dt=inverse(road.across(a.x,a.z)-t)
    if(cuts(s,y,t,ds,iy,dt,road.from,road.to,road.bottom,road.top,-road.halfWidth,road.halfWidth))return false
    for(const b of road.posts)if(cuts(s,y,t,ds,iy,dt,b.s0,b.s1,b.bottom,b.top,b.t0,b.t1))return false
  }
  const min=Math.min(y,a.y),max=Math.max(y,a.y)
  // Walk crossed cells, including neighbouring cells at diagonal corners.
  const count=Math.max(1,Math.ceil(Math.max(Math.abs(dx),Math.abs(dz))/8))
  let x0=Math.floor(p.x/10),z0=Math.floor(p.z/10)
  for(let j=1;j<=count;j++){
    const x1=Math.floor((p.x+dx*j/count)/10),z1=Math.floor((p.z+dz*j/count)/10)
    for(let x=Math.min(x0,x1);x<=Math.max(x0,x1);x++)
      for(let z=Math.min(z0,z1);z<=Math.max(z0,z1);z++){
        if(j>1&&x===x0&&z===z0)continue
        const list=grid.get(x*256+z)
        if(!list)continue
        for(const b of list){
          if(b.top<min||b.bottom>max||b.kind==='rail'||b.kind==='bench'||b.kind==='hydrant')continue
          if(cuts(p.x,y,p.z,ix,iy,iz,b.x0,b.x1,b.bottom,b.top,b.z0,b.z1))return false
        }
      }
    x0=x1;z0=z1
  }
  return true
}

const roofs=solids.filter(b=>['wall','house','clock','crown','pier'].includes(b.kind))
export const reach=112

// Horizontal ray/slab clipping leaves the position *along* the eave continuous.
// If the ray actually hits a roof plane, use that exact point, even downhill.
export function target(p,yaw,pitch,fov,aspect) {
  const sn=Math.sin(yaw),cs=Math.cos(yaw),sp=Math.sin(pitch),cp=Math.cos(pitch)
  const eye=p.y+1.63+(p.stepOffset||0)-(p.land||0)
  const dx=sn*cp,dz=-cs*cp,ix=inverse(dx),iz=inverse(dz)
  const tangent=Math.tan(fov*Math.PI/360)
  let best,score=Infinity
  function consider(a,weight){
    if(weight>=score)return
    const x=a.x-p.x,y=a.y-eye,z=a.z-p.z
    const flat=x*sn-z*cs,depth=flat*cp+y*sp
    const edge=depth*tangent
    if(depth<=0 || Math.abs(x*cs+z*sn)>edge*aspect*.98 || Math.abs(y*cp-flat*sp)>edge*.98)return
    const d=Math.hypot(x,y,z)
    if(d>=3&&d<=reach&&clearLine(p,a)){best=a;score=weight}
  }
  for(const b of roofs){
    if(p.x<b.x0-reach||p.x>b.x1+reach||p.z<b.z0-reach||p.z>b.z1+reach)continue
    const x0=(b.x0-p.x)*ix,x1=(b.x1-p.x)*ix,z0=(b.z0-p.z)*iz,z1=(b.z1-p.z)*iz
    const entry=Math.max(Math.min(x0,x1),Math.min(z0,z1))
    const exit=Math.min(Math.max(x0,x1),Math.max(z0,z1))
    if(exit<0 || entry>exit+1e-7 || entry>reach)continue
    const lip=b.kind==='wall'?.76:0
    if(sp<-.001){
      for(const h of lip?[b.top+lip,b.top]:[b.top]){
        const d=(h-eye)/sp
        if(d<Math.max(3,entry)||d>Math.min(reach,exit))continue
        const x=p.x+dx*d,z=p.z+dz*d
        const rim=Math.min(x-b.x0,b.x1-x,z-b.z0,b.z1-z)<.32
        if(lip&&rim!==(h>b.top))continue
        consider({x,y:h+.012,z,kind:rim?'edge':'roof'},d*.0001)
      }
    }
    if(entry<1)continue
    const height=b.top+lip
    const offset=height-(eye+entry*sp)
    const error=Math.abs(Math.atan2(height-eye,entry*cp)-pitch)
    if(offset>Math.min(7,1.8+entry*.14) || offset< -Math.min(3,.55+entry*.06) || error>.175)continue
    consider({x:p.x+entry*dx,y:height+.012,z:p.z+entry*dz,kind:'edge'},.015+error+entry*.00012)
  }
  // At deck height the cross-river cables are also continuous targets.
  // Project each visible cable segment onto the plane normal to the view ray.
  if(p.y>17&&sp>0 && score>.012)for(const road of spans){
    const along=road.along(p.x,p.z),across=road.across(p.x,p.z)
    if(Math.abs(across)>42||along<road.from-8||along>road.to+8)continue
    const stride=road===bridge?4:5
    const start=road===bridge?road.from:road.to
    const ds=road===bridge?stride:-stride
    const first=Math.max(0,Math.floor((along-start)/ds-reach/stride))
    for(const t of road===bridge?[-12.8,-5.56,5.56,12.8]:[-10,10]){
      for(let j=first;j<(along-start)/ds+reach/stride;j++){
        const s=start+j*ds
        if(s<road.from||s>road.to)break
        const h=road.cableHeight(s)
        const x=road.x+road.cos*s+road.sin*t-p.x,y=h-eye,z=road.z+road.sin*s-road.cos*t-p.z
        const vx=ds*road.cos,vy=road.cableHeight(s+ds)-h,vz=ds*road.sin
        const depth=x*dx+y*sp+z*dz,vd=vx*dx+vy*sp+vz*dz
        const u=Math.min(1,Math.max(0,(depth*vd-x*vx-y*vy-z*vz)/Math.max(.00001,vx*vx+vy*vy+vz*vz-vd*vd)))
        const d=depth+vd*u
        if(d<5||d>reach||y+vy*u<1.25)continue
        const miss=Math.hypot(x+vx*u-d*dx,y+vy*u-d*sp,z+vz*u-d*dz)/d
        if(miss<.046)consider({x:p.x+x+vx*u,y:h+vy*u,z:p.z+z+vz*u,kind:'cable'},.013+miss+d*.0001)
      }
    }
  }
  // Keep high masts useful as aim assist in open sky. A direct roof hit wins.
  for(const a of anchors){
    const x=a.x-p.x,y=a.y-p.y-1.44,z=a.z-p.z
    if(y<1||Math.abs(x)>73||Math.abs(z)>73)continue
    const d=Math.hypot(x,y,z)
    if(d<5||d>73)continue
    const flat=x*sn-z*cs,depth=flat*cp+y*sp
    if(depth<=0)continue
    const miss=Math.hypot(x*cs+z*sn,(y*cp-flat*sp)*.77)/depth
    if(miss<.46)consider(a,miss+d*.0016)
  }
  return best
}
