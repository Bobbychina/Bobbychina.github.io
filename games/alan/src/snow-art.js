/* 雪岭回书。景物按远山、屋脊、近景三层移动。关卡和分镜共享同一套笔触。 */
(function(root){
  'use strict';
  const {sin,cos,PI}=Math,TAU=2*PI;
  const ink='#28343b', ice='#7197a4', pale='#f5f5e9', paper='#efe2c9', vermilion='#a83826';
  const wood='#674338', blue='#27516e', ochre='#bc7533', gilt='#e9bd71';
  const seasons=[
    ['#aec7cc','#e2e0c8','#c85032'],['#b9cbd1','#d4e1df','#ab503b'],
    ['#d7bfb2','#ffe0b3','#b63e26'],['#77a8ba','#f5e3c4','#d87350'],
    ['#56474a','#efbc91','#feac59'],['#aabbc2','#e9e9d8','#98604a'],
    ['#81b5c9','#edf3ec','#f5f1da'],['#323956','#d5bdac','#ffe7ba'],
    ['#efc6ab','#ffebbf','#c64228']
  ];
  function line(c,tone,w,...pts) {
    c.beginPath();c.moveTo(...pts[0]);for(const v of pts.slice(1))c.lineTo(...v);
    c.strokeStyle=tone;c.lineWidth=w;c.stroke();
  }
  function shape(c,tone,...pts) {
    c.beginPath();c.moveTo(...pts[0]);for(const v of pts.slice(1))c.lineTo(...v);
    c.closePath();c.fillStyle=tone;c.fill();
  }
  function oval(c,tone,x,y,rx,ry=rx,a=0) {
    c.beginPath();c.ellipse(x,y,rx,ry,a,0,TAU);c.fillStyle=tone;c.fill();
  }
  function rim(c,tone,x,y,r,w=2) {
    c.beginPath();c.arc(x,y,r,0,TAU);c.strokeStyle=tone;c.lineWidth=w;c.stroke();
  }
  function place(c,x,y,k,draw,rotation=0) {
    c.save();c.translate(x,y);c.rotate(rotation);c.scale(k,k);draw();c.restore();
  }
  function halo(c,x,y,r,color) {
    // The same lamp and firelight appear dozens of times per frame.
    const light=stamp('glow-'+color,192,192,b=>{
      const wash=b.createRadialGradient(96,96,0,96,96,96);
      wash.addColorStop(0,color);wash.addColorStop(1,'rgba(255,192,108,0)');
      b.fillStyle=wash;b.fillRect(0,0,192,192);
    });
    c.drawImage(light,x-r,y-r,r*2,r*2);
  }
  function roof(c,x,y,r) {
    shape(c,ink,[x-r-14,y-16],[x-r*.6,y-20],[x-10,y-52],[x+12,y-52],[x+r*.7,y-21],[x+r+9,y-17],[x+r-4,y-5],[x+r*.72,y],[x-r*.76,y]);
    shape(c,pale,[x-r-11,y-15],[x-r*.6,y-24],[x-11,y-55],[x+13,y-55],[x+r*.72,y-25],[x+r+6,y-16],[x+r*.52,y-21],[x+15,y-44],[x-6,y-41],[x-r*.55,y-13]);
    line(c,wood,5,[x-r*.71,y+3],[x+r*.71,y+3]);
    for(let j=-6;j<=6;j++)line(c,'#95a9a9',1.5,[x+j*r*.091,y-16-Math.abs(6-Math.abs(j))*1.3],[x+j*r*.135,y-5]);
    for(const sign of [-1,1]){
      line(c,ink,2,[x+sign*(r+8),y-17],[x+sign*(r+12),y-27]);
      oval(c,gilt,x+sign*(r+12),y-28,2.8);
    }
  }
  function lantern(c,x,y,t,k=1,phase=x) {
    const lamp=stamp('lamp',148,148,c=>{
      c.scale(2,2);c.translate(37,5);
      c.lineCap='round';
      line(c,ink,1.4,[0,0],[0,24]);halo(c,0,32,36,'#edc374');
      oval(c,vermilion,0,32,11.2,15.5);
      oval(c,'#f48047',0,32,7.4,14);oval(c,'#ffce73',0,32,3.2,14);
      for(const y of [18,46])line(c,wood,3,[-6,y],[6,y]);
      line(c,vermilion,2,[0,47],[0,61]);oval(c,gilt,0,51,2);
    });
    place(c,x,y,k,()=>c.drawImage(lamp,-37,-5,74,74),.11*sin(t*2+phase*.6));
  }
  function house(c,x,y,k,t,lit,doors=true) {
    const building=stamp('house-'+lit+'-'+doors,396,324,c=>{
      c.scale(1.5,1.5);c.translate(132,187);
      c.lineJoin=c.lineCap='round';
      shape(c,'#ac9783',[-82,-124],[82,-124],[81,0],[-82,0]);
      shape(c,'#ded6be',[-47,-114],[74,-114],[77,-18],[-56,-6]);
      for(let i=-2;i<=2;i++)line(c,wood,7,[40*i,-133],[40*i,0]);
      for(let i=0;i<4;i++){
        const wx=-76+40*i;
        c.fillStyle=lit?'#eebf72':'#576164';c.fillRect(wx,-90,32,45);
        for(let j=0;j<3;j++)line(c,wood,2,[wx+6+j*10,-90],[wx+6+j*10,-45]);
        line(c,wood,2,[wx,-75],[wx+31,-75]);
      }
      if(doors) {
        c.fillStyle=lit?'#ffe5a1':ink;c.fillRect(-23,-99,46,99);
        if(lit)halo(c,0,-41,66,'#fff0a7');
        line(c,wood,5,[-24,0],[-24,-101],[24,-101],[24,0]);
      }
      roof(c,0,-121,106);
    });
    c.drawImage(building,x-132*k,y-187*k,264*k,216*k);
    if(lit)for(const side of [-1,1])lantern(c,x+side*74*k,y-118*k,t,.78*k,side*74);
  }
  // Paint the ridges and needles once. Only their parallax changes on a
  // moving camera. A local seed keeps scenery out of the combat RNG stream.
  const washes=new Map();
  function stamp(key,width,height,paint) {
    if(washes.has(key))return washes.get(key);
    const canvas=document.createElement('canvas');
    canvas.width=width;canvas.height=height;
    let seed=81493+(typeof key==='number'?key*907:0);
    const rng=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    paint(canvas.getContext('2d'),rng);
    washes.set(key,canvas);
    return canvas;
  }
  function peak(n,night) {
    const id=((n%6)+6)%6+(night?6:0);
    return stamp(id,666,461,(c,r)=>{
      c.lineCap='round';
      const crest=285+r()*85,fall=.73+r()*.21, strip=[];
      let stipple=0;
      for(let x=0;x<666;x+=2) {
        const dx=x-crest, side=dx<0?-1:1;
        const rise=Math.abs(dx)*(.88+side*.12)+39*Math.sin(dx*.029+n)*Math.min(1,Math.abs(dx/60));
        const y=28+rise*1.06+9*sin(x*.079)+4*sin(x*.147)+7*sin(x*.28+n);
        stipple=(stipple+(r()-.51)*8)*.75;
        strip.push([x,y+stipple+Math.pow(r(),3)*6]);
      }
      const wash=c.createLinearGradient(0,27,0,399);
      wash.addColorStop(0,night?'#172c40a8':'#38515e85');
      wash.addColorStop(.62,night?'#35485969':'#71878e5a');
      wash.addColorStop(1,'#8d989300');
      c.save();
      shape(c,wash,[0,460],...strip,[666,460]);c.clip();
      // Broken brushwork follows the ledges down the mountain, leaving
      // slivers of paper in the valleys and a ragged line of snow on top.
      for(const [x,y] of strip) {
        if(y>348)continue;
        const d=x<crest?-1:1;
        const depth=10+Math.cos(x*.092)*9+r()*29;
        const spread=(.22+r()*.61)*d;
        const h=28+r()*(345-y)*fall;
        line(c,'rgba(42,63,71,'+(.016+r()*.086)+')',1+r()*9,
          [x,y+1],[x+spread*h*.32,y+h*.53],[x+spread*h,y+h]);
        line(c,'rgba(252,252,239,'+(.14+r()*.49)+')',.9+r()*4,
          [x,y-2],[x+spread*depth*.35,y+depth*.56],[x+d*depth*.44,y+depth]);
        for(let j=0;j<5;j++) {
          const h1=r()*h+depth;
          oval(c,j%2?'#fbfbeb48':'#31404b33',x+spread*h1*.72,y+h1,.45+r()*.75,1.3+r()*5,-spread);
        }
      }
      for(let j=0;j<57;j++) {
        const start=strip[40+Math.floor(r()*250)],d=r()>.5?1:-1;
        let x=start[0],y=start[1]+r()*40;
        const edge=[[x,y]];
        for(let k=0;k<10;k++){
          x+=d*r()*10+sin(k*.5)*6;y+=7+r()*11;
          edge.push([x,y]);
        }
        line(c,j%3?'#2f424d26':'#fdf9ec96',.62+r()*1.48,...edge);
        if(j%4===0)line(c,'#eef3e745',r()*7+2,...edge.slice(0,4));
      }
      c.restore();
      // Overlapping washes should taper into the neighbouring valley.
      const edge=c.createLinearGradient(0,0,666,0);
      edge.addColorStop(0,'#0000');edge.addColorStop(.13,'#000');
      edge.addColorStop(.87,'#000');edge.addColorStop(1,'#0000');
      c.globalCompositeOperation='destination-in';
      c.fillStyle=edge;c.fillRect(0,0,666,461);
    });
  }
  function pine(c,x,y,k,t) {
    const id=20+Math.abs(Math.floor(y+k*10)%3);
    const tree=stamp(id,255,261,(b,r)=>{
      const twig='#2e453e', snow='#ecf0e3';
      b.lineCap='round';
      b.translate(127,254);
      shape(b,ink,[-8,2],[-10,-36],[4,-116],[-3,-189],[1,-214],[6,-133],[2,-54],[7,0]);
      line(b,'#7b7560',2,[2,0],[-6,-48],[4,-118]);
      for(let i=0;i<14;i++){
        const d=i%2?1:-1, a=(74-i*4+r()*15)*d, h=-39-i*12;
        line(b,twig,3.2,[0,h],[a*.44,h-5],[a*.6,h-18],[a,h-20]);
        for(let j=0;j<9;j++){
          const u=j/8,px=a*(u*.8+.29),py=h-15-u*6-r()*14;
          line(b,twig,1.4,[px,py],[px-d*14,h-15]);
          for(let m=0;m<21;m++) {
            const dx=r()*28-14,dy=r()*9;
            line(b,m%5?'#23393296':'#162c2370',r()*1.8+.5,
              [px+dx*.45,py+dy],[px+dx,py+dy-6],[px+dx+r()*4,py+dy-10]);
          }
          for(let m=0;m<3;m++)oval(b,snow,px+r()*10,py-9-r()*2,5+r()*7,1.2+r()*2,-.1*d);
        }
      }
    });
    c.drawImage(tree,x-101*k,y-203*k,204*k,209*k);
  }
  function bird(c,x,y,k,t) {
    const flap=sin(t*3)*6;
    place(c,x,y,k,()=>{
      shape(c,ink,[-25,-5+flap],[-8,-4+flap*.5],[0,1],[11,-9+flap],[27,-12+flap],[12,-6+flap],[1,5],[-9,-1+flap*.5]);
      line(c,ink,1.3,[-7,4],[7,2]);
    });
  }
  function kite(c,x,y,k,t) {
    place(c,x,y,k,()=>{
      const pts=[];
      for(let i=0;i<17;i++)pts.push([i*2.5+8*sin(i*.58-t*3),i*8+40]);
      line(c,vermilion,3,...pts);
      for(let i=1;i<16;i+=4)oval(c,ochre,...pts[i],9,3,.35*sin(t));
      shape(c,blue,[0,-48],[43,-15],[1,53],[-44,-15]);
      shape(c,vermilion,[0,-37],[32,-14],[0,37],[-31,-14]);
      shape(c,paper,[0,-37],[21,-13],[0,10],[-21,-13]);
      line(c,gilt,2,[-42,-15],[42,-15]);line(c,ink,1.5,[0,-47],[0,51]);
      oval(c,blue,0,-14,7.3);rim(c,ochre,0,-14,12);
    },-.17+.15*sin(t*1.7));
  }
  function tube(c,x,y,k,t) {
    place(c,x,y,k,()=>{
      for(const a of [-22,22])line(c,ink,2,[a,0],[0,-53]);
      c.fillStyle=wood;c.fillRect(-41,-11,84,22);
      line(c,ochre,2.2,[-42,-7],[41,-7]);
      for(const a of [-36,-26,26,36])line(c,gilt,3,[a,-11],[a,11]);
      shape(c,paper,[-18,-10],[11,-10],[18,11],[-14,11]);
      oval(c,vermilion,1,0,7);line(c,vermilion,2,[0,12],[3,37]);
    },.09*sin(2*t));
  }
  function drum(c,x,y,k) {
    place(c,x,y,k,()=>{
      for(const side of [-1,1]) {
        line(c,wood,11,[side*58,0],[side*47,-128]);
        line(c,gilt,4,[side*47,-119],[side*47,-127]);
      }
      line(c,wood,12,[-72,-58],[72,-58]);
      oval(c,'#66352b',9,-88,55);oval(c,vermilion,0,-88,54);oval(c,paper,0,-88,45);
      rim(c,wood,0,-88,42,1);rim(c,ochre,0,-88,32);
      for(let j=0;j<18;j++)oval(c,gilt,49*cos(j*TAU/18),-88+49*sin(j*TAU/18),2.1);
      shape(c,ink,[-18,-74],[-2,-108],[12,-102],[21,-70],[1,-92]);
    });
  }
  function brazier(c,x,y,k,t) {
    place(c,x,y,k,()=>{
      line(c,ink,8,[0,0],[0,-98]);line(c,ink,5,[-19,0],[0,-96],[19,0]);
      halo(c,0,-128,100,'#ffb448b0');
      for(let j=0;j<8;j++){
        const a=t*4+j*7, dx=(j-3.5)*7;
        shape(c,j%2?'#fab147':'#ffdd90',[dx-11,-104],[dx+6,-123],[dx+sin(a)*17,-154-22*sin(a*.4)],[dx+14,-104]);
        oval(c,gilt,dx+17*sin(a/2),-124-((t*38+j*43)%105),2,3);
      }
      shape(c,ink,[-43,-121],[43,-121],[28,-89],[-28,-89]);
      line(c,ochre,4,[-38,-113],[37,-113]);line(c,gilt,2,[-39,-119],[39,-119]);
    });
  }
  function gate(c,x,y,k,t,opening=0){
    place(c,x,y,k,()=>{
      c.fillStyle=opening>0?'#ffe3a0':'#4c3633';c.fillRect(-93,-202,186,202);
      if(opening>0)halo(c,0,-87,155,'#fff7ce');
      for(const side of [-1,1]) {
        line(c,wood,12,[side*98,0],[side*98,-235]);
        line(c,vermilion,7,[side*99,-31],[side*99,-203]);
        lantern(c,side*121,-194,t,1.36);
        c.save();c.scale(side,1);
        c.translate(opening*80,0);c.scale(1-opening*.83,1);
        c.fillStyle='#744437';c.fillRect(1,-196,91,196);
        for(let i=1;i<7;i++)line(c,'#5a352c',1,[i*14,-196],[i*14,0]);
        for(const y of [-36,-141]) {
          line(c,wood,11,[0,y],[94,y]);
          for(let j=0;j<4;j++)oval(c,gilt,14+j*22,y,2.3);
        }
        rim(c,gilt,17,-97,7.8,3);c.restore();
      }
      roof(c,0,-207,153);
      c.fillStyle='#293c3a';c.fillRect(-50,-224,100,33);
      c.font='bold 20px "KaiTi",serif';c.textAlign='center';c.fillStyle=gilt;c.fillText('石 鼓 村',0,-200);
    });
  }
  // The visible strip moves only 15% as far as the player. Retain one
  // chapter, with enough overscan for the longest road and story pans.
  let horizon;
  function paintHorizon(index) {
    const [sky,low,sun]=seasons[index];
    const skyLayer=document.createElement('canvas'),ridge=document.createElement('canvas');
    skyLayer.width=1440;skyLayer.height=790;
    ridge.width=2688;ridge.height=674;
    const s=skyLayer.getContext('2d'),c=ridge.getContext('2d');
    s.translate(80,35);
    const wash=s.createLinearGradient(0,0,0,591);
    wash.addColorStop(0,sky);wash.addColorStop(.66,low);wash.addColorStop(1,pale);
    s.globalAlpha=index===7?.88:.49;s.fillStyle=wash;s.fillRect(-80,-35,1440,790);
    s.globalAlpha=.86;
    const x=926+sin(index*14)*108,y=162+18*sin(index*4);
    halo(s,x,y,97,sun+'3e');oval(s,sun,x,y,39+8*cos(index));
    for(let i=0;i<11;i++)line(s,low,.9,[x-64+sin(i)*38,y-21+i*6],[x+66,y-21+i*6]);
    for(let j=-1;j<=7;j++) {
      const base=j*416+64, top=110+63*sin(j*9+index*4.8)+index%3*15;
      const mountain=peak(j+index,index===7);
      c.globalAlpha=.45+.11*cos(j);
      c.drawImage(mountain,base-246,top,675,460*(.81+.19*cos(j+4)));
    }
    return {skyLayer,ridge,index};
  }
  function mountains(c,index,left,time) {
    if(horizon?.index!==index)horizon=paintHorizon(index);
    c.save();
    c.drawImage(horizon.skyLayer,-80-Math.round(20*sin(.0007*left)),-35);
    c.drawImage(horizon.ridge,-64-Math.round(left*.15),0);
    c.globalAlpha=.71;
    for(let i=0;i<14;i++){
      const x=(i*317+time*6+left*.07)%1740-210;
      oval(c,'#f7f6e926',x,216+(i*79)%298,203,8+i%3*5);
    }
    c.restore();
  }
  function landscape(c,index,left,t,story=false) {
    c.save();c.lineCap='round';c.lineJoin='round';
    mountains(c,index,left,t);
    const drift=left*.46;
    for(let j=-1;j<4;j++){
      const n=j+Math.floor(drift/466),x=466*j-drift%466;
      if(x+545<0||x-170>1280)continue;
      const alt=Math.abs(n%2);
      const quiet=.86+.16*sin(n*5);
      c.globalAlpha=story?.6:.33*quiet;
      switch(index) {
        case 0:
          pine(c,x+12,567,.86,t);
          for(let i=0;i<22;i++) {
            const u=x+177+i*11,h=489+sin(i*3)*23,tip=u+21+12*sin(t+i*.6);
            line(c,'#795a44',1.4,[u,579],[u+4,h+40],[tip,h]);
            oval(c,'#896a48',tip,h,3,13,.4);
          }
          break;
        case 1:{
          const h=130+alt*80;
          line(c,ink,10,[x,h-48],[x,578]);
          line(c,wood,7,[x-36,h-19],[x+44,h-19]);
          const f=.5+.38*sin(t*.39+2*n);
          for(const a of [0,14])line(c,ink,2.3,[x,h+a],[x+466,340-h+a]);
          tube(c,x+f*466,h+(340-2*h)*f+64,1.2,t+n);
          pine(c,x+46,575,1.14,t);break;
        }
        case 2:
          house(c,x+190,518,1.48*quiet,t,true);
          if(alt)house(c,x+432,513,.98,t,false);
          else pine(c,x+427,547,1.35,t);
          for(let i=0;i<6;i++)lantern(c,x+25+i*78,234+24*sin(i*PI/5),t,1,i*78+n*466);
          line(c,wood,1.5,...Array.from({length:6},(_,i)=>[x+25+i*78,234+24*sin(i*PI/5)]),[x+491,234]);
          break;
        case 3:{
          const height=160+alt*115+sin(t+n)*20,dx=178+cos(t*.6+n)*36;
          c.beginPath();c.moveTo(x+dx,height);c.quadraticCurveTo(x+146,419,x+356,567);c.strokeStyle=ink;c.lineWidth=1.42;c.stroke();
          kite(c,x+dx,height,1.2-.28*alt,t+n);
          pine(c,x+381,574,1.28,t);break;
        }
        case 4:
          house(c,x+234,544,1.52,t,true,false);
          brazier(c,x+32,564,1.8,t+n);brazier(c,x+358,571,1.15,t-n);
          break;
        case 5:
          house(c,x+209,519,1.31*quiet,t,false);house(c,x+411,513,.86,t,false);
          if(alt)drum(c,x+35,532,1.21);
          else pine(c,x+42,532,1.16,t);break;
        case 6:
          for(let s=0;s<7;s++) {
            const m=x+65*s,h=281+sin(4*s+n)*94;
            shape(c,'#46748a',[m-33,562],[m+19,h],[m+82,559]);
            shape(c,'#f7feff',[m-33,562],[m+19,h],[m+21,h+35],[m+10,507]);
            line(c,pale,1,[m+25,h+69],[m+49,508]);
          }
          break;
        case 7:
          c.globalAlpha=.5;
          pine(c,x+80,566,1.87,t);house(c,x+332,500,1.16,t,true);
          brazier(c,x+191,566,1.43,t+n);break;
        case 8:
          house(c,x+83,505,1.25*quiet,t,true);
          if(alt)house(c,x+318,484,.81,t,true);
          else pine(c,x+365,531,1.5,t);
          lantern(c,x+178,330+43*alt,t,.92,n*466);
          break;
      }
    }
    c.globalAlpha=.72;
    const haze=stamp('haze',1280,255,b=>{
      const mist=b.createLinearGradient(0,4,0,227);
      mist.addColorStop(0,'#fbf7ee00');mist.addColorStop(1,'#f1ede1e3');
      b.fillStyle=mist;b.fillRect(0,0,1280,255);
    });
    c.drawImage(haze,0,359);
    if(index===0||index===3||index===8){
      c.globalAlpha=.8;
      for(let i=0;i<7;i++)bird(c,1280-((t*27+i*45+left*.2)%1550),180+Math.abs(3-i)*15+sin(i+t)*6,.65+i%3*.14,t+i);
    }
    c.globalAlpha=.68;
    for(let j=0;j<69;j++){
      const x=(j*137+t*(19+j%6)+left*.22)%1360-42;
      const y=(j*91+t*(19+j%4*12))%595;
      oval(c,index===8?'#d86d55':pale,x+sin(j+t)*12,y,1+j%3,index===8?1.1:1+j%2,sin(t+j));
    }
    c.restore();
  }
  function signal(c,s,t,left) {
    const x1=s.x1,x2=s.x2;
    if(x1>left+1340||x2<left-60)return;
    const y=580-s.z;
    c.save();
    if(s.kind==='lift') {
      const x=(x1+x2)/2;
      c.fillStyle='#41959117';c.fillRect(x1,y-118,x2-x1,118);
      for(let i=0;i<11;i++){
        const phase=(t*1.06+i*.14)%1;
        const px=x1+11+(i*91)%(x2-x1-22);
        c.globalAlpha=Math.sin(phase*PI)*.73;
        line(c,'#21746e',1.55,[px,y-5-phase*93],[px+sin(t*4+i)*7,y-29-phase*93]);
      }
      c.globalAlpha=.87;
      for(let i=0;i<2;i++){
        const v=y-57-i*14+sin(t*4)*6;
        line(c,pale,6,[x-11,v+8],[x,v],[x+11,v+8]);
        line(c,'#157269',3,[x-11,v+8],[x,v],[x+11,v+8]);
      }
      line(c,blue,3,[x1+9,y],[x1+9,y-74]);
      shape(c,'#187970',[x1+9,y-73],[x1+47,y-69+4*sin(t*4)],[x1+9,y-55]);
    } else {
      const a=s.dir>0?x1:x2, b=s.dir>0?x2:x1, h=y-42;
      place(c,a,h,1,()=>{
        c.scale(s.dir,1);
        line(c,ink,3.5,[0,-15],[10,0],[0,17]);line(c,wood,6,[-17,0],[21,0]);
        line(c,ink,4,[-9,3],[-4,43],[6,43],[2,3]);
        line(c,ochre,1.7,[-12,-1],[18,-1]);oval(c,vermilion,0,0,4.2);
      });
      if(s.phase==='warning') {
        const f=s.progress;
        c.globalAlpha=.69+.28*f;
        line(c,'#fff9eb',4,[a,h],[b,h]);
        c.setLineDash([11,7]);c.lineDashOffset=-t*27;
        line(c,vermilion,1.8,[a,h],[b,h]);c.setLineDash([]);
        for(let i=0;i<4;i++){
          const x=a+s.dir*(28+i*21+16*f);
          line(c,vermilion,3.2,[x-8*s.dir,h-5],[x,h],[x-8*s.dir,h+5]);
        }
        rim(c,vermilion,a,h,21-f*13,2.2);oval(c,'#ffda96',a,h,4);
      }
      if(s.phase==='flying') {
        const x=s.x,d=s.dir;
        line(c,'#b0382cad',2.4,[x-d*145,h],[x,h]);
        line(c,pale,5,[x-55*d,h],[x-4*d,h]);line(c,ink,2.4,[x-55*d,h],[x-4*d,h]);
        shape(c,vermilion,[x+8*d,h],[x-11*d,h-7],[x-5*d,h],[x-11*d,h+7]);
        shape(c,vermilion,[x-62*d,h-6],[x-51*d,h-6],[x-43*d,h],[x-51*d,h+6],[x-62*d,h+6],[x-56*d,h]);
      }
    }
    c.restore();
  }
  function field(c,game,left,time) {
    c.save();c.translate(left,0);landscape(c,game.levelIndex-18,left,time);c.restore();
    if(game.levelIndex===26&&left>game.level.bossAt-1500){
      c.save();c.globalAlpha=.48;
      gate(c,game.level.bossX,563,1.27,time,game.bossDefeated?1:0);c.restore();
    }
    if(!game.snow)return;
    for(const s of game.snow.signs)signal(c,s,time,left);
    if(game.snow.arena)signal(c,game.snow.arena,time,left);
  }
  function letter(c,x,y,k,p,detail=false) {
    place(c,x,y,k,()=>{
      shape(c,'#3f3a3344',[-73,-45],[85,-45],[90,55],[-72,49]);
      shape(c,'#fff1ce',[-81,-51],[79,-48],[81,49],[-82,46]);
      line(c,wood,1.3,[-81,-51],[79,-48],[81,49],[-82,46],[-81,-51]);
      for(const y of [-43,40])line(c,'#b16f49',.9,[-72,y],[72,y]);
      if(!detail){
        for(let j=0;j<9;j++) {
          place(c,-55+14*j,27+3*sin(j*3),1,()=>{
            c.strokeStyle=vermilion;c.lineWidth=1.1;c.strokeRect(-6,-6,12,12);
            c.font='bold 10px KaiTi,serif';c.fillStyle=vermilion;c.textAlign='center';c.fillText('退',0,3.5);
          },sin(j*5)*.22);
        }
        c.font='bold 16px KaiTi,serif';c.fillStyle=ink;c.textAlign='center';
        c.fillText('石 鼓 村',0,-19);c.fillText('留给开门的人',-3,5);
        oval(c,vermilion,59,-8,11);rim(c,gilt,59,-8,8,1.2);line(c,gilt,1,[54,-8],[63,-8],[59,-5]);
      } else {
        for(let i=0;i<6;i++)line(c,'#554639',1.3,[-64,-31+i*10],[25-15*sin(i*2),-31+i*10]);
        place(c,46,18,.42,()=>dog(c,p*3,false));
      }
    },-.15+.16*p);
  }
  function dog(c,t,carrying) {
    const nod=sin(t*3.1)*2;
    oval(c,'#392c222e',-3,0,47,5);
    c.beginPath();c.moveTo(-30,-30);c.bezierCurveTo(-74,-40+9*sin(7*t),-49,-76,-42,-59);
    c.lineWidth=7;c.strokeStyle=ochre;c.stroke();
    for(const [x,d]of [[-27,-8],[-19,5],[18,3]]){
      line(c,wood,7,[x,-26],[x+d,-4],[x+d+6,-4]);oval(c,pale,x+d+5,-3,5.8,2.4);
    }
    oval(c,'#a75a2f',-5,-28,36,17,-.12);
    oval(c,paper,18,-27+nod,11,14);
    line(c,vermilion,5,[12,-48],[30,-33]);
    oval(c,gilt,30,-32,4);
    place(c,31,-49+nod,1,()=>{
      shape(c,wood,[-14,-7],[-18,-31],[0,-17],[12,-27],[17,-4]);
      oval(c,'#ab5f2c',1,-2,19,18);oval(c,'#fff5e2',12,5,14,8);
      oval(c,ink,10,-5,2.8,3.5);oval(c,pale,10.7,-6,1);
      oval(c,ink,25,2,4.5,3.4);if(carrying)letter(c,26,18,.29,.5);
    },.08*sin(t*3));
  }
  function object(c,focus,t,p,id) {
    const x=632,y=405+sin(t*2.2)*2;
    c.save();
    if(focus!=='dog') {
      const wash=c.createRadialGradient(x,y,26,x,y,190);
      wash.addColorStop(0,'#f7efd9');wash.addColorStop(1,'rgba(239,232,216,0)');
      oval(c,wash,x,y,185,156);
    }
    place(c,x,y,1,()=>{
      switch(focus){
        case 'letter':letter(c,0,0,1.22,p,id===23);break;
        case 'map':
          shape(c,paper,[-121,-75],[119,-68],[123,69],[-124,74]);
          for(let i=0;i<6;i++){
            const dx=-93+i*36,h=-15+sin(i*2)*17;
            line(c,blue,1.45,[dx-16,h+17],[dx,h-23],[dx+29,h+16]);
          }
          line(c,ice,4,[-124,29],[-71,45],[-30,23],[4,48],[112,-25]);
          c.setLineDash([3,5]);line(c,vermilion,2,[-103,60],[-48,13],[11,21],[55,-36],[93,-48]);c.setLineDash([]);
          rim(c,vermilion,93,-48,10+p*5);break;
        case 'tube':tube(c,-48+15*p,-13,1.65,t);tube(c,42-15*p,49,1.46,t+1.8);break;
        case 'keys':
          for(let i=0;i<7;i++)place(c,0,-55,1,()=>{
            const r=75+i%3*13;
            line(c,i%2?wood:ochre,5,[0,0],[0,r],[11,r],[11,r-11]);
            rim(c,ochre,0,-6,7);
          },(3-i)*(.39+.11*p));
          rim(c,ink,0,-64,19,4);break;
        case 'seal':
          letter(c,0,0,1.55,p);
          for(const d of [-1,1]) {
            const a=d*(25+30*p);oval(c,vermilion,a,5,32);rim(c,gilt,a,5,27,1.6);
            c.fillStyle=paper;c.font='bold '+(d<0?'15':'27')+'px KaiTi,serif';c.textAlign='center';c.fillText(d<0?'莫回村':'归',a,13);
          }
          break;
        case 'kite':kite(c,0,-32,1.54,t);break;
        case 'nails':
          for(let i=0;i<3;i++)place(c,(i-1)*47,4,1,()=>{
            shape(c,wood,[-8,-43],[8,-43],[5,32],[0,54],[-7,31]);
            line(c,gilt,2,[-4,-34],[-2,34]);oval(c,ochre,0,-40,19,9);
            line(c,paper,1.5,[-12,-41],[12,-41]);
          },(i-1)*.24-.12);
          break;
        case 'stool':
          for(const d of [-1,1])line(c,wood,11,[d*39,-9],[d*50,51]);
          line(c,wood,7,[-42,23],[44,23]);
          shape(c,'#986044',[-67,-29],[46,-36],[71,-14],[-42,-7]);
          line(c,gilt,2,[-66,-28],[-43,-8],[69,-14]);
          line(c,wood,11,[-42,-3],[68,-9]);
          for(let i=0;i<3;i++)line(c,gilt,1.2,[38,6+i*4],[45,5+i*4]);break;
        case 'plank':
          for(let j=-2;j<3;j++){
            const y=j*22;line(c,wood,20,[-122,y],[122,y-15]);
            line(c,ochre,1.5,[-104,y+3],[42,y-7]);
            for(let i=0;i<8;i++)oval(c,gilt,i*29-102,y+6-i*1.85,3.6);
          }
          break;
        case 'dog':place(c,-21+52*p,107,1.76,()=>dog(c,t,id===26));break;
      }
    });
    c.restore();
  }
  const props=['map','letter','seal','keys','tube','kite','nails','stool','plank','dog'];
  function focusTarget(focus) {
    if(props.includes(focus))return [632,focus==='dog'?448:400];
    if(focus==='door')return [687,352];
    if(focus==='yanhui'||focus==='zhaoxue')return [608,426];
    return null;
  }
  function scene(c,chapter,shot,t,p,outro,character,figure) {
    const n=chapter.id-18,focus=shot.focus,close=props.includes(focus);
    const walk=shot.action==='approach'||shot.action==='depart';
    const home=n===8&&outro;
    const open=home?(focus==='door'?p:focus==='landscape'?1:0):0;
    const actor=root.InkRiverArt.actor;
    landscape(c,n,0,t,true);
    c.save();c.lineCap='round';c.lineJoin='round';
    shape(c,'#f1ebdc',[0,518],[196,491],[438,522],[867,498],[1280,525],[1280,720],[0,720]);
    for(let i=0;i<42;i++){
      const x=(i*79)%1280,y=545+(i*37)%133;
      line(c,i%2?'#b7c6c460':'#ffffffb9',i%3+1,[x,y],[x+67,y-1]);
    }
    if(n===8)gate(c,681,529,1.5,t,open);
    if(n===5)drum(c,862,523,1.5);
    if(n===1)tube(c,687,274+62*p,1.3,t);
    if(n===2||n===4||n===7)brazier(c,756,532,1.1,t);
    if(n===3)kite(c,840+70*p,235-40*p,1.12,t);
    if(n===0)for(let j=0;j<8;j++)root.InkRiverArt.lamp(c,200+121*j+sin(t+j)*8,568+j%2*6,.72,t);
    const isGuest=focus==='yanhui'||focus==='zhaoxue';
    const step=walk?52*p:0;
    const leadX=(focus===character?599:346)+step;
    const frame={character,x:leadX,action:walk?'run':'idle',runPhase:(t*1.1)%1,speedRatio:.31};
    const pose=walk?'walk':shot.action==='join'?'reach':'idle';
    const cast=close?.43:1;
    oval(c,'#152f4225',leadX,535,49,5);
    if(!actor(c,frame,t,{y:535,scale:.98,alpha:cast}))
      figure(c,{x:leadX,y:535,pose,time:t,character,alpha:cast});
    if(isGuest&&character!==focus){
      actor(c,{character:focus,x:624-step*.45,action:walk?'run':'idle',facing:-1,
        speedRatio:.32,runPhase:(t*1.1+.5)%1},t,{y:535,scale:1.1});
    }else if(!isGuest&&!close&&!home){
      figure(c,{x:724,y:533,role:'companion',pose:focus==='companion'?'reach':'idle',time:t,facing:-1});
    }
    if(home) {
      if(character!=='zhaoxue'&&focus!=='zhaoxue')actor(c,{character:'zhaoxue',x:555+47*open,action:'idle'},t,{y:532,scale:1});
      if(focus!=='dog')place(c,632+open*97,542,.98,()=>dog(c,t,false));
      if(open>.1) {
        c.save();c.globalAlpha*=open;
        for(let i=0;i<16;i++)lantern(c,60+78*i,210+36*cos(.39*i),t+i,1.1);
        c.restore();
      }
    }
    if(!close||n===8) {
      const kneel=outro&&shot.action==='release'&&!home;
      figure(c,{x:900-58*open,y:532,role:'boss',time:t,facing:-1,alpha:cast,
        pose:kneel?'kneel':'idle',scale:n===5?1.23:1});
    }
    if(close)object(c,focus,t,p,chapter.id);
    c.restore();
  }
  Object.defineProperty(root,'InkSnowArt',{value:Object.freeze({field,focusTarget,scene})});
})(globalThis);
