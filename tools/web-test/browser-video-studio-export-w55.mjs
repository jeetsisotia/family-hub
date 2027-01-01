// W55 opt-in real-browser acceptance using synthetic clips only.
import {logExportPath82,recorderFirst93} from './video-browser-export-fallback.mjs';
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
let verifiedFormats=0;
try{
 ff(['-f','lavfi','-i','color=c=0x00ff00:s=320x180:r=30:d=3','-f','lavfi','-i','sine=frequency=440:sample_rate=48000:duration=3','-c:a','aac','-ac','2','-c:v','libx264','-pix_fmt','yuv420p',input]);
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const origin='http://127.0.0.1:'+server.address().port,system=process.argv.includes('--system-chromium');
 for(const [name,engine] of system?[['Chromium',chromium]]:process.argv.includes('--webkit-only')?[['WebKit',webkit]]:[['Chromium',chromium],['WebKit',webkit]]){
   const browser=await engine.launch({headless:process.env.VIDEO_NATIVE_HEADED!=='1',...(system?{executablePath:'/usr/bin/chromium'}:{})});
   try{
     for(const width of [390,1280]){
       const page=await browser.newPage({viewport:{width,height:844},isMobile:width===390,hasTouch:width===390,acceptDownloads:true}),errors=[];if(name==='Chromium')await recorderFirst93(page); // this case is about the recorder
       page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',r=>(r.request().url().startsWith(origin+'/')||r.request().url().startsWith('blob:'+origin+'/'))?r.continue():r.abort());
       await page.goto(origin+'/video-studio.html?studio=current');await page.locator('#files').setInputFiles(input);
       await page.waitForFunction(()=>!document.querySelector('#fxApply').disabled&&!document.querySelector('#effects42Panel').hidden);
       await page.locator('#export51Controls > summary').click();
       const formats=await page.evaluate(async()=>{const m=await import('./video-editor-core.mjs');
         if(!window.MediaRecorder||!window.AudioContext&&!window.webkitAudioContext||typeof document.createElement('canvas').captureStream!=='function')return [];
         return ['mp4','webm'].filter(f=>m.pickExportMime51(t=>MediaRecorder.isTypeSupported(t),f,30));});
       if(!formats.length){console.log('SKIP no browser recording capability',name,width);await page.close();continue;}
       await page.locator('#exportEngine52').selectOption('offline-audio');
       await page.locator('#exportFPS51').selectOption('60');
       await page.locator('#exportFallback55').click();
       assert.equal(await page.locator('#exportEngine52').inputValue(),'realtime');
       assert.equal(await page.locator('#exportFPS51').inputValue(),'30');
       assert.equal(await page.locator('#exportProfile').inputValue(),'compact');
       // W65: verified export uses a professional preset, retaining the
       // project dimensions and explicit container rather than silently
       // substituting a browser-selected format.
       const preferred=formats.includes('mp4')?'fullhd':'webm',preferredFormat=preferred==='fullhd'?'mp4':'webm';
       await page.locator('#exportPreset65').selectOption(preferred);
       await page.locator('#exportApply65').click();
       assert.equal(await page.locator('#exportMode51').inputValue(),'encode');
       assert.equal(await page.locator('#exportProfile').inputValue(),'fullhd');
       assert.equal(await page.locator('#exportFormat51').inputValue(),preferredFormat);
       assert.equal(await page.locator('#exportBitrate51').inputValue(),preferred==='fullhd'?'12':'10');
       const diagnostics=await page.locator('#exportDiagnostics65').textContent();
       assert.match(diagnostics,/320 × 180/);assert.match(diagnostics,/below the profile edge/);assert.match(diagnostics,/Audio stream included/);
       // Bin organization is metadata-only and must not block encoding.
       await page.locator('#mediaPanel61 summary').click();
       await page.waitForFunction(()=>document.querySelector('#mediaList61').options.length===1&&!document.querySelector('#mediaBinName61').disabled);
       await page.locator('#mediaBinName61').fill('Camera');
       await page.locator('#mediaBinApply61').click();
       await page.waitForFunction(()=>!document.querySelector('#export').disabled&&!document.querySelector('#editor').disabled);
       for(const format of formats){
         await page.locator('#exportFormat51').selectOption(format);
         await page.locator('#export').click();
         try{await page.waitForFunction(()=>!document.querySelector('#result').hidden||document.querySelector('#export-panel').hidden,null,{timeout:30000});
         assert.equal(await page.locator('#result').isVisible(),true);}
         catch(error){throw Error('Export '+format+' failed: '+JSON.stringify({status:await page.locator('#status').textContent(),diagnostics:await page.locator('#exportDiagnostics65').textContent()}),{cause:error});}
         assert.match(await page.locator('#result-details').textContent(),/Verified container/);
         await logExportPath82(page,name+' '+width+' '+format);
         const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#download').click()]);
         const output=join(temp,'verified-'+name+'-'+width+'.'+format);await download.saveAs(output);
         const info=JSON.parse(cmd('ffprobe',['-v','error','-show_streams','-show_format','-of','json',output]).toString());
         assert.equal(info.streams.filter(s=>s.codec_type==='video').length,1);
         assert.equal(info.streams.filter(s=>s.codec_type==='audio').length,1);
         assert.ok(Math.abs(Number(info.format.duration)-3)<.35,name+" "+width+" "+info.format.format_name+" duration: "+String(info.format.duration));
         cmd('ffmpeg',['-v','error','-i',output,'-f','null','-']);verifiedFormats++;
       }
       assert.deepEqual(errors,[]);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));console.log('PASS',name,width,await page.locator('#fxGpu').textContent());await page.close();
     }
   }finally{await browser.close();}
 }
 if(!verifiedFormats)throw new Error('No browser export case was actually verified.');
}finally{if(server.listening)await new Promise(resolve=>server.close(resolve));await rm(temp,{recursive:true,force:true});}
