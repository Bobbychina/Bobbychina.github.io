// Tiny numeric language. Source is parsed to a closed set of operations, never
// passed to the JS engine. Loops have a fixed, statically checked upper bound.
import {sensors} from './pilots.js';
import {WIDTH, HEIGHT, arenas} from './maps.js';
import {cast,clamp,direction,ROTATE,wrap,TAU} from './geometry.js';
import {pack,ROUND,HZ,trace,SHOT_SPEED,CAP} from './engine.js';

export const SCRIPT_LIMIT = 6144, PERIOD = 3;
const TOKEN_LIMIT = 768, MAX_DEPTH = 28, MAX_EXPRESSIONS = 380;
const ITERATION_LIMITS = new Map([
  ['bulletCount',2*CAP], ['wallCount',Math.max(...arenas.map(map=>map.walls.length))]
]);
const RESERVED = new Set(['return','if','else','for','let','const','function','mem','me','enemy']);
const numeric = v => Number.isFinite(+v) ? clamp(+v,-1e9,1e9) : 0;
const unit = v => clamp(v,-1,1);
const fixed = v => () => v;
const math = new Map(Object.entries({
  abs:[1,Math.abs], min:[2,Math.min], max:[2,Math.max], sqrt:[1,Math.sqrt],
  sin:[1,Math.sin], cos:[1,Math.cos], atan2:[2,Math.atan2], round:[1,Math.round],
  floor:[1,Math.floor], sign:[1,Math.sign], wrap:[1,wrap], clamp:[3,clamp],
  steer:[1,d => unit(Math.round(wrap(d)/ROTATE)/PERIOD)]
}));

