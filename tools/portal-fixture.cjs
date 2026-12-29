// Real HTML and assets, a fresh browser profile and no external requests.
const { chromium }=require('playwright');
const path=require('node:path');
const fs=require('node:fs');
const assert=require('node:assert/strict');
const base='https://bobbycn.cc';
const root=path.resolve(__dirname,'..');

async function visit(browser,options,intercept) {
  const page=await browser.newPage({locale:'zh-CN',reducedMotion:'reduce',...options});
  const errors=[];
  page.setDefaultTimeout(4500);
  page.on('pageerror',err=>errors.push(err.message));
  await page.route('**/*',async route=>{
    const req=route.request();
    const url=new URL(req.url());
    const response=await intercept?.(url,req);
    if(response===false) return route.abort();
    if(response) return route.fulfill(response);
    if(url.origin!==base || req.method()!=='GET')return route.abort();
    if(url.pathname.startsWith('/api/'))return route.fulfill({status:401,json:{}});
    const file=path.resolve(root,'.'+decodeURIComponent(url.pathname)+(url.pathname.endsWith('/')?'index.html':''));
    if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return route.abort();
    return route.fulfill({path:file});
  });
  return {page,async close(){await page.close();assert.deepEqual(errors,[]);}};
}

async function run(check) {
  const browser=await chromium.launch({executablePath:process.env.BROWSER_EXE,headless:true});
  try {await check(browser);}
  finally {await browser.close();}
}
module.exports={visit,run,base};
