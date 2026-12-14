// Metres, +Y up. Washington runs along -Z. Front and Water cross it at z=37 and -21.
import {brooklyn, bridge, districts, landings, spans} from './geography.js'
export {bridge}
export const start = {x:0,y:12,z:52.4}
export const blocks = []
export const solids = []
export const anchors = []
export const ladders = []
export const props = []
export const streets = [-67, 0, 67]
export const cross = [-69,-21,37,86]
export const limits=brooklyn
export const transverse=bridge.across
export const deckBottom=bridge.bottom,deckTop=bridge.top

export function solid(x,y,z,w,h,d,kind='wall') {
  let b={x0:x-w/2,x1:x+w/2,z0:z-d/2,z1:z+d/2,bottom:y,top:y+h,kind}
  solids.push(b)
  return b
}
function prop(kind,x,y,z,w,h,d,extra) {
  props.push({kind,x,y,z,w,h,d,extra})
  return solid(x,y,z,w,h,d,kind)
}
function block(x0,x1,z0,z1,h,style,sign) {
  const x=(x0+x1)/2,z=(z0+z1)/2,w=x1-x0,d=z1-z0
  const b=solid(x,0,z,w,h,d)
  const row={...b,x,z,w,d,h,style,sign}
  blocks.push(row)
  for(const s of [-1,1]){
    prop('parapet',x,h,z+s*(d/2-.16),w,.76,.32)
    prop('parapet',x+s*(w/2-.16),h,z,.32,.76,d-.64)
  }
  return row
}
// Building numbers refer to the two sides of the Washington Street corridor.
const west=block(-35,-8.8,-13,29,21,0,'FULTON   ROASTERS')
const east=block(8.8,38,-13,29,24.4,1,'THE  BINDERY')
const corner=block(-32,-9,-61,-29,24.4,2,'PLYMOUTH   PRESS')
const loft=block(9,35,-61,-29,18,3,'BLUE   HOUR   BOOKS')
const home=block(-26,10,45,77,12,2,'47    FRONT')
block(15,42,45,77,17,0,'NORTH    PIER')
block(-58,-40,-13,29,17,3,'PIER   COFFEE')
block(43,58,-13,29,20.8,2,'MERCER   &   SONS')
block(-58,-37,-61,-29,14,0,'WATER   STUDIO')
block(40,58,-61,-29,21,1,'ATLANTIC   IRON')
block(-58,-31,45,77,22,1,'FRONT   STREET   BAKERY')
block(47,58,45,77,13.8,3,'105')
for(const s of [-1,1]){
  const outside=(a,b,z0,z1,h,t,name)=>block(s>0?a:-b,s>0?b:-a,z0,z1,h,t,name)
  outside(76,104,-61,-29,s===1?16:13,3,'RIVER   WORKS')
  outside(76,103,-13,8,24,0,'BROOKLYN   PRINT')
  outside(76,104,13,29,17.6,1,'COBBLE    MILL')
  outside(76,106,45,77,26,2,'HARBOR   STUDIOS')
}
block(-99,-44,-91,-76,11,2,'EMPIRE   STORES')
block(29,74,-90,-77,13,0,'PLYMOUTH   WAREHOUSE')
// The clock faces overlook the Main Street side of the waterfront.
prop('clock',-47,14,-52,9,17,9)
function crane(b,side,z,rise){
  const foot=(side>0?b.x1:b.x0)-side*1.7, x=foot+side*4.6
  prop('hoist',foot,b.h,z,.72,rise,.72,side)
  anchors.push({x,y:b.h+rise-.37,z})
}
function escape(b,side,z) {
  const face=side>0?b.x1:b.x0
  const count=Math.round(b.h/3.6)
  for(let j=1;j<count;j++) prop('escape',face+side*.94,b.h*j/count-.14,z,1.88,.14,4.65,side)
  const x=face+side*1.88
  ladders.push({x,side,z,top:b.h,face})
}
crane(west,1,18,7.2)
crane(east,-1,-2,8.2)
crane(corner,1,-43,8.6)
crane(loft,-1,-57,7.8)
crane(home,1,49,8.4)
escape(west,1,6)
escape(east,-1,19)
escape(corner,1,-53)
escape(loft,-1,-37)
for(let i=0;i<blocks.length;i++) {
  const b=blocks[i],s=b.x<0?1:-1
  if(i>=5){
    crane(b,s,b.z+b.d*(i%2?.24:-.23),6+i%4)
    if(b.d>22)escape(b,s,b.z+(i%2?-5:5))
  }
  const wx=b.x-s*b.w*.22,wz=b.z+b.d*(i%2?.16:-.16)
  if([0,1,2,5,6,9,10,12,14,16,18,19].includes(i)){
    prop('tank',wx,b.h,wz,4.2,8.65,4.2)
    anchors.push({x:wx,y:b.h+10.92,z:wz})
  }
  if(b.w>16)prop('house',b.x-s*.22*b.w,b.h,b.z+(i%2?-.29:.27)*b.d,6.2,3.35,4.65,i)
  for(let j=0;j<(b.d<19?1:3);j++){
    prop('vent',b===home?-3:i===8?-40.2:b.x+s*(b.w*.16),b.h,b.z-3.3+3.3*j,2.5,1.25,2,i)
  }
}
// Roof equipment follows the block footprints. No pre-placed crane is
// required for any of the new buildings.
export const oldTown=blocks.length
districts(block)
for(let i=oldTown;i<blocks.length;i++){
  const b=blocks[i], side=i%2?1:-1
  const {x,z,w,h,d,zone}=b
  const under=spans.some(road=>Math.abs(road.across(x,z))<road.halfWidth+w*road.sin/2+d*road.cos/2+2
    && road.along(x,z)>road.from-20 && road.along(x,z)<road.to+20)
  const outerX=side>0?b.x1:b.x0
  const crowded=blocks.some(c=>c!==b && Math.abs((side>0?c.x0:c.x1)-outerX)<6.4 && c.z1>b.z0 && c.z0<b.z1)
  if(!crowded && h<43 && i%3!==1 && !under)escape(b,side,z+2.5)
  if(zone==='tower'&&h>=50){
    prop('crown',x,h,z,w*.56,9,d*.53)
    continue
  }
  if(w>14 && h<55)prop('house',x-side*w*.22,h,z+d*.24,6.2,3.35,4.65,i)
  if(!under && (i%5===2 || zone==='tower'&&i%2)){
    prop('tank',x+side*w*.2,h,z-d*.21,4.2,8.65,4.2)
    anchors.push({x:x+side*w*.2,y:h+10.92,z:z-d*.21})
  }else if(i%3!==0){
    prop('skylight',x+side*w*.22,h,z-d*.19,3.35,1.05,6.25)
  }
  prop('vent',x-side*w*.18,h,z-d*.23,2.5,1.25,2,i)
  if(i%4===1)prop('vent',x-side*w*.18,h,z-d*.23+2.8,2.5,1.25,2,i)
}
// Broad, solid approach stairs. A tread is shorter than an ordinary curb
// step so approaching at a run never needs a jump or a camera transition.
for(const {x,z,side,road,steps} of landings){
  prop('pier',x,0,z,32,road.top,32)
  for(let i=0;i<steps;i++){
    prop('tread',x,0,z+side*(16+.38*(i+.5)),8,road.top*(steps-i)/steps,.38)
  }
}
for(let x=-140;x<204;x+=6) prop('rail',x,.05,-98.7,6,1.06,.11)
for(const [x,z] of [[-10,-86],[17,-87],[-31,-83],[82,-83],[-41,-94],[2,-93],[54,-94]]){
  prop('bench',x,.05,z,3,.92,.75)
}
// Leave both the ladder lanes and the long lead-in to the bridge clear.
for(const [x,z,c] of [[-4.5,24,0],[4.5,8,1],[-4.5,-6,2],[4.5,-50,3],[-4.5,-34,1],[62.4,15,2],[-62.4,10,0],[-71,-33,3],[71,52,0]]) prop('car',x,0,z,1.92,1.57,4.6,c)
for(const x of streets)for(const s of [-1,1])for(const z of [-57,-31,-10,26,48,74]) {
  if(x===0&&z>=45)continue
  prop('lamp',x+s*6.35,.04,z,.27,5.5,.27,s)
}
for(const [x,z] of [[-7.3,28],[7.3,-12],[-7.3,-30],[60,28],[-60,-12],[7,-60]])prop('hydrant',x,0,z,.48,1.02,.48)
// Sightline through the park toward the arch stays open.
export const trees=[]
for(let x=-114;x<118;x+=9){
  if(Math.abs(x)>7 && (x>76||x<28&&x>-43))trees.push([x,-79])
  if(x%2 && Math.abs(x)>12)trees.push([x,-95])
}
for(const x of [-143,200])for(let j=0;j<14;j++)trees.push([x,j*13-77])
for(const x of [-576,-508,-439,-368,-249,-182]){
  for(const z of [-598,-551,-490,-443,-377]){
    prop('lamp',x-6,0,z,.27,5.5,.27,-1)
    prop('lamp',x+6,0,z+12,.27,5.5,.27,1)
    if(z!==-443||x!==-368)prop('car',x+4,0,z-5,1.92,1.57,4.6,Math.abs(x+z)%4)
    if(z===-551||z===-377)trees.push([x-6,z+9])
  }
}
for(const x of [-576,-508,-439,-368,-249,-182,0,67,-67]){
  if(x> -100){
    for(const z of [108,127,163,181])prop('lamp',x+6,0,z,.27,5.5,.27,1)
    continue
  }
  for(const z of [-401,-466,-524,-582])prop('hydrant',x+6.3,0,z+6.3,.48,1.02,.48)
}
for(let x=-632;x<-110;x+=18){
  if(x<-335&&x> -450)continue
  const z=x< -450?-286:-355
  trees.push([x,z])
  prop('bench',x+5,.04,z,3,.92,.75)
}
for(let z=-246;z< -42;z+=17){
  trees.push([-456,z])
  prop('lamp',-459,0,z+4,.27,5.5,.27,-1)
}
for(const x of [-73,-60,60,73])for(const z of [-52,-4,20,66])trees.push([x,z])
for(const [x,z] of trees)solid(x,0,z,.31,5.35,.31,'tree')
export const grid=new Map()
for(const b of solids) {
  for(let ix=Math.floor(b.x0/10);ix<=Math.floor(b.x1/10);ix++)
    for(let iz=Math.floor(b.z0/10);iz<=Math.floor(b.z1/10);iz++){
      const key=ix*256+iz
      if(!grid.has(key))grid.set(key,[])
      grid.get(key).push(b)
    }
}
export function near(x,z,r=.65){
  let group=[]
  for(let i=Math.floor((x-r)/10);i<=Math.floor((x+r)/10);i++)
    for(let j=Math.floor((z-r)/10);j<=Math.floor((z+r)/10);j++){
      const part=grid.get(i*256+j)
      if(part)group=group.concat(part)
    }
  return group
}
