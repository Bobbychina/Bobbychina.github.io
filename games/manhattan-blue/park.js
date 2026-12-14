import {waterfront} from './geography.js'
import {trees} from './layout.js'
import {Batch,random,mat} from './geometry.js'

export function park(){
  const g=new Batch(),r=random(45678)
  function tree(x,z,h){
    const brown=0x504037
    g.tube(x,0,z,.167,h*.78,brown,mat.wood,8,.064)
    for(let j=0;j<11;j++){
      const a=j*2.379,rad=r()*1.7+.35,xx=x+Math.sin(a)*rad,zz=z+Math.cos(a)*rad
      const y=h*.61+r()*h*.39
      g.rod([x,h*.31+j*.14,z],[xx,y,zz],.081,brown)
      for(let l=0;l<32;l++){
        const u=xx+(r()-.5)*2.5,v=y+(r()-.5)*2,w=zz+(r()-.5)*2.5
        const c=[0x665d3e,0x4a562f,0x384d3d,0x738043,0x263b36,0x506842,0x877334][Math.floor(r()*7)]
        const size=r()*.54+.41,xx1=Math.sin(l*1.319)*size,zz1=Math.cos(l*1.319)*size
        g.face([u-xx1,v-size*.8,w-zz1],[u+xx1,v-size,w+zz1],[u+xx1+.18,v+size,w+zz1],[u-xx1+.18,v+size,w-zz1],c,mat.leaves)
      }
    }
  }
  for(const [x,z] of trees)tree(x,z,5.3+r()*3)
  for(const [x0,z0,x1,z1] of waterfront){
    const count=Math.ceil(Math.hypot(x1-x0,z1-z0)/6),dx=(x1-x0)/count,dz=(z1-z0)/count
    for(let i=0;i<count;i++){
      const x=x0+dx*i,z=z0+dz*i
      g.box(x+dx*.5,-.76,z+dz*.5,dx||.72,1.57,dz||.72,0x484344,mat.brick)
      g.tube(x,-2,z,.37,2.6,0x473f3b,mat.wood,8)
    }
  }
  // Recessed background masses sit beyond the outer ends of actual streets.
  const backdrop=(x,z,count,vertical)=>{
    for(let j=0;j<4;j++)for(let i=0;i<count;i++){
      const h=10+r()*32+j*9,u=(i-count*.5)*28,v=32*j
      g.box(x+(vertical?v:u),h*.5,z+(vertical?u:v),21+r()*6,h,21+r()*6,0x725350,mat.skyline)
    }
  }
  backdrop(36,230,20,false)
  backdrop(240,51,12,true)
  backdrop(-80,-497,10,true)
  backdrop(-376,-759,22,false)
  for(const [x,z,w,d] of [[36,290,590,172],[300,63,190,330],[-22,-492,168,292],[-376,-710,640,154],[-931,-350,552,690]]){
    g.box(x,-1.65,z,w,3.18,d,0x564e4b,mat.concrete)
  }
  return g
}

// A warm strip of windows moving across the steel span.
export function train(){
  const g=new Batch()
  for(let j=-3;j<=3;j++){
    const x=j*13.9
    g.box(x,0,0,13.6,2.6,2.59,0x87929c,mat.steel)
    g.box(x,1.39,0,13.15,.39,2.27,0x6d7178)
    g.box(x,-1.22,0,13.3,.54,2.65,0x273343)
    for(const t of [-1,1]){
      g.box(x,.19,1.33*t,13.44,1.27,.1,0x293a44)
      for(let i=0;i<10;i++)g.box(x-5.86+1.3*i,.19,t*1.397,.92,.83,.072,0xffce87,mat.lamp)
      for(let u of [-3.93,3.93])g.box(x+u,-.16,t*1.416,1.26,2,.13,0x556777,mat.steel)
    }
  }
  return g
}
export function ferry(){
  const g=new Batch()
  for(const s of [-1,1]){
    g.box(0,.15,s*1.95,16.8,1.16,1.24,0x223449)
    g.box(0,.86,s*1.95,16.5,.58,1.29,0x356678)
    g.box(0,1.17,s*1.95,16.3,.15,1.31,0xc96239)
    for(let j=-5;j<=5;j++)g.box(j,2,s*2.34,.8,.77,.12,0xffd7a1,mat.lamp)
  }
  g.box(0,1.77,0,12.4,1.72,4.6,0xc1c3c3)
  g.box(0,2.84,0,14.6,.28,5.36,0xc9c8c1)
  g.box(3.7,3.46,0,4,1.42,3.64,0x405066)
  g.box(3.7,4.25,0,4.6,.23,4.15,0xc8ccc9)
  g.box(3.7,5.1,0,.18,2.4,.19,0x8b969b)
  g.box(3.7,6.26,0,.23,.23,.23,0xff5b44,mat.lamp)
  return g
}
