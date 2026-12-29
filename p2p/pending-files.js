// Only pre-connection selections live here. Never persist files, restore them
// to a different room or enqueue a file without a fresh, explicit action.
export function pendingFiles({offer,translate}) {
  const section=document.getElementById('held-files');
  const list=document.getElementById('held-list');
  const again=document.getElementById('offer-again');
  let kept=null, activeCode='';
  function discard() {
    kept=null;
    section.hidden=again.hidden=true;
    list.replaceChildren();
  }
  function show(code) {
    activeCode=code;
    if (!kept) return;
    if (code && code!==kept.code) return discard();
    section.hidden=false;
    again.hidden=!code;
    document.getElementById('held-note').textContent=translate(
      code?'reviewFiles':'notOffered',{count:kept.files.length});
  }
  function keep(code,files) {
    if (!files.length) return;
    if (kept?.code===code) files=[...kept.files,...files];
    kept={code,files};
    list.replaceChildren(...files.map(file=>{
      const li=document.createElement('li');
      li.style.overflowWrap='anywhere';
      li.textContent=file.name;
      return li;
    }));
    show('');
  }
  again.onclick=()=>{
    if (!kept || kept.code!==activeCode) return discard();
    if (offer(kept.files)) discard();
  };
  document.getElementById('forget-files').onclick=discard;
  return {keep,show,discard,get count(){return kept?.files.length || 0;}};
}
