/* 卷三 · 雪岭回书。路旗记地势，风哨和弩机用独立时序，均以关卡时钟为准。 */
(function(root) {
  'use strict';
  const routes=[
    {
      title:'白沙雁字', enemy:'折翎校尉', scene:'delta', hp:4130, width:7610, terrain:3,
      objective:'登芦台，取回飞过渡口的信',
      description:'跟上雁回的蓝羽箭。朱线亮起后，敌弩会沿台面射来。跳过箭锋，或用普攻将它截下。',
      intro:'九座渡口通船的第三日，水上来了一支箭。箭尾绑着一封盖了九道退印的信。',
      outro:'信封上写着「石鼓村，留给开门的人」。渡口的舆图上没有这个村。',
      route:'石65 桥120 岭205 桥145 石65 檐145 桥225 岭135 石65 桥165 岭245 檐145 桥75',
      waves:[[1,'刀矛弓'],[5,'刀弓矛'],[9,'矛刀弓刀']], flags:[[2,'拔雁翎'],[10,'揭退印']],
      dangers:[[3,'潮',.4],[7,'风',1.75,-1],[11,'潮',2.8]],
      signals:[[2,'弩',.3],[6,'弩',1.4],[10,'弩',2.6]],
      opening:'突退浪连',turn:['突退浪','连刀返','浪挑退'],volley:'左',
      advice:'弩机亮线时收手。用起跳越过箭头，等校尉的突刺落空再追。'
    },{
      title:'涧底悬邮', enemy:'缚索翁', scene:'ravine', hp:4260, width:7890, terrain:6,
      objective:'循线过涧，放下两只旧邮筒',
      description:'山涧上方留着断索。踩进青色风哨后跳起，气流会多托你一程。高台前留好二段跳。',
      intro:'山下的邮筒还在晃。山上的那一只，已经冻在半道。',
      outro:'两只木筒合到一起，筒底的刻痕连成一条沿山北上的小路。',
      route:'桥65 岭155 桥255 檐170 石55 桥120 岭230 桥320 桥210 石90 檐190 岭280 桥145 石80',
      waves:[[1,'矛弓刀'],[5,'弓矛刀'],[9,'刀弓刀矛']], flags:[[2,'解下筒'],[7,'落上筒'],[11,'拓路引']],
      dangers:[[3,'风',.5,1],[8,'墨',1.4],[12,'刺',.9]],
      signals:[[1,'风',0],[6,'风',0],[8,'弩',1.7,1],[10,'风',0]],
      opening:'挑突连刀',turn:['挑退突','连返斩','浪连刀退'],volley:'右',
      advice:'别在挑锋上方滞空。绕到背后，逼他交出回身刀。'
    },{
      title:'封蜡旧驿', enemy:'执封人', scene:'wax', hp:4350, width:8080, terrain:1,
      objective:'翻过旧驿三重檐，辨清两枚印',
      description:'金环挂在后檐最高处。弩机一左一右，先从屋檐下穿过，再借风哨上楼。',
      intro:'驿门里坐着一个磨环的姑娘。她说，第九道退印是她亲手盖的。',
      outro:'照雪敲开封蜡。两枚印里，一枚要人回家，另一枚叫人千万别回。',
      route:'石85 檐175 檐255 岭150 桥80 檐165 檐270 桥175 石65 桥160 檐250 岭335 檐185 桥90',
      waves:[[1,'刀矛弓'],[4,'弓刀矛弓'],[8,'刀矛弓'],[11,'刀矛刀']],flags:[[2,'取驿印'],[6,'借火鉴蜡'],[11,'摘双环']],
      dangers:[[1,'墨',.7],[5,'刺',2.3],[8,'风',1,1],[12,'墨',1.4]],
      signals:[[3,'弩',1.15,1],[6,'弩',2.6],[9,'风',0],[11,'弩',.26,1]],
      opening:'返突浪退',turn:['返退突','连挑返','浪斩退'],volley:'左右',
      advice:'退步是下一招的起势。穿过墨浪贴身，别追着回身刀走。'
    },{
      title:'千尺风筝', enemy:'放鸢师', scene:'kites', hp:4430, width:8210, terrain:4,
      objective:'借三处风哨，收下探山的纸鸢',
      description:'同色的尾带指向下一处风口。从岭边起跳，越过逆风再折回来取线轮。小心飞过山坳的弩箭。',
      intro:'照雪把退信系在纸鸢上。纸鸢刚升到云里，忽然有人在那头拉线。',
      outro:'纸鸢带回一把新刨的木花。风里有股熟栗子的气味。',
      route:'石60 桥120 岭235 檐310 桥175 石85 岭170 桥285 岭180 桥120 檐200 岭295 桥210 岭120 石65',
      waves:[[1,'弓刀矛'],[5,'矛弓弓刀'],[9,'刀弓矛刀'],[13,'矛刀']],flags:[[3,'松尾绳'],[7,'收线轮'],[11,'接纸鸢']],
      dangers:[[2,'风',1.3,1],[4,'墨',.3],[8,'风',1.9,-1],[10,'刺',2.9],[12,'风',0,1]],
      signals:[[1,'风',0],[4,'弩',1],[6,'风',0],[9,'弩',2.15],[10,'风',0]],
      opening:'浪突浪挑',turn:['突浪挑','连刀斩退','浪退返'],volley:'左左右',
      advice:'低处看清朱线，高处留意挑斩。弩箭和墨浪可以一跳越过。'
    },{
      title:'铜炉留火', enemy:'熄烽匠', scene:'forge', hp:4560, width:8320, terrain:7,
      objective:'入炉房，依次找齐三枚旧门钉',
      description:'两层炉道重叠。尽量在退潮的空档登上炉脊，遇朱线可以截箭补充彩墨。',
      intro:'九口炉子都冷了。只有一枚铜钉，搁在雪里还在冒热气。',
      outro:'铜钉背后铸着小小的字。石鼓村三十七户，已迁至北坡。',
      route:'石75 岭165 桥120 岭235 石115 檐205 桥290 岭125 石50 岭160 岭240 檐155 桥255 石120 桥65',
      waves:[[1,'刀弓矛刀'],[5,'矛矛弓'],[8,'刀弓矛刀'],[12,'弓刀矛']],flags:[[3,'取一钉'],[6,'取二钉'],[12,'取三钉']],
      dangers:[[1,'刺',.5],[4,'墨',1.8],[7,'潮',2.6],[9,'刺',1.6],[11,'墨',.25],[13,'潮',1.4]],
      signals:[[3,'弩',1.2],[5,'风',0],[7,'弩',.35,1],[10,'弩',1.84],[12,'弩',.2,1]],
      opening:'斩退挑突',turn:['斩浪突','返斩挑','突连刀退'],volley:'右左左',
      advice:'重刀落下后有一拍喘息。等第二道朱线灭了再起长招。'
    },{
      title:'空村石鼓', enemy:'守门偶', scene:'drums', hp:4680, width:8510, terrain:5,
      objective:'循着搬家的脚印，叩响三面石鼓',
      description:'两道弩线夹着村中街道。第一段可走低处，过街后从风哨升到屋脊。石鼓在旧门旁。',
      intro:'石鼓村的门都敞开着。每一扇门后面，都斜撑着一张小凳。',
      outro:'第三声鼓响过，凳子底下落出一封回信。信角画了一只只剩三条腿的小狗。',
      route:'桥85 檐180 岭265 石110 檐160 桥95 岭210 檐305 桥190 石100 檐190 岭290 石140 桥225 檐125',
      waves:[[1,'矛弓刀矛'],[5,'刀弓刀弓'],[9,'弓刀矛'],[12,'弓矛刀']], flags:[[2,'叩头鼓'],[7,'叩二鼓'],[13,'叩归鼓']],
      dangers:[[1,'刺',1.55],[4,'墨',.8],[6,'风',2.6,-1],[9,'潮',1.25],[11,'墨',1.68],[14,'刺',.58]],
      signals:[[2,'弩',.82],[4,'弩',2.1,1],[6,'风',0],[8,'弩',2.47],[10,'风',0],[13,'弩',1.1,1]],
      opening:'浪返退突斩',turn:['浪返挑','退连刀突','浪斩浪'],volley:'左右右',
      advice:'守门偶的重斩之后还有一道墨浪。用二段跳再落回它身边。'
    },{
      title:'断桥背雪', enemy:'凿冰客', scene:'ice', hp:4790, width:8640, terrain:4,
      objective:'穿冰河，找到刻在桥底的北路',
      description:'冰面高低交替。桥面有落墨，桥下藏着刀客。留一次闪步穿过两道相向的弩线。',
      intro:'旧桥塌了。厚冰之下，那根替人探路的竹杖还在一下一下敲着桥底。',
      outro:'凿冰客从冰里捞出一块门板。板上钉着三十七枚门牌，全朝着北。',
      route:'石65 桥145 桥225 岭130 石85 桥195 岭285 石120 桥80 岭175 桥270 岭165 桥240 岭325 石155 桥70',
      waves:[[1,'弓矛刀弓'],[5,'矛弓矛刀'],[9,'刀矛弓刀'],[13,'矛刀弓']],flags:[[2,'探冰'],[6,'取竹杖'],[10,'引渡'],[13,'拾门牌']],
      dangers:[[1,'潮',.4],[4,'风',1.83],[5,'墨',2.61],[8,'潮',1.45],[11,'墨',.9],[14,'潮',2.84]],
      signals:[[2,'弩',1.35],[3,'弩',2.94,1],[5,'风',0],[8,'弩',.5,1],[10,'弩',2.27],[12,'风',0],[14,'弩',1.7]],
      opening:'突挑退浪斩',turn:['突退浪突','挑斩返','返浪退'],volley:'右左右左',
      advice:'凿冰客会两次突进。第一刀落空后先忍一拍，避开追击再斩。'
    },{
      title:'北坡长夜', enemy:'提炉夫人', scene:'braziers', hp:4910, width:8870, terrain:7,
      objective:'举火过雪坡，引三十七家来应门',
      description:'三座烽台藏在风雪中。借风哨落上高台，循火盆往上走。背后有弩，留意线头的箭纹。',
      intro:'北坡的第一户人家点亮了窗子。门口蹲着一条花狗，左前脚空空荡荡。',
      outro:'门板装上门框，一推就响。三十七户都到了。来接信的，却是那条花狗。',
      route:'石60 岭135 檐235 桥160 石90 岭185 桥275 岭350 桥170 檐100 岭195 檐285 桥155 岭230 檐320 石150',
      waves:[[1,'刀矛弓弓'],[5,'弓刀矛刀'],[9,'矛弓弓刀'],[13,'矛弓刀']],flags:[[2,'点松明'],[7,'举风炉'],[14,'燃归烽']],
      dangers:[[1,'风',.5,1],[3,'刺',2.2],[5,'墨',1.1],[8,'风',1.5],[9,'墨',2.3],[12,'潮',.6],[15,'风',.94]],
      signals:[[2,'弩',.8,1],[4,'弩',1.75],[6,'风',0],[7,'弩',1.35],[10,'风',0],[11,'弩',2.6,1],[13,'风',0],[14,'弩',.75]],
      opening:'挑连刀突返',turn:['连刀返挑','浪退斩','突浪浪'],volley:'右右左',
      advice:'提炉夫人短连刀后会回身挑空。闪过两次墨浪，等她收刀。'
    },{
      title:'春信开门', enemy:'旧驿丞', scene:'thaw', hp:5250, width:9140, terrain:3,
      objective:'携信上山，推开石鼓村的新门',
      description:'旧路最后四处印记分落在桥、檐、岭、驿门上。驿丞末式左右弩机轮转，跳起或迎箭出刀。',
      intro:'那条花狗把信叼到山顶。门边的人把手放在门闩上，迟迟不肯拉开。',
      outro:'新门开了。谁家炊烟先升起，谁就往下一户送一碗热汤。第三卷，完。',
      route:'石65 桥160 檐255 岭135 石80 桥165 檐250 岭335 桥175 石95 岭200 桥275 檐140 桥215 岭315 檐195 石90',
      waves:[[1,'刀矛弓刀'],[5,'弓刀矛弓'],[9,'矛弓矛刀'],[13,'刀矛弓刀']],flags:[[1,'收桥印'],[6,'收檐印'],[11,'收岭印'],[14,'叩新门']],
      dangers:[[2,'潮',1.3],[4,'刺',.75],[5,'风',.48,1],[8,'墨',1.7],[9,'潮',2.15],[12,'风',.37],[13,'墨',2.8],[15,'刺',1.32]],
      signals:[[1,'弩',1.32],[3,'弩',2.45,1],[5,'风',0],[7,'弩',.72],[10,'风',0],[11,'弩',2.41,1],[13,'风',0],[14,'弩',.2],[15,'弩',1.65,1]],
      opening:'连突浪挑返',turn:['浪突返','退挑连刀','浪斩突'],last:['返浪突斩','挑退浪浪','连刀突返斩'],volley:'左右左右',
      advice:'旧驿丞收刀时会引弩机齐鸣。抢在朱线亮满前贴近，最后的回身斩用闪步穿过。'
    }
  ];
  // An arrow has one continuous swept interval even if the renderer skips
  // a frame. A telegraph starts before the bolt exists. Resolve it once.
  function lane(x1,x2,z,dir,startsAt=0,period=5.8) {
    return {kind:'bolt',x1,x2,z,dir,startsAt,period,warning:.98,
      duration:(x2-x1)/770,phase:'idle',progress:0,spent:-1};
  }
  function prepare(level) {
    const signs=level.signals.map(([index,kind,offset,dir=-1])=>{
      const p=level.platforms[index];
      if(kind==='风')return {kind:'lift',x1:p.x1,x2:p.x2,z:p.z,phase:'open'};
      return lane(p.x1-52,p.x2+52,p.z,dir,offset,5.1+(index%3)*.4);
    });
    return {signs,arena:null,volleyIndex:0,nextAt:0,intercepts:0};
  }
  function updateBolt(game,shot,dt,moves) {
    const clock=game.time-shot.startsAt;
    if(clock<0)return;
    const cycle=Math.floor(clock/shot.period);
    const elapsed=clock-cycle*shot.period;
    const age=elapsed-shot.warning, limit=shot.duration;
    shot.phase=shot.spent===cycle||age>=limit?'idle':age<0?'warning':'flying';
    shot.progress=age<0?elapsed/shot.warning:Math.min(1,age/limit);
    const p=game.player;
    if(shot.phase!=='flying')return;
    const start=shot.dir>0?shot.x1:shot.x2;
    shot.x=start+shot.dir*shot.progress*(shot.x2-shot.x1);
    if(p.z<shot.z-37||p.z>shot.z+42||p.x<shot.x1-24||p.x>shot.x2+24)return;
    const move=moves[p.action];
    const cut=move?.kind==='light'&&p.actionTime>=move.hit[0]-.04&&p.actionTime<move.hit[1]+.055;
    const gap=(shot.x-p.x)*shot.dir;
    if(cut && gap>=-88 && gap<=30) {
      shot.spent=cycle;shot.phase='idle';
      game.snow.intercepts++;
      game.energy=Math.min(100,game.energy+8);
      game.fx('perfect',shot.x,game.world.groundY-shot.z-42,.36,{});
      game.emit('perfectDodge');
    } else if(gap>=-15 && gap<=15+dt*770 && p.invulnerable<=0) {
      shot.spent=cycle;shot.phase='idle';
      game.hurtPlayer(15,{x:p.x-30*shot.dir},{push:155,heavy:false});
    }
  }
  // Starting inside a wind column reduces gravity on the upward arc only.
  // Use the same fixed platform and start-of-step X for physics and validation.
  function gravity(id,p,x=p.x) {
    if(p.vz<=0)return 2050;
    if(id<18||p.action!=='air')return 1500;
    const level=root.InkRiverRoad.levels[id-9];
    const lift=level.signals.some(([i,type])=>{
      if(type!=='风')return false;
      const step=level.platforms[i];
      return step.x1<=x&&x<=step.x2&&p.z>=step.z-6&&p.z<step.z+98;
    });
    return lift?510:1500;
  }
  function update(game,dt,moves) {
    const {snow,player:p,level}=game;
    if(!snow||game.state!=='playing')return;
    for(const s of snow.signs) {
      if(s.kind==='bolt')updateBolt(game,s,dt,moves);
    }
    const boss=game.enemies.find(e=>e.boss&&e.hp>0);
    if(!boss?.phase2){snow.arena=null;return;}
    if(game.time>=snow.nextAt) {
      const signal=level.volley[snow.volleyIndex++%level.volley.length];
      const z=p.z>62?86:0;
      snow.arena=lane(level.bossAt,level.width-44,z,signal==='左'?1:-1,game.time,9);
      snow.nextAt=game.time+(boss.phase3?4.05:5.9);
    }
    if(snow.arena)updateBolt(game,snow.arena,dt,moves);
  }
  const installed=new WeakSet();
  function install(Game) {
    if(installed.has(Game))return;
    installed.add(Game);
    const proto=Game.prototype,{loadLevel,updateHazards}=proto;
    proto.loadLevel=function(...args) {
      const result=loadLevel.apply(this,args);
      if(result!==false)this.snow=this.level?.signals?prepare(this.level):null;
      return result;
    };
    proto.updateHazards=function(dt) {
      updateHazards.call(this,dt);
      if(this.snow)update(this,dt,Game.MOVES);
    };
  }
  const api={routes,install,gravity};
  if(typeof module==='object'&&module.exports)module.exports=api;
  else Object.defineProperty(root,'InkSnowPass',{value:Object.freeze(api)});
})(globalThis);
