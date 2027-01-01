// W41 opt-in real-browser acceptance using synthetic clips only.
import assert from 'node:assert/strict';
import {ensureEditedExport80,waitEditedExport80} from './video-browser-export-fallback.mjs';
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const temp=await mkdtemp(join(tmpdir(),'sarah-smart-'));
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
 ff(['-f','lavfi','-i','color=c=red:s=640x360:r=30:d=3','-f','lavfi','-i','color=c=blue:s=640x360:r=30:d=3','-f','lavfi','-i','sine=frequency=440:duration=6','-filter_complex','[0:v]drawbox=x=40:y=90:w=120:h=180:color=white:t=fill[a];[1:v]drawbox=x=480:y=90:w=120:h=180:color=white:t=fill[b];[a][b]concat=n=2:v=1:a=0[v]','-map','[v]','-map','2:a','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac','-threads','1','-shortest','-movflags','+faststart',red]);
 const music=join(temp,'music.wav');ff(['-f','lavfi','-i','sine=frequency=880:duration=6',music]);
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
       await page.locator('#audioFiles').setInputFiles(music);await page.waitForFunction(()=>document.querySelector('#audioTracks').children.length>0&&!document.querySelector('#editor').disabled);
       await page.locator('#smartTarget').fill('4');await page.locator('#smartAnalyze').click();
       try{await page.waitForFunction(()=>document.querySelector('#smartScenes').textContent.includes('Scene cut')&&document.querySelectorAll('#smartHighlights input').length>0);}catch(error){throw Error('Smart analysis did not produce scene/highlight results: '+await page.locator('#smartStatus').textContent()+' / '+await page.locator('#status').textContent(),{cause:error});}
       page.once('dialog',d=>d.accept());await page.locator('#smartApply').click();
       await page.waitForFunction(()=>document.querySelector('#projectAspect').value==='9:16'&&!document.querySelector('#editor').disabled&&document.querySelector('#preview').height>document.querySelector('#preview').width);
       await ensureEditedExport80(page,'compact');
       await page.locator('#export').click();await waitEditedExport80(page);
       const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#download').click()]);
       const output=join(temp,'short-'+width+'.'+download.suggestedFilename().split('.').pop());await download.saveAs(output);
       const info=JSON.parse(cmd('ffprobe',['-v','error','-show_streams','-show_format','-of','json',output]).toString()),video=info.streams.find(s=>s.codec_type==='video');
       assert.ok(video.height>video.width&&video.height<=640);assert.ok(info.streams.some(s=>s.codec_type==='audio'));assert.ok(Number(info.format.duration)<=4.4);
       await page.locator('#undo').click();await page.waitForFunction(()=>document.querySelector('#projectAspect').value==='source'&&!document.querySelector('#editor').disabled);
       assert.deepEqual(errors,[]);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await page.close();console.log('PASS',name,width,'scene analysis, vertical short, audio remix and compact export');
     }
   }finally{await browser.close();}
 }
}finally{if(server.listening)await new Promise(resolve=>server.close(resolve));await rm(temp,{recursive:true,force:true});}
