// Generate the shared navigation and the arcade's static, no-JS fallback.
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root, readCatalog, translations, validateCatalog, playInfo, thumbnail, version, text } from './catalog.mjs';

const check = process.argv.includes('--check');
const blog = process.argv.find(s => s.startsWith('--blog='))?.slice(7);
const games = readCatalog();
const { dictionaries, hash } = translations();
validateCatalog(games, dictionaries);
const zh = dictionaries['zh-CN'];
const esc = str => str.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
function label(tag, key, attrs = '', rich = false) {
  const translated = Object.hasOwn(zh, key);
  const content = translated ? zh[key] : key;
  const bind = translated ? ` data-i18n${rich ? '-html' : ''}="${esc(key)}"` : '';
  return `<${tag}${attrs}${bind}>${rich ? content : esc(content)}</${tag}>`;
}
function preview(g, index) {
  return `      <a class="hall-print" href="#${g.id}">
        <img src="${esc(g.feature.image)}" alt=""${index === 0 ? ' fetchpriority="high"' : ''}>
        ${label('span', g.title)}
      </a>`;
}
function requirements(game, compact=false) {
  const {labels} = playInfo(game);
  return labels.slice(0,compact ? 2 : 3).map(key=>label('span',key)).join(' · ');
}
function homeGameLabels(source) {
  return source.replace(/(<a class="quick-game" href="\/games\/#([\w-]+)"><div>)<span class="game-kind"[\s\S]*?<h3/g,
    (_,start,id)=>start+'<span class="game-kind">'+requirements(games.find(g=>g.id===id),true)+'</span><h3');
}
function card(g) {
  const id = g.id;
  const name = id + '-title';
  const cover = g.shots[0];
  const choices = g.shots.map(shot => `            <a class="shot-choice" href="${esc(shot.image)}"><img loading="lazy" width="560" height="315" src="${esc(thumbnail(shot.image))}" alt="">${label('span',shot.caption)}</a>`);
  const badges = g.badges.map(({label:key, style}) => label('span',key,` class="badge${style ? ' ' + style : ''}"`));
  const actions = g.actions.map(({label:key, href, external}, i) => label('a',key,
    ` class="btn${i ? '' : ' ok'}"${i ? '' : ' data-launch="'+id+'"'} href="${esc(href)}"${external ? ' target="_blank" rel="noopener"' : ''}`));
  actions.push(label('a', 'site.footer.issues', ' class="btn" href="/games/feedback/?game=' + id + '"'));
  const updates = g.updates.map(date => `              <li>
                <time datetime="${date}">${date}</time>
                ${label('h3',`games.changes.${id}.${date}.title`)}
                ${label('p',`games.changes.${id}.${date}.text`)}
              </li>`);
  return `    <div class="game" id="${id}" tabindex="-1" data-play="${playInfo(g).filters.join(' ')}">
      <a class="store-open" href="#${id}" aria-haspopup="dialog">
        <img src="${esc(thumbnail(cover.image))}" alt="" width="560" height="315" loading="lazy">
        <div class="store-list-copy">${label('h3',g.title)}<span class="store-requirements">${requirements(g)}</span>${label('p',g.summary)}${label('span','games.store.preview',' class="store-link-label"')}</div>
      </a>
      <a class="store-log-link" href="#${id}-changelog" aria-haspopup="dialog" aria-describedby="${name}">${label('span','games.store.changelog')}<time datetime="${g.updates[0]}">${g.updates[0]}</time></a>
      <section class="store-detail" aria-labelledby="${name}">
        <figure class="shot-gallery">
          <a class="shot-full" href="${esc(cover.image)}" target="_blank" rel="noopener"><img src="${esc(cover.image)}" alt="${esc(zh[cover.caption] ?? cover.caption)}" data-i18n-attr="alt:${esc(cover.caption)}" width="1280" height="720" loading="lazy"></a>
          <div class="shot-strip">
${choices.join('\n')}
          </div>
        </figure>
        <div class="store-info">
          ${label('h2',g.title,` id="${name}"`)}
          <div class="acts">${actions.join('')}<button type="button" class="btn" data-favorite="${id}" aria-pressed="false" hidden></button></div>
          ${label('p',g.description,' class="desc"',g.richDescription)}
          ${label('h4','games.store.play')}${label('p',g.note,' class="play-note"')}${badges.length ? '\n          <div class="meta">'+badges.join('')+'</div>' : ''}
          <section class="store-history" id="${id}-changelog" aria-label="更新日志" data-i18n-attr="aria-label:games.store.changelog">
            <ol>
${updates.join('\n')}
            </ol>
          </section>
        </div>
      </section>
    </div>`;
}

