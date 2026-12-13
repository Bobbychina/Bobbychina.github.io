import {WIDTH as W,HEIGHT as H,center} from '../core/maps.js';
import {ROTATE, dist2} from '../core/geometry.js';
import {mapOf,projectile,travel,ROUND,RUSH,lowerStart} from '../core/engine.js';

const ink = '#1c282a';
const sides = [
  {body:'#16c6c2',light:'#9ff5e5',shade:'#03747b',guide:'#007b83'},
  {body:'#ff783e',light:'#ffd3a0',shade:'#b14420',guide:'#c04d20'}
];
const tau = 2*Math.PI;

function box(c,x,y,w,h,color,r=0,stroke=null,lw=2) {
  c.fillStyle = color;
  if (!stroke && !r) { c.fillRect(x,y,w,h); return; }
  c.beginPath();
  c.roundRect(x,y,w,h,r);
  c.fill();
  if (stroke) { c.strokeStyle=stroke; c.lineWidth=lw; c.stroke(); }
}
function disc(c,x,y,r,fill,stroke=null,lw=2) {
  c.beginPath();
  c.arc(x,y,r,0,tau);
  if (fill) { c.fillStyle=fill; c.fill(); }
  if (stroke) { c.strokeStyle=stroke; c.lineWidth=lw; c.stroke(); }
}
function line(c,x1,y1,x2,y2,color,width=2) {
  c.beginPath();
  c.moveTo(x1,y1);
  c.lineTo(x2,y2);
  c.strokeStyle=color;
  c.lineWidth=width;
  c.stroke();
}

function paintCenter(c,active) {
  const x = center.x, y = center.y;
  const color = active ? '#b45c23' : '#b2b2a4';
  if (active) disc(c,x,y,30,'#ffbf704f');
  c.setLineDash([6,5]);
  disc(c,x,y,25,null,color,2);
  c.setLineDash([]);
  disc(c,x,y,16,null,color,1.5);
  disc(c,x,y,3.5,color);
  for (const i of [-1,1]) {
    line(c,x+i*12,y,x+i*29,y,color,2);
    line(c,x,y+i*12,x,y+i*29,color,2);
  }
}

function tread(c,x,y,angle,color) {
  c.save(); c.translate(x,y); c.rotate(angle);
  for (const n of [-1,1]) box(c,-1.5,n*14-4,3,8,color,0.8);
  c.restore();
}

function floor(c,map) {
  box(c,0,0,W,H,'#eeede3');
  for (let y=10; y<H; y+=20) for (let x=10; x<W; x+=20) {
    box(c,x-1,y-1,2,2,'#c9cbc0');
  }
  // Short paired registration marks at cell boundaries help judge a turn.
  for (let x=80;x<W;x+=80) for(let y=80;y<H;y+=80) {
    line(c,x-4,y,x+4,y,'#cdd0c3',1.4);
    line(c,x,y-4,x,y+4,'#cdd0c3',1.4);
  }
  paintCenter(c,false);
  const rects = map.walls;
  for (const w of rects) box(c,w.x-1,w.y+3,w.w+4,w.h+5,'#1b28272b',3);
  for (const w of rects) box(c,w.x-1,w.y-1,w.w+2,w.h+5,ink,2);
  for (const w of rects) box(c,w.x+1.5,w.y+1.5,w.w-3,w.h-2,'#526060',1);
  for (const w of rects) {
    const {x,y,w:width,h:height} = w;
    box(c,x+2,y+2,width-4,2,'#74817e');
    if (width < height) box(c,x+2,y+2,2,height-4,'#707e7b');
    const length = Math.max(width,height)-14;
    for (let n=0;n<=length;n+=80) {
      const xx = x+7+(width > height ? n : 0);
      const yy = y+7+(height > width ? n : 0);
      if (n===0 || n===length) {
        disc(c,xx,yy+0.8,2.4,'#899390');
        disc(c,xx,yy,2.2,'#283334');
      } else if (width>height) {
        line(c,xx,y+2,xx,y+12,'#344142',1.6);
        line(c,xx+2,y+2,xx+2,y+12,'#778380',1);
      } else {
        line(c,x+2,yy,x+12,yy,'#344142',1.6);
        line(c,x+2,yy+2,x+12,yy+2,'#778380',1);
      }
    }
  }
  c.strokeStyle=ink;
  c.lineWidth=14;
  c.strokeRect(0,0,W,H);
  c.strokeStyle='#566263';
  c.lineWidth=3;
  c.strokeRect(3.5,3.5,W-7,H-7);
  for (let i=0; i<4; i++) {
    c.save();
    c.translate(i%2 ? W : 0, i>=2 ? H : 0);
    c.scale(i%2 ? -1 : 1, i>=2 ? -1 : 1);
    for(let j=0;j<4;j++) {
      line(c,13+j*10,14,18+j*10,7,'#a9aba0',4);
      line(c,14,13+j*10,7,18+j*10,'#a9aba0',4);
    }
    c.restore();
  }
}

