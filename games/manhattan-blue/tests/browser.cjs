const http=require('node:http')
const fs=require('node:fs')
const path=require('node:path')
const assert=require('node:assert/strict')
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright')
const root=path.resolve(process.env.PREVIEW_ROOT||path.join(__dirname,'../../..'))
const out=path.resolve(process.argv[2]||'.')
const scenario=process.argv[3]||'tour'
const width=Number(process.env.WIDTH||1920)
const type={'.wav':'audio/wav','.js':'application/javascript','.html':'text/html; charset=utf-8','.css':'text/css','.svg':'image/svg+xml','.webp':'image/webp','.json':'application/json','.ico':'image/x-icon','.png':'image/png','.woff2':'font/woff2'}
const errors=[],requests=[],photos=[]
const server=http.createServer((req,res)=>{
  const name=decodeURIComponent(new URL(req.url,'http://localhost').pathname)
  if(name.startsWith('/api/'))return res.writeHead(401,{'Content-Type':'application/json'}).end('{}')
  if(name.split('/').some(part=>part.startsWith('.')))return res.writeHead(403).end()
  const resource=name.replace(/^\/sandbox\/build-42\//,'/')
  // This game entry is provided by the separate tank service in production.
  const service=resource==='/games/tank-arena/'&&process.env.TANK_PUBLIC
  const base=service?path.resolve(service):root
  const file=service?path.join(base,'index.html'):path.resolve(root,'.'+resource+(resource.endsWith('/')?'index.html':''))
  if(!file.startsWith(base+path.sep))return res.writeHead(403).end()
  fs.readFile(file,(err,buf)=>{
    if(err)return res.writeHead(404).end()
    res.writeHead(200,{'Content-Type':type[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store'}).end(buf)
  })
})
async function run(){
  await new Promise(r=>server.listen(0,'127.0.0.1',r))
  const origin='http://127.0.0.1:'+server.address().port
  const browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXE||undefined,args:['--enable-gpu','--use-angle=d3d11']})
  try{
    const viewport={width,height:width*9/16}
    const recordVideo=process.env.FILM_DIR?{dir:process.env.FILM_DIR,size:viewport}:undefined
    const page=await browser.newPage({viewport,recordVideo,locale:'zh-CN'})
    await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort())
    page.on('pageerror',e=>{errors.push(e.message);console.log(e.message)})
    page.on('console',m=>{if(m.type()==='error'&&!m.text().startsWith('Failed to load resource: the server responded with a status of 401')){errors.push(m.text());console.log(m.text().slice(-2000))}})
    page.on('response',r=>{const name=r.url().slice(origin.length);requests.push([name,r.status()]);if(r.status()>=400&&!name.startsWith('/api/')){errors.push(name);console.log(r.status(),name)}})
    await page.addInitScript(()=>{
      window.times=[];window.walls=[]
      const step=t=>{times.push(t);walls.push(performance.now());requestAnimationFrame(step)}
      requestAnimationFrame(step)
    })
    const game=origin+'/games/manhattan-blue/'
    const state=()=>page.evaluate(()=>read())
    const wait=(fn,arg,timeout=9000)=>page.waitForFunction(fn,arg,{timeout}).catch(async error=>{
      const p=await page.evaluate(()=>typeof read==='function'?read():null)
      if(p)console.error('Last observed state',JSON.stringify(p))
      throw error
    })
    const press=k=>page.keyboard.press(k)
    const down=k=>page.keyboard.down(k)
    const up=k=>page.keyboard.up(k)
    const delay=ms=>page.waitForTimeout(ms)
    const print=async()=>{
      const s=await state()
      console.log(JSON.stringify(s,(k,v)=>typeof v==='number'?+v.toFixed(2):v))
    }
    const photo=async name=>{
      await page.screenshot({path:path.join(out,name+'.png'),timeout:12000})
      photos.push({name,...await state()})
    }
    async function ready(){
      await page.waitForSelector('#scene[data-ready]',{timeout:16000})
      return page.evaluate(async()=>{
        window.read=(await import('./main.js')).snapshot
        const gl=document.querySelector('canvas').getContext('webgl2')
        return {gpu:gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL),width:gl.drawingBufferWidth,height:gl.drawingBufferHeight,load:Math.round(performance.now())}
      })
    }
    const stats=()=>page.evaluate(()=>{
      const d=times.slice(1).map((t,i)=>t-times[i]).sort((a,b)=>a-b)
      const actual=walls.slice(1).map((t,i)=>t-walls[i]).sort((a,b)=>a-b)
      return {n:d.length,wallDuration: walls.at(-1)-walls[0],wallFPS:1000*d.length/(walls.at(-1)-walls[0]),wallMedian:actual[Math.floor(d.length*.5)],wallP95:actual[Math.floor(d.length*.95)],wallP99:actual[Math.floor(d.length*.99)],wallMax:actual.at(-1),wallOver50:actual.filter(n=>n>50).length,fps:1000*d.length/(times.at(-1)-times[0]),median:d[Math.floor(d.length*.5)],p95:d[Math.floor(d.length*.95)],p99:d[Math.floor(d.length*.99)],max:d.at(-1),over50:d.filter(n=>n>50).length}
    })
    const clear=()=>page.evaluate(()=>{window.times=[];window.walls=[]})
    const keyboardOnly=process.env.NO_POINTER==='1'
    if(keyboardOnly){
      await page.addInitScript(()=>{
        Element.prototype.requestPointerLock=()=>{throw new Error('Pointer lock disabled for keyboard testing')}
      })
    }
    const click=keyboardOnly?()=>press('ArrowUp'):async()=>{await page.mouse.click(width/2,width*9/32);await wait(()=>read().locked)}
    let mx=width/2,my=width*9/32
    // Keyboard-only mode uses real arrow key handlers and the read-only pose.
    const turn=(yaw,pitch)=>page.evaluate(async([yaw,pitch])=>{
      let heldX='',heldY='',lastX,lastY
      const change=(old,key)=>{
        if(old===key)return key
        const send=(type,code)=>document.body.dispatchEvent(new KeyboardEvent(type,{code,bubbles:true}))
        if(old)send('keyup',old)
        if(key)send('keydown',key)
        return key
      }
      for(let i=0;i<1200;i++){
        const p=read(),d=yaw-p.yaw
        const dx=Math.atan2(Math.sin(d),Math.cos(d)),dy=pitch-p.pitch
        const xDone=Math.abs(dx)<.008||lastX*dx<0&&Math.abs(dx)<.09
        const yDone=Math.abs(dy)<.008||lastY*dy<0&&Math.abs(dy)<.09
        heldX=change(heldX,xDone?'':dx>0?'ArrowRight':'ArrowLeft')
        heldY=change(heldY,yDone?'':dy>0?'ArrowUp':'ArrowDown')
        if(!xDone)lastX=dx
        if(!yDone)lastY=dy
        if(!heldX&&!heldY)return
        await new Promise(requestAnimationFrame)
      }
      change(heldX,'');change(heldY,'')
      throw Error('Arrow-key turn did not converge')
    },[yaw,pitch])
    const look=keyboardOnly?turn:async(yaw,pitch)=>{
      const s=await state()
      mx+=Math.round((yaw-s.yaw)/.00215)
      my+=Math.round((s.pitch-pitch)/.00215)
      await page.mouse.move(mx,my)
      await wait(([a,b])=>Math.abs(read().yaw-a)<.008&&Math.abs(read().pitch-b)<.008,[yaw,pitch],2000)
    }
    const report={browser:browser.version(),errors,requests,photos}
    if(keyboardOnly)assert.ok(['hall','crossing','keys'].includes(scenario),'Choose a keyboard-only scenario')
    assert.ok(['tour','hall','waterfront','film','crossing','roofs','crowd','keys'].includes(scenario),'unknown scenario')
    await require('./'+scenario+'.cjs')({page,origin,game,ready,state,press,down,up,click,look,turn,keyboardOnly,wait,delay,photo,print,clear,stats,report,assert,root})
    if(recordVideo){
      const film=page.video()
      await page.close()
      await film.saveAs(path.join(out,scenario+'.webm'))
      await film.delete()
    }
    fs.writeFileSync(path.join(out,scenario+'.json'),JSON.stringify(report,null,2))
    assert.deepEqual(errors,[])
  } finally {await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.close())
