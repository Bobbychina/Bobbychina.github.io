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
  const held = new Set();
  const edges = new Set();
  let room = null;
  let snapshot = null;
  let snapshotAt = 0;
  let busy = false;
  let lastAction = null;
  let renderError = false;
  let lastPingAt = 0;
  let route = null;
  const ctx = $('arena').getContext('2d', { alpha: false });
  const actors = [{}, {}];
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
  function setBusy(value) { busy = value; $('create').disabled = value; $('join').disabled = value; $('retry').disabled = value; }
  function clearInput(send = true) {
    held.clear(); edges.clear();
    for (const button of document.querySelectorAll('.touch .held')) button.classList.remove('held');
    if (send && room?.state === 'playing') transport.send({ type: 'input', input: { move: 0, attack: false } });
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
    catch (error) { if (!transport.closed) status(error.message, true); }
    finally { setBusy(false); }
  }
  function resetView() {
    clearInput(false); room = snapshot = null; route = null;
    $('room').hidden = true; $('setup').hidden = false;
    $('network-badge').textContent = '尚未连接'; $('network-badge').classList.remove('connected');
    $('invite-code').textContent = '';
    $('latency-status').textContent = '端到端延迟：尚无样本';
    $('latency-status').classList.remove('connected');
    $('turn-expiry-status').textContent='';
    setBusy(false);
  }
  function updateRoom(packet) {
    const previous = room?.state;
    room = packet;
    $('setup').hidden = true; $('room').hidden = false;
    $('room-phase').textContent = ({ waiting: '等待准备', countdown: '即将开战', playing: '论剑中', paused: '暂停，等待重连', result: '本局结束' })[room.state] || room.state;
    $('waiting').hidden = room.state !== 'waiting';
    $('battle').hidden = room.state === 'waiting';
    $('countdown').hidden = room.state !== 'countdown';
    $('countdown').textContent = room.countdown || '开';
    $('pause').hidden = room.state !== 'paused';
    if (room.state === 'paused') {
      const detail = document.createElement('span');
      const background = room.pauseReason === 'host-hidden';
      detail.textContent = background ? '房主回到本页后自动继续' : '等待对方重连，最多保留 20 秒';
      $('pause').replaceChildren(document.createTextNode(background ? '房主暂离，战斗已暂停' : '连接中断，战斗已暂停'), detail);
    }
    $('result').hidden = room.state !== 'result';
    $('surrender').disabled = !['playing', 'paused'].includes(room.state);
    if (room.state !== previous) {
      clearInput(false);
      if (room.state === 'playing') status('论剑中 · 双方操作由房主统一计算，请保持游戏页打开。');
      if (room.state === 'countdown') status('双方已准备，三秒后开战。');
      if (room.state === 'result') status('本局结束。两人都选择“再战一局”即可继续。');
      if (room.state === 'countdown') { snapshot = null; ctx.fillStyle = '#e5dfcf'; ctx.fillRect(0, 0, 1280, 720); }
      if (room.state === 'waiting') snapshot = null;
      if (room.state === 'playing') { $('arena').tabIndex = 0; $('arena').focus({ preventScroll: true }); }
    }
    const seatList = $('seats'); seatList.replaceChildren();
    room.players.forEach((player, index) => {
      const seat = document.createElement('div'); seat.className = 'seat' + (player ? '' : ' empty');
      const tag = document.createElement('small'); tag.textContent = index === room.slot ? '你 / ' + (index === 0 ? '房主' : '来客') : '对方';
      const name = document.createElement('h3'); name.textContent = player?.name || '虚席以待';
      const detail = document.createElement('p'); detail.textContent = player ? P.CHARACTERS[player.character] + ' · Lv.1' : '等待另一位行者';
      const ready = document.createElement('p'); ready.textContent = player ? (player.ready ? '已准备' : '尚未准备') : '把房间码发给朋友';
      ready.className = player?.ready ? 'prepared' : '';
      seat.append(tag, name, detail, ready); seatList.append(seat);
    });
    const own = room.players[room.slot];
    $('room-character').value = own?.character || 'nameless';
    $('room-character').disabled = room.state !== 'waiting';
    $('ready').textContent = own?.ready ? '取消准备' : '准备';
    $('rematch').textContent = own?.ready ? '已准备，等待对方' : '再战一局';
    $('rematch').disabled = !!own?.ready;
    $('network-badge').textContent = route ? (route.relay ? 'TURN 中继' : 'P2P 直连') : (transport.role === 'host' && !room.players[1] ? '房间已登记' : '对战通道已连接');
    $('network-badge').classList.add('connected');
  }
  function updateSnapshot(packet) {
    if (!room || !Array.isArray(packet.players) || packet.players.length !== 2) return;
    if (snapshot && packet.seq <= snapshot.seq) return;
    snapshot = packet; snapshotAt = performance.now();
    packet.players.forEach((actor, index) => {
      Object.assign(actors[index], actor);
      const score = $('score-' + index);
      score.querySelector('strong').textContent = (room.slot === index ? '你 · ' : '') + (room.players[index]?.name || '行者') + ' · ' + P.CHARACTERS[actor.character];
      score.querySelector('progress').max = actor.maxHp; score.querySelector('progress').value = actor.hp;
      const gauge = packet.gauges[index];
      score.querySelector('span').textContent = Math.ceil(actor.hp) + '/' + actor.maxHp + '　彩墨 ' + Math.floor(gauge.energy) + '　J ' + (gauge.j > 0 ? gauge.j.toFixed(1) : '就绪') + '　I ' + (gauge.i > 0 ? gauge.i.toFixed(1) : '就绪');
    });
    $('clock').textContent = packet.remaining;
    scene.player = actors[room.slot]; scene.enemies = [actors[1 - room.slot]];
    Object.assign(scene, { time: packet.time, effects: packet.effects, particles: packet.particles, hitStop: packet.hitStop });
    if (packet.over) {
      $('result').hidden = false;
      $('result-title').textContent = packet.winner === null ? '平分秋色' : packet.winner === room.slot ? '胜 · 落笔成锋' : '败 · 整剑再来';
      $('result-reason').textContent = packet.reason + ' · 切磋不发放单机奖励';
    }
  }
  transport.addEventListener('status', event => status(event.detail.text, event.detail.error));
  transport.addEventListener('failure', event => { resetView(); $('retry').hidden = !lastAction; status(event.detail, true); showDiagnostics(); });
  transport.addEventListener('code', event => { $('invite-code').textContent = event.detail.slice(0, 5) + ' ' + event.detail.slice(5); });
  transport.addEventListener('lost', () => { clearInput(false); $('pause').hidden = false; });
  transport.addEventListener('latency', event => {
    const {n,p95,lost,pass}=event.detail;
    const node=$('latency-status');
    node.textContent=n<5 ? 'RTT：采样中 '+n+'/5' :
      'RTT P95 '+(p95===null?'—':p95+'ms')+' · '+(lost ? '探测丢失 '+lost : pass ? '低于 100ms' : '超过目标');
    node.classList.toggle('connected',pass);
  });
  transport.addEventListener('path', event => {
    route = event.detail;
    $('network-badge').textContent = route.relay ? 'TURN 中继' : 'P2P 直连';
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
  $('ready').addEventListener('click', () => transport.send({ type: 'ready', ready: !room?.players[room.slot]?.ready }));
  $('room-character').addEventListener('change', () => transport.send({ type: 'select', character: $('room-character').value }));
  $('rematch').addEventListener('click', () => transport.send({ type: 'rematch' }));
  $('surrender').addEventListener('click', () => transport.send({ type: 'surrender' }));
  $('leave').addEventListener('click', () => { transport.diagnostics.record('leave'); transport.send({ type: 'leave' }); transport.close(); resetView(); status('已退出房间，可以重新创建或加入。'); });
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
    if (room?.state !== 'playing') return;
    const input = { move: (held.has('right') ? 1 : 0) - (held.has('left') ? 1 : 0), attack: held.has('attack') };
    for (const key of P.EDGES) input[key] = edges.has(key);
    edges.clear(); transport.send({ type: 'input', input });
  }
  window.addEventListener('keydown', event => {
    if (room?.state !== 'playing' || event.target.closest?.('input,select,textarea,button,[contenteditable]') || event.ctrlKey || event.altKey || event.metaKey) return;
    const hold = keyMap[event.code]; const edge = edgeMap[event.code];
    if (!hold && !edge) return;
    event.preventDefault();
    if (hold) { held.add(hold); if (hold === 'attack' && !event.repeat) edges.add('attackPress'); }
    if (edge && !event.repeat) edges.add(edge);
    sendInput();
  });
  window.addEventListener('keyup', event => { if (keyMap[event.code]) { held.delete(keyMap[event.code]); sendInput(); } });
  window.addEventListener('blur', () => clearInput());
  document.addEventListener('visibilitychange', () => { if (document.hidden) clearInput(); });
  window.addEventListener('pagehide', () => transport.close());
  for (const button of $('touch').querySelectorAll('button')) {
    button.addEventListener('pointerdown', event => {
      if (room?.state !== 'playing') return;
      event.preventDefault(); button.setPointerCapture(event.pointerId); button.classList.add('held');
      if (button.dataset.hold) held.add(button.dataset.hold);
      if (button.dataset.hold === 'attack') edges.add('attackPress');
      if (button.dataset.edge) edges.add(button.dataset.edge);
      sendInput();
    });
    const release = () => { if (button.dataset.hold) held.delete(button.dataset.hold); button.classList.remove('held'); sendInput(); };
    button.addEventListener('pointerup', release); button.addEventListener('pointercancel', release); button.addEventListener('lostpointercapture', release);
  }
  setInterval(() => {
    sendInput();
    if (room && Date.now() - lastPingAt >= 2000) { lastPingAt = Date.now(); transport.send({ type: 'ping', at: lastPingAt }); }
  }, 34);
  function draw() {
    if (snapshot && !$('battle').hidden && !renderError) {
      try {
        viewport.time = snapshot.time;
        const ahead = room?.state === 'playing' ? Math.min(0.06, (performance.now() - snapshotAt) / 1000) : 0;
        for (let index = 0; index < 2; index++) {
          const actor = snapshot.players[index];
          if (window.InkRiverCombat.hero(actor.character)) {
            window.InkRiverMotion.project(actors[index], actor, snapshot.hitStop > 0 ? 0 : ahead);
            continue;
          }
          actors[index].actionTime = actor.actionTime + ahead;
          actors[index].x = Math.max(0, Math.min(1280, actor.x + (actor.runV || 0) * ahead));
        }
        window.InkArt.draw(ctx, scene, viewport);
        window.InkArt.drawActorOverlays?.(ctx, { player: actors[1 - room.slot], enemies: [], time: snapshot.time });
      } catch (error) { renderError = true; status('画面加载失败：' + error.message + '。请确认完整解压本版游戏。', true); console.error('[online renderer]', error); }
    }
    requestAnimationFrame(draw);
  }
  requestAnimationFrame(draw);
  function describeStyle() {
    const blurb={duchuan:'渡川　枪尖命中增伤，J 挑枪，I 追刺，L 贯江。',tingyu:'听雨　J 迎击反打（论剑 180），I 飞伞两击，L 伞阵。'}[$('character').value];
    $('styleHint').textContent=blurb||'';
    $('styleHint').hidden=!blurb;
  }
  $('character').addEventListener('change',describeStyle);
  describeStyle();
  const hash = new URLSearchParams(location.hash.slice(1));
  if (P.roomCode(hash.get('room'))) $('room-code').value = P.roomCode(hash.get('room'));
  window.InkOnline = Object.freeze({ version: window.InkOnlineBuild, transport, get room() { return room; }, get snapshot() { return snapshot; }, get route() { return route; } });
})();
