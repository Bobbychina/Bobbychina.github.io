// Serve a compiled release to isolated browser tests. No fallback to the network.
import { readFile,stat } from 'node:fs/promises';
import { join, resolve, sep, extname } from 'node:path';

export const mirrorHosts=['bobbychina.github.io','bobbychina-games.pages.dev'];
export async function mirrorHost(root) {
  const source=await readFile(join(root,'functions/[[path]].js'));
  const {onRequest}=await import('data:text/javascript;base64,'+source.toString('base64'));
  const routes=JSON.parse(await readFile(join(root,'_routes.json'),'utf8'));
  const matches=path=>routes.include.some(item=>item.endsWith('*')?path.startsWith(item.slice(0,-1)):path===item);
  const notFound=await readFile(join(root,'404.html'));
  return async (route,url)=>{
    if(!mirrorHosts.includes(url.hostname))throw Error('Unexpected host');
    if(url.hostname==='bobbychina-games.pages.dev' && matches(url.pathname)){
      if (!/^\/(?:posts(?:\/|$)|media\/|(?:feed|sitemap)\.xml$)/.test(url.pathname))
        throw Error('Provide local API fixtures first');
      const response=await onRequest({request:new Request(url,{method:route.request().method()}),env:{}});
      const location=response.headers.get('location');
      if(response.status!==302 || location!=='https://bobbycn.cc'+url.pathname+url.search)
        throw Error('Invalid mirror redirect');
      // Playwright bypasses routing on a followed 302. Follow the checked
      // Location as a new intercepted navigation, so no browser leaves the lab.
      const target=JSON.stringify(location).replaceAll('<','\\u003c');
      return route.fulfill({contentType:'text/html',body:
        '<!doctype html><script>location.replace('+target+'+location.hash)</script>'});
    }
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
