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
  function parasol(c,x,y,r,angle,t,open=1,handle=r*.94) {
    c.save();c.translate(x,y);c.rotate(angle);
    line(c,black,2.3,[0,4],[0,handle]);
    line(c,brass,1.4,[0,-7],[0,5]);
    c.scale(open,1);
    const hem=[];
    for(let i=0;i<=16;i++){
      const u=i/8-1;
      hem.push([u*r,r*(.32+.17*Math.sqrt(1-u*u)+.52*(1-open))+(i%2?1.6:0)]);
    }
    for(let i=0;i<16;i++) {
      shape(c,[rose,'#bf5040','#a3372f','#b24839'][i%4],[0,0],hem[i],hem[i+1]);
      line(c,'#772f25',.78,[0,0],hem[i]);
    }
    line(c,'#702924',1.6,...hem);
    line(c,'#efbb80',.85,...hem.map(([x,y])=>[x*.86,y*.86]));
    for(let i=1;i<15;i+=3) oval(c,'#f9d4a2',hem[i][0]*.7,hem[i][1]*.7,1);
    if (open>.7) {
      c.save();c.globalAlpha*=clamp((open-.7)/.3);
      line(c,brass,1,hem[1],[hem[1][0]+sin(t*3)*2,hem[1][1]+9]);
      oval(c,rose,hem[1][0]+sin(t*3)*2,hem[1][1]+10,1.6,3);c.restore();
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
  // Solve each joint in local space so the feet stay planted and the
  // hands stay on the weapon even when the torso is turning.
  function joint(a,b,length,side) {
    const x=b[0]-a[0], y=b[1]-a[1], d=Math.max(.01,Math.hypot(x,y));
    const bend=side*Math.sqrt(Math.max(0,length*length-d*d/4))/d;
    return [(a[0]+b[0])/2+y*bend,(a[1]+b[1])/2-x*bend];
  }
  function leg(c,hip,foot,front) {
    const knee=joint(hip,foot,18.7,1);
    const toe=[foot[0]+4,foot[1]-Math.min(0,foot[1]*.12)];
    line(c,front?black:'#38423f',front?3.75:3.25,hip,knee,foot,toe);
  }
  function scarf(c,neck,color,time,q) {
    const flow=clamp(q.flow), edge=[], hem=[];
    for(let i=0;i<=12;i++) {
      const u=i/12, wave=sin(5.8*time-5*u)+.4*sin(11*time-9*u);
      const x=neck[0]-2-u*(24+flow*31)+u*wave*2.4;
      const y=neck[1]+u*(32-flow*36+wave*5)-5*sin(Math.PI*u);
      edge.push([x,y]); hem.unshift([x-2,y+(1-u)*7]);
    }
    shape(c,color,...edge,...hem);
    line(c,color,1.3,...edge.map(([x,y],i)=>[x-2,y+8+sin(.64*i-5*time)*2]));
    line(c,light,.55,...edge.slice(2,11).map(([x,y])=>[x-1,y+1.2]));
  }
  function body(c,q,p,time,color) {
    const pole=p.character==='duchuan', archer=p.character==='yanhui', pair=p.character==='zhaoxue';
    const hip=[q.hip,-q.height];
    const neck=[hip[0]+sin(q.lean)*22,hip[1]-cos(q.lean)*22];
    const head=[neck[0]+1+sin(q.lean+q.head)*7,neck[1]-9];
    const hand=[q.handX,q.handY];
    const rear=pole?[hand[0]-19*cos(q.angle),hand[1]-19*sin(q.angle)]:[q.offX,q.offY];
    if(archer) quiver(c,q);
    if(pair) twin(c,p,q,time,true);
    leg(c,hip,[q.backX,q.backY],false);
    leg(c,hip,[q.frontX,q.frontY],true);
    line(c,'#36413d',3.2,neck,joint(neck,rear,12.4,-1),rear);
    scarf(c,neck,color,time,q);

    c.save();c.translate(...hip);c.rotate(q.lean);
    shape(c,black,[-3,-23],[3,-22],[4,-5],[7,2],[-9-q.flow*4,4],[-4,-6]);
    line(c,black,5.5,[0,0],[0,-22]);
    line(c,brass,1.9,[-5,-4],[4,-5]);
    line(c,color,3.2,[-4,-22],[3,-20]);c.restore();

    c.save();c.translate(...head);c.rotate(q.lean*.48+q.head);
    if(archer){
      tassel(c,-6,-3,indigo,time,q.flow,28);
      shape(c,indigo,[-6,-4],[-21,-15],[-13,-13],[-5,-8]);
      line(c,brass,1,[-6,-5],[-23,-16]);
    } else if(pair){
      for(const x of [-6,3]){
        oval(c,black,x,-6,4.7,4.1);
        ring(c,brass,1,x,-6,4.3,0,TAU);
      }
      tassel(c,-6,-5,copper,time,q.flow,19);
    } else if(pole) {
      oval(c,black,-4.2,-7.7,4,3.35);
      tassel(c,-5,-3,jade,time,q.flow,20);
    } else {
      c.beginPath();c.moveTo(-5,-3);
      c.quadraticCurveTo(-10,11,-19-q.flow*13+2*sin(5*time),19-q.flow*11);
      c.strokeStyle=black;c.lineWidth=3.7;c.stroke();
    }
    oval(c,black,0,0,7.65,7.95);
    if(archer) {
      shape(c,indigo,[-10,-2],[-5,-10],[2,-10],[10,-3],[6,-3],[-5,-1]);
      line(c,brass,1.2,[-7,-3],[8,-4]);
    } else if(pair) {
      line(c,copper,2.4,[-8,-2],[7,-3]);oval(c,brass,4,-3,1.65);
      ring(c,brass,1,-6,4,2.3,0,TAU);
    } else if(pole) {
      line(c,jade,2,[-8,-2],[8,-3.5]);
    } else {
      oval(c,rose,-6,-3,3.5);oval(c,brass,-6,-3,1.3);
    }
    c.restore();
    line(c,black,3.6,neck,joint(neck,hand,12.5,-1),hand);
  }
  function spear(c,p,q,time,portrait) {
    const shaft=portrait?87:q.grip, butt=shaft-(portrait?135:153);
    c.save();c.translate(q.handX,q.handY);
    const move=moves[p.action];
    if(move&&q.force>0) {
      bladeTrail(c,move.color||jade,shaft*.99,q.angle,q.sweep,q.force*.86);
      if(!move.air&&p.action!=='dcLift') {
        const reach=move.ultimate?270:move.reach[1]-q.handX;
        c.save();c.globalAlpha*=q.force*q.force;
        shape(c,jade,[shaft-19,-3],[reach,-7],[shaft-16,3]);
        line(c,light,1.4,[shaft-17,0],[reach-6,-6]);c.restore();
      }
    }
    c.rotate(q.angle);
    line(c,black,3.05,[butt,0],[shaft-12,0]);
    line(c,'#cab183',.75,[butt+4,-.7],[shaft-15,-.7]);
    line(c,brass,3.3,[butt,0],[butt+5,0]);
    shape(c,black,[shaft-16,-3.7],[shaft+4,0],[shaft-16,3.7],[shaft-12,0]);
    shape(c,light,[shaft-15,-2],[shaft+1,0],[shaft-11,0]);
    tassel(c,shaft-16,-1,rose,time,clamp(q.flow),20);
    if((move?.kind==='light'&&q.force>.4)||p.tipUntil>time) {
      ring(c,brass,1.3,shaft,0,7,0,TAU);line(c,light,1.7,[shaft,-11],[shaft,11]);
    }
    c.restore();
  }
  function castRibbon(c,t) {
    const returning=t>.46, beat=returning ? .67:.24, weight=clamp(1-Math.abs(t-beat)/.155);
    if(!weight) return;
    c.save();c.globalAlpha*=weight;
    const bend=returning?1:-1;
    for(let i=0;i<3;i++) {
      const y=-52+i*4;
      c.beginPath();c.moveTo(-40,y);
      c.bezierCurveTo(38,y+47*bend,245,y+55*bend,362,-81);
      c.strokeStyle=i===1?light:rose;c.lineWidth=[4.8,2.3,1.1][i];c.stroke();
    }
    for(let i=0;i<14;i++){
      const f=(i/14+(returning?1-t:t))%1;
      oval(c,rose,-40+400*f,-52-27*f*f+sin(Math.PI*f)*37*bend+sin(i*8)*9,4,1.3,.2*bend);
    }
    c.restore();
  }
  function umbrella(c,p,q,time) {
    const t=p.actionTime||0, f=q.flight;
    const reach=q.grip-21, angle=q.angle+q.spin;
    const x=(q.handX+cos(q.angle)*reach)*(1-f)+306*f;
    const y=(q.handY+sin(q.angle)*reach)*(1-f)-78*f-14*sin(Math.PI*f);
    if(p.action==='tyCast') castRibbon(c,t);
    if(f>0) {
      c.save();c.globalAlpha*=f;
      line(c,'rgba(157,64,40,.32)',1,[q.handX,q.handY],[x,y]);
      c.translate(x,y);bladeTrail(c,rose,51,angle,2.4,.9);c.restore();
    } else if(q.force>0&&p.action!=='tyCast') {
      c.save();c.translate(q.handX,q.handY);
      bladeTrail(c,rose,q.grip+8,angle,q.sweep,q.force);c.restore();
    }
    parasol(c,x+cos(angle)*21,y+sin(angle)*21,49-6*f,angle+Math.PI/2,time,q.open,q.grip-20*f);
    if(p.action==='tyGuard'&&t<=.4) {
      c.save();c.globalAlpha*=clamp(t/.045)*clamp((.4-t)/.08);
      ring(c,p.turned?brass:light,2.5,5,-44,69,-1.27,1.27);c.restore();
    }
  }
  const indigo='#265584', copper='#b46221';
  function arrow(c,x,y,angle,k,colors=indigo) {
    c.save();c.translate(x,y);c.rotate(angle);c.scale(k,k);
    line(c,black,1.9,[-52,0],[-4,0]);
    shape(c,colors,[-56,-4],[-43,-4],[-39,0],[-43,4],[-56,4],[-52,0]);
    line(c,light,.8,[-50,0],[-43,0]);
    shape(c,black,[3,0],[-10,-4],[-7,0],[-10,4]);
    line(c,brass,1.1,[-10,-2],[0,0]);c.restore();
  }
  function quiver(c,q) {
    c.save();c.translate(q.hip,-q.height);c.rotate(q.lean-.54);
    for(let i=-1;i<=1;i++)arrow(c,-6-i*2,-10,1.54+.11*i,.83+i*.068);
    shape(c,'#3c4549',[-14,-29],[-2,-29],[-4,3],[-11,3]);
    line(c,brass,2,[-14,-28],[-2,-28]);line(c,brass,1,[-13,-22],[-3,-22]);c.restore();
  }
  function shotTrail(c,p,q,move) {
    const t=p.actionTime||0;
    move.beats.forEach(([at],i)=>{
      const lift=p.action==='yhLift'&&i===0;
      if(lift){
        const f=clamp(1-Math.abs(t-at)/.14);
        if(f)bladeTrail(c,indigo,108,1-f*2.16,-1.75,f);
        return;
      }
      const phase=(t-(at-root.InkRiverMotion.shotLead))/.205;
      if (phase<0||phase>1) return;
      const final=move.ultimate&&i===move.beats.length-1;
      const power=clamp(phase*.205/root.InkRiverMotion.shotLead), fade=1-clamp((phase-.29)/.71);
      const angle=move.ultimate?0:Math.max(-.51,Math.min(.6,q.angle));
      const span=move.reach[1]-(q.handX+18);
      const x=q.handX+18+span*power,y=q.handY+Math.sin(angle)*span*power;
      c.save();c.globalAlpha*=fade;
      for(let j=final?-2:0;j<=(final?2:0);j++){
        const offset=j*36*power, tip=x-Math.abs(j)*28*power;
        const h=y+offset;
        shape(c,indigo,[q.handX,q.handY],[tip-12,h-(final?6:2.4)],[tip,h],[tip-12,h+2]);
        line(c,light,final?2:1.3,[q.handX+12,q.handY],[tip-5,h]);
        arrow(c,tip,h,angle+j*.075,final?1.65:1.1);
      }
      if(power>.7)for(let j=0;j<9;j++){
        const a=j*2.4,d=(1-fade)*(j+10);
        oval(c,j%3?indigo:brass,x-10+cos(a)*d,y+sin(a)*d,3.4,1.2,a);
      }
      c.restore();
    });
  }
  function bow(c,p,q,time) {
    const move=moves[p.action];
    if(move)shotTrail(c,p,q,move);
    c.save();c.translate(q.handX,q.handY);c.rotate(q.angle);
    const pull=q.string;
    const dy=38-q.draw*2;
    line(c,'#563e2a',1.05,[-10,-dy],[-pull,0],[-10,dy]);
    for(const dir of [-1,1]){
      c.save();c.scale(1,dir);
      c.beginPath();c.moveTo(0,0);
      c.bezierCurveTo(7,21,-16-q.draw*9,dy-7,-10,dy);
      c.strokeStyle=black;c.lineWidth=4.75;c.stroke();
      c.strokeStyle=indigo;c.lineWidth=2.75;c.stroke();
      line(c,brass,2.8,[-10,dy],[-8,dy+4]);
      line(c,brass,2,[0,8],[2,8]);c.restore();
    }
    line(c,'#7a4020',3.8,[0,-5],[0,5]);
    if(q.shaft>0){
      c.globalAlpha*=q.shaft;arrow(c,52-pull,0,0,1);
    }
    c.restore();
  }
  function moonBlade(c,x,y,angle,r,time,side) {
    c.save();c.translate(x,y);c.rotate(angle);
    const center=r*.74;
    c.translate(center,0);
    ring(c,black,3.8,0,0,r,0,TAU);
    ring(c,brass,1.85,0,0,r,0,TAU);
    line(c,black,3,[-center,-r*.76],[-center,r*.76]);
    c.rotate(side*(time*.79+.5));
    for(let j=0;j<2;j++){
      c.rotate(Math.PI);
      c.beginPath();c.moveTo(-r*.93,-r*.58);
      c.quadraticCurveTo(r*.33,-r*2.09,r*1.63,.2*r);
      c.quadraticCurveTo(r*.37,-r*1.17,-r*.93,-r*.58);
      c.fillStyle=side<0?'#e3b566':'#f1cf86';c.fill();
      c.strokeStyle='#774021';c.lineWidth=1.2;c.stroke();
      oval(c,light,r*.45,-r*.85,2.1,1);
    }
    c.restore();
  }
  function twin(c,p,q,time,rear) {
    const dir=rear?-1:1,x=rear?q.offX:q.handX,y=rear?q.offY:q.handY;
    const a=rear?q.offAngle:q.angle;
    const move=moves[p.action];
    if(move&&q.force>0){
      const back=p.action==='zxCross'&&p.actionTime>.28;
      const radius=back?198:move.ultimate?204:move.reach[1]*.8;
      c.save();c.translate(x,y);
      const lead=rear?q.offLead:1-q.offLead;
      const arc=q.sweep*(2*lead-1);
      const angle=a+.55*arc*(1-lead);
      bladeTrail(c,copper,radius,angle,arc,q.force*(.57+.43*lead));
      bladeTrail(c,brass,49,angle,arc*.84,q.force);
      c.restore();
    }
    moonBlade(c,x,y,a,14.5+q.force*3,time+q.spin*1.23,dir);
  }
  function skyFeathers(c,t,q) {
    // A flock opens above the archer, then falls in four waves.
    for(let i=0;i<4;i++){
      const progress=clamp((t-.09-.22*i)/.46);
      if(progress===0||progress===1)continue;
      c.save();c.globalAlpha*=sin(progress*Math.PI);
      for(let j=0;j<5;j++){
        const x=10+(99+j*89)*progress, y=-55-226*sin(Math.PI*progress)-j*6;
        const v=Math.atan2(-226*Math.PI*cos(Math.PI*progress),99+j*89);
        arrow(c,x,y,v,1.24);
        line(c,indigo,1.15,[x-53*cos(v),y-53*sin(v)],[x-93*cos(v),y-93*sin(v)]);
      }
      c.restore();
    }
    if(t>1.13) {
      c.save();c.globalAlpha*=clamp(q.force*.8);
      for(let i=0;i<3;i++)ring(c,brass,1.7,82,-47,60+19*i,-1.32,1.32);
      c.restore();
    }
  }
  function fullMoon(c,t,q,duration){
    const k=sin(Math.PI*clamp(t/duration));
    c.save();c.globalAlpha*=k;
    const radius=79+98*k+28*q.force;
    ring(c,'#9d6329',1,0,-45,radius+18,0,TAU);
    for(let i=0;i<6;i++){
      const a=i*TAU/6+5*t+.25*sin(8*t);
      c.save();c.translate(0,-45);
      bladeTrail(c,i%2?copper:brass,radius,a,.94,.84);
      moonBlade(c,cos(a)*radius,sin(a)*radius,a+1.52,19,t*9,1);
      c.restore();
    }
    c.restore();
  }
  function perform(c,p,time,portrait=false,transient=false) {
    const pole=p.character==='duchuan', archer=p.character==='yanhui', pair=p.character==='zhaoxue';
    const color=archer?indigo:pair?copper:pole?jade:rose;
    const q=root.InkRiverMotion.pose(p,time,portrait||transient);
    const move=moves[p.action], t=p.actionTime||0;
    c.lineCap='round';c.lineJoin='round';
    if(move?.ultimate&&!portrait&&archer) skyFeathers(c,t,q);
    else if(move?.ultimate&&!portrait&&pair) fullMoon(c,t,q,move.dur);
    else if(move?.ultimate&&!portrait) {
      const progress=clamp(t/move.dur), force=q.force;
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
    if(q.roll) {
      c.translate(q.hip,-q.height);c.rotate(q.roll);c.translate(-q.hip,q.height);
    }
    body(c,q,p,time,color);
    if(archer) bow(c,p,q,time);
    else if(pair) twin(c,p,q,time,false);
    else if(pole) spear(c,p,q,time,portrait);
    else umbrella(c,p,q,time);
  }
  function actor(c,p,time,opt={}) {
    if (!p || !hero(p.character)) return false;
    const scale=(opt.scale||p.visualScale||.6)/.65;
    c.save();
    c.translate(p.x,opt.y??(580-(p.z||0)));
    c.scale((p.facing||1)*scale,scale);
    c.globalAlpha*=opt.alpha??(opt.ghost ? .36 : 1);
    if (p.invulnerable>0 && p.action==='hurt') c.globalAlpha*=.68;
    perform(c,p,time,false,opt.ghost||opt.reflect);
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
    if (g.levelIndex>=18)return root.InkSnowArt.field(c,g,left,time);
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
