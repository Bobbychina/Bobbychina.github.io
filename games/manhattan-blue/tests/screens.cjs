const path=require('node:path'),fs=require('node:fs')
const { chromium }=require(process.env.PLAYWRIGHT_MODULE||'playwright')
;(async()=>{
  const src=path.resolve(process.argv[2])
  const b=await chromium.launch({executablePath:process.env.BROWSER_EXE,headless:true})
  try{
    const page=await b.newPage()
    const cards=process.argv.slice(4)
    const files=cards.length?cards:fs.readdirSync(src).filter(f=>f.endsWith('.png')&&!f.startsWith('reference')).map(f=>f.slice(0,-4))
    for(const [i,name] of files.entries()){
      const data=fs.readFileSync(path.join(src,name+'.png')).toString('base64')
      for(const w of cards.length?[1280,560]:[672]){
        const image=await page.evaluate(async({data,w})=>{
          const img=new Image()
          img.src='data:image/png;base64,'+data
          await img.decode()
          if(img.width*9!==img.height*16)throw Error('Expected 16:9')
          const canvas=document.createElement('canvas')
          canvas.width=w;canvas.height=w*9/16
          const ctx=canvas.getContext('2d')
          ctx.imageSmoothingQuality='high'
          ctx.drawImage(img,0,0,w,canvas.height)
          return canvas.toDataURL('image/webp',.92).split(',')[1]
        },{data,w})
        const file=cards.length?'manhattan-blue-'+(i+1)+(w===560?'-small':'')+'.webp':name+'.webp'
        fs.writeFileSync(path.join(process.argv[3],file),Buffer.from(image,'base64'))
      }
    }
  }finally{await b.close()}
})()
