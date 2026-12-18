/* 远征委托与章节规则使用独立随机序列。 */
(function (VS) {
  'use strict';

  var TASKS = {
    relay: {name:'守灯', fee:0, reward:30, limit:40, hint:'守圈累计 3 秒，恢复 18% 生命'},
    courier: {name:'递送', fee:12, reward:66, limit:38, hint:'依次抵达两座路标'},
    hunt: {name:'截击', fee:18, reward:82, limit:40, hint:'击败猎物，削弱下一名首领'}
  };
  var SUPPLIES = [
    {id:'focus', name:'破甲油', price:48, duration:28, note:'28 秒内对精英、先锋与首领伤害提高 45%。'},
    {id:'ward', name:'折光护符', price:44, duration:55, note:'55 秒内抵消接下来两次有效受击的 60%。'},
    {id:'survey', name:'拾荒铃', price:42, duration:45, note:'45 秒内远距离吸引经验球，加快回收掉落。'}
  ];
  function now(g) {return g.totalTime + g.time;}
  function randomSeed() {
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) return crypto.getRandomValues(new Uint32Array(1))[0];
    return Math.floor(Math.random()*4294967296)>>>0;
  }
  function seedOf(value) {
    if (value === undefined || value === null || value === '' || !/^\d{1,10}$/.test(String(value))) return randomSeed();
    var n=Number(value);
    return n<=4294967295?n:randomSeed();
  }
  function rand(state, key) {
    state[key]=(Math.imul(state[key],1664525)+1013904223)>>>0;
    return state[key]/4294967296;
  }
  var RULES = {
    camp:{name:'探路',hint:'普通裂隙与委托'},
    flanks:{name:'交锋',hint:'成队敌群双向入场，预警延长'},
    bounty:{name:'悬红',hint:'风险委托多付 25%，限时缩短 6 秒'},
    watch:{name:'巡守',hint:'补给打八五折，先锋出场更频繁'}
  };
  function mixSeed(n) {
    n=Math.imul(n^(n>>>16),0x85ebca6b);
    n=Math.imul(n^(n>>>13),0xc2b2ae35);
    return (n^(n>>>16))>>>0;
  }
  function chapterRules(n) {
    var picks=['flanks','bounty','watch'], stream={rules:mixSeed(n^0x8da6b343)};
    for(var i=picks.length-1;i>0;i--){
      var j=Math.floor(rand(stream,'rules')*(i+1)),v=picks[i];picks[i]=picks[j];picks[j]=v;
    }
    return ['camp'].concat(picks);
  }
  function rule(g) {return g.expedition && g.level>0 ? g.expedition.rules[1+(g.level-1)%3] : 'camp';}
  function known(data) {return data && Array.isArray(data.fieldJournal)?data.fieldJournal.filter(function(k){return Object.hasOwn(TASKS,k);}):[];}
  function unlocked(data) {return new Set(known(data)).size>=2;}
  function create(g, seed, difficulty) {
    var n=seedOf(seed);
    return {seed:n, routeRng:mixSeed(n^0x9e3779b9), waveRng:mixSeed(n^0x41c64e6d), rules:chapterRules(n),
      challenge:difficulty==='surge'&&unlocked(g.data)?'surge':'standard', nextAt:34,
      offer:null, mission:null, lastKind:'', streak:0, result:'', resultUntil:0, active:null,
      marks:[], done:0, failed:0, skipped:0, offers:0, history:[], bossCuts:0, lastHit:'',
      nextVanguard:100, guards:[], actions:0, nextFlare:0, flareCheck:0, flares:0, flareEffect:null};
  }
  function point(g, angle, distance) {
    var p=g.player, w=g.world, pad=w.pad+46;
    var x=p.x+Math.cos(angle)*distance,y=p.y+Math.sin(angle)*distance;
    if(x<pad||x>w.w-pad)x=p.x-Math.cos(angle)*distance;
    if(y<pad||y>w.h-pad)y=p.y-Math.sin(angle)*distance;
    return {x:VS.Utils.clamp(x,pad,w.w-pad),y:VS.Utils.clamp(y,pad,w.h-pad)};
  }
  function record(s, text) {
    s.history.push(text);
    if(s.history.length>8)s.history.shift();
  }
  function settle(g, success, reason) {
    var s=g.expedition,m=s.mission;
    if(!m)return;
    s.mission=null;
    if(success){
      s.done++;
      if(!s.marks.includes(m.id))s.marks.push(m.id);
      var cash=VS.Shop.earn(g,m.reward);
      if(m.id==='relay')VS.Player.heal(g.player,Math.ceil(g.player.maxHp*.18));
      if(m.id==='hunt')s.bossCuts=Math.min(2,s.bossCuts+1);
      s.result=TASKS[m.id].name+'完成 · +'+cash+' 金';
    }else{
      s.failed++;s.result=TASKS[m.id].name+'结束 · '+reason;
    }
    record(s,s.result);s.resultUntil=now(g)+6;
  }
  function enter(g, keepEnemies) {
    var s=g.expedition;if(!s)return;
    settle(g,false,'已离开本章');
    s.offer=null;s.nextAt=now(g)+25;s.bossCuts=0;
    if (!keepEnemies) s.guards=[];
    s.nextVanguard=now(g)+(g.level?18:100);
  }
  function makeOffer(g) {
    var s=g.expedition,t=now(g);
    var opposite=s.lastKind==='courier'?'hunt':'courier';
    var risk=s.streak>=2 ? opposite : (rand(s,'routeRng')<.5?'courier':'hunt');
    s.streak=s.lastKind===risk ? s.streak+1 : 1;
    s.lastKind=risk;s.offers++;
    var dir=rand(s,'routeRng')*Math.PI*2;
    var high={id:risk,angle:dir,distance:280+rand(s,'routeRng')*80};
    var low={id:'relay',angle:dir+Math.PI*.72,distance:195+rand(s,'routeRng')*45};
    s.offer={choices:rand(s,'routeRng')<.5?[low,high]:[high,low],until:t+22};
    s.nextAt=t+72+Math.floor(rand(s,'routeRng')*24);
  }
  function payout(g, task) {
    return Math.round((task.reward + 4 * g.level) * (g.expedition.challenge === 'surge' ? 1.2 : 1) * (task.fee && rule(g)==='bounty' ? 1.25 : 1));
  }
  function chooseRoute(g,id) {
    var s=g.expedition,o=s&&s.offer;
    if(g.state!=='playing'||!o||now(g)>=o.until)return false;
    var option=o.choices.find(function(v){return v.id===id;});
    if(!option)return false;
    var def=TASKS[id];
    if(g.shop.coins<def.fee||(id==='hunt'&&g.enemies.list.length>=VS.Config.SPAWN.MAX_ENEMIES))return false;
    var pos=point(g,option.angle,option.distance);
    var m={id:id,x:pos.x,y:pos.y,angle:option.angle,stage:0,progress:0,until:now(g)+def.limit-(def.fee&&rule(g)==='bounty'?6:0),
      reward:payout(g,def),fee:def.fee,enemy:null};
    if(id==='hunt'){
      var type=VS.Config.ENEMY_TYPES[g.level>=2?'wraith':'brute'];
      m.enemy=VS.Enemies.spawn(g.enemies,type,g,{x:m.x,y:m.y,hpMult:1.9});
      if(!m.enemy)return false;
      m.enemy.bountyTarget=true;m.enemy.name='悬赏 · '+type.name;
    }
    g.shop.coins-=def.fee;g.shop.spent+=def.fee;
    s.offer=null;s.mission=m;return true;
  }
  function advanceMission(g,dt) {
    var s=g.expedition,m=s.mission;if(!m)return;
    if(now(g)>=m.until){settle(g,false,'超时');return;}
    var p=g.player,inside=(p.x-m.x)**2+(p.y-m.y)**2<=85*85;
    if(m.id==='hunt'){
      m.x=m.enemy.x;m.y=m.enemy.y;m.progress=1-Math.max(0,m.enemy.hp)/m.enemy.maxHp;
      if(m.enemy.dead)settle(g,true);
    }else if(m.id==='relay'){
      if(inside)m.progress+=dt/3;
      if(m.progress>=1)settle(g,true);
    }else if(inside){
      if(m.stage){settle(g,true);return;}
      var pos=point(g,m.angle+Math.PI*.55,330);
      m.x=pos.x;m.y=pos.y;m.stage=1;m.progress=.5;
    }
  }
  /* 提灯只打周围普通怪。被围时自动释放，手动释放可提前打开缺口。 */
  function flare(g, automatic) {
    var s=g.expedition,p=g.player,t=now(g);
    if(!s || !p.alive || g.state!=='playing' || t<s.nextFlare)return false;
    var targets=g.enemies.list.filter(function(e){
      return !e.dead&&!e.boss&&VS.Utils.dist2(p.x,p.y,e.x,e.y)<=210*210;
    });
    if(targets.length<(automatic?7:1))return false;
    targets.sort(function(a,b){return VS.Utils.dist2(p.x,p.y,a.x,a.y)-VS.Utils.dist2(p.x,p.y,b.x,b.y);});
    var power=[38,85,180,360][Math.min(3,g.level)];
    targets.slice(0,8).forEach(function(e){VS.Enemies.hurt(g,e,power,false,(e.x-p.x)*3,(e.y-p.y)*3,'lantern');});
    s.flares++;s.nextFlare=t+11;s.flareEffect={x:p.x,y:p.y,at:t};
    VS.Effects.text(g.fx,p.x,p.y-34,'引灯','#ffe2a5');
    return true;
  }
  function tick(g,dt) {
    var s=g.expedition;if(!s||!g.player.alive)return;
    var t=now(g);
    if(t>=s.nextFlare&&t>=s.flareCheck){s.flareCheck=t+.35;flare(g,true);}
    if(s.active&&t>=s.active.until)s.active=null;
    if(s.offer&&t>=s.offer.until){s.offer=null;s.skipped++;}
    advanceMission(g,dt);
    if(t>=s.nextAt&&!s.offer&&!s.mission&&!g.enemies.boss&&
      (g.mode==='endless'||g.levelDef.duration-g.time>=65))makeOffer(g);
  }
  function tactics(g) {
    if(!g.expedition)return [];
    var s=g.expedition,t=now(g);
    return SUPPLIES.map(function(c){
      var price=Math.round((c.price+6*g.level)*(rule(g)==='watch'?.85:1));
      return {id:c.id,name:c.name,note:c.note,price:price,available:g.state==='shop'&&g.shop.coins>=price&&!(s.active&&s.active.id===c.id&&s.active.until>t)};
    });
  }
  function buyTactic(g,id) {
    var item=tactics(g).find(function(x){return x.id===id;});
    if(!item||!item.available)return false;
    var c=SUPPLIES.find(function(x){return x.id===id;});
    g.shop.coins-=item.price;g.shop.spent+=item.price;
    g.expedition.active={id:id,name:c.name,until:now(g)+c.duration,charges:id==='ward'?2:0};
    return true;
  }
  function has(g,id) {
    var a=g&&g.expedition&&g.expedition.active;
    return !!a&&a.id===id&&now(g)<a.until;
  }
  function status(g) {
    var s=g.expedition;if(!s)return null;
    var m=s.mission,o=s.offer,t=now(g),tactic=s.active?' · '+s.active.name+' '+Math.max(0,Math.ceil(s.active.until-t))+'秒':'';
    var chapterRule=RULES[rule(g)];
    var stage=g.levelDef.subtitle+' · '+chapterRule.name;
    var r={caption:stage,detail:(g.level?chapterRule.hint:'完成 '+s.done+' 单')+tactic,clock:'',progress:null,target:null,choices:[]};
    if(m){
      r.caption=TASKS[m.id].name+' · '+(m.id==='hunt'?'击败标记猎物':m.id==='relay'?'守住灯圈':m.stage?'前往终点':'经过第一路标');
      var dx=m.x-g.player.x,dy=m.y-g.player.y;
      var compass=['东','东南','南','西南','西','西北','北','东北'];
      r.detail=compass[(Math.round(Math.atan2(dy,dx)*4/Math.PI)+8)%8]+' '+Math.round(Math.hypot(dx,dy))+' 步 · 报酬 '+m.reward+' 金'+tactic;
      r.clock=Math.max(0,Math.ceil(m.until-t))+'秒';r.progress=Math.min(1,m.progress);r.target={x:m.x,y:m.y};
    }else if(o){
      r.caption='选择行动';r.clock=Math.max(0,Math.ceil(o.until-t))+'秒';
      r.detail='可继续行军，或选择一条路线。';
      r.choices=o.choices.map(function(c){var d=TASKS[c.id];return {id:c.id,label:d.name,hint:d.hint+' · '+(d.fee?'押 '+d.fee+' 金，':'')+'领 '+payout(g,d)+' 金',available:g.shop.coins>=d.fee};});
    }else if(t<s.resultUntil){r.caption=s.result;}
    return r;
  }
  function finish(g) {
    var s=g.expedition;if(!s)return;
    settle(g,false,'远征结束');s.offer=null;
    if(!g.cheated&&g.data)g.data.fieldJournal=Array.from(new Set(known(g.data).concat(s.marks)));
  }
  function journal(data) {
    var k = known(data);
    var text = '行动手册 '+k.length+'/3'+(k.length?' · '+k.map(function(id){return TASKS[id].name;}).join('、'):'');
    text += unlocked(data)?' · 已解锁疾潮':' · 完成两种行动解锁疾潮';
    if (data && (data.legacyBestTime || data.legacyEndlessTime)) text += '\n旧版最佳 · 战役 '+VS.Utils.formatTime(data.legacyBestTime)+' / 无尽 '+VS.Utils.formatTime(data.legacyEndlessTime);
    return text;
  }
  function report(g) {
    var s=g.expedition, field=g.fieldStats;
    if(!s)return '';
    return '路线种子 '+s.seed+' · 委托完成 '+s.done+' / 已接 '+(s.done+s.failed)+
      (field && field.serial?' · 战地目标完成 '+field.cleared+' 处，失守 '+field.missed+' 次':'')+
      ' · 先锋出招 '+s.actions+' 次'+(s.lastHit?' · 最后受击：'+s.lastHit:'');
  }
  VS.register('Expedition',{create:create,enter:enter,tick:tick,chooseRoute:chooseRoute,status:status,tactics:tactics,buyTactic:buyTactic,has:has,
    rule:rule,flare:flare,finish:finish,journal:journal,challengeUnlocked:unlocked,report:report,waveRandom:function(g){return rand(g.expedition,'waveRng');}});
})(window.VS = window.VS || {});
