// Local bounded sample collection for Auto Edit. Analysis-only; does not alter
// a project, apply edits, render a video or transmit any media.
import {AUTO_EDIT_LIMITS,analyzeClipFrames,analyzeSmartClipFrames,analyzeEffectsSamples} from './video-auto-edit.mjs';
import {validateSource,mediaFileType,clipSpeed,sampleSubjectCutout,validateMatteModel,inferMatteNetwork,sampleNeuralMattes,matteLogitAlpha,validateClipTools,buildTemporalPlate,analyzeColorScenes50,videoMatrix86,uprightFrame86} from './video-editor-core.mjs';

export const AUTO_EDIT_SAMPLER_LIMITS=Object.freeze({
  operationTimeoutMs:12000,jobTimeoutMs:180000,seekTolerance:.05,sampleInterval:.5
});
const EPS=1e-9;
const OPTION_KEYS=new Set(['signal','onProgress']);
// A cancelled analysis may still own a native decoder while WebKit finishes opening it.
let active=false,openingCloses=0;
const abortError=()=>new DOMException('Auto Edit analysis cancelled.','AbortError');
const checkSignal=signal=>{if(signal.aborted)throw signal.reason instanceof Error?signal.reason:abortError();};
function identifier(value){
  if(typeof value!=='string'||!(/^[a-zA-Z0-9_-]{1,80}$/).test(value))throw new Error('Invalid Auto Edit clip ID.');
  return value;
}
function snapshot(project){
  if(!Array.isArray(project?.clips)||project.clips.length>AUTO_EDIT_LIMITS.clips)throw new Error('Auto Edit analysis clip budget exceeded.');
  const clips=[],ids=new Set(),sources=new Map();
  for(const clip of project.clips){
    if(!clip?.source)throw new Error('Invalid Auto Edit clip.');
    const source=validateSource(clip.source),id=identifier(clip.id);
    if(ids.has(id))throw new Error('Duplicate Auto Edit clip ID.');
    ids.add(id);
    const old=sources.get(source.id);
    if(old&&Object.keys(source).some(key=>old[key]!==source[key]))throw new Error('Inconsistent Auto Edit source metadata.');
    sources.set(source.id,source);
    const {start,end}=clip,speed=clipSpeed(clip);
    if(!Number.isFinite(start)||!Number.isFinite(end)||start<0||end>source.duration||
       end-start<AUTO_EDIT_LIMITS.minSpan*Math.max(1,speed)-EPS)throw new Error('Invalid Auto Edit clip interval.');
    clips.push({id,source,start,end,speed});
  }
  return clips;
}
function planPositions(clip,count){
  const {start,end}=clip,span=end-start,times=[];
  // For long gaps, take small pairs spread through the source. This allows
  // local frame comparisons without pretending that distant observations are
  // continuous motion. Singletons remain available for very sparse coverage.
  if(count>1&&span/count>AUTO_EDIT_LIMITS.maxComparisonGap){
    const groups=Math.ceil(count/2),width=span/groups;
    for(let group=0;group<groups;group++){
      const center=start+(group+.5)*width,offset=Math.min(.5,width/4);
      if(group*2+1<count)times.push(center-offset,center+offset);
      else times.push(center);
    }
  }else{
    for(let i=0;i<count;i++)times.push(start+((i+.5)/count)*span);
  }
  // Never seek to the terminal duration (which may have no decoded frame).
  // Large source timestamps can make interior positions unrepresentable.
  if(times.some((time,i)=>!Number.isFinite(time)||time<=start||time>=end||(i>0&&time<=times[i-1])))
    throw new Error('Auto Edit cannot represent interior sample times for this clip.');
  return times;
}
function samplingPlan(clips){
  const desired=clips.map(c=>Math.min(AUTO_EDIT_LIMITS.frames,Math.max(1,Math.ceil((c.end-c.start)/AUTO_EDIT_SAMPLER_LIMITS.sampleInterval))));
  const counts=clips.map(()=>1);
  let remaining=AUTO_EDIT_LIMITS.frames-counts.length;
  // Ensure every clip receives at least one sample, then allocate additional
  // samples round-robin only while that clip has an unfilled duration budget.
  while(remaining>0){
    let advanced=false;
    for(let i=0;i<clips.length&&remaining;i++)if(counts[i]<desired[i]){
      counts[i]++;remaining--;advanced=true;
    }
    if(!advanced)break;
  }
  return clips.map((clip,i)=>({clip,times:planPositions(clip,counts[i])}));
}
export function autoEditSamplePlan(project){
  return samplingPlan(snapshot(project)).map(({clip,times})=>({clipId:clip.id,sourceId:clip.source.id,times}));
}
function localFiles(plan,files){
  if(!(files instanceof Map))throw new Error('Auto Edit needs local source files.');
  if(typeof File!=='function'&&plan.length)throw new Error('Local video file access is unavailable.');
  const result=new Map();
  for(const {clip:{source}} of plan){
    if(result.has(source.id))continue;
    const file=files.get(source.id);
    if(!(file instanceof File)||file.size!==source.size||mediaFileType(file)!==source.type||
       file.name.slice(0,200)!==source.name)throw new Error('Auto Edit source file no longer matches the project.');
    result.set(source.id,file);
  }
  return result;
}
function mediaWait(video,events,ready,start,signal,message){
  return new Promise((resolve,reject)=>{
    if(signal.aborted){reject(signal.reason instanceof Error?signal.reason:abortError());return;}
    let settled=false,timer;
    const clean=()=>{
      clearTimeout(timer);
      for(const event of events)video.removeEventListener(event,inspect);
      video.removeEventListener('error',fail);
      signal.removeEventListener('abort',cancel);
    };
    const finish=error=>{
      if(settled)return;
      settled=true;clean();if(error)reject(error);else resolve();
    };
    const fail=()=>finish(new Error('The browser could not decode a local Auto Edit source.'));
    const cancel=()=>finish(signal.reason instanceof Error?signal.reason:abortError());
    const inspect=event=>{
      if(signal.aborted){cancel();return;}
      if(video.error){fail();return;}
      try{if(ready(event))finish();}catch(error){finish(error);}
    };
    for(const event of events)video.addEventListener(event,inspect);
    video.addEventListener('error',fail);
    signal.addEventListener('abort',cancel,{once:true});
    timer=setTimeout(()=>finish(new Error(message)),AUTO_EDIT_SAMPLER_LIMITS.operationTimeoutMs);
    try{if(signal.aborted){cancel();return;}start?.();inspect();}catch(error){finish(error);}
  });
}
// A newly opened decoder can emit loadedmetadata before the final duration
// or dimensions are available. Wait for finite metadata and allow only
// sub-millisecond clock representation noise from the same validated File.
const finiteMetadata83=video=>video.readyState>=1&&Number.isFinite(video.duration)&&video.duration>0&&video.videoWidth>0&&video.videoHeight>0;
const matchingMetadata83=(video,source)=>finiteMetadata83(video)&&Math.abs(video.duration-source.duration)<=.0005&&video.videoWidth===source.width&&video.videoHeight===source.height;
async function loadLocal(video,url,source,signal){
  checkSignal(signal);
  await mediaWait(video,['loadedmetadata','durationchange','loadeddata','resize'],()=>finiteMetadata83(video),()=>{video.src=url;video.load();},
    signal,'Auto Edit source metadata timed out.');
  checkSignal(signal);
  // The importer and sampler use the same local File and browser. Reject
  // changed metadata rather than analyze coordinates on a different decode.
  if(video.error||!matchingMetadata83(video,source)||
     !video.paused||!video.muted)throw new Error('Auto Edit source metadata no longer matches the project (expected '+source.duration.toFixed(6)+' s, '+source.width+' × '+source.height+'; decoded '+Number(video.duration).toFixed(6)+' s, '+video.videoWidth+' × '+video.videoHeight+'; paused '+video.paused+', muted '+video.muted+').');
}
// W145: a busy browser says "seeked" while it still shows the picture from before, and a cut
// then lands half a second off. Wait for the picture itself, a moment at most; a browser that
// does not report pictures here is asked twice and then left alone.
const pictures145=new WeakMap();
function picture145(video,target){
  const seen=pictures145.get(video)??{missed:0};pictures145.set(video,seen);
  if(typeof video.requestVideoFrameCallback!=='function'||seen.missed>1)return {wait:async()=>{},stop(){}};
  let id=0,here=false,go=null,timer;
  const ask=()=>{id=video.requestVideoFrameCallback((now,info)=>{if(Math.abs((info?.mediaTime??target)-target)<=.15){here=true;go?.();}else ask();});};ask();
  return {wait:()=>new Promise(done=>{go=()=>{clearTimeout(timer);seen.missed=here?0:seen.missed+1;done();};if(here)go();else timer=setTimeout(go,400);}),
    stop(){clearTimeout(timer);try{video.cancelVideoFrameCallback?.(id);}catch{}}};
}
async function seekLocal(video,target,clip,previous,signal){
  checkSignal(signal);
  if(target>=video.duration)throw new Error('Auto Edit sample is outside decoded video.');
  // A paused native decoder can dispatch a completed seek but retain the
  // previous clock (observed on WebKit during recovery seeks). Reissue the
  // exact requested position once, only for a wrong finite clock on an
  // otherwise valid decoder. Never draw a sample until the original time,
  // source metadata and monotonicity checks pass. Missing seek events,
  // decoder errors, cancellation and changed metadata still fail closed.
  for(let attempt=0;attempt<2;attempt++){
    const mustSeek=video.currentTime!==target||video.seeking;
    let seeked=!mustSeek;
    const picture=mustSeek?picture145(video,target):null;
    try{await mediaWait(video,['seeked','loadeddata','canplay'],event=>{
      if(event?.type==='seeked'&&!video.seeking)seeked=true;
      return seeked&&!video.seeking&&video.readyState>=2;
    },mustSeek?()=>{video.currentTime=target;}:null,signal,'Auto Edit frame seek timed out.');await picture?.wait();}finally{picture?.stop();}
    checkSignal(signal);
    const time=video.currentTime;
    const validDecoder=!video.error&&matchingMetadata83(video,clip.source)&&video.paused&&video.muted&&!video.seeking&&video.readyState>=2;
    const validTime=Number.isFinite(time)&&Math.abs(target-time)<=AUTO_EDIT_SAMPLER_LIMITS.seekTolerance&&
      time>=clip.start&&time<clip.end&&time<video.duration&&time>previous;
    // This is browser seek readback, not a measured frame presentation timestamp.
    if(validDecoder&&validTime)return time;
    if(attempt===0&&validDecoder&&Number.isFinite(time)&&Math.abs(target-time)>AUTO_EDIT_SAMPLER_LIMITS.seekTolerance)continue;
    throw new Error('Auto Edit source seek did not reach a valid sample (requested '+target.toFixed(3)+' s, decoded '+Number(time).toFixed(3)+' s, previous '+previous.toFixed(3)+' s, ready '+video.readyState+', paused '+video.paused+', seeking '+video.seeking+').');
  }
}
// Bounded muted decoder recovery. A late play promise is paused on
// settlement as well as on cancellation, so it cannot restart an old job.
async function primeMutedSample81(video,target,clip,previous,signal,capture,nativeFrame,visible){
  checkSignal(signal);let timer,cancel,settled=false;
  const rate=video.playbackRate;
  try{
    try{video.playbackRate=.25;}catch{}
    const playing=Promise.resolve().then(()=>video.play());
    playing.then(()=>{if(settled)video.pause();},()=>{});
    await Promise.race([playing,new Promise((_,reject)=>{
      cancel=()=>reject(abortError());signal.addEventListener('abort',cancel,{once:true});
      timer=setTimeout(()=>reject(new Error('Muted frame recovery timed out.')),1500);if(signal.aborted)cancel();
    })]);
    checkSignal(signal);const time=video.currentTime;
    if(!Number.isFinite(time)||Math.abs(time-target)>AUTO_EDIT_SAMPLER_LIMITS.seekTolerance||time<=previous||time<clip.start||time>=clip.end||video.seeking)return null;
    let data=capture();if(!visible(data)){const native=nativeFrame();if(native&&visible(native))data=native;}
    return visible(data)&&Math.abs(video.currentTime-target)<=AUTO_EDIT_SAMPLER_LIMITS.seekTolerance?{data,time}:null;
  }catch{checkSignal(signal);return null;}
  finally{settled=true;clearTimeout(timer);if(cancel)signal.removeEventListener('abort',cancel);video.pause();try{video.playbackRate=rate;}catch{}}
}
// Tearing down a decoder that is still opening a file can deadlock WebKit's
// GStreamer port. Finish or fail the open first, within a bounded wait.
function releaseOpening82(video,url){
  const events=['loadedmetadata','error','emptied'];let timer,closed=false;
  // Hold the decoder slot independently of the cancelled/rejected analysis
  // until deferred cleanup finishes; callers need not wait for that cleanup.
  openingCloses++;
  const done=()=>{
    if(closed)return;
    closed=true;
    try{
      try{clearTimeout(timer);}catch{}
      for(const e of events)try{video.removeEventListener(e,done);}catch{}
      try{clearResources(video,null,url,true);}catch{}
    }finally{openingCloses--;}
  };
  // Install the bounded fallback first, so an event or host API failure
  // cannot lose the close. Cleanup may itself synchronously emit events.
  try{timer=setTimeout(done,10000);}catch{done();return;}
  for(const e of events){
    if(closed)break;
    try{video.addEventListener(e,done);}catch{}
  }
  if(!closed)try{video.pause();}catch{}
}
function clearResources(video,canvas,url,opened=false){
  let failure=false;
  const attempt=fn=>{try{fn();}catch{failure=true;}};
  if(video&&!opened&&video.networkState===2&&video.readyState===0){attempt(()=>releaseOpening82(video,url));video=null;url=null;}
  if(video){
    attempt(()=>video.pause());attempt(()=>video.removeAttribute('src'));attempt(()=>video.load());attempt(()=>video.remove?.());
  }
  if(url)attempt(()=>URL.revokeObjectURL(url));
  if(canvas){attempt(()=>{canvas.width=0;});attempt(()=>{canvas.height=0;});}
  if(failure)throw new Error('Auto Edit could not release a local analysis resource.');
}
// Some WebKit builds draw nothing for a video outside the viewport. Only
// there, keep the decoder on screen, fully invisible.
let offscreenBlank86=false;
function showDecoder86(video){Object.assign(video.style,{left:'0',top:'0',width:'2px',height:'2px',opacity:'0',zIndex:'2147483647'});}
let facePending=false;
async function detectSampleFaces(detector,canvas,signal){
  if(facePending)throw new Error('A previous face detection is still finishing. Try again.');
  checkSignal(signal);facePending=true;let timer,cancel;
  const work=Promise.resolve().then(()=>detector.detect(canvas));
  work.then(()=>facePending=false,()=>facePending=false);
  try{
    const faces=await Promise.race([work,new Promise((_,reject)=>{cancel=()=>reject(abortError());signal.addEventListener('abort',cancel,{once:true});timer=setTimeout(()=>reject(new Error('Face detection timed out.')),5000);if(signal.aborted)cancel();})]);
    checkSignal(signal);return Array.isArray(faces)?faces.slice(0,4).flatMap(f=>{const b=f.boundingBox,x=(b?.x+b?.width/2)/canvas.width,y=(b?.y+b?.height/2)/canvas.height;return Number.isFinite(x)&&Number.isFinite(y)&&x>=0&&x<=1&&y>=0&&y<=1?[{x,y}]:[];}):[];
  }finally{clearTimeout(timer);signal.removeEventListener('abort',cancel);}
}
async function sampleClip(clip,times,file,signal,onSample,smart=false){
  let video=null,canvas=null,url=null,faceCanvas=null,detector=null;
  const samples=[];
  try{
    checkSignal(signal);
    video=document.createElement('video');
    video.muted=true;video.defaultMuted=true;video.playsInline=true;video.preload='auto';
    video.setAttribute?.('data-video-analysis-decoder','');
    if(video.isConnected===false&&video.style&&document.body){
      video.setAttribute('aria-hidden','true');video.tabIndex=-1;
      Object.assign(video.style,{position:'fixed',left:'0',top:'0',width:'2px',height:'2px',opacity:'0',pointerEvents:'none'});
      if(offscreenBlank86)showDecoder86(video);
      document.body.append(video);
    }
    canvas=document.createElement('canvas');
    const scale=(smart?.mode==='plate'?192:smart?.mode==='neural'?128:AUTO_EDIT_LIMITS.sampleEdge)/Math.max(clip.source.width,clip.source.height);
    canvas.width=Math.max(2,Math.round(clip.source.width*Math.min(1,scale)));
    canvas.height=Math.max(2,Math.round(clip.source.height*Math.min(1,scale)));
    const ctx=canvas.getContext('2d',{alpha:true,willReadFrequently:true});
    if(!ctx)throw new Error('Local Auto Edit frame analysis is unavailable.');
    url=URL.createObjectURL(file);
    if(typeof url!=='string'||!url.startsWith('blob:'))throw new Error('Auto Edit requires a local object URL.');
    await loadLocal(video,url,clip.source,signal);
    if(typeof smart==='object'&&smart.mode==='face'){
      if(typeof globalThis.FaceDetector!=='function')throw new Error('Local face detection is unavailable in this browser.');
      detector=new globalThis.FaceDetector({fastMode:true,maxDetectedFaces:4});faceCanvas=document.createElement('canvas');const scale=Math.min(1,320/Math.max(clip.source.width,clip.source.height));faceCanvas.width=Math.max(2,Math.round(clip.source.width*scale));faceCanvas.height=Math.max(2,Math.round(clip.source.height*scale));
    }
    const matrix=clip.source.type==='video/webm'||typeof globalThis.VideoFrame!=='function'?null:await videoMatrix86(file);checkSignal(signal);
    let previous=-1;
    for(const target of times){
      let time=await seekLocal(video,target,clip,previous,signal);
      // An opaque black fill can hide the absence of a native frame.
      // Observe alpha before compositing so a missing draw cannot become
      // a fabricated black frame (real opaque black footage is valid).
      const capture=(source=video)=>{
        ctx.clearRect(0,0,canvas.width,canvas.height);ctx.drawImage(source,0,0,canvas.width,canvas.height);
        return ctx.getImageData(0,0,canvas.width,canvas.height).data;
      };
      const visible=data=>{for(let i=3;i<data.length;i+=4)if(data[i]>0)return true;return false;};
      const nativeFrame=()=>{
        if(typeof globalThis.VideoFrame!=='function')return null;
        let frame;
        try{frame=new VideoFrame(video,{timestamp:Math.round(video.currentTime*1e6)});const upright=uprightFrame86(frame,video,matrix,clip.source.type!=='video/webm');return upright&&capture(upright);}
        catch{return null;}finally{frame?.close();}
      };
      let data=capture();
      if(!visible(data)&&video.isConnected&&video.getBoundingClientRect?.().right<=0){
        showDecoder86(video);
        for(let i=0;i<20&&!visible(data);i++){await new Promise(resolve=>setTimeout(resolve,25));checkSignal(signal);data=capture();}
        if(visible(data))offscreenBlank86=true;
      }
      if(!visible(data)&&smart===false){
        // WebKit can expose an opaque native frame at the exact paused seek
        // even when the direct canvas path is transparent. Try that surface
        // before seeking elsewhere: an unnecessary alternate seek can leave
        // the native surface showing the alternate scene despite correct
        // currentTime readback. Other analysis modes retain their established
        // recovery order; genuine opaque black footage remains valid.
        const frame=nativeFrame();if(frame&&visible(frame))data=frame;
      }
      if(!visible(data)){
        // One bounded seek away and back to the exact sample target.
        const alternate=target-clip.start>clip.end-target?(target+clip.start)/2:(target+clip.end)/2;
        await seekLocal(video,alternate,clip,-1,signal);
        time=await seekLocal(video,target,clip,previous,signal);data=capture();
        if(!visible(data)){
          // WebCodecs can expose the decoder's frame even when the
          // HTMLVideoElement-to-Canvas path produces transparent pixels.
          const frame=nativeFrame();if(frame&&visible(frame))data=frame;
        }
        if(!visible(data)&&typeof video.play==='function'){
          // Last resort: briefly start the muted local decoder and sample
          // only if its actual clock is still inside the original tolerance.
          // Never retain a frame from playback outside the requested time.
          const primed=await primeMutedSample81(video,target,clip,previous,signal,capture,nativeFrame,visible);
          if(primed){data=primed.data;time=primed.time;}
        }
        if(!visible(data))throw new Error('Auto Edit could not decode an opaque or visible frame at the requested time.');
      }
      previous=time;
      // Retain the original black-background analysis semantics for
      // genuine partially transparent media, without reusing stale pixels.
      for(let i=0;i<data.length;i+=4){const alpha=data[i+3]/255;if(alpha!==1){data[i]=Math.round(data[i]*alpha);data[i+1]=Math.round(data[i+1]*alpha);data[i+2]=Math.round(data[i+2]*alpha);data[i+3]=255;}}
      checkSignal(signal);
      let faces;
      if(detector){const fc=faceCanvas.getContext('2d',{alpha:false});if(!fc)throw new Error('Face sample canvas unavailable.');fc.drawImage(video,0,0,faceCanvas.width,faceCanvas.height);faces=await detectSampleFaces(detector,faceCanvas,signal);}
      samples.push({time,width:canvas.width,height:canvas.height,pixels:data,...(faces?{faces}:{})});
      onSample();
      checkSignal(signal);
    }
    const analysis=typeof smart==='object'?(smart.mode==='color50'?analyzeColorScenes50(clip,samples,smart.adaptive):smart.mode==='plate'?buildTemporalPlate(samples,smart.cutout,smart.temporal,smart.refine):smart.mode==='neural'?await analyzeNeuralMattes(clip,samples,smart,signal):smart.mode==='cutout'?sampleSubjectCutout(clip,samples,smart.seed):analyzeEffectsSamples(clip,samples,smart)):(smart?analyzeSmartClipFrames:analyzeClipFrames)(clip,samples);
    checkSignal(signal);
    return analysis;
  }finally{
    samples.length=0;if(faceCanvas)faceCanvas.width=faceCanvas.height=0;clearResources(video,canvas,url);
  }
}
// filesBySourceId is a snapshot of imported File references, never URL strings.
// onProgress is a synchronous notification. A failed/cancelled job rejects,
// so callers cannot mistakenly use partial
// suggestions. At most one detached decoder and a bounded per-clip pixel
// array exist; pixel buffers are discarded after metric calculation.
export async function sampleAutoEditProject(project,filesBySourceId,options={}){return sampleProject(project,filesBySourceId,options,false);}
export async function sampleSmartEditProject(project,filesBySourceId,options={}){return sampleProject(project,filesBySourceId,options,true);}
export async function sampleColorProject50(project,filesBySourceId,adaptive=true,options={}){
  if(project?.clips?.length!==1||typeof adaptive!=='boolean')throw new Error('Choose one clip for automatic color analysis.');
  return sampleProject(project,filesBySourceId,options,{mode:'color50',adaptive});
}
export async function sampleEffectsProject(project,filesBySourceId,settings,options={}){
  if(project?.clips?.length!==1||!settings||!['saliency','object','face','cutout','neural','flow','plate'].includes(settings.mode))throw new Error('Choose one clip and a valid tracking mode.');
  if(settings.mode==='plate'){const e=validateClipTools(project.clips[0]);if(!e?.cutout)throw new Error('Apply a subject matte first.');return sampleProject(project,filesBySourceId,options,{mode:'plate',cutout:e.cutout,temporal:e.temporal,refine:e.refine});}
  return sampleProject(project,filesBySourceId,options,settings.mode==='neural'?{mode:'neural',model:validateMatteModel(settings.model),gpu:settings.gpu===true}:{mode:settings.mode,seed:{...settings.seed}});
}
async function sampleProject(project,filesBySourceId,options,smart){
  if(active)throw new Error('An Auto Edit analysis is already running.');
  if(openingCloses)throw new Error('A previous local video decoder is still closing. Try again shortly.');
  if(!options||typeof options!=='object'||Array.isArray(options)||Reflect.ownKeys(options).some(key=>!OPTION_KEYS.has(key)))
    throw new Error('Invalid Auto Edit sampling options.');
  const signal=Object.hasOwn(options,'signal')?options.signal:undefined;
  const onProgress=Object.hasOwn(options,'onProgress')?options.onProgress:undefined;
  if(signal!==undefined&&!(signal instanceof AbortSignal))throw new Error('Invalid Auto Edit cancellation signal.');
  if(onProgress!==undefined&&typeof onProgress!=='function')throw new Error('Invalid Auto Edit progress callback.');
  if(signal?.aborted)throw abortError();
  active=true;
  const controller=new AbortController();
  const cancel=()=>controller.abort(abortError());
  let deadline;
  try{
    signal?.addEventListener('abort',cancel,{once:true});
    if(signal?.aborted)cancel();
    checkSignal(controller.signal);
    // A total deadline supplements individual media waits; this is an analysis
    // budget, not a restriction on media import/export size or duration.
    deadline=setTimeout(()=>controller.abort(new Error('Auto Edit analysis timed out.')),AUTO_EDIT_SAMPLER_LIMITS.jobTimeoutMs);
    const plan=samplingPlan(snapshot(project)),files=localFiles(plan,filesBySourceId),analyses=[];
    const total=plan.reduce((n,item)=>n+item.times.length,0);
    let completed=0;
    onProgress?.({completed,total,clipId:null});checkSignal(controller.signal);
    for(const {clip,times} of plan){
      const analysis=await sampleClip(clip,times,files.get(clip.source.id),controller.signal,()=>{
        completed++;onProgress?.({completed,total,clipId:clip.id});
      },smart);
      checkSignal(controller.signal);
      analyses.push(analysis);
    }
    return analyses;
  }finally{
    clearTimeout(deadline);signal?.removeEventListener('abort',cancel);active=false;
  }
}

