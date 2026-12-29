// One return path for the login, registration and email completion screens.
// Keep the original OAuth query intact, but never persist it in browser storage.
// The market asks the existing same-origin controller to reopen its sign-in screen.
// This is one fixed destination, with no account data or opaque query to persist.
const marketReturn='/api/auth/identity/game-return?origin='+encodeURIComponent('https://game.bobbycn.cc');
function destination(raw) {
  if (raw===marketReturn) return marketReturn;
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || /[\\\u0000-\u001f]/.test(raw)) return '/';
  const url=new URL(raw,location.origin);
  const path=url.pathname;
  if (url.origin!==location.origin || path.startsWith('//')) return '/';
  if (path!=='/' && !/^\/(?:api\/auth\/identity\/oauth|games|admin|secret|account|chat|posts|resources|hosted|sponsor|lexicon-arena|stock|status)(?:\/|$)/.test(path)) return '/';
  return path+url.search+url.hash;
}

function rememberable(path) {
  if (path===marketReturn) return true;
  return /^\/(?:(?:posts|games)\/(?:[\w-]+\/)?|(?:resources|account|sponsor|hosted|chat|lexicon-arena|stock|status)\/)(?:#[\w-]+)?$/.test(path);
}
function saved(kind) {
  try {
    const record=JSON.parse(sessionStorage.getItem('auth.return.'+kind));
    const age=Date.now()-record?.at;
    if (age>=0 && age<30*60_000 && rememberable(record?.path)) return record.path;
  } catch {}
  return '/';
}

export function returnPath(kind) {
  const incoming=new URLSearchParams(location.search).get('next');
  const next=destination(incoming ?? (kind ? saved(kind) : '/'));
  const link=path=>path+(next==='/'?'':'?next='+encodeURIComponent(next));
  for (const el of document.querySelectorAll('.card a[href="/login/"],.card a[href="/register/"]'))
    el.href=link(el.getAttribute('href'));
  const subtitle=document.querySelector('.card .sub');
  const canResume=next!=='/' && (!next.startsWith('/api/') || next===marketReturn);
  if (!kind && subtitle && canResume) {
    const key=next.startsWith('/posts/') && next.endsWith('#comments')?'auth.backToComments':
      next==='/games/tank-arena/#lab'?'auth.backToLab':next.startsWith('/resources/')?'auth.backToResources':'auth.backToPage';
    I18N.bind(subtitle,'textContent',()=>I18N.t(key));
  }
  function remember(flow) {
    try {
      const key='auth.return.'+flow;
      sessionStorage.removeItem(key);
      if (rememberable(next)) sessionStorage.setItem(key,JSON.stringify({path:next,at:Date.now()}));
    } catch {}
  }
  function finish() {
    try { sessionStorage.removeItem('auth.return.'+kind); } catch {}
  }
  return {next,link,remember,finish,canResume};
}
