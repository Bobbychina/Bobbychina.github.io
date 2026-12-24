import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {webcrypto} from 'node:crypto';
import {spawnSync} from 'node:child_process';
const source=fs.readFileSync(new URL('../../games/alan/online/diagnostics.js',import.meta.url),'utf8');
test('the actual client payload is accepted by the Python receiver schema', async()=>{
  let body;
  const sandbox={window:{crypto:webcrypto,location:{origin:'https://bobbycn.cc'}},Date,setTimeout,clearTimeout,
    fetch:async (url,options)=>{
      assert.equal(url,'/api/alan/diagnostics');
      assert.equal(options.credentials,'omit');
      assert.equal(options.referrerPolicy,'no-referrer');
      assert.equal(options.keepalive,true);
      body=options.body;
      return {status:204};
    }};
  vm.runInNewContext(source,sandbox);
  const d=new sandbox.window.InkOnlineDiagnostics({enabled:()=>true});
  d.begin('host',{host:'0.peerjs.com',port:443,secure:true,path:'/'});
  d.record('signal-open');
  d.record('ice-candidate-error',701);
  await new Promise(r=>setTimeout(r,600));
  assert.equal(d.uploadState,'sent');
  const py=spawnSync('python3',['-B','-c',
    'import json,sys;import server;assert server.validate(json.load(sys.stdin))'],
    {cwd:new URL('./',import.meta.url),input:body,encoding:'utf8'});
  assert.equal(py.status,0,py.stderr);
});
