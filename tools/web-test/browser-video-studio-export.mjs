// Opt-in actual browser export acceptance, using synthetic local media only.
// Requires installed Playwright Chromium/WebKit plus ffmpeg/ffprobe.
// Failure or missing prerequisites is NOT a release pass.
import assert from 'node:assert/strict';
import {ensureEditedExport80,waitEditedExport80} from './video-browser-export-fallback.mjs';
import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';

const require=createRequire(import.meta.url);
const {chromium,webkit}=require('playwright');
const temp=await mkdtemp(join(tmpdir(),'sarah-export-fixture-'));
const input=join(temp,'fixture.mp4');
const assets=new Map([
  ['/video-studio.html','text/html; charset=utf-8'],
  ['/video-studio.css','text/css; charset=utf-8'],
  ['/video-studio.mjs','text/javascript; charset=utf-8'],
  ['/video-export-verify.mjs','text/javascript; charset=utf-8'],
  ['/video-offline-export.mjs','text/javascript; charset=utf-8'],
  ['/video-editor-core.mjs','text/javascript; charset=utf-8'],
  ['/video-turn-reverse.mjs','text/javascript; charset=utf-8'],['/video-effects.mjs','text/javascript; charset=utf-8'],['/video-text-styles.mjs','text/javascript; charset=utf-8'],['/video-cover.mjs','text/javascript; charset=utf-8'],['/video-templates.mjs','text/javascript; charset=utf-8'],['/video-overlay.mjs','text/javascript; charset=utf-8'],['/video-aac.mjs','text/javascript; charset=utf-8'],['/video-voice.mjs','text/javascript; charset=utf-8'],['/video-sounds.mjs','text/javascript; charset=utf-8'],
  ['/video-draft.mjs','text/javascript; charset=utf-8'],
  ['/video-autosave.mjs','text/javascript; charset=utf-8'],
  ['/video-draft-fingerprint.mjs','text/javascript; charset=utf-8'],
  ['/video-grade-advanced.mjs','text/javascript; charset=utf-8'],
  ['/video-grade-preview.mjs','text/javascript; charset=utf-8'],
  ['/video-grade-worker.mjs','text/javascript; charset=utf-8'],
  ['/video-auto-edit.mjs','text/javascript; charset=utf-8'],
  ['/video-auto-edit-apply.mjs','text/javascript; charset=utf-8'],
  ['/video-auto-edit-sampler.mjs','text/javascript; charset=utf-8']
]);
const server=createServer(async(req,res)=>{
  req.url=req.url.split('?')[0];
  if(req.method!=='GET'||!assets.has(req.url)){res.writeHead(404).end();return;}
  try{
    const body=await readFile(new URL('../../web'+req.url,import.meta.url));
    res.writeHead(200,{'Content-Type':assets.get(req.url),'Cache-Control':'no-store'}).end(body);
  }catch{res.writeHead(500).end();}
});
function run(cmd,args){
  const r=spawnSync(cmd,args,{maxBuffer:8*1024*1024,timeout:30000});
  if(r.error||r.status!==0)throw new Error(cmd+' failed: '+(r.error?.message||r.stderr?.toString().slice(-1500)));
  return r;
}
const ff=(args)=>run('ffmpeg',['-nostdin','-hide_banner','-threads','1',...args]);
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
function verifyDecoded(path,duration,startColorTime,endColorTime,muted=false){
  const meta=JSON.parse(run('ffprobe',['-v','error','-show_streams','-show_format','-of','json',path]).stdout.toString());
  const video=meta.streams.find(s=>s.codec_type==='video'),audio=meta.streams.find(s=>s.codec_type==='audio');
  assert.ok(video&&audio,'decoded video and audio streams required');
  assert.equal(video.width,320);assert.equal(video.height,180);
  assert.ok(Math.abs(Number(meta.format.duration)-duration)<=.25,'output duration tolerance');
  const color=t=>ff(['-v','error','-ss',String(t),'-i',path,'-frames:v','1','-vf','scale=1:1','-pix_fmt','rgb24','-f','rawvideo','pipe:1']).stdout;
  const red=color(startColorTime),blue=color(endColorTime);
  assert.equal(red.length,3);assert.equal(blue.length,3);
  assert.ok(red[0]>red[2]+80&&red[0]>red[1]+80,'first sample must be red');
  assert.ok(blue[2]>blue[0]+80&&blue[2]>blue[1]+80,'last sample must be blue');
  const volume=ff(['-i',path,'-vn','-af','volumedetect','-f','null','-']).stderr.toString();
  const peak=Number(volume.match(/max_volume:\s*(-?[\d.]+) dB/)?.[1]);
  assert.ok(Number.isFinite(peak),'decoded audio peak required');
  assert.ok(muted?peak<=-60:peak>-35&&peak<=0,'audio level '+peak+' dB');
}
let failed=0;
try{
  ff(['-loglevel','error','-filter_complex_threads','1',
    '-f','lavfi','-i','color=c=red:s=320x180:r=30:d=1.5',
    '-f','lavfi','-i','color=c=blue:s=320x180:r=30:d=1.5',
    '-f','lavfi','-i','sine=frequency=440:sample_rate=48000:duration=3',
    '-filter_complex','[0:v][1:v]concat=n=2:v=1:a=0[v]',
    '-map','[v]','-map','2:a','-c:v','libx264','-threads','1','-pix_fmt','yuv420p','-c:a','aac','-movflags','+faststart','-y',input]);
  verifyDecoded(input,3,.25,2.75);
  const originalHash=sha(await readFile(input));
  console.log('PASS synthetic source fixture (video colours, duration, audio)');
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  const origin='http://127.0.0.1:'+server.address().port;
  for(const [name,engine] of [['Chromium',chromium],['WebKit',webkit]]){
    let browser,page;
    try{
      browser=await engine.launch({headless:process.env.VIDEO_NATIVE_HEADED!=='1'});
      page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,acceptDownloads:true});
      page.setDefaultTimeout(20000);
      const errors=[];page.on('pageerror',e=>errors.push(e.message));
      await page.route('**/*',route=>(route.request().url().startsWith(origin+'/')||route.request().url().startsWith('blob:'+origin+'/'))?route.continue():route.abort());
      await page.goto(origin+'/video-studio.html?studio=current',{waitUntil:'load'});
      await page.locator('#files').setInputFiles(input);
      await page.getByRole('button',{name:'Save original',exact:true}).click();
      await page.locator('#result').waitFor({state:'visible'});
      assert.match(await page.locator('#result-details').innerText(),/metadata retained/);
      async function downloadTo(stem){
        const event=page.waitForEvent('download');
        await page.locator('#download').click();
        const download=await event;
        const filename=download.suggestedFilename();
        assert.match(filename,/^sarah-video-(original|edited)\.(mp4|webm)$/,'expected generated filename');
        const path=join(temp,stem+'-'+filename);
        await download.saveAs(path);return path;
      }
      const copy=await downloadTo(name+'-original');
      assert.equal(sha(await readFile(copy)),originalHash,'original bytes must match');
      // Actual editor advanced colour: selectively neutralize red, keep blue at
      // the next seek, stay playable and exportable, then reset.
      const centre=()=>page.locator('#preview').evaluate(el=>{
        const ctx=el.getContext('2d');return Array.from(ctx.getImageData(Math.floor(el.width/2),Math.floor(el.height/2),1,1).data);
      });
      const originalRed=await centre();
      assert.ok(originalRed[0]>originalRed[1]+80&&originalRed[0]>originalRed[2]+80,'source preview should be red initially');
      await page.locator('#advancedTab').click();
      await page.locator('#advancedBand').selectOption('red');
      await page.locator('#advancedSaturation').evaluate(el=>{el.value='-100';for(const t of ['input','change'])el.dispatchEvent(new Event(t,{bubbles:true}));});
      const ready=async()=>{await page.waitForFunction(()=>!document.querySelector('#preview').hidden&&!document.querySelector('#play').disabled&&document.querySelector('#advancedStatus').textContent.startsWith('These colours are saved'));await page.waitForTimeout(700);};
      await ready();
      const neutralRed=await centre();
      // Native YUV/colour management can decode the nominal red as a
      // slightly orange or magenta red. The documented neighboring hue
      // weights blend smoothly, so assert the actual mathematical target,
      // instead of assuming every decoder produced exactly hue zero.
      const [r,g,b]=originalRed,chroma=r-Math.min(g,b),hue=60*(g-b)/chroma;
      assert.ok(Math.abs(hue)<=15,'fixture must be inside the central red band: '+hue);
      const t=Math.abs(hue)/(hue<0?45:30),retained=t*t*(3-2*t),mid=(r+Math.min(g,b))/2;
      const expected=originalRed.slice(0,3).map(v=>Math.round(mid+(v-mid)*retained));
      assert.ok(neutralRed.slice(0,3).every((v,i)=>Math.abs(v-expected[i])<=5)&&neutralRed[3]===255,
        'red band saturation must match smooth hue weighting: '+JSON.stringify({source:originalRed,graded:neutralRed,expected}));
      assert.ok(Math.max(...neutralRed.slice(0,3))-Math.min(...neutralRed.slice(0,3))<=chroma*.5+5,'red band must substantially desaturate source');
      assert.equal(await page.locator('#playProject').isEnabled(),true,'a project with advanced colours plays');
      // Offered exactly where the browser can render picture by picture.
      const exact=await page.evaluate(()=>[window.VideoEncoder,window.VideoFrame,window.AudioEncoder,window.AudioData].every(x=>typeof x==='function'));
      if(exact)await page.waitForFunction(()=>!document.querySelector('#export').disabled||/recording format is unavailable/.test(document.querySelector('#exportHint').textContent),null,{timeout:15000});
      else{assert.equal(await page.locator('#export').isDisabled(),true);assert.match(await page.locator('#exportHint').textContent(),/Advanced colours need exact rendering|recording format is unavailable/);}
      await page.locator('#seek').evaluate(el=>{el.value='2';el.dispatchEvent(new Event('input',{bubbles:true}));});
      await page.waitForFunction(()=>{const v=document.querySelector('#player');return v.paused&&!v.seeking&&Math.abs(v.currentTime-2)<.05;});
      await ready();
      const gradedBlue=await centre();assert.ok(gradedBlue[2]>gradedBlue[0]+80&&gradedBlue[2]>gradedBlue[1]+80,'red-band grade leaves blue decoded pixels saturated');
      await page.locator('#resetAdvanced').click();
      await page.waitForFunction(()=>!document.querySelector('#preview').hidden&&!document.querySelector('#play').disabled&&!document.querySelector('#export').disabled);
      await page.locator('[data-panel="editor"]').click();
      await page.locator('#seek').evaluate(el=>{el.value='0';el.dispatchEvent(new Event('input',{bubbles:true}));});
      await page.waitForFunction(()=>{const v=document.querySelector('#player');return v.paused&&!v.seeking&&v.currentTime<.05;});

      // Reversible slow/fast speed. Exact project-time seek still
      // maps to original source coordinates.
      await page.locator('#clipSpeed').selectOption('0.5');
      assert.equal(await page.locator('#export').isEnabled(),await page.evaluate(()=>typeof HTMLCanvasElement.prototype.captureStream==='function'&&typeof window.MediaRecorder?.isTypeSupported==='function'&&['video/mp4','video/webm'].some(t=>MediaRecorder.isTypeSupported(t))),'a steady speed exports wherever the browser can record');
      assert.equal(Number(await page.locator('#projectSeek').getAttribute('max')),6);
      await page.locator('#play').click();
      await page.waitForFunction(()=>{const v=document.querySelector('#player');return !v.paused&&v.playbackRate===.5&&v.currentTime>.15;});
      await page.locator('#play').click();
      await page.locator('#clipSpeed').selectOption('2');
      assert.equal(Number(await page.locator('#projectSeek').getAttribute('max')),1.5);
      await page.locator('#projectSeek').evaluate(el=>{el.value='.75';el.dispatchEvent(new Event('change',{bubbles:true}));});
      await page.waitForFunction(()=>{const v=document.querySelector('#player');return !v.seeking&&Math.abs(v.currentTime-1.5)<.05&&!document.querySelector('#editor').disabled;});
      await page.locator('#clipSpeed').selectOption('1');
      await page.getByRole('button',{name:'Save original',exact:true}).waitFor({state:'visible'});
      assert.equal(await page.locator('#export').isEnabled(),true);
      // Portrait output must fit the landscape source without cropping, not
      // silently choose unchanged copy, and undo must restore original.
      await page.locator('#projectAspect').selectOption('9:16');
      await page.waitForFunction(()=>document.querySelector('#preview').width===180&&document.querySelector('#preview').height===320);
      await ensureEditedExport80(page);await page.locator('#export').click();await waitEditedExport80(page);
      const portrait=await downloadTo(name+'-portrait');
      const meta=JSON.parse(run('ffprobe',['-v','error','-show_streams','-show_format','-of','json',portrait]).stdout.toString());
      const pv=meta.streams.find(s=>s.codec_type==='video');
      assert.equal(pv.width,180);assert.equal(pv.height,320);
      assert.ok(meta.streams.some(s=>s.codec_type==='audio'));
      assert.ok(Math.abs(Number(meta.format.duration)-3)<=.25);
      const sample=(x,y,t)=>ff(['-v','error','-ss',String(t),'-i',portrait,'-frames:v','1','-vf','crop=8:8:'+x+':'+y+',scale=1:1','-pix_fmt','rgb24','-f','rawvideo','pipe:1']).stdout;
      const padding=sample(80,8,.5),red=sample(80,150,.5),blue=sample(80,150,2.5);
      assert.ok(padding.every(v=>v<25),'black letterbox required');
      assert.ok(red[0]>red[2]+80&&blue[2]>blue[0]+80,'source colours preserved in fitted image: '+JSON.stringify({red:[...red],blue:[...blue],frames:pv.nb_frames}));
      if(await page.locator('#exportEngine52').inputValue()==='offline-audio'){
        await page.locator('#exportEngine52').selectOption('realtime');
        await page.locator('#exportMode51').selectOption('auto');
        await page.locator('#exportFormat51').selectOption('auto');
        await page.locator('#exportProfile').selectOption('standard');
      }
      await page.locator('#undo').click();
      await page.getByRole('button',{name:'Save original',exact:true}).waitFor({state:'visible'});
      assert.equal(await page.locator('#projectAspect').inputValue(),'source');
      // Split the source, scrub across the project boundary, then preview
      // all clips. This is distinct from the edited export acceptance below.
      await page.locator('#seek').evaluate(el=>{el.value='1.5';el.dispatchEvent(new Event('input',{bubbles:true}));});
      await page.waitForFunction(()=>{const v=document.querySelector('#player');return !v.seeking&&Math.abs(v.currentTime-1.5)<.05;});
      await page.locator('#split').click();
      await page.waitForFunction(()=>document.querySelectorAll('#clips li').length===2&&!document.querySelector('#projectSeek').disabled);
      await page.locator('#projectSeek').evaluate(el=>{el.value='2';el.dispatchEvent(new Event('change',{bubbles:true}));});
      await page.waitForFunction(()=>{const v=document.querySelector('#player');return !v.seeking&&Math.abs(v.currentTime-2)<.05&&document.querySelectorAll('#clips button')[1]?.getAttribute('aria-pressed')==='true';});
      await page.getByRole('button',{name:'Play all',exact:true}).click();
      await page.waitForFunction(()=>document.querySelector('#status').textContent==='Project preview finished.',{},{timeout:20000});
      assert.equal(await page.locator('#projectTime').innerText(),'0:03 / 0:03');
      await page.locator('#undo').click();
      await page.waitForFunction(()=>document.querySelectorAll('#clips li').length===1&&!document.querySelector('#export').disabled);
      // Slip a trimmed red source window to the blue section, without
      // extending its timeline duration. Duplicate the edit, not the file.
      // Verify decoded preview, independent timeline entries and Undo.
      await page.locator('#start').fill('0.25');await page.locator('#end').fill('1.25');
      await page.locator('#trim').click();
      await page.locator('#seek').evaluate(el=>{el.value='.75';el.dispatchEvent(new Event('input',{bubbles:true}));});
      await page.waitForFunction(()=>{const v=document.querySelector('#player');return v.paused&&!v.seeking&&Math.abs(v.currentTime-.75)<.05;});
      const slippedRange='Source range: 1.750–2.750 sec · timeline duration 1.000 sec';
      assert.equal(Number(await page.locator('#projectSeek').getAttribute('max')),1);
      const trimmedRed=await centre();assert.ok(trimmedRed[0]>trimmedRed[1]+80&&trimmedRed[0]>trimmedRed[2]+80,'trimmed source preview is red');
      await page.locator('#slipStart').fill('1.75');await page.locator('#applySlip').click();
      await page.waitForFunction(()=>{const v=document.querySelector('#player');return !document.querySelector('#editor').disabled&&v.paused&&!v.seeking&&Math.abs(v.currentTime-1.75)<.05;});
      assert.equal(await page.locator('#slipRange').innerText(),slippedRange);
      assert.equal(Number(await page.locator('#projectSeek').getAttribute('max')),1);
      const slippedBlue=await centre();assert.ok(slippedBlue[2]>slippedBlue[0]+80&&slippedBlue[2]>slippedBlue[1]+80,'slipped source preview is blue');
      await page.locator('#duplicateClip').click();
      await page.waitForFunction(()=>document.querySelectorAll('#clips li').length===2&&!document.querySelector('#editor').disabled&&document.querySelectorAll('#clips button')[1]?.getAttribute('aria-pressed')==='true');
      assert.equal(Number(await page.locator('#projectSeek').getAttribute('max')),2);
      assert.equal(await page.locator('#slipRange').innerText(),slippedRange);
      assert.equal(await page.locator('#export').isEnabled(),await page.evaluate(()=>!!(window.AudioContext||window.webkitAudioContext)&&typeof HTMLCanvasElement.prototype.captureStream==='function'&&typeof window.MediaRecorder?.isTypeSupported==='function'&&['video/mp4','video/mp4;codecs=avc1.42001F,mp4a.40.2','video/webm;codecs=vp8,opus','video/webm'].some(t=>MediaRecorder.isTypeSupported(t))),'multi-clip export follows encoder capabilities');
      await page.locator('#undo').click();
      await page.waitForFunction(()=>document.querySelectorAll('#clips li').length===1&&!document.querySelector('#editor').disabled);
      assert.equal(await page.locator('#slipRange').innerText(),slippedRange);
      await page.locator('#undo').click();
      await page.waitForFunction(()=>!document.querySelector('#editor').disabled);
      assert.equal(await page.locator('#slipStart').inputValue(),'0.25');
      assert.equal(Number(await page.locator('#projectSeek').getAttribute('max')),1);
      await page.locator('#undo').click();
      await page.waitForFunction(()=>!document.querySelector('#editor').disabled&&!document.querySelector('#export').disabled);
      assert.equal(await page.locator('#slipStart').isDisabled(),true,'full source cannot slip');
      await page.locator('#start').fill('0.5');await page.locator('#end').fill('2.5');
      await page.locator('#trim').click();
      await page.locator('#result').waitFor({state:'hidden'});
      await ensureEditedExport80(page);await page.locator('#export').click();await waitEditedExport80(page);
      const edited=await downloadTo(name+'-edited');
      verifyDecoded(edited,2,.75,1.25);
      await page.locator('#volume').evaluate(el=>{el.value='0';el.dispatchEvent(new Event('change',{bubbles:true}));});
      await page.locator('#result').waitFor({state:'hidden'});
      await ensureEditedExport80(page);await page.locator('#export').click();await waitEditedExport80(page);
      const muted=await downloadTo(name+'-muted');
      verifyDecoded(muted,2,.75,1.25,true);
      assert.equal(sha(await readFile(input)),originalHash,'source file must remain unchanged');
      assert.deepEqual(errors,[]);
      console.log('PASS',name,'original byte copy, trim, video color samples, audio and mute');
    }catch(e){failed++;console.error('FAIL',name,e.message);}
    finally{await page?.close();await browser?.close();}
  }
}finally{
  if(server.listening)await new Promise(resolve=>server.close(resolve));
  await rm(temp,{recursive:true,force:true});
}
if(failed)process.exitCode=1;
