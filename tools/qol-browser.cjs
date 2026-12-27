// Isolated browser checks. No public network, real accounts or signaling service.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const root=path.resolve(__dirname,'..');
const base='https://bobbycn.cc';

// Pair two real data channels locally, then stream into a deliberately slow
// writer. Only the room discovery module is replaced.
const loopback=`
  import {createTransfers} from './transfer.js';
  export const generateRoomCode=()=> 'TEST', normalizeRoomCode=()=> 'TEST';
  export function joinRoom(code,hooks) {
    const a=new RTCPeerConnection({iceServers:[]}), b=new RTCPeerConnection({iceServers:[]});
    const chan=a.createDataChannel('local'), chunks=[];
    a.onicecandidate=e=>{if(e.candidate)b.addIceCandidate(e.candidate)};
    b.onicecandidate=e=>{if(e.candidate)a.addIceCandidate(e.candidate)};
    b.ondatachannel=e=>{
      const stream={
        async write(chunk){await new Promise(resolve=>setTimeout(resolve,140));chunks.push(chunk)},
        async close(){
          const bytes=new Uint8Array(await new Blob(chunks).arrayBuffer());
          window.validBytes=bytes.length===4194304 && bytes.every(x=>x===77);
          await new Promise(resolve=>window.finishDiskSave=resolve);
        },
        async abort(){}
      };
      const remote=createTransfers(e.channel,{onRemote(files){if(files.length)remote.requestFile(files[0].id,stream)}});
    };
    chan.onopen=()=>hooks.onChannel(chan);
    (async()=>{
      await a.setLocalDescription(await a.createOffer());
      await b.setRemoteDescription(a.localDescription);
      await b.setLocalDescription(await b.createAnswer());
      await a.setRemoteDescription(b.localDescription);
    })();
    return {close(){a.close();b.close()}};
  }`;

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.BROWSER_EXE});
  try {
    for(const width of [390,1366]){
      const p=await browser.newPage({viewport:{width,height:840},locale:'zh-CN'});
      p.setDefaultTimeout(8000);
      const errors=[];
      p.on('pageerror',e=>errors.push(e.message));
      let signed=false;
      await p.route('**/*',async r=>{
        const url=new URL(r.request().url()), route=url.pathname;
        const mirror=['bobbychina.github.io','bobbychina-games.pages.dev'].includes(url.hostname);
        if(url.origin!==base && !mirror)return r.abort();
        if(mirror && route==='/mirror-runtime.js')return r.fulfill({path:path.join(root,'tools/mirror-runtime.js')});
        if(mirror && route==='/games/')return r.fulfill({contentType:'text/html',
          body:fs.readFileSync(path.join(root,'games/index.html'),'utf8').replace('<head>', '<head><script src="/mirror-runtime.js"></script>')});
        if(route==='/api/auth/identity/login'){signed=true;return r.fulfill({json:{ok:true}})}
        if(route==='/api/auth/identity/me' && signed)return r.fulfill({json:{id:'local',username:'sample'}});
        if(route==='/api/resources')return r.fulfill({json:{items:[{id:1,title:'Library',url:'/resources/',tags:['docs']}] }});
        if(route.startsWith('/api/'))return r.fulfill({status:401,json:{}});
        if(route==='/games/site-auth.js' && signed)return r.fulfill({contentType:'application/javascript',body:
          "window.SiteAuth={ready:async()=>{},status:()=>({signedIn:true,user:{id:'local'}}),authFetch:async()=>Response.json({games:[{game:'racing3d',slots:2,bytes:2000,lastUpdatedAt:'2026-12-02'}]})}"});
        if(route==='/games/tank-arena/')return r.fulfill({contentType:'text/html',body:'<title>fixture</title>'});
        if(route==='/p2p/room.js')return r.fulfill({contentType:'application/javascript',body:loopback});
        const file=path.resolve(root,'.'+route+(route.endsWith('/')?'index.html':''));
        if(file.startsWith(root+path.sep) && fs.existsSync(file) && /\.(html|css|js|webp|svg|woff2|png)$/.test(file))
          return r.fulfill({path:file});
        return r.abort();
      });
      for(const host of ['bobbychina.github.io','bobbychina-games.pages.dev']){
        await p.goto('https://'+host+'/games/');
        await p.waitForSelector('#mirror-notice');
        assert.equal(await p.locator('#btnIn').getAttribute('href'),base+'/login/?next=%2Fgames%2F');
        await p.click('#tank-arena .store-open');
        for(const hash of ['#lab','#league'])assert.equal(await p.locator('#game-preview a[href$="'+hash+'"]').getAttribute('href'),base+'/games/tank-arena/'+hash);
        await p.keyboard.press('Escape');
        await p.waitForSelector('#game-preview[open]',{state:'hidden'});
        await p.click('#btnIn');
        await p.waitForURL(base+'/login/?next=%2Fgames%2F');
      }
      await p.goto(base+'/games/');
      await p.click('#tank-arena .store-open');
      const modal=p.locator('#game-preview[open]');
      await modal.waitFor();
      assert.equal(await p.isVisible('#recents'),false);
      assert.equal(await modal.locator('a[href="/games/tank-arena/#league"],a[href="/games/tank-arena/#lab"]').count(),2);
      await modal.locator('[data-favorite]').click();
      await p.keyboard.press('Escape');
      await p.locator('#favorites a').waitFor();
      await p.click('#favorites a');
      await p.waitForURL(base+'/games/tank-arena/');
      await p.goBack();
      await p.locator('#recents a').waitFor();
      await p.evaluate(()=>I18N.set('en'));
      await p.waitForFunction(()=>document.querySelector('#favorites a').textContent.includes('Tank'));
      await p.click('#clear-recent');
      assert(await p.isHidden('#recents'));
      assert((await p.evaluate(()=>document.documentElement.scrollWidth))<=width+1);
      await p.goto(base+'/resources/');
      await p.evaluate(()=>{
        sessionStorage.setItem('resources.loginFilters','{}');
        dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));
      });
      assert.equal(await p.evaluate(()=>sessionStorage.getItem('resources.loginFilters')),null);
      await p.click('[data-tag="docs"]');
      await p.fill('#res-search','Lib');
      await p.click('#btnIn');
      await p.waitForURL(/\/login\/\?next=/);
      assert.equal(new URL(p.url()).searchParams.get('next'),'/resources/');
      await p.fill('#id','test');await p.fill('#pw','fixture');
      await p.click('#btn');
      await p.waitForURL(base+'/resources/');
      await p.waitForSelector('[data-tag="docs"][aria-pressed="true"]');
      assert.equal(await p.inputValue('#res-search'),'Lib');
      await p.goto(base+'/account/');
      await p.waitForSelector('#saves a[href="/games/racing3d/"]');
      await p.goto(base+'/p2p/');
      await p.click('#create');
      await p.setInputFiles('#picker',{name:'demo.bin',mimeType:'application/octet-stream',buffer:Buffer.alloc(4194304,77)});
      await p.waitForFunction(()=>document.querySelector('#local-list').textContent.includes('/s'));
      const warned=()=>p.evaluate(()=>!dispatchEvent(new Event('beforeunload',{cancelable:true})));
      assert(await warned());
      p.once('dialog',d=>d.dismiss());
      await p.click('#leave');
      assert(await p.isVisible('#active-room'));
      await p.waitForFunction(()=>window.validBytes && window.finishDiskSave);
      p.once('dialog',d=>d.accept());
      await p.click('#local-list button');
      assert.equal(await p.locator('#local-list li').count(),0);
      assert(await warned(),'peer has not committed the file');
      await p.evaluate(()=>window.finishDiskSave());
      await p.waitForFunction(()=>dispatchEvent(new Event('beforeunload',{cancelable:true})));
      await p.click('#leave');
      assert(await p.isVisible('#lobby'));
      assert.deepEqual(errors,[]);
      await p.close();
      console.log('PASS',width,'arcade, account, filters, 4 MiB local WebRTC, leave guard');
    }
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
