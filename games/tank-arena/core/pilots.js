import {cellAt,center,WIDTH,HEIGHT} from './maps.js';
import {angleTo,clear,dist2,direction,ROTATE,RADIUS,wrap,slide,vectors,STEPS} from './geometry.js';
import {ROUND,RUSH,SHOT_SPEED,LIFE,pack,mapOf,trace,travel} from './engine.js';

const theta = p => p.dir * ROTATE;
const hitRadius2 = 23 ** 2;
export const steer = delta => Math.abs(delta) < ROTATE / 2 ? 0 : Math.sign(delta);

const rotated = p => ({x:WIDTH-p.x, y:HEIGHT-p.y});
function waypoint(map, p, goal) {
  // In a tie, both spawns must choose the same route in their own frame.
  if (p.id === 1) return rotated(waypoint(map, rotated(p), rotated(goal)));
  if (clear(map,p,goal,RADIUS + 0.25)) return goal;
  const from = cellAt(p), target = cellAt(goal);
  let current = from;
  for (let k = 0; k < 6 && current !== target; k++) {
    const cell = map.cells[current];
    const next = cell.links.find(j => map.dist[j][target] < map.dist[current][target]);
    if (next === undefined || !clear(map,p,map.cells[next],RADIUS + 0.25)) break;
    current = next;
  }
  return map.cells[current];
}

// Check moving and stationary escape paths against the next half-second of shots.
export function avoid(s, id) {
  const p = s.players[id], map = mapOf(s);
  const near = s.shots.filter(b => dist2(p,b) < 207 ** 2);
  if (!near.length) return {risk:0, evade:0};
  const paths = near.map(b => ({...b}));
  const front = {x:p.x,y:p.y}, back = {...front};
  const v = vectors[p.dir];
  let risk = 0, f = Infinity, r = Infinity;
  for (let frame = 1; frame <= 32; frame++) {
    slide(map, front, 2*v.x, 2*v.y);
    slide(map, back, -1.44*v.x, -1.44*v.y);
    for (const b of paths) {
      if (b.age >= LIFE) continue;
      b.age++;
      if (travel(map,b,SHOT_SPEED,[]) === -2) { b.age = LIFE; continue; }
      if (b.owner === id && !b.bounces) continue;
      if (!risk && dist2(p,b) < hitRadius2) risk = frame;
      f = Math.min(f,dist2(front,b));
      r = Math.min(r,dist2(back,b));
    }
  }
  return {risk,evade:risk ? (f >= r ? 1 : -1) : 0};
}

// Resolve ties in each pilot's own coordinate system.
function findShot(s,id,maxTurns) {
  const p = s.players[id];
  for (let n = 0; n <= maxTurns; n++) {
    for (let side = 1; side >= -1; side -= 2) {
      if (!n && side < 0) break;
      const dir = (p.dir + side * n + STEPS) % STEPS;
      const shot = trace(s,id,dir);
      if (shot.hit === 1-id && shot.bounces <= 2) return dir;
    }
  }
  return -1;
}

export function sensors(s,id) {
  const p = s.players[id], enemy = s.players[1-id];
  const map = mapOf(s), angle = theta(p);
  const rush = ROUND - s.time <= RUSH;
  const goal = rush ? center : enemy;
  const waypointTarget = waypoint(map,p,goal);
  const cache = Object.create(null);
  return {
    me:p,enemy,map,angle,rush,
    range:Math.sqrt(dist2(p,enemy)),
    bearing:wrap(angleTo(p,enemy)-angle),
    route:wrap(angleTo(p,waypointTarget)-angle),
    visible:clear(map,p,enemy),
    centerDistance:Math.sqrt(dist2(p,center)),
    get threat() { return cache.threat ??= avoid(s,id); },
    get hit() { return cache.hit ??= trace(s,id,p.dir).hit; },
    get shotDir() { return cache.dir ??= findShot(s,id,32); }
  };
}

export const LEVELS = ['入门','标准','高手'];
export function bot(level = 1) {
  const interval = [9,4,2][level];
  let prevRound, action = 0, next = 0, lastRisk = 0, escape = 0;
  let shotDir = -1, scanAt = 0, avoidUntil = 0;
  return (s,id) => {
    if (prevRound !== s.round) {
      prevRound = s.round;
      next = scanAt = avoidUntil = lastRisk = 0;
      shotDir = -1;
    }
    if (s.time < next) return action;
    const v = sensors(s,id), p = v.me;
    const ready = p.cooldown < interval && p.ammo;
    const now = s.time;
    const rush = v.rush && v.centerDistance > 5;
    next = now + interval;
    let turn = v.route;
    let drive = Math.abs(v.route) < 0.85 ? 1 : 0;
    let fire = false;
    if (v.rush && !rush) drive = 0;
    if (v.visible && !rush) {
      const lead = level === 0 ? 0 : Math.min(45,v.range / SHOT_SPEED) * (level === 2 ? 0.85 : 0.48);
      const ahead = {x:v.enemy.x + lead*v.enemy.vx, y:v.enemy.y + lead*v.enemy.vy};
      turn = wrap(angleTo(p,ahead) - v.angle);
      if (level === 0) turn += Math.sin(now / 23) * 0.17;
      drive = v.range < 155 || v.rush || Math.abs(turn) > 0.8 ? 0 : 1;
      fire = Math.abs(turn) < (level === 0 ? 0.22 : 0.07) && now > [54,25,12][level];
    } else if (level && !rush && now >= scanAt) {
      shotDir = findShot(s,id,level === 1 ? 13 : 36);
      scanAt = now + (level === 1 ? 24 : 14);
    }
    if (level && !v.visible && !rush && shotDir !== -1 && !p.cooldown) {
      turn = wrap(shotDir*ROTATE-v.angle);
      drive = 0;
      fire = Math.abs(turn) < ROTATE / 2 && v.hit === 1-id;
      if (fire || !steer(turn)) shotDir = -1;
    }
    if (level && ready && v.hit === 1-id && now > 20) fire = true;
    if (level && now >= avoidUntil && v.threat.risk && v.threat.risk < (level === 2 ? 29 : 19)) {
      lastRisk = now + v.threat.risk + 3;
      escape = v.threat.evade;
      avoidUntil = now + interval * 2;
    }
    if (level && now < lastRisk) {
      drive = escape;
      turn = 0;
    }
    // Turn the final one or two steps without waiting a full reaction period.
    const steps = Math.round(Math.abs(turn) / ROTATE);
    if (steps) next = now + Math.min(interval,steps);
    const sign = steer(turn);
    if (fire && ready) {
      const aim = direction(v.angle + sign*ROTATE);
      if (trace(s,id,aim).hit === id) fire = false;
    }
    action = pack(drive,sign,fire && !!ready);
    return action;
  };
}
