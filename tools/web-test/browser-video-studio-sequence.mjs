// Opt-in real-browser acceptance for the INTERNAL (not publicly enabled)
// sequence recorder. Only generated media and a localhost test-only module
// bridge are used. --oracle-only calibrates the FFmpeg checks; it is NOT a
// browser or release pass. The default run requires both Chromium and WebKit.
// Owner decision, 25 Dec 2026: WebKit uses the production export route, where
// a recording that cannot keep up is re-rendered exactly or refused. The plain
// case presses the real Export button of the unmodified editor. Since W90 the
// button accepts steady clip speeds, so --speed presses it in both engines. In
// the plain case Chromium still has to pass the recorder itself. All files go through the same
// verifySequence checks. A WebKit pass is NOT proof of native Safari real-time
// recording: that is UNVERIFIED.
import {logExportPath82} from './video-browser-export-fallback.mjs';
import {selectedEngines} from './video-browser-engines.mjs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';

const temp=await mkdtemp(join(tmpdir(),'sarah-sequence-'));
const landscape=join(temp,'red-landscape.mp4'),portrait=join(temp,'blue-portrait.mp4');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const sourceRoot=new URL('../../web/',import.meta.url);
const args=process.argv.slice(2),oracleOnly=args.includes('--oracle-only'),speedCase=args.includes('--speed');
const ranges=speedCase?[[.25,1,.5],[.25,3.25,2]]:[[.25,1.75,1],[.25,1.75,1]];
function run(cmd,args){
  const r=spawnSync(cmd,args,{maxBuffer:12*1024*1024,timeout:30000});
  if(r.error||r.status!==0)throw new Error(cmd+' failed: '+(r.error?.message||r.stderr?.toString().slice(-1500)));
  return r.stdout;
}
const ff=args=>run('ffmpeg',['-nostdin','-hide_banner','-threads','1',...args]);
const probe=(path,args)=>JSON.parse(run('ffprobe',['-v','error',...args,'-of','json',path]).toString());

