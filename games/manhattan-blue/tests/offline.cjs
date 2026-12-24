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
    if(process.env.NO_POINTER==='1')await page.keyboard.press('ArrowUp')
    else{
      await page.mouse.click(640,360)
      await page.waitForFunction(()=>!!document.pointerLockElement,null,{timeout:2500})
    }
    await page.keyboard.press('h')
    await page.keyboard.down('Shift');await page.keyboard.down('w')
    await page.waitForTimeout(2060)
    await page.keyboard.up('w');await page.keyboard.up('Shift')
    await page.waitForTimeout(340)
    await page.screenshot({path:path.join(process.argv[3],'offline.png')})
    await page.keyboard.press('h')
    await page.waitForFunction(()=>document.querySelector('#health').getAttribute('aria-valuenow')<100)
    await page.keyboard.press('q')
    await page.keyboard.press('3')
    await page.keyboard.down('ArrowRight')
    await page.waitForTimeout(1100)
    await page.keyboard.up('ArrowRight')
    await page.keyboard.down('Shift');await page.keyboard.down('w')
    await page.waitForSelector('#lost:not([hidden])',{timeout:7500})
    await page.keyboard.up('w');await page.keyboard.up('Shift')
    await page.waitForFunction(()=>document.querySelector('#impact').ended,null,{timeout:3000})
    await page.keyboard.press('r')
    await page.waitForFunction(()=>document.querySelector('#health').getAttribute('aria-valuenow')==='100')
    assert.deepEqual(online,[]);assert.deepEqual(errors,[])
    console.log('file://',b.version(),'offline, fall, audio, revive, online requests',online.length,'errors',errors.length)
  }finally{await b.close()}
})()
