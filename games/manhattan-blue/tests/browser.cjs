const http=require('node:http')
const fs=require('node:fs')
const path=require('node:path')
const assert=require('node:assert/strict')
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright')
const root=path.resolve(process.env.PREVIEW_ROOT||path.join(__dirname,'../../..'))
const out=path.resolve(process.argv[2]||'.')
const scenario=process.argv[3]||'tour'
const width=Number(process.env.WIDTH||1920)
const type={'.js':'application/javascript','.html':'text/html; charset=utf-8','.css':'text/css','.svg':'image/svg+xml','.webp':'image/webp','.json':'application/json','.ico':'image/x-icon','.png':'image/png','.woff2':'font/woff2'}
const errors=[],requests=[],photos=[]
const server=http.createServer((req,res)=>{
  const name=decodeURIComponent(new URL(req.url,'http://localhost').pathname)
  if(name.startsWith('/api/'))return res.writeHead(401,{'Content-Type':'application/json'}).end('{}')
  if(name.split('/').some(part=>part.startsWith('.')))return res.writeHead(403).end()
  const resource=name.replace(/^\/sandbox\/build-42\//,'/')
  const file=path.resolve(root,'.'+resource+(resource.endsWith('/')?'index.html':''))
  if(!file.startsWith(root+path.sep))return res.writeHead(403).end()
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
    const page=await browser.newPage({viewport:{width,height:width*9/16},locale:'zh-CN'})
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
    const click=async()=>{await page.mouse.click(width/2,width*9/32);await wait(()=>read().locked)}
    let mx=width/2,my=width*9/32
    const look=async(yaw,pitch)=>{
      const s=await state()
      mx+=Math.round((yaw-s.yaw)/.00215)
      my+=Math.round((s.pitch-pitch)/.00215)
      await page.mouse.move(mx,my)
      await wait(([a,b])=>Math.abs(read().yaw-a)<.008&&Math.abs(read().pitch-b)<.008,[yaw,pitch],2000)
    }
    const report={browser:browser.version(),errors,requests,photos}
    assert.ok(['tour','hall','waterfront','film','crossing','roofs'].includes(scenario),'unknown scenario')
    await require('./'+scenario+'.cjs')({page,origin,game,ready,state,press,down,up,click,look,wait,delay,photo,print,clear,stats,report,assert,root})
    fs.writeFileSync(path.join(out,scenario+'.json'),JSON.stringify(report,null,2))
    assert.deepEqual(errors,[])
  } finally {await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.close())
