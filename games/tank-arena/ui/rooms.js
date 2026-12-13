import {$,dialog,api,label,message} from './common.js';
import {icon} from './icons.js';

export function createRooms({board,navigate}) {
  let caps={mode:'offline'}, current=null, timer, generation=0;
  const popup=$('#dialog');
  function leave() {
    clearTimeout(timer);
    generation++;
    if (!current) return;
    const old=current;
    current=null;
    if (!old.done) api('rooms/'+old.code+'/sync',{leave:true},old.token).catch(()=>{});
  }
  popup.addEventListener('close',()=>{
    if (current?.waiting && !popup.open) leave();
  });

  function fail(msg) {
    const inGame=current?.kind==='human' && !current.waiting;
    leave();
    if (inGame) board.reset();
    dialog('房间已关闭','<p id="room-error"></p>');
    message($('#room-error'),msg,true);
  }
  async function sync(room) {
    if (room!==current) return;
    const human=room.kind==='human';
    const start=performance.now();
    const cmd=human?{keys:board.input,seq:room.seq++,since:room.tick}:{};
    try {
      const data=await api('rooms/'+room.code+'/sync',cmd,room.token);
      if (room!==current) return;
      room.errors=0;
      if (data.phase==='left') return fail('对方已离开或连接超时。请重新建房。');
      if (data.phase==='failed') return fail('裁判没能完成比赛。请检查脚本后重新约战。');
      if (data.phase==='running') label($('#room-status'),'双方已就位，正在计算比赛…');
      if (data.phase==='done') room.done=true;
      if (human && data.state) {
        if (room.waiting) {
          room.waiting=false;
          popup.close();
          navigate('play');
        }
        room.tick=data.state.tick;
        board.snapshot(data,room.side);
      } else if (!human && room.done) {
        room.waiting=false;
        popup.close();
        navigate('play');
        board.watch(data.log,'lab','脚本友谊赛');
      }
    } catch (err) {
      if (room!==current) return;
      if (err.status || ++room.errors>3) return fail(err.message);
      if (room.waiting) message($('#room-status'),'连接中断，正在重试…',true);
    }
    if (room===current && !room.done) {
      const interval=room.errors ? 900 : !room.waiting && human ? 1000/30 : human ? 220 : 550;
      timer=setTimeout(()=>sync(room),Math.max(2,interval-(performance.now()-start)));
    }
  }
  function wait(info) {
    const room=current={...info,seq:0,tick:-1,errors:0,waiting:true,done:false};
    dialog(info.kind==='human'?'局域网真人房':'脚本友谊赛',`
      <p>请把房间码交给同一服务上的对手。房间等待 10 分钟。</p>
      <div class="room-label"><b id="room-code"></b><button class="plain" type="button" id="copy">`+icon('copy')+`复制</button></div>
      <p id="room-status" role="status">等待对方加入…</p>
      <button type="button" class="plain" id="leave">退出房间</button>`);
    label($('#room-code'),room.code);
    $('#leave').onclick=()=>popup.close();
    const copy=$('#copy');
    copy.onclick=async()=>{
      try {
        await navigator.clipboard.writeText(room.code);
        label(copy,'已复制');
      } catch {
        const sel=window.getSelection();
        sel.selectAllChildren($('#room-code'));
        label(copy,'请手动复制');
      }
    };
    sync(room);
  }

  function open(kind,entry={}) {
    leave();
    const human=kind==='human';
    if (!caps[kind]) {
      dialog('房间暂不可用','<p>'+(caps.mode==='offline'?'请检查比赛服务是否正在运行。':
        human?'公网只支持脚本房。请在同一网络的电脑上启动「局域网对战.cmd」，两人打开它显示的地址。':
          '局域网服务只支持真人房，请切换到脚本服务。')+'</p>');
      return;
    }
    const info = human ? (caps.mode==='local'?'这是本机双窗口测试。和同网段的朋友玩，请先运行「局域网对战.cmd」，双方都打开显示的局域网地址。':'两人打开同一个局域网地址，一人建房，另一人输入房间码。') :
      (caps.mode==='local'?'当前为本机服务，可在两个窗口使用不同脚本约战。':'好友可通过同一个脚本服务跨网加入。')+'双方提交当前脚本，裁判自动对战，不计排位分。';
    const gen=generation;
    dialog(human?'局域网对战':'脚本房间',`<p>`+info+`</p>
      <button class="primary" type="button" id="create-room">创建房间</button>
      <form id="join-form">
        <label for="code">已有房间码</label>
        <div class="inline"><input id="code" name="code" maxlength="6" spellcheck="false" placeholder="6 位房间码" autocomplete="off" autocapitalize="characters">
        <button class="outline" type="submit" id="join">加入</button></div>
      </form><p class="message" role="status" id="join-msg"></p>`);
    const create=$('#create-room'),join=$('#join'),msg=$('#join-msg'),code=$('#code');
    async function connect(joining) {
      const id=code.value.trim().toUpperCase();
      if (joining && !/^[A-Z2-9]{6}$/.test(id)) {
        message(msg,'请填写 6 位房间码。',true);code.focus();return;
      }
      create.disabled=join.disabled=true;
      message(msg,'连接中…');
      try {
        const info=await api(joining?'rooms/'+id+'/join':'rooms',{kind,...entry});
        if (generation===gen && create.isConnected && popup.open) wait(info);
        else await api('rooms/'+info.code+'/sync',{leave:true},info.token);
      } catch (err) {
        message(msg,err.message,true);
      } finally {create.disabled=join.disabled=false;}
    }
    create.onclick=()=>connect(false);
    $('#join-form').onsubmit=e=>{e.preventDefault();connect(true);};
  }
  return {open,leave,settings(value){caps=value;}};
}
