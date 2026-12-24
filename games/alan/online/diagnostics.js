(function () {
  'use strict';
  // Only explicit, finite categories are recorded. Never retain URLs, room IDs,
  // session tokens, names, SDP, candidate strings, IPs or raw exception messages.
  const BUILD = '2.1.2';
  const EVENTS = new Set([
    'attempt','config-invalid','room-code-invalid','engine-start','engine-ready','engine-error','engine-timeout',
    'signal-start','signal-open','signal-error','signal-timeout','signal-disconnected','signal-reconnect',
    'signal-reconnect-exhausted','lookup-start','lookup-miss','lookup-retry','incoming','incoming-rejected',
    'peer-state','ice-state','ice-gathering','ice-candidate','ice-candidate-error','channel-open','channel-error',
    'channel-timeout','channel-close','welcome-sent','welcome-received','welcome-rejected','first-room',
    'first-snapshot','route','connection-lost','reconnect-start','reconnect-timeout','attempt-failed','leave'
  ]);
  const STATES = new Set([
    'host','guest','default','custom','relay','all','new','connecting','connected','disconnected','failed','closed',
    'checking','completed','gathering','complete','srflx','prflx','unknown','direct',
    'network','server-error','socket-error','socket-closed','peer-unavailable','unavailable-id',
    'browser-incompatible','invalid-id','invalid-key','ssl-unavailable','webrtc','disconnected',
    'version','busy','engine','timeout','error','udp','tcp'
  ]);
  const ERRORS = new Set(['network','server-error','socket-error','socket-closed','peer-unavailable',
    'unavailable-id','browser-incompatible','invalid-id','invalid-key','ssl-unavailable','webrtc','disconnected']);
  const UPLOAD_EVENTS = new Set(['signal-open','signal-timeout','signal-reconnect-exhausted',
    'incoming-rejected','channel-timeout','channel-close','welcome-sent','welcome-received','welcome-rejected','route','first-room','first-snapshot',
    'connection-lost','reconnect-timeout','attempt-failed','config-invalid','room-code-invalid','engine-error']);
  // No retries or background queue. Each attempt has a small fixed upload
  // budget, and telemetry cannot delay or fail game connection.
  function defaultSender(payload) {
    if (window.location?.origin !== 'https://bobbycn.cc') return Promise.resolve(false);
    return fetch('/api/alan/diagnostics', {
      method: 'POST', headers: {'Content-Type':'application/json'}, body: payload,
      credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error',
      keepalive: true, cache: 'no-store'
    }).then(response => response.status === 204);
  }
  class Diagnostics {
    constructor({ send = defaultSender, enabled = () => false } = {}) {
      this.attempts = []; this.current = null; this.send = send; this.enabled = enabled;
      this.uploadState = 'idle'; this.uploadTimer = null;
    }
    setEnabled(enabled) { this.enabled = enabled; }

    begin(role, options = {}) {
      const now = Date.now();
      const attempt = {
        attemptId: window.crypto?.randomUUID?.() || null,
        role: role === 'host' ? 'host' : 'guest',
        signal: options.host === '0.peerjs.com' && options.port === 443 && options.secure === true &&
          (options.path === '/' || options.path === '') ? 'default' : 'custom',
        turnConfigured: (options.config?.iceServers || []).some(server =>
          (Array.isArray(server.urls) ? server.urls : [server.urls]).some(url => typeof url === 'string' && /^turns?:/i.test(url))),
        icePolicy: options.config?.iceTransportPolicy === 'relay' ? 'relay' : 'all',
        webRTC: typeof window.RTCPeerConnection === 'function',
        startedUtcMinute: new Date(now).toISOString().slice(0, 16) + 'Z',
        started: now, events: [], dropped: 0, uploads: 0
      };
      this.attempts.push(attempt);
      if (this.attempts.length > 3) this.attempts.shift();
      this.current = attempt;
      this.uploadState = 'idle';
      this.record('attempt');
    }
    record(event, value) {
      const attempt = this.current;
      if (!attempt || !EVENTS.has(event)) return;
      const row = { ms: Math.max(0, Date.now() - attempt.started), event };
      if (STATES.has(value)) row.value = value;
      else if (event === 'ice-candidate-error' && Number.isInteger(value) && value >= 300 && value <= 799) row.value = value;
      if (attempt.events.length >= 60) { attempt.events.shift(); attempt.dropped++; }
      attempt.events.push(row);
      if (UPLOAD_EVENTS.has(event)) this.queueUpload(attempt);
    }
    serializeAttempt(attempt) {
      const {started, uploads, ...safe} = attempt;
      return safe;
    }
    queueUpload(attempt) {
      if (!this.enabled() || attempt.uploads >= 4) return;
      if (this.uploadTimer) {
        clearTimeout(this.uploadTimer.timer);
        if (this.uploadTimer.attempt !== attempt) this.flush(this.uploadTimer.attempt);
      }
      this.uploadTimer = { attempt, timer: setTimeout(() => {
        this.uploadTimer = null;
        this.flush(attempt);
      }, 450) };
    }
    flush(attempt) {
      if (!attempt?.attemptId || !this.enabled() || attempt.uploads >= 4) return;
      attempt.uploads++;
      const payload = JSON.stringify({schema: 1, build: BUILD, revision: attempt.uploads, attempt: this.serializeAttempt(attempt)});
      const revision = attempt.uploads;
      if (this.current === attempt) this.uploadState = 'sending';
      // Promise chain also catches synchronous failures. Never await in game logic.
      Promise.resolve().then(() => this.send(payload)).then(ok => {
        if (this.current === attempt && attempt.uploads === revision) this.uploadState = ok ? 'sent' : 'unavailable';
      }, () => { if (this.current === attempt && attempt.uploads === revision) this.uploadState = 'unavailable'; });

    }
    error(event, error) { this.record(event, ERRORS.has(error?.type) ? error.type : 'error'); }
    export() {
      return JSON.stringify({ schema: 1, build: BUILD, attempts: this.attempts.map(attempt => this.serializeAttempt(attempt)) }, null, 2);
    }
  }
  window.InkOnlineDiagnostics = Diagnostics;
  window.InkOnlineBuild = BUILD;
})();
