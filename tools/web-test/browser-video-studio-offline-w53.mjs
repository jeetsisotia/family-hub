// W53 opt-in real-browser acceptance using synthetic clips only.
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
 ff(['-f','lavfi','-i','color=c=0x00ff00:s=640x360:r=30:d=4','-f','lavfi','-i','aevalsrc=if(between(t\\,0\\,0.03)+between(t\\,0.3\\,1.3)+between(t\\,2.7\\,3.7)\\,0.25*sin(2*PI*440*t)\\,0):s=48000:d=4','-c:a','aac','-ac','2','-vf','drawbox=x=200:y=90:w=240:h=180:color=red:t=fill','-c:v','libx264','-pix_fmt','yuv420p',input]);
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const origin='http://127.0.0.1:'+server.address().port,system=process.argv.includes('--system-chromium');
 for(const [name,engine] of system?[['Chromium',chromium]]:process.argv.includes('--webkit-only')?[['WebKit',webkit]]:[['Chromium',chromium],['WebKit',webkit]]){
   const browser=await engine.launch({headless:process.env.VIDEO_NATIVE_HEADED!=='1',...(system?{executablePath:'/usr/bin/chromium'}:{})});
   try{
     for(const width of [390,1280]){
       const page=await browser.newPage({viewport:{width,height:844},isMobile:width===390,hasTouch:width===390,acceptDownloads:true}),errors=[];
       page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',r=>(r.request().url().startsWith(origin+'/')||r.request().url().startsWith('blob:'+origin+'/'))?r.continue():r.abort());
       await page.goto(origin+'/video-studio.html?studio=current');await page.locator('#files').setInputFiles(input);
       await page.waitForFunction(()=>!document.querySelector('#fxApply').disabled&&!document.querySelector('#effects42Panel').hidden);
       await page.locator('#export51Controls > summary').click();await page.locator('#exportEngine52').selectOption('offline-audio');
       const supported=await page.evaluate(async()=>{if(typeof VideoEncoder!=='function'||typeof VideoFrame!=='function'||typeof AudioEncoder!=='function'||typeof AudioData!=='function')return [];const m=await import('./video-offline-export.mjs'),p={width:640,height:360,fps:60,videoBitrate:3375000};const formats=[];for(const f of ['mp4','webm'])if(await m.supportedEncoder52(p,f,'no-preference')&&await m.supportedAudioEncoder53(p,f))formats.push(f);return formats;});
       if(!supported.length){console.log('SKIP offline codec unsupported',name,width);await page.close();continue;}
       await page.locator('#exportProfile').selectOption('compact');
       // One press must start an export straight after typing in a field. Safari
       // dropped it when the field's change event rewrote the pressed button.
       const typed=page.locator('#exportBitrate51'),before=await typed.inputValue();
       await page.evaluate(()=>{window.pressed88=0;window.stop88=e=>{if(e.target.closest('#export')){window.pressed88++;e.stopImmediatePropagation();}};window.addEventListener('click',window.stop88,true);});
       for(const press of width===390?['click','tap']:['click']){
         await typed.fill(press==='click'?'0.5':'0.6');await page.locator('#export')[press]();await page.waitForTimeout(100);
         assert.equal(await page.evaluate(()=>{const n=window.pressed88;window.pressed88=0;return n;}),1,'one '+press+' on Export after typing a bitrate is one click');
       }
       await page.evaluate(()=>window.removeEventListener('click',window.stop88,true));
       await typed.fill(before);await typed.dispatchEvent('change');
       await page.locator('#exportFPS51').selectOption('60');
       for(const format of supported){
         await page.locator('#exportFormat51').selectOption(format);await page.locator('#exportEnqueue51').click();
       }
       await page.locator('#exportRun51').click();
       try{
         await page.waitForFunction(n=>{
           const q=document.querySelector('#exportQueue51');
           return q.querySelectorAll('a[download]').length===n||Array.from(q.querySelectorAll('.export-queue-row > span:first-child')).some(row=>/ · (failed|cancelled)$/.test(row.textContent));
         },supported.length,{timeout:180000});
         assert.equal(await page.locator('#exportQueue51 a[download]').count(),supported.length,'every queued export must complete');
       }catch(error){throw Error('Offline queue failed: '+JSON.stringify({engine:name,width,queue:await page.locator('#exportQueue51').innerText(),status:await page.locator('#status').textContent()}),{cause:error});}
       for(const [i,link] of (await page.locator('#exportQueue51 a[download]').all()).entries()){
         const [download]=await Promise.all([page.waitForEvent('download'),link.click()]);
         const ext=download.suggestedFilename().split('.').pop();assert.equal(ext,supported[i]);
         const output=join(temp,'offline-'+width+'-'+i+'.'+ext);await download.saveAs(output);
         const info=JSON.parse(cmd('ffprobe',['-v','error','-count_frames','-show_streams','-show_format','-of','json',output]).toString());
         assert.equal(info.streams.length,2);assert.equal(info.streams[1].codec_name,ext==='mp4'?'aac':'opus');assert.ok(Math.abs(Number(info.format.duration)-4)<.08);assert.equal(info.streams[0].width,640);assert.equal(info.streams[0].height,360);assert.equal(info.streams[0].nb_read_frames,'240');assert.equal(info.streams[0].r_frame_rate,'60/1');
         // Independent decoded-audio oracle. Detect unreported native AAC
         // priming and incorrect tail trimming; do not merely trust duration.
         const pcm=cmd('ffmpeg',['-v','error','-i',output,'-map','0:a:0','-ac','1','-ar','48000','-f','f32le','-']);
         const rms=(start,end)=>{let energy=0,n=0;for(let i=Math.round(start*48000);i<Math.min(pcm.length/4,Math.round(end*48000));i++){energy+=pcm.readFloatLE(i*4)**2;n++;}return n?Math.sqrt(energy/n):0;};
         // A tone in the first AAC access unit detects a native encoder
         // that silently replaces the initial PCM block with silence.
         const initialRms=rms(.005,.015);
         console.log('INFO decoded offline audio',JSON.stringify({engine:name,width,format:ext,initialRms,earlySecondBlock:rms(.022,.028),middleRms:rms(.4,.6),duration:info.format.duration}));
         if(!(initialRms>.05)){
           // Only on failure, independently inspect the native source
           // decode and gainless offline mix of this synthetic fixture.
           // No media is sent outside this test and the assertion remains.
           try{
             const source=await page.evaluate(async encoded=>{
               const bytes=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0));
               const ctx=new OfflineAudioContext(2,192000,48000),buffer=await ctx.decodeAudioData(bytes.buffer);
               const measure=b=>{const data=b.getChannelData(0);let energy=0,n=0;for(let i=240;i<Math.min(720,data.length);i++){energy+=data[i]**2;n++;}return n?Math.sqrt(energy/n):0;};
               const node=ctx.createBufferSource();node.buffer=buffer;node.connect(ctx.destination);node.start(0,0,4);
               const mixed=await ctx.startRendering();return {sourceDuration:buffer.duration,sourceRms:measure(buffer),mixedRms:measure(mixed)};
             },(await readFile(input)).toString('base64'));
             console.log('INFO native source audio control',JSON.stringify({engine:name,width,format:ext,...source}));
           }catch(error){console.log('INFO native source audio control failed',String(error));}
         }
         assert.ok(initialRms>.05,'first decoded audio block must retain the initial tone');
         for(const start of [.3,2.7]){
           const leading=Array.from({length:11},(_,j)=>start-.05+j*.01).find(t=>rms(t,t+.01)>.05);
           assert.ok(leading!==undefined&&Math.abs(leading-start)<=.020001,'decoded audio start: '+leading+' expected '+start);
         }
         for(const end of [1.3,3.7]){
           const trailing=Array.from({length:11},(_,j)=>end-.05+j*.01).findLast(t=>rms(t,t+.01)>.05);
           assert.ok(trailing!==undefined&&Math.abs(trailing+.01-end)<=.020001,'decoded audio end: '+trailing+' expected '+end);
         }
         assert.ok(rms(.05,.2)<.015&&rms(1.5,2.5)<.015&&rms(3.85,3.95)<.015,'decoded silence must remain silent');
       }
       assert.deepEqual(errors,[]);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));console.log('PASS',name,width,await page.locator('#fxGpu').textContent());await page.close();
     }
   }finally{await browser.close();}
 }
}finally{if(server.listening)await new Promise(resolve=>server.close(resolve));await rm(temp,{recursive:true,force:true});}
