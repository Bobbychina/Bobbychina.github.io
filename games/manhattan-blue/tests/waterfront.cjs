module.exports=async ({page,game,ready,click,wait,delay,down,press,look,up,photo,print,assert,report})=>{
  await page.addInitScript(()=>{
    const connect=AudioNode.prototype.connect
    AudioNode.prototype.connect=function(node,...args){
      if(node===this.context.destination)window.master=this
      return connect.call(this,node,...args)
    }
  })
  await page.goto(game)
  report.env=await ready()
  await click()
  await press('h')
  await down('Shift');await down('w')
  await wait(()=>read().z< -88,undefined,15500)
  await up('w');await up('Shift')
  await delay(450);await print()
  await look(-.69,.128);await delay(120);await photo('park')
  await look(-1.24,.08);await delay(120);await photo('lower')
  await look(.06,.31);await delay(120);await photo('tower')
  await look(-2.22,.27);await delay(120);await photo('blocks')
  await press('Home')
  await delay(260)
  await down('e')
  await wait(()=>!!read().anchor)
  await press('p')
  await up('e')
  await wait(()=>!read().anchor)
  await press('p')
  assert.equal(await page.evaluate(()=>read().anchor),null)
  await press('Home');await delay(260)
  await down('e');await wait(()=>!!read().anchor)
  await page.mouse.down()
  await up('e')
  assert.ok(await page.evaluate(()=>read().anchor))
  await page.mouse.up()
  assert.equal(await page.evaluate(()=>read().anchor),null)
  await press('Home');await delay(260)
  await down('e');await wait(()=>!!read().anchor)
  await press('Slash')
  assert.equal(await page.evaluate(()=>read().anchor),null)
  await up('e')
  await photo('help')
  report.releaseTests=true
  const volume=async audible=>{
    await wait(on=>window.master && (on?master.gain.value>.7:master.gain.value<.008),audible,2000)
    report.volume.push(await page.evaluate(()=>master.gain.value))
  }
  report.volume=[]
  await press('Slash');await volume(true)
  await press('m');await volume(false)
  await press('m');await volume(true)
  await press('p');await volume(false)
  await press('p');await volume(true)
  await page.evaluate(()=>document.exitPointerLock())
  await volume(false)
  await down('w');await volume(true);await up('w')
  console.log('gain',report.volume)
}
