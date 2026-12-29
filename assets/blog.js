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
 *   POST /api/blog/comments        {slug,body,author,requestId?,cfToken} → {comment}（401 = 没登录）
 *
 * 安全：评论一律用 textContent 渲染，绝不拼 innerHTML —— 后端存的是原文（没做 HTML 转义）。
 */
(function () {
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
    return fetch(url, { credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(12000) }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    });
  }
  function postJSON(url, data) {
    return fetch(url, {
      method: 'POST', credentials: 'same-origin', signal: AbortSignal.timeout(20000),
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
      a.href = h.closest('#comments') ? '#comments' : '#' + h.id;
      toc.appendChild(a);
    }
  }

  /* ───────────── 评论 ───────────── */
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

  async function identify() {
    const reply = await fetch('/api/auth/identity/me', {
      credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(12000)
    });
    if (reply.status === 401) return null;
    if (!reply.ok) throw Error('Account unavailable');
    const user=await reply.json();
    if (!user?.id) throw Error('Invalid account');
    return user;
  }

  async function initForm(holder, reload, initial = true) {
    const loginUrl='/login/?next='+encodeURIComponent(location.pathname+'#comments');
    try {
      const session=initial && window.SiteSession;
      const user=session ? await session.ready : await identify();
      if (session && session.state==='unavailable') throw Error('Account unavailable');
      if (!user) {
        const p=el('p','cmt-login'), link=el('a');
        link.href=loginUrl;
        I18N.bind(link,'textContent',()=>I18N.t('games.login.do'));
        p.append(link);
        holder.replaceChildren(p);
        return;
      }
      if (!user.id) throw Error('Invalid account');
      const {mountCommentForm}=await import('/assets/comment-form.js?v=a6684abb98db');
      mountCommentForm(holder,{el,user,identify,loginUrl,slug,reload,
        post:payload=>postJSON(API+'/comments',payload)});
    } catch {
      const info=el('p','cmt-account'), retry=el('button','btn');
      retry.id='cmt-account-retry';
      retry.type='button';
      I18N.bind(info,'textContent',()=>I18N.t('blog.commentService'));
      I18N.bind(retry,'textContent',()=>I18N.t('home.posts.retry'));
      retry.onclick=()=>{retry.disabled=true; initForm(holder,reload,false);};
      holder.replaceChildren(info,retry);
    }
  }

  // An insertion or removal can move the offset while "more" is open.
  // Re-read the requested window once, preserving the visible list on failure.
  async function commentsWindow(previous,knownTotal,current) {
    const target=previous.length+50;
    let rows=previous.slice(), expected=knownTotal;
    let restarted=false;
    while (current()) {
      const skip=rows.length;
      const data=await getJSON(API+'/comments?slug='+encodeURIComponent(slug)+'&take=50&skip='+skip);
      if (!Number.isSafeInteger(data?.total) || data.total<0 || !Array.isArray(data.comments) ||
          (data.slug!=null && data.slug!==slug) ||
          data.comments.some(c=>!c?.id || typeof c.body!=='string'))
        throw Error('Invalid comments');
      const next=rows.concat(data.comments);
      if ((skip && data.total!==expected) || new Set(next.map(c=>c.id)).size!==next.length) {
        if (restarted) throw Error('Comment list changed again');
        rows=[];
        restarted=true;
        continue;
      }
      expected=data.total;
      if (next.length>expected || (!data.comments.length && skip<expected)) throw Error('Invalid page');
      if (next.length>=Math.min(target,expected)) return {list:next,total:expected};
      rows=next;
    }
  }

  function initComments() {
    const box=$('#cmt-list'), holder=$('#cmt-form');
    if (!box || !slug) return;
    const more=el('button','btn');
    more.type='button';
    more.id='cmt-more';
    more.hidden=true;
    box.after(more);
    let sequence=0, records=[], total=0, offset=0, failed=false;
    function counts() {
      const heading=$('#comments h3');
      for(const node of [$('#pc'),$('#cmt-count')]) if(node) node.textContent=total;
      const link=$('#toc a[href="#comments"]');
      if(link && heading) link.textContent=heading.textContent.trim();
      more.hidden=!failed && offset>=total;
      more.textContent=failed?I18N.t('home.posts.retry'):
        I18N.t('blog.commentsMore',{count:Math.min(50,Math.max(0,total-offset))});
    }
    async function read(append=false) {
      const request=++sequence;
      more.disabled=true;
      try {
        const data=await commentsWindow(append?records:[],total,()=>request===sequence);
        if (request!==sequence) return;
        records=data.list;
        total=data.total;
        offset=records.length;
        failed=false;
        renderComments(records,box);
      } catch {
        if (request!==sequence) return;
        failed=true;
        if (!append) {
          offset=0;
          renderComments.cached=null;
          box.replaceChildren(el('p','empty',I18N.t('site.copy.500e9051d863')));
        }
      } finally {
        if(request===sequence){counts();more.disabled=false;}
      }
    }
    more.onclick=()=>read(offset>0);
    I18N.onChange(counts);
    read();
    if(holder) initForm(holder,()=>read());
  }

  function init() {
    initViews();
    if (slug) { initToc(); initComments(); }
    const style = el('link');
    style.rel = 'stylesheet';
    style.href = '/assets/reader.css?v=5e430f185475';
    const article = $('#post article');
    if (article?.querySelector('img')) style.onload = async () => {
      try {
        const {mountViewer} = await import('/assets/article-viewer.js?v=888c117babba');
        mountViewer(article);
      } catch { /* Leave the article's original images readable offline. */ }
    };
    document.head.append(style);
  }
  I18N.onChange(function () {
    if (renderComments.cached) renderComments(renderComments.cached.list, renderComments.cached.box);
  });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
