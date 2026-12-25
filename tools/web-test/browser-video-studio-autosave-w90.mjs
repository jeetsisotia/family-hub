// Automatic saving, in a real browser with synthetic media: a reload in the
// middle of an edit must bring back clips, cuts, titles, sound and pictures.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const temp=await mkdtemp(join(tmpdir(),'sarah-autosave-')),file=n=>join(temp,n);
const web=new URL('../../web/',import.meta.url);
const server=createServer(async(req,res)=>{
 const name=req.url.slice(1);if(!/^video-[\w-]+\.(html|css|mjs)$/.test(name)){res.writeHead(404).end();return;}
 try{const body=await readFile(new URL(name,web));res.writeHead(200,{'Content-Type':name.endsWith('.html')?'text/html':name.endsWith('.css')?'text/css':'text/javascript','Cache-Control':'no-store'});res.end(body);}catch{res.writeHead(404).end();}
});
const ff=(...args)=>{const r=spawnSync('ffmpeg',['-nostdin','-loglevel','error','-y',...args],{timeout:20000});if(r.error||r.status!==0)throw Error(r.error??r.stderr.toString());};
const saved=page=>page.evaluate(()=>new Promise((ok,no)=>{const r=indexedDB.open('sarah-video-autosave90');r.onerror=()=>no(r.error);r.onsuccess=()=>{const db=r.result,tx=db.transaction(['projects','media']),out={};tx.objectStore('projects').getAll().onsuccess=e=>{out.projects=e.target.result;};tx.objectStore('media').getAllKeys().onsuccess=e=>{out.media=e.target.result;};tx.oncomplete=()=>{db.close();ok(out);};};}));
try{
 ff('-f','lavfi','-i','testsrc=s=320x180:r=30:d=3','-f','lavfi','-i','sine=440:d=3','-c:v','libx264','-bf','0','-pix_fmt','yuv420p','-c:a','aac','-shortest','-movflags','+faststart',file('one.mp4'));
 ff('-f','lavfi','-i','smptebars=s=320x180:r=30:d=3','-c:v','libx264','-bf','0','-pix_fmt','yuv420p','-movflags','+faststart',file('two.mp4'));
 ff('-f','lavfi','-i','sine=300:d=2',file('music.wav'));ff('-f','lavfi','-i','color=red:s=64x64','-frames:v','1',file('logo.png'));
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const origin='http://127.0.0.1:'+server.address().port;
 const all=[['Chromium',chromium],['WebKit',webkit]],engines=process.argv.includes('--webkit-only')?all.slice(1):process.argv.includes('--chromium-only')?all.slice(0,1):all;
 await Promise.all(engines.map(async([name,engine])=>{
  // WebKit stores files only outside Private Browsing, so use a real profile.
  const options={headless:process.env.VIDEO_NATIVE_HEADED!=='1'},phone={viewport:{width:390,height:844},isMobile:true,hasTouch:true};
  const context=await engine.launchPersistentContext(file('profile-'+name),{...options,...phone});
  try{
   const errors=[];
   const open=async(setup)=>{const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>void d.accept());if(setup)await page.addInitScript(setup);await page.goto(origin+'/video-studio.html');return page;};
   const ready=page=>page.waitForFunction(()=>!document.querySelector('#play').disabled,null,{timeout:20000}).catch(async()=>{throw Error('Preview not ready: '+JSON.stringify(await page.evaluate(()=>[...['#status','#draftStatus','#continueInfo90','#autosaveState90','#duration'].map(q=>document.querySelector(q).textContent),document.hidden,document.querySelector('#player').error?.message??null])));});
   const state=(page,pattern)=>page.waitForFunction(p=>new RegExp(p).test(document.querySelector('#autosaveState90').textContent),pattern,{timeout:15000}).catch(async()=>{throw Error('state is "'+await page.textContent('#autosaveState90')+'", wanted '+pattern);});
   const settled=async(page,want)=>{for(let i=0;i<60;i++){const s=await saved(page);if(s.projects.length&&want(s))return s;await page.waitForTimeout(150);}assert.fail('Edit was not saved: '+JSON.stringify((await saved(page)).projects.map(p=>[p.revision,p.clips,p.kept.length,p.missing.length])));};
   const parts=text=>{const d=JSON.parse(text);delete d.createdAt;return d;};

   // 1. A full edit survives a reload.
   let page=await open();await state(page,'^on$');assert.equal(await page.locator('#continue90').isVisible(),false,'nothing to offer on a first visit');
   await page.setInputFiles('#files',[file('one.mp4'),file('two.mp4')]);await ready(page);
   await page.fill('#end','2');await page.locator('#end').blur();await page.evaluate(()=>document.querySelector('#trim').click());
   await page.setInputFiles('#audioFiles',file('music.wav'));await page.waitForFunction(()=>/music/.test(document.querySelector('#audioHeading, #audioPanel')?.closest('section,div')?.textContent??''));
   await page.setInputFiles('#visualLayerFile',file('logo.png'));await page.waitForFunction(()=>/Image layer added/.test(document.querySelector('#status').textContent));
   await page.evaluate(()=>{const set=(id,v)=>{const e=document.getElementById(id);e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));};document.querySelector('#textCueNew').click();set('textCueText','Hello again');document.querySelector('#textCueApply').click();});
   const before=await settled(page,s=>s.projects[0].kept.length===4&&s.projects[0].text.includes('Hello again'));
   assert.equal(before.media.length,4);assert.deepEqual(before.projects[0].missing,[]);const length=await page.textContent('#duration');
   await page.reload();await page.locator('#continue90').waitFor({state:'visible'});
   assert.match(await page.textContent('#continueInfo90'),/2 clips, saved/);assert.equal(await page.textContent('#duration'),'0:00 total');
   await page.click('#continueOpen90');await ready(page);await page.locator('#continue90').waitFor({state:'hidden'});
   assert.equal(await page.textContent('#duration'),length);
   // Change it again: the same record is updated, and nothing is lost.
   await page.evaluate(()=>{const e=document.querySelector('#exposure');if(e.closest('fieldset:disabled'))throw Error('exposure is off');e.value='20';e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));});
   const after=await settled(page,s=>s.projects[0].revision>before.projects[0].revision);
   assert.equal(after.projects.length,1);assert.equal(after.media.length,4);
   const a=parts(before.projects[0].text),b=parts(after.projects[0].text);
   assert.deepEqual(b.sources,a.sources);assert.deepEqual(b.audioTracks,a.audioTracks);assert.equal(b.clips.length,a.clips.length);
   assert.deepEqual(b.clips.map(c=>[c.start,c.end,c.textCues,c.visualLayers]),a.clips.map(c=>[c.start,c.end,c.textCues,c.visualLayers]));

   // 2. The same edit open in two tabs: neither overwrites the other.
   const second=await open();await second.locator('#continue90').waitFor({state:'visible'});await second.click('#continueOpen90');await ready(second);
   const change=(p,v)=>p.evaluate(v=>{const e=document.querySelector('#highlights');if(e.closest('fieldset:disabled'))throw Error('highlights is off');e.value=v;for(const t of['input','change'])e.dispatchEvent(new Event(t,{bubbles:true}));},v);
   await change(second,'11');await settled(second,s=>s.projects.some(p=>/"highlights":11/.test(p.text)));
   await page.bringToFront();await change(page,'22');
   const both=await settled(page,s=>s.projects.some(p=>/"highlights":22/.test(p.text)));
   assert.equal(both.projects.length,2);assert.ok(both.projects.some(p=>/"highlights":11/.test(p.text)));assert.equal(both.media.length,8);

   // 3. Discarding an edit deletes its saved copy, and only that one.
   await page.evaluate(()=>document.querySelector('#clear').click());
   await settled(page,s=>s.projects.length===1&&s.media.length===4&&/"highlights":11/.test(s.projects[0].text));
   // 4. Delete all removes everything stored.
   await second.bringToFront();await second.evaluate(()=>document.querySelector('#autosaveClear90').click());await state(second,'deleted');
   let left=await saved(second);assert.deepEqual([left.projects.length,left.media.length],[0,0]);await second.close();await page.close();

   // 5. Switched off: nothing is stored, and the choice is remembered.
   page=await open();await page.waitForFunction(()=>!document.querySelector('#autosaveOn90').disabled);await page.evaluate(()=>document.querySelector('#autosaveOn90').click());await page.reload();
   await page.waitForFunction(()=>!document.querySelector('#autosaveOn90').disabled);assert.equal(await page.locator('#autosaveOn90').isChecked(),false);await page.setInputFiles('#files',file('one.mp4'));await ready(page);await page.waitForTimeout(1200);
   left=await saved(page);assert.deepEqual([left.projects.length,left.media.length],[0,0]);await page.evaluate(()=>document.querySelector('#autosaveOn90').click());
   await settled(page,s=>s.projects[0].kept.length===1);await page.evaluate(()=>document.querySelector('#autosaveClear90').click());await state(page,'deleted');await page.close();

   // 6. No space: the edit is kept, the person is told which file is not.
   page=await open(()=>{const estimate=async()=>({quota:100,usage:99});if(navigator.storage)Object.defineProperty(navigator.storage,'estimate',{value:estimate});else Object.defineProperty(navigator,'storage',{value:{estimate}});});
   await page.setInputFiles('#files',file('one.mp4'));await ready(page);await state(page,'not enough space for one\\.mp4');
   left=await saved(page);assert.equal(left.media.length,0);assert.equal(left.projects[0].missing.length,1);
   await page.reload();await page.locator('#continue90').waitFor({state:'visible'});assert.match(await page.textContent('#continueInfo90'),/chosen again/);
   await page.click('#continueOpen90');await page.locator('#draftRelink').waitFor({state:'visible'});await page.setInputFiles('#draftRelink',file('one.mp4'));
   await page.waitForFunction(()=>!document.querySelector('#draftConfirm').disabled);await page.evaluate(()=>{document.querySelector('#draftConfirm').click();document.querySelector('#draftRestore').click();});await ready(page);
   await page.close();
   // 7. Private Browsing in WebKit: the edit is kept and the reason is honest.
   if(name==='WebKit'){
    const browser=await engine.launch(options);
    try{const p=await(await browser.newContext(phone)).newPage();p.on('pageerror',e=>errors.push(e.message));await p.goto(origin+'/video-studio.html');await p.setInputFiles('#files',file('one.mp4'));await ready(p);await state(p,'would not keep one\\.mp4 .normal in Private Browsing');}finally{await browser.close();}
   }
   assert.deepEqual(errors,[]);console.log('PASS',name,'autosave: reload, two tabs, discard, delete all, off, no space'+(name==='WebKit'?', private window':''));
  }finally{await context.close();}
 }));
}finally{if(server.listening)await new Promise(resolve=>server.close(resolve));await rm(temp,{recursive:true,force:true});}
