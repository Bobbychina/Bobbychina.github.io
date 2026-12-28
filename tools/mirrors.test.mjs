import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir, mkdtemp, stat, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { verifyArticleRoutes, main, articleRoutes } from './mirror-articles.mjs';
import { buildMirror, verifyGameFiles } from './build-mirrors.mjs';

const source = await readFile(new URL('../functions/[[path]].js', import.meta.url), 'utf8');
const { onRequest } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));

test('old export cannot put stale articles, private files or images into the new mirror', async t => {
  const root = await mkdtemp(join(tmpdir(), 'mirror-test-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const input = join(root, 'source');
  await mkdir(join(input, 'posts', 'online-only'), { recursive: true });
  await mkdir(join(input, 'media'));
  const files = {};
  for (const name of ['index.html', 'posts/index.html', 'posts/online-only/index.html', 'feed.xml','sitemap.xml','media/photo.png','portal.index.html']) {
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
  assert.match(await readFile(join(output, '_redirects'), 'utf8'), /\/stock https:\/\/game.bobbycn.cc\//);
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

test('blog requests go to the production blog; legacy saves keep their Worker', async t => {
  const realFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = realFetch; });
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options });
    return new Response('{"views":{"online-only":12}}', { status: 200 });
  };
  for (const host of ['bobbychina.github.io', 'bobbychina-games.pages.dev']) {
    const response = await onRequest({ request: new Request('https://bobbychina-games.pages.dev/api/blog/views?slugs=online-only', { headers: { origin: 'https://' + host } }), env: {} });
    assert.equal(response.status, 200);
    assert.equal(calls.at(-1).url, 'https://bobbycn.cc/api/blog/views?slugs=online-only');
    assert.equal(calls.at(-1).options.headers.cookie, undefined);
    assert.equal((await response.json()).views['online-only'], 12);
  }
  await onRequest({ request: new Request('https://bobbychina-games.pages.dev/api/save'), env: {} });
  assert.match(calls.at(-1).url, /^https:\/\/dsh-oauth-relay\./);
  const before = calls.length;
  const denied = await onRequest({ request: new Request('https://bobbychina-games.pages.dev/api/blog/views', { headers: { origin: 'https://example.invalid' } }), env: {} });
  assert.equal(denied.status, 403);
  assert.equal(calls.length, before);
});

test('Cloudflare redirects legacy article and feed requests directly to the main origin',async()=>{
  const origin='https://bobbychina-games.pages.dev';
  for(const method of ['GET','HEAD'])for(const route of ['/posts','/posts/','/posts/Case42/?lang=en','/media/desk/test.png','/feed.xml?old=1','/sitemap.xml']){
    assert(articleRoutes.some(s=>s.endsWith('*')?route.startsWith(s.slice(0,-1)):route.split('?')[0]===s));
    const result=await onRequest({request:new Request(origin+route,{method}),env:{}});
    assert.equal(result.status,302);
    assert.equal(result.headers.get('location'),main+route);
  }
});

test('static subpages reach the static server, never an API or homepage replacement', async () => {
  for (const route of ['/posts-extra/', '/feed.xml.html', '/games/', '/not-a-page/']) {
    let passed = 0;
    const response = await onRequest({ request: new Request('https://bobbychina-games.pages.dev' + route), env: {}, next: () => { passed++; return new Response('static result', { status: route === '/not-a-page/' ? 404 : 200 }); } });
    assert.equal(passed, 1);
    assert.equal(response.status, route === '/not-a-page/' ? 404 : 200);
    assert.equal(await response.text(), 'static result');
  }
});
