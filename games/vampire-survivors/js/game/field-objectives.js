/* World objectives share the ordinary movement, enemies, damage and game clock. */
(function (VS) {
  'use strict';
  var C = VS.Config, U = VS.Utils;
  var GOLD = '#ffbc72', TEAL = '#7be6cf', ICE = '#a4c9ff';
  var kinds = ['furnace', 'convoy', 'prism', 'tide'];
  var names = {furnace:'熔闸', convoy:'灯车', prism:'星镜',tide:'合潮'};
  var furnaceStarts = [32, 112, 195];
  var chapterGoals = {furnace:3, convoy:4, prism:4};
  function clock(g) { return g.totalTime + g.time; }
  function rand(s) {
    s.rng = (Math.imul(s.rng,1664525) + 1013904223) >>> 0;
    return s.rng / 4294967296;
  }
  function mark(g, id, detail) {
    var log = g.fieldStats;
    log.recent.push({seq:++log.serial,at:Math.round(clock(g)*60)/60,chapter:g.level+1,
      kind:g.field.kind,action:id,step:g.field.completed,detail:detail||''});
    if (log.recent.length>24) log.recent.shift();
  }
  function marker(x,y,label,color,radius) {
    return {x:x,y:y,label:label,color:color,radius:radius||62};
  }
  function distance(a,b) { return Math.hypot(a.x-b.x,a.y-b.y); }
  function near(a,b,r) { return U.dist2(a.x,a.y,b.x,b.y) <= r*r; }
  function inWorld(g,origin,angle,span,label,color,radius) {
    var pad=g.world.pad+125, dx=Math.cos(angle)*span, dy=Math.sin(angle)*span;
    if (origin.x+dx<pad || origin.x+dx>g.world.w-pad) dx=-dx;
    if (origin.y+dy<pad || origin.y+dy>g.world.h-pad) dy=-dy;
    return marker(U.clamp(origin.x+dx,pad,g.world.w-pad),U.clamp(origin.y+dy,pad,g.world.h-pad),label,color,radius);
  }
  function choiceSites(g,s,origin,a,b,span) {
    var angle=rand(s)*Math.PI*2;
    // Separate the two choices even when the first direction reflects off an edge.
    var first=inWorld(g,origin,angle,span,a,GOLD);
    var second=inWorld(g,origin,angle+2.1,span+95,b,TEAL);
    if (distance(first,second)<180) second=inWorld(g,origin,angle+Math.PI/2,span+260,b,TEAL);
    return [first,second];
  }
  function phase(g,id,targets,seconds) {
    var s=g.field;
    s.phase=id; s.targets=targets||[]; s.hold=0; s.held=-1;
    s.until=seconds ? clock(g)+seconds : 0;
  }
  function make(g,kind,seed) {
    return {kind:kind,rng:seed>>>0,phase:'between',completed:0,integrity:2,targets:[],
      nextAt:clock(g)+(kind==='furnace'?32:3),until:0,hold:0,held:-1,failed:'',finished:false,clean:0,
      cart:null,goal:null,meters:0,legLength:0,escortSpeed:0,anchor:null,sector:0,charge:0,quota:0,
      wardBreaks:0,threatAt:0,angle:0,branch:0,cycle:0};
  }
  function reset(g) {
    g.fieldStats={serial:0,cleared:0,missed:0,recent:[]};
    g.field=null;
    enter(g);
  }
  function enter(g) {
    if (g.mode==='endless') return;
    var kind=g.levelDef && g.levelDef.field;
    g.field=kind ? make(g,kind,(g.expedition.seed^Math.imul(g.level+1,0x9e3779b1))) : null;
    if (g.field) {g.field.angle=rand(g.field)*Math.PI*2;mark(g,'chapter');}
  }
  function bloom(g,p,color) { VS.Effects.burst(g.fx,p.x,p.y,color,14,{speed:120,life:.55,size:3}); }
  function heal(g,fraction) { VS.Player.heal(g.player,Math.ceil(g.player.maxHp*fraction),g); }
  function stagedDamage(g) { return Math.min(100,Math.max(26,g.player.maxHp*.22)); }
  function strike(g,p,r,delay) {
    VS.Encounters.area(g,p.x,p.y,r,stagedDamage(g),delay,.38,'#ff987e','field');
  }
  function guards(g,p) {
    for(var i=0;i<2 && g.enemies.list.length<C.SPAWN.MAX_ENEMIES;i++) {
      var type=C.ENEMY_TYPES[i?'ashcaster':'obsidianknight'];
      var where=inWorld(g,p,i?1.1:3.8,195,'',GOLD);
      var enemy=VS.Enemies.spawn(g.enemies,type,g,{x:where.x,y:where.y,hpMult:1.4});
      if(enemy)enemy.arrivalGrace=1.25;
    }
  }
  function chooseStanding(g,s,dt,seconds) {
    var i=s.targets.findIndex(function(p){return near(g.player,p,p.radius);});
    if(i<0){s.held=-1;s.hold=0;return -1;}
    if(i!==s.held){s.held=i;s.hold=0;}
    s.hold+=dt;
    return s.hold+1e-8>=seconds ? i : -1;
  }
  function startTask(g) {
    var s=g.field, p=g.player;
    if(s.kind==='tide'){startTide(g,s,0);return;}
    if(s.kind==='furnace') {
      phase(g,'cell',[inWorld(g,p,rand(s)*Math.PI*2,370,'取冷却芯',ICE)],52);
    } else if(s.kind==='convoy') {
      if(!s.cart) s.cart=marker(p.x,p.y,'灯车',TEAL,144);
      phase(g,'switch',choiceSites(g,s,s.cart,'破围近道','避战绕行',275),52);
    } else {
      phase(g,'align',choiceSites(g,s,p,'赤镜 · 速封','青镜 · 回护',430),55);
    }
    mark(g,'task');
  }
  function missed(g) {
    var s=g.field, old=s.phase;
    s.integrity--;s.clean=0;g.fieldStats.missed++;mark(g,'miss',old);
    if(!s.integrity) {
      s.failed={exit:'撤离信标熄灭',travel:'灯车失去护送',switch:'灯车道岔失守',
        impact:'落星击中了守镜人，首领护层未破',focus:'裂隙吞没了星镜',
        tide:'合潮冲破防线',bridge:'灯车未能通过断桥'}[old] || (names[s.kind]+'防线失守');
      phase(g,'lost');return;
    }
    if(old==='exit'||old==='travel') {
      s.until=clock(g)+(old==='travel'?Math.max(45,(s.legLength-s.meters)/s.escortSpeed+35):45);
      if(old==='travel')s.leash=42;
      return;
    }
    if(old==='tide'){startTide(g,s,s.pulse);return;}
    if(old==='bridge'){s.until=clock(g)+55;return;}
    if(old==='impact'){offerMirrors(g,s);mark(g,'shield_retry');return;}
    phase(g,'between');s.nextAt=clock(g)+5;
  }
  function finishTask(g) {
    var s=g.field;
    s.completed++;g.fieldStats.cleared++;mark(g,'complete',s.branch?'shelter':'breach');
    if(g.mode==='endless') {
      if(++s.clean>=kinds.length){
        s.clean=0;
        if(s.integrity<2){s.integrity=2;mark(g,'repair');}
      }
      s.cycle++;
      s.kind=kinds[s.cycle%kinds.length];s.completed=0;s.cart=null;
      phase(g,'between');s.nextAt=clock(g)+34+Math.floor(rand(s)*16);
      return;
    }
    if(s.completed>=chapterGoals[s.kind]){
      var call=g.levelDef.bosses.find(function(boss){return boss.signal;});
      if(call && g.time<call.at){
        s.arrival=call.at;
        phase(g,'summon',[inWorld(g,g.player,rand(s)*Math.PI*2,280,'鸣炉迎战',GOLD)],0);
        mark(g,'signal_available');
      }else phase(g,'boss');
      return;
    }
    if(s.kind==='prism' && (s.completed===1 || s.completed===3)){
      startTide(g,s,0);return;
    }
    phase(g,'between');
    s.nextAt=s.kind==='furnace' ? g.totalTime+furnaceStarts[s.completed] : clock(g)+(s.kind==='prism'?7:2);
  }
  function travel(g,s,dt) {
    if(near(g.player,s.cart,s.cart.radius)) {
      s.leash=Math.min(42,s.leash+dt*.65);
      var d=distance(s.cart,s.goal), travel=Math.min(d,s.escortSpeed*dt);
      if(d>0){s.cart.x+=(s.goal.x-s.cart.x)*travel/d;s.cart.y+=(s.goal.y-s.cart.y)*travel/d;}
      s.meters+=travel;
      if(g.mode==='campaign' && !s.bridgeUsed && s.completed%2===1 && s.meters>=s.legLength*.5) {
        openBridge(g,s);return;
      }
      if(d<=travel+.01){
        if(s.branch) heal(g,.13);
        bloom(g,s.cart,TEAL);finishTask(g);return;
      }
    } else {
      s.leash-=dt;
      if(s.leash<=0){missed(g);return;}
    }
    if(clock(g)>=s.threatAt) {
      strike(g,g.player,s.branch?57:83,1.65);
      if(!s.branch) guards(g,s.cart);
      s.threatAt=clock(g)+(s.branch?23:18);
    }
  }
  function openBridge(g,s) {
    s.bridgeUsed=true;s.rotation=0;s.lastAngle=null;
    var sites=choiceSites(g,s,s.cart,'近身夺桥钥','绕绞盘转动',305);
    sites[0].radius=150;sites[1].radius=112;
    s.warden=null;
    if(g.enemies.list.length<C.SPAWN.MAX_ENEMIES){
      s.warden=VS.Enemies.spawn(g.enemies,C.ENEMY_TYPES.obsidianknight,g,
        {x:sites[0].x,y:sites[0].y,hpFloor:27000});
      if(s.warden){s.warden.bountyTarget=true;s.warden.name='桥钥守卫';}
    }
    if(!s.warden)sites.shift();
    s.winch=sites[sites.length-1];
    phase(g,'bridge',sites,74);mark(g,'bridge_blocked');
  }
  function liftBridge(g,s,how) {
    if(s.warden)s.warden.bountyTarget=false;
    s.warden=null;s.leash=42;s.threatAt=clock(g)+8;
    phase(g,'travel',[s.cart],(s.legLength-s.meters)/s.escortSpeed+82);
    mark(g,'bridge_open',how);
  }
  function bridge(g,s) {
    if(s.warden && s.warden.dead){liftBridge(g,s,'key');return;}
    if(s.warden){s.targets[0].x=s.warden.x;s.targets[0].y=s.warden.y;}
    var dx=g.player.x-s.winch.x,dy=g.player.y-s.winch.y,dist=Math.hypot(dx,dy);
    if(dist<40 || dist>112){s.lastAngle=null;return;}
    var a=Math.atan2(dy,dx);
    if(s.lastAngle!==null) s.rotation+=Math.atan2(Math.sin(a-s.lastAngle),Math.cos(a-s.lastAngle));
    s.lastAngle=a;
    if(Math.abs(s.rotation)>=Math.PI*3)liftBridge(g,s,'winch');
  }
  function startTide(g,s,pulse) {
    var sites=choiceSites(g,s,g.player,'赤阵 · 迎击','青灯 · 随行',360);
    sites[0].radius=108;sites[1].radius=115;
    s.blueOrigin={x:sites[1].x,y:sites[1].y};s.pulse=pulse;s.charge=0;s.redKills=0;
    s.pulseStart=clock(g);s.pulseAt=s.pulseStart+17+Math.floor(rand(s)*4);
    s.threatAt=s.pulseStart+5;s.angle=rand(s)*Math.PI*2;
    phase(g,'tide',sites,0);mark(g,'tide_warning',String(pulse+1));
  }
  function tide(g,s,dt) {
    var t=clock(g),red=s.targets[0],blue=s.targets[1],angle=s.angle+(t-s.pulseStart)*.28;
    blue.x=U.clamp(s.blueOrigin.x+Math.cos(angle)*156,75,g.world.w-75);
    blue.y=U.clamp(s.blueOrigin.y+Math.sin(angle)*156,75,g.world.h-75);
    if(near(g.player,blue,blue.radius))s.charge=Math.min(6,s.charge+dt);
    if(t>=s.threatAt){
      strike(g,red,65,1.6);
      s.threatAt=t+4.2;
    }
    if(t<s.pulseAt)return;
    var defended=near(g.player,red,red.radius)&&s.redKills>=10;
    var escorted=near(g.player,blue,blue.radius)&&s.charge>=5.99;
    if(!defended&&!escorted){missed(g);return;}
    if(escorted)heal(g,.06);
    mark(g,'tide_held',defended?'red':'blue');
    if(s.pulse<2){startTide(g,s,s.pulse+1);return;}
    if(g.mode==='endless'){finishTask(g);return;}
    phase(g,'between');s.nextAt=t+5;
  }
  function chooseTrack(g,s,i) {
    s.branch=i;
    var center={x:g.world.w/2,y:g.world.h/2};
    s.angle+=i?2.12:1.70;
    var radius=g.mode==='endless'?590:(i?1080:960);
    // The world is larger than the station ring. No reflection or coincident stations.
    s.goal=marker(center.x+Math.cos(s.angle)*radius,center.y+Math.sin(s.angle)*radius,'下一站',ICE);
    if(g.mode==='endless') s.goal=inWorld(g,s.cart,s.angle,650,'下一站',ICE);
    s.meters=0;s.bridgeUsed=false;s.legLength=distance(s.cart,s.goal);
    s.escortSpeed=g.mode==='endless'?23:(i?17:20);
    s.leash=42;s.threatAt=clock(g)+9;
    if(!i)guards(g,s.cart);
    phase(g,'travel',[s.cart],s.legLength/s.escortSpeed+88);
    mark(g,'track',i?'shelter':'breach');
  }
  function focus(g,s) {
    var p=inWorld(g,s.anchor,s.angle+(s.branch?-1:1)*s.sector*2.1,205,'光圈内击杀',s.branch?TEAL:GOLD,114);
    phase(g,'focus',[p],65);s.charge=0;s.threatAt=clock(g)+6;
  }
  function killed(g,e) {
    var s=g.field;
    if(s && s.phase==='tide' && !e.boss && near(g.player,s.targets[0],s.targets[0].radius))
      s.redKills=Math.min(10,s.redKills+1);
    if(!s || s.phase!=='focus' || e.boss || !g.player.alive || !near(g.player,s.targets[0],s.targets[0].radius))return;
    s.charge++;
    if(s.charge<s.quota)return;
    bloom(g,s.targets[0],s.targets[0].color);s.sector++;
    if(s.sector===3){finishTask(g);return;}
    focus(g,s);mark(g,'lens_shift');
  }
  function bossReady(g,entry) {
    if(!entry.fieldGoal)return true;
    return !!g.field && g.field.completed>=entry.fieldGoal;
  }
  function offerMirrors(g,s) {
    s.projectAt=clock(g)+C.STAR_MIRROR.projectAfter;
    phase(g,'bait',choiceSites(g,s,g.player,'赤镜 · 反照','青镜 · 回护',C.STAR_MIRROR.distance),0);
  }
  function lockMeteor(g,s,i) {
    var p=g.player, rule=C.STAR_MIRROR;
    s.branch=i;
    s.impactCenter={x:p.x,y:p.y};
    s.mirror=i<0?s.impactCenter:s.targets[i];
    s.impactAt=clock(g)+rule.windup;
    var inward=Math.atan2(g.world.h/2-p.y,g.world.w/2-p.x);
    var angle=p.moving?Math.atan2(p.facing.y,p.facing.x):inward;
    var exit=inWorld(g,p,angle,155,'离开红圈',TEAL,40);
    if(distance(p,exit)<rule.radius+p.radius+exit.radius)
      exit=inWorld(g,p,inward,155,'离开红圈',TEAL,40);
    phase(g,'impact',[exit],0);
    mark(g,'meteor_lock',i<0?'projected':i===0?'red':'blue');
  }
  function limitDamage(g,e,damage) {
    var s=g.field;
    if(s && (s.failed || s.finished))return 0;
    if(s && s.phase==='bridge' && e===s.warden && !near(g.player,e,165))return 0;
    if(!s || !e.bossEntry || !e.bossEntry.mirrors || e.dead)return damage;
    if(s.phase==='bait'||s.phase==='impact')return 0;
    var ratio=[.68,.34][s.wardBreaks];
    if(!ratio || e.hp-damage>e.maxHp*ratio)return damage;
    offerMirrors(g,s);
    mark(g,'shield',String(s.wardBreaks+1));
    return Math.max(0,e.hp-e.maxHp*ratio);
  }
  function update(g,dt) {
    if(!g.player.alive)return;
    if(!g.field && g.mode==='endless' && g.time>=1200) {
      g.field=make(g,'furnace',g.expedition.seed^0x548bac3f);
      g.field.nextAt=clock(g)+2;mark(g,'endless_start');
    }
    var s=g.field;
    if(!s || s.failed || s.finished)return;
    var t=clock(g),i;
    if(s.until && t>=s.until){missed(g);return;}
    switch(s.phase) {
      case 'between':
        if(t>=s.nextAt)startTask(g);
        break;
      case 'cell':
        if(chooseStanding(g,s,dt,1.2)>=0){
          bloom(g,s.targets[0],ICE);
          phase(g,'vent',choiceSites(g,s,g.player,'急排 · 引敌','缓排 · 回护',410),48);
          mark(g,'carry');
        }
        break;
      case 'vent':
        i=chooseStanding(g,s,dt,s.held===1?3.2:1.35);
        if(i>=0){s.branch=i;if(i)heal(g,.12);else guards(g,g.player);finishTask(g);}
        break;
      case 'switch':
        i=chooseStanding(g,s,dt,1);
        if(i>=0)chooseTrack(g,s,i);
        break;
      case 'summon':
        if(g.time>=s.arrival){phase(g,'boss');mark(g,'colossus_ready','clock');}
        else if(chooseStanding(g,s,dt,1.4)>=0){
          s.signaled=true;phase(g,'boss');mark(g,'colossus_ready','signal');
        }
        break;
      case 'travel':
        travel(g,s,dt);break;
      case 'bridge':
        bridge(g,s);break;
      case 'tide':
        tide(g,s,dt);break;
      case 'align':
        i=chooseStanding(g,s,dt,1.4);
        if(i>=0){
          s.anchor=s.targets[i];s.branch=i;s.sector=0;s.angle=rand(s)*Math.PI*2;
          s.quota=g.mode==='endless'?(i?18:14):(i?48:36);
          if(i)heal(g,.12);else guards(g,s.anchor);
          focus(g,s);mark(g,'attune',i?'shelter':'breach');
        }
        break;
      case 'focus':
        if(t>=s.threatAt){
          var at=s.targets[0];
          if(!s.branch)VS.Encounters.beam(g,at.x-240,at.y,0,480,28,stagedDamage(g),1.55,1,0,'#ff997c','field');
          else strike(g,g.player,48,1.9);
          s.threatAt=t+(s.branch?14:9);
        }
        break;
      case 'bait':
        i=s.targets.findIndex(function(p){return near(g.player,p,p.radius);});
        if(i>=0 || t+1e-8>=s.projectAt)lockMeteor(g,s,i);
        break;
      case 'impact':
        if(t+1e-8>=s.impactAt){
          var center=s.impactCenter;
          bloom(g,center,GOLD);
          if(near(g.player,center,C.STAR_MIRROR.radius+g.player.radius)){
            VS.Player.takeDamage(g.player,stagedDamage(g),g,center.x,center.y,{source:'落星'});
            missed(g);return;
          }
          s.wardBreaks++;
          if(s.branch===1)heal(g,C.STAR_MIRROR.blueHeal);
          if(s.branch===0)VS.Encounters.staggerBoss(g,C.STAR_MIRROR.redStun,'queen');
          bloom(g,s.mirror,ICE);phase(g,'boss');mark(g,'shield_broken');
        }
        break;
      case 'boss':
        if(g.enemies.requiredKilled>=VS.Levels.requiredBosses(g.level).length){
          phase(g,'exit',[inWorld(g,g.player,rand(s)*Math.PI*2,465,'撤离信标',TEAL,75)],55);
          mark(g,'exit_open');
        }
        break;
      case 'exit':
        if(chooseStanding(g,s,dt,1)>=0){s.finished=true;mark(g,'evacuate');}
        break;
    }
  }
  function status(g) {
    var s=g.field;
    if(!s)return null;
    var n=s.completed+1, max=g.mode==='endless'?1:chapterGoals[s.kind], frac=null;
    var text='', title=names[s.kind], t=clock(g);
    switch(s.phase) {
      case 'between':
        text='下一处目标 '+Math.max(0,Math.ceil(s.nextAt-t))+' 秒';break;
      case 'cell': text='在蓝色信标停留 1.2 秒，取冷却芯';break;
      case 'vent': text='运到一处排口：急排会引敌，缓排能回血';break;
      case 'switch': text='踩亮一处道岔：近道有伏击，绕行到站回血';break;
      case 'summon': title='鸣炉台';text='停留 1.4 秒立刻召来巨像，或利用倒计时补给';break;
      case 'travel':
        title='护送灯车';text=near(g.player,s.cart,s.cart.radius)?'护送圈内前行，留意地面预警':'灯车已停，回到护送圈 · 余 '+Math.max(0,Math.ceil(s.leash))+' 秒';
        frac=s.meters/Math.max(1,s.legLength);break;
      case 'bridge':
        title='断桥';text=s.warden?'贴近守卫夺钥，或在绞盘环内绕一圈半':'在绞盘环内绕一圈半升桥';
        frac=Math.min(1,Math.abs(s.rotation)/(Math.PI*3));break;
      case 'tide':
        title='合潮 '+(s.pulse+1)+'/3';
        text='冲击时留在赤阵击杀 '+s.redKills+'/10，或跟随青灯 '+Math.min(6,Math.floor(s.charge))+'/6秒';break;
      case 'align': text='选择镜台：赤镜需较少击杀，青镜回血且攻势较弱';break;
      case 'focus':
        text='进入亮圈击杀 '+s.charge+'/'+s.quota+' · 光位 '+(s.sector+1)+'/3';
        frac=s.charge/s.quota;break;
      case 'boss': title='迎击守关者';text='击破首领后前往撤离信标';break;
      case 'bait': title='引星破盾 '+(s.wardBreaks+1)+'/2';text='赤镜震晕，青镜回血。未选镜时，落星会锁定脚下';break;
      case 'impact': title='落星已锁定';text='走出红圈即可破盾，任意方向都能躲';break;
      case 'exit': title='撤离';text='到达青色信标即可结束本章';break;
      case 'lost': text=s.failed;break;
    }
    if(!['boss','bait','impact','exit','lost','tide','bridge','summon'].includes(s.phase)){
      title+=(g.mode==='endless'?' · 第 '+(s.cycle+1)+' 次':' '+Math.min(n,max)+'/'+max);
    }
    var holds={cell:1.2,vent:s.held===1?3.2:1.35,switch:1,summon:1.4,align:1.4,exit:1};
    if(holds[s.phase] && s.held>=0)frac=Math.min(1,s.hold/holds[s.phase]);
    return {title:title,text:text,targets:s.targets,progress:frac,integrity:s.integrity,
      left:s.phase==='summon'?Math.max(0,Math.ceil(s.arrival-g.time)):
        s.phase==='bait'?Math.max(0,Math.ceil(s.projectAt-t)):
        s.phase==='impact'?Math.max(0,Math.ceil(s.impactAt-t)):
        s.phase==='tide'?Math.max(0,Math.ceil(s.pulseAt-t)):s.until?Math.max(0,Math.ceil(s.until-t)):null};
  }
  VS.register('FieldObjectives',{reset:reset,enter:enter,update:update,killed:killed,
    bossReady:bossReady,limitDamage:limitDamage,status:status});
})(window.VS=window.VS||{});
