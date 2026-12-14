import * as T from './vendor/three.module.min.js'
import { random } from './geometry.js'
import { quayNames } from './geography.js'
import { blocks, props,trees,oldTown } from './layout.js'

function sheet(w,h) {
  const canvas=document.createElement('canvas')
  canvas.width=w;canvas.height=h
  return canvas.getContext('2d',{alpha:false})
}
function sample(canvas){
  const tex=new T.CanvasTexture(canvas)
  tex.wrapS=tex.wrapT=T.RepeatWrapping
  tex.anisotropy=4
  return tex
}
export function textures(){
  const rand=random(5304)
  const pixels=new Uint8Array(256*256*4)
  for(let i=0;i<pixels.length;i++)pixels[i]=rand()*256
  const noise=new T.DataTexture(pixels,256,256)
  noise.minFilter=T.LinearMipmapLinearFilter;noise.magFilter=T.LinearFilter
  noise.wrapS=noise.wrapT=T.RepeatWrapping;noise.generateMipmaps=true
  noise.needsUpdate=true
  const tile=sheet(1024,1024)
  tile.fillStyle='#d9c9b4';tile.fillRect(0,0,1024,1024)
  for(let j=0;j<32;j++)for(let i=-(j%2);i<16;i++){
    const x=(i+j%2*.5)*64,y=j*32
    const c=165+rand()*71
    tile.fillStyle='rgb('+[c,c+rand()*20-12,c+rand()*20-12]+')'
    tile.fillRect(x+.9,y+1,62.4,30.4)
    tile.fillStyle='rgba(23,14,20,.4)';tile.fillRect(x,y,64,1.4);tile.fillRect(x,y,1,32)
    tile.fillStyle='rgba(255,241,208,.57)';tile.fillRect(x+2,y+2,59,1.4)
    for(let p=0;p<18;p++){
      tile.fillStyle=rand()>.5?'rgba(253,232,219,.14)':'rgba(42,34,36,.13)'
      tile.fillRect(x+rand()*47+2,y+rand()*24+2,rand()*14,rand()*4)
    }
  }
  const data=tile.getImageData(0,0,1024,1024)
  for(let j=0;j<data.data.length;j+=4){
    const v=(rand()+rand()-1)*35
    for(let k=0;k<3;k++)data.data[j+k]+=v
  }
  tile.putImageData(data,0,0)
  const a=sheet(2048,2560)
  const rect=(x,y,w,h,col)=>{a.fillStyle=col;a.fillRect(x,y,w,h)}
  function shade(x,y,w,h,col1,col2,horizontal=false){
    const g=a.createLinearGradient(x,y,horizontal?x+w:x,horizontal?y:y+h)
    g.addColorStop(0,col1);g.addColorStop(1,col2)
    rect(x,y,w,h,g)
  }
  function print(title,x,y,w,font,col){
    a.font=font;a.textAlign='center';a.fillStyle=col;a.fillText(title,x,y,w)
  }
  function clip(x,y,w,h){
    a.save();a.translate(x,y)
    a.beginPath();a.rect(0,0,w,h);a.clip()
  }
  // 32 sash variations, some with occupied rooms behind the glazing.
  for(let k=0;k<32;k++){
    clip(k%8*256,Math.floor(k/8)*256,256,256)
    const lit=k>21
    const metal= k%3?'#1c252b':'#313a40'
    const glow=['#ffdf9e','#e9b07b','#ffc584','#ffdfb0'][k%4]
    shade(0,0,256,256,lit?glow:'#7793b4',lit?'#995333':'#25303e')
    if(lit){
      rect(0,0,256,26,'#bd7046')
      rect(0,22,256,4,'#774c35')
      rect(0,100+rand()*80,256,95,'#613829')
      const x=rand()*180+25
      rect(x,24,2,38,'#67382a');rect(x-21,62,46,7,'#fff3ce')
      for(let j=0;j<18;j++)rect(rand()*248,180+rand()*46,5+rand()*11,86,'#30282a')
    }else{
      for(let j=0;j<5;j++){
        let x=rand()*234,y=66+rand()*130
        rect(x,y,30+rand()*40,256-y,'rgba(7,19,33,.15)')
        rect(x+12,y-15,3,15,'rgba(16,25,32,.14)')
      }
      shade(0,0,256,256,'rgba(101,144,183,.15)','rgba(9,14,25,.5)')
    }
    if(k%4!==1){
      const h=rand()*138+16
      rect(4,5,248,h,lit?'rgba(162,84,42,.56)':'rgba(19,22,29,.4)')
      for(let y=7;y<h;y+=5)rect(5,y,246,1,'rgba(255,239,207,.22)')
    }
    const cols=k%2?3:4
    for(let j=1;j<cols;j++){
      rect(j*256/cols-2.5,0,5,256,metal);rect(j*256/cols+2,0,1.25,256,'#7d7c75')
    }
    for(let j=1;j<5;j++){
      rect(0,j*51-1,256,3,metal)
      rect(0,j*51-2,256,1,'#919490')
    }
    rect(0,121,256,8,metal);rect(0,120,256,2,'#918e83')
    for(const [x,y,w,h] of [[0,0,11,256],[245,0,11,256],[0,0,256,12],[0,244,256,12]])rect(x,y,w,h,metal)
    shade(0,0,256,40,'rgba(5,10,20,.85)','transparent')
    shade(0,0,42,256,'rgba(5,10,20,.65)','transparent',true)
    a.restore()
  }
  for(let k=0;k<8;k++){
    clip(k%4*512,1024+Math.floor(k/4)*256,512,256)
    const cold=k===2||k===5||k===7
    shade(0,0,512,256,cold?'#94a8b8':'#f4bc81',cold?'#25334a':'#ac5f3c')
    for(let j=0;j<4;j++){
      const x=j*140
      rect(x,60,109,130,'rgba(28,20,20,.45)')
      for(let f=0;f<4;f++){
        rect(x,f*30+66,117,6,'#392724')
        for(let n=0;n<13;n++)rect(x+7+n*7,f*30+52+rand()*11,rand()*6+1,12,'rgba(255,214,134,.55)')
      }
    }
    for(let j=0;j<5;j++){
      const x=j*107+43,y=rand()*37+33
      const g=a.createRadialGradient(x,y,2,x,y,97)
      g.addColorStop(0,'#fffadd');g.addColorStop(.17,'rgba(255,209,136,.7)');g.addColorStop(1,'transparent')
      rect(x-95,0,190,144,g);rect(x,0,2,y,'#50392b')
      rect(x-14,y,29,6,'#ffefc5');rect(x-12,y-4,25,4,'#352c2b')
    }
    rect(0,179,512,77,'#51312b');rect(0,174,512,5,'#f5be78')
    for(let i=0;i<512;i+=19)rect(i,185,2,62,'#1d1f27')
    for(let i=0;i<6;i++)rect(i*102-5,0,10,256,'#1b1c22')
    rect(0,68,512,6,'#20202b');rect(0,229,512,27,'#24242c')
    if(k===3||k===4){
      rect(12,72,488,157,'#263748')
      for(let j=0;j<9;j++)rect(18,76+17*j,479,12,'#304254')
    }
    if(k===0||k===6){
      for(let x=60;x<509;x+=172){
        rect(x-27,188,54,7,'#241d20');rect(x-3,190,6,44,'#352326')
        rect(x-53,165,5,68,'#26202a');rect(x+44,165,5,68,'#28232b')
        rect(x-53,206,20,6,'#221e1d');rect(x+29,206,20,6,'#221e1d')
      }
    }
    if(cold)rect(0,0,512,256,'rgba(28,47,70,.54)')
    rect(393,114,3,58,'#e6be78')
    shade(0,0,512,90,'rgba(12,15,20,.58)','transparent')
    a.restore()
  }
  const signs=[...blocks.slice(0,oldTown).map(b=>b.sign),'WASHINGTON ST','WATER ST','FRONT ST','PLYMOUTH ST','MAIN ST','ADAMS ST','ONE WAY    ➞','NO PARKING','EAST RIVER','B R O O K L Y N',...quayNames,
    'SOUTH ST','E BROADWAY','CHERRY ST','PIKE ST','MARKET ST','CANAL ST','PEARL ST','WATER ST',
    'MANHATTAN BRIDGE','BROOKLYN BRIDGE','TO MANHATTAN   ↑','TO BROOKLYN   ↑','陳 記 茶 莊','金 海 酒 家','唐 人 街 書 局','東 方 餅 家']
  signs.forEach((title,i)=>{
    clip(i%4*512,1536+Math.floor(i/4)*64,512,64)
    const bg=i>=60?'#862d24':i>=48||i>=22&&i<28?'#12624d':i===29?'#e2dcc5':['#24242a','#51362e','#183335','#2c4051'][i%4]
    rect(0,0,512,64,bg)
    const street=i>=22&&i<32||i>=48
    if(street){a.strokeStyle='#e8e6d6';a.lineWidth=2.5;a.strokeRect(6,5,500,54)}
    print(title,256,street?48:44,463,street?'bold 44px Arial':i%2?'bold 35px Georgia':'bold 32px Arial',i===29?'#9a3729':street?'#f8f6eb':'#ffd9a7')
    a.restore()
  })
  // Bake static contact shadows and lamp pools into an overhead mask. Keep it
  // independent of the moving reflection and screen resolution.
  const foliage=sheet(256,256)
  const leafRand=random(441)
  for(let branch=0;branch<24;branch++){
    const angle=branch*2.399,r=leafRand()*82+22
    const cx=128+Math.cos(angle)*r,cy=128+Math.sin(angle)*r
    foliage.strokeStyle='#909090';foliage.lineWidth=1.67
    foliage.beginPath();foliage.moveTo(128,128);foliage.lineTo(cx,cy);foliage.stroke()
    for(let i=0;i<29;i++){
      const d=leafRand()*31,b=leafRand()*6.28
      const q=162+Math.round(leafRand()*93)
      foliage.fillStyle='rgb('+[q,q,q]+')'
      foliage.beginPath()
      foliage.ellipse(cx+Math.cos(b)*d,cy+Math.sin(b)*d,3+leafRand()*7,2+leafRand()*3,b,0,Math.PI*2)
      foliage.fill()
    }
  }
  const mask=sheet(4096,4096)
  mask.fillStyle='white';mask.fillRect(0,0,4096,4096)
  mask.scale(4,4);mask.translate(736,712)
  function footprint(x,z,w,d,r,alpha){
    for(let j=1;j<=8;j++){
      const s=j*r/8
      mask.fillStyle='rgba(0,0,0,'+alpha/8+')'
      mask.fillRect(x-w*.5-s,z-d*.5-s,w+s*2,d+s*2)
    }
  }
  for(const {x,z,w,d} of blocks){
    footprint(x,z,w,d,1.2,.85);footprint(x,z,w,d,4,.31)
  }
  for(const [x,z] of trees){footprint(x,z,1.2,1.2,2,.48);footprint(x,z,.31,.31,.46,.85)}
  for(const o of props)if(o.y<1){
    footprint(o.x,o.z,o.w*.87,o.d*.87,.74,1.05)
    footprint(o.x,o.z,o.w*.85,o.d*.85,.31,.84)
  }
  for(const o of props)if(o.kind==='lamp'){
    const x=o.x-1.95*o.extra
    const pool=mask.createRadialGradient(x,o.z,.01,x,o.z,5)
    pool.addColorStop(0,'rgba(255,28,255,.96)')
    pool.addColorStop(1,'rgba(255,50,255,0)')
    mask.fillStyle=pool;mask.fillRect(x-5,o.z-5,10,10)
  }
  const groundMap=sample(mask.canvas)
  groundMap.flipY=false
  return {noise,groundMap,leaves:sample(foliage.canvas),bricks:sample(tile.canvas),atlas:sample(a.canvas)}
}
function uv(x,y,w,h){
  const l=(x+1.5)/2048,r=(x+w-1.5)/2048,b=1-(y+h-1.5)/2560,t=1-(y+1.5)/2560
  return [l,b,r,b,r,t,l,t]
}
export const sash=i=>uv(i%8*256,Math.floor(i/8)*256,256,256)
export const store=i=>uv(i%4*512,1024+Math.floor(i/4)*256,512,256)
export const sign=i=>uv(i%4*512,1536+Math.floor(i/4)*64,512,64)
