/* The room shares the fighters' campaign portraits, including their weapons. */
(function(root){
  'use strict';
  function portrait(id,size=248) {
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=size;
    canvas.setAttribute('aria-hidden','true');
    const ctx=canvas.getContext('2d');
    if(!root.InkRiverArt.portrait(ctx,size,size,.55,id)) root.InkArt.drawPortrait(ctx,size,size,.55,id);
    return canvas;
  }
  function landscape(canvas,id) {
    const ctx=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
    const line=(a,b,x,y,weight,color)=>{
      ctx.lineWidth=weight;ctx.strokeStyle=color;ctx.beginPath();ctx.moveTo(a,b);ctx.lineTo(x,y);ctx.stroke();
    };
    ctx.clearRect(0,0,w,h);
    ctx.save();
    ctx.fillStyle='rgba(166,53,38,.78)';
    ctx.beginPath();ctx.arc(w*.65,h*.32,61,0,Math.PI*2);ctx.fill();
    const ridge=(seed,baseline,peak,alpha)=>{
      ctx.beginPath();ctx.moveTo(0,h);
      for(let x=0;x<=w;x+=2) {
        const u=x/w, edge=Math.abs(u-.52)*2;
        const cut=.48+.24*Math.sin(9*u+seed)+.14*Math.cos(38*u-seed)+.09*Math.sin(104*u+seed);
        const noise=7*Math.sin(139*u+seed)+5*Math.cos(402*u-seed)+2*Math.sin(2*x);
        ctx.lineTo(x,baseline-Math.max(0,cut*peak*(.35+edge))+noise);
      }
      ctx.lineTo(w,h);ctx.closePath();
      const wash=ctx.createLinearGradient(0,50,0,h-43);
      wash.addColorStop(0,'rgba(44,60,53,'+alpha+')');
      wash.addColorStop(1,'rgba(50,65,60,0)');
      ctx.fillStyle=wash;ctx.fill();
    };
    ridge(6,240,178,.36);ridge(3,308,226,.66);ridge(2,365,158,.72);
    for(let i=0;i<3;i++) {
      const x=457+i*39, y=86-Math.sin(i*2)*22;
      line(x-16,y-6,x,y+1,2.8,'#354135');line(x,y+1,x+10,y-8,2,'#354135');
    }
    const floor=h-62;
    for(let i=0;i<70;i++) {
      const x=95+(i*157%821),y=floor+Math.sin(i*21)*3;
      line(x,y,x+42+56*Math.cos(i*2),y+Math.sin(i)*3,2,'rgba(53,59,50,.47)');
    }
    for(const [slot,character] of [id,id==='tingyu'?'duchuan':'tingyu'].entries()){
      const size=root.InkRiverCombat.hero(character)?246:224;
      ctx.save();ctx.translate(slot?w*.76:w*.27,floor);if(slot)ctx.scale(-1,1);
      ctx.drawImage(portrait(character,340),-size*.45,-size*(root.InkRiverCombat.hero(character) ? .83:.88),size,size);
      ctx.restore();
    }
    ctx.restore();
  }
  root.InkRoomArt=Object.freeze({portrait,landscape});
})(window);
