'use strict';

(() => {
  const target = document.querySelector('[data-latest-posts]');
  if (!target) return;

  const latestDate = document.querySelector('[data-latest-date]');
  function showDate(date) {
    if (!latestDate) return;
    latestDate.hidden = !date;
    latestDate.textContent = date || '';
    if (date) latestDate.dateTime = date;
    else latestDate.removeAttribute('datetime');
  }

  function row(item) {
    const title = typeof item?.title === 'string' && item.title.trim();
    if (!title || typeof item.slug !== 'string' || !/^[A-Za-z0-9_-]+$/.test(item.slug)) return;
    const a = document.createElement('a');
    a.href = '/posts/' + item.slug + '/';
    a.className = 'writing-row';
    const info = document.createElement('div');
    const heading = document.createElement('h3');
    heading.textContent = title;
    info.append(heading);
    if (typeof item.date === 'string' && /^\d{4}-\d\d-\d\d$/.test(item.date)) {
      const date = document.createElement('time');
      date.dateTime = date.textContent = item.date;
      info.append(date);
    }
    const summary = typeof item.summary === 'string' && item.summary.trim();
    if (summary && summary !== title && summary !== '同标题') {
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
  let state = '';
  function showNotice() {
    if (!state) return;
    showDate();
    const p = document.createElement('p');
    p.setAttribute('role','status');
    p.textContent = I18N.t('home.posts.'+state);
    if (state === 'error') {
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.textContent = I18N.t('home.posts.retry');
      retry.onclick = () => { retry.disabled = true; update(); };
      p.append(' ',retry);
    }
    target.replaceChildren(p);
  }
  window.I18N?.onChange(showNotice);
  async function update() {
    const id = ++generation;
    const rows = [];
    try {
      const res = await fetch('/posts/latest.json', { cache: 'no-store', credentials: 'omit',
        redirect: 'error', signal: AbortSignal.timeout(8000) });
      if (!res.ok) throw Error('Index unavailable');
      const posts = await res.json();
      if (!Array.isArray(posts)) throw Error('Invalid index');
      for (const item of posts) {
        const entry = row(item);
        if (entry) rows.push(entry);
        if (rows.length === 3) break;
      }
      if (posts.length && !rows.length) throw Error('Invalid entries');
    } catch {
      // Do not show a potentially withdrawn article from an earlier response.
      if (generation === id) { state='error'; showNotice(); }
      return;
    }
    if (generation !== id) return;
    state = rows.length ? '' : 'empty';
    if (state) showNotice();
    else {
      showDate(rows[0].querySelector('time')?.dateTime);
      target.replaceChildren(...rows);
    }
  }
  update();
  window.addEventListener('pageshow', event => { if (event.persisted) update(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) update(); });
})();
