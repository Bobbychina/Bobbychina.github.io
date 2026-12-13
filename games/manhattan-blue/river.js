import {Batch,mat,random} from './geometry.js'
import {bridge} from './layout.js'

export function manhattanBridge(){
  const g=new Batch()
  const {z,deck:H,height:T,span:L}=bridge
  const steel=0x506e8c,edge=0x8da1ae,dark=0x2e465e,pale=0x9aa7af
  // s follows the deck southeast to Brooklyn. t is transverse.
  const A=bridge.cos,B=bridge.sin,angle=Math.atan2(B,A)
  const p=(s,y,t)=>[s*A+t*B,y,z+s*B-t*A]
  const box=(s,y,t,w,h,d,c,k=mat.steel)=>g.box(...p(s,y,t),w,h,d,c,k,angle)
  const beam=(a,b,w,c,d=w)=>g.rod(p(...a),p(...b),w,c,mat.steel,d)
  const bulb=(s,y,t,w,c=0xffcf8e)=>box(s,y,t,w,w,w,c,mat.lamp)
  function tower(s){
    box(s,.5,0,13,5.2,35,0x766758,mat.brick)
    box(s,3.53,0,13.7,.8,35.7,0x998470,mat.concrete)
    for(const side of [-1,1]){
      for(let i=-5;i<6;i++){
        box(s+6.57*side,1.63,i*2.99,.22,3.3,.4,0x918471,mat.concrete)
      }
      const ext=side*12.8,inside=side*5.55
      for(const t of [ext,inside]){
        box(s,5.7,t,8,4.1,4.45,0xab9270,mat.concrete)
        box(s,7.8,t,8.35,.48,4.74,0xbfa88f)
        box(s,8.45,t,6.8,.9,3.8,steel)
        box(s,42,t,4.8,67,1.7,steel)
        for(const a of [-1,1]){
          box(s+2.38*a,42,t,.32,67,2.04,edge)
          box(s+2.56*a,42,t,.12,67,1.24,dark)
          for(let j=9;j<74;j+=1.5){
            beam([s-2.35,j,t+.87*a],[s+2.35,j+1.5,t+.87*a],.16,dark)
          }
          for(const u of [-.76,.76])box(s+2.59*a,42,t+u,.08,67,.12,pale)
        }
        for(let j=9;j<75;j+=5.5)box(s,j,t,5.65,.42,2.16,edge)
        box(s,T-2,t,6.6,4.25,3.24,steel)
        box(s,T+.48,t,5.1,.63,3.7,edge)
        box(s,T+1.22,t,2.15,1.3,1.8,steel)
        const [x,y,zz]=p(s,T+1.8,t)
        g.tube(x,y,zz,1,.92,steel,mat.steel,12,.6)
        g.tube(x,y+.92,zz,.62,.34,edge,mat.steel,12,.08)
        bulb(s,T+3.26,t,.5,0xff7554)
      }
      for(const [low,high,count] of [[9,H-4,3],[H+4,T-5,6]]){
        for(let j=0;j<count;j++){
          const bottom=low+(high-low)*j/count,top=low+(high-low)*(j+1)/count
          box(s,bottom,side*9.2,3.78,.55,6.85,steel)
          for(const q of [-1.92,1.92]){
            beam([s+q,bottom,inside],[s+q,top,ext],.52,edge,.5)
            beam([s+q,bottom,ext],[s+q,top,inside],.52,steel,.5)
            box(s+q,(bottom+top)/2,side*9.15,.75,1.08,1.06,dark)
          }
        }
      }
    }
    for(const top of [H-5,T-4.2]){
      box(s,top+1.12,0,5.6,2.3,29,steel)
      box(s,top+2.26,0,6.8,.39,30.1,pale)
      box(s,top-.05,0,6.12,.45,29,edge)
      for(const q of [-2.58,2.58]){
        for(let j=-14;j<14;j+=1.4){
          beam([s+q,j%2?top:top+.2,j],[s+q,top+2,j+1.36],.24,dark)
          beam([s+q,top+2,j],[s+q,top,j+1.36],.17,pale)
        }
        for(let side of [-1,1])for(let j=0;j<10;j++){
          const arch=u=>[s+q,top-7.9+7.65*Math.sin(u*Math.PI*.05),side*5.28*Math.cos(u*Math.PI*.05)]
          beam(arch(j),arch(j+1),.68,edge)
          if(j>1)beam(arch(j),[s+q,top,arch(j)[2]],.18,dark)
        }
      }
    }
    box(s,H+3.83,0,6.33,.75,30,steel)
    for(let y of [H+5.14,T-.5]){
      box(s,y,0,6,.15,31,pale)
      for(let j=-15;j<=15;j++)box(s+2.87,y+.53,j,.078,1.1,.09,pale)
      box(s+2.87,y+1.05,0,.09,.09,30,pale)
    }
  }
  tower(0);tower(-L)
  const start=-L-180,end=182
  box((start+end)/2,H,0,end-start,3.3,29,dark)
  for(let t=-14;t<=14;t+=4)box((start+end)/2,H-1.75,t,end-start,.87,.47,steel)
  for(let s=start;s<end;s+=4.5)box(s,H-1.6,0,.42,1.25,30,steel)
  for(const side of [-1,1]){
    const t=side*14.55, count=150, step=(end-start)/count
    for(const y of [H-1.73,H+1.55,H+3.72])box((start+end)/2,y,t,end-start,.45,1.3,edge)
    for(let j=0;j<count;j++){
      const u=start+j*step
      beam([u,j%2?H-1.67:H+1.6,t],[u+step,j%2?H+1.6:H-1.67,t],.32,pale)
      box(u,H+2.5,t,.21,2.45,.27,edge)
      if(j%3===0){
        box(u,H+5,t,.19,3,.19,dark)
        bulb(u,H+6.5,t,.42)
      }
    }
    for(const cord of [5.56,12.8]){
      const y=s=>{
        if(s>0||s<-L){
          const u=(s>0?s:-s-L)/180
          return T+.3-38*u*(2-u)
        }
        return T+.3-38*4*(-s/L)*(1+s/L)
      }
      const t=side*cord
      for(let s=start;s<end;s+=4){
        beam([s,y(s),t],[s+4,y(s+4),t],.53,steel)
        beam([s,y(s)+.37,t],[s+4,y(s+4)+.37,t],.094,pale)
        if(y(s)>H+4.3)beam([s,H+3.4,t],[s,y(s),t],.135,edge)
        if(s%12===0)bulb(s,y(s)+.57,t,.47,0xffdfaa)
      }
    }
  }
  return g
}

