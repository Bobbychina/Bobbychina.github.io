// Deploy at a dedicated Cloudflare Worker; this is a credential broker only.
// No game traffic, room codes, player profiles, telemetry or session IDs here.
const ORIGIN = 'https://bobbycn.cc';
const TTL = 1800;
const MAX_BODY = 4096;
const CORS = {
  'Access-Control-Allow-Origin': ORIGIN, 'Access-Control-Allow-Methods':'POST, OPTIONS',
  'Access-Control-Allow-Headers':'Content-Type', 'Cache-Control':'no-store',
  'Vary':'Origin'
};
function response(status, body) {
  if (body === undefined) return new Response(null,{status,headers:CORS});
  return Response.json(body,{status,headers:CORS});
}
export class IssueBudget {
  constructor(state) { this.storage=state.storage; }
  async fetch(request) {
    if (request.method !== 'POST') return new Response(null,{status:405});
    const limit=Number(await request.text());
    if (!Number.isInteger(limit) || limit<2 || limit>40) return new Response(null,{status:400});
    const day=new Date().toISOString().slice(0,10);
    const ok=await this.storage.transaction(async storage=>{
      let counter=await storage.get('counter');
      if (!counter || counter.day!==day) counter={day,count:0};
      if (counter.count>=limit) return false;
      counter.count++;
      await storage.put('counter',counter);
      return true;
    });
    return new Response(null,{status:ok?204:429});
  }
}
async function readSmall(request) {
  const reader=request.body?.getReader();
  if (!reader) return null;
  const decoder=new TextDecoder(); let size=0,text='';
  while(true) {
    const {done,value}=await reader.read();if(done)break;
    size+=value.byteLength;
    if(size>MAX_BODY){await reader.cancel();return null;}
    text+=decoder.decode(value,{stream:true});
  }
  text+=decoder.decode();
  try{return JSON.parse(text);}catch{return null;}
}
export function createHandler(fetcher=fetch) {
  return {
    async fetch(request,env) {
      if (new URL(request.url).pathname !== '/turn-credentials') return response(404);
      if (request.headers.get('Origin') !== ORIGIN) return response(403);
      if (request.method === 'OPTIONS') return response(204);
      if (request.method !== 'POST') return response(405);
      if (env.TURN_ENABLED !== 'yes' || !env.TURN_KEY_ID || !env.TURN_KEY_API_TOKEN ||
          !env.TURNSTILE_SECRET || !env.ISSUE_BUDGET || !env.EDGE_LIMITER) return response(503);
      if (!/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type')||'')) return response(415);
      const dailyLimit=Number(env.DAILY_ISSUES);
      if(!Number.isInteger(dailyLimit)||dailyLimit<2||dailyLimit>40) return response(503);
      // Trusted Cloudflare ingress metadata used for platform rate limit only;
      // never retained in the application, proof request or returned response.
      const ip=request.headers.get('CF-Connecting-IP');
      if(!ip) return response(403);
      try {
        if(!(await env.EDGE_LIMITER.limit({key:ip})).success) return response(429);
        const data=await readSmall(request);
        if(!data||Object.keys(data).length!==1||typeof data.proof!=='string'||!data.proof||data.proof.length>2048) return response(400);
        const verification=await fetcher('https://challenges.cloudflare.com/turnstile/v0/siteverify',{
          method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({secret:env.TURNSTILE_SECRET,response:data.proof}),
          signal:AbortSignal.timeout(5000),redirect:'error'
        });
        if(!verification.ok) return response(503);
        const proof=await verification.json();
        if(!proof.success||proof.action!=='ink-online-turn'||proof.hostname!=='bobbycn.cc') return response(403);
        const quota=env.ISSUE_BUDGET.get(env.ISSUE_BUDGET.idFromName('alan-turn'));
        const reserved=await quota.fetch('https://quota.invalid/issue',{method:'POST',body:String(dailyLimit)});
        if(reserved.status!==204) return response(reserved.status===429?429:503);
        // Only after verification and quota reservation. No retry of API writes.
        const credentials=await fetcher('https://rtc.live.cloudflare.com/v1/turn/keys/'+encodeURIComponent(env.TURN_KEY_ID)+'/credentials/generate-ice-servers',{
          method:'POST',headers:{'Authorization':'Bearer '+env.TURN_KEY_API_TOKEN,'Content-Type':'application/json'},
          body:JSON.stringify({ttl:TTL}),signal:AbortSignal.timeout(5000),redirect:'error'
        });
        if(credentials.status!==201) return response(503);
        const result=await credentials.json();
        if(!Array.isArray(result.iceServers)) return response(503);
        return response(200,{ttl:TTL,iceServers:result.iceServers});
      } catch { return response(503); }
    }
  };
}
export default createHandler();
