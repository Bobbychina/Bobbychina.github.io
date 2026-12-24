import {Vector3} from './vendor/three.module.min.js'
import {near} from './layout.js'
import {dry} from './geography.js'

// Joints shared by the walking pose, the constraint solver and the renderer.
// Coordinates are in metres. The two rows after the trunk are mirror images.
export const sides=[
  {sign:-1,hip:3,knee:4,ankle:5,shoulder:6,elbow:7,hand:8},
  {sign: 1,hip:9,knee:10,ankle:11,shoulder:12,elbow:13,hand:14}
]
export const skeleton=()=>Array.from({length:15},()=>new Vector3())
const radii=[.142,.155,.125,.09,.082,.075,.092,.069,.062,.09,.082,.075,.092,.069,.062]
const delta=new Vector3()
const lengths=[]
function bar(a,b,min,max=min){lengths.push([a,b,min,max])}
bar(0,1,.52);bar(1,2,.235);bar(0,2,.696,.755)
bar(3,9,.224);bar(6,12,.406)
bar(3,12,.609);bar(6,9,.609)
for(const {hip,knee,ankle,shoulder,elbow,hand} of sides){
  bar(hip,0,.112);bar(hip,1,.532);bar(0,shoulder,.558)
  bar(1,shoulder,.203);bar(2,shoulder,.305,.336)
  bar(hip,shoulder,.528)
  bar(hip,knee,.427);bar(knee,ankle,.427);bar(hip,ankle,.39,.852)
  bar(shoulder,elbow,.31);bar(elbow,hand,.297);bar(shoulder,hand,.26,.605)
  bar(elbow,1,.262,.513);bar(hand,1,.21,.81)
}
bar(4,10,.17,.76);bar(5,11,.15,1.28)

// Swing the opposite arm with each leg. The toe stays on the pavement on the
// back half of the stride, and the bent knee passes the hip on the way forward.
export function walkPose(j,x,y,z,angle,stride,scale,moving=1){
  const fx=Math.sin(angle),fz=Math.cos(angle)
  function place(i,r,h,f){
    j[i].set(x+scale*(fz*r+fx*f),y+h*scale,z+scale*(-fx*r+fz*f))
  }
  const cycle=Math.sin(stride)*moving,bob=.026*moving*Math.cos(2*stride)
  const sway=.023*cycle
  place(0,sway,.891+bob,0)
  place(1,-sway*.54,1.411+bob,.038)
  place(2,-sway*.6,1.646+bob,.065)
  for(const {sign:s,hip,knee,ankle,shoulder,elbow,hand} of sides){
    const reach=s*cycle,lift=Math.max(0,s*Math.cos(stride))*moving
    place(hip,sway+.112*s,.891+bob,.036*reach)
    const h=.08+.124*lift,travel=.303*reach
    const bend=Math.sqrt(Math.max(.001,.427**2-((.891+bob-h)**2+(travel-.036*reach)**2)*.25))
    place(knee,s*.116+sway*.6,(.891+bob+h)*.5+bend*reach*.28,travel*.55+bend)
    place(ankle,s*.114,h,travel)
    place(shoulder,s*.203-sway*.54,1.411+bob,.038-.046*reach)
    place(elbow,s*.249,1.118+bob+.024*reach*reach,-.028-.152*reach)
    place(hand,s*.229,.852+bob+.045*reach*reach,.077-.239*reach)
  }
  return j
}

export function launch(person,dx,dz,step){
  const j=person.joints
  if(!person.previous)person.previous=skeleton()
  for(let i=0;i<j.length;i++){
    // Off-centre impulse around the chest puts a twist into the shoulders.
    const lever=(j[i].y-j[0].y)/person.scale
    const spin=person.id%2?1:-1
    const speed=11.8+lever*6.1,side=spin*lever*3.6
    const up=7.05+lever*1.85+spin*(j[i].x-j[0].x)*3
    person.previous[i].set(j[i].x-step*(dx*speed+dz*side),j[i].y-step*up,j[i].z-step*(dz*speed-dx*side))
  }
  person.mode='ragdoll'
  person.age=0
}

// Resolve each sphere on the nearest face of a solid. Even a fast hand moves
// less than the diameter of a lamp in a 120 Hz step. Retain tangential motion.
function contact(a,prev,r,colliders,floor){
  if(a.y<floor+r){
    const vy=a.y-prev.y
    a.y=floor+r
    prev.y=a.y+Math.min(0,vy)*.18
    prev.x+=(a.x-prev.x)*.15
    prev.z+=(a.z-prev.z)*.15
  }
  for(const b of colliders){
    if(a.y>=b.top+r||a.y<=b.bottom-r||a.x<=b.x0-r||a.x>=b.x1+r||a.z<=b.z0-r||a.z>=b.z1+r)continue
    const dx=Math.min(a.x-b.x0,b.x1-a.x)
    const dy=Math.min(a.y-b.bottom,b.top-a.y)
    const dz=Math.min(a.z-b.z0,b.z1-a.z)
    const axis=dy<dx&&dy<dz?'y':dx<dz?'x':'z'
    const lo=axis==='y'?b.bottom:b[axis+'0'],hi=axis==='y'?b.top:b[axis+'1']
    const sign=a[axis]<(lo+hi)*.5?-1:1
    const vn=(a[axis]-prev[axis])*sign
    a[axis]=(sign<0?lo:hi)+sign*r
    prev[axis]=a[axis]+sign*Math.min(0,vn)*.2
  }
}
export function simulate(person,dt){
  const {joints:j,previous:old,scale}=person
  const colliders=near(j[0].x,j[0].z,1.7)
  const floor=person.ground
  for(let i=0;i<j.length;i++){
    const a=j[i]
    delta.subVectors(a,old[i]).multiplyScalar(.9975)
    old[i].copy(a)
    delta.y-=19*dt*dt
    a.add(delta)
  }
  for(let k=0;k<6;k++){
    for(const [i,h,lo,hi] of lengths){
      const a=j[i],b=j[h]
      delta.subVectors(a,b)
      const d=delta.length()
      if(d<1e-6||d>=lo*scale&&d<=hi*scale)continue
      delta.multiplyScalar(.5*(1-scale*(d<lo*scale?lo:hi)/d))
      a.sub(delta);b.add(delta)
    }
    for(let i=0;i<j.length;i++)contact(j[i],old[i],radii[i]*scale,colliders,floor)
  }
  if(!dry(j[0].x,j[0].z))person.age=2.5
}
