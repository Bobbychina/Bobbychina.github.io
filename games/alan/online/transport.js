(function () {
  'use strict';
  const P = window.InkOnlineProtocol;
  const GRACE = 20000;
  const SNAPSHOT_BACKLOG = 48 * 1024;
  const errorText = error => {
    const type = error?.type;
    if (type === 'peer-unavailable') return '找不到这个房间。请核对房间码，并确认房主还开着页面、双方使用相同信令地址。';
    if (type === 'unavailable-id') return '这个房间码暂被占用，请重新创建房间。';
    if (['network', 'server-error', 'socket-error', 'socket-closed'].includes(type)) return '无法连接信令服务。请检查网络，或在网络设置中改用双方可访问的 PeerServer。';
    return error?.message || '连接失败，请重试。';
  };
  class OnlineTransport extends EventTarget {
    constructor() {
      super();
      this.closed = true;
      this.epoch = 0;
      this.role = null;
      this.code = null;
      this.lastRoom = null;
      this.stats = null;
      this.timers = new Set();
      this.sockets = new Set();
      this.diagnostics = new window.InkOnlineDiagnostics();
      this.latency = new window.InkOnlineLatency();
    }
    emit(type, detail) { this.dispatchEvent(new CustomEvent(type, { detail })); }
    later(fn, ms) {
      const timer = setTimeout(() => { this.timers.delete(timer); fn(); }, ms);
      this.timers.add(timer);
      return timer;
    }
    cancel(timer) { clearTimeout(timer); this.timers.delete(timer); }
    async start(role, profile, options, code) {
      this.close();
      const epoch = this.epoch;
      this.closed = false;
      this.role = role;
      this.profile = P.profile(profile);
      this.options = options;
      this.diagnostics.begin(role, options);
      this.code = role === 'host' ? P.randomCode() : P.roomCode(code);
      if (!this.code) { this.diagnostics.record('room-code-invalid'); throw new Error('房间码应为 10 位字母或数字，请完整复制。'); }
      this.emit('status', { text: role === 'host' ? '正在启动本机对战、登记房间…' : '正在寻找房主…' });
      try {
        if (role === 'host') {
          const local = await this.openSocket({ type: 'create', ...this.profile }, packet => this.emit('packet', packet), epoch);
          if (this.epoch !== epoch) throw new Error('连接已取消。');
          this.local = local.socket;
          this.gameCode = local.room.code;
        }
        this.peer = await this.openPeer(role === 'host' ? 'ink-duel-v2-' + this.code : undefined, options, epoch);
        if (this.epoch !== epoch) throw new Error('连接已取消。');
        this.emit('code', this.code);
        if (role === 'host') {
          this.peer.on('connection', connection => this.acceptGuest(connection, epoch));
          this.emit('status', { text: '房间已创建。把 10 位房间码发给朋友，等待加入。' });
        } else {
          this.session = this.getSession(this.code);
          await this.joinWithLookupRetry(epoch);
        }
        this.startStats(epoch);
      } catch (error) {
        if (this.epoch === epoch) { this.diagnostics.error('attempt-failed', error); this.close(); this.emit('failure', errorText(error)); }
        throw error;
      }
    }
    getSession(code) {
      const key = 'ink-online:session:' + code;
      let token;
      try { token = sessionStorage.getItem(key); } catch { /* Private browsing can disable storage. */ }
      if (!/^[0-9a-f]{32}$/.test(token || '')) {
        token = Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join('');
        try { sessionStorage.setItem(key, token); } catch { /* The in-memory token still supports reconnection. */ }
      }
      return token;
    }
    openSocket(first, onPacket, epoch) {
      return new Promise((resolve, reject) => {
        this.diagnostics.record('engine-start');
        const socket = new window.InkOnlineLocal.Socket();
        this.sockets.add(socket);
        let settled = false;
        const timer = this.later(() => { this.diagnostics.record('engine-timeout'); socket.close(); reject(new Error('浏览器战斗引擎加载超时，请刷新页面后重试。')); }, 8000);
        socket.addEventListener('open', () => {
          if (this.epoch !== epoch) { socket.close(); return; }
          socket.send(JSON.stringify(first));
        });
        socket.addEventListener('message', event => {
          if (this.epoch !== epoch) return;
          let packet;
          try { packet = JSON.parse(event.data); } catch { reject(new Error('本机服务返回了无效数据。')); return; }
          if (!settled && packet.type === 'error') { this.diagnostics.record('engine-error'); this.cancel(timer); settled = true; reject(new Error(packet.text)); socket.close(); return; }
          if (!settled && packet.type === 'room') { this.diagnostics.record('engine-ready'); this.cancel(timer); settled = true; resolve({ socket, room: packet }); }
          onPacket(packet);
        });
        socket.addEventListener('error', event => { if (!settled) { if (this.epoch === epoch) this.diagnostics.record('engine-error'); reject(new Error(event.message || socket.lastError || '浏览器战斗引擎加载失败，请刷新页面后重试。')); } });
        socket.addEventListener('close', () => {
          this.sockets.delete(socket);
          this.cancel(timer);
          if (!settled) reject(new Error('浏览器战斗引擎已停止。'));
          else if (!this.closed && this.epoch === epoch && this.local === socket) {
            this.close(); this.emit('failure', '浏览器战斗引擎已停止，房间已关闭。请刷新后重新创建。');
          }
        });
      });
    }
    openPeer(id, options, epoch) {
      return new Promise((resolve, reject) => {
        this.diagnostics.record('signal-start');
        if (!window.Peer || !window.RTCPeerConnection) { this.diagnostics.record('signal-error', 'browser-incompatible'); reject(new Error('浏览器不支持 WebRTC，请使用 Chrome、Edge、Thorium 或 Firefox。')); return; }
        let peer;
        const timer = this.later(() => { this.diagnostics.record('signal-timeout'); peer?.destroy(); reject(new Error('连接信令服务超时。请检查网络，或在网络设置中更换双方可用的信令服务。')); }, 18000);
        try { peer = new Peer(id, options); } catch (error) { this.cancel(timer); reject(error); return; }
        this.pendingPeer = peer;
        this.cancelOpening = () => reject(new Error('连接已取消。'));
        let signalRetry;
        let opened = false;
        let reconnects = 0;
        peer.on('open', () => {
          this.cancel(timer);
          if (this.epoch !== epoch) { peer.destroy(); reject(new Error('连接已取消。')); return; }
          if (!opened) this.cancelOpening = null;
          this.cancel(signalRetry); signalRetry = null;
          if (opened) this.emit('status',{text:'信令登记已恢复。'});
          this.diagnostics.record('signal-open'); opened = true; reconnects = 0; resolve(peer);
        });
        peer.on('error', error => {
          if (this.epoch !== epoch || this.closed) return;
          this.diagnostics.error('signal-error', error);
          if (!opened) { this.cancel(timer); peer.destroy(); reject(error); }
          else this.emit('status', { text: errorText(error), error: true });
        });
        peer.on('disconnected', () => {
          if (this.epoch !== epoch || this.closed) return;
          if (signalRetry || !opened) return;
          this.diagnostics.record('signal-disconnected');
          this.emit('status', { text: '信令暂时断开，正在恢复登记；已建立的对战连接仍可继续。' });
          const reconnect = () => {
            if (this.epoch !== epoch || this.closed || peer.destroyed || !peer.disconnected) return;
            if (++reconnects > 5) { this.diagnostics.record('signal-reconnect-exhausted'); this.emit('status', { text: '信令恢复失败。已连接玩家可继续；接纳新玩家前请重新建房。', error: true }); return; }
            this.diagnostics.record('signal-reconnect');
            try { peer.reconnect(); } catch (error) { this.emit('status', { text: errorText(error), error: true }); }
            signalRetry = this.later(reconnect, 3000);
          };
          signalRetry = this.later(reconnect, 1200);
        });
      });
    }
    wire(connection, payload, snapshot = false) {
      if (!connection?.open) return false;
      // A new live frame supersedes discarded ones. Never drop a pause, a
      // final snapshot, or any control message just because a link is slow.
      if (snapshot && !payload.packet?.over && connection.dataChannel?.bufferedAmount > SNAPSHOT_BACKLOG) return false;
      try { connection.send({ v: P.VERSION, ...payload }); return true; }
      catch (error) { this.emit('status', { text: '对战通道发送失败：' + error.message, error: true }); return false; }
    }
    rejectConnection(connection, text, retryable = false) {
      connection.on('error', () => {});
      const reject = () => { this.wire(connection, { type: 'rejected', text, retryable, v: [2,3].includes(connection.metadata?.v) ? connection.metadata.v : P.VERSION }); this.later(() => connection.close(), 200); };
      connection.open ? reject() : connection.once('open', reject);
      this.later(() => connection.close(), 5000);
    }
    observeChannel(connection, epoch) {
      const pc = connection.peerConnection;
      const active = () => !this.closed && this.epoch === epoch && this.remote === connection;
      if (!pc?.addEventListener) return;
      for (const [event, property, key] of [
        ['connectionstatechange', 'connectionState', 'peer-state'],
        ['iceconnectionstatechange', 'iceConnectionState', 'ice-state'],
        ['icegatheringstatechange', 'iceGatheringState', 'ice-gathering']
      ]) {
        const sample = () => { if (active()) this.diagnostics.record(key, pc[property]); };
        pc.addEventListener(event, sample); sample();
      }
      const candidates = new Set();
      pc.addEventListener('icecandidate', event => {
        if (!active()) return;
        const type = event.candidate?.type;
        if (['host','srflx','prflx','relay'].includes(type) && !candidates.has(type)) {
          candidates.add(type); this.diagnostics.record('ice-candidate', type);
        }
      });
      const errors = new Set();
      pc.addEventListener('icecandidateerror', event => {
        if (!active() || errors.has(event.errorCode) || errors.size >= 8) return;
        errors.add(event.errorCode); this.diagnostics.record('ice-candidate-error', event.errorCode);
      });
    }
    async acceptGuest(connection, epoch) {
      if (!this.closed && this.epoch === epoch) this.diagnostics.record('incoming');
      const meta = connection.metadata;
      if (this.closed || this.epoch !== epoch || !meta || meta.v !== P.VERSION || !/^[0-9a-f]{32}$/.test(meta.session || '')) {
        if (!this.closed && this.epoch === epoch) this.diagnostics.record('incoming-rejected', 'version');
        this.rejectConnection(connection, '联机版本不一致。请双方刷新墨狂网页，再创建房间。'); return;
      }
      if (this.guestToken && (meta.session !== this.guestToken || this.remote?.open || this.guestConnecting)) {
        this.diagnostics.record('incoming-rejected', 'busy');
        // The former channel may still appear open at the host when a local
        // network switch is detected by the guest first.
        this.rejectConnection(connection, '房间已有两位玩家，或正为掉线玩家保留座位。', meta.session===this.guestToken);
        return;
      }
      this.guestConnecting = true;
      this.guestToken = meta.session;
      this.remote = connection;
      this.resetLatency();
      this.observeChannel(connection, epoch);
      let commands = 0;
      let windowAt = Date.now();
      const timeout = this.later(() => { if (!connection.open) { this.diagnostics.record('channel-timeout'); connection.close(); } }, 25000);
      connection.on('data', value => {
        if (this.epoch !== epoch || connection !== this.remote || !value || value.v !== P.VERSION) return;
        this.lastReceiveAt = Date.now();
        if (this.handleLatency(connection, value)) return;
        if (value.type !== 'command') return;
        const now = Date.now();
        if (now - windowAt >= 1000) { windowAt = now; commands = 0; }
        if (++commands > 100) { connection.close(); return; }
        const command = P.command(value.command);
        if (!command) return;
        if (command.type === 'leave') { this.releaseGuest(); return; }
        if (this.guestConnecting) return;
        if (this.proxy?.readyState === WebSocket.OPEN) this.proxy.send(JSON.stringify(command));
      });
      const opened = async () => {
        this.cancel(timeout);
        if (this.epoch !== epoch || connection !== this.remote) return;
        this.diagnostics.record('channel-open');
        this.lastReceiveAt = Date.now();
        this.cancel(this.graceTimer);
        this.guestUntil=0;
        try {
          if (!this.proxy || this.proxy.readyState !== WebSocket.OPEN) {
            const local = await this.openSocket({ type: 'join', code: this.gameCode, ...P.profile(meta.profile) }, packet => {
              if (packet.type === 'room') {
                this.lastRoom = packet;
                if (packet.state === 'waiting' || packet.state === 'countdown') this.lastSnapshot = null;
              }
              if (packet.type === 'snapshot') this.lastSnapshot = packet;
              if (!this.guestConnecting) {
                this.wire(this.remote, {type:'packet',packet}, packet.type==='snapshot' && this.lastRoom?.state==='playing');
              }
            }, epoch);
            if (this.epoch !== epoch || this.remote !== connection) { local.socket.close(); return; }
            this.proxy = local.socket;
          }
          this.guestConnecting = false;
          if (this.wire(connection, { type: 'welcome', code: this.code })) this.diagnostics.record('welcome-sent');
          if (this.lastRoom) this.wire(connection, { type: 'packet', packet: this.lastRoom });
          if (this.lastSnapshot) this.wire(connection, { type: 'packet', packet: this.lastSnapshot });
          this.local?.send(JSON.stringify({ type: 'pause', paused: false }));
          this.emit('restored');
          this.emit('status', { text: this.lastRoom?.state==='waiting'?'对方已连接。两人都准备后开始对战。':'对方已重新连接。' });
        } catch (error) {
          if (this.closed || this.epoch !== epoch || this.remote !== connection) return;
          this.diagnostics.record('welcome-rejected', 'engine');
          this.wire(connection, { type: 'rejected', text: error.message });
          this.releaseGuest();
          this.emit('status', { text: error.message, error: true });
        }
      };
      connection.on('error', error => {
        if (this.closed || this.epoch !== epoch || this.remote !== connection) return;
        this.diagnostics.error('channel-error',error);
        this.emit('status',{text:'对方连接异常，正在等待恢复。',error:true});
      });
      connection.on('close', () => {
        this.cancel(timeout);
        if (this.closed || this.epoch !== epoch || this.remote !== connection) return;
        this.diagnostics.record('channel-close');
        this.resetLatency();
        this.guestConnecting = false;
        if (this.leaving) return;
        if (!this.proxy) { this.releaseGuest(); return; }
        this.local?.send(JSON.stringify({type:'pause',paused:true}));
        if (!this.guestUntil) this.guestUntil=Date.now()+GRACE;
        this.emit('lost',this.guestUntil);
        this.emit('status', { text:'对方连接中断，正在保留座位。',error:true });
        this.cancel(this.graceTimer);
        this.graceTimer=this.later(()=>this.releaseGuest(),Math.max(0,this.guestUntil-Date.now()));
      });
      connection.open ? opened() : connection.once('open', opened);
    }
    releaseGuest() {
      this.cancel(this.graceTimer);
      this.guestUntil=0;
      const remote = this.remote;
      this.remote = null;
      this.resetLatency();
      this.guestToken = null;
      this.guestConnecting = false;
      this.proxy?.close();
      this.proxy = null;
      this.local?.send(JSON.stringify({type:'pause',paused:false}));
      this.lastRoom = this.lastSnapshot = null;
      this.emit('restored');
      remote?.close();
      if (!this.closed) this.emit('status', { text: '对方已离开，房间仍然开放，可以重新邀请。' });
    }
    async joinWithLookupRetry(epoch) {
      const retryDelays = [850, 1700];
      const reservationDeadline=Date.now()+GRACE;
      let roomMisses=0, seatWaits=0;
      for (;;) {
        try { await this.connectGuest(epoch); return; }
        catch (error) {
          if (this.closed || this.epoch!==epoch) throw error;
          const reserved=error.type==='seat-wait';
          let delay;
          if (reserved && seatWaits<6) {
            // A reload may present the same seat before the host has seen
            // the old channel close. Never evict the currently active peer.
            delay=Math.min(2400,600*++seatWaits);
            if (Date.now()+delay>=reservationDeadline) throw error;
          } else if (error.type==='peer-unavailable' && roomMisses<retryDelays.length) {
            delay=retryDelays[roomMisses++];
          } else throw error;
          this.diagnostics.record('lookup-retry');
          this.emit('status', {text:reserved?'正在等待上一次连接释放，稍后自动重试…':'信令暂未找到房间，正在重新查询…'});
          await new Promise(resolve=>setTimeout(resolve,delay));
          if (this.closed || this.epoch !== epoch) throw new Error('连接已取消。');
        }
      }
    }
    connectGuest(epoch, retry = false) {
      return new Promise((resolve,reject) => {
        this.diagnostics.record(retry ? 'reconnect-start' : 'lookup-start');
        const peer=this.peer;
        const connection=peer.connect('ink-duel-v2-' + this.code, {
          reliable:true, serialization:'json', label:'ink-duel-v2',
          metadata:{v:P.VERSION,session:this.session,profile:this.profile}
        });
        if (!connection) { reject(new Error('信令暂不可用，无法联系房主。')); return; }
        this.remote=connection;
        this.resetLatency();
        this.observeChannel(connection,epoch);
        const active=()=>!this.closed && this.epoch===epoch && this.remote===connection;
        let welcomed=false, done=false, sawRoom=false, sawSnapshot=false;
        const clearHandshake=()=>{
          this.cancel(timer);
          peer.off('error',peerError);
          if (this.cancelOpening===cancel) this.cancelOpening=null;
        };
        const fail=error=>{
          if (done || welcomed) return;
          done=true;
          clearHandshake();
          if (this.remote===connection) this.remote=null;
          reject(error);
          connection.close();
        };
        const cancel=()=>fail(new Error('连接已取消。'));
        this.cancelOpening=cancel;
        const timer=this.later(()=>{
          this.diagnostics.record('channel-timeout');
          fail(new Error('对战通道未连通。请确认房主在线、双方信令地址一致，受限网络可能需要 TURN 中继。'));
        },retry?Math.max(1,Math.min(6500,this.reconnectUntil-Date.now())):25000);
        const peerError=error=>{
          if (!welcomed && active() && error.type==='peer-unavailable') {
            this.diagnostics.record('lookup-miss');
            fail(Object.assign(new Error(errorText(error)),{type:error.type}));
          }
        };
        peer.on('error',peerError);
        connection.on('open',()=>{ if (active()) this.diagnostics.record('channel-open'); });
        connection.on('data',value=>{
          if (!active() || !value) return;
          if (value.type==='rejected' && !welcomed) {
            const reason=value.v===P.VERSION?value.text:'双方的论剑版本不同，请刷新页面后重新建房。';
            this.diagnostics.record('welcome-rejected');
            if (value.v===P.VERSION && value.retryable===true) {
              fail(Object.assign(new Error(reason),{type:'seat-wait'}));
              return;
            }
            fail(new Error(reason));
            this.close(); this.emit('failure',reason);
            return;
          }
          if (value.v!==P.VERSION) return;
          this.lastReceiveAt=Date.now();
          if (this.handleLatency(connection,value)) return;
          if (welcomed && value.type==='room-ended') {
            this.close();
            this.emit('ended','房主已结束本场论剑，可以重新建房或加入。');
            return;
          }
          if (value.type==='welcome' && !welcomed) {
            clearHandshake();
            welcomed=true; this.everConnected=true; this.reconnectUntil=0;
            this.diagnostics.record('welcome-received');
            this.emit('restored');
            this.emit('status',{text:retry?'连接已恢复，可以继续对战。':'已加入房间。选择角色，准备后开战。'});
            resolve();
          } else if (welcomed && value.type==='packet' && value.packet && typeof value.packet==='object') {
            if (value.packet.type==='room' && !sawRoom) { sawRoom=true; this.diagnostics.record('first-room'); }
            if (value.packet.type==='snapshot' && !sawSnapshot) { sawSnapshot=true; this.diagnostics.record('first-snapshot'); }
            this.emit('packet',value.packet);
          }
        });
        connection.on('error',error=>{
          if (!active()) return;
          this.diagnostics.error('channel-error',error);
          if (!welcomed) fail(error);
          else connection.close();
        });
        connection.on('close',()=>{
          if (done || !active()) return;
          this.diagnostics.record('channel-close');
          // A failed handshake is retried by its caller. Only an established
          // channel gets to start a new recovery cycle.
          if (!welcomed) { fail(new Error('对战通道关闭。请确认房主仍在线，并检查中继设置。')); return; }
          done=true;
          this.remote=null;
          if (this.leaving) return;
          this.diagnostics.record('connection-lost');
          this.resetLatency();
          this.reconnectUntil=Date.now()+GRACE-1000;
          this.emit('lost',this.reconnectUntil);
          this.scheduleReconnect(epoch);
        });
      });
    }
    scheduleReconnect(epoch,attempt=0) {
      if (this.closed || this.epoch!==epoch || !this.reconnectUntil || this.reconnectTimer) return;
      this.emit('status',{text:'与房主的连接中断，正在重连…',error:true});
      const delay=Math.min(Math.max(0,this.reconnectUntil-Date.now()),[450,850,1350,1900][Math.min(3,attempt)]);
      this.reconnectTimer=this.later(async()=>{
        this.reconnectTimer=null;
        if (this.closed || this.epoch!==epoch || !this.reconnectUntil) return;
        if (Date.now()>=this.reconnectUntil || this.peer.destroyed) {
          this.diagnostics.record('reconnect-timeout');
          this.close();this.emit('failure','重连超时。请确认房主仍在线，再用房间码重新加入。');
          return;
        }
        if (this.peer.disconnected) { this.scheduleReconnect(epoch,attempt+1); return; }
        try { await this.connectGuest(epoch,true); }
        catch { this.scheduleReconnect(epoch,attempt+1); }
      },delay);
    }
    async leave() {
      this.diagnostics.record('leave');
      const connection=this.remote, epoch=this.epoch;
      this.leaving=true;
      if (connection?.open && !this.reconnectUntil) {
        // Wait for the peer to act on the command before destroying the
        // data channel. A dead peer must never block the local leave button.
        await new Promise(resolve=>{
          const timer=setTimeout(resolve,750);
          connection.once('close',()=>{ clearTimeout(timer);resolve(); });
          const payload=this.role==='host'?{type:'room-ended'}:{type:'command',command:{type:'leave'}};
          if (!this.wire(connection,payload)) { clearTimeout(timer);resolve(); }
        });
      }
      if (epoch===this.epoch) this.close();
    }
    send(value) {
      const command = P.command(value);
      if (this.closed || this.leaving || !command || (this.role==='guest' && this.reconnectUntil)) return false;
      if (this.role === 'host') {
        if (this.local?.readyState !== WebSocket.OPEN) return false;
        this.local.send(JSON.stringify(command)); return true;
      }
      return this.wire(this.remote, { type: 'command', command });
    }
    resetLatency(sameConnection = false) {
      if (sameConnection) this.latency.resetSamples();
      else { this.stats = null; this.latency.reset(); }
      this.emit('latency', this.latency.result());
    }
    handleLatency(connection, value) {
      if (!['latency-probe','latency-ack'].includes(value.type)) return false;
      this.latency.receive(value, payload => this.wire(connection,payload));
      this.emit('latency', this.latency.result());
      return true;
    }
    startStats(epoch) {
      const sample = async () => {
        if (this.closed || this.epoch !== epoch) return;
        const pc = this.remote?.peerConnection;
        if (this.remote?.open && this.lastReceiveAt && Date.now() - this.lastReceiveAt > 8000) this.remote.close();
        if (this.remote?.open && !this.guestConnecting && (this.role === 'host' || this.everConnected)) {
          this.latency.send(payload => this.wire(this.remote,payload));
          this.emit('latency', this.latency.result());
        }
        if (pc?.connectionState === 'connected') {
          try {
            const reports = await pc.getStats();
            if (this.epoch !== epoch || this.closed) return;
            if (this.remote?.peerConnection !== pc) { this.later(sample, 3000); return; }
            let selected;
            for (const report of reports.values()) if (report.type === 'transport' && report.selectedCandidatePairId) selected = reports.get(report.selectedCandidatePairId);
            if (selected) {
              const local = reports.get(selected.localCandidateId);
              const remote = reports.get(selected.remoteCandidateId);
              if (!local?.candidateType || !remote?.candidateType || selected.state!=='succeeded') {
                this.later(sample,1000);
                return;
              }
              const wasRelay = this.stats?.relay;
              const changedPair = this.stats?.pairId && this.stats.pairId !== selected.id;
              this.stats = { relay: local?.candidateType === 'relay' || remote?.candidateType === 'relay', rtt: Math.round((selected.currentRoundTripTime || 0) * 1000), protocol: local?.protocol, pairId:selected.id };
              if (changedPair) this.resetLatency(true);
              if (this.epoch !== epoch || this.closed) return;
              if (this.stats.relay !== wasRelay) this.diagnostics.record('route', this.stats.relay ? 'relay' : 'direct');
              this.emit('path', this.stats);
            }
          } catch (error) { this.emit('diagnostic', '连接统计暂不可用：' + error.message); }
        }
        if (!this.closed && this.epoch === epoch) this.later(sample, 3000);
      };
      sample();
    }
    close() {
      this.closed = true;
      this.leaving=false;
      this.epoch++;
      this.cancelOpening?.(); this.cancelOpening=null;
      this.guestUntil=0; this.reconnectTimer=null;
      for (const timer of this.timers) clearTimeout(timer);
      this.timers.clear();
      this.remote?.close();
      this.remote = null;
      this.peer?.destroy(); this.pendingPeer?.destroy();
      this.peer = this.pendingPeer = null;
      for (const socket of this.sockets) socket.close();
      this.sockets.clear();
      window.InkOnlineLocal.close();
      this.local = this.proxy = null;
      this.guestToken = this.lastRoom = this.lastSnapshot = null;
      this.guestConnecting = this.everConnected = false;
      this.reconnectUntil = 0;
      this.stats = null;
      this.resetLatency();
    }
  }
  window.InkOnlineTransport = OnlineTransport;
})();
