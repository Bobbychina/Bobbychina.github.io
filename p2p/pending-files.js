// Only pre-connection selections live here. Never persist files, restore them
// to a different room or enqueue a file without a fresh, explicit action.
export function pendingFiles({offer,translate}) {
  const section=document.getElementById('held-files');
  const list=document.getElementById('held-list');
  const again=document.getElementById('offer-again');
  let kept=null, timer, activeCode='';
  function discard() {
    clearTimeout(timer);
    kept=null;
    section.hidden=again.hidden=true;
    list.replaceChildren();
  }
  function show(code) {
    activeCode=code;
    if (!kept) return;
    if ((code && code!==kept.code) || Date.now()>=kept.expires) return discard();
    section.hidden=false;
    again.hidden=!code;
    document.getElementById('held-note').textContent=translate(
      code?'reviewFiles':'notOffered',{count:kept.files.length});
  }
  function keep(code,files) {
    if (!files.length) return;
    discard();
    kept={code,files,expires:Date.now()+900000};
    list.replaceChildren(...files.map(file=>{
      const li=document.createElement('li');
      li.style.overflowWrap='anywhere';
      li.textContent=file.name;
      return li;
    }));
    timer=setTimeout(discard,900000);
    show('');
  }
  again.onclick=()=>{
    if (!kept || kept.code!==activeCode || Date.now()>=kept.expires) return discard();
    if (offer(kept.files)) discard();
  };
  document.getElementById('forget-files').onclick=discard;
  return {keep,show,discard};
}
