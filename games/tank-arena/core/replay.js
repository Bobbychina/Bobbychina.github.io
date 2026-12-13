import {game,advance,MAX_TICKS,RULES,LEGACY_RULES} from './engine.js';

export function recording(s,names) {
  return {version:s.rules,seed:s.seed,names:[...names],changes:[],ticks:0,winner:-1,scores:[0,0]};
}

export function record(log,a,b) {
  const input = (a & 31) | ((b & 31) << 5);
  if (log.changes.at(-1)?.[1] !== input) log.changes.push([log.ticks,input]);
  log.ticks++;
}

export function finalize(log,s) {
  log.winner = s.winner;
  log.scores = [...s.scores];
  return log;
}

export function simulate(seed,pilots,names) {
  const s = game(seed), log = recording(s,names);
  while (!s.done && s.tick < MAX_TICKS) {
    const a = s.rest ? 0 : pilots[0](s,0);
    const b = s.rest ? 0 : pilots[1](s,1);
    record(log,a,b);
    advance(s,a,b);
  }
  if (!s.done) throw new Error('对局超出最大时长。');
  return finalize(log,s);
}

export function playback(log) {
  if (![RULES,LEGACY_RULES].includes(log?.version) || !Number.isInteger(log.ticks) || log.ticks <= 0 ||
      log.ticks > MAX_TICKS || !Array.isArray(log.changes) || log.changes.length > log.ticks) {
    throw new Error('回放格式或规则版本不兼容。');
  }
  const snapshots = [];
  let state, cursor, input;
  function reset() {
    state = game(log.seed,log.version);
    cursor = input = 0;
  }
  reset();
  function step() {
    if (state.tick >= log.ticks || state.done) return state;
    if (log.changes[cursor]?.[0] === state.tick) {
      input = log.changes[cursor++][1];
    }
    advance(state,input & 31,input >> 5);
    if (state.tick % 300 === 0 && !snapshots[state.tick/300]) {
      snapshots[state.tick/300] = {state:structuredClone(state),cursor,input};
    }
    return state;
  }
  function seek(tick) {
    const to = Math.max(0,Math.min(log.ticks,Math.floor(tick)));
    const saved = snapshots[Math.floor(to/300)];
    if (saved && (to < state.tick || saved.state.tick > state.tick)) {
      ({state,cursor,input} = structuredClone(saved));
    } else if (to < state.tick) reset();
    while (state.tick < to && !state.done) step();
    return state;
  }
  return {step,seek,get state() { return state; }};
}
