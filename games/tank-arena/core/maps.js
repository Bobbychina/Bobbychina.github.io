// Axis-aligned segments use cell corners. Each half is rotated into the other half.
export const COLS = 11, ROWS = 7, CELL = 80, THICK = 14;
export const WIDTH = COLS * CELL, HEIGHT = ROWS * CELL;
export const MAPS = [
  {
    name: '折线工厂',
    half: [
      [2, 0, 2, 2], [2, 2, 4, 2], [4, 1, 4, 2],
      [0, 3, 2, 3], [3, 3, 3, 5], [3, 5, 4, 5],
      [1, 6, 2, 6], [5, 3, 5, 4], [4, 4, 5, 4],
      [5, 1, 6, 1]
    ]
  },
  {
    name: '双环车站',
    half: [
      [1, 1, 3, 1], [1, 1, 1, 2], [3, 1, 3, 3], [2, 3, 3, 3],
      [1, 4, 1, 5], [1, 5, 3, 5], [2, 6, 2, 7],
      [4, 0, 4, 1], [4, 3, 4, 5], [4, 5, 6, 5], [5, 3, 6, 3]
    ]
  },
  {
    name: '错位街区',
    half: [
      [0, 2, 1, 2], [3, 1, 3, 3], [2, 3, 4, 3],
      [3, 1, 5, 1], [4, 1, 4, 2], [1, 4, 2, 4], [2, 5, 2, 6],
      [2, 6, 4, 6], [3, 4, 3, 5], [5, 2, 5, 4]
    ]
  },
  {
    name: '镜面仓库',
    half: [
      [0, 2, 2, 2], [2, 2, 2, 1], [1, 3, 1, 4],
      [2, 4, 4, 4], [4, 2, 4, 4], [3, 1, 5, 1],
      [1, 6, 3, 6], [3, 5, 3, 6], [5, 5, 5, 7], [5, 3, 6, 3]
    ]
  },
  {
    name: '短路电站',
    half: [
      [1, 0, 1, 1], [1, 1, 3, 1], [3, 2, 3, 4], [1, 3, 3, 3],
      [2, 5, 2, 6], [1, 5, 2, 5], [4, 0, 4, 2],
      [4, 2, 5, 2], [5, 2, 5, 3], [3, 6, 5, 6], [5, 4, 5, 5]
    ]
  }
];

const edge = (a, b) => Math.min(a, b) * 100 + Math.max(a, b);

function makeMap({name, half}, id) {
  const walls = [];
  const blocked = new Set();
  function add(x1, y1, x2, y2) {
    const x = Math.min(x1, x2), y = Math.min(y1, y2);
    const w = Math.abs(x1 - x2), h = Math.abs(y1 - y2);
    walls.push({
      x: x * CELL - THICK / 2, y: y * CELL - THICK / 2,
      w: w * CELL + THICK, h: h * CELL + THICK
    });
    for (let k = 0; k < w + h; k++) {
      const b = (y + (h ? k : 0)) * COLS + x + (w ? k : 0);
      blocked.add(edge(b, b - (w ? COLS : 1)));
    }
  }
  for (const [x, y, u, v] of half) {
    add(x, y, u, v);
    add(COLS - x, ROWS - y, COLS - u, ROWS - v);
  }
  const cells = Array.from({length: COLS * ROWS}, (_, i) => {
    const x = i % COLS, y = Math.floor(i / COLS);
    const neighbours = [];
    if (x) neighbours.push(i - 1);
    if (x + 1 < COLS) neighbours.push(i + 1);
    if (y) neighbours.push(i - COLS);
    if (y + 1 < ROWS) neighbours.push(i + COLS);
    return { x: (x + 0.5) * CELL, y: (y + 0.5) * CELL,
      links: neighbours.filter(j => !blocked.has(edge(i, j))) };
  });
  // A tiny all-pairs table gives bots cheap, deterministic shortest paths.
  const dist = cells.map((_, start) => {
    const d = Array(cells.length).fill(Infinity);
    const queue = [start];
    d[start] = 0;
    for (const i of queue) {
      for (const j of cells[i].links) {
        if (d[j] === Infinity) {
          d[j] = d[i] + 1;
          queue.push(j);
        }
      }
    }
    if (queue.length !== cells.length) throw new Error('封闭的迷宫区域 ' + name);
    return d;
  });
  return { id, name, cells, dist, walls };
}

