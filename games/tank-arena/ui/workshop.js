import {SAMPLES} from '../core/samples.js';
import {compile,SCRIPT_LIMIT} from '../core/script.js';
import {bot} from '../core/pilots.js';
import {$,label,api,dialog,read,store,message} from './common.js';

const serviceText = {
  local:'本机服务。上传后在本机排位，房间码可用另一窗口试打。',
  cloud:'脚本服务。上传后自动排位，也可以发房间码约战。',
  lan:'此服务只开真人房。脚本可在本地试跑，排位请打开脚本服务。',
  offline:'游戏厅版支持本地试跑和导入导出，不开放联机、上传或排行榜。'
};
const guide = `
<h3>先跑一个示例</h3>
<p>选示例，修改代码，点「测试脚本」。可以对战内置 AI、选择另一个脚本文件，或选「我来操作」亲自挑战。草稿保存在当前浏览器，导出可保存为 .tank 文件。</p>
<h3>一个决策函数</h3>
<p>使用受限的 JavaScript 风格语法。可直接写函数体，也可用 <code>function step() { … }</code> 包裹。支持数字、布尔值、比较、四则运算、余数、逻辑、三元表达式、顶层 <code>let</code> 变量、赋值、<code>if / else</code>、注释和 <code>return</code>。赋值后写分号。</p>
<p><code>return { drive: 1, turn: steer(route), fire: shot == 1 };</code></p>
<p>每秒 60 帧，每 3 帧决策一次。drive 和 turn 取 −1 到 1，正值前进或右转，负值后退或左转。绝对值控制未来 3 帧中执行几帧，四舍五入。fire 为真时尝试开火。每次决策重新计算临时变量，用 <code>mem.变量名</code> 记忆最多 32 个数，每局从 0 开始。</p>
<h3>读懂战场</h3>
<p>画布 880 × 560，左上角为原点，向右是 x，向下是 y。角度用弧度，正右为 0，顺时针为正，转一帧为 π/64。速度单位为像素每帧。距离单位是像素。</p>
<p><code>me</code> 和 <code>enemy</code> 可读取 <code>.x .y .vx .vy .angle .id .ammo .cooldown</code>。id 为 0 或 1，ammo 为可用弹数，cooldown 为剩余冷却帧。</p>
<p><code>width height frame time round score rivalScore</code> 分别为宽、高、本局已过帧数、剩余秒数、局号、己方与对方比分。</p>
<p><code>range</code> 为双方距离，<code>bearing</code> 为转到对手所需角度，<code>visible</code> 表示中间无遮挡。<code>route</code> 为沿最短路前进需转的角度。最后 8 秒 <code>rush</code> 为真，导航目标切换为中心。<code>centerDistance</code> 为到中心的距离。</p>
<p><code>shot</code> 代表当前朝向的命中预测，1 击中对方，−1 反弹击中自己，0 未命中。<code>probe(a)</code> 用绝对角度 a 预测，假设坦克静止。<code>ray(a)</code> 返回到墙或边界的距离。两种函数合计最多写 12 次。</p>
<p><code>hasAim</code> 表示左右 90° 内找到直射或两次以内反弹的命中方向。<code>aim</code> 为需转的角度，找不到时等于 bearing。<code>risk</code> 为静止时未来 32 帧内最早遇险的帧数，无危险为 0。<code>evade</code> 为建议的前进、后退或静止值。</p>
<p><code>wallCount</code> 与 <code>wallX(i) wallY(i) wallW(i) wallH(i)</code> 读取内墙矩形。<code>bulletCount</code> 与 <code>bulletX(i) bulletY(i) bulletVX(i) bulletVY(i) owner(i)</code> 读取炮弹与发射者编号。下标从 0 开始，越界返回 0。</p>
<h3>函数和限制</h3>
<p><code>PI TAU abs(x) sign(x) floor(x) round(x) sqrt(x) sin(x) cos(x) atan2(y,x) min(a,b) max(a,b) clamp(x,min,max) wrap(a) steer(a)</code>。wrap 把角度归到 [−π,π)，steer 将角差换成转向量。</p>
<p>可用 <code>for (let i = 0; i &lt; bulletCount; i++) { … }</code> 遍历。上限可换成 wallCount 或 1 到 32 的固定整数，不允许嵌套和修改下标。循环内的探测按最大运行次数计算，例子见「巡弋哨兵」。</p>
<p>变量名使用英文字母、数字和下划线，不能以数字开头。布尔值按 0 和 1 处理，非有限结果归零，数值范围 ±10⁹。脚本限 6 KiB，最多 768 个词法单元、380 个表达式节点。不支持无界循环、任意 JavaScript、网络、系统资源或第三方库。</p>`;

export function createWorkshop({board,navigate,openRoom,enrolled}) {
  const source=$('#source'), name=$('#bot-name'), select=$('#sample'), feedback=$('#lab-msg');
  let caps={mode:'offline'}, dirty=false, parsed, lastSelect=0;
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
  $('#manual').onclick=()=>dialog('脚本接口',guide,true);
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
    label($('#confirm-text'),'把「'+entry.name+'」提交到'+(caps.mode==='local'?'本机':'当前')+'比赛服务，自动挑战基准车和其他脚本。');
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
      } catch (err) {message(msg,err.message,true);}
      finally {submit.disabled=false;}
    };
  };
  return {settings(value) {
    caps=value;
    label($('#service-info'),serviceText[caps.mode]);
    $('#submit').disabled=$('#challenge').disabled=!caps.script;
  }};
}
