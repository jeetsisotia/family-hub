// W31 real-browser acceptance fixture. Synthetic local audio/video only.
// This tests UI, source waveform and preview start/stop, not sample-accurate
// mix fidelity, physical iPhone audio or audio-modified export.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{chromium,webkit}=require('playwright');
const system=process.argv.includes('--system-chromium'),temp=await mkdtemp(join(tmpdir(),'sarah-audio-'));
const assets=new Set(['video-studio.html','video-studio.css','video-studio.mjs','video-editor-core.mjs','video-draft.mjs',
 'video-draft-fingerprint.mjs','video-grade-advanced.mjs','video-grade-preview.mjs','video-grade-worker.mjs',
 'video-auto-edit.mjs','video-auto-edit-apply.mjs','video-auto-edit-sampler.mjs']);
const server=createServer(async(req,res)=>{
 const name=req.url.slice(1);if(req.method!=='GET'||!assets.has(name)){res.writeHead(404).end();return;}
 try{res.writeHead(200,{'Content-Type':name.endsWith('.html')?'text/html':name.endsWith('.css')?'text/css':'text/javascript'});res.end(await readFile(new URL('../../web/'+name,import.meta.url)));}
 catch{res.end();}
});
function ff(args){
 const r=spawnSync('ffmpeg',['-nostdin','-loglevel','error','-y',...args],{timeout:30000});
 if(r.error||r.status!==0)throw new Error(r.error??r.stderr.toString());
}
try{
 const video=join(temp,'local.mp4'),audio=join(temp,'tone.wav');
 ff(['-f','lavfi','-i','color=c=blue:s=320x180:r=30:d=6','-f','lavfi','-i','sine=frequency=440:duration=6:sample_rate=44100',
  '-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac','-threads','1','-shortest','-movflags','+faststart',video]);
 ff(['-f','lavfi','-i','sine=frequency=660:duration=4:sample_rate=44100','-c:a','pcm_s16le',audio]);
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const origin='http://127.0.0.1:'+server.address().port;
 for(const [name,engine] of system?[['Chromium',chromium]]:[['Chromium',chromium],['WebKit',webkit]]){
  const browser=await engine.launch({headless:true,...(system?{executablePath:'/usr/bin/chromium'}:{})});
  try{
   for(const width of [390,1280]){
    const page=await browser.newPage({viewport:{width,height:844}}),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
    await page.goto(origin+'/video-studio.html');await page.locator('#files').setInputFiles(video);
    await page.waitForFunction(()=>!document.querySelector('#clipApplyAudio').matches(':disabled'));
    await page.locator('#clipFadeIn').fill('.5');await page.locator('#clipFadeOut').fill('.5');await page.locator('#clipMute').check();
    await page.locator('#clipApplyAudio').click();
    assert.equal(await page.locator('#player').evaluate(el=>el.muted),true);
    assert.equal(await page.locator('#export').isDisabled(),true);assert.equal(await page.locator('#draftSave').isDisabled(),true);
    await page.locator('#clipMute').uncheck();await page.locator('#clipApplyAudio').click();
    await page.locator('#clipDetachAudio').click();
    assert.match(await page.locator('#audioTracks').innerText(),/Detached/);
    assert.equal(await page.locator('#clipMute').isChecked(),true);
    await page.locator('#audioFiles').setInputFiles(audio);
    await page.waitForFunction(()=>document.querySelectorAll('#audioTracks button').length===2&&!document.querySelector('#audioApplyTrack').matches(':disabled'));
    await page.locator('#audioOffset').fill('0');await page.locator('#audioVolume').fill('40');await page.locator('#audioTrackFadeIn').fill('.25');await page.locator('#audioApplyTrack').click();
    await page.locator('#audioShowWave').click();
    await page.waitForFunction(()=>!document.querySelector('#audioWave').hidden,{},{timeout:20000});
    assert.ok(await page.locator('#audioWave').evaluate(el=>{
      const d=el.getContext('2d').getImageData(0,0,el.width,el.height).data;return d.some((v,i)=>i%4===3&&v>0);
    }),'actual decoded waveform pixels');
    await page.locator('#play').click();await page.waitForFunction(()=>document.querySelector('#play').textContent==='Pause');
    await page.waitForFunction(()=>document.querySelector('#player').currentTime>.75);
    await page.locator('#play').click();assert.equal(await page.locator('#player').evaluate(el=>el.paused),true);
    await page.locator('#audioRemoveTrack').click();assert.equal(await page.locator('#audioTracks button').count(),1);
    await page.locator('#undo').click();await page.waitForFunction(()=>document.querySelectorAll('#audioTracks button').length===2);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));assert.deepEqual(errors,[]);
    console.log('PASS',name,width,'audio controls, local waveform, preview, undo and export hold');
    await page.close();
   }
  }finally{await browser.close();}
 }
}finally{if(server.listening)await new Promise(resolve=>server.close(resolve));await rm(temp,{recursive:true,force:true});}
