// Automatic saving, in a real browser with synthetic media: a reload in the
// middle of an edit must bring back clips, cuts, titles, sound and pictures.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {open as openFile,appendFile,copyFile,mkdtemp,readFile,rm} from 'node:fs/promises';
import {createHash,randomBytes} from 'node:crypto';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
const LARGE=300; // MB
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const temp=await mkdtemp(join(tmpdir(),'sarah-autosave-')),file=n=>join(temp,n);
const web=new URL('../../web/',import.meta.url);
const server=createServer(async(req,res)=>{
 const name=req.url.slice(1).split('?')[0];if(!/^video-[\w-]+\.(html|css|mjs)$/.test(name)){res.writeHead(404).end();return;}
 try{const body=await readFile(new URL(name,web));res.writeHead(200,{'Content-Type':name.endsWith('.html')?'text/html':name.endsWith('.css')?'text/css':'text/javascript','Cache-Control':'no-store'});res.end(body);}catch{res.writeHead(404).end();}
});
const ff=(...args)=>{const r=spawnSync('ffmpeg',['-nostdin','-loglevel','error','-y',...args],{timeout:20000});if(r.error||r.status!==0)throw Error(r.error??r.stderr.toString());};
const saved=page=>page.evaluate(()=>new Promise((ok,no)=>{const r=indexedDB.open('sarah-video-autosave90');r.onerror=()=>no(r.error);r.onsuccess=()=>{const db=r.result,tx=db.transaction(['projects','media']),out={};tx.objectStore('projects').getAll().onsuccess=e=>{out.projects=e.target.result;};tx.objectStore('media').getAllKeys().onsuccess=e=>{out.media=e.target.result;};tx.oncomplete=()=>{db.close();ok(out);};};}));
try{
 ff('-f','lavfi','-i','testsrc=s=320x180:r=30:d=3','-f','lavfi','-i','sine=440:d=3','-c:v','libx264','-bf','0','-pix_fmt','yuv420p','-c:a','aac','-shortest','-movflags','+faststart',file('one.mp4'));
 ff('-f','lavfi','-i','smptebars=s=320x180:r=30:d=3','-c:v','libx264','-bf','0','-pix_fmt','yuv420p','-movflags','+faststart',file('two.mp4'));
 ff('-f','lavfi','-i','sine=300:d=2',file('music.wav'));ff('-f','lavfi','-i','color=red:s=64x64','-frames:v','1',file('logo.png'));
 // A playable MP4 padded with a valid 'free' box to phone-video size.
 const pad=Buffer.alloc(16);pad.writeUInt32BE(1,0);pad.write('free',4);pad.writeBigUInt64BE(BigInt(LARGE)*1048576n,8);
 await copyFile(file('two.mp4'),file('large.mp4'));await appendFile(file('large.mp4'),pad);{const body=randomBytes(1048576);for(let i=0;i<LARGE;i++)await appendFile(file('large.mp4'),i?body:body.subarray(16));}
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const origin='http://127.0.0.1:'+server.address().port;
 const all=[['Chromium',chromium],['WebKit',webkit]],engines=process.argv.includes('--webkit-only')?all.slice(1):process.argv.includes('--chromium-only')?all.slice(0,1):all;
 // Two browsers never write the large file to the same disk at the same moment.
 let turn=Promise.resolve();const alone=async work=>{const before=turn;let done;turn=new Promise(ok=>{done=ok;});await before;try{return await work();}finally{done();}};
 await Promise.all(engines.map(async([name,engine])=>{
  // WebKit stores files only outside Private Browsing, so use a real profile.
  const options={headless:process.env.VIDEO_NATIVE_HEADED!=='1'},phone={viewport:{width:390,height:844},isMobile:true,hasTouch:true};
  const context=await engine.launchPersistentContext(file('profile-'+name),{...options,...phone});
  try{
   const errors=[];
   // Only read when a wait fails: when each write to storage ended and whether pictures were still drawn.
   const watch=()=>{const w=window.__saves={at:Date.now(),log:[],frames:0,gap:0},T=IDBDatabase.prototype.transaction;let last=w.at;const tick=()=>{const n=Date.now();w.gap=Math.max(w.gap,n-last);last=n;w.frames++;requestAnimationFrame(tick);};requestAnimationFrame(tick);
    IDBDatabase.prototype.transaction=function(...a){const t=T.apply(this,a),from=Date.now()-w.at;if(a[1]==='readwrite')t.addEventListener('complete',()=>w.log.push([from,Date.now()-w.at]));return t;};};
   const diskSpeed=async()=>{const t=Date.now(),f=await openFile(file('speed-'+name),'w');try{await f.write(randomBytes(104857600));await f.sync();}finally{await f.close();}return Math.round(1e5/(Date.now()-t));};
   const open=async(setup)=>{const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>void d.accept());await page.addInitScript(watch);if(setup)await page.addInitScript(setup);await page.goto(origin+'/video-studio.html?studio=current');return page;};
   const ready=page=>page.waitForFunction(()=>!document.querySelector('#play').disabled,null,{timeout:20000}).catch(async()=>{throw Error('Preview not ready: '+JSON.stringify(await page.evaluate(()=>[...['#status','#draftStatus','#continueInfo90','#autosaveState90','#duration'].map(q=>document.querySelector(q).textContent),document.hidden,document.querySelector('#player').error?.message??null])));});
   const state=(page,pattern)=>page.waitForFunction(p=>new RegExp(p).test(document.querySelector('#autosaveState90').textContent),pattern,{timeout:15000}).catch(async()=>{throw Error('state is "'+await page.textContent('#autosaveState90')+'", wanted '+pattern+'; storage writes (from, to ms), frames, longest gap: '+JSON.stringify(await page.evaluate(()=>({...window.__saves,now:Date.now()-window.__saves.at})).catch(()=>null))+'; disk now '+await diskSpeed().catch(e=>e.message)+' MB/s');});
   const settled=async(page,want)=>{for(let i=0;i<60;i++){const s=await saved(page);if(s.projects.length&&want(s))return s;await page.waitForTimeout(150);}assert.fail('Edit was not saved: '+JSON.stringify((await saved(page)).projects.map(p=>[p.revision,p.clips,p.kept.length,p.missing.length])));};
   const parts=text=>{const d=JSON.parse(text);delete d.createdAt;return d;};

   // W110: in-place upgrade must preserve existing v1 projects and media.
   const legacy=await context.newPage();await legacy.goto(origin+'/video-autosave.mjs');
   const migrated=await legacy.evaluate(async()=>{
     await new Promise((resolve,reject)=>{
       const r=indexedDB.open('sarah-video-autosave90',1);r.onerror=()=>reject(r.error);
       r.onupgradeneeded=()=>{const db=r.result;db.createObjectStore('projects',{keyPath:'id'});db.createObjectStore('media',{keyPath:['project','source']}).createIndex('project','project');};
       r.onsuccess=()=>{const db=r.result,tx=db.transaction(['projects','media'],'readwrite');
         tx.objectStore('projects').put({schema:'sarah-video-autosave90',id:'legacy',revision:1,time:1,text:'t',checksum:'a'.repeat(64),clips:1,kept:['s'],missing:[],mediaBytes:3});
         tx.objectStore('media').put({project:'legacy',source:'s',name:'legacy.mp4',type:'video/mp4',modified:1,size:3,stored:1,file:new Blob(['abc'])});
         tx.oncomplete=()=>{db.close();resolve();};tx.onabort=()=>reject(tx.error);
       };
     });
     const m=await import('/video-autosave.mjs'),s=await m.openAutosave90();const rows=await s.list(),files=await s.media('legacy',{revision:1});
     const result=[rows[0].revision,await files.get('s').text()];await s.clear();s.close();return result;
   });
   assert.deepEqual(migrated,[1,'abc']);await legacy.close();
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
   // W108: move the live grade twice without producing a saved revision.
   // Releasing the slider commits the one final value and saves only once.
   const revision=(await saved(page)).projects[0].revision;
   const live=await page.evaluate(()=>{const e=document.querySelector('#exposure'),output=document.querySelector('#exposureValue');if(e.closest('fieldset:disabled'))throw Error('exposure is off');
     const values=[];for(const v of ['10','20']){e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));values.push(output.textContent);}return values;});
   assert.deepEqual(live,['10','20']);await page.waitForTimeout(800);assert.equal((await saved(page)).projects[0].revision,revision,'drag must not autosave before release');
   await page.evaluate(()=>document.querySelector('#exposure').dispatchEvent(new Event('change',{bubbles:true})));
   const after=await settled(page,s=>s.projects[0].revision>revision);assert.equal(after.projects[0].revision,revision+1);
   assert.equal(after.projects.length,1);assert.equal(after.media.length,4);
   const a=parts(before.projects[0].text),b=parts(after.projects[0].text);
   assert.deepEqual(b.sources,a.sources);assert.deepEqual(b.audioTracks,a.audioTracks);assert.equal(b.clips.length,a.clips.length);
   assert.deepEqual(b.clips.map(c=>[c.start,c.end,c.textCues,c.visualLayers]),a.clips.map(c=>[c.start,c.end,c.textCues,c.visualLayers]));

   // 2. The same edit open in two tabs: neither overwrites the other.
   const second=await open();await second.locator('#continue90').waitFor({state:'visible'});await second.click('#continueOpen90');await ready(second);
   await second.locator('#twoTabs93').waitFor();await page.locator('#twoTabs93').waitFor();await second.click('#twoTabsClose93');assert.equal(await second.locator('#twoTabs93').isVisible(),false);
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
   page=await open(()=>{const estimate=async()=>({quota:100,usage:99});if(typeof StorageManager==='function')Object.defineProperty(StorageManager.prototype,'estimate',{value:estimate});else Object.defineProperty(navigator,'storage',{value:{estimate}});});
   await page.setInputFiles('#files',file('one.mp4'));await ready(page);await state(page,'1 file not kept');assert.match(await page.textContent('#autosaveWhy90'),/not enough space for one\.mp4/);
   left=await saved(page);assert.equal(left.media.length,0);assert.equal(left.projects[0].missing.length,1);
   // A failed save, then Undo back to the stored edit: it still says that the file is not kept.
   await page.evaluate(()=>{const put=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(...x){const r=put.apply(this,x);if(this.name==='projects')queueMicrotask(()=>this.transaction.abort());return r;};});
   await change(page,'33');await state(page,'^not saved');await page.evaluate(()=>document.querySelector('#undo').click());await state(page,'1 file not kept');assert.match(await page.textContent('#autosaveWhy90'),/not enough space for one\.mp4/);
   await page.reload();await page.locator('#continue90').waitFor({state:'visible'});assert.match(await page.textContent('#continueInfo90'),/chosen again/);
   await page.click('#continueOpen90');await page.locator('#draftRelink').waitFor({state:'visible'});await page.setInputFiles('#draftRelink',file('one.mp4'));
   await page.waitForFunction(()=>!document.querySelector('#draftConfirm').disabled);await page.evaluate(()=>{document.querySelector('#draftConfirm').click();document.querySelector('#draftRestore').click();});await ready(page);
   await page.close();
   // 7. Private Browsing in WebKit: the edit is kept and the reason is honest.
   if(name==='WebKit'){
    const browser=await engine.launch(options);
    try{const p=await(await browser.newContext(phone)).newPage();p.on('pageerror',e=>errors.push(e.message));await p.goto(origin+'/video-studio.html?studio=current');await p.setInputFiles('#files',file('one.mp4'));await ready(p);await state(p,'1 file not kept');assert.match(await p.textContent('#autosaveWhy90'),/would not keep one\.mp4 \(normal in Private Browsing/);
     // Saving must not move the timeline under a finger.
     const moved=await p.evaluate(async()=>{const s=document.querySelector('#autosaveState90'),at=()=>document.querySelector('#autosave90').getBoundingClientRect().height,seen=new Set(),texts=new Set(),look=()=>{seen.add(at());texts.add(s.textContent);};look();const m=new MutationObserver(look);m.observe(s,{childList:true,characterData:true,subtree:true});const e=document.querySelector('#exposure');e.value='30';for(const t of['input','change'])e.dispatchEvent(new Event(t,{bubbles:true}));await new Promise(r=>setTimeout(r,2500));m.disconnect();return [seen.size,texts.has('saving…')];});assert.deepEqual(moved,[1,true]);}finally{await browser.close();}
   }
   // 8. A large file is kept, comes back, and deleting it frees the disk.
   const disk=()=>Number(spawnSync('du',['-sm',file('profile-'+name)],{encoding:'utf8'}).stdout.split(/\s/)[0]),freed=async(p,below)=>{let mb;for(let i=0;i<40;i++){mb=disk();if(mb<below)return;await p.waitForTimeout(250);}assert.fail('Deleted media still uses '+mb+' MB of disk');};
   const start=disk();page=await open();
   // Timeline pictures read the file again, so they wait until it is saved.
   await page.evaluate(()=>{window.__early=0;new MutationObserver(()=>{if(document.querySelector('[data-strip98]')&&!/^saved/.test(document.querySelector('#autosaveState90').textContent))window.__early++;}).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['data-strip98']});});
   await alone(async()=>{await page.setInputFiles('#files',file('large.mp4'));await ready(page);await state(page,'^saved');});await page.waitForTimeout(1500);assert.equal(await page.evaluate(()=>window.__early),0,'timeline pictures were made before the edit was saved');assert.ok(disk()>=start+LARGE-5,'the large file is on disk');
   await page.reload();await page.locator('#continue90').waitFor({state:'visible'});
   // The saved copy is the same file, byte for byte.
   const kept=await page.evaluate(async()=>{const s=await(await import('/video-autosave.mjs')).openAutosave90(),[row]=await s.list(),[f]=(await s.media(row.id)).values(),out=[f.size];s.close();
    for(let i=0;i<f.size;i+=33554432)out.push([...new Uint8Array(await crypto.subtle.digest('SHA-256',await f.slice(i,i+33554432).arrayBuffer()))].map(x=>x.toString(16).padStart(2,'0')).join(''));return out;});
   const original=await readFile(file('large.mp4')),wanted=[original.length];for(let i=0;i<original.length;i+=33554432)wanted.push(createHash('sha256').update(original.subarray(i,i+33554432)).digest('hex'));assert.deepEqual(kept,wanted);
   // WebKit's Linux player often cannot open a file this large even straight
   // from disk, so the player part runs in Chromium and in macOS WebKit.
   if(name==='Chromium'||process.platform==='darwin'){await page.click('#continueOpen90');await ready(page);}else console.log('INFO WebKit on Linux: large file compared, not played');
   await page.close();
   page=await open();await page.locator('#continue90').waitFor({state:'visible'});await page.evaluate(()=>document.querySelector('#autosaveClear90').click());await state(page,'deleted');await page.close();
   page=await open();await freed(page,start+20);
   // 9. A first save cut off between two files leaves nothing behind for good,
   // while files another tab has just stored are left alone.
   // The ten newest edits stay, with their media. An older release must never keep
   // fewer than a newer one: its next save would delete the rest, as after a rollback.
   const ten=await page.evaluate(async()=>{const m=await import('/video-autosave.mjs'),s=await m.openAutosave90();
     for(let i=0;i<12;i++)await s.save('p'+i,0,{text:'x',checksum:'0'.repeat(64),clips:1,sources:[{id:'v',size:3}]},new Map([['v',new File(['abc'],'v.mp4',{type:'video/mp4'})]]),{time:1000+i});
     const left=(await s.list()).map(r=>r.id),media=await Promise.all(['p0','p1','p2','p11'].map(async id=>(await s.media(id)).size));await s.clear();s.close();return {left,media};});
   assert.deepEqual(ten,{left:[...Array(10).keys()].map(i=>'p'+(11-i)),media:[0,0,1,1]});
   const left9=await page.evaluate(async()=>{const m=await import('/video-autosave.mjs');let n=0;
    const s=await m.openAutosave90(indexedDB,{estimate:()=>++n===2?new Promise(()=>{}):null}),f=i=>new File([new Uint8Array(1000)],i+'.mp4');
    void s.save('cut',0,{text:'t',checksum:'a'.repeat(64),clips:1,sources:[{id:'a',size:1000},{id:'b',size:1000}]},new Map([['a',f('a')],['b',f('b')]]));
    while(n<2)await new Promise(r=>setTimeout(r,20));const other=await m.openAutosave90();return [await other.sweep(),await other.sweep(Date.now()+m.AUTOSAVE90_LIMITS.strayMs+1)];});
   assert.deepEqual(left9,[0,1]);assert.equal((await saved(page)).media.length,0);
   // W104: a later interrupted save must not strand media on an existing edit.
   // Keep the committed picture and recent writes; remove only stale additions.
   const later=await page.evaluate(async()=>{const m=await import('/video-autosave.mjs'),s=await m.openAutosave90(),f=id=>new File([new Uint8Array(1000)],id+'.mp4');
     const ids=(...names)=>names.map(id=>({id,size:1000})),files=(...names)=>new Map(names.map(id=>[id,f(id)])),draft=(...names)=>({text:'t',checksum:'a'.repeat(64),clips:1,sources:ids(...names)});
     await s.save('existing',0,draft('kept'),files('kept'));
     let active=true,estimates=0;
     const later=await m.openAutosave90(indexedDB,{estimate:()=>{if(++estimates===2)active=false;return null;}});
     // Abort at the second new file; the previous committed revision survives.
     let cancelled=false;
     try{await later.save('existing',1,draft('kept','new','second'),files('kept','new','second'),{active:()=>active});}catch(e){cancelled=e.name==='AbortError';}
     const before=[...(await s.media('existing')).keys()].sort(),recent=await s.sweep(),stale=await s.sweep(Date.now()+m.AUTOSAVE90_LIMITS.strayMs+1),after=[...(await s.media('existing')).keys()],revision=(await s.list())[0].revision;
     await s.clear();later.close();s.close();return {cancelled,before,recent,stale,after,revision};
   });
   assert.deepEqual(later,{cancelled:true,before:['kept','new','second'],recent:0,stale:2,after:['kept'],revision:1});
   // W105: delay one writer at its estimate, let another store and commit
   // the same source ID, then ensure the stale writer leaves winning bytes.
   // Also verify that two in-flight writes cannot overwrite a shared key.
   const guarded=await page.evaluate(async()=>{const m=await import('/video-autosave.mjs'),s=await m.openAutosave90(indexedDB,{estimate:()=>null});
     const draft=(...names)=>({text:'t',checksum:'a'.repeat(64),clips:1,sources:names.map(id=>({id,size:3}))}),files=(...pairs)=>new Map(pairs.map(([id,data])=>[id,new File([data],id+'.mp4')]));
     const stall=()=>{let ready,resume;const entered=new Promise(r=>ready=r),wait=new Promise(r=>resume=r);return {entered,resume,estimate:()=>{ready();return wait;}};};
     const outcome=p=>p.then(r=>r.row.revision,e=>e.name);
     await s.save('edit',0,draft('old'),files(['old','old']));
     const a=stall(),stale=await m.openAutosave90(indexedDB,{estimate:a.estimate});
     const staleResult=outcome(stale.save('edit',1,draft('old','new'),files(['old','old'],['new','BAD'])));await a.entered;
     await s.save('edit',1,draft('old','new'),files(['old','old'],['new','WIN']));
     a.resume(null);const rejected=await staleResult,oldData=await (await s.media('edit')).get('old').text(),newData=await (await s.media('edit')).get('new').text();
     const b=stall(),c=stall();let n=0;
     const first=await m.openAutosave90(indexedDB,{estimate:()=>++n===2?b.estimate():null}),second=await m.openAutosave90(indexedDB,{estimate:c.estimate});
     const secondResult=outcome(second.save('same',0,draft('shared'),files(['shared','BAD'])));await c.entered;
     const firstResult=outcome(first.save('same',0,draft('shared','other'),files(['shared','WIN'],['other','two'])));await b.entered;
     c.resume(null);const collision=await secondResult;b.resume(null);const committed=await firstResult;
     const shared=await (await s.media('same')).get('shared').text(),other=await (await s.media('same')).get('other').text();
     await s.clear();for(const store of [s,stale,first,second])store.close();return {rejected,oldData,newData,collision,committed,shared,other};
   });
   assert.deepEqual(guarded,{rejected:'AutosaveConflict90',oldData:'old',newData:'WIN',collision:'AutosaveConflict90',committed:1,shared:'WIN',other:'two'});
   // W106: an existing staged key is not the committed file, even when
   // a previous revision recorded that source as missing.
   const staged=await page.evaluate(async()=>{const m=await import('/video-autosave.mjs'),s=await m.openAutosave90(indexedDB,{estimate:()=>null}),stores=[s];
     const draft=(...ids)=>({text:'t',checksum:'a'.repeat(64),clips:1,sources:ids.map(id=>({id,size:3}))}),files=(...pairs)=>new Map(pairs.map(([id,data])=>[id,new File([data],id+'.mp4')]));
     const outcome=p=>p.then(r=>r.row.revision,e=>e.name),future=()=>Date.now()+m.AUTOSAVE90_LIMITS.strayMs+1;
     const abandon=async(id,revision,p,f)=>{let active=true;const t=await m.openAutosave90(indexedDB,{estimate:()=>{active=false;return null;}});stores.push(t);return outcome(t.save(id,revision,p,f,{active:()=>active}));};
     await s.save('edit',0,draft('old','new'),files(['old','old']));
     const aborted=await abandon('edit',1,draft('old','new'),files(['old','old'],['new','BAD']));
     const restored=[...(await s.media('edit',{revision:1})).keys()];
     const conflict=await outcome(s.save('edit',1,draft('old','new'),files(['old','old'],['new','WIN'])));
     const swept=await s.sweep(future());await s.save('edit',1,draft('old','new'),files(['old','old'],['new','WIN']));
     const fresh=await (await s.media('edit',{revision:2})).get('new').text();
     const stale=await s.media('edit',{revision:1}).then(()=>null,e=>e.name);
     let ready,resume;const entered=new Promise(r=>ready=r),gate=new Promise(r=>resume=r);let n=0;
     const slow=await m.openAutosave90(indexedDB,{estimate:()=>++n===2?(ready(),gate):null});stores.push(slow);
     const pending=outcome(slow.save('same',0,draft('shared','other'),files(['shared','WIN'],['other','two'])));await entered;
     const sweptAgain=await s.sweep(future()),replacement=await abandon('same',0,draft('shared'),files(['shared','BAD']));
     resume(null);const rejected=await pending,committed=(await s.list()).some(r=>r.id==='same');
     await s.clear();for(const store of stores)store.close();return {aborted,restored,conflict,swept,fresh,stale,sweptAgain,replacement,rejected,committed};
   });
   assert.deepEqual(staged,{aborted:'AbortError',restored:['old'],conflict:'AutosaveConflict90',swept:1,fresh:'WIN',stale:'AutosaveConflict90',sweptAgain:1,replacement:'AbortError',rejected:'AutosaveConflict90',committed:false});
   // W110: a second tab deletes while the first is paused before writing.
   // Its delayed first save and previously captured debounce stamp must fail.
   const other=await context.newPage();await other.goto(origin+'/video-autosave.mjs');
   const prepare=async p=>p.evaluate(async()=>{const m=await import('/video-autosave.mjs');
     window.__w110={m,draft:{text:'t',checksum:'a'.repeat(64),clips:1,sources:[{id:'s',size:3}]},files:new Map([['s',new File(['abc'],'s.mp4')]])};
     const t=window.__w110;t.store=await m.openAutosave90(indexedDB,{limits:{...m.AUTOSAVE90_LIMITS,mediaBytes:5},estimate:()=>null});
   });
   await prepare(page);await prepare(other);
   const begin=async p=>p.evaluate(async()=>{const t=window.__w110;let ready,resume;
     const entered=new Promise(r=>ready=r),hold=new Promise(r=>resume=r);
     t.slow=await t.m.openAutosave90(indexedDB,{limits:{...t.m.AUTOSAVE90_LIMITS,mediaBytes:5},estimate:()=>{ready();return hold;}});
     t.stamp=await t.slow.generation();t.resume=resume;t.pending=t.slow.save('first',0,t.draft,t.files,{epoch:t.stamp}).then(r=>({missing:r.row.missing}),e=>({error:e.name}));await entered;
   });
   await begin(page);await other.evaluate(()=>window.__w110.store.clear());
   const deleted=await page.evaluate(async()=>{const t=window.__w110;t.resume(null);const result=await t.pending;
     const debounce=await t.store.save('debounced',0,t.draft,t.files,{epoch:t.stamp}).then(()=>null,e=>e.name);
     return {result,debounce,projects:(await t.store.list()).length,media:(await t.store.media('first')).size};
   });
   assert.deepEqual(deleted,{result:{error:'AutosaveDeleted90'},debounce:'AutosaveDeleted90',projects:0,media:0});
   await page.evaluate(()=>window.__w110.slow.close());await begin(page);
   await other.evaluate(()=>{const t=window.__w110;return t.store.save('winner',0,t.draft,t.files);});
   const limited=await page.evaluate(async()=>{const t=window.__w110;t.resume(null);const result=await t.pending;
     const copy=await t.store.copy('winner','copy').then(()=>null,e=>e.message);
     const rows=await t.store.list();return {result,copy,bytes:rows.reduce((n,r)=>n+r.mediaBytes,0)};
   });
   assert.deepEqual(limited.result,{missing:['s']});assert.match(limited.copy,/not enough space/);assert.equal(limited.bytes,3);
   await other.evaluate(async()=>{const t=window.__w110;await t.store.clear();t.store.close();});await page.evaluate(()=>{const t=window.__w110;t.store.close();t.slow.close();});await other.close();await page.close();

   assert.deepEqual(errors,[]);console.log('PASS',name,'autosave: reload, two tabs, discard, delete all, off, no space, large file, cut-off save'+(name==='WebKit'?', private window':''));
  }finally{await context.close();}
 }));
}finally{if(server.listening)await new Promise(resolve=>server.close(resolve));await rm(temp,{recursive:true,force:true});}
