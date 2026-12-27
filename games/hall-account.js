(function () {
  'use strict';
  var A = window.DSHAccount;
  var SA = window.SiteAuth;                                        /* 站点统一授权 SDK —— 站内游戏唯一的登录方式 */
  // This legacy migration panel manages only the original game's slots.
  var GAME = document.getElementById('acct').dataset.legacyGame;
  var HALL = 'bobbycn-games';
  var ov = document.getElementById('ov'), bd = document.getElementById('mo-bd'), ft = document.getElementById('mo-ft'),
      ti = document.getElementById('mo-title');
  var T = function (k, v) { return I18N.t(k, v); };   /* 面板是运行时拼的 HTML，i18n 的 DOM 扫描覆盖不到，所以全部走 T() */

  function esc(s) { return String(s == null ? '' : s).replace(/[<>&"]/g, function (c) { return { '<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;' }[c]; }); }

  // Dynamic account labels are rendered solely by refresh(), including after language changes.
  ['acct-who', 'acct-prov', 'btn-acct'].forEach(function (id) {
    var node = document.getElementById(id);
    node.removeAttribute('data-i18n');
    node.removeAttribute('data-i18n-html');
  });

  // Each panel has its own lifetime. Discard delayed callbacks from a closed or replaced panel.
  var generation = 0, opener = null, saveView = null, panelUid = null, reading = 0, busy = false;
  var deleteTarget = null;
  var closeButton = ov.querySelector('header [data-hall-action="close"]');
  function open_(title, body, footer) {
    generation++;
    deleteTarget = null;
    saveView = null;
    panelUid = A?.currentUid ? A.currentUid() : null;
    if (!ov.classList.contains('show')) opener = document.activeElement;
    ti.textContent = title;
    bd.innerHTML = body;
    ft.innerHTML = footer || '<button class="btn" data-hall-action="close">' + T('games.modal.close') + '</button>';
    ov.classList.add('show');
    ov.querySelector('.modal').scrollTop = 0;
    (bd.querySelector('input') || closeButton).focus({ preventScroll: true });
  }
  function closeAcct() {
    generation++;
    deleteTarget = null;
    saveView = null;
    panelUid = null;
    ov.classList.remove('show');
    bd.replaceChildren();
    ft.replaceChildren();
    refresh();
    if (opener && opener.isConnected) opener.focus({ preventScroll: true });
    opener = null;
  }
  function msg(text, err) {
    var m = bd.querySelector('.msg'); if (m) { m.textContent = text; m.className = 'msg ' + (err ? 'err' : 'ok'); }
  }
  function val(sel) { var e = bd.querySelector(sel); return e ? e.value.trim() : ''; }

  /* ---- 账号条 ---- */
  var siteUser = null, sessionUser = null, siteChecked = false;
  var linking = false, linkFailed = !A;
  function accountMismatch(grant) {
    var webId = sessionUser && (sessionUser.id || sessionUser.sub);
    var grantId = grant.user && (grant.user.sub || grant.user.id);
    var legacyId = A?.siteIdentity?.();
    return grant.signedIn && ((webId && grantId && String(webId) !== String(grantId)) ||
      (legacyId && grantId && String(legacyId) !== String(grantId)));
  }
  function linkHall() {
    if (!A || !sessionUser || !SA || !SA.status(HALL).signedIn || A.current() || linking || accountMismatch(SA.status(HALL))) return;
    linking = true; linkFailed = false; refresh();
    A.signInSite().then(function (r) {
      linkFailed = !r || !r.ok;
    }, function () { linkFailed = true; }).then(function () {
      linking = false; refresh();
    });
  }
  function siteLabel() {
    if (!siteUser) return '';
    if (siteUser.username) return siteUser.username;
    if (siteUser.name) return siteUser.name;
    var m = String(siteUser.email || '').split('@')[0];
    return m.length > 6 ? m.slice(0, 4) + '***' + m.slice(-2) : m;
  }
  function probeSite(cb) {
    if (siteChecked) return cb();
    function finish() { siteChecked = true; cb(); }
    var session = window.SiteSession ? window.SiteSession.ready : (SA ? SA.siteSession() : Promise.resolve(null));
    Promise.all([SA ? SA.ready() : Promise.resolve(), session]).then(function (results) {
      sessionUser = results[1];
      finish();
      linkHall();
    }, finish);
  }
  function refresh() {
    var u = A?.current();
    var who = document.getElementById('acct-who'), prov = document.getElementById('acct-prov'), btn = document.getElementById('btn-acct');
    var box = document.getElementById('acct');
    var site = SA ? SA.status(HALL) : { available: false, signedIn: false };
    siteUser = site.signedIn ? site.user : sessionUser;
    btn.disabled = false;
    if (!siteChecked) {
      who.textContent = T('games.acct.loading');
      prov.textContent = '';
      btn.textContent = T('games.acct.loading');
      btn.disabled = true;
      return;
    }
    if (!sessionUser && (site.signedIn || window.SiteSession?.state === 'unavailable')) {
      box.classList.remove('on');
      var unavailable = window.SiteSession?.state === 'unavailable';
      who.textContent = T(unavailable ? 'account.unavailable' : 'games.acct.detached');
      prov.textContent = '';
      btn.textContent = T(unavailable ? 'games.acct.retry' : 'games.acct.siteLogin');
      return;
    }
    if (accountMismatch(site)) {
      box.classList.remove('on');
      who.textContent = T('games.acct.mismatch');
      prov.textContent = '';
      btn.textContent = T('games.acct.signOut');
      return;
    }
    if (site.signedIn && u) {
      box.classList.add('on');
      who.innerHTML = T('games.acct.logged', { name: esc(siteLabel() || u.name) });
      var bits = ['<span class="badge g">' + T('games.acct.siteOn') + '</span>'];
      if (u.server) bits.push('<span class="badge b">' + T('games.acct.cloudBadge') + '</span>');
      else bits.push('<span class="badge y">' + T('games.acct.noDiskLocal') + '</span>');
      prov.innerHTML = bits.join(' ');
      btn.textContent = T('games.acct.btn2');
      return;
    }
    if (site.signedIn && !u) {
      /* 站点授权成功、游戏厅账号还在接通：这是过渡瞬间，提示而不是报错 */
      box.classList.remove('on');
      who.innerHTML = T(linkFailed ? 'games.acct.linkFailed' : 'games.acct.linking', { name: esc(siteLabel()) });
      prov.innerHTML = '<span class="badge b">' + T('games.acct.hallBadge') + '</span>';
      btn.textContent = T('games.acct.retry');
      btn.disabled = linking;
      return;
    }
    box.classList.remove('on');
    if (sessionUser) {
      who.innerHTML = T('games.acct.siteOnly', { name: esc(siteLabel()) });
      prov.innerHTML = '<span class="badge">' + T(site.available ? 'games.acct.needsGrant' : 'games.acct.siteOff') + '</span>';
      btn.textContent = T('games.acct.authorize');
      btn.disabled = !site.available;
      return;
    }
    who.textContent = T('games.acct.anon');
    prov.innerHTML = '<span class="badge">' + T(site.available ? 'games.acct.siteHint' : 'games.acct.siteOff') + '</span>';
    btn.textContent = T('games.acct.siteLogin');
  }
  function siteLogin() {
    if (!SA || !SA.status(HALL).available) { location.href = '/login/?next=/games/%23acct'; return; }
    btnBusy(true);
    SA.signIn({ game: HALL }).catch(function () { btnBusy(false); });
  }
  window.siteLogout = siteLogout; // Shared header delegates global sign-out to the hall.
  async function siteLogout() {
    try { await endSession(); }
    catch { window.alert('无法确认全站退出，请检查网络后重试。公用电脑请勿直接离开。'); }
  }
  async function endSession() {
    // The legacy bridge swallows network failures. Require both acknowledgements here.
    const site = SA ? SA.signOut({ global: true }) : window.endCookieSession();
    const [,local] = await Promise.all([site, A?.logout()]);
    if (local?.ok === false) throw Error('Local logout failed');
    location.reload();
  }
  function btnBusy(on) {
    var btn = document.getElementById('btn-acct');
    if (btn) { btn.disabled = !!on; btn.textContent = on ? T('games.acct.redirecting') : T('games.acct.siteLogin'); }
  }
  if (window.I18N && I18N.onChange) I18N.onChange(refresh);

  // site.js is deferred: wait for its shared Cookie-session check before rendering.
  function initAccount() { probeSite(function () { refresh(); }); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initAccount);
  else initAccount();
  if (SA) SA.onChange(function () {
    if (ov.classList.contains('show') && (!SA.status(HALL).signedIn || accountMismatch(SA.status(HALL)))) closeAcct();
    refresh();
    if (siteChecked && !linkFailed) linkHall();
  });
  document.getElementById('btn-acct').addEventListener('click', function () {
    var site = SA ? SA.status(HALL) : { signedIn: false };
    if (!sessionUser && window.SiteSession?.state === 'unavailable') return location.reload();
    if (!sessionUser && site.signedIn) { location.href = '/login/?next=/games/%23acct'; return; }
    if (accountMismatch(site)) return siteLogout();
    if (site.signedIn) {
      if (!A) return location.reload();
      if (A.current()) panel();
      else linkHall();
      return;
    }
    siteLogin();
  });

  /* ---- 一次性的"抄下来"弹窗（恢复码用：只显示这一次） ---- */
  function codeModal(title, code, noteKey, extraHtml) {
    open_(title,
      '<p>' + T(noteKey) + '</p>' +
      '<div id="rc" style="font:700 19px/1.5 Consolas,monospace;letter-spacing:2px;text-align:center;color:var(--green);word-break:break-all;background:rgba(0,0,0,.35);border:1px solid var(--edge);border-radius:10px;padding:12px;margin:10px 0">' + esc(code) + '</div>' +
      (extraHtml || '') +
      '<div class="hint" style="color:var(--yellow)">' + T('games.reg.rcWarn') + '</div>' +
      '<div class="msg"></div>',
      '<button class="btn" data-hall-action="copyCode">' + T('games.reg.copy') + '</button>' +
      '<button class="btn ok" data-hall-action="panel">' + T('games.reg.saved') + '</button>');
  }
  function copyCode() {
    var el = document.getElementById('rc');
    if (!el) return;
    var text = el.textContent;
    (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject())
      .then(function () { msg(T('games.reg.copied')); })
      .catch(function () { msg(T('games.reg.copyManual'), true); });
  }

  /* ---- 已登录面板 ---- */
  function panel() {
    var u = A.current();
    if (!u) return siteLogin();
    var info = A.serverInfo();
    var server = info.loggedIn;                    // 站点托管的云账号（不再是"本机账号"）
    var site = SA ? SA.status(HALL) : { signedIn: false };
    if (!sessionUser || !site.signedIn || accountMismatch(site)) { closeAcct(); return; }
    var name = esc(siteLabel() || u.name);
    var joined = u.createdAt ? T('games.panel.joined', { name: name, date: esc(String(u.createdAt).slice(0, 10)) })
      : T('games.acct.logged', { name: name });
    var body = '<p>' + joined + '</p>' +
      '<div class="hint">' + T('games.panel.modeSite') + '</div>' +
      '<div class="sect">' + T('games.panel.identitySect') + '</div>' +
      '<div class="hint">' + T(server ? 'games.panel.modeServer' : 'games.panel.modeLocal') + '</div>' +
      '<div class="row">' +
      (SA ? '<button class="btn danger" data-hall-action="siteLogout">' + T('games.panel.logout') + '</button>' : '') +
      '<a class="btn" href="/account/" target="_blank">' + T('games.panel.manage') + '</a>' +
      '</div>' +
      '<div class="sect">' + T('games.panel.legacySaves') + '</div><div id="saves">' + T('games.panel.savesLoading') + '</div>' +
      '<div class="row"><button class="btn" data-hall-action="doMigrate">' + T('games.panel.migrate') + '</button></div>' +
      '<div class="hint">' + T('games.panel.migrateHint') + '</div>' +
      (server
        ? '<div class="sect">' + T('games.panel.rcSect') + '</div>' +
          (info.hasRecovery === false
            ? '<div class="hint" style="color:var(--yellow)">' + T('games.panel.rcNone') + '</div>' +
              '<div class="row"><button class="btn" data-hall-action="makeRecovery">' + T('games.panel.rcMake') + '</button></div>'
            : '<div class="row"><button class="btn" data-hall-action="makeRecovery">' + T('games.panel.rcReset') + '</button></div>') +
          '<div class="hint">' + T('games.panel.rcLegacyHint') + '</div>'
        : '') +
      '<div class="sect">' + T('games.panel.ops') + '</div>' +
      '<div class="row"><button class="btn" data-hall-action="changePass">' + T('games.panel.chpass') + '</button>' +
      '<button class="btn" data-hall-action="exportRemoved">' + T('games.panel.export') + '</button>' +
      '<button class="btn danger" data-hall-action="deletePanel">' + T('games.panel.del') + '</button></div>' +
      '<div class="hint">' + T('games.panel.encHint') + '</div>' +
      '<div class="msg"></div>';
    open_(T('games.panel.title'), body, '<button class="btn" data-hall-action="close">' + T('games.modal.close') + '</button>');
    loadSaves();
  }

  /* 老存档 → 站点托管存档的一次性迁移（幂等；老原件不动） */
  async function doMigrate() {
    var page = generation;
    msg(T('games.panel.migrating'));
    var r = await A.migrateLegacySaves(GAME);
    if (page !== generation) return;
    var partial = r.failed && r.failed.length;
    msg(partial ? T('games.saves.stopped') : r.note, !!partial || !r.ok);
    await loadSaves();
  }

  /* 生成/重置恢复码：一把备用钥匙，忘了口令时用它把存档密钥换成新口令（只显示这一次） */
  async function makeRecovery() {
    msg(T('games.panel.rcWorking'));
    var page = generation;
    var r = await A.setRecovery();
    if (page !== generation) return;
    if (!r.ok) return msg(r.err, true);
    codeModal(T('games.reg.rcTitle'), r.code, 'games.reg.rcP');
  }
  // Do not let a session or storage change widen the scope after confirmation.
  function deletePanel() {
    const user = A.current();
    if (!user) return closeAcct();
    const server = Boolean(user.server && A.serverInfo().loggedIn);
    const uid = A.currentUid();
    open_(T('games.del.title'),
      '<p><strong>' + esc(user.name) + '</strong></p><p>' + T(server ? 'games.del.pServer' : 'games.del.pLocal') + '</p>' +
      '<label class="sect" for="i-del">' + T('games.del.confirm') + '</label><input id="i-del" autocomplete="off">' +
      '<div class="msg" role="status"></div>',
      '<button class="btn danger" data-hall-action="doDelete">' + T('games.del.ok') + '</button>' +
      '<button class="btn" data-hall-action="panel">' + T('games.token.back') + '</button>');
    deleteTarget = { uid, server };
  }
  async function doDelete() {
    if (!deleteTarget) return closeAcct();
    msg(T('games.del.working'));
    const page = generation;
    panelUid = null; // Deleting this profile emits a logout before the promise settles.
    const target = deleteTarget;
    const result = await A.deleteAccount(val('#i-del'), target);
    if (page !== generation) return;
    panelUid = A.currentUid();
    if (!result.ok) return msg(result.err, true);
    closeAcct();
    open_(T('games.del.title'), '<p>' + T(target.server ? 'games.del.doneServer' : 'games.del.done') + '</p>',
      '<button class="btn ok" data-hall-action="close">' + T('games.degraded.ok') + '</button>');
  }

  function sourceName(provider) {
    var keys = { site: 'games.saves.site', github: 'games.saves.diskGh',
      microsoft: 'games.saves.diskMs', server: 'games.saves.diskServer' };
    return T(keys[provider]);
  }
  function currentGrant() {
    if (!SA || !sessionUser) return null;
    var grant = SA.status(HALL);
    return grant.signedIn && !accountMismatch(grant) && grant.user &&
      (grant.user.sub || grant.user.id) || null;
  }
  function sameAccount(view) {
    return view.uid && view.uid === A.currentUid() && view.owner && view.owner === currentGrant();
  }
  function showSaves(box, view) {
    var site = view.provider === 'site';
    var readOnly = site && !view.snapshot.conditionalWrites;
    var rows = view.slots.map(function (row, index) {
      var time = String(row.updatedAt || '').slice(0, 16).replace('T', ' ');
      var badge = row.migrated ? '<span class="badge b">' + T('games.saves.migrated') + '</span>' : '';
      var action = readOnly ? '' : '<button class="btn danger" data-hall-action="deleteSave" data-index="' +
        index + '">' + T('games.saves.del') + '</button>';
      return '<tr><td><code>' + esc(row.slot) + '</code></td><td>' + esc(time) +
        '</td><td>' + badge + action + '</td></tr>';
    }).join('');
    var table = rows ? '<table><tr><th>' + T('games.saves.slot') + '</th><th>' + T('games.saves.time') +
      '</th><th></th></tr>' + rows + '</table>' : '<div class="hint">' +
      T(site ? 'games.saves.emptyServer' : 'games.saves.empty') + '</div>';
    var hint = site ? T('games.saves.diskSite') : T('games.saves.disk', { p: sourceName(view.provider) });
    box.innerHTML = table + '<div class="hint">' + hint + '</div>' +
      (readOnly ? '<div class="msg err">' + T('games.saves.readOnly') + '</div>' : '');
    saveView = view;
    var migrate = bd.querySelector('[data-hall-action="doMigrate"]');
    if (migrate) migrate.disabled = readOnly || !site;
  }
  async function loadSaves() {
    var box = bd.querySelector('#saves');
    if (!box) return;
    var request = ++reading;
    var view = { uid: A.currentUid(), owner: currentGrant() };
    function active() { return request === reading && box.isConnected; }
    saveView = null;
    bd.querySelector('[data-hall-action="doMigrate"]').disabled = true;
    box.textContent = T('games.panel.savesLoading');
    try {
      if (await A.serverSavesAvailable()) {
        if (!active() || !sameAccount(view)) throw Error('account changed');
        view.provider = 'site';
        view.snapshot = await A.serverSaves().snapshot(GAME);
        if (String(view.owner) !== view.snapshot.owner || view.snapshot.client !== HALL) throw Error('account changed');
        view.slots = view.snapshot.slots;
      } else {
        if (!active() || !sameAccount(view)) throw Error('account changed');
        if (!A.backend()) { box.textContent = T('games.saves.none'); return; }
        var legacy = await A.cloudSummary(GAME);
        if (!legacy.ok || !Array.isArray(legacy.remote) || legacy.provider !== A.backend()) throw Error('read failed');
        view.provider = legacy.provider;
        view.slots = legacy.remote;
      }
      if (!active()) return;
      if (!sameAccount(view)) throw Error('account changed');
      showSaves(box, view);
    } catch (error) {
      if (active()) box.innerHTML = '<div class="hint">' + T('games.saves.readFailed') +
        '</div><button class="btn" data-hall-action="loadSaves">' + T('games.acct.retry') + '</button>';
    }
  }
  async function deleteSave(button) {
    var view = saveView;
    var row = view && view.slots[Number(button.dataset.index)];
    if (!row || !sameAccount(view)) return closeAcct();
    var source = view.provider;
    if (!confirm(T('games.saves.confirm', { source: sourceName(source), slot: row.slot }))) return;
    // Never choose a different provider at click time. A failed site deletion
    // must not remove a namesake from a legacy drive, or vice versa.
    var result, page = generation;
    try {
      if (view !== saveView || !sameAccount(view)) throw Error('account changed');
      if (source === 'site') {
        result = await A.serverSaves().remove(GAME, row.slot, view.snapshot);
      } else {
        if (source !== A.backend()) throw Error('provider changed');
        result = await A.cloudDelete(GAME, row.slot);
      }
      if (!result || !result.ok) throw Error('delete failed');
      if (page === generation) msg('');
    } catch (error) {
      if (page !== generation) return;
      msg(error.status === 409 || source !== 'site' && source !== A.backend()
        ? T('games.saves.changed') : T('games.saves.delErr', {err: T('games.err.unknown')}), true);
    }
    if (page === generation) await loadSaves();
  }

  /* ---- 绑定 ---- */
  /* 授权说明按账号模式分：云账号下令牌是交给服务端的，不能再说"不经过我的服务器" */
  function consentHtml() {
    var server = A?.serverInfo().loggedIn;
    return '<p>' + T(server ? 'games.consent.pServer' : 'games.consent.p') + '</p>' +
      '<div class="sect">' + T('games.consent.s1') + '</div>' +
      '<div class="hint">' + T('games.consent.h1') + '</div>' +
      '<div class="sect">' + T('games.consent.s2') + '</div>' +
      '<div class="hint">' + T('games.consent.h2') + '</div>' +
      '<div class="sect">' + T('games.consent.s3') + '</div>' +
      '<div class="hint">' + T(server ? 'games.consent.h3Server' : 'games.consent.h3') + '</div>' +
      '<div class="sect">' + T('games.consent.s4') + '</div>' +
      '<div class="hint">' + T('games.consent.h4') + '</div>' +
      '<div class="hint" style="color:var(--yellow)">' + T('games.consent.warn') + '</div>';
  }
  function privacy() {
    open_(T('games.privacy.title'),
      '<p>' + T('games.privacy.p') + '</p>' +
      consentHtml() +
      '<div class="sect">' + T('games.privacy.full') + '</div>' +
      '<div class="hint">' + T('games.privacy.link') + '</div>',
      '<button class="btn" data-hall-action="close">' + T('games.modal.close') + '</button>');
  }
  function changePass() {
    open_(T('games.chpass.title'),
      '<div class="sect">' + T('games.chpass.old') + '</div><input id="i-old" type="password">' +
      '<div class="sect">' + T('games.chpass.new') + '</div><input id="i-new" type="password"><div class="msg"></div>',
      '<button class="btn ok" data-hall-action="doChangePass">' + T('games.chpass.ok') + '</button><button class="btn" data-hall-action="panel">' + T('games.token.back') + '</button>');
  }
  async function doChangePass() {
    var page = generation;
    var r = await A.changePassword(val('#i-old'), val('#i-new'));
    if (page !== generation) return;
    if (!r.ok) return msg(r.err, true);
    closeAcct(); panel();
  }
  function exportRemoved() {
    open_(T('games.exp.title'),
      '<p>' + T('games.exp.p1') + '</p>' +
      '<p>' + T('games.exp.p2') + '</p>',
      '<button class="btn" data-hall-action="panel">' + T('games.token.back') + '</button>');
  }

  // Only the actions defined here may be triggered by a button in this dialog.
  var actions = {
    close: closeAcct, panel: panel, siteLogout: siteLogout, copyCode: copyCode,
    doMigrate: doMigrate, makeRecovery: makeRecovery, deletePanel: deletePanel,
    doDelete: doDelete, loadSaves: loadSaves, deleteSave: deleteSave,
    changePass: changePass, doChangePass: doChangePass, exportRemoved: exportRemoved
  };
  ov.addEventListener('click', async function (event) {
    var button = event.target.closest('button[data-hall-action]');
    if (!button || button.disabled) return;
    var action = button.dataset.hallAction;
    if (action === 'close') return closeAcct();
    if (busy || !Object.hasOwn(actions, action)) return;
    if (!currentGrant() || (panelUid && panelUid !== A.currentUid())) return closeAcct();
    var page = generation;
    busy = true;
    button.disabled = true;
    try {
      await actions[action](button);
    } catch (error) {
      if (page === generation) {
        msg(T('games.err.unknown'), true);
        if (action === 'doMigrate') await loadSaves();
      }
    } finally {
      busy = false;
      if (button.isConnected && action !== 'doMigrate') button.disabled = false;
    }
  });
  document.querySelector('.account-details').addEventListener('click', function (event) {
    if (!event.target.closest('[data-hall-privacy]')) return;
    event.preventDefault();
    privacy();
  });
  ov.addEventListener('keydown', function (event) {
    if (event.key === 'Escape') { event.preventDefault(); closeAcct(); return; }
    if (event.key !== 'Tab') return;
    var nodes = ov.querySelectorAll('input,button:not(:disabled),a[href]');
    var first = nodes[0], last = nodes[nodes.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  });
  function accountChanged() {
    if ((panelUid && panelUid !== A.currentUid()) || (saveView && !sameAccount(saveView))) closeAcct();
    refresh();
  }
  window.addEventListener('storage', accountChanged);
  refresh();
  A?.onChange(accountChanged);
  /* 语言切换：面板内容是按切换前语言拼死的 HTML，关掉重开最省事；账号条文案要跟着换 */
  document.addEventListener('i18n:change', function () {
    if (ov.classList.contains('show')) closeAcct(); else refresh();
  });
})();
