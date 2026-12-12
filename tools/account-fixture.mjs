// The real account library, isolated browser storage and synthetic providers.
import { webcrypto } from 'node:crypto';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../games/account.js', import.meta.url), 'utf8');
const game = 'zombie-survival', slot = 'main';
const past = '2022-04-01T00:00:00Z', future = '2099-01-01T00:00:00Z';
const reply = (data, status = 200) => new Response(JSON.stringify(data), { status });
const remote = (updatedAt = past) => reply({game, slots:[{slot, updatedAt}]});

function fixture(provider = 'server') {
  const requests = [], siteWrites = [], data = new Map();
  const state = { owner: 'profile', respond: () => remote() };
  const store = {
    getItem: k => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)), removeItem: k => data.delete(k),
  };
  const put = (k, o) => store.setItem(k, JSON.stringify(o));
  const users = {};
  for (const uid of ['a','b']) {
    users[uid] = { uid, name: uid, site: 'profile', providers: {}, games: {} };
    if (provider === 'microsoft') users[uid].providers.microsoft = {oid:uid, access:'mock', exp:Date.now()+600000};
    if (provider === 'github') users[uid].providers.github = {login:uid, gistId:'fixture'};
  }
  put('dsh.accounts.v1', {users});
  put('dsh.ghtok.keep.v1', {uid:'a', token:'mock'});
  put('dsh.eckey.v1', {salt:'fixture', name:'a', k:Buffer.alloc(32,3).toString('base64url')});
  function login(uid) { put('dsh.session.v1',{uid, token:provider==='server' ? 'fixture-'+uid : ''}); }
  login('a');
  const ctx=vm.createContext({
    crypto:webcrypto, setTimeout, clearTimeout, console, TextEncoder, TextDecoder, btoa, atob,
    localStorage:store, sessionStorage:store, location:new URL('https://fixture.invalid/'),
    DSH_AUTH_CONFIG:{api:'https://fixture.invalid'},
    SiteAuth:{status:()=>({signedIn:true,user:{sub:state.owner},clientId:'mock'})},
    SiteSaves:{
      available:async()=>true, put:async(...args)=>{siteWrites.push(args);return {ok:true};},
      get:async()=>({data:{level:1},updatedAt:past}),
    },
    fetch:async(url, opt={})=>{
      const {pathname} = new URL(url), method = opt.method || 'GET';
      if(pathname==='/api/health')return state.health ? state.health() : reply({ok:true});
      const req = {pathname,method,body:opt.body && JSON.parse(opt.body)};
      requests.push(req);
      return state.respond(req);
    },
  });
  ctx.window=ctx;
  vm.runInContext(source,ctx);
  const a=ctx.DSHAccount;
  function seed(level=8) {
    put('dsh.saves.v1.a.'+game,{main:{updatedAt:'2025-01-01T00:00:00Z'}});
    put('dsh.save.v1.a.'+game+'.main',{data:{level},updatedAt:'2025-01-01T00:00:00Z'});
  }
  return {a,ctx,state,requests,siteWrites,seed,login,store,users,put};
}

export { fixture, game, slot, past, future, reply, remote };
