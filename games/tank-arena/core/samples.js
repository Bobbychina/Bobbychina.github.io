// Starter programs are the same plain text accepted by the server.
export const SAMPLES = [
  {
    name:'折返先锋',
    source:`// 每秒决策 20 次。先躲弹，再找可以命中的角度。
if (risk && risk < 24) {
  return { drive: evade, turn: 0, fire: shot == 1 };
}
if (rush && centerDistance > 6) {
  return { drive: abs(route) < 0.9, turn: steer(route), fire: shot == 1 };
}
if (hasAim && me.cooldown < 5) {
  return { drive: 0, turn: steer(aim), fire: shot == 1 };
}
return { drive: abs(route) < 0.8, turn: steer(route), fire: shot == 1 };`
  },
  {
    name:'直线追兵',
    source:`// 始终沿最短路线追击。看到对手时转向开火。
let target = visible && !rush ? bearing : route;
let go = abs(target) < 0.8 && (rush || range > 120);
return { drive: go, turn: steer(target), fire: visible && abs(bearing) < 0.06 };`
  },
  {
    name:'变速巡游',
    source:`// 每次遇险，记住规避方向并保持一段时间。
if (risk && frame >= mem.until) {
  mem.until = frame + risk + 3;
  mem.escape = evade;
}
if (frame < mem.until) {
  return { drive: mem.escape, turn: 0, fire: shot == 1 };
}
let target = rush ? route : (visible ? bearing : route);
let pace = range > 180 || rush ? 1 : -0.6;
return { drive: abs(target) < 0.8 ? pace : 0, turn: steer(target), fire: shot == 1 };`
  },
  {
    name:'巡弋哨兵',
    source:`// 遍历场上炮弹，利用相对位置找出正接近自己的弹。
let dx = 0;
let dy = 0;
let approaching = 0;
for (let i = 0; i < bulletCount; i++) {
  dx = me.x - bulletX(i);
  dy = me.y - bulletY(i);
  if (dx * bulletVX(i) + dy * bulletVY(i) > 0) {
    approaching = approaching + 1;
  }
}
if (approaching && risk) {
  return { drive: evade, turn: 0, fire: shot == 1 };
}
let target = !rush && hasAim ? aim : route;
return { drive: abs(target) < 0.6, turn: steer(target), fire: shot == 1 };`
  }
];
export const BENCHMARK = {
  name:'基准车',
  source:`let turnDelta = visible && !rush ? bearing : route;
return {drive: abs(turnDelta) < 0.5, turn: steer(turnDelta), fire: visible && abs(bearing) < 0.1};`
};
