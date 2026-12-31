// W93 project gallery: several kept projects with a picture and a name; opening,
// renaming, starting and deleting them never loses or mixes the others.
import {openTool} from './studio-tools-w121.mjs';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
const {chromium,webkit}=createRequire(import.meta.url)('playwright'),temp=await mkdtemp(join(tmpdir(),'sarah-gallery-')),web=new URL('../../web/',import.meta.url);
const server=createServer(async(req,res)=>{const name=req.url.slice(1).split('?')[0];if(!/^video-[\w-]+\.(html|css|mjs)$/.test(name)){res.writeHead(404).end();return;}
 try{const body=await readFile(new URL(name,web));res.writeHead(200,{'Content-Type':name.endsWith('.html')?'text/html':name.endsWith('.css')?'text/css':'text/javascript','Cache-Control':'no-store'});res.end(body);}catch{res.writeHead(404).end();}});
let failed=0;
try{
 for(const [name,source] of [['red','color=red'],['blue','color=blue']]){const r=spawnSync('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i',source+':s=320x180:r=30:d=2','-c:v','libx264','-bf','0','-pix_fmt','yuv420p',join(temp,name+'.mp4')]);assert.equal(r.status,0,String(r.stderr));}
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const origin='http://127.0.0.1:'+server.address().port,only=process.env.VIDEO_ENGINE;
 await Promise.all([['Chromium',chromium],['WebKit',webkit]].filter(([n])=>!only||only===n.toLowerCase()).map(async([name,engine])=>{
  const context=await engine.launchPersistentContext(join(temp,'profile-'+name),{headless:process.env.VIDEO_NATIVE_HEADED!=='1',viewport:{width:390,height:844}});
  try{
   const page=await context.newPage(),errors=[],asked=[];page.on('pageerror',e=>errors.push(e.message));let answer=true;page.on('dialog',d=>{asked.push(d.type()==='beforeunload'?'leaving':d.message());void(answer?d.accept():d.dismiss());});
   // Lets a test make this browser refuse to store projects, as a full or failing disk does.
   await page.addInitScript(()=>{const put=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(...x){const r=put.apply(this,x);if(window.refuse93&&this.name==='projects')queueMicrotask(()=>this.transaction.abort());return r;};});
   const ready=()=>page.waitForFunction(()=>!document.querySelector('#play').disabled),rows=()=>page.evaluate(()=>[...document.querySelectorAll('#galleryList93 li')].map(li=>({open:li.dataset.open==='true',name:li.querySelector('input').value,facts:li.querySelector('p').textContent,cover:li.querySelector('.cover93').style.backgroundImage.startsWith('url("data:image/jpeg')})));
   const settle=async(want,what)=>{let got;for(let i=0;i<60;i++){got=await rows();if(want(got))return got;await page.waitForTimeout(150);}assert.fail(what+': '+JSON.stringify(got));};
   const show=()=>page.evaluate(()=>{for(let e=document.querySelector('#gallery93');e;e=e.parentElement)if(e.tagName==='DETAILS')e.open=true;}),rename=text=>page.evaluate(text=>{const e=document.querySelector('#galleryList93 li[data-open=true] input');e.value=text;e.dispatchEvent(new Event('change',{bubbles:true}));},text);
   await page.goto(origin+'/video-studio.html?studio=current');await page.waitForFunction(()=>document.querySelector('#autosaveState90').textContent==='on');assert.equal(await page.locator('#galleryList93 li').count(),0);assert.equal(await page.locator('#galleryEmpty93').getAttribute('hidden'),null,'says that nothing is saved yet');
   await page.setInputFiles('#files',join(temp,'red.mp4'));await ready();
   // The first automatic save moves nothing: a button that jumps away from the finger is a missed tap.
   for(const width of [390,1280]){
    await page.setViewportSize({width,height:844});await page.evaluate(()=>{for(const d of document.querySelectorAll('#export51Controls,#export51Controls .part115'))d.open=true;});await page.waitForTimeout(300);
    const moved=await page.evaluate(async()=>{const ids=['exportRun51','trim','undo'],at=()=>ids.map(i=>Math.round(document.getElementById(i).getBoundingClientRect().top+scrollY)).join(),first=at(),seen=[];
     const t=performance.now();while(performance.now()-t<(document.querySelectorAll('#galleryList93 li').length?700:12000)){if(at()!==first&&!seen.includes(at()))seen.push(at());await new Promise(requestAnimationFrame);}
     return {first,seen,saved:document.querySelectorAll('#galleryList93 li').length};});
    assert.deepEqual([moved.seen,moved.saved],[[],1],name+' '+width+' buttons moved from '+moved.first+' to '+moved.seen);
   }
   await page.setViewportSize({width:390,height:844});await page.evaluate(()=>{for(const d of document.querySelectorAll('#export51Controls,#export51Controls .part115'))d.open=false;});await show();
   await settle(r=>r.length===1&&r[0].open&&r[0].cover,'the first project with its picture');await rename('Holiday <b>');await settle(r=>r[0].name==='Holiday <b>','the name');
   // A change afterwards keeps the name and the picture.
   await page.locator('#end').fill('1.5');await page.locator('#trim').click();const [first]=await settle(r=>/0:01/.test(r[0].facts),'the new length');assert.equal(first.name,'Holiday <b>');assert.equal(first.cover,true);
   // A new project leaves the first one alone.
   await Promise.all([page.waitForNavigation(),page.locator('#galleryNew93').click()]);await settle(r=>r.length===1&&!r[0].open,'an empty editor');
   assert.equal(await page.locator('#continue90').isVisible(),false,'a new project is not interrupted');assert.equal(await page.locator('#duration').textContent(),'0:00 total');
   await page.setInputFiles('#files',join(temp,'blue.mp4'));await ready();await show();await settle(r=>r.length===2&&r[0].open&&r[0].cover&&!r[1].open,'two projects');
   // The older one opens, not the newest.
   await Promise.all([page.waitForNavigation(),page.locator('#galleryList93 li[data-open=false] button',{hasText:'Open'}).click()]);await ready();
   assert.match(await page.locator('#clips').textContent(),/red\.mp4/);await show();await settle(r=>r.length===2&&r.find(x=>x.open)?.name==='Holiday <b>','the older one is open');
   assert.deepEqual(asked,[],'nothing had to be confirmed, because everything was saved');
   // A save that failed is not a saved edit, also when an older copy of it is complete:
   // opening another project asks, "no" stays, and leaving the page asks too.
   const word=()=>page.locator('#autosaveState90').textContent(),until=async(re,what)=>{for(let i=0;i<120;i++){if(re.test(await word()))return;await page.waitForTimeout(100);}assert.fail(what+': '+await word());};
   await until(/^saved/,'saved before the test');await page.evaluate(()=>{window.refuse93=true;window.stay93=true;});
   await page.locator('#end').fill('1');await page.locator('#trim').click();await until(/^not saved/,'the failed save is shown');
   answer=false;await page.locator('#galleryList93 li[data-open=false] button',{hasText:'Open'}).click();await page.waitForTimeout(1500);
   assert.deepEqual([asked.length,/not fully saved/.test(asked[0]),await page.evaluate(()=>window.stay93)],[1,true,true],'an unsaved edit was left without asking');
   const left=()=>page.evaluate(()=>!dispatchEvent(new Event('beforeunload',{cancelable:true})));assert.equal(await left(),true,'leaving the page did not ask');
   // It is tried again by itself, without another change.
   await page.evaluate(()=>{window.refuse93=false;});await until(/^saved/,'the save is tried again');assert.equal(await left(),false);await settle(r=>/0:01/.test(r.find(x=>x.open).facts),'the newest edit is stored');
   // Another tab stored a newer version over this one: what is open here is not on the device any more.
   const store=change=>page.evaluate(change=>new Promise((yes,no)=>{const r=indexedDB.open('sarah-video-autosave90');r.onerror=no;r.onsuccess=()=>{const db=r.result,tx=db.transaction('projects','readwrite'),all=tx.objectStore('projects');
    all.getAll().onsuccess=e=>{const row=e.target.result.sort((a,b)=>b.time-a.time)[0];row.revision+=change;all.put(row);};tx.oncomplete=()=>{db.close();yes();};};}),change);
   asked.length=0;await store(1);await page.locator('#galleryList93 li[data-open=false] button',{hasText:'Open'}).click();await page.waitForTimeout(1500);
   assert.deepEqual([asked.length,await page.evaluate(()=>window.stay93)],[1,true],'a version replaced by another tab was left without asking');await store(-1);
   answer=true;asked.length=0;
   // A copy of the open project and of the other one: own name, own files.
   const press=async(open,word)=>page.locator('#galleryList93 li[data-open='+open+'] button',{hasText:word}).first().click(),info=()=>page.locator('#galleryInfo93').textContent(),keys=()=>page.evaluate(()=>new Promise(yes=>{const r=indexedDB.open('sarah-video-autosave90');r.onsuccess=()=>{const db=r.result,q=db.transaction('media').objectStore('media').getAll();q.onsuccess=()=>{db.close();yes(q.result.map(m=>[m.project,m.file.size]));};};}));
   await press(true,'Copy');let copies=await settle(r=>r.length===3,'a copy of the open project');assert.deepEqual([copies[0].open,copies[1].name,copies[1].cover,copies[1].facts.replace('Open now · ','').split(' · ').slice(0,3).join()],[true,'Holiday <b> copy',true,copies[0].facts.replace('Open now · ','').split(' · ').slice(0,3).join()],'the copy lies behind the open project');
   assert.match(await info(),/Holiday <b> copy” added/);await press(true,'Copy');await settle(r=>r.length===4&&r.some(x=>x.name==='Holiday <b> copy 2'),'a second copy');
   const held=await keys();assert.equal(new Set(held.map(k=>k[0])).size,4,'every project has its own files');assert.ok(held.every(k=>k[1]>500),'copied files are empty');
   // Changing the open one leaves its copy as it was.
   await page.locator('#end').fill('.7');await page.locator('#trim').click();await until(/^saved/,'saved after the copy');copies=await settle(r=>/0:00/.test(r.find(x=>x.open).facts),'the shorter edit');assert.match(copies.find(x=>x.name==='Holiday <b> copy').facts,/0:01/,'the copy changed too');
   // Ten are kept. An eleventh is refused instead of pushing the oldest out.
   for(let n=5;n<=10;n++){await press(false,'Copy');await settle(r=>r.length===n,n+' projects');}
   const names=(await rows()).map(r=>r.name).sort();await press(false,'Copy');await page.waitForFunction(()=>/keeps 10 projects/.test(document.querySelector('#galleryInfo93').textContent));assert.deepEqual((await rows()).map(r=>r.name).sort(),names,'a project was lost');
   // A copy opens by itself, also when its original is gone.
   await Promise.all([page.waitForNavigation(),page.locator('#galleryList93 li',{has:page.getByLabel('Open Holiday <b> copy',{exact:true})}).locator('button',{hasText:'Open'}).click()]);await ready();await show();await settle(r=>r.find(x=>x.open)?.name==='Holiday <b> copy','the copy is open');
   const drop=async exact=>{const n=(await rows()).length;await page.getByLabel('Delete '+exact,{exact:true}).click();await settle(r=>r.length===n-1,'deleted '+exact);};await drop('Holiday <b>');await page.locator('#end').fill('.9');await page.locator('#trim').click();await until(/^saved/,'the copy is saved');await page.reload();await page.locator('#continueOpen90').click();await ready();assert.match(await page.locator('#clips').textContent(),/red\.mp4/);await show();
   while((await rows()).length>2){const n=(await rows()).length;await press(false,'Delete');await settle(r=>r.length===n-1,'one less');}
   asked.length=0;
   // Deleting the other one keeps the open project.
   await page.locator('#galleryList93 li[data-open=false] button',{hasText:'Delete'}).click();await settle(r=>r.length===1&&r[0].open,'only the open one');assert.equal(asked.length,1);
   await page.reload();await page.locator('#continue90').waitFor({state:'visible'});await page.locator('#continueOpen90').click();await ready();assert.match(await page.locator('#clips').textContent(),/red\.mp4/);
   // The new look: after "Not now" the empty first screen still leads to the saved project, and to nothing once it is open.
   const fresh=await context.newPage();fresh.on('pageerror',e=>errors.push(e.message));fresh.on('dialog',d=>void d.accept());await page.close();await fresh.goto(origin+'/video-studio.html?studio=new');await fresh.waitForSelector('#stage91');
   await fresh.locator('#continueLater90').click();const saved=fresh.locator('#savedProjects91');await saved.waitFor({state:'visible'});assert.equal(await saved.textContent(),'Open your saved project');
   assert.ok(await fresh.evaluate(()=>{const r=document.querySelector('#savedProjects91').getBoundingClientRect(),s=document.querySelector('#sheet91').getBoundingClientRect();return r.height>=44&&r.bottom<=s.bottom+1;}),'in view without scrolling');
   await fresh.locator('#menu91').click();assert.equal(await saved.isVisible(),false,'only in Media');await fresh.locator('#menu91').click();
   await saved.click();await Promise.all([fresh.waitForNavigation(),fresh.locator('#galleryList93 button',{hasText:'Open'}).click()]);await fresh.waitForFunction(()=>!document.querySelector('#play').disabled);
   assert.match(await fresh.locator('#clips').textContent(),/red\.mp4/);await openTool(fresh,'media');assert.equal(await saved.isVisible(),false,'gone while a project is open');
   assert.deepEqual(errors,[]);console.log('PASS',name,'project gallery');
  }catch(e){failed++;console.log('FAIL',engine===webkit?'WebKit':'Chromium',String(e.stack??e).slice(0,700));}finally{await context.close();}
 }));
}finally{if(server.listening)await new Promise(resolve=>server.close(resolve));await rm(temp,{recursive:true,force:true});}
process.exitCode=failed?1:0;
