/* bobbycn.cc 公共脚本：主题切换 + 登录态（2026-09-28）
 * 依赖 /assets/site.css。页面里放：
 *   <button class="iconbtn" id="btnTheme">☾ 深色</button>
 *   <span class="me" id="meBox" hidden><b id="meName"></b><button class="iconbtn" id="btnOut">退出</button></span>
 *   <a class="iconbtn" id="btnIn" href="/login/">登录</a>
 * 会话是域级 Cookie（Domain=.bobbycn.cc），所以所有子域共享同一份登录态。
 */
(function () {
    var KEY = 'site-theme';
    var saved = null;
    try { saved = localStorage.getItem(KEY); } catch (e) {}
    var theme = (saved === 'light' || saved === 'dark') ? saved : 'light';
    function apply(t) {
        document.documentElement.setAttribute('data-theme', t);
        var b = document.getElementById('btnTheme');
        if (b) I18N.bind(b, "textContent", function(){return t === 'dark' ? I18N.t("site.copy.e2ff2b4b22e4") : I18N.t("site.copy.71bca47baab4");});
    }
    apply(theme);
    if (window.I18N) I18N.onChange(function () { apply(theme); });
    var btn = document.getElementById('btnTheme');
    if (btn) btn.addEventListener('click', function () {
        theme = theme === 'dark' ? 'light' : 'dark';
        try { localStorage.setItem(KEY, theme); } catch (e) {}
        apply(theme);
    });

    function syncTheme() {
        var next;
        try { next = localStorage.getItem(KEY); } catch (e) { return; }
        theme = next === 'light' || next === 'dark' ? next : 'light';
        apply(theme);
    }
    window.addEventListener('storage', function (event) { if (event.key === KEY || event.key === null) syncTheme(); });
    window.addEventListener('pageshow', syncTheme);

    /** 顶栏私线入口：只在「站主 / 受邀账号」的登录态下出现，普通用户看不到 */
    function injectChatLink() {
        var actions = document.querySelector('.header-actions');
        if (!actions || document.getElementById('navChat')) return;
        var a = document.createElement('a');
        a.id = 'navChat';
        a.className = 'iconbtn';
        a.href = '/chat/';
        // 提示语可能还没进到当前页面的词典（词典按页缓存）：拿不到词条就退中文，别把 key 显示出来
        var label = function () {
            var key = 'chat.nav';
            var text = window.I18N && I18N.t ? I18N.t(key) : key;
            return text && text !== key ? text : '对话';
        };
        if (window.I18N && I18N.bind) I18N.bind(a, 'textContent', label);
        else a.textContent = label();
        var before = document.getElementById('btnIn') || null;
        if (before && before.parentNode === actions) actions.insertBefore(a, before);
        else actions.appendChild(a);
    }

    if (document.getElementById('about')) {
        function syncHomeTab() {
            const active = location.hash === '#about' ? 'nav.about' : 'nav.projects';
            for (const link of document.querySelectorAll('.site-header .tabs a[data-i18n]')) {
                const selected = link.dataset.i18n === active;
                link.classList.toggle('on', selected);
                if (selected) link.setAttribute('aria-current', active === 'nav.about' ? 'location' : 'page');
                else link.removeAttribute('aria-current');
            }
        }
        syncHomeTab();
        window.addEventListener('hashchange', syncHomeTab);
        window.addEventListener('pageshow', syncHomeTab);
    }

    var box = document.getElementById('meBox');
    var nameEl = document.getElementById('meName');
    var btnIn = document.getElementById('btnIn');
    var btnReg = document.getElementById('btnReg');
    // Never carry account forms, room codes or arbitrary query strings into login.
    if (btnIn && /^\/(?:games\/|resources\/|hosted\/|sponsor\/|posts\/(?:[\w-]+\/)?)?$/.test(location.pathname)) {
        function updateReturn() {
            const section = /^#[\w-]+$/.test(location.hash) && document.getElementById(location.hash.slice(1));
            const dest = location.pathname + (section ? location.hash : '');
            // The mirror runtime has already moved sign-in to the main origin.
            const main = 'https://bobbycn.cc';
            const prefix = location.origin !== main && btnIn.origin === main ? main : '';
            const query=dest === '/' ? '' : '?next=' + encodeURIComponent(dest);
            btnIn.href = prefix + '/login/' + query;
            if (btnReg) btnReg.href = prefix + '/register/' + query;
        }
        updateReturn();
        const returnKey='site.loginScroll';
        for (const control of [btnIn,btnReg]) control?.addEventListener('click',event=>{
            updateReturn();
            if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            try {
                sessionStorage.setItem(returnKey,JSON.stringify({path:location.pathname,y:scrollY,at:Date.now()}));
            } catch {}
        });
        window.addEventListener('pageshow',()=>{
            try {
                const last=JSON.parse(sessionStorage.getItem(returnKey));
                if (last?.path!==location.pathname) return;
                sessionStorage.removeItem(returnKey);
                if (location.hash || Date.now()-last.at>30*60_000 || !Number.isFinite(last.y)) return;
                requestAnimationFrame(()=>{ if (!scrollY) scrollTo(0,last.y); });
            } catch {}
        });
        window.addEventListener('hashchange',updateReturn);
        window.addEventListener('pageshow',updateReturn);
    }
    var identityCard = document.getElementById('identity');
    if (box || btnIn || identityCard) {
        window.endCookieSession = async function () {
            const {endCookieSession} = await import('./cookie-session.js?v=768f5f6d27f0');
            return endCookieSession();
        };
        var session = { state: 'loading', ready: null, user: null };
        window.SiteSession = session;
        session.ready = fetch('/api/auth/identity/me', { credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(12000) })
            .then(function (r) {
                if (r.status === 401) return null;
                if (!r.ok) throw Error('Session unavailable');
                return r.json();
            })
            .then(function (d) {
                if (d === null) { session.state = 'guest'; return null; }
                if (!d || !(d.id || d.email || d.sub)) throw Error('Invalid session');
                session.user = d;
                session.state = 'signed-in';
                if (nameEl) nameEl.textContent = d.username || d.name || String(d.email || '').split('@')[0];
                if (box) box.hidden = false;
                if (btnIn) btnIn.hidden = true;
                if (btnReg) btnReg.hidden = true;
                if (d.isOwner || d.role === 'subadmin') injectChatLink();
                return d;
            })
            .catch(function () { session.state = 'unavailable'; return null; });
        if (!(box || btnIn)) return; // Account center owns its explicit global sign-out action.
        var out = document.getElementById('btnOut');
        if (out) out.addEventListener('click', function () {
            if (typeof window.siteLogout === 'function') { window.siteLogout(); return; }
            window.endCookieSession().then(() => location.reload())
                .catch(() => window.alert('无法确认全站退出，请检查网络后重试。公用电脑请勿直接离开。'));
        });
    }
})();
