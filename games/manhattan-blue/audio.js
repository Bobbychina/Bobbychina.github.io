// Synthesized wind, street rumble, shoes and the ratchet. No fetch or autoplay.
export function fieldAudio(){
  const fault=document.getElementById('impact')
  function stopFault(){fault.pause();fault.currentTime=0}
  let ctx,out,wind,bed,buffer,muted=false,volume=-1,updated=-1
  function source(freq,type,volume,decay=0){
    const s=ctx.createBufferSource(),f=ctx.createBiquadFilter(),g=ctx.createGain()
    s.buffer=buffer;s.loop=true
    f.type=type;f.frequency.value=freq;f.Q.value=.6
    g.gain.value=volume
    s.connect(f).connect(g).connect(out)
    s.start(0,Math.random()*2)
    if(decay){
      g.gain.exponentialRampToValueAtTime(.00001,ctx.currentTime+decay)
      s.stop(ctx.currentTime+decay+.01)
    }
    return {g,f}
  }
  function start(){
    if(ctx){if(ctx.state==='suspended')ctx.resume();return}
    if(!window.AudioContext)return
    ctx=new AudioContext()
    out=ctx.createGain();out.connect(ctx.destination)
    buffer=ctx.createBuffer(1,ctx.sampleRate*4,ctx.sampleRate)
    const a=buffer.getChannelData(0)
    for(let j=0;j<a.length;j++)a[j]=Math.random()*2-1
    bed=source(230,'lowpass',.13)
    wind=source(600,'bandpass',0)
  }
  function update(p,pause){
    if(!ctx)return
    if(pause && !fault.paused)fault.pause()
    const t=ctx.currentTime,next=muted||pause?0:.72
    if(next!==volume){
      volume=next
      out.gain.setTargetAtTime(next,t,.027)
    }
    if(!next || t-updated<.025)return
    updated=t
    const speed=Math.hypot(p.vx,p.vy,p.vz)
    bed.g.gain.setTargetAtTime(.18/(1+p.y*.06),t,.25)
    wind.g.gain.setTargetAtTime(.014+.0013*speed+.00012*speed*speed,t,.12)
    wind.f.frequency.setTargetAtTime(300+speed*21,t,.16)
  }
  function play(k,v){
    if(!ctx||muted)return
    if(k==='death'){
      fault.currentTime=0
      fault.play().catch(()=>{})
      return
    }
    if(k==='land'){source(205,'lowpass',Math.min(v*.046,1.5),.35);source(1100,'bandpass',.21,.15)}
    else if(k==='step'){source(313+Math.random()*69,'lowpass',.55,.16);source(v?1200:1900,'bandpass',.11,.115)}
    else if(k==='hook'||k==='release'){
      const f=source(k==='hook'?4500:1800,'bandpass',.19,.31).f
      f.frequency.exponentialRampToValueAtTime(370,ctx.currentTime+.19)
      source(760,'lowpass',.49,.078)
    }else source(605,'lowpass',.38,.2)
  }
  return {play,update,start,stopFault,toggle(){
    muted=!muted
    if(muted)stopFault()
    return muted
  }}
}
