import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir, mkdtemp, stat, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { verifyArticleRoutes, main } from './mirror-articles.mjs';
import { buildMirror, verifyGameFiles } from './build-mirrors.mjs';

import vm from 'node:vm';
import { offlineGame, omitCloudModule } from './mirror-games.mjs';

test('old export cannot put stale articles, private files or images into the new mirror', async t => {
  const root = await mkdtemp(join(tmpdir(), 'mirror-test-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const input = join(root, 'source');
  await mkdir(join(input, 'posts', 'online-only'), { recursive: true });
  for(const dir of ['media','functions','games']) await mkdir(join(input,dir));
  const files = {};
  for (const name of ['index.html', 'posts/index.html', 'posts/online-only/index.html', 'feed.xml','sitemap.xml','media/photo.png','portal.index.html','_redirects','_routes.json','functions/old.js','games/auth-config.js']) {
    const data = name==='index.html' ?
      '<!doctype html><html><head><link href="/feed.xml"><script src="/assets/latest-posts.js"></script></head>' +
      '<body><a href="/posts/">Blog</a><section id="writing"><a href="/posts/old/">Old excerpt</a></section></body></html>' :
      'production article - do not copy';
    await writeFile(join(input, name), data);
    files[name] = { bytes: Buffer.byteLength(data), sha256: createHash('sha256').update(data).digest('hex') };
  }
  await writeFile(join(input, 'mirror-source.json'), JSON.stringify({ source: 'https://bobbycn.cc', files }));
  // Private/development files must not be copied just because they exist beside the export.
  await writeFile(join(input, 'prod.env'), 'fixture private file');
  const output = join(root, 'release');
  const result = await buildMirror(input, output);
  assert.deepEqual(result.articles, []);
  assert.equal(result.articleOrigin,main);
  const home=await readFile(join(output,'index.html'),'utf8');
  assert.match(home,/mirror-runtime.js/);
  assert.doesNotMatch(home,/Old excerpt|latest-posts|production article/);
  assert.match(await readFile(join(output,'feed.xml'),'utf8'),/请更新订阅地址/);
  for(const file of ['posts/online-only/index.html','media','sitemap.xml','admin'])
    await assert.rejects(stat(join(output,file)),{code:'ENOENT'});
  await verifyArticleRoutes(output);
  await writeFile(join(output,'posts/old.html'),'stale');
  await assert.rejects(verifyArticleRoutes(output),/article policy/);
  assert.match(await readFile(join(output, '404.html'), 'utf8'), /Page not found/);
  assert.match(await readFile(join(output, 'login/index.html'), 'utf8'), /https:\/\/bobbycn.cc\/login\//);
  assert.match(await readFile(join(output, 'stock/index.html'), 'utf8'), /https:\/\/game.bobbycn.cc\//);
  for (const name of ['functions', '_routes.json', '_redirects']) {
    await assert.rejects(stat(join(output, name)), { code: 'ENOENT' });
  }
  const scope={window:{},location:new URL('https://bobbychina.github.io/games/')};
  const config=await readFile(join(output, 'games/auth-config.js'),'utf8');
  vm.runInNewContext(config,scope);
  const auth=scope.window.DSH_AUTH_CONFIG;
  assert.equal(auth.site.sites[scope.location.hostname],scope.location.origin);
  assert.equal(auth.github.relay,'');
  assert.equal(new URL(auth.api).hostname, 'dsh-oauth-relay.bobby-minecraft.workers.dev');
  assert.match(await readFile(join(output, 'games/tank-arena/index.html'), 'utf8'), /https:\/\/bobbycn.cc\/games\/tank-arena\/".*location.hash/);
  await assert.rejects(stat(join(output, 'prod.env')), { code: 'ENOENT' });
  await assert.rejects(buildMirror(input, output), { code: 'EEXIST' });
  files['index.html'].sha256 = 'wrong';
  await writeFile(join(input, 'mirror-source.json'), JSON.stringify({ files }));
  await assert.rejects(buildMirror(input, join(root, 'changed')), /Export changed/);
});

test('full game exports keep lighting and packaged licenses',async t=>{
  const root=await mkdtemp(join(tmpdir(),'mirror-test-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const basket=join(root,'games/blacktop-21'), peer=join(root,'games/alan/online/vendor');
  await mkdir(join(basket,'assets'),{recursive:true});
  await mkdir(peer,{recursive:true});
  await writeFile(join(basket,'index.html'),'game');
  await writeFile(join(peer,'peerjs.min.js'),'vendor');
  for(const [dir,name] of [[basket,'assets/street-light.hdr'],[basket,'assets/OFL.txt'],[peer,'peerjs.LICENSE']]){
    await assert.rejects(verifyGameFiles(root),{code:'ENOENT'});
    await writeFile(join(dir,name),'asset');
  }
  await verifyGameFiles(root);
});

test('static mirror never proxies an arbitrary request and keeps identity checks local',async()=>{
  const calls=[];
  const context={window:{fetch:async input=>{calls.push(input);return new Response('no proxy');}},
    location:new URL('https://bobbychina.github.io/'), document:{addEventListener(){}}, Request,Response,URL};
  vm.runInNewContext(await readFile(new URL('./mirror-runtime.js',import.meta.url),'utf8'),context);
  const response=await context.window.fetch('/api/auth/identity/me');
  assert.equal(response.status,401);
  assert.deepEqual(calls,[]);
  await context.window.fetch('/api/private');
  assert.deepEqual(calls,['/api/private']);
});

test('legacy game accounts cannot restore password panels or background sync',async()=>{
  assert.match(offlineGame('games/racing3d/index.html','<div id="lbForm"></div>'),/data-mirror-login/);
  assert.throws(()=>offlineGame('games/racing3d/index.html','<p id="lbForm"></p>'),/Inspect/);
  assert(omitCloudModule('games/vampire-survivors/js/ui/cloud-ui.js'));
  assert(!omitCloudModule('games/vampire-survivors/js/core/save.js'));
  const calls=[];
  const context={window:{fetch:async (url,options)=>{calls.push([url,options]);return new Response('{}')}},
    location:new URL('https://bobbychina.github.io/games/racing3d/'), document:{addEventListener(){}},Request,Response,URL};
  vm.runInNewContext(await readFile(new URL('./mirror-runtime.js',import.meta.url),'utf8'),context);
  const base='https://dsh-oauth-relay.bobby-minecraft.workers.dev';
  for(const path of [base+'/api/save',base+'/api/score',base+'/api/ghost','https://api.github.com/gists']) {
    assert.equal((await context.window.fetch(path,{method:'POST'})).status,401);
  }
  assert.equal(calls.length,0);
  await context.window.fetch(base+'/api/score',{headers:{authorization:'fixture'}});
  assert.equal(calls[0][1].credentials,'omit');
  assert.equal(calls[0][1].headers,undefined);
  await context.window.fetch(base+'/api/ghost?track=oval');
  assert.equal(calls[1][1].credentials,'omit');
  assert.equal(context.window.DSHAccount.sessionToken(),'');
});
