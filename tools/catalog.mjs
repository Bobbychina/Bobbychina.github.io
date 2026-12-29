import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve, sep } from 'node:path';
import { createHash } from 'node:crypto';
import vm from 'node:vm';

export const root = fileURLToPath(new URL('../', import.meta.url));
export const text = file => readFileSync(resolve(root, file), 'utf8').replace(/\r\n/g, '\n');
export const version = content => createHash('sha256').update(content).digest('hex').slice(0, 12);

export function readCatalog() {
  const dir = new URL('../catalog/', import.meta.url);
  return readdirSync(dir).filter(file => file.endsWith('.json')).map(file => {
    const game = JSON.parse(text('catalog/' + file));
    if (file !== game.id + '.json') throw Error('Game id must match ' + file);
    return game;
  }).sort((a,b) => a.order - b.order);
}

export function translations() {
  const dictionaries = {};
  const sources = ['zh-CN','zh-TW','en'].map(lang => {
    const source = text('i18n/' + lang + '.js');
    vm.runInNewContext(source, { I18N: { define: (key, values) => { dictionaries[key] = values; } } });
    if (!dictionaries[lang]) throw Error('Missing dictionary: ' + lang);
    return source;
  });
  sources.push(text('i18n/errors.js')); // loaded with the same version by i18n.js
  return { dictionaries, hash: version(sources.join('\n')) };
}

function asset(url) {
  if (!url.startsWith('/') || url.startsWith('//')) throw Error('Expected local asset: ' + url);
  const path = resolve(root, '.' + url.split(/[?#]/)[0]);
  if (!path.startsWith(resolve(root) + sep) || !existsSync(path)) throw Error('Missing local asset: ' + url);
}

export function thumbnail(url) {
  if (!/\.webp(?:\?.*)?$/.test(url)) throw Error('Expected WebP image: ' + url);
  return url.replace(/\.webp(?=\?|$)/, '-small.webp');
}

// Both the homepage and the shelf read the same device and sign-in requirements.
export function playInfo({play, id}) {
  const {input, access, pair} = play || {};
  if (![undefined,'basic','touch','keyboard','desktop','text'].includes(input) ||
      !['guest','site','practice','market'].includes(access) ||
      ![undefined,'online','local'].includes(pair)) throw Error('Unknown play requirements: '+id);
  const labels = [input && 'games.input.'+input, 'games.access.'+access, pair && 'games.pair.'+pair];
  const filters = [];
  if (input==='touch' || input==='basic') filters.push('touch');
  if (access==='guest' || access==='practice') filters.push('guest');
  if (pair) filters.push('pair');
  return {labels:labels.filter(Boolean), filters};
}

export function validateCatalog(games, dictionaries) {
  const seen = new Set(), orders = new Set(), featured = new Set();
  for (const game of games) {
    const {id, order, title, summary, description, note, shots, actions, updates, badges, feature, shell} = game;
    if (!/^[a-z0-9-]+$/.test(id) || seen.has(id)) throw Error('Invalid or duplicate game: ' + id);
    if (!Number.isFinite(order) || orders.has(order)) throw Error('Invalid catalog order: ' + id);
    seen.add(id); orders.add(order);
    if (!shots.length || !actions.length || !updates.length) throw Error('Incomplete card: ' + id);
    if (feature) {
      if (featured.has(feature.position)) throw Error('Duplicate feature order: ' + id);
      featured.add(feature.position);
      asset(feature.image);
    }
    if (shell) {
      if (typeof shell.saves !== 'boolean' || typeof shell.leaderboard !== 'boolean') throw Error('Missing integration settings: ' + id);
      asset('/games/' + id + '/index.html');
    }
    const labels = [title, summary, description, note, ...playInfo(game).labels];
    for (const shot of shots) {
      asset(shot.image);
      asset(thumbnail(shot.image));
      labels.push(shot.caption);
    }
    for (const action of actions) {
      // The game service owns this complete path. Never bundle a fallback engine here.
      const externalService = id === 'tank-arena' && /^\/games\/tank-arena\/(?:#(?:league|lab))?$/.test(action.href);
      if (action.href.startsWith('/')) {
        if (!externalService) asset(action.href);
      } else if (!action.href.startsWith('https://')) throw Error('Invalid game URL: ' + id);
      labels.push(action.label);
    }
    for (const badge of badges) {
      if (badge.style && !['b','g','y'].includes(badge.style)) throw Error('Unknown badge: ' + id);
      labels.push(badge.label);
    }
    updates.forEach((date, index) => {
      if (!/^\d{4}-\d\d-\d\d$/.test(date) || (index && updates[index-1] <= date)) throw Error('Invalid update order: ' + id);
      labels.push(`games.changes.${id}.${date}.title`, `games.changes.${id}.${date}.text`);
    });
    for (const label of labels) {
      if (!label) throw Error('Missing label: ' + id);
      if (!label.startsWith('games.')) continue; // Untranslated names like Three.js.
      for (const [lang, dict] of Object.entries(dictionaries)) {
        if (!dict[label]) throw Error(`${lang} is missing ${label} in ${id}`);
      }
    }
  }
  const legacy = games.filter(game => game.legacyMigration);
  if (legacy.length !== 1 || !legacy[0].shell?.saves) throw Error('Expected one legacy save migration target');
}
