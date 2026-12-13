import * as T from './vendor/three.module.min.js'
import { Batch } from './geometry.js'
import { blocks,props,bridge } from './layout.js'
import { warehouse,climbing,pavement,rooftop,streetProps } from './streets.js'
import { manhattanBridge,skyline } from './river.js'
import { park,ferry,train } from './park.js'
import { textures } from './materials.js'
import { vertex, city, skyVertex, sky, wet } from './shaders.js'

import {wrist} from './wrist.js'

export function createView(canvas){
  const renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance',alpha:false})
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(54,1,.055,1700)
  const mirror=new T.PerspectiveCamera()
  const {bricks,atlas,noise,groundMap,leaves}=textures()
  const shadow=new T.WebGLRenderTarget(3072,3072)
  shadow.depthTexture=new T.DepthTexture(3072,3072,T.UnsignedIntType)
  const refl=new T.WebGLRenderTarget(800,450)
  const uniforms={
    clock:{value:0},noiseMap:{value:noise},bricks:{value:bricks},atlas:{value:atlas},
    leaves:{value:leaves},shadeMap:{value:shadow.depthTexture},lightVP:{value:new T.Matrix4()},
    groundMap:{value:groundMap},mirrorMap:{value:refl.texture},size:{value:new T.Vector2()},reflected:{value:false}
  }
  const shader=(frag,vert=vertex,side=T.FrontSide)=>new T.ShaderMaterial({
    vertexShader:vert,fragmentShader:frag,uniforms,side
  })
  const base=shader(city,vertex,T.DoubleSide)
  const add=g=>{
    const mesh=g.mesh(base);scene.add(mesh);return mesh
  }
  blocks.forEach((b,i)=>add(warehouse(b,i)))
  const details=new Batch()
  for(const o of props){rooftop(details,o);streetProps(details,o)}
  climbing(details)
  add(details)
  add(manhattanBridge())
  add(park())
  add(skyline())
  const {g,wet:roads}=pavement()
  add(g)
  // The sun and architecture stay fixed. Bake depth only once.
  const light=new T.OrthographicCamera(-149,149,149,-149,1,590)
  light.position.set(-252,147,-114)
  light.lookAt(0,0,0)
  light.updateMatrixWorld()
  uniforms.lightVP.value.multiplyMatrices(light.projectionMatrix,light.matrixWorldInverse)
  scene.overrideMaterial=new T.MeshBasicMaterial({side:T.DoubleSide})
  function bake(){
    renderer.setRenderTarget(shadow);renderer.render(scene,light);renderer.setRenderTarget(null)
  }
  bake()
  scene.overrideMaterial.dispose()
  scene.overrideMaterial=null
  const water=roads.mesh(shader(wet))
  scene.add(water)
  const skyBox=new T.Mesh(new T.BoxGeometry(2,2,2),shader(sky,skyVertex,T.BackSide))
  skyBox.material.depthWrite=false;skyBox.frustumCulled=false;skyBox.renderOrder=15
  scene.add(skyBox)
  const boat=add(ferry()),subway=add(train())
  subway.rotation.y=-Math.atan2(bridge.sin,bridge.cos)
  const {scene:hands,camera:handCamera,muzzle,group:glove}=wrist()
  const cord=new T.Mesh(new T.CylinderGeometry(.015,.005,1,8),new T.MeshBasicMaterial({color:0xffdfac}))
  const axis=new T.Vector3(0,1,0),anchor=new T.Vector3(),direction=new T.Vector3(),end=new T.Vector3()
  scene.add(cord)
  function resize(){
    const w=innerWidth,h=innerHeight
    const scale=Math.min(devicePixelRatio,Math.sqrt(2560*1440/(w*h)))
    renderer.setSize(Math.round(w*scale),Math.round(h*scale),false)
    renderer.getDrawingBufferSize(uniforms.size.value)
    refl.setSize(Math.ceil(w*scale*.5),Math.ceil(h*scale*.5))
    camera.aspect=handCamera.aspect=w/h
    handCamera.updateProjectionMatrix()
    camera.updateProjectionMatrix()
  }
  resize()
  renderer.compile(hands,handCamera)
  addEventListener('resize',resize)
  return {
    gpu:renderer.getContext().getParameter(renderer.getContext().VERSION),
    draw(p,yaw,pitch,fov,time,candidate,marker){
      const y=p.y+1.63-p.land+p.stepOffset
      camera.position.set(p.x,y,p.z)
      camera.rotation.set(pitch,-yaw,0,'YXZ')
      camera.fov=fov;camera.updateProjectionMatrix();camera.updateMatrixWorld()
      uniforms.clock.value=time
      boat.position.set(-275+(time*4.5+135)%468,.25*Math.sin(time*1.5)-.34,-178)
      boat.rotation.y=-.24
      boat.updateMatrix()
      const s=235-((time*12+93)%750)
      subway.position.set(bridge.cos*s-7.65,bridge.deck+3.05,bridge.z+bridge.sin*s+8.24)
      subway.updateMatrix()
      cord.visible=!!p.rope
      if(p.rope){
        anchor.copy(p.rope.a)
        // Map the hand camera muzzle into the actual view's projection.
        const scale=Math.tan(fov*Math.PI/360)/Math.tan(65*Math.PI/360)
        const local=anchor.clone().applyMatrix4(camera.matrixWorldInverse).normalize()
        glove.position.set(local.x*.061,local.y*.036-.057,0)
        end.copy(muzzle).add(glove.position)
        end.x*=scale;end.y*=scale
        end.applyMatrix4(camera.matrixWorld)
        direction.subVectors(anchor,end)
        cord.position.lerpVectors(anchor,end,.5)
        cord.scale.y=direction.length()
        cord.quaternion.setFromUnitVectors(axis,direction.normalize())
      }
      const a=p.rope?.a||candidate
      if(a){
        anchor.copy(a).project(camera)
        marker.hidden=anchor.z>1 || anchor.z<0 || Math.abs(anchor.x)>1 || Math.abs(anchor.y)>1
        marker.style.transform='translate('+Math.round((anchor.x*.5+.5)*innerWidth)+'px,'+Math.round((.5-anchor.y*.5)*innerHeight)+'px)'
      }else marker.hidden=true
      mirror.copy(camera)
      mirror.position.y=-y
      mirror.rotation.set(-pitch,-yaw,0,'YXZ')
      uniforms.reflected.value=true
      water.visible=false
      renderer.setRenderTarget(refl)
      renderer.render(scene,mirror)
      renderer.setRenderTarget(null)
      water.visible=true
      uniforms.reflected.value=false
      renderer.render(scene,camera)
      if(p.rope){
        renderer.autoClear=false
        renderer.clearDepth()
        renderer.render(hands,handCamera)
        renderer.autoClear=true
      }
    }
  }
}
