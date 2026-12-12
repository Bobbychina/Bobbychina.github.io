// Generated from zombieSurvival/src/account/. Edit those modules and run npm run build:account.
(function () {
  'use strict';

  // 站点提供词典，独立游戏保留中文提示。
  function siteText(key, fallback) { return window.I18N ? window.I18N.t(key) : fallback; }

  function changed() { return siteText("games.saves.changed","账号、存储位置或存档版本已变化，请重新查看列表。"); }
  function syncError() { return siteText("cloud.copy.336e8460fd28","同步失败"); }

  function staleAccount() {
    return { ok: false, err: siteText('games.account.changed', '账号或关联记录已变化，请重新打开账号面板。') };
  }

  function localFailure(err, remote) {
    return { ok: false, err: remote
      ? siteText('games.account.remoteOnly', '服务器已处理请求，但本机记录未清除。请检查账号和存档。') : err };
  }

  // 保留 dsh.* 键和用户记录格式，跨页面和离线版共享相同结构。
  const K = {
    accounts: 'dsh.accounts.v1',
    session: 'dsh.session.v1',
    manifest: function (uid, game) { return 'dsh.saves.v1.' + uid + '.' + game; },
    save: function (uid, game, slot) { return 'dsh.save.v1.' + uid + '.' + game + '.' + slot; },
    oauth: 'dsh.oauth.pending',
    ghtok: 'dsh.ghtok.v1',                                 // 本机模式的 GitHub 令牌：只放 sessionStorage
    ghtokKeep: 'dsh.ghtok.keep.v1',                        // M23：记住的 GitHub 令牌（localStorage，解绑时清）
  };

  function nowISO() { return new Date().toISOString(); }

  function readJSON(key, def) {
    try { var raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : def; }
    catch (e) { console.warn(siteText("arcade.copy.1906096b60bd","[account] 读失败"), key, e); return def; }
  }
  function storageError(error) {
    const quota = /quota|exceed/i.test(String(error?.name) + String(error?.message));
    const err = quota ? siteText('arcade.copy.492fd0a33cf4', '浏览器本地存储已满（清理一些旧存档再试）')
      : siteText('arcade.copy.2bd8b4cde08a', '本地存储不可用（无痕模式？）');
    return { ok: false, err };
  }

  function writeJSON(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return { ok: true };
    } catch (error) { return storageError(error); }
  }

  function removeKey(key) {
    try { localStorage.removeItem(key); } catch { /* optional cache cleanup */ }
  }

  function storeRaw(key, value) {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  }

  // A one-element entry removes the key. Restore only our own writes if a later
  // index, session or payload write fails. localStorage cannot lock other tabs.
  function writeBatch(entries) {
    const written = [];
    try {
      for (const [key, value] of entries) {
        const before = localStorage.getItem(key);
        const after = value === undefined ? null : JSON.stringify(value);
        if (before === after) continue;
        storeRaw(key, after);
        written.push({ key, before, after });
      }
      return { ok: true };
    } catch (error) {
      for (const { key, before, after } of written.reverse()) {
        try {
          if (localStorage.getItem(key) === after) storeRaw(key, before);
        } catch { /* Storage may have become unavailable. Keep trying the remaining keys. */ }
      }
      return storageError(error);
    }
  }

  /* 会话级存储：GitHub 令牌（仅本机模式才会用到）放这里，关掉标签页即消失，不落 localStorage */
  function readSess(key, def) { try { var r = sessionStorage.getItem(key); return r ? JSON.parse(r) : def; } catch (e) { return def; } }
  function writeSess(key, v) { try { sessionStorage.setItem(key, JSON.stringify(v)); return { ok: true }; } catch (e) { return { ok: false, err: siteText("arcade.copy.74723b8e2edb","sessionStorage 不可用（无痕模式？）") }; } }

  /* ---------- 账号 ---------- */
  function loadDB() { return readJSON(K.accounts, { v: 1, users: {} }); }
  function saveDB(db) { return writeJSON(K.accounts, db); }

  function publicUser(u) {
    if (!u) return null;
    var p = {};
    Object.keys(u.providers || {}).forEach(function (k) {
      var v = u.providers[k];
      p[k] = k === 'github'
        ? { login: v.login, name: v.name, avatar: v.avatar, boundAt: v.boundAt }
        : { name: v.name, email: v.email, oid: v.oid, boundAt: v.boundAt };
    });
    return { uid: u.uid, name: u.name, email: u.email || '', createdAt: u.createdAt, server: !!u.server,
      providers: p, saveGames: Object.keys(u.games || {}), hasPassword: !!u.hash };
  }

  function activeSession() {
    const session = readJSON(K.session, null);
    if (!session?.uid || (session.exp && session.exp <= Date.now())) return null;
    return session;
  }

  function sameSession(expected) {
    const actual = activeSession();
    return actual?.uid === expected?.uid && actual?.token === expected?.token && actual?.exp === expected?.exp;
  }

  function forgetGitHub(uid) {
    const bag = readSess(K.ghtok, {});
    if (Object.prototype.hasOwnProperty.call(bag, uid)) {
      delete bag[uid];
      writeSess(K.ghtok, bag);
    }
    if (readJSON(K.ghtokKeep, null)?.uid === uid) removeKey(K.ghtokKeep);
  }

  function byName(db, name) {
    const lower = name.toLowerCase();
    return Object.values(db.users).find(user => user.name.toLowerCase() === lower);
  }

  // 旧存档的 AES-GCM 信封和口令、恢复码派生。保留现有序列化与派生参数。
  const PBKDF2_ITER = 210000;

  const ENC_KEY = 'dsh.eckey.v1';
  const ENC_VERSION = 1;
  function encSaltKey(name, saltHex) { return 'dsh-enc-v1:' + String(name).toLowerCase() + ':' + saltHex; }
  // Older installations cache one key by profile name. Ignore a leftover key
  // that belongs to another profile, including changes made in a second tab.
  function cachedKey() {
    const rec = readJSON(ENC_KEY, null);
    const uid = activeSession()?.uid;
    const user = uid && loadDB().users[uid];
    if (!rec?.k || !user || rec.name !== user.name.toLowerCase()) return null;
    return rec;
  }

  async function importKey(raw) {
    if (raw?.length !== 32) return null;
    return crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
  }

  const isEnvelope = v => !!(v && typeof v === 'object' && v.e === ENC_VERSION && v.ct && v.iv);
  async function encryptSave(obj) {
    const rec = cachedKey();
    if (!rec?.salt) return null;
    const key = await importKey(currentRawKey(rec));
    if (!key) return null;
    var iv = bytes(12);
    var ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, enc(JSON.stringify(obj)));
    return { e: ENC_VERSION, alg: 'A256GCM', kdf: 'PBKDF2-SHA256-' + PBKDF2_ITER, salt: rec.salt || '', iv: b64url(iv), ct: b64url(ct) };
  }
  async function decryptSave(env2, raw = currentRawKey()) {
    if (!isEnvelope(env2)) return env2;                      // 老数据/明文：原样返回
    const key = await importKey(raw);
    if (!key) return null;                                   // 锁着：让 UI 提示输入口令解锁
    try {
      var pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64url(env2.iv) }, key, fromB64url(env2.ct));
      return JSON.parse(new TextDecoder().decode(pt));
    } catch (e) { console.warn(siteText("arcade.copy.2c74cec3e4b9","[account] 解密失败（换过密码？）"), e); return null; }
  }

  function b64url(buf) {
    var s = btoa(String.fromCharCode.apply(null, new Uint8Array(buf)));
    return s.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function fromB64url(str) {
    var s = str.replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    var raw = atob(s), out = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }
  function enc(str) { return new TextEncoder().encode(str); }
  function bytes(n) { return crypto.getRandomValues(new Uint8Array(n)); }

  const KEK_PW = 'dsh-kek-v1:', KEK_RC = 'dsh-rek-v1:', RCV = 'dsh-rcv-v1:';
  /** PBKDF2-SHA256(secret, saltStr, 210k) → 32 字节裸密钥 */
  async function pbkdf2Raw(secret, saltStr) {
    var base = await crypto.subtle.importKey('raw', enc(secret), 'PBKDF2', false, ['deriveBits']);
    var bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: enc(saltStr), iterations: PBKDF2_ITER, hash: 'SHA-256' }, base, 256);
    return new Uint8Array(bits);
  }
  function kekRaw(secret, purpose, name, saltHex) { return pbkdf2Raw(secret, purpose + String(name).toLowerCase() + ':' + saltHex); }
  async function wrapWith(kekBytes, dekBytes) {
    var kek = await crypto.subtle.importKey('raw', kekBytes, { name: 'AES-GCM' }, false, ['encrypt']);
    var iv = bytes(12);
    var ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, kek, dekBytes);
    return 'v1.' + b64url(iv) + '.' + b64url(ct);
  }
  async function unwrapWith(kekBytes, str) {
    try {
      var p = String(str || '').split('.');
      if (p.length !== 3 || p[0] !== 'v1') return null;
      var kek = await crypto.subtle.importKey('raw', kekBytes, { name: 'AES-GCM' }, false, ['decrypt']);
      return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64url(p[1]) }, kek, fromB64url(p[2])));
    } catch (e) { return null; }   // GCM 校验失败 = 密钥不对（口令/恢复码错）
  }
  /** 恢复码：20 字节随机 → Crockford base32（去掉易混的 I/L/O/U）→ 8 组 4 字符 */
  function newRecoveryCode() {
    var A = 'ABCDEFGHJKMNPQRSTVWXYZ0123456789', b = bytes(20), bits = 0, val = 0, out = '';
    for (var i = 0; i < b.length; i++) {
      val = (val << 8) | b[i]; bits += 8;
      while (bits >= 5) { out += A[(val >>> (bits - 5)) & 31]; bits -= 5; }
    }
    if (bits > 0) out += A[(val << (5 - bits)) & 31];
    return out.replace(/(.{4})(?=.)/g, '$1-');
  }
  /** 归一化：大小写、连字符、I/L→1、O→0、U→V（抄错一个字也能救回来） */
  function normCode(c) {
    return String(c || '').toUpperCase().replace(/[^0-9A-Z]/g, '')
      .replace(/[ILO]/g, function (m) { return m === 'O' ? '0' : '1'; }).replace(/U/g, 'V');
  }
  function rcVerifierHex(code, name) { return pbkdf2Raw(normCode(code), RCV + String(name).toLowerCase()).then(toHex); }
  function keyRecord(raw, name, saltHex, version = 2) {
    return { v: version, name: String(name).toLowerCase(), salt: saltHex || '', k: b64url(raw) };
  }

  function cacheRawKey(raw, name, saltHex, version) {
    return writeJSON(ENC_KEY, keyRecord(raw, name, saltHex, version));
  }

  function currentRawKey(rec = cachedKey()) {
    if (!rec?.k) return null;
    try {
      const key = fromB64url(rec.k);
      return key.length === 32 ? key : null;
    } catch { return null; }
  }

  // Derive first, then let the caller verify ownership before caching the result.
  // A damaged wrapped key must never trigger a different legacy key.
  async function keyFromWrap(pass, name, saltHex, wrap) {
    if (wrap?.pw) {
      const raw = await unwrapWith(await kekRaw(pass, KEK_PW, name, saltHex), wrap.pw);
      return raw?.length === 32 ? { raw, legacy: false } : null;
    }
    const raw = await pbkdf2Raw(pass, encSaltKey(name, saltHex));
    return { raw, legacy: true };
  }

  async function hashPassword(password, saltB64, iter) {
    var key = await crypto.subtle.importKey('raw', enc(password), 'PBKDF2', false, ['deriveBits']);
    var bits = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt: fromB64url(saltB64), iterations: iter || PBKDF2_ITER, hash: 'SHA-256' }, key, 256);
    return b64url(bits);
  }
  /** 云后端要的是 hex 形式（服务端只做一次 SHA256(pepper+verifier)，KDF 全在浏览器里跑） */
  async function pbkdf2Hex(password, saltHex, iter) {
    var key = await crypto.subtle.importKey('raw', enc(password), 'PBKDF2', false, ['deriveBits']);
    var bits = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt: fromHex(saltHex), iterations: iter, hash: 'SHA-256' }, key, 256);
    return [...new Uint8Array(bits)].map(function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
  }
  function fromHex(s) {
    var out = new Uint8Array(s.length / 2);
    for (var i = 0; i < out.length; i++) out[i] = parseInt(s.substr(i * 2, 2), 16);
    return out;
  }
  function toHex(buf) {
    return [...new Uint8Array(buf)].map(function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
  }
  /** 常数时间比较（防止按字符提前返回） */
  function safeEqual(a, b) {
    if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
    var diff = 0;
    for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return diff === 0;
  }

  // 旧游戏厅 Worker 的配置、探测与请求。站点 OAuth 使用另外的 SDK。
  /** 带超时的 fetch：中继/后端不可达时**不能让 UI 一直转**。
      实测（2026-09-14）：校园网把 `*.workers.dev` 整个解析到黑洞，fetch 会挂 20s+ 才失败，
      用户看到的就是"点了没反应"。所有外部请求一律走这个。 */
  async function fetchTimeout(url, opts, ms) {
    var ctl = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctl) ctl.abort(); }, ms || 9000);
    try {
      return await fetch(url, Object.assign({}, opts || {}, ctl ? { signal: ctl.signal } : {}));
    } finally { clearTimeout(timer); }
  }
  function cfg() {
    var c = window.DSH_AUTH_CONFIG || {};
    return {
      api: String(c.api || '').replace(/\/+$/, ''),          // 云账号后端（Cloudflare Worker）；留空 = 纯本机账号
      /* 中继（Cloudflare Pages）：`*.workers.dev` 在部分网络被整段 DNS 黑洞，直连必然超时，
         中继那一跳在 Cloudflare 内网。默认沿用 leaderboard 用的 github.relay，也认顶层 relay。 */
      relay: String(c.relay || (c.github && c.github.relay) || '').replace(/\/+$/, ''),
      github: Object.assign({ clientId: '', scope: 'gist read:user' }, c.github || {}),
      microsoft: Object.assign({ clientId: '', tenant: 'common', scope: 'openid profile offline_access User.Read Files.ReadWrite.AppFolder' }, c.microsoft || {}),
      redirect: c.redirect || (location.origin + '/games/oauth-callback.html'),
    };
  }
  var apiOk = null;                                        // /api/health 的缓存结果
  /** 配置里写的直连地址（展示用：告诉用户"云后端配了没有"） */
  function configuredBase() { return cfg().api; }
  /** 后端候选：中继优先（被黑洞的网络只有它能通），直连兜底。成功的那个记下来，后续不再重走失败的路。 */
  var goodBase = '';
  function bases() {
    if (goodBase) return [goodBase];
    var out = [], r = cfg().relay, a = cfg().api;
    if (r) out.push(r);
    if (a && out.indexOf(a) < 0) out.push(a);
    return out;
  }
  /** 当前实际用来发请求的地址；没有可用后端时返回 '' */
  function apiBase() { return goodBase || bases()[0] || ''; }
  /** 探测候选链，返回第一个 /api/health 通的地址（结果缓存；探测失败也缓存，不再骚扰） */
  async function resolveBase(force) {
    if (goodBase) return goodBase;
    if (apiOk === false) return '';
    var list = bases();
    for (var i = 0; i < list.length; i++) {
      try {
        var r = await fetchTimeout(list[i] + '/api/health', { cache: 'no-store' }, 5000);
        var b = await r.json();
        /* kv 没绑定 = 后端还没配好：对访客当作"没有云后端"处理，自动退回本机模式，
           而不是让每个注册的人都撞一次 503（运维提示留在控制台给站长看）。 */
        if (r.ok && b && b.ok && b.kv !== false) {
          goodBase = list[i];
          apiOk = true;
          if (b.pepper === 'default') console.warn(siteText("arcade.copy.601ed6817498","[account] 云后端还没设 DSH_PEPPER（口令二次哈希/令牌加密都在用默认值），建议尽快补上"));
          return goodBase;
        }
        if (r.ok && b && b.ok && b.kv === false) {
          console.warn(siteText("arcade.copy.5a254f371d03","[account] 云后端已部署但没绑 KV（Settings → Bindings → DSH_KV），暂时按本机模式运行"));
        }
      } catch (e) { /* 这个候选不通，试下一个 */ }
    }
    apiOk = false;
    return '';
  }
  /** 云后端可用吗（只探一次，失败也不再骚扰）。带 5s 超时：不可达时不能把"注册"按钮卡住 */
  async function apiAvailable() {
    if (!bases().length) return false;
    return !!(await resolveBase());
  }
  /** 调云后端：统一错误话术，网络失败单独标出来（便于 UI 说"离线"） */
  async function api(path, opt) {
    opt = opt || {};
    var tok = serverToken();
    var base = await resolveBase();
    if (opt.owner && !opt.owner.current()) return staleAccount();
    if (opt.guard) opt.guard();
    if (!base) return { ok: false, err: siteText("arcade.copy.0ba273802c36","连不上云后端（离线？）"), offline: true };
    try {
      var r = await fetchTimeout(base + path, {
        method: opt.method || 'GET',
        headers: Object.assign({ Accept: 'application/json' },
          opt.body ? { 'Content-Type': 'application/json' } : {},
          (opt.token || tok) ? { Authorization: 'Bearer ' + (opt.token || tok) } : {}),
        body: opt.body ? JSON.stringify(opt.body) : undefined,
      }, 10000);
      var text = await r.text();
      var data = null; try { data = text ? JSON.parse(text) : null; } catch (e) { data = { raw: text }; }
      if (!r.ok) return { ok: false, status: r.status, err: window.I18N ? window.I18N.error(data,r.status) : (data && (data.message || data.error)) || ('HTTP ' + r.status), data: data, offline: false };
      return { ok: true, status: r.status, data: data };
    } catch (e) {
      return { ok: false, err: siteText("arcade.copy.0ba273802c36","连不上云后端（离线？）"), offline: true };
    }
  }
  // Keep login, derivation, provider consent and the eventual write in one session.
  // Check again after discovery, before sending a request, and after the response.
  function beginOperation() {
    const session = activeSession();
    const current = () => sameSession(session);
    const owner = { current };
    async function request(path, options) {
      if (!current()) return staleAccount();
      const response = await api(path, { ...options, owner });
      return current() ? response : staleAccount();
    }
    return { current, request, session };
  }

  function serverToken() {
    return String(activeSession()?.token || '');
  }

  // A 200 HTML page, a network error and an explicit refusal must all preserve local data.
  async function confirmedPost(path, body, stillCurrent) {
    try {
      const response = await api(path, {
        method: 'POST', body,
        guard() { if (!stillCurrent()) throw Error(staleAccount().err); },
      });
      if (!response.ok || response.data?.ok !== true) {
        return { ok: false, err: response.err || siteText('games.account.unconfirmed', '服务器未确认操作，已保留本机记录。') };
      }
      return response;
    } catch (error) {
      return { ok: false, err: error.message || syncError() };
    }
  }

  const serverMode = () => !!serverToken();

  function checked(response) {
    if (!response.ok) {
      var error = Error(response.status === 409 ? changed() : response.err || syncError());
      error.status = response.status;
      throw error;
    }
    return response.data;
  }

  // 按订阅顺序发布变化，允许在回调中安全取消订阅。
  let listeners = [];

  function onChange(fn) {
    listeners.push(fn);
    return () => { listeners = listeners.filter(item => item !== fn); };
  }

  function emit(event) {
    for (const fn of listeners) {
      try { fn(event || {}); } catch (err) { console.warn(err); }
    }
  }

  // 兼容云账号和仅存于本机的旧账号。
  function uid() {
    var b = crypto.getRandomValues(new Uint8Array(9));
    return 'u' + Array.prototype.map.call(b, function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
  }

  // Registration, login and recovery all return the same Worker identity.
  // Only persist a new local profile after the asynchronous derivation finishes.
  async function acceptCloudLogin(Account, operation, name, pass, data, saltHex, raw, renew = false) {
    if (!data?.uid || !data.token || data.name?.toLowerCase() !== name.toLowerCase() ||
        !Number.isFinite(data.exp) || data.exp <= Date.now()) return staleAccount();
    const salt = b64url(fromHex(saltHex));
    const hash = await hashPassword(pass, salt, PBKDF2_ITER);
    if (!operation.current()) return staleAccount();
    const db = loadDB();
    const other = byName(db, name);
    if (other && other.uid !== data.uid) return staleAccount();
    let user = db.users[data.uid];
    if (user && (user.name.toLowerCase() !== name.toLowerCase() || !user.server)) return staleAccount();
    if (!user) {
      user = { uid: data.uid, name: data.name, email: data.email || '',
        createdAt: data.createdAt || nowISO(), providers: {}, games: {}, server: true };
      db.users[user.uid] = user;
    }
    if (renew || user.salt !== salt || user.hash !== hash || user.iter !== PBKDF2_ITER) {
      Object.assign(user, { salt, hash, iter: PBKDF2_ITER });
      const saved = saveDB(db);
      if (!saved.ok) return saved;
    }
    const session = Account._setSession(user.uid,
      { token: data.token, exp: data.exp, hasRecovery: Boolean(data.hasRecovery) },
      { raw, name, salt: saltHex });
    if (!session.ok) return session;
    emit();
    return { ok: true, uid: user.uid, user: publicUser(user), server: true };
  }

  function loginMethods(Account) {
    return {
      register: async function (opts) {
        const operation = beginOperation();
        var name = String((opts && opts.name) || '').trim();
        var pass = String((opts && opts.password) || '');
        if (name.length < 2) return { ok: false, err: siteText("arcade.copy.e9fbe7b3365f","用户名至少 2 个字符") };
        if (name.length > 24) return { ok: false, err: siteText("arcade.copy.f418b612de7f","用户名最长 24 个字符") };
        if (pass.length < 6) return { ok: false, err: siteText("arcade.copy.ac31ae58b658","密码至少 6 位") };
        var db = loadDB();
        const clash = byName(db, name);
        if (clash) return { ok: false, err: siteText("arcade.copy.68440e750e4d","这个名字已经被注册了（换一个，或直接登录）") };
        var salt = toHex(bytes(16));

        /* ① 云后端优先：口令派生在本机做，只有 verifier 上传（服务端再叠一层 pepper 哈希） */
        if (await apiAvailable()) {
          var verifier = await pbkdf2Hex(pass, salt, PBKDF2_ITER);
          /* 存档密钥改成随机 DEK：口令和恢复码各包一份，服务端只存包好的密文 */
          var dek = bytes(32);
          var rcCode = newRecoveryCode();
          var rcSalt = toHex(bytes(16));
          var rcVerifier = await rcVerifierHex(rcCode, name);
          var wrap = {
            pw: await wrapWith(await kekRaw(pass, KEK_PW, name, salt), dek),
            rc: await wrapWith(await kekRaw(normCode(rcCode), KEK_RC, name, rcSalt), dek),
          };
          var r = await operation.request('/api/register', { method: 'POST', body: { name: name, email: String((opts && opts.email) || ''), verifier: verifier, salt: salt, rcSalt: rcSalt, rcVerifier: rcVerifier, wrap: wrap } });
          if (!r.ok) return { ok: false, err: r.err };
          const result = await acceptCloudLogin(Account, operation, name, pass, r.data, salt, dek);
          return result.ok ? { ...result, recoveryCode: rcCode } : result;
        }

        /* ② 云后端连不上：只能建本机账号 —— 但必须**如实告诉调用方**，
              以前这里静默降级（界面照旧说"注册成功"），用户以为有云账号，实际没有恢复码、
              上不了全站榜、换设备也搬不走存档。 */
        var saltB64 = b64url(bytes(16));
        var hash = await hashPassword(pass, saltB64, PBKDF2_ITER);
        var u = { uid: uid(), name: name, email: String((opts && opts.email) || ''), salt: saltB64, hash: hash,
          iter: PBKDF2_ITER, createdAt: nowISO(), providers: {}, games: {} };
        if (!operation.current()) return staleAccount();
        db = loadDB();
        if (byName(db, name)) return staleAccount();
        db.users[u.uid] = u;
        var w2 = saveDB(db);
        if (!w2.ok) return { ok: false, err: w2.err };
        const session = Account._setSession(u.uid);
        if (!session.ok) return session;
        emit();
        var wantedCloud = !!(configuredBase() || cfg().relay);
        return { ok: true, uid: u.uid, user: publicUser(u), server: false,
          degraded: wantedCloud, reason: wantedCloud ? 'cloud_unreachable' : 'no_cloud_configured' };
      },
      login: async function (opts) {
        const operation = beginOperation();
        var name = String((opts && opts.name) || '').trim();
        var pass = String((opts && opts.password) || '');
        var db = loadDB();
        const u = byName(db, name);
        var isServerAccount = !!(u && u.server);

        /* ① 云账号：先问服务端要盐 → 本机派生 verifier → 登录 */
        if (configuredBase() && (isServerAccount || !u) && await apiAvailable()) {
          var sr = await operation.request('/api/salt?name=' + encodeURIComponent(name));
          var saltHex = sr.ok && sr.data && sr.data.salt ? sr.data.salt : null;
          if (!saltHex && u && u.salt) saltHex = toHex(fromB64url(u.salt));
          if (saltHex) {
            var verifier = await pbkdf2Hex(pass, saltHex, PBKDF2_ITER);
            var r = await operation.request('/api/login', { method: 'POST', body: { name: name, verifier: verifier } });
            if (!r.ok) {
              if (!r.offline) return { ok: false, err: r.err };
            } else {
              const key = await keyFromWrap(pass, name, saltHex, r.data?.wrap);
              if (!key) return { ok: false, err: siteText('arcade.copy.bc2df22ba49f', '口令不对（解不开云端存档）') };
              const result = await acceptCloudLogin(Account, operation, name, pass, r.data, saltHex, key.raw);
              return result.ok ? { ...result, needsRecoverySetup: !r.data.wrap?.rc, legacyKey: key.legacy } : result;
            }
          }
        }

        /* ② 本机账号（或断网时用本地口令兜底）。
           注意：云账号走到这里说明**服务端这次没通**（离线/被墙/后端挂了），只能本机放行 ——
           界面必须把"这次是离线登录、不会同步"说出来，不能让用户以为一切照常。 */
        if (!u) return { ok: false, err: siteText("arcade.copy.10ce8510c524","没有这个账号（先注册）") };
        if (!u.hash) return { ok: false, err: siteText("arcade.copy.ade7f64b5ee7","这个账号是用第三方登录建的，请用「") + Object.keys(u.providers || {}).join('/') + siteText("arcade.copy.0a60a0ccbd38","」登录") };
        var h = await hashPassword(pass, u.salt, u.iter || PBKDF2_ITER);
        if (!safeEqual(h, u.hash)) return { ok: false, err: siteText("arcade.copy.16a4b2f15a29","密码不对") };
        if (!operation.current() || loadDB().users[u.uid]?.hash !== u.hash) return staleAccount();
        const session = Account._setSession(u.uid);
        if (!session.ok) return session;
        emit();
        var offlineFallback = !!(u.server && configuredBase());
        return { ok: true, uid: u.uid, user: publicUser(u), server: false,
          degraded: offlineFallback, reason: offlineFallback ? 'cloud_unreachable' : 'local_account' };
      },
    };
  }

  // 旧游戏厅密钥解锁、口令变更和恢复码。
  function credentialMethods(Account) {
    return {
      /** 端到端加密的状态与解锁（UI 用）：锁着的时候只存本地、不上传 */
      cryptoInfo: function () {
        const rec = cachedKey();
        return { locked: !rec, name: rec ? rec.name : '', alg: 'AES-GCM-256 / PBKDF2-SHA256-' + PBKDF2_ITER };
      },
      /** 重新输入口令解锁（重新登录一次拿回 wrap，再解开 DEK；不新建本地壳）
       *  game 参数：顺手拿这个游戏的一份云端存档试着解一下，避免"假解锁"后把新存档写成解不开的密文。
       *  不传 game 就只做口令校验（以前这里硬编码 'zombie-survival'，别的游戏解锁时探的是别人的存档）。 */
      async unlock(password, game) {
        const operation = beginOperation();
        const user = Account.current();
        if (!user) return { ok: false, err: siteText('arcade.copy.71066094e9b9', '先登录') };
        const wrong = { ok: false, err: siteText('arcade.copy.bc2df22ba49f', '口令不对（解不开云端存档）') };
        if (!configuredBase()) {
          const local = Account._raw();
          if (local?.hash && !safeEqual(await hashPassword(password, local.salt, local.iter), local.hash)) return wrong;
          const key = await keyFromWrap(password, user.name, 'local');
          if (!operation.current()) return staleAccount();
          return cacheRawKey(key.raw, user.name, 'local', 1);
        }
        const saltResponse = await operation.request('/api/salt?name=' + encodeURIComponent(user.name));
        const salt = saltResponse.ok && saltResponse.data?.salt;
        if (!salt) return { ok: false, err: siteText('arcade.copy.e744c44f0fdd', '拿不到盐，无法解锁') };
        const verifier = await pbkdf2Hex(String(password || ''), salt, PBKDF2_ITER);
        const login = await operation.request('/api/login', { method: 'POST', body: { name: user.name, verifier } });
        if (!login.ok) return login;
        if (login.data?.uid !== user.uid || !login.data.token || !(login.data.exp > Date.now())) return staleAccount();
        const key = await keyFromWrap(String(password || ''), user.name, salt, login.data.wrap);
        if (!key) return wrong;
        // Verify the candidate before replacing an existing cached key.
        if (game) {
          const query = '?game=' + encodeURIComponent(game);
          const probe = await operation.request('/api/saves' + query, { token: login.data.token });
          if (probe.ok && probe.data?.slots?.length) {
            const slot = encodeURIComponent(probe.data.slots[0].slot);
            const item = await operation.request('/api/save' + query + '&slot=' + slot, { token: login.data.token });
            const data = item.data?.data;
            if (item.ok && isEnvelope(data) && await decryptSave(data, key.raw) === null) return wrong;
          }
        }
        if (!operation.current()) return staleAccount();
        const saved = Account._setSession(user.uid, { token: login.data.token, exp: login.data.exp },
          { raw: key.raw, name: user.name, salt });
        if (saved.ok) emit();
        return saved;
      },
      changePassword: async function (oldPass, newPass) {
        const operation = beginOperation();
        const u = Account._raw();
        if (!u) return { ok: false, err: siteText("arcade.copy.71066094e9b9","先登录") };
        if (String(newPass || '').length < 6) return { ok: false, err: siteText("arcade.copy.4e1f11e21737","新密码至少 6 位") };
        if (u.hash) {
          var h = await hashPassword(String(oldPass || ''), u.salt, u.iter || PBKDF2_ITER);
          if (!safeEqual(h, u.hash)) return { ok: false, err: siteText("arcade.copy.182107f2a7cd","原密码不对") };
        }
        if (!operation.current()) return staleAccount();
        /* 根因修复：云账号在**没有服务端会话**时原来只改本地壳 —— 云端还是旧口令，
           下次登录必然"口令不对"，号就废了（只能靠恢复码）。现在直接拦住并说清楚怎么做。 */
        if (u.server && !(serverMode() && configuredBase())) {
          return { ok: false, err: siteText("arcade.copy.6e444048294d","云账号改密码要连着云后端（现在连不上）：先退出再重新登录一次，或等网络恢复后再改") };
        }
        /* 云账号：只把 DEK 用新口令重包一次就完事，云端那些密文一个字节都不用动 */
        let shellSaltHex = null;
        if (u.server && serverMode() && configuredBase()) {
          var raw = currentRawKey();
          if (!raw) return { ok: false, err: siteText("arcade.copy.9acb49440196","先解锁（重新输入一次当前口令）再改密码") };
          var salt = toHex(bytes(16));
          var verifier = await pbkdf2Hex(String(newPass), salt, PBKDF2_ITER);
          var wrapPw = await wrapWith(await kekRaw(String(newPass), KEK_PW, u.name, salt), raw);
          var r = await operation.request('/api/password', { method: 'POST', body: { verifier: verifier, salt: salt, wrap: { pw: wrapPw } } });
          if (!r.ok || !r.data?.ok) return { ok: false, err: r.err || siteText('cloud.copy.11252da5caa9', '修改失败') };
          shellSaltHex = salt;
        }
        const encoded = shellSaltHex ? b64url(fromHex(shellSaltHex)) : b64url(bytes(16));
        const hash = await hashPassword(String(newPass), encoded, PBKDF2_ITER);
        const db = loadDB();
        const latest = db.users[u.uid];
        if (!operation.current() || !latest || latest.hash !== u.hash || latest.salt !== u.salt) return staleAccount();
        Object.assign(latest, { salt: encoded, hash, iter: PBKDF2_ITER });
        const saved = saveDB(db);
        if (!saved.ok) return saved;
        if (shellSaltHex) {
          const cached = cacheRawKey(raw, u.name, shellSaltHex);
          if (!cached.ok) return cached;
        }
        emit();
        return { ok: true };
      },
      /** 补设/更新恢复码：把当前 DEK 再用恢复码包一份传给服务端（老账号也能补） */
      setRecovery: async function () {
        const operation = beginOperation();
        var u = Account.current();
        if (!u) return { ok: false, err: siteText("arcade.copy.71066094e9b9","先登录") };
        if (!serverMode() || !configuredBase()) return { ok: false, err: siteText("arcade.copy.aa9218ad9e07","只有云账号能设恢复码") };
        var raw = currentRawKey();
        if (!raw) return { ok: false, err: siteText("arcade.copy.095fc18cafc5","先解锁（重新输入一次口令）再设恢复码") };
        var code = newRecoveryCode();
        var rcSalt = toHex(bytes(16));
        var wrapRc = await wrapWith(await kekRaw(normCode(code), KEK_RC, u.name, rcSalt), raw);
        var body = { rcSalt: rcSalt, rcVerifier: await rcVerifierHex(code, u.name), wrap: { rc: wrapRc } };
        var r = await operation.request('/api/wrap', { method: 'POST', body: body });
        if (!r.ok || !r.data?.ok) return { ok: false, err: r.err || siteText('cloud.copy.11252da5caa9', '修改失败') };
        if (!operation.current()) return staleAccount();
        writeJSON(K.session, { ...activeSession(), hasRecovery: true });
        emit();
        return { ok: true, code: code };
      },
      /** 忘记口令：用恢复码解开 DEK → 设新口令 → 重包 DEK（云端密文不动，存档不丢） */
      recover: async function (opts) {
        const operation = beginOperation();
        opts = opts || {};
        var name = String(opts.name || '').trim();
        var code = String(opts.code || '');
        var pass = String(opts.password || '');
        if (name.length < 2) return { ok: false, err: siteText("arcade.copy.e9fbe7b3365f","用户名至少 2 个字符") };
        if (normCode(code).length < 32) return { ok: false, err: siteText("arcade.copy.2615c3746a44","恢复码看起来不完整（应该是 8 组 4 位）") };
        if (pass.length < 6) return { ok: false, err: siteText("arcade.copy.4e1f11e21737","新密码至少 6 位") };
        if (!configuredBase() || !(await apiAvailable())) return { ok: false, err: siteText("arcade.copy.974bb08045ac","连不上云后端，恢复码只在云账号上有效") };
        var rcVerifier = await rcVerifierHex(code, name);
        var begin = await operation.request('/api/recover/begin', { method: 'POST', body: { name: name, rcVerifier: rcVerifier } });
        if (!begin.ok) return { ok: false, err: begin.err };
        var dek = await unwrapWith(await kekRaw(normCode(code), KEK_RC, name, begin.data.rcSalt), begin.data.wrap && begin.data.wrap.rc);
        if (!dek) return { ok: false, err: siteText("arcade.copy.15161c2d01cb","恢复码不对（解不开存档密钥）") };
        var salt = toHex(bytes(16));
        var verifier = await pbkdf2Hex(pass, salt, PBKDF2_ITER);
        var wrapPw = await wrapWith(await kekRaw(pass, KEK_PW, name, salt), dek);
        var commit = await operation.request('/api/recover/commit', { method: 'POST', body: { name: name, rcVerifier: rcVerifier, verifier: verifier, salt: salt, wrap: { pw: wrapPw } } });
        if (!commit.ok) return { ok: false, err: commit.err };
        return acceptCloudLogin(Account, operation, name, pass, commit.data, salt, dek, true);
      },
    };
  }

  // Gist 和 OneDrive 的旧存档格式，读取列表不会创建文件。
  function gh(method, path, token, body) {
    return fetch('https://api.github.com' + path, {
      method: method,
      headers: Object.assign({ Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + token }, body ? { 'Content-Type': 'application/json' } : {}),
      body: body ? JSON.stringify(body) : undefined,
    }).then(async function (r) {
      var t = await r.text();
      var j = null; try { j = t ? JSON.parse(t) : null; } catch (e) { /* 非 JSON */ }
      if (!r.ok) return { ok: false, err: (j && j.message) || ('HTTP ' + r.status), status: r.status };
      return { ok: true, data: j, status: r.status };
    }).catch(function (e) { return { ok: false, err: siteText("arcade.copy.5bb618775945","网络或跨域失败：") + e.message }; });
  }
  const GIST_DESC = siteText("arcade.copy.3d19d5e78411","bobbychina.github.io/games 云存档（自动生成，可随时删除）");
  async function gistEnsure(token, ctx, create) {
    ctx.check();
    var profile = loadDB().users[ctx.uid].providers.github;
    if (profile.gistId) return profile.gistId;
    var found = checked(await gh('GET', '/gists?per_page=100', token));
    ctx.check();
    if (!Array.isArray(found)) throw Error(syncError());
    var hit = found.find(function (g) { return g.description === GIST_DESC; });
    if (!hit) {
      // Looking at a list must never create a Gist. A full first page can hide older saves.
      if (found.length >= 100) throw Error(syncError());
      if (create === false) return null;
      hit = checked(await gh('POST', '/gists', token, { description: GIST_DESC, public: false,
        files: { 'manifest.json': { content: '{"games":{}}' } } }));
    }
    ctx.check();
    if (!hit || !hit.id) throw Error(syncError());
    var db = loadDB();
    var account = db.users[ctx.uid].providers.github;
    if (account.gistId && account.gistId !== hit.id) throw Error(changed());
    account.gistId = hit.id;
    checked(saveDB(db));
    return hit.id;
  }
  function gistName(game, slot) { return game + '__' + slot + '.json'; }
  function gistIndex(files) {
    if (!files || typeof files !== 'object' || Array.isArray(files)) throw Error(syncError());
    if (!files['manifest.json']) return { games: {} };
    var index = JSON.parse(files['manifest.json'].content);
    if (!index || !index.games || typeof index.games !== 'object' || Array.isArray(index.games)) throw Error(syncError());
    return index;
  }
  async function ghManifest(token, game, ctx) {
    var id = await gistEnsure(token, ctx, false);
    ctx.check();
    if (!id) return [];
    ctx.gistId = id;
    var gist = checked(await gh('GET', '/gists/' + id, token));
    if (!gist || gist.truncated) throw Error(syncError());
    var index = gistIndex(gist.files), out = [];
    Object.keys(gist.files).forEach(function (f) {
      if (f.indexOf(game + '__') !== 0 || !f.endsWith('.json')) return;
      out.push({ slot: f.slice(game.length + 2, -5), updatedAt: index.games[f] || '', id: f });
    });
    return out;
  }
  async function ghFileGet(token, fname, id) {
    var g = await gh('GET', '/gists/' + id, token);
    if (!g.ok) return null;
    var f = (g.data.files || {})[fname];
    if (!f) return null;
    if (f.truncated) {
      var raw = await fetch(f.raw_url).then(function (r) { return r.ok ? r.text() : null; }).catch(function () { return null; });
      return raw ? JSON.parse(raw) : null;
    }
    try { return JSON.parse(f.content); } catch (e) { return null; }
  }
  async function ghFilePut(token, game, slot, data, ctx) {
    var id = ctx.gistId || await gistEnsure(token, ctx, data !== null);
    ctx.check();
    if (!id) throw Error(changed());
    ctx.gistId = id;
    var fname = gistName(game, slot);
    var gist = checked(await gh('GET', '/gists/' + id, token));
    ctx.check();
    if (!gist || gist.truncated) throw Error(syncError());
    var index = gistIndex(gist.files), files = {};
    if (data === null) {
      if (!gist.files[fname]) throw Error(changed());
      delete index.games[fname];
      files[fname] = null;
    } else {
      index.games[fname] = nowISO();
      files[fname] = { content: JSON.stringify(data) };
    }
    files['manifest.json'] = { content: JSON.stringify(index) };
    checked(await gh('PATCH', '/gists/' + id, token, { files: files }));
    return true;
  }

  function msUrl(game, slot, suffix) {
    var base = 'https://graph.microsoft.com/v1.0/me/drive/special/approot:';
    var p = '/dsh-saves/' + encodeURIComponent(game) + '/' + encodeURIComponent(slot) + '.json';
    return base + p + (suffix || '');
  }
  async function msManifest(token, game) {
    var res = await fetch('https://graph.microsoft.com/v1.0/me/drive/special/approot:/dsh-saves/' + encodeURIComponent(game) + ':/children', { headers: { Authorization: 'Bearer ' + token } });
    if (res.status === 404) return [];          // 还没上传过：应用文件夹里没有这个游戏（正常，不是错误）
    if (!res.ok) throw new Error('HTTP ' + res.status);
    var r = await res.json();
    if (!r || !Array.isArray(r.value) || r['@odata.nextLink'] ||
        r.value.some(function (item) { return !item || typeof item.name !== 'string'; })) throw Error(syncError());
    return r.value.filter(function (f) { return f.name.endsWith('.json'); })
      .map(function (f) { return { slot: f.name.slice(0, -5), updatedAt: f.lastModifiedDateTime }; });
  }
  async function msFileGet(token, game, slot) {
    var r = await fetch(msUrl(game, slot, ':/content'), { headers: { Authorization: 'Bearer ' + token } });
    if (!r.ok) return null;
    try { return await r.json(); } catch (e) { return null; }
  }
  async function msFilePut(token, game, slot, data) {
    var r = await fetch(msUrl(game, slot, ':/content'), {
      method: 'PUT', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify(data),
    });
    checked(r);
    return true;
  }

  // 旧服务共用同步计划。每个异步边界检查原账号和本机槽位。
  function legacyContext(Account) {
    var u = Account.current();
    if (!u) throw Error(siteText("arcade.copy.71066094e9b9","先登录"));
    var provider = Account.backend(), session = serverToken();
    if (!provider) throw Error(siteText("games.acct.noCloud","未绑定云账号"));
    function binding(user) {
      var p = user && user.providers[provider];
      return p && JSON.stringify([p.oid, p.login, p.boundAt]);
    }
    var initial = binding(u);
    return { provider: provider, uid: u.uid, check: function () {
      if (u.uid !== Account.currentUid() || session !== serverToken() ||
          provider !== Account.backend() || initial !== binding(Account.current())) throw Error(changed());
    }};
  }

  function indexSlots(slots) {
    if (!Array.isArray(slots)) throw Error(syncError());
    var index = new Map();
    for (var row of slots) {
      if (!row || typeof row.slot !== 'string' || !row.slot || index.has(row.slot)) throw Error(syncError());
      index.set(row.slot, row);
    }
    return index;
  }
  async function legacyList(ctx, game) {
    if (ctx.provider === 'github') return ghManifest(ctx.token, game, ctx);
    if (ctx.provider === 'microsoft') return msManifest(ctx.token, game);
    var data = checked(await api('/api/saves?game=' + encodeURIComponent(game)));
    if (!data || data.game !== game) throw Error(syncError());
    return data.slots;
  }
  async function legacyGet(ctx, game, row) {
    if (ctx.provider === 'github') return ghFileGet(ctx.token, row.id, ctx.gistId);
    if (ctx.provider === 'microsoft') return msFileGet(ctx.token, game, row.slot);
    var rec = checked(await api('/api/save?game=' + encodeURIComponent(game) + '&slot=' + encodeURIComponent(row.slot)));
    ctx.check();
    if (rec && rec.updatedAt && row.updatedAt && rec.updatedAt !== row.updatedAt) throw Error(changed());
    return rec && decryptSave(rec.data);
  }
  async function legacyPut(ctx, game, slot, data, previous) {
    if (ctx.provider === 'github') return ghFilePut(ctx.token, game, slot, data, ctx);
    if (ctx.provider === 'microsoft') return msFilePut(ctx.token, game, slot, data);
    var env = await encryptSave(data);
    if (!env) throw Error(siteText("arcade.copy.bd0fee8b9e2d","未解锁，这次只存了本地"));
    ctx.check();
    var result = checked(await api('/api/save', { method: 'PUT', guard: ctx.check, body: {
      game: game, slot: slot, data: env, enc: true, expectUpdatedAt: previous ? previous.updatedAt : 'missing',
    }}));
    return !!(result && result.ok && result.slot === slot);
  }
  async function legacyDelete(ctx, game, slot) {
    if (ctx.provider === 'server') {
      checked(await api('/api/save?game=' + encodeURIComponent(game) + '&slot=' + encodeURIComponent(slot), { method: 'DELETE', guard: ctx.check }));
    } else if (ctx.provider === 'microsoft') {
      var r = await fetch(msUrl(game, slot, ''), { method: 'DELETE', headers: { Authorization: 'Bearer ' + ctx.token } });
      if (!r.ok && r.status !== 404) throw Error('HTTP ' + r.status);
    } else {
      await ghFilePut(ctx.token, game, slot, null, ctx);
    }
  }

  function legacySyncMethods(Account) {
    async function legacySync(game, mode, target, validate) {
      var result = { ok: false, pulled: [], pushed: [] };
      try {
        var ctx = legacyContext(Account);
        result.provider = ctx.provider;
        var local = indexSlots(mode === 'list' || mode === 'delete' ? [] : Account.slots(game));
        var original = new Map();
        local.forEach(function (_, slot) { original.set(slot, localStorage.getItem(K.save(ctx.uid, game, slot))); });
        function unchanged(slot) {
          ctx.check();
          if (localStorage.getItem(K.save(ctx.uid, game, slot)) !== (original.get(slot) || null)) throw Error(changed());
        }
        if (ctx.provider !== 'server') {
          ctx.token = await Account._cloudToken(ctx.provider);
          ctx.check();
          if (!ctx.token) throw Error(siteText("arcade.copy.2be88d1d7142","云令牌失效"));
        }
        var remote = indexSlots(await legacyList(ctx, game));
        ctx.check();
        if (mode === 'list') return { ok: true, provider: ctx.provider, remote: Array.from(remote.values()) };
        if (mode === 'delete') {
          if (!remote.has(target)) throw Error(changed());
          await legacyDelete(ctx, game, target);
          return { ok: true, provider: ctx.provider };
        }
        // Validate before starting the batch. A missing timestamp is not an empty cloud slot.
        var plan = [];
        for (var slot of new Set([...local.keys(), ...remote.keys()])) {
          var here = local.get(slot), there = remote.get(slot);
          var a = here && Date.parse(here.updatedAt), b = there && Date.parse(there.updatedAt);
          if (here && there && mode !== 'pull' && (!Number.isFinite(a) || !Number.isFinite(b))) throw Error(changed());
          if (there && (mode === 'pull' || (mode === 'sync' && (!here || b > a)))) {
            plan.push({ slot: slot, pull: true, row: there });
          } else if (here && (mode === 'push' || (mode === 'sync' && (!there || a > b)))) {
            plan.push({ slot: slot, pull: false, row: there });
          }
        }
        for (var step of plan) {
          unchanged(step.slot);
          if (step.pull) {
            var data = await legacyGet(ctx, game, step.row);
            unchanged(step.slot);
            if (data == null || (validate && !(await validate(data)))) throw Error(syncError());
            unchanged(step.slot);
            var saved = Account.savePut(game, step.slot, data, { noServer: true, updatedAt: step.row.updatedAt,
              cloud: { provider: ctx.provider, at: nowISO() } });
            if (!saved.ok) throw Error(saved.err);
            result.pulled.push(step.slot);
          } else {
            // Read the persisted representation. Games may return decrypted objects from saveGet.
            var record = JSON.parse(original.get(step.slot));
            if (!record || record.data == null || !(await legacyPut(ctx, game, step.slot, record.data, step.row))) {
              throw Error(syncError());
            }
            ctx.check();
            result.pushed.push(step.slot);
          }
        }
        if (mode === 'sync') emit({ type: 'sync', game: game });
        result.ok = true;
      } catch (error) {
        result.err = error.message || syncError();
        result.status = error.status;
      }
      return result;
    }

    return {
      /** 这份账号现在能往哪同步：优先云后端，其次绑定的 GitHub/微软云盘 */
      backend: function () {
        var u = Account.current();
        if (!u) return null;
        if (serverMode()) return 'server';
        if (u.providers.github) return 'github';
        if (u.providers.microsoft) return 'microsoft';
        return null;
      },
      syncNow: function (game, validate) { return legacySync(game, 'sync', null, validate); },
      pushAll: function (game) { return legacySync(game, 'push'); },
      pullAll: function (game, validate) { return legacySync(game, 'pull', null, validate); },
      cloudSummary: function (game) { return legacySync(game, 'list'); },
      cloudDelete: function (game, slot) { return legacySync(game, 'delete', slot); },
    };
  }

  // 本机按用户和游戏分开保存。加密回写和下载请求需用 noServer。
  const MAX_SAVE_BYTES = 1024 * 1024;          // 单份存档上限 1MB（localStorage 5MB 总配额）

  function localSaveMethods(Account) {
    return {
      slots: function (game) {
        var id = Account.currentUid();
        if (!id) return [];
        var m = readJSON(K.manifest(id, game), {});
        return Object.keys(m).map(function (slot) { return { slot: slot, updatedAt: m[slot].updatedAt, bytes: m[slot].bytes }; })
          .sort(function (a, b) { return String(b.updatedAt).localeCompare(String(a.updatedAt)); });
      },
      saveGet: function (game, slot) {
        var id = Account.currentUid();
        if (!id) return null;
        var rec = readJSON(K.save(id, game, slot), null);
        return rec && typeof rec.data !== 'undefined' ? rec.data : null;
      },
      saveInfo: function (game, slot) {
        var id = Account.currentUid();
        if (!id) return null;
        var rec = readJSON(K.save(id, game, slot), null);
        return rec ? { updatedAt: rec.updatedAt, bytes: rec.bytes, cloud: rec.cloud || null } : null;
      },
      savePut: function (game, slot, data, opts) {
        var id = Account.currentUid();
        if (!id) return { ok: false, err: siteText("arcade.copy.33d341791ccc","先登录再存") };
        var body = JSON.stringify(data);
        if (body == null) return { ok: false, err: syncError() };
        if (body.length > MAX_SAVE_BYTES) return { ok: false, err: siteText("arcade.copy.e7815ec9c389","这份存档太大了（>") + Math.round(MAX_SAVE_BYTES / 1024) + 'KB）' };
        var savedAt = opts && opts.noServer && opts.updatedAt;
        var rec = { updatedAt: Number.isFinite(Date.parse(savedAt)) ? savedAt : nowISO(),
          bytes: body.length, data: data, cloud: (opts && opts.cloud) || null };
        const db = loadDB(), user = db.users[id];
        if (!user) return { ok: false, err: siteText('arcade.copy.33d341791ccc', '先登录再存') };
        const index = K.manifest(id, game);
        const manifest = readJSON(index, {});
        Object.defineProperty(manifest, slot, { value: { updatedAt: rec.updatedAt, bytes: rec.bytes }, enumerable: true });
        const edits = [[K.save(id, game, slot), rec], [index, manifest]];
        // Only touch the profile on first use. An unindexed slot would survive account removal.
        if (!Object.prototype.hasOwnProperty.call(user.games || {}, game)) {
          user.games = { ...user.games, [game]: true };
          edits.push([K.accounts, db]);
        }
        const result = writeBatch(edits);
        if (!result.ok) return result;
        /* 云账号：顺手推到服务端（失败不阻塞本地存档，由 syncNow/下次上传补）
           上传的是**密文**（未解锁就不传，避免明文落库） */
        if (serverMode() && !(opts && opts.noServer)) {
          void (async function () {
            var session = serverToken();
            var envl = await encryptSave(data);
            if (id !== Account.currentUid() || session !== serverToken()) return;
            if (!envl) { console.warn(siteText("arcade.copy.bd0fee8b9e2d","[account] 未解锁（缺少加密密钥），这次只存了本地")); return; }
            var r = await api('/api/save', { method: 'PUT', body: { game: game, slot: slot, data: envl, enc: true, expectUpdatedAt: (opts && opts.expectUpdatedAt) || '' } });
            if (!r.ok && !r.offline && r.status !== 409) console.warn(siteText("arcade.copy.b6e79da69ec9","[account] 服务端存档失败：") + r.err);
          })();
        }
        /* 新的站点云存档（服务端托管钥匙）：登录过站点授权就一并写一份，失败不影响本地 */
        if (!(opts && opts.noServer)) void Account.serverSavePut(game, slot, data, opts && opts.meta, false);
        emit({ type: 'save', game: game, slot: slot });
        return { ok: true, updatedAt: rec.updatedAt, bytes: rec.bytes };
      },
      saveDelete: function (game, slot, quiet) {
        var id = Account.currentUid();
        if (!id) return { ok: false, err: siteText("arcade.copy.71066094e9b9","先登录") };
        const index = K.manifest(id, game);
        const manifest = readJSON(index, {});
        delete manifest[slot];
        const saved = writeBatch([[K.save(id, game, slot)], [index, Object.keys(manifest).length ? manifest : undefined]]);
        if (!saved.ok) return saved;
        if (!quiet) emit({ type: 'save-delete', game: game, slot: slot });
        return { ok: true };
      },
    };
  }

  // 授权回调、PKCE 和第三方存储访问。
  function oauthMethods(Account) {
    return {
      _pkce: async function () {
        var verifier = b64url(bytes(48));
        var challenge = b64url(await crypto.subtle.digest('SHA-256', enc(verifier)));
        return { verifier: verifier, challenge: challenge, state: b64url(bytes(16)) };
      },
      /** 开弹窗 → 回调页把 code postMessage 回来；关掉弹窗也算取消 */
      _popup: function (url, provider, state) {
        return new Promise(function (resolve) {
          var w = 640, h = 720;
          var left = Math.max(0, (screen.width - w) / 2), top = Math.max(0, (screen.height - h) / 2);
          const popup = window.open(url, 'dsh-oauth', 'width=' + w + ',height=' + h + ',left=' + left + ',top=' + top);
          if (!popup) { resolve(null); return; }
          writeJSON(K.oauth, { provider: provider, state: state, at: Date.now() });
          var done = false;
          function finish(code) {
            if (done) return; done = true;
            removeKey(K.oauth);
            removeEventListener('message', onMsg);
            clearInterval(timer);
            try { if (popup && !popup.closed) popup.close(); } catch (e) { /* ignore */ }
            resolve(code);
          }
          function onMsg(e) {
            var d = e.data || {};
            if (d.type !== 'dsh-oauth' || d.provider !== provider) return;
            if (d.state !== state) { finish(null); return; }        // state 不匹配 = 可能被塞了别人的 code
            finish(d.code || null);
          }
          addEventListener('message', onMsg);
          var timer = setInterval(function () { if (popup && popup.closed) finish(null); }, 700);
          setTimeout(function () { finish(null); }, 5 * 60 * 1000);
        });
      },
      _msToken: async function (params) {
        var c = cfg().microsoft;
        return fetch('https://login.microsoftonline.com/' + c.tenant + '/oauth2/v2.0/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams(Object.assign({ client_id: c.clientId, redirect_uri: cfg().redirect, scope: c.scope }, params)).toString(),
        }).then(function (r) { return r.json(); }).catch(function (e) { return { error: 'cors', error_description: String(e.message) }; });
      },
      /** 拿一个还能用的云访问令牌（微软与 GitHub 的会顺手刷新） */
      _cloudToken: async function (provider) {
        var db = loadDB(), u = db.users[Account.currentUid()];
        var p = u && u.providers && u.providers[provider];
        if (!p) return null;
        if (provider === 'github') {
          /* 本机模式的令牌在 sessionStorage；云模式的令牌在服务端，前端根本拿不到。
             M23：GitHub 即账号，令牌另记一份在 localStorage（K.ghtokKeep），关标签页不用重登。 */
          var bag = readSess(K.ghtok, {});
          var gtok = bag[u.uid];
          if (gtok) return gtok;
          var keep = readJSON(K.ghtokKeep, null);
          if (keep && keep.token && (!keep.uid || keep.uid === u.uid)) return keep.token;
          return null;
        }
        if (Date.now() < (p.exp || 0)) return p.access;
        if (!p.refresh) return null;
        var t = await Account._msToken({ grant_type: 'refresh_token', refresh_token: p.refresh });
        if (!t.access_token || Account.currentUid() !== u.uid) return null;
        // Another tab may have written the local profile during the token refresh.
        db = loadDB();
        var fresh = db.users[u.uid] && db.users[u.uid].providers[provider];
        if (!fresh || fresh.oid !== p.oid || fresh.refresh !== p.refresh) return null;
        p = fresh;
        p.access = t.access_token; p.refresh = t.refresh_token || p.refresh;
        p.exp = Date.now() + (t.expires_in || 3600) * 1000 - 60000;
        saveDB(db);
        return p.access;
      },
    };
  }

  // GitHub 设备码登录和中继通道。
  var relayOk = null;                                      // 中继可达性缓存（设备码要用）

  const GH_TOKEN_URL = 'https://github.com/login/oauth/access_token';
  /** 配了中继（Cloudflare Worker，见 tools/oauth-relay-worker.js）就把这两个端点改成走中继 */
  function ghUrl(url) {
    var relay = String((cfg().github.relay) || '').replace(/\/+$/, '');
    if (!relay) return url;
    var map = {};
    map[GH_TOKEN_URL] = relay + '/oauth/access_token';
    map['https://github.com/login/device/code'] = relay + '/login/device/code';
    return map[url] || url;
  }
  function ghCandidates(url, relayAlive) {
    var direct = url, viaRelay = ghUrl(url);
    if (viaRelay === direct) return [direct];
    /* 中继已知不可达就别先撞它（会让每次请求白等一个超时） */
    return relayAlive === false ? [direct] : [viaRelay, direct];
  }
  /** 中继可达性：探一次并缓存（OPTIONS 不打业务接口，4s 超时） */
  async function relayAlive(relay) {
    if (relayOk !== null) return relayOk;
    try {
      var r = await fetchTimeout(relay + '/login/device/code', { method: 'OPTIONS', cache: 'no-store' }, 4000);
      relayOk = r.status >= 200 && r.status < 500;          // 有响应就算活着（内容对不对由业务请求管）
    } catch (e) { relayOk = false; }
    return relayOk;
  }
  async function relayProbeUsed() {
    var relay = String((cfg().github.relay) || '').replace(/\/+$/, '');
    return relay ? relayAlive(relay) : false;
  }
  async function ghPost(url, body, mode) {
    var headers = { Accept: 'application/json' };
    var payload;
    if (mode === 'form') {
      headers['Content-Type'] = 'application/x-www-form-urlencoded';
      payload = new URLSearchParams(body).toString();
    } else {
      headers['Content-Type'] = 'application/json';
      payload = JSON.stringify(body);
    }
    var r = await fetchTimeout(url, { method: 'POST', headers: headers, body: payload }, 9000);
    var text = await r.text();    var json = null;
    try { json = JSON.parse(text); } catch (e) { json = { raw: String(text).slice(0, 120) }; }
    return { status: r.status, ok: r.ok, json: json };
  }
  function why(e) {
    if (!e) return siteText("account.unknown","未知");
    if (e.name === 'TypeError') return siteText("arcade.copy.bd8cdd5cd5f8","CORS/网络被挡(TypeError)");
    return (e.name || 'Error') + ': ' + (e.message || '');
  }
  /** M23：GitHub 设备码流程（绑定与登录共用；finish(token, extra) 决定把令牌交给谁）。
   *  云模式：整条流程在 Worker 里跑，前端只拿到 9 位码；本机模式：先 form 再 json 直连。 */
  async function githubDeviceFlow(Account, onCode, finish) {
    const operation = beginOperation();
    var c = cfg().github;
    if (!c.clientId) return { ok: false, err: siteText("arcade.copy.6ef462914b84","还没配 GitHub client_id（见 /games/auth-config.js）") };

    if (serverMode()) {
      var start = await operation.request('/api/gh/device/start', { method: 'POST', body: { client_id: c.clientId } });
      if (!start.ok) return { ok: false, err: siteText("arcade.copy.47854837e994","拿设备码失败：") + start.err };
      if (onCode) onCode({ user_code: start.data.user_code, verification_uri: start.data.verification_uri, expires_in: start.data.expires_in });
      var deadline = Date.now() + Math.min(start.data.expires_in || 900, 900) * 1000;
      var wait = Math.max(3, start.data.interval || 5) * 1000;
      while (Date.now() < deadline) {
        await new Promise(function (s) { setTimeout(s, wait); });
        var p = await operation.request('/api/gh/device/poll', { method: 'POST' });
        if (p.ok && p.data && p.data.ok) return Account._bindServerGithub(p.data);
        if (!p.ok) return { ok: false, err: siteText("arcade.copy.9446a3b3202b","设备码失败：") + p.err };
        if (p.ok && p.data && !p.data.pending) return { ok: false, err: siteText("arcade.copy.11a1cb187fa5","设备码没被授权") };
      }
      return { ok: false, err: siteText("arcade.copy.333b8e830274","设备码超时（重新发起即可）") };
    }

    /* M23.1：设备码在浏览器里**必须**经过中继（GitHub 的换 token 接口不给跨域头）。
       中继不可达时不要白等：先快速探一下，直接给一条能走的路（令牌码），而不是让 UI 转圈。 */
    var relay = String(cfg().github.relay || '').replace(/\/+$/, '');
    if (relay && !(await relayAlive(relay))) {
      return {
        ok: false,
        err: siteText("arcade.copy.0a875e2ef352","设备码这条路要经过中继（") + relay + siteText("arcade.copy.951191f35f75","），但当前网络连不上它（可能是网络/DNS 屏蔽或中继没部署）——改用「🔑 令牌码」只要 3 步；换个网络再点设备码也行"),
        tried: [siteText("arcade.copy.d1e88fb074e9","relay 可达性检查失败")],
      };
    }

    var dc = await ghTokenWithFallback({ client_id: c.clientId, scope: c.scope }, 'https://github.com/login/device/code');
    var r = dc.data || {};
    if (!r.device_code) return { ok: false, err: siteText("arcade.copy.47854837e994","拿设备码失败：") + (r.error || siteText("arcade.copy.ffa8c6f0b661","网络/CORS 受限")) + siteText("arcade.copy.c82c6517dd3f","（尝试记录：") + dc.tried.join(' ｜ ') + '）', tried: dc.tried };
    if (onCode) onCode({ user_code: r.user_code, verification_uri: r.verification_uri, expires_in: r.expires_in });
    var dl2 = Date.now() + Math.min(r.expires_in || 900, 900) * 1000;
    while (Date.now() < dl2) {
      await new Promise(function (s) { setTimeout(s, (r.interval || 5) * 1000); });
      var t = await ghTokenWithFallback({
        client_id: c.clientId, device_code: r.device_code,
        grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
      });
      var tj = t.data || {};
      if (!operation.current()) return staleAccount();
      if (tj.access_token) return finish(tj.access_token, ghTokenExtra(tj));
      if (tj.error && tj.error !== 'authorization_pending' && tj.error !== 'slow_down') {
        return { ok: false, err: siteText("arcade.copy.9446a3b3202b","设备码失败：") + (tj.error_description || tj.error) + '（' + t.tried.join(' ｜ ') + '）' };
      }
      if (!t.data) return { ok: false, err: siteText("arcade.copy.32a4efa9579c","设备码轮询被挡：") + t.tried.join(' ｜ ') };
    }
    return { ok: false, err: siteText("arcade.copy.333b8e830274","设备码超时（重新发起即可）") };
  }

  /** 依次用 form / json（并在配了中继时先走中继）POST；返回 {data, tried, mode} */
  async function ghTokenWithFallback(body, url) {
    var tried = [];
    var targets = ghCandidates(url || GH_TOKEN_URL, await relayProbeUsed());
    var modes = ['form', 'json'];
    for (var t = 0; t < targets.length; t++) {
      var label = targets.length > 1 && t === 0 ? 'relay' : 'direct';
      for (var i = 0; i < modes.length; i++) {
        try {
          var res = await ghPost(targets[t], body, modes[i]);
          if (res.json && (res.json.access_token || res.json.error || res.json.device_code)) {
            tried.push(label + '/' + modes[i] + ' → HTTP ' + res.status + (res.json.error ? ' (' + res.json.error + ')' : ' ✓'));
            return { data: res.json, tried: tried, mode: label + '/' + modes[i], status: res.status };
          }
          tried.push(label + '/' + modes[i] + ' → HTTP ' + res.status + siteText("arcade.copy.9c997f1e6ec9"," 响应无法解析"));
        } catch (e) {
          tried.push(label + '/' + modes[i] + ' → ' + why(e));
        }
      }
    }
    return { data: null, tried: tried };
  }
  /** 用假 code 空跑一遍，看浏览器到底能不能读到 GitHub 的响应（用户点一下就出结论） */
  async function probeGitHubChannel() {
    var c = cfg().github;
    var rows = [];
    var cases = [
      { name: siteText("arcade.copy.9ce7b4213d7c","form 换 token（不触发预检）"), run: function () { return ghPost(ghUrl(GH_TOKEN_URL), { client_id: c.clientId, code: 'diagnostic', code_verifier: 'v'.repeat(43), redirect_uri: cfg().redirect }, 'form'); } },
      { name: siteText("arcade.copy.68b42679451b","json 换 token（触发预检）"), run: function () { return ghPost(ghUrl(GH_TOKEN_URL), { client_id: c.clientId, code: 'diagnostic', code_verifier: 'v'.repeat(43), redirect_uri: cfg().redirect }, 'json'); } },
      { name: siteText("arcade.copy.e38e8acf01e2","form 申请设备码"), run: function () { return ghPost(ghUrl('https://github.com/login/device/code'), { client_id: c.clientId, scope: c.scope }, 'form'); } },
      { name: siteText("arcade.copy.fb987b93f260","读取 api.github.com/user"), run: function () { return fetch('https://api.github.com/user', { headers: { Accept: 'application/vnd.github+json' } }).then(function (r) { return { status: r.status, ok: r.ok, json: { note: siteText("arcade.copy.6c32fe99c243","匿名请求（401 也算跨域正常）") } }; }); } },
    ];
    for (var i = 0; i < cases.length; i++) {
      try {
        var r = await cases[i].run();
        rows.push({ name: cases[i].name, ok: true, status: r.status, body: JSON.stringify(r.json).slice(0, 160) });
      } catch (e) {
        rows.push({ name: cases[i].name, ok: false, status: 0, body: why(e) });
      }
    }
    return rows;
  }

  /** GitHub 的 token 响应在「Expire user access tokens」开启时会多带 refresh_token / expires_in，
      这里把过期时间换算成本地时间戳存下来；没开就是空对象（长期令牌）。 */
  function ghTokenExtra(t) {
    if (!t || !t.refresh_token) return {};
    return { refresh: t.refresh_token, exp: Date.now() + (t.expires_in || 28800) * 1000 - 60000 };
  }

  // 第三方身份的本机或服务端绑定，保留原有入口。
  function providerMethods(Account) {
    return {
      /** GitHub 绑定状态（云模式下来自服务端；本地模式来自本机记录） */
      ghStatus: async function () {
        if (serverMode()) {
          var r = await api('/api/gh/status');
          if (r.ok) return r.data;
        }
        var u = Account.current();
        var g = u && u.providers && u.providers.github;
        return { bound: !!g, login: g ? g.login : '', avatar: g ? g.avatar : '', serverSide: false };
      },
      config: cfg,
      providerInfo: function () { return Account.current() ? Account.current().providers : {}; },
      /** extra 里可以带 refresh/exp（本地模式才需要；云模式下 token 不进前端，见 _bindServerGithub） */
      bindGitHubToken: async function (token, extra) {
        const operation = beginOperation();
        token = String(token || '').trim();
        if (!/^(gh[pousr]_|github_pat_)/.test(token)) return { ok: false, err: siteText("arcade.copy.81f8ced5e776","这不像 GitHub 令牌（应以 ghp_ / github_pat_ 开头）") };
        /* 云模式：令牌只发给自己的 Worker，由服务端保存（前端不留 token，gist 授权太宽，不能落地） */
        if (serverMode()) {
          var sr = await operation.request('/api/gh/token', { method: 'POST', body: { token: token } });
          if (!sr.ok) return { ok: false, err: siteText("arcade.copy.5e83241d4963","服务端校验令牌失败：") + sr.err };
          return Account._bindServerGithub(sr.data);
        }
        var me = await gh('GET', '/user', token);
        if (!operation.current()) return staleAccount();
        if (!me.ok) return { ok: false, err: siteText("arcade.copy.02fb7e95da3d","令牌无效或缺少权限：") + me.err };
        return Account._bind('github', Object.assign({
          token: token, login: me.data.login, name: me.data.name || me.data.login,
          avatar: me.data.avatar_url, boundAt: nowISO(),
        }, extra || {}));
      },
      /** 服务端绑定成功后只记"身份"，不记令牌 */
      _bindServerGithub: function (d) {
        return Account._bind('github', {
          login: d.login, name: d.login, avatar: d.avatar || '', gistId: d.gistId || '',
          serverSide: true, boundAt: nowISO(),
        });
      },
      /** GitHub OAuth（PKCE）：需要 auth-config.js 里填 clientId；设备码流程见 bindGitHubDevice */
      bindGitHubOAuth: async function () {
        const operation = beginOperation();
        var c = cfg().github;
        if (!c.clientId) return { ok: false, err: siteText("arcade.copy.6ef462914b84","还没配 GitHub client_id（见 /games/auth-config.js）") };
        var pk = await Account._pkce();
        // state 带上 provider 前缀：回调页只拿到 state 与 code，靠前缀才知道是谁的授权
        pk.state = 'github:' + pk.state;
        var url = 'https://github.com/login/oauth/authorize?' + new URLSearchParams({
          client_id: c.clientId, redirect_uri: cfg().redirect, scope: c.scope,
          state: pk.state, code_challenge: pk.challenge, code_challenge_method: 'S256',
        });
        var code = await Account._popup(url, 'github', pk.state);
        if (!operation.current()) return staleAccount();
        if (!code) return { ok: false, err: siteText("arcade.copy.ffe05baa8f79","授权被取消") };
        /* 云模式：把 code 交给服务端去换 token（带 PKCE verifier），令牌永远不进这个页面 */
        if (serverMode()) {
          var sr = await operation.request('/api/gh/bind', {
            method: 'POST',
            body: { code: code, client_id: c.clientId, redirect_uri: cfg().redirect, verifier: pk.verifier },
          });
          if (!sr.ok) return { ok: false, err: siteText("arcade.copy.a150271da989","服务端换 token 失败：") + sr.err, tried: ['server-side: ' + sr.err] };
          return Account._bindServerGithub(sr.data);
        }
        /* 本机模式（没配云后端）：只能在前端换 token —— 存 sessionStorage 而不是 localStorage，
           并且明确提示这条路的风险（gist 是全量授权） */
        var ex = await ghTokenWithFallback({ client_id: c.clientId, code: code, code_verifier: pk.verifier, redirect_uri: cfg().redirect });
        if (!ex.data || !ex.data.access_token) {
          return {
            ok: false,
            err: siteText("arcade.copy.b56b0b3ff922","换 token 失败：") + (ex.data ? (ex.data.error_description || ex.data.error || siteText("account.unknown","未知")) : siteText("arcade.copy.be3712121be3","浏览器读不到 GitHub 的响应")) +
              siteText("arcade.copy.c82c6517dd3f","（尝试记录：") + ex.tried.join(' ｜ ') + '）',
            tried: ex.tried,
          };
        }
        if (!operation.current()) return staleAccount();
        return Account.bindGitHubToken(ex.data.access_token, ghTokenExtra(ex.data));
      },
      /** 通道诊断：用户点一下就出结论（纯 GET/POST 空跑，用假 code，不会产生任何令牌） */
      diagnoseGitHub: probeGitHubChannel,
      /** GitHub 设备码流程：只需 client_id（OAuth App 里要勾选 Enable Device Flow）
       *  云模式：整条流程在 Worker 里跑，前端只拿到 9 位码；本机模式：先 form 再 json 直连。 */
      bindGitHubDevice: async function (onCode) {
        return githubDeviceFlow(Account, onCode, function (t, ex) { return Account.bindGitHubToken(t, ex); });
      },
      /** M23：设备码**登录**（没登录过也能用：拿到令牌直接建号/进号；已登录则等同绑定） */
      signInGitHubDevice: async function (onCode) {
        return githubDeviceFlow(Account, onCode, function (t, ex) { return Account.signInGitHub(t, ex); });
      },
      /** 微软账号：授权码 + PKCE（SPA 平台注册，无需 client secret） */
      bindMicrosoft: async function () {
        const operation = beginOperation();
        var c = cfg().microsoft;
        if (!c.clientId) return { ok: false, err: siteText("arcade.copy.4cc3e55b9f75","还没配 Microsoft client_id（见 /games/auth-config.js）") };
        var pk = await Account._pkce();
        pk.state = 'microsoft:' + pk.state;
        var url = 'https://login.microsoftonline.com/' + c.tenant + '/oauth2/v2.0/authorize?' + new URLSearchParams({
          client_id: c.clientId, response_type: 'code', redirect_uri: cfg().redirect, response_mode: 'query',
          scope: c.scope, state: pk.state, code_challenge: pk.challenge, code_challenge_method: 'S256', prompt: 'select_account',
        });
        var code = await Account._popup(url, 'microsoft', pk.state);
        if (!operation.current()) return staleAccount();
        if (!code) return { ok: false, err: siteText("arcade.copy.ffe05baa8f79","授权被取消") };
        var tok = await Account._msToken({ grant_type: 'authorization_code', code: code, code_verifier: pk.verifier });
        if (!operation.current()) return staleAccount();
        if (!tok.access_token) return { ok: false, err: siteText("arcade.copy.b56b0b3ff922","换 token 失败：") + (tok.error_description || tok.error || siteText("account.unknown","未知")) };
        var me = await fetch('https://graph.microsoft.com/v1.0/me', { headers: { Authorization: 'Bearer ' + tok.access_token } })
          .then(function (r) { return r.json(); }).catch(function () { return {}; });
        if (!operation.current()) return staleAccount();
        return Account._bind('microsoft', {
          access: tok.access_token, refresh: tok.refresh_token || '', exp: Date.now() + (tok.expires_in || 3600) * 1000 - 60000,
          oid: me.id || '', name: me.displayName || me.userPrincipalName || siteText("arcade.copy.0648c0d9accd","微软用户"), email: me.mail || me.userPrincipalName || '', boundAt: nowISO(),
        });
      },
      async unbind(provider) {
        const session = activeSession();
        const uid = session?.uid;
        const binding = uid && loadDB().users[uid]?.providers?.[provider];
        if (!binding || !['github', 'microsoft'].includes(provider)) {
          return { ok: false, err: siteText('arcade.copy.3520c3a43c88', '没绑定这个') };
        }
        const server = provider === 'github' && binding.serverSide;
        function unchanged(db = loadDB()) {
          return sameSession(session) && JSON.stringify(db.users[uid]?.providers?.[provider]) === JSON.stringify(binding);
        }
        let note = '';
        if (server) {
          if (!session.token) return staleAccount();
          const result = await confirmedPost('/api/gh/unbind', { client_id: cfg().github.clientId }, unchanged);
          if (!result.ok) return result;
          note = result.data.revoked
            ? siteText('arcade.copy.cebdd89d2be4', '已同时撤销 GitHub 授权')
            : siteText('arcade.copy.53d85b3b12c5', '服务端记录已删除');
        } else if (provider === 'github') {
          note = siteText('arcade.copy.08f6ffb6a652', '本机令牌已清除（可去 GitHub 设置里再撤销那次授权）');
        }
        const db = loadDB();
        if (!unchanged(db)) return localFailure(staleAccount().err, server);
        delete db.users[uid].providers[provider];
        const saved = saveDB(db);
        if (!saved.ok) return localFailure(saved.err, server);
        if (provider === 'github') forgetGitHub(uid);
        emit();
        return { ok: true, note };
      },
      signInGitHub: async function (token, extra) {
        const operation = beginOperation();
        token = String(token || '').trim();
        if (!/^(gh[pousr]_|github_pat_)/.test(token)) return { ok: false, err: siteText("arcade.copy.81f8ced5e776","这不像 GitHub 令牌（应以 ghp_ / github_pat_ 开头）") };
        if (serverMode()) {
          /* 云后端模式下账号由服务端持有，这里只做"已登录时的绑定"，避免两套身份打架 */
          if (!Account.currentUid()) return { ok: false, err: siteText("arcade.copy.0e6dfdd81052","云后端模式下请先用账号密码登录，再绑定 GitHub") };
          return Account.bindGitHubToken(token, extra);
        }
        var me = await gh('GET', '/user', token);
        if (!operation.current()) return staleAccount();
        if (!me.ok) return { ok: false, err: siteText("arcade.copy.02fb7e95da3d","令牌无效或缺少权限：") + me.err };
        var login = String(me.data.login || '').trim();
        if (!login) return { ok: false, err: siteText("arcade.copy.c198023fb76f","GitHub 没返回用户名") };
        var db = loadDB(), found = null, lower = login.toLowerCase();
        /* 已经有同 login 的记录（例如老账号绑过 GitHub）→ 复用，进度与存档槽都跟着走 */
        Object.keys(db.users).forEach(function (k) {
          var u = db.users[k], g = u.providers && u.providers.github;
          if (g && String(g.login || '').toLowerCase() === lower) found = found || u;
        });
        if (!found) {
          var uid = 'gh-' + lower;
          found = db.users[uid] || { uid: uid, name: login, email: '', createdAt: nowISO(), providers: {}, games: {} };
          found.name = found.name || login;
          db.users[uid] = found;
          var w = saveDB(db);
          if (!w.ok) return { ok: false, err: w.err };
        }
        const saved = Account._setSession(found.uid);
        if (!saved.ok) return saved;
        /* 令牌记在 localStorage：不然每次开标签页都要重做一遍设备码（"更方便"就无从谈起）。
           公用电脑上玩完点「解绑」即可清掉。 */
        writeJSON(K.ghtokKeep, { uid: found.uid, login: login, token: token, at: nowISO() });
        var r = Account._bind('github', {
          token: token, login: login, name: me.data.name || login, avatar: me.data.avatar_url, boundAt: nowISO(),
        }, extra);
        if (!r.ok) return r;
        return { ok: true, uid: found.uid, user: Account.current(), created: !found.createdAt || false, provider: 'github', info: r.info };
      },
      /** 已经记住过令牌（上次登录留着的那份）：一键回来，不用再走设备码 */
      rememberedGitHub: function () {
        var r = readJSON(K.ghtokKeep, null);
        return r && r.token ? { login: r.login || '', at: r.at || '' } : null;
      },
      ghToken: function () { var r = readJSON(K.ghtokKeep, null); return r && r.token ? r.token : null; },
      /** 用记住的令牌直接登录（令牌失效会返回 ok:false，UI 再引导去设备码/粘贴） */
      signInGitHubRemembered: async function () {
        var r = readJSON(K.ghtokKeep, null);
        if (!r || !r.token) return { ok: false, err: siteText("arcade.copy.b49d7229a0e3","这台设备还没记住令牌") };
        return Account.signInGitHub(r.token);
      },
      _bind: function (provider, data) {
        var db = loadDB(), u = db.users[Account.currentUid()];
        if (!u) return { ok: false, err: siteText("arcade.copy.71066094e9b9","先登录") };
        u.providers = u.providers || {};
        /* 本机模式的 GitHub 令牌一律不写进账号记录（那是 localStorage）：挪到 sessionStorage */
        if (provider === 'github' && data && data.token) {
          var bag = readSess(K.ghtok, {});
          bag[u.uid] = data.token;
          writeSess(K.ghtok, bag);
          data = Object.assign({}, data);
          delete data.token;
        }
        u.providers[provider] = data;
        var w = saveDB(db);
        if (!w.ok) return { ok: false, err: w.err };
        emit({ type: 'bind', provider: provider });
        return { ok: true, provider: provider, info: publicUser(u).providers[provider] };
      },
    };
  }

  const SESSION_DAYS = 30;

  function clearSession() {
    return writeBatch([[ENC_KEY], [K.session]]);
  }

  function currentUid() {
    const session = readJSON(K.session, null);
    if (!session?.uid) return null;
    if (session.exp && session.exp <= Date.now()) {
      clearSession();
      return null;
    }
    return session.uid;
  }

  async function logout() {
    const session = activeSession();
    if (session?.token) {
      try {
        await api('/api/logout', { method: 'POST', guard() {
          if (!sameSession(session)) throw Error(staleAccount().err);
        } });
      } catch { /* 本机退出允许断网。 */ }
    }
    if (!sameSession(session)) return staleAccount();
    const result = clearSession();
    if (result.ok) emit();
    return result;
  }

  // Capture both indexes and payloads. A write during a slow server response may
  // replace a slot without changing its timestamp, even in another tab.
  function captureSaves(user) {
    const entries = new Map();
    for (const game of Object.keys(user.games || {})) {
      const index = K.manifest(user.uid, game);
      const raw = localStorage.getItem(index);
      entries.set(index, raw);
      const slots = raw === null ? {} : JSON.parse(raw);
      for (const slot of Object.keys(slots)) {
        const key = K.save(user.uid, game, slot);
        entries.set(key, localStorage.getItem(key));
      }
    }
    return entries;
  }

  // Only the legacy Worker and the selected local arcade profile are in scope.
  // SiteAuth, SiteSaves, GitHub files and OneDrive files have separate owners.
  async function removeProfile(confirmName, expected) {
    const session = activeSession();
    const uid = session?.uid;
    const user = uid && loadDB().users[uid];
    if (!user || user.uid !== uid) return { ok: false, err: siteText('arcade.copy.71066094e9b9', '先登录') };
    if (String(confirmName || '').trim() !== user.name) {
      return { ok: false, err: siteText('arcade.copy.29560a98838e', '名字不匹配') };
    }
    const server = Boolean(user.server && session.token);
    if (expected && (uid !== expected.uid || expected.server !== server)) return staleAccount();
    if ((user.server && !server && !expected) || (!user.server && session.token)) return staleAccount();

    const saves = captureSaves(user);
    const original = JSON.stringify(user);
    function unchanged(db = loadDB()) {
      if (!sameSession(session) || JSON.stringify(db.users[uid]) !== original) return false;
      for (const [key, raw] of saves) if (localStorage.getItem(key) !== raw) return false;
      return true;
    }
    if (server) {
      const response = await confirmedPost('/api/deleteAccount', { confirm: user.name }, unchanged);
      if (!response.ok) return response;
    }

    // Re-read every account so unrelated profile updates survive the request.
    const db = loadDB();
    if (!unchanged(db)) return localFailure(staleAccount().err, server);
    delete db.users[uid];
    const edits = [[K.accounts, db], [ENC_KEY], [K.session]];
    for (const key of saves.keys()) edits.push([key]);
    if (readJSON(K.ghtokKeep, null)?.uid === uid) edits.push([K.ghtokKeep]);
    const saved = writeBatch(edits);
    if (!saved.ok) return localFailure(saved.err, server);
    forgetGitHub(uid);
    emit();
    return { ok: true };
  }

  function sessionMethods(Account) {
    let deleting = false;
    async function deleteAccount(confirmName, expected = undefined) {
      if (deleting) return { ok: false, err: siteText('games.del.working', '正在注销…') };
      deleting = true;
      try {
        return await removeProfile(confirmName, expected);
      } catch {
        return { ok: false, err: siteText('cloud.copy.130b4f7f9f33', '注销失败') };
      } finally {
        deleting = false;
      }
    }
    return {
      serverInfo() {
        const session = activeSession();
        return {
          base: apiBase(), configured: configuredBase(), relay: cfg().relay,
          enabled: Boolean(configuredBase() || cfg().relay), loggedIn: serverMode(),
          hasRecovery: typeof session?.hasRecovery === 'boolean' ? session.hasRecovery : undefined,
        };
      },
      serverAvailable: apiAvailable,
      logout,
      _setSession(uid, extra, key = null) {
        const previous = activeSession();
        const session = { uid, exp: Date.now() + SESSION_DAYS * 86400000 };
        if (previous?.uid === uid) session.hasRecovery = previous.hasRecovery;
        const edits = [[K.session, Object.assign(session, extra)]];
        if (key) edits.push([ENC_KEY, keyRecord(key.raw, key.name, key.salt)]);
        else if (previous?.uid !== uid) edits.push([ENC_KEY]);
        return writeBatch(edits);
      },
      currentUid,
      current() {
        const uid = Account.currentUid();
        if (!uid) return null;
        const user = loadDB().users[uid];
        if (!user) clearSession();
        return publicUser(user);
      },
      _raw() {
        const uid = Account.currentUid();
        return uid ? loadDB().users[uid] : null;
      },
      /** 今日云上传额度（账号面板显示"今天还能传几次"） */
      quota: async function () {
        if (!serverMode() || !configuredBase()) return { ok: false, err: siteText("arcade.copy.771daad147b7","没登录云账号"), local: true };
        var r = await api('/api/quota');
        return r.ok ? { ok: true, used: r.data.used, limit: r.data.limit, left: r.data.left, resetAt: r.data.resetAt } : { ok: false, err: r.err };
      },
      deleteAccount,
    };
  }

  // 将站点授权身份与旧游戏厅账号关联。
  function siteIdentityMethods(Account) {
    function grantId() {
      const status = Account.siteAuthStatus();
      return status.signedIn ? String(status.user?.sub || status.user?.id || '') : '';
    }

    return {
      siteMe: async function () {
        try {
          if (window.SiteAuth) {
            var u = await window.SiteAuth.refreshProfile().catch(function () { return null; });
            if (u && u.sub) return { id: u.sub, username: u.username, email: u.email, via: 'oauth' };
          }
          var r = await fetch('/api/auth/identity/me', { credentials: 'same-origin', cache: 'no-store' });
          return r.ok ? (await r.json()) : null;
        } catch (e) { return null; }
      },
      /** 站点授权登录态（供游戏 UI 判断该显示"授权登录"还是"已登录"） */
      siteAuthStatus: function () {
        try {
          if (!window.SiteAuth) return { available: false, signedIn: false, reason: 'no-sdk' };
          var s = window.SiteAuth.status();
          return { available: !!s.available, signedIn: !!s.signedIn, user: s.user || null, error: s.error || '' };
        } catch (e) { return { available: false, signedIn: false, reason: 'error' }; }
      },
      /** 发起站点授权（整页跳转；弹窗版见 SiteAuth.signInPopup） */
      siteSignIn: function (opts) {
        if (!window.SiteAuth) return { ok: false, err: siteText("arcade.copy.61ee23fb0f33","没有加载站点授权 SDK（/games/site-auth.js）") };
        window.SiteAuth.signIn(opts || {});
        return { ok: true, redirecting: true };
      },
      siteSignOut: async function () {
        const session = activeSession();
        try {
          if (window.SiteAuth) await window.SiteAuth.signOut({ global: true });
        } catch (e) { /* 网络失败也要清本地 */ }
        return sameSession(session) ? Account.logout() : staleAccount();
      },
      siteCredential: async function () {
        try {
          var r = await fetch('/api/games/arcade', { credentials: 'same-origin', cache: 'no-store' });
          return r.ok ? (await r.json()) : null;
        } catch (e) { return null; }
      },
      /** 站点身份 → 游戏厅自动登录；账号不存在就按派生名自动开一个。失败只回 {ok:false,err}，不抛。
       *  2026-10-08：优先用 OAuth 授权态（SiteAuth）；站点会话（域级 Cookie）只是兜底。 */
      signInSite: async function () {
        const original = activeSession(), grant = grantId();
        var cur = Account.current();
        if (cur) return { ok: true, already: true, name: cur.name };
        var me = await Account.siteMe();
        if (!sameSession(original) || grantId() !== grant) return staleAccount();
        if (!me || !me.id) return { ok: false, err: 'no-site-identity', hint: siteText("arcade.copy.94316fe60729","先登录站点账号（未登录时点「用站点账号登录」会自动带你过去）") };
        if (grant && String(me.id) !== grant) return staleAccount();
        var cr = await Account.siteCredential();
        if (!sameSession(original) || grantId() !== grant) return staleAccount();
        if (!cr || !cr.name || !cr.password) return { ok: false, err: 'no-credential', hint: siteText("arcade.copy.7fcec7834c01","站点后端没返回游戏厅凭据（/api/games/arcade）") };
        var r = await Account.login({ name: cr.name, password: cr.password });
        if (r && r.ok) {
          if (r.uid !== Account.currentUid() || grantId() !== grant) return staleAccount();
          Account._tagSite(me.id);
          return { ok: true, viaSite: true, name: cr.name, auto: cr.auto };
        }
        if (!sameSession(original) || grantId() !== grant) return staleAccount();
        var reg = await Account.register({ name: cr.name, password: cr.password });
        if (reg && reg.ok) {
          if (reg.uid !== Account.currentUid() || grantId() !== grant) return staleAccount();
          Account._tagSite(me.id);
          return { ok: true, viaSite: true, created: true, name: cr.name };
        }
        return { ok: false, err: (reg && reg.err) || (r && r.err) || 'login-failed' };
      },
      /** 在本机账号壳上记一笔"这个游戏厅账号属于哪个站点身份"（换设备时用来认领，不存令牌） */
      _tagSite: function (identityId) {
        var id = Account.currentUid();
        if (!id || !identityId) return;
        var db = loadDB(), u = db.users[id];
        if (!u) return;
        u.site = String(identityId);
        u.server = true;
        saveDB(db);
        emit();
      },
      /** 当前登录的游戏厅账号关联的站点身份（没有则空串） */
      siteIdentity: function () {
        var u = Account._raw();
        return (u && u.site) || '';
      },
      /** 把已有的游戏厅账号并进站点身份：验证旧口令 → 改成派生口令 → 后端记下绑定。
       *  老存档、榜单、GitHub 绑定全部原样保留（账号还是那个账号，只是换了把钥匙）。 */
      linkExisting: async function (name, password) {
        const original = activeSession(), grant = grantId();
        var nm = String(name || '').trim(), pw = String(password || '');
        if (!nm || !pw) return { ok: false, err: siteText("arcade.copy.1c48e4a5a2d3","填一下旧账号名和口令") };
        var me = await Account.siteMe();
        if (!sameSession(original) || grantId() !== grant) return staleAccount();
        if (!me || !me.id) return { ok: false, err: siteText("arcade.copy.e0f776b5d95d","先登录站点账号") };
        if (grant && String(me.id) !== grant) return staleAccount();
        var cr = await Account.siteCredential();
        if (!sameSession(original) || grantId() !== grant) return staleAccount();
        if (!cr || !cr.password) return { ok: false, err: siteText("arcade.copy.abcb5efa2580","拿不到派生口令") };
        var li = await Account.login({ name: nm, password: pw });
        if (!li || !li.ok) return { ok: false, err: (li && li.err) || siteText("arcade.copy.fc2cd949d652","旧账号登录失败") };
        if (li.uid !== Account.currentUid() || grantId() !== grant) return staleAccount();
        var ch = await Account.changePassword(pw, cr.password);
        if (!ch || !ch.ok) return { ok: false, err: (ch && ch.err) || siteText("arcade.copy.bda4cc501575","换口令失败") };
        if (li.uid !== Account.currentUid() || grantId() !== grant) return staleAccount();
        try {
          var r = await fetch('/api/games/arcade/link', {
            method: 'POST', credentials: 'same-origin',
            headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: nm }),
          });
          if (!r.ok) return { ok: false, err: siteText("arcade.copy.78a7e0254961","绑定记录失败(") + r.status + ')' };
        } catch (e) { return { ok: false, err: siteText("arcade.copy.62bed4c59e30","绑定记录失败") }; }
        return { ok: true, name: nm };
      },
    };
  }

  // 站点云存档桥接层，异步操作以原身份和列表版本为准。
  function siteSaveMethods(Account) {
    function siteGuard(sdk) {
      var uid = Account.currentUid(), linked = Account.siteIdentity();
      var auth = window.SiteAuth, grant = auth && auth.status();
      var owner = grant && grant.signedIn && grant.user && grant.user.sub;
      function check() {
        var active = auth && auth.status();
        if (!owner || sdk !== window.SiteSaves || auth !== window.SiteAuth || uid !== Account.currentUid() ||
            linked !== Account.siteIdentity() || (uid && !linked) || (linked && linked !== owner) ||
            !active || !active.signedIn || !active.user || active.user.sub !== owner || active.clientId !== grant.clientId) {
          throw Error(changed());
        }
      }
      check();
      return check;
    }

    return {
      serverSaves: function () { return window.SiteSaves || null; },
      /** 服务端云存档是否可用（需要 SiteAuth 已授权 + 后端 saves 端点在线） */
      serverSavesAvailable: async function () {
        var s = window.SiteSaves;
        if (!s) return false;
        try { return await s.available(); } catch (e) { return false; }
      },
      serverSavePut: async function (game, slot, data, meta, migrated, localTime) {
        var s = window.SiteSaves;
        if (!s) return { ok: false, err: 'no-sdk' };
        try {
          var check = siteGuard(s);
          if (!(await s.available())) return { ok: false, err: 'not-available' };
          check();
          var view;
          if (localTime) {
            view = await s.snapshot(game);
            check();
            var previous = view.slots.find(function (row) { return row.slot === slot; });
            if (previous && !(Date.parse(localTime) > Date.parse(previous.updatedAt))) throw Error(changed());
            if (Account.saveInfo(game, slot)?.updatedAt !== localTime) throw Error(changed());
          }
          return await s.put(game, slot, data, meta, migrated, view);
        } catch (e) { return { ok: false, err: e.message }; }
      },
      serverSaveGet: async function (game, slot) {
        var s = window.SiteSaves;
        if (!s) return null;
        try {
          var check = siteGuard(s);
          var before = Account.saveInfo(game, slot);
          if (!(await s.available())) return null;
          check();
          var row = await s.get(game, slot);
          check();
          if (!row) return null;
          if (row.data == null) throw Error(syncError());
          // A read may return an older remote version without replacing a newer local one.
          var cached = false;
          if (Account.currentUid() && (!before || Date.parse(row.updatedAt) > Date.parse(before.updatedAt))) {
            var now = Account.saveInfo(game, slot);
            if ((before && before.updatedAt) !== (now && now.updatedAt)) throw Error(changed());
            var saved = Account.savePut(game, slot, row.data, { noServer: true, updatedAt: row.updatedAt, cloud: 'site' });
            if (!saved.ok) throw Error(saved.err);
            cached = true;
          }
          return { ok: true, cached: cached, data: row.data, meta: row.meta, updatedAt: row.updatedAt, migrated: row.migrated };
        } catch (e) { return { ok: false, err: e.message }; }
      },
      serverSaveList: async function (game) {
        var s = window.SiteSaves;
        if (!s) return [];
        try { if (!(await s.available())) return []; return await s.list(game); } catch (e) { return []; }
      },
      serverSaveDelete: async function (game, slot) {
        var s = window.SiteSaves;
        if (!s) return { ok: false, err: 'no-sdk' };
        try {
          var check = siteGuard(s);
          var view = await s.snapshot(game);
          check();
          return await s.remove(game, slot, view);
        } catch (e) { return { ok: false, err: e.message }; }
      },
      serverSummary: async function () {
        var s = window.SiteSaves;
        if (!s) return null;
        try { if (!(await s.available())) return null; return await s.summary(); } catch (e) { return null; }
      },
      /**
       * 一次性迁移：把**老存档**（本地明文，以及老云端用口令派生密钥加密的密文）搬进服务端托管存档。
       *
       * 为什么要迁：老密文的钥匙由游戏厅口令派生，而站内游戏已经不再让用户记这个口令了
       * （站点账号授权登录）。钥匙还在（后端派发的凭据），但这条路是过渡用的，
       * 搬完就该让新存档只认"站点身份托管钥匙"。
       *
       * 返回 {ok, migrated, skipped, failed, note}。列表读取失败、版本冲突或身份变化时停止。
       */
      migrateLegacySaves: async function (game) {
        var out = { ok: false, migrated: [], failed: [], skipped: [], note: '' };
        if (!game) { out.note = siteText("arcade.copy.d5add4ff7d95","要指定游戏"); return out; }
        var uid = Account.currentUid();
        if (!uid) { out.note = siteText("arcade.copy.71066094e9b9","先登录"); return out; }
        var slots = Account.slots(game);
        if (!slots.length) { out.note = siteText("arcade.copy.d8ed505357db","本机没有这个游戏的存档，无需迁移"); return out; }
        var site = Account.serverSaves();
        var view;
        try {
          if (!site || !site.snapshot) throw Error('no save SDK');
          view = await site.snapshot(game);
          if (!view.conditionalWrites) throw Error('server does not support version checks');
        } catch (e) {
          out.note = siteText("games.saves.unverified","无法核对云端存档版本，已停止迁移。");
          return out;
        }

        for (var i = 0; i < slots.length; i++) {
          var slot = slots[i].slot;
          var legacyOwner = Account.siteIdentity();
          if (Account.currentUid() !== uid || (legacyOwner && legacyOwner !== view.owner)) {
            out.failed.push({ slot: slot, err: 'account changed' });
            break;
          }
          var same = view.slots.find(function (row) { return row.slot === slot; });
          // Only newer local saves may replace a previously observed slot.
          if (same && !(Date.parse(slots[i].updatedAt) > Date.parse(same.updatedAt))) {
            out.skipped.push(slot);
            continue;
          }
          var plain = Account.saveGet(game, slot);
          if (plain == null) { out.skipped.push(slot); continue; }
          try {
            var res = await site.importLegacy(game, slot, plain, { migratedFrom: 'legacy', at: nowISO() }, view);
            if (!res || !res.ok) throw Error('save failed');
            out.migrated.push(slot);
          } catch (e) {
            out.failed.push({ slot: slot, err: String(e.message || e) });
            break;
          }
        }
        out.ok = out.failed.length === 0;
        out.note = out.migrated.length
          ? (siteText("arcade.copy.94e8f6fe9cc7","已迁移 ") + out.migrated.length + siteText("arcade.copy.61d1db432731"," 个槽位到站点账号（老存档原件保留，没删）"))
          : (out.failed.length ? siteText("arcade.copy.293888f46ca1","有槽位迁移失败") : siteText("arcade.copy.fa99aaf3f5fb","没有需要迁移的槽位"));
        return out;
      },
    };
  }

  // 游戏会给这个对象的读写方法安装加密包装，所有模块须使用同一个对象。
  const Account = { version: '1.1.0', onChange, sessionToken: serverToken };
  Object.assign(Account,
    sessionMethods(Account),
    loginMethods(Account),
    credentialMethods(Account),
    siteIdentityMethods(Account),
    localSaveMethods(Account),
    siteSaveMethods(Account),
    providerMethods(Account),
    oauthMethods(Account),
    legacySyncMethods(Account),
  );

  // Existing leaderboard and legacy clients still use these helpers.
  Account._internal = {
    gh, K, hashPassword,
    gistEnsure(token, ctx, create) {
      return gistEnsure(token, ctx || legacyContext(Account), create);
    },
  };
  window.DSHAccount = Account;

})();
