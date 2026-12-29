/* Shared route builder for the second and third volumes. */
(function(root) {
  'use strict';
  const snow=typeof module==='object'&&module.exports?require('./snow-pass.js'):root.InkSnowPass;
  const terrain=[3,1,4,5,7,4,6,5,3,...snow.routes.map(r=>r.terrain)];
  const titles=['追影山河','逆水寻灯','雪岭回书'];
  const stageNames='一二三四五六七八九';
  const number=id=>'第'+stageNames[id%9]+'关';
  const types={石:'rock',桥:'bridge',檐:'roof',岭:'ridge'};
  const guards={刀:'blade',矛:'spear',弓:'archer'};
  const techniques={浪:'b_wave',突:'b_dash',挑:'b_rise',斩:'b_c3',返:'b_counter',连:'b_c1',刀:'b_c2',退:'back'};
  const plan=text=>Array.from(text,c=>techniques[c]);
  const traps={潮:'surge',刺:'spikes',墨:'fallingInk',风:'wind'};
  const routes=[
    {
      title:'芦汀倒火', enemy:'撑篙客', hp:3900, scene:'reeds', width:7240,
      objective:'登桅取灯，查清逆流',
      description:'沿浅滩跃上篙桥，借低处的石阶躲过阵风。末段的高桅上有一面旧渡旗。',
      intro:'归墨台下，送走的河灯一夜之间全漂了回来。', outro:'灯底刻着渡船的吃水线，最深的一道却在水面上方。',
      route:'石55 桥125 桥145 石65 岭100 桥190 檐225 石80 桥110 石160 檐245 桥145',
      waves:[[1,'刀矛'],[5,'矛弓刀'],[9,'刀矛弓']], flags:[[10,'桅上取灯']],
      dangers:[[2,'潮',.4],[5,'风',1.9],[8,'潮',2.1]],
      opening:'浪连突斩', turn:['浪突','连刀退','返斩'], advice:'跳过篙浪，等突刺落空再回身。'
    },{
      title:'纸市悬街', enemy:'裁影娘', hp:4000, scene:'market', width:7540,
      objective:'穿纸市，取回半张船票',
      description:'从铺面翻上两排悬檐，沿高低错落的纸棚绕过落墨。先登东市屋脊，再下到码头。',
      intro:'满街纸人只有影子，手里都攥着同一张票。', outro:'两张半票拼出了一艘船。船上的人，到岸后都没留下姓名。',
      route:'石80 檐170 檐260 桥195 檐120 石65 檐160 檐270 桥185 檐110 檐220 岭135 石60',
      waves:[[1,'刀弓矛'],[5,'刀矛弓'],[9,'矛弓刀']], flags:[[2,'东市验票'],[10,'西市接印']],
      dangers:[[1,'墨',1.4],[6,'墨',2.7],[9,'刺',.2]],
      opening:'连返挑突', turn:['连刀挑','突退','返连刀'], advice:'连刀后还会挑空，贴地闪去她背后。'
    },{
      title:'雨巷听更', enemy:'巡夜更夫', hp:4150, scene:'rain', width:7660,
      objective:'循更声登楼，借伞听潮',
      description:'沿雨巷低走可避高处乱箭，进更楼前须回到檐上。留意相邻两道落墨的先后。',
      intro:'更声只敲了四下，城里却已经天亮。', outro:'伞面接住了失踪的第五更。听雨收伞，答应替渡口的人走一趟上游。',
      route:'桥65 石125 檐225 檐155 桥95 檐195 岭255 石95 桥65 檐145 檐215 檐305 岭165',
      waves:[[1,'矛弓刀'],[5,'弓矛刀'],[9,'矛刀弓矛']], flags:[[6,'拾更签'],[11,'听残更']],
      dangers:[[3,'墨',.8],[4,'墨',.1],[8,'潮',.6],[10,'墨',1.5]],
      opening:'挑浪突连', turn:['挑浪','连刀斩','浪返'], advice:'避开挑斩后紧跟的墨浪，等更夫落地。'
    },{
      title:'风车水碓', enemy:'辘轳师', hp:4200, scene:'wheel', width:7820,
      objective:'越过水碓，断开逆转的轮轴',
      description:'两组水碓把风送向相反方向。看清风向，借下层石台稳住落点，再跳向轮顶。',
      intro:'水往低处流，河岸的水轮偏往高处送水。', outro:'轮子停了。河底拖出一条缆绳，绳子另一头还在向山里走。',
      route:'石55 桥125 岭225 石110 桥95 岭205 桥250 石85 桥155 岭265 石140 桥215 石95',
      waves:[[1,'刀矛刀'],[4,'矛弓弓刀'],[8,'弓矛刀'],[11,'矛刀']], flags:[[2,'截西轮'],[9,'止东轮']],
      dangers:[[1,'风',0,-1],[5,'风',.8,1],[7,'潮',1.3],[8,'风',1.7,-1]],
      opening:'突挑返斩', turn:['突挑','返突','连刀斩'], advice:'突刺收尾会向上挑，落地后再出招。'
    },{
      title:'盐雪滩', enemy:'白衣秤使', hp:4300, scene:'salt', width:7990,
      objective:'过盐堤，找到缺口的秤砣',
      description:'滩上石台低矮，潮水会越过台面。沿盐垄走高处，压到弓手身旁再落地。',
      intro:'盐霜覆住滩头。有人拿着一杆秤，替每个过客称影子的分量。', outro:'秤砣缺的那一角，是一块沾着朱砂的铜活字。',
      route:'石45 石100 岭180 桥125 石65 岭120 岭230 岭145 石65 石115 岭215 桥140 石75 岭120',
      waves:[[1,'弓刀矛'],[5,'刀弓矛'],[8,'刀弓弓矛'],[12,'矛刀']], flags:[[6,'称盐'],[10,'取字']],
      dangers:[[1,'潮',1.2],[4,'潮',2.3],[7,'刺',.1],[9,'潮',.2],[12,'潮',2.1]],
      opening:'返浪斩连', turn:['返浪','斩退','浪连刀'], advice:'避开回身刀紧接的墨浪，近身诱出重斩。'
    },{
      title:'沉字书楼', enemy:'抄潮生', hp:4400, scene:'library', width:8140,
      objective:'沿三重书架，校对渡口旧册',
      description:'从书楼外檐跳到藏书台，逐层取下校印。两座高台间落墨密集，桥下也有路。',
      intro:'九排书架沉在水里。有人日夜不停地抄着同一页空白。', outro:'抄潮生揭下拓纸，背面密密排着九个渡口的名字。',
      route:'桥70 檐165 檐260 檐175 桥85 岭165 檐245 檐315 石135 桥95 檐185 檐285 岭180 桥95',
      waves:[[1,'刀矛弓'],[5,'矛弓刀'],[9,'弓矛弓'],[12,'刀矛']], flags:[[2,'校天印'],[7,'校水印'],[11,'校人印']],
      dangers:[[3,'墨',.3],[5,'墨',1.6],[8,'墨',2.7],[10,'刺',.6],[12,'墨',1.8]],
      opening:'浪挑连返', turn:['浪浪','挑返','连刀突'], advice:'双浪之间有间隔，用二段跳拖住落点。'
    },{
      title:'百索横江', enemy:'引纤将', hp:4500, scene:'cables', width:8320,
      objective:'翻纤道，卸下两端的锁扣',
      description:'长桥两端有逆风。穿过长矛阵再登锁台，踏着索桥间的山脊逼近引纤将。',
      intro:'纤夫松了手，粗缆却自己绷直了。', outro:'众人把绳索系回渡船。上游有人亮起一盏蓝灯。',
      route:'石70 桥155 桥185 岭275 石120 桥175 岭245 桥165 石80 岭155 桥245 岭320 桥190 桥125 石75',
      waves:[[1,'矛刀弓'],[5,'弓刀矛弓'],[9,'矛矛弓刀'],[13,'刀矛']], flags:[[3,'开南扣'],[11,'开北扣']],
      dangers:[[2,'风',1.7],[5,'刺',.7],[7,'风',.1,1],[10,'风',2.9],[13,'潮',1.4]],
      opening:'突连浪返', turn:['突返','连刀退','浪突斩'], advice:'躲过长突别急着回头，他会回身反斩。'
    },{
      title:'灯沉石窟', enemy:'守灯叟', hp:4620, scene:'cave', width:8540,
      objective:'点亮三盏石灯，进入旧河床',
      description:'石窟内有三道高脊。穿过潮头，在每道脊顶留下火种，最后一道落墨后是守灯台。',
      intro:'石窟内一灯一名。灯亮得越久，纸上的名字就越淡。', outro:'守灯叟递出最后一芯灯火。灯座上刻着两行小字，正是你们的名字。',
      route:'石55 岭165 岭265 石155 桥105 石190 岭290 岭185 桥120 石75 岭165 岭225 岭315 石160 桥100',
      waves:[[1,'弓矛刀'],[5,'刀矛弓矛'],[9,'刀弓刀'],[12,'弓刀矛']], flags:[[2,'点引灯'],[6,'点渡灯'],[12,'点归灯']],
      dangers:[[1,'墨',.6],[4,'潮',.4],[7,'墨',1.9],[9,'潮',1.5],[11,'刺',.2],[13,'墨',2.4]],
      opening:'挑斩浪突', turn:['挑斩','浪突','返连刀斩'], advice:'挑空接重斩，等刀落到地面再抢攻。'
    },{
      title:'万灯归渡', enemy:'司水录官', hp:4900, scene:'ferry', width:8920,
      objective:'解尽三道水闸，送最后一船回家',
      description:'走过倒流的芦滩、纸市与断索，连开三闸。在渡船靠岸前，迎战三式司水人。',
      intro:'最后一艘船泊在旧河床里。船上的人都在等司水人点名。', outro:'第一盏河灯顺水而去。两岸的人互相喊着名字，一个都没少。第二卷，完。',
      route:'石55 桥130 檐220 岭115 桥165 石105 檐190 檐270 石140 岭200 桥110 岭195 桥245 岭325 檐205 桥105',
      waves:[[1,'刀矛弓刀'],[5,'矛刀弓矛'],[9,'弓刀矛弓'],[13,'弓刀矛']], flags:[[2,'开汀闸'],[7,'开城闸'],[13,'开天闸']],
      dangers:[[1,'潮',0],[4,'风',1.7],[6,'墨',.5],[8,'刺',1.2],[10,'潮',2.6],[12,'风',.9,1],[14,'墨',2.1]],
      opening:'浪连挑突斩', turn:['浪返','突连刀','挑斩'], last:['浪突挑','返连刀斩','浪浪突斩'], advice:'末式有双浪追突。留一闪，穿过最后的重刀。'
    }
  ];
  const center=p=>Math.round((p.x1+p.x2)/2);
  function build(r,id) {
    const bossAt=r.width-1160, steps=r.route.split(' ');
    const space=(bossAt-410)/steps.length;
    const platforms=steps.map((s,i)=>{
      const x1=Math.round(410+space*i);
      return {id:r.scene+'-'+i,type:types[s[0]],x1,x2:x1+Math.round(space-(s[0]==='桥'?76:108)),z:Number(s.slice(1))};
    });
    platforms.push({id:r.scene+'-arena',type:'ridge',x1:bossAt+36,x2:r.width-58,z:86});
    const waves=r.waves.map(([i,group])=>({
      at:platforms[i].x1-40,
      enemies:Array.from(group,(kind,k)=>{
        const p=platforms[i+k];
        return {kind:guards[kind],x:center(p),z:p.z};
      })
    }));
    const gates=waves.slice(1).map((_,wave)=>({x:platforms[r.waves[wave+1][0]-1].x2+15,wave}));
    const checkpoints=r.flags.map(([i,label])=>({x:center(platforms[i]),z:platforms[i].z,label}));
    const hazards=r.dangers.map(([i,type,phase,dir=-1])=>{
      const p=platforms[i];
      return {id:r.scene+'-trap-'+i,type:traps[type],x1:p.x1+30,x2:p.x2-30,z:p.z,
        period:4.25+(i%3)*.34,telegraph:.82,active:type==='墨'?.42:.36,
        damage:type==='风'?0:13+(id>4?2:0),push:dir*165,phase};
    });
    return {title:r.title,enemy:r.enemy,scene:r.scene,hp:r.hp,width:r.width,bossAt,bossX:r.width-565,
      intro:r.intro,outro:r.outro,objective:r.objective,description:r.description,reward:r.title+' · '+(id===8?'万灯已归':id===17?'春信已至':id>8?'驿路已通':'水路已开'),
      ...(r.signals?{signals:r.signals,volley:r.volley}:{}),
      platforms,waves,gates,checkpoints,hazards,bossPlan:plan(r.opening),turn:r.turn.map(plan),
      last:r.last?.map(plan),finalBoss:!!r.last,advice:r.advice};
  }
  const levels=[...routes,...snow.routes].map(build);
  const rewards=[300,320,350,340,350,380,390,410,520,360,365,400,390,415,425,450,470,600].map((first,i)=>({first,repeat:60+i*3}));
  const gems=[100,110,130,125,140,155,155,170,210,130,140,165,155,165,180,185,195,240].map((first,i)=>({first,repeat:10+Math.floor(i/2)}));
  const characters={
    duchuan:{id:'duchuan',name:'渡川',acquisition:'free'},
    tingyu:{id:'tingyu',name:'听雨',acquisition:'rain-watch'},
    yanhui:{id:'yanhui',name:'雁回',acquisition:'free'},
    zhaoxue:{id:'zhaoxue',name:'照雪',acquisition:'wax-station'}
  };
  function cleared(save,n) {
    if(!Array.isArray(save?.cleared))return false;
    for(let i=0;i<n;i++)if(save.cleared[i]!==true)return false;
    return true;
  }
  function owns(save,key) {
    if(key==='duchuan'||key==='yanhui')return true;
    return key==='tingyu'?cleared(save,12):key==='zhaoxue'&&cleared(save,21);
  }
  function status(save,id) {
    if (!Number.isInteger(id) || id<9 || id>=9+levels.length) return {state:'unavailable',reason:'尚无此关'};
    if (save.cleared[id] && (id<18||cleared(save,id))) return {state:'cleared',reason:'已通关 · 可再次挑战'};
    if (id>=18 && !cleared(save,18)) return {state:'locked',reason:'通关前两卷后解锁'};
    if (!save.secondQualified) return {state:'locked',reason:'通关第一卷九关后解锁'};
    if (cleared(save,id)) return {state:'available',reason:'首领 · '+levels[id-9].enemy};
    return {state:'locked',reason:'通关第'+(id>=18?'三':'二')+'卷'+number(id-1)+'后解锁'};
  }
  function migrate(save,old) {
    const rank=(v,min,max)=>Number.isInteger(v)?Math.min(max,Math.max(min,v)):min;
    for (const id of Object.keys(characters)) {
      const data=old[id];
      save[id]={heroLevel:rank(data?.heroLevel,1,5),skills:{rise:rank(data?.skills?.rise,0,2),pierce:rank(data?.skills?.pierce,0,2)},ultLevel:rank(data?.ultLevel,0,2)};
    }
    if (owns(save,old.selectedCharacter)) save.selectedCharacter=old.selectedCharacter;
    save.scroll.selected=[1,2].includes(old.scroll?.selected)?old.scroll.selected:0;
    return save;
  }
  function install(Game) {
    snow.install(Game);
    const {choosePlan}=Game.prototype;
    Game.prototype.choosePlan=function(foe) {
      if (!foe.boss || !this.level.turn || !foe.phase2) return choosePlan.call(this,foe);
      const phase=foe.phase3&&this.level.last?3:2;
      const strings=phase===3?this.level.last:this.level.turn;
      const index=foe.patternPhase===phase?foe.patternIndex%strings.length:0;
      foe.patternPhase=phase;
      foe.patternIndex=(index+1)%strings.length;
      return strings[index].slice();
    };
  }
  const api={levels,terrain,titles,number,rewards,gems,characters,status,migrate,owns,cleared,install};
  function freeze(value) {
    if (value && typeof value==='object') {Object.values(value).forEach(freeze);Object.freeze(value);}
  }
  freeze(api);
  if (typeof module==='object' && module.exports) module.exports=api;
  else Object.defineProperty(root,'InkRiverRoad',{value:api});
})(globalThis);
