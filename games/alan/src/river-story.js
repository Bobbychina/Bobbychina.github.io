/* 演出里的道具会随剧情推进。每一镜都能单独在预览页回放。 */
(function (root) {
  'use strict';
  const script=[
    ['河灯为什么逆着水流？',[
      ['旁白','归墨台下，两人把红绳系上河灯。灯绕了半圈，又撞回脚边。','landscape','approach'],
      ['同行者','灯里还有张纸。写的是我家的门牌，可村名去哪儿了？','lamp','listen'],
      ['渡川','篙子探不到底。先上桅顶取旗，我去拦住那艘空船。','duchuan','depart']
    ],[
      ['撑篙客','别再往前撑了。我送了一辈子船，今早竟找不到对岸。','boss','release'],
      ['同行者','灯底这三道划痕，正好对得上船舷。最上面那道，离水还差半尺。','lamp','reveal'],
      ['行者','有船卸掉了整船的货。去上游的纸市问问，昨夜卖了多少船票。','hero','depart']
    ]],
    ['谁取走了乘客的姓名？',[
      ['旁白','风一吹，纸人排着队往檐下走。每只手里都捏着一张半票。','landscape','approach'],
      ['裁影娘','一半留给过河的人，一半交给我。兑上了，才能下船。','ticket','seize'],
      ['同行者','你剪的是同一张。看，连缺的那颗牙都一样。','companion','reveal']
    ],[
      ['裁影娘','客人都走了，影子还在船上。有人拿走了票根上的字。','boss','release'],
      ['行者','把这两半拼起来……一张票怎么能盖五道更印？','ticket','join'],
      ['同行者','纸还是湿的。最后一印才落，去更楼。','landscape','depart']
    ]],
    ['第五声更响去了哪里？',[
      ['旁白','雨巷深处，梆子敲到第四下。更夫抬起手，第五下却没落地。','landscape','listen'],
      ['听雨','我把那一声接在伞里了。你听，里头还有人喊船。','tingyu','reveal'],
      ['巡夜更夫','别开伞！再响一次，水碓就要换向了。','boss','seize']
    ],[
      ['听雨','听清了，是九个渡口在报数。缺一声，那艘船就靠不了岸。','tingyu','listen'],
      ['同行者','把绳子系在伞骨上。我们在岸上拉，你把声音送到水里。','cord','join'],
      ['旁白','第五声更响穿过长街。水轮倒转，听雨跟着红绳走进了雨里。','landscape','depart']
    ]],
    ['为什么逆转的水轮不能直接停下？',[
      ['渡川','风从两个方向来。西轮抽水，东轮却在往河心灌。','duchuan','approach'],
      ['辘轳师','一根木楔管两座轮子。拔早了，下面好几户人家都得淹。','boss','resist'],
      ['行者','我登西轮，你去东边。等红绳绷紧，再一起拔。','cord','join']
    ],[
      ['旁白','木楔同时落地。河水矮了三尺，水里的屋脊变成了一排盐垄。','landscape','release'],
      ['同行者','纤绳还在走。挨着绳头的盐都是黑的，像刚蘸过墨。','cord','reveal'],
      ['渡川','沿绳走。盐滩上有杆老秤，秤砣落地，十里都听得见。','duchuan','depart']
    ]],
    ['一枚铜字有多重？',[
      ['旁白','日头照着盐滩，白得像雪。秤盘里空无一物，秤杆却高高翘起。','landscape','approach'],
      ['白衣秤使','上船一人，卸字一枚。这是司水人立的老规矩。','boss','seize'],
      ['同行者','把秤砣翻过来。底下那个方口，大小正好能嵌一枚字。','type','reveal']
    ],[
      ['白衣秤使','我只管船别超重。可他们一趟趟卸字，船怎么越来越沉了？','boss','listen'],
      ['行者','这个「渡」字是反的。拿张纸来，一印就能认。','type','join'],
      ['同行者','沉字楼的朱砂遇盐会泛青。这枚字刚从楼里拿出来。','landscape','depart']
    ]],
    ['空白的簿子上还剩什么？',[
      ['旁白','笔尖擦过纸面，一声接一声。抄潮生的案上已摞了半屋白纸。','landscape','listen'],
      ['抄潮生','我每天照着水上的倒影抄。等到天亮，一个字也留不住。','boss','resist'],
      ['行者','别蘸墨了。把纸盖在旧册上，我去取三方校印。','type','approach']
    ],[
      ['同行者','用炭侧着擦。瞧，笔划压下去的凹痕还在。','ledger','reveal'],
      ['抄潮生','纸上有九个地名。东边是芦汀，西边是……我记起来了，我也在那儿下过船。','boss','release'],
      ['听雨','先把地名送回去。纤夫们知道该往哪儿拉了。','tingyu','depart']
    ]],
    ['纤绳另一头拴着什么？',[
      ['旁白','第一声渡名喊过江面，百条粗缆同时升起。南北两只锁扣一齐陷进石壁。','landscape','approach'],
      ['引纤将','退后！绳上还有人，谁也不许断索。','boss','resist'],
      ['行者','我来卸扣。借你的肩膀，替我多扛一会儿。','cord','join']
    ],[
      ['旁白','缆绳落水。几双冻得发白的手从船边伸出来，牢牢攥住了它。','cord','release'],
      ['渡川','船找得到岸了，怎么没人肯下船？','duchuan','listen'],
      ['同行者','有人在石窟里点了一盏蓝灯。灯每亮一下，船上就少一道影子。','lamp','reveal']
    ]],
    ['守住一盏灯，要烧掉多少个名字？',[
      ['守灯叟','每盏灯下都有名字。点着了，他们才看得见回家的路。','boss','listen'],
      ['听雨','灯油里掺了墨。你再烧一会儿，这个人就连自己姓什么也不知道了。','lamp','reveal'],
      ['同行者','把引灯、渡灯、归灯分开点。最后一盏留给我。','companion','approach']
    ],[
      ['守灯叟','我守了四十年，没敢灭过一盏。你们拿什么替他们照路？','boss','release'],
      ['同行者','用人声。让两岸的人念出旧册上的地名，叫家里人来接。','ledger','join'],
      ['行者','最底下这两行是咱俩的名字。走，该把这一船人接回去了。','hero','depart']
    ]],
    ['最后一个下船的人是谁？',[
      ['旁白','最后一艘船搁在旧河床。三道闸门之后，司水人捧着一册空白的名簿。','landscape','approach'],
      ['司水录官','船上若少一个人，我就不能放行。可这最后一笔，我已经点了四十年。','boss','resist'],
      ['同行者','你每回点名都站在船头。最后还留在船上的那个人，是你。','ledger','reveal'],
      ['行者','开闸。等水托起船身，我来接你。','hero','join']
    ],[
      ['旁白','第一道闸放水，第二道闸放船。最后一道闸打开时，两岸的人喊起了渡名。','landscape','release'],
      ['司水录官','芦汀渡……到了。劳驾，谁替我搭一把跳板？','boss','join'],
      ['同行者','红绳还够长。你拉那头，我拉这头。','cord','join'],
      ['旁白','最后一个人踏上岸。河灯晃了晃，头一回顺着水，向远处去了。','lamp','depart']
    ]]
  ];
  const north=typeof module==='object'&&module.exports?require('./snow-story.js'):root.InkSnowScript;
  const episodes=script.concat(north);
  function shots(rows) {
    return rows.map(([speaker,text,focus,action])=>({
      speaker,text,focus,action,
      camera:focus==='landscape'?'wide':['cord','lamp','ledger','ticket','type','letter','map','tube','keys','seal','kite','nails','stool','plank','dog'].includes(focus)?'close':'medium',
      duration:Math.min(7.5,Math.max(5,Math.round((text.length*.15+1.75)*2)/2))
    }));
  }
  function create(road) {
    return road.levels.map(({title,enemy,objective,scene},i)=>({
      id:i+9,title,enemy,objective,scene,dramaticQuestion:episodes[i][0],
      intro:shots(episodes[i][1]),outro:shots(episodes[i][2])
    }));
  }
  if(typeof module==='object' && module.exports) module.exports=create(require('./river-road.js'));
  else root.InkStoryContent.chapters.push(...create(root.InkRiverRoad));
})(globalThis);
