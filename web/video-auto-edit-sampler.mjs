// Local bounded sample collection for Auto Edit. Analysis-only; does not alter
// a project, apply edits, render a video or transmit any media.
import {AUTO_EDIT_LIMITS,analyzeClipFrames,analyzeSmartClipFrames,analyzeEffectsSamples} from './video-auto-edit.mjs';
import {validateSource,mediaFileType,clipSpeed,sampleSubjectCutout} from './video-editor-core.mjs';

export const AUTO_EDIT_SAMPLER_LIMITS=Object.freeze({
  operationTimeoutMs:12000,jobTimeoutMs:180000,seekTolerance:.05,sampleInterval:.5
});
const EPS=1e-9;
const OPTION_KEYS=new Set(['signal','onProgress']);
let active=false;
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
async function loadLocal(video,url,source,signal){
  checkSignal(signal);
  await mediaWait(video,['loadedmetadata'],()=>video.readyState>=1,()=>{video.src=url;video.load();},
    signal,'Auto Edit source metadata timed out.');
  checkSignal(signal);
  // The importer and sampler use the same local File and browser. Reject
  // changed metadata rather than analyze coordinates on a different decode.
  if(video.error||video.duration!==source.duration||video.videoWidth!==source.width||video.videoHeight!==source.height||
     !video.paused||!video.muted)throw new Error('Auto Edit source metadata no longer matches the project.');
}
async function seekLocal(video,target,clip,previous,signal){
  checkSignal(signal);
  if(target>=video.duration)throw new Error('Auto Edit sample is outside decoded video.');
  const mustSeek=video.currentTime!==target||video.seeking;
  let seeked=!mustSeek;
  await mediaWait(video,['seeked','loadeddata','canplay'],event=>{
    if(event?.type==='seeked'&&!video.seeking)seeked=true;
    return seeked&&!video.seeking&&video.readyState>=2;
  },mustSeek?()=>{video.currentTime=target;}:null,signal,'Auto Edit frame seek timed out.');
  checkSignal(signal);
  const time=video.currentTime;
  if(video.error||video.duration!==clip.source.duration||video.videoWidth!==clip.source.width||video.videoHeight!==clip.source.height||
    !video.paused||!video.muted||video.seeking||video.readyState<2||!Number.isFinite(time)||
    Math.abs(target-time)>AUTO_EDIT_SAMPLER_LIMITS.seekTolerance||time<clip.start||time>=clip.end||
    time>=video.duration||time<=previous)throw new Error('Auto Edit source seek did not reach a valid sample.');
  // This is browser seek readback, not a measured frame presentation timestamp.
  return time;
}
function clearResources(video,canvas,url){
  let failure=false;
  const attempt=fn=>{try{fn();}catch{failure=true;}};
  if(video){
    attempt(()=>video.pause());attempt(()=>video.removeAttribute('src'));attempt(()=>video.load());
  }
  if(url)attempt(()=>URL.revokeObjectURL(url));
  if(canvas){attempt(()=>{canvas.width=0;});attempt(()=>{canvas.height=0;});}
  if(failure)throw new Error('Auto Edit could not release a local analysis resource.');
}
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
    canvas=document.createElement('canvas');
    const scale=AUTO_EDIT_LIMITS.sampleEdge/Math.max(clip.source.width,clip.source.height);
    canvas.width=Math.max(2,Math.round(clip.source.width*Math.min(1,scale)));
    canvas.height=Math.max(2,Math.round(clip.source.height*Math.min(1,scale)));
    const ctx=canvas.getContext('2d',{alpha:false,willReadFrequently:true});
    if(!ctx)throw new Error('Local Auto Edit frame analysis is unavailable.');
    url=URL.createObjectURL(file);
    if(typeof url!=='string'||!url.startsWith('blob:'))throw new Error('Auto Edit requires a local object URL.');
    await loadLocal(video,url,clip.source,signal);
    if(typeof smart==='object'&&smart.mode==='face'){
      if(typeof globalThis.FaceDetector!=='function')throw new Error('Local face detection is unavailable in this browser.');
      detector=new globalThis.FaceDetector({fastMode:true,maxDetectedFaces:4});faceCanvas=document.createElement('canvas');const scale=Math.min(1,320/Math.max(clip.source.width,clip.source.height));faceCanvas.width=Math.max(2,Math.round(clip.source.width*scale));faceCanvas.height=Math.max(2,Math.round(clip.source.height*scale));
    }
    let previous=-1;
    for(const target of times){
      const time=await seekLocal(video,target,clip,previous,signal);previous=time;
      // Fill first so a transparent source cannot expose prior-frame pixels.
      ctx.fillStyle='#000';ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.drawImage(video,0,0,canvas.width,canvas.height);
      const {data}=ctx.getImageData(0,0,canvas.width,canvas.height);
      checkSignal(signal);
      let faces;
      if(detector){const fc=faceCanvas.getContext('2d',{alpha:false});if(!fc)throw new Error('Face sample canvas unavailable.');fc.drawImage(video,0,0,faceCanvas.width,faceCanvas.height);faces=await detectSampleFaces(detector,faceCanvas,signal);}
      samples.push({time,width:canvas.width,height:canvas.height,pixels:data,...(faces?{faces}:{})});
      onSample();
      checkSignal(signal);
    }
    const analysis=typeof smart==='object'?(smart.mode==='cutout'?sampleSubjectCutout(clip,samples,smart.seed):analyzeEffectsSamples(clip,samples,smart)):(smart?analyzeSmartClipFrames:analyzeClipFrames)(clip,samples);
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
export async function sampleEffectsProject(project,filesBySourceId,settings,options={}){
  if(project?.clips?.length!==1||!settings||!['saliency','object','face','cutout'].includes(settings.mode))throw new Error('Choose one clip and a valid tracking mode.');
  return sampleProject(project,filesBySourceId,options,{mode:settings.mode,seed:{...settings.seed}});
}
async function sampleProject(project,filesBySourceId,options,smart){
  if(active)throw new Error('An Auto Edit analysis is already running.');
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
