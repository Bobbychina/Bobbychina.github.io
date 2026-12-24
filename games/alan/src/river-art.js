/* World-space ink drawing for both battle renderers, the paper portraits and cinematic props. */
(function(root){
  'use strict';
  const {hero,moves}=root.InkRiverCombat;
  const black='#1b2320', light='#f6ebcf', jade='#196961', rose='#ad4037', brass='#c89849';
  const TAU=Math.PI*2, sin=Math.sin, cos=Math.cos, clamp=t=>Math.max(0,Math.min(t,1));
  function line(c,color,w,...pts){
    c.beginPath();c.moveTo(...pts[0]);
    for(const p of pts.slice(1)) c.lineTo(...p);
    c.strokeStyle=color;c.lineWidth=w;c.stroke();
  }
  function shape(c,color,...pts){
    c.beginPath();c.moveTo(...pts[0]);
    for(const p of pts.slice(1)) c.lineTo(...p);
    c.closePath();c.fillStyle=color;c.fill();
  }
  function oval(c,color,x,y,rx,ry=rx,a=0){
    c.fillStyle=color;c.beginPath();c.ellipse(x,y,rx,ry,a,0,TAU);c.fill();
  }
  function ring(c,color,w,x,y,r,a,b){
    c.strokeStyle=color;c.lineWidth=w;c.beginPath();c.arc(x,y,r,a,b);c.stroke();
  }
  function tassel(c,x,y,color,t,speed,len){
    const edge=[],back=[];
    for(let i=0;i<=10;i++){
      const f=i/10, px=x-len*f,py=y+f*(13-17*speed+sin(t*5-f*5)*6);
      edge.push([px,py]);back.unshift([px-3,py+4.5*(1-f)]);
    }
    shape(c,color,...edge,...back);
    line(c,color,1.1,...edge.map(([x,y],i)=>[x+2,y+6+sin(.7*i+t*4)*2]));
  }
  function parasol(c,x,y,r,angle,t,open=1) {
    c.save();c.translate(x,y);c.rotate(angle);
    line(c,black,2.3,[0,4],[0,r*.94]);
    line(c,brass,1.4,[0,-7],[0,5]);
    c.scale(open,1);
    const hem=[];
    for(let i=0;i<=16;i++){
      const u=i/8-1;
      hem.push([u*r,r*(.32+.17*Math.sqrt(1-u*u))+(i%2?1.6:0)]);
    }
    for(let i=0;i<16;i++) {
      shape(c,[rose,'#bf5040','#a3372f','#b24839'][i%4],[0,0],hem[i],hem[i+1]);
      line(c,'#772f25',.78,[0,0],hem[i]);
    }
    line(c,'#702924',1.6,...hem);
    line(c,'#efbb80',.85,...hem.map(([x,y])=>[x*.86,y*.86]));
    for(let i=1;i<15;i+=3) oval(c,'#f9d4a2',hem[i][0]*.7,hem[i][1]*.7,1);
    if (open>.7) {
      line(c,brass,1,hem[1],[hem[1][0]+sin(t*3)*2,hem[1][1]+9]);
      oval(c,rose,hem[1][0]+sin(t*3)*2,hem[1][1]+10,1.6,3);
    }
    c.restore();
  }
  function bladeTrail(c,color,rad,angle,travel,fade){
    c.save();c.globalAlpha*=fade;
    for(let i=0;i<13;i++){
      const a=angle-travel*i/13,b=angle-travel*(i+1)/13;
      ring(c,i%4===1?light:color,Math.max(.4,(13-i)*.48),0,0,rad-i*.2,Math.min(a,b),Math.max(a,b));
      ring(c,color,.9,0,0,rad+4+sin(i),Math.min(a,b),Math.max(a,b));
      oval(c,color,cos(a)*(rad+8+i%3*3),sin(a)*(rad+8+i%3*3),1.3-i*.08);
    }
    c.restore();
  }
  function perform(c,p,time,portrait=false) {
    const pole=p.character==='duchuan', color=pole?jade:rose;
    const action=p.action, move=moves[action], t=p.actionTime||0;
    const stride=action==='run'?sin((p.runPhase||0)*TAU):0;
    const run=action==='run'?1:0, air=['air','hurtAir','dive'].includes(action)||move?.air;
    const hurt=['hurt','hurtAir','down'].includes(action);
    const rush=action==='dcRush', guard=action==='tyGuard', cast=action==='tyCast';
    const ult=move?.ultimate, progress=move?clamp(t/move.dur):0;
    const beat=move?.beats.find(([a])=>t<a+.16)||move?.beats.at(-1);
    const swing=beat?clamp((t-beat[0]+.14)/.25):0;
    const force=beat?Math.max(0,1-Math.abs(t-beat[0])/.19):0;
    const crouch=(action==='land'?6:0)+(action==='dash'?12:0)+force*4+(action==='down'?23:0);
    const lean=run*7+(rush?11:0)+(action==='dash'?16:0)+force*6-(hurt?12:0);
    const hip=[0,-38+crouch+Math.abs(stride)*4], neck=[lean,hip[1]-26+sin(time*2.5)*1.3];
    const hood=[neck[0]+1,neck[1]-12];
    c.lineCap='round';c.lineJoin='round';
    if(action==='down') c.rotate(-.94);
    if (ult && !portrait) {
      c.save();c.translate(0,-40);c.globalAlpha*=.65*sin(progress*Math.PI);
      const radius=pole?122:170;
      for(let i=0;i<5;i++) {
        const a=t*4+i*TAU/5;
        bladeTrail(c,color,radius+i*4,a,1.16,.75);
        if(!pole) parasol(c,cos(a)*radius,sin(a)*radius,25,a+Math.PI/2,time);
      }
      if(pole) for(let i=-2;i<=2;i++){
        const end=(90+225*force)*(1-Math.abs(i)*.1);
        shape(c,color,[18,5*i],[end,35*i],[22,5*i+5]);
        line(c,light,1.7,[32,5*i],[end-7,34*i]);
      }
      c.restore();
    }
    // Plant one foot while the other crosses the hip. Use a different stance in the air.
    const a=air?[-17,-15]:[-14-12*stride-force*6,-Math.max(0,-stride)*10];
    const b=air?[21,-19]:[15+12*stride+force*7,-Math.max(0,stride)*10];
    line(c,'#34433f',4.3,hip,[-9-stride*7,hip[1]*.48-2],a,[a[0]-4,a[1]]);
    line(c,black,5.1,hip,[13+stride*7,hip[1]*.51-4],b,[b[0]+5,b[1]]);
    tassel(c,neck[0]-2,neck[1]-1,color,time+1.7,run+force*.55,39+run*19+force*15);
    shape(c,black,[neck[0]-4,neck[1]-2],[neck[0]+5,neck[1]], [8,hip[1]+2],[-15,hip[1]+6],[-5,hip[1]-11]);
    line(c,black,8,hip,neck);
    line(c,brass,2.6,[-6,hip[1]-5],[5,hip[1]-7]);
    line(c,color,3.8,[neck[0]-4,neck[1]],[neck[0]+3,neck[1]+2]);
    oval(c,black,...hood,10.3,10.8);
    if(pole) {
      oval(c,black,hood[0]-6,hood[1]-10,5.7,4.5);
      line(c,jade,2,[hood[0]-11,hood[1]-3],[hood[0]+10,hood[1]-5]);
      tassel(c,hood[0]-8,hood[1]-4,jade,time,run,26);
    } else {
      c.beginPath();c.moveTo(hood[0]-7,hood[1]-4);
      c.quadraticCurveTo(hood[0]-12,hood[1]+8,hood[0]-25-run*12,hood[1]+23);
      c.strokeStyle=black;c.lineWidth=5;c.stroke();
      oval(c,rose,hood[0]-9,hood[1]-4,4);oval(c,brass,hood[0]-9,hood[1]-4,1.4);
    }
    const hand=[neck[0]+10+force*9,neck[1]+16-force*4];
    line(c,black,4.5,neck,[neck[0]+1,neck[1]+16],hand);
    if(pole) {
      const strikeAngle=action==='dcLift'?1.08-swing*2.48:action==='dc2'||move?.air?move.cut+(swing-.54)*1.6:move?.cut||0;
      const angle=move?strikeAngle:run?-.2:-.88+sin(time*2)*.035;
      const shaft=portrait?83:move?(action==='dcLift'?139:125+force*29):94;
      c.save();c.translate(...hand);
      if(move && force>0)bladeTrail(c,move.color||jade,shaft*.96,angle,Math.sign(move.cut||1)*.8,force*.8);
      c.rotate(angle);
      line(c,black,3.4,[-59,0],[shaft-14,0]);
      line(c,'#cab183',.8,[-54,-1],[shaft-17,-1]);
      line(c,brass,3.6,[-60,0],[-55,0]);
      shape(c,black,[shaft-18,-4],[shaft+4,0],[shaft-18,4],[shaft-14,0]);
      shape(c,light,[shaft-17,-2.5],[shaft+1,0],[shaft-13,0]);
      tassel(c,shaft-19,-1,rose,time+progress,force,19);
      if(move?.kind==='light' && force>.4 || p.tipUntil>time) {
        ring(c,brass,1.3,shaft,0,7,0,TAU);line(c,light,1.7,[shaft,-11],[shaft,11]);
      }
      c.restore();
      line(c,black,4.3,[neck[0]-3,neck[1]+3],[-12,neck[1]+16],[hand[0]-19*cos(angle),hand[1]-19*sin(angle)]);
    } else {
      line(c,black,4.3,[neck[0]-2,neck[1]+3],[neck[0]-10,neck[1]+16],[neck[0]-15,neck[1]+11]);
      const thrown=cast && t>.06 && t<.81;
      if(thrown) {
        const reach=Math.min(1,(t-.06)/.22,(.81-t)/.19);
        // Draw the full swept ribbon on each damage beat, including the catch behind the shoulder.
        const returning=t>.46,beat=returning?.67:.24,weight=clamp(1-Math.abs(t-beat)/.155);
        if (weight>0) {
          c.save();c.globalAlpha*=weight;
          const bend=returning?1:-1;
          for (let i=0;i<3;i++) {
            const y=-52+i*4;
            c.beginPath();c.moveTo(-40,y);
            c.bezierCurveTo(38,y+47*bend,245,y+55*bend,362,-81);
            c.strokeStyle=i===1?light:rose;c.lineWidth=[4.8,2.3,1.1][i];c.stroke();
          }
          for(let i=0;i<14;i++){
            const f=(i/14+(returning?1-t:t))%1;
            oval(c,rose,-40+400*f,-52-27*f*f+Math.sin(Math.PI*f)*37*bend+sin(i*8)*9,4,1.3,.2*bend);
          }
          c.restore();
        }
        c.save();c.translate(25+reach*292,-54-24*reach);c.rotate(t*13);
        parasol(c,0,-22,41,.15,time);bladeTrail(c,rose,47,1.8,2.4,.9);c.restore();
        line(c,'rgba(157,64,40,.32)',1,hand,[22+reach*292,-60]);
      } else if(guard || action==='ty4' || ult) {
        const f=guard?1:sin(progress*Math.PI);
        parasol(c,hand[0]+39*f,hand[1]-4,58,1.49,time,Math.max(.18,f));
        if (guard&&t<=.4) ring(c,p.turned?brass:light,2.5,5,-44,69,-1.27,1.27);
      } else if(move){
        c.save();c.translate(...hand);const angle=move.cut+(swing-.5)*2;
        bladeTrail(c,rose,84,angle,1.5,force);c.rotate(angle);
        shape(c,rose,[7,5],[84,0],[7,-5]);line(c,black,2,[-8,0],[85,0]);c.restore();
      } else {
        const angle=run?-.66:-.27+sin(time*1.4)*.04;
        const r=portrait?54:58;
        parasol(c,hand[0]+sin(angle)*r,hand[1]-cos(angle)*r,r,angle,time);
      }
    }
  }
  function actor(c,p,time,opt={}) {
    if (!p || !hero(p.character)) return false;
    const scale=(opt.scale||p.visualScale||.6)/.65;
    c.save();
    c.translate(p.x,opt.y??(580-(p.z||0)));
    c.scale((p.facing||1)*scale,scale);
    c.globalAlpha*=opt.alpha??(opt.ghost ? .36 : 1);
    if (p.invulnerable>0 && p.action==='hurt') c.globalAlpha*=.68;
    perform(c,p,time);
    c.restore();
    return true;
  }
  function portrait(c,w,h,t,id) {
    if (!hero(id)) return false;
    c.save();c.clearRect(0,0,w,h);
    const k=Math.min(w/174,h/171);
    c.translate(w*.455,h*.83);c.scale(k,k);
    oval(c,'rgba(52,55,35,.14)',0,2,29,2);
    perform(c,{character:id,action:'idle'},t,true);c.restore();return true;
  }
  function lamp(c,x,y,k,t,blue=false) {
    c.save();c.translate(x,y+2*sin(t+x));c.scale(k,k);
    const color=blue?jade:rose;
    const glow=c.createRadialGradient(0,-5,2,0,-5,39);
    glow.addColorStop(0,blue?'#b4ece6':'#ffdc82');glow.addColorStop(1,'rgba(247,208,116,0)');
    c.fillStyle=glow;c.fillRect(-40,-44,80,80);
    shape(c,color,[-20,-7],[-9,-2],[0,-12],[9,-2],[20,-7],[11,4],[-11,4]);
    shape(c,brass,[-14,-4],[0,-1],[14,-4],[6,2],[-6,2]);
    oval(c,'#fff3b0',0,-12,3.4,6+sin(t*5),.16*sin(t*3));c.restore();
  }
  function wheel(c,x,y,t,dir) {
    c.save();c.translate(x,y);c.rotate(t*dir*.17);
    for(const r of [16,83,96])ring(c,'#524332',r===16?8:4,0,0,r,0,TAU);
    for(let i=0;i<16;i++){
      c.rotate(TAU/16);line(c,'#564638',3,[9,0],[108,0]);line(c,'#695849',8,[101,-6],[106,11]);
    }
    c.restore();line(c,'#483e30',7,[x-34,y+131],[x,y],[x+38,y+131]);
  }
  const washes=['#376f6826','#ba60342c','#44658436','#78604a29','#f5eac370','#9e703f2e','#45667637','#18394e5a','#bc5b3533'];
  function river(c,g,left,time) {
    const index=g.levelIndex-9;
    if (!(index>=0&&index<9)) return;
    c.save();c.translate(left,0);
    c.fillStyle=washes[index];c.fillRect(-20,-20,1320,760);
    const drift=left*.43;
    c.globalAlpha=.47;
    for(let k=-1;k<5;k++){
      const x=k*391-drift%391, j=k+Math.floor(drift/391);
      if(index===0 || index===8){
        for(let i=0;i<19;i++) {
          const base=x+10+10*i+sin(i*3+j)*27;
          const span=sin(i*17+j*41), top=480+sin(i*31-j)*47+span*21;
          const tip=base+span*18+13+sin(time+i*.17)*8;
          line(c,'#415946',1+span*.4,[base,581],[(tip+base)*.5-4,(581+top)*.5],[tip,top]);
          if(i%3)oval(c,'#936b44',tip,top,2.2+span*.6,11+span*5,.19+span*.16);
          shape(c,'#475e48',[base,577],[base+32*span,536-25*span],[base+5,559]);
        }
      }
      if (index===1 || index===2 || index===8) {
        const y=177+Math.abs(j%3)*32;
        line(c,black,1.7,[x,y],[x+191,y+52],[x+391,y+34]);
        for(let i=1;i<7;i++){
          const u=x+i*55, v=y+Math.min(i*12,62-3*i);
          line(c,black,.8,[u,v-2],[u,v+24]);
          oval(c,i%2?rose:'#a8763d',u,v+26,12,18);
          line(c,brass,1,[u,v+42],[u+3*sin(time+i),v+57]);
        }
      }
      if(index===3)wheel(c,x+180,455,time,j%2?1:-1);
      if(index===4) {
        for(let i=0;i<3;i++){
          const a=x+i*110,y=407+sin(j+i)*42;
          shape(c,'#f9f4df',[a-115,579],[a,y],[a+132,579]);
          shape(c,'#9aabaf',[a,y],[a-36,575],[a+132,579]);
        }
      }
      if(index===5) {
        const top=236+(j%3)*36;
        shape(c,'#705237',[x+39,top],[x+310,top-4],[x+310,580],[x+39,580]);
        for(let y=top+8;y<555;y+=48){
          for(let i=0;i<21;i++){
            const a=x+48+i*12,b=y+sin(i+j)*4;
            line(c,[light,'#94a48b','#c1b388'][i%3],9,[a,b],[a-1,y+32]);
            line(c,'#5c5344',1,[a-4,b+7],[a+4,b+7]);
          }
        }
      }
      if(index===6){
        const h=j%2?115:205;
        line(c,black,7,[x,h],[x,580]);line(c,black,3,[x-24,h+30],[x+23,h+30]);
        for (let i=0;i<5;i++){
          const ty=h+21*i;
          c.beginPath();c.moveTo(x,ty);c.quadraticCurveTo(x+203,ty+212,x+391,320-h+21*i);
          c.strokeStyle='#5a4535';c.lineWidth=2+i%2;c.stroke();
        }
      }
      if(index===7){
        for(let i=0;i<9;i++){
          const a=x+i*45;
          shape(c,'#31484c',[a-26,-8],[a+10,110+sin(j+i*5)*86],[a+47,-7]);
          lamp(c,a,375+sin(j+i*2.1)*110,.75,time,true);
        }
      }
    }
    if(index===2||index===4){
      c.globalAlpha=.6;
      for(let i=0;i<95;i++){
        const snow=index===4,x=(i*137+time*23+drift*.2)%1350-30,y=(i*67+time*(snow?37:247))%600;
        if (snow) oval(c,light,x,y,1+i%2); else line(c,'#f2f5ec',1,[x,y],[x-5,y+20]);
      }
    }
    c.globalAlpha=.9;
    for(let i=0;i<8;i++)lamp(c,1420-((i*191+time*17+left*.8)%1530),590+sin(i*3.5)*9,.5+i%3*.17,time,index===7);
    c.restore();
  }
  Object.defineProperty(root,'InkRiverArt',{value:Object.freeze({actor,portrait,river,lamp,parasol})});
})(globalThis);