function replaceOne(source, regex, replacement) {
  if (!regex.test(source)) throw Error('Missing template anchor: ' + regex);
  return source.replace(regex, replacement);
}
function hall(source) {
  const featured = games.filter(g=>g.feature).sort((a,b)=>a.feature.position-b.feature.position);
  const index = games.map(g => '      ' + label('a',g.title,` href="#${g.id}"`));
  const migration = games.find(g => g.legacyMigration);
  source = replaceOne(source, /(<div class="hall-prints">)[\s\S]*?(\n    <\/div>)/,
    (_, start, end) => start + '\n' + featured.map(preview).join('\n') + end);
  source = replaceOne(source, /(<nav id="game-index-links"[^>]*>)[\s\S]*?(\n    <\/nav>)/,
    (_, start, end) => start + '\n' + index.join('\n') + end);
  source = replaceOne(source, /(<div class="grid" id="game-shelf">)[\s\S]*?(\n    <div class="game soon">)/,
    (_, start, end) => start + '\n' + games.map(card).join('\n') + end);
  return replaceOne(source, /data-legacy-game="[^"]*"/, `data-legacy-game="${migration.id}"`);
}

function feedback(source) {
  const options = games.map(game => '          ' + label('option', game.title,
    ' value="' + game.id + '" data-cover="' + esc(thumbnail(game.shots[0].image)) + '"'));
  return replaceOne(source, /(<option value="hall"[^>]*>[^<]*<\/option>)[\s\S]*?(\n        <\/select>)/,
    (_, first, end) => first + '\n' + options.join('\n') + end);
}

const links = [
  ['/', 'nav.projects'], ['/games/', 'nav.games'], ['/posts/', 'nav.posts'],
  ['/resources/', 'nav.resources'], ['/#about', 'nav.about'], ['/sponsor/', 'sponsor.nav'],
];
function navigation(current) {
  const items = links.map(([url, key]) => {
    const active = current === url ? ' class="on" aria-current="page"' : '';
    return label('a', key, ` href="${url}"${active}`);
  });
  return '<nav class="tabs" aria-label="主导航" data-i18n-attr="aria-label:site.copy.9bae68040509">' + items.join('') + '</nav>';
}

const hosted = JSON.parse(text('hosted/projects.json'));
if (!Array.isArray(hosted) || !hosted.length) throw Error('Empty hosted directory');
const seen = new Set();
const cards = hosted.map(({slug,title,summary}) => {
  if (typeof slug !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || seen.has(slug)
      || ![title,summary].every(value => typeof value === 'string' && value.trim())) {
    throw Error('Invalid or repeated hosted project: '+slug);
  }
  if (Object.values(dictionaries).some(dict => !Object.hasOwn(dict, summary))) {
    throw Error('Missing hosted translation: '+summary);
  }
  seen.add(slug);
  text('hosted/'+slug+'/index.html'); // fail the build on a missing destination
  return '<a class="writing-row" href="/hosted/'+slug+'/"><div><h3>'+esc(title)+
    '</h3>'+label('p',summary)+'</div><span aria-hidden="true">↗</span></a>';
}).join('');
function directory(standalone) {
  const back = standalone ? label('a', 'home.hosted.back', ' class="text-link" href="/"')
    : label('a', 'home.hosted.all', ' class="text-link" href="/hosted/"');
  return '<section id="hosted" class="home-section" aria-labelledby="hosted-title">'+
    '<div class="section-heading"><div>'+label('p','home.hosted.label',' class="section-label"')+
    label('h2','home.hosted.title',' id="hosted-title"')+'</div>'+back+'</div>'+cards+'</section>';
}
const changes = [];
function update(file, content) {
  const before = readFileSync(file, 'utf8');
  if (before.replace(/\r\n/g,'\n') === content) return;
  changes.push(file);
  if (!check) writeFileSync(file, before.includes('\r\n') ? content.replaceAll('\n','\r\n') : content);
}
const engine = replaceOne(text('i18n/i18n.js'), /var VER = '[^']+';/, `var VER = '${hash}';`);
update(resolve(root,'i18n/i18n.js'), engine);
// Stamp nested modules before hashing their callers in the blog manifest.
function sharedImports(source) {
  return source.replace(/'(\/(?:assets\/(?:verification|auth-return|comment-form|article-viewer|submitted-text)\.js|assets\/reader\.css|p2p\/pending-files\.js))(?:\?v=[a-f0-9]+)?'/g,
    (_,path)=>"'"+path+'?v='+version(text(path.slice(1)))+"'");
}
for (const entry of ['assets/comment-form.js','assets/chat.js','p2p/app.js','assets/blog.js'])
  update(resolve(root,entry),sharedImports(text(entry)));
