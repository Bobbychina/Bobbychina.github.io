// Only loaded on an article after the account is known. No comment text goes into storage.
const sitekey='0x4AAAAAAFG_gA9qpBv-0gsz';
function verification(host, retry) {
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
      try {
        id=window.turnstile.render(host,{
          sitekey,action:'comment',theme:'auto',language:I18N.turnstileLanguage(),
          'error-callback':failed,'expired-callback':failed,'timeout-callback':failed,
          callback:()=>{if(version===generation)retry.hidden=true;}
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
  start();
  return {
    token() {
      try { if (id!==null) return window.turnstile.getResponse(id); } catch {}
      retry.hidden=false;
      return '';
    },
    reset() {
      try { if (id!==null) window.turnstile.reset(id); } catch { retry.hidden=false; }
    }
  };
}

function confirmText(text,submitted,edited) {
  // Never delete part of a replacement. setRangeText also adjusts the current caret.
  if (!edited && text.value===submitted) text.value='';
  else if (text.value.length>submitted.length && text.value.startsWith(submitted))
    text.setRangeText('',0,submitted.length,'preserve');
}
const normalized=value=>value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g,'')
  .replace(/\r\n?/g,'\n').replace(/\n{3,}/g,'\n\n').trim();

export function mountCommentForm(container,{el,user,identify,loginUrl,slug,post,reload}) {
  const form=el('form','cmt-form');
  const name=el('input','cmt-name'), text=el('textarea','cmt-text');
  name.maxLength=40;
  text.rows=4;
  text.maxLength=2000;
  try { name.value=localStorage.getItem('bobbycn.cmt.name') || ''; } catch {}
  const host=el('div','cmt-cf'), retry=el('button','btn');
  retry.id='cmt-verify-retry';
  retry.type='button';
  const row=el('div','cmt-row'), send=el('button','cmt-send'), msg=el('span','cmt-msg');
  const login=el('a','text-link');
  login.href=loginUrl;
  login.hidden=true;
  login.target='_blank';
  login.rel='noopener';
  send.type='submit';
  msg.setAttribute('role','status');
  row.append(send,msg,login);
  form.append(name,text,host,retry,row);
  container.replaceChildren(form);
  for (const [node,key] of [[send,'site.copy.7e56509428cb'],[login,'games.login.do'],[retry,'blog.verifyAgain']])
    I18N.bind(node,'textContent',()=>I18N.t(key));
  for (const [node,key] of [[name,'site.copy.e8a8a9ff191b'],[text,'site.copy.1171ffa79cae']])
    I18N.bind(node,'placeholder',()=>{
      node.setAttribute('aria-label',I18N.t(key));
      return I18N.t(key);
    });
  const widget=verification(host,retry);
  let pending=null, revision=0, composing=false;
  text.addEventListener('input',()=>revision++);
  text.addEventListener('compositionstart',()=>{composing=true;});
  text.addEventListener('compositionend',()=>{composing=false;});
  function note(key,kind='err') {
    msg.className='cmt-msg '+kind;
    I18N.bind(msg,'textContent',typeof key==='function'?key:()=>I18N.t(key));
  }
  function needsLogin() {
    login.hidden=false;
    note('blog.commentLogin');
  }
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if (send.disabled || composing) return;
    const raw=text.value, body=raw.trim(), author=name.value.trim(), submittedAt=revision;
    if (!body) return note('site.copy.9ddcc549d251');
    const cfToken=widget.token();
    if (!cfToken) return note('site.copy.21a059099d9f');
    const same=pending && pending.body===body && pending.author===author;
    if (pending && !same && !confirm(I18N.t('blog.commentChanged'))) return;
    send.disabled=true;
    login.hidden=true;
    note('site.copy.364970d8168c','');
    let dispatched=false;
    try {
      const now=await identify();
      if (!now || now.id!==user.id) return needsLogin();
      const attempt=same ? pending : {body,author,requestId:crypto.randomUUID()};
      pending=attempt;
      try { localStorage.setItem('bobbycn.cmt.name',author); } catch {}
      dispatched=true;
      const result=await post({slug,...attempt,cfToken});
      if (!result.ok) {
        if (!same && result.status<500) pending=null;
        if (result.status===401 || result.status===403) return needsLogin();
        if (result.status>=500) return note('blog.commentUnknown');
        return note(()=>I18N.error(result.data,result.status));
      }
      const comment=result.data?.comment;
      if (comment?.id!==attempt.requestId || comment.body!==normalized(body))
        return note('blog.commentUnknown');
      pending=null;
      if (!composing) confirmText(text,raw,revision!==submittedAt);
      note(text.value?'blog.commentLater':'site.copy.49e9dbee1fa2','ok');
      reload();
    } catch {
      note(dispatched?'blog.commentUnknown':'blog.commentService');
    } finally {
      send.disabled=false;
      if (dispatched) widget.reset();
    }
  });
}