function verifySequence(path){
  const meta=probe(path,['-show_streams','-show_format']);
  const video=meta.streams.find(s=>s.codec_type==='video'),audio=meta.streams.find(s=>s.codec_type==='audio');
  assert.ok(video&&audio,'video and audio streams required');
  assert.equal(video.width,320);assert.equal(video.height,180);
  assert.ok(Math.abs(Number(meta.format.duration)-3)<=.25,'three-second output duration');
  // Decode every frame at its original cadence. Compare frame timestamps,
  // central color and the order/location of the single expected hard cut.
  const {frames}=probe(path,['-select_streams','v:0','-show_frames','-show_entries','frame=best_effort_timestamp_time']);
  const pixels=ff(['-v','error','-i',path,'-map','0:v:0','-vf','crop=8:8:156:86,scale=1:1','-fps_mode','passthrough','-pix_fmt','rgb24','-f','rawvideo','pipe:1']);
  assert.ok(frames.length>=60,'at least 20 decoded frames/sec on average, actually '+frames.length+' frames');
  assert.equal(pixels.length,frames.length*3,'frame timestamp/color count matches');
  const times=frames.map(f=>Number(f.best_effort_timestamp_time));assert.ok(times.every(Number.isFinite),'finite frame timestamps');
  const first=times[0];assert.ok(Math.abs(first)<=.15,'video starts near zero');
  let cut=null;
  for(let i=0;i<times.length;i++){
    if(i)assert.ok(times[i]>times[i-1]&&times[i]-times[i-1]<=.15,'frame timestamp order/gap');
    const [r,g,b]=pixels.subarray(i*3,i*3+3);
    const red=r>g+70&&r>b+70,blue=b>g+70&&b>r+70;
    assert.ok(red||blue,'unexpected frame colour at '+times[i]);
    if(blue&&cut===null)cut=times[i]-first;
    if(red)assert.equal(cut,null,'red frame after transition');
  }
  assert.ok(cut!==null&&Math.abs(cut-1.5)<=.2,'cut expected near 1.5 seconds, got '+cut);
  assert.ok(times.at(-1)-first>=2.7,'video reaches final segment');
  // Each speed fixture contains a white visual cue at a different SOURCE
  // time. Verify the cues arrive at their mapped PROJECT times rather than
  // merely accepting two solid-color clips of the right total duration.
  let cues=[];
  if(speedCase){
    const marks=ff(['-v','error','-i',path,'-map','0:v:0','-vf','crop=6:6:157:42,scale=1:1','-fps_mode','passthrough','-pix_fmt','rgb24','-f','rawvideo','pipe:1']);
    assert.equal(marks.length,times.length*3,'marker frame count');
    for(const [lo,hi,expected] of [[0,cut,.8],[cut,3,2.25]]){
      const indexes=times.map((v,i)=>({t:v-first,i})).filter(x=>x.t>=lo&&x.t<hi);
      const white=i=>marks.subarray(i*3,i*3+3).every(v=>v>180);
      assert.ok(indexes.length&&!white(indexes[0].i),'marker initially absent');
      const mark=indexes.find(x=>white(x.i));
      assert.ok(mark&&Math.abs(mark.t-expected)<=.2,'speed marker timing expected '+expected+', got '+mark?.t);
      assert.ok(indexes.filter(x=>x.t>mark.t+.15).every(x=>white(x.i)),'marker stays visible through clip');
      cues.push(mark.t);
    }
  }
  const pad=ff(['-v','error','-ss','2.2','-i',path,'-frames:v','1','-vf','crop=8:8:8:86,scale=1:1','-pix_fmt','rgb24','-f','rawvideo','pipe:1']);
  assert.equal(pad.length,3);assert.ok(pad.every(v=>v<25),'portrait fit has black side padding');
  // Decode audio; compare calibrated gain and distinct frequencies in interior
  // windows and require audible output through the transition. These are
  // bounded synthetic checks, not a proof of perfect audio/video fidelity.
  const pcm=ff(['-v','error','-i',path,'-map','0:a:0','-ac','1','-ar','48000','-f','f32le','pipe:1']);
  assert.ok(pcm.length%4===0&&pcm.length>=48000*4*2.7,'decoded audio duration');
  const window=(a,b)=>{
    const lo=Math.round(a*48000),hi=Math.round(b*48000);assert.ok(hi*4<=pcm.length,'audio window exists');
    let sum=0,cross=0,prev=0;
    for(let i=lo;i<hi;i++){const x=pcm.readFloatLE(i*4);assert.ok(Number.isFinite(x),'finite audio sample');sum+=x*x;if(i>lo&&prev<=0&&x>0)cross++;prev=x;}
    return {db:20*Math.log10(Math.sqrt(sum/(hi-lo))),hz:cross/((hi-lo)/48000)};
  };
  const a=window(.3,1.2),b=window(1.8,2.7);
  assert.ok(a.db>-35&&a.db<0,'first clip audible');
  assert.ok(a.db-b.db>=8&&a.db-b.db<=16,'second clip attenuated by gain, got '+(a.db-b.db));
  assert.ok(Math.abs(a.hz-440)<40&&Math.abs(b.hz-880)<40,'audio frequency/order');
  for(const t of [1.3,1.4,1.5,1.6,1.7])assert.ok(window(t,t+.1).db>-48,'no silent transition window at '+t);
  return {frames:frames.length,cut,firstDb:a.db,secondDb:b.db,firstHz:a.hz,secondHz:b.hz,...(speedCase?{cues}:{})};
}

