import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {allowedRequest,capabilities} from './network.js';
import {Problem,check} from './validation.js';
import {Rooms} from './rooms.js';
import {Runner} from './runner.js';
import {League} from './league.js';
import {createSiteIdentity} from './identity.js';

const PUBLIC = new URL('../../../games/tank-arena/',import.meta.url);
const TYPES = {html:'text/html',js:'text/javascript',css:'text/css',svg:'image/svg+xml'};
const MAX_BODY = 24 * 1024;
const safeHeaders = {
  'Content-Security-Policy': "default-src 'self'; connect-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
  'X-Content-Type-Options':'nosniff',
  'Referrer-Policy':'no-referrer',
  'Cache-Control':'no-store',
  'Cross-Origin-Resource-Policy':'same-origin'
};

async function serve(res,path) {
  const file = path === '/' ? 'index.html' : path.slice(1);
  check(/^(?:(?:ui|core)\/)?[\w-]+\.(?:html|js|css|svg)$/.test(file),'页面不存在。',404);
  let data;
  try { data = await readFile(new URL(file,PUBLIC)); }
  catch (err) {
    if (err.code !== 'ENOENT') throw err;
    throw new Problem(404,'文件不存在。');
  }
  res.writeHead(200,{'Content-Type':TYPES[file.split('.').pop()]+'; charset=utf-8'});
  res.end(data);
}
async function parse(req) {
  check(/^application\/json(?:;|$)/i.test(req.headers['content-type'] || ''),'请使用 JSON 请求。',415);
  check(!(Number(req.headers['content-length']) > MAX_BODY),'请求体过大。',413);
  let total = 0;
  const chunks = [];
  for await (const chunk of req) {
    total += chunk.length;
    check(total <= MAX_BODY,'请求体过大。',413);
    chunks.push(chunk);
  }
  let obj;
  try { obj = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new Problem(400,'JSON 格式错误。'); }
  check(obj && typeof obj === 'object' && !Array.isArray(obj),'需要 JSON 对象。');
  return obj;
}

function number(raw) {
  if (raw === null) return 0;
  check(/^\d{1,9}$/.test(raw),'编号格式错误。');
  return Number(raw);
}

class Rate {
  peers = new Map();
  allow(peer,kind,limit,period) {
    const key = peer+kind;
    const now = Date.now();
    let record = this.peers.get(key);
    if (!record || record.until < now) {
      if (this.peers.size > 4096) {
        for (const [id,v] of this.peers) if (v.until < now) this.peers.delete(id);
        check(this.peers.size <= 4096,'服务繁忙，请稍后再试。',503);
      }
      record = {count:0,until:now+period};
      this.peers.set(key,record);
    }
    check(++record.count <= limit,'操作过于频繁，请稍后再试。',429);
  }
}

export function createApp({mode='local',file=':memory:',network=null,identity=createSiteIdentity()}={}) {
  if (!['local','lan','cloud'].includes(mode) || (mode === 'lan') !== !!network) {
    throw new Error('服务模式和监听地址不匹配。');
  }
  const caps = capabilities(mode);
  const runner = new Runner();
  const league = caps.script ? new League(file,runner) : null;
  const rooms = new Rooms(caps,runner);
  const rate = new Rate();
  let timer;
  function ensureRoomClock() {
    if (timer) return;
    timer = setInterval(()=>{
      rooms.update();
      if (!rooms.rooms.size) {
        clearInterval(timer);
        timer = undefined;
      }
    },12);
    timer.unref();
  }

  async function requireIdentity(req) {
    if (mode!=='cloud') return null;
    const subject=await identity(req);
    check(subject,'请先登录站点账号，再参加脚本争霸。',401);
    return subject;
  }

  async function api(req,{pathname:path,searchParams}) {
    const peer = req.socket.remoteAddress;
    rate.allow(peer,'all',240,1000);
    if (req.method === 'GET' && path === '/api/config') return caps;
    if (req.method === 'GET' && path === '/api/session') return {signedIn:mode!=='cloud' || Boolean(await identity(req))};
    if (path.startsWith('/api/rooms')) {
      check(req.method === 'POST','房间需使用 POST。',405);
      const raw = await parse(req);
      if (path === '/api/rooms') {
        rate.allow(peer,'create',18,60_000);
        const subject=await requireIdentity(req);
        if (subject) rate.allow('account:'+subject+':','create',6,60_000);
        const created=rooms.create(raw);
        ensureRoomClock();
        return created;
      }
      const match = /^\/api\/rooms\/([A-Z2-9]{6})\/(join|sync)$/.exec(path);
      check(match,'请填写 6 位房间码。',400);
      if (match[2] === 'join') {
        rate.allow(peer,'join',36,60_000);
        const subject=await requireIdentity(req);
        if (subject) rate.allow('account:'+subject+':','join',12,60_000);
        return rooms.join(match[1],raw);
      }
      return rooms.sync(match[1],req.headers['x-player-token'],raw);
    }
    check(league,'局域网服务只开放真人房间，脚本排位请使用脚本服务。',403);
    if (req.method === 'GET') {
      if (path === '/api/leaderboard') return league.standings();
      if (path === '/api/matches') return league.history(number(searchParams.get('script')),number(searchParams.get('before')));
      const match = /^\/api\/replays\/(\d+)$/.exec(path);
      if (match) return league.replay(number(match[1]));
    }
    if (req.method === 'POST' && path === '/api/scripts') {
      rate.allow(peer,'entry',12,60_000);
      const subject=await requireIdentity(req);
      if (subject) rate.allow('account:'+subject+':','entry',8,60_000);
      check(!league.unavailable,'排位暂停，请检查服务存储。',503);
      return league.enroll(await parse(req));
    }
    throw new Problem(404,'没有这个接口。');
  }

  const server = createServer({requestTimeout:10_000,headersTimeout:8000,maxHeaderSize:8192},async(req,res) => {
    for (const [k,v] of Object.entries(safeHeaders)) res.setHeader(k,v);
    res.setHeader('X-Arena','tank-arena/1');
    function json(status,data) {
      res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});
      res.end(JSON.stringify(data));
    }
    try {
      check(allowedRequest(req,mode,network),'请使用服务启动时给出的直连地址。',403);
      check(req.url.startsWith('/') && !req.url.startsWith('//'),'路径无效。');
      const url = new URL(req.url,'http://localhost');
      if (url.pathname.startsWith('/api/')) return json(200,await api(req,url));
      check(req.method === 'GET' || req.method === 'HEAD','请使用 GET。',405);
      await serve(res,url.pathname);
    } catch (err) {
      if (res.headersSent || res.destroyed) return;
      if (err instanceof Problem) return json(err.status,{error:err.message});
      console.error('请求失败',err.code ?? err.name);
      json(500,{error:'服务内部错误，请稍后再试。'});
    }
  });
  return {
    server,caps,
    listen(port=0,host='127.0.0.1') {
      if ((mode === 'lan' && host !== network.address) || (mode === 'local' && host !== '127.0.0.1')) {
        throw new Error('该模式不能监听这个地址。');
      }
      return new Promise((resolve,reject)=>{
        server.once('error',reject);
        server.listen(port,host,()=>{
          server.off('error',reject);
          resolve('http://'+host+':'+server.address().port);
        });
      });
    },
    async close() {
      clearInterval(timer);
      await new Promise(resolve=>{
        server.close(resolve);
        server.closeAllConnections();
      });
      league?.close();
      await runner.close();
    }
  };
}
