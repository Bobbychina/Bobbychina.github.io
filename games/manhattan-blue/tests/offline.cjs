const path=require('node:path')
const {pathToFileURL}=require('node:url')
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright')
const assert=require('node:assert/strict')
const file=pathToFileURL(path.resolve(process.argv[2])).href
;(async()=>{
  const b=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXE||undefined,args:['--enable-gpu','--use-angle=d3d11']})
  try{
    const page=await b.newPage({locale:'zh-CN',viewport:{width:1280,height:720}})
    const errors=[],online=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
    await page.route('**/*',r=>{
      if(r.request().url().startsWith('http')){online.push(r.request().url());return r.abort()}
      return r.continue()
    })
    await page.context().setOffline(true)
    await page.goto(file)
    await page.waitForSelector('canvas[data-ready]',{timeout:8000})
    assert.equal(await page.title(),'曼哈顿蓝调')
    await page.mouse.click(640,360)
    await page.waitForFunction(()=>!!document.pointerLockElement,null,{timeout:2500})
    await page.keyboard.press('h')
    await page.keyboard.down('Shift');await page.keyboard.down('w')
    await page.waitForTimeout(2060)
    await page.keyboard.up('w');await page.keyboard.up('Shift')
    await page.waitForTimeout(340)
    await page.screenshot({path:path.join(process.argv[3],'offline.png')})
    assert.deepEqual(online,[]);assert.deepEqual(errors,[])
    console.log('file://',b.version(),'offline, pointer locked, keyboard input, online requests',online.length,'errors',errors.length)
  }finally{await b.close()}
})()
