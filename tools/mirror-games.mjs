// Adapt the archived game pages only. Their local saves stay in the original origin.
// No game source files or account data are rewritten in the author's checkout.
const racing = 'games/racing3d/index.html';
const vampire = 'games/vampire-survivors/index.html';
const oldCloud = /^games\/vampire-survivors\/js\/(?:core\/cloud|ui\/cloud-ui)\.js$/;
const login = '<a class="btn primary" data-mirror-login href="https://bobbycn.cc/login/">前往主站登录</a>';

export function omitCloudModule(path) {
  return oldCloud.test(path);
}

// These two leaderboard UIs use the account library only to identify a player.
// Omit that script entirely, so no saved credential can enable an upload.
function guestBoard(html) {
  return html.replace(/<script\b[^>]*\bsrc=["']\/games\/account\.js(?:\?[^"']*)?["'][^>]*>\s*<\/script>/gi,'');
}

export function offlineGame(name, html) {
  if (name === racing && html.includes('id="lbForm"')) {
    // The old renderer creates password inputs whenever this mount exists.
    const page = html.replace('<div id="lbForm"></div>',login);
    if (page === html) throw Error('Inspect changed racing account panel');
    return guestBoard(page);
  }
  if (name === vampire && html.includes('js/ui/cloud-ui.js')) {
    // The old cloud UI syncs on boot. Keep the local save and public score modules.
    const page = html.replace(/<script\b[^>]*\bsrc="(js\/(?:core\/cloud|ui\/cloud-ui)\.js)(?:\?[^"]*)?"[^>]*>\s*<\/script>/gi,'')
      .replace(/(<button\b[^>]*\bid="startBtn"[^>]*>.*?<\/button>)/, '$1\n      '+login);
    if (!page.includes(login) || /src="js\/(?:core\/cloud|ui\/cloud-ui)\.js/.test(page))
      throw Error('Inspect changed vampire account panel');
    return guestBoard(page);
  }
  return html;
}
