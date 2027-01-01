// W36/W36.1 opt-in browser acceptance: synthetic base video, still and moving overlays.
// Missing browser binaries or recording capability is not a release pass.
import assert from 'node:assert/strict';
import {ensureEditedExport80,waitEditedExport80} from './video-browser-export-fallback.mjs';
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const temp=await mkdtemp(join(tmpdir(),'sarah-layers-'));
const video=join(temp,'base.mp4'),image=join(temp,'overlay.png'),motion=join(temp,'motion.mp4');
const assets=new Set(['video-studio.html','video-studio.css','video-studio.mjs','video-export-verify.mjs','video-offline-export.mjs','video-aac.mjs','video-editor-core.mjs','video-turn-reverse.mjs','video-effects.mjs','video-text-styles.mjs','video-cover.mjs','video-templates.mjs','video-overlay.mjs','video-voice.mjs','video-sounds.mjs','video-draft.mjs','video-autosave.mjs','video-draft-fingerprint.mjs','video-grade-advanced.mjs','video-grade-preview.mjs','video-grade-worker.mjs','video-auto-edit.mjs','video-auto-edit-apply.mjs','video-auto-edit-sampler.mjs']);
const server=createServer(async(req,res)=>{
 const name=req.url.slice(1).split('?')[0];
 if(req.method!=='GET'||!assets.has(name)){res.writeHead(404).end();return;}
 try{res.writeHead(200,{'Content-Type':name.endsWith('.html')?'text/html':name.endsWith('.css')?'text/css':'text/javascript','Cache-Control':'no-store'});res.end(await readFile(new URL('../../web/'+name,import.meta.url)));}
 catch{res.end();}
});
function ff(args){
 const r=spawnSync('ffmpeg',['-nostdin','-loglevel','error','-y',...args],{timeout:30000,maxBuffer:1024*1024});
 if(r.error||r.status!==0)throw new Error(r.error??r.stderr.toString());return r.stdout;
}
const red=rgb=>rgb[0]>rgb[1]+80&&rgb[0]>rgb[2]+80;
const blue=rgb=>rgb[2]>rgb[1]+80&&rgb[2]>rgb[0]+80;
const green=rgb=>rgb[1]>rgb[0]+80&&rgb[1]>rgb[2]+80;
try{
 ff(['-f','lavfi','-i','color=c=blue:s=320x180:r=30:d=3','-f','lavfi','-i','sine=frequency=440:duration=3','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac','-threads','1','-shortest','-movflags','+faststart',video]);
 ff(['-f','lavfi','-i','color=c=red:s=100x100','-frames:v','1','-threads','1',image]);
 ff(['-f','lavfi','-i','color=c=red:s=160x90:r=24:d=1','-f','lavfi','-i','color=c=lime:s=160x90:r=24:d=1','-filter_complex','[0:v][1:v]concat=n=2:v=1:a=0','-c:v','libx264','-pix_fmt','yuv420p','-threads','1','-movflags','+faststart',motion]);
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const origin='http://127.0.0.1:'+server.address().port;
 const system=process.argv.includes('--system-chromium');
 for(const [name,engine] of system?[['Chromium',chromium]]:process.argv.includes('--webkit-only')?[['WebKit',webkit]]:[['Chromium',chromium],['WebKit',webkit]]){
   const browser=await engine.launch({headless:true,...(system?{executablePath:'/usr/bin/chromium'}:{})});
   try{
     for(const width of [390,1280]){
       const page=await browser.newPage({viewport:{width,height:844},isMobile:width===390,hasTouch:width===390,acceptDownloads:true});
       const errors=[];page.on('pageerror',e=>errors.push(e.message));
       await page.route('**/*',r=>(r.request().url().startsWith(origin+'/')||r.request().url().startsWith('blob:'+origin+'/'))?r.continue():r.abort());
       await page.goto(origin+'/video-studio.html?studio=current');await page.locator('#files').setInputFiles(video);
       await page.waitForFunction(()=>!document.querySelector('#visualLayerFile').disabled);
       await page.locator('#visualLayerFile').setInputFiles(image);
       await page.waitForFunction(()=>document.querySelector('#visualLayerList').options.length===1&&!document.querySelector('#visualLayerEditor').hidden);
       for(const [id,value] of [['visualLayerX','50'],['visualLayerY','50'],['visualLayerScale','60'],['visualLayerStart','0'],['visualLayerEnd','1.5']])await page.locator('#'+id).fill(value);
       await page.locator('#visualLayerApply').click();
       const pixel=()=>page.locator('#preview').evaluate(el=>Array.from(el.getContext('2d').getImageData(Math.floor(el.width/2),Math.floor(el.height/2),1,1).data));
       const awaitPixel=async(code,label)=>{
         try{await page.waitForFunction(code=>{const el=document.querySelector('#preview'),p=el.getContext('2d').getImageData(Math.floor(el.width/2),Math.floor(el.height/2),1,1).data;return p[code]>p[(code+1)%3]+80&&p[code]>p[(code+2)%3]+80;},code,{timeout:12000});}
         catch(error){throw Error(label+'; pixel '+JSON.stringify(await pixel())+'; status '+await page.locator('#status').innerText(),{cause:error});}
       };
       await awaitPixel(0,'center overlay red');
       await page.locator('#visualLayerVisible').uncheck();await page.locator('#visualLayerApply').click();await awaitPixel(2,'hidden overlay leaves base video');
       await page.locator('#undo').click();await page.waitForFunction(()=>document.querySelector('#visualLayerVisible').checked);await awaitPixel(0,'undo restores red overlay');
       await page.locator('#draftSave').click();await page.locator('#draftDownload').waitFor();
       const [draft]=await Promise.all([page.waitForEvent('download'),page.locator('#draftDownload').click()]);
       const draftPath=join(temp,'draft-'+name+'-'+width+'.json');await draft.saveAs(draftPath);
       const doc=JSON.parse(await readFile(draftPath,'utf8'));assert.equal(doc.version,12);assert.equal(doc.clips[0].visualLayers[0].opacity,1);
       await page.locator('#draftOpen').setInputFiles(draftPath);await page.locator('#draftRelink').waitFor();await page.locator('#draftRelink').setInputFiles(video);
       await page.waitForFunction(()=>document.querySelector('#draftRelink').accept.startsWith('image/'));await page.locator('#draftRelink').setInputFiles(image);
       await page.locator('#draftConfirm').check();await page.locator('#draftRestore').click();
       await page.waitForFunction(()=>!document.querySelector('#visualLayerFile').disabled);await awaitPixel(0,'relinked overlay');
       await ensureEditedExport80(page);
       if(await page.locator('#export').isEnabled()){
         if(width===390)await page.locator('#export').tap();else await page.locator('#export').press('Enter');await waitEditedExport80(page);
         const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#download').click()]);
         const path=join(temp,'export-'+name+'-'+width+'.'+download.suggestedFilename().split('.').pop());await download.saveAs(path);
         const center=t=>ff(['-ss',String(t),'-i',path,'-frames:v','1','-vf','crop=2:2:(iw-2)/2:(ih-2)/2,scale=1:1','-pix_fmt','rgb24','-f','rawvideo','pipe:1']);
         assert.ok(red(center(.5)),'image exists in decoded export');assert.ok(blue(center(2)),'image ends at selected time');
         console.log('PASS',name,width,'timed exported overlay pixels');
       }else console.log('SKIP',name,width,'recording capability unavailable');
       // Moving layer has an independent offset, loops and shares the
       // exact source-time frame mapping in preview and recorded output.
       const discard=page.locator('#clear');
       // WebKit desktop repeatedly times out acknowledging the keyboard
       // command at this native modal boundary. Verify the genuine input,
       // actual confirmation and completed clear, not just transport return.
       await discard.evaluate(el=>{
         const witness=window.__layerDiscardWitness={clicks:[],enter:0};
         el.addEventListener('click',e=>witness.clicks.push(e.isTrusted),true);
         el.addEventListener('keydown',e=>{if(e.isTrusted&&e.key==='Enter')witness.enter++;},true);
       });
       const confirmation=page.waitForEvent('dialog').then(async d=>{
         assert.equal(d.type(),'confirm');assert.match(d.message(),/Discard the temporary project/);await d.accept();
       });
       const [dialogResult,inputResult]=await Promise.allSettled([confirmation,width===390?discard.tap():discard.press('Enter')]);
       if(dialogResult.status==='rejected')throw dialogResult.reason;
       if(inputResult.status==='rejected'&&inputResult.reason?.name!=='TimeoutError')throw inputResult.reason;
       try{await page.waitForFunction(()=>document.querySelectorAll('#clips li').length===0&&
         document.querySelector('#editor').disabled&&document.querySelector('#undo').disabled&&document.querySelector('#redo').disabled&&
         !document.querySelector('#player').hasAttribute('src')&&document.querySelector('#export-panel').hidden&&
         document.querySelector('#status').textContent==='Project discarded. Original files are untouched.');}
       catch(error){const state=await page.evaluate(()=>({clips:document.querySelectorAll('#clips li').length,editorDisabled:document.querySelector('#editor').disabled,undoDisabled:document.querySelector('#undo').disabled,redoDisabled:document.querySelector('#redo').disabled,hasSource:document.querySelector('#player').hasAttribute('src'),exportHidden:document.querySelector('#export-panel').hidden,status:document.querySelector('#status').textContent,witness:window.__layerDiscardWitness}));throw Error('Discard verification '+name+' '+width+': '+JSON.stringify({state,errors}),{cause:error});}
       const witness=await page.evaluate(()=>window.__layerDiscardWitness);
       assert.deepEqual(witness.clicks,[true],'exactly one genuine discard activation');
       if(width!==390)assert.equal(witness.enter,1,'desktop discard used genuine Enter input');
       if(inputResult.status==='rejected')console.log('INFO',name,width,'input acknowledgement timed out; trusted activation, real confirmation and completed discard independently verified');

       await page.locator('#files').setInputFiles(video);await page.waitForFunction(()=>!document.querySelector('#visualLayerFile').disabled);
       await page.locator('#visualLayerFile').setInputFiles(motion);
       await page.waitForFunction(()=>!document.querySelector('#visualLayerVideoFields').hidden&&!document.querySelector('#visualLayerFile').disabled,{},{timeout:65000});
       await page.locator('#preview').scrollIntoViewIfNeeded();
       const box=await page.locator('#preview').evaluate(el=>{
         const r=el.getBoundingClientRect(),ratio=Math.min(r.width/el.width,r.height/el.height),w=el.width*ratio,h=el.height*ratio;
         return {x:r.left+(r.width-w)/2,y:r.top+(r.height-h)/2,w,h};
       });
       await page.mouse.move(box.x+box.w*.75,box.y+box.h*.25);await page.mouse.down();
       await page.mouse.move(box.x+box.w*.5,box.y+box.h*.5,{steps:5});await page.mouse.up();
       assert.ok(Math.abs(Number(await page.locator('#visualLayerX').inputValue())-50)<2);
       assert.ok(Math.abs(Number(await page.locator('#visualLayerY').inputValue())-50)<2);
       await page.locator('#visualLayerScale').fill('60');await page.locator('#visualLayerEnd').fill('3');await page.locator('#visualLayerLoop').check();await page.locator('#visualLayerApply').click();
       const seek=async(t,color)=>{
         await page.locator('#seek').evaluate((el,t)=>{el.value=String(t);el.dispatchEvent(new Event('input',{bubbles:true}));},t);
         await page.waitForFunction(({t,color})=>{
           const v=document.querySelector('#player'),c=document.querySelector('#preview'),p=c.getContext('2d').getImageData(Math.floor(c.width/2),Math.floor(c.height/2),1,1).data;
           return !v.seeking&&Math.abs(v.currentTime-t)<.05&&(color==='red'?p[0]>p[1]+80&&p[0]>p[2]+80:p[1]>p[0]+80&&p[1]>p[2]+80);
         },{t,color});
       };
       await seek(.5,'red');await seek(1.5,'green');await seek(2.5,'red');
       await page.locator('#draftSave').click();await page.locator('#draftDownload').waitFor();
       const [motionDraft]=await Promise.all([page.waitForEvent('download'),page.locator('#draftDownload').click()]);
       const motionDraftPath=join(temp,'motion-draft-'+name+'-'+width+'.json');await motionDraft.saveAs(motionDraftPath);
       const motionDoc=JSON.parse(await readFile(motionDraftPath,'utf8'));assert.equal(motionDoc.version,14);assert.equal(motionDoc.clips[0].visualLayers[0].loop,true);
       await page.locator('#draftOpen').setInputFiles(motionDraftPath);await page.locator('#draftRelink').waitFor();await page.locator('#draftRelink').setInputFiles(video);
       await page.waitForFunction(()=>document.querySelector('#draftSource').textContent.includes('motion.mp4'));
       await page.locator('#draftRelink').setInputFiles(motion);await page.locator('#draftConfirm').check({timeout:65000});await page.locator('#draftRestore').click();
       await page.waitForFunction(()=>!document.querySelector('#visualLayerFile').disabled);await seek(1.5,'green');
       await ensureEditedExport80(page);
       if(await page.locator('#export').isEnabled()){
         if(width===390)await page.locator('#export').tap();else await page.locator('#export').press('Enter');await waitEditedExport80(page);
         const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#download').click()]);
         const path=join(temp,'motion-export-'+name+'-'+width+'.'+download.suggestedFilename().split('.').pop());await download.saveAs(path);
         const center=t=>ff(['-ss',String(t),'-i',path,'-frames:v','1','-vf','crop=2:2:(iw-2)/2:(ih-2)/2,scale=1:1','-pix_fmt','rgb24','-f','rawvideo','pipe:1']);
         assert.ok(red(center(.5)));assert.ok(green(center(1.5)));assert.ok(red(center(2.5)));
         console.log('PASS',name,width,'moving overlay export and loop pixels');
       }else console.log('SKIP',name,width,'moving overlay recording capability unavailable');
       assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));assert.deepEqual(errors,[]);
       await page.close();
     }
   }finally{await browser.close();}
 }
}finally{if(server.listening)await new Promise(resolve=>server.close(resolve));await rm(temp,{recursive:true,force:true});}
