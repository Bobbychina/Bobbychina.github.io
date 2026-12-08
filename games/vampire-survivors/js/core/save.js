/* ===========================================================
   本地存档：最高存活时间 / 击杀 / 等级
   所有 localStorage 访问都被 try/catch 包住 ——
   file:// 限制、无 allow-same-origin 的 iframe、隐私模式下
   localStorage 会抛 SecurityError，绝不能让存档把游戏搞崩。
   =========================================================== */
(function (VS) {
  'use strict';

  var KEY = 'vampire_survivors_expedition_v1';
  var LEGACY_KEY = 'vampire_survivors_save_v1';

  function profile(raw) {
    raw = raw || {};
    var out = { bestTime: 0, bestKills: 0, bestLevel: 1, runs: 0, totalKills: 0, top: [] };
    Object.keys(out).forEach(function (key) {
      if (key === 'top') { if (Array.isArray(raw.top)) out.top = raw.top.slice(0, 5); return; }
      if (typeof raw[key] === 'number' && isFinite(raw[key]) && raw[key] >= 0) out[key] = raw[key];
    });
    return out;
  }

  function defaults() {
    return {
      bestTime: 0,
      bestKills: 0,
      bestLevel: 1,
      runs: 0,
      totalKills: 0,
      muted: false,
      fieldJournal: [],
      legacyBestTime: 0,
      legacyEndlessTime: 0,
      playerSkin: 'witch', // 主角皮肤 id（见 tools/player-art.js 的 SKINS）
      top: [],
      endless: profile()
    };
  }

  function readRaw(key) {
    try {
      if (!window.localStorage) return null;
      var raw = window.localStorage.getItem(key);
      if (!raw) return null;
      var obj = JSON.parse(raw);
      return (obj && typeof obj === 'object') ? obj : null;
    } catch (e) {
      return null;
    }
  }

  function writeRaw(obj) {
    try {
      if (!window.localStorage) return false;
      window.localStorage.setItem(KEY, JSON.stringify(obj));
      return true;
    } catch (e) {
      return false;
    }
  }

  var Save = {

    KEY: KEY,

    /** 存档是否真的可用（不可用时游戏照常玩，只是不记纪录） */
    available: function () {
      try { return !!window.localStorage; } catch (e) { return false; }
    },

    /** 读取存档，字段缺失/类型不符时回落到默认值 */
    load: function () {
      var def = defaults();
      var raw = readRaw(KEY);
      if (!raw) {
        var previous = readRaw(LEGACY_KEY);
        if (previous) {
          def.muted = previous.muted === true;
          if (typeof previous.playerSkin === 'string' && previous.playerSkin) def.playerSkin = previous.playerSkin;
          def.legacyBestTime = profile(previous).bestTime;
          def.legacyEndlessTime = profile(previous.endless).bestTime;
        }
        return def;
      }
      for (var k in def) {
        if (!Object.prototype.hasOwnProperty.call(def, k)) continue;
        if (!Object.prototype.hasOwnProperty.call(raw, k)) continue;
        if (k === 'fieldJournal') { if (Array.isArray(raw[k])) def[k]=Array.from(new Set(raw[k].filter(function(id){return ['relay','courier','hunt'].includes(id);}))); continue; }
        if (k === 'endless') { def.endless = profile(raw.endless); continue; }
        /* 数组字段（top 榜）：不能走 isFinite 那条判断 —— 两个以上元素的数组 isFinite 为 false，会被整条丢掉 */
        if (Array.isArray(def[k])) { if (Array.isArray(raw[k])) def[k] = raw[k].slice(0); continue; }
        /* 字符串字段（playerSkin 之类）：isFinite('witch') 是 false，会被整条丢掉，
           所以字符串单独判类型，不走数值那条路。 */
        if (typeof def[k] === 'string') { if (typeof raw[k] === 'string' && raw[k]) def[k] = raw[k]; continue; }
        if (typeof raw[k] === typeof def[k] && isFinite(raw[k])) def[k] = raw[k];
      }
      return def;
    },

    /** 写回整个存档对象 */
    persist: function (data) {
      return writeRaw(data);
    },

    profile: function (data, mode) {
      if (mode !== 'endless') return data;
      if (!data.endless || typeof data.endless !== 'object') data.endless = profile();
      return data.endless;
    },

    /**
     * 提交一局战绩
     * @param {{time:number,kills:number,level:number,wave:number}} run
     * @param {object} data 由 load() 得到的存档对象（会被就地修改并写回）
     * @returns {boolean} 是否刷新了最高存活时间
     */
    submit: function (run, data, mode) {
      var stats = Save.profile(data, mode);
      var time = Math.max(0, run.time || 0);
      var isNewBest = time > (stats.bestTime || 0);

      stats.runs = (stats.runs || 0) + 1;
      stats.totalKills = (stats.totalKills || 0) + (run.kills || 0);

      if (isNewBest) stats.bestTime = time;
      if ((run.kills || 0) > (stats.bestKills || 0)) stats.bestKills = run.kills || 0;
      if ((run.level || 1) > (stats.bestLevel || 1)) stats.bestLevel = run.level || 1;

      writeRaw(data);
      return isNewBest;
    },

    /** 只改静音状态 */
    setMuted: function (data, muted) {
      data.muted = !!muted;
      writeRaw(data);
      return data.muted;
    },

    /** 只改主角皮肤 id */
    setSkin: function (data, skinId) {
      data.playerSkin = String(skinId || 'witch');
      writeRaw(data);
      return data.playerSkin;
    },

    reset: function () {
      var def = defaults();
      writeRaw(def);
      return def;
    }
  };

  VS.register('Save', Save);

})(window.VS = window.VS || {});
