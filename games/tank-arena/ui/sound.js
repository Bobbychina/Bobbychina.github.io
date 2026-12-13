import {read,store,button} from './common.js';

// Small synthesized arcade cues. The audio context is unlocked by a user gesture.
export function sounds(control) {
  let enabled=!!read('sound',true), ac;
  function unlock() {
    if (!enabled || !window.AudioContext) return;
    ac ??= new AudioContext();
    if (ac.state==='suspended') ac.resume().catch(()=>{});
  }
  function tone(from,to,duration,volume,wave='square',delay=0) {
    if (!ac || !enabled || ac.state!=='running') return;
    const osc=ac.createOscillator(),gain=ac.createGain();
    const start=ac.currentTime+delay;
    osc.type=wave;
    osc.frequency.setValueAtTime(from,start);
    osc.frequency.exponentialRampToValueAtTime(to,start+duration);
    gain.gain.setValueAtTime(volume,start);
    gain.gain.exponentialRampToValueAtTime(0.0001,start+duration);
    osc.connect(gain).connect(ac.destination);
    osc.start(start);
    osc.stop(start+duration);
  }
  function play(type) {
    if (type==='fire') tone(260,60,.15,.075,'triangle');
    if (type==='bounce') tone(870,580,.08,.022,'sine');
    if (type==='hit') tone(135,26,.4,.09,'sawtooth');
    if (type==='go') tone(650,800,.18,.055,'triangle');
    if (type==='tick') tone(380,380,.08,.045,'triangle');
    if (type==='finish') [330,440,660,880].forEach((f,i)=>tone(f,f,.25,.046,'triangle',i*.1));
  }
  const paint=()=>button(control,enabled?'sound':'mute',enabled?'关闭音效':'打开音效',true);
  control.addEventListener('click',()=>{
    enabled=!enabled;
    store('sound',enabled);
    paint(); unlock(); play('go');
  });
  paint();
  return {play,unlock};
}
