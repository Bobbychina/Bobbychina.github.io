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

// Only remove the sent prefix when every intervening edit stayed after it.
// Replacing the whole field with text starting the same way is a new draft.
function trackSubmission(text) {
  const original=text.value;
  let changed=false, untouchedPrefix=true;
  function before(event) {
    if (text.selectionStart<original.length || event.inputType?.startsWith('history'))
      untouchedPrefix=false;
  }
  function after() {
    changed=true;
    if (!text.value.startsWith(original)) untouchedPrefix=false;
  }
  text.addEventListener('beforeinput',before);
  text.addEventListener('input',after);
  return {
    confirm() {
      if (!changed && text.value===original) text.value='';
      else if (untouchedPrefix && text.value.length>original.length && text.value.startsWith(original))
        text.setRangeText('',0,original.length,'preserve');
    },
    dispose() {
      text.removeEventListener('beforeinput',before);
      text.removeEventListener('input',after);
    }
  };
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
  const pending=new Map(); // unresolved receipts only, for the life of this form
  let composing=false;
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
    const body=text.value.trim(), author=name.value.trim();
    if (!body) return note('site.copy.9ddcc549d251');
    const cfToken=widget.token();
    if (!cfToken) return note('site.copy.21a059099d9f');
    const key=JSON.stringify([author,body]), previous=pending.get(key);
    if (pending.size && !previous && !confirm(I18N.t('blog.commentChanged'))) return;
    const edits=trackSubmission(text);
    send.disabled=true;
    login.hidden=true;
    note('site.copy.364970d8168c','');
    let dispatched=false;
    try {
      const now=await identify();
      if (!now || now.id!==user.id) return needsLogin();
      const attempt=previous || {body,author,requestId:crypto.randomUUID()};
      pending.set(key,attempt);
      try { localStorage.setItem('bobbycn.cmt.name',author); } catch {}
      dispatched=true;
      const result=await post({slug,...attempt,cfToken});
      if (!result.ok) {
        if (!previous && result.status<500) pending.delete(key);
        if (result.status===401 || result.status===403) return needsLogin();
        if (result.status>=500) return note('blog.commentUnknown');
        return note(()=>I18N.error(result.data,result.status));
      }
      const comment=result.data?.comment;
      if (comment?.id!==attempt.requestId || comment.body!==normalized(body))
        return note('blog.commentUnknown');
      pending.delete(key);
      if (composing) await new Promise(resolve=>text.addEventListener('compositionend',resolve,{once:true}));
      edits.confirm();
      note(text.value?'blog.commentLater':'site.copy.49e9dbee1fa2','ok');
      reload();
    } catch {
      note(dispatched?'blog.commentUnknown':'blog.commentService');
    } finally {
      edits.dispose();
      send.disabled=false;
      if (dispatched) widget.reset();
    }
  });
}
