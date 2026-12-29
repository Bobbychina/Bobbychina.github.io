// Mirror artifacts never depend on a snapshot of blog-dist. Keep both providers on
// the same output tree: Pages Functions redirect before serving static GitHub XML.
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import { join } from 'node:path';

export const main = 'https://bobbycn.cc';
export const articleRoutes = ['/posts', '/posts/*', '/media/*', '/feed.xml', '/sitemap.xml'];
export const obsolete = /^(?:(?:posts|media|admin|games\/tank-arena)(?:\/|$)|(?:feed|sitemap)\.xml$|(?:portal\.index|index\.next)\.html$|assets\/(?:latest-posts\.js|blog\.js|comment-form\.js|article-viewer\.js|reader\.css|verification\.js|auth-return\.js|blog-assets\.json)$)/i;
const migration = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
<title>Bobbychina · RSS 已迁移</title><link>${main}/posts/</link>
<description>请把订阅地址改为 ${main}/feed.xml</description>
<item><guid isPermaLink="false">bobbychina-feed-moved-v1</guid>
<title>请更新订阅地址 · Update your feed</title>
<link>${main}/feed.xml</link>
<description>原地址不再更新。请改订 ${main}/feed.xml · Subscribe at ${main}/feed.xml</description>
</item></channel></rss>
`;

export function mirrorHTML(html) {
  // Older exported homepages contain a literal title and excerpt. Rebuild the
  // complete section instead of trying to filter individual article elements.
  return html
    .replace(/<script\b[^>]*\bsrc=["']\/(?:assets\/latest-posts|mirror-runtime)\.js[^"']*["'][^>]*>\s*<\/script>/gi, '')
    .replace(/<section\b[^>]*\bid=["']writing["'][^>]*>[\s\S]*?<\/section>/i,
      '<section id="writing" class="home-section"><div class="section-heading"><h2 data-i18n="nav.posts">文章</h2>' +
      '<a class="text-link" href="/posts/" data-i18n="home.reset.allposts">全部文章 →</a></div></section>')
    .replace(/(\bhref=["'])(\/(?:(?:posts|resources|p2p|status|hosted|chat)(?=\/|["'?#])|feed\.xml(?=["'?#])))/gi,
      (_,attr,path)=>attr+main+path);
}

// GitHub Pages serves 404.html for a deep link that no longer has a file.
// Never infer an origin from the incoming URL. Other missing pages stay 404.
const bookmark = `<!doctype html><html lang="zh-CN"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>404 · Bobbychina</title>
<script>
if (/^\\/posts(?:\\/(?:index\\.html|latest\\.json|[A-Za-z0-9][A-Za-z0-9-]{0,119}(?:\\/(?:index\\.html)?)?)?)?$/.test(location.pathname))
  location.replace("${main}"+location.pathname+location.search+location.hash);
</script>
<h1>404</h1><p>页面不存在 / Page not found</p>
<a href="${main}/posts/">主站文章 / Articles</a> · <a href="/">首页 / Home</a></html>
`;

const listing='<!doctype html><html lang="zh-CN"><meta charset="utf-8">' +
    '<title>文章 · Bobbychina</title><script>location.replace("'+main+'/posts/"+location.search+location.hash)</script>' +
    '<noscript><meta http-equiv="refresh" content="0; url='+main+'/posts/"></noscript>' +
    '<a href="'+main+'/posts/">主站文章 / Articles</a></html>';

export async function writeArticleRoutes(root) {
  await mkdir(join(root,'posts'));
  await writeFile(join(root,'posts/index.html'),listing);
  await writeFile(join(root,'404.html'),bookmark);
  await writeFile(join(root,'feed.xml'),migration);
}

export async function verifyArticleRoutes(root) {
  const read=path=>readFile(join(root,path),'utf8');
  const files=await readdir(root);
  const posts=await readdir(join(root,'posts'));
  const {include,exclude}=JSON.parse(await read('_routes.json'));
  const home=await read('index.html');
  const writing=home.match(/<section\b[^>]*\bid=["']writing["'][^>]*>[\s\S]*?<\/section>/i)?.[0] || '';
  if (files.some(name=>/^(?:media|admin|sitemap\.xml)$/i.test(name)) ||
      posts.length!==1 || posts[0]!=='index.html' ||
      (await read('feed.xml')).replace(/\r\n/g,'\n')!==migration ||
      (await read('404.html')).replace(/\r\n/g,'\n')!==bookmark ||
      !articleRoutes.every(route=>include.includes(route)) || exclude.length ||
      !home.includes('href="'+main+'/posts/"') || !home.includes('href="'+main+'/feed.xml"') ||
      /data-latest-posts|latest-posts\.js/.test(home) || /class="writing-row"/.test(writing) ||
      (await read('posts/index.html'))!==listing)
    throw Error('Mirror article policy failed');
}
