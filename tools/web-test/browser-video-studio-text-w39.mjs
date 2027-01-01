// W39/W60 opt-in real-browser acceptance using synthetic clips only.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const w60=process.argv.includes('--w60');
const temp=await mkdtemp(join(tmpdir(),'sarah-word-text-'));
const red=join(temp,'red.mp4'),blue=join(temp,'blue.mp4'),stripe=join(temp,'stripe.mp4');
const assets=new Set(['video-studio.html','video-studio.css','video-studio.mjs','video-export-verify.mjs','video-editor-core.mjs','video-turn-reverse.mjs','video-effects.mjs','video-text-styles.mjs','video-cover.mjs','video-templates.mjs','video-overlay.mjs','video-voice.mjs','video-sounds.mjs','video-draft.mjs','video-autosave.mjs','video-draft-fingerprint.mjs','video-grade-advanced.mjs','video-grade-preview.mjs','video-grade-worker.mjs','video-auto-edit.mjs','video-auto-edit-apply.mjs','video-auto-edit-sampler.mjs','video-offline-export.mjs','video-aac.mjs','video-export-storage.mjs']);
const server=createServer(async(req,res)=>{
 const name=req.url.slice(1).split('?')[0];if(req.method!=='GET'||!assets.has(name)){res.writeHead(404).end();return;}
 try{res.writeHead(200,{'Content-Type':name.endsWith('.html')?'text/html':name.endsWith('.css')?'text/css':'text/javascript','Cache-Control':'no-store'});res.end(await readFile(new URL('../../web/'+name,import.meta.url)));}
 catch{res.end();}
});
function cmd(c,args){
 const r=spawnSync(c,args,{timeout:30000,maxBuffer:1024*1024});if(r.error||r.status!==0)throw new Error(r.error??r.stderr.toString());return r.stdout;
}
const ff=args=>cmd('ffmpeg',['-nostdin','-loglevel','error','-y',...args]);
try{
 for(const [path,c,filter] of [[red,'red',null],[blue,'blue',null],[stripe,'blue','drawbox=x=0:y=0:w=iw/2:h=ih:color=red:t=fill']]){
   ff(['-f','lavfi','-i','color=c='+c+':s=320x180:r=30:d=3','-f','lavfi','-i','sine=frequency=440:duration=3',...(filter?['-vf',filter]:[]),'-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac','-threads','1','-shortest','-movflags','+faststart',path]);
 }
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const origin='http://127.0.0.1:'+server.address().port,system=process.argv.includes('--system-chromium');
 for(const [name,engine] of system?[['Chromium',chromium]]:process.argv.includes('--webkit-only')?[['WebKit',webkit]]:[['Chromium',chromium],['WebKit',webkit]]){
   const browser=await engine.launch({headless:true,...(system?{executablePath:'/usr/bin/chromium'}:{})});
   try{
     for(const width of [390,1280]){
       const page=await browser.newPage({viewport:{width,height:844},isMobile:width===390,hasTouch:width===390,acceptDownloads:true}),errors=[];
       page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',r=>(r.request().url().startsWith(origin+'/')||r.request().url().startsWith('blob:'+origin+'/'))?r.continue():r.abort());
       await page.goto(origin+'/video-studio.html?studio=current');
       await page.locator('#files').setInputFiles(red);await page.waitForFunction(()=>!document.querySelector('#editor').disabled);
       await page.locator('#textCueText').fill('HELLO WORLD');await page.locator('#textCueStart').fill('0.25');await page.locator('#textCueEnd').fill('2.75');
       await page.locator('#textTemplate').selectOption('karaoke');await page.locator('#applyTextTemplate').click();
       if(w60)await page.locator('#textCueLanguage60').fill('en-IN');
       await page.locator('#textCueFree').check();await page.locator('#textCueX').fill('50');await page.locator('#textCueY').fill('50');if(width===390)await page.locator('#textCueApply').tap();else if(name==='WebKit')await page.locator('#textCueApply').press('Enter');else await page.locator('#textCueApply').click();
       await page.waitForFunction(()=>document.querySelectorAll('#captionWords option').length===2);
       if(w60){
         await page.locator('#captionReview60 summary').click();
         assert.match(await page.locator('#captionAuditSummary60').innerText(),/1 caption/);
         if(width===390)await page.locator('#captionNudgeForward60').tap();else if(name==='WebKit')await page.locator('#captionNudgeForward60').press('Enter');else await page.locator('#captionNudgeForward60').click();
         assert.ok(Number(await page.locator('#textCueStart').inputValue())>.25);
         await page.locator('#captionNudgeBack60').click();
         await page.locator('#captionAuditGo60').click();
         await page.waitForFunction(()=>!document.querySelector('#editor').disabled);
         await page.locator('#captionRead60').check();
         await page.locator('#seek').evaluate(el=>{el.value='1';el.dispatchEvent(new Event('input',{bubbles:true}));});
         await page.waitForFunction(()=>document.querySelector('#captionLive60').textContent==='HELLO WORLD');
         assert.equal(await page.locator('#captionLive60').getAttribute('lang'),'en-IN');
         await page.locator('#captionRead60').uncheck();
       }
       await page.locator('#seek').evaluate(el=>{el.value='1';el.dispatchEvent(new Event('input',{bubbles:true}));});
       await page.waitForFunction(()=>{const v=document.querySelector('#player'),c=document.querySelector('#preview'),d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let n=0;for(let i=0;i<d.length;i+=4)if(d[i]>200&&d[i+1]>150&&d[i+2]<150)n++;return !v.seeking&&Math.abs(v.currentTime-1)<.05&&n>10;});
       await page.locator('#preview').scrollIntoViewIfNeeded();const box=await page.locator('#preview').boundingBox();
       await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.down();await page.mouse.move(box.x+box.width*.65,box.y+box.height*.4,{steps:6});await page.mouse.up();
       await page.waitForFunction(()=>Number(document.querySelector('#textCueX').value)>55);
       await page.locator('#subtitleTrimStart').focus();await page.keyboard.press('Shift+ArrowRight');
       await page.waitForFunction(()=>Number(document.querySelector('#textCueStart').value)>.5);
       const old=Number(await page.locator('#textCueEnd').inputValue());
       await page.locator('#subtitleTrimEnd').scrollIntoViewIfNeeded();const end=await page.locator('#subtitleTrimEnd').boundingBox(),rail=await page.locator('#visualRail').boundingBox();
       await page.mouse.move(end.x+end.width/2,end.y+end.height/2);await page.mouse.down();await page.mouse.move(end.x+end.width/2-rail.width*.08,end.y+end.height/2,{steps:5});await page.mouse.up();
       await page.waitForFunction(old=>Number(document.querySelector('#textCueEnd').value)<old,old);
       await page.locator('#captionWords').selectOption('1');
       await page.locator('#wordStart').fill('1.6');await page.locator('#wordApply').click();
       await page.waitForFunction(()=>Math.abs(Number(document.querySelector('#wordStart').value)-1.6)<.0001);
       await page.locator('#subtitleVtt').click();const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#subtitleDownload').click()]);const path=join(temp,'captions-'+width+'.vtt');await download.saveAs(path);
       assert.match(await readFile(path,'utf8'),/HELLO WORLD/);
       // Keep the complete pixel/export assertions on engines without
       // canvas recording: exercise the real mixed-audio fallback instead.
       if(await page.locator('#export').isDisabled()){
         await page.locator('#export51Controls > summary').click();
         await page.locator('#exportFallback55').click();
         await page.waitForFunction(()=>!document.querySelector('#status').textContent.startsWith('Checking local mixed-audio'),null,{timeout:15000});
       }
       if(await page.locator('#export').isEnabled()){
         await page.locator('#export').click();
         try{await page.waitForFunction(()=>!document.querySelector('#export-panel').getClientRects().length,null,{timeout:65000});assert.equal(await page.locator('#download').isVisible(),true);}
         catch(error){throw Error('Text export failed: '+JSON.stringify({engine:name,width,status:await page.locator('#status').textContent(),details:await page.locator('#exportSpec51').textContent()}),{cause:error});}
         const [d]=await Promise.all([page.waitForEvent('download'),page.locator('#download').click()]);const path=join(temp,'karaoke-'+width+'-'+name+'.'+d.suggestedFilename().split('.').pop());await d.saveAs(path);
         const rgb=ff(['-ss','1.1','-i',path,'-frames:v','1','-pix_fmt','rgb24','-f','rawvideo','pipe:1']);let yellow=0;for(let i=0;i<rgb.length;i+=3)if(rgb[i]>190&&rgb[i+1]>140&&rgb[i+2]<170)yellow++;assert.ok(yellow>10,'burned-in karaoke');
       }else throw new Error('Edited recording unavailable: '+JSON.stringify({status:await page.locator('#status').textContent(),details:await page.locator('#exportSpec51').textContent()}));
       assert.deepEqual(errors,[]);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await page.close();console.log('PASS',name,width,'W39 text drag, trim, word timing and export');
     }
   }finally{await browser.close();}
 }
}finally{if(server.listening)await new Promise(resolve=>server.close(resolve));await rm(temp,{recursive:true,force:true});}
