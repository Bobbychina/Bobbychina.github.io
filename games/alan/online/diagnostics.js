(function () {
  'use strict';
  // Only explicit, finite categories are recorded. Never retain URLs, room IDs,
  // session tokens, names, SDP, candidate strings, IPs or raw exception messages.
  const BUILD = '3.0.0';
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
  const MIN_SEND_INTERVAL = 5000;
  const CONSENT_KEY = 'ink-online:diagnostics-consent-v1';
  const terminal = new Set(['signal-timeout','signal-reconnect-exhausted','channel-timeout',
    'welcome-rejected','connection-lost','reconnect-timeout','attempt-failed','config-invalid','room-code-invalid','engine-error']);
  // No periodic telemetry or retry on network failure: only recorded events
  // trigger a coalesced snapshot. A five-second page-wide gap bounds traffic
  // without exhausting a lifetime quota before the important failure.
  function readConsent(storage) {
    try { return storage.getItem(CONSENT_KEY) === 'yes'; } catch { return false; }
  }
  function writeConsent(storage, enabled) {
    try { storage.setItem(CONSENT_KEY, enabled ? 'yes' : 'no'); } catch { /* page-only choice */ }
  }
  function defaultSender(payload) {
    if (window.location?.origin !== 'https://bobbycn.cc') return Promise.resolve(false);
    return fetch('/api/alan/diagnostics', {
      method: 'POST', headers: {'Content-Type':'application/json'}, body: payload,
      credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error',
      keepalive: true, cache: 'no-store'
    }).then(response => response.status === 204);
  }
  class Diagnostics {
    constructor({ send = defaultSender, enabled = () => false, clock = () => Date.now(),
      schedule = setTimeout, cancel = clearTimeout, changed = () => {} } = {}) {
      this.attempts = []; this.current = null; this.send = send; this.enabled = enabled;
      this.clock = clock; this.schedule = schedule; this.cancel = cancel; this.changed = changed;
      this.lastSend = -Infinity; this.pending = new Map(); this.timer = null;
    }
    setEnabled(enabled) { this.enabled = enabled; }
    setChangeListener(changed) { this.changed = changed; }
    consentChanged() {
      if (!this.enabled()) {
        if (this.timer !== null) this.cancel(this.timer);
        this.timer = null; this.pending.clear();
      } else if (this.current && this.current.confirmedEvents !== this.current.eventCount) {
        this.pending.set(this.current, this.current.events.some(row => terminal.has(row.event)));
        this.plan();
      }
      this.changed();
    }
    get uploadState() {
      if (!this.enabled()) return 'disabled';
      const a = this.current;
      if (!a || a.eventCount === 0) return 'idle';
      if (a.confirmedEvents === a.eventCount) return 'sent';
      if (a.inFlightEvents === a.eventCount) return 'sending';
      if (this.pending.has(a)) return 'queued';
      return a.revision ? 'unavailable' : 'idle';
    }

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
        started: now, events: [], dropped: 0, eventCount: 0, revision: 0, confirmedEvents: -1, inFlightEvents: -1
      };
      this.attempts.push(attempt);
      if (this.attempts.length > 3) this.pending.delete(this.attempts.shift());
      this.current = attempt;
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
      attempt.eventCount++;
      if (this.enabled()) {
        // Do not let a later cosmetic event erase the priority of a failure.
        this.pending.set(attempt, terminal.has(event) || this.pending.get(attempt) === true);
        this.plan();
      }
      this.changed();
    }
    serializeAttempt(attempt) {
      const {started, eventCount, revision, confirmedEvents, inFlightEvents, ...safe} = attempt;
      return safe;
    }
    plan() {
      if (this.timer !== null || !this.enabled() || !this.pending.size) return;
      this.timer = this.schedule(() => {
        this.timer = null;
        this.drain();
      }, Math.max(450, MIN_SEND_INTERVAL - (this.clock() - this.lastSend)));
    }
    drain() {
      if (!this.enabled()) { this.pending.clear(); return; }
      if (this.clock() - this.lastSend < MIN_SEND_INTERVAL) { this.plan(); return; }
      const first = [...this.pending].find(([,priority]) => priority) || this.pending.entries().next().value;
      if (!first) return;
      const [attempt] = first;
      this.pending.delete(attempt);
      if (attempt.attemptId && attempt.revision < 1000000) {
        this.lastSend = this.clock();
        const revision = ++attempt.revision, eventCount = attempt.eventCount;
        const payload = JSON.stringify({schema: 1, build: BUILD, revision, attempt: this.serializeAttempt(attempt)});
        attempt.inFlightEvents = eventCount;
        this.changed();
        Promise.resolve().then(() => {
          if (!this.enabled()) return false;
          return this.send(payload);
        }).then(ok => {
          if (ok) attempt.confirmedEvents = Math.max(attempt.confirmedEvents, eventCount);
          if (attempt.revision === revision) attempt.inFlightEvents = -1;
          this.changed();
        }, () => {
          if (attempt.revision === revision) attempt.inFlightEvents = -1;
          this.changed();
        });
      }
      this.plan();
    }
    flushOnPagehide() {
      if (this.timer !== null) this.cancel(this.timer);
      this.timer = null;
      // Do not schedule work after the page is leaving. One eligible
      // terminal snapshot only; otherwise the local export remains available.
      if (this.enabled() && this.clock() - this.lastSend >= MIN_SEND_INTERVAL) this.drain();
      if (this.timer !== null) this.cancel(this.timer);
      this.timer = null;
      this.pending.clear();
    }

    error(event, error) { this.record(event, ERRORS.has(error?.type) ? error.type : 'error'); }
    export() {
      return JSON.stringify({ schema: 1, build: BUILD, attempts: this.attempts.map(attempt => this.serializeAttempt(attempt)) }, null, 2);
    }
  }
  Diagnostics.readConsent = readConsent;
  Diagnostics.writeConsent = writeConsent;
  window.InkOnlineDiagnostics = Diagnostics;
  window.InkOnlineBuild = BUILD;
})();
