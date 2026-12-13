import {createHash} from 'node:crypto';
import {compile} from '../../../games/tank-arena/core/script.js';

export class Problem extends Error {
  constructor(status,message) { super(message); this.status = status; }
}
export function check(condition,message,status = 400) {
  if (!condition) throw new Problem(status,message);
}
export function entry(value) {
  const name = typeof value?.name === 'string' ? value.name.trim().normalize('NFKC') : '';
  check(/^[\p{L}\p{N}_-]{1,16}$/u.test(name),'名称限 1 至 16 个汉字、字母、数字、下划线或短横线。');
  let digest;
  try {
    digest = createHash('sha256').update(compile(value.source).canonical).digest('hex');
  } catch (err) {
    if (!(err instanceof SyntaxError)) throw err;
    throw new Problem(422,err.message);
  }
  return {name,source:value.source,digest};
}
