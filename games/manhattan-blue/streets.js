import {Batch,mat,random,plus} from './geometry.js'
import {blocks,props,ladders,streets,cross} from './layout.js'
import {banks,landings} from './geography.js'
import {sash,store,sign} from './materials.js'
const metal=0x34404a, iron=0x242b37, zinc=0x899298, stone=0xb6a090, brass=0xd2954e
const walls=[0xb35b44,0x985542,0xb97051,0x805347]
export function warehouse(b,index){
  const g=new Batch(),r=random(index*1457+74)
  const {x,z,w,d,h,style}=b
  const wall=b.zone==='tower'?[0xc5a680,0x917264,0xbca78b,0x786462][style]:
    b.zone==='loft'?[0xa45942,0xb47853,0x8f5145,0xb0916d][style]:walls[style]
  g.box(x,h/2-.12,z,w,h-.24,d,wall,mat.brick)
  g.box(x,h-.13,z,w+.12,.25,d+.12,0x555962,mat.roof)
  const rows=Math.max(2,Math.round((h-4.9)/3.4))
  const dy=(h-4.9)/rows
  for(let side=0;side<4;side++){
    const a=side*Math.PI/2,dx=Math.cos(a),dz=Math.sin(a)
    const len=side%2?d:w,depth=side%2?w:d
    const at=(u,v,o)=>[x+u*dx-dz*(depth/2+o),v,z+u*dz+dx*(depth/2+o)]
    const box=(u,v,o,W,H,D,c,t=0)=>g.box(...at(u,v,o),W,H,D,c,t,a)
    const panel=(u,v,o,W,H,k,tex)=>g.plane(...at(u,v,o),W,H,a,0xffffff,k,tex)
    const cols=Math.max(3,Math.round(len/(b.zone==='tower'?3.7:style===1?2.88:3.36)))
    const dw=(len-.7)/cols
    const detail=!b.zone&&Math.hypot(x,z)<82
    if(b.zone==='tower'){
      box(0,h-1.5,.25,len+.8,.9,.58,0xaf956d,mat.concrete)
      for(let v=9;v<h-3;v+=13.6)box(0,v,.11,len,.32,.38,stone,mat.concrete)
    }
    if(b.zone==='loft'&&side%2===0&&index%3!==1){
      for(let i=-1;i<=1;i++){
        box(i*1.8,4.29,.61,.058,.78,1.2,iron)
        const u=i*1.8
        g.tube(...at(u,3.46,1.11),.17,.16,0xb63a24,mat.lamp,12,.31)
        g.tube(...at(u,3.62,1.11),.31,.28,0xd5442b,mat.lamp,12)
        g.tube(...at(u,3.9,1.11),.31,.16,0xb63825,mat.lamp,12,.17)
        for(const v of [3.44,4.05])g.tube(...at(u,v,1.11),.17,.08,brass)
        g.tube(...at(u,3.27,1.11),.042,.17,0xc88333)
      }
    }
    for(const [y,o,H,D,col] of [[.32,.05,.64,.16,0x675f5f],[4.47,.095,.19,.32,stone],[4.7,.12,.24,.4,0x655252],[h-.85,.08,.24,.25,0x6c4740],[h-.48,.16,.24,.38,0x514548],[h-.23,.22,.28,.47,0x95745d]]){
      box(0,y,o,len+.22,H,D,col,mat.concrete)
    }
    for(let i=0;i<=cols;i++){
      const u=-len/2+.35+dw*i
      if(i%2===0 || style===1 || i===cols){
        box(u,h*.5,.07,.54,h-.5,.2,wall,mat.brick)
        box(u,2.15,.11,.68,4.3,.26,0x786561,mat.concrete)
        box(u,4.27,.18,.79,.26,.38,stone)
        box(u,h-1.07,.14,.72,.29,.24,0x79584b)
      }
      if(i===cols)continue
      const mid=u+dw/2
      const ww=dw*(style===3?.71:style===1?.55:.64),hh=dy*.685
      for(let j=0;j<rows;j++){
        const y=4.67+dy*(j+.45)
        const k=r()<(j===0?.26:.18)?22+Math.floor(r()*10):Math.floor(r()*22)
        if(b.zone)g.plane(...at(mid,y,.023),ww+.19,hh+.19,a,0x473739)
        else box(mid,y,.027,ww+.17,hh+.16,.09,0x453535)
        panel(mid,y,.081,ww,hh,mat.glass,sash(k))
        if(b.zone)g.plane(...at(mid,y-hh/2-.067,.092),ww+.36,.155,a,style===1?0x786861:stone,mat.concrete)
        else box(mid,y-hh/2-.067,.13,ww+.36,.155,.36,style===1?0x786861:stone,mat.concrete)
        if(detail){
          box(mid,y+hh/2+.1,.11,ww+.31,.21,.23,style===2?stone:0x804f40,mat.brick)
          if(style===0||style===2){
            box(mid,y,.123,.058,hh,.118,iron)
            box(mid,y,.119,ww,.064,.1,iron)
          }
          if(k===2 || k===17){
            box(mid,y-hh*.5+.243,.294,.76,.38,.53,zinc,mat.steel)
            box(mid,y-hh*.5+.24,.566,.63,.25,.035,metal)
            for(let f=0;f<4;f++)box(mid,y-hh*.5+.155+.052*f,.59,.59,.016,.04,0x8b9193)
          }
        }
      }
    }
    const bays=Math.max(1,Math.floor(cols/2))
    const unit=(len-.72)/bays
    for(let i=0;i<bays;i++){
      const mid=unit*(i+.5)-len/2+.36
      const shutter=(i+index+side)%5===3&&!(b.zone==='loft'&&i===0)
      box(mid,2.12,.18,unit-.5,4.14,.18,iron)
      if(shutter){
        box(mid,1.76,.28,unit-.96,3.45,.13,0x4c5259,mat.steel)
        for(let j=0;j<21;j++)box(mid,.28+.154*j,.356,unit-1,.036,.036,metal)
      }else{
        panel(mid,1.8,.293,unit-.88,3.12,mat.atlas,store((index+side+i)%8))
        for(let f=-1;f<=1;f++)box(mid+f*(unit-.8)*.3,1.8,.322,.061,3.1,.087,iron)
        box(mid,.23,.31,unit-.75,.38,.14,0x35323a)
        box(mid,3.36,.31,unit-.84,.052,.18,0xffca84,mat.lamp)
      }
      if(i%2===0){
        panel(mid,3.87,.289,unit-.61,.66,mat.sign,sign(b.zone==='loft'&&i===0&&side%2===0&&index%3!==1 ? 60+(index+side+Math.floor(index/7))%4 : b.shop??index))
      }else{
        const awning=[0x244740,0x863f31,0x313947,0x3b3940][style]
        g.face(at(mid-unit*.46,3.55,1.22),at(mid+unit*.46,3.55,1.22),at(mid+unit*.46,4.15,.21),at(mid-unit*.46,4.15,.21),awning)
        box(mid,3.43,1.19,unit*.925,.265,.09,awning)
        box(mid,3.32,1.25,unit*.92,.033,.07,stone)
      }
    }
    for(const signSide of [-1,1]){
      const u=signSide*(len/2-.43)
      box(u,h/2,.22,.125,h,.14,metal,mat.steel)
      for(let j=2.8;j<h;j+=3.6)box(u,j,.23,.22,.087,.22,zinc)
      box(u,3.23,.44,.12,.1,.58,metal)
      box(u,3.08,.68,.24,.31,.23,0xffbe73,mat.lamp)
      box(u,3.25,.68,.4,.115,.38,iron)
    }
    if(detail){
      for(let j=0;j<cols*3;j++)box((j+.5)*len/(cols*3)-len/2,h-.66,.19,.22,.23,.25,0x64504a)
    }
  }
  return g
}

