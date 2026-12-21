'use strict';
let services = {};
const el = id => document.getElementById(id);
const minute = () => Math.floor(Date.now()/60000);
const clock = t => new Date(t*60000).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'});
const labels = {'+':'正常','-':'检查失败','?':'未知'};
const hint = '点击时间格查看详情，或用左右方向键移动。';

function parse(data) {
  if (JSON.stringify(data.keys)!==JSON.stringify(Object.keys(services)) ||
      !Array.isArray(data.rows) || data.rows.length>1440) throw Error('schema');
  const samples = new Map();
  for (const [t, codes] of data.rows) {
    if (!Number.isSafeInteger(t) || t>minute()+1 || typeof codes!=='string' ||
        !/^[+?-]+$/.test(codes) || codes.length!==data.keys.length || samples.has(t)) throw Error('sample');
    samples.set(t,codes);
  }
  return samples;
}

function draw(samples, unavailable=false) {
  const now=minute(), latest=Math.max(...samples.keys());
  const fresh=!unavailable && now-latest<=2;
  const end=Math.max(now,latest);
  const current=fresh?samples.get(latest):'?'.repeat(Object.keys(services).length);
  const failed=current.split('-').length-1;
  el('summary').textContent=!fresh?'状态暂不可用':failed?failed+' 项检查失败':
      current.includes('?')?'部分服务状态未知':'所有服务正常';
  el('updated').textContent='近 24 小时，每分钟检查一次。'+
      (samples.size?'最近采样 '+new Date(latest*60000).toLocaleString('zh-CN'):'等待采样')+
      (unavailable?'，本次读取失败。':!fresh && samples.size?'，数据已过期。':'');
  const list=el('services');
  const focus=document.activeElement;
  const previous=list.contains(focus)?focus.id:null;
  list.replaceChildren();
  Object.entries(services).forEach(([key,{title,link:path}],i)=>{
    const row=document.createElement('article');
    row.innerHTML='<div class="row"><h2><a></a></h2><small></small><b></b></div><div class="track"></div>';
    const [link,rate,state,track]=row.querySelectorAll('a,small,b,.track');
    link.href=path;
    link.textContent=title;
    state.dataset.state=current[i];
    state.textContent=labels[current[i]];
    let total=0,passed=0;
    for(let col=0;col<24;col++){
      const stop=end+1-(23-col)*60;
      let good=0,bad=0;
      for(let t=stop-60;t<stop;t++){
        const c=samples.get(t)?.[i];
        if(c==='+')good++;
        if(c==='-')bad++;
      }
      total+=good+bad;
      passed+=good;
      const bar=document.createElement('button');
      bar.id=key+col;
      bar.type='button';
      bar.tabIndex=col===23?0:-1;
      bar.dataset.state=bad?'-':good?'+':'?';
      if(!bad && good && good<60)bar.dataset.partial='';
      const info=title+' '+clock(stop-60)+' 至 '+clock(stop-1)+'，正常 '+good+'，失败 '+bad+'，未知 '+(60-good-bad);
      bar.setAttribute('aria-label',info);
      bar.onfocus=bar.onclick=()=>{el('inspection').textContent=info};
      bar.onkeydown=e=>{
        if(e.key==='ArrowLeft')bar.previousElementSibling?.focus();
        if(e.key==='ArrowRight')bar.nextElementSibling?.focus();
      };
      track.append(bar);
    }
    rate.textContent=total?'通过率 '+(Math.floor(10000*passed/total)/100).toFixed(2)+'%（'+total+' 次）':'无有效样本';
    list.append(row);
  });
  if(previous)el(previous)?.focus({preventScroll:true});
  else el('inspection').textContent=hint;
}

let last=new Map();
async function update(){
  const button=el('refresh');
  if(button.disabled)return;
  button.disabled=true;
  const ctrl=new AbortController();
  const timeout=setTimeout(()=>ctrl.abort(),10000);
  try {
    {
      const catalog=await fetch('/status/services.json',{cache:'no-store',credentials:'omit',signal:ctrl.signal});
      if(!catalog.ok)throw Error('catalog');
      const items=await catalog.json();
      if(!items || !Object.keys(items).length || !Object.entries(items).every(([id,item])=>
        /^[a-z][a-z0-9-]*$/.test(id) && typeof item.title==='string' && /^\/[a-z0-9/-]*$/.test(item.link) && !item.link.startsWith('//')))throw Error('catalog');
      if(JSON.stringify(services)!==JSON.stringify(items))last=new Map();
      services=items;
    }
    const response=await fetch('/status-data/day.json',{cache:'no-store',credentials:'omit',signal:ctrl.signal});
    if(!response.ok)throw Error('unavailable');
    last=parse(await response.json());
    draw(last);
  }catch{draw(last,true)}
  finally{clearTimeout(timeout);button.disabled=false}
}
el('refresh').hidden=false;
el('refresh').onclick=update;
document.addEventListener('visibilitychange',()=>{if(!document.hidden)update()});
setInterval(()=>{if(!document.hidden)update()},60000);
update();
