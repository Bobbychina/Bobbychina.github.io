(() => {
  const dialog = document.getElementById('game-preview');
  if (typeof dialog.showModal !== 'function') return;

  const grid = document.getElementById('game-shelf');
  const mount = dialog.querySelector('.preview-mount');
  const closeButton = dialog.querySelector('.preview-close');
  const index = document.querySelector('.game-index');
  const views = dialog.querySelectorAll('.preview-views a');
  const suffix = '-changelog';
  let current = null;
  let opener = null;
  let shot = 0;

  // Storage contains catalog IDs only. Every destination comes from the built
  // card, including when its detail has moved into the preview dialog.
  const launches = new Map([...grid.querySelectorAll('a[data-launch]')].map(a => [a.dataset.launch, a]));
  const favoriteButtons = [...grid.querySelectorAll('[data-favorite]')];
  const keys = {favorites:'hall.favorites',recents:'hall.recents'};
  const saved = {};
  const t = key => I18N.t('games.store.'+key);
  function read(group) {
    try {
      const ids = JSON.parse(localStorage.getItem(keys[group]));
      if (Array.isArray(ids)) return [...new Set(ids)].filter(id => launches.has(id)).slice(0,group==='recents'?6:launches.size);
    } catch {}
    return [];
  }
  function shortcuts(group) {
    const row = document.getElementById(group);
    row.hidden = !saved[group].length;
    row.querySelector('div').replaceChildren(...saved[group].map(id => {
      const a = launches.get(id).cloneNode(false);
      a.removeAttribute('class');
      a.removeAttribute('data-i18n');
      a.textContent = document.getElementById(id+'-title').textContent;
      return a;
    }));
    if (group!=='favorites') return;
    for (const button of favoriteButtons) {
      const active = saved.favorites.includes(button.dataset.favorite);
      button.hidden = false;
      button.setAttribute('aria-pressed',String(active));
      button.textContent = t(active?'unfavorite':'favorite');
    }
  }
  function write(group,ids) {
    saved[group]=ids;
    let stored=true;
    try { localStorage.setItem(keys[group],JSON.stringify(ids)); } catch { stored=false; }
    shortcuts(group);
    return stored;
  }
  function restore() {
    for (const group of Object.keys(keys)) {
      saved[group]=read(group);
      shortcuts(group);
    }
  }
  function opened(event) {
    if (event.defaultPrevented || (event.type==='auxclick' && event.button!==1)) return;
    const id = event.target.closest('a[data-launch]')?.dataset.launch;
    if (!launches.has(id)) return;
    // Do not detach an activated link before the browser follows it.
    const next = [id,...saved.recents.filter(value => value!==id)].slice(0,6);
    saved.recents=next;
    try { localStorage.setItem(keys.recents,JSON.stringify(next)); } catch {}
    setTimeout(()=>shortcuts('recents'),0);
  }
  document.addEventListener('click',opened);
  document.addEventListener('auxclick',opened);
  document.getElementById('clear-recent').onclick = () => write('recents',[]);
  for (const button of favoriteButtons) button.onclick=()=>{
    const id=button.dataset.favorite;
    const ids=saved.favorites;
    const stored=write('favorites',ids.includes(id)?ids.filter(value=>value!==id):[id,...ids]);
    if (!stored) button.textContent+=' · '+t('localOnly');
  };
  restore();
  window.addEventListener('storage',event=>{if (event.key===null || Object.values(keys).includes(event.key)) restore();});
  window.addEventListener('pageshow',event=>{if(event.persisted) restore();});
  I18N.onChange(()=>{ shortcuts('favorites'); shortcuts('recents'); });

  // The same HTML supplies the native anchor fallback and the modal detail page.
  function selectShot(number) {
    const choices = [...mount.querySelectorAll('.shot-choice')];
    const selected = choices[number];
    if (!selected) return;
    shot = number;
    const picture = mount.querySelector('.shot-full');
    const label = selected.querySelector('span').textContent;
    picture.href = selected.href;
    const image = picture.querySelector('img');
    image.src = selected.href;
    image.alt = label;
    for (const item of choices) {
      if (item === selected) item.setAttribute('aria-current', 'true');
      else item.removeAttribute('aria-current');
    }
  }

  function restoreDetail() {
    if (!current) return;
    current.appendChild(mount.firstElementChild);
    current = null;
  }

  function show(card, changes) {
    const switchingGame = card !== current;
    if (switchingGame) {
      restoreDetail();
      current = card;
      mount.appendChild(card.querySelector('.store-detail'));
      dialog.setAttribute('aria-labelledby', card.id + '-title');
      selectShot(0);
    }
    dialog.classList.toggle('show-history', changes);
    for (const link of views) {
      const historyView = link.dataset.view === 'changes';
      link.hash = card.id + (historyView ? suffix : '');
      if (changes === historyView) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    if (!dialog.open) dialog.showModal();
    document.documentElement.classList.add('preview-open');
    if (switchingGame) closeButton.focus({preventScroll:true});
    dialog.scrollTop = 0;
  }

  function sync() {
    const hash = location.hash.slice(1);
    const changes = hash.endsWith(suffix);
    const card = document.getElementById(changes ? hash.slice(0, -suffix.length) : hash);
    if (card && grid.contains(card) && card.matches('.game[id]')) {
      show(card, changes);
    } else if (dialog.open) {
      dialog.close();
      restoreDetail();
      document.documentElement.classList.remove('preview-open');
      if (opener && opener.isConnected) opener.focus({preventScroll:true});
      opener = null;
    }
  }

  function dismiss() {
    if (history.state?.gamePreviewEntry) {
      history.back();
    } else {
      const card = current;
      history.replaceState(history.state, '', location.pathname + location.search);
      sync();
      card?.querySelector('.store-open')?.focus({preventScroll:true});
    }
  }

  for (const link of document.querySelectorAll('.hall-print, #game-index-links a, .store-open, .store-log-link')) {
    link.addEventListener('click', event => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      opener = link;
      if (location.hash !== link.hash) {
        history.pushState({...history.state, gamePreviewEntry:true}, '', link.hash);
      }
      sync();
    });
  }
  // Both views share one browser history entry. Back closes the preview.
  for (const link of views) {
    link.addEventListener('click', event => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      history.replaceState(history.state, '', link.hash);
      sync();
    });
  }
  index.open = Boolean(history.state?.gameIndexOpen);
  index.addEventListener('toggle', () => {
    history.replaceState({...history.state, gameIndexOpen:index.open}, '');
  });
  closeButton.addEventListener('click', dismiss);
  dialog.addEventListener('cancel', event => { event.preventDefault(); dismiss(); });
  dialog.addEventListener('click', event => {
    const choice = event.target.closest('.shot-choice');
    if (!choice || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    selectShot([...mount.querySelectorAll('.shot-choice')].indexOf(choice));
  });
  window.addEventListener('hashchange', sync);
  window.addEventListener('popstate', sync);
  window.addEventListener('pageshow', sync);
  window.I18N?.onChange(() => { if (current) selectShot(shot); });
  document.documentElement.classList.add('store-ready');
  sync();
})();
