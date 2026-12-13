import {$} from './common.js';
import {icon} from './icons.js';
import {KEYS} from '../core/engine.js';

const keyMap = {
  KeyW:[0,1], KeyS:[0,2], KeyA:[0,4], KeyD:[0,8], Space:[0,16], KeyJ:[0,16],
  ArrowUp:[1,1], ArrowDown:[1,2], ArrowLeft:[1,4], ArrowRight:[1,8],
  Enter:[1,16], NumpadEnter:[1,16], Numpad0:[1,16]
};
const keyNames = {up:'前进',down:'后退',left:'左转',right:'右转',fire:'开火'};
export function controls({active,pause,blur,space}) {
  const pressed = new Set(), pointers = new Map();
  // Preserve a quick tap that starts and ends between two simulation samples.
  const pending = [0,0];
  let count=0;
  function values() {
    const states=[...pending];
    pending.fill(0);
    for (const key of pressed) {
      const [side,mask]=keyMap[key];
      states[count===1?0:side] |= mask;
    }
    for (const {side,mask} of pointers.values()) states[side]|=mask;
    return states;
  }
  function clear() {
    pressed.clear();
    pending.fill(0);
    pointers.forEach(({el})=>el.classList.remove('pressed'));
    pointers.clear();
  }
  function pads(n,localSide=-1) {
    clear();
    count=n;
    const area=$('#pads');
    area.hidden=!count;
    area.replaceChildren();
    for (let side=0; side<n; side++) {
      const pad = document.createElement('div');
      const color=localSide<0?side:localSide;
      pad.className='pad '+(color?'orange':'cyan');
      for (const key of Object.keys(KEYS)) {
        const btn=document.createElement('button');
        btn.type='button';
        btn.dataset.key=key;
        btn.setAttribute('aria-label',(color?'橙色坦克':'青色坦克')+keyNames[key]);
        btn.innerHTML=icon(key);
        btn.addEventListener('pointerdown',e=>{
          e.preventDefault();
          if (!active()) return;
          btn.setPointerCapture(e.pointerId);
          btn.classList.add('pressed');
          pending[side]|=KEYS[key];
          pointers.set(e.pointerId,{side,mask:KEYS[key],el:btn,x:e.clientX,y:e.clientY});
        });
        // Drag a movement button sideways to steer with the same thumb.
        btn.addEventListener('pointermove',e=>{
          const contact=pointers.get(e.pointerId);
          if (!contact || key==='fire') return;
          const dx=e.clientX-contact.x,dy=e.clientY-contact.y;
          const horizontal=key==='left' || key==='right';
          const extra=horizontal ?
            (dy < -16 ? KEYS.up : dy > 16 ? KEYS.down : 0) :
            (dx < -16 ? KEYS.left : dx > 16 ? KEYS.right : 0);
          contact.mask=KEYS[key]|extra;
        });
        const up=e=>{
          pointers.delete(e.pointerId);
          if (![...pointers.values()].some(p=>p.el===btn)) btn.classList.remove('pressed');
        };
        for(const type of ['pointerup','pointercancel','lostpointercapture']) btn.addEventListener(type,up);
        btn.oncontextmenu=e=>e.preventDefault();
        pad.append(btn);
      }
      area.append(pad);
    }
  }
  window.addEventListener('keydown',e=>{
    if (e.altKey || e.ctrlKey || e.metaKey || $('#dialog').open || $('#play').hidden ||
       e.target.matches('textarea, select, input:not([type=range])')) return;
    if (e.code==='Escape' || e.code==='KeyP') {
      if (!e.repeat) pause();
      return;
    }
    if (active() && count && Object.hasOwn(keyMap,e.code)) {
      e.preventDefault();
      if (e.repeat && !pressed.has(e.code)) return;
      const [side,mask]=keyMap[e.code];
      if (!e.repeat) pending[count===1?0:side]|=mask;
      pressed.add(e.code);
    } else if (e.code==='Space' && !e.target.closest('button,a,summary,input')) {
      e.preventDefault();
      if (!e.repeat) space();
    }
  });
  window.addEventListener('keyup',e=>pressed.delete(e.code));
  window.addEventListener('blur',()=>{clear();blur();});
  document.addEventListener('visibilitychange',()=>{if(document.hidden) {clear();blur();}});
  return {values,clear,pads};
}

export function showKeys(mode) {
  const dest=$('#keys');
  if (mode==='spectate' || mode==='replay') {
    dest.innerHTML=mode==='replay'?
      '<h2>回放操作</h2><p>切换倍速或拖动进度条，查看关键一击。</p>':
      '<h2>试跑操作</h2><p>按 P 暂停，切换倍速可加快试跑。结束后可以回看整场比赛。</p>';
    return;
  }
  const key = k=>'<kbd'+(k.length>2?' class="wide"':'')+'>'+k+'</kbd>';
  function rows(letters) {
    const groups=letters ? [['W','S'],['A','D'],['空格键']] : [['↑','↓'],['←','→'],['回车键']];
    return '<dl>'+['前进 / 后退','左转 / 右转','开火'].map((t,i)=>
      '<div><dt>'+t+'</dt><dd>'+groups[i].map(key).join('')+'</dd></div>').join('')+'</dl>';
  }
  dest.innerHTML='<h2>'+icon('key')+(mode==='duo'?'玩家一':'操作指南')+'</h2>'+rows(true)
    +(mode==='duo'?'<h2 class="second">玩家二</h2>'+rows(false):'');
}
