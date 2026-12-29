/* Shared only by generated static mirrors. Account cookies stay on the main site. */
(function () {
  'use strict';
  var main = 'https://bobbycn.cc';
  var dynamic = /^\/(?:login|register|account|reset-password|verify-email|posts|feed\.xml|resources|status|hosted|p2p|chat|stock|games\/tank-arena)(?:\/|$)/;
  function mainURL(path) { return main + path; }
  if (dynamic.test(location.pathname)) {
    location.replace(mainURL(location.pathname + location.search + location.hash));
    return;
  }

  // Keep session probes local. Never forward arbitrary requests or credentials.
  var originalFetch = window.fetch;
  window.fetch = function (input, options) {
    var url = new URL(input instanceof Request ? input.url : input, location.href);
    if (url.origin === location.origin && url.pathname.startsWith('/api/auth/identity/')) {
      return Promise.resolve(new Response(JSON.stringify({ message: 'Use the main site for cloud accounts' }),
        { status: 401, headers: { 'content-type': 'application/json' } }));
    }
    return originalFetch.call(window, input, options);
  };

  document.addEventListener('DOMContentLoaded', function () {
    // The old arcade also exposes a separate sign-in button. Its same-origin
    // authorization flow cannot finish on a static host.
    if (location.pathname.startsWith('/games/')) {
      var login = main + '/login/?next=' + encodeURIComponent(location.pathname);
      var enter = function () { location.assign(login); };
      var button = document.getElementById('btn-acct');
      if (button) button.addEventListener('click', function (event) {
        event.stopImmediatePropagation();
        enter();
      }, true);
      if (window.SiteAuth) {
        window.SiteAuth.signIn = async function () { enter(); return login; };
        window.SiteAuth.signInPopup = window.SiteAuth.signIn;
      }
    }
    document.querySelectorAll('a[href]').forEach(function (a) {
      var url = new URL(a.href, location.href);
      if (url.origin === location.origin && dynamic.test(url.pathname))
        a.href = url.pathname === '/login/' && !url.search && login
          ? login : mainURL(url.pathname + url.search + url.hash);
    });
    var notice = document.createElement('aside');
    notice.id = 'mirror-notice';
    notice.style.cssText = 'padding:10px 16px;background:#1d2530;color:#f4f4f4;font:14px/1.6 system-ui;text-align:center';
    var link = document.createElement('a');
    link.href = mainURL(location.pathname + location.search + location.hash);
    link.style.cssText = 'color:#c3ddff;text-decoration:underline';
    function translate() {
      var en = document.documentElement.lang === 'en';
      var traditional = /zh-(?:TW|HK)/i.test(document.documentElement.lang);
      notice.replaceChildren(document.createTextNode(en ? 'Static mirror · Play offline here. ' : traditional ? '靜態鏡像 · 可在這裡單機遊玩。' : '静态镜像 · 可在这里单机游玩。'), link);
      link.textContent = en ? 'Open the main site for articles, RSS and accounts →' : traditional ? '文章、訂閱與帳號請前往主站 →' : '文章、订阅与账号请前往主站 →';
    }
    translate();
    new MutationObserver(translate).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
    document.body.prepend(notice);
  });
}());
