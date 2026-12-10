/* Replay the existing browser audit with late-game input policies. Production
   input, combat and currency use the same entry point in each paired run. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const {createHash} = require('node:crypto');
const args = Object.fromEntries(process.argv.slice(2).map(v=>v.split('=')));
const local = path.resolve(__dirname,'..'), source = path.resolve(args.source || local);
const policy = {idleAt:Number(args.idleAt || 1e9), idleChapter:Number(args.idleChapter || 0),
  idleShield:args.idleShield==='1',traceBoss:args.traceBoss==='1',branch:args.branch || 'mixed', cap:Number(args.cap || (args.mode==='endless'?2700:3400))};
if (!args.out || !Number.isFinite(policy.idleAt) || !Number.isFinite(policy.cap) || policy.cap<=0) throw Error('Provide out=... and valid game time limits');
function one(text, from, to) {
  if (text.split(from).length!==2) throw Error('Review adapter no longer matches '+from);
  return text.replace(from,()=>to);
}
function install(policy) {
  let stopped=false, seen=0;
  let lastBoss=null, lastState='', wave=null;
  if(policy.traceBoss){
    const summon=VS.Enemies.summonMinions;
    VS.Enemies.summonMinions=function(state,...args){
      const start=state.list.length, made=summon.call(this,state,...args);
      if(state.boss?.ai?.shield){
        wave={boss:state.boss,guards:state.list.slice(start,start+made)};
      }
      return made;
    };
  }
  function recordBoss(g,event){
    const boss=g.enemies.boss;
    if(wave && wave.guards.every(e=>e.dead)){
      event('boss_guards_clear',{boss:wave.boss.name,guards:wave.guards.length,
        otherAlive:g.enemies.list.filter(e=>!e.dead&&!e.boss).length});
      wave=null;
    }
    if(boss!==lastBoss && lastBoss){
      event('boss_protection',{boss:lastBoss.name,state:'gone',dead:!!lastBoss.dead});
      lastState='';wave=null;
    }
    lastBoss=boss;
    if(!boss)return;
    const mirror=boss.bossEntry?.mirrors && ['bait','impact'].includes(g.field?.phase);
    const state=boss.dead || g.field?.failed ? 'ended' :
      mirror || boss.ai?.invuln>0 ? 'immune' : boss.ai?.shield ? 'reduced' : 'open';
    if(state!==lastState){
      event('boss_protection',{boss:boss.name,state,chapter:g.level+1,hp:boss.hp});
      lastState=state;
    }
    if(!boss.ai?.shield)wave=null;
  }
  function record(g,event) {
    if(policy.traceBoss)recordBoss(g,event);
    if (g.fieldStats) {
      for (const e of g.fieldStats.recent) {
        if(e.seq>seen){event('field_action',e);seen=e.seq;}
      }
    }
  }
  window.fieldRecord=record;
  let target=null;
  window.fieldTick=function(g,t,event) {
    const api=window.VS.FieldObjectives, field=g.field;
    record(g,event);target=null;
    if(!stopped && (t+.000001>=policy.idleAt || (policy.idleChapter && g.mode==='campaign' && g.level+1>=policy.idleChapter) ||
        (policy.idleShield && g.field?.phase==='bait'))){
      stopped=true;
      event('release_input',{level:g.player.level,hp:g.player.hp,coins:g.shop.coins,kills:g.player.kills,chapter:g.level+1,
        weapons:g.player.weapons.map(w=>[w.id,w.level,w.schoolId,w.evolved]),equipment:Object.keys(g.player.gear.worn)});
      VS.Input.reset();
    }
    if(stopped) { VS.Input.setAxis(0,0); return true; }
    if(api && field) {
      const status=api.status(g);
      if(status && status.targets.length && !(policy.branch==='safe' && field.phase==='summon')) {
        const i=policy.branch==='safe'?1:policy.branch==='fast'?0:(field.completed+(g.expedition.seed%2))%2;
        target=status.targets[Math.min(i,status.targets.length-1)];
        g.auditWaypoint=target;
      }
    }
    return false;
  };
  window.fieldSteer=function(g,t) {
    if(stopped || !target)return;
    const p=g.player, phase=g.field.phase, dx=target.x-p.x, dy=target.y-p.y, dist=Math.hypot(dx,dy);
    if(['travel','focus','tide','bridge'].includes(phase)) {
      // Stay in the publicly marked area but move tangentially through it.
      const radius=target.radius*.51, radial=Math.max(-1.2,Math.min(1.8,(dist-radius)/28));
      if(dist>target.radius*.89) VS.Input.setAxis(dx/(dist||1),dy/(dist||1));
      else if(dist>1) {
        const vx=(-dy+dx*radial)/dist,vy=(dx+dy*radial)/dist,n=Math.hypot(vx,vy);
        VS.Input.setAxis(vx/n,vy/n);
      } else VS.Input.setAxis(1,0);
      return;
    }
    if(dist<target.radius*.65)VS.Input.setAxis(0,0);
    else VS.Input.setAxis(dx/(dist||1),dy/(dist||1));
  };
  window.fieldSample=function(g) {
    const s=g.field;
    return {idle:stopped,chapter:g.level+1,phase:s?.phase||'',step:s?.completed||0,
      integrity:s?.integrity??null,done:g.fieldStats?.cleared||0,x:Math.round(g.player.x),y:Math.round(g.player.y)};
  };
}
let runner=fs.readFileSync(path.join(local,'tools/vs-expedition-run.cjs'),'utf8');
let probe=fs.readFileSync(path.join(source,'review/2026-12-06/probe.js'),'utf8');
if (args.shots) {
  // Capture an existing render. Never advance the clock or render extra combat frames.
  probe=one(probe,'V.Hud.update(g);}',"V.Hud.update(g);V.ExpeditionUI.update(g);window.fieldLastDraw={stage:g.level+1,phase:g.field?.phase,at:g.totalTime+g.time};}");
  runner=one(runner,'const start=performance.now(),samples=[],events=[];let end;',
    "const captured=new Set();const shotFolder=path.join(args.shots,id+'-'+seed);fs.mkdirSync(shotFolder,{recursive:true});const start=performance.now(),samples=[],events=[];let end;");
  runner=one(runner,'events.push(...result.events);end=result.end;',`events.push(...result.events);end=result.end;
      const view=await page.evaluate(()=>{const g=VS.Game.current,v=window.fieldLastDraw;
        return v && v.stage===g.level+1 && v.phase===g.field?.phase && g.state==='playing' ? v:null;});
      if(view && ['cell','travel','bridge','tide','focus','bait','exit'].includes(view.phase)){
        const key=view.stage+'-'+view.phase;
        if(!captured.has(key)){
          captured.add(key);await page.screenshot({path:path.join(shotFolder,key+'.png')});
          console.log('capture',key,'at',view.at.toFixed(2));
        }
      }`);
}
probe=one(probe,'if(t+1e-6>=shopDue){','const idle=window.fieldTick(g,t,event);\n    if(!idle && t+1e-6>=shopDue){');
probe=one(probe,"if(frame%(cfg.id==='E'?36:9)===0)steer(t);","if(!idle && frame%(cfg.id==='E'?36:9)===0){steer(t);window.fieldSteer(g,t);}");
probe=one(probe,'    trial.tick(t);','    if(!idle)trial.tick(t);');
probe=one(probe,'rows.push(row);','row.objective=window.fieldSample(g);rows.push(row);');
probe=one(probe,'    stateEvents();','    window.fieldRecord(g,event);stateEvents();');
runner=one(runner,"path.resolve(__dirname,'..')",JSON.stringify(source));
runner=one(runner,"fs.readFileSync(path.join(audit,'probe.js'),'utf8')",JSON.stringify(probe));
runner=one(runner,"await page.evaluate(driver);","await page.evaluate(driver);await page.evaluate("+install.toString()+","+JSON.stringify(policy)+");");
runner=one(runner,"ceiling:mode==='campaign'?1620:2100","ceiling:"+policy.cap);
runner=one(runner,"61101+'ABCDE'.indexOf(id)","(61101 + 'ABCDE'.indexOf(id))");
const pilotHash=createHash('sha256').update(fs.readFileSync(__filename)).digest('hex');
runner=one(runner,'const meta={browser:', 'const meta={pilotHash:'+JSON.stringify(pilotHash)+',policy:'+JSON.stringify(policy)+',browser:');
const exe=spawnSync(process.execPath,['-',...process.argv.slice(2)],{input:runner,cwd:local,stdio:['pipe','inherit','inherit']});
if(exe.error)throw exe.error;
process.exitCode=exe.status??1;
