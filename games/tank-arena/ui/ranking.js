import {$,api,label,message} from './common.js';
import {icon} from './icons.js';

function node(tag,text,cls) {
  const el=document.createElement(tag);
  if (cls) el.className=cls;
  if (text!==undefined) label(el,text);
  return el;
}
function link(text,action) {
  const el=node('button',text);
  el.type='button';
  el.onclick=action;
  return el;
}

export function createRanking({navigate,board}) {
  let selected=0, timer, epoch=0, last=0, lastResult=null, caps={mode:'offline'};
  let readingHistory=false;
  const rows=$('#table'), history=$('#history'), feedback=$('#rank-msg');
  function stop() { ++epoch; clearTimeout(timer); }
  function filter(id) {
    selected=id;
    lastResult=null;
    refresh();
  }
  $('#all-matches').onclick=()=>filter(0);
  $('#write').onclick=()=>navigate('lab');
  $('#refresh').onclick=()=>refresh();
  function table(data,total) {
    rows.replaceChildren();
    if (!data.length) {
      rows.append(node('p','还没有参赛脚本。到脚本工坊提交第一份策略，即可挑战基准阵容。','empty'));
      return;
    }
    const t=node('table');
    const head=t.createTHead().insertRow();
    for(const key of ['名次','脚本','进度','胜','平','负','净胜局','积分']) {
      const th=node('th',key);
      th.scope='col';
      head.append(th);
    }
    const body=t.createTBody();
    for (const [i,r] of data.entries()) {
      const row=body.insertRow();
      if (r.id===selected) row.className='selected';
      label(row.insertCell(),total?r.rank??'待定':i+1);
      const select=link(r.name,()=>filter(r.id));
      select.title='只看「'+r.name+'」的回放';
      select.setAttribute('aria-pressed',String(selected===r.id));
      row.insertCell().append(select);
      for (const value of [total?r.played+' / '+total:r.played,r.wins,r.draws,r.losses,r.net,r.points]) label(row.insertCell(),value);
    }
    rows.append(t);
  }
  async function open(id,control) {
    control.disabled=true;
    const version=epoch;
    try {
      const log=await api('replays/'+id);
      if (version!==epoch) return;
      navigate('play');
      board.watch(log);
    } catch (err) {
      if (version===epoch) message(feedback,err.message,true);
    } finally {control.disabled=false;}
  }
  function matches(list,append=false) {
    if (!append) history.replaceChildren();
    if (!history.children.length && !list.length) {
      history.append(node('p','比赛结束后，双方的对局会显示在这里。','empty'));
    }
    for (const m of list) {
      const btn=link('',()=>open(m.id,btn));
      btn.className='match';
      btn.setAttribute('aria-label','回放 '+m.a+' '+m.sa+' 比 '+m.sb+' '+m.b);
      btn.append(node('span',m.a,m.winner===0?'winner':''),node('b',m.sa+' : '+m.sb),
        node('span',m.b,m.winner===1?'winner':''));
      btn.insertAdjacentHTML('beforeend',icon('play'));
      history.append(btn);
      last=m.id;
    }
    $('#more').hidden=list.length<20;
  }
  $('#more').onclick=async()=>{
    const version=epoch;
    readingHistory=true;
    $('#more').disabled=true;
    try {
      const list=await api('matches?script='+selected+'&before='+last);
      if (epoch===version) {
        matches(list,true);
        if (!list.length) message(feedback,'已加载全部回放。');
      }
    } catch (err) {if (version===epoch) message(feedback,err.message,true);}
    finally {$('#more').disabled=false;}
  };
  async function refresh(quiet=false) {
    // Polling must not cancel an in-flight replay or collapse older pages.
    if (!quiet) stop();
    const version=epoch;
    if (!quiet) {
      readingHistory=false;
      message(feedback,'');
      $('#more').hidden=true;
      $('#all-matches').hidden=true;
      label($('#filter'),'选择对局即可观看。');
      rows.replaceChildren(node('p','读取积分…','empty'));
      history.replaceChildren(node('p','读取回放…','empty'));
    }
    if (!caps.script) {
      label($('#season'),caps.mode==='lan'?'局域网模式':'未连接比赛服务');
      rows.replaceChildren(node('p',caps.mode==='lan'?'真人房不开放排位榜。请使用本机或脚本服务。':'本地试跑可用，联网后请刷新页面。','empty'));
      history.replaceChildren(node('p','当前无法读取回放。','empty'));
      return;
    }
    try {
      const [league,games]=await Promise.all([api('leaderboard'),readingHistory?null:api('matches?script='+selected)]);
      if (version!==epoch) return;
      const current=league.rows.find(r=>r.id===selected);
      label($('#season'),(caps.mode==='local'?'本机赛季':'脚本赛季')+'，'+league.rows.length+' 个脚本'+
        (league.pending?'，还有 '+league.pending+' 组对局':'。胜 3 分，平 1 分，负 0 分。'));
      label($('#filter'),current?'只看「'+current.name+'」':league.rows.length?'选择脚本名可筛选回放。':'还没有比赛记录。');
      $('#all-matches').hidden=!selected;
      table(league.rows,league.matchesPerEntry);
      if (!readingHistory) matches(games);
      if (league.failed || league.unavailable) message(feedback,'部分排位尚未完成，请联系服务维护者检查。',true);
      else if (lastResult) message(feedback,'「'+lastResult.name+'」'+(lastResult.existing?'已经报名。':current?.rank==null?'已报名，裁判正在比赛。':'已完成本次排位。'));
      else message(feedback,'');
      if (league.pending && !league.unavailable) timer=setTimeout(()=>refresh(true),1200);
    } catch (err) {
      if (version!==epoch) return;
      message(feedback,err.message,true);
      if (!quiet) {
        rows.replaceChildren(node('p','读取失败，请刷新重试。','empty'));
        history.replaceChildren();
      }
    }
  }
  return {stop,refresh,settings(v){caps=v;},enrolled(result){selected=result.id; lastResult=result;}};
}
