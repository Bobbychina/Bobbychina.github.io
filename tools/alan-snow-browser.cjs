'use strict';
// Uses the same isolated contexts as the first two volumes. Fixtures exercise
// migration and unlocking, never alter a running fight or an actual save.
const assert=require('node:assert/strict');
const key='ink-fury-road-progress';
module.exports=async function snow(tab,shot,url){
  async function open(w=1280,h=800,progress=0,initial='nameless'){
    const p=await tab(w,h);
    if(progress)await p.addInitScript(({key,progress,initial})=>{
      if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify({
        version:6,cleared:Array(progress).fill(true),coins:4317,gems:214,talent:18,
        ranks:{8:'SS',17:'SSS'},selectedCharacter:initial,scroll:{selected:1,selectedLevel:17},
        tingyu:{heroLevel:3,skills:{rise:1,pierce:2},ultLevel:1}
      }));
    },{key,progress,initial});
    await p.goto(url);
    await p.waitForSelector('#startButton',{state:'visible'});
    return p;
  }
  const visible=(p,selector)=>p.locator(selector).evaluate(el=>{
    const box=el.getBoundingClientRect();
    return box.width>0&&box.height>0&&box.right<=innerWidth+1&&box.left>=-1;
  });
  const openBook=async(p,id)=>{
    await p.click(id);
    await p.click('#unfoldScrollButton');await p.waitForTimeout(800);
    assert.equal(await p.locator('.scroll-level').count(),9);
  };
  const locked=await open();
  await shot(locked,'home');
  await locked.click('#startButton');await shot(locked,'books');
  await openBook(locked,'#snowBook');
  await shot(locked,'locked');
  assert.equal(await locked.locator('.scroll-level:enabled').count(),0);
  assert.equal(await locked.innerText('#chaptersTitle'),'雪岭回书');
  await locked.click('#tryRiver');
  assert.equal(await locked.textContent('#chapterTitle'),'白沙雁字');
  await shot(locked,'delta-intro');
  await locked.click('#skipStoryButton');
  await locked.keyboard.down('d');await locked.waitForTimeout(790);await locked.keyboard.up('d');
  await shot(locked,'delta');
  await locked.keyboard.press('Escape');await locked.click('#retryButton');
  await locked.click('#skipStoryButton');
  assert.equal(await locked.textContent('#chapterTitle'),'白沙雁字');
  await locked.keyboard.press('Escape');await locked.click('#lobbyButton');
  await locked.click('#characterButton');
  assert.equal(await locked.locator('[data-character=zhaoxue]').isDisabled(),true);
  await locked.click('[data-character=yanhui]');
  await shot(locked,'archer');
  assert.equal(await locked.textContent('#selectedCharacterName'),'雁回');
  await locked.click('[data-river-trial=zhaoxue]');
  assert.equal(await locked.textContent('#chapterTitle'),'封蜡旧驿');
  await locked.click('#skipStoryButton');await shot(locked,'wax');
  await locked.close();
  console.log('Snow trials and locked roster passed');

  const old=await open(1440,900,18,'tingyu');
  await old.click('#characterButton');
  assert.equal(await old.textContent('#selectedCharacterName'),'听雨');
  assert.ok(await old.locator('[data-character=zhaoxue]').isDisabled());
  await old.click('[data-character=yanhui]');await old.click('#characterToRoad');
  await openBook(old,'#snowBook');
  assert.deepEqual(await old.locator('.scroll-level:enabled').evaluateAll(els=>els.map(e=>e.dataset.level)),['18']);
  assert.ok(await old.locator('#tryRiver').isHidden());
  await old.click('[data-level="18"]');await shot(old,'map');
  await old.click('#routeEnter');await old.click('#skipStoryButton');
  assert.equal(await old.textContent('#chapterTitle'),'白沙雁字');
  assert.match(await old.textContent('#skill1Status'),/拨云/);
  await old.keyboard.press('i');await shot(old,'backstep');
  await old.close();

  const ready=await open(1280,720,26,'zhaoxue');
  await ready.click('#characterButton');await shot(ready,'rings');
  assert.equal(await ready.textContent('#selectedCharacterName'),'照雪');
  assert.equal(await ready.locator('.roster-entry').count(),7);
  await ready.click('#characterTabSkills');await ready.click('[data-skill-choice=rise]');
  await shot(ready,'ring-technique');
  await ready.click('[data-upgrade=rise]');await ready.reload();await ready.click('#characterButton');
  await ready.click('#characterTabSkills');await ready.click('[data-skill-choice=rise]');
  assert.match(await ready.innerText('.growth-rise .growth-rank'),/1 \/ 2/);
  const save=await ready.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
  assert.equal(save.version,7);assert.equal(save.tingyu.heroLevel,3);assert.equal(save.tingyu.skills.pierce,2);
  assert.equal(save.ranks[17],'SSS');assert.equal(save.selectedCharacter,'zhaoxue');
  await ready.click('#characterToRoad');await openBook(ready,'#snowBook');
  await ready.click('[data-level="26"]');await ready.click('#routeEnter');
  await ready.click('#skipStoryButton');await shot(ready,'homecoming');
  assert.match(await ready.textContent('#skill2Status'),/穿帘/);
  assert.match(await ready.textContent('#chapterNumber'),/雪岭回书/);
  await ready.close();
  console.log('Volume II migration, ring upgrade, reload and stage 27 passed');

  for(const [w,h] of [[390,844],[844,390],[1024,768],[1280,720]]){
    const p=await open(w,h,21,'yanhui');
    await p.click('#characterButton');await shot(p,'heroes-'+w);
    assert.ok(await visible(p,'[data-character=zhaoxue]'));
    await p.click('[data-character=zhaoxue]');
    assert.equal(await p.innerText('#selectedCharacterName'),'照雪');
    await p.click('#characterToRoad');await shot(p,'books-'+w);
    assert.ok(await visible(p,'#snowBook'));
    await openBook(p,'#snowBook');
    const dim=await p.locator('#chaptersOverlay').evaluate(el=>[el.scrollWidth,el.clientWidth]);
    assert.ok(dim[0]<=dim[1]+1);
    await p.close();
  }
  console.log('Responsive layout passed');
  if(process.argv.includes('--sample-frames')){
    // Measure the whole game page, without touching its simulation clock.
    // These are display samples, not a machine-independent performance gate.
    const p=await tab(1280,720);
    const read=()=>p.evaluate(key=>localStorage.getItem(key),key);
    for(const i of [10,19,21,23,26,27]){
      const hero=i===10?'duchuan':[19,26].includes(i)?'yanhui':'zhaoxue';
      await p.goto(url+'?trial='+hero+'&level='+i);
      await p.waitForSelector('#skipStoryButton',{state:'visible'});
      const before=await read();
      await p.click('#skipStoryButton');
      await p.waitForTimeout(500);
      const title=await p.textContent('#chapterTitle');
      assert.equal(await p.locator('#hud').evaluate(el=>el.classList.contains('night-pass')),i===26);
      await p.keyboard.down('d');
      const timing=p.evaluate(()=>new Promise(resolve=>{
        const samples=[];
        function tick(t){
          samples.push(t);
          if(t-samples[0]<4760)return requestAnimationFrame(tick);
          const gaps=samples.slice(1).map((t,j)=>t-samples[j]).sort((a,b)=>a-b);
          resolve({
            fps:+(gaps.length*1000/(t-samples[0])).toFixed(1),
            p95ms:+gaps[Math.floor(gaps.length*.95)].toFixed(1),
            map:document.getElementById('mapProgress').textContent
          });
        }
        requestAnimationFrame(tick);
      }));
      await p.waitForTimeout(1800);await p.keyboard.down('k');
      await p.waitForTimeout(1350);await p.keyboard.up('k');await p.keyboard.press('i');
      await p.waitForTimeout(750);await p.keyboard.press('j');
      await p.waitForTimeout(1080);await p.keyboard.up('d');
      const report=await timing;
      assert.ok(parseFloat(report.map)>0);
      console.log('Trial',i,hero,title,report);
      await shot(p,'sample-'+i);
      assert.equal(await read(),before,'trial must not change a save');
    }
    await p.close();
  }
};
