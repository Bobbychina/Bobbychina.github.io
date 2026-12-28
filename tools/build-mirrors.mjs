// Build both providers from the same audited export of production's public files.
import { readFile, writeFile, mkdir, cp, stat } from 'node:fs/promises';
import { resolve, join, dirname } from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { main, obsolete, articleRoutes, mirrorHTML, writeArticleRoutes, verifyArticleRoutes } from './mirror-articles.mjs';

// Keep older releases with a smaller game catalogue playable as well.
export async function verifyGameFiles(root) {
  for (const [entry,required] of [
    ['blacktop-21/index.html',['blacktop-21/assets/street-light.hdr','blacktop-21/assets/OFL.txt']],
    ['alan/online/vendor/peerjs.min.js',['alan/online/vendor/peerjs.LICENSE']]
  ]) {
    const file=name=>join(root,'games',name);
    const exists=await stat(file(entry)).catch(e=>{if (e.code!=='ENOENT')throw e;});
    if(exists)for(const name of required){
      const data=await stat(file(name));
      if(!data.isFile()||!data.size)throw Error('Incomplete game release: '+name);
    }
  }
}

export async function buildMirror(source, destination) {
  const manifest = JSON.parse(await readFile(join(source, 'mirror-source.json'), 'utf8'));
  // A new directory prevents stale files and avoids deleting any caller-owned path.
  await mkdir(destination);
  const runtime = (await readFile(new URL('./mirror-runtime.js', import.meta.url), 'utf8')).replace(/\r\n/g,'\n');
  const version = createHash('sha256').update(runtime).digest('hex').slice(0,12);
  let bytes = 0, copied = 0;
  for (const [name, entry] of Object.entries(manifest.files)) {
    if (!/^(?:[\w-]+\/)*[\w.-]+$/.test(name) || name.split('/').some(p => p.startsWith('.')))
      throw new Error('Unsafe export path: ' + name);
    // Ignore even a verified old export of blog-dist. No obsolete bytes are read.
    if (obsolete.test(name)) continue;
    copied++;
    const data = await readFile(join(source, name));
    if (createHash('sha256').update(data).digest('hex') !== entry.sha256)
      throw new Error('Export changed: ' + name);
    let content = data;
    if (/^i18n\/(?:zh-CN|zh-TW|en)\.js$/.test(name)) {
      // Older language bundles contained a full copy of the featured excerpt.
      content=Buffer.from(data.toString('utf8').replace(/^ *"(?:home\.reset\.post(?:title|desc)|site\.copy\.(?:9bf24f14b06f|776669bca830))":.*\r?\n/gm,''));
    }
    if (name.endsWith('.html')) {
      let html = mirrorHTML(data.toString('utf8'));
      // Valid standalone game galleries can omit their head start tag.
      html=html.replace(/(<html\b[^>]*>)(\s*<meta\b)/i,'$1<head>$2');
      if (!/<head(?:\s[^>]*)?>/i.test(html)) throw new Error('Missing document head: ' + name);
      content = Buffer.from(html.replace(/<head(\s[^>]*)?>/i, match => match + '\n<script src="/mirror-runtime.js?v='+version+'"></script>'));
    }
    if (name === 'games/auth-config.js' && !data.includes('Static mirrors keep account sessions')) {
      content = Buffer.from(data.toString('utf8') + '\n// Static mirrors keep account sessions on the main site.\n' +
        'window.DSH_AUTH_CONFIG.site.sites[location.hostname] = location.origin;\n' +
        'window.DSH_AUTH_CONFIG.github.relay = "https://bobbychina-games.pages.dev";\n');
    }
    await mkdir(dirname(join(destination, name)), { recursive: true });
    await writeFile(join(destination, name), content);
    bytes += content.length;
  }
  await writeFile(join(destination, 'mirror-runtime.js'), runtime);
  await writeFile(join(destination, '.nojekyll'), '');
  for (const name of ['portal.index.html','index.next.html'])
    await cp(new URL('./home-alias.html',import.meta.url),join(destination,name));
  await writeArticleRoutes(destination);
  const dynamic = ['login', 'register', 'account', 'reset-password', 'verify-email', 'stock', 'games/tank-arena'];
  const redirects = [];
  for (const path of dynamic) {
    const target = path === 'stock' ? 'https://game.bobbycn.cc/' : 'https://bobbycn.cc/' + path + '/';
    await mkdir(join(destination, path), { recursive: true });
    await writeFile(join(destination, path, 'index.html'), '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>Bobbychina</title><script>location.replace(' + JSON.stringify(target) + '+location.search+location.hash)</script></head><body><a href="' + target + '">前往主站 / Open the main site</a></body></html>');
    redirects.push(`/${path} ${target} 302`, `/${path}/* ${target}:splat 302`);
  }
  await writeFile(join(destination, '_redirects'), redirects.join('\n') + '\n');
  // GitHub uses the static fallback. Cloudflare also owns the legacy relay.
  const sourceRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  await cp(join(sourceRoot, 'functions'), join(destination, 'functions'), { recursive: true });
  // No wildcard for the landing page or games.
  await writeFile(join(destination, '_routes.json'), JSON.stringify({ version: 1, include: ['/api', '/api/*', '/oauth/access_token', '/login/device/code', ...articleRoutes], exclude: [] }, null, 2));
  await verifyArticleRoutes(destination);
  await verifyGameFiles(destination);
  const report = { source: manifest.source, files: copied, bytes, articles: [], articleOrigin: main };
  await writeFile(join(destination, 'mirror-release.json'), JSON.stringify(report, null, 2));
  return report;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.length !== 4) throw new Error('Usage: node tools/build-mirrors.mjs <export-directory> <new-output-directory>');
  console.log(JSON.stringify(await buildMirror(resolve(process.argv[2]), resolve(process.argv[3])), null, 2));
}
