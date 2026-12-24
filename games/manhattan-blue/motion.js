import { start, near, ladders } from './layout.js'
import { spans, dry, safeGround } from './geography.js'
import { clearLine, reach } from './grapple.js'
export { target, clearLine } from './grapple.js'

export const step = 1/120
export const radius = .39
export const respawnDelay=3
// Measure downward speed after the winch, wall and ladder have acted. A hard
// landing hurts only once. A running landing on a roof can roll out some energy.
export function fallDamage(speed,roll=false){
  if(speed<=16)return 0
  if(speed>=30)return 100
  const severity=(speed-16)/14
  return Math.max(1,Math.round(100*severity*severity*(.8+.2*severity)*(roll?.56:1)))
}
const height=1.74, tiny=1e-5
const approach=(a,b,k)=>a+Math.max(-k,Math.min(k,b-a))
const overlaps=(x,z,b,r=radius)=>x>b.x0-r+tiny && x<b.x1+r-tiny && z>b.z0-r+tiny && z<b.z1+r-tiny
// Work in each deck's local coordinates. Clip both ends so the approach
// doesn't form an invisible wall extending across streets on either bank.
function bridgeFloor(p){
  let floor=-Infinity
  for(const road of spans){
    const {cos,sin,top,bottom,halfWidth,from,to}=road
    let s=road.along(p.x,p.z),t=road.across(p.x,p.z)
    if(s<from-radius||s>to+radius||Math.abs(t)>halfWidth+radius)continue
    if(p.y>=top-tiny)floor=top
    else if(p.y+height<=bottom+tiny && p.vy>0){
      if(p.y+height+p.vy*step>bottom){p.y=bottom-height;p.vy=0}
    }
    const push=(a,b,c,d)=>{
      const gapS=Math.min(s-a,b-s)+radius,gapT=Math.min(t-c,d-t)+radius
      if(gapS<=tiny||gapT<=tiny)return
      const end=gapS<gapT
      const dir=end?(s<(a+b)*.5?-1:1):(t<(c+d)*.5?-1:1)
      const nx=dir*(end?cos:sin),nz=dir*(end?sin:-cos)
      const depth=end?gapS:gapT
      p.x+=nx*depth;p.z+=nz*depth
      const speed=Math.min(0,p.vx*nx+p.vz*nz)
      p.vx-=nx*speed;p.vz-=nz*speed
      s=road.along(p.x,p.z);t=road.across(p.x,p.z)
    }
    if(p.y<top-tiny&&p.y+height>bottom+tiny)push(from,to,-halfWidth,halfWidth)
    for(const b of road.posts){
      if(p.y+height>b.bottom&&p.y<b.top)push(b.s0,b.s1,b.t0,b.t1)
    }
    // Guide runners past the tower trusses. Jumping clears the low handrail.
    if(p.y>=top-tiny && p.y<top+.86 && s>from+13 && s<to-13){
      const lane=Math.min(halfWidth-.25,road.clearance+Math.max(0,Math.min(Math.abs(s),Math.abs(s+road.span))-5)*.4)
      if(Math.abs(t)>lane-radius && Math.abs(t)<lane+radius+.36){
        const sign=Math.sign(t),delta=(lane-radius)*sign-t
        p.x+=sin*delta;p.z-=cos*delta
        const speed=Math.max(0,(p.vx*sin-p.vz*cos)*sign)*sign
        p.vx-=sin*speed;p.vz+=cos*speed
      }
    }
  }
  return floor
}

