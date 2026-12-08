'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');

function installedPlaywright() {
  for (const id of [process.env.VS_PLAYWRIGHT, 'playwright', 'D:/npm-global/node_modules/@playwright/cli/node_modules/playwright'].filter(Boolean)) {
    try { return require(id); } catch (error) { if (error.code !== 'MODULE_NOT_FOUND') throw error; }
  }
  throw Error('Set VS_PLAYWRIGHT to your Playwright installation');
}
function browserBinary() {
  if (process.env.VS_BROWSER) return process.env.VS_BROWSER;
  const dir = 'C:/Program Files (x86)/Microsoft/EdgeCore';
  if (!fs.existsSync(dir)) return undefined;
  return fs.readdirSync(dir).sort((a,b)=>b.localeCompare(a,undefined,{numeric:true})).map(x=>path.join(dir,x,'msedge.exe')).find(fs.existsSync);
}
async function main() {
  const raw = path.resolve(process.argv[2] || path.join(process.env.USERPROFILE, '.codex/task-artifacts/vs-balance-20261206'));
  const browser = await installedPlaywright().chromium.launch({executablePath:browserBinary(),headless:true});
  try {
    const page = await browser.newPage({viewport:{width:1200,height:900}, acceptDownloads:true});
    const pageErrors=[], external=[];
    page.on('pageerror',e=>pageErrors.push(String(e)));
    await page.route(/^https?:/,route=>{external.push(route.request().url());return route.abort();});
    await page.goto(pathToFileURL(path.join(__dirname,'dashboard.html')).href);
    assert.equal(await page.getByRole('tab',{name:'清怪复核'}).getAttribute('aria-selected'),'true');
    assert.equal(await page.locator('section.card canvas').count(),4);
    const initial = await page.locator('#coverage').innerText();
    assert.match(initial,/5\/5/);
    await page.selectOption('#strategy','C');
    const setMinute = n=>page.locator('#minute').evaluate((el,v)=>{
      el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}));
    }, String(n));
    await setMinute(50);
    const cards=await page.locator('.val').allTextContents();
    assert.match(cards[0],/合格 \d+\/\d+ 批/);
    assert.match(cards[1],/\d+(\.\d+)?（1 盘/);
    assert.match(cards[2],/\d+(\.\d+)?（1 盘/);
    assert.match(cards[3],/\d+(\.\d+)?%/);
    await page.locator('canvas').first().click({position:{x:100,y:50}});
    assert.notEqual(await page.locator('#minute').inputValue(),'50');
    await page.selectOption('#strategy','E');
    await setMinute(50);
    const gap=await page.locator('.val').allTextContents();
    assert.ok(gap.every(v=>v.includes('无观测')));
    await page.selectOption('#strategy','all');
    await setMinute(7);
    await page.screenshot({path:path.join(raw,'dashboard-desktop.png'),fullPage:true});
    await page.selectOption('#mode','endless');await page.selectOption('#strategy','D');
    await page.locator('#trial').check();
    await page.getByRole('tab',{name:'购买力'}).click();await setMinute(32);
    const economy=await page.locator('.val').allTextContents();
    assert.ok(economy[3].includes('原版')&&economy[3].includes('第二版')&&!economy[3].includes('无观测'));
    const downloadTask=page.waitForEvent('download');await page.locator('#export').click();const download=await downloadTask;
    const stream=await download.createReadStream(), chunks=[];
    for await (const chunk of stream) chunks.push(chunk);
    const csv=Buffer.concat(chunks).toString('utf8').trim().split(/\r?\n/);
    assert.equal(csv.length-1,105);assert.equal(csv[0].split(',').length,36);
    assert.ok(csv.every(line=>line.split(',').length===36));assert.ok(csv[0].includes('首次入屏前死亡占比'));
    await page.selectOption('#zoom','5');assert.equal(await page.locator('#minute').inputValue(),'5');
    await page.setViewportSize({width:360,height:780});
    await page.getByRole('tab',{name:'清怪复核'}).click();
    await page.waitForFunction(()=>document.documentElement.scrollWidth<=innerWidth);
    assert.deepEqual(pageErrors,[]);assert.deepEqual(external,[]);
    const result={initial,frameValues:cards,missingValues:gap,economy,csvRows:csv.length-1,csvColumns:36,mobileOverflow:false,pageErrors,externalRequests:external};
    fs.writeFileSync(path.join(raw,'dashboard-test.json'),JSON.stringify(result,null,2));
    console.log('Dashboard passed: 4 frame panels, floor and empty cases, 105 CSV rows × 36 columns, responsive 360px and offline operation.');
  } finally {await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