function tank(c,p,flash,marker) {
  const paint = sides[p.id];
  c.save();
  c.translate(p.x+1.5,p.y+3.5);
  c.rotate(p.dir*ROTATE);
  box(c,-20,-20,41,42,'#27343136',5);
  c.restore();
  c.save();
  c.translate(p.x,p.y);
  c.rotate(p.dir*ROTATE);
  for (const i of [-1,1]) {
    box(c,-20,i*15-5,39,10,'#364243',3,ink,2.5);
    for (let n=-15;n<=15;n+=6) {
      line(c,n,i*15-3,n,i*15+3,'#8f9890',2);
    }
  }
  box(c,-18,-13,35,26,paint.body,4,ink,2.5);
  box(c,-16,-11,30,3,paint.light,1);
  box(c,-16,8,30,3.5,paint.shade,1);
  for (const y of [-5,-1,3]) box(c,-15,y,4,2,paint.shade);
  for (const n of [-1,1]) box(c,13,n*8-1,2,3,'#fff5d1');
  c.translate(-flash*3,0);
  box(c,4,-4,26,8,paint.body,1,ink,2.4);
  box(c,25,-5.5,7.5,11,'#394749',1.5,ink,2.2);
  box(c,12,-2,12,2,paint.light);
  disc(c,0,1,11.5,paint.shade,ink,2.2);
  disc(c,0,-0.8,10,paint.body,ink,2);
  c.beginPath(); c.arc(0,-.8,7.6,Math.PI*1.03,Math.PI*1.66);
  c.strokeStyle=paint.light; c.lineWidth=2.3; c.stroke();
  disc(c,-1,-1,4,paint.shade,ink,1.5);
  if (flash > 0) disc(c,34,0,flash*7,'#ffe9a7');
  c.restore();
  if (marker && p.y > 35) {
    c.beginPath();
    c.moveTo(p.x-6,p.y-36); c.lineTo(p.x+6,p.y-36); c.lineTo(p.x,p.y-29); c.closePath();
    c.fillStyle=paint.body; c.fill(); c.strokeStyle=ink; c.lineWidth=1.6; c.stroke();
  }
}

function guide(c,s,p,preview) {
  const ball = projectile(p);
  const bounces = [];
  travel(mapOf(s),ball,preview ? 206 : 108,s.players,b=>bounces.push({x:b.x,y:b.y}));
  const color = sides[p.id].guide;
  c.save();
  c.globalAlpha = preview ? 0.75 : 0.55;
  c.beginPath();
  c.moveTo(p.x,p.y);
  for (const q of bounces) c.lineTo(q.x,q.y);
  c.lineTo(ball.x,ball.y);
  c.setLineDash([6,7]); c.lineWidth=2.5; c.strokeStyle=color; c.stroke();
  c.setLineDash([]);
  for (const q of bounces) disc(c,q.x,q.y,4,color);
  if (preview) disc(c,ball.x,ball.y,4.5,null,color,2);
  c.restore();
}

