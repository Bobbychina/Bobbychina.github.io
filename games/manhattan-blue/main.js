import {Runner,target,step} from './motion.js'
import {viewpoints} from './geography.js'
import {createView} from './view.js'
import {fieldAudio} from './audio.js'
const $=key=>document.getElementById(key)
const canvas=$('scene'),hud=$('hud'),guide=$('guide')
const audio=fieldAudio()
let lang=new URLSearchParams(location.search).get('lang')
try{lang||=localStorage.getItem('bobbychina.lang')}catch{}
lang||=navigator.language
const en=lang.startsWith('en'),tw=/TW|HK|Hant/.test(lang)
const strings={
  name:['曼哈顿蓝调','曼哈頓藍調','Manhattan Blue'],
  back:['游戏厅','遊戲廳','Arcade'],keys:['操作','操作','Controls'],
  loading:['正在铺设街道…','正在鋪設街道…','Loading the waterfront…'],
  ready:['点击画面，按 W 起跑。瞄准屋沿按住左键摆荡。按 2 上桥，按 3 从曼哈顿起跑。','點擊畫面，按 W 起跑。瞄準屋沿按住左鍵擺盪。按 2 上橋，按 3 從曼哈頓起跑。','Click to look. W to run. Hold left click on a rooftop. 2 for the bridge, 3 for Manhattan.'],
  move:['移动，方向键也能转头','移動，方向鍵也能轉頭','Move. Arrow keys look around.'],
  sprint:['按住冲刺、翻栏，斜贴墙面短跑','按住衝刺、翻欄，斜貼牆面短跑','Sprint, vault, run along a wall at an angle'],
  jump:['跳跃。迎向边沿或梯子按住攀爬','跳躍。迎向邊沿或梯子按住攀爬','Jump. Hold into a ledge or ladder to climb.'],
  mouse:['左键 / E','左鍵 / E','Click / E'],
  swing:['瞄准屋面或屋沿，按住挂索，松手飞出','瞄準屋面或屋沿，按住掛索，鬆手飛出','Aim at a roof or ledge. Hold to swing, release to fly.'],
  places:['布鲁克林 / 曼哈顿大桥 / 唐人街 / 布鲁克林大桥','布魯克林 / 曼哈頓大橋 / 唐人街 / 布魯克林大橋','DUMBO / Manhattan Bridge / Chinatown / Brooklyn Bridge'],
  pause:['定格观景 / 隐藏界面','定格觀景 / 隱藏介面','Freeze and look / Hide HUD'],
  zoom:['按住拉近 / 切换声音','按住拉近 / 切換聲音','Hold to zoom / Toggle sound'],
  reset:['安全落点 / 开场屋顶','安全落點 / 開場屋頂','Last safe spot / Starting roof'],
  esc:['释放鼠标 / 操作说明','釋放滑鼠 / 操作說明','Free cursor / Controls'],
  hint:['金环标出实际挂点，沿屋沿移动准星就能换位置。按 S 放绳。朝墙按住 W 和空格可接翻上。桥面抬头也能勾住主缆。','金環標出實際掛點，沿屋沿移動準星就能換位置。按 S 放繩。朝牆按住 W 和空白鍵可接翻上。橋面抬頭也能勾住主纜。','Aim along a roofline or bridge cable. S pays out line. Hold W and Space toward the wall to climb over the edge.'],
  paused:['观景中，按 P 继续','觀景中，按 P 繼續','Looking around. P to resume.'],
  resume:['点击画面继续','點擊畫面繼續','Click to resume'],
  drag:['按住右键转头，用 E 挂索','按住右鍵轉頭，用 E 掛索','Right drag to look. Hold E to swing.'],
  mute:['已静音','已靜音','Sound off'],unmute:['已开启声音','已開啟聲音','Sound on'],
  failed:['无法绘制场景，请检查 WebGL 2 和硬件加速。','無法繪製場景，請檢查 WebGL 2 和硬體加速。','Unable to draw the city. Check WebGL 2 and hardware acceleration.']
}
const label=k=>strings[k][en?2:tw?1:0]
document.documentElement.lang=en?'en':tw?'zh-TW':'zh-CN'
document.title=label('name')
for(const el of document.querySelectorAll('[data-i]'))el.textContent=label(el.dataset.i)
canvas.setAttribute('aria-label',document.title)
const keys=new Set(),events=[]
const p=new Runner((k,v)=>{
  if(k==='recover'){
    keys.clear()
    ctrl.x=ctrl.z=0
    ctrl.sprint=ctrl.hold=ctrl.brake=false
  }else audio.play(k,v)
  if(k!=='step'){events.push([k,Math.round(tick*step*100)/100]);if(events.length>24)events.shift()}
})
// Keep high-refresh displays moving between the fixed physics samples.
const prev={},pose={}
function rememberPose(){prev.x=p.x;prev.y=p.y;prev.z=p.z}
rememberPose()
let yaw=0,pitch=.036,fov=54,started=false,frozen=false,suspended=false,locked=false,drag=false
let last=performance.now(),elapsed=0,tick=0,acc=0,pulse=0,aim,view
const down=k=>keys.has(k)
const ctrl={x:0,z:0,sprint:false,hold:false,brake:false}
const clampPitch=v=>Math.min(1.48,Math.max(-1.52,v))
const paused=()=>suspended||frozen||!guide.hidden
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches
function notice(k,ms=0){
  clearTimeout(pulse)
  $('status').hidden=!k
  if(k)$('status').textContent=label(k)
  if(ms)pulse=setTimeout(()=>notice(frozen?'paused':''),ms)
}
function help(show){
  guide.hidden=!show
  $('help').setAttribute('aria-expanded',String(show))
  if(show){hud.hidden=false;keys.clear();p.release()}
  $('title').hidden=started||show
}
function begin(){
  if(!view)return
  started=true;suspended=false
  $('title').hidden=true
  help(false);notice(frozen?'paused':'')
  audio.start()
}
function orient(dx,dy){
  const sensitivity=.00215*(down('KeyF')?.52:1)
  yaw+=dx*sensitivity;pitch=clampPitch(pitch-dy*sensitivity)
}
function cast(){
  if(!paused() && !p.rope)p.attach(target(p,yaw,pitch,fov,innerWidth/innerHeight))
}
function halt(){
  keys.clear();p.release()
  drag=false
  if(started){suspended=true;hud.hidden=false;notice('resume')}
  audio.update(p,true)
}
$('help').onclick=()=>help(guide.hidden)
canvas.oncontextmenu=e=>e.preventDefault()
canvas.onmousedown=e=>{
  if(!view)return
  if(e.button===2){begin();drag=true;return}
  if(e.button!==0)return
  const wasLive=locked && !paused()
  begin()
  if(!locked){
    try{canvas.requestPointerLock()?.catch(()=>notice('drag',4200))}catch{notice('drag',4200)}
  }else if(wasLive){keys.add('MouseLeft');cast()}
}
document.addEventListener('pointerlockchange',()=>{
  locked=document.pointerLockElement===canvas
  if(!locked)halt()
  else {suspended=false;notice(frozen?'paused':'')}
})
document.addEventListener('mousemove',e=>{if(locked||drag)orient(e.movementX,e.movementY)})
document.addEventListener('mouseup',e=>{
  if(e.button===2)drag=false
  if(e.button===0){keys.delete('MouseLeft');if(!down('KeyE'))p.release()}
})
addEventListener('blur',halt)
document.addEventListener('visibilitychange',()=>{if(document.hidden)halt()})
addEventListener('keydown',e=>{
  if(!view||e.altKey||e.ctrlKey||e.metaKey)return
  const k=e.code
  if(e.target.closest('button,a')&&(k==='Enter'||k==='Space'))return
  if(k==='Space'||k==='Home'||k.startsWith('Arrow'))e.preventDefault()
  if(e.repeat)return
  if(k==='Slash'||k==='KeyK'){help(guide.hidden);return}
  if(k==='Escape'&&!locked){help(false);halt();return}
  if(!guide.hidden)return
  if(k==='KeyH'){hud.hidden=!hud.hidden;return}
  if(k==='KeyM'){notice(audio.toggle()?'mute':'unmute',1300);return}
  if(/^Digit[1-4]$/.test(k)){
    if(!started||suspended)begin()
    const point=viewpoints[Number(k.at(-1))-2]
    p.reset(true,point);rememberPose()
    yaw=point?.yaw??0;pitch=point?-.075:.036
    frozen=false;notice('');return
  }
  if(!/^(Key[WASDEFRP]|Home|Space|Arrow.+|Shift.+)$/.test(k))return
  if(!started||suspended)begin()
  if(k==='KeyP'){frozen=!frozen;notice(frozen?'paused':'');return}
  if(k==='KeyR'||k==='Home'){
    p.reset(k==='Home');rememberPose()
    if(k==='Home'){yaw=0;pitch=.036}
    frozen=false;notice('');return
  }
  keys.add(k)
  if(!paused()&&k==='Space')p.jump()
  if(k==='KeyE')cast()
})
addEventListener('keyup',e=>{
  keys.delete(e.code)
  if(e.code==='KeyE' && !down('MouseLeft'))p.release()
})
function update(dt){
  const rotate=1.85*dt
  yaw+=rotate*(down('ArrowRight')-down('ArrowLeft'))
  pitch=clampPitch(pitch+rotate*(down('ArrowUp')-down('ArrowDown')))
  const forward=down('KeyW')-down('KeyS'),right=down('KeyD')-down('KeyA')
  const amt=Math.max(1,Math.hypot(forward,right))
  ctrl.x=(Math.sin(yaw)*forward+Math.cos(yaw)*right)/amt
  ctrl.z=(-Math.cos(yaw)*forward+Math.sin(yaw)*right)/amt
  ctrl.sprint=down('ShiftLeft')||down('ShiftRight')
  ctrl.hold=down('Space');ctrl.brake=down('KeyS')
  if(!paused()){
    acc+=dt
    while(acc>=step){
      rememberPose()
      p.tick(ctrl);tick++;acc-=step
      if(Math.hypot(p.x-prev.x,p.y-prev.y,p.z-prev.z)>.6)rememberPose()
    }
    elapsed+=dt
  }
  const wanted=down('KeyF')?35:!started?54:reduced?64:63+Math.min(5,Math.hypot(p.vx,p.vz)*.22)
  fov+=(wanted-fov)*(1-Math.exp(-dt*6))
  audio.update(p,paused())
  aim=!p.rope && started?target(p,yaw,pitch,fov,innerWidth/innerHeight):null
  $('dot').hidden=!started||!guide.hidden||suspended
  document.querySelector('nav').hidden=locked&&!suspended
}
function frame(t){
  const dt=Math.min(.083,Math.max(0,(t-last)/1000));last=t
  update(dt)
  const blend=acc/step
  pose.x=prev.x+(p.x-prev.x)*blend
  pose.y=prev.y+(p.y-prev.y)*blend
  pose.z=prev.z+(p.z-prev.z)*blend
  pose.land=reduced?0:p.land
  pose.stepOffset=p.stepOffset
  pose.rope=p.rope
  view.draw(pose,yaw,pitch,fov,elapsed,aim,$('marker'))
  requestAnimationFrame(frame)
}
// Read-only snapshot for the browser regression runner. No test control paths.
export function snapshot(){
  const {x,y,z,vx,vy,vz,onGround,mode,rope,safe}=p
  return {x,y,z,vx,vy,vz,onGround,mode,safe:{...safe},anchor:rope&&{...rope.a},aim:aim&&{...aim},
    started,locked,frozen,paused:paused(),yaw,pitch,fov,tick,events:events.map(a=>a.slice())}
}
function fail(){
  $('error').hidden=false
  $('error').textContent=label('failed')
  $('title').hidden=true
}
canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();halt();fail()})
canvas.addEventListener('webglcontextrestored',()=>location.reload())
try{
  view=createView(canvas)
  frame(performance.now())
  $('tip').textContent=label('ready')
  canvas.dataset.ready='true'
}catch(error){fail();console.error(error)}