export const arenas = MAPS.map(makeMap);
export const cellAt = p => Math.floor(p.y / CELL) * COLS + Math.floor(p.x / CELL);
export const center = {x: WIDTH / 2, y: HEIGHT / 2};

// Keep this generator stable: version 2 replay files store the seed, not walls.
export const GENERATED_MAP_OFFSET = 0x100000000;
export const MAX_MAP_WALLS = 22;
export function roundMapSeed(seed, round) {
  let value=(seed ^ Math.imul(round,0x9e3779b9))>>>0;
  value=Math.imul(value^(value>>>16),0x21f0aaad);
  value=Math.imul(value^(value>>>15),0x735a2d97);
  return (value^(value>>>15))>>>0;
}

const rotate=([x,y,u,v])=>[COLS-u,ROWS-v,COLS-x,ROWS-y];
const unitEdges=([x,y,u,v])=>{
  const horizontal=y===v, count=horizontal?u-x:v-y;
  return Array.from({length:count},(_,k)=>{
    const b=(y+(horizontal?0:k))*COLS+x+(horizontal?k:0);
    return edge(b,b-(horizontal?COLS:1));
  });
};
const gridLinks=Array.from({length:COLS*ROWS},(_,i)=>{
  const x=i%COLS, y=Math.floor(i/COLS);
  return [x>0&&i-1,x<COLS-1&&i+1,y>0&&i-COLS,y<ROWS-1&&i+COLS].filter(j=>j!==false);
});
const reservedCells=new Set([
  2*COLS+1,4*COLS+1,2*COLS+COLS-2,4*COLS+COLS-2,
  Math.floor(ROWS/2)*COLS+Math.floor(COLS/2)
]);
const roomForWall=k=>!reservedCells.has(Math.floor(k/100))&&!reservedCells.has(k%100);

const wallPairs=[];
function candidate(segment) {
  const opposite=rotate(segment);
  // Consider each mirrored pair once, and never double-place its own center.
  if (segment.join(',')>=opposite.join(',')) return;
  const cells=[...unitEdges(segment),...unitEdges(opposite)];
  if (!cells.every(roomForWall) || new Set(cells).size!==cells.length) return;
  wallPairs.push({segment,cells});
}
for (let span=1;span<=2;span++) {
  for (let y=1;y<ROWS;y++) for(let x=0;x+span<=COLS;x++) candidate([x,y,x+span,y]);
  for (let x=1;x<COLS;x++) for(let y=0;y+span<=ROWS;y++) candidate([x,y,x,y+span]);
}
function connected(blocked) {
  const queue=[0], seen=new Uint8Array(gridLinks.length);
  seen[0]=1;
  for (const i of queue) {
    for(const j of gridLinks[i]) {
      if (!seen[j]&&!blocked.has(edge(i,j))) { seen[j]=1; queue.push(j); }
    }
  }
  return queue.length===gridLinks.length;
}
function generate(seed) {
  let draw=0;
  const next=limit=>roundMapSeed(seed,++draw)%limit;
  const bag=wallPairs.slice();
  const target=9+next(3), half=[], blocked=new Set();
  for (let i=bag.length-1;i>=0&&half.length<target;i--) {
    const j=next(i+1), {segment,cells}=bag[j];
    bag[j]=bag[i];
    if (cells.some(k=>blocked.has(k))) continue;
    for(const k of cells) blocked.add(k);
    if (connected(blocked)) half.push(segment);
    else for(const k of cells) blocked.delete(k);
  }
  const name='随机迷宫 · '+seed.toString(36).toUpperCase();
  return makeMap({name,half},GENERATED_MAP_OFFSET+seed);
}
const mapCache=new Map();
export function generatedMap(seed) {
  const cached=mapCache.get(seed);
  if (cached) { mapCache.delete(seed); mapCache.set(seed,cached); return cached; }
  const map=generate(seed);
  mapCache.set(seed,map);
  if(mapCache.size>32) mapCache.delete(mapCache.keys().next().value);
  return map;
}
