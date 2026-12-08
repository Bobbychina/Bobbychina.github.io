/* ===========================================================
   启动入口：接线（renderer / hud / panels / input / audio / save）
   并跑主循环（requestAnimationFrame + 固定步长累加器）
   =========================================================== */
(function (VS) {
  'use strict';

  var C = VS.Config;

  var booted = false;

  function setBootMessage(text, isError) {
    var b = document.getElementById('boot');
    if (!b) return;
    b.hidden = false;
    b.textContent = text;
    if (isError) {
      b.style.background = '#3b1418';
      b.style.borderColor = '#6b2229';
      b.style.color = '#ffb4b4';
      b.style.whiteSpace = 'normal';
    }
  }

  function fatal(err) {
    var msg = err && err.message ? err.message : String(err);
    setBootMessage('启动失败：' + msg, true);
    if (window.console && console.error) console.error(err);
  }

  /* 启动后若仍有未捕获异常，也暴露出来，而不是静默卡住 */
  window.addEventListener('error', function (e) {
    if (!booted) fatal(e.error || new Error(e.message || '未知错误'));
  });

  function boot() {
    var canvas = document.getElementById('game');
    if (!canvas) throw new Error('找不到 <canvas id="game">');

    /* ---- 存档 ---- */
    var data = VS.Save.load();

    /* ---- 渲染器 ---- */
    var renderer = VS.Renderer.create(canvas);
    if (!renderer.ctx) throw new Error('无法获取 canvas 2d 上下文');
    VS.Renderer.resize(renderer);

    /* ---- 像素图集（base64 内嵌，异步解码） ---- */
    var assetsOn = VS.Assets.init();

    /* ---- 音频 ---- */
    VS.Audio.setMuted(!!data.muted);

    /* ---- 创建游戏 ---- */
    var game = VS.Game.create({
      renderer: renderer,
      data: data,
      input: VS.Input,
      audio: VS.Audio
    });
    VS.Game.current = game;

    /* ---- 静音开关 ---- */
    function toggleMute() {
      var m = VS.Audio.toggleMute();
      VS.Hud.setMuted(m);
      VS.Save.setMuted(game.data, m);
    }

    function dash() {
      if (game.state !== VS.Game.STATE.PLAYING) return false;
      return VS.Player.dash(game.player, VS.Input.getAxis(), game);
    }

    /* ---- HUD ---- */
    var hud = VS.Hud.init({
      onMute: toggleMute,
      onPause: function () { VS.Game.togglePause(game); },
      onShop: function () { VS.Game.toggleShop(game); },
      onDash: dash,
      onToggleOrbit: function () { VS.Game.toggleOrbitRange(game); }
    });
    VS.Hud.setMuted(VS.Audio.isMuted());
    game.deps.hud = hud;

    /* ---- 面板 ---- */
    var panels = VS.Panels.init({
      onStart: function (weapon, mode, hunter) {
        var seed=document.getElementById('expeditionSeed'),challenge=document.getElementById('expeditionChallenge');
        VS.Game.start(game,{startWeapon:weapon,mode:mode,hunter:hunter,seed:seed?seed.value:'',challenge:challenge?challenge.value:'standard'});
      },
      onRetry: function () { VS.Game.start(game); },
      onResume: function () { VS.Game.resume(game); },
      onRestart: function () { VS.Game.start(game); },
      onChoose: function (index) { VS.Game.choose(game, index); },
      onShop: function () { VS.Game.openShop(game); },
      onShopBuy: function (index, token) { VS.Game.buyShop(game, index, token); },
      onShopLock: function (index, token) { VS.Game.lockShop(game, index, token); },
      onShopRefresh: function () { VS.Game.refreshShop(game); },
      onShopClose: function () { VS.Game.closeShop(game); },
      onChoosePet: function (index) { VS.Game.choosePet(game, index); },
      onNextLevel: function () { VS.Game.nextLevel(game); },
      onEndEndless: function () {
        if (game.mode === 'endless' && game.state === VS.Game.STATE.PAUSED) VS.Game.endRun(game, { reason: '主动结束 · 成绩已计入无尽本机纪录' });
      },
      onMenu: function () { VS.Game.toMenu(game); }
    });
    game.deps.panels = panels;
    if (VS.ExpeditionUI) VS.ExpeditionUI.init(game);

    /* ---- 主角皮肤选择器 ----
       皮肤数据来自图集（VS.PlayerSkins，由 tools/player-art.js 的 SKINS 表生成），
       选中后写进存档，开局时由 Game.newRun 读进 game.playerSkin。 */
    function renderSkinRow() {
      var row = document.getElementById('skinList');
      if (!row || !VS.PlayerSkins) return;
      row.innerHTML = '';

      VS.PlayerSkins.forEach(function (skin) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'skin-chip' + (skin.id === game.data.playerSkin ? ' on' : '');
        b.setAttribute('data-skin', skin.id);
        /* 用皮肤的斗篷主色 + 帽子主色做一个小色标，省得再画一张缩略图 */
        var c = skin.pal || {};
        b.innerHTML = '<i style="background:' + (c.C || '#888') + ';border-color:' + (c.H || '#444') + '"></i>' +
                      '<span>' + skin.name + '</span>';
        b.addEventListener('click', function () {
          game.playerSkin = VS.Save.setSkin(game.data, skin.id);
          renderSkinRow();
        });
        row.appendChild(b);
      });
    }

    /* ---- 输入 ---- */
    VS.Input.init({
      surface: canvas,
      onPause: function () { VS.Game.togglePause(game); },
      onMute: toggleMute,
      onChoice: function (index) { VS.Game.choose(game, index); },
      onShop: function () { VS.Game.toggleShop(game); },
      onShopRefresh: function () { VS.Game.refreshShop(game); },
      onDash: dash,
      onToggleOrbit: function () { VS.Game.toggleOrbitRange(game); },
      onConfirm: function () {
        if (!assetsReady) return;
        if (game.state === VS.Game.STATE.MENU) {
          VS.Panels.start();
        } else if (game.state === VS.Game.STATE.GAMEOVER) {
          VS.Game.start(game);
        } else if (game.state === VS.Game.STATE.PAUSED) {
          VS.Game.resume(game);
        }
      },
      onTouchStart: function () { VS.Audio.unlock(); }
    });

    /* ---- 首次交互解锁音频（浏览器自动播放策略） ---- */
    function unlockOnce() {
      VS.Audio.unlock();
      window.removeEventListener('pointerdown', unlockOnce);
      window.removeEventListener('keydown', unlockOnce);
      window.removeEventListener('touchstart', unlockOnce);
    }
    window.addEventListener('pointerdown', unlockOnce);
    window.addEventListener('keydown', unlockOnce);
    window.addEventListener('touchstart', unlockOnce);

    /* ---- 切走标签页自动暂停 ---- */
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) VS.Game.pause(game);
    });

    /* ---- 窗口尺寸变化 ---- */
    window.addEventListener('resize', function () {
      VS.Renderer.resize(renderer);
    });

    /* ---- 起始画面 ---- */
    VS.Hud.hide();
    VS.Panels.showStart(data.bestTime, VS.Levels ? VS.Levels.count() : 1);
    renderSkinRow();
    VS.Game.snapCamera(game);

    /* ---- 等图集解码完再允许开局，避免第一帧用降级图形 ---- */
    var assetsReady = false;
    var startBtn = document.getElementById('startBtn');

    function pollAssets() {
      if (assetsReady) return;

      if (!assetsOn || !VS.Assets.supported() || VS.Assets.allReady()) {
        assetsReady = true;
        if (startBtn) {
          startBtn.disabled = false;
          startBtn.textContent = document.getElementById('startMode').value === 'endless' ? '开始无尽狩猎' : '进入远征';
        }
        return;
      }

      if (startBtn) {
        startBtn.disabled = true;
        startBtn.textContent = '资源加载中 ' + Math.round(VS.Assets.progress() * 100) + '%';
      }
      window.setTimeout(pollAssets, 50);
    }
    pollAssets();

    /* ---- 主循环 ---- */
    var STEP = 1 / 60;
    var last = 0;
    var acc = 0;
    var renderTick = 0;

    function frame(ts) {
      var now = ts / 1000;
      if (!last) last = now;

      var dt = now - last;
      last = now;

      if (dt > 0.25) dt = 0.25;   // 切标签页回来时别一次补算一大堆
      if (dt < 0) dt = 0;

      game.animTime += dt;
      acc += dt;

      var steps = 0;
      while (acc >= STEP && steps < C.LOOP.MAX_SUBSTEPS) {
        VS.Game.step(game, STEP);
        acc -= STEP;
        steps++;
      }
      if (steps >= C.LOOP.MAX_SUBSTEPS) acc = 0;   // 追不上就丢掉欠账

      /* 非游戏进行中时，也让已经生成的粒子自然消散 */
      if (game.state !== VS.Game.STATE.PLAYING) {
        VS.Effects.update(game.fx, Math.min(dt, 0.05));
        if (game.state === VS.Game.STATE.GAMEOVER && game.shake > 0) {
          game.shake = Math.max(0, game.shake - dt * 26);
        }
      }

      /* 面板/菜单打开时玩法已经暂停，画面基本是静止的：每帧重绘整屏纯属浪费
         （实测面板态 60fps 重绘 = 32fps，降到 1/3 后回 60）。粒子仍在按 dt 走，只是画得疏一点。 */
      renderTick++;
      if (game.state === VS.Game.STATE.PLAYING || renderTick % 3 === 0) {
        VS.Renderer.render(renderer, game, game.animTime, dt);
      }

      if (game.state === VS.Game.STATE.PLAYING ||
          game.state === VS.Game.STATE.SHOP ||
          game.state === VS.Game.STATE.RELICSELECT ||
          game.state === VS.Game.STATE.PETSELECT ||
          game.state === VS.Game.STATE.LEVELCLEAR) {
        VS.Hud.update(game);
      }

      if (VS.ExpeditionUI) VS.ExpeditionUI.update(game);
      requestAnimationFrame(frame);
    }

    requestAnimationFrame(frame);

    /* ---- 启动完成 ---- */
    booted = true;
    var bootEl = document.getElementById('boot');
    if (bootEl) bootEl.hidden = true;
  }

  function start() {
    try {
      if (!VS.Config || !VS.Game || !VS.Renderer || !VS.Panels) {
        throw new Error('模块没有全部加载（检查 js 文件路径与加载顺序）');
      }
      if (!VS.Shop) throw new Error('商店模块没有完整加载，请刷新页面后重试');
      if (!VS.Gear || !VS.EndlessForge || !VS.Workshop) throw new Error('装备或无尽锻炉没有完整加载，请刷新页面后重试');
      if (!VS.Config.CHAPTER_RULES || !VS.Encounters || !VS.Stages || !VS.ChapterArt) {
        throw new Error('章节内容没有完整加载，请刷新页面后重试');
      }
      boot();
    } catch (err) {
      fatal(err);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }

})(window.VS = window.VS || {});
