// One editor, two looks: the new one opens over the project that is open, the
// choice is remembered, and going back opens the same edit again.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {selectedEngines} from './video-browser-engines.mjs';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const temp=await mkdtemp(join(tmpdir(),'sarah-looks-')),web=new URL('../../web/',import.meta.url);
const server=createServer(async(req,res)=>{
 const name=req.url.slice(1).split('?')[0];if(!/^video-[\w-]+\.(html|css|mjs)$/.test(name)){res.writeHead(404).end();return;}
 try{const body=await readFile(new URL(name,web));res.writeHead(200,{'Content-Type':name.endsWith('.html')?'text/html':name.endsWith('.css')?'text/css':'text/javascript'});res.end(body);}catch{res.writeHead(404).end();}
});
let failed=0;
try{
 for(let i=0;i<2;i++){const r=spawnSync('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i',`testsrc${i?'2':''}=s=640x360:r=30:d=2`,'-f','lavfi','-i','sine=440:r=48000:d=2','-c:v','libx264','-bf','0','-pix_fmt','yuv420p','-c:a','aac','-shortest',join(temp,i+'.mp4')],{timeout:30000});if(r.status!==0)throw Error(String(r.stderr));}
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const url='http://127.0.0.1:'+server.address().port+'/video-studio.html';
 for(const [name,engine] of selectedEngines([['Chromium',chromium],['WebKit',webkit]])){
  let browser;try{
   // A normal profile: private pages do not keep videos.
   browser=await engine.launchPersistentContext(await mkdtemp(join(temp,'profile-')),{headless:process.env.VIDEO_NATIVE_HEADED!=='1',viewport:{width:390,height:844}});
   const page=await browser.newPage(),errors=[],asked=[];page.setDefaultTimeout(20000);page.on('pageerror',e=>errors.push(e.message));
   page.on('dialog',d=>{asked.push(d.message());void d.dismiss();});
   const ready=n=>page.waitForFunction(n=>document.querySelectorAll('#clips li').length===n&&!document.querySelector('#editor').disabled,n),look=()=>page.evaluate(()=>document.documentElement.dataset.studio??'current');
   // The new editor opens by itself, and the other look is not shown first.
   await page.addInitScript(()=>{window.seen122=[];const f=()=>{const b=document.body;if(b&&getComputedStyle(b).visibility==='visible'&&document.querySelector('#look93'))window.seen122.push(document.documentElement.dataset.studio??'current');if(window.seen122.length<20)requestAnimationFrame(f);};requestAnimationFrame(f);});
   await page.goto(url);await page.waitForSelector('#stage91');assert.equal(await look(),'new','the new editor is the default');await page.waitForFunction(()=>window.seen122.length>=5);assert.ok(await page.evaluate(()=>window.seen122.every(x=>x==='new')),'no flash of the look of before');
   {const [chooser]=await Promise.all([page.waitForEvent('filechooser'),page.locator('#addFirst122').click()]);assert.equal(chooser.isMultiple(),true);}
   assert.equal(await page.locator('#empty').isVisible(),false);
   // The look of before, by its address.
   await page.goto(url+'?studio=current');await page.locator('#tryLook93').waitFor();assert.equal(await look(),'current');
   for(let i=0;i<2;i++){await page.locator('#files').setInputFiles(join(temp,i+'.mp4'));await ready(i+1);}
   await page.locator('#title').fill('Same edit');
   // Leaving in the moment before a change is stored asks first; afterwards it does not.
   const leave=()=>page.evaluate(()=>{const e=new Event('beforeunload',{cancelable:true});window.dispatchEvent(e);return e.defaultPrevented;});
   assert.equal(await page.evaluate(()=>{document.querySelector('#title').blur();const e=new Event('beforeunload',{cancelable:true});window.dispatchEvent(e);return [document.querySelector('#autosaveState90').textContent,e.defaultPrevented].join();}),'saving…,true','leaving asks while a change waits');
   await page.waitForFunction(()=>/^saved \d/.test(document.querySelector('#autosaveState90').textContent));assert.equal(await leave(),false,'nothing waits, so no question');await ready(2);
   // There, with the project open.
   await page.locator('#tryLook93').click();await page.waitForSelector('#stage91');assert.equal(await look(),'new');await ready(2);
   assert.equal(await page.locator('#title').inputValue(),'Same edit');assert.equal(await page.locator('#tryLook93').isVisible(),false);assert.equal(await page.locator('#addFirst122').isVisible(),false);await page.waitForFunction(()=>!location.search);
   // The main screen says whether the edit is on the device.
   const saved=()=>page.locator('#saved93').textContent();
   await page.waitForFunction(()=>/^Saved \d/.test(document.querySelector('#saved93').textContent));assert.equal(await page.locator('#saved93').isVisible(),true);
   assert.equal(await page.evaluate(async()=>{const e=document.querySelector('#title');e.value='Same edit!';for(const t of ['input','change'])e.dispatchEvent(new Event(t,{bubbles:true}));await Promise.resolve();return document.querySelector('#saved93').textContent;}),'Saving…');
   await page.evaluate(()=>{const e=document.querySelector('#title');e.value='Same edit';for(const t of ['input','change'])e.dispatchEvent(new Event(t,{bubbles:true}));});await page.waitForFunction(()=>/^Saved \d/.test(document.querySelector('#saved93').textContent));
   // A second tab is mentioned in both, until one of them closes.
   assert.equal(await page.locator('#twoTabs93').isVisible(),false);
   {const other=await browser.newPage();await other.goto(url);await other.locator('#twoTabs93').waitFor();await page.bringToFront();await page.locator('#twoTabs93').waitFor();
    await other.close({runBeforeUnload:true});await page.locator('#twoTabs93').waitFor({state:'hidden'});}
   // Remembered after a reload.
   await page.waitForFunction(()=>/saved \d/.test(document.querySelector('#autosaveState90').textContent));
   await page.reload();await page.waitForSelector('#stage91');assert.equal(await look(),'new','the choice is remembered');
   await page.waitForFunction(()=>!document.querySelector('#continue90').hidden);await page.locator('#continueOpen90').click();await ready(2);
   await page.evaluate(()=>document.querySelectorAll('#clips button')[1].click());await ready(2);assert.equal(await page.locator('#title').inputValue(),'Same edit','the newest change was really saved');
   // Not saved: asks, and staying keeps everything.
   await page.locator('#menu91').click();await page.locator('#chips91 button',{hasText:'Settings'}).click();
   await page.evaluate(()=>{const e=document.querySelector('#autosaveOn90');e.checked=false;e.dispatchEvent(new Event('change',{bubbles:true}));});
   await page.locator('#backLook93').click();await page.waitForTimeout(400);assert.equal(asked.length,1);assert.match(asked[0],/not fully saved/);assert.equal(await saved(),'Saving is off');assert.equal(await look(),'new');assert.equal(await page.locator('#clips li').count(),2);
   await page.evaluate(()=>{const e=document.querySelector('#autosaveOn90');e.checked=true;e.dispatchEvent(new Event('change',{bubbles:true}));});
   // Back, with the same edit open and no question.
   await page.locator('#backLook93').click();await page.waitForFunction(()=>!document.documentElement.dataset.studio&&document.querySelectorAll('#clips li').length===2&&!document.querySelector('#editor').disabled);
   assert.equal(asked.length,1);await page.locator('#clips button').first().click();assert.equal(await page.locator('#tryLook93').isVisible(),true);
   const titles=[];for(let i=0;i<2;i++){await page.locator('#clips button').nth(i).click();await ready(2);titles.push(await page.locator('#title').inputValue());}assert.ok(titles.includes('Same edit'),'the edit came back');
   await page.goto(url);assert.equal(await look(),'current','going back is remembered too');
   assert.deepEqual(errors,[]);console.log('PASS',name,'both looks open the same edit');
  }catch(e){failed++;console.log('FAIL',name,String(e.stack??e).slice(0,700));}finally{await browser?.close();}
 }
}finally{if(server.listening)await new Promise(resolve=>server.close(resolve));await rm(temp,{recursive:true,force:true});}
process.exitCode=failed?1:0;
