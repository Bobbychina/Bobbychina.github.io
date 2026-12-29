/* 营地、战斗任务与暂停补给的同一套操作。 */
(function(VS){
  'use strict';
  var ui=null,lastKey='';
  function el(id){return document.getElementById(id);}
  function setText(node,value){if(node&&node.textContent!==value)node.textContent=value;}
  function choose(index){
    var g=ui.game,r=VS.Expedition.status(g),entry=r&&r.choices[index];
    if(entry&&VS.Expedition.chooseRoute(g,entry.id)){lastKey='';update(g);}
  }
  function supply(index){
    var g=ui.game;
    if(VS.Game.choose(g,index)){lastKey='';update(g);}
  }
  function init(game){
    if(ui)return;
    ui={game:game,hud:el('expeditionHud'),choices:[el('expeditionChoice0'),el('expeditionChoice1')],
      supplies:[el('expeditionSupply0'),el('expeditionSupply1'),el('expeditionSupply2')]};
    el('flareBtn').addEventListener('click',function(){if(VS.Expedition.flare(game,false)){lastKey='';update(game);}});
    ui.choices.forEach(function(btn,i){btn.addEventListener('click',function(){choose(i);});});
    ui.supplies.forEach(function(btn,i){btn.addEventListener('click',function(){supply(i);});});
    window.addEventListener('keydown',function(e){
      if(game.state!=='playing'||e.repeat||e.ctrlKey||e.metaKey||e.altKey||/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName))return;
      if(e.code==='KeyF'&&VS.Expedition.flare(game,false)){e.preventDefault();lastKey='';update(game);}
      if((e.code==='KeyG'||e.code==='KeyH')&&game.expedition&&game.expedition.offer){e.preventDefault();choose(e.code==='KeyG'?0:1);}
    });
    update(game);
  }
  function update(game){
    if(!ui)return;
    var s=game.expedition,t=(game.totalTime||0)+(game.time||0),m=s&&s.mission;
    var field=game.field;
    var key=[game.state,game.runSerial,Math.floor(t),field&&field.phase,field&&Math.floor(field.charge),field&&Math.floor(field.hold*4),s&&s.offers,s&&s.done,s&&s.failed,s&&!!s.offer,
      m&&m.id,m&&m.stage,m&&Math.floor(m.progress*12),game.shop&&game.shop.coins,s&&s.active&&s.active.id].join('/');
    if(lastKey===key)return;
    lastKey=key;
    var unlocked=VS.Expedition.challengeUnlocked(game.data),challenge=el('expeditionChallenge');
    challenge.options[1].disabled=!unlocked;
    if(!unlocked&&challenge.value==='surge')challenge.value='standard';
    const hint = el('expeditionChallengeHint');
    if (hint.dataset.unlocked !== String(unlocked)) {
      hint.dataset.unlocked = String(unlocked);
      VS.CampText.bind(hint,
        unlocked ? '已解锁 · 敌群更密，委托报酬更高。' : '完成两种不同委托，解锁疾潮。',
        unlocked ? '已解鎖 · 敵群更密，委託報酬更高。' : '完成兩種不同委託，解鎖疾潮。',
        unlocked ? 'Unlocked. More enemies and higher contract rewards.' : 'Complete two different contract types to unlock Surge.');
    }
    setText(el('expeditionJournal'),VS.Expedition.journal(game.data));
    ui.hud.hidden=game.state!=='playing'||!s;
    if(!ui.hud.hidden){
      var cooldown=Math.max(0,Math.ceil(s.nextFlare-t));
      el('flareBtn').disabled=cooldown>0;setText(el('flareStatus'),cooldown?cooldown+'秒':'就绪');
      var r=VS.Expedition.status(game);
      var objective=field&&VS.FieldObjectives.status(game);
      var side=el('expeditionSide');
      side.hidden=!(objective&&(m||s.offer));
      if(!side.hidden)setText(side,'支线 · '+r.caption+' '+r.clock+(m?' · '+r.detail:''));
      ui.hud.classList.toggle('has-field',!!objective);
      if(objective){
        var pts=objective.targets, nearest=pts.length?pts.reduce(function(a,b){
          return VS.Utils.dist2(game.player.x,game.player.y,a.x,a.y)<=VS.Utils.dist2(game.player.x,game.player.y,b.x,b.y)?a:b;
        }):null;
        r.caption=objective.title;r.clock=objective.left===null?'':objective.left+'秒';
        r.detail=objective.text;r.progress=objective.progress;
        var nav=nearest?' · '+['东','东南','南','西南','西','西北','北','东北'][(Math.round(Math.atan2(nearest.y-game.player.y,nearest.x-game.player.x)*4/Math.PI)+8)%8]+' '+Math.round(Math.hypot(nearest.x-game.player.x,nearest.y-game.player.y))+'步':'';
        r.detail+=nav+' · '+(objective.integrity===2?'可补救 1 次':'最后机会');
      }
      setText(el('expeditionCaption'),r.caption);setText(el('expeditionClock'),r.clock);
      setText(el('expeditionDetail'),r.detail);el('expeditionDetail').hidden=!r.detail;
      el('expeditionProgressRow').hidden=r.progress===null;
      if(r.progress!==null){el('expeditionProgressFill').style.width=(r.progress*100)+'%';setText(el('expeditionProgressText'),Math.round(r.progress*100)+'%');}
      ui.choices.forEach(function(btn,i){
        var c=r.choices[i];btn.hidden=!c;if(!c)return;
        btn.disabled=c.available===false;setText(btn.querySelector('.eh-choice-label'),c.label);
        setText(btn.querySelector('.eh-choice-hint'),c.hint);
      });
      el('expeditionChoices').hidden=!r.choices.length;
    }
    if(game.state==='shop'){
      var items=VS.Expedition.tactics(game);
      ui.supplies.forEach(function(btn,i){
        var item=items[i];btn.hidden=!item;if(!item)return;
        btn.disabled=!item.available;setText(btn.querySelector('.es-name'),item.name);
        setText(btn.querySelector('.es-note'),item.note);setText(btn.querySelector('.es-price'),item.price+' 金');
        setText(btn.querySelector('.es-state'),s&&s.active&&s.active.id===item.id?'使用中':game.shop.coins<item.price?'金币不足':'');
      });
      var budget=el('expeditionSupplyCoins');if(budget)setText(budget,game.shop.coins+' 金');
    }
    var result=el('expeditionResult');
    result.hidden=game.state!=='gameover'||!s;
    if(!result.hidden){
      setText(el('expeditionResultSeed'),s.challenge==='surge'?'疾潮远征':'标准远征');
      setText(el('expeditionResultText'),VS.Expedition.report(game));
    }
  }
  VS.register('ExpeditionUI',{init:init,update:update});
})(window.VS=window.VS||{});