function generate(path,colour,size,hz,duration=2,cue){
  ff(['-loglevel','error','-f','lavfi','-i','color=c='+colour+':s='+size+':r=30:d='+duration,
    '-f','lavfi','-i','sine=frequency='+hz+':sample_rate=48000:duration='+duration,
    ...(cue===undefined?[]:['-vf',`drawbox=x=iw/2-12:y=ih/4-12:w=24:h=24:color=white:t=fill:enable='gte(t,${cue})'`]),
    '-c:v','libx264','-threads','1','-pix_fmt','yuv420p','-c:a','aac','-movflags','+faststart','-y',path]);
}
function speedCalibration(path,{badPitch=false,badMarker=false}={}){
  const v0='[0:v]trim=start=0.25:end=1,setpts=(PTS-STARTPTS)/0.5,fps=30'+(badMarker?',drawbox=x=iw/2-12:y=ih/4-12:w=24:h=24:color=white:t=fill':'')+'[a]';
  const v1='[1:v]trim=start=0.25:end=3.25,setpts=(PTS-STARTPTS)/2,fps=30,scale=102:180,pad=320:180:109:0,setsar=1[b]';
  const a0='[0:a]atrim=start=0.25:end=1,asetpts=PTS-STARTPTS,'+(badPitch?'asetrate=24000,aresample=48000':'atempo=0.5')+'[x]';
  const a1='[1:a]atrim=start=0.25:end=3.25,asetpts=PTS-STARTPTS,atempo=2,volume=0.25[y]';
  ff(['-loglevel','error','-filter_complex_threads','1','-i',landscape,'-i',portrait,
    '-filter_complex',[v0,v1,a0,a1,'[a][x][b][y]concat=n=2:v=1:a=1[v][o]'].join(';'),'-map','[v]','-map','[o]','-c:v','libx264','-threads','1','-pix_fmt','yuv420p','-c:a','aac','-y',path]);
}
function calibration(path,{gain=.25,reverse=false,wrongCut=false}={}){
  const aEnd=wrongCut?1.25:1.75,bEnd=wrongCut?2.25:1.75;
  // wrongCut uses a longer, padded second segment while total duration stays 3s.
  const extra=wrongCut?',tpad=stop_mode=clone:stop_duration=0.25':'';
  const audioExtra=wrongCut?',apad=pad_dur=0.25':'';
  const v0='[0:v]trim=start=0.25:end='+aEnd+',setpts=PTS-STARTPTS[a]';
  const v1='[1:v]trim=start=0.25:end='+bEnd+',setpts=PTS-STARTPTS,scale=102:180,pad=320:180:109:0,setsar=1'+extra+'[b]';
  const a0='[0:a]atrim=start=0.25:end='+aEnd+',asetpts=PTS-STARTPTS[x]';
  const a1='[1:a]atrim=start=0.25:end='+bEnd+',asetpts=PTS-STARTPTS,volume='+gain+audioExtra+'[y]';
  const concat=(reverse?'[b][y][a][x]':'[a][x][b][y]')+'concat=n=2:v=1:a=1[v][o]';
  ff(['-loglevel','error','-filter_complex_threads','1','-i',landscape,'-i',portrait,
    '-filter_complex',[v0,v1,a0,a1,concat].join(';'),'-map','[v]','-map','[o]','-c:v','libx264','-threads','1','-pix_fmt','yuv420p','-c:a','aac','-y',path]);
}

