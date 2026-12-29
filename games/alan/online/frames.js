/* Interpolate small corrections on display copies only. The host worker owns
   combat, hit stop, round boundaries and every authoritative coordinate. */
(function(root){
  'use strict';
  const MAX_AHEAD=.05, SETTLE=.055;
  const finite=n=>Number.isFinite(n);
  const zero=()=>({x:0,z:0,t:0});
  const small=(delta,max)=>Math.abs(delta)<=max?delta:0;
  class DuelFrames {
    constructor(){this.reset();}
    reset() {
      this.latest=null;
      this.at=0;
      // Stable identities within a round, fresh animation history on the next.
      this.actors=[{},{}];
      this.correction=[zero(),zero()];
    }
    accept(packet,at,playing) {
      if (!Number.isSafeInteger(packet.seq) || !Array.isArray(packet.players) || packet.players.length!==2 ||
          packet.players.some(p=>!p||![p.x,p.z,p.actionTime].every(finite))) return false;
      const prev=this.latest;
      if (prev && packet.seq<=prev.seq) return false;
      const interpolate=playing && prev && prev.roundId===packet.roundId && !packet.over &&
        !prev.over && !prev.hitStop && !packet.hitStop && at-this.at<120;
      if (interpolate) this.sample(at,true);
      for(let i=0;i<2;i++) {
        const actor=this.actors[i], src=packet.players[i];
        const continuous=interpolate && actor.character===src.character && actor.action===src.action &&
          actor.facing===src.facing && actor.moveSeq===src.moveSeq && actor.hp===src.hp &&
          (actor.z>0)===(src.z>0) && (actor.flipT>0)===(src.flipT>0);
        this.correction[i]=continuous ? {
          x:small(actor.x-src.x,18),z:small(actor.z-src.z,16),t:small(actor.actionTime-src.actionTime,.035)
        }:zero();
        // Some effects exist only for one move (e.g. the flying swords).
        for (const key in actor) if (!Object.hasOwn(src,key)) delete actor[key];
        Object.assign(actor,src);
      }
      this.latest=packet;
      this.at=at;
      return true;
    }
    sample(now,playing) {
      const packet=this.latest;
      if(!packet)return 0;
      const elapsed=Math.max(0,(now-this.at)/1000);
      const moving=playing&&!packet.over&&!packet.hitStop;
      const ahead=moving?Math.min(MAX_AHEAD,elapsed):0;
      const fade=moving?Math.max(0,1-elapsed/SETTLE)**2:0;
      for (let i=0;i<2;i++) {
        const actor=this.actors[i], src=packet.players[i], delta=this.correction[i];
        root.InkRiverMotion.project(actor,src,ahead);
        if(!fade)continue;
        actor.x=Math.min(1280,Math.max(0,actor.x+delta.x*fade));
        actor.z=Math.max(0,actor.z+delta.z*fade);
        actor.actionTime=Math.max(0,actor.actionTime+delta.t*fade);
        if (src.action==='run' && src.runSt>0 && src.runA>0) {
          const cycle=Math.max(24,2*src.runA*src.visualScale/src.runSt);
          actor.runPhase=(1+actor.runPhase+delta.x*fade*src.facing/cycle)%1;
        }
      }
      return packet.time+ahead;
    }
  }
  root.InkDuelFrames=DuelFrames;
})(globalThis);
