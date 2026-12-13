import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {spawn} from 'node:child_process';
import {createApp} from './app.js';
import {lanAddresses} from './network.js';

const flags = new Set(process.argv.slice(2));
if (flags.has('--lan') && flags.has('--cloud')) throw new Error('不能混用局域网和云端模式。');
const mode = flags.has('--cloud') ? 'cloud' : flags.has('--lan') ? 'lan' : 'local';
const port = Number(process.env.PORT ?? ({local:4178,lan:4179,cloud:4180})[mode]);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('请使用有效的端口号。');
const network = mode === 'lan' ? lanAddresses().find(it => !process.env.LAN_IP || it.address === process.env.LAN_IP) : null;
if (mode === 'lan' && !network) {
  throw new Error('找不到指定的局域网 IPv4 地址，请连接 Wi-Fi 或网线并检查 LAN_IP。');
}
const host = mode === 'cloud' ? process.env.HOST || '127.0.0.1' : network?.address || '127.0.0.1';
const file = process.env.ARENA_DB ? resolve(process.env.ARENA_DB) :
  fileURLToPath(new URL('../data/'+mode+'.sqlite',import.meta.url));
const opening = flags.has('--open') && mode !== 'cloud' && process.platform === 'win32';
function openGame(url) {
  const child=spawn('explorer.exe',[url+'/'],{windowsHide:true,stdio:'ignore'});
  child.on('error',()=>console.log('请用浏览器打开 '+url+'/'));
  child.unref();
}
// A second double-click should open the original instance without another
// database writer. Never launch an unknown service just because the port is busy.
if (opening) {
  const localUrl='http://'+host+':'+port;
  try {
    const probe = await fetch(localUrl+'/api/config',{signal:AbortSignal.timeout(1250),redirect:'error'});
    if (probe.ok && probe.headers.get('x-arena')==='tank-arena/1' && (await probe.json()).mode===mode) {
      openGame(localUrl);
      process.exit(0);
    }
  } catch { /* Not running yet. */ }
}
const app = createApp({mode,file,network});
try {
  const url = await app.listen(port,host);
  const kind = {local:'本机练习和脚本比赛',lan:'局域网真人房',cloud:'脚本房和排位服务'}[mode];
  console.log(kind+'  '+url+'/');
  if (mode === 'lan') console.log('让同一网段的朋友打开上面的地址，使用 6 位房间码加入。');
  console.log('按 Ctrl+C 停止服务。');
  if (opening) openGame(url);
  const stop = async () => { await app.close(); };
  if (mode==='local' && flags.has('--preview')) {
    const idle=setTimeout(stop,2*60*60*1000);
    idle.unref();
    app.server.on('request',()=>idle.refresh());
    app.server.once('close',()=>clearTimeout(idle));
  }
  process.once('SIGINT',stop);
  process.once('SIGTERM',stop);
} catch (err) {
  await app.close();
  console.error(err.code === 'EADDRINUSE' ? '端口 '+port+' 正在使用，请检查已启动的窗口或设置 PORT。' : err.message);
  process.exitCode = 1;
}
