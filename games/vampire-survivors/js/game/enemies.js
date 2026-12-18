/* ===========================================================
   怪物：类型抽取、随时间强化的刷怪、AI 追击、分离、与玩家碰撞伤害
   =========================================================== */
(function (VS) {
  'use strict';

  var C = VS.Config;
  var U = VS.Utils;

  /* ---------------- 难度曲线 ---------------- */

  /**
   * 当前时间下的属性倍率。
   * 血量/伤害走 Phases 里的关键帧曲线（可按阶段压平），速度走 SPEED_CURVE；
   * 再乘上**关卡**的额外乘区（第二关实际是 hp ×1.30 / dmg ×1.50 / speed ×1.08，
   * 以 C.LEVELS[1] 为准 —— 这里原写的 1.6/1.35/1.10 是早期数值，已过时）。
   */
  function scaleFor(t, levelIndex, mode) {
    var mul = VS.Levels ? VS.Levels.statMul(levelIndex || 0) : { hp: 1, dmg: 1, speed: 1 };
    var waves = mode === 'endless' ? Math.floor(t / C.ENDLESS.WAVE_SECONDS) : 0;
    // 到达原指数曲线上限后改为每波线性加血，保留速度与伤害的生存边界。
    var hpFactor = Math.min(C.ENDLESS.MAX_HP_MULT, Math.pow(C.ENDLESS.HP_GROWTH, waves));
    if (hpFactor === C.ENDLESS.MAX_HP_MULT) {
      var cappedWave = Math.ceil(Math.log(C.ENDLESS.MAX_HP_MULT) / Math.log(C.ENDLESS.HP_GROWTH));
      hpFactor += 25 * (waves - cappedWave);
    }
    return {
      hp: VS.Phases.hpMult(t) * mul.hp * hpFactor,
      dmg: VS.Phases.dmgMult(t) * mul.dmg * Math.min(C.ENDLESS.MAX_DAMAGE_MULT, Math.pow(C.ENDLESS.DAMAGE_GROWTH, waves)),
      speed: VS.Phases.speedMult(t) * mul.speed * Math.min(C.ENDLESS.MAX_SPEED_MULT, Math.pow(C.ENDLESS.SPEED_GROWTH, waves))
    };
  }

  /** 当前波次（每 WAVE_PERIOD 秒 +1） */
  function waveFor(t) {
    return Math.floor(t / C.SPAWN.WAVE_PERIOD) + 1;
  }

  /**
   * 依权重抽一个已解锁的怪物类型。
   * 阶段可以通过 typeBias 给某类怪加权（尸潮阶段就是靠这个让僵尸特别多）；
   * 关卡还能再叠一层：第二关 unlockMul 0.35 让暗影/巨魔/精英很早就出场。
   *
   * 关卡专属怪：`def.onlyFromLevel` 与武器/增益/宠物是同一个字段口径
   * （0 起的关卡下标，1 = 第二关及以后），一律走 VS.Levels.allows 判断 ——
   * 第二关的三只酸怪（蚀酸腐尸 / 孢蝠 / 腐沼祭司）就是靠它挡在第一关外面。
   * 注意：这里挡的是**抽取池**，minTime 的解锁时间照旧按 unlockMul 缩放。
   */
  function pickType(t, levelIndex) {
    var ids = [];
    var weights = [];
    var lv = levelIndex || 0;
    var unlock = VS.Levels ? VS.Levels.unlockMul(lv) : 1;

    for (var id in C.ENEMY_TYPES) {
      if (!Object.prototype.hasOwnProperty.call(C.ENEMY_TYPES, id)) continue;
      var def = C.ENEMY_TYPES[id];
      if (def.boss || def.spawnOnly) continue; // 首领与裂变幼体由专用机制生成
      if (VS.Levels && !VS.Levels.allows(lv, def)) continue;   // 关卡专属怪：第一关抽不到
      if (t < def.minTime * unlock) continue;

      var w = def.weight * VS.Phases.typeBias(t, id) *
              (VS.Levels ? VS.Levels.typeBias(lv, id) : 1);
      if (w <= 0) continue;

      ids.push(id);
      weights.push(w);
    }

    if (ids.length === 0) return C.ENEMY_TYPES.bat;
    return C.ENEMY_TYPES[ids[U.weightedIndex(weights)]];
  }

  /** 在屏幕外多远生成 */
  function spawnRadius(game) {
    var cam = game.world.camera;
    var half = Math.max(cam.w || 1280, cam.h || 720) * 0.5;
    return half + C.SPAWN.RING_MARGIN;
  }

  /* ---------------- 生成 ---------------- */

  /**
   * @param {object} [opt] { hpMult } —— Boss 用额外的血量倍率
   *                       { x, y }  —— 指定出生点（Boss 召唤小弟用，见 summonMinions）
   */
  function spawnEnemy(state, type, game, opt) {
    opt = opt || {};
    var p = game.player;
    var pos = (opt.x !== undefined && opt.y !== undefined)
      ? { x: opt.x, y: opt.y }
      : VS.World.ringSpawnPoint(game.world, p.x, p.y, spawnRadius(game), state._pt);
    var sc = scaleFor(game.time, game.level, game.mode);

    var formation = !type.boss && game.mode === 'campaign' ? C.SPAWN.FORMATION_HP[game.level] || 1 : 1;
    var hp = opt.hpTarget || Math.max(opt.hpFloor || 0, type.hp * sc.hp * formation * (opt.hpMult || 1));

    var e = {
      uid: state.uid++,
      type: type.id,
      shape: type.shape,
      x: pos.x,
      y: pos.y,
      radius: type.radius,
      hp: hp,
      maxHp: hp,
      speed: type.speed * sc.speed,
      damage: type.damage * sc.dmg,
      xp: type.xp,
      color: type.color,
      edge: type.edge,
      elite: !!type.elite,
      boss: !!type.boss,
      name: type.name || type.id,

      dead: false,
      hitFlash: 0,
      orbitCd: 0,
      slowT: 0,
      slowMul: 1,
      wobble: Math.random() * U.TAU,
      wobbleAmp: U.rand(0.7, 1.5)
    };

    state.list.push(e);
    if (VS.Encounters) VS.Encounters.attach(e, game);
    return e;
  }

  /* ---------------- Boss ----------------
     固定时间表（C.BOSS.SCHEDULE）：5:00 尸潮之王、10:00 柠檬猪，各一只。
     原先"击杀后 90 秒再来一只"的循环已经删掉（那只会落在 7 分多钟）。
  ---------------------------------------- */

  function spawnBoss(state, game, entry) {
    /* entry 可以省略：外部工具（vs-boss-probe.mjs 等）一直按 spawnBoss(state, game)
       调用，默认给**本关时间表里的第一只**。
       注意别默认成"时间表里的下一只" —— 探针把时钟跳到 5:00 之后，游戏自己会先把
       尸潮之王投放掉、bossIndex 变成 1，那样默认值就变成柠檬猪了（它没有 bosskit 的 ai）。 */
    if (!entry) entry = (VS.Levels ? VS.Levels.bosses(game.level) : C.BOSS.SCHEDULE)[0];

    var def = C.ENEMY_TYPES[entry.type];
    if (!def) return null;

    var cuts = game.expedition ? game.expedition.bossCuts : 0;
    var target = entry.hpTarget;
    if (!target && game.mode === 'endless') target = 2700 + Math.pow(game.endlessWave || 1, 1.65) * 720;
    if (target && game.mode === 'campaign' && game.level >= 2) target *= 1.24;
    var e = spawnEnemy(state, def, game, { hpMult: entry.hpMul || 1, hpTarget: target && target * (1 - 0.12 * cuts) });
    if (game.expedition) game.expedition.bossCuts = 0;
    e.bossEntry = entry;
    e.name = entry.name || def.name;

    /* 时间表里 kit:false 的 Boss（柠檬猪）不走 BossKit 的招式状态机：
       它只有"慢慢逼近 + 吐酸液"两件事，招式由下面的 updateBossAttack 负责。
       BossKit 只服务尸潮之王那套四档七招。 */
    if (entry.kit === false) e.noKit = true;

    /* 远程攻击的伤害按生成时的难度倍率定下来 */
    if (def.ranged) {
      e.fireCd = def.ranged.cooldown * 0.6;    // 登场后先缓一下再吐
      e.rangedDamage = def.ranged.damage * scaleFor(game.time, game.level, game.mode).dmg;
      e.patternIndex = 0;                      // 三种攻击从扇形开始轮
    }

    state.boss = e;
    state.bossCount++;

    /* 登场：镜头震动 + 爆炸 */
    game.shake = Math.max(game.shake || 0, C.BOSS.ENTRY_SHAKE);
    VS.Effects.explosion(game.fx, e.x, e.y, 2.6);
    VS.Effects.burst(game.fx, e.x, e.y, def.edge, 30, { speed: 230, life: 0.8, size: 3.4 });
    VS.Audio.play('over');

    if (game.deps && game.deps.panels && game.deps.panels.showBanner && entry.tip) {
      game.deps.panels.showBanner(entry.tip, entry.sub);
    }

    for (var i = 0; i < C.BOSS.MINION_BATCH; i++) {
      if (state.list.length >= C.SPAWN.MAX_ENEMIES) break;
      spawnEnemy(state, pickType(game.time, game.level), game);
    }

    return e;
  }

  /** Boss 召唤小弟：在 Boss 周围撒一圈，位置不重叠、不越地图边界。
   *  上限由 BossKit 按 C.BOSS.MINION_MAX 把关（这里只负责生成）。 */
  function summonMinions(state, n, game, ox, oy, guards) {
    var made = 0;
    var world = game.world, pad = world.pad;
    for (var i = 0; i < n; i++) {
      if (state.list.length >= C.SPAWN.MAX_ENEMIES) break;
      var a = (i / Math.max(1, n)) * U.TAU + Math.random() * 0.6;
      var dist = 54 + Math.random() * 46;
      var x = U.clamp(ox + Math.cos(a) * dist, pad + 30, world.w - pad - 30);
      var y = U.clamp(oy + Math.sin(a) * dist, pad + 30, world.h - pad - 30);
      var e = spawnEnemy(state, pickType(game.time, game.level), game, { x: x, y: y });
      if (e) {
        made++;
        if (guards) guards.push(e);
        VS.Effects.burst(game.fx, x, y, '#ff9a6c', 8, { speed: 150, life: 0.4, size: 2.6 });
      }
    }
    return made;
  }

  /** 时间表推进：场上没 Boss 且到点了就投放下一只（时间表按关卡取） */
  function updateBoss(state, dt, game) {
    if (state.boss) return;                              // 上一只还活着

    if (game.mode === 'endless') {
      var nextAt = state.endlessBossAt || C.ENDLESS.BOSS_INTERVAL;
      if (game.time < nextAt) return;
      var pool = (C.ENDLESS.BOSS_POOL || ['boss', 'lemonPig']).filter(function (id) { return VS.Levels.allows(game.level, C.ENEMY_TYPES[id]); });
      var bossId = pool[state.bossCount % pool.length];
      if (VS.Stages) bossId = VS.Stages.nextEndlessBoss(game, bossId);
      var bossDef = C.ENEMY_TYPES[bossId];
      spawnBoss(state, game, { at: nextAt, type: bossId, kit: bossId === 'boss',
        name: bossDef.name + ' · 无尽 ' + (state.bossCount + 1),
        reward: state.firstBossDefeated ? 'levelUp' : 'firstBoss',
        tip: '无 尽 首 领', sub: '击败后继续生存 · 下一个首领仍会到来' });
      state.endlessBossAt = game.time + C.ENDLESS.BOSS_INTERVAL;
      return;
    }

    var sched = VS.Levels ? VS.Levels.bosses(game.level) : C.BOSS.SCHEDULE;
    if (state.bossIndex >= sched.length) return;         // 时间表跑完，不再有 Boss

    var next=sched[state.bossIndex];
    var called=next.signal && game.field && game.field.signaled;
    if (game.time < next.at && !called) return;
    if (VS.FieldObjectives && !VS.FieldObjectives.bossReady(game,next)) return;

    spawnBoss(state, game, sched[state.bossIndex]);
    state.bossIndex++;
  }

  /* ---------------- Boss 的远程攻击（柠檬酸液） ----------------
     柠檬猪加强后有三种攻击轮换（顺序固定，玩家能背板）：
       fan  扇形三连
       ring 环形十连（贴身会被糊一脸）
       pool 往玩家脚下吐酸液池，落地后持续掉血
  ------------------------------------------------------------ */

  /** 扇形 / 环形共用：朝 angle 方向扔一发酸液 */
  function fireShot(state, b, angle, speed, radius, damage, life) {
    state.shots.push({
      x: b.x + Math.cos(angle) * (b.radius * 0.55),
      y: b.y + Math.sin(angle) * (b.radius * 0.55),
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      r: radius,
      angle: angle,
      damage: damage,
      life: life,
      phase: Math.random() * U.TAU
    });
  }

  /** 酸液池：往玩家脚下（和周围）吐几滩，落地后持续掉血 */
  function firePools(state, b, game, R) {
    var P = R.pool;
    var p = game.player;

    for (var i = 0; i < P.count; i++) {
      var a = Math.random() * U.TAU;
      var d = P.dist * (0.35 + Math.random() * 0.85);
      spawnPool(state, game, {
        x: p.x + Math.cos(a) * d,
        y: p.y + Math.sin(a) * d,
        radius: P.radius,
        life: P.life,
        tick: P.tick,
        damage: P.damage,
        side: 'enemy',
        /* 错开每滩的首次结算 */
        acc: 0.35 + i * (P.gap || 0.12)
      });
    }

    VS.Effects.burst(game.fx, b.x, b.y, '#c7f24a', 16, { speed: 190, life: 0.5, size: 3 });
  }

  function updateBossAttack(state, dt, game) {
    var b = state.boss;
    if (!b || b.dead) return;

    var def = C.ENEMY_TYPES[b.type];
    if (!def || !def.ranged) return;

    var R = def.ranged;
    b.fireCd -= dt;
    if (b.fireCd > 0) return;

    var p = game.player;
    if (!p.alive) return;

    var d2 = U.dist2(b.x, b.y, p.x, p.y);
    if (d2 > R.range * R.range) return;                  // 玩家太远，先走近再说

    b.fireCd = R.cooldown;

    var base = Math.atan2(p.y - b.y, p.x - b.x);
    var dmg = b.rangedDamage || R.damage;

    /* 三种攻击轮换；没配 patterns 的（旧数据）就走扇形 */
    var pats = R.patterns || ['fan'];
    var pat = pats[(b.patternIndex || 0) % pats.length];
    b.patternIndex = (b.patternIndex || 0) + 1;
    b.lastPattern = pat;

    if (pat === 'ring') {
      /* 环形弹幕：以自身为中心均匀撒一圈，贴身站位会被糊一脸 */
      var n = R.ringCount || 10;
      var spd = R.ringSpeed || R.speed * 0.7;
      var off = Math.random() * U.TAU;
      for (var k = 0; k < n; k++) {
        fireShot(state, b, off + (k / n) * U.TAU, spd, R.radius, dmg, R.life);
      }
    } else if (pat === 'pool' && R.pool) {
      /* 酸液池：吐在玩家脚下，落地后持续掉血 */
      firePools(state, b, game, R);
    } else {
      /* 扇形三连（默认） */
      var count = R.count;
      for (var i = 0; i < count; i++) {
        var a = base + (i - (count - 1) / 2) * R.spread;
        fireShot(state, b, a, R.speed, R.radius, dmg, R.life);
      }
    }

    VS.Audio.play('nova');
  }

  /* ---------------- 酸液池：站在里面持续掉血 ---------------- */

  /* ---------------- 酸液池 ----------------
     池子有两种立场：
       side: 'enemy'  → 敌方的（Boss 吐的 / 第二关地图自己冒的），踩进去玩家掉血
       side: 'player' → 玩家的（柠檬喷射器打的），站在里面的怪掉血
     warn 是"预警时间"：先亮一圈，时间到了才真正开始伤人 —— 凭空出现太阴间。
  ------------------------------------------------------------ */

  /** 造一滩酸液（武器、Boss、地图机制都走这里，参数统一） */
  function spawnPool(state, game, opt) {
    var world = game.world;
    var pad = world.pad || 0;
    var pool = {
      x: U.clamp(opt.x, pad + 24, world.w - pad - 24),
      y: U.clamp(opt.y, pad + 24, world.h - pad - 24),
      radius: opt.radius,
      life: opt.life,
      maxLife: opt.life,
      tick: opt.tick,
      damage: opt.damage,
      side: opt.side || 'enemy',
      warn: opt.warn || 0,
      maxWarn: opt.warn || 0,
      /* 错开每滩的首次结算，别几滩同时打一下把人秒了 */
      acc: opt.acc === undefined ? (0.3 + Math.random() * 0.2) : opt.acc,
      phase: Math.random() * U.TAU
    };
    state.pools.push(pool);
    return pool;
  }

  /**
   * 地图机制：第二关地上会自己冒柠檬酸池（配置在 C.LEVELS[i].hazards）。
   * 刷在玩家周围一圈、带预警；Boss 战期间照常（它本来就是给玩家添乱的）。
   */
  function updateHazards(state, dt, game) {
    var H = VS.Levels ? VS.Levels.hazards(game.level) : null;
    if (!H) return;

    var cap = H.max || 8;
    if (state.pools.length >= cap) return;

    state.hazardAcc = (state.hazardAcc || 0) + dt;
    if (state.hazardAcc < H.interval) return;
    state.hazardAcc = 0;

    var p = game.player;
    for (var i = 0; i < H.count; i++) {
      if (state.pools.length >= cap) break;

      var a = Math.random() * U.TAU;
      var d = H.near + Math.random() * H.spread;
      var x = p.x + Math.cos(a) * d;
      var y = p.y + Math.sin(a) * d;

      spawnPool(state, game, {
        x: x, y: y,
        radius: H.radius,
        life: H.life,
        tick: H.tick,
        damage: H.damage,
        side: 'enemy',
        warn: H.warn
      });
      VS.Effects.burst(game.fx, x, y, '#c7f24a', 6, { speed: 90, life: 0.35, size: 2.4 });
    }
  }

  /** 池子结算：玩家和怪都按时间 tick（帧率不影响伤害） */
  function updatePools(state, dt, game) {
    var list = state.pools;
    if (!list || !list.length) return;

    var p = game.player;
    var grid = game.world.grid;
    var found = state._poolHits || (state._poolHits = []);

    for (var i = list.length - 1; i >= 0; i--) {
      var z = list[i];

      z.life -= dt;
      z.phase += dt * 2.4;

      if (z.life <= 0) {
        VS.Effects.burst(game.fx, z.x, z.y, '#c8e04a', 8, { speed: 90, life: 0.4, size: 2.6 });
        U.swapRemove(list, i);
        continue;
      }

      /* 预警期：只亮不打 */
      if (z.warn > 0) {
        z.warn -= dt;
        continue;
      }

      z.acc += dt;
      if (z.acc < z.tick) continue;

      if (z.side === 'player') {
        /* 玩家的酸滩：烫站在里面的怪（走空间网格，别 O(池 × 怪) 硬扫） */
        z.acc = 0;
        if (grid) {
          grid.queryCircle(z.x, z.y, z.radius, found);
          for (var k = 0; k < found.length; k++) {
            var e = found[k];
            if (e.dead || e.boss) continue;                 // Boss 不被酸滩烫，免得变成白嫖手段
            if (!U.circleHit(e.x, e.y, e.radius, z.x, z.y, z.radius)) continue;
            Enemies.hurt(game, e, z.damage, false, 0, 0, 'acidSpray');
          }
        }
      } else if (p.alive && p.invuln <= 0) {
        if (U.circleHit(p.x, p.y, p.radius, z.x, z.y, z.radius)) {
          z.acc = 0;
          VS.Player.takeDamage(p, z.damage, game, z.x, z.y, { acid: true });
          VS.Effects.burst(game.fx, p.x, p.y, '#d8f05a', 6, { speed: 110, life: 0.35, size: 2.6 });
        }
      }

      if (z.acc > z.tick * 3) z.acc = z.tick;    // 没人踩的时候别把欠账攒起来
    }
  }

  /** 酸液飞行 + 命中玩家 */
  function updateShots(state, dt, game) {
    var list = state.shots;
    if (!list.length) return;

    var p = game.player;
    var world = game.world;

    for (var i = list.length - 1; i >= 0; i--) {
      var s = list[i];

      s.life -= dt;
      s.phase += dt * 6;
      s.x += s.vx * dt;
      s.y += s.vy * dt;

      if (s.life <= 0 || !VS.World.isInside(world, s.x, s.y, 0)) {
        VS.Effects.burst(game.fx, s.x, s.y, '#c8e04a', 4, { speed: 70, life: 0.3, size: 2.4 });
        U.swapRemove(list, i);
        continue;
      }

      if (p.alive && U.circleHit(p.x, p.y, p.radius, s.x, s.y, s.r)) {
        VS.Player.takeDamage(p, s.damage, game, s.x, s.y, { acid: true });
        VS.Effects.burst(game.fx, s.x, s.y, '#d8f05a', 12, { speed: 150, life: 0.45, size: 3 });
        U.swapRemove(list, i);
      }
    }
  }

  /* ---------------- 每帧更新 ---------------- */

  /* 每次集结先在地面留下裂隙，预警按战斗时钟结算。另一路从地图库边缘行军。 */
  var CADENCE = [{at:0,mult:.72},{at:60,mult:1.05},{at:120,mult:1.55},{at:170,mult:2.15},
    {at:190,mult:2.20},{at:210,mult:1.40},{at:238,mult:2.15},{at:420,mult:3.15}];
  function waveRandom(g) {return g.expedition?VS.Expedition.waveRandom(g):Math.random();}
  function entrance(g, angle) {
    var c=g.world.camera,p=g.player,pad=g.world.pad+28;
    var w=c.w||960,h=c.h||640;
    var dx=Math.cos(angle),dy=Math.sin(angle);
    var offset=Math.min((w*.45)/Math.max(.01,Math.abs(dx)),(h*.43)/Math.max(.01,Math.abs(dy)),405);
    var x=VS.Utils.clamp(p.x+dx*offset,pad,g.world.w-pad),y=VS.Utils.clamp(p.y+dy*offset,pad,g.world.h-pad);
    if(Math.hypot(x-p.x,y-p.y)<135) {
      x=VS.Utils.clamp(p.x-dx*offset,pad,g.world.w-pad);
      y=VS.Utils.clamp(p.y-dy*offset,pad,g.world.h-pad);
    }
    return {x:x,y:y};
  }
  function beyondView(e, camera) {
    var pad = e.radius + 45;
    return e.x < camera.x-pad || e.x > camera.x+camera.w+pad || e.y < camera.y-pad || e.y > camera.y+camera.h+pad;
  }
  /* 掉队的普通怪保留身份与残血。裂隙先预警，玩家回头后取消这次折返。 */
  function rallyStragglers(state,g,t) {
    if (t < state.nextRally) return;
    state.nextRally = t + 2.5;
    var members=[],camera=g.world.camera;
    for (var i=0;i<state.list.length;i++) {
      var e=state.list[i];
      if (e.dead||e.boss||e.elite||e.vanguard||e.bountyTarget) continue;
      if (!beyondView(e,camera)) { e.strayedAt=undefined; continue; }
      if (e.strayedAt===undefined) e.strayedAt=t;
      if (members.length<4 && t-e.strayedAt>=10 && VS.Utils.dist2(e.x,e.y,g.player.x,g.player.y)>520*520) {
        members.push(e);e.strayedAt=t;
      }
    }
    if (members.length) {
      var pos=entrance(g,waveRandom(g)*Math.PI*2);
      state.portals.push({x:pos.x,y:pos.y,members:members,delay:1.5});
    }
  }
  function releaseWave(state,g,portal) {
    if (portal.members) {
      portal.members.forEach(function(e,i){
        if(e.dead||!beyondView(e,g.world.camera))return;
        e.x=portal.x+Math.cos(i*2)*14;e.y=portal.y+Math.sin(i*2)*14;
        e.arrivalGrace=.48;e.strayedAt=undefined;
      });
      return;
    }
    var s=g.expedition,room=Math.max(0,C.SPAWN.MAX_ENEMIES-state.list.length);
    for(var i=0;i<Math.min(room,portal.count);i++){
      var a=waveRandom(g)*Math.PI*2,d=waveRandom(g)*22;
      var e=spawnEnemy(state,i===0&&portal.guard?C.ENEMY_TYPES.brute:pickType(g.time,g.level),g,
        {x:portal.x+Math.cos(a)*d,y:portal.y+Math.sin(a)*d,
         hpFloor:i===0&&portal.guard&&s ? C.SPAWN.VANGUARD_FLOOR[Math.min(3,g.level)] : 0});
      e.arrivalGrace=.48;
      if(i===0&&portal.guard&&s){
        e.name=portal.style==='line'?'执旗先锋':'裂地先锋';
        e.vanguard={style:portal.style,next:Math.max(1.1,1.6-.12*g.level),warn:0,used:0};
        s.guards.push(e);
      }
    }
  }
  function advanceGuards(g,dt) {
    var s=g.expedition;if(!s)return;
    for(var i=s.guards.length-1;i>=0;i--){
      var e=s.guards[i],v=e.vanguard,p=g.player;
      if(e.dead){s.guards.splice(i,1);continue;}
      if(v.warn>0) {
        v.warn-=dt;
        if(v.warn>0)continue;
        var dx=p.x-v.x,dy=p.y-v.y,hit;
        if(v.style==='ring')hit=dx*dx+dy*dy<Math.pow(66+p.radius,2);
        else{
          var t=U.clamp(((p.x-v.ox)*v.vx+(p.y-v.oy)*v.vy)/v.len2,0,1);
          hit=Math.hypot(p.x-v.ox-t*v.vx,p.y-v.oy-t*v.vy)<p.radius+19;
        }
        if(hit)VS.Player.takeDamage(p,18+4*g.level,g,e.x,e.y,{source:e.name, cause:'vanguard'});
        VS.Effects.burst(g.fx,v.x,v.y,'#efaa7e',10,{speed:130,life:.32});
        v.next=4.5;continue;
      }
      v.next-=dt;
      if(v.next>0||U.dist2(e.x,e.y,p.x,p.y)>315*315)continue;
      v.x=p.x;v.y=p.y;v.ox=e.x;v.oy=e.y;
      var len=Math.hypot(p.x-e.x,p.y-e.y)||1;
      v.vx=(p.x-e.x)*345/len;v.vy=(p.y-e.y)*345/len;v.len2=v.vx*v.vx+v.vy*v.vy||1;
      v.warn=1.05;v.used++;s.actions++;
    }
  }
  // 主动走出驻留区才重置节奏，敌人击退不代替走位。
  function siege(state, g) {
    var p = g.player, watch = state.siege;
    if (!watch || watch.stage !== g.level || (p.moving && U.dist2(p.x,p.y,watch.x,watch.y) > 95*95)) {
      state.siege = {stage:g.level, x:p.x, y:p.y, next:g.time+6, count:0};
      return;
    }
    if (g.time < watch.next) return;
    watch.count++;
    watch.next = g.time + Math.max(1.8, 4 - watch.count*.45);
    var fraction = .35 + Math.min(5,Math.max(0,watch.count-6))*.06;
    VS.Encounters.area(g,p.x,p.y,72,p.maxHp*fraction,1.35,.35,'#ff987e','siege');
  }

  // 短时间爆发超过储备后仍有伤害。稀疏命中按战斗时间恢复储备。
  function bossDamage(e, amount, now) {
    var capacity = e.maxHp*.16;
    var available = e.burstAt === undefined ? capacity :
      Math.min(capacity,e.burstLeft + Math.max(0,now-e.burstAt)*e.maxHp*.058);
    var direct = Math.min(available,amount);
    e.burstAt = now;
    e.burstLeft = available-direct;
    return direct + (amount-direct)*.22;
  }

  function updateSpawning(state,dt,g) {
    var t=g.time,s=g.expedition,stage=g.level||0;
    advanceGuards(g,dt);
    rallyStragglers(state,g,t);
    for(var j=state.portals.length-1;j>=0;j--){
      var portal=state.portals[j];portal.delay-=dt;
      if(portal.delay<=0){state.portals.splice(j,1);releaseWave(state,g,portal);}
    }
    var global=(g.totalTime||0)+t;
    var rate=g.mode==='endless' ? Math.min(7,.74+t/208) : VS.Phases.curve(CADENCE,t)+stage*.93;
    if(g.mode==='campaign'){
      rate/=VS.Levels.spawnMul(stage)||1;
      // 清场越快补兵越快，积压到 32 只时回到原有节奏。
      var room = U.clamp((32-state.list.length)/22,0,1);
      rate *= 1 + room * Math.min(.90, .28 + stage*.16) * Math.min(1,global/90);
      if(stage>=3) siege(state,g);
    }
    if(s&&s.challenge==='surge')rate*=1.23;
    if(state.boss&&!state.boss.dead)rate*=.22;
    var softCap=38+Math.min(global/19,56);
    if(state.list.length>=softCap)rate*=.33;
    if(state.list.length>=softCap*1.55)return;
    var batch=Math.min(7,2+Math.floor(global/215));
    state.spawnAcc+=dt*rate;
    if(state.spawnAcc<batch)return;
    state.spawnAcc-=batch;
    state.waveSerial++;
    var guard=!!s&&global>=s.nextVanguard&&s.guards.length<2&&!state.boss;
    var rule = s ? VS.Expedition.rule(g) : 'camp';
    if(guard)s.nextVanguard=global+(rule==='watch'?16+waveRandom(g)*6:19+waveRandom(g)*9);
    if(guard || stage>=2 || rule==='flanks' || state.waveSerial%4!==0){
      var angle=waveRandom(g)*Math.PI*2;
      var crossfire=rule==='flanks';
      var flanking=batch>=4 && (crossfire || (stage>=2 && state.waveSerial%3!==0));
      var flankCount=flanking?Math.floor(batch/2):0;
      var pos=entrance(g,angle);
      state.portals.push({x:pos.x,y:pos.y,count:batch-flankCount,guard:guard,style:waveRandom(g)<.5?'line':'ring',delay:crossfire?1.35:1.05});
      if(flanking){
        var flank=entrance(g,angle+Math.PI*(.7+.5*waveRandom(g)));
        state.portals.push({x:flank.x,y:flank.y,count:flankCount,guard:false,delay:crossfire?1.85:1.55});
      }
    }else{
      for(var i=0;i<batch&&state.list.length<C.SPAWN.MAX_ENEMIES;i++)spawnEnemy(state,pickType(t,stage),g);
    }
  }

  /**
   * 用本帧怪物移动后的位置重建空间网格。
   * 必须在武器结算之前重建，否则投射物/光环/骨刃会按上一帧的位置判定。
   */
  function rebuildGrid(state, game) {
    var grid = game.world.grid;
    grid.clear();

    var list = state.list;
    for (var i = 0; i < list.length; i++) {
      if (!list[i].dead) grid.insert(list[i]);
    }
  }

  /** 分离力最多参考多少个邻居（限流，防止怪群挤成一团时退化成 O(n²)） */
  var SEPARATION_MAX_NEIGHBORS = 12;
  /** 分离力按 30Hz 结算即可：它只是视觉上的"别叠在一起"，没必要每帧算 */
  var SEPARATION_STEP = 1 / 30;

  function separate(state, dt, game) {
    state.sepAcc += dt;
    if (state.sepAcc < SEPARATION_STEP) return;

    var elapsed = state.sepAcc;   // 按真实经过的时间补上位移，保证手感一致
    state.sepAcc = 0;

    var list = state.list;
    var grid = game.world.grid;
    var scratch = game.world.scratch;
    var strength = C.SPAWN.SEPARATION;
    var rad = C.SPAWN.SEPARATION_RADIUS;

    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      if (e.dead) continue;
      if (e.boss) continue;          // Boss 体型巨大，不参与互相推挤

      grid.queryCircle(e.x, e.y, rad, scratch, SEPARATION_MAX_NEIGHBORS);

      var px = 0, py = 0;
      for (var j = 0; j < scratch.length; j++) {
        var o = scratch[j];
        if (o === e || o.dead) continue;

        var dx = e.x - o.x, dy = e.y - o.y;
        var d2 = dx * dx + dy * dy;
        if (d2 >= rad * rad || d2 < 0.0001) continue;

        var d = Math.sqrt(d2);
        var push = (rad - d) / rad;
        px += (dx / d) * push;
        py += (dy / d) * push;
      }

      if (px !== 0 || py !== 0) {
        e.x += px * strength * elapsed;
        e.y += py * strength * elapsed;
      }
    }
  }

  function moveAndCollide(state, dt, game) {
    var list = state.list;
    var p = game.player;
    var world = game.world;

    var pad = world.pad;
    var maxX = world.w - pad;
    var maxY = world.h - pad;

    /* 只有屏幕附近的怪才做"蛇形"运算（Math.sin 不便宜，
       几百只怪时这一步能吃掉好几毫秒）；屏幕外的怪直接直线追击。 */
    var view = VS.World.viewRect(world, 160);

    for (var i = list.length - 1; i >= 0; i--) {
      var e = list[i];

      if (e.dead) { U.swapRemove(list, i); continue; }

      if (e.hitFlash > 0) e.hitFlash -= dt;
      if (e.orbitCd > 0) e.orbitCd -= dt;
      if (e.slowT > 0) {
        e.slowT = Math.max(0, e.slowT - dt);
        if (e.slowT === 0) e.slowMul = 1;
      }

      /* --- Boss 的移动/招式交给 BossKit（弹幕、召唤、冲撞都在那边）；
             柠檬猪标了 noKit，走下面的常规追击 + 自己的酸液 --- */
      var driven = VS.Encounters ? VS.Encounters.move(e, dt, game) : false;
      if (!driven && e.boss && VS.BossKit && !e.noKit) { driven = true; VS.BossKit.step(e, dt, game); }
      if (e.dead) continue;

      /* --- 朝玩家移动 --- */
      var dx = p.x - e.x;
      var dy = p.y - e.y;
      var d2 = dx * dx + dy * dy;

      if (!driven && d2 > 1e-6) {
        var d = Math.sqrt(d2);
        var ux = dx / d, uy = dy / d;

        var nearScreen = (e.x >= view.x0 && e.x <= view.x1 && e.y >= view.y0 && e.y <= view.y1);

        if (nearScreen) {
          e.wobble += dt * 3.1;
          var sway = Math.sin(e.wobble) * e.wobbleAmp * 0.18;
          var sx = ux - uy * sway;
          var sy = uy + ux * sway;
          var sl = Math.sqrt(sx * sx + sy * sy) || 1;
          ux = sx / sl;
          uy = sy / sl;
        }

        var slow = e.slowT > 0 ? e.slowMul : 1;
        e.x += ux * e.speed * slow * dt;
        e.y += uy * e.speed * slow * dt;
      }

      /* --- 地图边界（内联，省掉每只怪 3 次函数调用） --- */
      var r = e.radius;
      var loX = pad + r, hiX = maxX - r;
      var loY = pad + r, hiY = maxY - r;
      if (e.x < loX) e.x = loX; else if (e.x > hiX) e.x = hiX;
      if (e.y < loY) e.y = loY; else if (e.y > hiY) e.y = hiY;

      /* --- 与玩家的碰撞伤害（无敌帧内只结算一次） --- */
      if (e.arrivalGrace>0)e.arrivalGrace-=dt;
      if (p.alive && p.invuln <= 0 && !(e.arrivalGrace>0)) {
        var rr = p.radius + r;
        var cdx = p.x - e.x, cdy = p.y - e.y;
        if (cdx * cdx + cdy * cdy <= rr * rr) {
          VS.Player.takeDamage(p,e.damage,game,e.x,e.y,{source:e.name||e.type, cause:e.type});
        }
      }
    }
  }

  /* ---------------- 伤害与死亡 ---------------- */

  function kill(game, e) {
    if (e.dead) return;
    e.dead = true;
    if (VS.Encounters && game.encounters) VS.Encounters.onKill(game, e);
    if (game.field) VS.FieldObjectives.killed(game,e);

    game.player.kills++;
    game.kills++;
    if (game.mode === 'endless' && game.forge && VS.EndlessForge) VS.EndlessForge.onKill(game, e);

    /* 嗜血（第二关专属增益）：每次击杀回一点血。刻意不放音效/特效 —— 一秒杀几十只时会刷屏 */
    if (game.player.lifesteal > 0 && game.player.alive) {
      var recovery = game.player.lifesteal;
      if (game.mode === 'campaign' && game.level >= 3) recovery *= .65;
      var beforeHeal = game.player.hp;
      game.player.hp = Math.min(game.player.maxHp, game.player.hp + recovery);
      if (VS.Balance) VS.Balance.recovered(game.player, 'kill', game.player.hp - beforeHeal);
    }

    /* Boss 死亡：更大的爆炸、掉落一大把经验石、结算奖励 */
    if (e.boss) {
      var es = game.enemies;

      VS.Effects.explosion(game.fx, e.x, e.y, 3.4);
      VS.Effects.explosion(game.fx, e.x, e.y, 2.2);
      VS.Effects.gib(game.fx, e.x, e.y, e.color, 60);
      VS.Effects.burst(game.fx, e.x, e.y, '#ffd166', 40, { speed: 320, life: 1.1, size: 4 });
      game.shake = Math.max(game.shake || 0, 18);
      VS.Audio.play('over');

      es.boss = null;
      es.bossesKilled++;
      game.everDefeatedBoss = true;

      // 经验石撒成一圈，方便一口气全捡
      var orbs = 14;
      for (var k = 0; k < orbs; k++) {
        var a = (k / orbs) * U.TAU;
        var dist = 44 + Math.random() * 40;
        VS.Pickups.spawnXp(game.pickups, e.x + Math.cos(a) * dist, e.y + Math.sin(a) * dist,
                           Math.max(1, Math.round((e.xp / orbs) * game.player.luck)));
      }
      VS.Pickups.spawnHeart(game.pickups, e.x, e.y);
      VS.Pickups.spawnHeart(game.pickups, e.x + 34, e.y);

      /* 第一只 Boss 的击杀奖励：等级 +1 + 解锁宠物三选一 */
      if (e.bossEntry && e.bossEntry.reward === 'firstBoss' && !es.firstBossDefeated) {
        es.firstBossDefeated = true;
        if (game.onFirstBossReward) game.onFirstBossReward();
      } else if (e.bossEntry && e.bossEntry.reward === 'levelUp' && game.onBossReward) {
        /* 第二关起的 Boss：等级 +1（宠物已经选过了） */
        game.onBossReward();
      }

      /* 「必须击杀」的 Boss：记一笔，15:00 的通关判定要看它 */
      if (e.bossEntry && e.bossEntry.requireKill) {
        es.requiredKilled = (es.requiredKilled || 0) + 1;
      }
      return;
    }

    VS.Effects.gib(game.fx, e.x, e.y, e.color, e.elite ? 26 : C.FX.DEATH_PARTICLES);
    VS.Effects.burst(game.fx, e.x, e.y, e.edge, 5, { speed: 170, life: 0.4, size: 2.6 });

    /* 死亡爆炸：体积随怪物大小缩放，精英炸得最大 */
    VS.Effects.explosion(game.fx, e.x, e.y, 0.5 + e.radius / 22);

    VS.Audio.play('die');

    var xp = Math.max(1, Math.round(e.xp * game.player.luck));
    VS.Pickups.spawnXp(game.pickups, e.x, e.y, xp);

    var elapsed = (game.totalTime || 0) + game.time;
    if (VS.Pickups.rollGold(elapsed, game.enemies.firstBossDefeated || !!game.everDefeatedBoss)) {
      VS.Pickups.spawnGold(game.pickups, e.x, e.y, xp * C.DROP.GOLD_ORB_MULT);
    }

    if (VS.Pickups.rollSuper(elapsed)) {
      VS.Pickups.spawnSuper(game.pickups, e.x, e.y);
    }

    var heartChance = e.elite ? C.DROP.HEART_ELITE_CHANCE : C.DROP.HEART_CHANCE;
    if (Math.random() < heartChance) {
      VS.Pickups.spawnHeart(game.pickups, e.x, e.y);
    }
  }

  /* ---------------- 性能分析钩子 ----------------
     默认关闭；打开后只多一次布尔判断，用来定位"哪一段在吃帧"。
     VS.Enemies.prof.on = true 后，四个子阶段的累计毫秒数会写进 prof。
  ------------------------------------------------- */
  var prof = { on: false, spawn: 0, move: 0, grid: 0, separate: 0, ticks: 0 };
  var nowMs = (typeof performance !== 'undefined' && performance && performance.now)
    ? function () { return performance.now(); }
    : function () { return Date.now(); };

  var Enemies = {

    waveFor: waveFor,
    scaleFor: scaleFor,

    create: function () {
      return {
        list: [],
        shots: [],                     // Boss 吐出来的酸液（敌方弹幕）
        pools: [],                     // 柠檬猪的酸液池（站进去持续掉血）
        portals: [], waveSerial: 0, nextRally: 0,
        spawnAcc: 0,
        sepAcc: 0,
        uid: 1,
        kills: 0,
        boss: null,                    // 当前存活的 Boss（HUD 血条读它）
        bossIndex: 0,                  // 时间表指针：下一只要投放的是第几条（每关重置）
        bossCount: 0,                  // 已经投放了几只
        endlessBossAt: 0,
        bossesKilled: 0,               // 已经打死了几只
        requiredKilled: 0,             // 打死了几只"必须击杀"的 Boss（通关判定用）
        firstBossDefeated: false,      // 第一只 Boss 是否已击杀（金球掉率分档要用，跨关保留）
        _pt: { x: 0, y: 0 }            // 复用的生成点对象
      };
    },

    reset: function (state) {
      state.list.length = 0;
      state.shots.length = 0;
      state.pools.length = 0;
      state.portals.length=0;state.waveSerial=0;state.nextRally=0;
      state.siege = null;
      state.spawnAcc = 0;
      state.sepAcc = 0;
      state.uid = 1;
      state.kills = 0;
      state.boss = null;
      state.bossIndex = 0;
      state.bossCount = 0;
      state.endlessBossAt = 0;
      state.bossesKilled = 0;
      state.firstBossDefeated = false;
    },

    /**
     * 对怪物造成伤害
     * @param {object} game
     * @param {object} e 怪物
     * @param {number} amount 已经算好增益/暴击的最终伤害
     * @param {boolean} crit 是否暴击（只影响表现）
     * @param {number} [kx] @param {number} [ky] 击退方向（不必归一化）
     */
    hurt: function (game, e, amount, crit, kx, ky) {
      if (e.dead) return;
      if (VS.Encounters) amount *= VS.Encounters.damageMul(e);

      if (e.boss && e.ai) {
        if (e.ai.invuln > 0) {
          if (game.textBudget > 0) {
            game.textBudget--;
            VS.Effects.text(game.fx, e.x, e.y - e.radius, '免疫', '#9fd6ff', { crit: false });
          }
          return 0;
        }
        amount *= e.ai.shield ? C.BOSS.SHIELD.DAMAGE_MUL : e.ai.vulnBonus;
      }

      if (game.mode === 'endless' && game.forge && VS.EndlessForge && amount > 0) {
        amount *= VS.EndlessForge.hitMultiplier(game, e);
      }
      if (e.vanguard && e.vanguard.used===0) amount*=.45;
      if (VS.Expedition && (e.elite||e.boss||e.vanguard) && VS.Expedition.has(game,'focus'))amount*=1.45;
      if (game.field && (e===game.field.warden || e.boss && e.bossEntry && e.bossEntry.mirrors)) {
        amount=VS.FieldObjectives.limitDamage(game,e,amount);
        if (amount<=0) return 0;
      }
      // 尸潮之王和落星司钟自带分段护盾，不叠加第二层减伤。
      if (e.boss && game.mode === 'campaign' && game.level > 0 && !(e.bossEntry && e.bossEntry.mirrors) && amount > 0) {
        amount = bossDamage(e,amount,game.time);
      }
      e.hp -= amount;
      e.hitFlash = 0.12;
      game.player.damageDealt += amount;

      /* 击退：给一个很小的直接位移；精英抗性高，Boss 基本推不动 */
      if (kx || ky) {
        var kl = Math.sqrt(kx * kx + ky * ky);
        if (kl > 0.001) {
          var mass = e.boss ? 0.04 : (e.elite ? 0.28 : 1);
          var push = Math.min(kl * 0.05, 24) * mass;
          e.x += (kx / kl) * push;
          e.y += (ky / kl) * push;
        }
      }

      /* 飘字受每帧预算限制，避免几百次命中把屏幕刷满 */
      if (game.textBudget > 0) {
        game.textBudget--;
        VS.Effects.text(
          game.fx, e.x, e.y - e.radius,
          (crit ? '✧' : '') + Math.round(amount),
          crit ? '#ffd166' : '#f2f7ff',
          { crit: crit }
        );
      }

      VS.Effects.burst(game.fx, e.x, e.y, e.edge, crit ? 5 : 3, {
        speed: 120, life: 0.26, size: 2.2
      });

      /* 命中火花：每帧限量，避免几百次命中刷满屏幕 */
      if (game.sparkBudget > 0) {
        game.sparkBudget--;
        VS.Effects.spark(game.fx, e.x, e.y - e.radius * 0.35);
      }

      if (e.hp <= 0) {
        kill(game, e);
      } else {
        VS.Audio.play('hit');
      }
    },

    spawn: spawnEnemy,
    /** 首领免疫控制；普通敌人的移动减速会在计时结束后恢复。 */
    slow: function (e, multiplier, duration) {
      if (!e || e.dead || e.boss || duration <= 0) return false;
      var mul = U.clamp(multiplier, 0.1, 1);
      // 弱减速不能延长强减速，避免光环把冰锥控制永久续上。
      if (e.slowT > 0 && mul > e.slowMul) return false;
      e.slowT = e.slowT > 0 && mul === e.slowMul ? Math.max(e.slowT, duration) : duration;
      e.slowMul = mul;
      return true;
    },
    spawnBoss: spawnBoss,
    /* 抽怪只读入口：探针 / 平衡测量台要按关卡统计"到底会刷出什么"，
       别让它们各自复刻一遍抽取规则（复刻的那份一旦和这里不一致就会骗人）。 */
    pickType: pickType,
    spawnPool: spawnPool,
    updateHazards: updateHazards,
    updatePools: updatePools,
    summonMinions: summonMinions,
    updateSpawning: updateSpawning,
    kill: kill,

    update: function (state, dt, game) {
      if (prof.on) {
        /* Boss 必须先结算：它一登场就要立刻掐掉常规刷怪，
           否则登场那一帧刷怪逻辑已经跑过了，会漏出一只小怪 */
        var t = nowMs();
        updateBoss(state, dt, game);
        updateBossAttack(state, dt, game);
        updateShots(state, dt, game);
        updateHazards(state, dt, game);
        updatePools(state, dt, game);
        prof.move += nowMs() - t;

        t = nowMs();
        updateSpawning(state, dt, game); prof.spawn += nowMs() - t;

        t = nowMs();
        moveAndCollide(state, dt, game);   // 内部会剔除已死亡的怪
        prof.move += nowMs() - t;

        t = nowMs();
        rebuildGrid(state, game);          // 网格与最新位置同步
        prof.grid += nowMs() - t;

        t = nowMs();
        separate(state, dt, game);
        prof.separate += nowMs() - t;

        prof.ticks++;
        return;
      }

      /* 顺序要紧：先 Boss 再刷怪（见上面注释） */
      updateBoss(state, dt, game);
      updateBossAttack(state, dt, game);
      updateShots(state, dt, game);
      updateHazards(state, dt, game);     // 地图机制：第二关的柠檬酸池
      updatePools(state, dt, game);
      updateSpawning(state, dt, game);
      moveAndCollide(state, dt, game);
      rebuildGrid(state, game);
      separate(state, dt, game);
      if (VS.BossKit) VS.BossKit.updateShots(game, dt);   // 敌方弹幕：移动、命中、回收
    },

    prof: prof,

    rebuildGrid: rebuildGrid,
    separate: separate,
    moveAndCollide: moveAndCollide,
    spawnBoss: spawnBoss,
    updateBoss: updateBoss,

    /** 统计存活怪物数量（UI 用） */
    aliveCount: function (state) {
      var n = 0;
      for (var i = 0; i < state.list.length; i++) {
        if (!state.list[i].dead) n++;
      }
      return n;
    }
  };

  VS.register('Enemies', Enemies);

})(window.VS = window.VS || {});
