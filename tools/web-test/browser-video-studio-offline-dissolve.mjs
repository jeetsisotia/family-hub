// Offline WebCodecs cross-dissolve acceptance (synthetic clips only). Deterministic: frame count, duration,
// audio length and the blended pixels must not depend on how fast the browser renders.
import {selectedEngines} from './video-browser-engines.mjs';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const temp=await mkdtemp(join(tmpdir(),'sarah-dissolve-'));
const red=join(temp,'red.mp4'),blue=join(temp,'blue.mp4');
const assets=new Set(['video-studio.html','video-studio.css','video-studio.mjs','video-export-verify.mjs','video-offline-export.mjs','video-aac.mjs','video-editor-core.mjs','video-turn-reverse.mjs','video-effects.mjs','video-text-styles.mjs','video-cover.mjs','video-templates.mjs','video-overlay.mjs','video-voice.mjs','video-sounds.mjs','video-draft.mjs','video-autosave.mjs','video-draft-fingerprint.mjs','video-grade-advanced.mjs','video-grade-preview.mjs','video-grade-worker.mjs','video-auto-edit.mjs','video-auto-edit-apply.mjs','video-auto-edit-sampler.mjs']);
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
 for(const [path,c,hz] of [[red,'red',440],[blue,'blue',660]])
   ff(['-f','lavfi','-i','color=c='+c+':s=320x180:r=30:d=3','-f','lavfi','-i','sine=frequency='+hz+':duration=3','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac','-threads','1','-shortest','-movflags','+faststart',path]);
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const origin='http://127.0.0.1:'+server.address().port,system=process.argv.includes('--system-chromium');
// Seek between keyframes in the browser that made the file. A frame wrongly listed as a keyframe shows grey
 // there, while FFmpeg reads the frame itself and hides the mistake. Without a link, encode moving content:
 // that is what makes WebKit label predicted frames as key.
 const seekColours=async(a,format)=>{
   let href=a?.href;
   if(!href){
     const m=await import('./video-offline-export.mjs'),w=320,h=180,c=document.createElement('canvas'),g=c.getContext('2d');c.width=w;c.height=h;
     const plan={width:w,height:h,fps:30,duration:6,videoBitrate:2e6,audioBitrate:128000,segments:[{clip:{start:0,end:6},speed:1,projectStart:0,projectEnd:6}]};
     const made=await m.encodeAgain132(()=>m.encodeOffline52(plan,{format,hardware:'no-preference',draw:async f=>{const t=f.timestamp/1e6;g.fillStyle=t<3?'#ff0000':'#0000ff';g.fillRect(0,0,w,h);g.fillStyle='#fff';g.fillRect(20,Math.round(10+t*20),40,40);return c;}}),{again:e=>console.log('encoder began again: '+e.message)});
     href=URL.createObjectURL(made.blob);
   }
   const v=document.createElement('video');v.muted=v.playsInline=true;
   v.style.cssText='position:fixed;left:0;top:0;width:160px;height:90px;z-index:2147483647';document.body.append(v); // WebKit paints only on-screen video.
   const once=type=>new Promise((ok,no)=>{const t=setTimeout(()=>no(Error('no '+type+' in 15 s')),15000);v.addEventListener(type,()=>{clearTimeout(t);ok();},{once:true});v.addEventListener('error',()=>{clearTimeout(t);no(Error('saved file did not open: '+v.error?.message));},{once:true});});
   try{
     const ready=once('loadeddata');v.src=href;v.load();await ready;const s=document.createElement('canvas');s.width=s.height=1;const q=s.getContext('2d',{willReadFrequently:true}),out=[];
     for(const t of [1,1.5,2.4,5,5.6]){const done=once('seeked');v.currentTime=t;await done;await new Promise(r=>setTimeout(r,150));q.drawImage(v,v.videoWidth/2,v.videoHeight/2,1,1,0,0,1,1);out.push([t,...q.getImageData(0,0,1,1).data.slice(0,3)]);}
     return out;
   }finally{v.removeAttribute('src');v.load();v.remove();if(!a)URL.revokeObjectURL(href);}
 };
 const assertSeeks=(seen,what)=>{for(const [t,r,,b] of seen)assert.ok(t<3?r>180&&b<80:b>180&&r<80,what+': seek to '+t+' s must show the right picture: '+JSON.stringify(seen));};
 for(const [name,engine] of system?[['Chromium',chromium]]:process.argv.includes('--webkit-only')?[['WebKit',webkit]]:selectedEngines([['Chromium',chromium],['WebKit',webkit]])){
   const browser=await engine.launch({headless:process.env.VIDEO_NATIVE_HEADED!=='1',...(system?{executablePath:'/usr/bin/chromium'}:{})});
   try{
     for(const width of [390,1280]){
       const page=await browser.newPage({viewport:{width,height:844},isMobile:width===390,hasTouch:width===390,acceptDownloads:true}),errors=[];
       page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(/^encoder began again/.test(m.text()))console.log('INFO',name,width,m.text());});await page.route('**/*',r=>(r.request().url().startsWith(origin+'/')||r.request().url().startsWith('blob:'+origin+'/'))?r.continue():r.abort());
       // Chromium only: slow the page CPU so real-time playback could not keep up. Every assertion below
       // stays the same, which is the point: offline output must not depend on processing speed.
       const throttle=name==='Chromium'&&width===390?6:1;
       if(throttle>1)await (await page.context().newCDPSession(page)).send('Emulation.setCPUThrottlingRate',{rate:throttle});
       // W132: once, in the middle of a save, the browser's encoder gives up. The save must still end with the same file.
       await page.addInitScript(()=>{window.__stop132=0;const own=window.VideoEncoder?.prototype;if(!own)return;const flush=own.flush,configure=own.configure;own.configure=function(c){this.wide132=c.width>64;return configure.call(this,c);};own.flush=function(){if(window.__stop132===1&&this.wide132){window.__stop132=2;return Promise.reject(new DOMException('Encoding task did not complete','EncodingError'));}return flush.call(this);};});
       await page.goto(origin+'/video-studio.html?studio=current');
       const ready=()=>page.waitForFunction(()=>!document.querySelector('#visualEffectsApply').disabled);
       await page.locator('#files').setInputFiles([red,blue]);await page.waitForFunction(()=>document.querySelectorAll('#clips li').length===2);await ready();
       await page.locator('#visualDissolve').fill('1');await page.locator('#visualEffectsApply').click();await ready();
       await page.locator('#export51Controls > summary').click();
       for(const engineValue of ['offline','offline-audio']){
         await page.locator('#exportEngine52').selectOption(engineValue);
         const audio=engineValue==='offline-audio';
         const supported=await page.evaluate(async audio=>{
           if(typeof VideoEncoder!=='function'||typeof VideoFrame!=='function'||(audio&&(typeof AudioEncoder!=='function'||typeof AudioData!=='function')))return [];
           const m=await import('./video-offline-export.mjs'),p={width:320,height:180,fps:30,videoBitrate:1000000,audioBitrate:128000,offlineAudio53:audio};
           const formats=[];for(const f of ['mp4','webm'])if(await m.supportedEncoder52(p,f,'no-preference')&&(!audio||await m.supportedAudioEncoder53(p,f)))formats.push(f);return formats;
         },audio);
         if(!audio)for(const format of supported)assertSeeks(await page.evaluate("("+seekColours+")(null,'"+format+"')"),'moving '+format);
         if(!supported.length){console.log('SKIP offline codec unsupported',name,width,engineValue);continue;}
         await page.locator('#exportProfile').selectOption('compact');await page.locator('#exportFPS51').selectOption('30');
         await page.locator('#exportQueue51 .export-queue-row button').evaluateAll(buttons=>buttons.forEach(b=>b.click())).catch(()=>{});
         for(const format of supported){await page.locator('#exportFormat51').selectOption(format);await page.locator('#exportEnqueue51').click();}
         if(!audio&&width===1280)await page.evaluate(()=>{window.__stop132=1;});
         await page.locator('#exportRun51').click();
         try{
           await page.waitForFunction(n=>{
             const q=document.querySelector('#exportQueue51');
             return q.querySelectorAll('a[download]').length>=n||Array.from(q.querySelectorAll('.export-queue-row > span:first-child')).some(row=>/ · (failed|cancelled)$/.test(row.textContent));
           },supported.length,{timeout:180000});
         }catch(error){throw Error('Offline dissolve queue timed out: '+JSON.stringify({engine:name,width,engineValue,queue:await page.locator('#exportQueue51').innerText(),status:await page.locator('#status').textContent()}),{cause:error});}
         const queueText=await page.locator('#exportQueue51').innerText();
         assert.equal(await page.locator('#exportQueue51 a[download]').count(),supported.length,'every queued dissolve export must complete: '+queueText);
         if(!audio&&width===1280)assert.equal(await page.evaluate(()=>window.__stop132),2,'the encoder was stopped once');
         for(const [i,link] of (await page.locator('#exportQueue51 a[download]').all()).entries()){
           const [download]=await Promise.all([page.waitForEvent('download'),link.click()]);
           const ext=download.suggestedFilename().split('.').pop(),output=join(temp,'dissolve-'+name+'-'+width+'-'+engineValue+'-'+i+'.'+ext);await download.saveAs(output);
           const info=JSON.parse(cmd('ffprobe',['-v','error','-count_frames','-show_streams','-show_format','-of','json',output]).toString());
           const video=info.streams.find(s=>s.codec_type==='video');
           assert.equal(video.nb_read_frames,'180','exactly 6 s at 30 FPS');assert.ok(Math.abs(Number(info.format.duration)-6)<.1,'duration '+info.format.duration);
           assert.equal(info.streams.some(s=>s.codec_type==='audio'),audio,'audio presence follows the engine');
           if(audio){
             // Decode the audio: WebM has no per-stream duration, and only samples prove sync. The clips carry
             // 440 Hz then 660 Hz, so the pitch must change at the 3.000 s cut, not before or after it.
             const pcm=ff(['-i',output,'-map','0:a:0','-ac','1','-ar','48000','-f','f32le','pipe:1']),n=pcm.length/4;
             assert.ok(Math.abs(n/48000-6)<.12,'decoded audio seconds '+n/48000);
             const hz=(from,to)=>{let crossings=0,prev=0;for(let k=Math.round(from*48000);k<Math.round(to*48000);k++){const x=pcm.readFloatLE(k*4);if(prev<=0&&x>0)crossings++;prev=x;}return crossings/(to-from);};
             const beforeCut=hz(2.7,2.95),afterCut=hz(3.05,3.3);
             assert.ok(Math.abs(beforeCut-440)<12,'first tone up to the cut '+beforeCut);assert.ok(Math.abs(afterCut-660)<12,'second tone right after the cut '+afterCut);
           }
           assertSeeks(await link.evaluate(seekColours,null),'dissolve '+ext);
           const center=t=>ff(['-ss',String(t),'-i',output,'-frames:v','1','-vf','crop=2:2:(iw-2)/2:(ih-2)/2,scale=1:1','-pix_fmt','rgb24','-f','rawvideo','pipe:1']);
           // First source (red) before the dissolve, blend inside it, incoming source (blue) afterwards.
           const before=center(1.5),mid=center(3.5),after=center(5.0);
           assert.ok(before[0]>before[2]+80,'red before dissolve '+Array.from(before));
           assert.ok(mid[0]>60&&mid[2]>60&&mid[1]<60,'blended pixel inside dissolve '+Array.from(mid));
           assert.ok(after[2]>after[0]+80,'blue after dissolve '+Array.from(after));
           console.log('INFO offline dissolve',JSON.stringify({engine:name,width,cpuThrottle:throttle,engineValue,format:ext,frames:video.nb_read_frames,duration:info.format.duration,mid:Array.from(mid)}));
         }
       }
       assert.deepEqual(errors,[]);console.log('PASS',name,width,'offline cross-dissolve (video-only and mixed audio)');await page.close();
     }
   }finally{await browser.close();}
 }
}finally{if(server.listening)await new Promise(resolve=>server.close(resolve));await rm(temp,{recursive:true,force:true});}
