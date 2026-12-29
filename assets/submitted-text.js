// Only remove the sent prefix when every intervening edit stayed after it.
// Replacing the whole field with text starting the same way is a new draft.
export function trackSubmission(text) {
  const original=text.value;
  let untouchedPrefix=true, composing=false;
  function before(event) {
    if (text.selectionStart<original.length || event.inputType?.startsWith('history'))
      untouchedPrefix=false;
  }
  function after() {
    if (!text.value.startsWith(original)) untouchedPrefix=false;
  }
  function start() { composing=true; }
  function end() { composing=false; }
  text.addEventListener('compositionstart',start);
  text.addEventListener('compositionend',end);
  text.addEventListener('beforeinput',before);
  text.addEventListener('input',after);
  return {
    async confirm() {
      if (composing) await new Promise(resolve=>text.addEventListener('compositionend',resolve,{once:true}));
      if (untouchedPrefix && text.value===original) text.value='';
      else if (untouchedPrefix && text.value.length>original.length && text.value.startsWith(original))
        text.setRangeText('',0,original.length,'preserve');
    },
    dispose() {
      text.removeEventListener('compositionstart',start);
      text.removeEventListener('compositionend',end);
      text.removeEventListener('beforeinput',before);
      text.removeEventListener('input',after);
    }
  };
}
