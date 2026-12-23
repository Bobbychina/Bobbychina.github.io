'use strict';

(() => {
  const target = document.querySelector('[data-latest-posts]');
  if (!target) return;

  function row(item) {
    const title = item.querySelector('title')?.textContent.trim();
    const link = item.querySelector('link')?.textContent.trim();
    if (!title || !link) return;
    let url;
    try { url = new URL(link, 'https://bobbycn.cc'); } catch { return; }
    if (url.origin !== 'https://bobbycn.cc' || !/^\/posts\/[A-Za-z0-9_-]+\/$/.test(url.pathname)) return;
    const a = document.createElement('a');
    a.href = url.pathname;
    a.className = 'writing-row';
    const info = document.createElement('div');
    const heading = document.createElement('h3');
    heading.textContent = title;
    info.append(heading);
    const summary = item.querySelector('description')?.textContent.trim();
    if (summary) {
      const p = document.createElement('p');
      p.textContent = summary;
      info.append(p);
    }
    const arrow = document.createElement('span');
    arrow.setAttribute('aria-hidden', 'true');
    arrow.textContent = '→';
    a.append(info, arrow);
    return a;
  }

  let generation = 0;
  async function update() {
    const id = ++generation;
    const rows = [];
    try {
      const res = await fetch('/feed.xml', { cache: 'no-store', credentials: 'omit',
        redirect: 'error', signal: AbortSignal.timeout(8000) });
      if (!res.ok) throw Error('Feed unavailable');
      const xml = new DOMParser().parseFromString(await res.text(), 'application/xml');
      for (const item of xml.querySelectorAll('rss > channel > item')) {
        const entry = row(item);
        if (entry) rows.push(entry);
        if (rows.length === 3) break;
      }
    } catch {
      // The permanent link to /posts/ also works without JavaScript or RSS.
      rows.length = 0;
    }
    if (generation === id) target.replaceChildren(...rows);
  }
  update();
  window.addEventListener('pageshow', event => { if (event.persisted) update(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) update(); });
})();
