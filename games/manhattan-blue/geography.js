// Metres in the compressed game world. Both bridge axes run towards Brooklyn.
export const brooklyn={west:-149,east:207,north:-99,south:204}
export const banks=[
  brooklyn,
  {west:-655,east:-106,north:-633,south:-346},
  {west:-655,east:-450,north:-346,south:-33},
  {west:-450,east:-335,north:-346,south:-274}
]
export function dry(x,z) {
  return banks.some(b=>x>=b.west&&x<=b.east&&z>=b.north&&z<=b.south)
}
export function safeGround(x,z){
  // Check across parcel seams so connected districts keep sharing checkpoints.
  return dry(x-2,z-2)&&dry(x+2,z-2)&&dry(x-2,z+2)&&dry(x+2,z+2)
}
function span(x,z,cos,from,to,length,halfWidth,bottom,top){
  const sin=Math.sqrt(1-cos*cos)
  return {
    x,z,cos,sin,from,to,span:length,halfWidth,bottom,top,
    along:(u,v)=>(u-x)*cos+(v-z)*sin,
    across:(u,v)=>(u-x)*sin-(v-z)*cos,
    at:(s,t=0)=>({x:x+s*cos+t*sin,z:z+s*sin-t*cos})
  }
}
export const bridge={...span(0,-125,.736,-467,186,290,15.3,30.6,36.94),deck:33,height:78}
export const stoneBridge=span(-190,-30,.9,-350,73,241,10.5,18.5,21.5)
export const spans=[bridge,stoneBridge]
for(const road of spans){
  road.clearance=road===bridge?4.22:3.95
  road.posts=[]
  for(const s of [0,-road.span])for(const side of [-1,1]){
    if(road===bridge)road.posts.push({s0:s-2.65,s1:s+2.65,t0:side===1?4.45:-13.98,t1:side===1?13.98:-4.45,bottom:road.top,top:80})
    else road.posts.push({s0:s-4.5,s1:s+4.5,t0:side===1?4.1:-16.8,t1:side===1?16.8:-4.1,bottom:road.top,top:54})
  }
}
// Use the same straight segments between suspenders for drawing and aiming.
bridge.cableHeight=s=>{
  if(s>0||s< -bridge.span){
    const u=(s>0?s:-s-bridge.span)/180
    return bridge.height+.3-38*u*(2-u)
  }
  return bridge.height+.3-38*4*(-s/bridge.span)*(1+s/bridge.span)
}
stoneBridge.cableHeight=s=>23+31*Math.pow(Math.cos(Math.PI*s/stoneBridge.span),2)
export const landings=spans.flatMap(road=>[-1,1].map(side=>{
  const point=road.at(side<0?road.from:road.to)
  const steps=Math.ceil(road.top/.24)
  return {...point,side,road,steps,foot:point.z+side*(16+steps*.38)}
}))
export const viewpoints=[
  {...bridge.at(178),y:bridge.top,yaw:-Math.atan2(bridge.cos,bridge.sin)},
  {x:-274,y:32,z:-436,yaw:2.66},
  {...stoneBridge.at(-342),y:stoneBridge.top,yaw:Math.PI-Math.atan2(stoneBridge.cos,stoneBridge.sin)}
]

// Shoreline segments that aren't shared by two land parcels.
export const waterfront=[
  [-149,-99,207,-99],[-149,-99,-149,204],
  [-335,-346,-106,-346],[-335,-346,-335,-274],[-450,-274,-335,-274],
  [-450,-274,-450,-33],[-655,-33,-450,-33]
]
export const quayNames=['MARKET   HALL','CHERRY   PRINT','EAST   BROADWAY','PIKE   COFFEE',
  'CANAL   SUPPLY','PEARL   PRESS','THE   SEAPORT','PARK   ROW','MOTT   TEA','WATER   &   CO',
  'ORCHARD   RECORDS','BANK   OF   HUDSON','DOCK   NO.   9','BAXTER   LOFTS','THE   EXCHANGE','CATHAY   BAKERY']

// Each parcel is a pair of roof heights, west to east, divided by a service alley.
// Low sheds along the shore, narrow tenements at the bridge and towers inland.
export function districts(block){
  let serial=0
  function add(x0,x1,z0,z1,h,zone){
    const i=serial++
    const b=block(x0,x1,z0,z1,h,(i*7+Math.floor(i/5))%4,quayNames[i%quayNames.length])
    b.zone=zone
    b.shop=32+i%quayNames.length
    return b
  }
  function row(zone,z0,z1,parcels){
    for(const [x0,x1,a,b] of parcels){
      if(!b){add(x0,x1,z0,z1,a,zone);continue}
      const mid=(x0+x1)/2+((serial*5)%7-3)
      add(x0,mid-2.45,z0,z1,a,zone)
      add(mid+2.45,x1,z0,z1,b,zone)
    }
  }
  // Expanded Brooklyn approach. Street lines lead to the two stairways.
  row('yard',-61,-29,[[123,155,12],[161,192,17]])
  row('yard',-13,29,[[164,194,17]])
  row('yard',45,77,[[163,192,28]])
  row('yard',95,134,[[-134,-76,18,25],[-58,-9,20,33],[9,58,27,19],[76,123,23,33],[141,193,27,21]])
  row('yard',151,190,[[-134,-76,25,17],[-58,-9,37,23],[9,58,21,31],[76,123,29,41],[141,193,21,18]])
  // South Street and the approaches to the Manhattan Bridge.
  row('quay',-392,-365,[[-632,-585,26,18],[-567,-517,38,24],[-499,-448,18,21],
    [-430,-377,24,31],[-359,-321,18],[-301,-258,13,17],[-240,-191,16,28],[-173,-122,20,16]])
  row('loft',-457,-415,[[-632,-585,34,39],[-567,-517,49,27],[-499,-448,31,22],
    [-430,-377,28,21],[-289,-258,32],[-240,-191,25,19],[-173,-122,17,46]])
  row('loft',-515,-475,[[-632,-585,48,25],[-567,-517,27,33],[-499,-448,32,23],
    [-430,-377,42,21],[-319,-258,24,34],[-240,-191,29,23],[-173,-122,33,19]])
  row('loft',-573,-533,[[-632,-585,28,34],[-567,-517,28,18],[-499,-448,36,44],
    [-430,-377,23,31],[-359,-316,19,27],[-298,-258,22,26],[-240,-191,24,41],[-173,-122,31]])
  row('loft',-620,-591,[[-632,-585,54,31],[-567,-517,29,33],[-499,-448,31,28],
    [-430,-377,35,48],[-359,-316,33],[-298,-258,41,23],[-240,-191,32,28],[-173,-122,48]])
  // The bend in the East River opens towards the taller downtown blocks.
  row('quay',-346,-296,[[-632,-585,28,43],[-567,-517,18,29],[-499,-448,25,20],[-430,-377,23,16],[-369,-349,27]])
  row('tower',-277,-234,[[-632,-585,73],[-567,-529,42],[-482,-462,35]])
  row('tower',-216,-156,[[-632,-587,53],[-569,-532,29]])
  row('tower',-139,-99,[[-632,-585,62],[-567,-517,37,25],[-499,-464,20]])
  row('quay',-81,-48,[[-632,-585,30,19],[-567,-517,19,27],[-499,-464,18]])
}
