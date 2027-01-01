// W54 opt-in real-browser acceptance using synthetic clips only.
import {logExportPath82,recorderFirst93} from './video-browser-export-fallback.mjs';
import {selectedEngines} from './video-browser-engines.mjs';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const temp=await mkdtemp(join(tmpdir(),'sarah-exports-'));
const input=join(temp,'green.mp4');
// --width=N checks one viewport. --slow plays at 0.7x, so the recording must be
// replaced by an exact re-render to disk, with late events still in place.
const slow=process.argv.includes('--slow'),only=Number(process.argv.find(a=>a.startsWith('--width='))?.slice(8))||0,start=slow?2:0,length=75-start;
const assets=new Set(['video-studio.html','video-studio.css','video-studio.mjs','video-export-verify.mjs','video-offline-export.mjs','video-aac.mjs','video-export-storage.mjs','video-editor-core.mjs','video-turn-reverse.mjs','video-effects.mjs','video-text-styles.mjs','video-cover.mjs','video-templates.mjs','video-overlay.mjs','video-voice.mjs','video-sounds.mjs','video-draft.mjs','video-autosave.mjs','video-draft-fingerprint.mjs','video-grade-advanced.mjs','video-grade-preview.mjs','video-grade-worker.mjs','video-auto-edit.mjs','video-auto-edit-apply.mjs','video-auto-edit-sampler.mjs']);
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
 if(slow)ff(['-f','lavfi','-i',"color=c=0x00ff00:s=320x180:r=30:d=75,drawbox=x=0:y=0:w=320:h=180:color=black:t=fill:enable='between(t,5,5.5)+between(t,66,66.5)'",'-f','lavfi','-i',"aevalsrc='if(between(t,5,6)+gte(t,66),0.4*sin(2*PI*440*t),0)':s=44100:d=75",'-c:a','aac','-ac','1','-c:v','libx264','-pix_fmt','yuv420p',input]);
 else ff(['-f','lavfi','-i','color=c=0x00ff00:s=320x180:r=30:d=75','-f','lavfi','-i','sine=frequency=440:sample_rate=48000:duration=75','-c:a','aac','-ac','2','-c:v','libx264','-pix_fmt','yuv420p',input]);
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const origin='http://127.0.0.1:'+server.address().port,system=process.argv.includes('--system-chromium');
 for(const [name,engine] of system?[['Chromium',chromium]]:process.argv.includes('--webkit-only')?[['WebKit',webkit]]:selectedEngines([['Chromium',chromium],['WebKit',webkit]])){
   for(const width of only?[only]:slow?[390]:[390,1280]){
     // Disk exports require persistent origin storage, not an ephemeral or
     // private context. Use a new isolated profile for each viewport.
     const context=await engine.launchPersistentContext(join(temp,'profile-'+name+'-'+width),{headless:process.env.VIDEO_NATIVE_HEADED!=='1',...(system?{executablePath:'/usr/bin/chromium'}:{}),viewport:{width,height:844},isMobile:width===390,hasTouch:width===390,acceptDownloads:true});
     try{
       const page=await context.newPage(),errors=[];
       page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',r=>(r.request().url().startsWith(origin+'/')||r.request().url().startsWith('blob:'+origin+'/'))?r.continue():r.abort());
       if(slow)await page.addInitScript(()=>{
         const native=Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype,'playbackRate'),asked=new WeakMap();
         Object.defineProperty(HTMLMediaElement.prototype,'playbackRate',{configurable:true,get(){return asked.get(this)??1;},set(v){asked.set(this,v);native.set.call(this,v*.7);}});
       });
       if(slow)await recorderFirst93(page);
       await page.goto(origin+'/video-studio.html?studio=current');await page.locator('#files').setInputFiles(input);
       await page.waitForFunction(()=>!document.querySelector('#fxApply').disabled&&!document.querySelector('#effects42Panel').hidden);
       if(start){await page.locator('#start').fill(String(start));await page.locator('#trim').click();await page.waitForFunction(()=>/2\.00–75\.00s/.test(document.querySelector('.clip-range')?.textContent));}
       // Narrow, at normal speed: with a light change, which only exact rendering saves.
       const lit=!slow&&width===390;
       if(lit)await page.evaluate(()=>{const e=document.getElementById('exposure');e.value='-40';for(const t of ['input','change'])e.dispatchEvent(new Event(t,{bubbles:true}));});
       await page.locator('#export51Controls > summary').click();
       const supported=await page.evaluate(()=>typeof navigator.storage?.getDirectory==='function'&&typeof navigator.locks?.request==='function');
       if(!supported){console.log('SKIP persistent storage or Web Locks unavailable',name,width);await page.close();continue;}
       // Wide: nobody chooses the engine, the page takes this way by itself. Narrow: chosen by hand.
       const byItself=width===1280;if(!byItself)await page.locator('#exportEngine52').selectOption('disk');
       assert.equal(await page.locator('#exportEngine52').inputValue(),byItself?'realtime':'disk');
       await page.locator('#exportProfile').selectOption('compact');
       await page.locator('#exportBitrate51').fill('0.5');
       await page.locator('#exportBitrate51').dispatchEvent('change');
       await page.waitForFunction(own=>document.querySelector('#export').textContent.trim()===(own?'Export project':'Export to local disk')&&!document.querySelector('#sizeNote99').hidden&&/Longer than 60 seconds/.test(document.querySelector('#sizeNote99').textContent),byItself,{timeout:10000});
       assert.equal(await page.locator('#exportEnqueue51').isDisabled(),true);
       const absent=()=>page.evaluate(async()=>{
         try{const root=await navigator.storage.getDirectory(),dir=await root.getDirectoryHandle('sarah-video-export54');await dir.getFileHandle('recording.tmp');return false;}
         catch(e){if(e.name==='NotFoundError')return true;throw e;}
       });
       const awaitCleanup=async()=>{for(let i=0;i<100;i++){if(await absent())return;await page.waitForTimeout(100);}throw new Error('Temporary recording was not removed.');};
       await page.locator('#export').click();
       try{await page.waitForFunction(()=>document.querySelector('#progress').value>.02,null,{timeout:20000});}
       catch(error){throw Error('Disk export start '+name+' '+width+': '+JSON.stringify(await page.evaluate(()=>({status:document.querySelector('#status').textContent,progress:document.querySelector('#progress').value,exporting:!document.querySelector('#export-panel').hidden,videos:[...document.querySelectorAll('video')].map(v=>({at:v.currentTime,ready:v.readyState,paused:v.paused}))}))),{cause:error});}
       // On a slow device, cancel inside the exact re-render instead.
       if(slow)await page.waitForFunction(()=>/Re-rendering every frame/.test(document.querySelector('#status').textContent)&&document.querySelector('#progress').value>.2,null,{timeout:90000});
       await page.locator('#cancel').click();await page.waitForFunction(()=>!document.querySelector('#export').disabled,null,{timeout:20000});
       assert.equal(await page.locator('#result').isHidden(),true);await awaitCleanup();
       await page.locator('#export').click();
       // The recording keeps its 120 s limit. When the page announces exact
       // rendering, first or as a second pass, that has its own limit; a refusal
       // fails at once.
       const settled=()=>page.waitForFunction(()=>document.querySelector('#export-panel').hidden||/Re-rendering every frame|Rendering every picture with exact timing/.test(document.querySelector('#status').textContent),null,{timeout:120000});
       try{
         await settled();if(await page.locator('#export-panel').isVisible())await page.waitForFunction(()=>document.querySelector('#export-panel').hidden,null,{timeout:240000});
         if(await page.locator('#result').isHidden())throw Error('refused');
       }
       catch(error){throw Error('Disk export '+name+' '+width+': '+JSON.stringify({status:await page.locator('#status').textContent(),progress:await page.locator('#progress').evaluate(el=>el.value),diagnostics:await page.locator('#exportSpec51').textContent(),errors}),{cause:error});}
       const [path]=await logExportPath82(page,name+' '+width+' disk'+(slow?' slow':''));if(slow)assert.match(path,/^re-rendered/);else assert.equal(path,'offline engine','a long project must be rendered exactly first');
       const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#download').click()]);
       const output=join(temp,'long-'+width+'-'+download.suggestedFilename());await download.saveAs(output);
       const info=JSON.parse(cmd('ffprobe',['-v','error','-show_streams','-show_format','-of','json',output]).toString());
       assert.equal(info.streams.length,2);assert.ok(Math.abs(Number(info.format.duration)-length)<.35);
       if(path.startsWith('re-rendered')||path==='offline engine'){
         const run=(...args)=>{const r=spawnSync('ffmpeg',['-nostdin','-loglevel','error','-i',output,...args,'pipe:1'],{timeout:60000,maxBuffer:64*1024*1024});if(r.error||r.status!==0||r.stderr.length)throw new Error(r.error??r.stderr.toString());return r.stdout;};
         const grey=run('-an','-vf','scale=1:1','-pix_fmt','gray','-f','rawvideo'),pcm=run('-map','0:a:0','-ac','1','-ar','48000','-f','f32le');
         assert.equal(grey.length,length*30,'every frame exactly once');if(lit){const plain=cmd('ffmpeg',['-nostdin','-loglevel','error','-i',input,'-frames:v','1','-vf','scale=1:1','-pix_fmt','gray','-f','rawvideo','pipe:1'])[0];for(const i of [0,Math.floor(grey.length/2),grey.length-1])assert.ok(grey[i]<plain-15,'the light change is missing at picture '+i+': '+grey[i]+' of '+plain);}assert.ok(Math.abs(pcm.length/4/48000-length)<.03,'audio seconds '+pcm.length/4/48000);
         if(slow){
           const flash=[],tone=[];for(let i=1;i<grey.length;i++)if((grey[i]<60)!==(grey[i-1]<60))flash.push(i/30+start);
           for(let i=0,was=false;i+48<=pcm.length/4;i+=48){let e=0;for(let k=0;k<48;k++)e+=pcm.readFloatLE((i+k)*4)**2;const on=e/48>.01;if(on!==was)tone.push(i/48000+start);was=on;}
           console.log('INFO events',JSON.stringify({engine:name,flash,tone}));
           for(const [got,want] of [[flash,[5,5.533,66,66.533]],[tone,[5,6,66]]])for(const [i,t] of want.entries())assert.ok(Math.abs(got[i]-t)<.035,'event at '+t+' s, found '+got[i]);
         }
       }
       await page.locator('#discardExport54').click();await awaitCleanup();
       assert.deepEqual(errors,[]);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));console.log('PASS',name,width,slow?'slow device:':'',await page.locator('#fxGpu').textContent());await page.close();
     }finally{await context.close();}
   }
 }
}finally{if(server.listening)await new Promise(resolve=>server.close(resolve));await rm(temp,{recursive:true,force:true});}
