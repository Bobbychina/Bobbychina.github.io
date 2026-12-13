import {arenas, center, WIDTH, HEIGHT, generatedMap, roundMapSeed, GENERATED_MAP_OFFSET} from './maps.js';
import {RADIUS, BALL, STEPS, vectors, dist2, slide, cast, contact, snap} from './geometry.js';

export const LEGACY_RULES = 1, RULES = 2, HZ = 60, GOAL = 3, MAX_DRAWS = 3;
export const ROUND = 40 * HZ, RUSH = 8 * HZ, BREAK = 96;
export const SHOT_SPEED = 4.5, LIFE = 210, BOUNCES = 5, CAP = 4, RELOAD = 28;
export const KEYS = {up:1, down:2, left:4, right:8, fire:16};
export const MAX_TICKS = (GOAL * 2 - 1 + MAX_DRAWS - 1) * (ROUND + BREAK);
export const pack = (drive, turn, fire) =>
  (drive > 0 ? 1 : drive < 0 ? 2 : 0) | (turn < 0 ? 4 : turn > 0 ? 8 : 0) | (fire ? 16 : 0);
export const mapOf = s => s.map>=GENERATED_MAP_OFFSET
  ? generatedMap(s.map-GENERATED_MAP_OFFSET) : arenas[s.map];
export const left = s => Math.ceil((ROUND - s.time) / HZ);
export const lowerStart = s => s.round===1 || !!(s.seed >> (s.round+2) & 1);

function tank(id, x, y, dir) {
  return {id, x, y, dir, vx:0, vy:0, ammo:CAP, cooldown:0};
}

function spawn(s) {
  // The same list of maps and spawn choices can be recovered from the seed alone.
  const n = s.round - 1;
  const step = 1 + (Math.floor(s.seed / arenas.length) % (arenas.length - 1));
  s.map = s.rules===LEGACY_RULES ? (s.seed + n * step) % arenas.length :
    GENERATED_MAP_OFFSET + roundMapSeed(s.seed,s.round);
  const y = lowerStart(s) ? 360 : 200;
  const facing = y === 360 ? 120 : 8;
  s.players = [tank(0,120,y,facing),tank(1,WIDTH-120,HEIGHT-y,(facing+64)%STEPS)];
  s.shots = [];
  s.time = 0;
  s.rest = 0;
  s.last = null;
}

export function game(seed = 0, rules = RULES) {
  if (rules!==RULES && rules!==LEGACY_RULES) throw new Error('不支持的比赛规则。');
  const s = { rules, seed:seed >>> 0, tick:0, scores:[0,0], round:1, draws:0, done:false,
    winner:-1, serial:0, events:[], results:[] };
  spawn(s);
  return s;
}

function move(map, players, input) {
  const prev = players.map(p => ({x:p.x,y:p.y}));
  for (const p of players) {
    const k = input[p.id];
    const turn = Number(!!(k & KEYS.right)) - Number(!!(k & KEYS.left));
    p.dir = (p.dir + turn + STEPS) % STEPS;
    const speed = k & KEYS.up ? (k & KEYS.down ? 0 : 2) : k & KEYS.down ? -1.44 : 0;
    if (speed) slide(map, p, vectors[p.dir].x*speed, vectors[p.dir].y*speed);
    if (p.cooldown) p.cooldown--;
  }
  const [a,b] = players;
  if (dist2(a,b) < (2 * RADIUS) ** 2) {
    const d = Math.sqrt(dist2(a,b));
    const f = (2*RADIUS - d) / (2*d);
    const dx = (a.x-b.x)*f, dy = (a.y-b.y)*f;
    slide(map, a, dx, dy);
    slide(map, b, -dx, -dy);
    if (dist2(a,b) < (2*RADIUS - 0.01) ** 2) {
      players.forEach((p,i) => Object.assign(p,prev[i]));
    }
  }
  players.forEach((p,i) => {
    p.vx = p.x-prev[i].x;
    p.vy = p.y-prev[i].y;
  });
}

