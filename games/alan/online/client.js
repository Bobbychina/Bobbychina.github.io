(function () {
  'use strict';
  const P = window.InkOnlineProtocol;
  const $ = id => document.getElementById(id);
  const transport = new window.InkOnlineTransport();
  const consent = $('diagnostics-auto');
  // If the preference cannot be read (blocked storage), default to off.
  try { consent.checked = window.InkOnlineDiagnostics.readConsent(window.localStorage); } catch { consent.checked = false; }
  transport.diagnostics.setEnabled(() => consent.checked);
  consent.addEventListener('change', () => {
    try { window.InkOnlineDiagnostics.writeConsent(window.localStorage, consent.checked); } catch { /* page-only */ }
    transport.diagnostics.consentChanged();
  });
  const provider = new window.InkOnlineTurnProvider();
  const turnMessage = text => { $('managed-turn-status').textContent = text; };
  let relayOptIn = false, relayWidget = null;
  if (provider.configured) {
    $('managed-turn-panel').hidden = false;
    turnMessage('第三方备用中继可选；不启用时只走直连。');
  }
  // Explicitly opt in; provider controls the challenge and the player solves
  // it when needed. Never cache provider credentials outside this tab.
  function showRelayWidget() {
    if (!relayOptIn || !window.turnstile) return;
    try {
      if (relayWidget !== null) window.turnstile.remove(relayWidget);
      relayWidget = window.turnstile.render($('managed-turn-widget'), {
        sitekey:provider.siteKey, action:'ink-online-turn',
        callback:async proof=>{
          try {
            await provider.authorize(proof);
            if (!relayOptIn) { provider.clear(); return; }
            turnMessage('备用凭据已就绪。有效期约 30 分钟，距到期 2 分钟时提醒；到期前需退出、重新验证并建房。');
          } catch { turnMessage('备用中继暂不可用。仍可尝试纯直连。'); }
        },
        'error-callback':()=>{turnMessage('验证加载失败。仍可尝试纯直连。');},
        'expired-callback':()=>{turnMessage('验证已过期，可重新启用备用中继。');}
      });
    } catch { turnMessage('验证加载失败。仍可尝试纯直连。'); }
  }
  $('managed-turn-enable').addEventListener('click',()=>{
    if (!provider.configured) return;
    relayOptIn=true; $('managed-turn-disable').hidden=false;
    if (window.turnstile) { showRelayWidget(); return; }
    const script=document.createElement('script');
    script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.onload=showRelayWidget;script.onerror=()=>turnMessage('验证组件未加载。仍可尝试直连。');
    document.head.append(script);
  });
  $('managed-turn-disable').addEventListener('click',()=>{
    relayOptIn=false;provider.clear();
    if (relayWidget!==null && window.turnstile) window.turnstile.remove(relayWidget);
    relayWidget=null;$('managed-turn-disable').hidden=true;
    turnMessage('备用中继已关闭；当前已建立的连接保持，下一次连接仅直连。');
  });
  window.addEventListener('storage', event => {
    if (event.key !== 'ink-online:diagnostics-consent-v1' && event.key !== null) return;
    try { consent.checked=window.InkOnlineDiagnostics.readConsent(window.localStorage); } catch { consent.checked=false; }
    transport.diagnostics.consentChanged();
  });
  const held = new Map();
  const edges = new Set();
  let room = null;
  let snapshot = null;
  let inputSeq=0, lostUntil=0, recoveryTimer=null, attempt=0;
  const frames=new window.InkDuelFrames();
  for(const id of ['character','room-character','result-character']) {
    $(id).replaceChildren(...Object.entries(P.CHARACTERS).map(([key,label])=>new Option(label,key)));
  }
  let busy = false;
  let lastAction = null;
  let renderError = false;
  let lastPingAt = 0;
  let route = null;
  const ctx = $('arena').getContext('2d', { alpha: false });
  const scene = { world: { width: 1280, height: 720, groundY: 580 }, levelIndex: 0, level: {}, cameraX: 0, state: 'playing', platforms: [], hazards: [], gates: [], checkpoints: [], projectiles: [], sceneReveal: 1, storyTime: 99, effects: [], particles: [] };
  const viewport = { width: 1280, height: 720, time: 0, shakeX: 0, shakeY: 0, flash: 0 };
  function status(text, error = false) { $('status').textContent = text; $('status').classList.toggle('error', error); }
  function refreshDiagnostics() {
    const report = transport.diagnostics.export();
    $('diagnostics-report').value = report;
    $('diagnostics-upload').textContent = ({disabled:'未授权自动上传',idle:'尚未上传',queued:'最新日志待上传',sending:'正在上传最新日志',sent:'后台已收到最新日志',unavailable:'最新日志未确认，可手动导出'})[transport.diagnostics.uploadState];
    return report;
  }
  transport.diagnostics.setChangeListener(() => { if ($('connection-diagnostics').open) refreshDiagnostics(); });
  function showDiagnostics() {
    $('connection-diagnostics').open = true;
    refreshDiagnostics();
  }
  $('connection-diagnostics').addEventListener('toggle', () => {
    if ($('connection-diagnostics').open) refreshDiagnostics();
  });
  $('refresh-diagnostics').addEventListener('click', refreshDiagnostics);
  window.addEventListener('pagehide', () => transport.diagnostics.flushOnPagehide());
  $('copy-diagnostics').addEventListener('click', async () => {
    const report = refreshDiagnostics();
    try {
      await navigator.clipboard.writeText(report);
      $('diagnostics-status').textContent = '报告已复制；请私下发给站长。';
    } catch {
      $('diagnostics-report').focus();
      $('diagnostics-report').select();
      $('diagnostics-status').textContent = '请手动复制选中的文字。';
    }
  });
  $('download-diagnostics').addEventListener('click', () => {
    const link = document.createElement('a');
    const url = URL.createObjectURL(new Blob([refreshDiagnostics()], { type: 'application/json' }));
    link.href = url; link.download = 'ink-online-diagnostics.json';
    link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    $('diagnostics-status').textContent = '已请求下载报告；下载操作不会额外上传。';
  });
  function setBusy(value) { busy = value; $('cancel-connect').hidden=!value; $('create').disabled = value; $('join').disabled = value; $('retry').disabled = value; }
  function clearInput(send = true) {
    held.clear(); edges.clear();
    for (const button of document.querySelectorAll('.touch .held')) button.classList.remove('held');
    if (send && room?.state === 'playing') sendInput();
  }
  function config() {
    const options = P.signalOptions($('signal-url').value.trim());
    const iceServers = [ { urls: 'stun:stun.cloudflare.com:3478' }, { urls: 'stun:stun.l.google.com:19302' } ];
    const turn = $('turn-url').value.trim();
    const managed = !turn && relayOptIn ? provider.current() : null;
    if (relayOptIn && !turn && !managed) throw new Error('备用中继凭据尚未就绪或不足 4 分钟，请重新验证或关闭备用中继。');
    if (managed) { iceServers.push(...managed); options.managedTurnExpiresAt=provider.expiresAt; }
    if (turn) {
      if (!/^turns?:[^\s]+$/i.test(turn)) throw new Error('TURN 地址应以 turn: 或 turns: 开头。');
      iceServers.push({ urls: turn, username: $('turn-user').value.trim(), credential: $('turn-password').value });
    }
    if ($('force-relay').checked && !turn && !managed) throw new Error('已选择只用中继，请先填写可用的 TURN 地址。');
    options.config = { iceServers, iceTransportPolicy: $('force-relay').checked ? 'relay' : 'all' };
    return options;
  }
  async function connect(role) {
    if (busy) return;
    let options;
    try { options = config(); } catch (error) { transport.diagnostics.begin(role); transport.diagnostics.record('config-invalid'); showDiagnostics(); status(error.message, true); return; }
    const code = role === 'guest' ? P.roomCode($('room-code').value) : undefined;
    if (role === 'guest' && !code) { transport.diagnostics.begin(role, options); transport.diagnostics.record('room-code-invalid'); showDiagnostics(); status('请填写完整的 10 位房间码，可以直接粘贴带空格的房间码。', true); $('room-code').focus(); return; }
    const token=++attempt;
    lastAction = role;
    setBusy(true); $('retry').hidden = true;
    clearInput(false); room = snapshot = null; route = null;
    try {
      const starting=transport.start(role, { name: $('player-name').value, character: $('character').value }, options, code);
      const expiry=options.managedTurnExpiresAt;
      if (expiry) {
        const epoch=transport.epoch;
        const now=Date.now();
        transport.later(() => {
          if (transport.epoch===epoch && !transport.closed) $('turn-expiry-status').textContent='备用凭据即将到期，请结束本局、退出房间，重新验证后建房。';
        },Math.max(0,expiry-now-120000));
        transport.later(() => {
          if (transport.epoch!==epoch || transport.closed) return;
          transport.close(); provider.clear(); resetView(); $('retry').hidden=true;
          turnMessage('备用凭据已过期，请重新启用备用中继并完成验证。');
          status('备用中继会话到期，已退出房间。请重新验证、创建或加入新房间。',true);
        },Math.max(0,expiry-now-15000));
      }
      await starting;
    }
    catch (error) { if (attempt===token&&!transport.closed) status(error.message, true); }
    finally { if(attempt===token)setBusy(false); }
  }
  function resetView() {
    attempt++;setRecovery();resetFrames();
    $('ping').textContent='— ms';
    clearInput(false); room = snapshot = null; route = null;
    $('room').hidden = true; $('setup').hidden = false;
    $('status').before(consent.closest('label'));
    $('network-badge').textContent = '尚未连接'; $('network-badge').classList.remove('connected');
    $('invite-code').textContent = '';
    $('latency-status').textContent = '端到端延迟：尚无样本';
    $('latency-status').classList.remove('connected');
    $('turn-expiry-status').textContent='';
    setBusy(false);
  }
  function send(command) {
    if (!room || lostUntil) return false;
    return transport.send({...command,roundId:room.roundId,revision:room.revision});
  }
  function resetFrames() {
    snapshot=null;frames.reset();renderError=false;
    scene.player=null;scene.enemies=[];
    $('clock').textContent='180';
    ctx.fillStyle='#e5dfcf';ctx.fillRect(0,0,1280,720);
  }
  function updateNetwork() {
    const node=$('network-badge'), routeKnown=route && !lostUntil;
    const waiting=transport.role==='host'&&!room?.players[1];
    const text=lostUntil?'正在重连':waiting?'等待来客':routeKnown?
      (route.relay?'TURN 中继':'P2P 直连') : '正在确认路径';
    node.textContent=text;
    node.classList.toggle('connected',!!routeKnown&&!waiting);
    $('path-label').textContent=text+(routeKnown&&route.protocol?' / '+route.protocol.toUpperCase():'');
  }
  function recovery() {
    const waiting=lostUntil>0, node=$('recovery');
    node.hidden=!waiting;
    const remaining=Math.max(0,Math.ceil((lostUntil-Date.now())/1000));
    const text=(transport.role==='host'?'对方暂时掉线，保留座位':'正在重新连接房主')+'，剩余 '+remaining+' 秒';
    if(waiting)node.textContent=text;
    const paused=room?.state==='paused';
    $('pause').hidden=!paused&&!(waiting&&room?.state==='playing');
    if (!$('pause').hidden) {
      const background=room?.pauseReason==='host-hidden'&&!waiting;
      const detail=document.createElement('span');
      detail.textContent=background?'房主回到本页后自动继续':waiting?text:'等待对方重连';
      $('pause').replaceChildren(document.createTextNode(background?'房主暂离':'战斗已暂停'),detail);
    }
    $('room').classList.toggle('link-lost',waiting);
    $('waiting').inert=waiting;$('result').inert=waiting;
    $('surrender').disabled=waiting||!['playing','paused'].includes(room?.state);
    updateNetwork();
  }
  function setRecovery(until=0) {
    clearInterval(recoveryTimer);
    lostUntil=until;
    if (until) {
      clearInput(false);route=null;
      recoveryTimer=setInterval(recovery,500);
    }
    recovery();
  }
  function showSeats() {
    const list=$('seats');
    list.replaceChildren();
    room.players.forEach((player,index)=>{
      const node=document.createElement('div');node.className=player?'seat':'seat empty';
      const tag=document.createElement('small');
      tag.textContent=(index===room.slot?'你':'对方')+' / '+(index?'来客':'房主');
      const name=document.createElement('h3');name.textContent=player?.name||'虚席以待';
      const detail=document.createElement('p');
      detail.textContent=player?P.CHARACTERS[player.character]+'　Lv.1':'等待加入';
      const ready=document.createElement('p');
      ready.textContent=player?(player.ready?'已准备':'尚未准备'):'请分享邀请链接';
      ready.className=player?.ready?'prepared':'';
      node.append(tag,name,detail,ready);
      if(player)node.append(window.InkRoomArt.portrait(player.character));
      list.append(node);
    });
    const own=room.players[room.slot];
    $('room-character').value=own.character;
    $('ready').textContent=own.ready?'取消准备':'准备';
    const host=room.slot===0, series=room.series;
    $('format-picker').hidden=!host;
    $('format-heading').textContent=host?'约定赛制':P.FORMATS[series.bestOf];
    for(const button of document.querySelectorAll('[data-format]')){
      button.setAttribute('aria-pressed',String(Number(button.dataset.format)===series.bestOf));
    }
    $('format-hint').textContent=series.bestOf===1?'一局定胜负，赛后可直接再战。':
      '先赢 '+series.target+' 局获胜。平局不计分，继续加赛。';
  }
  function showResult() {
    const {series,slot,players}=room, own=players[slot], other=players[1-slot];
    const single=series.bestOf===1, last=series.history.at(-1);
    const verdict=last.winner===null?'平局':last.winner===slot?'胜':'败';
    const won=series.wins[slot]>=series.target;
    $('result-label').textContent=P.FORMATS[series.bestOf]+'  /  第 '+series.number+' 局'+(single?'':'  '+verdict);
    $('result-title').textContent=series.complete?
      (single?(won?'胜 · 落笔成锋':'败 · 整剑再来'):(won?'赢下整场':'惜败收场')):
      last.winner===null?'平分秋色':last.winner===slot?'拿下一局':'对手拿下一局';
    $('result-score').textContent='你  '+series.wins[slot]+'  ∶  '+series.wins[1-slot]+'  对方';
    $('result-score').hidden=single;
    const reason=snapshot?.reason==='对手认输'&&last.winner!==slot?'你已认输':snapshot?.reason;
    $('result-reason').textContent=snapshot?.over?reason+' · 切磋不发放单机奖励':'';
    $('result-character').value=own.character;
    $('next-label').textContent=series.complete?'下场行者':'下局行者';
    $('rematch').textContent=own.ready?'取消准备':series.complete?(single?'再战一局':'再开一场'):'准备下一局';
    $('next-status').textContent='对方选用'+P.CHARACTERS[other.character]+'，'+(other.ready?'已准备':'尚未准备')+
      (own.ready?'。你已准备，换人后须重新准备。':'。');
    $('reformat').hidden=!series.complete||slot!==0;
  }
  function updateRoom(packet) {
    if (!packet.series||!packet.players?.[packet.slot])return;
    const prev=room;
    room=packet;
    if (!prev) $('connection-diagnostics').before(consent.closest('label'));
    $('setup').hidden=true;$('room').hidden=false;
    const series=room.series, state=room.state, round='第 '+series.number+' 局';
    const phase=({waiting:'等待准备',countdown:'即将开战',playing:'论剑中',paused:'暂停',result:series.complete?'整场结束':'局间休息'})[state];
    $('room-phase').textContent=P.FORMATS[series.bestOf]+' / '+phase;
    $('waiting').hidden=state!=='waiting';
    $('battle').hidden=state==='waiting';
    $('countdown').hidden=state!=='countdown';
    $('countdown').textContent=room.countdown||'开';
    $('round-label').textContent=round;
    $('result').hidden=state!=='result';
    $('room').dataset.state=state;
    if (state!==prev?.state || room.roundId!==prev?.roundId) {
      clearInput(false);
      if (state==='waiting'||state==='countdown'||prev?.roundId!==room.roundId) resetFrames();
      if (state==='playing') {
        status('论剑中，请保持游戏页打开。');
        $('arena').tabIndex=0;$('arena').focus({preventScroll:true});
      }
      if (state==='countdown'||(!prev&&state!=='waiting')) window.scrollTo(0,0);
      if (state==='countdown')status('双方已准备，三秒后开战。');
      if (state==='result')status(series.complete?'整场结束，可换人再战。':'局间休息，双方准备后开始下一局。');
      if (state==='waiting'&&prev?.state==='result')status('已返回备战，房主可调整赛制。');
    }
    if (prev?.state==='waiting'&&state==='waiting'&&prev.series.bestOf!==series.bestOf)
      status('赛制已改为'+P.FORMATS[series.bestOf]+'，请双方重新准备。');
    if(state==='waiting') showSeats();
    if(state==='result') showResult();
    if(state!=='waiting'){
      // Once the round ends, the seats can change for the next round.
      // Keep the health bars tied to the fighters that earned this score.
      const fought=state==='result'?series.history.at(-1).characters:null;
      room.players.forEach((player,index)=>{
        const node=$('score-'+index).querySelector('strong');
        const wins=series.bestOf===1?'':series.wins[index]+' 胜  /  ';
        const character=fought?.[index]??player.character;
        node.textContent=wins+(room.slot===index?'你 · ':'')+player.name+' · '+P.CHARACTERS[character];
        if(!snapshot) {
          $('score-'+index).querySelector('progress').value=$('score-'+index).querySelector('progress').max;
          $('score-'+index).querySelector('span').textContent='准备入场';
        }
      });
    }
    recovery();
  }
  function updateSnapshot(packet) {
    if(!room||room.roundId!==packet.roundId||!['playing','paused','result'].includes(room.state)||
      packet.over!==(room.state==='result')||!frames.accept(packet,performance.now(),room.state==='playing'))return;
    snapshot=packet;
    packet.players.forEach((actor,index)=>{
      const score=$('score-'+index);
      score.querySelector('progress').max=actor.maxHp;score.querySelector('progress').value=actor.hp;
      const g=packet.gauges[index];
      const text=Math.ceil(actor.hp)+'/'+actor.maxHp+'　彩墨 '+Math.floor(g.energy)+'\nJ '+(g.j>0?g.j.toFixed(1):'就绪')+'　I '+(g.i>0?g.i.toFixed(1):'就绪');
      const label=score.querySelector('span');
      if(label.textContent!==text)label.textContent=text;
    });
    if($('clock').textContent!==String(packet.remaining))$('clock').textContent=packet.remaining;
    scene.player=frames.actors[room.slot];scene.enemies=[frames.actors[1-room.slot]];
    Object.assign(scene,{time:packet.time,effects:packet.effects,particles:packet.particles,hitStop:packet.hitStop});
    if (packet.over)showResult();
  }
  transport.addEventListener('status', event => status(event.detail.text, event.detail.error));
  transport.addEventListener('failure', event => { resetView(); $('retry').hidden = !lastAction; status(event.detail, true); showDiagnostics(); });
  transport.addEventListener('code', event => { $('invite-code').textContent = event.detail.slice(0, 5) + ' ' + event.detail.slice(5); });
  transport.addEventListener('lost', e=>setRecovery(e.detail));
  transport.addEventListener('restored',()=>setRecovery());
  transport.addEventListener('latency', event => {
    const {n,p95,lost,pass}=event.detail;
    if(!n&&!transport.stats){route=null;updateNetwork();}
    const node=$('latency-status');
    node.textContent=n<5 ? 'RTT：采样中 '+n+'/5' :
      'RTT P95 '+(p95===null?'—':p95+'ms')+' · '+(lost ? '探测丢失 '+lost : pass ? '低于 100ms' : '超过目标');
    node.classList.toggle('connected',pass);
  });
  transport.addEventListener('path', event => {
    route = event.detail;
    updateNetwork();
  });
  transport.addEventListener('packet', event => {
    const packet = event.detail;
    if (packet.type === 'room') updateRoom(packet);
    else if (packet.type === 'snapshot') updateSnapshot(packet);
    else if (packet.type === 'pong') $('ping').textContent = Math.max(0, Date.now() - packet.at) + ' ms';
    else if (packet.type === 'error' || packet.type === 'notice') status(packet.text, packet.type === 'error');
  });
  $('create').addEventListener('click', () => connect('host'));
  $('join-form').addEventListener('submit', event => { event.preventDefault(); connect('guest'); });
  $('retry').addEventListener('click', () => connect(lastAction || 'guest'));
  $('cancel-connect').addEventListener('click',()=>{
    transport.close(); resetView(); status('已取消连接。');
  });
  $('ready').addEventListener('click',()=>send({type:'ready',ready:!room?.players[room.slot]?.ready}));
  for(const id of ['room-character','result-character']){
    $(id).addEventListener('change',()=>send({type:'select',character:$(id).value}));
  }
  for(const button of document.querySelectorAll('[data-format]')){
    button.addEventListener('click',()=>send({type:'format',bestOf:Number(button.dataset.format)}));
  }
  $('rematch').addEventListener('click',()=>send({type:'rematch',ready:!room.players[room.slot].ready}));
  $('reformat').addEventListener('click',()=>send({type:'lobby'}));
  $('surrender').addEventListener('click',()=>send({type:'surrender'}));
  transport.addEventListener('ended',e=>{resetView();status(e.detail);});
  $('leave').addEventListener('click',async()=>{
    const token=attempt;
    $('leave').disabled=true;
    clearInput();
    await transport.leave();
    $('leave').disabled=false;
    if (attempt!==token) return;
    resetView();status('已退出房间，可以重新创建或加入。');
  });
  $('copy-code').addEventListener('click', async () => {
    const code = transport.code;
    if (!code) return;
    const invite = new URL(location.href); invite.search = ''; invite.hash = 'room=' + code;
    try { await navigator.clipboard.writeText(invite.href); status('邀请链接已复制。朋友打开链接后点击“加入房间”即可。房间码：' + code); }
    catch { status('浏览器未允许复制。请手动分享邀请链接：' + invite.href); }
  });
  const keyMap = { KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', KeyK: 'attack' };
  const edgeMap = { KeyW: 'jump', ArrowUp: 'jump', KeyS: 'dive', ArrowDown: 'dive', Space: 'dash', KeyJ: 'heavy', KeyI: 'skill2', KeyL: 'ultimate' };
  function sendInput() {
    if(room?.state!=='playing'||lostUntil)return;
    const active=new Set(held.values());
    const input={move:Number(active.has('right'))-Number(active.has('left')),attack:active.has('attack')};
    for(const key of edges)input[key]=true;
    if(send({type:'input',seq:++inputSeq,input}))edges.clear();
  }
  function press(source,hold,edge) {
    if(hold)held.set(source,hold);
    if(hold==='attack')edges.add('attackPress');
    if(edge)edges.add(edge);
    sendInput();
  }
  function release(source) {
    if(held.delete(source))sendInput();
  }
  window.addEventListener('keydown',event=>{
    if(room?.state!=='playing'||lostUntil||event.target.closest?.('input,select,textarea,button,[contenteditable]')||
       event.ctrlKey||event.altKey||event.metaKey)return;
    const hold=keyMap[event.code], edge=edgeMap[event.code];
    if(!hold&&!edge)return;
    event.preventDefault();
    if(!event.repeat)press(event.code,hold,edge);
  });
  window.addEventListener('keyup',event=>release(event.code));
  window.addEventListener('blur',()=>clearInput());
  document.addEventListener('visibilitychange',()=>{if(document.hidden)clearInput();});
  window.addEventListener('pagehide',()=>transport.close());
  for(const button of $('touch').querySelectorAll('button')){
    button.addEventListener('pointerdown',event=>{
      if(room?.state!=='playing'||lostUntil)return;
      event.preventDefault();button.setPointerCapture(event.pointerId);button.classList.add('held');
      press(event.pointerId,button.dataset.hold,button.dataset.edge);
    });
    const end=event=>{button.classList.remove('held');release(event.pointerId);};
    for(const type of ['pointerup','pointercancel','lostpointercapture'])button.addEventListener(type,end);
  }
  // Send changes immediately, then refresh holds well inside the worker's 300 ms release window.
  setInterval(()=>{
    if(held.size||edges.size)sendInput();
    if(room&&Date.now()-lastPingAt>=2000){lastPingAt=Date.now();send({type:'ping',at:lastPingAt});}
  },85);
  function draw() {
    if (snapshot && !$('battle').hidden && !renderError) {
      try {
        viewport.time=frames.sample(performance.now(),room?.state==='playing'&&!lostUntil);
        window.InkArt.draw(ctx,scene,viewport);
        window.InkArt.drawActorOverlays?.(ctx,{player:frames.actors[1-room.slot],enemies:[],time:viewport.time});
      } catch (error) { renderError = true; status('画面加载失败：' + error.message + '。请确认完整解压本版游戏。', true); console.error('[online renderer]', error); }
    }
    requestAnimationFrame(draw);
  }
  requestAnimationFrame(draw);
  function describeStyle() {
    window.InkRoomArt.landscape($('duel-scene'),$('character').value);
    const blurb={yanhui:'雁回　远射增伤，J 挑射，I 退步两箭，L 长空落羽。',zhaoxue:'照雪　双环近战，J 聚敌，I 穿身回斩，L 满月环击。',duchuan:'渡川　枪尖命中增伤，J 挑枪，I 追刺，L 贯江。',tingyu:'听雨　J 迎击反打（论剑 180），I 飞伞两击，L 伞阵。'}[$('character').value];
    $('styleHint').textContent=blurb||'';
    $('styleHint').hidden=!blurb;
  }
  $('character').addEventListener('change',describeStyle);
  describeStyle();
  const hash = new URLSearchParams(location.hash.slice(1));
  if (P.roomCode(hash.get('room'))) $('room-code').value = P.roomCode(hash.get('room'));
  window.InkOnline = Object.freeze({ version: window.InkOnlineBuild, transport, get room() { return room; }, get snapshot() { return snapshot; }, get route() { return route; } });
})();
