const sitekey='0x4AAAAAAFG_gA9qpBv-0gsz';
export function verification(host,retry,action) {
  let id=null, generation=0, script, timer;
  function start() {
    const version=++generation;
    retry.hidden=true;
    clearTimeout(timer);
    if (id!==null) try { window.turnstile.remove(id); } catch {}
    id=null;
    host.replaceChildren();
    function failed() {
      if (version===generation) retry.hidden=false;
    }
    function render() {
      if (version!==generation) return;
      clearTimeout(timer);
      timer=setTimeout(failed,12000);
      try {
        id=window.turnstile.render(host,{
          sitekey:host.dataset.sitekey||sitekey,action,
          theme:document.documentElement.dataset.theme||'auto',language:I18N.turnstileLanguage(),
          size:host.clientWidth && host.clientWidth<300?'compact':'flexible',
          'error-callback':failed,'expired-callback':failed,'timeout-callback':failed,
          callback:()=>{if(version===generation){clearTimeout(timer);retry.hidden=true;}}
        });
      } catch { failed(); }
    }
    if (window.turnstile) return render();
    script?.remove();
    script=document.createElement('script');
    script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async=true;
    script.onload=render;
    script.onerror=failed;
    timer=setTimeout(failed,12000);
    document.head.appendChild(script);
  }
  retry.onclick=start;
  I18N.onChange(start);
  new MutationObserver(changes=>{
    if (changes.some(c=>c.oldValue!==document.documentElement.dataset.theme)) start();
  }).observe(document.documentElement,{attributeFilter:['data-theme'],attributeOldValue:true});
  start();
  return {
    token() {
      try {
        const value=id===null?'':window.turnstile.getResponse(id);
        if (value) { clearTimeout(timer); retry.hidden=true; return value; }
      } catch {}
      retry.hidden=false;
      return '';
    },
    reset() {
      if (id===null) { retry.hidden=false; return; }
      clearTimeout(timer);
      timer=setTimeout(()=>{retry.hidden=false;},12000);
      try { window.turnstile.reset(id); } catch { retry.hidden=false; }
    }
  };
}