export function projectile(p, dir = p.dir) {
  const v = vectors[dir];
  return {x:p.x, y:p.y, dx:v.x, dy:v.y, owner:p.id, bounces:0, age:0};
}

// Shared by the game, the aim guide, and the two types of automated pilots.
// Advance a complete segment, including the unused distance after every reflection.
export function travel(map, shot, distance, targets, onBounce) {
  while (distance > 0) {
    const {t,axes} = cast(map, shot.x, shot.y, shot.dx, shot.dy, distance);
    let hit = -1, len = t;
    for (const p of targets) {
      if (shot.owner === p.id && !shot.bounces) continue;
      const d = contact(shot,p,len);
      if (d < len || (d === len && hit === -1)) {
        hit = p.id;
        len = d;
      }
    }
    shot.x += shot.dx * len;
    shot.y += shot.dy * len;
    if (hit !== -1) return hit;
    if (!axes) break;
    if (++shot.bounces > BOUNCES) return -2;
    if (axes & 1) shot.dx = -shot.dx;
    if (axes & 2) shot.dy = -shot.dy;
    onBounce?.(shot);
    distance -= len;
  }
  return -1;
}

export const RANGE = RADIUS + BALL + LIFE * SHOT_SPEED;
export function trace(s, id, dir, distance = RANGE) {
  const ball = projectile(s.players[id], dir);
  const hit = travel(mapOf(s), ball, distance, s.players);
  return {hit, bounces:ball.bounces};
}

function fire(s, map, inputs) {
  const dead = [false,false];
  for (const p of s.players) {
    if (!(inputs[p.id] & KEYS.fire) || p.cooldown || p.ammo === 0) continue;
    p.ammo--;
    p.cooldown = RELOAD;
    s.shots.push({...projectile(p),id:++s.serial});
    s.events.push({type:'fire',side:p.id,x:p.x,y:p.y});
  }
  const bounce = b => s.events.push({type:'bounce',side:b.owner,x:b.x,y:b.y});
  s.shots = s.shots.filter(b => {
    const d = SHOT_SPEED + (b.age === 0 ? RADIUS + BALL : 0);
    const result = travel(map,b,d,s.players,bounce);
    b.x = snap(b.x);
    b.y = snap(b.y);
    b.age++;
    if (result >= 0) {
      dead[result] = true;
      s.events.push({type:'hit',side:result,by:b.owner,x:b.x,y:b.y});
    }
    const alive = result === -1 && b.age < LIFE;
    if (!alive) s.players[b.owner].ammo++;
    return alive;
  });
  return dead;
}

function award(s, side, reason) {
  if (side === -1) s.draws++;
  else s.scores[side]++;
  s.last = {side,reason};
  s.results.push({side,reason,map:s.map,tick:s.tick});
  s.events.push({type:'round',side,reason});
  s.rest = BREAK;
  if (s.scores[side] === GOAL || s.draws === MAX_DRAWS) {
    s.done = true;
    s.winner = side;
  }
}

export function advance(s, a = 0, b = 0) {
  if (s.done) return s;
  s.events = [];
  s.tick++;
  if (s.rest) {
    if (--s.rest === 0) {
      s.round++;
      spawn(s);
    }
    return s;
  }
  const input = [a,b], map = mapOf(s);
  s.time++;
  move(map,s.players,input);
  const [deadA,deadB] = fire(s,map,input);
  if (deadA && deadB) award(s,-1,'both');
  else if (deadA || deadB) {
    const loser = deadA ? 0 : 1;
    const own = s.events.some(e => e.type === 'hit' && e.by === loser);
    award(s,1-loser,own ? 'self' : 'hit');
  } else if (s.time >= ROUND) {
    const delta = dist2(s.players[0],center) - dist2(s.players[1],center);
    award(s,delta === 0 ? -1 : delta < 0 ? 0 : 1,'center');
  }
  return s;
}
