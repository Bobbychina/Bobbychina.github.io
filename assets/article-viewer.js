// The article stays in place. Changing images replaces just the viewer's history entry.
export function mountViewer(article) {
  if (!window.HTMLDialogElement) return;
  const photos = [...article.querySelectorAll('img')].filter(n => !n.closest('a,button,code,pre'));
  if (!photos.length) return;
  const create = tag => document.createElement(tag);
  const dialog = create('dialog');
  dialog.className = 'reader-viewer';
  dialog.setAttribute('data-i18n-ignore', '');
  const controls = create('div');
  const status = create('span');
  status.setAttribute('role', 'status');
  const figure = create('figure');
  const caption = create('figcaption');
  const pan = create('div');
  pan.tabIndex = 0;
  figure.append(pan,caption);
  dialog.append(controls,figure);
  document.body.append(dialog);
  function action(name, text, click) {
    const button = create('button');
    button.type = 'button';
    button.dataset.photo = name;
    button.textContent = text;
    button.onclick = click;
    return button;
  }
  const prev = action('prev','←',()=>step(-1));
  const next = action('next','→',()=>step(1));
  const zoom = action('zoom','',toggleZoom);
  const close = action('close','×',dismiss);
  controls.append(prev,status,next,zoom,close);
  prev.hidden = next.hidden = photos.length === 1;
  const openers = photos.map((image, index) => {
    const button = action('open','',()=>{
      const state = { ...history.state, readerPhoto:{ index, from:index } };
      history.pushState(state, '');
      show(state.readerPhoto);
    });
    image.replaceWith(button);
    button.append(image);
    button.setAttribute('aria-haspopup','dialog');
    return button;
  });
  let enlarged = false;
  let returning = false;
  let opener;
  function describe(image) {
    const label = image.alt.trim();
    return /^(image|图片|圖片)$/i.test(label) ? '' : label;
  }
  function labels() {
    const title = I18N.t('blog.photoOpen');
    dialog.setAttribute('aria-label',title);
    prev.setAttribute('aria-label',I18N.t('blog.photoPrevious'));
    next.setAttribute('aria-label',I18N.t('blog.photoNext'));
    close.setAttribute('aria-label',I18N.t('blog.photoClose'));
    zoom.textContent = I18N.t(enlarged ? 'blog.photoFit' : 'blog.photoZoom');
    zoom.setAttribute('aria-pressed',String(enlarged));
    openers.forEach((button, i) => button.setAttribute('aria-label',
      [title, i+1, describe(photos[i])].filter(Boolean).join(' ')));
  }
  function show({index,from}) {
    opener = openers[from];
    const source = photos[index];
    const image = source.cloneNode();
    image.loading = 'eager';
    zoom.disabled = true;
    image.alt = I18N.t('blog.photoUnavailable');
    image.onload = () => {
      if (image.parentElement !== pan) return;
      image.alt = '';
      zoom.disabled = false;
    };
    pan.replaceChildren(image);
    caption.textContent = describe(source);
    caption.hidden = !caption.textContent;
    status.textContent = (index+1)+' / '+photos.length;
    enlarged = false;
    pan.classList.remove('zoomed');
    pan.scrollTo(0,0);
    labels();
    if (!dialog.open) {
      dialog.showModal();
      close.focus({preventScroll:true});
    }
  }
  function toggleZoom() {
    if (zoom.disabled) return;
    const image = pan.firstElementChild;
    if (!enlarged) image.style.width = Math.max(image.naturalWidth, image.clientWidth*2)+'px';
    else image.style.removeProperty('width');
    enlarged = !enlarged;
    pan.classList.toggle('zoomed',enlarged);
    labels();
  }
  function step(by) {
    const current = history.state?.readerPhoto;
    if (!current || returning) return;
    const index = (current.index + by + photos.length) % photos.length;
    const entry = { ...current,index };
    history.replaceState({ ...history.state,readerPhoto:entry },'');
    show(entry);
  }
  function dismiss() {
    if (returning || !dialog.open) return;
    returning = true;
    history.back();
  }
  function sync() {
    returning = false;
    const entry = history.state?.readerPhoto;
    if (photos[entry?.index] && openers[entry.from]) return show(entry);
    if (!dialog.open) return;
    dialog.close();
    pan.replaceChildren();
    opener.focus({preventScroll:true});
  }
  dialog.addEventListener('cancel',e=>{ e.preventDefault(); dismiss(); });
  dialog.addEventListener('keydown',e=>{
    if (e.altKey || e.metaKey || e.ctrlKey || e.target === pan && enlarged) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      step(e.key === 'ArrowLeft' ? -1 : 1);
    }
  });
  pan.onclick = e => { if (e.target === pan.firstElementChild) toggleZoom(); };
  window.addEventListener('popstate',sync);
  I18N.onChange(labels);
  labels();
  sync();
}