export function rooftop(g,o){
  const {kind,x,y,z,w,h,d,extra:s}=o
  const box=(a,b,c,W,H,D,col,t=0)=>g.box(x+a,y+b,z+c,W,H,D,col,t)
  const rod=(a,b,r,c)=>g.rod(plus([x,y,z],a),plus([x,y,z],b),r,c,mat.steel)
  if(kind==='skylight'){
    box(0,.26,0,w,.52,d,metal,mat.steel)
    for(const side of [-1,1]){
      const edge=(u,v)=>[x+side*w*.5*u,y+1.05-u*.53,z+v*d]
      g.face(edge(0,-.5),edge(1,-.5),edge(1,.5),edge(0,.5),0x8694a0,mat.steel)
      for(let i=-3;i<=3;i++)g.rod(edge(0,i/6),edge(1,i/6),.08,iron)
    }
    box(0,1.05,0,.11,.09,d,metal)
  }else if(kind==='crown'){
    box(0,4.5,0,w,9,d,0x9d8973,mat.concrete)
    for(const t of [-1,1])for(let j=-4;j<=4;j++){
      box(w*j/10,4.5,t*d*.5,.76,7,.16,metal,mat.steel)
      box(t*w*.5,4.5,d*j/10,.16,7,.76,metal,mat.steel)
    }
    for(const v of [.65,7.8,8.75])box(0,v,0,w+.6,.27,d+.6,brass,mat.steel)
    for(const i of [-1,1])for(const j of [-1,1])box(w*.48*i,9.22,d*.48*j,.27,.44,.27,0xe95532,mat.lamp)
  }else if(kind==='pier'){
    box(0,(h-.45)*.5,0,w,h-.45,d,0x827568,mat.brick)
    for(let side=0;side<4;side++){
      const a=side*Math.PI/2
      for(let i=-3;i<=3;i++)g.box(x+Math.cos(a)*i*4.74-Math.sin(a)*16,h*.5,z+Math.sin(a)*i*4.74+Math.cos(a)*16,1.2,h,.38,0xa08b74,mat.concrete,a)
    }
    for(let y=1;y<h;y+=5.8)box(0,y,0,w+.38,.32,d+.38,stone,mat.concrete)
    box(0,h-.26,0,w+.28,.46,d+.28,0x61646b,mat.roof)
  }else if(kind==='tread'){
    box(0,h*.5,0,w,h,d,0x676b72,mat.concrete)
    box(0,h-.034,0,w+.05,.068,d+.015,0xaeaa9d,mat.concrete)
  }else if(kind==='clock'){
    box(0,7,0,9,14,9,0xb99e7e,mat.concrete)
    for(let s=0;s<4;s++){
      const a=s*Math.PI/2,c=Math.cos(a),q=Math.sin(a)
      const pt=(u,v,o)=>[x+c*u-q*o,y+v,z+q*u+c*o]
      const dial=(j,r,o)=>pt(r*Math.sin(j*Math.PI/30),9.21+r*Math.cos(j*Math.PI/30),o)
      for(let j=0;j<60;j++){
        g.face(dial(j,3.08,4.55),dial(j+1,3.08,4.55),pt(0,9.21,4.55),pt(0,9.21,4.55),0xe4b375,mat.lamp,undefined,[-q,0,c])
        g.rod(dial(j,3.22,4.63),dial(j+1,3.22,4.63),.33,iron)
        g.rod(dial(j,2.98,4.61),dial(j,2.98-(j%5?.15:.53),4.62),j%5?.047:.16,metal)
      }
      for(const j of [32,51])g.rod(pt(0,9.21,4.67),dial(j,j===32?1.9:2.45,4.68),.17,iron)
      for(let j=-2;j<=2;j++)g.box(...pt(j*1.5,2.39,4.59),1.06,3.11,.19,metal,0,a)
      for(let u of [-4.1,4.1])g.box(...pt(u,6.65,4.53),.61,13.41,.66,stone,mat.concrete,a)
    }
    for(let j of [5,13.21,14])box(0,j,0,10,.5,10,stone,mat.concrete)
    box(0,15.37,0,7,2.67,7,0x544846,mat.brick)
    box(0,16.86,0,7.82,.36,7.82,metal)
    box(0,18.2,0,.14,3,.16,metal)
    box(0,19.73,0,.26,.28,.26,0xff9a6d,mat.lamp)
  }else if(kind==='parapet'){
    box(0,h/2,0,w,h,d,0x9a5a46,mat.brick)
    box(0,h-.053,0,w+.076,.115,d+.085,0xa99787,mat.concrete)
    box(0,.11,0,w+.083,.21,d+.093,0x454249)
  }else if(kind==='house'){
    box(0,h/2,0,w,h,d,0x965742,mat.brick)
    box(0,h-.08,0,w+.3,.17,d+.3,0x736e69,mat.roof)
    for(const t of [-1,1]){
      box(.68,1.24,t*d*.5,1.57,2.48,.09,iron)
      box(.68,1.2,t*(d*.5+.05),1.35,2.41,.07,0x485260,mat.steel)
      box(1.12,1.1,t*(d*.5+.11),.27,.063,.13,brass)
      box(.68,2.78,t*(d*.5+.1),.61,.15,.23,0xffd298,mat.lamp)
      box(-1.9,1.48,t*d*.5,.82,.73,.14,iron)
      for(let j=0;j<6;j++)box(-1.9,1.22+j*.095,t*(d*.5+.1),.8,.04,.09,zinc)
    }
    rod([-2,h,-1],[-2,h+2.8,-1],.057,metal)
    for(let i=0;i<5;i++)rod([-2.75,h+2.65,-1.48+.24*i],[-1.25,h+2.65,-1.48+.24*i],.051,zinc)
  }else if(kind==='vent'){
    box(0,.6,0,w,1.2,d,0x7a8084,mat.steel)
    box(0,1.2,0,w+.07,.1,d+.067,0xa4a3a0,mat.steel)
    for(const t of [-1,1]){
      box(0,.61,t*1.004,2.25,.85,.025,iron)
      for(let j=0;j<8;j++)box(0,.24+j*.1,t*1.043,2.27,.05,.055,zinc)
      for(let j=0;j<3;j++)box(t*1.27,.64,-.77+j*.75,.036,.97,.54,0x626967)
    }
    g.tube(x,y+1.25,z,.81,.04,metal,0,24)
    for(let i=-5;i<=5;i++)box(0,1.296,i*.131,1.55*Math.sqrt(1-(i/6)**2),.019,.022,zinc)
  }else if(kind==='tank'){
    for(const a of [-1.39,1.39])for(const b of [-1.39,1.39]){
      box(a,1.5,b,.2,3,.2,iron)
      rod([a,.18,b],[-a,2.94,b],.126,metal)
      rod([a,.18,b],[a,2.94,-b],.126,metal)
      box(a,.23,b,.65,.41,.65,0x908677,mat.concrete)
    }
    box(0,3,0,4.18,.34,4.18,metal)
    g.tube(x,y+3,z,2.19,4.4,0xac754e,mat.wood,32)
    for(let j=0;j<8;j++)g.tube(x,y+3.24+j*.57,z,2.213,.083,iron,mat.steel,32)
    g.tube(x,y+7.39,z,2.49,1.04,0x505153,mat.steel,32,.14)
    g.tube(x,y+8.41,z,.122,2.48,metal,mat.steel)
    for(const t of [-1,1])rod([0,10.1,0],[t*1.43,7.75,.01],.061,metal)
    g.tube(x,y+10.62,z,.31,.21,brass,mat.steel)
    g.tube(x,y+10.83,z,.268,.28,0xffce87,mat.lamp)
    g.tube(x,y+11.11,z,.31,.15,metal,mat.steel,12,.15)
    for(const a of [-.37,.37])box(a,3.95,2.28,.061,7.9,.061,metal)
    for(let j=0;j<22;j++)box(0,.3+j*.34,2.3,.84,.067,.066,zinc)
  }else if(kind==='hoist'){
    for(const t of [-1,1]){
      box(0,h/2,t*.25,.22,h,.12,metal,mat.steel)
      rod([0,.1,t*.21],[-1.62*s,0,t*.21],.14,metal)
      rod([0,h-2.68,t*.24],[3.65*s,h-.1,t*.24],.14,metal)
    }
    box(0,.32,0,1.26,.64,1.26,zinc,mat.concrete)
    box(1.68*s,h,0,6.72,.33,.55,0xc28040,mat.steel)
    box(1.68*s,h+.2,0,6.72,.084,.69,metal)
    box(-1.09*s,h-.4,0,1.46,.83,.83,0x52565c)
    for(let j=1;j<=4;j++)box(1.18*s*j,h,0,.22,.36,.59,iron)
    box(s*4.6,h-.32,0,.74,.62,.59,brass)
    box(s*4.6,h-.47,0,.83,.25,.64,0xffc465,mat.lamp)
    rod([0,h+1.71,0],[4.8*s,h+.18,0],.047,metal)
    box(0,h+.76,0,.135,2.03,.15,metal)
  }else if(kind==='escape'){
    box(0,0,0,w,h,d,metal,mat.steel)
    for(const a of [-1,1]){
      box(0,.59,a*2.28,1.88,.058,.078,iron)
      rod([s*.83,-.06,a*2.06],[-s*.94,-1.42,a*2.06],.1,metal)
      box(s*.9,.79,a*1.49,.082,.072,1.69,iron)
      for(let k=0;k<8;k++)box(s*.9,.42,a*(.7+k*.23),.044,.84,.044,iron)
    }
  }
}
export function climbing(g){
  for(const {x,z,side:s,top:h,face} of ladders){
    for(let t of [-.53,.53]){
      g.box(x,h*.5+.46,z+t,.085,h+1,.085,metal)
      g.box(x,h+.9,z+t,.11,.2,.11,brass)
      g.rod([x,h+.87,z+t],[face,h+.87,z+t],.092,metal)
    }
    for(let j=.33;j<h+.35;j+=.32)g.box(x+s*.03,j,z,.092,.066,1.097,zinc,mat.steel)
  }
}
function car(g,x,z,k){
  const paint=[0xffad17,0x495c71,0x9c3936,0xc9c7b9][k]
  const wheel=0x10151c, window=0x253945, rim=0xb2b4b4, bumper=0x202430
  const p=(u,v,q)=>[x+u,v,z+q]
  const bar=(a,b,w,c)=>g.rod(p(...a),p(...b),w,c,mat.steel)
  const box=(a,b,c,W,H,D,color,t=mat.steel)=>g.box(x+a,b,z+c,W,H,D,color,t)
  // Loft each body section around its own waistline. The roof tapers into
  // the windscreen and the boot, with independent floating window trim.
  const section=(v,u,q,d,r)=>[[u-r,v,q],[u,v,q+r],[u,v,d-r],[u-r,v,d],[r-u,v,d],[-u,v,d-r],[-u,v,q+r],[r-u,v,q]].map(pt=>p(...pt))
  function loft(a,b,c,t=mat.steel){
    for(let i=0;i<8;i++){const j=(i+1)%8;g.face(a[j],a[i],b[i],b[j],c,t)}
  }
  const a=section(.23,.82,-2.19,2.18,.24)
  const b=section(.39,.955,-2.3,2.29,.23)
  const m=section(.82,.947,-2.26,2.28,.21)
  const d=section(.976,.87,-2.16,2.2,.16)
  const e=section(1.04,.86,-1.37,1.72,.13)
  const f=section(1.474,.696,-.57,1.02,.175)
  const t=section(1.534,.636,-.52,.961,.18)
  loft(a,b,bumper);loft(b,m,paint);loft(m,d,paint);loft(d,e,paint)
  loft(e,f,window);loft(f,t,paint)
  g.face(t[0],t[3],t[4],t[7],paint,mat.steel)
  for(const i of [0,1,2,3,4,5,6,7])g.rod(e[i],f[i],.036,paint)
  for(const s of [-1,1]){
    bar([s*.866,1.039,-1.24],[s*.866,1.039,1.6],.026,rim)
    bar([s*.87,1.03,.246],[s*.694,1.49,.246],.085,bumper)
    bar([s*.705,1.467,-.394],[s*.705,1.467,.844],.027,bumper)
    for(let j=0;j<2;j++){
      box(s*.94,.813,-.06+1.06*j,.024,.04,.205,rim)
      box(s*.951,.632,.231+j*.98,.01,.42,.013,bumper)
    }
    box(s*.957,.417,0,.017,.055,2.42,bumper)
    box(s*.955,1.077,-.937,.231,.128,.183,paint)
    box(s*.966,1.085,-.838,.192,.097,.01,zinc)
    for(const q of [-1,1]){
      box(s*.585,.77,2.26*q,.409,.168,.095,bumper)
      box(s*.6,.788,2.32*q,.331,.082,.048,q>0?0xf04421:0xffe6ac,mat.lamp)
      box(s*.643,.71,2.322*q,.271,.023,.038,q>0?0xea6c43:0xeeeeee,mat.lamp)
      const zz=q*1.475
      const hub=(depth,rad,i)=>p(depth*s,.373+rad*Math.cos(i*Math.PI/9),zz+rad*Math.sin(i*Math.PI/9))
      for(let j=0;j<18;j++){
        const ring=(u,r,U,R,c)=>g.face(hub(u,r,j),hub(u,r,j+1),hub(U,R,j+1),hub(U,R,j),c)
        ring(.814,.37,.964,.37,wheel)
        ring(.964,.37,.986,.25,wheel)
        ring(.986,.25,.99,.221,rim)
        ring(.99,.221,.99,.01,bumper)
        if(j%2===1)ring(.992,.214,1.001,.026,rim)
        if(j<5||j>12)ring(.953,.377,.973,.41,bumper)
      }
    }
  }
  for(const q of [-1,1]){
    box(0,.601,q*2.296,.521,.209,.091,bumper)
    box(0,.604,q*2.351,.48,.18,.021,0xf5b954)
    for(let j=0;j<6;j++)box(-.168+j*.062,.615,q*2.369,.037,.085,.012,iron)
    box(0,.87,q*2.281,.089,.068,.042,rim)
    box(0,.474,q*2.29,1.36,.055,.08,bumper)
  }
  if(!k){
    box(0,1.619,.148,.749,.184,.31,iron)
    box(0,1.642,.148,.68,.101,.332,0xffce6b,mat.lamp)
    for(const s of [-1,1])for(let j=0;j<22;j++)box(s*.958,.698-.074*(j%2),-.83+.075*j,.015,.074,.08,iron)
  }
}

