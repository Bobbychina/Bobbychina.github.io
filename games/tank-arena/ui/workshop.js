import {SAMPLES} from '../core/samples.js';
import {compile,SCRIPT_LIMIT} from '../core/script.js';
import {bot} from '../core/pilots.js';
import {$,label,api,dialog,read,store,message} from './common.js';

const serviceText = {
  local:'本机服务。上传后在本机排位，房间码可用另一窗口试打。',
  cloud:'榜单与回放公开。登录后可报名或约战。',
  lan:'此服务只开真人房。脚本可在本地试跑，排位请打开脚本服务。',
  offline:'脚本服务暂不可用。你仍可本地试跑、导入和导出。'
};

export function createWorkshop({board,navigate,openRoom,enrolled}) {
  const source=$('#source'), name=$('#bot-name'), select=$('#sample'), feedback=$('#lab-msg');
  let caps={mode:'offline'}, dirty=false, parsed, lastSelect=0;
  const signIn=$('#league-sign-in');
  let account='unavailable';
  function renderSession() {
    const cloud=caps.mode==='cloud';
    signIn.hidden=!cloud||account!=='guest';
    $('#submit').disabled=$('#challenge').disabled=!caps.script || (cloud&&account!=='signed-in');
    const hint=account==='checking'?'正在验证站点登录…':account==='unavailable'?'暂时无法验证登录，可刷新重试。':serviceText[caps.mode];
    label($('#service-info'),cloud?hint:serviceText[caps.mode]);
  }
  async function refreshSession() {
    if (caps.mode!=='cloud') return;
    account='checking'; renderSession();
    try {
      const session=await api('session');
      account=session.signedIn===true?'signed-in':'guest';
    } catch { account='unavailable'; }
    renderSession();
  }
  for (const sample of SAMPLES) select.add(new Option(sample.name,String(select.length)));
  const draft=read('draft',null);
  function check() {
    let msg='';
    try { parsed=compile(source.value); }
    catch (err) { parsed=null; msg=err.message; }
    const saved=store('draft',{name:name.value,source:source.value,sample:select.selectedIndex});
    source.setAttribute('aria-invalid',String(!parsed));
    message($('#diagnostic'),msg || (saved?'语法通过，草稿已保存':'语法通过，浏览器未保存草稿，请导出。'),!parsed);
    label($('#size'),new TextEncoder().encode(source.value).length+' / '+SCRIPT_LIMIT+' B');
    lastSelect=select.selectedIndex;
    dirty=source.value!==SAMPLES[lastSelect]?.source || name.value!==SAMPLES[lastSelect]?.name;
    message(feedback,'');
    return parsed;
  }
  function replace(item) {
    name.value=item.name;
    source.value=item.source;
    check();
  }
  if (draft && typeof draft.source==='string' && typeof draft.name==='string') {
    select.selectedIndex=SAMPLES[draft.sample]?draft.sample:0;
    replace(draft);
  } else replace(SAMPLES[0]);
  source.oninput=name.oninput=check;
  source.addEventListener('keydown',e=>{
    if (e.key==='Tab' && !e.shiftKey && !e.ctrlKey && !e.altKey) {
      // A selected line can be indented. Normal Tab still leaves the editor.
      if (source.selectionStart===source.selectionEnd) return;
      e.preventDefault();
      const chunk=source.value.slice(source.selectionStart,source.selectionEnd);
      source.setRangeText(chunk.replace(/^/gm,'  '),source.selectionStart,source.selectionEnd,'end');
      check();
    }
  });
  select.onchange=()=>{
    if (dirty && !confirm('切换示例会替换当前草稿。继续吗？')) {
      select.selectedIndex=lastSelect; return;
    }
    replace(SAMPLES[select.selectedIndex]);
  };
  $('#manual').onclick=()=>{
    const popup=dialog('脚本 Docs','',true);
    const body=$('#dialog-body');
    body.append($('#script-docs').content.cloneNode(true));
    for (const jump of body.querySelectorAll('[data-doc-section]')) {
      jump.onclick=()=>{
        const heading=body.querySelector('#'+jump.dataset.docSection);
        heading.focus({preventScroll:true});
        heading.scrollIntoView({block:'start'});
      };
    }
    for (const copy of body.querySelectorAll('[data-doc-copy]')) {
      copy.onclick=async()=>{
        const example=body.querySelector('#'+copy.dataset.docCopy);
        const status=copy.parentElement.querySelector('[role="status"]');
        try {
          await navigator.clipboard.writeText(example.textContent.trim());
          label(status,'已复制');
        } catch {
          if (!popup.open || !example.isConnected) return;
          const range=document.createRange();
          range.selectNodeContents(example);
          const selection=window.getSelection();
          selection.removeAllRanges();
          selection.addRange(range);
          label(status,'已选中代码，请手动复制。');
        }
      };
    }
  };
  async function readFile(file) {
    if (file.size>SCRIPT_LIMIT) throw new Error('文件超过 6 KiB。');
    try {
      const content=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
      return {name:file.name.replace(/\.[^.]+$/,'').slice(0,16) || '本地脚本',source:content};
    } catch {
      throw new Error('请使用可读取的 UTF-8 文本文件。');
    }
  }
  $('#load').onclick=()=>$('#file').click();
  $('#file').onchange=async()=>{
    const file=$('#file').files[0];
    $('#file').value='';
    if (!file) return;
    try {
      const item=await readFile(file);
      if (dirty && !confirm('导入会替换当前草稿。继续吗？')) return;
      replace(item);
    } catch (err) {
      message(feedback,err.message,true);
    }
  };
  $('#save').onclick=()=>{
    const link=document.createElement('a');
    link.download=(name.value.trim() || 'tank')+'.tank';
    link.href=URL.createObjectURL(new Blob([source.value],{type:'text/plain;charset=utf-8'}));
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),3000);
  };
  function current() {
    const program=check();
    if (!program) {source.focus();return null;}
    const title=name.value.trim().normalize('NFKC');
    if (!/^[\p{L}\p{N}_-]{1,16}$/u.test(title)) {
      message(feedback,'名称限 1 至 16 个汉字、字母、数字、下划线或短横线。',true);
      name.focus();
      return null;
    }
    return {name:title,source:source.value};
  }
  const rival=$('#rival'), rivalFile=$('#rival-file'), swap=$('#swap-rival');
  let localOpponent;
  rival.onchange=()=>{
    swap.hidden=rival.value!=='file';
    if (!swap.hidden && !localOpponent) rivalFile.click();
  };
  swap.onclick=()=>rivalFile.click();
  rivalFile.oncancel=()=>{ if (!localOpponent) { rival.value='1'; swap.hidden=true; } };
  rivalFile.onchange=async()=>{
    const file=rivalFile.files[0];
    rivalFile.value='';
    if (!file) return;
    try {
      const item=await readFile(file);
      localOpponent={name:item.name,program:compile(item.source)};
      rival.value='file';
      label(rival.selectedOptions[0],item.name);
      swap.hidden=false;
      message(feedback,'');
    } catch (err) {
      rivalFile.oncancel();
      message(feedback,'对手脚本无法运行。'+err.message,true);
    }
  };
  $('#trial').onclick=()=>{
    const entry=current();
    if (!entry) return;
    const program=parsed, opponent=rival.value;
    if (opponent==='file' && !localOpponent) { rivalFile.click(); return; }
    const player=opponent==='player';
    const right=opponent==='file'?localOpponent:null;
    const other=right?.name ?? rival.selectedOptions[0].textContent;
    navigate('play');
    board.launch({mode:'test',seed:board.seed,back:'lab',count:player?1:0,
      names:player?['你',entry.name]:[entry.name,other===entry.name?other+' (2)':other],
      note:player?'你控制青色坦克，橙色由当前草稿控制。':'本机自动对战，不计入排行榜。',
      pilots:()=>player?[null,program.pilot()]:[program.pilot(),right?right.program.pilot():bot(Number(opponent))]});
  };
  $('#challenge').onclick=()=>{
    const entry=current();
    if (entry) openRoom('script',entry);
  };
  $('#submit').onclick=()=>{
    const entry=current();
    if (!entry) return;
    const popup=dialog('上传参赛',`<p id="confirm-text"></p>
      <p>名称、比分与回放可供榜单访客查看，源码保存在比赛服务上。参赛后不能覆盖旧版本，修改后请换名上传。</p>
      <div class="actions"><button class="primary" id="confirm-entry" type="button">确认参赛</button>
      <button class="plain" id="cancel-entry" type="button">取消</button></div>
      <p role="status" id="submit-msg" class="message"></p>`);
    label($('#confirm-text'),'把「'+entry.name+'」提交到'+(caps.mode==='local'?'本机':'当前')+'比赛服务，自动进行固定基准挑战；和其他玩家的脚本约战不计分。');
    $('#cancel-entry').onclick=()=>popup.close();
    const submit=$('#confirm-entry'), msg=$('#submit-msg');
    submit.onclick=async()=>{
      submit.disabled=true;
      message(msg,'正在提交…');
      try {
        const result=await api('scripts',entry);
        if (popup.open && submit.isConnected) {
          popup.close();
          enrolled(result);
          navigate('league');
        } else message(feedback,'脚本已报名，可在排行榜查看。');
      } catch (err) {
        message(msg,err.message,true);
        if (err.status===401) {
          popup.close();
          message(feedback,err.message,true);
          account='guest'; renderSession(); signIn.focus();
        }
      } finally {submit.disabled=false;}
    };
  };
  return {refreshSession,settings(value) {
    caps=value;
    renderSession();
  }};
}
