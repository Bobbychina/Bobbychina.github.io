// Continuous DUMBO - Manhattan - DUMBO loop. Only browser input, no quick starts.
module.exports=async({page,game,ready,click,turn,keyboardOnly,press,wait,delay,down,up,photo,state,report,clear,stats,assert})=>{
  await page.goto(game)
  report.env=await ready()
  await click();await press('h')
  const {width,height}=page.viewportSize()
  let mx=width/2,my=height/2
  const look=async (yaw,pitch=-.05)=>{
    if(keyboardOnly)return turn(yaw,pitch)
    const s=await state()
    const delta=yaw-s.yaw
    mx+=Math.round(Math.atan2(Math.sin(delta),Math.cos(delta))/.00215)
    my+=Math.round((s.pitch-pitch)/.00215)
    await page.mouse.move(mx,my)
  }
  const log=async label=>{
    const s=await state()
    report.route.push({label,...s})
    console.log(label,s.x.toFixed(2),s.y.toFixed(2),s.z.toFixed(2),s.mode)
  }
  report.route=[]
  report.movement=[]
  await page.evaluate(()=>{
    window.track=[]
    const sample=()=>{
      const {x,y,z,mode,tick}=read()
      const prev=track.at(-1)
      if(!prev||tick>=prev[3]+12)track.push([x,y,z,tick,mode])
      requestAnimationFrame(sample)
    }
    requestAnimationFrame(sample)
  })
  const run=async(x,z,label,y)=>{
    const a=await state()
    const yaw=Math.atan2(x-a.x,a.z-z)
    await look(yaw)
    await clear()
    await down('Shift');await down('w')
    try{
      if(keyboardOnly && Math.hypot(x-a.x,z-a.z)>140){
        while(true){
          const current=await state()
          if(Math.hypot(x-current.x,z-current.z)<98)break
          await look(Math.atan2(x-current.x,current.z-z))
          await delay(880)
          if(Math.hypot(x-current.x,z-current.z)>=Math.hypot(x-a.x,z-a.z)+3)throw Error('Route drift')
          if(current.tick-a.tick>Math.hypot(x-a.x,z-a.z)*13+500)throw Error('Blocked route')
        }
      }
      await wait(([x,z])=>Math.hypot(read().x-x,read().z-z)<1.39,[x,z],Math.hypot(x-a.x,z-a.z)*85+3600)
    }catch(e){await log('blocked '+label);throw e}
    await up('w');await up('Shift')
    await wait(()=>read().onGround&&read().vx===0&&read().vz===0)
    report.movement.push({label,...await stats()})
    await log(label)
    if(y!==undefined)assert.ok(Math.abs((await state()).y-y)<.02,label)
  }
  await down('Shift');await down('w')
  await wait(()=>read().y===0)
  await up('Shift');await up('w');await delay(350)
  await run(0,36,'Front St',0)
  await run(114,36,'East of Adams',0)
  await run(114,85,'Brooklyn approach',0)
  await run(136.896,85,'Stairs',0)
  await look(0,.35);await delay(120);await photo('approach')
  await run(136.896,.9186,'Brooklyn landing',36.94)
  await look(-.827,0);await delay(130);await photo('crossing-start')
  await run(-106.72,-223.23,'East River',36.94)
  await look(-1.74,.017);await delay(120);await photo('east-river')
  await look(-.826,0);await delay(100);await photo('bridge-path')
  await run(-343.712,-441.15,'Manhattan landing',36.94)
  await look(1.9,-.044);await delay(150);await photo('arrival')
  await run(-343.71,-524,'Chinatown',0)
  await run(-310,-524,'Side street',0)
  await look(1.57,.14);await delay(200);await photo('chinatown')
  // Climb a plain roof edge from street level, far from a hoist.
  await look(Math.PI,Math.atan2(24.76-1.63,9))
  await delay(125)
  const aim=(await state()).aim
  assert.equal(aim?.kind,'edge')
  assert.ok(Math.abs(aim.z+515)<.02)
  await down('e');await down('w');await down('Space')
  await wait(()=>read().y>7)
  await press('p');await log('Live edge')
  await look(2.44,.43);await delay(180);await photo('free-hook')
  await look(Math.PI,.15);await press('p')
  await wait(()=>read().z> -513)
  await up('Space');await up('e');await up('w')
  await wait(()=>read().onGround&&read().vz===0)
  await log('Manhattan rooftop')
  assert.equal((await state()).y,24)
  await look(2.14,-.008);await delay(140);await photo('manhattan-roof')
  // Drop back to the same street and follow the unobstructed approach west.
  await look(0)
  await down('Shift');await down('w')
  await wait(()=>read().z< -518)
  await up('w');await up('Shift')
  // Catch the roof we just left. A straight 24 m drop is now fatal.
  if(keyboardOnly)await press('p')
  await look(Math.PI,.68)
  if(keyboardOnly)await press('p')
  await wait(()=>read().y<11)
  await down('e')
  await wait(()=>read().anchor&&read().vy> -13)
  await up('e')
  await wait(()=>read().y===0&&read().vz===0)
  assert.ok((await state()).health>0)
  await run(-310,-524,'Return to street',0)
  await run(-508,-524,'Westbound',0)
  await run(-508,-241,'Seaport',0)
  await run(-505,-241,'Brooklyn Bridge stairs',0)
  await run(-505,-182.56,'Stone bridge approach',21.5)
  await look(2.022,.036);await delay(130);await photo('brooklyn-bridge')
  await run(-124.3,1.82,'Back in Brooklyn',21.5)
  await run(-124.3,63,'Brooklyn street',0)
  report.path=await page.evaluate(()=>track)
  for(let j=1;j<report.path.length;j++){
    const [x,y,z,t]=report.path[j],[a,b,c,u]=report.path[j-1]
    assert.ok(Math.hypot(x-a,y-b,z-c)<(t-u)*.322+.4,'Unexpected jump in player position')
  }
}
