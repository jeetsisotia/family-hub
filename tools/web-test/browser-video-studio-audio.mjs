// W35 real-browser acceptance fixture. Synthetic local audio/video only.
// Test phone-sized touch emulation, waveform, meters, draft restore and
// downloaded mixed audio. Emulation is not physical iPhone verification.
import {watchStalls,stallEvidence} from './browser-stall-evidence.mjs';
import assert from 'node:assert/strict';
import {verifyTouchActivation} from './video-browser-trusted-input.mjs';
import {ensureEditedExport80,waitEditedExport80} from './video-browser-export-fallback.mjs';
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{chromium,webkit}=require('playwright');
const w59=process.argv.includes('--w59'),system=process.argv.includes('--system-chromium'),temp=await mkdtemp(join(tmpdir(),'sarah-audio-'));
const assets=new Set(['video-studio.html','video-studio.css','video-studio.mjs','video-export-verify.mjs','video-offline-export.mjs','video-aac.mjs','video-editor-core.mjs','video-turn-reverse.mjs','video-effects.mjs','video-text-styles.mjs','video-cover.mjs','video-templates.mjs','video-overlay.mjs','video-voice.mjs','video-sounds.mjs','video-draft.mjs','video-autosave.mjs',
 'video-draft-fingerprint.mjs','video-grade-advanced.mjs','video-grade-preview.mjs','video-grade-worker.mjs',
 'video-auto-edit.mjs','video-auto-edit-apply.mjs','video-auto-edit-sampler.mjs']);
