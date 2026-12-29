// Audit a static GitHub Pages artifact locally. No login or deployment side effects.
import { readFile, readdir, stat } from 'node:fs/promises';
import { verifyGameFiles } from './build-mirrors.mjs';
import { main, verifyArticleRoutes } from './mirror-articles.mjs';
import { resolve, join, extname } from 'node:path';

const [directory] = process.argv.slice(2);
if (process.argv.length !== 3) throw new Error('Usage: node tools/verify-mirror.mjs <docs>');
const release = resolve(directory);
const report = JSON.parse(await readFile(join(release, 'mirror-release.json'), 'utf8'));
if (!Array.isArray(report.articles) || report.articles.length || report.articleOrigin!==main)
  throw new Error('Refusing to publish a mirror with its own blog');
for (const path of ['games/index.html','mirror-runtime.js','games/auth-config.js','.nojekyll'])
  await stat(join(release, path));
const extensions = new Set(['.html', '.js', '.mjs', '.css', '.json', '.png', '.jpg', '.jpeg', '.svg', '.webp', '.gif', '.ico', '.woff', '.woff2', '.ttf', '.mp3', '.mp4', '.hdr', '.ogg', '.wav', '.wasm', '.glb', '.gltf', '.bin', '.xml', '.webmanifest']);
async function audit(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.isSymbolicLink() || (entry.name.startsWith('.') && entry.name !== '.nojekyll') ||
        /^(?:tools|docs|functions|node_modules|partner-kit|prod\.env)$/i.test(entry.name))
      throw new Error('Unexpected deployment file: ' + entry.name);
    const path = join(directory, entry.name);
    if (entry.isDirectory()) await audit(path);
    else {
      if (!extensions.has(extname(path)) && !['.nojekyll', 'OFL.txt', 'peerjs.LICENSE'].includes(entry.name) && !/^(LICENSE|COPYING)/.test(entry.name))
        throw new Error('Unexpected deployment extension: ' + entry.name);
      // The old game changelog is inert, displayed with textContent. Reject
      // the former host in executable routes, generated config and page policies.
      if (/\.(?:html|css|m?js|json)$/i.test(path) &&
          path !== join(release,'games/vampire-survivors/js/data/notes/bobbychina.js') &&
          /bobbychina-games\.pages\.dev/i.test(await readFile(path,'utf8')))
        throw new Error('Retired Pages endpoint in ' + path);
      if ((await stat(path)).size >= 25 * 1024 * 1024) throw new Error('Pages file exceeds 25 MiB: ' + entry.name);
    }
  }
}
await audit(release);
await verifyArticleRoutes(release);
await verifyGameFiles(release);
const runtime = await readFile(join(release, 'mirror-runtime.js'), 'utf8');
const expected = await readFile(new URL('./mirror-runtime.js', import.meta.url), 'utf8');
if (runtime.replaceAll('\r\n', '\n') !== expected.replaceAll('\r\n', '\n'))
  throw new Error('Mirror runtime differs from the reviewed version');
console.log('Verified GitHub Pages static release', release);
