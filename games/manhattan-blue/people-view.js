import * as T from './vendor/three.module.min.js'
import {visibleDistance} from './crowd.js'
import {sides} from './ragdoll.js'

// Rain coats, knit caps, denim and leather. Values are in the city's display
// colour space so the coats receive the same sunset and window light as the street.
const outfits=[
  [0xf7b953,0x354566,0x944537,0xf1bb91,0x482e26],
  [0x4b8c98,0x2e3647,0xf6ddac,0xae6845,0x261c21],
  [0x895064,0x353344,0xf4b673,0xffcea2,0x864831],
  [0xc06045,0x303f58,0x324458,0xc98b61,0x342524],
  [0xc2b095,0x424450,0x5b2835,0x9a5c3f,0x1a1a23],
  [0x476381,0x564e44,0xb9cccb,0xe1a77d,0x544033],
  [0x688366,0x2f3447,0xe39c4e,0xefbd8b,0xad714a]
]
const up=new T.Vector3(0,1,0)
const right=new T.Vector3(),vertical=new T.Vector3(),forward=new T.Vector3()
const basis=new T.Matrix4(),matrix=new T.Matrix4(),q=new T.Quaternion(),rotation=new T.Quaternion()
const pos=new T.Vector3(),v=new T.Vector3(),size=new T.Vector3(),tint=new T.Color()
const shadowVert=`
varying vec2 coord;
void main(){
  coord=uv-.5;
  gl_Position=projectionMatrix*viewMatrix*instanceMatrix*vec4(position,1.);
}`
const shadowFrag=`
varying vec2 coord;
void main(){
  gl_FragColor=vec4(.045,.075,.125,.56*(1.-smoothstep(.04,.49,length(coord))));
}`

