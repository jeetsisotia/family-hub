import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import * as m from '../../web/video-editor-core.mjs';
const source=(id,duration=3)=>({id,name:id+'.mp4',type:'video/mp4',size:100,duration,width:640,height:360});
const settings={profile:'standard',format:'auto',fps:30,bitrate:0,audioBitrate:128000,mode:'auto',encoder:'auto'};
const two=()=>m.addClip(m.addClip(m.newProject(),source('a'),'a'),source('b'),'b');
const planOf=p=>m.advancedExportPlan51(p,p.clips.length>1?m.experimentalSequenceExportPlan(p):m.exportPlan(p),settings);
const script=await readFile(new URL('../../web/video-studio.mjs',import.meta.url),'utf8');
const code=script.slice(script.indexOf('async function renderExport82('),script.indexOf('async function recordOffline52('));

test('W82 deterministic fallback keeps size, rate, bitrates, duration and every clip',()=>{
 for(const p of [two(),m.addClip(m.newProject(),source('a'),'a')]){
   const plan=planOf(p),out=m.timingFallbackPlan82(p,plan);
   for(const k of ['width','height','fps','videoBitrate','audioBitrate','duration'])assert.equal(out[k],plan[k],k);
   assert.equal(out.offline52,true);assert.equal(out.offlineAudio53,true);
   assert.deepEqual(out.segments.map(s=>s.clip.id),p.clips.map(c=>c.id));assert.ok(out.audioMix.length);
 }
});
test('W82 fallback refuses what the offline engine cannot reproduce',()=>{
 const p=two(),plan=planOf(p);
 for(const extra of [{offline52:true},{requirePowerEfficient:true}])assert.throws(()=>m.timingFallbackPlan82(p,{...plan,...extra}),/No deterministic alternative/);
 assert.throws(()=>m.timingFallbackPlan82(p,{...plan,duration:plan.duration+1}),/60 seconds/);
 const long=m.addClip(m.newProject(),source('l',61),'l');assert.throws(()=>m.timingFallbackPlan82(long,planOf(long)));
 const ramp=m.applySteppedSpeedRamp(m.addClip(m.newProject(),source('r',6),'r'),'r',[1,2,1],['r2','r3']),rampPlan=m.advancedExportPlan51(ramp,m.experimentalRampExportPlan(ramp),settings);
 // W88: ramps are re-rendered with the same pitch; added tracks still are not.
 const out=m.timingFallbackPlan82(ramp,rampPlan);assert.equal(out.blockAudio88,true);assert.equal(out.duration,rampPlan.duration);assert.deepEqual(out.segments.map(s=>s.speed),[1,2,1]);
 assert.throws(()=>m.timingFallbackPlan82({...ramp,audioTracks:[]},rampPlan));
 // A steady clip speed keeps its duration, order and speeds too; audio edits still refuse.
 const slow=m.editClip(m.editClip(two(),two().clips[0].id,{speed:.5}),two().clips[1].id,{speed:2}),slowPlan=m.advancedExportPlan51(slow,m.sequenceRenderPlan(slow),settings);
 const steady=m.timingFallbackPlan82(slow,slowPlan);assert.equal(steady.blockAudio88,true);assert.equal(steady.offlineAudio53,true);assert.equal(steady.duration,slowPlan.duration);assert.deepEqual(steady.segments.map(s=>s.speed),[.5,2]);
 assert.throws(()=>m.timingFallbackPlan82({...slow,audioTracks:[]},slowPlan));
 // The plain joined-clip plan still refuses it; W90 has its own plan for speeds.
 assert.throws(()=>m.experimentalSequenceExportPlan(slow),/Speed-adjusted export is held/);
});
test('W82 only a timing refusal re-renders; every other failure and cancellation stays a failure',async()=>{
 // A long export records first; the others are rendered exactly first, see W91.
 const p=m.addClip(m.newProject(),source('a'),'a'),plan=planOf(p),core={...m,prefersExact91:()=>false};
 const run=async(error,{abort=false,hidden=false,encoder=true}={})=>{
   const calls=[],c=new AbortController(),fn=()=>{},ctx={editorCore:core,document:{hidden},status:()=>{},errorText:e=>e.message,signalCheck:s=>{if(s.aborted)throw Error('cancelled');},explainExport82:x=>x,
     window:encoder?{VideoEncoder:fn,VideoFrame:fn,AudioEncoder:fn,AudioData:fn,OfflineAudioContext:fn}:{},
     load:async()=>({supportedEncoder52:async()=>({}),supportedAudioEncoder53:async()=>({})}),
     recordClip:async()=>{calls.push('realtime');if(abort)c.abort();throw error;},recordSequence:async()=>{calls.push('realtime');if(abort)c.abort();throw error;},recordOffline52:async()=>{calls.push('offline');return {blob:'exact'};}};
   // vm contexts have no module loader; only the import expression is replaced.
   assert.equal(code.split("import('./video-offline-export.mjs')").length,2);
   runInNewContext(code.replace("import('./video-offline-export.mjs')",'load()'),ctx);
   try{return {calls,result:await ctx.renderExport82(p,plan,'video/webm',c.signal)};}catch(e){return {calls,error:e.message};}
 };
 const timing=()=>Object.assign(new Error('Too slow. No file was saved.'),{realtimeTiming:true});
 const ok=await run(timing());assert.deepEqual(ok.calls,['realtime','offline']);assert.equal(ok.result.timingFallback82,true);
 for(const [error,options] of [[new Error('Recorder failed'),{}],[timing(),{abort:true}],[timing(),{hidden:true}]]){
   const r=await run(error,options);assert.deepEqual(r.calls,['realtime']);assert.equal(r.error,error.message);
 }
 const none=await run(timing(),{encoder:false});assert.deepEqual(none.calls,['realtime']);assert.match(none.error,/No file was saved\..*cannot replace it/);
});
test('W82 unsupported exports keep the reason and add a next step; unknown reasons are untouched',()=>{
 const ctx={};runInNewContext(script.slice(script.indexOf('function explainExport82('),script.indexOf('function projectSeconds82('))+';this.explain=explainExport82;',ctx);const e=ctx.explain;
 assert.match(e('Invalid export duration (1–60s).',90),/^Invalid export duration.*90\.0 s long.*180 s/);assert.match(e('Invalid export duration (1–60s).',.5),/at least 1 second/);
 assert.match(e('Offline audio encoding is unavailable in this browser.'),/iOS 26.*Real-time with audio/);
 assert.equal(e('Missing source media.'),'Missing source media.');const once=e('No compatible WebCodecs audio encoder for these settings.');assert.equal(e(once),once,'never appended twice');
});
test('W87 a long disk export re-renders to the same disk path with its own limits',()=>{
 const long=m.addClip(m.newProject(),source('l',75),'l'),plan=m.advancedExportPlan51(long,m.longSequenceExportPlan54(long),settings),out=m.timingFallbackPlan82(long,plan);
 assert.equal(plan.stream54,true);for(const k of ['width','height','fps','videoBitrate','audioBitrate','duration','stream54'])assert.equal(out[k],plan[k],k);
 assert.equal(out.offline52,true);assert.equal(out.offlineAudio53,true);assert.equal(out.duration,75);
 assert.throws(()=>m.timingFallbackPlan82(long,{...plan,duration:76}));
 const mute=m.addClip(m.newProject(),source('q',181),'q');assert.throws(()=>m.longSequenceExportPlan54(mute));
});
test('W87 only an automatic format may change when the first choice has no exact encoder',async()=>{
 const p=two(),run=async(format,mime,available)=>{
   const plan=m.advancedExportPlan51(p,m.experimentalSequenceExportPlan(p),{...settings,format}),fn=()=>{},used=[];
   const ctx={editorCore:m,document:{hidden:false},status:()=>{},errorText:e=>e.message,signalCheck:()=>{},explainExport82:x=>x,
     window:{VideoEncoder:fn,VideoFrame:fn,AudioEncoder:fn,AudioData:fn,OfflineAudioContext:fn},
     load:async()=>({supportedEncoder52:async()=>({}),supportedAudioEncoder53:async(_,f)=>available.includes(f)?{}:null}),
     recordSequence:async()=>{throw Object.assign(new Error('Too slow. No file was saved.'),{realtimeTiming:true});},recordOffline52:async(_,type)=>{used.push(type);return {};}};
   runInNewContext(code.replace("import('./video-offline-export.mjs')",'load()'),ctx);
   try{await ctx.renderExport82(p,plan,mime,new AbortController().signal);return used;}catch(e){return e.message;}
 };
 assert.deepEqual(await run('auto','video/mp4',['mp4','webm']),['video/mp4']);
 assert.deepEqual(await run('auto','video/mp4',['webm']),['video/webm']);
 assert.match(await run('mp4','video/mp4',['webm']),/No frame-accurate MP4 encoder/);
 assert.match(await run('auto','video/mp4',[]),/No frame-accurate MP4 encoder/);
});
test('W87 a recording a second behind the clock stops at once as a timing refusal',()=>{
 const at=script.indexOf('>RECORD_MAX_LAG87)');assert.ok(at>0);assert.match(script.slice(at,at+220),/realtimeTiming:true/);
 assert.match(script,/Export timed out; no file was saved\.'\),\{realtimeTiming:progressFrame\}/);
});
test('W88 an ordinary phone clip above the whole-file decode limit still has an exact rescue',()=>{
 const big=m.addClip(m.newProject(),{...source('p',20),size:60*1024*1024},'p'),plan=planOf(big);
 assert.throws(()=>m.offlineAudioPlan53(big),/exceeds 12 MiB/);
 const out=m.timingFallbackPlan82(big,plan);assert.equal(out.blockAudio88,true);assert.equal(out.duration,20);assert.equal(out.offlineAudio53,true);
 assert.equal(m.timingFallbackPlan82(two(),planOf(two())).blockAudio88,undefined,'small sources keep the existing mix');
});
test('W88 a refused start of sound or playback is replaced by the exact render, other playback errors are not',()=>{
 const resume=script.indexOf('Audio processing did not start. No file was saved.');assert.ok(resume>0);assert.match(script.slice(resume,resume+120),/realtimeTiming:true/);
 const play=script.indexOf('activeVideo.play().then(beginCapture,');assert.ok(play>0);const text=script.slice(play,play+330);
 assert.match(text,/name==='NotAllowedError'\?.*realtimeTiming:true\}\):error/);
});
test('W88 only the sound of a video clip falls back to its own index, and a failure still names the file',()=>{
 const at=script.indexOf('buffer=await decodeSource88(');assert.ok(at>0);const text=script.slice(at-140,at+240);
 assert.match(text,/!includeNative\|\|!t\.nativeClip/);assert.match(text,/signalCheck\(signal\);throw new Error\('Audio export could not decode '/);
});
test('W91 one plain clip, joins, added sound, 60 FPS, changed speed and frames above Full HD are rendered exactly first',()=>{
 const one=m.addClip(m.newProject(),source('a'),'a'),of=(p,plan,extra={})=>m.advancedExportPlan51(p,plan,{...settings,...extra});
 assert.equal(m.prefersExact91(of(one,m.exportPlan(one))),true,'one plain clip: a recording can lose its pictures');
 assert.equal(m.prefersExact91(planOf(two())),true,'a join');assert.equal(m.prefersExact91(of(one,m.exportPlan(one),{fps:60})),true,'60 FPS');
 const slow=m.editClip(one,'a',{speed:.5});assert.equal(m.prefersExact91(of(slow,m.steadySpeedExportPlan90(slow))),true,'speed');
 const join=planOf(two());for(const extra of [{offline52:true},{requirePowerEfficient:true}])assert.equal(m.prefersExact91({...join,...extra}),false);
 assert.equal(m.prefersExact91({...join,stream54:true}),true,'over 60 seconds');
 assert.match(m.lostPictures99(2245,75),/ 5 of 2250 pictures are missing/);assert.equal(m.lostPictures99(2249,75),'');assert.equal(m.lostPictures99(2251,75),'');assert.match(m.lostPictures99(118,2,60),/ 2 of 120 /);
 assert.equal(m.prefersExact91({width:3840,height:2160}),true);assert.equal(m.prefersExact91({width:1920,height:1080}),true);
});
test('W91 exact rendering never changes the format, and falls back once to the checked recorder',async()=>{
 const p=two(),plan=planOf(p),fn=()=>{},run=async({as=plan,mime='video/mp4',available=['mp4'],fail=false,late=false,cancel=false}={})=>{
  const calls=[],c=new AbortController(),ctx={editorCore:m,document:{hidden:false},status:()=>{},errorText:e=>e.message,signalCheck:s=>{if(s.aborted)throw Error('cancelled');},explainExport82:x=>x,
   window:{VideoEncoder:fn,VideoFrame:fn,AudioEncoder:fn,AudioData:fn,OfflineAudioContext:fn},
   load:async()=>({supportedEncoder52:async()=>({}),supportedAudioEncoder53:async(_,f)=>available.includes(f)?{}:null}),
   recordSequence:async()=>{calls.push('realtime');if(late)throw Object.assign(new Error('Too slow. No file was saved.'),{realtimeTiming:true});return {blob:'recorded'};},
   recordOffline52:async(x,type)=>{calls.push(type);assert.equal(x.duration,plan.duration);assert.equal(x.offlineAudio53,true);if(cancel)c.abort();if(fail||cancel)throw Error('decode failed');return {blob:'exact'};}};
  runInNewContext(code.replace("import('./video-offline-export.mjs')",'load()'),ctx);
  try{return {calls,result:await ctx.renderExport82(p,as,mime,c.signal)};}catch(e){return {calls,error:e.message};}
 };
 const ok=await run();assert.deepEqual(ok.calls,['video/mp4']);assert.equal(ok.result.preferredExact91,true);
 assert.deepEqual((await run({mime:'video/mp4;codecs=avc1.64001F,mp4a.40.2',available:['webm']})).calls,['realtime'],'H.264 is kept, not swapped for WebM');
 assert.deepEqual((await run({available:['webm']})).calls,['video/webm'],'automatic prefers exact timing to an MP4 without H.264 and AAC');
 const chosen={...plan};delete chosen.autoFormat87;assert.deepEqual((await run({available:['webm'],as:chosen})).calls,['realtime'],'a chosen MP4 stays an MP4');
 assert.deepEqual((await run({fail:true})).calls,['video/mp4','realtime']);
 const both=await run({fail:true,late:true});assert.deepEqual(both.calls,['video/mp4','realtime'],'no second exact attempt');assert.match(both.error,/Too slow.*decode failed/);
 const stopped=await run({cancel:true});assert.deepEqual(stopped.calls,['video/mp4']);assert.equal(stopped.error,'cancelled');
});


test('W100 verified frame-loss count is not replaced by the slower average and is retained for queued exports',()=>{
 const notice=m.exportPictureNotice100,loss=m.lostPictures99(2100,75);
 assert.match(notice({lost99:loss,rate93:28},30),/150 of 2250 pictures are missing.*28 of the 30 pictures a second/);
 assert.equal(notice({lost99:m.lostPictures99(2245,75)},30),m.lostPictures99(2245,75));
 assert.match(notice({lost99:m.lostPictures99(118,2,60)},60),/2 of 120/);
 assert.equal(notice({preferredExact91:true}), '');
 assert.match(script,/j\.pictureNotice100=editorCore\.exportPictureNotice100\(r,plan\.fps\?\?30\)/);
 assert.match(script,/notice\.textContent=j\.pictureNotice100\.trim\(\)/);
 assert.match(script,/j\.actualFormat100=r\.ext\.toUpperCase\(\)/);
 assert.match(script,/j\.actualFormat100\?\?j\.choice\.mime/);
 assert.match(script,/\+editorCore\.exportPictureNotice100\(r,plan\.fps\?\?30\)/);
});

// W103: instrument the actual renderer, including the ordered-frame path.
// This tests lifetimes independently of a browser's garbage collector.
test('W103 exact rendering releases 4K resources before verification and retains only the verified disk result',async()=>{
 const run=async(failAt=null)=>{
  const frames=[],videos=[],readers=[],outgoing=[],layers=[],releases=[],events=[];
  const src=i=>({id:String(i),width:3840,height:2160,duration:3});
  const segments=[0,1].map(i=>({projectEnd:i+1,clip:{source:src(i),start:0,end:1,visualEffects:i?{dissolve:.4}:null,visualLayers:[{moving:true}]}}));
  const plan={width:3840,height:2160,segments,stream54:true,offlineAudio53:false};
  const disk={closed:0,dispose:async()=>{disk.closed++;events.push('disk');}};
  let out,draws=0,verification=0;
  const mod={
   openPictures97:async()=>({matrix:[],file:{}}),
   pictureReader97:()=>{const reader={closed:0,at:async()=>({colorSpace:{}}),close:()=>{reader.closed++;if(failAt==='close'&&readers.length===1)throw Error('reader close failed');}};readers.push(reader);return reader;},
   upright97:()=>{const frame={width:3840,height:2160};frames.push(frame);return frame;},
   encodeOffline52:async(_plan,{sink,draw})=>{assert.equal(sink,disk);for(const index of [0,1]){const frame=await draw({index,sourceTime:.1,timestamp:index*1e6,duration:33333});assert.equal(frame,out);assert.equal(frame.width,3840);}return {blob:'exact'};}
  };
  const verifyReleased=()=>{
    assert.ok(videos.length>0&&videos.every(v=>v.closed===1),'all source players unloaded before verification');
    assert.ok(readers.length>0&&readers.every(r=>r.closed===1),'all ordered readers closed before verification');
    assert.ok(outgoing.length>0&&outgoing.every(r=>r.closed===1),'outgoing dissolve released before verification');
    assert.ok(layers.length>0&&layers.every(r=>r.closed===1),'moving layer resources released before verification');
    assert.ok(frames.every(f=>f.width===1&&f.height===1),'temporary upright frames released');
    assert.deepEqual([out.width,out.height],[1,1],'full-size destination released');
    assert.equal(disk.closed,0,'retain exact encoded file until verified');
  };
  const ctx={
   editorCore:{validateRecordingSize51(){},isMovingVisualLayer:l=>l.moving,EXPORT54_LIMITS:{bytes:256}},
   loadMod:()=>Promise.resolve(mod),loadStorage:()=>Promise.resolve({waitForStorage54:async()=>{},openDiskExport54:async()=>disk}),
   exportExact92:false,liveLayers95:null,resultCleanup54:Promise.resolve(),
   document:{hidden:false,createElement:kind=>{if(kind==='canvas')return out={width:0,height:0};const video={closed:0};videos.push(video);return video;}},
   openLayers95:()=>{const resource={closed:0,at:async()=>{},close:()=>resource.closed++};layers.push(resource);return resource;},
   liveDissolve95:async()=>{const frame={closed:0,close:()=>frame.closed++};outgoing.push(frame);return {frames:[frame],at:async()=>{if(failAt==='transition')throw Error('transition failed');}};},
   sources:new Map(segments.map(s=>[s.clip.source.id,{url:s.clip.source.id,file:{}}])),
   canColour:true,unload:video=>video.closed++,
   offlineDecodeStep75:async(_name,_signal,work)=>work(),loadVideo:async video=>Object.assign(video,{videoWidth:3840,videoHeight:2160,duration:3}),
   pictureTimes92:async()=>null,inFrame92:t=>t,seekVideo:async(video,at)=>{if(failAt==='seek')throw Error('seek failed');video.currentTime=at;},rightPicture92:async()=>{},
   acquireDecoderFrame81:async video=>({source:video,release:()=>releases.push('decoded')}),
   samePicture97:()=>({average:0,worst:0}),signalCheck:s=>{if(s.aborted)throw Error('cancelled');},errorText:e=>e.message,
   drawFrame:(_frame,destination)=>{assert.equal(destination.width,3840);draws++;return true;},
   verifyContainer55:async()=>{verifyReleased();verification++;if(failAt==='verify')throw Error('verification failed');return {ok:true};},
   verifyOfflineDecode75:async()=>{verifyReleased();verification++;}
  };
  const exactCode=script.slice(script.indexOf('async function recordExact97('),script.indexOf('async function probeEncoder51(')).replace("import('./video-offline-export.mjs')",'loadMod()').replace("import('./video-export-storage.mjs')",'loadStorage()');
  runInNewContext(exactCode,ctx);
  let result,error;
  try{result=await ctx.recordExact97(plan,'video/mp4',new AbortController().signal,()=>{},{read:0,compared:0,average:0,worst:0,why:null});}catch(e){error=e;}
  await ctx.resultCleanup54;
  return {result,error,disk,frames,videos,readers,outgoing,layers,out,draws,verification,events,ctx};
 };
 const good=await run();assert.equal(good.error,undefined);assert.equal(good.draws,2);assert.equal(good.verification,2);assert.equal(good.disk.closed,0);assert.equal(good.ctx.exportExact92,false);
 await good.result.release();assert.equal(good.disk.closed,1);
 const rejected=await run('verify');assert.match(rejected.error.message,/verification failed/);assert.equal(rejected.verification,1);assert.equal(rejected.result,undefined);assert.equal(rejected.disk.closed,1);
 for(const failAt of ['seek','transition','close']){
   const bad=await run(failAt);assert.match(bad.error.message,new RegExp(failAt+'.*failed'));assert.equal(bad.verification,0);assert.equal(bad.result,undefined);assert.equal(bad.disk.closed,1);
   assert.ok(bad.frames.length&&bad.frames.every(f=>f.width===1&&f.height===1),'release upright frame if '+failAt+' fails');
   assert.ok(bad.videos.every(v=>v.closed===1));assert.ok(bad.readers.every(r=>r.closed===1));assert.ok(bad.outgoing.every(r=>r.closed===1));assert.ok(bad.layers.every(r=>r.closed===1));assert.deepEqual([bad.out.width,bad.out.height],[1,1]);assert.equal(bad.ctx.exportExact92,false);
 }
});
