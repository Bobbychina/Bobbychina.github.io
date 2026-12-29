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

  // The static site has no account service. In the three legacy games a
  // previous session could still try to sync a save without a click.
  var oldGame = /^\/games\/(?:vampire-survivors|zombie-survival|racing3d)\//.test(location.pathname);
  if (/^\/games\/(?:racing3d|vampire-survivors)\//.test(location.pathname)) {
    window.DSHAccount = Object.freeze({
      current: function () { return null; },
      currentUid: function () { return ''; },
      sessionToken: function () { return ''; }
    });
  }
  var originalFetch = window.fetch;
  window.fetch = function (input, options) {
    var url = new URL(input instanceof Request ? input.url : input, location.href);
    var session = url.origin === location.origin && url.pathname.startsWith('/api/auth/identity/');
    if (oldGame && url.origin !== location.origin) {
      // A saved racing rival needs the public ghost as well as the score table.
      if (url.origin === 'https://dsh-oauth-relay.bobby-minecraft.workers.dev' &&
          ['/api/score','/api/ghost'].includes(url.pathname) && (options?.method || input?.method || 'GET') === 'GET') {
        return originalFetch.call(window, url.href, {credentials:'omit', signal:options?.signal});
      }
      if (url.protocol === 'http:' || url.protocol === 'https:') session = true;
    }
    if (session) {
      return Promise.resolve(new Response(JSON.stringify({message:'Use the main site for cloud accounts'}),
        {status:401,headers:{'content-type':'application/json'}}));
    }
    return originalFetch.call(window, input, options);
  };

  function loginURL() {
    var path = location.pathname;
    var lang = new URLSearchParams(location.search).get('lang');
    if (['zh-CN','zh-TW','en'].includes(lang)) path += '?lang=' + lang;
    if (/^#[a-z0-9_-]{1,64}$/i.test(location.hash)) path += location.hash;
    return main + '/login/?next=' + encodeURIComponent(path);
  }
  // Legacy controls are created at different times, sometimes after opening a menu.
  function openAccount(event) {
    var button = event.target.closest?.('#btn-acct, [data-mirror-login], .lb-link, button[onclick*="V4Account.open("]');
    if (!button) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    location.assign(loginURL());
  }
  if (location.pathname.startsWith('/games/')) document.addEventListener('click',openAccount,true);

  document.addEventListener('DOMContentLoaded', function () {
    var login = location.pathname.startsWith('/games/') && loginURL();
    if (login && window.SiteAuth) {
      window.SiteAuth.signIn = async function () {
        var target = loginURL();
        location.assign(target);
        return target;
      };
      window.SiteAuth.signInPopup = window.SiteAuth.signIn;
    }
    var mirrorLogin = document.querySelector('[data-mirror-login]');
    if (mirrorLogin) mirrorLogin.href = login;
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
      if (mirrorLogin) mirrorLogin.textContent = en ? 'Sign in on the main site' : traditional ? '前往主站登入' : '前往主站登录';
      link.textContent = en ? 'Open the main site for articles, RSS and accounts →' : traditional ? '文章、訂閱與帳號請前往主站 →' : '文章、订阅与账号请前往主站 →';
    }
    translate();
    new MutationObserver(translate).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
    document.body.prepend(notice);
  });
}());