// The bridge is appended ONLY to the loopback server's copy of the module;
// it does not modify the shipping module or expose an app setting.
const bridge=String.raw`
import {${speedCase?'sequenceRenderPlan':'sequenceExportPlan'} as fixturePlan} from './video-editor-core.mjs';
const fixtureButton=document.createElement('button');
fixtureButton.id='fixtureSequence';fixtureButton.type='button';fixtureButton.textContent='Fixture only: render sequence';
document.body.append(fixtureButton);
fixtureButton.onclick=async()=>{
  if(busy()||loading||!previewReady)return;
  previewStop();discardResult();const controller=new AbortController(),token=generation;
  exportAbort=controller;fixtureButton.disabled=true;fixtureButton.dataset.state='running';
  $('export-panel').hidden=false;$('progress').value=0;sync();
  try{
    const plan=fixturePlan(project()),mime=exportSupport();
    if(!mime)throw new Error('No supported local recorder.');
    const r=fixtureButton.dataset.route==='production'
      ?await renderExport82(project(),{...editorCore.advancedExportPlan51(project(),plan,readExportSettings51()),recordingByteLimit:LIMITS.recordingBytes},mime,controller.signal,p=>{$('progress').value=p;})
      :await recordSequence(plan,mime,controller.signal,p=>{$('progress').value=p;});
    if(token!==generation||controller.signal.aborted)throw aborted();
    const f=new File([r.blob],'sequence-fixture.'+r.ext,{type:r.blob.type});
    showResult(f,'Fixture only'+(r.timingFallback82?' · Re-rendered frame by frame':''));fixtureButton.dataset.state='success';
  }catch(e){discardResult();fixtureButton.dataset.state=controller.signal.aborted?'cancelled':'failed';status(errorText(e));}
  finally{if(exportAbort===controller){exportAbort=null;$('export-panel').hidden=true;sync();}fixtureButton.disabled=false;}
};
`;
const assets=new Map([
  ['/video-studio.html','text/html; charset=utf-8'],
  ['/video-studio.css','text/css; charset=utf-8'],
  ['/video-studio.mjs','text/javascript; charset=utf-8'],
  ['/video-export-verify.mjs','text/javascript; charset=utf-8'],
  ['/video-offline-export.mjs','text/javascript; charset=utf-8'],
  ['/video-aac.mjs','text/javascript; charset=utf-8'],
  ['/video-editor-core.mjs','text/javascript; charset=utf-8'],
  ['/video-turn-reverse.mjs','text/javascript; charset=utf-8'],['/video-effects.mjs','text/javascript; charset=utf-8'],['/video-text-styles.mjs','text/javascript; charset=utf-8'],['/video-cover.mjs','text/javascript; charset=utf-8'],['/video-templates.mjs','text/javascript; charset=utf-8'],['/video-overlay.mjs','text/javascript; charset=utf-8'],['/video-voice.mjs','text/javascript; charset=utf-8'],['/video-sounds.mjs','text/javascript; charset=utf-8'],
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
// Off for the plain WebKit case: it gets the editor exactly as shipped.
let bridged=true;
const server=createServer(async(req,res)=>{
  if(req.method==='GET'&&req.url==='/native-clock-probe'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}).end('<!doctype html><html><body><input id=sample type=file><button id=start>Measure runner</button></body></html>');return;}
  req.url=req.url.split('?')[0];
  if(req.method!=='GET'||!assets.has(req.url)){res.writeHead(404).end();return;}
  try{
    let body=await readFile(new URL(req.url.slice(1),sourceRoot),'utf8');
    if(bridged&&req.url==='/video-studio.mjs')body+='\n'+bridge;
    res.writeHead(200,{'Content-Type':assets.get(req.url),'Cache-Control':'no-store'}).end(body);
  }catch{res.writeHead(500).end();}
});

