(function () {
  'use strict';
  class Latency {
    constructor(clock = () => performance.now()) { this.clock = clock; this.reset(); }
    reset() { this.seq = 0; this.pending = null; this.samples = []; this.lastProbeAck = -Infinity; this.lastRemoteSeq=0; }
    resetSamples() { this.pending = null; this.samples = []; }
    send(wire) {
      const now = this.clock();
      if (this.pending && now - this.pending.at < 5000) return;
      if (this.pending) {
        // A lost probe counts against acceptance rather than silently passing.
        this.samples.push(null); this.samples = this.samples.slice(-10);
      }
      const seq = ++this.seq;
      this.pending = wire({type:'latency-probe', seq}) ? {seq, at:now} : null;
      if (!this.pending) { this.samples.push(null); this.samples = this.samples.slice(-10); }
    }
    receive(value, wire) {
      if (!Number.isSafeInteger(value.seq) || value.seq < 1) return false;
      if (value.type === 'latency-probe') {
        const now=this.clock();
        if (value.seq > this.lastRemoteSeq && now-this.lastProbeAck >= 250) {
          this.lastProbeAck=now; this.lastRemoteSeq=value.seq; wire({type:'latency-ack',seq:value.seq});
        }
        return true;
      }
      if (value.type !== 'latency-ack') return false;
      if (!this.pending || value.seq !== this.pending.seq) return true;
      const elapsed = this.clock() - this.pending.at;
      this.pending = null;
      this.samples.push(Number.isFinite(elapsed) && elapsed >= 0 && elapsed < 5000 ? Math.ceil(elapsed) : null);
      this.samples = this.samples.slice(-10);
      return true;
    }
    result() {
      const n = this.samples.length, values = this.samples.filter(Number.isFinite).sort((a,b)=>a-b);
      const p95 = values.length ? values[Math.ceil(values.length * .95) - 1] : null;
      return { n, p95, lost:n-values.length, pass:n >= 5 && values.length === n && p95 < 100 };
    }
  }
  window.InkOnlineLatency = Latency;
})();