export function streetProps(g,o){
  const {kind,x,y,z,w,h,d,extra:s}=o
  const box=(u,v,q,W,H,D,c,t=0)=>g.box(x+u,y+v,z+q,W,H,D,c,t)
  if(kind==='bench'){
    for(let j=0;j<5;j++)box(0,.45,j*.143-.29,w,.1,.113,0xa87650,mat.wood)
    for(let j=0;j<3;j++)box(0,.63+j*.144,.31,w,.116,.078,0xa87650,mat.wood)
    for(const t of [-1,1])box(t,.23,0,.12,.46,.73,metal)
  }else if(kind==='rail'){
    for(let j=0;j<5;j++)box(-3+j*1.2,.51,0,.077,h,.075,metal)
    for(let j=0;j<4;j++)box(0,.24+j*.262,w*.003,w,.062,.062,metal)
  }else if(kind==='car')car(g,x,z,s)
  else if(kind==='hydrant'){
    g.tube(x,.05,z,.212,.81,0x963e2e,mat.steel)
    g.tube(x,.86,z,.269,.19,0x333a42,mat.steel,14,.097)
    box(0,.64,0,.68,.21,.21,iron)
    box(0,.6,0,.22,.22,.59,metal)
    g.tube(x,.22,z,.23,.075,metal)
  }else if(kind==='lamp'){
    g.tube(x,.02,z,.128,5.38,metal,mat.steel,10,.074)
    g.tube(x,.02,z,.238,.67,iron,mat.steel,10,.18)
    g.rod([x,4.52,z],[x-s*1.18,5.62,z],.083,metal)
    box(-s*.836,5.56,0,2.16,.084,.092,metal)
    box(-s*1.95,5.53,0,.82,.195,.41,metal)
    box(-s*2,5.37,0,.68,.14,.34,0xffd08a,mat.lamp)
    if(((z===-10||z===26||z===-57)&&s===1)||(z< -300&&s===-1)){
      const main=z< -300?(x> -220?51:x> -420?52:54):x<0?26:x<30?22:27
      const other=z< -300?(z< -500?53:z< -450?49:z< -400?50:48):z===-10?23:z===26?24:25
      for(let j of [0,1]){
        const y=3.8+j*.45
        box(0,y,0,j?.12:2.5,.39,j?2.5:.12,metal)
        for(let k of [-1,1]){
          g.plane(x+(j?.072*k:0),y,z+(j?0:.072*k),2.48,.37,j?-k*Math.PI/2:k>0?0:Math.PI,0xffffff,mat.sign,sign(j?other:main))
        }
      }
    }
  }
}
export function pavement(){
  const wet=new Batch(),g=new Batch()
  const ground=(x,y,z,w,d,c,k)=>wet.face([x-w/2,y,z+d/2],[x+w/2,y,z+d/2],[x+w/2,y,z-d/2],[x-w/2,y,z-d/2],c,k)
  for(const b of banks)ground((b.east+b.west)/2,-.008,(b.north+b.south)/2,b.east-b.west,b.south-b.north,0x424652,0)
  ground(-200,-.46,-220,2850,2450,0x384651,2)
  ground(29,.023,-87.5,356,23,0x8c8684,1)
  ground(-220,.023,-354,229,15.9,0x8c8684,1)
  ground(-456,.023,-153.5,12,241,0x8c8684,1)
  for(const {x,z,side,steps,foot,road} of landings){
    const top=z+side*16
    for(const s of [-1,1]){
      const u=x+s*3.89
      g.rod([u,road.top+.91,top],[u,.91,foot],.136,metal)
      for(let i=0;i<=steps;i+=6)g.box(u,road.top*(1-i/steps)+.45,top+side*i*.38,.1,1.25,.1,metal)
      for(let i=0;i<steps;i+=20)g.box(u,road.top*(1-i/steps)+1,top+side*i*.38,.2,.24,.2,0xffc47a,mat.lamp)
      g.box(u,2,foot+side,.15,4,.15,metal)
    }
    const a=side>0?0:Math.PI
    g.box(x,3.73,foot+side,8.3,1.84,.16,iron)
    for(const k of [-1,1]){
      const r=k===1?a:Math.PI-a
      g.plane(x,4.17,foot+side*(1+k*.095),7.95,.86,r,0xffffff,mat.sign,sign(road.top>30?56:57))
      g.plane(x,3.3,foot+side*(1+k*.095),7.95,.77,r,0xffffff,mat.sign,sign(side>0?58:59))
    }
  }
  for(const b of blocks){
    const {x,z,w,d}=b
    if(!b.zone&&b.z< -75)continue
    ground(x,.074,z,w+6.32,d+5.36,0x918e91,1)
    for(let side of [-1,1]){
      g.box(x+side*(w*.5+3.16),.04,z,.24,.163,d+5.54,stone,mat.concrete)
      g.box(x,.04,z+side*(d*.5+2.68),w+6.39,.163,.24,stone,mat.concrete)
    }
  }
  const crossings=streets.flatMap(x=>[...cross,142].map(z=>[x,z]))
  for(const x of [-576,-508,-439,-368,-249,-182])for(const z of [-401,-466,-524,-582])crossings.push([x,z])
  for(const [x,z] of crossings){
    for(const s of [-1,1])for(let j=-4;j<=4;j++){
      g.box(x+j,.001,z+s*6.9,.53,.012,2.39,0xaaa9a2,mat.concrete)
      g.box(x+s*6.8,.001,z+j,2.22,.011,.57,0xaaa9a2,mat.concrete)
    }
    g.tube(x+2,-.005,z+2,.47,.013,metal,mat.steel,24)
    for(let j=-2;j<=2;j++)g.box(x+2,.012,z+2+j*.126,.63,.02,.036,iron)
  }
  for(const x of [-1,1]){
    g.box(x*.83,.005,-4,.089,.017,140,0x62646a,mat.steel)
    g.box(x*.83+.07,.006,-4,.052,.013,140,0x202535)
  }
  return {wet,g}
}
