import {parentPort} from 'node:worker_threads';
import {compile} from '../../../games/tank-arena/core/script.js';
import {simulate} from '../../../games/tank-arena/core/replay.js';

parentPort.on('message',({entries,seed,mirror}) => {
  const programs = entries.map(e => compile(e.source));
  function run(order) {
    const players = order.map(i => programs[i].pilot());
    return simulate(seed,players,order.map(i => entries[i].name));
  }
  const logs = [run([0,1])];
  if (mirror) logs.push(run([1,0]));
  parentPort.postMessage(logs);
});
