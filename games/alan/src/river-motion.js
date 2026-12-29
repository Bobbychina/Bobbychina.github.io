/* Presentation only. Pose coordinates are relative to the fighter's ground point.
   Keep the simulation's stride, action clock and damage beats as the source of time. */
(function(root){
  'use strict';
  const {moves}=root.InkRiverCombat;
  const {sin,cos,PI}=Math;
  const TAU=2*PI;
  // The arrow covers its lane in the last 44 ms before the damage beat.
  const shotLead=.044;
  const clamp=x=>Math.min(1,Math.max(0,x));
  const ease=x=>{const u=clamp(x);return u*u*(3-2*u);};
  const lerp=(a,b,f)=>a+(b-a)*f;
  const wrap=a=>Math.atan2(sin(a),cos(a));

  function blend(from,to,f) {
    if(f>=1) return to;
    const pose={};
    for(const key in to) {
      const delta=to[key]-from[key];
      pose[key]=from[key]+f*(key==='angle'||key==='offAngle'||key==='roll'||key==='spin'?wrap(delta):delta);
    }
    return pose;
  }
  function rest(pole,time) {
    const breath=sin(time*2.6);
    return {
      hip:0,height:33+breath*.58,lean:pole ? .09:.045,head:0,roll:0,
      frontX:12,frontY:0,backX:-13,backY:0,
      handX:pole?12:13,handY:(pole?-42:-47)-breath*.88,
      offX:-13,offY:-40+breath,flow:0,
      angle:(pole?-.86:-1.9)+sin(time*1.9)*.035,grip:pole?99:62,
      open:1,flight:0,spin:0,force:0,sweep:0,draw:0,string:11,shaft:0,offAngle:2.81,offLead:0
    };
  }

  // Opposite half cycles. During support the foot travels exactly as far
  // backwards as the body travels forwards. The heel leads the return arc.
  function foot(phase,span,stance,speed) {
    const u=phase%1;
    if(u<stance) return [span*(1-2*u/stance),0];
    const t=(u-stance)/(1-stance);
    const tangent=2*span*(1-stance)/stance;
    const x=span*(2*ease(t)-1)-tangent*t*(1-t)*(1-2*t);
    const lift=(5+11*speed)*sin(PI*t)**2+6*speed*sin(PI*clamp(t/.64))**2;
    return [x,-lift];
  }
  function run(q,p,pole) {
    const speed=clamp(p.speedRatio ?? .65), phase=p.runPhase||0;
    const stance=p.runSt||.42, span=(p.runA||16)*.65;
    [q.frontX,q.frontY]=foot(phase,span,stance,speed);
    [q.backX,q.backY]=foot(phase+.5,span,stance,speed);
    const swing=cos(TAU*(phase-.04))*(.3+.7*speed);
    const bob=speed*cos(2*TAU*(phase-stance/2));
    const brake=sin(PI*clamp((p.brakeT||0)/.18));
    const turn=sin(PI*clamp((p.turnT||0)/.18));
    q.flow=speed;
    q.height=32+speed*1.5-1.7*bob-4*turn-2*brake;
    q.lean=.09+.37*speed-.38*brake+.15*turn;
    q.head=-.1*speed;
    q.handX=13+5*speed-(pole?5:2)*swing;
    q.handY=(pole?-42:-49)+1.2*bob-2*swing;
    q.offX=-3+10*swing;
    q.offY=-41-5*swing;
    q.angle=(pole?-.74+.49*speed:-1.91-.31*speed)+.07*swing+.045*bob;
    if(!pole) q.grip+=5*speed;
  }

  function airborne(q,p,pole) {
    const rise=ease(((p.vz||0)-80)/490), fall=ease((-(p.vz||0)-75)/545);
    const tuck=sin(PI*clamp((p.flipT||0)/.4))**2;
    q.height=35;
    q.lean=.24-.18*rise-.24*fall;
    q.frontX=11-4*fall; q.frontY=-20+17*fall-3*tuck;
    q.backX=-5+2*rise-9*fall; q.backY=-16+15*rise+9*fall-5*tuck;
    q.handX=13-4*rise-5*tuck; q.handY=-48-7*fall;
    q.offX=-15+7*tuck; q.offY=-51-11*rise-7*fall;
    q.angle=pole?-.45+.38*rise-.64*fall:-2.03-.32*rise+.39*fall;
    q.flow=.5+Math.abs(p.runV||0)/820;
    if(p.flipT>0) {
      q.roll=TAU*ease(p.flipT/.4);
      q.grip-=(pole?17:10)*tuck;
      q.open-=.78*tuck;
    }
  }

  // Angles at the wind-up, damage beat and follow-through, in radians.
  // Adjacent cuts start on the side where the preceding cut finishes.
  const cuts={
    dc1:[-.59,-.13,-.05], dc2:[-.64,.035,.26], dc3:[.19,-.095,-.17],
    dca:[-.34,.48,.96], dcb:[.8,-.41,-1.13],
    ty1:[-1.89,-.56,.22], ty2:[.24,-.22,-1.17], ty3:[-1.38,-.42,.25],
    ty4:[.32,-.16,-.67], tya:[-1.82,.17,.94], tyb:[.84,-.45,-1.28],
    tyGuard:[-.13,-.06,-.29], tyCast:[-1.92,-.38,-.68],
    yh1:[-.35,-.055,.05], yh2:[.23,.052,-.078], yh3:[-.33,-.055,.14],
    yha:[-.08,.22,.35], yhb:[.52,.38,.24],
    zx1:[-1.53,-.34,.42], zx2:[.66,.17,-1.1], zx3:[-1.7,-.28,.75],
    zx4:[.82,-.29,-1.58], zxa:[-.81,.36,1.19], zxb:[1.08,.12,-1.16]
  };
  function arc(action,i,last) {
    switch(action) {
      case 'dcLift': return i===0?[.26,-.17,-.78]:[-.78,-1.17,-1.58];
      case 'dcRush': return i===0?[-.62,-.04,.06]:[.1,-.12,-.21];
      case 'dcFlood': return last?[-.95,-.04,.08]:cuts[i%2?'dc2':'dc3'];
      case 'tyRain': return last?[-1.78,-.16,-.51]:cuts[i%2?'ty2':'ty3'];
      case 'yhLift': return i?[.16,-.48,-.31]:[.84,-.09,-1.06];
      case 'yhRetreat': return i?cuts.yh3:cuts.yh1;
      case 'yhSky': return last?[-.52,-.02,.18]:i%2?[-.61,-.43,-.71]:[-.93,-.68,-.47];
      case 'zxGather': return last?cuts.zx4:i?cuts.zx3:cuts.zx2;
      case 'zxCross': return i?[.86,2.91,3.83]:cuts.zx1;
      case 'zxMoon': return last?cuts.zx4:cuts[i%2?'zx2':'zx1'];
      default: return cuts[action];
    }
  }

  // The bow hand stays extended through the loose. The other wrist follows
  // the string back to the cheek and only releases it as the shaft departs.
  function bowShot(q,action,move,t,force,load,angle,recovery) {
    const aim=ease(t/.078)*recovery;
    let draw=0, hand=0, flick=0;
    move.beats.forEach(([at],i)=>{
      if(action==='yhLift'&&!i)return;
      const start=i?move.beats[i-1][0]+.076:0;
      const loose=at-shotLead, since=t-loose;
      const tension=ease((t-start)/(loose-start));
      draw+=tension*(1-ease(since/.041));
      if(since<0&&t>start)q.shaft=clamp(tension*4);
      // The release hand continues briefly past the cheek while the
      // string springs back. It must never float behind a loaded arrow.
      hand+=tension*(23+5*ease(since/.04))*(1-ease((since-.039)/.081));
      if(since>0)flick+=sin(102*since)*2.8*ease(since/.042)*(1-ease(since/.12));
    });
    const retreat=action==='yhRetreat'?ease(t/.11)*(1-ease((t-.37)/.31)):0;
    const lift=action==='yhLift'?sin(PI*clamp((t-.06)/.27)):0;
    q.shaft*=ease((aim-.72)/.28)*(1-lift);
    q.draw=draw;
    q.string=11+23*draw-flick;
    q.angle=lerp(q.angle,angle,recovery);
    q.lean=q.lean*.65-.21*draw-.4*retreat+.2*lift;
    q.hip+=3*force-5*retreat-2*load;
    q.height+=1.4*draw-5*lift-3*retreat;
    q.handX=lerp(q.handX,23+1.5*draw+5*force-6*retreat,aim);
    q.handY=lerp(q.handY,-52+8*sin(q.angle)+2*force+5*retreat,aim)-6*lift;
    const pull=11+hand;
    const follow=aim*(1-lift);
    q.offX=lerp(q.offX,q.handX-pull*cos(q.angle),follow);
    q.offY=lerp(q.offY,q.handY-pull*sin(q.angle),follow);
    q.flow+=.58*aim+.52*retreat;
    if(!move.air){
      q.frontX+=4*aim+6*retreat;
      q.backX-=3*draw+8*retreat;
      q.frontY-=9*retreat;
    }
  }
  function ringCut(q,action,t,load,extension) {
    const left=action==='zx2'||action==='zx4'||action==='zxb';
    const cross=action==='zxCross'?ease((t-.22)/.19)*(1-ease((t-.54)/.235)):0;
    const gather=action==='zxGather'?sin(PI*clamp(t/.76)):0;
    // Pass the lead to the far wrist before contact. Ease it back to
    // guard after the edge has cleared the opponent.
    let reach=0;
    if(left) {
      const move=moves[action], hit=move.hit[0];
      reach=ease(t/(hit*.94))*(1-ease((t-hit-.042)/(move.dur-hit-.042)));
    }
    q.offLead=reach;
    q.offAngle=lerp(q.offAngle+load*.76-extension*1.12-cross*.74,q.angle,reach);
    q.angle=lerp(q.angle,.41,reach);
    q.offX+=43*reach-9*extension-12*cross;
    q.offY+=8*extension-14*reach-9*cross;
    q.handX-=26*reach+21*cross;
    q.handY+=8*reach-5*cross;
    q.lean+=.16*reach-.89*cross-.17*gather;
    q.hip-=8*cross;
    q.height-=4*gather+4*cross;
    q.frontX+=6*cross;
    q.backX-=7*cross;
    q.spin=TAU*gather;
  }

  function strike(q,action,move,t,pole,id) {
    const beats=move.beats, last=beats.length-1;
    // Transition through both sides of a repeated strike. Never switch
    // the active angle or the strength by selecting the nearest beat.
    const first=beats[0][0], end=beats[last][0];
    const ready=arc(action,0,last===0)[0];
    const recovery=1-ease((t-end-(move.dur-end)*.33)/((move.dur-end)*.67));
    let angle=ready, load=0, force=0, sweep=0;
    for(let i=0;i<=last;i++){
      const at=beats[i][0], prev=i?beats[i-1][0]:0;
      const next=i===last?move.dur:beats[i+1][0];
      const [start,hit,finish]=arc(action,i,i===last);
      const wind=at-Math.min(.145,(at-prev)*(i ? .52:first<.1 ? .93:.69));
      if(i) angle=lerp(angle,start,ease((t-prev)/(wind-prev)));
      const push=ease((t-wind)/(at-wind));
      const follow=ease((t-at)/Math.min(.145,(next-at)*.46));
      angle=lerp(lerp(angle,hit,push),finish,follow);
      const weight=push*(1-ease((t-at)/Math.min(.21,(next-at)*.83)));
      force+=weight;
      sweep+=weight*(finish-start);
      load+=ease((t-prev)/(wind-prev))*(1-push)*Math.min(1,wind/.034);
      if(t<at) break;
    }
    const extension=force*(move.finisher||move.ultimate?1.22:1);
    q.force=force;
    q.sweep=sweep;
    if(id==='yanhui')return bowShot(q,action,move,t,force,load,angle,recovery);
    q.angle=lerp(q.angle,angle,recovery);
    q.lean+=.39*extension-.21*load;
    q.hip+=6*extension-4*load;
    q.height-=3*load+5*extension;
    q.handX+=19*extension-10*load;
    q.handY+=3*load-3*force;
    q.offX+=9*extension-3*load;
    q.offY-=6*load;
    q.flow+=.85*extension;
    if(!move.air) {
      q.frontX+=8*extension+load;
      q.backX-=6*extension+4*load;
    }
    if(id==='zhaoxue') {
      ringCut(q,action,t,load,extension);
    } else if(pole){
      q.grip+=10*recovery+19*extension-7*load;
      if(action==='dcLift') {
        const lift=sin(PI*clamp((t-.14)/.48));
        q.handX+=2*lift; q.handY-=11*lift; q.height+=3*lift;
      }
      if(action==='dcRush'){
        const drive=ease(t/.12)*(1-ease((t-.44)/.26));
        q.lean+=.27*drive; q.height-=4*drive; q.backX-=7*drive;
      }
    } else {
      const fan=action==='ty4'||move.ultimate;
      q.open-=recovery*(fan ? .54*(1-force):.91);
      q.grip+=recovery*(fan?1:10)+extension*7;
      if(action==='tyGuard') {
        const guard=ease(t/.045)*(1-ease((t-.35)/.33));
        q.angle=lerp(-1.9,-.07,guard);
        q.grip=62-12*guard;
        q.handX+=8*guard; q.handY+=2*guard;
        q.open=1; q.lean+=.16*guard;
      }
      if(action==='tyCast'){
        // The same canopy leaves the wrist, spins twice and lands in
        // the palm. Its tip and handle share one pivot throughout.
        const ready=ease(t/.115)*(1-ease((t-.79)/.15));
        q.angle=lerp(-1.9,-.39,ready);
        q.open=1; q.grip=62;
        q.flight=ease((t-.105)/.197)*(1-ease((t-.59)/.222));
        q.spin=2*TAU*ease((t-.105)/.707);
        q.handX+=8*ready-7*force; q.handY-=3*ready;
      }
    }
  }

  function target(p,time) {
    const pole=p.character==='duchuan', action=p.action, t=p.actionTime||0;
    const q=rest(pole,time), move=moves[action];
    if(action==='run') run(q,p,pole);
    if(action==='air'||move?.air||action==='hurtAir'||action==='dive') airborne(q,p,pole);
    if(p.character==='yanhui'){
      q.angle+=2.31+.71*q.flow;
      q.handX+=6;q.handY+=2;q.offY+=3;
      q.offX-=4;
    } else if(p.character==='zhaoxue') {
      q.angle+=1.98+.45*q.flow;
      q.offAngle=2.84+.19*sin(time*3)-.4*q.flow;
      q.height-=1.4; q.offY+=3;
      q.handX+=5;q.handY+=3;q.lean+=.075;
    }
    if(move) strike(q,action,move,t,pole,p.character);
    if(action==='dash') {
      const lunge=1-ease((t-.08)/.16);
      q.lean+=.89*lunge; q.height-=12*lunge; q.flow=1.28*lunge;
      q.offX+=10*lunge; q.offY+=7*lunge;
      q.handX+=12*lunge; q.handY+=13*lunge;
      q.angle+=lunge*(pole ? .74:-.58); q.open-=.76*lunge;
      q.backX-=18*lunge; q.backY-=7*lunge; q.frontX+=8*lunge;
    }
    if(action==='dive') {
      q.lean=.48; q.handY=-32; q.angle=1.05; q.open=.21;
      q.offX=-9; q.offY=-59;
      q.frontY=-5; q.backY=-2;
    }
    if(action==='land') {
      const compress=1-ease(t/(p.landHeavy ? .2:.1));
      q.height-=(p.landHeavy?13:8)*compress; q.lean+=.34*compress;
      q.handY+=9*compress; q.frontX+=6*compress; q.backX-=4*compress;
      q.angle+=(pole ? .32:-.24)*compress;
    }
    if(action==='hurt'||action==='hurtAir') {
      const recoil=.24+.76*(1-ease(t/.32));
      q.lean=-.52*recoil; q.head=-.35*recoil; q.handX-=14*recoil;
      q.angle-=.51*recoil; q.height-=5*recoil;
      if(action==='hurtAir') q.roll=-.4;
    }
    if(action==='down') {
      q.roll=-1.44; q.height=8; q.angle=pole ? .04:-.14; q.open=.14;
      q.handY=-18; q.offY=-19; q.frontY=q.backY=-8;
    }
    return q;
  }

  const history=new WeakMap();
  function reverse(q) {
    return {...q,hip:-q.hip,lean:-q.lean,head:-q.head,roll:-q.roll,
      handX:-q.handX,offX:-q.offX,frontX:-q.frontX,backX:-q.backX,
      angle:-PI-q.angle,offAngle:-PI-q.offAngle,spin:-q.spin};
  }
  function pose(p,time,transient=false) {
    const next=target(p,time);
    if(transient||p.actionTime===undefined) return next;
    const t=p.actionTime, prev=history.get(p), move=moves[p.action];
    let from, start, duration, progress=0;
    if(prev&&prev.character===p.character&&time>=prev.time&&time-prev.time<.28) {
      const turn=prev.facing!==p.facing;
      const changed=prev.action!==p.action||prev.seq!==p.moveSeq||
        (p.flipT>0&&!prev.flipping)||t<prev.t-.065;
      if(turn||changed) {
        from=turn?reverse(prev.pose):prev.pose;
        start=changed?0:t;
        duration=move?Math.min(.082,move.hit[0]*.58):
          p.action==='land'||p.action==='hurt' ? .036:p.action==='dash' ? .05:.09;
        if(p.action==='tyGuard') duration=.025;
        if(turn&&p.action==='run') duration=.14;
      } else ({from,start,duration,progress}=prev);
    }
    // A newer duel packet can arrive just behind the preceding prediction.
    // Never unwind an in-progress transition back towards the old pose.
    if(from) progress=Math.max(progress,clamp((t-start)/duration));
    const result=from?blend(from,next,ease(progress)):next;
    history.set(p,{character:p.character,action:p.action,seq:p.moveSeq,facing:p.facing,
      flipping:p.flipT>0,time,t,pose:result,from:result===next?null:from,start,duration,progress});
    return result;
  }

  // Duel snapshots arrive less often than paint frames. Advance the visual
  // copy from the immutable packet each time, never from the previous paint.
  function project(view,packet,dt) {
    view.actionTime=packet.actionTime+dt;
    const distance=(packet.runV||0)*dt;
    view.x=Math.max(0,Math.min(1280,packet.x+distance));
    if(packet.action==='run') {
      const cycle=Math.max(24,2*(packet.runA||16)*(packet.visualScale||.65)/(packet.runSt||.42));
      const phase=packet.runPhase??packet.actionTime*Math.abs(packet.runV||0)/cycle;
      view.runPhase=(1+phase+distance*packet.facing/cycle)%1;
      view.brakeT=Math.max(0,(packet.brakeT||0)-dt);
      view.turnT=Math.max(0,(packet.turnT||0)-dt);
    }
    if(packet.z>0||packet.vz>0) {
      view.z=Math.max(0,packet.z+packet.vz*dt);
      if(packet.flipT>0) view.flipT=view.z>0?packet.flipT+dt:0;
    }
    const rush=moves[packet.action];
    if(rush?.advance&&dt>0) {
      const [a,b]=rush.travelWindow, fraction=t=>clamp((t-a)/(b-a));
      const step=rush.advance*(fraction(view.actionTime)-fraction(packet.actionTime));
      view.x=Math.max(60,Math.min(1220,view.x+packet.facing*step));
    }
  }
  Object.defineProperty(root,'InkRiverMotion',{value:Object.freeze({pose,project,shotLead})});
})(globalThis);
