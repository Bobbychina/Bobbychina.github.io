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
// Provider data is sampled and can lag. This is a fail-closed issuance
// circuit breaker, not a guaranteed billing cap. Keep the account dedicated
// to TURN during the pilot and verify its billing period in the dashboard.
export const STOP_BYTES = 950_000_000_000;
const POLL_MS = 60_000;
const ACTIVE_LIMIT = 4;
const API = 'https://api.cloudflare.com/client/v4/graphql';
function period(env, now) {
  const start=Date.parse(env.USAGE_PERIOD_START || '');
  const end=Date.parse(env.USAGE_PERIOD_END || '');
  if (env.TURN_USAGE_ONLY !== 'verified' || !/^[a-f0-9]{32}$/i.test(env.CF_ACCOUNT_ID || '') ||
      !env.CF_ANALYTICS_TOKEN || !Number.isFinite(start) || !Number.isFinite(end) ||
      start>now || now>=end || end-start>32*86400000) return null;
  return {start,end,id:new Date(start).toISOString()+':'+new Date(end).toISOString()};
}
export async function accountTurnBytes(env, fetcher, now) {
  const window=period(env,now);
  if (!window) throw Error('billing period not verified');
  // Only one account aggregate, no grouping by player, key, or username.
  const account=env.CF_ACCOUNT_ID;
  const from=new Date(window.start).toISOString().slice(0,19)+'Z';
  const to=new Date(now).toISOString().slice(0,19)+'Z';
  const query=`query { viewer { accounts(filter:{accountTag:"${account}"}) {
    callsTurnUsageAdaptiveGroups(limit:1,filter:{datetimeMinute_geq:"${from}",datetimeMinute_lt:"${to}"}) { sum { egressBytes } }
  } } }`;
  const res=await fetcher(API,{method:'POST',headers:{Authorization:'Bearer '+env.CF_ANALYTICS_TOKEN,'Content-Type':'application/json'},
    body:JSON.stringify({query}),signal:AbortSignal.timeout(5000),redirect:'error'});
  if (!res.ok) throw Error('usage unavailable');
  const json=await res.json(), accounts=json?.data?.viewer?.accounts;
  if (json.errors?.length || !Array.isArray(accounts) || accounts.length!==1) throw Error('usage unavailable');
  const rows=accounts[0].callsTurnUsageAdaptiveGroups;
  if (!Array.isArray(rows) || rows.length>1) throw Error('usage unavailable');
  const bytes=rows.length ? rows[0]?.sum?.egressBytes : 0;
  if (!Number.isSafeInteger(bytes) || bytes<0) throw Error('usage invalid');
  return {window,bytes};
}
export class IssueBudget {
  constructor(state,env,fetcher=fetch,clock=()=>Date.now()) { this.state=state; this.storage=state.storage; this.env=env; this.fetcher=fetcher; this.clock=clock; }
  // Serializes the metering decision, issue, and credential registration.
  async fetch(request) {
    if (request.method !== 'POST') return new Response(null,{status:405});
    if (new URL(request.url).pathname !== '/issue') return new Response(null,{status:404});
    return this.state.blockConcurrencyWhile(()=>this.issue());
  }
  async meter(now) {
    const usage=await accountTurnBytes(this.env,this.fetcher,now);
    const previous=await this.storage.get('usage');
    const peak=Math.max(usage.bytes,previous?.period===usage.window.id?previous.peak:0);
    const stopped=peak>=STOP_BYTES;
    await this.storage.put('usage',{period:usage.window.id,peak,stopped});
    return !stopped;
  }
  async live(now) {
    const records=(await this.storage.get('active') || []).filter(x=>x.expires>now);
    await this.storage.put('active',records);
    return records;
  }
  async revoke(records) {
    // Persist the stop decision before network activity, so a recovered
    // analytics request cannot cancel a required revocation.
    records=records.map(entry=>({...entry,revokeRequired:true}));
    await this.storage.put('active',records);
    await this.storage.setAlarm(this.clock()+POLL_MS);
    const pending=await Promise.all(records.map(async entry=>{
      try {
        const url='https://rtc.live.cloudflare.com/v1/turn/keys/'+encodeURIComponent(this.env.TURN_KEY_ID)+'/credentials/'+encodeURIComponent(entry.username)+'/revoke';
        const res=await this.fetcher(url,{method:'POST',headers:{Authorization:'Bearer '+this.env.TURN_KEY_API_TOKEN},
          signal:AbortSignal.timeout(5000),redirect:'error'});
        return res.status===204?null:entry;
      } catch { return entry; }
    }));
    await this.storage.put('active',pending.filter(Boolean));
    return pending.some(Boolean);
  }
  async issue() {
    const now=this.clock(), env=this.env;
    let permitted=false;
    try { permitted=env.TURN_ENABLED==='yes' && !!env.TURN_KEY_ID && !!env.TURN_KEY_API_TOKEN && await this.meter(now); } catch { /* fail closed */ }
    const records=await this.live(now);
    if (!permitted || records.some(entry=>entry.revokeRequired)) {
      if (records.length && await this.revoke(records)) await this.storage.setAlarm(now+POLL_MS);
      return new Response(null,{status:503});
    }
    const limit=Number(env.DAILY_ISSUES);
    if (!Number.isInteger(limit)||limit<2||limit>40||records.length>=ACTIVE_LIMIT) return new Response(null,{status:429});
    const day=new Date(now).toISOString().slice(0,10);
    let counter=await this.storage.get('counter');
    if (!counter||counter.day!==day) counter={day,count:0};
    if (counter.count>=limit) return new Response(null,{status:429});
    await this.storage.put('counter',{day,count:counter.count+1});
    // Never issue a credential that extends across the configured billing period.
    if (period(env,now).end-now<TTL*1000+60_000) return new Response(null,{status:503});
    const credentials=await this.fetcher('https://rtc.live.cloudflare.com/v1/turn/keys/'+encodeURIComponent(env.TURN_KEY_ID)+'/credentials/generate-ice-servers',{
      method:'POST',headers:{Authorization:'Bearer '+env.TURN_KEY_API_TOKEN,'Content-Type':'application/json'},
      body:JSON.stringify({ttl:TTL}),signal:AbortSignal.timeout(5000),redirect:'error'
    });
    if (credentials.status!==201) return new Response(null,{status:503});
    const result=await credentials.json();
    if (!Array.isArray(result.iceServers)) return new Response(null,{status:503});
    const usernames=[...new Set(result.iceServers.filter(x=>x?.credential).map(x=>x.username))];
    if (usernames.length!==1 || typeof usernames[0]!=='string' || !usernames[0] || usernames[0].length>126) return new Response(null,{status:503});
    // Store only the opaque revocation handle, never the password.
    await this.storage.put('active',[...records,{username:usernames[0],expires:this.clock()+TTL*1000}]);
    await this.storage.setAlarm(Math.min(now+POLL_MS,(await this.storage.getAlarm())||Infinity));
    return Response.json({ttl:TTL,iceServers:result.iceServers});
  }
  async alarm() {
    return this.state.blockConcurrencyWhile(async()=>{
      const now=this.clock(), records=await this.live(now);
      if (!records.length) return;
      let permitted=false;
      try{permitted=this.env.TURN_ENABLED==='yes' && !!this.env.TURN_KEY_ID && !!this.env.TURN_KEY_API_TOKEN && await this.meter(now);}catch{/* fail closed */}
      if ((permitted && !records.some(entry=>entry.revokeRequired)) || await this.revoke(records)) await this.storage.setAlarm(now+POLL_MS);
    });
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
        const issued=await quota.fetch('https://quota.invalid/issue',{method:'POST'});
        if (issued.status!==200) return response(issued.status===429?429:503);
        const result=await issued.json();
        return response(200,result);
      } catch { return response(503); }
    }
  };
}
export default createHandler();
