const path=require('node:path'),fs=require('node:fs')
module.exports=async ({page,game,state,ready,down,up,click,press,wait,delay,report,assert})=>{
  // Capture only real canvas frames. No playback clock changes or state setters.
  await page.goto(game);report.env=await ready()
  await click();await press('h');await delay(650)
  const {width,height}=page.viewportSize()
  let lastX=width/2,lastY=height/2
  const look=async (yaw,pitch,frames)=>{
    const a=await state()
    let dx=0,dy=0
    for(let j=1;j<=frames;j++){
      const t=j/frames,k=t*t*(3-2*t)
      const x=Math.round((yaw-a.yaw)*k/.00215),y=Math.round((a.pitch-pitch)*k/.00215)
      lastX+=x-dx;lastY+=y-dy;dx=x;dy=y
      await page.mouse.move(lastX,lastY)
      await delay(11)
    }
  }
  const file=path.join(process.argv[2],'run.webm')
  await page.exposeFunction('videoChunk',d=>fs.appendFileSync(file,Buffer.from(d,'base64')))
  fs.writeFileSync(file,'')
  await page.evaluate(()=>{
    const stream=document.getElementById('scene').captureStream(60)
    const mimeType=['video/webm;codecs=vp9','video/webm;codecs=vp8','video/webm'].find(i=>MediaRecorder.isTypeSupported(i))
    const video=window.video=new MediaRecorder(stream,{mimeType,videoBitsPerSecond:15500000})
    const chunks=[]
    video.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)}
    window.done=new Promise(resolve=>{
      video.onstop=async()=>{
        const blob=new Blob(chunks,{type:mimeType})
        for(let i=0;i<blob.size;i+=196608){
          const piece=blob.slice(i,i+196608)
          const str=await new Promise(ok=>{const r=new FileReader();r.onload=()=>ok(r.result.split(',')[1]);r.readAsDataURL(piece)})
          await window.videoChunk(str)
        }
        stream.getTracks().forEach(t=>t.stop())
        resolve({bytes:blob.size,mimeType})
      }
    })
    video.start()
  })
  await delay(790)
  await down('Shift');await down('w')
  await look(0,-.443,54)
  await wait(()=>read().y===0)
  await up('w');await up('Shift')
  await look(0,.045,35)
  await delay(520)
  await look(0,.56,35)
  await down('Shift');await down('w')
  await wait(()=>read().z<26.4)
  await page.mouse.down()
  await wait(()=>read().y>1.1)
  await up('w');await up('Shift')
  await look(-.32,.046,23)
  await wait(()=>read().y>=15.44)
  await page.mouse.up()
  report.release=await state()
  await look(-.58,-.119,31)
  await look(.11,-.514,49)
  await wait(()=>read().onGround)
  report.landed=await state()
  await down('w');await delay(434);await up('w')
  await look(-.82,.062,66);await delay(710)
  await look(-.33,.26,47);await delay(560)
  report.video=await page.evaluate(()=>{video.stop();return window.done})
  console.log(report.video,report.release.y,report.landed.y,report.landed.events)
  assert.ok(report.landed.y>=18)
  // Decode the recorded file with a native browser player, taking contact frames
  // by video time rather than sampling the running simulation again.
  await page.evaluate(()=>{document.exitPointerLock()})
  const raw=fs.readFileSync(file)
  await page.goto('about:blank')
  await page.evaluate(()=>{window.parts=[]})
  for(let i=0;i<raw.length;i+=384000)await page.evaluate(v=>{
    parts.push(Uint8Array.from(atob(v),c=>c.charCodeAt(0)))
  },raw.subarray(i,i+384000).toString('base64'))
  report.playback=await page.evaluate(async()=>{
    const v=document.createElement('video')
    v.muted=true;v.src=URL.createObjectURL(new Blob(parts,{type:'video/webm'}))
    document.body.append(v)
    const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d')
    canvas.width=1536;canvas.height=2160
    let i=0,times=[]
    const frame=()=>{
      if(v.currentTime>=i*.34 && i<40){
        ctx.drawImage(v,(i%4)*384,Math.floor(i/4)*216,384,216)
        times.push(v.currentTime);i++
      }
      if(!v.ended)v.requestVideoFrameCallback(frame)
    }
    const ended=new Promise((ok,fail)=>{v.onended=ok;v.onerror=()=>fail(Error('video decode'))})
    v.requestVideoFrameCallback(frame)
    await v.play();await ended
    return {seconds:v.currentTime,width:v.videoWidth,height:v.videoHeight,frames:v.getVideoPlaybackQuality().totalVideoFrames,times,contact:canvas.toDataURL('image/jpeg',.83).split(',')[1]}
  })
  fs.writeFileSync(path.join(process.argv[2],'contact.jpg'),Buffer.from(report.playback.contact,'base64'))
  delete report.playback.contact
  console.log(report.playback.seconds,report.playback.frames)
}
