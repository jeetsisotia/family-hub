// W146: Android may take back a picked video as soon as another file is picked. A file that
// changes on the disk is refused by Chromium in the same way. The saved copy takes its
// place: the project plays, every tool and the export work; without a copy it is said why.
import {createServer} from 'node:http';
import {copyFile,mkdtemp,readFile,rename,rm,utimes} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {selectedEngines} from './video-browser-engines.mjs';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const root=new URL('../../web/',import.meta.url),temp=await mkdtemp(join(tmpdir(),'picked-w146-')),f=n=>join(temp,n);let failed=0;
const run=(tool,args)=>{const r=spawnSync(tool,args,{timeout:60000,maxBuffer:64*1024*1024});assert.equal(r.status,0,String(r.error??r.stderr));return r.stdout;};
const TYPES={html:'text/html',css:'text/css',mjs:'text/javascript',js:'text/javascript',webmanifest:'application/manifest+json',json:'application/json',svg:'image/svg+xml',png:'image/png'};
const server=createServer(async(q,r)=>{try{const n=decodeURIComponent(new URL(q.url,'http://x').pathname.slice(1));if(n.includes('..'))throw 0;const b=await readFile(new URL(n,root));r.writeHead(200,{'content-type':TYPES[n.split('.').pop()]??'application/octet-stream'});r.end(b);}catch{r.writeHead(404).end();}});
try{
 run('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i','testsrc2=s=720x1280:r=30:d=4','-f','lavfi','-i','sine=d=4','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac',f('a.mp4')]);
 await copyFile(f('a.mp4'),f('c.mp4'));
 run('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i','color=red:s=3000x4000','-frames:v','1',f('p.jpg')]);
 await new Promise((ok,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',ok);});const url='http://127.0.0.1:'+server.address().port+'/video-studio.html?studio=new';
 for(const [name,engine] of selectedEngines([['Chromium',chromium],['WebKit',webkit]]))for(const saved of [true,false]){
  // An ordinary profile: a private one only keeps a pointer to the picked file.
  const context=await engine.launchPersistentContext(f(name+saved),{headless:process.env.VIDEO_NATIVE_HEADED!=='1',viewport:{width:412,height:915},hasTouch:true,isMobile:true,acceptDownloads:true,...(name==='Chromium'?{userAgent:'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36'}:{})});let step='open';const errors=[];
  try{
   const page=await context.newPage();page.setDefaultTimeout(30000);page.on('pageerror',e=>errors.push(step+': '+e.message));if(!saved)await page.addInitScript(()=>{try{localStorage.setItem('sarah-video-autosave90','off');}catch{}});
   await page.goto(url);await page.waitForSelector('#stage91');
   const idle=()=>page.waitForFunction(()=>!document.querySelector('#editor').disabled,null,{timeout:60000}),text=()=>page.locator('#status').textContent(),clips=n=>page.waitForFunction(n=>document.querySelectorAll('#clips li').length===n,n,{timeout:60000});
   const press=id=>page.evaluate(id=>document.querySelector(id).click(),id),empty=()=>page.locator('#empty').evaluate(e=>e.hidden?'':e.textContent);
   await page.locator('#files').setInputFiles(f('a.mp4'));await clips(1);await idle();await page.locator('#shape93 [data-aspect=source]').click();await idle();
   if(saved)await page.waitForFunction(()=>/^Saved/.test(document.querySelector('#saved93').textContent));
   if(saved&&name==='Chromium'){step='a second pick before the first is kept';let asked=0;page.on('filechooser',()=>asked++);
    await page.locator('#files').setInputFiles(f('c.mp4'));await clips(2);await idle();const early=await page.evaluate(()=>{document.querySelector('#photos117').click();return document.querySelector('#status').textContent;});assert.match(early,/Saving your video on this phone first/);assert.equal(asked,0,'the picker opened too early');
    await page.waitForFunction(()=>/^Saved/.test(document.querySelector('#saved93').textContent));await page.evaluate(()=>document.querySelector('#photos117').click());await page.waitForTimeout(400);assert.equal(asked,1,'the picker opens once the copy is kept');
    await page.evaluate(()=>document.querySelector('#undo').click());await clips(1);await idle();await page.waitForTimeout(300);await page.waitForFunction(()=>/^Saved/.test(document.querySelector('#saved93').textContent));}
   if(!saved){step='the player refuses a good file for a moment';
    await page.evaluate(()=>{const v=document.querySelector('#player'),load=v.load;window.__refuse=0;window.__refused=0;v.load=function(){load.call(this);if(this.getAttribute('src')&&window.__refuse>0){window.__refuse--;window.__refused++;queueMicrotask(()=>this.dispatchEvent(new Event('error')));}};});
    const add=async(n,times)=>{await page.evaluate(n=>{window.__refuse=n;window.__refused=0;},times);await page.locator('#files').setInputFiles(f('c.mp4'));await clips(n);await(times>1?page.waitForFunction(()=>/Preview unavailable/.test(document.querySelector('#status').textContent)):idle());await page.waitForTimeout(100);const got=await page.evaluate(()=>{window.__refuse=0;return [window.__refused,document.querySelector('#play').disabled,document.querySelector('#status').textContent];});await page.evaluate(()=>document.querySelector('#undo').click());await clips(n-1);await idle();return got;};
    let got=await add(2,1);assert.deepEqual(got.slice(0,2),[1,false],'one refusal: '+got);got=await add(2,2);assert.deepEqual(got.slice(0,2),[2,true],'refused twice: '+got);assert.match(got[2],/could not decode/);}
   step='the file is taken back';// Another file under the same name: a copy may share the old one's place on the disk.
   await copyFile(f('a.mp4'),f('b.mp4'));await utimes(f('b.mp4'),new Date(),new Date(Date.now()+(saved?60000:120000)));await rename(f('b.mp4'),f('a.mp4'));
   const makes=await page.evaluate(()=>typeof VideoEncoder==='function')&&!(name==='WebKit'&&process.platform==='linux');
   if(makes){
    // The line about the file that is gone may follow within a second: every line is kept.
    await page.evaluate(()=>{const s=document.querySelector('#status'),said=window.__said=[];new MutationObserver(()=>said.push(s.textContent)).observe(s,{childList:true,characterData:true,subtree:true});});
    const from=Date.now();await page.locator('#photos117').setInputFiles(f('p.jpg'));await clips(2);await idle();console.log('INFO',name,'a photo of 12 megapixels took',((Date.now()-from)/1000).toFixed(1),'s');
    step='the photo';assert.match((await page.evaluate(()=>window.__said)).join(' | '),/The photo is a clip/);
   }
   step='play everything';await page.waitForTimeout(1200);await press('#playProject');
   // WebKit on Linux keeps no copy of its own in its storage either: then it must be said.
   const copy=saved&&await page.evaluate(async()=>{const {openAutosave90}=await import('./video-autosave.mjs'),store=await openAutosave90(),row=(await store.list())[0];try{for(const file of (await store.media(row.id)).values())await file.slice(0,1).arrayBuffer();return true;}catch(e){return e.name;}});
   if(saved)console.log('INFO',name,'the copy on the device can be read:',copy);if(saved&&name==='Chromium')assert.equal(copy,true);
   if(copy===true){
    await page.waitForFunction(()=>Number(document.querySelector('#projectSeek').value)>.6,null,{timeout:15000}).catch(async()=>{throw Error('did not play: '+await text()+' / '+await empty());});await press('#playProject');await idle();
    step='the first clip';await page.evaluate(()=>document.querySelector('#clips button').click());await page.waitForFunction(()=>!document.querySelector('#play').disabled&&document.querySelector('#empty').hidden);assert.equal(await empty(),'');
    if(makes){step='export';await page.locator('#openExport91').click();await page.evaluate(()=>{const e=document.querySelector('#exportProfile');e.value='compact';e.dispatchEvent(new Event('change',{bubbles:true}));});await page.waitForFunction(()=>!document.querySelector('#export').disabled);await press('#export');await page.waitForFunction(()=>document.querySelector('#download').getClientRects().length>0||/No file|failed|could not|no longer/i.test(document.querySelector('#status').textContent),null,{timeout:90000});
     assert.equal(await page.locator('#download').isVisible(),true,await text());const [d]=await Promise.all([page.waitForEvent('download'),page.locator('#download').click()]),out=f(name+'.out');await d.saveAs(out);const info=JSON.parse(run('ffprobe',['-v','error','-show_entries','stream=codec_type:format=duration','-of','json',out]));console.log('INFO',name,'saved',JSON.stringify(info));assert.ok(Math.abs(Number(info.format.duration)-7)<.2);assert.equal(info.streams.length,2);}
   }else{await page.waitForFunction(()=>/Your phone no longer lets this page read “a\.mp4”\. Add it again\./.test(document.querySelector('#status').textContent),null,{timeout:15000}).catch(async()=>{throw Error('not said: '+await text());});}
   assert.deepEqual(errors,[]);console.log('PASS',name,copy===true?'the saved copy takes the place of a file that was taken back':'without a copy it is said which file is gone');
  }catch(e){failed++;console.log('FAIL',name,saved?'saved':'not saved',step,String(e.stack??e).slice(0,900));}finally{await context.close();}
 }
}finally{server.close();await rm(temp,{recursive:true,force:true});}
if(failed)process.exit(1);
