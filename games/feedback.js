// Page-only copy follows the site language without changing shared blog assets.
(() => {
  'use strict';
  const labels = {
    title: ['游戏反馈', '遊戲意見回饋', 'Arcade feedback'],
    intro: ['遇到问题，或有新玩法想推荐？在这里告诉我，不用登录 GitHub。', '遇到問題，或想推薦新玩法？在這裡告訴我，不用登入 GitHub。', 'Found a bug or have an idea? Tell me here. No GitHub account needed.'],
    back: ['返回游戏厅', '返回遊戲廳', 'Back to the arcade'],
    game: ['哪款游戏？', '哪款遊戲？', 'Which game?'],
    type: ['反馈类型', '回饋類別', 'Feedback type'],
    bug: ['遇到问题', '遇到問題', 'Bug'],
    idea: ['提建议', '提建議', 'Idea'],
    other: ['其他', '其他', 'Other'],
    detail: ['具体情况（必填）', '詳細說明（必填）', 'Details (required)'],
    bugHint: ['例如，双人模式里点了「开始游戏」，画面就停住了。', '例如，在雙人模式按下「開始遊戲」後，畫面就停住了。', 'For example, the screen froze when I pressed Start in two-player mode.'],
    ideaHint: ['例如，希望能在暂停时调整音量。', '例如，希望能在暫停時調整音量。', 'For example, I’d like to adjust the volume while paused.'],
    otherHint: ['例如，我最喜欢和朋友一起挑战排行榜。', '例如，我最喜歡和朋友一起挑戰排行榜。', 'For example, I love competing with friends on the leaderboard.'],
    privacy: ['反馈会公开在 GitHub。请勿填写姓名、账号、联系方式、密码或存档密钥。', '回饋會公開在 GitHub。請勿填寫姓名、帳號、聯絡方式、密碼或存檔金鑰。', 'This feedback will be public on GitHub. Leave out names, usernames, contact details, passwords and save keys.'],
    consent: ['我同意把这条反馈发布为公开的 GitHub Issue，任何人都能看到。', '我同意將這則回饋發布為公開的 GitHub Issue，任何人都能看到。', 'I agree to publish this feedback as a GitHub issue that anyone can read.'],
    send: ['公开提交反馈', '公開提交回饋', 'Post publicly'],
    sending: ['正在提交…', '正在提交…', 'Posting…'],
    issues: ['在 GitHub 查看所有公开反馈', '在 GitHub 查看所有公開回饋', 'See public issues on GitHub'],
    confirmed: ['反馈已公开', '回饋已公開', 'Feedback posted'],
    received: ['谢谢你的反馈。你可以通过下面的链接查看处理进展。', '謝謝你的回饋。你可以透過下方連結查看處理進度。', 'Thanks for your feedback. Follow the link to track your issue.'],
    view: ['查看 Issue #', '查看 Issue #', 'View issue #'],
    again: ['再写一条', '再寫一則', 'Write another'],
    reload: ['重新验证', '重新驗證', 'Retry verification'],
    checking: ['正在加载人机验证…', '正在載入人機驗證…', 'Loading verification…'],
    unavailable: ['验证组件未能加载，请检查网络后重试。', '驗證元件未能載入，請檢查網路後重試。', 'Verification did not load. Check your connection and try again.'],
    invalid: ['请填写有效的反馈内容，最多 1200 字。', '請填寫有效的回饋內容，最多 1200 字。', 'Enter feedback using up to 1,200 characters.'],
    verify: ['请先完成人机验证，再提交。', '請先完成人機驗證，再提交。', 'Complete verification before posting.'],
    limit: ['提交太频繁了，请稍后再试。你写的内容还在本页。', '提交太頻繁了，請稍後再試。你寫的內容還在本頁。', 'Too many requests. Your draft is still here. Try again later.'],
    failed: ['暂时无法提交。内容还在本页，请稍后再试。', '暫時無法提交。內容還在本頁，請稍後再試。', 'Posting is unavailable. Your draft is still here. Try again later.'],
    uncertain: ['还不能确认是否已发布。请先查看下方公开反馈，避免重复提交。', '還不能確認是否已發布。請先查看下方公開回饋，避免重複提交。', 'We couldn’t confirm the post. Check the public issues below before trying again.'],
  };
  const byId = id => document.getElementById(id);
  const form = byId('feedback');
  const game = byId('game');
  const message = byId('message');
  const send = byId('send');
  const verify = byId('verification');
  const reload = byId('reload-check');
  const issue = byId('issue');
  const receipt = byId('receipt');
  const issuesURL = document.querySelector('.all-issues').href;
  const text = key => key ? labels[key][{ 'zh-CN': 0, 'zh-TW': 1, en: 2 }[I18N.current()]] : '';
  let checkState = 'checking', error = '', number = 0, busy = false;
  let widget = null;
  let requestId = crypto.randomUUID();

  function render() {
    document.title = text('title') + ' | Bobbychina';
    for (const node of document.querySelectorAll('[data-copy]')) node.textContent = text(node.dataset.copy);
    message.placeholder = text(form.elements.kind.value + 'Hint');
    byId('error').textContent = text(error);
    byId('check-state').textContent = text(checkState);
    reload.hidden = checkState !== 'unavailable';
    send.textContent = text(busy ? 'sending' : 'send');
    if (number) issue.textContent = text('view') + number;
  }

  function selection() {
    const cover = game.selectedOptions[0].dataset.cover;
    byId('covers').hidden = Boolean(cover);
    byId('cover').hidden = !cover;
    if (cover) byId('cover').src = cover;
    byId('back').href = cover ? '/games/#' + game.value : '/games/';
  }

  function count() {
    byId('count').textContent = message.value.length + ' / ' + message.maxLength;
    if (error === 'invalid') {
      message.removeAttribute('aria-invalid');
      error = '';
      render();
    }
  }

  function checkStatus(state) {
    checkState = state;
    if (!state && error === 'verify') error = '';
    render();
  }

  function loadCheck() {
    checkStatus('checking');
    if (!window.turnstile) {
      const script = document.createElement('script');
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      script.onerror = () => checkStatus('unavailable');
      script.onload = () => window.turnstile ? loadCheck() : checkStatus('unavailable');
      document.head.append(script);
      return;
    }
    try {
      if (widget !== null) window.turnstile.remove(widget);
      widget = window.turnstile.render(verify, {
        sitekey: '0x4AAAAAAFG_gA9qpBv-0gsz', action: 'arcade-feedback',
        language: I18N.turnstileLanguage(), size: window.innerWidth < 340 ? 'compact' : 'normal',
        callback: () => checkStatus(''),
        'error-callback': () => { checkStatus('unavailable'); return true; },
        'expired-callback': () => checkStatus('verify'),
      });
      if (checkState === 'checking') checkStatus('');
    } catch { checkStatus('unavailable'); }
  }

  async function post(payload) {
    const response = await fetch(form.action, {
      method: 'POST', credentials: 'omit', mode: 'same-origin', redirect: 'error',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload), signal: AbortSignal.timeout(20_000),
    });
    if (response.status === 201) {
      const result = await response.json();
      if (Number.isSafeInteger(result?.number) && result.number > 0) {
        number = result.number;
        issue.href = issuesURL + '/' + number;
        form.hidden = true;
        receipt.hidden = false;
        byId('confirmed').focus();
        return;
      }
    }
    if (response.status === 503) {
      const body = await response.json().catch(() => null);
      error = body?.statusCode === 503 && body.message === 'unavailable' ? 'failed' : 'uncertain';
      return;
    }
    error = ({ 400: 'invalid', 403: 'verify', 413: 'invalid', 429: 'limit',
      404: 'failed', 405: 'failed' })[response.status] || 'uncertain';
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy || number || !form.reportValidity()) return;
    if (!/[^\s\p{Cc}\p{Cf}]/u.test(message.value)) {
      error = 'invalid';
      message.setAttribute('aria-invalid', 'true');
      message.focus();
      render();
      return;
    }
    let cfToken;
    try { if (widget !== null) cfToken = window.turnstile.getResponse(widget); }
    catch { checkStatus('unavailable'); }
    if (!cfToken) {
      error = 'verify';
      render();
      return;
    }
    const payload = { requestId, game: game.value, kind: form.elements.kind.value, message: message.value.trim(),
      publish: byId('publish').checked, cfToken };
    busy = true;
    error = '';
    const fields = form.querySelectorAll('input,select,textarea,button');
    for (const field of fields) field.disabled = true;
    form.setAttribute('aria-busy', 'true');
    render();
    try { await post(payload); }
    catch { error = 'uncertain'; }
    finally {
      busy = false;
      form.removeAttribute('aria-busy');
      for (const field of fields) field.disabled = false;
      if (!number) {
        try { window.turnstile.reset(widget); }
        catch { checkStatus('unavailable'); }
        if (error === 'invalid') {
          message.setAttribute('aria-invalid', 'true');
          message.focus();
        }
      }
      render();
    }
  });

  byId('again').addEventListener('click', () => {
    number = 0;
    requestId = crypto.randomUUID();
    issue.removeAttribute('href');
    message.value = '';
    byId('publish').checked = false;
    receipt.hidden = true;
    form.hidden = false;
    count();
    loadCheck();
    message.focus();
  });
  game.addEventListener('change', () => {
    const url = new URL(location.href);
    if (game.value === 'hall') url.searchParams.delete('game');
    else url.searchParams.set('game', game.value);
    history.replaceState(null, '', url);
    selection();
  });
  form.addEventListener('change', render);
  message.addEventListener('input', count);
  reload.addEventListener('click', loadCheck);
  const requested = new URLSearchParams(location.search).get('game');
  if ([...game.options].some(option => option.value === requested)) game.value = requested;
  selection();
  count();
  I18N.onChange(() => {
    render();
    if (widget !== null && !busy && !number) loadCheck();
  });
  loadCheck();
  send.disabled = false;
})();