// A bare browser timing/capture control, independent of the editor code.
// Log actual native results, never turn a failed app fixture into a pass.
async function nativeClockProbe(name,browser,origin,offscreen){
  const page=await browser.newPage({viewport:{width:1280,height:844}});
  try{
    await page.goto(origin+'/native-clock-probe');
    // The sample bytes come from the test process, not from DOM state, so no DOM-derived text reaches video.src.
    const sampleBase64=(await readFile(landscape)).toString('base64');
    await page.evaluate(({offscreen,sampleBase64})=>{
      document.querySelector('#start').onclick=async()=>{
        let video,audio,stream,recorder,url,timer,frameHandle;
        try{
          video=document.createElement('video');video.playsInline=true;video.preload='auto';
          if(offscreen)Object.assign(video.style,{position:'fixed',left:'-9999px',top:'0',width:'1px',height:'1px'});
          else Object.assign(video.style,{width:'320px',height:'180px'});
          document.body.append(video);url=URL.createObjectURL(new Blob([Uint8Array.from(atob(sampleBase64),c=>c.charCodeAt(0))],{type:'video/mp4'}));
          const once=event=>new Promise((resolve,reject)=>{video.addEventListener(event,resolve,{once:true});video.addEventListener('error',()=>reject(Error('native source decode failed')),{once:true});});
          const loaded=once('loadedmetadata');video.src=url;await loaded;
          const seek=once('seeked');video.currentTime=.25;await seek;
          if(video.readyState<3)await once('canplay');
          audio=new (window.AudioContext||window.webkitAudioContext)();await audio.resume();
          const dest=audio.createMediaStreamDestination(),node=audio.createMediaElementSource(video);node.connect(dest);
          const canvas=document.createElement('canvas');canvas.width=320;canvas.height=180;const ctx=canvas.getContext('2d');ctx.drawImage(video,0,0,320,180);
          stream=canvas.captureStream(30);dest.stream.getAudioTracks().forEach(t=>stream.addTrack(t));
          const mime=['video/mp4','video/mp4;codecs=avc1.42001F,mp4a.40.2','video/webm;codecs=vp8,opus','video/webm'].find(t=>MediaRecorder.isTypeSupported(t));
          if(!mime)throw Error('no native recorder');
          recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:800000,audioBitsPerSecond:128000});const chunks=[];
          recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
          const stopped=new Promise((resolve,reject)=>{recorder.onstop=resolve;recorder.onerror=()=>reject(Error('native recorder failed'));});stopped.catch(()=>{});
          const requested=performance.now();await video.play();const start=performance.now(),first=video.currentTime;let previous=first,draws=0,maxJump=0;
          recorder.start(250);
          await new Promise((resolve,reject)=>{
            timer=setTimeout(()=>reject(Error('native playback timed out')),12000);
            const draw=()=>{try{
              const time=video.currentTime;maxJump=Math.max(maxJump,time-previous);previous=time;
              if(time>=1.75){resolve();return;}
              ctx.drawImage(video,0,0,320,180);draws++;frameHandle=requestAnimationFrame(draw);
            }catch(e){reject(e);}};frameHandle=requestAnimationFrame(draw);
          });clearTimeout(timer);const wall=(performance.now()-start)/1000;video.pause();recorder.stop();await stopped;
          const blob=new Blob(chunks,{type:recorder.mimeType||mime});if(blob.size>6*1024*1024)throw Error('native probe size exceeded');
          window.__nativeClock={wall,media:previous-first,first,draws,maxJump,startup:(start-requested)/1000,type:blob.type,bytes:Array.from(new Uint8Array(await blob.arrayBuffer()))};
        }catch(e){window.__nativeClock={error:String(e?.message||e)};}
        finally{clearTimeout(timer);cancelAnimationFrame(frameHandle);if(recorder?.state==='recording')try{recorder.stop();}catch{}stream?.getTracks().forEach(t=>t.stop());video?.pause();video?.remove();if(url)URL.revokeObjectURL(url);if(audio)await audio.close().catch(()=>{});}
      };
    },{offscreen,sampleBase64});
    await page.locator('#start').click();await page.waitForFunction(()=>!!window.__nativeClock,null,{timeout:20000});
    const {bytes,...metrics}=await page.evaluate(()=>window.__nativeClock);
    if(bytes?.length){const path=join(temp,'native-'+name+'-'+offscreen+(metrics.type.startsWith('video/mp4')?'.mp4':'.webm'));await writeFile(path,Uint8Array.from(bytes));const info=probe(path,['-count_frames','-show_streams','-show_format']);metrics.decodedDuration=Number(info.format.duration);metrics.decodedFrames=Number(info.streams.find(s=>s.codec_type==='video')?.nb_read_frames);}
    console.log('INFO native capture control',name,JSON.stringify({offscreen,headed:process.env.VIDEO_NATIVE_HEADED==='1',...metrics}));
  }catch(error){console.log('INFO native capture control unavailable',name,offscreen,String(error?.message||error).slice(0,300));}
  finally{await page.close();}
}