export class Runner {
  constructor(onEvent=()=>{}){
    this.onEvent=onEvent
    this.reset(true)
  }
  reset(home=false,point=start){
    if(home)this.safe={x:point.x,y:point.y,z:point.z}
    Object.assign(this,this.safe,{vx:0,vy:0,vz:0,rope:null,onGround:true,contact:null,
      coyote:.105,queued:0,wallTime:0,gripDelay:0,wall:null,climbing:false,mantle:0,
      hp:100,death:0,hurt:0,land:0,groundTime:0,foot:0,stepOffset:0,mode:'rest',hookGrace:0})
  }
  jump(){ if(!this.death)this.queued=.145 }
  attach(a){
    if(this.death || !a || this.rope || !clearLine(this,a))return false
    const length=Math.hypot(a.x-this.x,a.y-this.y-1.44,a.z-this.z)
    if(length>reach+.25 || length<2.5)return false
    this.rope={a,length,winch:0}
    this.mantle=0
    this.onEvent('hook')
    return true
  }
  release(){
    if(this.rope){
      this.rope=null
      this.onEvent('release')
    }
  }
  // Damped, unilateral cable. Taking up slack supplies energy on a street start.
  // Changes velocity only through integrated forces. S pays out the line.
  tension(dt,brake){
    const t=this.rope, a=t.a
    const x=a.x-this.x,y=a.y-this.y-1.44,z=a.z-this.z
    const d=Math.hypot(x,y,z)
    const surface=a.kind==='edge'||a.kind==='roof'
    if(d<(surface ? .38 : 1) || !clearLine(this,a)){this.release();return}
    const radial=(this.vx*x+this.vy*y+this.vz*z)/d
    const min=surface ? .55 : 6
    const take=brake?-5:Math.min(16,Math.max(0,(t.length-min)*2.1))
    t.winch=approach(t.winch,take,65*dt)
    t.length=Math.min(reach+2,Math.max(min-.1,t.length-t.winch*dt))
    const f=d>t.length-.04?Math.max(0,Math.min(96,(d-t.length)*165+(t.winch-radial)*19)):0
    this.vx+=f*x/d*dt
    this.vy+=f*y/d*dt
    this.vz+=f*z/d*dt
  }
  moveAxis(axis,speed,dt,controls,ladder) {
    const v=this[speed]
    if(!v)return
    const sign=Math.sign(v)
    const previous=this[axis]
    this[axis]+=v*dt
    for(const b of near(this.x,this.z)){
      if(b.top<=this.y+tiny || b.bottom>=this.y+height-tiny || !overlaps(this.x,this.z,b))continue
      // Thin fire-escape grates are one-way platforms. A player rising from
      // below can already overlap the grate when they turn at the jump apex.
      if(b.kind==='escape')continue
      const rise=b.top-this.y
      if(this.onGround && rise<.26){
        this.stepOffset-=rise
        this.y=b.top
        continue
      }
      const onFace=axis==='x'?'z':'x'
      const tangent=onFace==='z'?'vz':'vx'
      const limit=sign>0?b[axis+'0']-radius:b[axis+'1']+radius
      if((previous-limit)*sign>tiny)continue
      this[axis]=limit
      const push=controls[axis]*sign>.08
      const drive=Math.hypot(this.vx,this.vz)
      if(push && (!this.rope||this.onGround&&rise<=1.16) && !ladder && this.gripDelay<=0 && this.vy>-19 &&
         (rise<=1.16 && this.onGround && (controls.sprint||controls.hold||drive>6.9&&b.kind==='parapet')
           || rise<=2.25 && !this.onGround && controls.hold)){
        if(!this.mantle){
          this.mantle={b,axis,sign,v:Math.max(4,Math.abs(v)),vault:rise<=1.16}
          this.onEvent(this.mantle.vault?'vault':'mantle')
        }
      }
      if((b.kind==='wall'||b.kind==='house') && rise>1.2 && !ladder && !this.rope){
        if(!this.onGround && controls.sprint && drive>4 && Math.abs(this[tangent])>3.3 && this.wallTime<.76 && this.gripDelay<=0 && this.vy>-13){
          this.wall={axis,sign}
          this.wallTime+=dt
          this.vy=approach(this.vy,1.35,47*dt)
        }
        this.contact={axis,sign,time:.1}
      }
      this[speed]=0
    }
  }
  tick(c,dt=step){
    if(this.death>0){
      this.death-=dt
      if(this.death<1e-7){this.reset();this.onEvent('respawn')}
      return
    }
    this.hurt=Math.max(0,this.hurt-dt)
    if(!this.hurt && this.hp<100)this.hp=Math.min(100,this.hp+dt*9)
    this.wall=null
    this.land*=Math.exp(-12*dt)
    this.stepOffset*=Math.exp(-18*dt)
    this.gripDelay-=dt
    this.queued-=dt
    if(this.contact && (this.contact.time-=dt)<=0)this.contact=null
    if(this.onGround){this.coyote=.105;this.wallTime=0}
    else this.coyote-=dt
    let ladder
    for(const l of ladders) {
      if(!this.rope && this.y<l.top+.8 && Math.abs(this.z-l.z)<.92 && Math.abs(this.x-l.x)<.97 &&
        c.x*l.side<-.15 && c.hold && this.gripDelay<=0){ladder=l;break}
    }
    this.climbing=!!ladder
    const input=Math.hypot(c.x,c.z)
    const speed=c.sprint?12.8:7.1
    const gain=this.onGround?(input?47:62):15
    const along=this.vx*c.x+this.vz*c.z
    if(this.onGround && !this.rope){
      // Carry excess landing speed into a run instead of clamping it to walk speed.
      const k=along>speed?6:gain
      this.vx=approach(this.vx,c.x*speed,k*dt)
      this.vz=approach(this.vz,c.z*speed,k*dt)
    }else if(input){
      const accel=this.rope?7:along<speed?gain:1
      this.vx+=c.x*accel*dt
      this.vz+=c.z*accel*dt
    }
    if(this.rope?.a.kind==='edge'&&c.hold&&this.rope.a.y-this.y<2.24&&this.rope.length<3.5)this.release()
    if(this.queued>0 && !ladder && !this.mantle && (!this.rope||this.onGround)){
      if(this.coyote>0){
        this.vy=9.5;this.queued=0;this.coyote=-1;this.onGround=false
        this.onEvent('jump')
      }else if(this.contact && this.gripDelay<0 && this.wallTime>0){
        this.vy=8.65
        this['v'+this.contact.axis]=-this.contact.sign*7
        this.queued=0;this.gripDelay=.24;this.contact=null
        this.onEvent('kick')
      }
    }
    this.vy=Math.max(-43,this.vy-23.5*dt)
    if(this.rope)this.tension(dt,c.brake)
    if(ladder){
      this.queued=0
      this.vy=approach(this.vy,6.7,88*dt)
      this.vx=(ladder.x+ladder.side*.43-this.x)*12
      this.vz=(ladder.z-this.z)*9
      if(this.y>ladder.top-.04){
        this.vx=-ladder.side*6.9;this.vy=8
        this.gripDelay=.4
        this.onEvent('climb')
      }
    }
    if(this.mantle){
      const {axis,sign,b,v,vault}=this.mantle
      if(this.y>=b.top){
        this['v'+axis]=sign*v
        this.vy=vault?2.3:1.55
        this.mantle=0
      }else if(c[axis]*sign<-.1 || !overlaps(this.x,this.z,b,radius+.15))this.mantle=0
      else {
        this.vy=vault?7:6.7
        this['v'+axis]=sign*v
      }
    }
    const mag=Math.hypot(this.vx,this.vy,this.vz)
    if(mag>33){const f=33/mag;this.vx*=f;this.vy*=f;this.vz*=f}
    this.moveAxis('x','vx',dt,c,ladder)
    this.moveAxis('z','vz',dt,c,ladder)
    const deck=bridgeFloor(this)
    const lastY=this.y,grounded=this.onGround
    this.y+=this.vy*dt
    this.onGround=false
    const land=dry(this.x,this.z)
    let floor=Math.max(land?0:-Infinity,deck),support
    for(const b of near(this.x,this.z)){
      if(!overlaps(this.x,this.z,b))continue
      if(b.top>floor && lastY>=b.top-tiny && (this.y<=b.top || grounded&&b.kind==='tread'&&this.y-b.top<.25) && this.vy<=0){floor=b.top;support=b}
      if(this.vy>0 && lastY+height<=b.bottom+tiny && this.y+height>b.bottom && b.kind!=='escape'){
        this.y=b.bottom-height;this.vy=0;this.mantle=0
      }
    }
    if((this.y<=floor||support?.kind==='tread') && this.vy<=0){
      const impact=-this.vy
      this.y=floor;this.vy=0;this.onGround=true
      if(!grounded && impact>3){
        this.land=Math.min(.23,impact*.009)
        this.onEvent('land',impact)
        const roll=floor>2 && Math.hypot(this.vx,this.vz)>7
        const damage=fallDamage(impact,roll)
        if(damage){
          this.hp=Math.max(0,this.hp-damage)
          this.hurt=6
          if(!this.hp){
            // Stop before recording a checkpoint at the impact site.
            this.death=respawnDelay
            this.mode='dead'
            this.vx=this.vz=this.queued=this.mantle=this.land=this.stepOffset=0
            this.rope=this.contact=null
            this.climbing=false
            this.onEvent('death')
            return
          }
          this.onEvent('hurt',damage)
        }
      }
      this.groundTime+=dt
      this.foot+=Math.hypot(this.vx,this.vz)*dt
      if(this.foot>2.25){this.foot-=2.25;this.onEvent('step',floor)}
      const stable=deck===floor
        ?spans.some(r=>r.top===floor&&Math.abs(r.across(this.x,this.z))<r.halfWidth-1.4)
        :support?['wall','house','crown','pier'].includes(support.kind)&&overlaps(this.x,this.z,support,-1.1)
        :safeGround(this.x,this.z)
      if(!this.rope && this.groundTime>.2 && stable &&
          !near(this.x,this.z,1).some(b=>b.top>this.y && b.bottom<this.y+height && overlaps(this.x,this.z,b,.82))){
        this.safe={x:this.x,y:this.y,z:this.z}
      }
    }else this.groundTime=0
    this.mode=this.rope?'swing':ladder?'ladder':this.mantle?'mantle':this.wall?'wall':this.onGround?(input?'run':'rest'):'air'
    if(!Number.isFinite(this.x+this.y+this.z)||this.y< -2.5){
      this.reset()
      this.onEvent('recover')
    }
  }
}
