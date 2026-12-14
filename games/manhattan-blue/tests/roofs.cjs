// Camera angles and grapple clicks use the same input as regular play.
module.exports=async({page,game,ready,state,press,down,up,click,wait,delay,photo,report,assert})=>{
  await page.goto(game)
  report.env=await ready()
  await click()
  const {width,height}=page.viewportSize()
  let mx=width/2,my=height/2
  const turn=async(yaw,pitch)=>{
    const s=await state(),diff=yaw-s.yaw
    mx+=Math.round(Math.atan2(Math.sin(diff),Math.cos(diff))/.00215)
    my+=Math.round((s.pitch-pitch)/.00215)
    await page.mouse.move(mx,my)
    await delay(45)
  }
  const aim=async(x,y,z)=>{
    const p=await state()
    await turn(Math.atan2(x-p.x,p.z-z),Math.atan2(y-p.y-1.63,Math.hypot(x-p.x,z-p.z)))
  }
  await press('3');await delay(200)
  await photo('chinatown-start')
  assert.equal((await state()).y,32)
  report.hits=[]
  for(const [x,y,z,kind] of [[-281.8,34.76,-475,'edge'],[-277.25,34.76,-475,'edge'],[-269.43,34.76,-475,'edge'],[-261.25,34.76,-475,'edge'],[-271,32,-445,'roof']]){
    await press('3')
    await aim(x,y,z)
    const a=(await state()).aim
    assert.equal(a?.kind,kind)
    assert.ok(Math.hypot(a.x-x,a.z-z)<.15)
    await page.mouse.down()
    const b=(await state()).anchor
    assert.deepEqual(a,b)
    report.hits.push(b)
    await page.mouse.up()
  }
  await press('3');await aim(-274,34.76,-475)
  await photo('roof-aim')
  await press('h')
  await page.mouse.down()
  await down('Shift');await down('w');await down('Space')
  await wait(()=>read().z< -459)
  await press('p');await turn(-.51,-.276)
  await photo('rooftop-swing')
  await turn(0,.075);await press('p')
  await wait(()=>read().y>=34&&read().z< -476.5)
  await page.mouse.up();await up('Space');await up('Shift');await up('w')
  await wait(()=>read().onGround&&read().vz===0)
  report.arrival=await state()
  console.log('Manhattan to Manhattan',report.hits,report.arrival.y)
  assert.equal(report.arrival.y,34)
  await turn(2.18,-.01);await photo('rooftop-view')
  await press('2');await delay(200)
  await aim(65.61,51.11,-72.21)
  await down('e')
  report.cable=(await state()).anchor
  console.log('Cable',report.cable)
  assert.equal(report.cable?.kind,'cable')
  await wait(()=>read().y>45)
  await press('p');await turn(-1.31,-.076);await photo('cable-swing')
  await up('e');await press('p')
  await press('4');await delay(100)
  assert.equal((await state()).y,21.5)
  await press('1');await delay(100)
  assert.equal((await state()).y,12)
  // Hold forward over the waterfront rail. Recovery must clear held input.
  await down('Shift');await down('w')
  await wait(()=>read().events.some(e=>e[0]==='recover'),undefined,18000)
  await delay(1000)
  await up('w');await up('Shift')
  report.shore=await state()
  assert.ok(report.shore.z>=-97&&report.shore.vz===0&&report.shore.y===0)
  assert.equal(report.shore.events.filter(e=>e[0]==='recover').length,1)
  console.log('Recovery',report.shore.z)
}
