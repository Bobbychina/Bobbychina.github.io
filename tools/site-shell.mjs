// Shared online-game shell. Standalone game sources remain playable offline.
import { text, version } from './catalog.mjs';

export function injectSiteAuth(html, { saves = true } = {}) {
  // Enforce the online score contract before a standalone racing build overwrites the site.
  if (html.includes('id="cardBoard"') && html.includes('window.RACEGAME') &&
      (!html.includes('function onlineBoardReady(') || !html.includes('return onlineAfterRace();'))) {
    throw Error('Merge the track-specific board and upload retry in src/75_online.js before importing racing3d');
  }
  const eol = html.includes('\r\n') ? '\r\n' : '\n';
  html = html.replace(/\r\n/g, '\n');
  html = html.replace(/(src=["']\/)((?:mac-block|easter-egg)\.js)(?:\?v=[^"']*)?(?=["'])/g,
    (_,prefix,file)=>prefix+file+'?v='+version(text(file)));
  const shellScript = /<script\b[^>]*\bsrc=["']\/games\/(?:auth-config|site-auth|site-saves)\.js(?:\?[^"']*)?["'][^>]*>\s*<\/script>\s*/gi;
  const account = /<script\b[^>]*\bsrc=["']\/games\/account\.js(?:\?[^"']*)?["'][^>]*>\s*<\/script>/i;
  const existing = html.match(account);
  const defer = existing && /\bdefer\b/.test(existing[0]) ? ' defer' : '';
  const names = saves ? ['auth-config', 'site-auth', 'site-saves'] : ['auth-config', 'site-auth'];
  const tags = names.map(name => {
    const src = '/games/' + name + '.js';
    return '<script' + defer + ' src="' + src + '?v=' + version(text(src.slice(1))) + '"></script>';
  }).join('\n');
  const i18n = /<script\b[^>]*\bsrc=["']\/i18n\/i18n\.js(?:\?[^"']*)?["'][^>]*>\s*<\/script>\s*/gi;
  const lang = '<script src="/i18n/i18n.js?v=' + version(text('i18n/i18n.js')) + '"></script>';
  let cleaned = html.replace(shellScript, '').replace(i18n,'').replace(/<head>\s*/i, '<head>\n' + lang + '\n');
  if (!cleaned.includes('id="site-language"') && cleaned.includes('</body>')) cleaned = cleaned.replace('</body>', '<aside id="site-language" data-i18n-switch aria-label="Language" data-i18n-attr="aria-label:common.language" style="position:fixed;right:12px;bottom:12px;z-index:10000;padding:6px;background:var(--bg,#121110);border-radius:8px"></aside>\n</body>');
  cleaned = cleaned.replace('<aside id="site-language" data-i18n-switch aria-label="Language" style=',
    '<aside id="site-language" data-i18n-switch aria-label="Language" data-i18n-attr="aria-label:common.language" style=');
  if (existing) {
    const updated = existing[0].replace(/\/games\/account\.js(?:\?[^"']*)?/,
      '/games/account.js?v=' + version(text('games/account.js')));
    cleaned = cleaned.replace(account, tags + '\n' + updated);
  } else {
    if (!cleaned.includes('</head>')) throw new Error('Game page has no </head>');
    cleaned = cleaned.replace('</head>', tags + '\n</head>');
  }
  return cleaned.replaceAll('\n', eol);
}
