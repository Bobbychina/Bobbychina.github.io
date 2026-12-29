(function (root) {
  'use strict';
  const road=root.InkRiverRoad, combat=root.InkRiverCombat;
  const byId=id=>document.getElementById(id);
  const select=selector=>document.querySelector(selector);
  const set=(id,value)=>{const el=byId(id); if (el.textContent!==String(value)) el.textContent=value;};
  const counts=save=>[0,9,18].map(i=>save.cleared.slice(i,i+9).filter(Boolean).length);
  const bookLabel=index=>'第'+'一二三'[index]+'卷';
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
    },
    yanhui:{
      labels:{hero:'雁回 · 等级',rise:'J · 拨云',pierce:'I · 惊弦',ult:'L · 雁过长空'},
      style:'远射 · 退步连珠',poem:'风起三千里<br>一羽报平安',caption:'青翎归雁',
      guide:'K 三箭连射，距离达到 220 时，每箭额外造成 12 点基础伤害。J 用弓背挑开身前的敌人，再仰射。I 保持出招时的朝向，向后退步连放两箭。L 羽阵落下后射出破云一箭。',
      rise:'拨云在 0.15 秒挑起近敌，0.435 秒向斜上追射。基础伤害 66、116。冷却 4.3 秒。',
      pierce:'惊弦向后撤出 142 像素，0.23 秒与 0.53 秒放箭，伤害 73、112。退步中段短暂无敌，冷却 4.9 秒。',
      ult:'雁过长空在前方落下四阵箭雨，各 84 伤害。1.45 秒时发出贯穿箭，造成 370 伤害。出手后朝向固定。',
      hint:'拉开距离有远射加成。敌人贴近时先用 J 挑起，留出后退的余地再放 I。'
    },
    zhaoxue:{
      labels:{hero:'照雪 · 等级',rise:'J · 抱月',pierce:'I · 穿帘',ult:'L · 满月照关山'},
      style:'近身 · 穿身回斩',poem:'环开千岭雪<br>月落万家门',caption:'双环照雪',
      guide:'K 左右环交替四击。J 将两侧的敌人拖向身边，第三击挑飞。I 穿过目标，反手扫向身后。L 六环并起，护住两侧。',
      rise:'抱月在 0.165、0.34 秒回收双环，0.535 秒挑飞身边的敌人。基础伤害 46、51、90。冷却 4.4 秒。',
      pierce:'穿帘向前掠出 218 像素。0.16 秒迎面一击，0.46 秒回身一击，伤害 76、118。起步后短暂无敌，冷却 4.5 秒。',
      ult:'满月照关山绕身五击，每击 70 伤害。1.445 秒时双环合击，造成 366 伤害。被包围时靠近人群中心再发动。',
      hint:'让 I 的第二击从背后扫回，或站在两名敌人中间用 J 把他们拉到一起。'
    }
  };
  function books(first) {
    return {addEventListener(event,open) {
      for (const [i,el] of [first,byId('riverBook'),byId('snowBook')].entries()) {
        el.dataset.book=i;
        el.addEventListener(event,open);
      }
    }};
  }
  function library(save) {
    const [old,river,snow]=counts(save);
    set('scrollListProgress','已通关 '+old+' / 9');
    set('riverProgress',save.secondQualified?'已通关 '+river+' / 9':'通关第一卷后开启');
    byId('riverBook').classList.toggle('scroll-complete',river===9);
    const north=road.cleared(save,18);
    set('snowProgress',north?'已通关 '+snow+' / 9':'通关第二卷后开启');
    byId('snowBook').classList.toggle('scroll-complete',snow===9);
    select('.scroll-library-note').textContent=north?'三卷皆可重走。朱印记下已过的关隘。':'未开的卷轴也能看路线。试走不改存档。';
    select('.chapter-footer .small-seal').textContent='墨路';
  }
  function selectBook(save,index) {
    if (Math.floor(save.scroll.selectedLevel/9)!==index) save.scroll.selectedLevel=null;
  }
  function heading(save,index) {
    const title=road.titles[index], book=bookLabel(index);
    const north=index===2, available=road.cleared(save,9*index);
    const trial=byId('tryRiver');
    trial.hidden=!index||available;
    trial.textContent=north?'试走雪岭':'试走芦汀';
    trial.dataset.riverTrial=north?'yanhui':'duchuan';
    trial.dataset.levelIndex=north?'18':'9';
    set('scrollDetailProgress',title+' · '+counts(save)[index]+' / 9 已通关');
    set('chaptersTitle',title);
    const description=['九关山河。展开长卷，择路而行。','追索九座渡口的旧名。','越雪岭，把退回的家书送到北坡。'][index];
    set('chaptersDescription',book+' · '+(available?description:'通关'+bookLabel(index-1)+'后开启，现可查看九关。'));
    select('.unfold-roll strong').textContent=select('.scroll-paper-caption span').textContent=title;
    select('#unfoldScrollButton small').textContent=book+' · 九关山河';
    select('.chapter-footer .small-seal').textContent=['追影','寻灯','回书'][index];
    byId('chaptersList').setAttribute('aria-label',book+'九个关卡');
  }
  function progress(save) {
    set('progressText',counts(save).map((n,i)=>road.titles[i]+' '+n+'/9').join('　'));
    byId('stageMarks').setAttribute('aria-label','二十七关行程');
  }
  function trials(play) {
    for (const el of document.querySelectorAll('[data-river-trial]')) {
      el.addEventListener('click',()=>play(el.dataset.riverTrial,Number(el.dataset.levelIndex||0)));
    }
  }
  const labels=id=>profiles[id]?.labels;
  function effect(id,slot,rank) {
    if (!labels(id)?.[slot]) return '';
    if (slot==='ult') return '必杀伤害 +'+5*rank+'%，范围 +'+20*rank;
    return labels(id)[slot]+(slot==='rise'?' 前向与纵向范围 +'+6*rank+'%':' 横向 +'+8*rank+'，纵向 +'+6*rank);
  }
  function sheet(save,build) {
    for (const [id,unlock] of [['tingyu','卷二第三关解锁'],['zhaoxue','卷三第三关解锁']]) {
      const entry=select('[data-character="'+id+'"]'), owned=road.owns(save,id);
      entry.disabled=!owned;
      entry.classList.toggle('is-qualified',owned);
      if(!owned)entry.querySelector('small').textContent=unlock;
    }
    const key=build.character,h=combat.hero(key);
    select('.character-showcase').dataset.hero=key;
    set('heroWeaponTitle',({duchuan:'枪势',tingyu:'伞法',yanhui:'弓术',zhaoxue:'环刃'}[key]||'刀锋')+'与身法');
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
      characterBasicLabel:basic.length===3?'K · 普攻三段':'K · 普攻四段',characterVitals:h.hp+' / '+h.run,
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
    byId('hud').classList.toggle('night-pass',game.level?.scene==='braziers');
    if (i>=9) {
      const book=Math.floor(i/9);
      set('chapterNumber',road.number(i)+' · '+road.titles[book]);
      if (game.state==='intro'||game.state==='outro'){
        set('storyKicker',game.state==='intro'?'卷'+'一二三'[book]+' · '+road.number(i):i%9===8?bookLabel(book)+' · 完':'首领已破');
      }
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
    if (won && (i===17||i===26))set('resultTitle',road.levels[i-9].title);
    if (!won && profiles[game.player.character]) set('resultCaption',profiles[game.player.character].hint);
    if (i>=8){
      const next=road.levels[i-8], book=Math.floor((i+1)/9);
      set('nextButton',next?'卷'+'一二三'[book]+' · '+road.number(i+1)+' '+next.title+' ↗':'第三卷已完成');
    }
    if (game.trial) byId('nextButton').hidden=true;
    if (receipt?.granted && receipt.first && i===20) byId('resultRewards').textContent+=' · 照雪已加入，可返回大厅出战';
    if (receipt?.granted && receipt.first && i===11) byId('resultRewards').textContent+=' · 听雨已加入，可返回大厅出战';
  }
  Object.defineProperty(root,'InkRiverUI',{value:Object.freeze({books,library,selectBook,heading,progress,trials,labels,sheet,effect,hud,result})});
})(globalThis);
