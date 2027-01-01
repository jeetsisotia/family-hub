// Notices that come by themselves must not move a control away from under a finger.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {selectedEngines} from './video-browser-engines.mjs';
const {chromium,webkit}=createRequire(import.meta.url)('playwright'),root=new URL('../../web/',import.meta.url);
const dir=await mkdtemp(tmpdir()+'/notices-'),clip=dir+'/clip.mp4';
assert.equal(spawnSync('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i','testsrc=s=320x180:r=30:d=2','-c:v','libx264','-bf','0','-pix_fmt','yuv420p',clip]).status,0);
const server=createServer(async(q,r)=>{try{const n=new URL(q.url,'http://x').pathname.slice(1);if(!/^[a-z0-9.-]+$/i.test(n))throw 0;const b=await readFile(new URL(n,root));r.writeHead(200,{'content-type':n.endsWith('.html')?'text/html':n.endsWith('.css')?'text/css':'text/javascript'});r.end(b);}catch{r.writeHead(404);r.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const url='http://127.0.0.1:'+server.address().port+'/video-studio.html';
// Where every visible control is, on every refresh from the moment the page can be used.
const watch=()=>{
  const first=new Map(),worst={by:0,what:''};window.__moved=worst;window.__seen=first;let ready=false;document.addEventListener('DOMContentLoaded',()=>{ready=true;});
  const look=()=>{
    const fresh=location.search.includes('studio=new');
    if(ready&&document.querySelector(fresh?'#stage91':'#inspector66')){
      for(const e of document.querySelectorAll('button,select,summary,label.add,input:not([type=file])')){
        if(e.closest('#notices93')||!e.checkVisibility?.())continue;const r=e.getBoundingClientRect(),box=document.querySelector('#sheet91');if(!r.width||!r.height)continue;
        const y=r.top+scrollY+(box?.contains(e)?box.scrollTop:0),x=r.left,key=e.id||e.textContent.trim().slice(0,30);if(!key)continue;
        const was=first.get(e);if(!was){first.set(e,[x,y]);continue;}
        const by=Math.max(Math.abs(y-was[1]),Math.abs(x-was[0]));if(by>worst.by){worst.by=by;worst.what=key;}
      }
    }
    requestAnimationFrame(look);
  };requestAnimationFrame(look);
};
for(const [NAME,engine] of selectedEngines([['Chromium',chromium],['WebKit',webkit]])){
const browser=await engine.launch({headless:process.env.VIDEO_NATIVE_HEADED!=='1'});
try{
  for(const [w,h] of [[390,664],[844,390],[1280,860]])for(const query of ['','?studio=new']){
    const touch=w<900,at=NAME+' '+w+'x'+h+(query||' classic'),context=await browser.newContext({viewport:{width:w,height:h},isMobile:touch,hasTouch:touch});
    await context.addInitScript(watch);
    const open=async()=>{const p=await context.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));p.errors=errors;await p.goto(url+(query||'?studio=current'));await p.waitForSelector(query?'#stage91':'#inspector66');return p;};
    const moved=p=>p.evaluate(()=>[Math.round(window.__moved.by*10)/10,window.__moved.what,window.__seen.size]);
    const a=await open();await a.setInputFiles('#files',clip);await a.waitForFunction(()=>!document.querySelector('#play').disabled);
    await a.waitForFunction(()=>/^(saved|edit saved)/.test(document.querySelector('#autosaveState90').textContent),null,{timeout:20000});
    await a.waitForTimeout(500);await a.evaluate(()=>{window.__seen.clear();window.__moved.by=0;});await a.waitForTimeout(100);
    // The second tab offers the saved edit and both tabs mention each other.
    const b=await open();for(const id of ['#twoTabs93','#continue90'])await b.locator(id).waitFor();await a.bringToFront();await a.locator('#twoTabs93').waitFor();await b.bringToFront();await b.waitForTimeout(400);
    for(const [name,p] of [['open project',a],['second tab',b]]){const [by,what,count]=await moved(p);console.log('INFO',at,name,'largest move',by,'px of',count,'controls');assert.ok(count>10,at);assert.ok(by<=1,at+', '+name+': '+what+' moved '+by+' px');}
    // Every button of the notices can be seen and pressed, and Export stays free.
    const hits=await b.evaluate(()=>[...document.querySelectorAll('#notices93 button')].filter(e=>e.checkVisibility()).map(e=>{const box=document.querySelector('#notices93');if(e.id==='twoTabsClose93')box.scrollTop=0;else box.scrollTop=box.scrollHeight;const r=e.getBoundingClientRect(),q=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return [e.id,r.height>=44,e===q||e.contains(q)].join(' ');}));
    assert.deepEqual(hits,['twoTabsClose93 true true','continueOpen90 true true','continueDelete90 true true','continueLater90 true true'],at);
    const free=await b.evaluate(()=>{const e=document.querySelector('#openExport91')??document.querySelector('#export'),r=e.getBoundingClientRect(),q=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return e===q||e.contains(q);});assert.equal(free,true,at+': Export is covered');
    if(process.env.SHOTS)await b.screenshot({path:process.env.SHOTS+'/notices-'+w+(query?'n':'c')+'.png'});
    // Answering moves nothing either.
    await b.locator('#twoTabsClose93').click();await b.locator('#continueLater90').click();await b.waitForTimeout(200);assert.equal(await b.locator('#continue90').isVisible(),false);const after=await moved(b);assert.ok(after[0]<=1,at+', after answering: '+after);
    assert.deepEqual([a.errors,b.errors],[[],[]],at);await context.close();
  }
  // A slow device: a video added while storage is still opening is saved by itself all the same.
  {const context=await browser.newContext(),p=await context.newPage();await p.addInitScript(()=>{const own=IDBFactory.prototype.open;IDBFactory.prototype.open=function(...a){const real=own.apply(this,a),slow={get result(){return real.result;},get error(){return real.error;},get transaction(){return real.transaction;}};
    for(const n of ['onupgradeneeded','onblocked','onerror'])Object.defineProperty(slow,n,{set(f){real[n]=f;}});Object.defineProperty(slow,'onsuccess',{set(f){real.onsuccess=e=>setTimeout(()=>f(e),1500);}});return slow;};});
   await p.goto(url+'?studio=new');await p.waitForSelector('#stage91');await p.setInputFiles('#files',clip);
   await p.waitForFunction(()=>/^(saved|edit saved)/.test(document.querySelector('#autosaveState90').textContent),null,{timeout:20000}).catch(async()=>{throw Error('added while storage opens: '+await p.locator('#autosaveState90').textContent());});await context.close();}
  console.log('PASS',NAME,'notices move nothing; slow storage still saves');
}catch(e){console.error('FAIL',NAME,e);process.exitCode=1;}finally{await browser.close();}
}
server.close();await rm(dir,{recursive:true,force:true});
