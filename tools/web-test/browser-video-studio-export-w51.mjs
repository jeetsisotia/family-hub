// W51 opt-in real-browser acceptance using synthetic clips only.
import {logExportPath82} from './video-browser-export-fallback.mjs';
import assert from 'node:assert/strict';
import {ensureEditedExport80} from './video-browser-export-fallback.mjs';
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
 ff(['-f','lavfi','-i','color=c=0x00ff00:s=640x360:r=30:d=4','-f','lavfi','-i','sine=frequency=440:sample_rate=48000:duration=4','-c:a','aac','-ac','2','-vf','drawbox=x=200:y=90:w=240:h=180:color=red:t=fill','-c:v','libx264','-pix_fmt','yuv420p',input]);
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
       await page.locator('#export51Controls > summary').click();await page.locator('#exportMode51').selectOption('encode');
       await page.locator('#exportProfile').selectOption('compact');
       let formats=await page.evaluate(()=>['mp4','webm'].filter(f=>typeof window.MediaRecorder?.isTypeSupported==='function'&&MediaRecorder.isTypeSupported('video/'+f)));
       if(!formats.length){
         // The queue supports the public mixed-audio WebCodecs engine too.
         // Native realtime availability remains a separate gate.
         await ensureEditedExport80(page,'compact');
         assert.equal(await page.locator('#exportEngine52').inputValue(),'offline-audio');
         formats=[await page.locator('#exportFormat51').inputValue()];
         assert.ok(['mp4','webm'].includes(formats[0]));
         console.log('INFO',name,width,'queue uses verified mixed-audio offline encoder',formats[0]);
       }
       for(const format of (formats.length===1?[formats[0],formats[0]]:formats)){
         await page.locator('#exportFormat51').selectOption(format);
         await page.locator('#exportEnqueue51').click();
       }
       assert.equal(await page.locator('#exportQueue51 .export-queue-row').count(),2);
       await page.locator('#exportRun51').click();
       try{await page.waitForFunction(()=>document.querySelector('#exportQueue51').querySelectorAll('a[download]').length===2||/failed|cancelled/i.test(document.querySelector('#exportQueue51').textContent),{},{timeout:100000});
       assert.equal(await page.locator('#exportQueue51 a[download]').count(),2);}
       catch(error){throw Error('Export queue failure: '+JSON.stringify({queue:await page.locator('#exportQueue51').innerText(),status:await page.locator('#status').textContent()}),{cause:error});}
       await logExportPath82(page,name+' '+width);
       for(const [i,link] of (await page.locator('#exportQueue51 a[download]').all()).entries()){
         const [download]=await Promise.all([page.waitForEvent('download'),link.click()]);
         const ext=download.suggestedFilename().split('.').pop(),expected=formats.length===1?formats[0]:formats[i];assert.equal(ext,expected);
         const output=join(temp,'queue-'+width+'-'+i+'.'+ext);await download.saveAs(output);
         const info=JSON.parse(cmd('ffprobe',['-v','error','-show_streams','-show_format','-of','json',output]).toString());
         const video=info.streams.find(s=>s.codec_type==='video');assert.equal(video.width,640);assert.equal(video.height,360);assert.ok(info.streams.some(s=>s.codec_type==='audio'));
         assert.ok(Math.abs(Number(info.format.duration)-4)<.5,name+" "+width+" "+info.format.format_name+" duration: "+String(info.format.duration));assert.ok(info.format.format_name.includes(ext));
       }
       await page.locator('#exportQueue51 .export-queue-row button').first().click();assert.equal(await page.locator('#exportQueue51 .export-queue-row').count(),1);
       assert.deepEqual(errors,[]);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));console.log('PASS',name,width,await page.locator('#fxGpu').textContent());await page.close();
     }
   }finally{await browser.close();}
 }
}finally{if(server.listening)await new Promise(resolve=>server.close(resolve));await rm(temp,{recursive:true,force:true});}
