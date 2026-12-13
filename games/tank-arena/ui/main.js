import {fillIcons} from './icons.js';
import {$,all,dialog} from './common.js';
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
let page='play';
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
    <p>支持人机、同屏双人和脚本本地试跑；联机房间及排行榜未在游戏厅开放。</p>`);
};

function navigate(target) {
  if (!['play','lab'].includes(target)) target='play';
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
  if (location.hash!=='#'+page) history.pushState(null,'','#'+page);
}
all('header a').forEach(a=>a.onclick=e=>{e.preventDefault();navigate(a.hash.slice(1));});
window.addEventListener('popstate',()=>navigate(location.hash.slice(1)));

rooms=createRooms({board,navigate});
league=createRanking({board,navigate});
workshop=createWorkshop({board,navigate,openRoom:rooms.open,enrolled:league.enrolled});
function configure() {
  const caps={mode:'offline',script:false,human:false};
  board.settings(caps);
  workshop.settings(caps);
  rooms.settings(caps);
  league.settings(caps);
  navigate(location.hash.slice(1));
}
configure();
