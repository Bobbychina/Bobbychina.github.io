import {Crowd} from './crowd.js'
import {Runner,target,step,respawnDelay} from './motion.js'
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
  ready:['点击画面，按 W 起跑。左键摆荡，右键射丝，按 ? 查看操作。','點擊畫面，按 W 起跑。左鍵擺盪，右鍵射絲，按 ? 查看操作。','Click to look. W to run. Hold left to swing, right to fire silk. Press ? for controls.'],
  trigger:['右键 / Q','右鍵 / Q','Right click / Q'],
  silk:['瞄准行人，准星变蓝时射丝','瞄準行人，準星變藍時射絲','Aim at a passerby. Fire silk when the reticle turns blue.'],
  people:['显示或隐藏行人','顯示或隱藏行人','Show or hide pedestrians'],
  empty:['行人已隐藏','行人已隱藏','Pedestrians hidden'],
  busy:['行人已显示','行人已顯示','Pedestrians visible'],
  hp:['生命值','生命值','Health'],
  down:['你已倒下','你已倒下','You fell'],
  retry:['即将返回安全落点　按 R 立即复活','即將返回安全落點　按 R 立即復活','Returning to safety. Press R to respawn now.'],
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
  hint:['金环标出挂点，按 S 放绳。下坠时及时挂索减速可以减伤。6 秒没受伤就开始回血，倒地 3 秒后自动复活。','金環標出掛點，按 S 放繩。下墜時及時掛索減速可以減傷。6 秒沒受傷就開始回血，倒地 3 秒後自動復活。','The gold ring marks a grip. S pays out line. Slow your descent to cushion hard falls. Health recovers after 6 seconds without damage. Respawn takes 3 seconds.'],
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
const crowd=new Crowd()
const health=$('health'),damage=$('damage'),lost=$('lost'),dot=$('dot')
health.setAttribute('aria-label',label('hp'))
const keys=new Set(),events=[]
function clearInput(){
  keys.clear()
  ctrl.x=ctrl.z=0
  ctrl.sprint=ctrl.hold=ctrl.brake=false
  crowd.shot=null
}
const p=new Runner((k,v)=>{
  if(k==='recover'||k==='respawn'||k==='death'){
    clearInput()
    if(k==='death')audio.play(k)
    else {audio.stopFault();rememberPose()}
  }else if(k!=='hurt')audio.play(k,v)
  if(k!=='step'){events.push([k,Math.round(tick*step*100)/100]);if(events.length>24)events.shift()}
})
// Keep high-refresh displays moving between the fixed physics samples.
const prev={},pose={}
function rememberPose(){prev.x=p.x;prev.y=p.y;prev.z=p.z}
rememberPose()
crowd.tick(p,0)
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
  if(p.death)return
  const sensitivity=.00215*(down('KeyF')?.52:1)
  yaw+=dx*sensitivity;pitch=clampPitch(pitch-dy*sensitivity)
}
function cast(){
  if(!paused() && !p.rope)p.attach(target(p,yaw,pitch,fov,innerWidth/innerHeight))
}
function shoot(){
  if(!paused() && crowd.fire(p,yaw,pitch))audio.play('hook')
}
function reset(home,point){
  clearInput()
  audio.stopFault()
  p.reset(home,point)
  crowd.tick(p,0)
  rememberPose()
  frozen=false;notice('')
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
  if(e.button===2){
    if(locked){shoot();return}
    begin();drag=true;return
  }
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
    reset(true,point)
    yaw=point?.yaw??0;pitch=point?-.075:.036
    return
  }
  if(k==='KeyN'){
    crowd.enabled=!crowd.enabled
    crowd.shot=null
    if(crowd.enabled)crowd.tick(p,0)
    else crowd.active.length=0
    notice(crowd.enabled?'busy':'empty',1300)
    return
  }
  if(!/^(Key[WASDEFRPQ]|Home|Space|Arrow.+|Shift.+)$/.test(k))return
  if(!started||suspended)begin()
  if(k==='KeyP'){frozen=!frozen;notice(frozen?'paused':'');return}
  if(k==='KeyR'||k==='Home'){
    reset(k==='Home')
    if(k==='Home'){yaw=0;pitch=.036}
    return
  }
  if(p.death)return
  if(k==='KeyQ'){shoot();return}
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
      p.tick(ctrl)
      crowd.tick(p)
      tick++;acc-=step
      if(Math.hypot(p.x-prev.x,p.y-prev.y,p.z-prev.z)>.6)rememberPose()
    }
    elapsed+=dt
  }
  const wanted=down('KeyF')?35:!started?54:reduced?64:63+Math.min(5,Math.hypot(p.vx,p.vz)*.22)
  fov+=(wanted-fov)*(1-Math.exp(-dt*6))
  audio.update(p,paused())
  aim=!p.death && !p.rope && started?target(p,yaw,pitch,fov,innerWidth/innerHeight):null
  dot.hidden=!started||!guide.hidden||suspended||!!p.death
  dot.classList.toggle('focus',!dot.hidden && !!crowd.pick(p,yaw,pitch))
  const hp=Math.ceil(p.hp)
  health.hidden=!started||!guide.hidden||suspended
  if(health.getAttribute('aria-valuenow')!==String(hp)){
    health.setAttribute('aria-valuenow',hp)
    health.classList.toggle('low',hp<=35)
    $('hp').textContent=hp
    $('level').style.transform='scaleX('+hp/100+')'
  }
  const age=p.death?respawnDelay-p.death:0
  const dip=Math.min(1,age/(reduced?.24:.61))
  pose.collapse=dip*dip*(3-2*dip)
  pose.roll=reduced?0:-.92
  lost.hidden=!p.death||age<.58||!guide.hidden||suspended
  const red=p.death?Math.min(1,.36+age*1.24):Math.max(0,(p.hurt-5.14)*.91)
  damage.hidden=red===0
  damage.classList.toggle('fatal',!!p.death)
  if(red>0)damage.style.opacity=red.toFixed(3)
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
  view.draw(pose,yaw,pitch,fov,elapsed,aim,$('marker'),crowd)
  requestAnimationFrame(frame)
}
// Read-only snapshot for the browser regression runner. No test control paths.
export function snapshot(){
  const {x,y,z,vx,vy,vz,onGround,mode,rope,safe}=p
  return {x,y,z,vx,vy,vz,onGround,mode,safe:{...safe},anchor:rope&&{...rope.a},aim:aim&&{...aim},
    health:Math.ceil(p.hp),death:p.death,collapse:pose.collapse,people:crowd.snapshot(),
    silk:crowd.shot&&{age:crowd.shot.age,hit:crowd.shot.match?.person.id??null},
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
