import * as T from './vendor/three.module.min.js'

export function wrist(){
  const group=new T.Group()
  const colors=[0x253951,0x182a3b,0x142031,0x966044,0xd88841,0xe1b880,0x647789,0xd0d6d6]
  const materials=colors.map((color,i)=>new T.MeshStandardMaterial({
    color,roughness:i>5?.38:.82,metalness:i>5?.64:.07
  }))
  const ball=new T.SphereGeometry(1,18,12)
  function pad(a,w,h,d,k,rot=0){
    const part=new T.Mesh(ball,materials[k])
    part.position.set(...a)
    part.rotation.z=rot
    part.scale.set(w,h,d);group.add(part)
  }
  const up=new T.Vector3(0,1,0)
  function part(a,b,r,t,k,n=16){
    const A=new T.Vector3(...a),B=new T.Vector3(...b)
    const mesh=new T.Mesh(new T.CylinderGeometry(t,r,A.distanceTo(B),n),materials[k])
    mesh.position.lerpVectors(A,B,.5)
    mesh.quaternion.setFromUnitVectors(up,B.sub(A).normalize())
    group.add(mesh)
  }
  // Coat gathered under a double stitched cuff.
  const forearm=i=>[.319+.142*i,-.245-.169*i,-.64+.256*i]
  part(forearm(1.5),forearm(.37),.102,.073,0,24)
  for(const [i,j,k,r] of [[.74,.77,1,.094],[.64,.7,1,.09],[.36,.62,0,.088],[.29,.42,2,.084],[.28,.3,5,.082],[.23,.28,4,.081],[.21,.23,2,.081],[.1,.21,1,.076]]){
    part(forearm(i),forearm(j),r,r*1.03,k,28)
  }
  part([.322,-.227,-.624],[.28,-.165,-.72],.067,.063,2)
  pad([.277,-.181,-.707],.069,.082,.063,1,-.48)
  pad([.265,-.181,-.661],.048,.058,.02,3,-.48)
  // Four fingers curl around the upper handle. Offset the thumb below them.
  for(let j=0;j<4;j++){
    const x=.26+j*.023,y=-.129-j*.012,z=-.754+j*.006
    const joint=[x-.015,y+.018,z-.013]
    pad([x,y,z],.018,.02,.028,2)
    part([x+.009,y-.013,z+.012],joint,.014,.017,1)
    pad(joint,.016,.018,.018,3)
    part(joint,[x-.029,y+.002,z-.058],.016,.013,2)
    pad([x-.028,y+.002,z-.057],.014,.015,.014,1)
  }
  part([.258,-.204,-.675],[.209,-.158,-.711],.03,.022,3)
  pad([.21,-.157,-.711],.022,.022,.022,2)
  part([.209,-.158,-.711],[.198,-.136,-.755],.022,.018,1)
  pad([.198,-.136,-.755],.018,.02,.019,2)
  // Braided cable runs through a brass fairlead above the knuckles.
  const muzzle=new T.Vector3(.253,-.083,-.805)
  const joint=i=>[muzzle.x+.106*i,muzzle.y-.125*i,muzzle.z+.208*i]
  part(joint(.04),joint(1.04),.029,.041,6)
  for(const [i,k] of [[0,4],[.08,2],[.21,5],[.46,1],[.6,1],[.83,7],[1,2]]){
    part(joint(i),joint(i+.045),.033+i*.01,.033+i*.01,k)
  }
  for(let i=0;i<6;i++)pad([.335+i*.003,-.221-i*.003,-.589+i*.007],.004,.003,.003,5)
  const fill=new T.HemisphereLight(0xd6e7ff,0x73554e,1.98)
  const rim=new T.DirectionalLight(0xffbd80,3.3)
  rim.position.set(-.6,.7,-.28)
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(65,1,.02,4)
  scene.add(camera,fill,rim,group)
  return {scene,camera,muzzle,group}
}
