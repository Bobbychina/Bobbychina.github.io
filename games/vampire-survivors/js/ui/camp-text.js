// Only the expedition uses these labels. Bind the existing controls in place so
// changing language never reinitializes a run, reloads scores or resets a choice.
(function (VS) {
  'use strict';

  function bind(node, cn, tw, en, property = 'textContent') {
    if (!window.I18N?.bind) {
      node[property] = cn;
      return;
    }
    I18N.bind(node, property, () => {
      const language = I18N.current();
      return language === 'en' ? en : language === 'zh-TW' ? tw : cn;
    });
  }

  function label(selector, tw, en, property) {
    for (const node of document.querySelectorAll(selector)) {
      bind(node, node[property || 'textContent'], tw, en, property);
    }
  }

  label('title', '吸血鬼倖存者 · 夜幕遠征', 'Vampire Survivors · Nightfall Expedition');
  label('#site-bar > a', '← 回遊戲廳', '← Arcade');
  label('.camp-title p', '夜幕遠征', 'Nightfall Expedition');
  label('.camp-route', '戰役行程', 'Campaign route', 'ariaLabel');
  label('[data-stage=wastes] span', '血色荒野', 'Crimson Wilds');
  label('[data-stage=abyss] span', '檸檬深淵', 'Lemon Abyss');
  label('[data-stage=frost] span', '霜鐘迴廊', 'Frostbell Hall');
  label('[data-stage=gate] span', '餘燼熔庭', 'Ember Court');
  label('[data-stage=cart] span', '霧渡驛道', 'Misty Road');
  label('[data-stage=mirror] span', '裂星觀測台', 'Starwatch');
  label('[data-stage=wastes] b', '00–06 分', '00–06 min');
  label('[data-stage=abyss] b', '06–12 分', '06–12 min');
  label('[data-stage=frost] b', '12–19 分', '12–19 min');
  label('[data-stage=gate] b', '運芯破閘', 'Breach gate');
  label('[data-stage=cart] b', '擇道護送', 'Escort cart');
  label('[data-stage=mirror] b', '借星破盾', 'Break shield');
  label('.camp-loadout h2', '整裝出發', 'Loadout');
  label('[for=startMode]', '行程', 'Mode');
  label('#startMode [value=campaign]', '六章戰役', 'Six-chapter campaign');
  label('#startMode [value=endless]', '無盡狩獵', 'Endless hunt');
  label('[for=startHunter]', '獵人', 'Hunter');
  label('[for=startWeapon]', '武器', 'Weapon');
  label('.camp-keyboard', 'WASD 移動 · Shift 閃避 · F 引燈 · B 商店', 'WASD move · Shift dodge · F flare · B shop');
  label('.camp-touch', '拖曳空地移動 · 點右下角閃避或引燈', 'Drag to move. Tap the lower right to dodge or fire a flare.');
  label('.camp-best span', '最長存活', 'Best time');
  label('.camp-options summary', '路線種子、難度與外觀', 'Route, difficulty and appearance');
  label('[for=expeditionSeed]', '路線種子', 'Route seed');
  label('#expeditionSeed', '留空隨機', 'Random if empty', 'placeholder');
  label('#expeditionSeed + small', '0–4294967295 · 決定路線選項與裂隙方位', '0–4294967295 · Determines routes and rift locations.');
  label('[for=expeditionChallenge]', '挑戰', 'Difficulty');
  label('#expeditionChallenge [value=standard]', '標準', 'Standard');
  label('#expeditionChallenge [value=surge]', '疾潮 · 完成兩種委託後開放', 'Surge · Finish two contract types');
  label('.skins-label', '主角外觀', 'Appearance');
  label('.camp-account summary', '網站帳號', 'Site account');
  label('.camp-account .site-account p', '登入可提交戰役排行榜。無盡紀錄與遊戲設定只保存在目前瀏覽器。',
    'Sign in to post campaign scores. Endless records and settings stay in this browser.');
  label('.balance-settings summary span:first-child', '設定 · 匿名戰鬥統計', 'Anonymous gameplay statistics');
  label('.balance-settings label span', '分享武器裝備、傷害與回血、商店、怪量、死因和閒置時長，協助調整難度',
    'Share gear, damage, healing, shop activity, enemy counts, cause of death and idle time to help tune difficulty.');
  label('.field-guide summary', '獵人手冊 · 操作與遠征規則', 'Hunter guide · Controls and rules');
  label('.expedition-journal-box summary', '遠征手記 · 已完成行動與難度解鎖', 'Expedition log · Actions and unlocks');
  label('.gear-guide summary', '裝備圖鑑 · 4 個裝備位 / 4 系套裝', 'Gear · 4 slots and 4 sets');
  label('.gear-guide > p', '每系有 3 件裝備。穿戴同系 2 件或 3 件可啟用套裝效果。可在商店免費換裝。',
    'Each set has three pieces. Equip two or three from one set for a bonus. Swap gear for free at the shop.');
  label('#arsenalGuide summary', '武器圖鑑 · 16 把武器 / 24 條新增流派 / 4 條進化', 'Weapons · 16 weapons, 24 new paths, 4 evolutions');
  label('.chapter-guide summary', '敵人與章節遺物', 'Enemies and chapter relics');
  label('#panel-pause h2', '已暫停', 'Paused');
  label('#resumeBtn', '繼續遊戲', 'Resume');
  label('#pauseShopBtn', '購買強化 · 商店', 'Shop for upgrades');
  label('#pauseRestartBtn', '重新開始', 'Restart');
  label('#endEndlessBtn', '結束無盡並結算', 'End hunt and show results');

  // Keycaps stay in the DOM when the surrounding text changes.
  label('.field-guide [data-key=move]', '移動 · 武器', 'move · Weapons');
  label('.field-guide [data-key=fire]', '自動攻擊', 'auto-fire');
  label('.field-guide [data-key=dodge]', '閃避', 'dodge');
  label('.field-guide [data-key=flare]', '引燈驅散近敵（被包圍時自動施放）', 'flare to repel enemies (automatic when surrounded)');
  label('.field-guide [data-key=blade]', '切換骨刃範圍', 'change blade range');
  label('.field-guide [data-key=shop]', '商店', 'shop');
  label('.field-guide [data-key=pause]', '暫停', 'pause');
  label('.field-guide [data-key=mute]', '靜音', 'mute');
  label('[data-rule=chapters]', '遠征共 6 章。前三章合計 19 分鐘。後三章跟隨場上信標，擊退守關者後踩亮撤離點。章間保留構築、等級、寵物與金幣。',
    'Six chapters. The first three take 19 minutes total. In the last three, follow the beacons, beat each guardian and step on the exit. Keep your build, level, pets and gold between chapters.');
  label('[data-rule=gold]', '出發攜帶 44 金幣，行商多帶 18 金幣。每升一級再獲得 5 金幣，爐芯半價。',
    'Start with 44 gold. Merchants get 18 more. Gain 5 gold per level. Furnace cores cost half price.');
  label('[data-rule=seed]', '路線由數字種子決定，留空隨機。事件出現時按', 'A seed sets your route. Leave it blank for a random route. During an event press');
  label('[data-rule=event]', '或點擊行動面板中的選項。', 'or tap a choice on the action panel.');
  label('[data-rule=missions]', '第二章起依種子輪換交鋒、懸賞與巡守。無盡模式從 20 分鐘起輪換熔閘、燈車、星鏡與合潮。第四章起久留原地會引來連續落擊，離開警示圈並持續移動。防線有一次補救機會，暫停和購物會停止目標倒數。',
    'From chapter two, your seed rotates skirmishes, bounties and patrols. After 20 minutes, endless mode cycles through the gate, cart, mirror and tide. From chapter four, standing still attracts repeated strikes. Leave the warning circle and keep moving. You get one chance to recover a defense. Pausing and shopping stop the objective timer.');
  label('[data-rule=paths]', '八把擴充武器各有 3 條互斥流派，每條 3 級。選定後，本局只能沿該分支升級。',
    'Each of the eight additional weapons has three paths with three levels each. You can follow only one path per weapon in a run.');

  const loadout = {
    wanderer: ['遊獵者', 'Wanderer', '均衡開局。帶 44 金幣出發，可自由搭配武器與裝備。',
      'Balanced start. Take 44 gold and choose any combination of weapons and gear.'],
    gunner: ['雙銃手', 'Gunner', '投射物 +1，生命上限 −20%。適合魔法飛彈、寒霜飛錐和機械蜂群等武器。',
      '+1 projectile, −20% max health. Works well with Magic Missile, Frost Shards and the drone swarm.'],
    warden: ['守燈人', 'Warden', '生命上限 +35，每升一級回復 6 點生命。移速 −12%。',
      '+35 max health and heal 6 per level. Move 12% slower.'],
    broker: ['行商', 'Merchant', '多帶 18 金幣。每存活 60 秒獲得餘額 10% 的利息，取整且最多 18 金幣。全武器傷害 −15%。',
      'Start with 18 extra gold. Earn 10% interest every minute, rounded to whole coins and capped at 18. All weapons deal 15% less damage.'],
    bolt: ['魔法飛彈', 'Magic Missile', '自動朝最近的敵人發射飛彈，穿透力隨等級提升。',
      'Shoots at the nearest enemy. Missiles pierce more targets as you level up.'],
    frost: ['寒霜飛錐', 'Frost Shards', '朝最近的敵人發射扇形冰錐。命中使一般敵人減速 45%，首領免疫減速。',
      'Fires a fan of ice shards at the nearest enemy. Slows regular enemies by 45%. Bosses are immune.'],
    sickle: ['回魂鐮', 'Returning Sickle', '旋轉的鐮刃飛向敵人後返回，去程與回程各能命中一次。移動調整回收路線。',
      'A spinning sickle flies out and returns. It can hit once each way. Move to steer its return.'],
    lance: ['聖槍', 'Holy Lance', '朝最近的敵人突刺，貫穿直線上的所有敵人。',
      'Thrusts at the nearest enemy and pierces every foe in a straight line.'],
    mine: ['符文地雷', 'Rune Mine', '在身後布置地雷，設置完成後由附近的敵人引爆。提前移動，規劃爆破路線。',
      'Drops a mine behind you. Nearby enemies set it off once armed. Move ahead to lay a trail.'],
    totem: ['風暴圖騰', 'Storm Totem', '在敵人附近放置固定的圖騰，持續對周圍目標釋放雷擊。',
      'Plants a stationary totem near enemies. It repeatedly strikes nearby targets with lightning.'],
    drone: ['機械蜂群', 'Drone Swarm', '無人機環繞你飛行，自動向射程內的敵人開火。多重射擊能增加無人機數量。',
      'Drones orbit you and fire at enemies in range. Multishot adds more drones.'],
    gravity: ['引力球', 'Gravity Orb', '緩慢飛行的引力球吸引一般敵人，定期對範圍內的目標造成傷害。首領不受牽引。',
      'A slow orb pulls in regular enemies and periodically damages nearby targets. Bosses resist the pull.'],
    flame: ['焰舌', 'Flame Jet', '向前方噴出短距離的扇形火焰，直接傷害敵人並使其持續燃燒。',
      'Fires a short cone of flame that hits immediately and keeps burning enemies.'],
    prism: ['稜鏡', 'Prism', '釋放持續掃動的貫穿光束，沿途目標會多次受到傷害。',
      'Sweeps a piercing beam across enemies, hitting targets in its path repeatedly.'],
    meteor: ['隕星術', 'Meteor', '標記敵人的位置，短暫預警後落下隕星。敵人能移出落點，配合減速更容易命中。',
      'Marks an enemy’s position, then drops a meteor after a brief delay. Slow enemies to keep them in the impact zone.'],
  };

  function choices(select, description, keys, definitions) {
    for (const key of keys) {
      const entry = definitions[key], copy = loadout[key];
      const prefix = entry.icon ? entry.icon + ' ' : '';
      const option = new Option(prefix + entry.name, key);
      select.add(option);
      if (copy) bind(option, prefix + entry.name, prefix + copy[0], prefix + copy[1]);
    }
    function describe() {
      const entry = definitions[select.value], copy = loadout[select.value];
      if (!entry) return;
      bind(description, entry.desc, copy?.[2] || entry.desc, copy?.[3] || entry.desc);
    }
    select.addEventListener('change', describe);
    describe();
  }

  function start(button, progress) {
    if (progress != null) {
      const suffix = ' ' + progress + '%';
      bind(button, '资源加载中' + suffix, '載入中' + suffix, 'Loading' + suffix);
    } else if (document.getElementById('startMode').value === 'endless') {
      bind(button, '开始无尽狩猎', '開始無盡狩獵', 'Start endless hunt');
    } else {
      bind(button, '进入远征', '進入遠征', 'Start expedition');
    }
  }
  VS.register('CampText', { bind, choices, start });
})(window.VS);
