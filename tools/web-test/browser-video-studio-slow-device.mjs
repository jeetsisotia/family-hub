// Real-time recording on a device that plays below 1x (synthetic clips only). The page really plays at 0.7x
// while reporting 1x, which is what an overloaded phone does. The stretched recording must never be offered:
// the studio either re-renders with exact timing and says so, or refuses with no file.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {recorderFirst93} from './video-browser-export-fallback.mjs';
import {selectedEngines} from './video-browser-engines.mjs';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const temp=await mkdtemp(join(tmpdir(),'sarah-slow-'));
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
// Each width is its own case, so both fit the unchanged case limit.
const only=Number(process.argv.find(a=>a.startsWith('--width='))?.slice(8))||0;assert.ok([0,390,1280].includes(only),'unknown width');
const ff=args=>cmd('ffmpeg',['-nostdin','-loglevel','error','-y',...args]);
try{
 for(const [path,c,hz] of [[red,'red',440],[blue,'blue',660]])
   ff(['-f','lavfi','-i','color=c='+c+':s=320x180:r=30:d=3','-f','lavfi','-i','sine=frequency='+hz+':duration=3','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac','-threads','1','-shortest','-movflags','+faststart',path]);
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const origin='http://127.0.0.1:'+server.address().port,system=process.argv.includes('--system-chromium');
 for(const [name,engine] of system?[['Chromium',chromium]]:process.argv.includes('--webkit-only')?[['WebKit',webkit]]:selectedEngines([['Chromium',chromium],['WebKit',webkit]])){
   const browser=await engine.launch({headless:process.env.VIDEO_NATIVE_HEADED!=='1',...(system?{executablePath:'/usr/bin/chromium'}:{})});
   try{
     for(const width of only?[only]:[390,1280]){
       for(const encoders of ['exact-first','available','missing','unreadable','stalled','sparse','thin','ios18']){
         const page=await browser.newPage({viewport:{width,height:844},isMobile:width===390,hasTouch:width===390,acceptDownloads:true}),errors=[];
         page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',r=>(r.request().url().startsWith(origin+'/')||r.request().url().startsWith('blob:'+origin+'/'))?r.continue():r.abort());
         await page.addInitScript(mode=>{
           if(mode==='unreadable'){
             // Full-speed playback, but the recorder hands over bytes that no browser can read back.
             if(window.MediaRecorder)window.MediaRecorder=class extends MediaRecorder{
               set ondataavailable(f){super.ondataavailable=f&&(e=>f({data:new Blob([new Uint8Array(e.data.size)],{type:e.data.type})}));}
               get ondataavailable(){return super.ondataavailable;}
             };
             return;
           }
           if(mode==='sparse'){
             // The recorder keeps about four pictures a second; length, sound, first and last picture stay right.
             const native=HTMLCanvasElement.prototype.captureStream;
             if(native)HTMLCanvasElement.prototype.captureStream=function(){return native.call(this,4);};
             return;
           }
           if(mode==='thin'){
             // A recorder that loses some pictures, but few enough to keep the file. Exact rendering is not available.
             const native=HTMLCanvasElement.prototype.captureStream;
             if(native)HTMLCanvasElement.prototype.captureStream=function(){return native.call(this,25);};
             delete window.AudioEncoder;delete window.VideoEncoder;return;
           }
           if(mode==='stalled'){
             // The recorder's play() never settles, as when a decoder does not start.
             const play=HTMLMediaElement.prototype.play;
             HTMLMediaElement.prototype.play=function(){return document.querySelector('#export-panel').hidden?play.call(this):new Promise(()=>{});};
             return;
           }
           const native=Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype,'playbackRate'),asked=new WeakMap();
           Object.defineProperty(HTMLMediaElement.prototype,'playbackRate',{configurable:true,get(){return asked.get(this)??1;},set(v){asked.set(this,v);native.set.call(this,v*.7);}});
           if(mode==='missing'){delete window.AudioEncoder;delete window.VideoEncoder;}
           // Safari before 26: pictures can be encoded, sound cannot. The MP4 gets its sound from video-aac.mjs.
           if(mode==='ios18')for(const x of ['AudioEncoder','AudioDecoder','AudioData','EncodedAudioChunk'])delete window[x];
         },encoders);
         if(!['exact-first','ios18'].includes(encoders))await recorderFirst93(page);
         await page.goto(origin+'/video-studio.html?studio=current');
         const ready=()=>page.waitForFunction(()=>!document.querySelector('#visualEffectsApply').disabled);
         await page.locator('#files').setInputFiles([red,blue]);await page.waitForFunction(()=>document.querySelectorAll('#clips li').length===2);await ready();
         await page.locator('#visualDissolve').fill('1');await page.locator('#visualEffectsApply').click();await ready();
         await page.locator('#export51Controls > summary').click();
         const format=await page.evaluate(async sound=>{
           if(typeof AudioEncoder!=='function'&&!sound)return 'webm';if(typeof VideoEncoder!=='function')return null;const m=await import('./video-offline-export.mjs'),p={width:320,height:180,fps:30,videoBitrate:1000000,audioBitrate:128000,offlineAudio53:true};
           for(const f of ['mp4','webm'])if(await m.supportedEncoder52(p,f,'no-preference')&&await m.supportedAudioEncoder53(p,f)&&MediaRecorder.isTypeSupported('video/'+f))return f;return null;
         },encoders==='ios18');
         if(!['missing','thin'].includes(encoders)&&!format){console.log('SKIP',name,width,'no frame-accurate encoder with audio');await page.close();continue;}
         if(format&&await page.evaluate(f=>MediaRecorder.isTypeSupported('video/'+f),format))await page.locator('#exportFormat51').selectOption(format);
         assert.equal(await page.locator('#export').isEnabled(),true,'real-time export is offered: '+await page.locator('#status').textContent());
         await page.locator('#export').click();
         await page.waitForFunction(()=>!document.querySelector('#export-panel').getClientRects().length,null,{timeout:90000});
         const status=await page.locator('#status').textContent();
         if(encoders==='thin'){
           if(await page.locator('#download').isVisible()){
             // What the page says about lost pictures must agree with the file.
             const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#download').click()]),output=join(temp,'thin-'+name+'-'+width);await download.saveAs(output);
             const kept=Number(JSON.parse(cmd('ffprobe',['-v','error','-count_frames','-select_streams','v:0','-show_streams','-of','json',output]).toString()).streams[0].nb_read_frames),details=await page.locator('#result-details').textContent(),said=Number(/kept about (\d+) of the 30 pictures a second/.exec(details)?.[1]);
             console.log('INFO recording with lost pictures',name,width,kept,'of 180; page says',said||'nothing');
             if(kept<168)assert.ok(Math.abs(said-kept/6)<=1.5,'the real rate is shown: '+details);else if(kept>174)assert.ok(!said,'no warning without loss: '+details);
           }else{assert.match(status,/No file was saved\./);console.log('INFO recording with lost pictures',name,width,'refused:',status.slice(0,120));}
         }else if(encoders==='missing'){
           assert.equal(await page.locator('#download').isVisible(),false,'no stretched file may be offered');
           assert.match(status,/No file was saved\./);assert.match(status,/Frame-accurate export cannot replace it/);
         }else{
           assert.equal(await page.locator('#download').isVisible(),true,'exact re-render expected: '+status);
           // A machine that is too slow fails on timing before the bad file is ever read; the log names the reason.
           const details=await page.locator('#result-details').textContent();
           assert.match(details,['exact-first','ios18'].includes(encoders)?/Rendered frame by frame for exact timing/:['unreadable','sparse'].includes(encoders)?/Re-rendered frame by frame because (the real-time recording could not be verified|real-time recording could not keep up)/:/Re-rendered frame by frame because real-time recording could not keep up/);
           if(['unreadable','sparse'].includes(encoders))console.log('INFO '+encoders+' recording',name,width,/could not be verified/.test(details)?'replaced after its check failed':'NOT reached: recording was too slow first');
           const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#download').click()]);
           const output=join(temp,'slow-'+name+'-'+width+'.'+download.suggestedFilename().split('.').pop());await download.saveAs(output);
           const info=JSON.parse(cmd('ffprobe',['-v','error','-count_frames','-show_streams','-show_format','-of','json',output]).toString()),video=info.streams.find(s=>s.codec_type==='video');
           assert.equal(video.nb_read_frames,'180');assert.ok(Math.abs(Number(info.format.duration)-6)<.1,'duration '+info.format.duration);
           const samples=ff(['-i',output,'-map','0:a:0','-ac','1','-ar','48000','-f','f32le','pipe:1']).length/4;assert.ok(Math.abs(samples/48000-6)<.12,'audio seconds '+samples/48000);
         }
         console.log('INFO slow device',JSON.stringify({engine:name,width,encoders,format,status}));
         assert.deepEqual(errors,[]);await page.close();
       }
       console.log('PASS',name,width,'below-real-time, unreadable, stalled or sparse recording is re-rendered exactly or refused');
     }
   }finally{await browser.close();}
 }
}finally{if(server.listening)await new Promise(resolve=>server.close(resolve));await rm(temp,{recursive:true,force:true});}
