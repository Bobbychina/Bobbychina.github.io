(function () {
  'use strict';
  // The owner must explicitly configure a PROVISIONED external broker, never
  // paste provider master keys into this public file. Default remains pure P2P.
  const settings = Object.freeze({ endpoint: '', siteKey: '' });
  const allowedTurn = /^turns?:turn\.cloudflare\.com:(3478|5349|443|80)\?transport=(udp|tcp)$/;
  const allowedStun = /^stun:stun\.cloudflare\.com:(3478|443)$/;
  function sanitize(servers) {
    if (!Array.isArray(servers) || servers.length > 8) throw new Error('备用中继响应无效');
    const out = [];
    for (const server of servers) {
      const urls = (Array.isArray(server?.urls) ? server.urls.slice(0,12) : [server?.urls]).filter(url =>
        typeof url === 'string' && (allowedTurn.test(url) || allowedStun.test(url)));
      const turn = urls.filter(url => allowedTurn.test(url)), stun = urls.filter(url => allowedStun.test(url));
      if (stun.length) out.push({urls: [...new Set(stun)]});
      if (turn.length && typeof server.username === 'string' && server.username.length > 0 && server.username.length <= 128 &&
          typeof server.credential === 'string' && server.credential.length > 0 && server.credential.length <= 256) {
        out.push({urls:[...new Set(turn)], username:server.username, credential:server.credential});
      }
    }
    if (!out.some(server => server.credential)) throw new Error('备用中继无可用凭据');
    return out;
  }
  class Provider {
    constructor({endpoint=settings.endpoint, siteKey=settings.siteKey, request=(...args)=>fetch(...args), clock=()=>Date.now()}={}) {
      this.endpoint=endpoint; this.siteKey=siteKey; this.request=request; this.clock=clock; this.cache=null;
    }
    get configured() {
      try {
        const url=new URL(this.endpoint);
        // Only the independent Cloudflare Worker, not bobbycn.cc origin.
        return url.protocol==='https:' && url.hostname.endsWith('.workers.dev') &&
          url.pathname==='/turn-credentials' && !url.port && !url.username && !url.password && !url.search && !url.hash && Boolean(this.siteKey);
      } catch { return false; }
    }
    get expiresAt() { return this.cache?.expiresAt || 0; }
    current() { return this.cache && this.clock() < this.cache.expiresAt - 240000 ? this.cache.servers : null; }
    async authorize(proof) {
      if (!this.configured || typeof proof !== 'string' || !proof || proof.length>2048) throw new Error('备用中继尚未配置或验证未完成');
      const response=await this.request(this.endpoint,{
        method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({proof}),
        credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(8000)
      });
      if (!response.ok) throw new Error('备用中继暂不可用，仍可尝试直连');
      const result=await response.json();
      if (!Number.isFinite(result.ttl) || result.ttl<120 || result.ttl>3600) throw new Error('备用中继响应无效');
      const servers=sanitize(result.iceServers);
      this.cache={servers,expiresAt:this.clock()+result.ttl*1000};
      return servers;
    }
    clear() { this.cache=null; }
  }
  Provider.sanitize = sanitize;
  window.InkOnlineTurnProvider=Provider;
})();
