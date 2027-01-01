// W37 opt-in real-browser acceptance using synthetic clips only.
import {logExportPath82} from './video-browser-export-fallback.mjs';
import {selectedEngines} from './video-browser-engines.mjs';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const temp=await mkdtemp(join(tmpdir(),'sarah-motion-'));
const red=join(temp,'red.mp4'),blue=join(temp,'blue.mp4'),stripe=join(temp,'stripe.mp4');
const assets=new Set(['video-studio.html','video-studio.css','video-studio.mjs','video-export-verify.mjs','video-offline-export.mjs','video-aac.mjs','video-editor-core.mjs','video-turn-reverse.mjs','video-effects.mjs','video-text-styles.mjs','video-cover.mjs','video-templates.mjs','video-overlay.mjs','video-voice.mjs','video-sounds.mjs','video-draft.mjs','video-autosave.mjs','video-draft-fingerprint.mjs','video-grade-advanced.mjs','video-grade-preview.mjs','video-grade-worker.mjs','video-auto-edit.mjs','video-auto-edit-apply.mjs','video-auto-edit-sampler.mjs']);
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
 for(const [name,engine] of system?[['Chromium',chromium]]:process.argv.includes('--webkit-only')?[['WebKit',webkit]]:selectedEngines([['Chromium',chromium],['WebKit',webkit]])){
   const browser=await engine.launch({headless:process.env.VIDEO_NATIVE_HEADED!=='1',...(system?{executablePath:'/usr/bin/chromium'}:{})});
   try{
     for(const width of [390,1280]){
       const page=await browser.newPage({viewport:{width,height:844},isMobile:width===390,hasTouch:width===390,acceptDownloads:true}),errors=[];
       page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',r=>(r.request().url().startsWith(origin+'/')||r.request().url().startsWith('blob:'+origin+'/'))?r.continue():r.abort());
       await page.goto(origin+'/video-studio.html?studio=current');
       const ready=()=>page.waitForFunction(()=>!document.querySelector('#visualEffectsApply').disabled);
       const seek=async(t,color)=>{
         await page.locator('#seek').evaluate((el,t)=>{el.value=String(t);el.dispatchEvent(new Event('input',{bubbles:true}));},t);
         try{await page.waitForFunction(({t,color})=>{
           const v=document.querySelector('#player'),c=document.querySelector('#preview'),p=c.getContext('2d').getImageData(Math.floor(c.width/2),Math.floor(c.height/2),1,1).data;
           const match=color==='red'?p[0]>p[2]+80:color==='blue'?p[2]>p[0]+80:color==='purple'?p[0]>60&&p[2]>60&&p[1]<40:Math.max(p[0],p[1],p[2])<50;
           return !v.seeking&&Math.abs(v.currentTime-t)<.05&&match;
         },{t,color});}catch(error){
           const info=await page.evaluate(()=>{const v=document.querySelector('#player'),c=document.querySelector('#preview'),g=c.getContext('2d'),probe=document.createElement('canvas');probe.width=probe.height=1;const p=probe.getContext('2d');p.drawImage(v,0,0,1,1);return {time:v.currentTime,seeking:v.seeking,ready:v.readyState,pixel:[...g.getImageData(Math.floor(c.width/2),Math.floor(c.height/2),1,1).data],source:[...p.getImageData(0,0,1,1).data],status:document.querySelector('#status').textContent};});
           throw Error('Motion preview '+name+' '+width+' at '+t+' s expected '+color+': '+JSON.stringify(info),{cause:error});
         }
       };
       const download=async(label)=>{
         if(!await page.locator('#export').isEnabled()){console.log('SKIP',name,width,label,'recording unavailable');return null;}
         await page.locator('#export').click();
         try{await page.locator('#download').waitFor({timeout:65000});}catch(error){throw Error('Motion export '+name+' '+width+' '+label+': '+JSON.stringify({status:await page.locator('#status').textContent(),diagnostics:await page.locator('#exportSpec51').textContent(),progress:await page.evaluate(async()=>{const at=()=>document.querySelector('#progress').value,first=at();await new Promise(r=>setTimeout(r,3000));return [first,at()];})}),{cause:error});}
         await logExportPath82(page,name+' '+width+' '+label);
         const [d]=await Promise.all([page.waitForEvent('download'),page.locator('#download').click()]);const path=join(temp,label+'-'+name+'-'+width+'.'+d.suggestedFilename().split('.').pop());await d.saveAs(path);return path;
       };
       const center=(path,t)=>ff(['-ss',String(t),'-i',path,'-frames:v','1','-vf','crop=2:2:(iw-2)/2:(ih-2)/2,scale=1:1','-pix_fmt','rgb24','-f','rawvideo','pipe:1']);
       await page.locator('#files').setInputFiles([red,blue]);await page.waitForFunction(()=>document.querySelectorAll('#clips li').length===2);await ready();
       await page.locator('#visualDissolve').fill('1');await page.locator('#visualFadeOut').fill('.5');await page.locator('#visualEffectsApply').click();await ready();
       await seek(.5,'purple');await seek(1.5,'blue');await seek(2.95,'black');
       const transition=await download('transition');
       if(transition){const p=center(transition,3.5);assert.ok(p[0]>60&&p[2]>60&&p[1]<40);assert.ok(center(transition,4.5)[2]>150);}
       page.once('dialog',d=>d.accept());await page.locator('#clear').click();await page.locator('#files').setInputFiles(stripe);await ready();
       for(const [time,x] of [[0,0],[3,100]]){
         await page.locator('#motionTime').fill(String(time));await page.locator('#motionZoom').fill('200');await page.locator('#motionX').fill(String(x));await page.locator('#motionSet').click();
       }
       await seek(.1,'red');await seek(2.9,'blue');
       await page.locator('#rampApply').click();await page.waitForFunction(()=>document.querySelectorAll('#clips li').length===3);await ready();
       const ramp=await download('ramp');
       if(ramp){const d=Number(cmd('ffprobe',['-v','error','-show_entries','format=duration','-of','default=nw=1:nk=1',ramp]).toString());assert.ok(Math.abs(d-3.5)<.35,'ramp duration');}
       assert.deepEqual(errors,[]);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));console.log('PASS',name,width,'motion, transition and ramp preview');await page.close();
     }
   }finally{await browser.close();}
 }
}finally{if(server.listening)await new Promise(resolve=>server.close(resolve));await rm(temp,{recursive:true,force:true});}
