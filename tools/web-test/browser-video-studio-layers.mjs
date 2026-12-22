// W36 opt-in browser acceptance: synthetic video/image, no real user files.
// Missing browser binaries or recording capability is not a release pass.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const temp=await mkdtemp(join(tmpdir(),'sarah-layers-'));
const video=join(temp,'base.mp4'),image=join(temp,'overlay.png');
const assets=new Set(['video-studio.html','video-studio.css','video-studio.mjs','video-editor-core.mjs','video-draft.mjs','video-draft-fingerprint.mjs','video-grade-advanced.mjs','video-grade-preview.mjs','video-grade-worker.mjs','video-auto-edit.mjs','video-auto-edit-apply.mjs','video-auto-edit-sampler.mjs']);
const server=createServer(async(req,res)=>{
 const name=req.url.slice(1);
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
try{
 ff(['-f','lavfi','-i','color=c=blue:s=320x180:r=30:d=3','-f','lavfi','-i','sine=frequency=440:duration=3','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac','-threads','1','-shortest','-movflags','+faststart',video]);
 ff(['-f','lavfi','-i','color=c=red:s=100x100','-frames:v','1','-threads','1',image]);
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const origin='http://127.0.0.1:'+server.address().port;
 const system=process.argv.includes('--system-chromium');
 for(const [name,engine] of system?[['Chromium',chromium]]:process.argv.includes('--webkit-only')?[['WebKit',webkit]]:[['Chromium',chromium],['WebKit',webkit]]){
   const browser=await engine.launch({headless:true,...(system?{executablePath:'/usr/bin/chromium'}:{})});
   try{
     for(const width of [390,1280]){
       const page=await browser.newPage({viewport:{width,height:844},isMobile:width===390,hasTouch:width===390,acceptDownloads:true});
       const errors=[];page.on('pageerror',e=>errors.push(e.message));
       await page.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
       await page.goto(origin+'/video-studio.html');await page.locator('#files').setInputFiles(video);
       await page.waitForFunction(()=>!document.querySelector('#visualLayerFile').disabled);
       await page.locator('#visualLayerFile').setInputFiles(image);
       await page.waitForFunction(()=>document.querySelector('#visualLayerList').options.length===1&&!document.querySelector('#visualLayerEditor').hidden);
       for(const [id,value] of [['visualLayerX','50'],['visualLayerY','50'],['visualLayerScale','60'],['visualLayerStart','0'],['visualLayerEnd','1.5']])await page.locator('#'+id).fill(value);
       await page.locator('#visualLayerApply').click();
       const pixel=()=>page.locator('#preview').evaluate(el=>Array.from(el.getContext('2d').getImageData(Math.floor(el.width/2),Math.floor(el.height/2),1,1).data));
       assert.ok(red(await pixel()),'center overlay red');
       await page.locator('#visualLayerVisible').uncheck();await page.locator('#visualLayerApply').click();assert.ok(blue(await pixel()),'hidden overlay leaves base video');
       await page.locator('#undo').click();await page.waitForFunction(()=>document.querySelector('#visualLayerVisible').checked);assert.ok(red(await pixel()));
       await page.locator('#draftSave').click();await page.locator('#draftDownload').waitFor();
       const [draft]=await Promise.all([page.waitForEvent('download'),page.locator('#draftDownload').click()]);
       const draftPath=join(temp,'draft-'+name+'-'+width+'.json');await draft.saveAs(draftPath);
       const doc=JSON.parse(await readFile(draftPath,'utf8'));assert.equal(doc.version,12);assert.equal(doc.clips[0].visualLayers[0].opacity,1);
       await page.locator('#draftOpen').setInputFiles(draftPath);await page.locator('#draftRelink').waitFor();await page.locator('#draftRelink').setInputFiles(video);
       await page.waitForFunction(()=>document.querySelector('#draftRelink').accept.startsWith('image/'));await page.locator('#draftRelink').setInputFiles(image);
       await page.locator('#draftConfirm').check();await page.locator('#draftRestore').click();
       await page.waitForFunction(()=>!document.querySelector('#visualLayerFile').disabled);assert.ok(red(await pixel()),'relinked overlay');
       if(await page.locator('#export').isEnabled()){
         await page.locator('#export').click();await page.locator('#download').waitFor({timeout:45000});
         const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#download').click()]);
         const path=join(temp,'export-'+name+'-'+width+'.'+download.suggestedFilename().split('.').pop());await download.saveAs(path);
         const center=t=>ff(['-ss',String(t),'-i',path,'-frames:v','1','-vf','crop=2:2:(iw-2)/2:(ih-2)/2,scale=1:1','-pix_fmt','rgb24','-f','rawvideo','pipe:1']);
         assert.ok(red(center(.5)),'image exists in decoded export');assert.ok(blue(center(2)),'image ends at selected time');
         console.log('PASS',name,width,'timed exported overlay pixels');
       }else console.log('SKIP',name,width,'recording capability unavailable');
       assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));assert.deepEqual(errors,[]);
       await page.close();
     }
   }finally{await browser.close();}
 }
}finally{if(server.listening)await new Promise(resolve=>server.close(resolve));await rm(temp,{recursive:true,force:true});}
