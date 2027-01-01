// W38/W57 opt-in real-browser acceptance using synthetic clips only.
// --w57 adds animated title/overlay and draft checks.
import assert from 'node:assert/strict';
import {verifyTouchActivation} from './video-browser-trusted-input.mjs';
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const temp=await mkdtemp(join(tmpdir(),'sarah-motion-'));
const red=join(temp,'red.mp4'),blue=join(temp,'blue.mp4'),stripe=join(temp,'stripe.mp4'),green=join(temp,'green.png');
const w57=process.argv.includes('--w57');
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
 if(w57)ff(['-f','lavfi','-i','color=c=lime:s=64x32','-frames:v','1','-threads','1',green]);
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const origin='http://127.0.0.1:'+server.address().port,system=process.argv.includes('--system-chromium');
 for(const [name,engine] of system?[['Chromium',chromium]]:process.argv.includes('--webkit-only')?[['WebKit',webkit]]:[['Chromium',chromium],['WebKit',webkit]]){
   const browser=await engine.launch({headless:true,...(system?{executablePath:'/usr/bin/chromium'}:{})});
   try{
     for(const width of [390,1280]){
       const page=await browser.newPage({viewport:{width,height:844},isMobile:width===390,hasTouch:width===390,acceptDownloads:true}),errors=[];
       page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',r=>(r.request().url().startsWith(origin+'/')||r.request().url().startsWith('blob:'+origin+'/'))?r.continue():r.abort());
       await page.goto(origin+'/video-studio.html?studio=current');
       await page.locator('#files').setInputFiles(red);
       await page.waitForFunction(()=>!document.querySelector('#editor').disabled);
       await page.locator('#textCueKind').selectOption('title');
       await page.locator('#textCueText').fill('TITLE');
       await page.locator('#textCueStart').fill('0.25');await page.locator('#textCueEnd').fill('2.5');
       await page.locator('#textCuePosition').selectOption('center');
       await page.locator('#textCueSize').fill('12');
       await page.locator('#textCueAnimation').selectOption('fade');
       if(w57){
         await page.locator('#textTemplate').selectOption('motionHeadline');
         await page.locator('#applyTextTemplate').click();
         await page.locator('#textCueColor').fill('#ffffff');
         await page.locator('#textCueMotionDuration').fill('0.5');
       }
       // Preserve the real mobile activation and verify that a new title was
       // committed even if the browser's input acknowledgement times out.
       if(name==='WebKit'&&width===390&&w57)await verifyTouchActivation(page,'#textCueApply',async()=>{
         const options=page.locator('#textCueList option');
         assert.equal(await options.count(),2);
         assert.match(await options.nth(1).innerText(),/^title · 0\.25–2\.50s · TITLE$/);
       });else await page.locator('#textCueApply').click();
       if(w57){
         await page.locator('#visualLayerFile').setInputFiles(green);
         await page.waitForFunction(()=>!document.querySelector('#visualLayerEditor').hidden&&!document.querySelector('#visualLayerEditor').disabled);
         await page.locator('#visualLayerStart').fill('0.25');await page.locator('#visualLayerEnd').fill('2.5');
         await page.locator('#visualLayerMotion').selectOption('rise');await page.locator('#visualLayerMotionDuration').fill('0.5');
         await page.locator('#visualLayerApply').click();
         await page.locator('#draftSave').click();
         await page.locator('#draftDownload').waitFor({timeout:15000});
         const [draft]=await Promise.all([page.waitForEvent('download'),page.locator('#draftDownload').click()]);
         const manifest=join(temp,'motion-'+name+'-'+width+'.json');await draft.saveAs(manifest);
         const saved=JSON.parse(await readFile(manifest,'utf8'));assert.equal(saved.version,42);
         assert.equal(saved.clips[0].textCues[0].motion.preset,'pop');assert.equal(saved.clips[0].visualLayers[0].motion.preset,'rise');
       }
       await page.locator('#subtitleFile').setInputFiles({name:'captions.srt',mimeType:'text/plain',buffer:Buffer.from('1\n00:00:01,000 --> 00:00:02,000\nCaption test\n')});
       await page.waitForFunction(()=>document.querySelectorAll('#textCueList option').length===3);
       const seek=async(t,white)=>{await page.locator('#seek').evaluate((el,t)=>{el.value=String(t);el.dispatchEvent(new Event('input',{bubbles:true}));},t);
         await page.waitForFunction(({t,white})=>{const v=document.querySelector('#player'),c=document.querySelector('#preview'),d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let n=0;for(let i=0;i<d.length;i+=4)if(d[i]>200&&d[i+1]>200&&d[i+2]>200)n++;return !v.seeking&&Math.abs(v.currentTime-t)<.05&&(white?n>20:n===0);},{t,white});};
       await seek(1.5,true);await seek(2.8,false);
       await page.locator('#subtitleVtt').click();
       const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#subtitleDownload').click()]);
       const path=join(temp,'captions-'+width+'.vtt');await download.saveAs(path);
       assert.match(await readFile(path,'utf8'),/00:00:01.000 --> 00:00:02.000\nCaption test/);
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
         const [d]=await Promise.all([page.waitForEvent('download'),page.locator('#download').click()]);
         const path=join(temp,'text-'+width+'-'+name+'.'+d.suggestedFilename().split('.').pop());await d.saveAs(path);
         const rgb=ff(['-ss','1.5','-i',path,'-frames:v','1','-pix_fmt','rgb24','-f','rawvideo','pipe:1']);let white=0;for(let i=0;i<rgb.length;i+=3)if(rgb[i]>200&&rgb[i+1]>200&&rgb[i+2]>200)white++;assert.ok(white>20,'burned-in export text');
         if(w57){let greenPixels=0;for(let i=0;i<rgb.length;i+=3)if(rgb[i]<70&&rgb[i+1]>180&&rgb[i+2]<70)greenPixels++;assert.ok(greenPixels>20,'burned-in motion overlay');}
       }else throw new Error('Edited recording unavailable: '+JSON.stringify({status:await page.locator('#status').textContent(),details:await page.locator('#exportSpec51').textContent()}));
       assert.deepEqual(errors,[]);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await page.close();console.log('PASS',name,width,'text preview, subtitle roundtrip, video export');
     }
   }finally{await browser.close();}
 }
}finally{if(server.listening)await new Promise(resolve=>server.close(resolve));await rm(temp,{recursive:true,force:true});}
