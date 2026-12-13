import {fillIcons} from './icons.js';
import {$,all,api,dialog,label} from './common.js';
import {createWorkshop} from './workshop.js';
import {createRooms} from './rooms.js';
import {createRanking} from './ranking.js';
import {createBoard} from './board.js';
import {sounds} from './sound.js';

fillIcons();
const sound=sounds($('#audio'));
let workshop, rooms, league;
const board=createBoard({
  sound, openRoom:kind=>rooms.open(kind),
  navigate, detach:()=>rooms?.leave()
});
let page='play', leagueAvailable=false;
const popup=$('#dialog');
$('#dismiss').onclick=()=>popup.close();
popup.addEventListener('click',e=>{
  if (e.target!==popup) return;
  const r=popup.getBoundingClientRect();
  if (e.clientX<r.left || e.clientX>r.right || e.clientY<r.top || e.clientY>r.bottom) popup.close();
});
$('#help').onclick=()=>{
  board.stopForHelp();
  dialog('玩法说明',`
    <h3>先赢 3 局</h3>
    <p>一发命中即可得分。每方最多同时保留 4 发炮弹，炮弹反弹后也会击中自己。虚线显示眼前的一段路线。</p>
    <p>每局 40 秒，最后 8 秒抢中心。时间到时离靶心更近的一方得分。距离一样或同时出局算平局，累计 3 局平局则本场打平。</p>
    <h3>怎么开车</h3>
    <p>W、S 前进后退，A、D 左右转向，空格或 J 开火。按住可连续发射。P 暂停，Esc 退出放大或切换暂停。</p>
    <p>同屏双人的玩家二用方向键和回车键。单人时两套按键都能用。触屏按住前进或后退，左右滑动即可同时转向。点准星开火。</p>
    <h3>网页试玩版</h3>
    <p>支持人机、同屏双人及本地脚本。脚本服务在线时可报名排位、查看回放或与朋友用房间码约战；真人仍为本地玩法。</p>`);
};

function navigate(target, keepHash=false) {
  if (target==='league' && !leagueAvailable) target='lab';
  if (!['play','lab','league'].includes(target)) target='play';
  if (page!==target) {
    if (page==='play' && board.playing) board.reset();
    if (popup.open) popup.close();
    league?.stop();
    for (const id of ['play','lab','league']) $('#'+id).hidden=id!==target;
    for (const link of all('nav a')) {
      if (link.hash==='#'+target) link.setAttribute('aria-current','page');
      else link.removeAttribute('aria-current');
    }
    page=target;
    if (target==='league') league?.refresh();
    window.scrollTo(0,0);
  }
  if (!keepHash && location.hash!=='#'+page) history.pushState(null,'','#'+page);
}
all('header a').forEach(a=>a.onclick=e=>{e.preventDefault();navigate(a.hash.slice(1));});
window.addEventListener('popstate',()=>navigate(location.hash.slice(1)));

rooms=createRooms({board,navigate});
league=createRanking({board,navigate});
workshop=createWorkshop({board,navigate,openRoom:rooms.open,enrolled:league.enrolled});
function applyCapabilities(caps) {
  leagueAvailable=caps.script;
  $('#league-link').hidden=!leagueAvailable;
  label($('#site-arena-mode'),leagueAvailable
    ? '脚本争霸已连接：公开看榜与回放，登录后报名或约战。'
    : '脚本服务暂不可用；人机、同屏和本地脚本仍可玩。');
  board.settings(caps);
  workshop.settings(caps);
  rooms.settings(caps);
  league.settings(caps);
}
async function configure() {
  const offline={mode:'offline',script:false,human:false};
  applyCapabilities(offline);
  navigate(location.hash.slice(1),true);
  let caps=offline;
  try {
    const config=await api('config');
    // The public arcade must never expose LAN/human modes, even when misrouted.
    if (config.mode==='cloud' && config.script===true && config.human===false) {
      caps={mode:'cloud',script:true,human:false};
    }
  } catch { /* The same page also runs without a backend. */ }
  applyCapabilities(caps);
  navigate(location.hash.slice(1));
  if (caps.script) workshop.refreshSession();
}
configure();