async function browserCheck(name,engine,origin){
  let browser,page;const production=name==='WebKit',button=production||speedCase;bridged=!button;
  try{
    browser=await engine.launch({headless:process.env.VIDEO_NATIVE_HEADED!=='1'});
    if(process.platform==='darwin'&&!speedCase){await nativeClockProbe(name,browser,origin,false);await nativeClockProbe(name,browser,origin,true);}
    page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true,acceptDownloads:true});
    page.setDefaultTimeout(20000);
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',route=>(route.request().url().startsWith(origin+'/')||route.request().url().startsWith('blob:'+origin+'/'))?route.continue():route.abort());
    await page.goto(origin+'/video-studio.html?studio=current');
    // Import separately, so ordering is explicit rather than a file-picker assumption.
    await page.locator('#files').setInputFiles(landscape);
    await page.waitForFunction(()=>document.querySelectorAll('#clips li').length===1&&!document.querySelector('#editor').disabled);
    await page.locator('#files').setInputFiles(portrait);
    await page.waitForFunction(()=>document.querySelectorAll('#clips li').length===2&&!document.querySelector('#editor').disabled);
    for(let i=0;i<2;i++){
      await page.locator('#clips button').nth(i).click();
      await page.waitForFunction(i=>document.querySelectorAll('#clips button')[i]?.getAttribute('aria-pressed')==='true'&&!document.querySelector('#editor').disabled,i);
      const [start,end,speed]=ranges[i];
      await page.locator('#start').fill(String(start));await page.locator('#end').fill(String(end));await page.locator('#trim').click();
      const label=start.toFixed(2)+'–'+end.toFixed(2)+'s';
      await page.waitForFunction(({i,label})=>document.querySelectorAll('.clip-range')[i]?.textContent===label,{i,label});
      if(speedCase){
        await page.locator('#clipSpeed').selectOption(String(speed));
        await page.waitForFunction(({i,label,speed})=>document.querySelectorAll('.clip-range')[i]?.textContent===label+' · '+speed+'× · 1.50s',{i,label,speed});
      }
      await page.locator('#volume').evaluate((el,value)=>{el.value=String(value);el.dispatchEvent(new Event('change',{bubbles:true}));},i?25:100);
    }
    assert.equal(await page.locator('#export').isEnabled(),(await page.evaluate(()=>!!(window.AudioContext||window.webkitAudioContext)&&typeof HTMLCanvasElement.prototype.captureStream==='function'&&typeof window.MediaRecorder?.isTypeSupported==='function'&&['video/mp4','video/mp4;codecs=avc1.42001F,mp4a.40.2','video/webm;codecs=vp8,opus','video/webm'].some(t=>MediaRecorder.isTypeSupported(t)))),'sequence and speed capability');
    if(button){
      assert.equal(await page.locator('#fixtureSequence').count(),0,'the editor must be unmodified');
      await page.locator('#export').click();
      await page.waitForFunction(()=>document.querySelector('#export-panel').hidden,null,{timeout:45000});
      assert.equal(await page.locator('#result').isVisible(),true,await page.locator('#status').innerText());
    }else{
      if(production)await page.locator('#fixtureSequence').evaluate(el=>{el.dataset.route='production';});
      await page.locator('#fixtureSequence').click();
      await page.waitForFunction(()=>['success','failed','cancelled'].includes(document.querySelector('#fixtureSequence').dataset.state),{},{timeout:45000});
      assert.equal(await page.locator('#fixtureSequence').getAttribute('data-state'),'success',await page.locator('#status').innerText());
    }
    const [route]=await logExportPath82(page,name+' sequence',{realtimeOnly:!button});
    assert.ok(route,'the editor must report how the file was made');
    if(production)console.log('INFO native '+name+' real-time recording for this case:',route==='real time'?'used for this file; still not proof for iPhone Safari':'UNVERIFIED ('+route+')');
    const event=page.waitForEvent('download');await page.locator('#download').click();const download=await event;
    const filename=download.suggestedFilename();assert.match(filename,button?/^sarah-video-edited\.(mp4|webm)$/:/^sequence-fixture\.(mp4|webm)$/);
    const path=join(temp,name+'-'+filename);await download.saveAs(path);
    const evidence=verifySequence(path);
    // Cancel a second recording on the same project; no stale/downloadable result.
    if(button){
      await page.locator('#export').click();
      await page.waitForFunction(()=>!document.querySelector('#export-panel').hidden&&document.querySelector('#progress').value>.1);
      await page.locator('#cancel').click();
      await page.waitForFunction(()=>document.querySelector('#export-panel').hidden);
      assert.equal(await page.locator('#status').innerText(),'Export cancelled. No partial file saved.');
    }else{
      await page.locator('#fixtureSequence').click();
      await page.waitForFunction(()=>document.querySelector('#fixtureSequence').dataset.state==='running'&&document.querySelector('#progress').value>.1);
      await page.locator('#cancel').click();
      await page.waitForFunction(()=>document.querySelector('#fixtureSequence').dataset.state==='cancelled');
    }
    assert.equal(await page.locator('#result').isHidden(),true);
    assert.equal(await page.locator('#download').getAttribute('href'),null);
    assert.equal(await page.locator('#export').isEnabled(),(await page.evaluate(()=>!!(window.AudioContext||window.webkitAudioContext)&&typeof HTMLCanvasElement.prototype.captureStream==='function'&&typeof window.MediaRecorder?.isTypeSupported==='function'&&['video/mp4','video/mp4;codecs=avc1.42001F,mp4a.40.2','video/webm;codecs=vp8,opus','video/webm'].some(t=>MediaRecorder.isTypeSupported(t)))));
    assert.deepEqual(errors,[]);
    console.log('PASS',name,'decoded sequence + cancellation',JSON.stringify(evidence));
  }finally{await page?.close();await browser?.close();}
}