// WebGPU runs the same bounded convolution as the CPU. All shader code is
// fixed; model files supply numeric tensors only. Failed or unavailable GPU
// inference falls back to the CPU without changing the project.
const MATTE_SHADER=`
struct Params { w:u32,h:u32,inc:u32,outc:u32,k:u32,relu:u32,pad0:u32,pad1:u32 };
@group(0) @binding(0) var<storage,read> src:array<f32>;
@group(0) @binding(1) var<storage,read> weights:array<f32>;
@group(0) @binding(2) var<storage,read_write> dst:array<f32>;
@group(0) @binding(3) var<uniform> p:Params;
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid:vec3<u32>){
  let i=gid.x; if(i>=p.w*p.h*p.outc){return;}
  let o=i%p.outc; let x=(i/p.outc)%p.w; let y=i/p.outc/p.w;
  var z=weights[o]; let r=i32(p.k/2u);
  for(var c=0u;c<p.inc;c++){
    for(var ky=0u;ky<p.k;ky++){
      for(var kx=0u;kx<p.k;kx++){
        let xx=i32(x)+i32(kx)-r; let yy=i32(y)+i32(ky)-r;
        if(xx>=0 && yy>=0 && xx<i32(p.w) && yy<i32(p.h)){
          let a=(u32(yy)*p.w+u32(xx))*p.inc+c;
          let b=p.outc+((o*p.inc+c)*p.k+ky)*p.k+kx;
          z+=src[a]*weights[b];
        }
      }
    }
  }
  dst[i]=select(z,max(z,0.0),p.relu==1u);
}`;
function gpuWait(work,signal,onLate=()=>{}){
  let done=false,timer,cancel;
  return new Promise((resolve,reject)=>{
    const finish=(err,v)=>{if(done){if(!err)onLate(v);return;}done=true;clearTimeout(timer);signal?.removeEventListener('abort',cancel);err?reject(err):resolve(v);};
    cancel=()=>finish(abortError());signal?.addEventListener('abort',cancel,{once:true});
    timer=setTimeout(()=>finish(new Error('WebGPU operation timed out.')),10000);
    Promise.resolve(work).then(v=>finish(null,v),e=>finish(e));if(signal?.aborted)cancel();
  });
}
async function createMatteGpu(signal){
  const gpu=globalThis.navigator?.gpu;if(!gpu||typeof GPUBufferUsage==='undefined'||typeof GPUMapMode==='undefined')return null;
  const adapter=await gpuWait(gpu.requestAdapter(),signal);if(!adapter)return null;
  const device=await gpuWait(adapter.requestDevice(),signal,d=>d?.destroy());
  let pipeline;
  try{pipeline=await gpuWait(device.createComputePipelineAsync({layout:'auto',compute:{module:device.createShaderModule({code:MATTE_SHADER}),entryPoint:'main'}}),signal);}
  catch(e){device.destroy();throw e;}
  return {destroy:()=>device.destroy(),async infer(input,w,h,model){
    const buffers=[],make=(size,usage,data)=>{const b=device.createBuffer({size,usage});buffers.push(b);if(data)device.queue.writeBuffer(b,0,data);return b;};
    device.pushErrorScope('validation');
    let scoped=true;
    try{
      const U=GPUBufferUsage,encoder=device.createCommandEncoder(),storage=U.STORAGE|U.COPY_DST;
      let src=make(input.byteLength,storage,input),inc=3;
      for(const [i,l] of model.layers.entries()){
        const dst=make(w*h*l.channels*4,U.STORAGE|U.COPY_SRC),weights=make((l.bias.length+l.weights.length)*4,storage,new Float32Array([...l.bias,...l.weights])),params=make(32,U.UNIFORM|U.COPY_DST,new Uint32Array([w,h,inc,l.channels,l.kernel,i===model.layers.length-1?0:1,0,0]));
        const bind=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[src,weights,dst,params].map((buffer,binding)=>({binding,resource:{buffer}}))});
        const pass=encoder.beginComputePass();pass.setPipeline(pipeline);pass.setBindGroup(0,bind);pass.dispatchWorkgroups(Math.ceil(w*h*l.channels/64));pass.end();src=dst;inc=l.channels;
      }
      const read=make(w*h*4,U.MAP_READ|U.COPY_DST);encoder.copyBufferToBuffer(src,0,read,0,w*h*4);device.queue.submit([encoder.finish()]);
      scoped=false;const error=await gpuWait(device.popErrorScope(),signal);if(error)throw new Error('WebGPU validation failed.');
      await gpuWait(read.mapAsync(GPUMapMode.READ),signal);const f=new Float32Array(read.getMappedRange());if(!f.every(Number.isFinite))throw new Error('Invalid GPU output.');
      const alpha=Uint8ClampedArray.from(f,matteLogitAlpha);read.unmap();return alpha;
    }finally{if(scoped)device.popErrorScope().catch(()=>{});for(const b of buffers)b.destroy();}
  }};
}
async function analyzeNeuralMattes(clip,samples,settings,signal){
  let gpu=null,backend='CPU';
  try{
    if(settings.gpu){try{gpu=await createMatteGpu(signal);}catch{checkSignal(signal);}}
    const cutout=await sampleNeuralMattes(clip,samples,settings.model,async(input,w,h,model)=>{
      if(gpu){try{const a=await gpu.infer(input,w,h,model);backend='WebGPU';return a;}catch{gpu.destroy();gpu=null;backend='CPU fallback';checkSignal(signal);}}
      return inferMatteNetwork(input,w,h,model);
    },signal);
    return {cutout,backend,observed:cutout.frames.length,total:cutout.frames.length};
  }finally{gpu?.destroy();}
}