function makeReader() {
  const fields = new Map(Object.entries({
    true:fixed(1), false:fixed(0), PI:fixed(Math.PI), TAU:fixed(TAU),
    width:fixed(WIDTH), height:fixed(HEIGHT),
    frame:c=>c.s.time, round:c=>c.s.round, time:c=>(ROUND-c.s.time)/HZ,
    score:c=>c.s.scores[c.id], rivalScore:c=>c.s.scores[1-c.id],
    visible:c=>c.v.visible, bearing:c=>c.v.bearing, range:c=>c.v.range,
    route:c=>c.v.route, centerDistance:c=>c.v.centerDistance,
    rush:c=>c.v.rush, risk:c=>c.v.threat.risk, evade:c=>c.v.threat.evade,
    shot:c=>hitCode(c.v.hit,c.id), hasAim:c=>c.v.shotDir !== -1,
    aim:c=>c.v.shotDir === -1 ? c.v.bearing : wrap(c.v.shotDir*ROTATE-c.v.angle),
    wallCount:c=>c.v.map.walls.length, bulletCount:c=>c.s.shots.length
  }));
  for (const who of ['me','enemy']) {
    for (const field of ['x','y','vx','vy','ammo','cooldown','id']) {
      fields.set(who+'.'+field,c=>c.v[who][field]);
    }
    fields.set(who+'.angle',c=>c.v[who].dir*ROTATE);
  }
  return fields;
}
const fields = makeReader();
function hitCode(hit,id) { return hit === id ? -1 : hit === 1-id ? 1 : 0; }
function readRow(rows, index, key, scale=1) {
  return (rows[Math.floor(index)]?.[key] ?? 0) * scale;
}
const world = new Map(Object.entries({
  ray:(c,a)=>cast(c.v.map,c.v.me.x,c.v.me.y,Math.cos(a),Math.sin(a),WIDTH+HEIGHT,0).t,
  probe:(c,a)=>hitCode(trace(c.s,c.id,direction(a)).hit,c.id),
  wallX:(c,i)=>readRow(c.v.map.walls,i,'x'), wallY:(c,i)=>readRow(c.v.map.walls,i,'y'),
  wallW:(c,i)=>readRow(c.v.map.walls,i,'w'), wallH:(c,i)=>readRow(c.v.map.walls,i,'h'),
  bulletX:(c,i)=>readRow(c.s.shots,i,'x'), bulletY:(c,i)=>readRow(c.s.shots,i,'y'),
  bulletVX:(c,i)=>readRow(c.s.shots,i,'dx',SHOT_SPEED),
  bulletVY:(c,i)=>readRow(c.s.shots,i,'dy',SHOT_SPEED),
  owner:(c,i)=>readRow(c.s.shots,i,'owner')
}));
const operators = new Map([
  ['||',[1,(x,y)=>x || y]], ['&&',[2,(x,y)=>x && y]],
  ['==',[3,(x,y)=>x === y]], ['!=',[3,(x,y)=>x !== y]],
  ['===',[3,(x,y)=>x === y]], ['!==',[3,(x,y)=>x !== y]],
  ['<=',[4,(x,y)=>x <= y]], ['>=',[4,(x,y)=>x >= y]],
  ['<',[4,(x,y)=>x < y]], ['>',[4,(x,y)=>x > y]],
  ['+',[5,(x,y)=>x+y]], ['-',[5,(x,y)=>x-y]],
  ['*',[6,(x,y)=>x*y]], ['/',[6,(x,y)=>x/y]], ['%',[6,(x,y)=>x%y]]
]);
function issue(t,msg) {
  throw new SyntaxError('第 '+t.line+' 行，第 '+t.col+' 列，'+msg);
}
function lex(src) {
  if (typeof src !== 'string' || !src.trim()) throw new SyntaxError('请先输入脚本。');
  if (new TextEncoder().encode(src).length > SCRIPT_LIMIT) throw new SyntaxError('脚本不能超过 6 KiB。');
  const re = /\s+|\/\/[^\n\r]*|\/\*[\s\S]*?\*\/|[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)?|\d+(?:\.\d+)?|\.\d+|===|!==|==|!=|>=|<=|&&|\|\||[=<>!+*/%?:(),;{}-]/y;
  const tokens = [];
  let i = 0, line = 1, col = 1;
  while (i < src.length) {
    re.lastIndex = i;
    const match = re.exec(src);
    if (!match) issue({line,col},'无法识别这个字符。');
    const v = match[0];
    if (!/^\s|^\/[/*]/.test(v)) {
      tokens.push({v,line,col});
      if (tokens.length > TOKEN_LIMIT) issue({line,col},'脚本太长，请缩短表达式。');
    }
    for (const ch of v) {
      if (ch === '\n') { line++; col=1; } else col++;
    }
    i += v.length;
  }
  tokens.push({v:'',line,col});
  return tokens;
}

export function compile(src) {
  const tokens = lex(src), local = new Set(), memory = new Set(), constants = new Set();
  let pos = 0, expressions = 0, probes = 0, loopCost = 0, inLoop = false;
  const peek = () => tokens[pos];
  function take(value) {
    if (peek().v !== value) return false;
    pos++;
    return true;
  }
  function want(value) {
    if (!take(value)) issue(peek(),'这里需要 '+value+'。');
  }
  function name(t) {
    if (!/^[a-zA-Z_]\w{0,29}$/.test(t.v)) issue(t,'变量名需用字母、下划线和数字，最多 30 个字符。');
    return t.v;
  }
  function remember(t) {
    memory.add(t.v);
    if (memory.size > 32) issue(t,'最多使用 32 个记忆变量。');
    return t.v;
  }
  function call(t,depth) {
    const args = [];
    if (!take(')')) {
      do { args.push(expr(depth+1)); } while (take(','));
      want(')');
    }
    if (math.has(t.v)) {
      const [arity,fn] = math.get(t.v);
      if (args.length !== arity) issue(t,t.v+' 需要 '+arity+' 个参数。');
      return c=>numeric(fn(...args.map(arg=>arg(c))));
    }
    if (world.has(t.v)) {
      const fn = world.get(t.v);
      if (args.length !== 1) issue(t,t.v+' 需要 1 个参数。');
      if (['probe','ray'].includes(t.v) && ++probes > 12) issue(t,'probe 和 ray 合计最多写 12 次。');
      return c=>numeric(fn(c,args[0](c)));
    }
    issue(t,'没有函数 '+t.v+'。');
  }
  function atom(depth) {
    const t = peek();
    if (take('(')) {
      const f = expr(depth+1);
      want(')');
      return f;
    }
    if (take('!')) { const f = expr(depth+1,7); return c=>Number(!f(c)); }
    if (take('-')) { const f = expr(depth+1,7); return c=>-f(c); }
    if (take('+')) return expr(depth+1,7);
    if (!t.v) issue(t,'缺少表达式。');
    pos++;
    if (/^[\d.]/.test(t.v)) return fixed(numeric(t.v));
    if (take('(')) return call(t,depth);
    if (fields.has(t.v)) {
      const f = fields.get(t.v);
      return c=>numeric(f(c));
    }
    if (local.has(t.v)) return c=>c.vars[t.v];
    if (t.v.startsWith('mem.')) {
      const key = remember(t);
      return c=>c.mem[key] ?? 0;
    }
    issue(t,'无法读取 '+t.v+'，请查看接口说明。');
  }
  function expr(depth=0, priority=0) {
    if (++expressions > MAX_EXPRESSIONS || depth > MAX_DEPTH) issue(peek(),'表达式太复杂。');
    let value = atom(depth);
    while (operators.has(peek().v)) {
      const op = peek().v, [rank,fn] = operators.get(op);
      if (rank < priority) break;
      pos++;
      const a = value, b = expr(depth+1,rank+1);
      if (op === '&&') value = c=>a(c) && b(c);
      else if (op === '||') value = c=>a(c) || b(c);
      else value = c=>numeric(fn(a(c),b(c)));
    }
    if (priority === 0 && take('?')) {
      const condition = value, yes = expr(depth+1);
      want(':');
      const no = expr(depth+1);
      return c=>condition(c) ? yes(c) : no(c);
    }
    return value;
  }

  function declareName(t) {
    const key = name(t);
    if (fields.has(key) || math.has(key) || world.has(key) || local.has(key) || RESERVED.has(key)) {
      issue(t,'请换一个变量名。');
    }
    return key;
  }
  function loop(depth) {
    if (inLoop) issue(peek(),'不能嵌套循环。');
    want('('); want('let');
    const index = declareName(peek());
    want(index); want('='); want('0'); want(';'); want(index); want('<');
    const limit = peek();
    const count = ITERATION_LIMITS.has(limit.v) ? fields.get(limit.v) : null;
    const max = count ? ITERATION_LIMITS.get(limit.v) : Number(limit.v);
    if (!Number.isInteger(max) || max<1 || max>32) issue(limit,'循环上限需为 1 到 32 的整数、bulletCount 或 wallCount。');
    pos++;
    want(';'); want(index); want('+'); want('+'); want(')'); want('{');
    local.add(index);
    constants.add(index);
    inLoop = true;
    const costBefore = expressions, probesBefore = probes;
    const body = block(depth+1,true);
    inLoop = false;
    local.delete(index);
    constants.delete(index);
    loopCost += max * (1+expressions-costBefore);
    probes += (max-1) * (probes-probesBefore);
    if (loopCost > 1600 || probes > 12) issue(limit,'循环计算量太大，请缩短循环或减少探测次数。');
    // Only a fixed positive bound guarantees entry. Keep the original
    // unreachable-code check separate so existing fallbacks still compile.
    return {returns:false,guaranteed:!count && body.guaranteed,run:c=>{
      const size = count ? Math.min(max,count(c)) : max;
      for (let n=0; n<size; n++) {
        c.vars[index]=n;
        const result=body.run(c);
        if (result) return result;
      }
    }};
  }
  function statement(depth) {
    if (depth > 12) issue(peek(),'条件嵌套过多。');
    if (take('for')) return loop(depth);
    if (take('{')) return block(depth+1,true);
    if (take('if')) {
      want('(');
      const test = expr();
      want(')');
      const yes = statement(depth+1);
      const no = take('else') ? statement(depth+1) : null;
      return {run:c=>test(c) ? yes.run(c) : no?.run(c),
        returns:yes.returns && no?.returns,
        guaranteed:(yes.returns || yes.guaranteed) && (no?.returns || no?.guaranteed)};
    }
    if (take('return')) {
      want('{');
      const fields = new Map();
      while (!take('}')) {
        const t = peek();
        if (!['drive','turn','fire'].includes(t.v) || fields.has(t.v)) issue(t,'返回值请各写一次 drive、turn、fire。');
        pos++;
        want(':');
        fields.set(t.v,expr());
        if (!take(',')) { want('}'); break; }
      }
      if (fields.size !== 3) issue(peek(),'返回值需要 drive、turn 和 fire。');
      take(';');
      const drive = fields.get('drive'), turn = fields.get('turn'), fire = fields.get('fire');
      return {returns:true,run:c=>[unit(drive(c)),unit(turn(c)),!!fire(c)]};
    }
    const immutable = take('const');
    const declare = immutable || take('let');
    const t = peek();
    if (declare) {
      if (depth > 0) issue(t,'请在最外层声明变量。');
      declareName(t);
    } else if (constants.has(t.v)) {
      issue(t,'不能修改 const 常量。');
    } else if (!t.v.startsWith('mem.') && !local.has(t.v)) {
      issue(t,'只支持 let、赋值、if 和 return。');
    }
    pos++;
    want('=');
    const value = expr();
    want(';');
    const isMem = t.v.startsWith('mem.');
    if (isMem) remember(t);
    else if (declare) local.add(t.v);
    if (immutable) constants.add(t.v);
    return {returns:false,run:c=>{(isMem ? c.mem : c.vars)[t.v] = numeric(value(c));}};
  }
  function block(depth,braces) {
    const list = [];
    let returns = false, guaranteed = false;
    while (peek().v && !(braces && peek().v === '}')) {
      if (returns) issue(peek(),'return 之后的语句不会运行。');
      const stmt = statement(depth);
      returns = stmt.returns;
      guaranteed ||= Boolean(returns || stmt.guaranteed);
      list.push(stmt.run);
    }
    if (braces) want('}');
    return {returns,guaranteed,run:c=>{
      for (const run of list) {
        const result = run(c);
        if (result) return result;
      }
    }};
  }
  const wrapped = take('function');
  if (wrapped) { want('step'); want('('); want(')'); want('{'); }
  const begin=pos;
  const program = block(0,wrapped);
  if (peek().v) issue(peek(),'脚本末尾有多余内容。');
  if (!program.guaranteed) issue(peek(),'请为所有分支返回 { drive, turn, fire }。');
  return {
    canonical:tokens.slice(begin,wrapped ? -2 : -1).map(t=>t.v).join(' ').replace(/ ;$/,''),
    pilot() {
      let mem, round, command;
      return (s,id) => {
        if (round !== s.round) {
          mem = Object.create(null);
          round = s.round;
          command = null;
        }
        const step = s.time % PERIOD;
        if (!command || !step) {
          command = program.run({s,id,mem,vars:Object.create(null),v:sensors(s,id)});
        }
        const active = value => step < Math.round(Math.abs(value)*PERIOD) ? Math.sign(value) : 0;
        return pack(active(command[0]),active(command[1]),command[2]);
      };
    }
  };
}