let failed=0;
try{
  assert.ok(new Set(args).size===args.length&&args.every(a=>a==='--oracle-only'||a==='--speed'),'unknown or duplicate arguments');
  if(speedCase){generate(landscape,'red','320x180',440,2,.65);generate(portrait,'blue','180x320',880,4,1.75);}
  else{generate(landscape,'red','320x180',440);generate(portrait,'blue','180x320',880);}
  const originals=[sha(await readFile(landscape)),sha(await readFile(portrait))];
  const good=join(temp,'calibration-good.mp4');(speedCase?speedCalibration:calibration)(good);
  console.log('PASS offline decoded sequence oracle',JSON.stringify(verifySequence(good)));
  for(const [label,options,expected] of speedCase?[
    ['wrong-pitch',{badPitch:true},/frequency\/order/],['wrong-marker',{badMarker:true},/marker initially absent/]
  ]:[
    ['wrong-order',{reverse:true},/red frame after transition|cut expected/],
    ['wrong-gain',{gain:1},/attenuated/],
    ['wrong-cut',{wrongCut:true},/cut expected|output duration/]
  ]){
    const bad=join(temp,label+'.mp4');(speedCase?speedCalibration:calibration)(bad,options);
    assert.throws(()=>verifySequence(bad),expected,label+' must be rejected');
    console.log('PASS oracle rejects',label);
  }
  if(oracleOnly)console.log('OFFLINE ORACLE ONLY — no browser or release acceptance');
  else{
    const {chromium,webkit}=createRequire(import.meta.url)('playwright');
    await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
    const origin='http://127.0.0.1:'+server.address().port;
    for(const [name,engine] of selectedEngines([['Chromium',chromium],['WebKit',webkit]])){
      try{await browserCheck(name,engine,origin);}catch(e){failed++;console.error('FAIL',name,e.message);}
    }
    assert.deepEqual([sha(await readFile(landscape)),sha(await readFile(portrait))],originals,'source files unchanged');
  }
}finally{
  if(server.listening)await new Promise(resolve=>server.close(resolve));
  await rm(temp,{recursive:true,force:true});
}
if(failed)process.exitCode=1;
