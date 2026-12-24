const {execFileSync}=require('node:child_process')
const path=require('node:path')
module.exports=async ({page,origin,ready,state,click,game,wait,down,up,delay,report,assert})=>{
  const old=execFileSync('git',['show','23e983b7fe1ce071e212e986640ba3900910a1d4:games/index.html'],{
    cwd:path.resolve(__dirname,'../../..'),encoding:'utf8'
  })
  const hall=origin+'/games/'
  const menu=page.locator('#game-preview[open]')
  const cover=page.locator('#manhattan-blue .store-open')
  const open=async()=>{
    await cover.press('Enter')
    await menu.waitFor()
    await wait(()=>document.querySelector('#game-preview .shot-full img')?.naturalWidth>0)
  }
  report.languages=[]
  for(const [lang,title] of [['en','Manhattan Blue'],['zh-TW','曼哈頓藍調'],['zh-CN','曼哈顿蓝调']]){
    await page.goto(hall+'?lang='+lang)
    await wait(l=>window.I18N?.current()===l,lang)
    assert.equal(await cover.locator('h3').innerText(),title)
    await open()
    assert.equal(await menu.locator('h2').innerText(),title)
    assert.equal(await menu.locator('.shot-choice').count(),3)
    for(let i=2;i>=0;i--){
      await menu.locator('.shot-choice').nth(i).press('Enter')
      await wait(n=>{
        const img=document.querySelector('#game-preview .shot-full img')
        return img.complete && img.naturalWidth===1280 && img.src.includes('blue-'+n+'.webp')
      },i+1)
    }
    await menu.locator('[data-view=changes]').press('Enter')
    assert.ok(await menu.locator('.store-history').isVisible())
    await menu.locator('[data-view=intro]').press('Enter')
    report.languages.push([lang,title,await menu.locator('.shot-full img').getAttribute('alt')])
    if(lang==='zh-CN')await page.screenshot({path:path.join(process.argv[2],'hall.png')})
    await menu.locator('.preview-close').press('Enter')
    await menu.waitFor({state:'hidden'})
  }
  const baseline=await page.evaluate(old=>{
    const parse=doc=>Array.from(doc.querySelectorAll('#game-shelf .game[id]'),g=>[g.id,...[...g.querySelectorAll('.acts a')].map(e=>e.getAttribute('href'))])
    return {old:parse(new DOMParser().parseFromString(old,'text/html')).filter(([id])=>id!=='manhattan-blue'),current:parse(document)}
  },old)
  assert.deepEqual(baseline.current.filter(([id])=>id!=='manhattan-blue'),baseline.old)
  report.old=[]
  for(const [id,href] of baseline.old){
    await page.locator('#'+id+' .store-open').press('Enter')
    await menu.waitFor()
    const link=menu.locator('.acts a').first()
    assert.equal(await link.getAttribute('href'),href)
    const info={id,href}
    if(href.startsWith('/')){
      const res=await page.request.get(origin+href)
      assert.equal(res.status(),200,href)
      assert.match(await res.text(),/<html/i)
      info.http=res.status()
    }
    report.old.push(info)
    await menu.locator('.preview-close').press('Enter')
    await menu.waitFor({state:'hidden'})
  }
  await open()
  report.beforePlay=report.requests.filter(([url])=>url.startsWith('/games/manhattan-blue/'))
  assert.deepEqual(report.beforePlay,[])
  await menu.locator('.acts a').first().press('Enter')
  await page.waitForURL(game)
  report.env=await ready()
  const run=async()=>{
    assert.equal((await state()).y,12)
    await click()
    await down('w')
    await wait(()=>read().z<50)
    await up('w')
    assert.equal((await state()).started,true)
  }
  await run()
  await page.keyboard.press('Escape')
  if(await page.evaluate(()=>!!document.pointerLockElement))await page.evaluate(()=>document.exitPointerLock())
  await page.locator('#back').press('Enter')
  await page.waitForURL(hall)
  await cover.waitFor({state:'visible'})
  assert.equal(await page.locator('#game-shelf .game[id]').count(),11)
  assert.equal(await page.locator('#game-shelf .game.soon').count(),1)
  await page.goto(game)
  await ready()
  const pre=report.requests.length
  await page.reload()
  report.refresh=await ready()
  await run()
  report.deepResources=report.requests.slice(pre)
  for(const [name,status] of report.deepResources){
    assert.ok(name.startsWith('/games/manhattan-blue/'),name)
    assert.equal(status,200)
  }
  await page.goto(game+'?lang=en')
  await ready()
  assert.equal(await page.title(),'Manhattan Blue')
  await page.goto(game+'?lang=zh-TW')
  await ready()
  assert.equal(await page.title(),'曼哈頓藍調')
  const startPrefix=report.requests.length
  await page.goto(origin+'/sandbox/build-42/games/manhattan-blue/?lang=zh-CN')
  await ready()
  await run()
  report.prefixed=report.requests.slice(startPrefix)
  assert.ok(report.prefixed.length>10)
  for(const [name,status] of report.prefixed){
    assert.ok(name.startsWith('/sandbox/build-42/games/manhattan-blue/'),name)
    assert.equal(status,200)
  }
  console.log(JSON.stringify({baseline:report.old.length,local200:report.old.filter(x=>x.http===200).length,preload:report.beforePlay.length,deep:report.deepResources.length,errors:report.errors.length,languages:report.languages}))
}