export function peopleView(scene,material){
  function batch(shape,n,mat=material){
    const m=new T.InstancedMesh(shape,mat,n)
    m.frustumCulled=false
    m.count=0
    m.instanceMatrix.setUsage(T.DynamicDrawUsage)
    if(mat===material)m.setColorAt(0,tint)
    scene.add(m)
    return m
  }
  const round=batch(new T.SphereGeometry(1,10,7),4096)
  const cloth=batch(new T.CylinderGeometry(.82,1,1,10),2048)
  const ground=batch(new T.PlaneGeometry(1,1).rotateX(-Math.PI/2),128,
    new T.ShaderMaterial({vertexShader:shadowVert,fragmentShader:shadowFrag,transparent:true,depthWrite:false}))
  const meshes=[round,cloth,ground]
  function append(m,color,quat){
    matrix.compose(pos,quat,size)
    m.setMatrixAt(m.count,matrix)
    if(m.instanceColor)m.setColorAt(m.count,tint.setHex(color,T.SRGBColorSpace).convertLinearToSRGB())
    m.count++
  }
  let scale
  function pad(origin,x,y,z,w,h,d,color){
    pos.copy(origin).addScaledVector(right,x*scale).addScaledVector(vertical,y*scale).addScaledVector(forward,z*scale)
    size.set(w,h,d).multiplyScalar(scale)
    append(round,color,rotation)
  }
  function sleeve(a,b,r,color,start=-.06,end=1.06){
    v.subVectors(b,a)
    pos.copy(a).addScaledVector(v,(start+end)*.5)
    size.set(r*scale,Math.max(.0001,v.length()*(end-start)),r*scale)
    q.setFromUnitVectors(up,v.normalize())
    append(cloth,color,q)
  }
  function dress(c,close){
    const {joints:j,id}=c
    const [coat,jeans,scarf,skin,hair]=outfits[id%outfits.length]
    scale=c.scale
    const [hips,chest,head]=j
    vertical.subVectors(chest,hips).normalize()
    right.subVectors(j[12],j[6]).normalize()
    forward.crossVectors(right,vertical).normalize()
    right.crossVectors(vertical,forward)
    rotation.setFromRotationMatrix(basis.makeBasis(right,vertical,forward))
    pad(hips,0,.044,0,.193,.154,.142,jeans)
    pad(hips,0,.227,0,.215,.29,.158,coat)
    pad(chest,0,-.078,0,.251,.206,.165,coat)
    pad(hips,0,.07,0,.222,.093,.166,coat)
    pad(chest,0,.057,.007,.155,.071,.141,scarf)
    pad(chest,0,.073,-.081,.18,.112,.129,coat)
    pad(head,0,0,0,.107,.143,.115,skin)
    pad(head,0,.07,-.017,.12,.106,.129,hair)
    if(id%3===0){
      pad(head,0,.115,-.008,.132,.096,.136,scarf)
      pad(head,0,.074,-.006,.137,.042,.145,scarf)
    }else if(id%3===1){
      pad(head,0,.073,-.1,.093,.105,.078,hair)
    }
    if(close){
      pad(head,0,-.017,.11,.019,.031,.021,skin)
      pad(head,0,-.064,.102,.023,.005,.007,0x9c5c4d)
      pad(hips,.01,.26,.15,.009,.249,.013,0x443d41)
      pad(chest,-.063,-.027,.14,.053,.157,.025,scarf)
      if(id%2){
        pad(chest,0,-.17,-.176,.187,.236,.115,0x253242)
        pad(chest,0,-.244,-.246,.147,.11,.065,0x3b4654)
      }
    }
    for(const {sign,hip,knee,ankle,shoulder,elbow,hand} of sides){
      pad(j[shoulder],0,-.018,0,.091,.098,.091,coat)
      sleeve(j[shoulder],j[elbow],.094,coat)
      sleeve(j[elbow],j[hand],.078,coat,-.08,.94)
      pad(j[hand],0,-.028,0,.048,.082,.055,skin)
      sleeve(j[hip],j[knee],.098,jeans)
      sleeve(j[knee],j[ankle],.079,jeans)
      pad(j[ankle],0,-.017,.039,.073,.068,.144,0x272837)
      if(close){
        pad(head,sign*.043,.006,.106,.011,.009,.008,0x36252c)
        pad(head,sign*.043,.028,.102,.024,.007,.008,hair)
        pad(head,sign*.106,-.01,-.008,.015,.032,.022,skin)
        pad(j[elbow],0,0,0,.078,.079,.077,coat)
        pad(j[knee],0,0,0,.08,.082,.084,jeans)
        pad(j[ankle],0,-.06,.046,.074,.022,.15,0xd4c8af)
        sleeve(j[elbow],j[hand],.071,jeans,.8,.92)
        if(id%2)pad(chest,sign*.153,-.062,.112,.027,.148,.032,0x272e3d)
      }
    }
    // Thin pale loops come apart as the pedestrian gets back up.
    if(c.mode==='ragdoll'&&c.age<1.28){
      for(let i=0;i<4;i++)pad(hips,0,.148+i*.07,0,.251,.012,.19,0xf0faff)
    }
    pos.set(hips.x,c.ground+.008,hips.z)
    const spread=1+Math.min(1,Math.abs(hips.y-1))*.72
    size.set(1.04*spread,1,1.24*spread)
    append(ground,0,q.identity())
  }
  const facing=new T.Vector3()
  return (crowd,camera)=>{
    for(const m of meshes)m.count=0
    camera.getWorldDirection(facing)
    for(const c of crowd.active){
      v.subVectors(c.joints[1],camera.position)
      const distance=v.length()
      if(!visibleDistance(distance)||v.dot(facing)<-1.9)continue
      dress(c,distance<24)
    }
    for(const m of meshes){
      m.visible=m.count>0
      m.instanceMatrix.needsUpdate=true
      if(m.instanceColor)m.instanceColor.needsUpdate=true
    }
  }
}

// Wind three strands around the launch direction, then let the slack fall.
export function silkView(scene){
  const geo=new T.BufferGeometry()
  const positions=new T.BufferAttribute(new Float32Array(3*2*32*6),3)
  geo.setAttribute('position',positions)
  const material=new T.LineBasicMaterial({color:0xe4faff,transparent:true,depthWrite:false})
  const silk=new T.LineSegments(geo,material)
  silk.frustumCulled=false
  scene.add(silk)
  const side=new T.Vector3(),normal=new T.Vector3(),dir=new T.Vector3(),end=new T.Vector3()
  return (shot,start)=>{
    silk.visible=!!shot
    if(!shot)return
    const {match,age}=shot
    end.copy(match?match.person.joints[match.joint]:shot.end)
    dir.subVectors(end,start).normalize()
    side.crossVectors(dir,up).normalize()
    normal.crossVectors(dir,side)
    const alpha=Math.min(1,(.36-age)*4.8)
    material.opacity=alpha
    let index=0
    for(let j=0;j<6;j++){
      for(let i=0;i<=32;i++){
        const t=i/32
        const angle=j*Math.PI/3+t*14+age*9
        const width=(.015+.045*t+.12*(1-alpha))*Math.sin(t*Math.PI)
        pos.lerpVectors(start,end,t).addScaledVector(side,Math.cos(angle)*width).addScaledVector(normal,Math.sin(angle)*width)
        pos.y-=age*age*7*t*(1-t)
        if(i>0)positions.setXYZ(index++,pos.x,pos.y,pos.z)
        if(i<32)positions.setXYZ(index++,pos.x,pos.y,pos.z)
      }
    }
    positions.needsUpdate=true
  }
}
