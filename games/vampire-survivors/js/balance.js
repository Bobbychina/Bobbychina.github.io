/* Optional gameplay counters. No account, persistent identifier or input log. */
(function (V) {
  'use strict';
  const controls = document.querySelectorAll('[data-balance]');
  if (!controls.length) return;
  const key = 'vs.balance.enabled.v1';
  let generation=0;
  let s, enabled = true, saved = true;
  function loadSetting() {
    try { enabled = localStorage.getItem(key) !== 'off'; }
    catch { saved = false; enabled = false; }
    renderSetting();
  }
  function renderSetting() {
    if (!enabled) { s = null; generation++; }
    for (const box of controls) box.checked = enabled;
    for (const el of document.querySelectorAll('[data-balance-state]'))
      V.CampText.bind(el, enabled ? '（开）' : '（关）', enabled ? '（開）' : '（關）', enabled ? ' (on)' : ' (off)');
    for (const el of document.querySelectorAll('[data-balance-note]'))
      V.CampText.bind(el,
        (saved ? '选择保存在此浏览器。' : '无法保存，仅当前页面有效。') + '关闭立即生效，重新开启从下一局开始。',
        (saved ? '選擇儲存在此瀏覽器。' : '無法儲存，僅此頁面有效。') + '關閉立即生效，重新開啟從下一局開始。',
        (saved ? 'Saved in this browser. ' : 'Could not save. Applies to this page only. ') +
          'Turning this off takes effect now. Turning it back on applies to the next run.');
  }
  for (const box of controls) box.addEventListener('change',()=>{
    enabled = box.checked;
    try { localStorage.setItem(key,enabled ? 'on' : 'off'); saved = true; }
    catch { saved = false; }
    renderSetting();
  });
  window.addEventListener('storage',e=>{ if (e.key===key) loadSetting(); });
  window.addEventListener('pageshow',e=>{ if (e.persisted && saved) loadSetting(); });
  loadSetting();
  // Numeric positions are part of the vs2 wire format. Unknown IDs never leave as text.
  const weapons = 'bolt garlic orbit nova acidSpray frost meteor chain sickle lance mine totem drone gravity flame prism'.split(' ');
  const damageTypes = [...weapons,'pet','gear','lantern','other'];
  const hunters = 'wanderer gunner warden broker'.split(' ');
  const gear = 'spikes coil windClasp plate scope kit fang mirror suture weight magnet sieve'.split(' ');
  const passives = 'dmg aspd speed maxhp regen armor pickup area proj luck crit evasion lastStand fieldDressing acidResist lifesteal'.split(' ');
  const schools = 'sickle_harvest sickle_twins sickle_hook lance_execution lance_echo lance_bastion mine_chain mine_frost mine_shrapnel totem_fork totem_static totem_eye drone_focus drone_repair drone_crossfire gravity_collapse gravity_well gravity_tide flame_wildfire flame_furnace flame_ash prism_refraction prism_overload prism_reflection'.split(' ');
  const causes = 'bat zombie skeleton ghost brute wraith elite acidhusk sporebat toxicshaman boss lemonPig frostguard icearcher rimehound bellwisp cinderbug ashcaster obsidianknight emberslime cinderling bellkeeper rimeQueen emberColossus acid vanguard star siege field shot zone ring beam laser meteor bossShot stage'.split(' ');
  const heals = ['regen','kill','weapon','heart','shop','warden','other','dressing','pet','revive'];
  const idOf = (list,id)=>list.indexOf(id)+1;
  const hpRatio = p=>Math.max(0,Math.round(10000*p.hp/p.maxHp));
  const totals = ()=>damageTypes.map(()=>0);
  const clock = g => g.totalTime + g.time;
  function shelf(g) {
    const offers = g.shop.offers.filter(o=>o && !o.sold && !o.unavailable);
    const options = offers.filter(o=>o.choice.kind!=='supply');
    return [offers.length,options.length,options.filter(o=>o.price<=g.shop.coins).length,
      ...Array.from({length:4},(_,i)=>offers[i]?.price || 0)];
  }
  function extra(g,event) {
    const p=g.player;
    const groups = [
      [s.hunter,s.start,idOf(causes,s.boss?.type),event==='death'?s.cause:0],
      p.weapons.flatMap(w=>[idOf(weapons,w.id),w.level,+!!w.evolved,idOf(schools,w.schoolId),w.schoolRank||w.school||0]),
      gear.map(id=>+!!p.gear?.worn[id]),
      passives.map(id=>p.upgrades[id]||0),
      s.damage,s.bossDamage,s.heals,
      [s.visits,s.rolls,s.noStock,s.tooDear,s.skipped,s.lastOpen,s.longestGap],
      [hpRatio(p),p.maxHp,s.low,s.intervalLow,s.netLoss,clock(g)*1000-s.intervalAt],
      shelf(g),s.fight
    ];
    return groups.map(group=>group.map(n=>Math.min(1e9,Math.max(0,Math.round(n)))));
  }
  // One bounded retry, keeping the original run and sequence. No persistent queue.

  async function post(body,version) {
    for(let attempt=0;attempt<2 && enabled && version===generation;attempt++) {
      try {
        const response=await fetch('https://dsh-oauth-relay.bobby-minecraft.workers.dev/api/vs-balance',{
          method:'POST',credentials:'omit',referrerPolicy:'no-referrer',keepalive:true,
          headers:{'Content-Type':'application/json'},body,signal:window.AbortSignal?.timeout?.(12000)
        });
        if(response.status<500)return;
      } catch {}
      if(!attempt) await new Promise(resolve=>setTimeout(resolve,1500));
    }
  }
  function send(event) {
    const g = s.g, p = g.player;
    if (g.cheated) event = 'practice';
    const bossMs=s.boss ? Math.round((clock(g)-s.born)*1000) : 0;
    const bossHp=s.boss?.maxHp || 0;
    const values = [++s.seq, clock(g)*1000, p.level, g.shop.coins, g.shop.purchases,
      s.lastBuy, s.samples, s.empty, s.spawn, s.visible, s.near, p.kills,
      s.hits, s.loss, s.full, s.longest*1000, s.idleSeconds, s.idleHits, bossMs, bossHp];
    const row = ['vs2',s.id,g.mode === 'endless' ? 'endless' : g.expedition?.challenge === 'surge' ? 'surge' : 'campaign',
      event, g.level+1, ...values.map(Math.round),extra(g,event)];
    if(event==='minute'){
      s.intervalAt=clock(g)*1000;
      s.intervalLow=hpRatio(p);
    }
    if (event === 'practice') s = null;
    post(JSON.stringify(row),generation).catch(()=>{});
  }
  function flushBoss() {
    if (!s?.boss?.dead) return;
    send('boss');
    if(s){s.boss=null; s.fight=totals();}
  }
  function finish(reason) {
    flushBoss();
    if (s) send(reason);
    s = null;
  }
  function resetChapter() {
    Object.assign(s,{stage:s.g.level,elapsed:0,samples:0,empty:0,spawn:0,visible:0,near:0,
      hits:0,loss:0,full:0,still:0,longest:0,idleSeconds:0,idleHits:0,boss:null,
      low:hpRatio(s.g.player),intervalLow:hpRatio(s.g.player),intervalAt:clock(s.g)*1000,
      netLoss:0,damage:totals(),bossDamage:totals(),fight:totals(),heals:heals.map(()=>0),
      visits:0,rolls:0,noStock:0,tooDear:0,skipped:0,lastOpen:0,longestGap:0,visit:null});
  }
  function sample(g) {
    const p = g.player, c = g.world.camera;
    s.samples++;
    if (s.still >= 30) s.idleSeconds++;
    if (p.hp >= p.maxHp) s.full++;
     // Forge initialization can write game.forge. Inspect a shallow copy only.
    const pool = V.Game.upgradePool({...g});
    if (!pool.some(o=>o.kind !== 'supply' && o.kind !== 'forge')) s.empty++;
    for (const e of g.enemies.list) {
      if (e.dead || e.boss) continue;
      if (e.x+e.radius>=c.x && e.y+e.radius>=c.y && e.x-e.radius<=c.x+c.w && e.y-e.radius<=c.y+c.h) s.visible++;
      if ((e.x-p.x)**2+(e.y-p.y)**2 <= 160**2) s.near++;
    }
  }
  // Observer failures must never interrupt combat or change game return values.
  function safe(fn) { try { fn(); } catch { s = null; } }
  function after(obj,key,fn) {
    const original = obj[key];
    obj[key] = function(...args) {
      const value = original.apply(this,args);
      if (s || key === 'start') safe(()=>fn(value,...args));
      return value;
    };
  }
  // Both retry and toMenu replace the player. Capture the old run before newRun.
  const newRun = V.Game.newRun;
  V.Game.newRun = function(...args) {
    safe(()=>finish('exit'));
    return newRun.apply(this,args);
  };
  after(V.Game,'start',(_,g)=>{
    if (!enabled || g.cheated) return;
    const id = Array.from(crypto.getRandomValues(new Uint8Array(12)),n=>n.toString(16).padStart(2,'0')).join('');
    s = {g,id,seq:0,lastBuy:0,cause:0,hunter:idOf(hunters,g.hunter),start:idOf(weapons,g.player.weapons[0]?.id)};
    resetChapter();
  });
  for (const type of ['keydown','pointerdown','pointermove','touchstart','wheel']) {
    window.addEventListener(type,()=>{ if (s) s.still=0; },{passive:true,capture:true});
  }
  after(V.Encounters,'attach',(_,e,g)=>{
    if (s.g !== g) return;
    if (g.mode !== 'endless' && s.stage !== g.level) resetChapter();
    if (e.boss) { s.boss=e; s.born=clock(g); s.fight=totals(); }
    else s.spawn++;
  });
  function recovered(p,type,value) {
    if(s && p===s.g.player && value>0) s.heals[heals.includes(type)?heals.indexOf(type):6]+=value;
  }
  V.register('Balance',{recovered});
  after(V.Player,'heal',(gain,p,amount,g,type)=>recovered(p,type,gain));
  // Separate direct recovery from max-HP growth. Count only pre-existing missing HP for lemon pig.
  function directHeal(obj,key,playerOf,typeOf) {
    const original=obj[key];
    obj[key]=function(...args) {
      if(!s)return original.apply(this,args);
      const p=playerOf(...args), type=typeOf(...args);
      const before=p.hp, limit=p.maxHp;
      const result=original.apply(this,args);
      if(type)recovered(p,type,Math.min(limit,p.hp)-before);
      return result;
    };
  }
  directHeal(V.Player,'applyUpgrade',p=>p,(_,up)=>up.id==='fieldDressing'?'dressing':null);
  directHeal(V.Pets,'choose',(_,id,g)=>g.player,(_,id)=>id==='lemonPig'?'pet':null);
  directHeal(V.Pets,'tryRevive',g=>g.player,()=> 'revive');
  const hurt=V.Enemies.hurt;
  V.Enemies.hurt=function(g,e,amount,crit,x,y,source){
    const before=e.hp;
    const result=hurt.apply(this,arguments);
    if(s && s.g===g && before>e.hp && before>0){
      const loss=before-Math.max(0,e.hp);
      const idx=damageTypes.indexOf(source);
      const slot=idx<0?damageTypes.length-1:idx;
      s.damage[slot]+=loss;
      if(e.boss) s.bossDamage[slot]+=loss;
      if(e===s.boss) s.fight[slot]+=loss;
    }
    return result;
  };
  after(V.Game,'openShop',(ok,g)=>{
    if(!ok || g!==s.g)return;
    const [,stock,affordable]=shelf(g);
    const now=clock(g)*1000;
    s.visits++;
    if(!stock)s.noStock++;
    else if(!affordable)s.tooDear++;
    if(s.visits>1)s.longestGap=Math.max(s.longestGap,now-s.lastOpen);
    s.lastOpen=now;
    s.visit={affordable,bought:false};
  });
  after(V.Game,'closeShop',(ok,g)=>{
    if(ok && g===s.g && s.visit){
      if(s.visit.affordable && !s.visit.bought)s.skipped++;
      s.visit=null;
    }
  });
  after(V.Game,'refreshShop',(ok,g)=>{if(ok && g===s.g)s.rolls++;});
  const takeDamage=V.Player.takeDamage;
  V.Player.takeDamage=function(p,amount,g,x,y,opt){
    const before=p.hp;
    const damage=takeDamage.apply(this,arguments);
    if(s && g===s.g && damage>0) s.netLoss+=Math.max(0,before-p.hp);
    return damage;
  };
  after(V.Player,'takeDamage',(damage,p,amount,g,x,y,opt)=>{
    if (s.g === g && damage>0) {
      s.hits++; s.loss+=damage;
      s.low=Math.min(s.low,hpRatio(p));
      s.intervalLow=Math.min(s.intervalLow,hpRatio(p));
      s.cause=idOf(causes,opt?.cause || (opt?.acid?'acid':opt?.source==='落星'?'star':''));
      if (s.still>=30) s.idleHits++;
    }
  });
  function purchase(ok,g,growth) {
    if(!ok || s.g!==g)return;
    if(s.visit)s.visit.bought=true;
    if(growth)s.lastBuy=clock(g)*1000;
  }
  after(V.Shop,'buy',(ok,g,index)=>purchase(ok,g,g.shop.offers[index]?.choice.kind!=='supply'));
  after(V.EndlessForge,'buy',(ok,g)=>purchase(ok,g,true));
  const step = V.Game.step;
  V.Game.step = function(g,dt) {
    const active = s && s.g===g && g.state===V.Game.STATE.PLAYING;
    if (active) safe(()=>{
      if (g.cheated) return finish('practice');
      if (g.mode !== 'endless' && s.stage!==g.level) resetChapter();
      const axis=V.Input.getAxis();
      s.still = axis.x || axis.y ? 0 : s.still+dt;
      s.longest=Math.max(s.longest,s.still);
    });
    const result = step.call(this,g,dt);
    if (active && s) safe(()=>{
      flushBoss();
      if(!s)return;
      s.elapsed+=dt;
      if (s.elapsed+1e-7>=s.samples+1) {
        sample(g);
        if (s.samples%60===0) send('minute');
      }
      if (g.state===V.Game.STATE.LEVELCLEAR) send('clear');
    });
    return result;
  };
  after(V.Game,'endRun',(_,g,opt)=>finish(g.victory?'victory':opt?.failedClear?'failed':g.player.alive?'stop':'death'));

  window.addEventListener('pagehide',()=>safe(()=>finish('exit')));
})(window.VS);
