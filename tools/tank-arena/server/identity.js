import {Problem} from './validation.js';

const identityUrl='https://bobbycn.cc/api/auth/identity/me';
const unreachable=()=>new Problem(503,'站点登录暂时无法验证，请稍后重试。');

// Reuse the game's first-party session. Only the fixed site identity endpoint
// receives the Cookie; no redirects, delegation headers, or client user IDs.
export function createSiteIdentity({get=fetch}={}) {
  return async function siteIdentity(req) {
    const cookie=req.headers.cookie;
    if (typeof cookie!=='string' || !cookie.trim()) return null;
    try {
      const res=await get(identityUrl,{
        headers:{accept:'application/json',cookie},cache:'no-store',
        redirect:'error',signal:AbortSignal.timeout(2500)
      });
      if (res.status===401 || res.status===403) return null;
      if (!res.ok || !/^application\/json(?:;|$)/i.test(res.headers.get('content-type')||'')) throw unreachable();
      const user=await res.json();
      if (user && typeof user==='object') {
        for (const id of [user.id,user.sub]) {
          if ((typeof id==='string' && id.trim() && id.length<=128) || Number.isSafeInteger(id)) {
            return String(id);
          }
        }
      }
      throw unreachable();
    } catch { throw unreachable(); }
  };
}
