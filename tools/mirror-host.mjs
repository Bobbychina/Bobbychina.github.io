// Serve a compiled release to isolated browser tests. No fallback to the network.
import { readFile,stat } from 'node:fs/promises';
import { join, resolve, sep, extname } from 'node:path';

export const githubHost = 'bobbychina.github.io';
export async function mirrorHost(root) {
  const notFound=await readFile(join(root,'404.html'));
  return async (route,url)=>{
    if (url.hostname !== githubHost) throw Error('Unexpected host');
    const file=resolve(root,'.'+decodeURIComponent(url.pathname)+(url.pathname.endsWith('/')?'index.html':''));
    if(!file.startsWith(resolve(root)+sep))return route.fulfill({status:403,body:'Forbidden'});
    try{
      if(!(await stat(file)).isFile())return route.fulfill({status:404,contentType:'text/html',body:notFound});
      const xml=extname(file)==='.xml';
      return route.fulfill({path:file,...(xml?{contentType:'application/xml; charset=utf-8'}:{})});
    }catch(e){
      if(!['ENOENT','EISDIR','ENOTDIR'].includes(e.code))throw e;
      return route.fulfill({status:404,contentType:'text/html; charset=utf-8',body:notFound});
    }
  };
}
