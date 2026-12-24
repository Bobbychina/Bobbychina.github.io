'use strict';
// Local campaign and Worker preview. Serve only this game's web assets on loopback.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const game = path.resolve(__dirname, '../games/alan');
const port = Number(process.argv[2] || 4178);
const prefix = '/games/alan/';
const origin = 'http://127.0.0.1:' + port;
const mime = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript' };
const idle = setTimeout(() => server.close(), 2 * 60 * 60 * 1000);
idle.unref();

const server = http.createServer((request, response) => {
  function finish(code) {
    response.writeHead(code);
    response.end();
  }
  if (request.headers.host !== '127.0.0.1:' + port) return finish(403);
  if (request.method !== 'GET' && request.method !== 'HEAD') return finish(405);
  const route = request.url.split('?')[0];
  if (route === '/' || route === '/games/alan') {
    response.setHeader('Location', prefix);
    return finish(302);
  }
  if (!route.startsWith(prefix)) return finish(404);
  let file = route.slice(prefix.length);
  if (file.endsWith('/') || file === '') file += 'index.html';
  if (!/^(?:(?:src|online|online\/vendor)\/)?[\w-]+(?:\.min)?\.(?:html|js|css)$/.test(file)) return finish(404);
  fs.readFile(path.join(game, file), (error, body) => {
    if (error) return finish(404);
    idle.refresh();
    response.writeHead(200, {
      'Content-Type': mime[path.extname(file)] + '; charset=utf-8',
      'Content-Length': body.length,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store'
    });
    response.end(request.method === 'HEAD' ? undefined : body);
  });
});
server.listen(port, '127.0.0.1', () => {
  console.log('墨狂  ' + origin + prefix + '  ·  2 小时无请求后关闭，或按 Ctrl+C 退出');
});
