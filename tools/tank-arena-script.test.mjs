// Run from the repo root: node --test tools/tank-arena-script.test.mjs
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {game, KEYS} from '../games/tank-arena/core/engine.js';
import {BENCHMARK, SAMPLES} from '../games/tank-arena/core/samples.js';
import {compile, SCRIPT_LIMIT} from '../games/tank-arena/core/script.js';

const neutral = 'return { drive: 0, turn: 0, fire: false };';
const forward = 'return { drive: 1, turn: 0, fire: false };';
const reverse = 'return { drive: -1, turn: 0, fire: false };';
const loop = (limit, body) => `for (let i = 0; i < ${limit}; i++) { ${body} }`;
const firstInput = source => compile(source).pilot()(game(0), 0);
const diagnostic = pattern => ({name:'SyntaxError', message:pattern});

for (const bound of [1, 32]) {
  test(`固定上限 ${bound}：循环无条件返回，不强制外部兜底`, () => {
    assert.equal(firstInput(loop(bound,forward)), KEYS.up);
  });
}
test('循环中的 if / else 都返回时，执行实际匹配的分支', () => {
  const source=loop(2,`if (me.id == 0) { ${forward} } else { ${reverse} }`);
  const {pilot}=compile(source);
  const state=game(0);
  assert.equal(pilot()(state,0), KEYS.up);
  assert.equal(pilot()(state,1), KEYS.down);
});
test('外层 if / else 中仅一支使用固定循环，也能判定所有分支返回', () => {
  assert.equal(firstInput(`if (frame == 0) { ${loop(1,forward)} } else { ${reverse} }`), KEYS.up);
});
test('旧脚本兼容：固定循环后仍可保留旧版要求的兜底', () => {
  assert.equal(firstInput(loop(1,forward)+reverse), KEYS.up);
});
test('炮弹数为零时，动态循环必须有兜底，并确实走兜底', () => {
  const source=loop('bulletCount',forward);
  assert.throws(()=>compile(source),diagnostic(/所有分支返回/));
  const state=game(0);
  const {pilot}=compile(source+reverse);
  assert.equal(pilot()(state,0), KEYS.down);
  state.shots.push({owner:0});
  assert.equal(pilot()(state,0), KEYS.up);
});
test('固定循环里的条件只覆盖一部分路径，不能省略兜底', () => {
  const source=loop(2,`if (frame > 0) { ${forward} }`);
  assert.throws(()=>compile(source),diagnostic(/所有分支返回/));
  assert.equal(firstInput(source+reverse), KEYS.down);
});
test('固定循环只保证所在分支的返回，不会掩盖外层缺分支', () => {
  assert.throws(()=>compile(`if (visible) { ${loop(1,forward)} }`),diagnostic(/所有分支返回/));
});
test('循环边界与嵌套限制仍生效', () => {
  for (const bound of [0, 33]) {
    assert.throws(()=>compile(loop(bound,forward)),diagnostic(/循环上限/));
  }
  assert.throws(()=>compile(loop(1,'for (let j = 0; j < 1; j++) { '+forward+' }')+neutral),
    diagnostic(/不能嵌套循环/));
});
test('静态探测预算仍按固定循环上限计算', () => {
  const source=bound=>loop(bound,`if (ray(0) < 0) { ${forward} }`)+neutral;
  assert.doesNotThrow(()=>compile(source(12)));
  assert.throws(()=>compile(source(13)),diagnostic(/循环计算量太大/));
});
test('真正的语法错仍有行列；直接 return 后的死代码仍报错', () => {
  assert.throws(()=>compile('// 中文注释\nreturn { drive: 0, turn: 0 };'),
    diagnostic(/^第 2 行，第 \d+ 列，返回值需要 drive、turn 和 fire/));
  assert.throws(()=>compile(neutral+forward),diagnostic(/之后的语句不会运行/));
});
test('超过 6 KiB 仍拒绝，包括多字节注释', () => {
  const source='// '+'字'.repeat(Math.floor(SCRIPT_LIMIT/3)+1)+'\n'+neutral;
  assert.throws(()=>compile(source),diagnostic(/脚本不能超过 6 KiB/));
});
test('现有工坊四个样例和基准车均能编译并给出合法首帧指令', () => {
  for (const {name,source} of [...SAMPLES,BENCHMARK]) {
    const input=firstInput(source);
    assert.ok(Number.isInteger(input) && input >= 0 && input <= 31,name);
  }
});