// Stamp the lazy logout dependency before hashing its two callers.
const cookieVersion = version(text('assets/cookie-session.js'));
for (const caller of ['assets/site.js', 'games/site-auth.js']) {
  update(resolve(root, caller), replaceOne(text(caller),
    /cookie-session\.js(?:\?v=[a-f0-9]+)?(?=')/, 'cookie-session.js?v=' + cookieVersion));
}
const scripts = ['assets/latest-posts.js','assets/site.js','assets/blog.js','assets/chat.js','assets/resources.js',
  'assets/agent-directory.js','status/status.js','easter-egg.js','mac-block.js','games/auth-config.js','games/site-auth.js',
  'games/site-saves.js','games/account.js','games/hall-account.js','games/showroom.js','games/feedback.js'];
const versions = new Map(scripts.map(file=>[file, version(text(file))]));
versions.set('i18n/i18n.js',version(engine));
function stamp(source) {
  const styles = source.replace(/(<link\b[^>]*\bhref="\/)(assets\/[^"?]+\.css)(?:\?v=[^"]*)?"/g,
    (_, start, file) => start + file + '?v=' + version(text(file)) + '"');
  return sharedImports(styles).replace(/(<script\b[^>]*\bsrc="\/)([^?"]+)(?:\?v=[^"]*)?"/g, (full, start, file) =>
    versions.has(file) ? `${start}${file}?v=${versions.get(file)}"` : full);
}
for (const page of ['/', '/games/', '/games/feedback/', '/resources/', '/sponsor/', '/account/', '/login/', '/register/', '/reset-password/', '/verify-email/', '/chat/']) {
  const file = resolve(root, page.slice(1) + 'index.html');
  const section = page === '/games/feedback/' ? '/games/' : page;
  const source = replaceOne(text(file), /<nav class="tabs"[^>]*>[\s\S]*?<\/nav>/, () => navigation(section));
  if(page==='/') {
    const home=replaceOne(source, /<section id="hosted"[^>]*>[\s\S]*?<\/section>/,()=>directory(false));
    update(file,stamp(homeGameLabels(home)));
    const header=replaceOne(home.slice(home.indexOf('<body'),home.indexOf('<main>')),
      /<nav class="tabs"[^>]*>[\s\S]*?<\/nav>/, () => navigation('/hosted/'));
    if(!header.includes('</header>')) throw Error('Missing home header');
    const styles=home.match(/<link rel="stylesheet"[^>]+>/g).join('');
    update(resolve(root,'hosted/index.html'),stamp('<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">'+
      '<meta name="viewport" content="width=device-width,initial-scale=1">'+label('title','home.hosted.page')+
      styles+'<script src="/i18n/i18n.js"></script><script src="/assets/site.js" defer></script></head>'+
      header+'<main>'+directory(true)+'</main></div></body></html>\n'));
  } else if (page === '/account/') {
    const saves = games.filter(g=>g.shell?.saves).map(g =>
      '    '+label('a',g.title,` data-save-game="${g.id}" href="${esc(g.actions[0].href)}"`));
    update(file,stamp(replaceOne(source, /<template id="save-games">[\s\S]*?<\/template>/,
      () => '<template id="save-games">\n'+saves.join('\n')+'\n  </template>')));
  } else if (page === '/games/feedback/') update(file, stamp(feedback(source)));
  else update(file, stamp(page === '/games/' ? hall(source) : source));
}
if (blog) {
  // The blog builder is separately mounted and must also work without a portal checkout.
  const file = resolve(blog,'build.mjs');
  const nav = navigation('/posts/').replace(' class="on" aria-current="page"',
    ' $' + '{tab === \'posts\' ? \'class="on" aria-current="page"\' : \'\'}');
  update(file, stamp(replaceOne(text(file), /<nav class="tabs"[^>]*>[\s\S]*?<\/nav>/, () => nav)));
}
// Old home bookmarks should resolve to the one maintained page.
for (const page of ['portal.index.html','index.next.html'])
  update(resolve(root,page),text('tools/home-alias.html'));
// Standalone entry points share the same shell even without generated navigation.
for (const page of ['games/oauth-callback.html','p2p/index.html','status/index.html',
                    'secret/index.html','secret/room/index.html','mail/index.html']) {
  let html=stamp(text(page));
  if (page==='p2p/index.html') html=replaceOne(html,/src="\.\/app\.js(?:\?v=[a-f0-9]+)?"/,
    'src="./app.js?v='+version(text('p2p/app.js'))+'"');
  update(resolve(root,page),html);
}
for (const file of changes) console.log(check ? 'outdated' : 'updated', file);
if (check && changes.length) process.exitCode = 1;
console.log(`${games.length} games, ${games.reduce((n,g) => n + g.updates.length, 0)} updates, ${changes.length} page files changed`);
