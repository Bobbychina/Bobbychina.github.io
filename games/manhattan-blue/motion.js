import { start, limits, anchors, solids, near, ladders, bridge, deckBottom, deckTop, transverse } from './layout.js'

export const step = 1/120
export const radius = .39
const height=1.74, tiny=1e-5
const approach=(a,b,k)=>a+Math.max(-k,Math.min(k,b-a))
const overlaps=(x,z,b,r=radius)=>x>b.x0-r+tiny && x<b.x1+r-tiny && z>b.z0-r+tiny && z<b.z1+r-tiny
const opaque=solids.filter(b=>!['rail','hydrant','bench'].includes(b.kind))

// Intersect the finite cord segment, not a ray extending past its endpoint.
export function clearLine(p,a) {
  const y=p.y+1.44, dx=a.x-p.x,dy=a.y-y,dz=a.z-p.z
  const ix=1/(dx||1e-9),iy=1/(dy||1e-9),iz=1/(dz||1e-9)
  // Clip the cable against the diagonal bridge deck in local bridge space.
  const startT=transverse(p.x,p.z),endT=transverse(a.x,a.z)
  const above=dy>0?(deckTop-y)*iy:(deckBottom-y)*iy
  const below=dy>0?(deckBottom-y)*iy:(deckTop-y)*iy
  if(below<1 && above>0){
    const lo=startT+(endT-startT)*Math.max(0,below)
    const hi=startT+(endT-startT)*Math.min(1,above)
    if(Math.min(lo,hi)<bridge.halfWidth && Math.max(lo,hi)>-bridge.halfWidth)return false
  }
  for(const b of opaque){
    if(Math.min(y,a.y)>b.top || Math.max(y,a.y)<b.bottom)continue
    const x0=(b.x0-p.x)*ix,x1=(b.x1-p.x)*ix
    const z0=(b.z0-p.z)*iz,z1=(b.z1-p.z)*iz
    const y0=(b.bottom-y)*iy,y1=(b.top-y)*iy
    if(Math.max(.001, Math.min(x0,x1),Math.min(y0,y1),Math.min(z0,z1)) <
       Math.min(.998, Math.max(x0,x1),Math.max(y0,y1),Math.max(z0,z1)))return false
  }
  return true
}

export function target(p,yaw,pitch,fov,aspect) {
  const sn=Math.sin(yaw),cs=Math.cos(yaw),sp=Math.sin(pitch),cp=Math.cos(pitch)
  let best,score=Infinity
  for(const a of anchors){
    const x=a.x-p.x,y=a.y-p.y-1.44,z=a.z-p.z,d=Math.hypot(x,y,z)
    if(y<1 || d<5 || d>73)continue
    const flat=x*sn-z*cs,depth=flat*cp+y*sp
    if(depth<=0)continue
    const edge=depth*Math.tan(fov*Math.PI/360)
    const u=(x*cs+z*sn)/edge/aspect,v=(y*cp-flat*sp)/edge
    if(Math.abs(u)>.975 || Math.abs(v)>.975)continue
    const cost=Math.hypot(u*aspect,v*.77)+d*.007
    if(cost<score && clearLine(p,a)){best=a;score=cost}
  }
  return best
}

export class Runner {
  constructor(onEvent=()=>{}){
    this.onEvent=onEvent
    this.reset(true)
  }
  reset(home=false){
    if(home)this.safe={...start}
    Object.assign(this,this.safe,{vx:0,vy:0,vz:0,rope:null,onGround:true,contact:null,
      coyote:.105,queued:0,wallTime:0,gripDelay:0,wall:null,climbing:false,mantle:0,
      land:0,groundTime:0,foot:0,stepOffset:0,mode:'rest',hookGrace:0})
  }
  jump(){ this.queued=.145 }
  attach(a){
    if(!a || this.rope || !clearLine(this,a))return false
    const length=Math.hypot(a.x-this.x,a.y-this.y-1.44,a.z-this.z)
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
    if(d<1 || !clearLine(this,a)){this.release();return}
    const radial=(this.vx*x+this.vy*y+this.vz*z)/d
    const take=brake?-5:Math.min(16,Math.max(0,(t.length-6)*2.1))
    t.winch=approach(t.winch,take,65*dt)
    t.length=Math.min(76,Math.max(5.9,t.length-t.winch*dt))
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
      if(push && !this.rope && !ladder && this.gripDelay<=0 && this.vy>-19 &&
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
    if(this.queued>0 && !ladder && !this.mantle && !this.rope){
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
    const offset=transverse(this.x,this.z)
    const overlap=bridge.halfWidth+radius-Math.abs(offset)
    if(overlap>0 && this.y<deckTop && this.y+height>deckBottom){
      const k=Math.sign(offset)*overlap
      this.x+=bridge.sin*k;this.z-=bridge.cos*k
      const speed=this.vx*bridge.sin-this.vz*bridge.cos
      this.vx-=bridge.sin*speed;this.vz+=bridge.cos*speed
    }
    const lastY=this.y,grounded=this.onGround
    this.y+=this.vy*dt
    this.onGround=false
    let floor=0,support
    if(overlap>0 && lastY>=deckTop && this.y<=deckTop)floor=deckTop
    if(overlap>0 && lastY+height<=deckBottom && this.y+height>deckBottom){
      this.y=deckBottom-height;this.vy=0
    }
    for(const b of near(this.x,this.z)){
      if(!overlaps(this.x,this.z,b))continue
      if(b.top>floor && lastY>=b.top-tiny && this.y<=b.top && this.vy<=0){floor=b.top;support=b}
      if(this.vy>0 && lastY+height<=b.bottom+tiny && this.y+height>b.bottom && b.kind!=='escape'){
        this.y=b.bottom-height;this.vy=0;this.mantle=0
      }
    }
    if(this.y<=floor && this.vy<=0){
      if(!grounded && this.vy<-3){
        this.land=Math.min(.23,-this.vy*.009)
        this.onEvent('land',-this.vy)
      }
      this.y=floor;this.vy=0;this.onGround=true
      this.groundTime+=dt
      this.foot+=Math.hypot(this.vx,this.vz)*dt
      if(this.foot>2.25){this.foot-=2.25;this.onEvent('step',floor)}
      if(!this.rope && this.groundTime>.2 && this.z>limits.north+1 && this.z<limits.south-1 && this.x>limits.west+1 && this.x<limits.east-1 && (!support || ['wall','house'].includes(support.kind) && overlaps(this.x,this.z,support,-1.1)) &&
          !near(this.x,this.z,1).some(b=>b.top>this.y && b.bottom<this.y+height && overlaps(this.x,this.z,b,.82))){
        this.safe={x:this.x,y:this.y,z:this.z}
      }
    }else this.groundTime=0
    this.mode=this.rope?'swing':ladder?'ladder':this.mantle?'mantle':this.wall?'wall':this.onGround?(input?'run':'rest'):'air'
    if(!Number.isFinite(this.x+this.y+this.z)||this.z<limits.north||this.x<limits.west||this.x>limits.east||this.z>limits.south){
      this.reset()
    }
  }
}
