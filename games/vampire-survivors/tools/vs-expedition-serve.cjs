/* 本机正式入口。仅绑定回环地址，静态资源从同一站点根目录解析。 */
'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const site = path.resolve(__dirname, '../../..');
const home = '/games/vampire-survivors/';
const types = {'.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.json':'application/json',
  '.webp':'image/webp', '.png':'image/png', '.svg':'image/svg+xml', '.ico':'image/x-icon', '.woff2':'font/woff2'};
function createServer() {
  return http.createServer((request,response) => {
    let name;
    try { name = decodeURIComponent(new URL(request.url,'http://localhost').pathname); }
    catch { response.writeHead(400).end(); return; }
    if(name === '/') {response.writeHead(302,{Location:home}).end();return;}
    const file = path.resolve(site,'.' + name + (name.endsWith('/')?'index.html':''));
    if(!file.startsWith(site+path.sep) || name.split('/').some(part=>part.startsWith('.'))) {response.writeHead(404).end();return;}
    fs.stat(file,(error,info)=>{
      if(error || !info.isFile()){response.writeHead(404).end();return;}
      response.writeHead(200,{'Content-Type':(types[path.extname(file)]||'application/octet-stream'),'Cache-Control':'no-store'});
      fs.createReadStream(file).on('error',()=>response.destroy()).pipe(response);
    });
  });
}
module.exports = {createServer,home};
if(require.main===module) {
  const port=Number(process.argv[2]||18742);
  createServer().listen(port,'127.0.0.1',()=>console.log('http://127.0.0.1:'+port+home));
}
