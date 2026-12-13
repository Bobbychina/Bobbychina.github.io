import {icon} from './icons.js';
export const $ = selector => document.querySelector(selector);
export const all = selector => [...document.querySelectorAll(selector)];
export function label(el,value) {
  const text = String(value);
  if (el.textContent !== text) el.textContent = text;
}
export function button(el,symbol,text,compact=false) {
  el.replaceChildren();
  if (symbol) el.innerHTML=icon(symbol);
  if (compact) { el.title=text; el.setAttribute('aria-label',text); }
  else el.append(document.createTextNode(text));
}
export function message(el,text,error=false) {
  label(el,text);
  el.classList.toggle('bad',error);
}
export function store(key,value) {
  try { localStorage.setItem('arena.'+key,JSON.stringify(value)); return true; }
  catch { return false; }
}
export function read(key,def) {
  try { return JSON.parse(localStorage.getItem('arena.'+key)) ?? def; }
  catch { return def; }
}
export async function api(path,body,token) {
  const init = {signal:AbortSignal.timeout(7000),headers:{},cache:'no-store'};
  if (body !== undefined) {
    init.method='POST';
    init.headers['Content-Type']='application/json';
    init.body=JSON.stringify(body);
  }
  if (token) init.headers['X-Player-Token']=token;
  let res, data;
  try {
    res=await fetch('./api/'+path,init);
    data=await res.json();
  } catch {
    throw new Error('连不上比赛服务，请检查连接后重试。');
  }
  if (!res.ok) {
    const err = new Error(data.error || '请求失败，请重试。');
    err.status=res.status;
    throw err;
  }
  return data;
}
export function dialog(title,body,wide=false) {
  const el=$('#dialog');
  el.classList.toggle('wide',wide);
  label($('#dialog-title'),title);
  $('#dialog-body').innerHTML=body;
  if (!el.open) el.showModal();
  el.scrollTop=0;
  return el;
}
export const clock = seconds => String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(Math.floor(seconds%60)).padStart(2,'0');
