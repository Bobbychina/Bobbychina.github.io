const assert=require('node:assert/strict');
const {base,visit,run}=require('./portal-fixture.cjs');

run(async browser=>{
  for (const width of [360,1280]) {
    const me={id:'author',username:'Me'};
    let pending, release, count=0, uploaded=0, response;
    const {page:p,close}=await visit(browser,{viewport:{width,height:800}},async (u,r)=>{
      if(u.pathname==='/api/chat/access')return {json:{allowed:true,me,peer:{id:'peer',username:'Peer'},online:true}};
      if(u.pathname==='/api/chat/upload'){
        uploaded++;
        return {json:{attachment:{id:'file-'+uploaded,filename:'test-'+uploaded+'.txt',size:3,mime:'text/plain'}}};
      }
      if(u.pathname==='/api/chat/messages'){
        if(r.method()==='GET')return {json:{messages:[]}};
        count++;
        const payload=r.postDataJSON();
        response=payload;
        await pending;
        if(payload.text==='drop')return false;
        const msg={...payload,id:'msg-'+count,sender:me,createdAt:new Date().toISOString()};
        if(payload.kind==='file')msg.attachment={id:payload.attachmentId,filename:'sent.txt',mime:'text/plain',size:3,url:'/file'};
        if(payload.kind==='link')msg.linkUrl=new URL(payload.linkUrl).href;
        if(payload.text==='malformed')delete msg.id;
        return {json:{message:msg}};
      }
    });
    await p.addInitScript(()=>window.EventSource=class extends EventTarget{});
    await p.goto(base+'/chat/?lang=en');
    const send=async (text,target='#input')=>{
      pending=new Promise(done=>{release=done;});
      await p.fill('#input',text);
      const request=p.waitForRequest(r=>r.method()==='POST'&&r.url().endsWith('/api/chat/messages'));
      await p.press(target,'Enter');
      await request;
      assert.ok(await p.isDisabled('#btnSend'));
    };
    const acknowledge=async expected=>{
      release();
      await p.waitForSelector('#btnSend:enabled');
      assert.equal(await p.inputValue('#input'),expected);
    };
    await send('first');
    await p.fill('#input','second');
    await p.press('#input','Enter');
    await acknowledge('second');
    assert.equal(count,1);
    assert.equal(response.text,'first');
    assert.equal(await p.locator('.slip-text').innerText(),'first');
    if(width>720){
      await p.click('#btnReload');
      assert.equal(await p.inputValue('#input'),'second');
    }
    await send('same');
    await p.fill('#input','');
    await p.fill('#input','same');
    await acknowledge('same');
    await send('normal');
    await acknowledge('');
    await send('first');
    await p.press('#input','End');
    await p.keyboard.insertText(' second');
    await acknowledge(' second');
    await send(await p.inputValue('#input'));
    await acknowledge('');
    assert.equal(response.text,'second');
    await send('tree');
    await p.fill('#input','tree replacement');
    await acknowledge('tree replacement');
    await send('A\u000BB');
    await acknowledge('');
    assert.equal(response.text,'AB');
    await send('composition');
    await p.press('#input','End');
    const ime=await p.context().newCDPSession(p);
    await ime.send('Input.imeSetComposition',{text:'补写',selectionStart:2,selectionEnd:2});
    release();
    await p.waitForTimeout(80);
    assert.ok(await p.isDisabled('#btnSend'));
    await ime.send('Input.insertText',{text:'补写'});
    await acknowledge('补写');
    await send('😀');
    await p.press('#input','Control+a');
    await p.click('#btnEmoji');
    await p.getByRole('option',{name:'😀',exact:true}).click();
    await acknowledge('😀');
    await p.click('#btnLink');
    await p.fill('#linkInput','example.com');
    await send('link\u000B caption','#linkInput');
    await p.fill('#input','next caption');
    await p.fill('#linkInput','example.org');
    await acknowledge('next caption');
    assert.equal(await p.inputValue('#linkInput'),'example.org');
    assert.equal(response.text,'link caption');
    assert.equal(response.linkUrl,'https://example.com');
    await send('next link','#linkInput');
    await p.dispatchEvent('#linkInput','compositionstart');
    await acknowledge('');
    assert.ok(await p.isVisible('#linkInput'));
    assert.equal(await p.inputValue('#linkInput'),'example.org');
    await p.dispatchEvent('#linkInput','compositionend');
    await p.click('#linkCancel');
    const attach=async index=>{
      await p.setInputFiles('#fileInput',{name:'test.txt',mimeType:'text/plain',buffer:Buffer.from('abc')});
      await p.waitForFunction(index=>document.querySelector('#pendingChip').textContent.includes('test-'+index+'.txt'),index);
    };
    await attach(1);
    await send('file\u000B caption');
    await p.fill('#input','another file');
    await attach(2);
    await acknowledge('another file');
    assert.equal(response.text,'file caption');
    assert.equal(response.attachmentId,'file-1');
    assert.match(await p.innerText('#pendingChip'),/test-2/);
    await send('second file');
    await acknowledge('');
    assert.ok(await p.isHidden('#pending'));
    for(const value of ['drop','malformed']){
      await send(value);
      await acknowledge(value);
      assert.match(await p.innerText('#composerMsg'),/No confirmation/);
    }
    await close();
    console.log('PASS chat drafts',width,'delayed, duplicate, retype, link, file, offline, malformed');
  }
}).catch(e=>{console.error(e);process.exitCode=1;});
