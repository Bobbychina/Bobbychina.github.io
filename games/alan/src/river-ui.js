(function (root) {
  'use strict';
  const road=root.InkRiverRoad, combat=root.InkRiverCombat;
  const byId=id=>document.getElementById(id);
  const select=selector=>document.querySelector(selector);
  const set=(id,value)=>{const el=byId(id); if (el.textContent!==String(value)) el.textContent=value;};
  const counts=save=>[0,9].map(i=>save.cleared.slice(i,i+9).filter(Boolean).length);
  const bookLabel=index=>index?'第二卷':'第一卷';
  const profiles={
    duchuan:{
      labels:{hero:'渡川 · 等级',rise:'J · 卷雪',pierce:'I · 逐流',ult:'L · 一枪贯江'},
      style:'中距离 · 枪尖追击',poem:'借一篙春水<br>渡两岸人家', caption:'青芦破浪',
      guide:'K 三段长枪，拉开约一个身位，枪尖亮金时额外造成 15 点基础伤害。J 两次挑枪打断起手，I 向前追刺，L 直贯前方。',
      rise:'卷雪于 0.18 和 0.36 秒先扫后挑，伤害 76、102，末击挑飞。冷却 4.1 秒。',
      pierce:'逐流踏前 234 像素，0.17 和 0.44 秒连刺两次。中段短暂无敌，冷却 4.6 秒。',
      ult:'一枪贯江向前连点四枪，各 90 伤害，1.38 秒时终刺 390。留意朝向，背后只能护住近处。',
      hint:'退半步让枪尖发亮，再以 J 挑枪，I 追上落点。'
    },
    tingyu:{
      labels:{hero:'听雨 · 等级',rise:'J · 借雨',pierce:'I · 去还',ult:'L · 满城花雨'},
      style:'迎击 · 回伞控距',poem:'伞外三更雨<br>檐前一盏灯', caption:'绯伞听更',
      guide:'K 四段伞击。J 在敌招落下前开伞，挡住一击后反打。I 掷伞牵回远敌，回程再击。L 在身边张开六重伞阵。',
      rise:'借雨在 0.045 至 0.32 秒挡下一击，0.34 秒反扫，基础伤害从 125 提升至 278。冷却 4.5 秒。',
      pierce:'去还在 0.24 秒将敌人拉回，0.67 秒回伞，基础伤害 94、112。冷却 4.2 秒。',
      ult:'满城花雨环身五击，每击 82，第六击收伞造成 292 伤害。彩墨蓄满可用，持续 1.93 秒。',
      hint:'等对手出招再撑伞。I 去还可以把远处的弓手拉近。'
    }
  };
  function books(first) {
    return {addEventListener(event,open) {
      for (const [i,el] of [first,byId('riverBook')].entries()) {
        el.dataset.book=i;
        el.addEventListener(event,open);
      }
    }};
  }
  function library(save) {
    const [old,river]=counts(save);
    set('scrollListProgress','已通关 '+old+' / 9');
    set('riverProgress',save.secondQualified?'已通关 '+river+' / 9':'通关第一卷后开启');
    byId('riverBook').classList.toggle('scroll-complete',river===9);
    select('.scroll-library-note').textContent=save.secondQualified?'两卷皆可重走。朱印记下已过的关隘。':'第二卷可先展开看路线。通关「归墨终章」后，从芦汀追灯。';
    select('.chapter-footer .small-seal').textContent='墨路';
  }
  function selectBook(save,index) {
    if (Math.floor(save.scroll.selectedLevel/9)!==index) save.scroll.selectedLevel=null;
  }
  function heading(save,index) {
    const title=road.titles[index], book=bookLabel(index);
    byId('tryRiver').hidden=!index || save.secondQualified;
    set('scrollDetailProgress',title+' · '+counts(save)[index]+' / 9 已通关');
    set('chaptersTitle',title);
    set('chaptersDescription',index?(save.secondQualified?'第二卷 · 追索九座渡口的旧名。':'第二卷 · 通关第一卷后开启，现可查看九关。'):'第一卷 · 九关山河。展开长卷，择路而行。');
    select('.unfold-roll strong').textContent=select('.scroll-paper-caption span').textContent=title;
    select('#unfoldScrollButton small').textContent=book+' · 九关山河';
    select('.chapter-footer .small-seal').textContent=index?'寻灯':'追影';
    byId('chaptersList').setAttribute('aria-label',book+'九个关卡');
  }
  function progress(save) {
    const [a,b]=counts(save);
    set('progressText','追影山河 '+a+' / 9　逆水寻灯 '+b+' / 9');
    byId('stageMarks').setAttribute('aria-label','十八关行程');
  }
  function trials(play) {
    for (const el of document.querySelectorAll('[data-river-trial]')) {
      el.addEventListener('click',()=>play(el.dataset.riverTrial,Number(el.dataset.levelIndex||0)));
    }
  }
  const labels=id=>profiles[id]?.labels;
  function effect(id,slot,rank) {
    if (slot==='ult') return '必杀伤害 +'+5*rank+'%，范围 +'+20*rank;
    return labels(id)[slot]+(slot==='rise'?' 前向与纵向范围 +'+6*rank+'%':' 横向 +'+8*rank+'，纵向 +'+6*rank);
  }
  function sheet(save,build) {
    const entry=select('[data-character="tingyu"]'), owned=road.owns(save,'tingyu');
    entry.disabled=!owned;
    entry.classList.toggle('is-qualified',owned);
    if(!owned) entry.querySelector('small').textContent='卷二第三关解锁';
    const key=build.character,h=combat.hero(key);
    select('.character-showcase').dataset.hero=key;
    set('heroWeaponTitle',key==='duchuan'?'枪势与身法':key==='tingyu'?'伞法与身法':'刀锋与身法');
    set('heroPracticeHint',h?profiles[key].hint:'修习刀锋，身法仍在你手中。');
    if (!h) return;
    const profile=profiles[key],scale=build.damageMultiplier, moves=combat.moves;
    const total=action=>Math.round(moves[action].beats.reduce((s,b)=>s+b[1],0)*scale*(moves[action].ultimate?1+.05*build.ultLevel:1));
    const basic=[h.first];
    while (moves[basic.at(-1)].next!==h.first) basic.push(moves[basic.at(-1)].next);
    const data={
      characterLevelLabel:h.name+' · 当前等级', characterBasicDamage:basic.map(total).join(' / '),
      characterSkill1Damage:key==='tingyu'?total(h.heavy)+' / 反击 '+Math.round(278*scale):total(h.heavy),
      characterSkill2Damage:total(h.rush),characterUltimateDamage:total(h.finisher),
      characterBasicLabel:key==='duchuan'?'K · 普攻三段':'K · 普攻四段',characterVitals:h.hp+' / '+h.run,
      selectedCharacterName:h.name,selectedCharacterTitle:h.title,selectedCharacterStyle:profile.style,
      selectedCharacterCaption:profile.caption,characterTechniqueText:profile.guide
    };
    for (const [id,value] of Object.entries(data)) set(id,value);
    byId('selectedCharacterPoem').innerHTML=profile.poem;
    byId('heroPortrait').setAttribute('aria-label',h.name+'，'+h.title);
    for(const k of ['rise','pierce','ult']) {
      const tab=select('[data-skill-choice="'+k+'"]');
      if(tab) tab.textContent=profile.labels[k];
      const card=select('.growth-'+k);
      card.querySelector('.growth-card-note').textContent=profile.style;
      card.querySelector('.move-rules p').textContent=profile[k];
    }
  }
  function hud(game) {
    const p=game.player, h=combat.hero(p.character);
    const i=game.levelIndex;
    if (i>=9) {
      set('chapterNumber',road.number(i)+' · '+road.titles[1]);
      if (game.state==='intro'||game.state==='outro') set('storyKicker',game.state==='intro'?'卷二 · '+road.number(i):i===17?'第二卷 · 完':'首领已破');
      if (!game.bossSpawned) {
        const missed=game.checkpoints.find(flag=>!flag.visited&&p.x>flag.x+90);
        if (missed) set('objectiveText','向左折返 · '+missed.label+'　'+Math.round(p.x-missed.x)+' 步');
      }
    }
    if (!h) return;
    select('.player-panel .fighter-name').textContent=h.name;
    select('.player-panel .fighter-label').textContent=h.title+(game.trial?' · 试用':'');
    const action=profiles[p.character].labels;
    const timer=t=>t>0?t.toFixed(1)+'s':'就绪';
    set('skill1Status',action.rise+' '+(p.turned&&p.action==='tyGuard'?'反击':timer(game.heavyCooldown)));
    set('skill2Status',action.pierce+' '+timer(game.skill2Cooldown));
  }
  function result(game,won,receipt) {
    const i=game.levelIndex;
    if (won && i===17) set('resultTitle','万灯归渡');
    if (!won && profiles[game.player.character]) set('resultCaption',profiles[game.player.character].hint);
    if (i>=8) set('nextButton',i===17?'第二卷已完成':'卷二 · '+road.number(i+1)+' '+road.levels[i-8].title+' ↗');
    if (game.trial) byId('nextButton').hidden=true;
    if (receipt?.granted && receipt.first && i===11) byId('resultRewards').textContent+=' · 听雨已加入，可返回大厅出战';
  }
  Object.defineProperty(root,'InkRiverUI',{value:Object.freeze({books,library,selectBook,heading,progress,trials,labels,sheet,effect,hud,result})});
})(globalThis);