function brooklynBridge(g){
  const P=(s,y,t)=>[-218-.9*s+.436*t,y,-40-.436*s-.9*t]
  const box=(s,y,t,w,h,d,c)=>g.box(...P(s,y,t),w,h,d,c,mat.concrete,.451)
  const wire=(a,b,r)=>g.rod(P(...a),P(...b),r,0x695c5a)
  const stone=0xb29177
  box(70,20,0,610,3,21,0x61535a)
  for(const s of [0,235]){
    box(s,5,0,14,14,37,0x887465)
    for(const i of [-1,0,1])box(s,28,i*14,9,35,5.7,stone)
    for(const t of [-7,7])for(let j=0;j<10;j++){
      box(s,42+j*.76,t+4.5-j*.37,9,.9,1+j*.8,stone)
      box(s,42+j*.76,t-4.5+j*.37,9,.9,1+j*.8,stone)
    }
    box(s,51,0,9.7,5,33.2,stone)
    box(s,54,0,10.3,.9,34,0xc9ab87)
    box(s,57.3,0,.22,7,.22,0xbdb3a1)
    for(const t of [-11,11])for(let j=-64;j<=64;j+=5)wire([s,53,t],[s+j,21,t],.17)
  }
  for(const t of [-10,10]){
    const f=x=>23+31*Math.pow(Math.cos(Math.PI*x/235),2)
    for(let x=-110;x<351;x+=5){
      wire([x,f(x),t],[x+5,f(x+5),t],.5)
      wire([x,f(x),t],[x,20,t],.18)
    }
  }
}
export function skyline(){
  const g=new Batch(),r=random(9287)
  const city=(x,y,z,w,h,d,c=0x374c62)=>g.box(x,y+h/2,z,w,h,d,c,mat.skyline)
  // Downtown wraps west of the park. The taller, more distant cluster is Midtown.
  for(let row=0;row<4;row++){
    for(let j=0;j<103;j++){
      const theta=-2.36+j*.039
      const dist=535+row*89+r()*38+Math.cos(theta)*185
      const x=Math.sin(theta)*dist,z=-Math.cos(theta)*dist
      if(Math.abs(x)<21 && z< -450 || x< -270 && x> -488 && Math.abs(z/x-.447)<.074)continue
      const peak=Math.pow(Math.max(0,Math.cos((theta+1.25)*1.9)),8)
      const mid=Math.exp(-theta*theta*7)
      const h=8+r()*19+row*7+r()*(row*15)*(peak*2+mid*1.45+.22)
      const w=12+r()*20,d=12+r()*21,c=[0x303f56,0x536780,0x54637b,0x39485d,0x584957][j%5]
      city(x,-2,z,w,h,d,c)
      if(j%3)city(x,h-2,z,w*.65,h*.16,d*.6,c)
      if(j%4===1)city(x,h-2,z,1.1,h*.34,1.1,c)
    }
  }
  // One World Trade Center, triangular chamfers and a split spire.
  const fx=-367,fz=-164
  city(fx,0,fz,36,41,36)
  for(let i=0;i<4;i++){
    const point=(index,h,r,turn)=>[fx+r*Math.sin(index*Math.PI/2+turn),h,fz+r*Math.cos(index*Math.PI/2+turn)]
    const base=j=>point(j,40,26,.785),top=j=>point(j,193,17,0)
    g.face(base(i),base(i+1),top(i+1),top(i+1),0x5a7894,mat.skyline)
    g.face(base(i),top(i+1),top(i),top(i),0x293f65,mat.skyline)
  }
  city(fx,193,fz,19,6,19)
  for(let j=0;j<3;j++)city(fx,199+12*j,fz,2.5-j,14,2.5-j)
  g.box(fx,237,fz,1.35,2,1.35,0xff7a46,mat.lamp)
  for(const [x,z,h,w] of [[-430,-258,131,31],[-452,-227,147,23],[-428,-156,121,30],[-406,-323,109,30],[-510,-355,137,26],[-395,-104,100,27]]){
    city(x,0,z,w,h,w)
    city(x,h,z,w*.74,7,w*.68)
    city(x,h+7,z,w*.32,8,w*.26)
  }
  // Empire State Building sightline under the lower arch.
  const tiers=[[0,46,98],[97,30,28],[125,20,10],[135,14,6],[141,7,12],[153,1.8,13]]
  for(const [y,w,h] of tiers)city(0,y,-1030,w,h,w,0x867869)
  g.box(0,145,-1030,6,15,6,0xffddac,mat.lamp)
  g.box(0,161,-1030,2,13,2,0xc29e79,mat.lamp)
  brooklynBridge(g)
  return g
}