export function renderer(canvas) {
  const c = canvas.getContext('2d',{alpha:false});
  const base = document.createElement('canvas');
  base.width=canvas.width;
  base.height=canvas.height;
  const b = base.getContext('2d');
  b.scale(2,2);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let background = -1, round = -1, lastTick = -1;
  let tracks = [[],[]], flashes = [-1,-1], bursts = [];
  function reset() {
    tracks=[[],[]]; flashes=[-1,-1]; bursts=[];
    round=-1; lastTick=-1;
  }
  function effect(e) {
    if (reduced.matches) return;
    if (e.type === 'fire') flashes[e.side] = performance.now();
    if (e.type === 'bounce' || e.type === 'hit') {
      bursts.push({...e,when:performance.now()});
    }
  }
  function draw(s,preview=false,guides=[0]) {
    if (s.map !== background) {
      floor(b,mapOf(s));
      background=s.map;
    }
    if (s.round !== round || s.tick < lastTick) {
      tracks=[[],[]];
      round=s.round;
    }
    lastTick=s.tick;
    const now=performance.now();
    c.drawImage(base,0,0);
    c.save();
    c.scale(2,2);
    if (preview || s.time<150) {
      c.globalAlpha=1-s.time/150;
      const lower=lowerStart(s);
      for (let i=0;i<2;i++) {
        c.save();
        if (i) { c.translate(W,H); c.rotate(Math.PI); }
        if (!lower) { c.translate(0,H); c.scale(1,-1); }
        for (let j=0;j<15;j++) {
          const t=j/15;
          tread(c,16+90*t,378-12*t*t,-0.35*t,'#22261720');
        }
        c.restore();
      }
      c.globalAlpha=1;
    }
    if(s.time >= ROUND-RUSH) paintCenter(c,true);
    for (const p of s.players) {
      const trail = tracks[p.id];
      if (!reduced.matches && (!trail.length || dist2(trail.at(-1),p) > 49)) {
        trail.push({x:p.x,y:p.y,a:p.dir*ROTATE,t:s.tick});
      }
      while (trail.length && (trail.length>24 || trail[0].t < s.tick-150)) trail.shift();
      for (const q of trail) {
        c.globalAlpha = Math.max(0,1-(s.tick-q.t)/150);
        tread(c,q.x,q.y,q.a,'#1b242522');
      }
      c.globalAlpha = 1;
      if (!s.rest && (preview || guides.includes(p.id))) guide(c,s,p,preview);
    }
    for (const p of s.players) {
      const destroyed = s.last && s.last.reason !== 'center' && s.last.side !== p.id;
      if (destroyed) {
        disc(c,p.x,p.y,19,'#29312c29');
        for (let i=0;i<6;i++) disc(c,p.x+Math.sin(i*4)*13,p.y+Math.cos(i*4)*13,3,ink);
      } else {
        tank(c,p,flashes[p.id]<0?0:Math.max(0,1-(now-flashes[p.id])/100),preview || guides.includes(p.id));
      }
    }
    for (const shot of s.shots) {
      const color = sides[shot.owner].body;
      if (!reduced.matches) line(c,shot.x-shot.dx*14,shot.y-shot.dy*14,shot.x,shot.y,color,4);
      disc(c,shot.x,shot.y,5,color,ink,2);
      disc(c,shot.x-1,shot.y-1,1.8,'#fffcdd');
    }
    bursts = bursts.filter(e=>now-e.when<350);
    for (const e of bursts) {
      const big = e.type==='hit';
      const t = (now-e.when)/(big ? 350 : 180);
      if (t > 1) continue;
      c.globalAlpha = 1-t;
      if (big) disc(c,e.x,e.y,8+t*42,null,sides[e.side].body,6-4*t);
      for (let k=0;k<(big?15:5);k++) {
        const d = (big ? 25+(k%4)*10 : 16) * t;
        const n = (1-t)*(big ? 8 : 4);
        box(c,e.x+Math.cos(k*2.4)*d,e.y+Math.sin(k*2.4)*d,n,n,k%2?ink:sides[e.side].body);
      }
    }
    c.restore();
  }
  return {draw,effect,reset};
}
