/* 博客的浏览量 + 评论区（2026-09-29）
 *
 * 为什么单独一个文件、而不是塞进 build.mjs 的内联脚本：
 *   · 文章页是静态产物，脚本要能改完立即生效而不用重建全站（走 /assets/blog.js?v=…，?v 变了 CF 才会重新取）；
 *   · 这一份同时服务「文章页」和「文章列表页」两种页面，靠 body 上的 data-* 区分。
 *
 * 契约（后端见 backend/src/modules/blog-public）：
 *   POST /api/blog/view            {slug}            → {slug, views}
 *   GET  /api/blog/views?slugs=a,b                   → {views:{a:1,b:2}}
 *   GET  /api/blog/comments?slug=…                   → {total, comments:[{id,author,body,createdAt}]}
 *   POST /api/blog/comments        {slug,body,author,cfToken} → {comment}（401 = 没登录）
 *
 * 安全：评论一律用 textContent 渲染，绝不拼 innerHTML —— 后端存的是原文（没做 HTML 转义）。
 */
(function () {
  var SK = '0x4AAAAAAFG_gA9qpBv-0gsz';         // Turnstile site key（公开值）
  var API = '/api/blog';
  var body = document.body;
  var slug = body.getAttribute('data-slug') || '';
  var isList = body.getAttribute('data-bloglist') === '1';

  function $(sel, root) { return (root || document).querySelector(sel); }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function fmt(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return I18N.date(d,{year:'numeric',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'});
  }
  function getJSON(url) {
    return fetch(url, { credentials: 'same-origin' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    });
  }
  function postJSON(url, data) {
    return fetch(url, {
      method: 'POST', credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(data),
    }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { status: r.status, ok: r.ok, data: d }; }); });
  }

  /* ───────────── 浏览量 ───────────── */
  function initViews() {
    if (isList) {
      var spans = document.querySelectorAll('[data-pv]');
      var slugs = [];
      for (var i = 0; i < spans.length; i++) {
        var s = spans[i].getAttribute('data-pv');
        if (s && slugs.indexOf(s) < 0) slugs.push(s);
      }
      if (!slugs.length) return;
      getJSON(API + '/views?slugs=' + encodeURIComponent(slugs.join(',')))
        .then(function (d) {
          var v = (d && d.views) || {};
          for (var j = 0; j < spans.length; j++) {
            var k = spans[j].getAttribute('data-pv');
            var n = v[k];
            (function (span, count) {
              I18N.bind(span, 'textContent', function () { return count ? I18N.t('blog.views',{count:I18N.number(count)}) : ''; });
            })(spans[j], n);
          }
        })
        .catch(function () { /* 计数挂了不影响读文章，静默 */ });
      return;
    }
    if (!slug) return;
    var pv = $('#pv'), pc = $('#pc');
    postJSON(API + '/view', { slug: slug })
      .then(function (r) {
        if (pv && r.data && typeof r.data.views === 'number') pv.textContent = r.data.views;
      })
      .catch(function () {});
    if (pc) pc.textContent = '';   // 评论数在评论加载完后填
  }

  /* ───────────── 目录（侧栏） ───────────── */
  function initToc() {
    var toc = $('#toc');
    if (!toc) return;
    var hs = document.querySelectorAll('#post h2, #post h3');
    if (!hs.length) { toc.parentNode.hidden = true; return; }
    for (var i = 0; i < hs.length; i++) {
      var h = hs[i];
      if (!h.id) h.id = 'h-' + i;
      var a = el('a', h.tagName === 'H3' ? 'lv3' : '', h.textContent.trim());
      a.href = '#' + h.id;
      toc.appendChild(a);
    }
  }

  /* ───────────── 评论 ───────────── */
  var tsWidget = null, tsLoading = false;

  function loadTurnstile(cb) {
    if (window.turnstile) { cb(); return; }
    if (tsLoading) { setTimeout(function () { loadTurnstile(cb); }, 300); return; }
    tsLoading = true;
    var s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    s.async = true; s.defer = true;
    s.onload = function () { cb(); };
    document.head.appendChild(s);
  }

  function renderComments(list, box) {
    renderComments.cached = { list:list, box:box };
    box.textContent = '';
    if (!list.length) { box.appendChild(el('p', 'empty', I18N.t("site.copy.3b9819c66a6d"))); return; }
    list.forEach(function (c) {
      var item = el('div', 'cmt');
      var head = el('div', 'cmt-head');
      head.appendChild(el('b', null, c.author));
      head.appendChild(el('span', 'when', fmt(c.createdAt)));
      item.appendChild(head);
      var b = el('div', 'cmt-body');
      var parts = String(c.body || '').split('\n');
      for (var i = 0; i < parts.length; i++) b.appendChild(el('p', null, parts[i] || ' '));
      item.appendChild(b);
      box.appendChild(item);
    });
  }

  function buildForm(container, reload) {
    var form = el('form', 'cmt-form');
    var name = el('input', 'cmt-name');
    name.type = 'text'; name.maxLength = 40; I18N.bind(name, "placeholder", function(){return I18N.t("site.copy.e8a8a9ff191b");});
    try { name.value = localStorage.getItem('bobbycn.cmt.name') || ''; } catch (e) {}
    var ta = el('textarea', 'cmt-text');
    ta.rows = 4; ta.maxLength = 2000; I18N.bind(ta, "placeholder", function(){return I18N.t("site.copy.1171ffa79cae");});
    var cf = el('div', 'cmt-cf');
    var row = el('div', 'cmt-row');
    var btn = el('button', 'cmt-send', I18N.t("site.copy.7e56509428cb"));
    btn.type = 'submit';
    var msg = el('span', 'cmt-msg', '');
    row.appendChild(btn); row.appendChild(msg);
    form.appendChild(name); form.appendChild(ta); form.appendChild(cf); form.appendChild(row);
    container.appendChild(form);
    function localizeForm() {
      name.placeholder = I18N.t('site.copy.e8a8a9ff191b');
      name.setAttribute('aria-label', name.placeholder);
      ta.placeholder = I18N.t('site.copy.1171ffa79cae');
      ta.setAttribute('aria-label', ta.placeholder);
      btn.textContent = I18N.t('site.copy.7e56509428cb');
    }
    localizeForm(); I18N.onChange(localizeForm);

    function ensureWidget() {
      if (tsWidget !== null || !window.turnstile) return;
      tsWidget = window.turnstile.render(cf, { sitekey: SK, action: 'comment', theme: 'dark', language: I18N.turnstileLanguage() });
    }
    loadTurnstile(ensureWidget);
    I18N.onChange(function () {
      if(window.turnstile && tsWidget !== null) { window.turnstile.remove(tsWidget); tsWidget=null; ensureWidget(); }
    });

    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var text = ta.value.trim();
      if (text.length < 1) { I18N.bind(msg, "textContent", function(){return I18N.t("site.copy.9ddcc549d251");}); msg.className = 'cmt-msg err'; return; }
      var token = '';
      try { token = (tsWidget !== null && window.turnstile) ? (window.turnstile.getResponse(tsWidget) || '') : ''; } catch (e) {}
      if (!token) { I18N.bind(msg, "textContent", function(){return I18N.t("site.copy.21a059099d9f");}); msg.className = 'cmt-msg err'; return; }
      btn.disabled = true; I18N.bind(msg, "textContent", function(){return I18N.t("site.copy.364970d8168c");}); msg.className = 'cmt-msg';
      try { localStorage.setItem('bobbycn.cmt.name', name.value.trim()); } catch (e) {}
      postJSON(API + '/comments', { slug: slug, body: text, author: name.value.trim(), cfToken: token })
        .then(function (r) {
          btn.disabled = false;
          if (r.ok) {
            ta.value = ''; I18N.bind(msg, "textContent", function(){return I18N.t("site.copy.49e9dbee1fa2");}); msg.className = 'cmt-msg ok';
            try { if (tsWidget !== null && window.turnstile) window.turnstile.reset(tsWidget); } catch (e) {}
            reload();
            return;
          }
          I18N.bind(msg,'textContent',function(){return I18N.error(r.data,r.status);});
          msg.className = 'cmt-msg err';
          try { if (tsWidget !== null && window.turnstile) window.turnstile.reset(tsWidget); } catch (e) {}
        })
        .catch(function () { btn.disabled = false; I18N.bind(msg, "textContent", function(){return I18N.t("site.copy.a47e6b8881b7");}); msg.className = 'cmt-msg err'; });
    });
  }

  function initComments() {
    var box = $('#cmt-list'), holder = $('#cmt-form');
    if (!box || !slug) return;
    var pc = $('#pc');

    function reload() {
      getJSON(API + '/comments?slug=' + encodeURIComponent(slug))
        .then(function (d) {
          var list = (d && d.comments) || [];
          renderComments(list, box);
          if (pc) pc.textContent = (d && d.total) || list.length;
          var n = $('#cmt-count');
          if (n) n.textContent = (d && d.total) || 0;
        })
        .catch(function () { box.textContent = ''; box.appendChild(el('p', 'empty', I18N.t("site.copy.500e9051d863"))); });
    }
    reload();

    // 登录态决定显示表单还是「登录后评论」
    var session = window.SiteSession ? window.SiteSession.ready : getJSON('/api/auth/identity/me');
    session.then(function (user) {
        if (!user) throw Error('No site session');
        buildForm(holder, reload);
      })
      .catch(function () {
        holder.textContent = '';
        var p = el('p', 'cmt-login');
        p.appendChild(document.createTextNode(I18N.t("site.copy.aa4bca30a79a")));
        var a = el('a', null, I18N.t("games.login.do"));
        var next = encodeURIComponent(location.pathname + '#comments');
        a.href = '/login/?next=' + next;
        p.appendChild(a);
        p.appendChild(document.createTextNode(I18N.t("site.copy.bb1174185722")));
        holder.appendChild(p);
      });
  }

  function init() {
    initViews();
    if (slug) { initToc(); initComments(); }
  }
  I18N.onChange(function () {
    if (renderComments.cached) renderComments(renderComments.cached.list, renderComments.cached.box);
    var p = document.querySelector('.cmt-login');
    if (p) {
      p.firstChild.textContent = I18N.t('site.copy.aa4bca30a79a');
      p.querySelector('a').textContent = I18N.t('games.login.do');
      p.lastChild.textContent = I18N.t('site.copy.bb1174185722');
    }
  });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
