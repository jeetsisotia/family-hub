// Deterministic versions of the intermittent WebKit stalls seen in CI (synthetic clips only), plus the
// explanations shown for exports this browser or project cannot do.
import {watchStalls,stallEvidence} from './browser-stall-evidence.mjs';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const temp=await mkdtemp(join(tmpdir(),'sarah-stall-'));
const clip=join(temp,'clip.mp4'),long=join(temp,'long.mp4');
const assets=new Set(['video-studio.html','video-studio.css','video-studio.mjs','video-export-verify.mjs','video-offline-export.mjs','video-editor-core.mjs','video-turn-reverse.mjs','video-effects.mjs','video-text-styles.mjs','video-cover.mjs','video-templates.mjs','video-overlay.mjs','video-voice.mjs','video-sounds.mjs','video-draft.mjs','video-autosave.mjs','video-draft-fingerprint.mjs','video-grade-advanced.mjs','video-grade-preview.mjs','video-grade-worker.mjs','video-auto-edit.mjs','video-auto-edit-apply.mjs','video-auto-edit-sampler.mjs']);
const server=createServer(async(req,res)=>{
 const name=req.url.slice(1).split('?')[0];if(req.method!=='GET'||!assets.has(name)){res.writeHead(404).end();return;}
 try{res.writeHead(200,{'Content-Type':name.endsWith('.html')?'text/html':name.endsWith('.css')?'text/css':'text/javascript','Cache-Control':'no-store'});res.end(await readFile(new URL('../../web/'+name,import.meta.url)));}
 catch{res.end();}
});
function cmd(c,args){
 const r=spawnSync(c,args,{timeout:60000,maxBuffer:64*1024*1024});if(r.error||r.status!==0)throw new Error(r.error??r.stderr.toString());return r.stdout;
}
const ff=args=>cmd('ffmpeg',['-nostdin','-loglevel','error','-y',...args]);
try{
 for(const [path,seconds,rate] of [[clip,3,30],[long,70,5]])
   ff(['-f','lavfi','-i','color=c=red:s=160x90:r='+rate+':d='+seconds,'-f','lavfi','-i','sine=frequency=440:duration='+seconds,'-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac','-threads','1','-shortest','-movflags','+faststart',path]);
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const origin='http://127.0.0.1:'+server.address().port,system=process.argv.includes('--system-chromium');
 for(const [name,engine] of system?[['Chromium',chromium]]:process.argv.includes('--webkit-only')?[['WebKit',webkit]]:[['Chromium',chromium],['WebKit',webkit]]){
   const browser=await engine.launch({headless:process.env.VIDEO_NATIVE_HEADED!=='1',...(system?{executablePath:'/usr/bin/chromium'}:{})});
   try{
     for(const width of [390,1280]){
       const page=await browser.newPage({viewport:{width,height:844},isMobile:width===390,hasTouch:width===390,acceptDownloads:true}),errors=[];
       page.on('pageerror',e=>errors.push(e.message));await watchStalls(page);
       await page.addInitScript(()=>{
         // Shorten only the app's 12 s and 30 s waits so the forced stalls finish quickly.
         const native=window.setTimeout;window.setTimeout=(fn,ms,...a)=>native(fn,ms===12000||ms===30000?1500:ms,...a);
         // Swallow one media event on demand: a decoder that never reports ready.
         window.addEventListener('loadedmetadata',e=>{if(window.__dropReady>0&&!window.__opening.has(e.target)){window.__dropReady--;e.stopImmediatePropagation();}},true);
         // A registration whose native update() never settles.
         const registration=Object.assign(new EventTarget(),{scope:new URL('./',location.href).href,installing:null,waiting:null,active:null,update(){window.__updates=(window.__updates??0)+1;return new Promise(()=>{});}});
         Object.defineProperty(navigator,'serviceWorker',{configurable:true,value:Object.assign(new EventTarget(),{controller:null,getRegistration:async()=>registration,register:async()=>registration})});
       });
       const text=id=>page.locator('#'+id).textContent();
       try{
         await page.goto(origin+'/video-studio.html?studio=current');await page.locator('#files').setInputFiles(clip);
         await page.waitForFunction(()=>!document.querySelector('#visualEffectsApply').disabled);
         // 1. A stalled decoder during draft relinking is reported, keeps the project, and the same file works next time.
         await page.locator('#draftSave').click();await page.locator('#draftDownload').waitFor({state:'visible'});
         const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#draftDownload').click()]),draft=join(temp,name+width+'.json');await download.saveAs(draft);
         await page.locator('#draftOpen').setInputFiles(draft);await page.waitForFunction(()=>!document.querySelector('#draftRelink').disabled);
         // Only the relink decoder may stall, not a thumbnail that is still opening.
         await page.evaluate(()=>{window.__opening=new Set(document.querySelectorAll('video'));window.__dropReady=1;});await page.locator('#draftRelink').setInputFiles(clip);
         await page.waitForFunction(()=>/did not become ready \(loadedmetadata\).*Try the original file again.*Existing project unchanged/.test(document.querySelector('#draftStatus').textContent));
         assert.equal(await page.locator('#draftConfirm').isVisible(),false,'a stalled decode never counts as verified media');
         assert.equal(await page.locator('#clips li').count(),1);assert.equal(await page.locator('#draftRelink').isDisabled(),false);
         await page.locator('#draftRelink').setInputFiles(clip);await page.locator('#draftConfirm').waitFor({state:'visible'});
         await page.locator('#draftConfirm').check();await page.locator('#draftRestore').click();
         await page.waitForFunction(()=>/Draft restored/.test(document.querySelector('#draftStatus').textContent)&&!document.querySelector('#editor').disabled);
         // 2. A native service-worker update that never settles must release the controls and leave the project alone.
         await page.locator('#offlinePanel69 > summary').click();await page.waitForFunction(()=>!document.querySelector('#offlinePrepare69').disabled);
         // The page asks once by itself since W144; the tap has to ask exactly once more.
         const asked=await page.evaluate(()=>window.__updates??0);assert.ok(asked<=1,'asked by itself '+asked);
         await page.locator('#offlinePrepare69').click();
         await page.waitForFunction(n=>window.__updates===n+1&&!document.querySelector('#offlinePrepare69').disabled&&/Could not check for/.test(document.querySelector('#offlineStatus69').textContent),asked);
         assert.equal(await page.locator('#clips li').count(),1);
         // 3. Unsupported exports say why and what to do, and offer no export.
         await page.locator('#export51Controls > summary').click();
         await page.evaluate(()=>{window.__AudioEncoder=window.AudioEncoder;delete window.AudioEncoder;});
         await page.locator('#exportEngine52').selectOption('offline-audio');
         // An MP4 gets its sound from video-aac.mjs without the browser's encoder; WebM cannot.
         await page.locator('#exportFormat51').selectOption('webm');
         if(await page.evaluate(()=>typeof VideoEncoder==='function'))assert.match(await text('exportHint'),/Offline audio encoding is unavailable.*iOS 26.*Real-time with audio/);
         else assert.match(await text('exportHint'),/Offline WebCodecs is unavailable.*Real-time with audio/);
         assert.equal(await page.locator('#export').isDisabled(),true);
         await page.locator('#exportEngine52').selectOption('realtime');await page.locator('#exportFormat51').selectOption('auto');
         // Without private storage a project over 60 seconds cannot be saved, and says so.
         await page.evaluate(()=>{if(navigator.storage)Object.defineProperty(navigator.storage,'getDirectory',{configurable:true,value:undefined});});
         await page.locator('#files').setInputFiles(long);await page.waitForFunction(()=>document.querySelectorAll('#clips li').length===2&&!document.querySelector('#visualEffectsApply').disabled);
         // Linux WebKit has no recorder at all, so it gives that reason instead.
         if(await page.evaluate(()=>typeof MediaRecorder!=='function'))assert.match(await text('exportHint'),/This browser cannot record video.*offline engine/);
         else assert.match(await text('exportHint'),/Invalid export duration.*This project is 73\.\d s long.*up to 180 s.*private storage/);
         assert.equal(await page.locator('#export').isDisabled(),true);
         assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'long explanations must wrap');
         // 4. Rapid edits cancel timeline thumbnails while their decoders are
         // still opening. Releasing one in that state froze WebKit for good.
         // The page must keep answering; there is no retry or extra time.
         let deadline;const edits=page.evaluate(async()=>{
           const pause=ms=>new Promise(r=>setTimeout(r,ms));
           for(let i=0;i<24;i++){document.querySelector(i%2?'#redo':'#undo').click();await pause(10+i*13%90);}
         });
         edits.catch(()=>{});
         await Promise.race([edits,new Promise((_,reject)=>{deadline=setTimeout(()=>reject(new Error('The page stopped answering during rapid edits')),30000);})]).finally(()=>clearTimeout(deadline));
         await page.waitForFunction(()=>!document.querySelector('#editor').disabled);
         assert.equal(await page.locator('#clips li').count(),2,'rapid undo and redo end where they began');
         assert.deepEqual(errors,[]);
       }catch(error){console.error('STALL EVIDENCE',await stallEvidence(page,['draftStatus','offlineStatus69','exportHint','status']));throw error;}
       console.log('PASS',name,width,'forced stalls recover and unsupported exports are explained');await page.close();
     }
   }finally{await browser.close();}
 }
}finally{if(server.listening)await new Promise(resolve=>server.close(resolve));await rm(temp,{recursive:true,force:true});}
