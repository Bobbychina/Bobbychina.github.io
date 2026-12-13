import * as T from './vendor/three.module.min.js'

export function random(seed){
  return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
}
export const mat={paint:0,brick:1,roof:2,glass:3,lamp:4,skyline:5,atlas:6,wood:7,concrete:8,leaves:9,steel:10,sign:11}
const colors=new Map()
function color(c){
  if(!colors.has(c))colors.set(c,[(c>>16)/255,(c>>8&255)/255,(c&255)/255])
  return colors.get(c)
}
export const plus=(a,b,r=1)=>[a[0]+b[0]*r,a[1]+b[1]*r,a[2]+b[2]*r]
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
const unit=a=>{let n=Math.hypot(...a)||1;return a.map(x=>x/n)}
const X=[1,0,0],Y=[0,1,0],Z=[0,0,1]
const uv=[0,0,1,0,1,1,0,1]

// Build static chunks. Four independent corners per face keep normals sharp,
// with a separate UV range for the painted trim, windows and shop fronts.
export class Batch {
  constructor(){this.vertices=[];this.indices=[]}
  face(a,b,c,d,col,t=0,tex=uv,n=null){
    const rgb=color(col)
    n=n||unit(cross(plus(b,a,-1),plus(d,a,-1)))
    const idx=this.vertices.length/12
    this.indices.push(idx,idx+1,idx+2,idx+2,idx+3,idx)
    for(const [i,p] of [a,b,c,d].entries())this.vertices.push(p[0],p[1],p[2],n[0],n[1],n[2],rgb[0],rgb[1],rgb[2],tex[2*i],tex[2*i+1],t)
  }
  box(x,y,z,w,h,d,col,t=0,r=0){
    const cs=Math.cos(r),sn=Math.sin(r)
    this.prism([x,y,z],[cs*w*.5,0,sn*w*.5],[0,h*.5,0],[-sn*d*.5,0,cs*d*.5],col,t)
  }
  prism(o,u,v,w,c,t){
    const a=plus(plus(o,u,-1),v,-1),b=plus(plus(o,u),v,-1),d=plus(plus(o,u,-1),v),e=plus(plus(o,u),v)
    const p=plus(a,w),q=plus(b,w),r=plus(e,w),s=plus(d,w)
    const i=plus(a,w,-1),j=plus(b,w,-1),k=plus(e,w,-1),l=plus(d,w,-1)
    this.face(p,q,r,s,c,t);this.face(j,i,l,k,c,t)
    this.face(q,j,k,r,c,t);this.face(i,p,s,l,c,t)
    this.face(s,r,k,l,c,t);this.face(i,j,q,p,c,t)
  }
  rod(a,b,w,color,t=0,depth=w){
    const axis=plus(b,a,-1)
    const u=unit(cross(axis,Math.abs(axis[1])>Math.abs(axis[0])+Math.abs(axis[2])?Z:Y))
    const v=unit(cross(axis,u))
    this.prism(plus(a,axis,.5),u.map(x=>x*w*.5),v.map(x=>x*depth*.5),axis.map(x=>x*.5),color,t)
  }
  tube(x,y,z,rad,h,c,t=0,n=14,top=rad){
    const pt=(i,r,l)=>[x+Math.cos(i*2*Math.PI/n)*r,l,z+Math.sin(i*2*Math.PI/n)*r]
    for(let i=0;i<n;i++){
      const a=pt(i,rad,y),b=pt(i+1,rad,y),p=pt(i,top,y+h),q=pt(i+1,top,y+h)
      this.face(b,a,p,q,c,t)
      this.face([x,y+h,z],q,p,[x,y+h,z],c,t,uv,Y)
      this.face([x,y,z],a,b,[x,y,z],c,t,uv,[0,-1,0])
    }
  }
  plane(x,y,z,w,h,angle,c,t=0,tex=uv){
    const dx=Math.cos(angle)*w/2,dz=Math.sin(angle)*w/2
    this.face([x-dx,y-h/2,z-dz],[x+dx,y-h/2,z+dz],[x+dx,y+h/2,z+dz],[x-dx,y+h/2,z-dz],c,t,tex)
  }
  mesh(material){
    const g=new T.BufferGeometry()
    const data=new T.InterleavedBuffer(new Float32Array(this.vertices),12)
    for(const [key,n,off] of [['position',3,0],['normal',3,3],['color',3,6],['uv',2,9],['kind',1,11]]){
      g.setAttribute(key,new T.InterleavedBufferAttribute(data,n,off))
    }
    g.setIndex(this.indices)
    g.computeBoundingSphere()
    this.indices=[];this.vertices=[]
    const mesh=new T.Mesh(g,material)
    mesh.matrixAutoUpdate=false
    return mesh
  }
}
