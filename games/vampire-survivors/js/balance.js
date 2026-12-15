/* Optional gameplay counters. No account, persistent identifier or input log. */
(function (V) {
  'use strict';
  const controls = document.querySelectorAll('[data-balance]');
  if (!controls.length) return;
  const key = 'vs.balance.enabled.v1';
  let s, enabled = true, saved = true;
  function loadSetting() {
    try { enabled = localStorage.getItem(key) !== 'off'; }
    catch { saved = false; enabled = false; }
    renderSetting();
  }
  function renderSetting() {
    if (!enabled) s = null;
    for (const box of controls) box.checked = enabled;
    for (const el of document.querySelectorAll('[data-balance-state]'))
      el.textContent = enabled ? '（开）' : '（关）';
    for (const el of document.querySelectorAll('[data-balance-note]'))
      el.textContent = (saved ? '选择保存在此浏览器。' : '无法保存，仅当前页面有效。') +
        '关闭立即生效，重新开启从下一局开始。';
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
  const clock = g => g.totalTime + g.time;
  function send(event, bossMs = 0, bossHp = 0) {
    const g = s.g, p = g.player;
    if (g.cheated) event = 'practice';
    const values = [++s.seq, clock(g)*1000, p.level, g.shop.coins, g.shop.purchases,
      s.lastBuy, s.samples, s.empty, s.spawn, s.visible, s.near, p.kills,
      s.hits, s.loss, s.full, s.longest*1000, s.idleSeconds, s.idleHits, bossMs, bossHp];
    const row = ['vs1',s.id,g.mode === 'endless' ? 'endless' : g.expedition?.challenge === 'surge' ? 'surge' : 'campaign',
      event, g.level+1, ...values.map(Math.round)];
    if (event === 'practice') s = null;
    fetch('https://dsh-oauth-relay.bobby-minecraft.workers.dev/api/vs-balance',{
      method:'POST', credentials:'omit', referrerPolicy:'no-referrer', keepalive:true,
      headers:{'Content-Type':'application/json'}, body:JSON.stringify(row)
    }).catch(()=>{});
  }
  function finish(reason) {
    if (s) send(reason);
    s = null;
  }
  function resetChapter() {
    Object.assign(s,{stage:s.g.level,elapsed:0,samples:0,empty:0,spawn:0,visible:0,near:0,
      hits:0,loss:0,full:0,still:0,longest:0,idleSeconds:0,idleHits:0,boss:null});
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
  const start = V.Game.start;
  V.Game.start = function(...args) {
    safe(()=>finish('exit'));
    return start.apply(this,args);
  };
  after(V.Game,'start',(_,g)=>{
    if (!enabled || g.cheated) return;
    const id = Array.from(crypto.getRandomValues(new Uint8Array(12)),n=>n.toString(16).padStart(2,'0')).join('');
    s = {g,id,seq:0,lastBuy:0};
    resetChapter();
  });
  for (const type of ['keydown','pointerdown','pointermove','touchstart','wheel']) {
    window.addEventListener(type,()=>{ if (s) s.still=0; },{passive:true,capture:true});
  }
  after(V.Encounters,'attach',(_,e,g)=>{
    if (s.g !== g) return;
    if (g.mode !== 'endless' && s.stage !== g.level) resetChapter();
    if (e.boss) { s.boss=e; s.born=clock(g); }
    else s.spawn++;
  });
  after(V.Player,'takeDamage',(damage,p,amount,g)=>{
    if (s.g === g && damage>0) {
      s.hits++; s.loss+=damage;
      if (s.still>=30) s.idleHits++;
    }
  });
  after(V.Game,'buyShop',(ok,g,index)=>{
    if (ok && s.g===g && g.shop.offers[index]?.choice.kind !== 'supply') s.lastBuy=clock(g)*1000;
  });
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
      if (s.boss?.dead) {
        send('boss',(clock(g)-s.born)*1000,s.boss.maxHp);
        s.boss=null;
      }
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
  after(V.Game,'toMenu',()=>finish('exit'));
  window.addEventListener('pagehide',()=>safe(()=>finish('exit')));
})(window.VS);
