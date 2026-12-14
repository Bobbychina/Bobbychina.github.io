import {game,advance,CAP,HZ,left,ROUND,RUSH,mapOf} from '../core/engine.js';
import {bot,LEVELS} from '../core/pilots.js';
import {recording,record,finalize,playback} from '../core/replay.js';
import {renderer} from './render.js';
import {controls,showKeys} from './input.js';
import {$,all,button,label,message,clock} from './common.js';

const reasons = {self:'对手被自己的反弹击中',both:'双方同时出局',hit:'命中对手',center:'时间到，按距中心远近判定'};
const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];
const modes = {ai:'人机对战',duo:'同屏双人',human:'局域网对战',test:'脚本试跑',replay:'比赛回放'};
const speedOptions=[1,2,4,8];

export function createBoard({sound,openRoom,navigate,detach}) {
  const paint = renderer($('#screen'));
  let mode='ai',level=1,seed=newSeed(),phase='setup';
  let names=[], state, config, pilots, log, viewer, replaySpeed=1;
  let prevTime=0, accumulator=0, countdown=0, oldCount=0, paused=false;
  let watching=false, roomSide=-1, resultLog=null, back='play';
  let caps={mode:'offline'};
  const inputs=controls({
    active:()=>phase==='active' && !paused && !watching && !state.done,
    pause:()=>{ if (document.body.classList.contains('focus')) expand(); else pause(); },
    blur:()=>{ if (!paused && phase==='active' && !watching && roomSide<0) pause(); },
    space:()=>{ if (phase==='setup') start(); else pause(); }
  });
  const el = {
    score:[$('#score0'),$('#score1')], ammo:[$('#ammo0'),$('#ammo1')], name:[$('#name0'),$('#name1')],
    clock:$('#time'), round:$('#round'), caption:$('#caption'), tip:$('#field-tip'), seek:$('#seek'),
    pause:$('#pause'), mini:$('#mini-pause'), position:$('#position'), overlay:$('#veil')
  };
  for (const row of el.ammo) row.innerHTML='<i></i>'.repeat(CAP);
  function hud() {
    for (let i=0;i<2;i++) {
      label(el.name[i],names[i]);
      el.name[i].title=names[i];
      label(el.score[i],state.scores[i]);
      const n=state.players[i].ammo;
      if (el.ammo[i].dataset.count!==String(n)) {
        el.ammo[i].dataset.count=n;
        el.ammo[i].setAttribute('aria-label','剩余 '+n+' 发');
        [...el.ammo[i].children].forEach((cell,k)=>cell.classList.toggle('spent',k>=n));
      }
    }
    const rush = state.time>=ROUND-RUSH;
    label(el.round,'第 '+state.round+' 局');
    label(el.clock,clock(left(state)));
    el.clock.parentElement.classList.toggle('rush',rush);
    label($('#map-name'),mapOf(state).name);
    label(el.tip,rush && !state.rest ? '抢占中心！' : '先赢 3 局获胜');
    if (watching) {
      el.seek.value=state.tick;
      label(el.position,clock(state.tick/HZ)+' / '+clock(log.ticks/HZ));
    }
  }
  function render() {
    const preview=phase==='setup';
    const guides=watching || config?.count===0?[]:roomSide>=0?[roomSide]:config?.count===2?[0,1]:[0];
    paint.draw(state,preview,guides);
    hud();
    const event=state.last;
    let caption='';
    if (!paused && !state.done && !preview) {
      if (countdown>0) caption=String(Math.ceil(countdown));
      else if (event) caption=(event.side===-1?'平局':names[event.side]+' 得分')+'　'+reasons[event.reason];
      else if (state.time>=ROUND-RUSH && state.time<ROUND-RUSH+HZ) caption='抢占中心！';
    }
    el.caption.classList.toggle('count',countdown>0);
    el.caption.hidden=!caption;
    label(el.caption,caption);
  }
  function configure() {
    state=game(seed);
    names=mode==='ai'?['玩家一',LEVELS[level]+' AI']:['玩家一','玩家二'];
    $('#levels').hidden=mode!=='ai';
    $('#mode-note').hidden=mode==='ai';
    label($('#mode-note'),mode==='duo'?'共用一块键盘，两人面对面开打。':
      caps.mode==='local'?'当前可用本机双窗口试打。跨设备请打开「局域网对战.cmd」。':
      caps.mode==='lan'?'同网段好友打开本页后，用房间码加入。':'真人房只在局域网开放，请启动局域网服务。');
    all('#modes button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.mode===mode));
    all('#levels button').forEach((b,i)=>b.setAttribute('aria-pressed',i===level));
    button($('#start'),mode==='human'?'lan':'play',mode==='human'?'创建或加入房间':'开始对战');
    showKeys(mode);
    paint.reset();
    render();
  }
  function expand() {
    const on=document.body.classList.toggle('focus');
    button($('#expand'),on?'collapse':'expand',on?'还原战场':'放大战场',true);
    el.mini.hidden=roomSide>=0 || phase==='finished' || (phase==='setup' && !on);
    if (phase==='setup') button(el.mini,'play','开始对战',true);
    window.scrollTo(0,0);
  }
  function reset() {
    detach();
    seed=newSeed();
    if (document.body.classList.contains('focus')) expand();
    document.body.classList.remove('match-on','replay','dual','finished','suspended');
    phase='setup'; paused=false; watching=false; roomSide=-1;
    config=pilots=log=viewer=resultLog=null;
    countdown=accumulator=0;
    inputs.pads(0);
    el.overlay.hidden=true;
    $('#rounds').hidden=true;
    el.mini.hidden=true;
    $('#setup').hidden=false;
    $('#playing').hidden=true;
    $('#shuffle').hidden=false;
    message($('#play-msg'),'');
    configure();
  }
  function leave() {
    const target=back;
    reset();
    navigate(target);
  }
  function start() {
    if (mode==='human') { openRoom('human'); return; }
    launch({mode,seed,names,back:'play',count:mode==='duo'?2:1,
      pilots:()=>mode==='ai'?[null,bot(level)]:[null,null]});
  }

  function launch(options) {
    phase='active';
    config=options;
    watching=!!options.replay;
    roomSide=options.roomSide ?? -1;
    replaySpeed=1;
    names=options.names;
    back=options.back;
    state=options.snapshot || game(options.seed);
    pilots=options.pilots?.();
    log=options.replay || recording(state,names);
    viewer=watching ? playback(log) : null;
    if (watching) state=viewer.state;
    resultLog=null;
    paused=false;
    paint.reset(); sound.unlock();
    countdown=(watching || roomSide>=0) ? 0 : 1.8;
    prevTime=performance.now(); accumulator=oldCount=0;
    document.body.classList.add('match-on');
    document.body.classList.remove('finished','suspended');
    document.body.classList.toggle('replay',watching);
    document.body.classList.toggle('dual',options.count===2);
    $('#rounds').hidden=true;
    el.overlay.hidden=true;
    $('#setup').hidden=true;
    $('#playing').hidden=false;
    $('#shuffle').hidden=true;
    label($('#active-title'),options.title || modes[options.mode]);
    label($('#active-note'),options.note || (roomSide>=0 ? '你控制'+(roomSide?'橙色':'青色')+'坦克。局域网对战无法暂停。':
      watching?'按空格暂停或继续。':'小心反弹误伤，最后 8 秒抢中心。'));
    $('#replay-tools').hidden=!watching && options.count!==0;
    if (watching) el.seek.max=log.ticks;
    el.seek.hidden=!watching;
    $('#replay-tools label').hidden=!watching;
    setSpeed(0);
    el.pause.hidden=el.mini.hidden=roomSide>=0;
    $('#restart').hidden=roomSide>=0;
    button($('#restart'),'retry',watching?'重新播放':'重新开始');
    button($('#exit'),'back',back==='lab'?'返回工坊':back==='league'?'返回排行榜':'退出对战');
    showKeys(watching?'replay':!options.count?'spectate':options.mode);
    inputs.pads(options.count,roomSide);
    updatePause();
    document.activeElement?.blur();
    render();
    window.scrollTo(0,0);
  }
  function watch(replay,returnPage='league',title='比赛回放') {
    launch({mode:'replay',names:replay.names,count:0,replay,back:returnPage,title});
  }
  function setSpeed(index) {
    replaySpeed=speedOptions[index];
    all('#speeds button').forEach((b,i)=>b.setAttribute('aria-pressed',i===index));
  }
  function updatePause() {
    document.body.classList.toggle('suspended',paused && !watching);
    const symbol=paused?'play':'pause', text=paused?(watching?'继续播放':'继续对战'):'暂停';
    button(el.pause,symbol,text);
    button(el.mini,symbol,text,true);
  }
  function pause() {
    if (phase!=='active' || roomSide>=0 || state.done) return;
    paused=!paused;
    updatePause();
    inputs.clear();
    prevTime=performance.now();
    el.caption.hidden=true;
    el.overlay.hidden=!paused || watching;
    if (paused && !watching) {
      label($('#headline'),'已暂停');
      label($('#detail'),'第 '+state.round+' 局，剩余 '+left(state)+' 秒');
      label($('#again'),'继续对战');
      label($('#home'),'退出');
      $('#watch').hidden=true;
    }
    if (!paused) { sound.unlock(); document.activeElement?.blur(); }
  }
  function finish() {
    phase='finished';
    paused=false;
    document.body.classList.add('finished');
    document.body.classList.remove('suspended');
    if (!watching && roomSide<0) resultLog=finalize(log,state);
    el.overlay.hidden=false;
    el.pause.hidden=el.mini.hidden=true;
    $('#restart').hidden=true;
    if (!watching) $('#replay-tools').hidden=true;
    const winner=state.winner;
    label($('#headline'),winner===-1?'本场平局':names[winner]+' 获胜');
    label($('#detail'),state.scores.join(' 比 ')+'，'+(winner===-1?'累计三局平局':reasons[state.last.reason]));
    label($('#again'),watching?'重看回放':roomSide>=0?'重新组局':'再来一场');
    label($('#home'),back==='lab'?'回到工坊':back==='league'?'回到榜单':'返回');
    $('#watch').hidden=watching || !resultLog;
    const list=$('#rounds ol');
    list.replaceChildren();
    for (const [i,r] of state.results.entries()) {
      const item=document.createElement('li');
      const who=document.createElement('b');
      who.textContent=r.side===-1?'平局':names[r.side];
      who.className=r.side===-1?'':r.side===0?'cyan':'orange';
      const why=document.createElement('span');
      why.textContent=r.reason==='self'?'对手误伤自己':r.reason==='center'?'抢中心':reasons[r.reason];
      item.append(String(i+1),who,why);
      list.append(item);
    }
    $('#rounds').hidden=false;
    inputs.clear();
    sound.play('finish');
    render();
  }
  function effects(events) {
    for (const event of events) {
      paint.effect(event);
      if (replaySpeed<=2 || event.type==='hit') sound.play(event.type);
    }
  }
  function snapshot(data,side) {
    if (roomSide<0) {
      const n = ['玩家一','玩家二'];
      n[side]='你'; n[1-side]='对手';
      launch({mode:'human',names:n,count:1,back:'play',snapshot:data.state,roomSide:side});
    }
    state=data.state;
    countdown=data.countdown/1000;
    effects(data.events);
    render();
    if (state.done) {resultLog=data.log; finish();}
  }
  function nextFrame(now) {
    const dt=Math.max(0,Math.min(.15,(now-prevTime)/1000));
    prevTime=now;
    if (phase==='finished') {
      if (now-lastActive<500) paint.draw(state,false,[]);
    } else if (phase==='active' && !paused && roomSide<0) {
      lastActive=now;
      if (countdown>0) {
        countdown=Math.max(0,countdown-dt);
        const nextCount=Math.ceil(countdown);
        if (oldCount!==nextCount) sound.play(nextCount?'tick':'go');
        oldCount=nextCount;
      } else {
        accumulator+=dt*HZ*replaySpeed;
        while (accumulator>=1 && !state.done) {
          if (watching) state=viewer.step();
          else {
            const manual=inputs.values();
            const a=state.rest?0:pilots[0]?.(state,0) ?? manual[0];
            const b=state.rest?0:pilots[1]?.(state,1) ?? manual[1];
            record(log,a,b);
            advance(state,a,b);
          }
          effects(state.events);
          accumulator--;
        }
      }
      if (state.done) finish();
      else render();
    }
    requestAnimationFrame(nextFrame);
  }
  let lastActive=0;
  function restart() {
    if (roomSide>=0) { reset(); openRoom('human'); }
    else launch(config);
  }
  all('#modes button').forEach(b=>b.onclick=()=>{mode=b.dataset.mode; configure();});
  all('#levels button').forEach((b,i)=>b.onclick=()=>{level=i;configure();});
  all('#speeds button').forEach((b,i)=>b.onclick=()=>setSpeed(i));
  $('#shuffle').onclick=()=>{ seed=newSeed(); configure(); };
  $('#start').onclick=start;
  $('#expand').onclick=expand;
  $('#pause').onclick=pause;
  el.mini.onclick=()=>phase==='setup'?start():pause();
  $('#restart').onclick=restart;
  $('#again').onclick=()=>{
    if (paused) return pause();
    if (watching || roomSide>=0) return restart();
    // A rematch is a new terrain; the in-game restart button preserves it.
    seed=newSeed();
    launch({...config,seed});
  };
  $('#exit').onclick=$('#home').onclick=leave;
  $('#watch').onclick=()=>{ const r=resultLog; detach();watch(r,back); };
  el.seek.oninput=()=>{
    if (!viewer) return;
    state=viewer.seek(Number(el.seek.value));
    paint.reset();
    render();
    if (state.done) finish();
    else {
      if (phase==='finished') paused=true;
      phase='active';
      document.body.classList.remove('finished');
      $('#rounds').hidden=true;
      el.overlay.hidden=true;
      el.pause.hidden=el.mini.hidden=$('#restart').hidden=false;
      updatePause();
    }
  };
  configure();
  requestAnimationFrame(nextFrame);
  return {
    watch,launch,snapshot,reset,
    stopForHelp(){ if (phase==='active' && !paused) pause(); },
    settings(value){ caps=value; if (phase==='setup') configure(); },
    get input(){ return inputs.values()[0]; },
    get seed(){ return seed; },
    get playing(){return phase!=='setup';}
  };
}
