import {WIDTH, HEIGHT} from './maps.js';

export const RADIUS = 18, BALL = 4, STEPS = 128;
export const TAU = Math.PI * 2, ROTATE = TAU / STEPS;
export const snap = n => Math.round(n * 1024) / 1024;
export const wrap = a => a - TAU * Math.floor((a + Math.PI) / TAU);
export const direction = a => ((Math.round(a / ROTATE) % STEPS) + STEPS) % STEPS;
export const vectors = Array.from({length: STEPS}, (_, i) => ({
  x: Math.round(Math.cos(i * ROTATE) * 1e8) / 1e8,
  y: Math.round(Math.sin(i * ROTATE) * 1e8) / 1e8
}));
export const dist2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const angleTo = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);

// Move a disc and slide it along walls. Project twice at inside corners.
export function slide(map, p, dx, dy) {
  let x = clamp(p.x + dx, RADIUS, WIDTH - RADIUS);
  let y = clamp(p.y + dy, RADIUS, HEIGHT - RADIUS);
  for (let n = 0; n < 2; n++) {
    let touched = false;
    for (const w of map.walls) {
      const ax = x - clamp(x, w.x, w.x + w.w);
      const ay = y - clamp(y, w.y, w.y + w.h);
      const d = ax * ax + ay * ay;
      if (d >= RADIUS ** 2) continue;
      if (d === 0) return;
      const f = RADIUS / Math.sqrt(d) - 1;
      x += ax * f;
      y += ay * f;
      touched = true;
    }
    if (!touched) break;
  }
  p.x = snap(x);
  p.y = snap(y);
}

const EPS = 1e-7;
// Sweep a point along a unit vector through expanded wall rectangles.
// A corner can flip both axes. No dependence on wall enumeration order.
export function cast(map, x, y, dx, dy, limit, pad = BALL) {
  let t = limit, axes = 0;
  const candidate = (time, mask) => {
    if (time < -EPS || time > limit) return;
    if (time < t - EPS) {
      t = Math.max(0, time);
      axes = mask;
    } else if (Math.abs(time - t) < EPS) axes |= mask;
  };
  if (dx) candidate(((dx > 0 ? WIDTH - pad : pad) - x) / dx, 1);
  if (dy) candidate(((dy > 0 ? HEIGHT - pad : pad) - y) / dy, 2);
  for (const w of map.walls) {
    const l = w.x - pad - x, r = w.x + w.w + pad - x;
    const u = w.y - pad - y, b = w.y + w.h + pad - y;
    if ((dx === 0 && (l >= 0 || r <= 0)) || (dy === 0 && (u >= 0 || b <= 0))) continue;
    const tx = dx ? (dx > 0 ? l : r) / dx : -Infinity;
    const ty = dy ? (dy > 0 ? u : b) / dy : -Infinity;
    const near = Math.max(tx, ty);
    if (near < -EPS || near > t + EPS) continue;
    const farX = dx ? (dx > 0 ? r : l) / dx : Infinity;
    const farY = dy ? (dy > 0 ? b : u) / dy : Infinity;
    if (near + EPS > Math.min(farX, farY)) continue;
    candidate(near, Math.abs(tx - ty) < EPS ? 3 : tx > ty ? 1 : 2);
  }
  return { t, axes };
}

export function clear(map, a, b, pad = BALL) {
  const len = Math.sqrt(dist2(a, b));
  if (!len) return true;
  return !cast(map, a.x, a.y, (b.x - a.x) / len, (b.y - a.y) / len, len, pad).axes;
}

export function contact(shot, target, max) {
  const x = target.x - shot.x, y = target.y - shot.y;
  const range2 = x * x + y * y - (RADIUS + BALL) ** 2;
  if (range2 <= 0) return 0;
  const proj = x * shot.dx + y * shot.dy;
  if (proj <= 0 || proj * proj < range2) return Infinity;
  const distance = proj - Math.sqrt(proj * proj - range2);
  return distance <= max ? distance : Infinity;
}
