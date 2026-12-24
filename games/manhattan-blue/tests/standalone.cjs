// Optional build for direct file:// review. The site continues to use native modules.
const path=require('node:path')
const fs=require('node:fs')
const {buildSync}=require(process.env.ESBUILD_MODULE||'esbuild')
const dir=path.resolve(__dirname,'..')
if(!process.argv[2])throw Error('Specify an output HTML path outside the site.')
const read=name=>fs.readFileSync(path.join(dir,name),'utf8')
const target=path.resolve(process.argv[2])
const js=buildSync({
  entryPoints:[path.join(dir,'main.js')],write:false,platform:'browser',
  format:'iife',target:'es2020',bundle:true,minify:true,legalComments:'inline'
}).outputFiles[0].text
const icon='data:image/svg+xml;base64,'+Buffer.from(read('bridge.svg')).toString('base64')
const html=read('index.html')
  .replace('./bridge.svg',icon)
  .replace('./impact.wav','data:audio/wav;base64,'+fs.readFileSync(path.join(dir,'impact.wav')).toString('base64'))
  .replace('<link rel="stylesheet" href="./style.css">',()=>'<style>'+read('style.css')+'</style>')
  .replaceAll('href="../"','href=""')
  .replace('data-i="back">游戏厅','id="restart">回到屋顶')
  .replace('<script type="module" src="./main.js"></script>',()=>
    '<!-- '+read('vendor/LICENSE')+' -->\n<script>\n'+js.replace(/<\/script/gi,'<\\/script')+
    '\ndocument.getElementById("restart").textContent=({"zh-CN":"回到屋顶","zh-TW":"回到屋頂","en":"Restart"})[document.documentElement.lang];\n</script>')
fs.writeFileSync(target,html,'utf8')
console.log(path.basename(target),fs.statSync(target).size,'bytes')
