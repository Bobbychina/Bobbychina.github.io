import {randomBytes, randomInt} from 'node:crypto';
import {game,advance,HZ} from '../../../games/tank-arena/core/engine.js';
import {recording,record,finalize} from '../../../games/tank-arena/core/replay.js';
import {entry,check} from './validation.js';

const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const code = () => Array.from({length:6},()=>ALPHABET[randomInt(ALPHABET.length)]).join('');
const timeout = 12_000;
function participant(kind,raw,now) {
  const script = kind === 'script' ? entry(raw) : null;
  if (!script) check(!('source' in raw),'真人房不接收脚本。');
  return {script,token:randomBytes(24).toString('hex'),seen:now,keys:0,seq:-1};
}
export class Rooms {
  rooms = new Map();
  constructor(caps,runner) {
    this.caps = caps;
    this.runner = runner;
  }
  validate(kind) {
    check((kind === 'human' || kind === 'script') && this.caps[kind],
      '这里未开放此类房间。真人对战请使用局域网服务，脚本约战请使用脚本服务。',403);
  }
  create(raw,now=Date.now()) {
    const {kind} = raw;
    this.validate(kind);
    check(this.rooms.size < 96,'房间已满，稍后再试。',503);
    let id;
    do { id = code(); } while (this.rooms.has(id));
    const first = participant(kind,raw,now);
    this.rooms.set(id,{id,kind,phase:'waiting',players:[first],expires:now+600_000});
    return {code:id,kind,token:first.token,side:0};
  }
  find(id,now) {
    const room = this.rooms.get(id);
    check(room && room.expires > now,'房间不存在或已过期，请核对房间码。',404);
    return room;
  }
  join(id,raw,now=Date.now()) {
    this.validate(raw.kind);
    const room = this.find(id,now);
    check(room.kind === raw.kind,'房间类型不匹配。',409);
    check(room.phase === 'waiting','房间已满或已结束。',409);
    const second = participant(room.kind,raw,now);
    room.players.push(second);
    const seed = randomInt(1<<28);
    room.expires = now + 900_000;
    if (room.kind === 'script') {
      room.phase = 'running';
      const entries = room.players.map(p=>p.script);
      if (entries[0].name === entries[1].name) {
        entries[1] = {...entries[1],name:entries[1].name+' (2)'};
      }
      room.players.forEach(p=>{p.script = null;});
      this.runner.submit(entries,seed).then(([log])=>{
        room.log = log;
        room.phase = 'done';
      },()=>{room.phase = 'failed';});
    } else {
      room.players[0].seen = now;
      room.start = now + 2200;
      room.phase = 'playing';
      room.state = game(seed);
      room.log = recording(room.state,['玩家一','玩家二']);
      room.events = [];
    }
    return {code:id,kind:room.kind,token:second.token,side:1};
  }
  sync(id,token,raw,now=Date.now()) {
    const room = this.find(id,now);
    const player = room.players.find(p=>p.token === token);
    check(player,'无效的房间凭证，请重新加入。',403);
    if (room.kind === 'script') check(!('keys' in raw || 'source' in raw),'脚本房不接受临场指令。',403);
    if (raw.leave === true) {
      player.left = true;
      if (room.players.every(p=>p.left)) this.rooms.delete(id);
      else if (room.kind === 'human' && room.phase === 'playing') {
        room.phase = 'left';
        room.expires = now + 30_000;
      }
      return {phase:'left'};
    }
    player.seen = now;
    if (room.kind === 'human' && 'keys' in raw) {
      check(Number.isInteger(raw.keys) && raw.keys >= 0 && raw.keys <= 31 &&
        Number.isSafeInteger(raw.seq) && raw.seq >= 0,'输入格式不正确。');
      if (raw.seq > player.seq) {
        player.keys = raw.keys;
        player.seq = raw.seq;
        player.inputAt = now;
      }
    }
    const out = {phase:room.phase};
    if (room.state) {
      out.state = room.state;
      out.countdown = Math.max(0,room.start-now);
      out.events = room.events.filter(e=>e.tick > (raw.since ?? -1));
    }
    if (room.phase === 'done') out.log = room.log;
    return out;
  }
  update(now=Date.now()) {
    for (const room of this.rooms.values()) {
      if (room.expires <= now) {
        this.rooms.delete(room.id);
        continue;
      }
      if (room.phase === 'waiting' && room.kind === 'human' && now-room.players[0].seen > timeout) {
        this.rooms.delete(room.id);
        continue;
      }
      if (room.phase !== 'playing' || room.kind !== 'human') continue;
      if (room.players.some(p=>now-p.seen > timeout)) {
        room.phase = 'left';
        room.expires = now + 30_000;
        continue;
      }
      const target = Math.floor((now-room.start)*HZ/1000);
      const s = room.state;
      const inputs = room.players.map(p=>now-p.inputAt < 250 ? p.keys : 0);
      for (let k=0; k<8 && s.tick < target && !s.done; k++) {
        record(room.log,...inputs);
        advance(s,...inputs);
        for (const e of s.events) room.events.push({...e,tick:s.tick});
      }
      if (room.events.length > 40) room.events.splice(0,room.events.length-40);
      if (s.done) {
        finalize(room.log,s);
        room.phase = 'done';
        room.expires = now + 180_000;
      }
    }
  }
}