const server=createServer(async(req,res)=>{
 const name=req.url.slice(1).split('?')[0];if(req.method!=='GET'||!assets.has(name)){res.writeHead(404).end();return;}
 try{res.writeHead(200,{'Content-Type':name.endsWith('.html')?'text/html':name.endsWith('.css')?'text/css':'text/javascript'});res.end(await readFile(new URL('../../web/'+name,import.meta.url)));}
 catch{res.end();}
});
function ff(args){
 const r=spawnSync('ffmpeg',['-nostdin','-loglevel','error','-y',...args],{timeout:30000});
 if(r.error||r.status!==0)throw new Error(r.error??r.stderr.toString());
}
let activePage=null;
try{
 const video=join(temp,'local.mp4'),second=join(temp,'second.mp4'),silent=join(temp,'silent.mp4'),audio=join(temp,'tone.wav');
 ff(['-f','lavfi','-i','color=c=blue:s=320x180:r=30:d=6','-f','lavfi','-i','sine=frequency=440:duration=6:sample_rate=44100',
  '-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac','-threads','1','-shortest','-movflags','+faststart',video]);
 ff(['-f','lavfi','-i','color=c=red:s=320x180:r=30:d=4','-f','lavfi','-i','sine=frequency=880:duration=4:sample_rate=44100',
  '-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac','-threads','1','-shortest','-movflags','+faststart',second]);
 ff(['-f','lavfi','-i','color=c=green:s=320x180:r=30:d=3','-an','-c:v','libx264','-pix_fmt','yuv420p','-threads','1','-movflags','+faststart',silent]);
 ff(['-f','lavfi','-i','sine=frequency=660:duration=4:sample_rate=44100','-c:a','pcm_s16le',audio]);
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const origin='http://127.0.0.1:'+server.address().port;
 for(const [name,engine] of system?[['Chromium',chromium]]:process.argv.includes('--webkit-only')?[['WebKit',webkit]]:[['Chromium',chromium],['WebKit',webkit]]){
  const browser=await engine.launch({headless:true,...(system?{executablePath:'/usr/bin/chromium'}:{})});
  try{
   for(const width of [390,1280]){
    const page=await browser.newPage({viewport:{width,height:844},isMobile:width===390,hasTouch:width===390,deviceScaleFactor:width===390?2:1,acceptDownloads:true}),errors=[];await watchStalls(page);activePage=page;
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',r=>(r.request().url().startsWith(origin+'/')||r.request().url().startsWith('blob:'+origin+'/'))?r.continue():r.abort());
    await page.goto(origin+'/video-studio.html?studio=current');await page.locator('#files').setInputFiles(video);
    await page.waitForFunction(()=>!document.querySelector('#clipApplyAudio').matches(':disabled'));
    const assertBluePreview=async()=>{const pixel=await page.locator('#preview').evaluate(el=>Array.from(el.getContext('2d').getImageData(Math.floor(el.width/2),Math.floor(el.height/2),1,1).data));
      assert.ok(pixel[2]>pixel[0]+50&&pixel[2]>pixel[1]+50&&pixel[3]===255,'expected decoded blue source pixels, got '+pixel.join(','));};
    await assertBluePreview();
    if(w59){
      await page.locator('#audio59Review').click();
      await page.waitForFunction(()=>!document.querySelector('#audio59Apply').disabled,{},{timeout:20000});
      assert.match(await page.locator('#audio59Info').innerText(),/Raw trim: RMS/);
      try{await page.locator('#audio59Apply').click();}catch(error){throw Error('Reviewed gain input '+name+' '+width+': '+JSON.stringify({status:await page.locator('#status').textContent(),gain:await page.locator('#audioNormalizationValue').innerText(),disabled:await page.locator('#audio59Apply').isDisabled()}),{cause:error});}
      assert.notEqual(await page.locator('#audioNormalizationValue').innerText(),'Off');
      await page.locator('#undo').click();await page.waitForFunction(()=>!document.querySelector('#clipApplyAudio').matches(':disabled'));await assertBluePreview();
    }
    await page.locator('#clipFadeIn').fill('.5');await page.locator('#clipFadeOut').fill('.5');await page.locator('#clipMute').check();
    const verifyMutedClip=async()=>{
      assert.equal(await page.locator('#player').evaluate(el=>el.muted),true);
      assert.equal(await page.locator('#draftSave').isDisabled(),false);
    };
    // WebKit touch emulation repeatedly stalled acknowledging this click.
    // Require the actual trusted tap and the committed mute; do not retry.
    if(name==='WebKit'&&width===390&&w59)await verifyTouchActivation(page,'#clipApplyAudio',verifyMutedClip);
    else{await page.locator('#clipApplyAudio').click();await verifyMutedClip();}
    await page.locator('#clipMute').uncheck();await page.locator('#clipApplyAudio').click();
    await page.locator('#clipDetachAudio').click();
    assert.match(await page.locator('#audioTracks').innerText(),/Detached/);
    assert.equal(await page.locator('#clipMute').isChecked(),true);
    await page.locator('#audioFiles').setInputFiles(audio);
    await page.waitForFunction(()=>document.querySelectorAll('#audioTracks button').length===2&&!document.querySelector('#audioApplyTrack').matches(':disabled'));
    const clipReady=async()=>{try{await page.waitForFunction(()=>!document.querySelector('#clipApplyAudio').matches(':disabled'));}
       catch(error){const info=await page.evaluate(()=>{const v=document.querySelector('#player');return {status:document.querySelector('#status').textContent,ready:v.readyState,time:v.currentTime,seeking:v.seeking,editorDisabled:document.querySelector('#editor').disabled};});throw Error('Audio edit preview unavailable: '+JSON.stringify({engine:name,width,...info}),{cause:error});}};
    await clipReady();await assertBluePreview();
    // A muted clip keeps its picture: when an edit draws it again, and while it plays.
    {const lit=async n=>{await page.waitForTimeout(400);try{await assertBluePreview();}catch(error){throw Error('Muted clip, '+n+', '+name+' '+width+': '+error.message);}};
     assert.equal(await page.locator('#player').evaluate(v=>v.muted),true);
     for(const v of ['5','0'])await page.evaluate(v=>{const e=document.querySelector('#exposure');e.value=v;for(const t of ['input','change'])e.dispatchEvent(new Event(t,{bubbles:true}));},v);
     await lit('after a colour change');await page.evaluate(()=>document.querySelector('#play').click());await lit('playing');await page.evaluate(()=>document.querySelector('#play').click());await lit('stopped');
     await page.locator('#undo').click();await clipReady();await page.locator('#undo').click();await clipReady();}
    if(w59){
      await clipReady();await page.locator('#clipMute').uncheck();await page.locator('#clipApplyAudio').click();
      await page.locator('#audioTracks button').nth(1).click();
      await page.locator('#audio59Duck').click();await page.waitForFunction(()=>!document.querySelector('#audio59Apply').disabled,{},{timeout:20000});
      assert.match(await page.locator('#audio59Info').innerText(),/activity interval/);
      await page.locator('#audio59Discard').click();assert.equal(await page.locator('#audioKeyList li').count(),0);
      await page.locator('#clipMute').check();await page.locator('#clipApplyAudio').click();
    }
    await page.locator('#audioOffset').fill('0');await page.locator('#audioVolume').fill('40');await page.locator('#audioTrackFadeIn').fill('.25');await page.locator('#audioApplyTrack').click();
    await page.locator('#audioShowWave').click();
    await page.waitForFunction(()=>!document.querySelector('#audioWave').hidden,{},{timeout:20000});
    assert.ok(await page.locator('#audioWave').evaluate(el=>{
      const d=el.getContext('2d').getImageData(0,0,el.width,el.height).data;return d.some((v,i)=>i%4===3&&v>0);
    }),'actual decoded waveform pixels');
    const strips=page.locator('#visualAudioTracks button.visual-audio-strip');
    assert.equal(await strips.count(),2);
    const first=await strips.nth(1).locator('canvas').evaluate(el=>el.getContext('2d').getImageData(0,0,el.width,el.height).data.some((v,i)=>i%4===3&&v>0));
    assert.ok(first,'decoded waveform displayed in timeline');
    await strips.nth(1).focus();await strips.nth(1).press('Shift+ArrowRight');
    assert.equal(Number(await page.locator('#audioOffset').inputValue()),1);
    await page.locator('#undo').click();await clipReady();
    await page.locator('#audioTracks button').nth(1).click();
    assert.equal(Number(await page.locator('#audioOffset').inputValue()),0);
    await page.locator('#audioShowWave').click();await page.waitForFunction(()=>document.querySelector('#audioWaveStatus').textContent.includes('Cached'));
    await page.locator('#visualSnap').uncheck();
    const trim=page.locator('.audio-trim-start');await trim.scrollIntoViewIfNeeded();const box=await trim.boundingBox(),lane=await trim.locator('..').boundingBox();
    await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.down();await page.mouse.move(box.x+box.width/2+lane.width/12,box.y+box.height/2,{steps:5});await page.mouse.up();
    await page.waitForFunction(()=>Number(document.querySelector('#audioStart').value)>.3);
    await page.locator('#undo').click();await clipReady();
    await page.locator('#audioTracks button').nth(1).click();assert.equal(Number(await page.locator('#audioStart').inputValue()),0);
    await page.locator('#audioKeyTime').fill('0');await page.locator('#audioKeyGain').fill('50');await page.locator('#audioKeySet').click();
    await page.locator('#audioKeyTime').fill('4');await page.locator('#audioKeyGain').fill('100');await page.locator('#audioKeySet').click();
    assert.equal(await page.locator('#audioKeyList li').count(),2);
    await page.locator('#play').click();await page.waitForFunction(()=>document.querySelector('#play').textContent==='Pause');
    // A slow device shows the picture later than the sound, again and again.
    // The preview must keep both together, not stop after one correction.
    // Only the reported clock lags: the editor rejects a changed playbackRate.
    await page.locator('#player').evaluate(el=>{
      const native=Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype,'currentTime'),from=native.get.call(el);
      Object.defineProperty(el,'currentTime',{configurable:true,get(){const t=native.get.call(el);return t<from?t:from+(t-from)*.6;},set(v){native.set.call(el,v);}});
    });
    await page.waitForFunction(()=>document.querySelector('#player').currentTime>1.75);
    assert.equal(await page.locator('#player').evaluate(el=>el.paused),false,'slow preview keeps playing: '+await page.locator('#status').textContent());
    await page.locator('#player').evaluate(el=>{delete el.currentTime;});
    try{await page.waitForFunction(()=>document.querySelector('#audioMixMeter').value>.005,{},{timeout:10000});}
    catch(error){const info=await page.evaluate(()=>({mix:document.querySelector('#audioMixMeter').value,clip:document.querySelector('#audioClipMeter').value,status:document.querySelector('#status').textContent,time:document.querySelector('#player').currentTime,paused:document.querySelector('#player').paused,errors:document.querySelector('#player').error?.message}));throw Error('Audio meter did not indicate actual signal: '+JSON.stringify(info),{cause:error});}
    await page.locator('#play').click();assert.equal(await page.locator('#player').evaluate(el=>el.paused),true);
    assert.equal(await page.locator('#audioMixMeter').evaluate(el=>el.value),0);
    await page.locator('#audioRemoveTrack').click();assert.equal(await page.locator('#audioTracks button').count(),1);
    await page.locator('#undo').click();await page.waitForFunction(()=>document.querySelectorAll('#audioTracks button').length===2);
    await page.locator('#audioTracks button').nth(0).click();await page.locator('#audioCrossfadeSeconds').fill('2');await page.locator('#audioCrossfadeApply').click();
    await page.locator('#audioTracks button').nth(1).click();assert.equal(Number(await page.locator('#audioOffset').inputValue()),4);
    // Whole-source normalization and EQ are saved and used in the exported mix.
    await page.locator('#audioNormalize').click();
    await page.waitForFunction(()=>document.querySelector('#audioNormalizationValue').textContent!=='Off'&&!document.querySelector('#audioNormalize').disabled,{},{timeout:20000});
    await page.locator('#audioEQ').selectOption(w59?'dehum60':'low-cut');await page.locator('#audioCompress').check();await page.locator('#audioProcessApply').click();
    await page.locator('#draftSave').click();await page.locator('#draftDownload').waitFor();
    const [draftDownload]=await Promise.all([page.waitForEvent('download'),page.locator('#draftDownload').click()]);
    const draftPath=join(temp,'draft-'+name+'-'+width+'.json');await draftDownload.saveAs(draftPath);
    const saved=JSON.parse(await readFile(draftPath,'utf8'));assert.equal(saved.version,w59?46:10);
    assert.equal(saved.audioTracks[1].audio.eq,w59?'dehum60':'low-cut');assert.equal(saved.audioTracks[1].audio.compress,true);assert.ok(saved.audioTracks[1].audio.normalization>1);
    await page.locator('#draftOpen').setInputFiles(draftPath);
    await page.locator('#draftRelink').waitFor();await page.locator('#draftRelink').setInputFiles(video);
    await page.waitForFunction(()=>document.querySelector('#draftRelink').accept.startsWith('audio/'));
    await page.locator('#draftRelink').setInputFiles(audio);
    await page.locator('#draftConfirm').check();await page.locator('#draftRestore').click();
    await page.waitForFunction(()=>document.querySelectorAll('#audioTracks button').length===2&&!document.querySelector('#clipApplyAudio').matches(':disabled'));
    await page.locator('#audioTracks button').nth(1).click();assert.equal(await page.locator('#audioEQ').inputValue(),w59?'dehum60':'low-cut');assert.equal(await page.locator('#audioCompress').isChecked(),true);
    await page.locator('#files').setInputFiles(second);
    try{await page.waitForFunction(()=>document.querySelectorAll('#clips li').length===2&&!document.querySelector('#editor').disabled);}
    catch(error){
      const evidence=await page.evaluate(()=>({status:document.querySelector('#status')?.textContent,clips:document.querySelectorAll('#clips li').length,editorDisabled:document.querySelector('#editor')?.disabled,player:{ready:document.querySelector('#player')?.readyState,time:document.querySelector('#player')?.currentTime,seeking:document.querySelector('#player')?.seeking,error:document.querySelector('#player')?.error?.code}}));
      console.error('SECOND CLIP AFTER DRAFT RESTORE',name,width,JSON.stringify(evidence));throw error;
    }
    await ensureEditedExport80(page);
    if(await page.locator('#export').isEnabled()){
      await (width===390?page.locator('#export').tap():page.locator('#export').click());
      await waitEditedExport80(page);
      const [videoDownload]=await Promise.all([page.waitForEvent('download'),page.locator('#download').click()]);
      const exported=join(temp,'export-'+name+'-'+width+'.'+videoDownload.suggestedFilename().split('.').pop());await videoDownload.saveAs(exported);
      const decoded=spawnSync('ffmpeg',['-nostdin','-loglevel','error','-ss','4.5','-i',exported,'-t','1','-vn','-ac','1','-ar','8000','-f','f32le','pipe:1'],{maxBuffer:1024*1024});
      assert.equal(decoded.status,0,decoded.stderr.toString());assert.ok(decoded.stdout.length>16000,'audio stream decoded');
      const spectrum=f=>{let re=0,im=0,n=decoded.stdout.length/4;for(let i=0;i<n;i++){const v=decoded.stdout.readFloatLE(i*4),a=2*Math.PI*f*i/8000;re+=v*Math.cos(a);im+=v*Math.sin(a);}return Math.hypot(re,im)/n;};
      assert.ok(spectrum(440)>.002,'detached source audible during crossfade');assert.ok(spectrum(660)>.001,'independent source audible during crossfade');
      const later=spawnSync('ffmpeg',['-nostdin','-loglevel','error','-ss','6.4','-i',exported,'-t','1','-vn','-ac','1','-ar','8000','-f','f32le','pipe:1'],{maxBuffer:1024*1024});
      assert.equal(later.status,0,later.stderr.toString());assert.ok(later.stdout.length>16000);let re=0,im=0;const n=later.stdout.length/4;
      for(let i=0;i<n;i++){const v=later.stdout.readFloatLE(i*4),a=2*Math.PI*880*i/8000;re+=v*Math.cos(a);im+=v*Math.sin(a);}
      assert.ok(Math.hypot(re,im)/n>.005,'second video audio survives sequence cut');
      console.log('PASS',name,width,'decoded crossfade + second clip audio');
    }else console.log('SKIP',name,width,'audio export capability unavailable');
    // Silent video clip with imported soundtrack must not try to decode a
    // nonexistent embedded audio stream with OfflineAudioContext.
    page.once('dialog',dialog=>dialog.accept());await page.locator('#clear').click();
    await page.locator('#files').setInputFiles(silent);await page.waitForFunction(()=>!document.querySelector('#clipApplyAudio').matches(':disabled'));
    await page.locator('#audioFiles').setInputFiles(audio);
    await page.waitForFunction(()=>document.querySelectorAll('#audioTracks button').length===1&&!document.querySelector('#audioApplyTrack').matches(':disabled'));
    // W70: assigning the independent soundtrack to a bin must not change
    // the export capability or lose the soundtrack from the encoded file.
    if(await page.locator('#export').isDisabled()||await page.locator('#exportEngine52').inputValue()==='offline-audio'){
      await page.locator('#clipMute').check();await page.locator('#clipApplyAudio').click();
      await ensureEditedExport80(page);
    }
    const soundtrackExportAvailable=await page.locator('#export').isEnabled();
    await page.locator('#mediaPanel61 summary').click();
    await page.locator('#mediaSearch61').fill('tone.wav');
    await page.locator('#mediaBinName61').fill('Music');
    assert.doesNotMatch(await page.locator('#mediaDetail61').innerText(),/Bin: Music/);
    const binCommitted=async()=>assert.match(await page.locator('#mediaDetail61').innerText(),/Bin: Music/);
    if(width===390)await verifyTouchActivation(page,'#mediaBinApply61',binCommitted);
    else{await page.locator('#mediaBinApply61').press('Enter');await binCommitted();}
    assert.equal(await page.locator('#export').isEnabled(),soundtrackExportAvailable);
    if(soundtrackExportAvailable){
      await (width===390?page.locator('#export').tap():page.locator('#export').click());await waitEditedExport80(page);
      const [soundtrack]=await Promise.all([page.waitForEvent('download'),page.locator('#download').click()]);
      const path=join(temp,'silent-with-audio-'+name+'-'+width+'.'+soundtrack.suggestedFilename().split('.').pop());await soundtrack.saveAs(path);
      const pcm=spawnSync('ffmpeg',['-nostdin','-loglevel','error','-ss','0.5','-i',path,'-t','1','-vn','-ac','1','-ar','8000','-f','f32le','pipe:1'],{maxBuffer:1024*1024});
      assert.equal(pcm.status,0,pcm.stderr.toString());assert.ok(pcm.stdout.length>=16000);
      let sum=0;for(let i=0;i<pcm.stdout.length;i+=4)sum+=pcm.stdout.readFloatLE(i)**2;
      assert.ok(Math.sqrt(sum/(pcm.stdout.length/4))>.005,'independent soundtrack in Music bin audible despite silent native video');
    }else console.log('SKIP',name,width,'W70 independent soundtrack export unavailable');
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));assert.deepEqual(errors,[]);
    console.log('PASS',name,width,'audio controls, local waveform strips, preview meters, undo and draft restore');
    await page.close();
   }
  }catch(error){if(activePage&&!activePage.isClosed())console.error('STALL EVIDENCE',await stallEvidence(activePage,['status']));throw error;}
  finally{await browser.close();}
 }
}finally{if(server.listening)await new Promise(resolve=>server.close(resolve));await rm(temp,{recursive:true,force:true});}
