'use strict';
let services = {};
const el = id => document.getElementById(id);
const minute = () => Math.floor(Date.now()/60000);
// Stay useful if the main site's scripts or dictionaries are unavailable.
function statusLocale() {
  let stored;
  try { stored = localStorage.getItem('bobbychina.lang'); } catch {}
  const explicit = new URLSearchParams(location.search).get('lang');
  for (const value of [explicit,stored,...(navigator.languages || [navigator.language])]) {
    const code = (value || '').toLowerCase().replace(/_/g,'-');
    if (/^zh-(tw|hk|mo|hant)(-|$)/.test(code)) return 'zh-TW';
    if (/^zh(-|$)/.test(code)) return 'zh-CN';
    if (/^en(-|$)/.test(code)) return 'en';
  }
  return 'zh-CN';
}

const lang = statusLocale();
document.documentElement.lang = lang;
const say = (cn,tw,en) => lang==='en'?en:lang==='zh-TW'?tw:cn;
const attr = say(null,'data-tw','data-en');
if (attr) for (const node of document.querySelectorAll('['+attr+']')) node.textContent=node.getAttribute(attr);
el('services').setAttribute('aria-label',say('各服务的每小时检查结果','各服務每小時的檢查結果','Hourly results by service'));
const titles = {
  home: ['主站','Main site'],
  blog: ['部落格與文章介面','Blog and articles API'],
  games: ['遊戲廳','Arcade'],
  tank: ['坦克對戰與排行榜','Tank matches and rankings'],
  racing: ['賽車連線中繼','Racing relay']
};
const time = new Intl.DateTimeFormat(lang,{hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const clock = t => time.format(t*60000);
const labels = {'+':say('正常','正常','Passed'),'-':say('检查失败','檢查失敗','Failed'),'?':say('未知','未知','Unknown')};
const inspection=el('inspection');
let selected;

function hour(samples,i,start,oldest,end) {
  let good=0,bad=0;
  const last=Math.min(end,start+59);
  for (let t=Math.max(oldest,start); t<=last; t++) {
    const c=samples.get(t)?.[i];
    if (c==='+') good++;
    if (c==='-') bad++;
  }
  const expired=Math.max(0,oldest-start);
  const unknown=last-start+1-good-bad-expired;
  const description=clock(start)+say(' 至 ',' 至 ',' – ')+clock(last)+
    say('，正常 ','，正常 ', ', passed ')+good+say('，失败 ','，失敗 ',', failed ')+bad+
    say('，未知 ','，未知 ',', unknown ')+unknown+(expired?say('，已移出 ','，已移出 ',', expired ')+expired:'')+
    (last<start+59?say('，仍在采样','，仍在採樣',', still sampling'):'');
  return {good,bad,unknown,description};
}

// A cell moves by one minute at each refresh. Pin the actual interval, not
// the column number. One element follows the selected row across redraws.
function inspect(bar,start,description) {
  const track=bar.parentElement;
  const old=el('services').querySelector('[aria-pressed="true"]');
  if (old) old.setAttribute('aria-pressed','false');
  for (const b of track.children) b.tabIndex=b===bar?0:-1;
  bar.setAttribute('aria-pressed','true');
  selected={key:track.dataset.key,start};
  track.after(inspection);
  inspection.hidden=false;
  inspection.textContent=description;
}

function bindTrack(track) {
  const choose=(e)=>{
    const rect=track.getBoundingClientRect();
    const count=track.children.length;
    const i=Math.floor((e.clientX-rect.left)*count/rect.width);
    const target=track.children[Math.max(0,Math.min(count-1,i))];
    if (target!==document.activeElement) target.focus({preventScroll:true});
    else target.click();
  };
  let origin;
  track.onpointerdown=e=>{
    if (!e.isPrimary || e.button!==0) return;
    origin={id:e.pointerId,x:e.clientX};
    track.setPointerCapture(e.pointerId);
  };
  track.onpointermove=e=>{
    if (origin?.id===e.pointerId && Math.abs(e.clientX-origin.x)>4) choose(e);
  };
  track.onpointerup=e=>{
    if (origin?.id!==e.pointerId) return;
    origin=null;
    choose(e);
    inspection.scrollIntoView({block:'nearest'});
  };
  track.onlostpointercapture=track.onpointercancel=()=>{origin=null;};
  track.onkeydown=e=>{
    const next=e.key==='ArrowLeft'?e.target.previousElementSibling:
      e.key==='ArrowRight'?e.target.nextElementSibling:null;
    if (!next) return;
    e.preventDefault();
    next.focus();
    inspection.scrollIntoView({block:'nearest'});
  };
}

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
  el('summary').textContent=!fresh?say('状态暂不可用','狀態暫不可用','Status unavailable'):
    failed ? failed+say(' 项检查失败',' 項檢查失敗',failed===1?' check failed':' checks failed'):
    current.includes('?')?say('部分服务状态未知','部分服務狀態未知','Some results unknown'):
      current.length+say(' 项检查通过',' 項檢查通過',current.length===1?' check passed':' checks passed');
  el('updated').textContent=say('近 24 小时，每分钟检查一次。','近 24 小時，每分鐘檢查一次。','Last 24 hours, checked every minute. ')+
    (samples.size?say('最近采样 ','最近採樣 ','Last sample ')+new Date(latest*60000).toLocaleString(lang):say('等待采样','等待採樣','Waiting for samples'))+
    (unavailable?say('，本次读取失败。','，本次讀取失敗。','. Refresh failed.'):
      !fresh && samples.size?say('，数据已过期。','，資料已過期。','. Data is out of date.'):'');
  const list=el('services');
  const focus=document.activeElement;
  const hadFocus=list.contains(focus) && focus.matches('.track button');
  const oldest=end-1439;
  list.replaceChildren();
  inspection.hidden=true;
  if (selected && (!services[selected.key] || selected.start+60<=oldest || selected.start>end)) {
    selected=null;
    inspection.textContent=say('所选时段已移出近 24 小时，或检查项目已更新。','所選時段已移出近 24 小時，或檢查項目已更新。','This hour has left the 24-hour window or the monitored services have changed.');
    inspection.hidden=false;
    list.before(inspection);
  }
  // Split the oldest/newest hour as the 24h window moves. Aligned slots
  // preserve the selected interval without dropping or double-counting minutes.
  const offset=selected?((oldest-selected.start)%60+60)%60:0;
  const columns=offset?25:24;
  let restore;
  Object.entries(services).forEach(([key,{title:name,link:path}],i)=>{
    const title=Object.hasOwn(titles,key)?say(name,...titles[key]):name;
    const row=document.createElement('article');
    row.innerHTML='<div class="row"><h2><a></a></h2><small></small><b></b></div><div class="track"></div>';
    const [link,rate,state,track]=row.querySelectorAll('a,small,b,.track');
    link.href=path;
    link.textContent=title;
    state.dataset.state=current[i];
    state.textContent=labels[current[i]];
    track.dataset.key=key;
    const pinned=selected?.key===key?selected.start:null;
    track.style.setProperty('--hours',columns);
    let total=0,passed=0;
    for(let col=0;col<columns;col++){
      const start=oldest-offset+col*60;
      const {good,bad,unknown,description}=hour(samples,i,start,oldest,end);
      total+=good+bad;
      passed+=good;
      const bar=document.createElement('button');
      bar.id=key+col;
      bar.type='button';
      bar.tabIndex=col===columns-1?0:-1;
      bar.dataset.state=bad?'-':good?'+':'?';
      if(!bad && good && unknown)bar.dataset.partial='';
      const info=title+' '+description;
      bar.setAttribute('aria-label',info);
      bar.setAttribute('aria-pressed','false');
      bar.onclick=bar.onfocus=()=>inspect(bar,start,info);
      track.append(bar);
      if (start===pinned) restore=()=>{
        if (hadFocus) bar.focus({preventScroll:true});
        else inspect(bar,start,info);
      };
    }
    bindTrack(track);
    rate.textContent=total?say('24 小时通过率 ','24 小時通過率 ','24h pass rate ')+
      (Math.floor(10000*passed/total)/100).toFixed(2)+say('%（','%（','% (')+total+
      say(' 次）',' 次）',total===1?' check)':' checks)'):say('无有效样本','無有效樣本','No valid samples');
    list.append(row);
  });
  restore?.();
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
