/* Shared by the campaign and the authoritative duel worker. Distances are world pixels. */
(function(root) {
  'use strict';
  const heroes = {
    duchuan: {name:'渡川', title:'青穗长枪', hp:280, run:385, air:355, j:4.1, i:4.6, attacks:3,
      scale:.65, first:'dc1', airChain:['dca','dcb'], heavy:'dcLift', rush:'dcRush', finisher:'dcFlood'},
    tingyu: {name:'听雨', title:'绯纸回伞', hp:230, run:445, air:405, j:4.5, i:4.2, attacks:4,
      scale:.61, first:'ty1', airChain:['tya','tyb'], heavy:'tyGuard', rush:'tyCast', finisher:'tyRain'}
  };
  const basic = (dur,cancel,at,dmg,reach,next,cut,extra={}) => ({
    kind:'light', dur,cancel,dmg,reach:[-22,reach],height:95,next,cut,push:150,stun:.23,
    hit:[at,at+.075], beats:[[at,dmg]], ...extra
  });
  const skill = (dur,cancel,beats,reach,height,extra) => ({
    kind:'skill',dur,cancel,beats,reach,height,dmg:beats[0][1],hit:[beats[0][0],beats.at(-1)[0]+.08],
    push:165,stun:.36,hitStop:.065,cut:0,...extra
  });
  const moves = {
    dc1: basic(.37,.23,.11,29,183,'dc2',-.15),
    dc2: basic(.41,.27,.14,34,198,'dc3',.4,{reach:[-56,198]}),
    dc3: basic(.55,.4,.21,51,222,'dc1',-.1,{finisher:true,push:320}),
    dca: basic(.32,.2,.08,26,174,null,.8,{air:true,height:128}),
    dcb: basic(.43,.28,.14,36,185,null,-.8,{air:true,height:138}),
    dcLift: skill(.69,.53,[[.18,76],[.36,102]],[-82,206],[-65,181],
      {cut:-1.25,launch:520,interrupt:true,color:'cyan'}),
    dcRush: skill(.76,.62,[[.17,70],[.44,126]],[-55,158],[-73,95],
      {advance:234,travelWindow:[.08,.44],push:300,color:'cyan',invuln:[.12,.26]}),
    dcFlood: skill(1.86,1.86,[[.35,90],[.58,90],[.81,90],[1.04,90],[1.38,390]],[-115,415],[-125,190],
      {ultimate:true,push:360,color:'cyan',stun:.52}),
    ty1: basic(.28,.16,.065,20,103,'ty2',-.65),
    ty2: basic(.31,.19,.095,23,119,'ty3',.72),
    ty3: basic(.36,.235,.11,28,134,'ty4',-1.2),
    ty4: basic(.51,.34,.16,43,151,'ty1',.16,{reach:[-104,151],finisher:true,push:245}),
    tya: basic(.27,.16,.06,19,116,null,.9,{air:true,height:118}),
    tyb: basic(.38,.23,.1,32,136,null,-.35,{air:true,height:132,reach:[-87,136]}),
    tyGuard: skill(.71,.55,[[.34,125]],[-122,164],[-85,142],{color:'red',cut:.4,interrupt:true}),
    tyCast: skill(.94,.84,[[.24,94],[.67,112]],[-38,338],[-80,95],{color:'red',cut:-.2,push:110}),
    tyRain: skill(1.93,1.93,[[.32,82],[.51,82],[.7,82],[.89,82],[1.08,82],[1.46,292]],[-258,258],[-140,240],
      {ultimate:true,push:280,color:'red',stun:.46})
  };
  function lock(obj) {
    if (obj && typeof obj==='object') {
      for (const child of Object.values(obj)) lock(child);
      Object.freeze(obj);
    }
    return obj;
  }
  lock(heroes); lock(moves);
  const hero = key => Object.hasOwn(heroes,key) ? heroes[key] : null;
  const guarding = p => p.action==='tyGuard' && p.actionTime>=.045 && p.actionTime<.32 && !p.turned;
  function deflect(game) {
    const p=game.player;
    if (!guarding(p) || !game.active || p.hp<=0) return false;
    p.turned=true;
    p.invulnerable=Math.max(p.invulnerable,.33);
    game.fx('perfect',p.x,game.world.groundY-p.z-56,.44,{});
    game.emit('perfectDodge');
    return true;
  }
  function start(game,action,dir) {
    const p=game.player;
    game.faceForAttack(dir);
    game.startMove(p,action);
    p.turned=false;
    p.runV=0;
    game.chainWindow=0;
    if (moves[action].kind==='skill') game.emit(moves[action].ultimate?'ultimate':'skillWindup',{id:action});
    return true;
  }
  function attack(game,h,dir) {
    if (!game.canAct('attack')) return false;
    const p=game.player;
    if (!game.isGrounded(p)) {
      if (p.airAttacks>=h.attacks) return false;
      p.vz=Math.max(150,p.vz);
      return start(game,h.airChain[p.airAttacks++ % h.airChain.length],dir);
    }
    const next=moves[p.action]?.next || (game.chainWindow>0 && game.chainNext);
    return start(game,moves[next]?next:h.first,dir);
  }
  function ability(game,h,slot,dir) {
    const ult=slot==='finisher';
    const cooldown=slot==='heavy'?'heavyCooldown':'skill2Cooldown';
    if (!game.canAct(ult?'ult':'skill') || (ult?game.energy<100:game[cooldown]>0)) return false;
    const action=h[slot];
    if (ult) {
      game.energy=0;
      game.player.invulnerable=moves[action].dur;
    } else game[cooldown]=slot==='heavy'?h.j:h.i;
    return start(game,action,dir);
  }
  function strike(game,move,index) {
    const p=game.player, h=hero(p.character), action=p.action;
    const last=index===move.beats.length-1;
    const lift=action===h.heavy, rush=action===h.rush;
    const scale=lift?1+.06*game.build.skills.rise:1;
    const pad=move.ultimate?20*game.build.ultLevel:rush?8*game.build.skills.pierce:0;
    const extraZ=rush?6*game.build.skills.pierce:0;
    // A duel starts at 230–340 HP. Even a critical riposte should leave room to answer.
    const counterBonus=action==='tyGuard' && p.turned ? (game.isDuel?55:153) : 0;
    const range={
      reach:[move.reach[0]-pad,move.reach[1]*scale+pad],
      height:(Array.isArray(move.height)?move.height:[-move.height,move.height]).map(z=>z*scale+Math.sign(z)*extraZ)
    };
    game.emit('swing',{id:action,kind:move.kind});
    for (const foe of game.enemies) {
      if (!game.active || p.action!==action) break;
      if (foe.hp<=0 || foe.invulnerable>0 || !game.inReach(p,foe,range)) continue;
      const distance=(foe.x-p.x)*p.facing;
      const tip=p.character==='duchuan' && move.kind==='light' && distance>=128;
      const damage=move.beats[index][1]+counterBonus+(tip?15:0);
      const pull=action==='tyCast' && !last;
      const connected=game.hitEnemy(foe,{
        ...move, dmg:damage, noEnergy:!last||!!move.ultimate, launch:last?move.launch:0,
        push:pull?-285:last?move.push:20,hitStop:last?move.hitStop:.032,
        color:counterBonus||tip?'gold':move.color,finisher:last&&(move.ultimate||move.finisher)
      },{
        dir:Math.sign(foe.x-p.x)||p.facing,light:!last,
        // Let the boss escape after the finisher, not in the middle of a connected flurry.
        keepHeld:!!(foe.boss && move.ultimate && !last)
      });
      if (connected && tip) p.tipUntil=game.time+.35;
    }
    if (move.ultimate && last) game.emit('ultFinish');
  }
  function updateMove(game,dt,move) {
    const p=game.player, action=p.action, t=p.actionTime;
    if (move.advance) {
      const [a,b]=move.travelWindow;
      const progress=time=>Math.max(0,Math.min(1,(time-a)/(b-a)));
      p.x=Math.max(60,Math.min(game.world.width-60,p.x+p.facing*move.advance*(progress(t)-progress(t-dt))));
    }
    if (move.invuln && t>=move.invuln[0] && t<=move.invuln[1]) p.invulnerable=Math.max(.03,p.invulnerable);
    while (p.action===action && p.multiIdx<move.beats.length && t>=move.beats[p.multiIdx][0]) {
      strike(game,move,p.multiIdx++);
    }
    if (p.action===action && t>=move.dur) {
      if (move.next) { game.chainWindow=.3; game.chainNext=move.next; }
      game.set(p,game.isGrounded(p)?'idle':'air');
    }
  }
  const installed=new WeakSet();
  function install(Game) {
    if (installed.has(Game)) return;
    installed.add(Game);
    const proto=Game.prototype;
    Object.assign(Game.MOVES,moves);
    for (const id of Object.keys(heroes)) if (!Game.CHARACTER_IDS.includes(id)) Game.CHARACTER_IDS.push(id);
    const {setBuild,loadLevel,updatePlayerMove,hurtPlayer}=proto;
    proto.setBuild=function(build) {
      const result=setBuild.call(this,build);
      const h=hero(this.build.character);
      if (h) {this.runSpeed=h.run; this.airSpeed=h.air;}
      return result;
    };
    proto.loadLevel=function(...args) {
      const result=loadLevel.apply(this,args);
      const h=hero(this.player.character);
      if (h && result!==false) Object.assign(this.player,{hp:h.hp,maxHp:h.hp,visualScale:h.scale,turned:false,tipUntil:0});
      return result;
    };
    for (const [name,slot] of Object.entries({attack:'first',heavy:'heavy',skill2:'rush',ultimate:'finisher'})) {
      const original=proto[name];
      proto[name]=function(dir=0) {
        const h=hero(this.player.character);
        if (!h) return original.call(this,dir);
        return name==='attack'?attack(this,h,dir):ability(this,h,slot,dir);
      };
    }
    proto.updatePlayerMove=function(dt,move) {
      if (!move.beats) return updatePlayerMove.call(this,dt,move);
      updateMove(this,dt,move);
    };
    proto.hurtPlayer=function(...args) {
      if (deflect(this)) return false;
      return hurtPlayer.apply(this,args);
    };
  }
  const api=Object.freeze({heroes,hero,moves,install,deflect});
  if (typeof module==='object' && module.exports) module.exports=api;
  else Object.defineProperty(root,'InkRiverCombat',{value:api});
})(globalThis);
