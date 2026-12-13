import {Worker} from 'node:worker_threads';

// One bounded queue shared by the league and private script rooms.
export class Runner {
  queue = [];
  worker = null;
  active = null;
  closed = false;

  submit(entries,seed,mirror=false) {
    // League schedules one mirrored pair at a time. Reserve a slot even
    // during a burst of room challenges and give the pair bounded latency.
    if (this.closed || (!mirror && this.queue.length >= 63)) return Promise.reject(new Error('比赛队列已满。'));
    return new Promise((resolve,reject) => {
      const item={task:{entries,seed,mirror},resolve,reject};
      if (mirror && this.queue.length > 2) this.queue.splice(2,0,item);
      else this.queue.push(item);
      this.next();
    });
  }
  next() {
    if (this.closed || this.active || !this.queue.length) return;
    if (!this.worker) {
      const worker = new Worker(new URL('./referee.js',import.meta.url),{
        resourceLimits:{maxOldGenerationSizeMb:64,maxYoungGenerationSizeMb:16,stackSizeMb:4},
        env:{},execArgv:[]
      });
      this.worker = worker;
      worker.on('message',result => {
        if (this.worker !== worker || !this.active) return;
        clearTimeout(this.timer);
        this.active.resolve(result);
        this.active = null;
        this.next();
      });
      worker.on('error',() => this.abort(worker,'裁判运行失败。'));
      worker.on('exit',() => this.abort(worker,'裁判中断。'));
    }
    this.active = this.queue.shift();
    this.timer = setTimeout(()=>this.abort(this.worker,'比赛超时。'),8000);
    this.worker.postMessage(this.active.task);
  }
  abort(worker,msg) {
    if (this.worker !== worker) return;
    clearTimeout(this.timer);
    this.worker = null;
    this.active?.reject(new Error(msg));
    this.active = null;
    worker?.terminate();
    this.next();
  }
  async close() {
    this.closed = true;
    clearTimeout(this.timer);
    for (const job of this.queue.splice(0)) job.reject(new Error('服务停止。'));
    this.active?.reject(new Error('服务停止。'));
    this.active = null;
    const old = this.worker;
    this.worker = null;
    await old?.terminate();
  }
}
