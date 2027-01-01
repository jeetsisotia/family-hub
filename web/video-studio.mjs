import { LIMITS, newProject, validateSource, validateFileSize, advanceRecordingBytes, addClip, editClip, splitClip, moveClip, removeClip,
  clipSpeed, clipDuration, totalDuration, buildTimeline, locateTimelineTime, timelineTimeForClip, appendHistory, unreferencedSourceIds, gradeFilter, setProjectAspect, projectFrameSize, fitFrame, exportPlan, originalCopyPlan, originalCopyFile, mediaFileType, pickMime, BASIC_KEYS, TONE_KEYS, NEUTRAL, applyTone } from './video-editor-core.mjs';
import * as editorCore from './video-editor-core.mjs';
import {drawEffect123} from './video-effects.mjs';
import {STYLE_EXTRAS124} from './video-text-styles.mjs';
import {verifyContainer55,inspectOriginal92,longestPause92,recordedFrameTimes88,verifyRecordedFrames88,finalizeRecordedWebm82,compatibilityPreset55,verificationLabel55,compatibility90} from './video-export-verify.mjs';

const $ = id => document.getElementById(id), player=$('player'), canvas=$('preview');
const sources=new Map();
let textPreviewHits=null,textLayerDrag=null,textTrimDrag=null;
let history=[newProject()], cursor=0, selected=null, previewAbort=null, importAbort=null, exportAbort=null;
let exportQueue51=null,queueUrls51=new Map(),queueRunning51=false,exportIssue51='',capabilityRevision51=0,capabilityOwner51=null;
let generation=0, frame=0, resultUrl=null, resultFile=null, loading=false, previewReady=false, playNonce=0;
let resultRelease54=null,resultCleanup54=Promise.resolve();
let analysisAbort=null,autoEditResult=null,autoEditRevision=0,autoEditModules=null;
let draftJob=null,draftDownloadUrl=null;
let previewDissolve=null,previewDissolveError=null;
let sequenceRun=null,sequenceCompleted=false,timelineOwner=null,timelineCache=null,previewFrameOwner=null,previewFrameSize=null;
let exportWakeLease66=null,diskPurgeBusy67=false;
let previewQuality66='auto',lastPaintedPreviewTime85=null;
const project=()=>history[cursor], current=()=>project().clips.find(c=>c.id===selected);
function timeline(){
  const p=project();
  if(p!==timelineOwner){timelineCache=buildTimeline(p);timelineOwner=p;}
  return timelineCache;
}
const uuid=()=>crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('');
const busy=()=>!!importAbort||!!exportAbort||!!analysisAbort||!!draftJob||(typeof queueRunning51!=='undefined'&&queueRunning51);
const status=s=>{$('status').textContent=typeof plain115==='function'?plain115(s):s;};
// Changes a button's words without replacing the text node. Safari drops the
// click when the pressed text is removed between press and release, which a
// field's change event can cause.
function setButtonText88(el,text){
  const node=el.firstChild;
  if(node?.nodeType===3&&!node.nextSibling){if(node.data!==text)node.data=text;}else if(el.textContent!==text)el.textContent=text;
}
function pruneSources(){
  for(const id of unreferencedSourceIds(typeof exportQueue51!=='undefined'&&exportQueue51?[...history,...exportQueue51.pins()]:history,sources.keys())){
    const src=sources.get(id);if(src){URL.revokeObjectURL(src.url);src.bitmap?.close();src.frames?.forEach(f=>f.close());}
    sources.delete(id);
    if(typeof audioWaveCache!=='undefined'&&audioWaveCache.delete(src))audioWaveRevision++;
  }
}
const stamp=s=>Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0');
const errorText=e=>e instanceof Error?e.message:'The operation could not be completed.';
const aborted=()=>new DOMException('Operation cancelled.','AbortError');
const signalCheck=s=>{if(s?.aborted)throw aborted();};

async function readEffectText67(file,limit){
  if(!Number.isSafeInteger(file?.size)||file.size<1||file.size>limit)throw new Error('Choose a nonempty metadata file within its size limit.');
  const data=await file.arrayBuffer();
  if(data.byteLength!==file.size||data.byteLength>limit)throw new Error('Metadata file changed or exceeds its size limit.');
  try{return new TextDecoder('utf-8',{fatal:true}).decode(data);}
  catch{throw new Error('Metadata file must contain valid UTF-8 text.');}
}
function waitFor(el,event,signal,timeout=12000) {
  return new Promise((resolve,reject)=>{
    if(signal?.aborted){reject(aborted());return;}
    let timer;
    const clean=()=>{clearTimeout(timer);el.removeEventListener(event,ok);el.removeEventListener('error',fail);signal?.removeEventListener('abort',cancel);};
    const ok=()=>{clean();resolve();},fail=()=>{clean();reject(new Error('The browser could not decode this video.'));},cancel=()=>{clean();reject(aborted());};
    el.addEventListener(event,ok,{once:true});el.addEventListener('error',fail,{once:true});signal?.addEventListener('abort',cancel,{once:true});
    if(timeout!==null)timer=setTimeout(()=>{clean();reject(new Error('Video did not become ready ('+event+').'));},timeout);
  });
}
const freshVideoDecoders73=new WeakSet(),mountedVideoDecoders80=new WeakSet();
// Native paused video decoding can report ready metadata while a detached
// element has no drawable image (notably WebKit). Keep temporary decoders
// attached to the document like the existing offscreen preview player.
// Some WebKit builds draw no frames at all for a video outside the viewport,
// so exports from one were black. There, and only there, keep decoders on
// screen. Fully invisible: at .01 the compositor drew the video as well, and
// WebKit crashed on tall ones. Elsewhere it would slow real-time recording.
let offscreenBlank86=false;
function showDecoder86(video){Object.assign(video.style,{left:'0',top:'0',width:'2px',height:'2px',opacity:'0',zIndex:'2147483647',pointerEvents:'none'});}
function mountVideoDecoder80(video){
  if(video.isConnected!==false||!video.style||typeof document==='undefined'||!document.body)return;
  video.setAttribute('aria-hidden','true');video.tabIndex=-1;
  Object.assign(video.style,{position:'fixed',left:'-9999px',top:'0',width:'1px',height:'1px',pointerEvents:'none'});
  if(offscreenBlank86)showDecoder86(video);
  document.body.append(video);mountedVideoDecoders80.add(video);
}
// Never tear a decoder down while it is still opening a file. WebKit's
// GStreamer port can deadlock there for good: the page thread waits for the
// demuxer's lock while the demuxer waits for the page thread. Let the open
// finish (or fail) first, then release. The wait is bounded.
const OPENING82_LIMIT_MS=10000,openingRelease82=new WeakMap();
const videoOpening82=video=>video.networkState===2&&video.readyState===0;
function videoOpened82(video){
  return new Promise(resolve=>{
    const events=['loadedmetadata','error','emptied'];let timer;
    const done=()=>{clearTimeout(timer);for(const e of events)video.removeEventListener(e,done);resolve();};
    for(const e of events)video.addEventListener(e,done);
    timer=setTimeout(done,OPENING82_LIMIT_MS);
  });
}
function releaseVideo82(video){
  try{video.pause();video.removeAttribute('src');video.load();}
  finally{if(mountedVideoDecoders80.delete(video))video.remove();}
}
function unload(video){
  freshVideoDecoders73.delete(video);
  if(!videoOpening82(video)){releaseVideo82(video);return;}
  video.pause();
  if(!openingRelease82.has(video))openingRelease82.set(video,videoOpened82(video).then(()=>{openingRelease82.delete(video);try{releaseVideo82(video);}catch{}}));
}
async function loadVideo(video,url,signal,timeout=12000,recoverRecordedDuration=false) {
  signalCheck(signal);
  // A reused decoder may still be opening its previous file.
  if(videoOpening82(video))unload(video);
  if(openingRelease82.has(video)){await openingRelease82.get(video);signalCheck(signal);}
  mountVideoDecoder80(video);
  const ready=waitFor(video,'loadedmetadata',signal,timeout);
  freshVideoDecoders73.delete(video);video.src=url;video.load();await ready;signalCheck(signal);
  // A locally recorded WebM can omit the duration header. Ask the
  // native decoder to discover its end rather than substituting the
  // expected project duration. Only the verified recording path opts in.
  if(recoverRecordedDuration&&video.duration===Infinity&&video.videoWidth>=2&&video.videoHeight>=2){
    const end=waitFor(video,'seeked',signal,12000);video.currentTime=1000000;await end;signalCheck(signal);
    if(video.duration===Infinity)await waitFor(video,'durationchange',signal,12000);
    signalCheck(signal);
  }
  if(!Number.isFinite(video.duration)||video.videoWidth<2||video.videoHeight<2)throw new Error('Unsupported video metadata.'+(video.duration>0&&!video.videoWidth?' This browser cannot show the picture in this file, which is common with HEVC (High Efficiency) video. Record or convert it as H.264, or open it in Safari on iPhone.':''));
  freshVideoDecoders73.add(video);
}
// Safari says "seeked" before it has the picture. Drawing a newly opened video
// in between makes its shared graphics process wait, and when two open tabs do
// this together both stop for good. So wait for the first picture there. Later
// seeks do not wait, which would slow exact exports. A hidden page is not told,
// and a browser that never tells is not asked again.
const pictureSignal93={came:false,missed:0};
function pictureArrives93(video,fresh){
  const none={wait:async()=>{},stop(){}},signal=pictureSignal93;
  if(!fresh||!signal.came&&signal.missed>1||typeof video.webkitSetPresentationMode!=='function'||typeof video.requestVideoFrameCallback!=='function')return none;
  let id,timer,arrived=false,go=null;
  id=video.requestVideoFrameCallback(()=>{arrived=signal.came=true;go?.();});
  return {
    wait:()=>arrived?Promise.resolve():new Promise(resolve=>{go=resolve;const hidden=document.hidden;timer=setTimeout(()=>{if(!hidden)signal.missed++;resolve();},hidden?600:2500);}),
    stop(){clearTimeout(timer);if(!arrived)video.cancelVideoFrameCallback?.(id);}
  };
}
async function seekVideo(video,time,signal,tolerance=.005) {
  signalCheck(signal);
  const jump=async target=>{const ready=waitFor(video,'seeked',signal),picture=pictureArrives93(video,freshVideoDecoders73.has(video));video.currentTime=target;try{await ready;await picture.wait();}finally{picture.stop();}signalCheck(signal);};
  // Safari's engine now and then reports a jump as done and stands where it was.
  const seek=async target=>{for(let n=0;n<3;n++){await jump(target);if(!(Math.abs(video.currentTime-target)>.02)||target>=video.duration)return;}};
  // A just-opened paused decoder can report HAVE_ENOUGH_DATA at zero
  // without having a drawable frame. Force a real decode then return to
  // the exact requested boundary, without playback or a fake black frame.
  if(freshVideoDecoders73.has(video)&&video.paused&&!video.seeking&&time===0&&video.currentTime===0&&video.duration>.02){
    await seek(Math.min(.05,video.duration/4));
    await seek(0);
  }else if(Math.abs(video.currentTime-time)>tolerance||video.seeking){
    await seek(time);
  }
  if(video.readyState<2)await waitFor(video,'loadeddata',signal);
  signalCheck(signal);freshVideoDecoders73.delete(video);
}

// A decoder can have ready metadata and a valid seek clock without a
// drawable surface. For MP4 and MOV sources witness actual nonzero alpha
// before rendering; a genuine opaque black frame still passes. Other
// containers can have intentionally transparent frames, so keep their
// existing native behavior. VideoFrame is local and released immediately.
let nativeFrameScratch81=null;
async function acquireDecoderFrame81(video,source,target,signal){
  signalCheck(signal);
  // WebM alone may hold genuinely transparent frames.
  const direct={source:video,release(){}},iso=source?.type!=='video/webm';
  const scratch=nativeFrameScratch81??(nativeFrameScratch81=document.createElement('canvas'));
  if(scratch.width!==4||scratch.height!==4)scratch.width=scratch.height=4;const ctx=scratch.getContext('2d',{alpha:true,willReadFrequently:true});
  if(!ctx)throw new Error('Decoded frame inspection is unavailable.');
  const current=()=>!video.seeking&&video.readyState>=2&&Number.isFinite(video.currentTime)&&Math.abs(video.currentTime-target)<=.05;
  const visible=frame=>{ctx.clearRect(0,0,4,4);ctx.drawImage(frame,0,0,4,4);const a=ctx.getImageData(0,0,4,4).data;for(let i=3;i<a.length;i+=4)if(a[i])return true;return false;};
  let matrix;
  const inspect=async()=>{
    if(!current())return null;
    try{if(visible(video))return direct;}catch{}
    if(typeof window.VideoFrame!=='function')return null;
    if(matrix===undefined){const file=sources.get(source.id)?.file;matrix=file?await editorCore.videoMatrix86(file):null;signalCheck(signal);if(!current())return null;}
    let frame;
    try{
      frame=new window.VideoFrame(video,{timestamp:Math.round(video.currentTime*1e6)});
      if(!visible(frame))return null;
      const upright=editorCore.uprightFrame86(frame,video,matrix,iso);if(!upright)return null;
      Object.assign(upright,{videoWidth:video.videoWidth,videoHeight:video.videoHeight,currentTime:video.currentTime,readyState:2,seeking:false});
      const owned=frame;frame=null;return {source:upright,release(){owned.close();if(upright!==owned)upright.width=upright.height=1;}};
    }catch{return null;}finally{frame?.close();}
  };
  let result=await inspect();if(result===direct)return result;
  // Prefer the player itself; a rescued surface is second best.
  if(video.getBoundingClientRect?.().right<=0&&await drawableDecoder86(video,signal)&&current()){result?.release();return direct;}
  if(result)return result;
  if(!iso)return direct;
  // Seek away/back exactly once, then briefly start only a muted decoder if
  // the paused surface is still missing. No wrong-time or blank frames.
  if(video.duration>.1){
    const alternate=target+.05<video.duration?target+.05:Math.max(0,target-.05);
    await seekVideo(video,alternate,signal,.0005);await seekVideo(video,target,signal,.0005);
    result=await inspect();if(result)return result;
  }
  if(video.muted&&video.paused&&typeof video.play==='function'){
    let timer,cancel,settled=false;const rate=video.playbackRate;
    try{
      try{video.playbackRate=.25;}catch{}
      const playing=Promise.resolve().then(()=>video.play());playing.then(()=>{if(settled)video.pause();},()=>{});
      await Promise.race([playing,new Promise((_,reject)=>{
        cancel=()=>reject(aborted());signal?.addEventListener('abort',cancel,{once:true});
        timer=setTimeout(()=>reject(new Error('Muted decoder recovery timed out.')),1500);if(signal?.aborted)cancel();
      })]);
      signalCheck(signal);result=await inspect();
    }catch{signalCheck(signal);}
    finally{settled=true;clearTimeout(timer);if(cancel)signal?.removeEventListener('abort',cancel);video.pause();try{video.playbackRate=rate;}catch{}}
    if(result===direct)result=await inspect(); // verify the paused surface again
    if(result)return result;
  }
  throw new Error('The decoder did not provide a drawable frame at '+target.toFixed(3)+' s.');
}

// The visible player can report readyState 4 before a paused native
// MP4 frame is drawable. Verify alpha before the first canvas paint (black
// source pixels are valid; an undrawn transparent surface is not).
async function waitForDrawablePreview85(video,source,target,signal){
  if(source?.type==='video/webm')return;
  const scratch=document.createElement('canvas');scratch.width=scratch.height=4;
  const ctx=scratch.getContext('2d',{alpha:true,willReadFrequently:true});
  if(!ctx)throw new Error('Preview frame inspection is unavailable.');
  try{
    for(let attempt=0;attempt<60;attempt++){
      signalCheck(signal);
      if(!video.seeking&&video.readyState>=2&&Number.isFinite(video.currentTime)&&Math.abs(video.currentTime-target)<=.05){
        try{
          ctx.clearRect(0,0,4,4);ctx.drawImage(video,0,0,4,4);
          const pixels=ctx.getImageData(0,0,4,4).data;
          if(pixels.some((value,index)=>index%4===3&&value!==0))return;
        }catch{}
      }
      // On a reused decoder (undo, audio import or project seek), merely
      // waiting may leave its previous paused surface latched. Seek away
      // and return once, never substitute a different time or start audio.
      if(attempt===19&&!video.seeking&&Number.isFinite(video.duration)&&video.duration>.1&&Math.abs(video.currentTime-target)<=.05){
        const away=target+.05<video.duration?target+.05:Math.max(0,target-.05);
        if(Math.abs(away-target)>.005){
          const reseek=async time=>{signalCheck(signal);const ready=waitFor(video,'seeked',signal,1500);video.currentTime=time;await ready;signalCheck(signal);};
          await reseek(away);await reseek(target);
        }
      }
      if(attempt<59)await new Promise(resolve=>setTimeout(resolve,25));
    }
    throw new Error('The video preview did not provide a decoded frame. Select the clip to retry.');
  }finally{scratch.width=scratch.height=1;}
}

// Returns whether the video draws. If it is blank while outside the viewport,
// move it on screen, remember that for later decoders, and wait briefly.
async function drawableDecoder86(video,signal){
  const canvas=document.createElement('canvas');canvas.width=canvas.height=4;const ctx=canvas.getContext('2d',{alpha:true,willReadFrequently:true});if(!ctx)return false;
  const draws=()=>{try{ctx.clearRect(0,0,4,4);ctx.drawImage(video,0,0,4,4);return ctx.getImageData(0,0,4,4).data.some((v,i)=>i%4===3&&v!==0);}catch{return false;}};
  try{
    if(draws())return true;
    if(!video.isConnected||video.getBoundingClientRect().right>0)return false;
    showDecoder86(video);
    for(let i=0;i<20;i++){await new Promise(resolve=>setTimeout(resolve,25));signalCheck(signal);if(draws()){offscreenBlank86=true;return true;}}
    // Moving alone may not repaint a paused surface: seek away and back.
    if(video.paused&&video.duration>.1){
      const target=video.currentTime,away=target+.05<video.duration?target+.05:Math.max(0,target-.05);
      await seekVideo(video,away,signal,.0005);await seekVideo(video,target,signal,.0005);
      if(draws()){offscreenBlank86=true;return true;}
    }
    return false;
  }finally{canvas.width=canvas.height=1;}
}

function colourSupported(){
  try{
    const c=document.createElement('canvas');c.width=c.height=1;
    const ctx=c.getContext('2d',{willReadFrequently:true});if(!ctx||!('filter' in ctx))return false;
    ctx.filter='brightness(0)';ctx.fillStyle='#fff';ctx.fillRect(0,0,1,1);
    return ctx.getImageData(0,0,1,1).data[0]===0;
  }catch{return false;}
}
const canColour=colourSupported();
function toneSupported(){
  try{
    const probe=document.createElement('canvas');probe.width=probe.height=1;
    const ctx=probe.getContext('2d',{willReadFrequently:true});if(!ctx)return false;
    ctx.fillStyle='#808080';ctx.fillRect(0,0,1,1);
    const image=ctx.getImageData(0,0,1,1);applyTone(image.data,{exposure:50});ctx.putImageData(image,0,0);
    return ctx.getImageData(0,0,1,1).data[0]>128;
  }catch{return false;}
}
const canTone=toneSupported();
// W93: a soft copy of the picture behind it. Two fixed small sizes make it look
// the same in the preview and in every export size, without a canvas filter.
let backdrop93=null;
function drawBackdrop93(ctx,video,clip,w,h){
  // A chosen colour is not part of the picture: the clip's own colours leave it alone.
  const f=clip.framing;if(f?.mode==='color'||f?.mode==='gradient'){
    ctx.save();try{ctx.filter='none';let paint=f.color;if(f.mode==='gradient'){paint=ctx.createLinearGradient(0,0,0,h);paint.addColorStop(0,f.color);paint.addColorStop(1,f.color2);}ctx.fillStyle=paint;ctx.fillRect(0,0,w,h);}finally{ctx.restore();}
    return false;
  }
  const rect=editorCore.backdropRect93(clip,video.videoWidth,video.videoHeight,w,h);if(!rect)return false;
  backdrop93??=[document.createElement('canvas'),document.createElement('canvas')];
  const [small,middle]=backdrop93,size=edge=>[Math.max(2,Math.round(w*edge/Math.max(w,h))),Math.max(2,Math.round(h*edge/Math.max(w,h)))];
  const step=(c,edge,source,r)=>{const [cw,ch]=size(edge);if(c.width!==cw)c.width=cw;if(c.height!==ch)c.height=ch;const g=c.getContext('2d');g.imageSmoothingEnabled=true;g.imageSmoothingQuality='high';g.drawImage(source,r.x,r.y,r.width,r.height,0,0,cw,ch);return {x:0,y:0,width:cw,height:ch};};
  let from=step(small,20,video,rect);from=step(middle,120,small,from);
  ctx.save();try{ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';ctx.drawImage(middle,0,0,from.width,from.height,0,0,w,h);ctx.filter='none';ctx.fillStyle='rgba(0,0,0,.35)';ctx.fillRect(0,0,w,h);}finally{ctx.restore();}
  return true;
}
// A turned clip is redrawn upright first; everything after that sees a picture
// of the turned shape and needs to know nothing about it. A playing video can
// move on between two draws, so whatever is drawn twice is copied once as well.
const copied93=clip=>!!clip.orient||clip.framing?.mode==='blur'||!!clip.effects42?.background;
let turnedPicture93=null;
function turned93(video,clip){
  if(!copied93(clip)||video===turnedPicture93)return video;
  const c=turnedPicture93??=document.createElement('canvas'),w=video.videoWidth,h=video.videoHeight,{width,height}=editorCore.clipSize93({source:{width:w,height:h},orient:clip.orient});
  if(c.width!==width||c.height!==height){c.width=width;c.height=height;}
  const g=c.getContext('2d');if(!g)throw new Error('Canvas rendering unavailable.');
  editorCore.drawOriented93(g,video,w,h,clip.orient,{x:0,y:0,width,height},{left:0,top:0,width,height});
  return Object.assign(c,{videoWidth:width,videoHeight:height,currentTime:video.currentTime,readyState:video.readyState,seeking:video.seeking,paused:video.paused,from93:video});
}
// Such letters look in the saved video as in the preview only on the same kind of canvas.
// A canvas keeps the kind it is first asked for.
function inMemory140(clips){return !canColour&&editorCore.outlineShadow140?.(clips)===true;}
function drawFrame(video,dest,clip,transition=null,skipDissolve=false) {
  if(video.readyState<2||video.seeking)return false;
  // Asked before a copy takes the player's place.
  const live=dest===canvas&&video===player;
  if(typeof turned93==='function')video=turned93(video,clip);
  const ctx=dest===canvas||typeof inMemory140==='function'&&inMemory140([clip])?dest.getContext('2d',{willReadFrequently:true}):dest.getContext('2d'); if(!ctx)throw new Error('Canvas rendering unavailable.');
  ctx.save();
  try{
    ctx.fillStyle='#000';ctx.fillRect(0,0,dest.width,dest.height);
    if(clip.effects42)drawEffectsBase(ctx,dest,video,clip);else{
    if(canColour)ctx.filter=gradeFilter(clip.grade);
    else if(!canTone&&BASIC_KEYS.some(k=>clip.grade[k]))throw new Error('Basic colour filters are unavailable in this browser.');
    const quick=live&&typeof toneReady144==='function'&&(!player.paused||sliderLive108())&&!(typeof picture93!=='undefined'&&(picture93.small&&picture93.small<=480||player.paused&&picture93.tired))&&TONE_KEYS.some(k=>clip.grade[k])&&toneReady144(clip);
    const whole=!!clip.framing&&drawBackdrop93(ctx,video,clip,dest.width,dest.height),place=editorCore.clipFit93(clip,video.videoWidth,video.videoHeight,dest.width,dest.height),{width:w,height:h,left,top}=place;
    const crop=editorCore.clipCrop93(clip,video.currentTime,video.videoWidth,video.videoHeight,dest.width,dest.height),toned=quick?toneGpuDraw144(video,crop,w,h,clip.grade):null;
    if(!toned)ctx.drawImage(video,crop.x,crop.y,crop.width,crop.height,left,top,w,h);
    if(canColour)ctx.filter='none';
    if(toned)ctx.drawImage(toned,left,top,w,h);
    const basic=!canColour&&BASIC_KEYS.some(k=>clip.grade[k]);
    if(!toned&&(basic||clip.advancedGrade||TONE_KEYS.some(k=>clip.grade[k]))){
      if(!canTone)throw new Error('Manual tone processing is unavailable in this browser.');
      const area=whole?[0,0,dest.width,dest.height]:[left,top,w,h],image=ctx.getImageData(...area);if(basic)editorCore.applyBasic92(image.data,clip.grade);applyTone(image.data,clip.grade);
      if(clip.advancedGrade)editorCore.applyAdvancedGrade(image.data,image.width,image.height,clip.advancedGrade);
      ctx.putImageData(image,area[0],area[1]);
    }
    }
    if(clip.effects42?.color49||clip.effects42?.color50)drawColorStack49(ctx,dest,video,clip,live&&!!$('fx49Compare')?.checked,false,live);
    const finish=clip.effects42?.color48,composite=clip.effects42?.composite58;
    const drawFinish=()=>{if(finish&&(finish.grain.amount||finish.vignette.amount)){const image=ctx.getImageData(0,0,dest.width,dest.height);editorCore.applyFinish48(image.data,dest.width,dest.height,finish,video.currentTime);ctx.putImageData(image,0,0);}};
    if(composite?.finish!=='graphics')drawFinish();
    // W123: on the finished picture, under stickers and words, so that those stay readable.
    if(clip.effect123)drawEffect123(ctx,dest.width,dest.height,clip.effect123,video.currentTime);
    const textPreview=live;
    let layerClip=clip.visualLayers&&textPreview&&typeof visualLayerPreviewClip==='function'?visualLayerPreviewClip(clip):clip;
    let shownText=textPreview&&clip.textCues?textPreviewClip(clip):clip;
    // Share the tracked geometry once unless a transient drag created a
    // different layer/text snapshot. Invisible or consumed layers stay out.
    if(clip.effects42&&(clip.visualLayers||clip.textCues)){
      if(layerClip===shownText)layerClip=shownText=editorCore.trackedEffectsClip(layerClip,video.currentTime,video.videoWidth,video.videoHeight,dest.width,dest.height);
      else{
        if(clip.visualLayers)layerClip=editorCore.trackedEffectsClip(layerClip,video.currentTime,video.videoWidth,video.videoHeight,dest.width,dest.height);
        if(clip.textCues)shownText=editorCore.trackedEffectsClip(shownText,video.currentTime,video.videoWidth,video.videoHeight,dest.width,dest.height);
      }
    }
    const overlays=()=>{if(clip.visualLayers&&((composite?.overlayOpacity??1)>0||clip.visualLayers.some(l=>l.hide135)))drawVisualLayers(ctx,dest.width,dest.height,layerClip,video.currentTime,composite?.overlayOpacity??1);};
    let titleHits=[];const titles=()=>{drawTitle(ctx,dest.width,dest.height,clip);if(shownText.textCues)titleHits=drawTimedText(ctx,dest.width,dest.height,shownText,video.currentTime,'title');};
    if(composite?.order==='titles-first'){titles();overlays();}else{overlays();titles();}
    if(composite?.finish==='graphics')drawFinish();
    if(clip.visualEffects)drawVisualFinish(ctx,dest.width,dest.height,clip,video.currentTime,transition??(live?previewDissolve:null),skipDissolve);
    const captionHits=shownText.textCues&&!skipDissolve?drawTimedText(ctx,dest.width,dest.height,shownText,video.currentTime,'caption'):[];
    if(textPreview&&clip.textCues)textPreviewHits={owner:project(),clip,time:video.currentTime,hits:[...titleHits,...captionHits]};
  }finally{ctx.restore();}
  return true;
}

// W144: the light and colour sliders by the graphics chip, for the playing preview only.
// The main processor managed 480 pixels across, which is blurred on a phone with a sharp
// screen. Same formulas as applyBasic92 and applyTone, one step of 255 apart at most;
// what stands still and what is saved is drawn as before. Without WebGL: null.
let toneGpu144=null,toneGpuFailed144=false;
function createToneGpu144(){
  const surface=document.createElement('canvas'),gl=surface.getContext('webgl',{alpha:false,preserveDrawingBuffer:true,premultipliedAlpha:false,antialias:false});
  if(!gl||gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER,gl.HIGH_FLOAT)?.precision<23)throw new Error('WebGL unavailable');
  const sources=[[gl.VERTEX_SHADER,'attribute vec2 pos; varying vec2 uv; void main(){uv=pos*.5+.5;gl_Position=vec4(pos,0.,1.);}'],[gl.FRAGMENT_SHADER,`precision highp float;
    varying vec2 uv; uniform sampler2D frame; uniform vec4 basic,light,colour;
    float srgb(float v){return v<=.0031308?12.92*v:1.055*pow(v,1./2.4)-.055;}
    float linear(float v){return v<=.04045?v/12.92:pow((v+.055)/1.055,2.4);}
    float one(float v){return 255.*srgb(min(1.,linear(v/255.)*light.w));}
    float plain(float v){return clamp(floor((min(255.,floor(v*basic.x+.0005))-127.5)*basic.y+127.5+.0005),0.,255.);}
    float top(vec3 c){return max(max(c.r,c.g),c.b);}
    void main(){
      vec3 c=floor(texture2D(frame,uv).rgb*255.+.5);
      if(basic.w>.5){c=vec3(plain(c.r),plain(c.g),plain(c.b));c=floor(clamp(vec3(dot(c,vec3(.213,.715,.072))*(1.-basic.z))+c*basic.z,0.,255.)+.5);}
      c=vec3(one(c.r),one(c.g),one(c.b));
      float y=dot(c,vec3(.2126,.7152,.0722))/255.,z=1.-y,y2=y*y,z2=z*z;
      float d=light.x*4.*y*z*z2+light.y*4.*y*y2*z+light.z*y2*y2+colour.x*z2*z2,k=4.*y*z;
      c=clamp(c+vec3(d)+k*vec3(colour.y+colour.z*.5,-colour.z,-colour.y+colour.z*.5),0.,255.);
      float l=dot(c,vec3(.2126,.7152,.0722)),hi=top(c),lo=min(min(c.r,c.g),c.b),s=1.+colour.w;
      if(colour.w>0.)s=1.+colour.w*(1.-(hi>0.?(hi-lo)/hi:0.));
      gl_FragColor=vec4(floor(clamp(vec3(l)+(c-l)*s,0.,255.)+.5)/255.,1.);
    }`]],program=gl.createProgram();
  for(const [type,text] of sources){const s=gl.createShader(type);gl.shaderSource(s,text);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw new Error('Tone shader failed.');gl.attachShader(program,s);}
  gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw new Error('Tone shader link failed.');
  gl.useProgram(program);gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
  const pos=gl.getAttribLocation(program,'pos');gl.enableVertexAttribArray(pos);gl.vertexAttribPointer(pos,2,gl.FLOAT,false,0,0);
  gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());for(const [key,value] of [[gl.TEXTURE_MIN_FILTER,gl.NEAREST],[gl.TEXTURE_MAG_FILTER,gl.NEAREST],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,key,value);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL,gl.NONE);gl.disable(gl.DITHER);
  return {surface,gl,picture:document.createElement('canvas'),at:Object.fromEntries(['basic','light','colour'].map(k=>[k,gl.getUniformLocation(program,k)]))};
}
// Whether a graphics chip can be used here at all. Some browsers answer without one.
function chip144(){
  if(toneGpuFailed144)return false;
  try{toneGpu144??=createToneGpu144();return !toneGpu144.gl.isContextLost();}catch{toneGpuFailed144=true;return false;}
}
// Whether the chip can do all the colours of this clip by itself.
function toneReady144(clip){
  if(toneGpuFailed144||clip.advancedGrade||clip.effects42||clip.framing?.mode==='blur')return false;
  return chip144();
}
function toneGpuDraw144(source,crop,w,h,g){
  try{
    const {surface,gl,picture,at}=toneGpu144,pw=Math.max(1,Math.round(w)),ph=Math.max(1,Math.round(h)),step=v=>Math.round((1+v/100)*100)/100;
    for(const c of [surface,picture]){if(c.width!==pw)c.width=pw;if(c.height!==ph)c.height=ph;}
    const x=picture.getContext('2d');if(canColour)x.filter=gradeFilter(g);x.drawImage(source,crop.x,crop.y,crop.width,crop.height,0,0,pw,ph);if(canColour)x.filter='none';
    gl.viewport(0,0,pw,ph);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,picture);
    gl.uniform4f(at.basic,step(g.brightness),step(g.contrast),step(g.saturation),!canColour&&BASIC_KEYS.some(k=>g[k])?1:0);
    gl.uniform4f(at.light,g.shadows*.45,g.highlights*.45,g.whites*.4,2**(g.exposure/50));
    gl.uniform4f(at.colour,g.blacks*.4,g.warmth*.35,g.tint*.25,g.vibrance/100);
    gl.drawArrays(gl.TRIANGLE_STRIP,0,4);if(gl.getError()!==gl.NO_ERROR||gl.isContextLost())throw new Error('Tone drawing failed.');
    return surface;
  }catch{toneGpuFailed144=true;toneGpu144=null;previewFrameOwner=null;return null;}
}
// W49 GPU pass renders the opaque composed base, with the same mask and
// per-layer byte rounding as the CPU path. Comparison is preview-only.
let colorGpu49=null,colorGpuFailed49=false,colorBackend49='Not used';
function createColorGpu49(){
  const surface=document.createElement('canvas'),gl=surface.getContext('webgl',{alpha:false,preserveDrawingBuffer:true,premultipliedAlpha:false,antialias:false});
  if(!gl)throw new Error('WebGL unavailable');
  const capacity=gl.getParameter(gl.MAX_FRAGMENT_UNIFORM_VECTORS)>=28?5:4;
  const vs='attribute vec2 pos; varying vec2 uv; void main(){uv=pos*.5+.5;gl_Position=vec4(pos,0.,1.);}';
  const fs=`precision highp float;
    varying vec2 uv; uniform sampler2D frame; uniform int count; uniform float cut;
    uniform vec4 gainMix[${capacity}],offsetExp[${capacity}],selection[${capacity}],region[${capacity}],options[${capacity}];
    float edge(float lo,float hi,float x){return hi<=lo?step(lo,x):smoothstep(lo,hi,x);}
    vec2 hueSat(vec3 p){
      float mx=max(max(p.r,p.g),p.b),mn=min(min(p.r,p.g),p.b),d=mx-mn,l=(mx+mn)*.5;
      if(d<.00000001)return vec2(0.);
      float h=mx==p.r?(p.g-p.b)/d:mx==p.g?(p.b-p.r)/d+2.:(p.r-p.g)/d+4.;
      return vec2(mod(h*60.+360.,360.),clamp(d/(1.-abs(2.*l-1.)),0.,1.));
    }
    void main(){
      vec4 p=texture2D(frame,uv);vec3 c=p.rgb;
      if(uv.x>=cut&&p.a>0.){
        for(int i=0;i<${capacity};i++){
          if(i>=count)break;
          vec4 gm=gainMix[i],oe=offsetExp[i],s=selection[i],m=region[i],o=options[i];float a=gm.a;
          if(o.z>.5){
            vec2 hs=hueSat(c);float d=abs(mod(s.x-hs.x+540.,360.)-180.);
            float hw=d<=s.y?1.:s.z>0.?1.-edge(s.y,s.y+(180.-s.y)*s.z*.45,d):0.;
            float sw=hs.y>=s.w?1.:s.z>0.?1.-edge(0.,s.z*.18,s.w-hs.y):0.;
            a*=hw*sw;
          }
          if(o.w>.5){
            float d=length((vec2(uv.x,1.-uv.y)-m.xy)/m.zw);
            a*=o.y>0.?1.-edge(1.-o.y,1.,d):d<=1.?1.:0.;
          }
          vec3 rgb=c*gm.rgb*oe.a+oe.rgb;float l=dot(rgb,vec3(.2126,.7152,.0722));
          c=floor(clamp(mix(c,clamp(vec3(l)+(rgb-l)*o.x,0.,1.),a),0.,1.)*255.+.5)/255.;
        }
      }
      gl_FragColor=vec4(c,p.a);
    }`;
  const compile=(type,src)=>{const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)){gl.deleteShader(s);throw new Error('Color shader failed.');}return s;};
  const program=gl.createProgram(),v=compile(gl.VERTEX_SHADER,vs),f=compile(gl.FRAGMENT_SHADER,fs);
  gl.attachShader(program,v);gl.attachShader(program,f);gl.linkProgram(program);gl.deleteShader(v);gl.deleteShader(f);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw new Error('Color shader link failed.');
  gl.useProgram(program);const buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
  const pos=gl.getAttribLocation(program,'pos');gl.enableVertexAttribArray(pos);gl.vertexAttribPointer(pos,2,gl.FLOAT,false,0,0);
  const texture=gl.createTexture();gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,texture);for(const [key,value] of [[gl.TEXTURE_MIN_FILTER,gl.NEAREST],[gl.TEXTURE_MAG_FILTER,gl.NEAREST],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,key,value);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL,gl.NONE);gl.disable(gl.DITHER);
  const uniforms=Object.fromEntries(['frame','count','cut','gainMix','offsetExp','selection','region','options'].map(k=>[k,gl.getUniformLocation(program,['frame','count','cut'].includes(k)?k:k+'[0]')]));
  gl.uniform1i(uniforms.frame,0);return {surface,gl,uniforms,capacity,textureW:0,textureH:0,packed:new Float32Array(capacity*4)};
}
function renderColorGpu49(dest,layers,cut){
  if(colorGpuFailed49)return null;
  try{
    const a=colorGpu49??(colorGpu49=createColorGpu49()),{surface,gl,uniforms:u}=a,w=dest.width,h=dest.height;
    if(gl.isContextLost()||w>gl.getParameter(gl.MAX_TEXTURE_SIZE)||h>gl.getParameter(gl.MAX_TEXTURE_SIZE))throw new Error('Color GPU unavailable.');
    if(layers.length>a.capacity)return null;
    if(surface.width!==w)surface.width=w;if(surface.height!==h)surface.height=h;
    gl.viewport(0,0,w,h);
    if(a.textureW===w&&a.textureH===h)gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,gl.RGBA,gl.UNSIGNED_BYTE,dest);
    else{gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,dest);a.textureW=w;a.textureH=h;}
    const pack=fn=>{a.packed.fill(0);layers.forEach((l,i)=>a.packed.set(fn(l),4*i));return a.packed;};
    gl.uniform1i(u.count,layers.length);gl.uniform1f(u.cut,cut);
    gl.uniform4fv(u.gainMix,pack(l=>[...l.gain,l.mix]));gl.uniform4fv(u.offsetExp,pack(l=>[...l.offset,l.exposure]));
    gl.uniform4fv(u.selection,pack(l=>[l.mask.hue,l.mask.width,l.mask.softness,l.mask.satMin]));
    gl.uniform4fv(u.region,pack(l=>[l.mask.x,l.mask.y,l.mask.rx,l.mask.ry]));
    gl.uniform4fv(u.options,pack(l=>[l.saturation,l.mask.feather,+l.mask.selective,+l.mask.region]));
    gl.drawArrays(gl.TRIANGLE_STRIP,0,4);if(gl.getError()!==gl.NO_ERROR||gl.isContextLost())throw new Error('Color GPU draw failed.');
    return surface;
  }catch{colorGpuFailed49=true;colorGpu49=null;return null;}
}
function drawColorStack49(ctx,dest,video,clip,compare=false,forceCPU=false,live=dest===canvas&&video===player){
  const layers=editorCore.colorStackFrame49(clip,video.currentTime,video.videoWidth,video.videoHeight,dest.width,dest.height);
  if(!layers.length){if(live&&$('fx49Backend')){colorBackend49='Not used at this frame';$('fx49Backend').textContent='Renderer: '+colorBackend49+'.';}return;}
  const cut=compare?Number($('fx49Split').value)/100:0;
  // Above Full HD, reading a picture back from WebGL can cost more than
  // calculating it here, where repeated colours are remembered.
  const direct=dest.width*dest.height>1920*1920&&editorCore.wholeStack99?.(layers);
  const enableGpu=!forceCPU&&!direct&&!$('fx49CPU')?.checked;
  const gpu=enableGpu?renderColorGpu49(dest,layers,cut):null;
  if(gpu){ctx.drawImage(gpu,0,0);colorBackend49='WebGL';}
  else{const im=ctx.getImageData(0,0,dest.width,dest.height);editorCore.applyColorStack49(im.data,dest.width,dest.height,layers,cut);ctx.putImageData(im,0,0);colorBackend49='CPU';}
  if(live&&$('fx49Backend'))$('fx49Backend').textContent='Renderer: '+colorBackend49+'. WebGL with CPU fallback.';
  if(compare&&cut>0&&cut<1){ctx.save();ctx.fillStyle='#fff';ctx.fillRect(Math.round(cut*dest.width)-1,0,2,dest.height);ctx.restore();}
}

// W42 rendering. GPU chroma key is opportunistic; CPU uses the same metric
// and smoothstep alpha. Geometry, tracking and compositing are identical
// for preview and export. No media or frame readback leaves this page.
let shapeMatteCache58=null;
let effectsScratch=null,effectsBlurScratch=null,effectsMatteScratch=null,effectsMatteSource=null,effectsPlateScratch=null,effectsGpu=null,effectsGpuFailed=false,effectsGpuState='Not used';
function effectSurface(which,w,h){
  let c=which==='blur'?effectsBlurScratch:effectsScratch;
  if(!c){c=document.createElement('canvas');if(which==='blur')effectsBlurScratch=c;else effectsScratch=c;}
  if(c.width!==w)c.width=w;if(c.height!==h)c.height=h;
  const ctx=c.getContext('2d',{willReadFrequently:which!=='blur'});if(!ctx)throw new Error('Local effects canvas unavailable.');return {c,ctx};
}
function releaseEffectsRender(){
  for(const c of [effectsScratch,effectsBlurScratch,effectsMatteScratch,effectsMatteSource,effectsPlateScratch])if(c)c.width=c.height=1;
  effectsScratch=effectsBlurScratch=effectsMatteScratch=effectsMatteSource=effectsPlateScratch=null;shapeMatteCache58=null;
  if(effectsGpu){try{const {gl,texture,matteTexture,buffer,program,canvas}=effectsGpu;gl.deleteTexture(texture);gl.deleteTexture(matteTexture);gl.deleteBuffer(buffer);gl.deleteProgram(program);canvas.width=canvas.height=1;}catch{}}
  effectsGpu=null;effectsGpuFailed=false;effectsGpuState='Not used';
}
function createChromaGpu(){
  const canvas=document.createElement('canvas'),gl=canvas.getContext('webgl',{alpha:true,premultipliedAlpha:false,preserveDrawingBuffer:true,antialias:false});
  if(!gl)return null;
  const compile=(type,source)=>{const shader=gl.createShader(type);if(!shader)throw new Error('Shader unavailable.');gl.shaderSource(shader,source);gl.compileShader(shader);if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)){gl.deleteShader(shader);throw new Error('Shader compilation failed.');}return shader;};
  const vs=compile(gl.VERTEX_SHADER,'attribute vec2 p; varying vec2 uv; void main(){uv=(p+1.0)*0.5; gl_Position=vec4(p,0.,1.);}');
  const fs=compile(gl.FRAGMENT_SHADER,'precision mediump float; varying vec2 uv; uniform sampler2D image; uniform sampler2D matte; uniform int mode; uniform vec3 key; uniform float tolerance; uniform float softness; void main(){vec4 c=texture2D(image,uv);float d=length(c.rgb-key)/1.73205080757;float a=mode==1?texture2D(matte,uv).a:softness>0.0?smoothstep(tolerance,tolerance+softness,d):step(tolerance,d);gl_FragColor=vec4(c.rgb,c.a*a);}');
  const program=gl.createProgram();gl.attachShader(program,vs);gl.attachShader(program,fs);gl.linkProgram(program);gl.deleteShader(vs);gl.deleteShader(fs);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS)){gl.deleteProgram(program);throw new Error('GPU chroma program failed.');}
  const buffer=gl.createBuffer(),texture=gl.createTexture(),matteTexture=gl.createTexture();if(!texture||!matteTexture||!buffer)throw new Error('GPU resources unavailable.');
  gl.useProgram(program);gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
  const p=gl.getAttribLocation(program,'p');gl.enableVertexAttribArray(p);gl.vertexAttribPointer(p,2,gl.FLOAT,false,0,0);
  for(const tex of [texture,matteTexture]){gl.bindTexture(gl.TEXTURE_2D,tex);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);}
  gl.bindTexture(gl.TEXTURE_2D,matteTexture);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([0,0,0,255]));
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);
  return {canvas,gl,program,buffer,texture,matteTexture,mode:gl.getUniformLocation(program,'mode'),imageUnit:gl.getUniformLocation(program,'image'),matteUnit:gl.getUniformLocation(program,'matte'),key:gl.getUniformLocation(program,'key'),tol:gl.getUniformLocation(program,'tolerance'),soft:gl.getUniformLocation(program,'softness')};
}
function chromaSurface(surface,mask,matte=null){
  if(!effectsGpuFailed){
    try{
      if(!effectsGpu)effectsGpu=createChromaGpu();
      if(effectsGpu){
        const {gl,canvas,program,texture,matteTexture,mode,imageUnit,matteUnit,key,tol,soft}=effectsGpu;
        if(gl.isContextLost())throw new Error('GPU context lost.');
        if(canvas.width!==surface.c.width)canvas.width=surface.c.width;if(canvas.height!==surface.c.height)canvas.height=surface.c.height;
        gl.viewport(0,0,canvas.width,canvas.height);gl.useProgram(program);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,texture);gl.uniform1i(imageUnit,0);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,surface.c);
        gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,matteTexture);gl.uniform1i(matteUnit,1);gl.uniform1i(mode,matte?1:0);
        if(matte)gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,matte);gl.activeTexture(gl.TEXTURE0);
        gl.uniform3f(key,parseInt(mask.color.slice(1,3),16)/255,parseInt(mask.color.slice(3,5),16)/255,parseInt(mask.color.slice(5,7),16)/255);gl.uniform1f(tol,mask.tolerance);gl.uniform1f(soft,mask.softness);
        gl.drawArrays(gl.TRIANGLE_STRIP,0,4);if(gl.getError()!==gl.NO_ERROR||gl.isContextLost())throw new Error('GPU chroma failed.');
        effectsGpuState=matte?'WebGL matte acceleration':'WebGL chroma acceleration';return canvas;
      }
      effectsGpuFailed=true;
    }catch{effectsGpuFailed=true;}
  }
  if(matte){const g=surface.ctx;g.save();try{g.globalCompositeOperation='destination-in';g.drawImage(matte,0,0,surface.c.width,surface.c.height);}finally{g.restore();}effectsGpuState='Canvas matte fallback';return surface.c;}
  const image=surface.ctx.getImageData(0,0,surface.c.width,surface.c.height);editorCore.chromaKeyPixels(image.data,mask.color,mask.tolerance,mask.softness);surface.ctx.putImageData(image,0,0);effectsGpuState='CPU chroma fallback';return surface.c;
}
function coverImage(ctx,source,sourceW,sourceH,w,h){
  const scale=Math.max(w/sourceW,h/sourceH),sw=w/scale,sh=h/scale;
  ctx.drawImage(source,(sourceW-sw)/2,(sourceH-sh)/2,sw,sh,0,0,w,h);
}
function drawRollingImage(ctx,source,crop,fit,amount=0){
  if(!amount){ctx.drawImage(source,crop.x,crop.y,crop.width,crop.height,fit.left,fit.top,fit.width,fit.height);return;}
  const t=editorCore.rollingFrameTransform(fit,amount);
  ctx.save();try{ctx.beginPath();ctx.rect(fit.left,fit.top,fit.width,fit.height);ctx.clip();ctx.translate(t.cx,t.cy);ctx.transform(t.scaleX,0,t.skewX,1,0,0);ctx.drawImage(source,crop.x,crop.y,crop.width,crop.height,-fit.width/2,-fit.height/2,fit.width,fit.height);}finally{ctx.restore();}
}
function drawEffectForeground(ctx,video,clip,w,h,deferSecondary=false){
  const g=editorCore.effectFrameGeometry(clip,video.currentTime,video.videoWidth,video.videoHeight,w,h),{fit,crop}=g;
  if(canColour)ctx.filter=gradeFilter(clip.grade);
  else if(!canTone&&BASIC_KEYS.some(k=>clip.grade[k]))throw new Error('Basic colour filters are unavailable in this browser.');
  if(clip.effects42?.enhance?.upscale){ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';}
  const restore=clip.effects42?.motionRestore;
  drawRollingImage(ctx,video,crop,fit,restore?.rolling);if(canColour)ctx.filter='none';
  // W46: one shared pixel read/write, even when tone, enhancement and
  // restoration are all enabled. Order stays deterministic for export.
  const color=clip.effects42?.color47,v=clip.effects42?.enhance,tone=TONE_KEYS.some(k=>clip.grade[k]),basic=!canColour&&BASIC_KEYS.some(k=>clip.grade[k]),enhance=v&&(v.denoise||v.sharpen),motion=restore&&(restore.denoise||restore.chroma||restore.blur);
  const secondary=clip.effects42?.color48,secondaryActive=!deferSecondary&&secondary&&editorCore.colorAdjust48Active(secondary),inspect=secondary&&typeof player!=='undefined'&&(video===player||video.from93===player)&&typeof $==='function'&&$('fx48MaskPreview')?.checked;
  if(basic||tone||enhance||motion||color||secondaryActive||inspect){
    if(tone&&!canTone)throw new Error('Manual tone processing is unavailable in this browser.');
    const image=ctx.getImageData(fit.left,fit.top,fit.width,fit.height);
    if(basic)editorCore.applyBasic92(image.data,clip.grade);
    if(tone)applyTone(image.data,clip.grade);
    if(enhance)editorCore.enhanceVideoPixels(image.data,fit.width,fit.height,v);
    if(motion)editorCore.restoreMotionPixels(image.data,fit.width,fit.height,restore,editorCore.motionRestoreVector(clip,video.currentTime,fit.width,fit.height,video.videoWidth,video.videoHeight));
    if(color)editorCore.applyColor47Pixels(image.data,color);
    if(inspect&&typeof paintSecondaryMask48==='function')paintSecondaryMask48(image.data,fit.width,fit.height,secondary);
    if(secondaryActive)editorCore.applyColor48Pixels(image.data,secondary);
    ctx.putImageData(image,fit.left,fit.top);
  }
}
function alphaCanvas(alpha,w,h,c=document.createElement('canvas')){
  if(c.width!==w)c.width=w;if(c.height!==h)c.height=h;const g=c.getContext('2d');if(!g)throw new Error('Matte canvas unavailable.');
  const image=g.createImageData(w,h);for(let i=0;i<alpha.length;i++)image.data[i*4+3]=alpha[i];g.putImageData(image,0,0);return c;
}
function renderEffectMatte(clip,mask,video,w,h){
  const e=clip.effects42,ref=e.refine??editorCore.MASK_REFINE_DEFAULT,scale=Math.min(1,256/Math.max(w,h)),mw=Math.max(2,Math.round(w*scale)),mh=Math.max(2,Math.round(h*scale));
  if(mask.mode!=='cutout'){
    const key=JSON.stringify([mw,mh,mask,ref]);
    if(shapeMatteCache58===key&&effectsMatteScratch)return effectsMatteScratch;
    effectsMatteScratch=alphaCanvas(editorCore.shapeMatte(mw,mh,mask,ref),mw,mh,effectsMatteScratch??undefined);shapeMatteCache58=key;return effectsMatteScratch;
  }
  shapeMatteCache58=null;
  const m=e.cutout,a=editorCore.refineMatte(editorCore.matteAt(m,video.currentTime,e.temporal),m.width,m.height,ref),source=effectsMatteSource=alphaCanvas(a,m.width,m.height,effectsMatteSource??undefined);
  const out=effectsMatteScratch??document.createElement('canvas');if(out.width!==mw)out.width=mw;if(out.height!==mh)out.height=mh;const g=out.getContext('2d');if(!g)throw new Error('Matte canvas unavailable.');
  const {crop,fit}=editorCore.effectFrameGeometry(clip,video.currentTime,video.videoWidth,video.videoHeight,w,h);
  g.clearRect(0,0,mw,mh);drawRollingImage(g,source,{x:crop.x/video.videoWidth*m.width,y:crop.y/video.videoHeight*m.height,width:crop.width/video.videoWidth*m.width,height:crop.height/video.videoHeight*m.height},{left:fit.left/w*mw,top:fit.top/h*mh,width:fit.width/w*mw,height:fit.height/h*mh},e.motionRestore?.rolling);
  effectsMatteScratch=out;return out;
}
function drawObjectRepair(ctx,surface,matte,mask,clip,video,w,h){
  const {strength,plateId}=clip.effects42.repair;
  ctx.drawImage(surface.c,0,0,w,h);if(!strength)return;
  const mw=matte.width,mh=matte.height,alphaData=matte.getContext('2d').getImageData(0,0,mw,mh).data;
  const alpha=Uint8ClampedArray.from({length:mw*mh},(_,i)=>alphaData[i*4+3]>=32?255:0);
  if(!alpha.some(v=>v===255)||!plateId&&!alpha.some(v=>v===0))return;
  const patch=effectSurface('blur',mw,mh),g=patch.ctx;g.clearRect(0,0,mw,mh);g.drawImage(surface.c,0,0,mw,mh);
  const im=g.getImageData(0,0,mw,mh);im.data.set(editorCore.inpaintMaskedPixels(im.data,alpha,mw,mh));g.putImageData(im,0,0);
  if(plateId){
    const layer=clip.visualLayers?.find(l=>l.id===plateId),bitmap=layer&&sources.get(layer.source.id)?.bitmap;if(!bitmap)throw new Error('Clean plate is missing. Relink the image or disable temporal repair.');
    const {crop,fit}=editorCore.effectFrameGeometry(clip,video.currentTime,video.videoWidth,video.videoHeight,w,h);
    const ps=effectsPlateScratch??(effectsPlateScratch=document.createElement('canvas'));if(ps.width!==mw)ps.width=mw;if(ps.height!==mh)ps.height=mh;const pg=ps.getContext('2d',{willReadFrequently:true});if(!pg)throw new Error('Plate canvas unavailable.');
    pg.clearRect(0,0,mw,mh);pg.save();try{if(canColour)pg.filter=gradeFilter(clip.grade);drawRollingImage(pg,bitmap,{x:crop.x/video.videoWidth*bitmap.width,y:crop.y/video.videoHeight*bitmap.height,width:crop.width/video.videoWidth*bitmap.width,height:crop.height/video.videoHeight*bitmap.height},{left:fit.left/w*mw,top:fit.top/h*mh,width:fit.width/w*mw,height:fit.height/h*mh},clip.effects42.motionRestore?.rolling);}finally{pg.restore();}
    const plateBasic=!canColour&&BASIC_KEYS.some(k=>clip.grade[k]);
    if(plateBasic||TONE_KEYS.some(k=>clip.grade[k])||clip.effects42.color47||editorCore.colorAdjust48Active(clip.effects42.color48)){const pd=pg.getImageData(0,0,mw,mh);if(plateBasic)editorCore.applyBasic92(pd.data,clip.grade);if(TONE_KEYS.some(k=>clip.grade[k]))applyTone(pd.data,clip.grade);if(clip.effects42.color47)editorCore.applyColor47Pixels(pd.data,clip.effects42.color47);if(editorCore.colorAdjust48Active(clip.effects42.color48))editorCore.applyColor48Pixels(pd.data,clip.effects42.color48);pg.putImageData(pd,0,0);}g.drawImage(ps,0,0);
  }
  ctx.save();try{ctx.globalAlpha=strength;ctx.drawImage(chromaSurface(patch,mask,matte),0,0,w,h);}finally{ctx.restore();}
}
function drawEffectsBase(ctx,dest,video,clip){
  if(typeof turned93==='function')video=turned93(video,clip);
  const e=clip.effects42,w=dest.width,h=dest.height,background=e.background,mask=editorCore.effectMaskRect(clip,video.currentTime,video.videoWidth,video.videoHeight,w,h);
  if(typeof beginEffectsDiagnostic58==='function')beginEffectsDiagnostic58(dest,video,clip,mask);
  if(!mask&&!background){if(canColour)ctx.filter=gradeFilter(clip.grade);if(clip.framing)drawBackdrop93(ctx,video,clip,w,h);if(canColour)ctx.filter='none';drawEffectForeground(ctx,video,clip,w,h);return;}
  if(background?.mode==='color'){ctx.fillStyle=background.color;ctx.fillRect(0,0,w,h);}
  else if(background?.mode==='image'){
    const layer=clip.visualLayers?.find(l=>l.id===background.layerId),bitmap=layer&&sources.get(layer.source.id)?.bitmap;
    if(!bitmap)throw new Error('Background image is missing. Relink the source or remove the background.');coverImage(ctx,bitmap,bitmap.width,bitmap.height,w,h);
  }else if(background?.mode==='blur'){
    // Always provide a device-independent approximate blur using a tiny
    // downsample and smooth upscale. No reliance on Canvas filter support.
    const scale=Math.max(2,background.blur),bw=Math.max(2,Math.round(w/scale)),bh=Math.max(2,Math.round(h/scale)),small=effectSurface('blur',bw,bh);
    small.ctx.clearRect(0,0,bw,bh);small.ctx.imageSmoothingEnabled=true;coverImage(small.ctx,video,video.videoWidth,video.videoHeight,bw,bh);
    ctx.imageSmoothingEnabled=true;ctx.drawImage(small.c,0,0,w,h);
  }
  const surface=effectSurface('foreground',w,h),g=surface.ctx;g.save();
  try{g.clearRect(0,0,w,h);drawEffectForeground(g,video,clip,w,h,mask?.mode==='chroma');}finally{g.restore();}
  if(mask?.mode==='chroma'){
    const keyed=chromaSurface(surface,mask);
    if(typeof paintEffectsDiagnostic58==='function')paintEffectsDiagnostic58(dest,video,clip,mask,keyed,'Keyed foreground alpha');
    // Keep the key independent of W48 adjustments, preserving keyed alpha.
    if(editorCore.colorAdjust48Active(e.color48)){
      if(keyed!==surface.c){g.clearRect(0,0,w,h);g.drawImage(keyed,0,0,w,h);}
      const im=g.getImageData(0,0,w,h);editorCore.applyColor48Pixels(im.data,e.color48);g.putImageData(im,0,0);ctx.drawImage(surface.c,0,0,w,h);
    }else ctx.drawImage(keyed,0,0,w,h);
    return;
  }
  if(mask&&(mask.mode==='cutout'||e.refine)){const matte=renderEffectMatte(clip,mask,video,w,h);if(typeof paintEffectsDiagnostic58==='function')paintEffectsDiagnostic58(dest,video,clip,mask,matte,e.repair?'Repair selection matte':'Refined selection matte');if(e.repair)drawObjectRepair(ctx,surface,matte,mask,clip,video,w,h);else ctx.drawImage(chromaSurface(surface,mask,matte),0,0,w,h);return;}
  if(mask&&typeof paintEffectsDiagnostic58==='function')paintEffectsDiagnostic58(dest,video,clip,mask,null,'Geometric selection matte');
  ctx.save();try{
    if(mask){ctx.beginPath();const x=mask.x*w,y=mask.y*h,rx=mask.width*w/2,ry=mask.height*h/2;
      if(mask.mode==='ellipse')ctx.ellipse(x,y,rx,ry,0,0,Math.PI*2);else ctx.rect(x-rx,y-ry,rx*2,ry*2);ctx.clip();}
    ctx.drawImage(surface.c,0,0,w,h);
  }finally{ctx.restore();}
}

function drawVisualFinish(ctx,width,height,clip,time,transition,skipDissolve=false){
  if(!skipDissolve&&transition){
    const point=editorCore.visualDissolveFrame(clip,time,transition.duration,transition.frames.length);
    if(point){
      const frame=transition.frames[point.index];if(!frame)throw new Error('A dissolve frame is missing.');
      const style=typeof editorCore.joinStyle119==='function'?editorCore.joinStyle119(clip):'blend';
      if(style!=='blend')editorCore.drawJoin119(ctx,frame.image??frame,width,height,style,1-point.alpha);
      else{ctx.save();try{ctx.globalAlpha=point.alpha;ctx.drawImage(frame.image??frame,0,0,width,height);}finally{ctx.restore();}}
    }
  }
  const alpha=editorCore.visualFadeAlpha(clip,time);
  if(alpha>0){ctx.save();try{ctx.globalAlpha=alpha;ctx.fillStyle='#000';ctx.fillRect(0,0,width,height);}finally{ctx.restore();}}
}
// While an exact file is made: the overlay pictures of this moment in full
// quality. The preview keeps its small prepared ones. See openLayers95.
let liveLayers95=null;
function drawVisualLayers(ctx,width,height,clip,time,opacityFactor=1){
  const t=Math.min(time,clip.end-1e-6);
  for(const layer of editorCore.activeVisualLayers(clip,t)){
    const item=sources.get(layer.source.id),moving=editorCore.isMovingVisualLayer?.(layer);
    const index=moving?editorCore.movingLayerFrameIndex(layer,t):-1;
    if(moving&&index<0)continue;
    const live=moving&&typeof liveLayers95!=='undefined'?liveLayers95?.shown.get(layer.id):null,bitmap=live??(moving?item?.frames?.[index]:item?.bitmap);
    const size=moving?editorCore.movingLayerFrameSize(layer.source):layer.source;
    if(!bitmap||!live&&(bitmap.width!==size.width||bitmap.height!==size.height))throw new Error('A visual overlay source is missing. Relink the original media.');
    const animated=layer.motion||layer.path131?editorCore.animatedVisualLayer(layer,t,clipSpeed(clip)):layer;
    if(animated.opacity<=0&&!layer.hide135)continue;
    const g=editorCore.visualLayerGeometry(animated,width,height);
    // A hidden area covers fully as long as its overlay is there, whatever its opacity says.
    if(layer.hide135){editorCore.drawHide135(ctx,g,layer.hide135,layer.frame129,width,height);continue;}
    if(opacityFactor<=0)continue;
    ctx.save();
    try{ctx.globalAlpha=animated.opacity*opacityFactor;ctx.translate(g.x,g.y);ctx.rotate(g.radians);if(g.crop)editorCore.drawFrame129(ctx,bitmap,g,layer.frame129);else ctx.drawImage(bitmap,-g.width/2,-g.height/2,g.width,g.height);}
    finally{ctx.restore();}
  }
}
function drawTitle(ctx,width,height,clip){
  if(clip.title){
      const px=Math.max(14,Math.round(width/28));ctx.font='600 '+px+'px system-ui,sans-serif';
      ctx.textAlign='center';ctx.textBaseline='middle';
      const words=clip.title.trim().split(/\s+/),lines=[];let line='';
      for(const word of words){const next=line?line+' '+word:word;if(ctx.measureText(next).width>width*.86&&line){lines.push(line);line=word;}else line=next;}
      if(line)lines.push(line);
      const y=height*.84-(lines.length-1)*px*.62;
      ctx.fillStyle='rgba(0,0,0,.64)';ctx.fillRect(width*.04,y-px*.75,width*.92,lines.length*px*1.25);
      ctx.fillStyle='#fff';lines.forEach((s,i)=>ctx.fillText(s,width/2,y+i*px*1.25,width*.86));
    }
}
function discardResult(){
  if(resultUrl)URL.revokeObjectURL(resultUrl);resultUrl=null;resultFile=null;
  if(resultRelease54){const release=resultRelease54;resultRelease54=null;resultCleanup54=Promise.resolve().then(release).catch(()=>{});}
  $('download').removeAttribute('href');$('result').hidden=true;
}
function syncProjectTransport(){
  const bar=$('projectTransport');if(!bar)return;
  const seek=$('projectSeek'),button=$('playProject'),clock=$('projectTime');
  if(!seek||!button||!clock)return; // tolerate stale cached markup
  let t;try{t=timeline();}catch{bar.hidden=true;return;}
  const segment=t.byId.get(selected);
  const time=sequenceCompleted?t.duration:segment?timelineTimeForClip(t,selected,Number.isFinite(player.currentTime)?player.currentTime:segment.sourceStart):0;
  bar.hidden=false;seek.max=String(t.duration||1);seek.value=String(time);
  seek.disabled=busy()||loading||!t.segments.length;
  clock.textContent=stamp(time)+' / '+stamp(t.duration);if(typeof seek.setAttribute==='function')seek.setAttribute('aria-valuetext',stamp(time)+' of '+stamp(t.duration));
  button.disabled=!sequenceRun&&(busy()||loading||!t.segments.length);
  setButtonText88(button,sequenceRun?'Stop project':'Play all');
  if(typeof syncVisualTimeline==='function')syncVisualTimeline(t,time);
  if(typeof syncSubtitleTimeline==='function')syncSubtitleTimeline(t,time);
  if(typeof syncPreviewQuality66==='function')syncPreviewQuality66();
}
function previewStop(keepSequence=false){
  if(keepSequence!==true)sequenceRun=null;
  if(typeof cancelTextDrag==='function')cancelTextDrag(false);if(typeof cancelSubtitleTrim==='function')cancelSubtitleTrim();
  if(typeof visualLayerDrag!=='undefined')visualLayerDrag=null;
  sequenceCompleted=false;
  playNonce++;cancelAnimationFrame(frame);frame=0;player.pause();if(typeof stopIndependentAudio==='function')stopIndependentAudio();setButtonText88($('play'),'Play');syncProjectTransport();
}
function updateClock(){
  const c=current();if(!c)return;
  $('seek').value=String(Math.max(c.start,Math.min(c.end,player.currentTime)));
  $('time').textContent=stamp(Math.max(0,Math.min(c.end,player.currentTime)-c.start)/clipSpeed(c))+' / '+stamp(clipDuration(c));$('seek').setAttribute?.('aria-valuetext',$('time').textContent);
  syncProjectTransport();
  if(typeof updateCaptionLive60==='function')updateCaptionLive60(c,player.currentTime);
}
// Playing and dragging use the small, quick picture. As soon as it stands still it
// is drawn again as sharp as this screen shows it. Export is not affected.
const sharp93={on:false,settling:false,timer:null,cost:Infinity,limit:1440,edge:0,frame:false,own:1440,refused:null,tried:0,of:null};
function dragging93(){return typeof visualLayerDrag!=='undefined'&&!!visualLayerDrag||typeof textLayerDrag!=='undefined'&&!!textLayerDrag;}
function still93(c){
  return !!c&&!(typeof jump93!=='undefined'&&jump93.away)&&typeof editorCore.sharpPreviewEdge93==='function'&&previewQuality66!=='eco'&&previewReady&&!loading&&!busy()&&!sequenceRun&&!document.hidden&&player.paused&&!player.seeking&&player.readyState>=2&&!previewDissolve;
}
// Brightest value of a tiny copy; 0 is an empty or black picture.
function glow93(from){
  const c=glow93.canvas??=Object.assign(document.createElement('canvas'),{width:16,height:16}),x=c.getContext('2d',{willReadFrequently:true});if(!x)return 0;
  x.fillStyle='#000';x.fillRect(0,0,16,16);try{x.drawImage(from,0,0,16,16);}catch{return 0;}
  return x.getImageData(0,0,16,16).data.reduce((m,v,i)=>i%4===3?m:Math.max(m,v),0);
}
// How large the next picture may be, from how long this one took.
function judge99(){const x=sharp93;x.of=project();x.tried=x.edge;x.own=editorCore.originalPreviewLimit99(x.edge,x.cost);}
// One more step towards the original size, when it will not hold up the page.
// Asked after every drawing: a jump in time can stop the step before it is drawn,
// and Safari's engine jumps by itself to correct its picture.
function step99(){
  if(typeof original99!=='function'||!original99()||!sharp93.on||sharp93.refused===project())return;
  if(sharp93.of===project()&&sharp93.tried===sharp93.edge&&sharp93.own<=sharp93.edge*1.08)return;
  const own=projectFrameSize(project(),current(),3840);if(Math.max(own.width,own.height)>sharp93.edge+2)settle93();
}
// After one slow drawing the next is smaller. When that was quick again, the sharp picture
// is drawn by itself: nobody may touch anything for a while. A slow one ends the steps.
function grow138(){
  if(typeof original99==='function'&&original99()||!sharp93.on||!still93(current()))return;
  const size=previewSize93(project(),current(),previewLowEdge93(project()));
  if(Math.max(size.width,size.height)>Math.max(canvas.width,canvas.height))settle93();
}
function settle93(again=0){
  if(typeof again!=='number')again=0;
  clearTimeout(sharp93.timer);sharp93.timer=null;if(!still93(current())||canvas.hidden||sliderLive108())return;
  sharp93.timer=setTimeout(()=>{
    sharp93.timer=null;if(!still93(current())||canvas.hidden||sliderLive108())return;if(dragging93()){settle93();return;}
    // Safari can hand over an empty picture although the video says it is ready.
    // Never replace a good picture with it: wait, and otherwise keep the light one.
    if(glow93(player)<=2&&glow93(canvas)>4){if(again<20)settle93(again+1);return;}
    sharp93.on=sharp93.settling=true;
    try{
      const size=previewSize93(project(),current(),previewLowEdge93(project()));
      if(size.width===canvas.width&&size.height===canvas.height){paint();sharp93.cost=0;step99();grow138();return;}
      paint();
    }finally{sharp93.settling=false;if(typeof syncPreviewQuality66==='function')syncPreviewQuality66();}
    step99();grow138();
  },180);
}
// W144: how large the picture may be while it plays, where the chip does the colours or none
// are needed. 0: the older, smaller sizes, also wherever there is no chip. A phone that is too slow steps down by itself.
function playing144(p){
  if(typeof previewQuality66==='undefined'||previewQuality66==='eco'||typeof toneReady144!=='function'||!chip144())return 0;
  return p.clips.every(c=>!c.effects42&&!c.advancedGrade&&(!TONE_KEYS.some(k=>c.grade[k])||toneReady144(c)))?960:0;
}
// The same under a moving slider: larger only where the chip really draws what is being
// chosen, which the saved clip does not show yet. 0: the older, smaller sizes.
function sliding144(p,slider){
  const d=slider.candidate,low=typeof picture93!=='undefined'&&(picture93.tired||picture93.small&&picture93.small<=480);
  if(slider.advanced||low||typeof toneReady144!=='function'||typeof playing144!=='function')return 0;
  if(!canColour&&!TONE_KEYS.some(k=>d.grade[k])&&BASIC_KEYS.some(k=>d.grade[k]))return 0;
  return toneReady144(d)&&playing144({clips:p.clips.map(c=>c===slider.clip?d:c)})?640:0;
}
function previewLowEdge93(p){
  const base=p.clips.some(clip=>TONE_KEYS.some(k=>clip.grade[k]))?480:editorCore.restorationPreviewEdge?.(p)??960;
  return typeof previewQualityEdge66==='function'?previewQualityEdge66(base):base;
}
// Original size: the largest this project allows, and 1440 px where a larger picture was refused.
// After every change it starts there again: how long the new picture takes is not known yet.
const original99=()=>typeof previewQuality66!=='undefined'&&previewQuality66==='original'&&typeof editorCore.originalPreviewEdge99==='function';
function previewSize93(p,c,low){
  if(original99()){
    const own=projectFrameSize(p,c,3840),edge=editorCore.originalPreviewEdge99(Math.max(own.width,own.height),low,sharp93.refused===p?1440:Math.max(low,sharp93.of===p?sharp93.own:Math.min(1440,sharp93.own)));
    sharp93.edge=edge;return projectFrameSize(p,c,edge);
  }
  const small=projectFrameSize(p,c,low),edge=editorCore.sharpPreviewEdge93(small,canvas.getBoundingClientRect(),window.devicePixelRatio||1,low,Math.max(low,sharp93.limit));
  sharp93.edge=edge;return edge===low?small:projectFrameSize(p,c,edge);
}
// Draws for the screen, with every clip as large as in the saved file.
function forScreen93(work){
  if(typeof editorCore.asInFile93!=='function')return work();
  let frame=null;try{frame=editorCore.fileSize93(project(),$('exportProfile')?.value);}catch{}
  return editorCore.asInFile93(frame,work);
}
// Another export size can change how large a small clip is.
let shownSize93='';
function syncFileSize93(){
  const size=$('exportProfile')?.value??'';if(size===shownSize93)return;const first=!shownSize93;shownSize93=size;
  if(!first&&current()&&previewReady&&!loading&&!busy()&&!sequenceRun&&player.paused&&!document.hidden)paint();
}
function resizePreview(c){
  const p=project(),keen=typeof sharp93!=='undefined',slider=typeof sliderLive108==='function'&&sliderLive108(),sharp=keen&&!slider&&sharp93.on&&still93(c);
  // A drag measures against the picture it started on.
  if(sharp&&dragging93()&&!canvas.hidden)return;
  if(slider){
    // Interactive grading is bounded independently of the selected export and
    // resting preview quality. Recompute the normal size after release/cancel.
    previewFrameSize=projectFrameSize(p,c,(typeof sliding144==='function'?sliding144(p,slider):0)||Math.min(previewLowEdge93(p),slider.advanced?360:480));
    previewFrameOwner=null;if(keen)sharp93.frame=false;
  }else if(p!==previewFrameOwner||sharp||keen&&sharp93.frame){
    const base=p.clips.some(clip=>TONE_KEYS.some(k=>clip.grade[k]))?480:editorCore.restorationPreviewEdge?.(p)??960;
    const edge=typeof previewQualityEdge66==='function'?previewQualityEdge66(base):base;
    const small=!sharp&&typeof picture93!=='undefined'&&!player.paused&&picture93.small||edge,wide=!sharp&&typeof playing144==='function'&&!player.paused?playing144(p):0;
    previewFrameSize=sharp?previewSize93(p,c,edge):projectFrameSize(p,c,wide?Math.min(wide,picture93.small||wide):Math.min(edge,small));
    previewFrameOwner=p;if(keen)sharp93.frame=sharp;
  }
  const size=previewFrameSize;
  if(canvas.width!==size.width||canvas.height!==size.height){canvas.width=size.width;canvas.height=size.height;if(typeof $==='function'&&typeof syncPreviewQuality66==='function')syncPreviewQuality66();}
}
function previewQualityEdge66(base){
  if(typeof editorCore.previewEdge66!=='function')return base;
  if(typeof previewQuality66==='undefined')return base;
  const mobile=typeof window!=='undefined'&&typeof window.matchMedia==='function'&&window.matchMedia('(max-width: 820px), (pointer: coarse)').matches;
  return editorCore.previewEdge66(base,previewQuality66,mobile);
}
function syncPreviewQuality66(){
  const el=$('previewQuality66'),info=$('previewInfo66');if(!el||!info)return;
  el.disabled=busy()||loading||!!sequenceRun||!player.paused||typeof editorCore.previewEdge66!=='function';
  const value=current()&&previewReady?canvas.width+' × '+canvas.height+' preview':'Preview only';
  if(info.textContent!==value)info.textContent=value;
  // Original size says on the picture what is really shown.
  const tag=$('previewSize99');if(!tag||typeof editorCore.previewSizeText99!=='function')return;
  const c=current(),own=c&&previewReady&&previewQuality66==='original'?editorCore.previewSizeText99(canvas.width,canvas.height,{width:c.source.width,height:c.source.height},!player.paused,projectFrameSize(project(),c,3840)):'';
  if(tag.textContent!==own)tag.textContent=own;tag.hidden=!own;
}
// Before / After. The original is drawn on its own canvas above the preview, so
// the preview, the project, undo, saving and export never notice it.
const compare93={on:false,hold:false,split:false,cut:50,clip:null,frame:0,drawn:''};
function stopCompare93(){
  const x=compare93;x.on=x.hold=false;x.clip=null;x.drawn='';cancelAnimationFrame(x.frame);x.frame=0;syncCompare93();
}
function syncCompare93(){
  const box=typeof document==='undefined'?null:document.getElementById('compare93');if(!box||typeof editorCore.plainClip93!=='function')return;
  const x=compare93,c=current(),shown=x.on||x.hold;
  if(shown&&(!c||busy()||!sequenceRun&&(c.id!==x.clip||!editorCore.lookChanged93(c)))){stopCompare93();return;}
  const changed=editorCore.lookChanged93(c),ready=changed&&!busy(),b=$('beforeAfter93'),split=shown&&x.split&&!x.hold;
  box.hidden=!c;b.setAttribute('aria-pressed',String(shown));b.setAttribute('aria-disabled',String(!ready));if($('hold121')){$('hold121').setAttribute('aria-disabled',String(!ready));$('hold121').hidden=!ready||x.on;}
  b.title=ready?'Hold to see the original, or tap to switch':changed?'Available when the current task ends':'This clip has no changes to compare yet';
  placeCompare93();
  $('split93').hidden=!x.on;$('split93').setAttribute('aria-pressed',String(x.split));
  const visible=shown&&!!x.drawn;$('before93').hidden=$('tagBefore93').hidden=!visible;$('line93').hidden=$('tagAfter93').hidden=!visible||!split;if(visible)layCompare93();
  if(shown&&!x.frame)x.frame=requestAnimationFrame(drawCompare93);
}
// Where people compare, nothing may lie over the picture: the buttons go beside
// it, or under it when it fills the width. A button that is only held stays put.
function placeCompare93(){
  const box=$('compare93'),screen=canvas.parentElement,b=$('beforeAfter93');if(box.hidden||!canvas.width||!screen.clientWidth)return;
  const W=screen.clientWidth,H=Math.min(screen.clientHeight,W*canvas.height/canvas.width),tall=canvas.height/canvas.width,side=(W-H/tall)/2,ready=editorCore.lookChanged93(current());
  if(screen.dataset.compare93!=='beside')compare93.room=Math.max(b.offsetWidth,$('hold121')?.offsetWidth||0)+4;
  // On a phone held sideways height is short: narrow buttons beside the picture then leave it larger.
  const low=typeof matchMedia==='function'&&matchMedia('(orientation:landscape) and (max-height:520px)').matches&&Math.min(screen.clientHeight,(W-70)*tall)>Math.min(screen.clientHeight-52,W*tall);
  const place=!ready?'corner':side>=compare93.room?'side':!compare93.on?'corner':low?'beside':'under';
  if(screen.dataset.compare93!==place)screen.dataset.compare93=place;
}
function drawOriginal93(c){
  const x=compare93,top=$('before93'),held=c.id+'/'+canvas.width+'x'+canvas.height+'/'+player.currentTime+'/'+JSON.stringify([c.orient,c.framing]);
  if(previewReady&&!loading&&!canvas.hidden&&(held!==x.drawn||!player.paused)&&player.readyState>=2&&!player.seeking&&!(glow93(player)<=2&&glow93(canvas)>4)){
    try{
      if(top.width!==canvas.width||top.height!==canvas.height){top.width=canvas.width;top.height=canvas.height;}
      top.getContext('2d',{willReadFrequently:true});
      if(forScreen93(()=>drawFrame(player,top,editorCore.plainClip93(c),null,true))){const first=!x.drawn;x.drawn=held;if(first)syncCompare93();}
    }catch(e){stopCompare93();status(errorText(e));return false;}
  }
  return true;
}
function drawCompare93(){
  const x=compare93;x.frame=0;if(!x.on&&!x.hold)return;placeCompare93();
  const c=current();
  if(!c||busy()){stopCompare93();return;}
  // While the video plays, paint() draws the original together with the edit.
  if(player.paused&&!jump93.away&&!drawOriginal93(c))return;
  layCompare93();
  if(!x.frame)x.frame=requestAnimationFrame(drawCompare93);
}
// Exactly over the picture, wherever the stage puts it.
function layCompare93(){
  const x=compare93,top=$('before93'),line=$('line93'),r=canvas.getBoundingClientRect(),s=top.offsetParent?.getBoundingClientRect()??canvas.parentElement.getBoundingClientRect(),k=Math.min(r.width/canvas.width,r.height/canvas.height),w=canvas.width*k,h=canvas.height*k,
    left=r.left-s.left-canvas.parentElement.clientLeft+(r.width-w)/2,at=r.top-s.top-canvas.parentElement.clientTop+(r.height-h)/2,split=x.split&&!x.hold;
  Object.assign(top.style,{left:left+'px',top:at+'px',width:w+'px',height:h+'px',clipPath:split?'inset(0 '+(100-x.cut)+'% 0 0)':'none'});
  Object.assign(line.style,{left:left+w*x.cut/100+'px',top:at+'px',height:h+'px'});
}
function initCompare93(){
  if(typeof ResizeObserver==='function')new ResizeObserver(()=>{placeCompare93();if(compare93.on&&!$('before93').hidden)layCompare93();}).observe(canvas.parentElement);
  const b=$('beforeAfter93'),line=$('line93'),x=compare93;let press=null,tapped=0;
  const allowed=()=>{const c=current();if(c&&!busy()&&editorCore.lookChanged93(c))return true;status(c&&editorCore.lookChanged93(c)?'You can compare when the current task ends.':'This clip has no changes to compare yet.');return false;};
  const start=()=>{const c=current();if(x.clip!==c.id)x.drawn='';x.clip=c.id;if(/no changes to compare|You can compare|clips? added\./.test($('status').textContent))status('');};
  const toggle=()=>{if(x.on){stopCompare93();return;}start();x.on=true;syncCompare93();};
  b.addEventListener('pointerdown',e=>{
    if(e.button||!allowed())return;press={id:e.pointerId,at:performance.now()};start();x.hold=true;syncCompare93();
  });
  // Released anywhere: a short tap switches, a longer press only looked.
  const end=e=>{
    if(!press||e.pointerId!==press.id)return;const short=e.type==='pointerup'&&performance.now()-press.at<300;press=null;x.hold=false;tapped=performance.now();
    if(short)toggle();else if(!x.on)stopCompare93();else syncCompare93();
  };
  window.addEventListener('pointerup',end);window.addEventListener('pointercancel',end);
  window.addEventListener('blur',()=>{if(press)end({pointerId:press.id,type:'pointercancel'});});
  b.addEventListener('contextmenu',e=>e.preventDefault());
  // W121: only looks, never switches. The same with the space bar or Enter held.
  const only=$('hold121');
  if(only){
    let key=false;const stop=()=>{if(!key)return;key=false;x.hold=false;if(!x.on)stopCompare93();else syncCompare93();};
    only.addEventListener('pointerdown',e=>{if(e.button||press||!allowed())return;press={id:e.pointerId,at:-1e9};start();x.hold=true;syncCompare93();});
    only.addEventListener('contextmenu',e=>e.preventDefault());
    only.addEventListener('keydown',e=>{if(e.key!==' '&&e.key!=='Enter')return;e.preventDefault();if(key||e.repeat||!allowed())return;key=true;start();x.hold=true;syncCompare93();});
    only.addEventListener('keyup',stop);only.addEventListener('blur',stop);
  }
  // Keyboard and screen readers send a click without a pointer.
  b.addEventListener('click',()=>{if(performance.now()-tapped<700)return;if(allowed())toggle();});
  $('split93').addEventListener('click',()=>{x.split=!x.split;syncCompare93();});
  const move=v=>{x.cut=Math.round(Math.min(100,Math.max(0,v)));line.setAttribute('aria-valuenow',String(x.cut));line.setAttribute('aria-valuetext',x.cut+'% original');if(!$('before93').hidden)layCompare93();};
  let drag=null;
  line.addEventListener('pointerdown',e=>{if(e.button)return;drag=e.pointerId;line.setPointerCapture(drag);e.preventDefault();line.focus({preventScroll:true});});
  line.addEventListener('pointermove',e=>{if(drag!==e.pointerId)return;const r=canvas.getBoundingClientRect(),w=canvas.width*Math.min(r.width/canvas.width,r.height/canvas.height);move(100*(e.clientX-r.left-(r.width-w)/2)/w);});
  for(const n of ['pointerup','pointercancel'])line.addEventListener(n,()=>{drag=null;});
  line.addEventListener('keydown',e=>{const by={ArrowLeft:-5,ArrowDown:-5,ArrowRight:5,ArrowUp:5}[e.key];const to=by?x.cut+by:e.key==='Home'?0:e.key==='End'?100:null;if(to===null)return;e.preventDefault();e.stopPropagation();move(to);});
  syncCompare93();
}
function initPreviewQuality66(){
  const el=$('previewQuality66');if(!el||!editorCore.previewEdge66)return;
  el.value=previewQuality66;
  const media=typeof window.matchMedia==='function'?window.matchMedia('(max-width: 820px), (pointer: coarse)'):null;
  media?.addEventListener?.('change',()=>{
    if(previewQuality66!=='auto')return;
    previewFrameOwner=null;
    if(current()&&previewReady&&!loading&&!busy()&&player.paused&&!document.hidden)paint();
  });
  el.addEventListener('change',()=>{
    if(busy()||loading||sequenceRun||!player.paused||!['auto','detail','original','eco'].includes(el.value)){el.value=previewQuality66;return;}
    previewQuality66=el.value;previewFrameOwner=null;
    if(current()&&previewReady&&!document.hidden){
      resizePreview(current());
      paint();if(previewQuality66==='original')settle93();
    }
    syncPreviewQuality66();
  });
  syncPreviewQuality66();
  // Stopping, turning the phone or resizing the stage: draw for the new size.
  player.addEventListener('pause',pictureRest93);player.addEventListener('pause',settle93);
  if(typeof ResizeObserver==='function')new ResizeObserver(settle93).observe(canvas);
}
// W123: an effect whose strength is being moved, shown at once and kept by the next edit.
let effectDraft123=null;
function draftEffect123(effect){
  const c=current();if(!c||busy()||loading||!previewReady||document.hidden)return;
  effectDraft123={owner:project(),id:c.id,effect};if(player.paused)paint();
}
function paint(){
  if(typeof jump93!=='undefined'&&jump93.away)return true;
  let c=current();if(c&&typeof sliderPreview108==='function')c=sliderPreview108(c);if(c&&typeof framingDraft93!=='undefined'&&framingDraft93)c={...c,framing:framingDraft93};if(c&&typeof effectDraft123!=='undefined'&&effectDraft123?.owner===project()&&effectDraft123.id===c.id)c={...c,effect123:effectDraft123.effect};if(!c||loading||!previewReady)return false;
  try{
    const keen=typeof sharp93!=='undefined';
    // Direct sharp drawing only where the last one was quick enough to follow a finger.
    if(keen&&(sliderLive108()||!sharp93.settling&&!dragging93()&&(!still93(c)||sharp93.cost>30)))sharp93.on=false;
    const from=performance.now();
    if(canvas.hidden)canvas.width=canvas.width;resizePreview(c);
    const draw=()=>drawFrame(player,canvas,c),show=()=>typeof forScreen93==='function'?forScreen93(draw):draw();
    if(!show()){if(keen&&sharp93.on){if(typeof original99==='function'&&original99()&&sharp93.edge>1440)sharp93.refused=project();sharp93.on=false;sharp93.cost=Infinity;resizePreview(c);show();}return true;}
    if(keen){if(sharp93.on&&!dragging93()){sharp93.cost=performance.now()-from;if(sharp93.settling){if(typeof original99==='function'&&original99())judge99();else sharp93.limit=editorCore.sharpPreviewLimit93(sharp93.edge,sharp93.cost);}}else if(!sharp93.on)settle93();if(!sharp93.settling&&typeof step99==='function')step99();}
    if(typeof compare93!=='undefined'&&(compare93.on||compare93.hold)&&!player.paused&&!busy())drawOriginal93(c);
    lastPaintedPreviewTime85=player.currentTime;canvas.hidden=false;updateClock();if(typeof paintMattePreview==='function')paintMattePreview(c);if(typeof paintScope47==='function')paintScope47(c);return true;}
  catch(e){
    // Some effects end below 4K. The picture is then shown at 1440 px, as in the other settings.
    if(typeof sharp93!=='undefined'&&sharp93.on&&sharp93.edge>1440&&typeof original99==='function'&&original99()&&sharp93.refused!==project()){sharp93.refused=project();return paint();}
    previewStop();status(errorText(e));return false;}
}
function applyPreviewRate(rate){
  // Native pitch preservation where supported; not a guarantee of audio
  // quality or generated slow-motion frames.
  try{if('preservesPitch' in player)player.preservesPitch=true;
  else if('webkitPreservesPitch' in player)player.webkitPreservesPitch=true;}catch{}
  if(player.playbackRate!==rate)player.playbackRate=rate;
  if(player.playbackRate!==rate)throw new Error('This browser cannot preview the selected speed.');
}
function finishClip(){
  const c=current();if(!c||loading||!previewReady||(!player.ended&&player.currentTime<c.end))return;
  const run=sequenceRun;
  if(run?.transitioning)return;
  if(run&&player.playbackRate!==clipSpeed(c)){previewStop();status('Selected preview speed was interrupted.');return;}
  if(player.ended&&player.currentTime<c.end-.05){
    previewStop();status('Preview ended before the selected trim range.');return;
  }
  if(!run){if(!sequenceCompleted){previewStop();updateClock();}return;}
  if(run.project!==project()){previewStop();return;}
  const t=timeline(),segment=t.byId.get(selected),next=segment?t.segments[segment.index+1]:null;
  if(!next){previewStop();sequenceCompleted=true;updateClock();status('Project preview finished.');return;}
  run.transitioning=true;previewStop(true);void playSequencePart(run,next);
}
// Drawing on every screen refresh, new picture or not, can use up a slow
// machine: Safari then never gets to deliver the next picture, and the preview
// freezes while the sound goes on. So draw when a picture arrives. Without one,
// moving titles still go on, the more rarely the longer one drawing takes.
// Where drawing is slow, the playing picture gets smaller, in two steps at most;
// standing still it is as sharp as ever. A chosen quality is left alone.
const picture93={asked:false,fresh:true,at:0,cost:0,slow:0,small:0,tired:false,held:0};
// W144: a chip that was too slow, while playing or under a slider, is not asked again for a
// larger picture under a finger. Standing still the picture is as sharp as ever.
function sliderCost144(cost){const x=picture93;x.held=cost>60?x.held+1:0;if(x.held>=3)x.tired=true;}
function pictureCost93(cost){
  // Far too slow counts double, so the start of a comparison does not stutter for long.
  const x=picture93;x.cost=cost;
  // The first pictures after the start or after a new size are always slow (W144).
  if(x.grace>0){x.grace--;return;}
  x.slow=cost>20?x.slow+(cost>40?2:1):0;
  if(x.slow<3||x.small===360||previewQuality66!=='auto'&&previewQuality66!=='original')return;
  const now=Math.max(canvas.width,canvas.height);x.slow=0;x.small=now>720?640:now>480?480:360;if(x.small<=480)x.tired=true;x.grace=3;previewFrameOwner=null;
}
function pictureRest93(){
  const x=picture93;x.slow=0;if(!x.small||!player.paused)return;
  x.small=0;previewFrameOwner=null;if(!still93(current())&&!sequenceRun&&!busy())paint();
}
// Only these change without a new picture. Drawing the same picture again takes
// time from the player: comparing in Safari it stuttered at the start.
function movesBetween93(c){return !c||!!(c.motionKeys||c.reframeKeys||c.effects42||c.visualEffects||c.visualLayers||c.textCues||typeof previewDissolve!=='undefined'&&previewDissolve);}
function pictureDue93(){
  const x=picture93;if(typeof player.requestVideoFrameCallback!=='function')return true;
  if(!x.asked){x.asked=true;player.requestVideoFrameCallback(()=>{x.asked=false;x.fresh=true;});}
  const now=performance.now();if(!x.fresh&&now-x.at<(movesBetween93(current())?Math.min(250,Math.max(33,4*x.cost)):250))return false;
  x.fresh=false;x.at=now;return true;
}
function tick(){
  const c=current();if(!c||loading||!previewReady)return;
  if(player.playbackRate!==clipSpeed(c)){previewStop();status('Selected preview speed was interrupted.');return;}
  if(player.currentTime>=c.end||player.ended){finishClip();return;}
  if(player.paused){if(typeof stopIndependentAudio==='function')stopIndependentAudio();return;}
  if(typeof syncAudioPreview==='function'&&!syncAudioPreview())return;
  if(!pictureDue93()){frame=requestAnimationFrame(tick);return;}
  if(paint()){pictureCost93(performance.now()-picture93.at);picture93.at=performance.now();frame=requestAnimationFrame(tick);}
}
function readExportSettings51(){
  if(!$('exportMode51')||typeof editorCore.exportSettings51!=='function')return null;
  return editorCore.exportSettings51({mode:$('exportMode51').value,profile:$('exportProfile').value,format:$('exportFormat51').value,fps:Number($('exportFPS51').value),bitrate:$('exportBitrate51').value===''?NaN:Number($('exportBitrate51').value)*1e6,audioBitrate:Number($('exportAudio51').value),encoder:$('exportEncoder51').value});
}
function exportSupport(){
  const Audio=window.AudioContext||window.webkitAudioContext;
  if(!window.MediaRecorder||typeof MediaRecorder.isTypeSupported!=='function'||!Audio||
     typeof canvas.captureStream!=='function')return null;
  // Capability refresh must not throw while a profile field is empty or invalid.
  // exportChoice() reports the precise validation error before probing.
  try{const v=readExportSettings51();return v?editorCore.pickExportMime51(t=>MediaRecorder.isTypeSupported(t),v.format,v.fps):pickMime(t=>MediaRecorder.isTypeSupported(t));}catch{return null;}
}
// Turn a technical refusal into what the person can do next. The original
// reason is always kept; nothing here changes what is allowed.
function explainExport82(issue,seconds=0){
  const tips=[
    [/^Invalid export duration/,seconds<1?'Exports need at least 1 second of video.':'This project is '+seconds.toFixed(1)+' s long. '+(seconds>600?'Up to 10 minutes can be saved for now. Shorten it.':typeof $==='function'&&/^offline/.test($('exportEngine52')?.value)?'This render engine allows up to 60 s. Choose Real-time with audio for up to 180 s.':'From 60 s up to 180 s, the browser needs private storage, which Private Browsing may not give. Open a normal window, or shorten it.')],
    [/^A video over 3 minutes needs/,'Safari added it in version 26 (iOS 26). Update iOS, or shorten the video to 3 minutes.'],
    [/^Offline WebCodecs is unavailable/,'Choose Real-time with audio. On iPhone, updating iOS may add exact-timing export.'],
    [/^(Offline audio encoding|Frame-accurate encoding) is unavailable/,'Exact timing with sound needs audio encoding, which Safari added in version 26 (iOS 26). Update iOS, or choose Real-time with audio.'],
    [/^No (compatible WebCodecs|frame-accurate)/,'Try MP4, 30 FPS and a smaller size, or Real-time with audio.'],
    [/^Offline audio source exceeds/,'Trimming does not reduce the original file. Use a shorter or smaller source, or choose Real-time with audio.'],
    [/^Offline audio exceeds the bounded decode budget/,'Use fewer or shorter audio sources, or choose Real-time with audio.'],
    [/^Changed clip speeds need/,'Set clips to 1x, or close other apps and retry the real-time export.'],
    [/^A changed speed needs/,'Safari added it in version 26 (iOS 26). Update iOS, or set clips and tracks to 1x. Your speed change still plays in the preview.'],
    [/^This sound needs/,'Safari added it in version 26 (iOS 26). Update iOS, use a sound file of up to 60 s and 12 MB, or keep the project within 60 s.'],
    [/^Added sound file is over/,'Use a shorter or smaller sound file. Trimming it here does not make the file smaller.'],
    [/^Advanced colours need/,'Safari added it in version 26 (iOS 26). Update iOS, or reset Advanced colour. Your colours still show in the preview.'],
    [/^Light changes need/,'Safari added it in version 26 (iOS 26). Update iOS, or reset the light sliders. Your light changes still show in the preview.'],
    [/^Speed-adjusted (audio )?export is/,'Choose Real-time with audio and up to 60 s for a changed speed with added sound, or set clips and tracks to 1x.'],
    [/^Disk-backed export requires/,'Update your browser, leave Private Browsing, or keep the project within 60 s and choose Real-time with audio.'],
    [/^The requested recording format is unavailable/,(typeof MediaRecorder==='function'?'Set the format to Automatic or MP4.':'This browser cannot record video. Choose an offline engine under Export settings, or open the editor in Safari on iPhone.')]
  ];
  const tip=tips.find(([pattern])=>pattern.test(issue))?.[1];return tip&&!issue.includes(tip)?issue+' '+tip:issue;
}
function projectSeconds82(p){try{return editorCore.buildTimeline(p).duration||0;}catch{return 0;}}
// W148: over 3 minutes a mixed sound took a quarter more memory than under it, and nearly half
// more at 10 minutes. A phone may close a page for that, after minutes of work.
const tooLong148='On a phone, a video with added or changed sound or speed can be up to 3 minutes. Shorten it, or save it on a computer.';
const noExact92='A changed speed needs exact rendering, which this browser does not have.',noExact114='This sound needs exact rendering, which this browser does not have.',noExact142='A video over 3 minutes needs exact rendering, which this browser does not have.';
const noExactFor114=p=>[...p.clips,...(p.audioTracks??[])].some(x=>x.rampStep||Object.hasOwn(x,'speed')&&x.speed!==1)?noExact92:editorCore.hasAudioEdits?.(p)===false?noExact142:noExact114;
const noLarge99='A look, colour layer or cross-dissolve above 1280 px needs exact rendering, which this browser does not have. Choose Standard or a smaller size.';
const exactHere92=()=>[window.VideoEncoder,window.VideoFrame,window.OfflineAudioContext||window.webkitOfflineAudioContext].every(x=>typeof x==='function')&&soundHere99();
// A browser without any sound encoder (Safari before 26) uses the one in
// video-aac.mjs, for MP4 only; supportedAudioEncoder53 decides per format.
function soundHere99(){return typeof window.AudioEncoder==='undefined'||typeof window.AudioEncoder==='function'&&typeof window.AudioData==='function';}
// Names what is in the way: the light sliders, or only the advanced colours.
const lightWord95=()=>project().clips.some(c=>TONE_KEYS.some(k=>c.grade[k]))?['Light changes','the light sliders']:['Advanced colours','Advanced colour'];
const noLight95=()=>lightWord95()[0]+' need exact rendering, which this browser does not have.';
// A project over 60 seconds is saved through private storage by itself: nobody
// should have to find the engine for it. What that way cannot save keeps its reason.
const storageHere99=()=>typeof window.navigator?.storage?.getDirectory==='function'&&typeof window.navigator?.locks?.request==='function';
function longAuto99(p,settings){
  if(!settings||$('exportEngine52')?.value!=='realtime'||!storageHere99())return false;
  const seconds=projectSeconds82(p);return seconds>editorCore.LIMITS.exportSeconds&&seconds<=editorCore.EXPORT54_LIMITS.seconds;
}
// The new look names the export choices in plain words; its messages follow.
function plain115(text){return typeof document!=='undefined'&&document.documentElement?.dataset?.studio==='new'&&typeof editorCore.plainExport115==='function'?editorCore.plainExport115(text):text;}
// What is saved: the project, or the same project without its sound. The edit
// on screen stays as it is, and the same project gives the same copy.
let silent115={of:null,project:null};
const soundOn115=()=>$('exportSound115')?.checked!==false;
function exportProject115(){
  const p=project();if(soundOn115()||!p.clips.length)return p;
  if(silent115.of!==p)silent115={of:p,project:editorCore.withoutSound115(p)};
  return silent115.project;
}
function exportChoice(){
  const choice=exportChoice95();
  if(choice?.plan?.large99&&!choice.plan.offline52&&!exactHere92()){if(typeof exportIssue51!=='undefined')exportIssue51=noLarge99;return null;}
  if(!choice?.plan?.light95||choice.plan.offline52)return choice;
  const issue=!exactHere92()?noLight95():choice.plan.requirePowerEfficient?lightWord95()[0]+' cannot use power-efficient encoding. Choose Browser-managed.':'';
  if(!issue)return choice;
  if(typeof exportIssue51!=='undefined')exportIssue51=issue;return null;
}
function exportChoice95(){
  const reject=message=>{if(typeof exportIssue51!=='undefined')exportIssue51=message;return null;};
  if(typeof exportIssue51!=='undefined')exportIssue51='';
  if(typeof document!=='undefined'&&document.hidden)return reject('Keep the editor in the foreground to export.');
  if(busy()||loading)return reject('Wait for the active operation to finish.');
  if(!project().clips.length)return reject('Add a video to export.');
  if(!previewReady)return reject('Open a decoded clip preview before exporting.');
  const p=typeof exportProject115==='function'?exportProject115():project(),original=originalCopyPlan(p);
  let settings=null;try{settings=typeof readExportSettings51==='function'?readExportSettings51():null;}catch(e){if(typeof exportIssue51!=='undefined')exportIssue51=errorText(e);return null;}
  if(p.clips.some(c=>c.visualLayers?.some(l=>editorCore.isMovingVisualLayer?.(l)?sources.get(l.source.id)?.frames?.length!==editorCore.movingLayerFrameCount(l.source):!sources.get(l.source.id)?.bitmap)))return reject('An overlay source or prepared frame is missing. Relink or remove the overlay.');
  const diskMode=$('exportEngine52')?.value==='disk',offlineAudio=$('exportEngine52')?.value==='offline-audio',offline=offlineAudio||$('exportEngine52')?.value==='offline';
  if(original&&!offline&&!diskMode&&(!settings||!editorCore.forceEncoding51(settings))&&typeof File==='function'&&sources.has(original.source.id))return {mode:'original',original};
  if(offline){try{
    if(!settings||typeof window.VideoEncoder!=='function'||typeof window.VideoFrame!=='function')throw new Error('Offline WebCodecs is unavailable in this browser.');
    if(!offlineAudio&&editorCore.hasAudioEdits(p))throw new Error('This offline mode does not support these audio edits. Choose Offline WebCodecs (mixed audio) or real-time export.');
    if(offlineAudio&&(!(window.OfflineAudioContext||window.webkitOfflineAudioContext)||!soundHere99()||typeof window.AudioEncoder!=='function'&&settings.format==='webm'))throw new Error('Offline audio encoding is unavailable in this browser.');
    if(settings.encoder==='efficient')throw new Error('Power-efficient reporting is for real-time encoding. Choose Browser-managed and an offline hardware preference.');
    const base=offlineAudio?editorCore.offlineAudioPlan53(p):editorCore.sequenceRenderPlan(p);
    if(base.segments.length>editorCore.AUDIO_EXPORT_LIMITS.segments)throw new Error('Export supports up to 32 video clips.');
    const plan=editorCore.advancedExportPlan51(p,{...base,offline52:true,offlineAudio53:offlineAudio},settings),format=settings.format==='auto'?'mp4':settings.format;
    if(!plan.segments.every(s=>sources.has(s.clip.source.id))||offlineAudio&&!plan.audioMix.every(t=>sources.has(t.source.id)))throw new Error('Missing source media.');
    return {mode:'offline',plan:{...plan,offline52:true,offlineAudio53:offlineAudio,audioBitrate:offlineAudio?plan.audioBitrate:0,hardware52:$('exportHardware52').value},mime:'video/'+format};
  }catch(e){if(typeof exportIssue51!=='undefined')exportIssue51=errorText(e);return null;}}
  const auto=typeof longAuto99==='function'&&longAuto99(p,settings);
  if(diskMode||auto){try{
    if(!settings||typeof window.navigator?.storage?.getDirectory!=='function'||typeof window.navigator?.locks?.request!=='function')throw new Error('Disk-backed export requires browser local private storage and Web Locks.');
    const mime=exportSupport();if(!mime)throw new Error('The requested recording format is unavailable.');
    const plan=editorCore.advancedExportPlan51(p,editorCore.longSequenceExportPlan54(p),settings);
    if(!plan.segments.every(s=>sources.has(s.clip.source.id))||plan.audioMix&&!plan.audioMix.every(t=>sources.has(t.source.id)))throw new Error('Missing source media.');
    if(plan.audioMix&&plan.duration>editorCore.EXPORT54_LIMITS.mixedSeconds&&window.matchMedia?.('(pointer:coarse)').matches)throw new Error(tooLong148);
    if(plan.exactOnly92&&!exactHere92())throw new Error(noExactFor114(p));
    if(plan.exactOnly92&&plan.requirePowerEfficient)throw new Error('Added sound or a changed speed cannot use power-efficient encoding here. Choose Browser-managed.');
    return {mode:'disk',...(auto?{auto99:true}:{}),plan,mime:typeof editorCore.compatibleMime90==='function'?editorCore.compatibleMime90(mime,plan,t=>MediaRecorder.isTypeSupported(t)):mime};
  }catch(e){exportIssue51=errorText(e);return null;}}
  const mime=exportSupport();if(!mime){if(typeof exportIssue51!=='undefined')exportIssue51='The requested recording format is unavailable in this browser.';return null;}
  const optimize=plan=>settings?editorCore.advancedExportPlan51(p,plan,settings):typeof editorCore.optimizeExportPlan==='function'&&typeof $==='function'&&$('exportProfile')?editorCore.optimizeExportPlan(p,plan,$('exportProfile').value):plan;
  const fit=plan=>typeof editorCore.compatibleMime90==='function'?editorCore.compatibleMime90(mime,plan,t=>MediaRecorder.isTypeSupported(t)):mime;
  try{
    if(editorCore.hasSpeedMix92?.(p)){
      if(!exactHere92())return reject(noExact92);
      const plan=optimize(editorCore.speedMixExportPlan92(p));
      if(!plan.audioMix.every(t=>sources.has(t.source.id))||!plan.segments.every(s=>sources.has(s.clip.source.id)))return reject('Missing video or audio source media. Relink the original files.');
      if(plan.requirePowerEfficient)return reject('A changed speed cannot use power-efficient encoding. Choose Browser-managed.');
      return {mode:'audio',plan,mime:fit(plan)};
    }
    if(typeof editorCore.steadySpeedExportPlan90==='function'&&!editorCore.hasAudioEdits(p)&&!p.clips.some(c=>c.rampStep)&&p.clips.some(c=>Object.hasOwn(c,'speed'))){
      if(!exactHere92())return reject(noExact92);
      const plan=optimize(editorCore.steadySpeedExportPlan90(p));if(plan.requirePowerEfficient)return reject('A changed speed cannot use power-efficient encoding. Choose Browser-managed.');
      if(!plan.segments.every(s=>sources.has(s.clip.source.id)))return reject('Missing source media. Relink the original files.');
      return {mode:p.clips.length>1?'sequence':'speed',plan,mime:fit(plan)};
    }
    if(p.clips.some(c=>c.rampStep)){
      if(!exactHere92())return reject(noExact92);
      const plan=optimize(editorCore.experimentalRampExportPlan(p));if(plan.requirePowerEfficient)return reject('A changed speed cannot use power-efficient encoding. Choose Browser-managed.');
      if(!plan.segments.every(s=>sources.has(s.clip.source.id)))return reject('Missing source media. Relink the original files.');
      return {mode:'ramp',plan,mime:fit(plan)};
    }
    if(typeof editorCore.audioExportPlan==='function'&&editorCore.hasAudioEdits(p)){
      // A song over 60 seconds is mixed by the exact renderer.
      let mixed;try{mixed=editorCore.audioExportPlan(p);}
      catch(error){if(!/^Audio export (source )?exceeds/.test(error?.message)||typeof editorCore.songExportPlan114!=='function')throw error;mixed=editorCore.songExportPlan114(p);if(!exactHere92())return reject(noExact114);}
      const plan=optimize(mixed);if(plan.exactOnly92&&plan.requirePowerEfficient)return reject('A long sound cannot use power-efficient encoding. Choose Browser-managed.');
      if(plan.audioMix.some(t=>!t.nativeClip)&&!(window.OfflineAudioContext||window.webkitOfflineAudioContext))return reject('Independent audio mixing requires OfflineAudioContext. Use a supported browser.');
      if(!plan.audioMix.every(t=>sources.has(t.source.id))||!plan.segments?.every(s=>sources.has(s.clip.source.id)))return reject('Missing video or audio source media. Relink the original files.');
      return {mode:'audio',plan,mime:fit(plan)};
    }
    if(p.clips.length>1&&typeof editorCore.experimentalSequenceExportPlan==='function'){
      const plan=optimize(editorCore.experimentalSequenceExportPlan(p));
      if(!plan.segments.every(s=>sources.has(s.clip.source.id)))return reject('Missing source media. Relink the original files.');
      return {mode:'sequence',plan,mime:fit(plan)};
    }
    if(p.clips.length===1&&!sources.has(p.clips[0].source.id))return reject('Missing source media. Relink the original file.');
    const single={mode:'record',plan:optimize(exportPlan(p)),mime};return {...single,mime:fit(single.plan)};
  }catch(e){if(typeof exportIssue51!=='undefined')exportIssue51=errorText(e);return null;}
}
// New Auto Edit controls are optional: a previously cached page or missing
// module must not prevent the existing editor from opening.
function autoEditUI(){
  const ui={panel:$('autoEditPanel'),mode:$('autoEditMode'),target:$('autoEditTarget'),targetLabel:$('autoEditTargetLabel'),
    analyze:$('autoEditAnalyze'),cancel:$('autoEditCancel'),progress:$('autoEditProgress'),progressText:$('autoEditProgressText'),
    progressRow:$('autoEditProgressRow'),status:$('autoEditStatus'),results:$('autoEditResults'),discard:$('autoEditDiscard')};
  return Object.values(ui).every(Boolean)?ui:null;
}
function invalidateAutoEdit(message=''){
  autoEditRevision++;autoEditResult=null;
  const ui=autoEditUI();if(!ui)return;
  ui.results.replaceChildren();ui.results.hidden=true;ui.discard.hidden=true;ui.discard.disabled=true;
  if(message)ui.status.textContent=message;
}
function interruptAutoEdit(message){
  analysisAbort?.abort();invalidateAutoEdit(message);syncAutoEdit();
}
function syncAutoEdit(){
  const ui=autoEditUI();if(!ui)return;
  const running=!!analysisAbort,block=busy()||loading||document.hidden;
  ui.mode.disabled=block;ui.targetLabel.hidden=ui.mode.value!=='custom';ui.target.disabled=block||ui.targetLabel.hidden;
  ui.analyze.disabled=block||!project().clips.length||!!project().audioTracks||project().clips.some(c=>Object.hasOwn(c,'audio')||Object.hasOwn(c,'visualLayers')||Object.hasOwn(c,'visualEffects')||Object.hasOwn(c,'motionKeys')||c.rampStep||c.textCues||c.reframeKeys||c.framing&&c.framing.mode!=='enlarge'||c.orient||c.effects42||c.effect123);
  ui.progressRow.hidden=!running;ui.cancel.disabled=!running||analysisAbort.signal.aborted;
  ui.discard.disabled=block||!autoEditResult;
  for(const button of ui.results.querySelectorAll('button[data-auto-edit-apply]'))button.disabled=block||!autoEditResult||!autoEditResult.selections[Number(button.dataset.autoEditApply)]?.some(Boolean);
  for(const input of ui.results.querySelectorAll('input[data-auto-edit-review]'))input.disabled=block||!autoEditResult;
}
function loadAutoEditModules(signal){
  // Load only own editor modules; a cache mismatch/offline file failure is
  // isolated to this feature, not the existing editing tools.
  const ready=autoEditModules?Promise.resolve(autoEditModules):Promise.all([
    import('./video-auto-edit.mjs'),import('./video-auto-edit-sampler.mjs'),import('./video-auto-edit-apply.mjs')
  ]).then(([planner,sampler,apply])=>{
    if(typeof planner.suggestAutoEditsWithReview56!=='function'||typeof sampler.sampleAutoEditProject!=='function'||
       typeof apply.applyAutoEditSuggestion!=='function'||typeof apply.reviewAutoEdit56!=='function')throw new Error('Auto Edit module mismatch.');
    return autoEditModules={planner,sampler,apply};
  });
  return new Promise((resolve,reject)=>{
    let done=false,timer;const finish=(error,value)=>{
      if(done)return;done=true;clearTimeout(timer);signal.removeEventListener('abort',cancel);
      if(error)reject(error);else resolve(value);
    },cancel=()=>finish(aborted());
    signal.addEventListener('abort',cancel,{once:true});
    timer=setTimeout(()=>finish(new Error('Auto Edit files did not load. Refresh the editor when online.')),12000);
    ready.then(value=>finish(null,value),()=>finish(new Error('Auto Edit files are unavailable. Refresh the editor when online.')));
    if(signal.aborted)cancel();
  });
}
function matchingAutoEditFiles(files){
  return Array.from(files).every(([id,file])=>sources.get(id)?.file===file);
}
// Show the proposed cut plan, not a rendered video preview. All values refer
// to the exact captured project; never open another decoder or edit a clip.
function autoEditCutReview(variant,label,clips,projectDuration,evidence,selection,onChange){
  const seconds=n=>n.toFixed(3)+' s';
  const range=(start,end)=>start.toFixed(3)+'–'+seconds(end);
  const review=document.createElement('details');review.className='auto-edit-review';
  const summary=document.createElement('summary');summary.textContent='Review '+label+' cuts';
  const coverage=document.createElement('p');coverage.className='auto-edit-coverage';
  coverage.textContent='Keeps '+seconds(variant.duration)+' of '+seconds(projectDuration)+' on the current timeline.';
  const list=document.createElement('ol');list.className='auto-edit-cuts';
  const rows=[];
  for(const [index,segment] of variant.segments.entries()){
    const entry=clips.get(segment.clipId);
    if(!entry||entry.clip.source.id!==segment.sourceId)throw new Error('Draft source no longer matches the clip.');
    const row=document.createElement('li');
    const name=document.createElement('strong'),file=document.createElement('bdi');
    name.textContent='Original clip '+(entry.index+1)+' · ';file.textContent=entry.clip.source.name||'Unnamed source';name.append(file);
    const source=document.createElement('p');source.textContent='Source: '+range(segment.start,segment.end);
    const timeline=document.createElement('p');timeline.textContent='Draft timeline: '+range(segment.projectStart,segment.projectEnd);
    const timing=document.createElement('p');timing.textContent='Duration: '+seconds(segment.duration)+' · Existing speed: '+segment.speed+'×';
    const keep=document.createElement('label'),input=document.createElement('input');input.type='checkbox';input.checked=selection[index];input.dataset.autoEditReview='cut';keep.append(input,document.createTextNode(' Keep cut '+(index+1)));
    const info=evidence[index],why=document.createElement('p'),warning=document.createElement('p');
    why.textContent='Visual rank '+info.rank+'/100 · '+info.level+' evidence ('+info.support+'/100). '+info.samples+' sample(s), '+info.coverage+'% approximate coverage. '+info.reasons.join('; ')+'.';
    warning.textContent=info.warnings.join('. ');warning.hidden=!info.warnings.length;
    input.addEventListener('change',()=>{selection[index]=input.checked;refresh();onChange();});
    row.append(keep,name,source,timeline,timing,why,warning);list.append(row);rows.push({timeline,segment});
  }
  function refresh(){let boundary=0;rows.forEach(({timeline,segment},i)=>{if(!selection[i]){timeline.textContent='Excluded from reviewed draft';return;}const start=boundary;boundary+=segment.duration;timeline.textContent='Draft timeline: '+range(start,boundary);});coverage.textContent='Keeps '+seconds(boundary)+' of '+seconds(projectDuration)+' on the current timeline.';}
  refresh();review.append(summary,coverage,list);return review;
}
function renderAutoEdit(result){
  const ui=autoEditUI();if(!ui)return;
  const {suggestions,captured}=result,styles={balanced:'Balanced',energetic:'Energetic',detail:'Detail-focused'};
  const clips=new Map(captured.clips.map((clip,index)=>[clip.id,{clip,index}])),projectDuration=totalDuration(captured);
  const cards=suggestions.variants.map((variant,index)=>{
    const card=document.createElement('article');card.className='auto-edit-card';
    const heading=document.createElement('h3');heading.textContent=styles[variant.style]??'Draft';
    const description=document.createElement('p');
    const target=document.createElement('p');
    const button=document.createElement('button');button.type='button';button.className='primary';
    button.dataset.autoEditApply=String(index);button.textContent='Apply draft';
    button.setAttribute('aria-label','Apply '+heading.textContent+' draft');button.disabled=busy()||loading;
    button.addEventListener('click',()=>applyAutoEdit(result,index));
    const framingLabel=document.createElement('label'),framing=document.createElement('input');framing.type='checkbox';framing.dataset.autoEditReview='aspect';framing.checked=result.keepAspect[index];
    framingLabel.append(framing,document.createTextNode(' Keep current project framing'));
    framing.addEventListener('change',()=>{result.keepAspect[index]=framing.checked;});
    const selection=result.selections[index],refresh=()=>{
      const duration=variant.segments.reduce((n,s,i)=>n+(selection[i]?s.duration:0),0),count=selection.filter(Boolean).length;
      description.textContent=count+' selected cut(s) · '+duration.toFixed(2)+' s';
      target.textContent=!count?'Keep at least one cut':Math.abs(duration-suggestions.targetSeconds)<=1e-9?'Target duration reached':'Shorter than requested target';
      button.disabled=busy()||loading||!count;
    };
    card.append(heading,description,target,autoEditCutReview(variant,heading.textContent,clips,projectDuration,result.evidence[index],selection,refresh),framingLabel,button);refresh();return card;
  });
  ui.results.replaceChildren(...cards);ui.results.hidden=false;ui.discard.hidden=false;
  ui.status.textContent=cards.length+' editable draft(s) · '+suggestions.aspect+' · '+suggestions.analyzedFrames+' sampled frames. Review proposed cuts or choose a draft to apply; project unchanged.';
}
async function analyzeAutoEdit(){
  if(project().audioTracks||project().clips.some(c=>Object.hasOwn(c,'audio')||Object.hasOwn(c,'visualLayers')||Object.hasOwn(c,'visualEffects')||Object.hasOwn(c,'motionKeys')||c.rampStep||c.textCues||c.reframeKeys||c.framing&&c.framing.mode!=='enlarge'||c.orient||c.effects42||c.effect123))return;
  const ui=autoEditUI();if(!ui||busy()||loading||document.hidden||!project().clips.length)return;
  const options={mode:ui.mode.value};
  if(options.mode==='custom'){
    const value=ui.target.value.trim(),targetSeconds=Number(value);
    if(!value||!Number.isFinite(targetSeconds)||targetSeconds<.1||targetSeconds>3600){
      ui.status.textContent='Enter a target duration from 0.1 to 3600 seconds.';return;
    }
    options.targetSeconds=targetSeconds;
  }
  invalidateAutoEdit();
  const captured=project(),revision=autoEditRevision,files=new Map();
  for(const clip of captured.clips){
    const source=sources.get(clip.source.id);
    if(!source?.file){ui.status.textContent='Source missing. Re-import the video.';return;}
    files.set(clip.source.id,source.file);
  }
  const controller=new AbortController();analysisAbort=controller;
  const relevant=()=>analysisAbort===controller&&autoEditRevision===revision&&project()===captured&&!document.hidden;
  const active=()=>relevant()&&!controller.signal.aborted;
  ui.progress.max=1;ui.progress.value=0;ui.progressText.textContent='0 / 0';
  ui.status.textContent='Analyzing local footage…';
  try{
    previewStop();sync();
    const modules=await loadAutoEditModules(controller.signal);if(!active())return;
    if(!Object.hasOwn(modules.planner.AUTO_EDIT_PRESETS??{},options.mode))throw new Error('Choose an Auto Edit format.');
    const analyses=await modules.sampler.sampleAutoEditProject(captured,files,{signal:controller.signal,onProgress:({completed,total})=>{
      if(active()){ui.progress.max=Math.max(1,total);ui.progress.value=completed;ui.progressText.textContent=completed+' / '+total;}
    }});
    if(!active())return;
    if(!matchingAutoEditFiles(files))throw new Error('Source files changed. Analyze again.');
    const {suggestions,evidence}=modules.planner.suggestAutoEditsWithReview56(captured,analyses,options);
    if(!active())return;
    if(!suggestions.variants.length){ui.status.textContent='No valid draft suggestions. Try a different target or video.';return;}
    autoEditResult={captured,revision,suggestions,evidence,files,selections:suggestions.variants.map(v=>v.segments.map(()=>true)),keepAspect:suggestions.variants.map(()=>false),review:modules.apply.reviewAutoEdit56,apply:modules.apply.applyAutoEditSuggestion};
    renderAutoEdit(autoEditResult);
  }catch(error){
    if(relevant()&&!controller.signal.aborted){
      invalidateAutoEdit();ui.status.textContent=errorText(error)+' Project unchanged.';
    }
  }finally{
    if(analysisAbort===controller){
      const cancelled=relevant()&&controller.signal.aborted;
      analysisAbort=null;
      if(cancelled)ui.status.textContent='Analysis cancelled. Project unchanged.';
      sync();
    }
  }
}
function applyAutoEdit(expected,index){
  const ui=autoEditUI();if(!ui||busy()||loading||document.hidden||!autoEditResult||autoEditResult!==expected)return;
  if(expected.revision!==autoEditRevision||expected.captured!==project()||!matchingAutoEditFiles(expected.files)){
    invalidateAutoEdit('Draft suggestions are stale. Analyze again.');syncAutoEdit();return;
  }
  try{
    const reviewed=expected.review(project(),expected.captured,expected.suggestions,index,expected.selections[index],expected.keepAspect[index]);
    const next=expected.apply(project(),expected.captured,reviewed,0,uuid);
    // A single normal history commit preserves original File references and
    // makes the entire suggested timeline reversible in one Undo step.
    commit(next,next.clips[0].id,true);
    ui.status.textContent='Draft applied. Use Undo to restore the previous project, or continue editing.';
    $('undo')?.focus?.();
  }catch(error){ui.status.textContent=errorText(error);syncAutoEdit();}
}
function initAutoEdit(){
  const ui=autoEditUI();if(!ui)return;
  ui.panel.hidden=false;
  const changed=()=>{interruptAutoEdit('Draft options changed. Analyze again.');};
  ui.mode.addEventListener('change',changed);ui.target.addEventListener('input',changed);
  ui.analyze.addEventListener('click',()=>void analyzeAutoEdit());
  ui.cancel.addEventListener('click',()=>{
    if(!analysisAbort)return;
    ui.status.textContent='Cancelling analysis…';analysisAbort.abort();syncAutoEdit();
  });
  ui.discard.addEventListener('click',()=>{
    if(busy())return;invalidateAutoEdit('Draft suggestions discarded. Project unchanged.');syncAutoEdit();ui.analyze.focus?.();
  });
}
// Draft documents are metadata only. User-picked local media is staged in
// an isolated session; all source slots must pass before a single Undo step.
function draftUI(){
  const ui={panel:$('draftPanel'),save:$('draftSave'),download:$('draftDownload'),open:$('draftOpen'),
    status:$('draftStatus'),restorePanel:$('draftRestorePanel'),source:$('draftSource'),relink:$('draftRelink'),
    relinkLabel:$('draftRelinkLabel'),confirm:$('draftConfirm'),confirmLabel:$('draftConfirmLabel'),
    restore:$('draftRestore'),cancel:$('draftCancel')};
  if(!Object.values(ui).every(Boolean))return null;
  // An old HTML shell still offers legacy metadata drafts, never content
  // verification without its distinct consent, progress and confirmation UI.
  const verified={save:$('draftVerifiedSave'),note:$('draftVerifiedNote'),progress:$('draftHashProgress'),confirmText:$('draftConfirmText')};
  ui.verified=Object.values(verified).every(Boolean)?verified:null;
  return ui;
}
function discardDraftDownload(){
  if(draftDownloadUrl)URL.revokeObjectURL(draftDownloadUrl);draftDownloadUrl=null;
  const ui=draftUI();if(ui){ui.download.hidden=true;ui.download.removeAttribute('href');}
}
const pendingDraftSources61=job=>job?.parsed?.sources.filter(slot=>!job.staged.has(slot.id))??[];
function syncDraft(){
  const ui=draftUI();if(!ui)return;
  const job=draftJob,restoring=job?.mode==='restore',pending=restoring?pendingDraftSources61(job):[],slot=pending[0];
  const blocked=busy()||loading;
  ui.save.disabled=blocked||!project().clips.length;ui.open.disabled=blocked;
  if(ui.verified){
    ui.verified.save.disabled=ui.save.disabled;
    ui.verified.progress.hidden=!job?.hashing;
    ui.verified.confirmText.textContent=job?.fingerprints?
      'All selected files match the saved content fingerprints. I confirm these are the original media files for this draft; fingerprints do not authenticate the draft.':
      'I selected the original media files. Matching metadata cannot prove the content is identical.';
  }
  ui.restorePanel.hidden=!job;ui.cancel.disabled=!job;
  ui.source.hidden=!slot;ui.relinkLabel.hidden=!slot;ui.relink.disabled=!slot||job.working||job.batch;
  const batch=$('draftBatch61'),batchLabel=$('draftBatchLabel61'),remaining=$('draftMissing61');
  if(batch&&batchLabel&&remaining){batchLabel.hidden=!slot;batch.disabled=!slot||job.working||job.batch||!editorCore.matchMediaBatch61;remaining.hidden=!restoring||!job.parsed;remaining.textContent=restoring&&job.parsed?pending.length+' of '+job.parsed.sources.length+' media files still needed'+(pending.length?': '+pending.map(s=>s.name).join(' · '):'.'):'';}
  if(slot){
    const image=editorCore.isOverlayImageType?.(slot.type);
    ui.source.textContent='Source '+(job.staged.size+1)+' of '+job.parsed.sources.length+': '+slot.name+' · '+(Object.hasOwn(slot,'width')?slot.width+' × '+slot.height:'Audio')+(image?' · Still image':' · '+slot.duration+' s')+' · '+slot.size+' bytes';
    ui.relink.accept=image?'image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp':Object.hasOwn(slot,'width')?'video/*,.mov,.mp4,.m4v,.webm':'audio/*,.wav,.mp3,.m4a,.aac,.ogg,.flac,.opus';
  }
  const ready=restoring&&!!job.parsed&&!job.working&&!job.batch&&!slot;
  ui.confirmLabel.hidden=!ready;ui.confirm.disabled=!ready;ui.restore.hidden=!ready;ui.restore.disabled=!ready||!ui.confirm.checked;
}
function finishDraft(job,message){
  if(draftJob!==job)return;
  draftJob=null;job.controller.abort();
  for(const item of job.staged.values()){URL.revokeObjectURL(item.url);item.bitmap?.close();item.frames?.forEach(f=>f.close());}
  job.staged.clear();
  const ui=draftUI();if(ui){ui.confirm.checked=false;ui.relink.value='';ui.open.value='';ui.status.textContent=message;}
  sync();
}
function cancelDraft(message='Draft operation cancelled. Existing project unchanged.'){
  if(draftJob)finishDraft(draftJob,message);
}
function beginDraft(mode){
  if(busy()||loading)return null;
  const ui=draftUI();if(!ui)return null;
  discardDraftDownload();ui.confirm.checked=false;
  previewStop();
  const job={mode,captured:project(),token:generation,controller:new AbortController(),parsed:null,staged:new Map(),working:true,hashing:false,fingerprints:null,hashModule:null};
  draftJob=job;sync();return job;
}
const activeDraft=job=>draftJob===job&&!job.controller.signal.aborted&&job.token===generation&&job.captured===project();
function loadDraftModule(signal){
  // Isolate cached/offline module mismatch to the optional draft tools.
  return new Promise((resolve,reject)=>{
    let done=false,timer;
    const finish=(error,value)=>{if(done)return;done=true;clearTimeout(timer);signal.removeEventListener('abort',cancel);error?reject(error):resolve(value);};
    const cancel=()=>finish(aborted());
    signal.addEventListener('abort',cancel,{once:true});
    timer=setTimeout(()=>finish(new Error('Draft tools did not load. Refresh the editor when online.')),12000);
    import('./video-draft.mjs').then(module=>{
      if(!['serializeVideoDraft','parseVideoDraft','checkVideoDraftRelinkCandidate'].every(key=>typeof module[key]==='function')||module.VIDEO_DRAFT_LIMITS?.bytes!==1024*1024)
        finish(new Error('Draft module mismatch. Refresh the editor when online.'));
      else finish(null,module);
    },()=>finish(new Error('Draft tools are unavailable. Refresh the editor when online.')));
    if(signal.aborted)cancel();
  });
}
function loadDraftFingerprintModule(signal){
  return new Promise((resolve,reject)=>{
    let done=false,timer;
    const finish=(error,value)=>{if(done)return;done=true;clearTimeout(timer);signal.removeEventListener('abort',cancel);error?reject(error):resolve(value);};
    const cancel=()=>finish(aborted());
    signal.addEventListener('abort',cancel,{once:true});
    timer=setTimeout(()=>finish(new Error('Content verification did not load. Refresh the editor when online.')),12000);
    import('./video-draft-fingerprint.mjs').then(module=>{
      if(module.VIDEO_DRAFT_FINGERPRINT_ALGORITHM!=='sarah-video-draft-sha256-chain-v1'||
         module.VIDEO_DRAFT_FINGERPRINT_CHUNK_BYTES!==1024*1024||
         typeof module.fingerprintVideoDraftSource!=='function'||typeof module.isVideoDraftFingerprint!=='function')
        finish(new Error('Content verification module mismatch. Refresh the editor when online.'));
      else finish(null,module);
    },()=>finish(new Error('Content verification is unavailable. Refresh the editor when online.')));
    if(signal.aborted)cancel();
  });
}
function requireVerifiedDraftTools(module,ui){
  if(!ui.verified||module.VIDEO_DRAFT_VERIFIED_VERSION!==3||
     typeof module.parsePortableVideoDraft!=='function'||typeof module.serializeVerifiedVideoDraft!=='function')
    throw new Error('Verified drafts require the updated editor. Refresh when online.');
}
async function hashDraftFile(job,file,ordinal,total){
  const ui=draftUI();if(!activeDraft(job)||!ui?.verified||!job.hashModule)throw aborted();
  job.hashing=true;ui.verified.progress.value=0;
  ui.status.textContent='Verifying full local file '+ordinal+' of '+total+'…';sync();
  try{
    const fingerprint=await job.hashModule.fingerprintVideoDraftSource(file,{signal:job.controller.signal,onProgress:progress=>{
      if(!activeDraft(job))throw aborted();
      ui.verified.progress.value=progress.totalBytes?progress.bytesHashed/progress.totalBytes:1;
    }});
    if(!activeDraft(job))throw aborted();
    if(!job.hashModule.isVideoDraftFingerprint(fingerprint))throw new Error('Content verification returned an invalid fingerprint.');
    return fingerprint;
  }finally{
    if(activeDraft(job)){job.hashing=false;sync();}
  }
}
async function prepareDraftDownload(verified=false){
  const ui=draftUI();if(!ui||!project().clips.length||(verified&&!ui.verified))return;
  const job=beginDraft('save');if(!job)return;
  ui.status.textContent='Preparing a local draft…';
  try{
    const module=await loadDraftModule(job.controller.signal);if(!activeDraft(job))return;
    if(job.captured.mediaBins&&module.VIDEO_DRAFT_MEDIA_BINS_VERSION!==50)throw new Error('Media bin draft tools need a refresh.');
    if((job.captured.audioTracks||job.captured.clips.some(c=>Object.hasOwn(c,'audio')))&&module.VIDEO_DRAFT_AUDIO_VERSION!==4)throw new Error('Audio draft tools need a refresh.');
    if([...job.captured.clips,...(job.captured.audioTracks??[])].some(t=>t.audio?.keyframes?.length)&&module.VIDEO_DRAFT_KEYFRAME_VERSION!==6)throw new Error('Keyframe draft tools need a refresh.');
    if([...job.captured.clips,...(job.captured.audioTracks??[])].some(t=>t.audio?.pan||t.audio?.fadeInCurve||t.audio?.fadeOutCurve)&&module.VIDEO_DRAFT_MIX_VERSION!==8)throw new Error('Audio mix draft tools need a refresh.');
    if([...job.captured.clips,...(job.captured.audioTracks??[])].some(t=>t.audio?.normalization||t.audio?.eq||t.audio?.compress)&&module.VIDEO_DRAFT_PROCESS_VERSION!==10)throw new Error('Audio processing draft tools need a refresh.');
    if(job.captured.clips.some(c=>c.visualLayers)&&module.VIDEO_DRAFT_LAYER_VERSION!==12)throw new Error('Image layer draft tools need a refresh.');
    if(job.captured.clips.some(c=>c.visualLayers?.some(l=>editorCore.isMovingVisualLayer?.(l)))&&module.VIDEO_DRAFT_MOVING_LAYER_VERSION!==14)throw new Error('Moving layer draft tools need a refresh.');
    if(job.captured.clips.some(c=>c.effects42)&&module.VIDEO_DRAFT_EFFECTS_VERSION!==24)throw new Error('Clip effects draft tools need a refresh.');
    if(job.captured.clips.some(c=>editorCore.hasCaptionMetadata60?.(c))&&module.VIDEO_DRAFT_CAPTION_METADATA_VERSION!==48)throw new Error('Caption metadata draft tools need a refresh.');
    if([...job.captured.clips,...(job.captured.audioTracks??[])].some(t=>editorCore.hasAudioRepair59?.(t))&&module.VIDEO_DRAFT_AUDIO_REPAIR_VERSION!==46)throw new Error('Audio repair draft tools need a refresh.');
    if(job.captured.clips.some(c=>editorCore.hasW58Effects?.(c))&&module.VIDEO_DRAFT_COMPOSITE_VERSION!==44)throw new Error('Compositing draft tools need a refresh.');
    if(job.captured.clips.some(c=>editorCore.hasGraphicMotion?.(c))&&module.VIDEO_DRAFT_GRAPHICS_VERSION!==42)throw new Error('Motion graphics draft tools need a refresh.');
    if(job.captured.clips.some(c=>editorCore.hasW50Effects?.(c))&&module.VIDEO_DRAFT_ADAPTIVE_COLOR_VERSION!==40)throw new Error('Automatic grading draft tools need a refresh.');
    if(job.captured.clips.some(c=>editorCore.hasW49Effects?.(c))&&module.VIDEO_DRAFT_STACK_VERSION!==38)throw new Error('Color stack draft tools need a refresh.');
    if(job.captured.clips.some(c=>editorCore.hasW48Effects?.(c))&&module.VIDEO_DRAFT_SECONDARY_VERSION!==36)throw new Error('Secondary grading draft tools need a refresh.');
    if(job.captured.clips.some(c=>editorCore.hasW47Effects?.(c))&&module.VIDEO_DRAFT_COLOR_VERSION!==34)throw new Error('Color draft tools need a refresh.');
    if(job.captured.clips.some(c=>editorCore.hasW46Effects?.(c))&&module.VIDEO_DRAFT_MOTION_RESTORE_VERSION!==32)throw new Error('Motion restoration draft tools need a refresh.');
    if(job.captured.clips.some(c=>editorCore.hasW45Effects?.(c))&&module.VIDEO_DRAFT_ENHANCE_VERSION!==30)throw new Error('Enhancement draft tools need a refresh.');
    if(job.captured.clips.some(c=>editorCore.hasW44Effects?.(c))&&module.VIDEO_DRAFT_REPAIR_VERSION!==28)throw new Error('Object repair draft tools need a refresh.');
    if(job.captured.clips.some(c=>editorCore.hasW43Effects?.(c))&&module.VIDEO_DRAFT_MASK_VERSION!==26)throw new Error('Subject matte draft tools need a refresh.');
    if(job.captured.clips.some(c=>c.reframeKeys)&&module.VIDEO_DRAFT_REFRAME_VERSION!==22)throw new Error('Smart crop draft tools need a refresh.');
    if(job.captured.clips.some(c=>editorCore.hasWordTextEdits?.(c))&&module.VIDEO_DRAFT_WORD_TEXT_VERSION!==20)throw new Error('Word text draft tools need a refresh.');
    if(job.captured.clips.some(c=>c.textCues)&&module.VIDEO_DRAFT_TEXT_VERSION!==18)throw new Error('Text draft tools need a refresh.');
    if(job.captured.clips.some(c=>c.visualEffects||c.motionKeys||c.rampStep)&&module.VIDEO_DRAFT_MOTION_VERSION!==16)throw new Error('Motion draft tools need a refresh.');
    let text=module.serializeVideoDraft(job.captured);
    if(verified){
      requireVerifiedDraftTools(module,ui);
      job.hashModule=await loadDraftFingerprintModule(job.controller.signal);if(!activeDraft(job))return;
      // The existing strict serializer/reader deduplicates sources and
      // validates document bounds before any full-media reads.
      const slots=module.parseVideoDraft(text).sources,fingerprints=[];
      // Preflight the v3 document budget and all existing local references
      // before hashing potentially large files. A fixed-length placeholder
      // is used only to check document size, never published or compared.
      module.serializeVerifiedVideoDraft(job.captured,slots.map(slot=>({sourceId:slot.id,fingerprint:job.hashModule.VIDEO_DRAFT_FINGERPRINT_ALGORITHM+':'+ '0'.repeat(64)})));
      const references=slots.map(slot=>{
        const item=sources.get(slot.id),file=item?.file;
        if(typeof File!=='function'||!(file instanceof File)||file.name.slice(0,200)!==slot.name||
           file.size!==slot.size||(editorCore.isOverlayImageType?.(slot.type)?editorCore.overlayImageType(file):Object.hasOwn(slot,'width')?mediaFileType(file):editorCore.audioFileType(file))!==slot.type)
          throw new Error('An original project video is unavailable. Relink before creating a verified draft.');
        return {slot,item,file};
      });
      for(const [index,{slot,item,file}] of references.entries()){
        if(!activeDraft(job))return;
        if(sources.get(slot.id)!==item||item.file!==file)throw new Error('Project video changed during verification.');
        const fingerprint=await hashDraftFile(job,file,index+1,slots.length);
        if(!activeDraft(job))return;
        if(sources.get(slot.id)!==item||item.file!==file)throw new Error('Project video changed during verification.');
        fingerprints.push({sourceId:slot.id,fingerprint});
      }
      text=module.serializeVerifiedVideoDraft(job.captured,fingerprints);
      const checked=module.parsePortableVideoDraft(text);
      if(checked.verification!=='content'||checked.fingerprints.length!==fingerprints.length||
         fingerprints.some((item,index)=>checked.fingerprints[index]?.sourceId!==item.sourceId||checked.fingerprints[index]?.fingerprint!==item.fingerprint))
        throw new Error('Verified draft module mismatch.');
    }
    // Prepare a real link for a second explicit user gesture, rather than
    // a synthetic download after awaiting a module (important on mobile).
    draftDownloadUrl=URL.createObjectURL(new Blob([text],{type:'application/json'}));
    ui.download.href=draftDownloadUrl;ui.download.hidden=false;
    finishDraft(job,verified?'Content-verified draft ready. Download to keep edit metadata and fingerprints on this device. Original media files are not included.':'Draft ready. Download to keep the edit metadata on this device. Original media files are not included.');
    ui.download.focus?.();
  }catch(error){if(activeDraft(job)){discardDraftDownload();finishDraft(job,errorText(error)+' Existing project unchanged.');}}
}
async function openDraftFile(file){
  const ui=draftUI();if(!ui||!file)return;
  const job=beginDraft('restore');if(!job)return;
  ui.status.textContent='Reading draft metadata…';
  try{
    const module=await loadDraftModule(job.controller.signal);if(!activeDraft(job))return;
    if(typeof File!=='function'||!(file instanceof File)||file.size<1||file.size>module.VIDEO_DRAFT_LIMITS.bytes)
      throw new Error('Choose a draft document no larger than 1 MiB.');
    // Only the bounded JSON document is read into memory, never video bytes.
    const bytes=await file.slice(0,module.VIDEO_DRAFT_LIMITS.bytes).arrayBuffer();if(!activeDraft(job))return;
    const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
    // Portable readers explicitly signal whether content verification is
    // required. Legacy readers reject v3 even when paired with old HTML/JS.
    const portable=typeof module.parsePortableVideoDraft==='function';
    const parsed=portable?module.parsePortableVideoDraft(text):module.parseVideoDraft(text);
    if(portable){
      if(!['metadata','content'].includes(parsed.verification)||!Array.isArray(parsed.fingerprints))
        throw new Error('Draft verification mode is unrecognized.');
      if(parsed.verification==='content'){
        requireVerifiedDraftTools(module,ui);
        job.hashModule=await loadDraftFingerprintModule(job.controller.signal);if(!activeDraft(job))return;
        if(parsed.fingerprints.length!==parsed.sources.length||
           parsed.fingerprints.some((item,index)=>item.sourceId!==parsed.sources[index].id||!job.hashModule.isVideoDraftFingerprint(item.fingerprint)))
          throw new Error('Draft content fingerprints are incomplete or invalid.');
        job.fingerprints=new Map(parsed.fingerprints.map(item=>[item.sourceId,item.fingerprint]));
        if(job.fingerprints.size!==parsed.sources.length)throw new Error('Duplicate draft source fingerprints.');
      }else if(parsed.fingerprints.length)throw new Error('Draft verification mode does not match its fingerprints.');
    }
    if(parsed.project.mediaBins&&(!editorCore.mediaInventory61||module.VIDEO_DRAFT_MEDIA_BINS_VERSION!==50))throw new Error('Media bin draft tools need a refresh.');
    if([...parsed.project.clips,...(parsed.project.audioTracks??[])].some(t=>t.audio?.pan||t.audio?.fadeInCurve||t.audio?.fadeOutCurve)&&typeof editorCore.audioPan!=='function')throw new Error('Audio mix draft tools need a refresh.');
    if([...parsed.project.clips,...(parsed.project.audioTracks??[])].some(t=>t.audio?.normalization||t.audio?.eq||t.audio?.compress)&&typeof editorCore.audioProcessing!=='function')throw new Error('Audio processing tools need a refresh.');
    if([...parsed.project.clips,...(parsed.project.audioTracks??[])].some(t=>t.audio?.keyframes?.length)&&typeof editorCore.keyframeGainAt!=='function')throw new Error('Keyframe draft tools need a refresh.');
    if((parsed.project.audioTracks||parsed.project.clips.some(c=>Object.hasOwn(c,'audio')))&&!audioAvailable())throw new Error('Audio draft tools need a refresh.');
    if(parsed.project.clips.some(c=>c.visualLayers)){
      if(typeof editorCore.validateVisualLayers!=='function'||typeof window.createImageBitmap!=='function')throw new Error('Image layer tools are unavailable in this browser. Refresh or use a supported browser.');
      const overlays=editorCore.visualLayerSources(parsed.project),moving=overlays.filter(s=>editorCore.isMovingVisualLayer?.({source:s})).length;
      if(moving&&(!editorCore.MOVING_LAYER_LIMITS||typeof editorCore.movingLayerFrameCount!=='function'))throw new Error('Moving layer tools need a refresh.');
      if([...sources.values()].filter(s=>s.bitmap||s.frames).length+overlays.length>editorCore.VISUAL_LAYER_LIMITS.sources||
         moving+[...sources.values()].filter(s=>s.frames).length>(editorCore.MOVING_LAYER_LIMITS?.sourceCount??0))throw new Error('Visual layer memory limit: clear unused edit history or the temporary project before restoring this draft.');
    }
    if(parsed.project.clips.some(c=>c.effects42)&&typeof editorCore.validateClipTools!=='function')throw new Error('Clip effects tools need a refresh.');
    if(parsed.project.clips.some(c=>c.reframeKeys)&&typeof editorCore.smartCropRect!=='function')throw new Error('Smart crop tools need a refresh.');
    if(parsed.project.clips.some(c=>c.textCues)&&typeof editorCore.validateTextCues!=='function')throw new Error('Text tools need a refresh.');
    if(parsed.project.clips.some(c=>c.visualEffects||c.motionKeys||c.rampStep)&&typeof editorCore.motionAt!=='function')throw new Error('Motion tools need a refresh.');
    if(!parsed.project.clips.length)throw new Error('This draft contains no video clips.');
    if(parsed.project.clips.some(clip=>Object.hasOwn(clip,'advancedGrade'))){
      if(!advancedUIAvailable())throw new Error('Advanced colour is not available in this editor or browser.');
    }
    if(parsed.project.clips.some(clip=>(!canColour&&!canTone&&BASIC_KEYS.some(key=>clip.grade[key]))||(!canTone&&TONE_KEYS.some(key=>clip.grade[key]))))
      throw new Error('This browser cannot preview the saved colour adjustments.');
    job.parsed=parsed;job.module=module;job.working=false;
    ui.status.textContent=job.fingerprints?
      'Choose the original file for each source. Every byte will be read locally to match its saved fingerprint and decoded metadata. You can cancel.':
      'Choose the original file for each source. Names and decoded metadata must match; matching metadata alone does not verify identity.';sync();return job;
  }catch(error){if(activeDraft(job))finishDraft(job,errorText(error)+' Existing project unchanged.');}
}
async function relinkDraftFile(file,sourceId=null,batch=false){
  const ui=draftUI(),job=draftJob;
  if(!ui||!file||!job?.parsed||job.working||!!job.batch!==batch||!activeDraft(job))return false;
  const expected=pendingDraftSources61(job).find(slot=>sourceId===null||slot.id===sourceId);if(!expected)return false;
  const isAudio=!Object.hasOwn(expected,'width'),isImage=editorCore.isOverlayImageType?.(expected.type);
  const isMoving=job.parsed.project.clips.some(c=>c.visualLayers?.some(l=>l.source.id===expected.id&&editorCore.isMovingVisualLayer?.(l)));
  job.working=true;ui.status.textContent='Checking the selected local media…';sync();
  let probe=null,url=null,bitmap=null,frames=null;
  try{
    // A photo that was made smaller when it was added is made smaller the same way again.
    if(isImage&&file.size!==expected.size&&typeof smallPhoto95==='function'){file=await smallPhoto95(file,job.controller.signal);if(!activeDraft(job))return;if(file.size!==expected.size&&file.name.slice(0,200)===expected.name)throw new Error('This photo was made smaller when it was added, and this browser makes it differently. Open the draft in the browser that saved it.');}
    if(typeof File!=='function'||!(file instanceof File)||file.name.slice(0,200)!==expected.name||file.size!==expected.size||(isImage?editorCore.overlayImageType(file):isAudio?editorCore.audioFileType(file):mediaFileType(file))!==expected.type)
      throw new Error('File metadata does not match this source.');
    url=URL.createObjectURL(file);
    if(isImage)bitmap=await decodeOverlayImage(file,job.controller.signal);
    else{probe=document.createElement(isAudio?'audio':'video');probe.playsInline=true;probe.muted=true;probe.preload='auto';
      if(isAudio)await loadAudioMedia(probe,url,job.controller.signal);else await loadVideo(probe,url,job.controller.signal,30000);} // never wait forever on a stalled decoder
    if(!activeDraft(job))return;
    const candidate=job.module.checkVideoDraftRelinkCandidate(expected,file,isImage?{duration:0,width:bitmap.width,height:bitmap.height}:isAudio?{duration:probe.duration}:{duration:probe.duration,width:probe.videoWidth,height:probe.videoHeight});
    if(candidate.sourceId!==expected.id||candidate.file!==file||candidate.identityVerified!==false||candidate.requiresConfirmation!==true)
      throw new Error('Draft relink module mismatch.');
    // Verify a decoded frame at a used trim position, not just a header.
    const clip=job.parsed.project.clips.find(value=>value.source.id===expected.id)??job.parsed.project.audioTracks?.find(value=>value.source.id===expected.id);
    if(isMoving){frames=await sampleMovingLayer(probe,expected,job.controller.signal,(_done,total)=>{if(activeDraft(job))ui.status.textContent='Preparing moving overlay '+_done+' / '+total+' frames…';});}
    if(!isImage&&clip){if(isAudio){await seekAudioMedia(probe,clip.start,job.controller.signal);if(probe.readyState<2)await waitFor(probe,'loadeddata',job.controller.signal);}else await seekVideo(probe,clip.start,job.controller.signal);}
    if(!activeDraft(job))return;
    if(!isImage&&clip&&(probe.readyState<2||probe.seeking||!Number.isFinite(probe.currentTime)||Math.abs(probe.currentTime-clip.start)>.05))
      throw new Error('Could not decode the selected video at the saved trim.');
    if(job.fingerprints){
      // Release the decoder before potentially lengthy full-file hashing.
      if(probe)unload(probe);probe=null;
      const required=job.fingerprints.get(expected.id);
      if(!job.hashModule?.isVideoDraftFingerprint(required))throw new Error('Draft source fingerprint is missing.');
      const fingerprint=await hashDraftFile(job,file,job.staged.size+1,job.parsed.sources.length);
      if(!activeDraft(job))return;
      if(fingerprint!==required)throw new Error('File content does not match the saved fingerprint.');
      job.staged.set(expected.id,{file,url,fingerprint,...(bitmap?{bitmap}:{}),...(frames?{frames}:{})});
    }else job.staged.set(expected.id,{file,url,...(bitmap?{bitmap}:{}),...(frames?{frames}:{})});
    url=null;bitmap=null;frames=null;
    ui.status.textContent=job.staged.size===job.parsed.sources.length?
      (job.fingerprints?'All sources match their metadata and content fingerprints. Confirm, then restore.':'All sources match their metadata. Confirm they are the original media files, then restore.'):
      'Source matched. Choose the next original media file.';
    return true;
  }catch(error){if(activeDraft(job))ui.status.textContent=errorText(error)+' Try the original file again, or cancel. Existing project unchanged.';}
  finally{
    try{if(probe)unload(probe);}finally{if(url)URL.revokeObjectURL(url);bitmap?.close();frames?.forEach(f=>f.close());}
    if(activeDraft(job)){job.working=false;sync();}
  }
}
async function relinkDraftBatch61(files){
  const job=draftJob,ui=draftUI();
  if(!ui||!job?.parsed||job.working||job.batch||!activeDraft(job)||!files.length)return;
  const pairs=editorCore.matchMediaBatch61(pendingDraftSources61(job),files);
  job.batch=true;sync();let matched=0,failed=0;
  try{
    for(const pair of pairs){
      if(!activeDraft(job))return;
      if(await relinkDraftFile(pair.file,pair.sourceId,true))matched++;else failed++;
    }
    if(activeDraft(job))ui.status.textContent='Batch: '+matched+' validated, '+failed+' failed checks, '+pendingDraftSources61(job).length+' still needed. Unmatched or ambiguous files must be selected individually.'+(pendingDraftSources61(job).length?'':' Confirm the original media, then restore.');
  }finally{if(activeDraft(job)){job.batch=false;sync();}}
}
function restoreDraft(){
  const ui=draftUI(),job=draftJob;
  if(!ui||!job?.parsed||job.working||job.batch||!activeDraft(job)||!ui.confirm.checked||job.staged.size!==job.parsed.sources.length)return;
  try{
    // Source IDs in portable documents are not identity proofs. Never replace
    // an existing ID/file used by Undo/Redo. Remap collisions to fresh IDs.
    const used=new Set([...sources.keys(),...job.parsed.sources.map(s=>s.id)]),ids=new Map(),additions=new Map();
    for(const meta of job.parsed.sources){
      let id=meta.id;
      if(sources.has(id)){
        id=uuid();if(used.has(id))throw new Error('Source ID collision. Retry restoring the draft.');used.add(id);
      }
      const staged=job.staged.get(meta.id);
      if(!staged||(job.fingerprints&&(!job.hashModule?.isVideoDraftFingerprint(staged.fingerprint)||staged.fingerprint!==job.fingerprints.get(meta.id))))
        throw new Error('Draft source verification is incomplete.');
      // Keep the original source in memory; fingerprint evidence belongs
      // only to the draft relink job and the explicitly saved manifest.
      ids.set(meta.id,id);additions.set(id,{file:staged.file,url:staged.url,...(staged.bitmap?{bitmap:staged.bitmap}:{}),...(staged.frames?{frames:staged.frames}:{})});
    }
    const next={...job.parsed.project,clips:job.parsed.project.clips.map(clip=>({...clip,source:{...clip.source,id:ids.get(clip.source.id)},...(clip.visualLayers?{visualLayers:clip.visualLayers.map(l=>({...l,source:{...l.source,id:ids.get(l.source.id)}}))}:{})}))};
    if(next.mediaBins)next.mediaBins=next.mediaBins.map(b=>({...b,sourceId:ids.get(b.sourceId)}));
    if(next.audioTracks)next.audioTracks=next.audioTracks.map(t=>({...t,source:{...t.source,id:ids.get(t.source.id)}}));
    buildTimeline(next);
    const nextHistory=appendHistory(history,cursor,next);
    if(!activeDraft(job))return;
    // Publish the fully checked snapshot and file map together, with exactly
    // one history state. No decoder or async work can interleave this change.
    copiedCorrection109=null;discardResult();invalidateAutoEdit('Project restored. Analyze for new suggestions.');sequenceCompleted=false;
    for(const [id,item] of additions)sources.set(id,item);
    job.staged.clear();draftJob=null;job.controller.abort();
    ({history,cursor}=nextHistory);pruneSources();
    ui.confirm.checked=false;ui.relink.value='';ui.open.value='';
    ui.status.textContent='Draft restored. Use Undo to return to the previous project.';
    void choose(next.clips[0].id);$('undo').focus?.();
  }catch(error){if(activeDraft(job))ui.status.textContent=errorText(error)+' Existing project unchanged.';}
}
function initDraft(){
  const ui=draftUI();if(!ui)return;
  ui.panel.hidden=false;
  ui.save.addEventListener('click',()=>void prepareDraftDownload());
  if(ui.verified){
    ui.verified.save.hidden=false;ui.verified.note.hidden=false;
    ui.verified.save.addEventListener('click',()=>void prepareDraftDownload(true));
  }
  ui.open.addEventListener('change',()=>{const file=ui.open.files?.[0];ui.open.value='';void openDraftFile(file);});
  ui.relink.addEventListener('change',()=>{const file=ui.relink.files?.[0];ui.relink.value='';void relinkDraftFile(file);});
  $('draftBatch61')?.addEventListener('change',e=>{const files=Array.from(e.target.files??[]);e.target.value='';void relinkDraftBatch61(files);});
  ui.confirm.addEventListener('change',syncDraft);
  ui.restore.addEventListener('click',restoreDraft);
  ui.cancel.addEventListener('click',()=>cancelDraft());
}
// Advanced adjustments deliberately render only one paused SDR frame. The
// visible canvas is blanked/hidden before starting any new grade, seek or
// selection. Only the exact still-current worker result may reveal it.
const advancedBands=['red','orange','yellow','green','cyan','blue','purple','magenta'];
const advancedChannels=['Hue','Saturation','Lightness'];
const advancedOther=['texture','clarity','noiseReduction','skinHue','skinSaturation','skinLightness','skinGlow'];
const advancedKeys=[...advancedBands.flatMap(band=>advancedChannels.map(ch=>band+ch)),...advancedOther];
// A slider gesture is preview-only until native change commits it. Keep
// its owner immutable so a clip/band change, undo or load cannot reuse it.
let sliderDraft108=null,sliderFrame108=null,sliderNumber108=null,sliderEpoch108=0,sliderContext108=null;
const sliderOwned108=d=>!!d&&!d.cancelled&&d.epoch===sliderEpoch108&&d.owner===project()&&d.clip===current()&&(!d.advanced||d.key===sliderKey108(d.id,true));
function sliderKey108(id,advanced){return advanced&&id.startsWith('advanced')?$('advancedBand').value+id.slice('advanced'.length):id;}
function sliderLive108(){const d=sliderDraft108;return sliderOwned108(d)&&!busy()&&!loading&&previewReady&&!document.hidden?d:null;}
function sliderPreview108(c){const d=sliderLive108();return d&&d.clip===c?d.candidate:c;}
function sliderCommitted108(id,advanced){const c=current(),key=sliderKey108(id,advanced);return advanced?c?.advancedGrade?.[key]??0:c?.grade?.[key]??0;}
function sliderReady108(id,advanced){
  return !!current()&&!busy()&&!loading&&previewReady&&!document.hidden&&(advanced?advancedUIAvailable():TONE_KEYS.includes(id)?canTone:canColour||canTone);
}
function sliderPatch108(id,advanced,value){return {[advanced?'advancedGrade':'grade']:{[sliderKey108(id,advanced)]:value}};}
function sliderPaint108(){
  if(!player.paused||sliderFrame108!==null)return;
  sliderFrame108=requestAnimationFrame(()=>{sliderFrame108=null;if(current()&&!busy()&&!loading&&previewReady&&!document.hidden){const cost=sliderDraft108&&typeof sliderCost144==='function'?sliderCost144:null,from=cost&&performance.now();paint();cost?.(performance.now()-from);}});
}
// Shows values on the selected clip without an edit; the next edit replaces it.
function draftGrade112(grade){
  const owner=project(),c=current();if(!c||busy()||loading||!previewReady||document.hidden)return;
  syncSliderContext108();sliderDraft108={epoch:sliderEpoch108,id:'preset112',advanced:false,key:'preset112',owner,clip:c,candidate:editorCore.editClip(owner,c.id,{grade}).clips.find(x=>x.id===c.id),value:0};sliderPaint108();
}
function clearSlider108(repaint=false){
  const had=!!sliderDraft108;sliderDraft108=null;if(sliderFrame108!==null){cancelAnimationFrame(sliderFrame108);sliderFrame108=null;}
  if(repaint&&had)sliderPaint108();
}
function closeSliderNumber108(){
  if(sliderNumber108){const input=sliderNumber108.input;sliderNumber108=null;input.hidden=true;}
}
function syncSliderContext108(){
  const next={owner:project(),clip:current(),band:$('advancedBand')?.value};
  if(sliderContext108&&(sliderContext108.owner!==next.owner||sliderContext108.clip!==next.clip||sliderContext108.band!==next.band)){
    // Invalidate even if an undo/redo or band round-trip restores the same object.
    sliderEpoch108++;clearSlider108(true);closeSliderNumber108();
  }
  sliderContext108=next;
}
function syncStep110(id,input,value,blocked){
  const minus=$(id+'Minus110'),plus=$(id+'Plus110');
  if(minus)minus.disabled=blocked||value<=Number(input.min);
  if(plus)plus.disabled=blocked||value>=Number(input.max);
}
// Keep the visible exact-value button and its accessible name in sync.
function showSliderValue108(id,output,value){
  const text=String(value);if(output.textContent!==text)output.textContent=text;
  const label=$(id+'Label110')?.textContent?.trim();
  if(label){const name='Enter exact '+label+': '+text;if(output.getAttribute('aria-label')!==name)output.setAttribute('aria-label',name);}
}
function syncSlider108(id,advanced,value,blocked){
  syncSliderContext108();
  const input=$(id),output=$(id+'Value'),exact=$(id+'Exact108'),reset=$(id+'Reset108');
  if(sliderDraft108&&(!sliderOwned108(sliderDraft108)||blocked&&sliderDraft108.id===id))clearSlider108();
  if(sliderNumber108&&!sliderOwned108(sliderNumber108))closeSliderNumber108();
  if(blocked&&sliderNumber108?.id===id)closeSliderNumber108();
  if(!input||!output)return; // Older cached markup may omit individual controls.
  const live=sliderDraft108?.id===id?sliderDraft108.value:value;
  input.disabled=blocked;input.value=String(live);showSliderValue108(id,output,live);
  if(exact){output.disabled=blocked;exact.disabled=blocked;}
  if(reset)reset.disabled=blocked||live===0;
  syncStep110(id,input,live,blocked);
}
function bindSlider108(id,advanced=false){
  const input=$(id),output=$(id+'Value'),exact=$(id+'Exact108'),reset=$(id+'Reset108');
  if(!input||!output)return;
  let gesture=null;
  const read=(field,precise=false)=>{
    const text=field.value;if(!String(text).trim())return null;const value=Number(text);
    if(!Number.isFinite(value)||!precise&&!Number.isInteger(value)||input.min!==undefined&&value<Number(input.min)||input.max!==undefined&&value>Number(input.max))return null;
    return value;
  };
  // A finger can hardly hit one number out of 201. Near the middle a drag holds
  // at 0; keys, the buttons and the exact number still reach 1 to 4.
  const held=value=>value!==null&&gesture?.pointer&&Number(input.min)<0&&Math.abs(value)<=4?0:value;
  const refresh=()=>syncSlider108(id,advanced,sliderCommitted108(id,advanced),!sliderReady108(id,advanced));
  const ownerNow=()=>({epoch:sliderEpoch108,id,advanced,key:sliderKey108(id,advanced),owner:project(),clip:current()});
  const begin=()=>{
    syncSliderContext108();
    if(sliderDraft108?.id===id)clearSlider108(true);
    gesture=sliderReady108(id,advanced)?ownerNow():{cancelled:true};
  };
  const commitValue=(value,range=false)=>{
    const old=sliderDraft108;
    gesture=range?null:{cancelled:true};clearSlider108();
    if(!sliderReady108(id,advanced)||value===null){refresh();if(old)sliderPaint108();return;}
    if(value===sliderCommitted108(id,advanced)){refresh();if(old)sliderPaint108();return;}
    if(advanced)previewStop();edit(sliderPatch108(id,advanced,value));
  };
  input.addEventListener('pointerdown',e=>{if(e.isPrimary===false){gesture={cancelled:true};if(sliderDraft108?.id===id)clearSlider108(true);refresh();return;}begin();gesture.pointer=true;});
  input.addEventListener('keydown',e=>{if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End','PageUp','PageDown'].includes(e.key))begin();});
  // A new focus is also a recovery path for accessibility range actions.
  input.addEventListener('focus',()=>{syncSliderContext108();if(gesture&&!sliderOwned108(gesture)&&sliderReady108(id,advanced))gesture=null;});
  input.addEventListener('input',()=>{
    syncSliderContext108();
    if(!sliderReady108(id,advanced)||gesture&&!sliderOwned108(gesture)){refresh();return;}
    const value=held(read(input));if(value===null)return;
    // Accessibility actions may emit input/change without a pointer or keydown.
    if(!gesture)gesture=ownerNow();
    const c=current(),owner=project();
    showSliderValue108(id,output,value); // Update before building the preview candidate.
    try{
      // Reuse the validated clip edit operation without publishing its project.
      const candidate=editorCore.editClip(owner,c.id,sliderPatch108(id,advanced,value)).clips.find(x=>x.id===c.id);
      sliderDraft108={epoch:sliderEpoch108,id,advanced,key:sliderKey108(id,advanced),owner,clip:c,candidate,value};
      if(reset)reset.disabled=value===0;syncStep110(id,input,value,false);sliderPaint108();
    }catch(e){gesture={cancelled:true};clearSlider108(true);refresh();status(errorText(e));}
  });
  input.addEventListener('change',()=>{
    syncSliderContext108();
    const draft=sliderDraft108?.id===id?sliderDraft108:null,value=held(read(input));
    // Never commit a change without its validated input preview. An interrupted
    // keyboard/assistive gesture can deliver multiple late changes after resume.
    if(!sliderOwned108(gesture)||!sliderOwned108(draft)||!sliderReady108(id,advanced)){
      if(gesture||draft)gesture={cancelled:true};if(draft)clearSlider108(true);refresh();return;
    }
    if(value!==draft.value){gesture={cancelled:true};clearSlider108(true);refresh();return;}
    commitValue(value,true);
  });
  input.addEventListener('pointercancel',()=>{gesture={cancelled:true};if(sliderDraft108?.id===id){clearSlider108(true);}refresh();});
  const discrete=value=>{
    if(!sliderReady108(id,advanced))return;
    closeSliderNumber108();gesture=null;commitValue(value);
  };
  if(reset)reset.addEventListener('click',()=>discrete(0));
  for(const [suffix,delta] of [['Minus110',-1],['Plus110',1]]){
    $(id+suffix)?.addEventListener('click',()=>{
      const value=Math.min(Number(input.max),Math.max(Number(input.min),sliderCommitted108(id,advanced)+delta));
      if(Number.isFinite(value))discrete(value);
    });
  }
  // Double-tap the label, not the track: the latter has native seek semantics
  // and could otherwise create two extra undo records before resetting.
  const label=$(id+'Label110');let touchStart=null,lastTap=null;
  label?.addEventListener('dblclick',e=>{if(e.pointerType==='touch'||e.sourceCapabilities?.firesTouchEvents)return;lastTap=null;discrete(0);});
  label?.addEventListener('pointerdown',e=>{
    touchStart=e.pointerType==='touch'&&e.isPrimary!==false?{x:e.clientX,y:e.clientY,id:e.pointerId,epoch:sliderEpoch108,owner:project(),clip:current(),key:sliderKey108(id,advanced)}:null;
  });
  label?.addEventListener('pointercancel',()=>{touchStart=null;lastTap=null;});
  label?.addEventListener('pointerup',e=>{
    const start=touchStart;touchStart=null;
    if(!start||start.id!==e.pointerId||start.epoch!==sliderEpoch108||start.owner!==project()||start.clip!==current()||start.key!==sliderKey108(id,advanced)||Math.hypot(e.clientX-start.x,e.clientY-start.y)>12){lastTap=null;return;}
    const tap={...start,time:e.timeStamp};
    if(lastTap&&tap.epoch===lastTap.epoch&&tap.owner===lastTap.owner&&tap.clip===lastTap.clip&&tap.key===lastTap.key&&tap.time-lastTap.time<=350&&Math.hypot(tap.x-lastTap.x,tap.y-lastTap.y)<=24){lastTap=null;discrete(0);}
    else lastTap=tap;
  });
  if(exact){
    const row=output.closest?.('.grade-slider108');row&&output.setAttribute('aria-expanded','false');
    output.addEventListener('click',()=>{
      if(!sliderReady108(id,advanced))return;
      // One open row at a time; a second tap on its value closes it.
      if(row){
        const shut=row.hasAttribute('data-open110');
        for(const r of document.querySelectorAll('.grade-slider108[data-open110]')){r.removeAttribute('data-open110');r.querySelector('.grade-value108')?.setAttribute('aria-expanded','false');}
        if(shut){closeSliderNumber108();return;}
        row.setAttribute('data-open110','');output.setAttribute('aria-expanded','true');
      }
      gesture=null;closeSliderNumber108();exact.value=String(sliderCommitted108(id,advanced));exact.hidden=false;
      sliderNumber108={epoch:sliderEpoch108,input:exact,id,advanced,key:sliderKey108(id,advanced),owner:project(),clip:current()};
      exact.focus();exact.select?.();
    });
    const finish=()=>{
      if(sliderNumber108?.input!==exact)return;
      const owned=sliderOwned108(sliderNumber108),value=read(exact,true);closeSliderNumber108();
      if(!owned)return;
      if(value===null){refresh();status('Enter a finite number inside the slider range.');return;}
      commitValue(value);
    };
    exact.addEventListener('change',finish);exact.addEventListener('blur',finish);
    exact.addEventListener('keydown',e=>{
      if(e.key==='Enter'){e.preventDefault();finish();}
      else if(e.key==='Escape'){e.preventDefault();closeSliderNumber108();output.focus();}
    });
  }
}
// Mobile interruption cancels uncommitted values and invalidates any delayed
// native change event belonging to the previous foreground gesture.
function sliderVisibility108(){
  if(document.hidden){sliderEpoch108++;clearSlider108();closeSliderNumber108();}
  if(current())for(const id of [...BASIC_KEYS,...TONE_KEYS])if($(id)&&$(id+'Value'))syncSlider108(id,false,sliderCommitted108(id,false),!sliderReady108(id,false));
  if(!document.hidden&&current()&&!busy()&&!loading&&previewReady)paint();
}
function advancedUI(){
  const panel=$('advanced'),tab=$('advancedTab'),band=$('advancedBand'),reset=$('resetAdvanced'),message=$('advancedStatus');
  const inputs=[...advancedChannels.map(ch=>'advanced'+ch),...advancedOther].map(id=>({id,input:$(id),value:$(id+'Value')}));
  return panel&&tab&&band&&reset&&message&&inputs.every(x=>x.input&&x.value)?{panel,tab,band,reset,message,inputs}:null;
}
function advancedUIAvailable(){
  return !!advancedUI()&&canTone&&typeof editorCore.applyAdvancedGrade==='function'&&typeof editorCore.clipAdvancedGrade==='function'&&
    Array.isArray(editorCore.ADVANCED_GRADE_KEYS)&&editorCore.ADVANCED_GRADE_KEYS.length===advancedKeys.length&&
    advancedKeys.every(k=>editorCore.ADVANCED_GRADE_KEYS.includes(k));
}
function syncAdvancedPreviewDisplay(){
  const ui=advancedUI();
  if(canvas.hidden){canvas.width=canvas.width;canvas.hidden=false;}
  if(ui)ui.message.textContent=!advancedUIAvailable()?'Advanced colour is unavailable in this browser or cached editor.':current()?.advancedGrade
    ?'These colours are saved with your video.':'Adjust a colour range, detail or warm colour.';
}
function syncAdvancedUI(){
  const ui=advancedUI();if(!ui)return;
  const c=current(),graded=!!c&&Object.hasOwn(c,'advancedGrade'),available=advancedUIAvailable();
  const blocked=busy()||loading||!c||!previewReady||document.hidden;
  ui.panel.disabled=blocked||(!available&&!graded);
  ui.band.disabled=blocked||!available;
  const band=advancedBands.includes(ui.band.value)?ui.band.value:'red';ui.band.value=band;
  for(const item of ui.inputs){
    const key=item.id.startsWith('advanced')?band+item.id.slice('advanced'.length):item.id;
    const value=c?.advancedGrade?.[key]??0;
    item.input.disabled=blocked||!available;syncSlider108(item.id,true,value,blocked||!available);
  }
  ui.reset.disabled=blocked||!graded;
  syncAdvancedPreviewDisplay();
}
function initAdvancedUI(){
  const ui=advancedUI();if(!ui)return;
  ui.tab.hidden=false;ui.band.addEventListener('change',()=>{clearSlider108(true);closeSliderNumber108();syncAdvancedUI();});
  for(const item of ui.inputs)bindSlider108(item.id,true);
  ui.reset.addEventListener('click',()=>{
    if(!current()||busy()||loading||!previewReady||document.hidden||!Object.hasOwn(current(),'advancedGrade'))return;
    previewStop();edit({advancedGrade:Object.fromEntries(advancedKeys.map(k=>[k,0]))});
  });
}
// Clipboard is local to this open page, and only holds numeric corrections.
let copiedCorrection109=null;
function syncCorrection109(){
  const copy=$('copyCorrection109'),paste=$('pasteCorrection109'),all=$('pasteAllCorrection109'),hint=$('correction109Status');
  if(!copy||!paste||!all||!hint)return;
  const blocked=busy()||loading||!current()||!previewReady||document.hidden||!canTone||typeof editorCore.copyCorrection109!=='function'||typeof editorCore.pasteCorrection109!=='function';
  copy.disabled=blocked;paste.disabled=blocked||!copiedCorrection109;all.disabled=paste.disabled||project().clips.length<2;
  hint.textContent=copiedCorrection109?'Correction copied. Paste to the current clip or all clips.':'Copies basic, light and advanced colour values, not effect layers.';
}
function syncSwatches109(){
  const root=$('colourSwatches109'),band=$('advancedBand');if(!root||!band)return;
  for(const b of root.querySelectorAll('button[data-band109]')){
    b.disabled=band.disabled;b.setAttribute('aria-pressed',String(b.dataset.band109===band.value));
  }
}
function initCorrection109(){
  const copy=$('copyCorrection109'),paste=$('pasteCorrection109'),all=$('pasteAllCorrection109');
  document.addEventListener('visibilitychange',()=>{syncCorrection109();syncSwatches109();});
  copy?.addEventListener('click',()=>{
    if(copy.disabled||!current())return;
    try{copiedCorrection109=editorCore.copyCorrection109(current());syncCorrection109();status('Colour correction copied.');}
    catch(e){status(errorText(e));}
  });
  const apply=every=>{
    if((every?all:paste)?.disabled||!copiedCorrection109||!current())return;
    try{const p=project(),next=editorCore.pasteCorrection109(p,every?p.clips.map(c=>c.id):[current().id],copiedCorrection109);
      if(next!==p){previewStop();commit(next);status(every?'Correction applied to all clips.':'Correction pasted.');}
      else status('The selected corrections already match.');
    }catch(e){status(errorText(e));}
  };
  paste?.addEventListener('click',()=>apply(false));all?.addEventListener('click',()=>apply(true));
  const root=$('colourSwatches109'),band=$('advancedBand');
  if(root&&band){
    for(const b of root.querySelectorAll('button[data-band109]'))b.addEventListener('click',()=>{
      if(b.disabled||band.disabled)return;band.value=b.dataset.band109;band.dispatchEvent(new Event('change',{bubbles:true}));syncSwatches109();
    });
    band.addEventListener('change',syncSwatches109);
    syncSwatches109();
  }
}
// Timeline editing controls are optional across cached HTML/core versions.
// Bind pending timeline inputs to the immutable project and selected clip; a
// selection, edit, draft restore, undo or reload discards that pending value.
let timelineEditOwner=null,timelineEditClip=null;
function slipEditUI(){
  const ui={panel:$('slipControls'),start:$('slipStart'),range:$('slipRange'),hint:$('slipHint'),apply:$('applySlip')};
  return Object.values(ui).every(Boolean)?ui:null;
}
function timelineEditReady(c){
  return !!c&&!busy()&&!loading&&previewReady&&!document.hidden&&sources.has(c.source.id)&&
    timelineEditOwner===project()&&timelineEditClip===c;
}
function slipInput(ui,c){
  if(!c||typeof ui.start.value!=='string'||!ui.start.value.trim())return null;
  const span=c.end-c.start,max=c.source.duration-span,start=Number(ui.start.value);
  if(!Number.isFinite(span)||span<=0||!Number.isFinite(max)||max<=0||!Number.isFinite(start)||start<0||start>max)return null;
  return {start,end:start+span};
}
function syncSlipInput(ui,c){
  const candidate=slipInput(ui,c),ready=timelineEditReady(c)&&typeof editorCore.slipClip==='function';
  const format=t=>Number.isFinite(t)?t.toFixed(3):'—';
  ui.apply.disabled=!ready||!candidate||candidate.start===c.start;
  ui.range.textContent=c?('Source range: '+format(candidate?.start??c.start)+'–'+format(candidate?.end??c.end)+
    ' sec · timeline duration '+format(clipDuration(c))+' sec'):'Trim a clip to shift its source range.';
}
function rollEditUI(){
  const ui={panel:$('rollControls'),offset:$('rollOffset'),hint:$('rollHint'),apply:$('applyRoll')};
  return Object.values(ui).every(Boolean)?ui:null;
}
function rollEditBounds(c){
  if(!timelineEditReady(c)||typeof editorCore.rollBounds!=='function'||typeof editorCore.rollClip!=='function')return null;
  try{
    const bounds=editorCore.rollBounds(project(),c.id),next=project().clips.find(x=>x.id===bounds?.nextId);
    return next&&sources.has(next.source.id)?bounds:null;
  }catch{return null;}
}
function timelineOffsetValue(ui,bounds){
  if(!bounds||!ui.offset.value.trim())return null;
  const value=Number(ui.offset.value);
  return Number.isFinite(value)&&value!==0&&value>=bounds.min&&value<=bounds.max?value:null;
}
function syncRollInput(ui,c,bounds=rollEditBounds(c)){
  ui.apply.disabled=timelineOffsetValue(ui,bounds)===null;
}
function syncRollEdit(ui,c,reset){
  ui.panel.hidden=typeof editorCore.rollBounds!=='function'||typeof editorCore.rollClip!=='function';
  const bounds=rollEditBounds(c),available=!!bounds&&(bounds.min<0||bounds.max>0);
  if(reset||!available)ui.offset.value='0';
  ui.offset.min=String(bounds?.min??0);ui.offset.max=String(bounds?.max??0);
  ui.offset.disabled=!available;
  ui.hint.textContent=available?'Move the cut earlier (negative) or later (positive). Total duration stays the same. Range: '+String(bounds.min)+' to '+String(bounds.max)+' sec.':
    bounds?'Trim the adjacent clips to leave room for a roll.':'Select a ready clip with a following clip.';
  syncRollInput(ui,c,bounds);
}
function slideEditUI(){
  const ui={panel:$('slideControls'),offset:$('slideOffset'),hint:$('slideHint'),apply:$('applySlide')};
  return Object.values(ui).every(Boolean)?ui:null;
}
function slideEditBounds(c){
  if(!timelineEditReady(c)||typeof editorCore.slideBounds!=='function'||typeof editorCore.slideClip!=='function')return null;
  try{
    const bounds=editorCore.slideBounds(project(),c.id);
    if(!bounds)return null;
    const previous=project().clips.find(x=>x.id===bounds.previousId),next=project().clips.find(x=>x.id===bounds.nextId);
    return previous&&next&&sources.has(previous.source.id)&&sources.has(next.source.id)?bounds:null;
  }catch{return null;}
}
function syncSlideInput(ui,c,bounds=slideEditBounds(c)){
  ui.apply.disabled=timelineOffsetValue(ui,bounds)===null;
}
function syncSlideEdit(ui,c,reset){
  ui.panel.hidden=typeof editorCore.slideBounds!=='function'||typeof editorCore.slideClip!=='function';
  const bounds=slideEditBounds(c),available=!!bounds&&(bounds.min<0||bounds.max>0);
  if(reset||!available)ui.offset.value='0';
  ui.offset.min=String(bounds?.min??0);ui.offset.max=String(bounds?.max??0);
  ui.offset.disabled=!available;
  ui.hint.textContent=available?'Move this clip earlier (negative) or later (positive) by trimming its neighbors. Its source range and total project duration stay the same. Range: '+String(bounds.min)+' to '+String(bounds.max)+' sec.':
    bounds?'Trim the neighboring clips to leave room for a slide.':'Select a ready clip between two other clips.';
  syncSlideInput(ui,c,bounds);
}
function syncTimelineEdits(reset=false){
  const duplicate=$('duplicateClip'),slip=slipEditUI(),roll=rollEditUI(),slide=slideEditUI();
  if(!slip&&$('slipControls'))$('slipControls').hidden=true;
  if(!roll&&$('rollControls'))$('rollControls').hidden=true;
  if(!slide&&$('slideControls'))$('slideControls').hidden=true;
  if(!duplicate&&!slip&&!roll&&!slide)return;
  const p=project(),c=current(),changed=timelineEditOwner!==p||timelineEditClip!==c;
  timelineEditOwner=p;timelineEditClip=c;
  const ready=timelineEditReady(c);
  if(duplicate){
    duplicate.hidden=typeof editorCore.duplicateClip!=='function';
    duplicate.disabled=duplicate.hidden||!ready;
  }
  if(roll)syncRollEdit(roll,c,changed||reset||!ready);
  if(slide)syncSlideEdit(slide,c,changed||reset||!ready);
  if(!slip)return;
  slip.panel.hidden=typeof editorCore.slipClip!=='function';
  const max=c?Math.max(0,c.source.duration-(c.end-c.start)):0;
  slip.start.max=String(max);
  if(changed||reset||!ready)slip.start.value=c?String(c.start):'';
  slip.start.disabled=slip.panel.hidden||!ready||!Number.isFinite(max)||max<=0;
  slip.hint.textContent=c&&max<=0?'Trim this clip first to leave space for another source range.':
    'Move the in and out points together without changing timeline duration or other edits.';
  syncSlipInput(slip,c);
}
function initTimelineEdits(){
  const duplicate=$('duplicateClip'),slip=slipEditUI(),roll=rollEditUI(),slide=slideEditUI();
  duplicate?.addEventListener('click',()=>{
    const c=current();if(!timelineEditReady(c)||typeof editorCore.duplicateClip!=='function')return;
    try{
      const id=uuid(),next=editorCore.duplicateClip(project(),c.id,id);
      if(next===project())return;
      previewStop();commit(next,id,true);
    }catch(e){status(errorText(e));syncTimelineEdits(true);}
  });
  if(roll){
    roll.offset.addEventListener('input',()=>syncRollInput(roll,current()));
    roll.apply.addEventListener('click',()=>{
      const c=current(),bounds=rollEditBounds(c),delta=timelineOffsetValue(roll,bounds);
      if(delta===null)return;
      try{
        const next=editorCore.rollClip(project(),c.id,delta);
        if(next===project())return;
        previewStop();commit(next,c.id,true);
      }catch(e){status(errorText(e));syncTimelineEdits(true);}
    });
  }
  if(slide){
    slide.offset.addEventListener('input',()=>syncSlideInput(slide,current()));
    slide.apply.addEventListener('click',()=>{
      const c=current(),bounds=slideEditBounds(c),delta=timelineOffsetValue(slide,bounds);
      if(delta===null)return;
      try{
        const next=editorCore.slideClip(project(),c.id,delta);
        if(next===project())return;
        previewStop();commit(next,c.id,true);
      }catch(e){status(errorText(e));syncTimelineEdits(true);}
    });
  }
  if(slip){
    slip.start.addEventListener('input',()=>syncSlipInput(slip,current()));
    slip.apply.addEventListener('click',()=>{
      const c=current();if(!timelineEditReady(c)||typeof editorCore.slipClip!=='function')return;
      const candidate=slipInput(slip,c);if(!candidate||candidate.start===c.start)return;
      try{
        const next=editorCore.slipClip(project(),c.id,candidate.start);
        if(next===project())return;
        previewStop();commit(next,c.id,true);
      }catch(e){status(errorText(e));syncTimelineEdits(true);}
    });
  }
}
// Keep clip-list controls mounted during preview, transport and selection updates.
let clipListOwner64=null,clipListSelected64=null,clipListBlocked64=null;
function syncClipList64(p){
  const root=$('clips'),blocked=busy();
  if(clipListOwner64!==p){
    root.replaceChildren(...p.clips.map(clip=>{
      const li=document.createElement('li');li.className='clip';const b=document.createElement('button');
      b.type='button';b.disabled=blocked;
      const name=document.createElement('span');name.className='clip-name';name.textContent=clip.source.name;
      const range=document.createElement('span');range.className='clip-range';range.textContent=clip.start.toFixed(2)+'–'+clip.end.toFixed(2)+'s'+(clipSpeed(clip)===1?'':' · '+clipSpeed(clip)+'× · '+clipDuration(clip).toFixed(2)+'s');
      b.append(name,range);b.onclick=e=>{if(project()===p)(typeof visualClipAction==='function'?visualClipAction(clip.id,true,e):choose(clip.id));};li.append(b);return li;
    }));
    clipListOwner64=p;clipListSelected64=null;clipListBlocked64=null;
  }
  if(clipListSelected64!==selected||clipListBlocked64!==blocked){
    for(let i=0;i<p.clips.length;i++){
      const b=root.children[i]?.firstElementChild,id=p.clips[i].id;if(!b)continue;
      b.disabled=blocked;b.setAttribute('aria-pressed',String(typeof visualIsPressed==='function'?visualIsPressed(id):id===selected));
    }
    clipListSelected64=selected;clipListBlocked64=blocked;
  }
}
// Can this browser save H.264 and AAC in any way? Asked once, at a small size, so
// "no" is certain. The person hears it before a long export, not after it.
let plainMp4Here98=null;
async function askPlainMp4_98(w=window){
  if(typeof w.MediaRecorder?.isTypeSupported==='function'&&w.MediaRecorder.isTypeSupported('video/mp4;codecs="avc1.42E01E,mp4a.40.2"'))return true;
  const can=async(E,config)=>{try{return !!(await E.isConfigSupported(config)).supported;}catch{return false;}};
  return await can(w.VideoEncoder,{codec:'avc1.42E01E',width:640,height:360,bitrate:1e6,framerate:30});
}
function syncFormatNote98(choice){
  const note=$('formatNote98');if(!note)return;
  if(choice&&plainMp4Here98===null){plainMp4Here98=true;void askPlainMp4_98().then(ok=>{plainMp4Here98=ok;if(!ok)syncFormatNote98(exportChoice());});}
  // An untouched copy keeps its own format, and WebM can be somebody's choice.
  note.hidden=plainMp4Here98!==false||!choice||choice.mode==='original'||$('exportFormat51')?.value==='webm';
}
// Says before saving what the chosen size or frame rate cannot add. The real rate is
// read from the file once, and only when another rate than 30 is chosen.
// One file at a time, never while saving, and stopped when that choice or the clip is gone.
const rates99=new Map();let rateRead99=null;
function readRate99(files){
  const off=typeof busy==='function'&&busy();
  if(rateRead99&&(off||files.get(rateRead99.id)!==rateRead99.file))rateRead99.controller.abort();
  if(rateRead99||off)return;
  const next=[...files].find(([id,file])=>rates99.get(id)?.file!==file);if(!next)return;
  const [id,file]=next,read=rateRead99={id,file,controller:new AbortController()};
  const done=times=>{
    rateRead99=null;
    if(!read.controller.signal.aborted&&sources.get(id)?.file===file){
      let first=Infinity,last=-Infinity;for(const t of times??[]){first=Math.min(first,t);last=Math.max(last,t);}
      rates99.set(id,{file,rate:last>first?(times.length-1)/(last-first):0});
    }
    syncSizeNote99(exportChoice());
  };
  void pictureTimes92(id,read.controller.signal).then(done,()=>done(null));
}
function syncSizeNote99(choice){
  const note=$('sizeNote99');if(!note||typeof editorCore.exportNotes99!=='function')return;
  const plan=choice?.plan,p=project(),known=new Map(),files=new Map();
  if(plan&&(plan.fps??30)!==30)for(const c of p.clips){const id=c.source.id,file=sources.get(id)?.file;if(file)files.set(id,file);}
  for(const id of rates99.keys())if(!sources.has(id))rates99.delete(id);
  readRate99(files);
  for(const [id,file] of files){const rate=rates99.get(id);if(rate?.file===file)known.set(id,rate.rate);}
  const text=plan?editorCore.exportNotes99(p,plan,$('exportProfile')?.value,known).join(' '):'';
  if(note.textContent!==text)note.textContent=text;note.hidden=!text;
}
let left99=null;
function showLeft99(progress){
  const note=$('exportLeft99');if(!note||typeof editorCore.exportLeft99!=='function')return;
  const next=editorCore.exportLeft99(left99,progress,performance.now());left99=next.mark;
  if(note.textContent!==next.text)note.textContent=next.text;note.hidden=!next.text;
}
// Refresh capability controls independently of the inspector fields.
function syncExportAvailability68(p=project(),block=busy()||loading){
  const choice=exportChoice();$('export').disabled=!choice;
  if(typeof editorCore.audioExportPlan==='function'&&editorCore.hasAudioEdits(p)&&!choice&&!block&&previewReady){
    try{editorCore.audioExportPlan(p);$('export').title='This browser cannot export the audio mix, or a local source is unavailable.';}catch(e){$('export').title=errorText(e);}
  }else $('export').title='';
  const exportHint=$('exportHint');if(exportHint){exportHint.hidden=!!choice||block||!previewReady||!p.clips.length;exportHint.textContent='';if(!exportHint.hidden){
    let why=(typeof exportIssue51!=='undefined'&&exportIssue51)||$('export').title;
    if(!why){try{if(p.clips.length>1)editorCore.experimentalSequenceExportPlan(p);else exportPlan(p);why='Recording is unavailable in this browser.';}catch(e){why=errorText(e);}}
    const text=typeof explainExport82==='function'?explainExport82(why,projectSeconds82(p)):why;exportHint.textContent=typeof plain115==='function'?plain115(text):text;
  }}
  if(typeof syncFormatNote98==='function')syncFormatNote98(choice);
  if(typeof syncSizeNote99==='function')syncSizeNote99(choice);
  if(typeof syncExport51==='function')syncExport51(choice,block);
  if($('exportSay115')){const say=editorCore.exportSay115(choice,soundOn115());if($('exportSay115').textContent!==say)$('exportSay115').textContent=say;}
  if(typeof document!=='undefined'&&document.documentElement?.dataset?.studio==='new'){document.dispatchEvent(new Event('exportsync115'));setButtonText88($('export'),choice?.mode==='original'?'Save original':'Export video');}
  else setButtonText88($('export'),choice?.mode==='original'?'Save original':choice?.mode==='audio'?'Export with audio':choice?.mode==='ramp'?'Export speed ramp (experimental)':choice?.mode==='sequence'?'Export project':choice?.mode==='disk'?(choice.auto99?'Export project':'Export to local disk'):choice?.mode==='offline'?'Export offline':'Export clip');
}
// The static footer describes retention and export limits; never overwrite it
// with stale copy. Only append the changing capabilities of this browser.
function syncLimits101(){
  const note=$('limitsCapability101');if(!note)return;
  const text=(!canColour&&!canTone?'Basic colour rendering is unsupported here. ':'')+(!canTone?'Manual tone rendering is unsupported here. ':'')+(!exportSupport()?'Live recording is unavailable for these settings. Check Export for supported choices.':'');
  note.textContent=text;note.hidden=!text;
}
function sync(){
  const p=project(),c=current(),block=busy()||loading;
  if(typeof syncCompare93==='function')syncCompare93();
  if(typeof syncFileSize93==='function')syncFileSize93();
  syncClipList64(p);
  $('duration').textContent=stamp(totalDuration(p))+' total';
  syncProjectTransport();syncAutoEdit();syncDraft();if(typeof syncMedia61==='function')syncMedia61();if(typeof observeRecovery63==='function')observeRecovery63();if(typeof observeAutosave90==='function')observeAutosave90();
  const aspect=$('projectAspect');if(aspect){
    const own=$('customAspect93'),known=!p.aspect||[...aspect.options].some(o=>o!==own&&o.value===p.aspect);
    if(own){own.hidden=known;own.value=known?'custom':p.aspect;own.textContent=known?'Custom':'Custom · '+p.aspect;}
    aspect.value=p.aspect??'source';aspect.disabled=block||!p.clips.length;
  }
  if(typeof syncFraming93==='function')syncFraming93(block);
  if(typeof syncHdr93==='function')syncHdr93(p);
  $('undo').disabled=busy()||cursor===0;$('redo').disabled=busy()||cursor===history.length-1;
  const i=p.clips.findIndex(x=>x.id===selected);
  $('earlier').disabled=block||i<=0;$('later').disabled=block||i<0||i===p.clips.length-1;
  for(const id of ['split','play','seek'])$(id).disabled=block||!c||!previewReady;
  $('remove').disabled=busy()||!c;
  $('editor').disabled=block||!c||!previewReady;$('grades').disabled=block||!c||!previewReady||!(canColour||canTone);$('tone').disabled=block||!c||!previewReady||!canTone;
  if(typeof syncVoice118==='function')syncVoice118();if(typeof syncSounds136==='function'&&$('soundList136'))syncSounds136();$('files').disabled=busy();if($('photos117'))$('photos117').disabled=busy();if($('import-panel'))$('import-panel').hidden=!importAbort;
  if($('clearHistory'))$('clearHistory').disabled=block||history.length<=1;
  syncExportAvailability68(p,block);$('clear').disabled=false;
  $('empty').hidden=!!c&&previewReady;
  $('empty').textContent=c?(loading?'Opening video…':'This clip cannot be shown. Tap another one, or add it again.'):'Select a local video to start.';
  if(c){
    $('start').value=c.start.toFixed(2);$('end').value=c.end.toFixed(2);
    $('start').max=$('end').max=String(c.source.duration);
    $('seek').min=String(c.start);$('seek').max=String(c.end);
    $('volume').value=String(Math.round(c.volume*100));$('volumeValue').textContent=$('volume').value+'%';
    $('title').value=c.title;
    if($('clipSpeed'))$('clipSpeed').value=String(clipSpeed(c));
    for(const key of [...BASIC_KEYS,...TONE_KEYS])syncSlider108(key,false,c.grade[key],block||!previewReady||document.hidden||(TONE_KEYS.includes(key)?!canTone:!(canColour||canTone)));
  }
  syncAdvancedUI();syncAdvancedPreviewDisplay();syncTimelineEdits();if(typeof syncAudioUI==='function')syncAudioUI();if(typeof syncVisualLayerUI==='function')syncVisualLayerUI();if(typeof syncMotionUI==='function')syncMotionUI();if(typeof syncTextUI==='function')syncTextUI();if(typeof syncTranscriptUI==='function')syncTranscriptUI();if(typeof syncSmartUI==='function')syncSmartUI();if(typeof syncEffectsUI==='function')syncEffectsUI();
  syncLimits101();syncCorrection109();syncSwatches109();
}
// Visual timeline state is transient and tied to the exact project and selection.
let visualOwner=null,visualSelected=null,visualBlocked=null,visualDrag=null,visualScrub=null,visualHandleState=null;
function visualTimelineUI(){
  const ui={root:$('visualTimeline'),track:$('visualTrack'),seek:$('visualSeek'),time:$('visualTime'),
    playhead:$('visualPlayhead'),start:$('visualTrimStart'),end:$('visualTrimEnd'),ghost:$('visualGhost'),hint:$('visualTrimHint')};
  if(!Object.values(ui).every(Boolean))return null;
  return {...ui,viewport:$('visualViewport'),rail:$('visualRail'),zoom:$('visualZoom'),snap:$('visualSnap'),
    multi:$('visualMulti'),reorder:$('visualReorder'),batch:$('visualBatchActions'),count:$('visualBatchCount'),
    all:$('visualSelectAll'),clear:$('visualClearSelected'),duplicate:$('visualBatchDuplicate'),delete:$('visualBatchDelete'),
    reorderHint:$('visualReorderHint'),drop:$('visualDropLine'),ruler:$('visualRuler')};
}
const visualHint='Drag In or Out to trim, or use arrow keys (Shift for larger steps). Following clips move with the trim.';
const visualPercent=(value,total)=>String(total>0?Math.max(0,Math.min(100,value/total*100)):0)+'%';
let visualZoomFactor=1,visualSeekPointer=false,visualCenterPending=false;
let thumbOwner=null,thumbSelected=null,thumbBlocked=null,thumbRevision=0,thumbTimer=null,thumbJob=null;
const thumbCache=new Map();
const visualExtras=ui=>!!(ui.viewport&&ui.rail&&ui.zoom&&ui.snap);
const visualSnapEnabled=ui=>visualExtras(ui)&&!!ui.snap.checked&&typeof editorCore.snapTimelineTime==='function';
let batchOwner=null,batchMode=false,batchRevision=0,batchPainted=-1,reorderMode=false,visualReorderDrag=null,reorderSuppress=null;
const batchIds=new Set();let batchAnchor62=null;
let rulerState=null;
function visualBatchUI(ui){
  return !!(ui&&ui.multi&&ui.reorder&&ui.batch&&ui.count&&ui.all&&ui.clear&&ui.duplicate&&ui.delete&&ui.reorderHint&&ui.drop);
}
function batchCoreReady(){
  return ['reorderClips','removeClips','duplicateClips','timelineDropIndex'].every(k=>typeof editorCore[k]==='function');
}
function batchReady(ui){
  return visualBatchUI(ui)&&batchCoreReady()&&batchOwner===project()&&!busy()&&!loading&&!document.hidden&&project().clips.length>0;
}
function orderedBatchIds(p=project()){
  return batchOwner===p&&batchMode?p.clips.filter(c=>batchIds.has(c.id)).map(c=>c.id):[];
}
function visualIsPressed(id){
  return batchMode&&batchOwner===project()?batchIds.has(id):id===selected;
}
function visualClipAction(id,allowLoading=false,modifiers=null){
  if(busy()||document.hidden||(!allowLoading&&loading))return;
  const p=project();if(!p.clips.some(c=>c.id===id))return;
  const ui=visualTimelineUI(),range=!!modifiers?.shiftKey,toggle=!!(modifiers?.ctrlKey||modifiers?.metaKey);
  if((batchMode&&batchOwner===p||range||toggle)&&batchReady(ui)){
    cancelVisualTrim(ui);cancelVisualReorder(ui);resetVisualScrub();
    if(!batchMode){batchMode=true;batchIds.clear();batchAnchor62=selected??id;if(selected)batchIds.add(selected);}
    if(range&&editorCore.clipSelectionRange62){
      const anchor=p.clips.some(c=>c.id===batchAnchor62)?batchAnchor62:selected&&p.clips.some(c=>c.id===selected)?selected:id;
      if(!toggle)batchIds.clear();
      for(const clipId of editorCore.clipSelectionRange62(p,anchor,id))batchIds.add(clipId);
      batchAnchor62=anchor;
    }else{if(batchIds.has(id))batchIds.delete(id);else batchIds.add(id);batchAnchor62=id;}
    batchRevision++;refreshVisualTimeline();return;
  }
  if(batchMode&&batchOwner===p)return;
  if(ui){cancelVisualTrim(ui);cancelVisualReorder(ui);}
  resetVisualScrub();void choose(id);
}
function syncVisualBatch(ui,rebuilt){
  if(!visualBatchUI(ui))return;
  const p=project(),changed=batchOwner!==p;
  if(changed||document.hidden||!p.clips.length){
    cancelVisualReorder(ui);batchIds.clear();batchAnchor62=null;batchOwner=p;batchRevision++;
    if(document.hidden||!p.clips.length){batchMode=false;reorderMode=false;}
  }
  if(visualReorderDrag&&!validVisualReorder(ui,visualReorderDrag))cancelVisualReorder(ui);
  const ready=batchReady(ui),count=batchMode?batchIds.size:0;
  ui.multi.disabled=!ready;ui.reorder.disabled=!ready;
  ui.multi.setAttribute('aria-pressed',String(batchMode));ui.reorder.setAttribute('aria-pressed',String(reorderMode));
  ui.batch.hidden=!batchMode;ui.count.textContent=count+' selected';
  ui.all.disabled=!ready||count===p.clips.length;ui.clear.disabled=!ready||count===0;
  ui.delete.disabled=!ready||count===0;ui.duplicate.disabled=ui.delete.disabled;
  ui.reorderHint.hidden=!reorderMode;ui.track.setAttribute('data-reorder',String(reorderMode&&ready));
  if(!visualReorderDrag&&ui.reorderHint.textContent!==reorderHint)ui.reorderHint.textContent=reorderHint;
  if(rebuilt||batchPainted!==batchRevision){
    const list=$('clips'),listButtons=list?.querySelectorAll?.('button');
    for(let i=0;i<p.clips.length;i++){
      const id=p.clips[i].id,b=ui.track.children[i],pressed=visualIsPressed(id);
      if(b){b.setAttribute('aria-pressed',String(pressed));if(batchMode&&id===selected)b.setAttribute('data-active','true');else b.removeAttribute('data-active');}
      if(listButtons?.[i])listButtons[i].setAttribute('aria-pressed',String(pressed));
    }
    batchPainted=batchRevision;
  }
}
const reorderHint='Drag a clip to a cut, or use Alt + arrow keys. Select multiple clips to move them together.';
function cancelVisualReorder(ui,suppress=true){
  const old=visualReorderDrag;visualReorderDrag=null;
  if(ui?.drop)ui.drop.hidden=true;
  if(ui?.reorderHint)ui.reorderHint.textContent=reorderHint;
  if(old){
    if(old.moved&&suppress)reorderSuppress=old.button;
    old.button.removeAttribute('data-dragging');
    try{if(old.button.hasPointerCapture(old.pointerId))old.button.releasePointerCapture(old.pointerId);}catch{}
  }
}
function validVisualReorder(ui,d){
  if(!d||!batchReady(ui)||!reorderMode||d.owner!==project()||d.revision!==batchRevision)return false;
  const p=project(),t=timeline();
  return d.ids.every(id=>{const segment=t.byId.get(id);return !!segment&&sources.has(p.clips[segment.index].source.id);});
}
function visualMoveIds(id){
  if(batchMode){if(!batchIds.has(id))return [];return orderedBatchIds();}
  return [id];
}
function applyVisualBatch(ui,kind,ids,boundary=null){
  if(!batchReady(ui)||!ids.length)return;
  const p=project();
  const t=timeline();if(ids.some(id=>{const segment=t.byId.get(id);return !segment||!sources.has(p.clips[segment.index].source.id);}))return;
  try{
    let next,focus=selected,keepIds=[];
    if(kind==='move'){
      next=editorCore.reorderClips(p,ids,boundary);keepIds=ids;focus=ids.includes(selected)?selected:ids[0];
    }else if(kind==='duplicate'){
      const newIds=ids.map(()=>uuid());next=editorCore.duplicateClips(p,ids,newIds);keepIds=newIds;focus=newIds[0];
    }else if(kind==='delete'){
      next=editorCore.removeClips(p,ids);
      if(!next.clips.some(c=>c.id===focus))focus=next.clips[Math.min(p.clips.findIndex(c=>c.id===focus),next.clips.length-1)]?.id??null;
    }else return;
    if(next!==p){
      const retain=batchMode&&keepIds.length>0;
      cancelVisualTrim(ui);cancelVisualReorder(ui);resetVisualScrub();previewStop();commit(next,focus,true);
      // The commit may synchronously rebuild the controls. Preserve only the
      // batch action's own surviving/new IDs, never carry stale selection into
      // unrelated edits, Undo, Redo or a replaced draft.
      if(retain&&project()!==p&&keepIds.every(id=>project().clips.some(c=>c.id===id))){
        batchOwner=project();batchMode=true;batchIds.clear();for(const id of keepIds)batchIds.add(id);
        batchAnchor62=keepIds[0];batchRevision++;refreshVisualTimeline();
      }
    }
    else refreshVisualTimeline();
  }catch(e){status(errorText(e));refreshVisualTimeline();}
}
function drawVisualReorder(ui,d,x,y){
  if(!validVisualReorder(ui,d)||!Number.isFinite(x))return false;
  let rect=ui.track.getBoundingClientRect();
  if(!Number.isFinite(rect.width)||!Number.isFinite(rect.left)||rect.width<=0||Math.abs(rect.width-d.width)>1)return false;
  if(Math.abs(x-d.origin)<5&&!d.moved)return true;
  if(!d.moved){d.moved=true;d.button.setAttribute('data-dragging','true');}
  if(Number.isFinite(y)&&Number.isFinite(rect.top)&&Number.isFinite(rect.bottom)&&(y<rect.top-48||y>rect.bottom+48)){
    d.boundary=null;ui.drop.hidden=true;ui.reorderHint.textContent='Move back over the timeline to drop.';return true;
  }
  if(ui.viewport&&visualZoomFactor>1){
    const view=ui.viewport.getBoundingClientRect();
    if(x<view.left+24)ui.viewport.scrollLeft=Math.max(0,ui.viewport.scrollLeft-24);
    else if(x>view.right-24)ui.viewport.scrollLeft+=24;
    rect=ui.track.getBoundingClientRect();
  }
  const t=timeline(),time=(x-rect.left)/rect.width*t.duration;
  d.boundary=editorCore.timelineDropIndex(t,time);
  const at=d.boundary===t.segments.length?t.duration:t.segments[d.boundary].projectStart;
  ui.drop.style.setProperty('--drop-pos',visualPercent(at,t.duration));ui.drop.hidden=false;
  ui.reorderHint.textContent=d.boundary===t.segments.length?'Drop at end of timeline.':'Drop before clip '+(d.boundary+1)+'.';
  return true;
}
function wireVisualReorder(ui,b,id,p){
  if(!visualBatchUI(ui))return;
  b.addEventListener('pointerdown',e=>{
    reorderSuppress=null;
    if(e.button!==0||e.isPrimary===false||visualReorderDrag||visualDrag||!reorderMode||!batchReady(ui)||p!==project()||!Number.isFinite(e.clientX))return;
    const ids=visualMoveIds(id),rect=ui.track.getBoundingClientRect();
    if(!ids.length||!Number.isFinite(rect.width)||rect.width<=0)return;
    const d={owner:p,revision:batchRevision,ids,button:b,pointerId:e.pointerId,origin:e.clientX,width:rect.width,moved:false,boundary:null};
    if(!validVisualReorder(ui,d))return;
    resetVisualScrub();previewStop();
    try{b.setPointerCapture(e.pointerId);}catch{return;}
    visualReorderDrag=d;thumbBlocked=true;stopVisualThumbnails();b.focus({preventScroll:true});
  });
  b.addEventListener('pointermove',e=>{
    const d=visualReorderDrag;if(d?.button!==b||d.pointerId!==e.pointerId)return;
    if(!drawVisualReorder(ui,d,e.clientX,e.clientY)){cancelVisualReorder(ui);refreshVisualTimeline();}
    else if(d.moved)e.preventDefault();
  });
  b.addEventListener('pointerup',e=>{
    const d=visualReorderDrag;if(d?.button!==b||d.pointerId!==e.pointerId)return;
    const valid=drawVisualReorder(ui,d,e.clientX,e.clientY),moved=d.moved;
    cancelVisualReorder(ui);
    if(valid&&moved&&d.boundary!==null){e.preventDefault();applyVisualBatch(ui,'move',d.ids,d.boundary);}
    else refreshVisualTimeline();
  });
  for(const event of ['pointercancel','lostpointercapture'])b.addEventListener(event,e=>{
    if(visualReorderDrag?.button===b&&visualReorderDrag.pointerId===e.pointerId){cancelVisualReorder(ui);refreshVisualTimeline();}
  });
  b.addEventListener('keydown',e=>{
    reorderSuppress=null;
    if(e.key==='Escape'&&visualReorderDrag){e.preventDefault();cancelVisualReorder(ui);refreshVisualTimeline();return;}
    if(e.shiftKey&&!e.altKey&&['ArrowLeft','ArrowRight'].includes(e.key)&&batchReady(ui)&&p===project()&&editorCore.clipSelectionRange62){
      const index=timeline().byId.get(id)?.index,target=p.clips[index+(e.key==='ArrowLeft'?-1:1)];if(!target)return;
      e.preventDefault();
      if(!batchMode){batchMode=true;batchIds.clear();batchAnchor62=id;}
      else if(!batchAnchor62)batchAnchor62=id;
      visualClipAction(target.id,false,{shiftKey:true,ctrlKey:e.ctrlKey,metaKey:e.metaKey});
      ui.track.children[index+(e.key==='ArrowLeft'?-1:1)]?.focus();return;
    }
    if(!e.altKey||!['ArrowLeft','ArrowRight'].includes(e.key)||!reorderMode||!batchReady(ui)||p!==project())return;
    const ids=visualMoveIds(id);if(!ids.length)return;
    e.preventDefault();const t=timeline(),first=t.byId.get(ids[0]).index,last=t.byId.get(ids.at(-1)).index;
    const boundary=e.key==='ArrowLeft'?Math.max(0,first-1):Math.min(p.clips.length,last+2);
    applyVisualBatch(ui,'move',ids,boundary);
  });
}
function updateVisualRuler(ui,t){
  if(!ui.ruler||!ui.rail||typeof editorCore.timelineRulerTicks!=='function'||typeof editorCore.timelineRulerLabel!=='function')return;
  const width=ui.track.getBoundingClientRect().width;
  if(!t.duration||!Number.isFinite(width)||width<1){ui.ruler.hidden=true;ui.rail.removeAttribute('data-ruler');rulerState=null;return;}
  if(rulerState?.duration===t.duration&&Math.abs(rulerState.width-width)<1)return;
  const {step,ticks}=editorCore.timelineRulerTicks(t.duration,width);
  const nodes=ticks.map(time=>{
    const tick=document.createElement('div'),label=document.createElement('span');
    tick.className='visual-ruler-tick';tick.style.setProperty('--tick-pos',visualPercent(time,t.duration));
    if(time/t.duration>.92)tick.setAttribute('data-end','true');
    label.textContent=editorCore.timelineRulerLabel(time,step);tick.append(label);return tick;
  });
  ui.ruler.replaceChildren(...nodes);ui.ruler.hidden=false;ui.rail.setAttribute('data-ruler','true');
  rulerState={duration:t.duration,width};
}
function initVisualBatch(ui){
  if(!visualBatchUI(ui))return;
  ui.multi.addEventListener('click',()=>{
    if(!batchReady(ui))return;
    cancelVisualTrim(ui);cancelVisualReorder(ui);resetVisualScrub();
    batchMode=!batchMode;batchIds.clear();batchAnchor62=batchMode?selected:null;if(batchMode&&current())batchIds.add(selected);
    batchRevision++;refreshVisualTimeline();
  });
  ui.reorder.addEventListener('click',()=>{
    if(!batchReady(ui))return;
    cancelVisualTrim(ui);cancelVisualReorder(ui);resetVisualScrub();reorderMode=!reorderMode;
    batchRevision++;refreshVisualTimeline();
  });
  ui.all.addEventListener('click',()=>{if(batchReady(ui)&&batchMode){cancelVisualReorder(ui);for(const c of project().clips)batchIds.add(c.id);batchAnchor62=selected??project().clips[0]?.id;batchRevision++;refreshVisualTimeline();}});
  ui.clear.addEventListener('click',()=>{if(batchReady(ui)&&batchMode){cancelVisualReorder(ui);batchIds.clear();batchAnchor62=null;batchRevision++;refreshVisualTimeline();}});
  ui.duplicate.addEventListener('click',()=>{if(batchMode)applyVisualBatch(ui,'duplicate',orderedBatchIds());});
  ui.delete.addEventListener('click',()=>{if(batchMode)applyVisualBatch(ui,'delete',orderedBatchIds());});
}
function visualSnapTime(ui,t,time,width,exclude=null){
  if(!visualSnapEnabled(ui)||!Number.isFinite(width)||width<=0)return time;
  return editorCore.snapTimelineTime(t,time,Math.min(.5,t.duration/width*8),exclude);
}
function centerVisualTime(ui,t,time,onlyOutside=false){
  if(!visualExtras(ui)||visualZoomFactor===1||!t.duration)return;
  const width=ui.track.getBoundingClientRect().width,view=ui.viewport.clientWidth;
  if(!width||!view)return;
  const x=Math.max(0,Math.min(width,time/t.duration*width)),left=ui.viewport.scrollLeft;
  if(onlyOutside&&x>=left&&x<=left+view)return;
  ui.viewport.scrollLeft=Math.max(0,Math.min(width-view,x-view/2));
}
function applyVisualThumbnail(button,entry){
  if(entry?.image){
    button.style.backgroundImage='linear-gradient(transparent,var(--clip-shade98,rgba(10,8,17,.85))),url("'+(entry.strip||entry.image)+'")';
    button.setAttribute('data-thumbnail','true');button.setAttribute('data-picture141',entry.image);if(entry.strip)button.setAttribute('data-strip98','true');else button.removeAttribute('data-strip98');
  }else{
    if(button.style.backgroundImage)button.style.backgroundImage='';
    button.removeAttribute('data-thumbnail');button.removeAttribute('data-strip98');button.removeAttribute('data-picture141');
  }
}
const stripKey98=x=>x.tiles+'/'+x.times.join(',');
// Reading many moments of a large video takes all the power a slow device has, and
// the page then answers late. So these pictures wait while somebody is working or the
// page changes its size, and leave a short rest between two of them.
let touched98=-Infinity;
if(typeof window!=='undefined'&&typeof window.addEventListener==='function'){
  const note=e=>{if(e.type!=='pointermove'||e.buttons)touched98=performance.now();};
  for(const type of ['pointerdown','pointermove','pointerup','keydown','input','wheel','touchmove','resize'])window.addEventListener(type,note,{capture:true,passive:true});
}
async function quiet98(active){
  await new Promise(r=>setTimeout(r,40));
  for(let left;active()&&(left=600-(performance.now()-touched98))>0;)await new Promise(r=>setTimeout(r,Math.min(left,150)));
}
const turnKey93=c=>c?.orient?c.orient.turn+(c.orient.mirror?'m':''):'';
function thumbnailMatch64(entry,clip){
  if(entry&&(entry.turn??'')!==turnKey93(clip))return false;
  return !!entry&&!!clip&&entry.src===sources.get(clip.source.id)&&entry.time===clip.start+(clip.end-clip.start)/2;
}
function pruneThumbnails64(p){
  const clips=new Map(p.clips.map(clip=>[clip.id,clip]));
  for(const [id,entry] of thumbCache)if(!thumbnailMatch64(entry,clips.get(id)))thumbCache.delete(id);
}
function paintVisualThumbnails(ui,p){
  for(let i=0;i<ui.track.children.length;i++){
    const clip=p.clips[i];if(clip){const entry=thumbCache.get(clip.id);applyVisualThumbnail(ui.track.children[i],thumbnailMatch64(entry,clip)?entry:null);}
  }
}
function stopVisualThumbnails(clear=false){
  thumbRevision++;if(thumbTimer!==null){clearTimeout(thumbTimer);thumbTimer=null;}
  thumbJob?.controller.abort();
  if(clear)thumbCache.clear();
}
function visualThumbnailAllowed(p){
  return p===project()&&!busy()&&!loading&&!document.hidden&&player.paused&&!sequenceRun&&!visualDrag&&!visualScrub&&!visualReorderDrag;
}
function queueVisualThumbnails(ui){
  if(!visualExtras(ui)||typeof editorCore.timelineThumbnailPlan!=='function')return;
  stopVisualThumbnails();
  const p=project(),revision=thumbRevision;
  if(!p.clips.length||!visualThumbnailAllowed(p))return;
  thumbTimer=setTimeout(()=>{thumbTimer=null;void generateVisualThumbnails(ui,p,revision);},160);
}
async function generateVisualThumbnails(ui,p,revision){
  // Wait for the previous decoder's finally block before allocating another.
  if(thumbJob){try{await thumbJob.done;}catch{}}
  if(revision!==thumbRevision||!visualThumbnailAllowed(p))return;
  // W121: a tool can stand in the timeline's place. The clip pictures are still
  // needed there, for the presets and looks, so its last width is used.
  const t=timeline(),room=ui.track.getBoundingClientRect().width,hidden=room===0&&!!document.querySelector?.('#stage91'),width=hidden?ui.width121??320:room,view=hidden?ui.view121??320:ui.viewport.clientWidth;
  if(!hidden){ui.width121=room;ui.view121=ui.viewport.clientWidth;}
  if(!t.duration||!Number.isFinite(width)||width<=0||!Number.isFinite(view)||view<=0)return;
  const from=Math.max(0,Math.min(t.duration,ui.viewport.scrollLeft/width*t.duration));
  const to=Math.max(from,Math.min(t.duration,(ui.viewport.scrollLeft+view)/width*t.duration));
  const plan=editorCore.timelineThumbnailPlan(t,from,to,selected),wanted=new Set(plan.map(x=>x.clipId));
  // Reuse decoded source midpoint frames for duplicated clips; never use a
  // filename or source id alone (relinked files can share both).
  const reusable=new Map();
  const remember=entry=>{if(entry?.src&&entry.image){let times=reusable.get(entry.src);if(!times)reusable.set(entry.src,times=new Map());times.set(entry.time+'/'+(entry.turn??''),entry);}};
  for(const entry of thumbCache.values())remember(entry);
  for(const id of thumbCache.keys())if(!wanted.has(id))thumbCache.delete(id);
  for(const item of plan){const clip=p.clips[t.byId.get(item.clipId).index],entry=reusable.get(sources.get(clip.source.id))?.get(item.time+'/'+turnKey93(clip));if(entry&&!thumbnailMatch64(thumbCache.get(item.clipId),clip))thumbCache.set(item.clipId,{...entry});}
  paintVisualThumbnails(ui,p);
  // A picture can fail once on a busy device. Try it twice more, then leave the
  // plain colour; without this one bad moment left the clip blank for good.
  const failed=id=>{const e=thumbCache.get(id);return !!e&&!e.image&&e.tries<3;};
  const pending=plan.filter(item=>!thumbCache.has(item.clipId)||failed(item.clipId));
  // The second step: a wide clip shows several moments side by side instead of one stretched picture.
  const box=ui.track.getBoundingClientRect(),tall=box.height||0,strips=()=>{
    if(!document.body||tall<8||typeof editorCore.timelineStripPlan98!=='function')return [];
    const shape=id=>{const c=p.clips[t.byId.get(id).index],w=c.source.width,h=c.source.height;return thumbCache.get(id)?.image&&w>0&&h>0?(c.orient&&c.orient.turn%180?h/w:w/h):0;};
    return editorCore.timelineStripPlan98(t,[...wanted],width,tall,shape).filter(x=>{const e=thumbCache.get(x.clipId);return e.stripKey!==stripKey98(x)&&(e.stripTries??0)<3;});
  };
  if(!pending.length&&!strips().length)return;
  const controller=new AbortController(),job={controller,done:null};thumbJob=job;
  job.done=(async()=>{
    let video=null,loadedSrc=null;
    try{
      video=document.createElement('video');video.preload='auto';video.muted=true;video.playsInline=true;
      // WebKit draws nothing from a video that is not on the page.
      if(video.isConnected===false&&video.style&&document.body){video.setAttribute('aria-hidden','true');video.tabIndex=-1;video.style.position='fixed';showDecoder86(video);document.body.append(video);}
      const surface=document.createElement('canvas');surface.width=112;surface.height=64;
      const ctx=surface.getContext('2d',{alpha:false});if(!ctx)return;
      const active=()=>!controller.signal.aborted&&revision===thumbRevision&&visualThumbnailAllowed(p);
      for(const item of pending){
        if(!active())break;
        const segment=t.byId.get(item.clipId),clip=p.clips[segment.index],src=sources.get(clip.source.id);
        if(!src)continue;
        const reused=reusable.get(src)?.get(item.time+'/'+turnKey93(clip));
        if(reused){thumbCache.set(clip.id,{...reused});const button=ui.track.children[segment.index];if(button)applyVisualThumbnail(button,reused);continue;}
        let image=null;
        try{
          if(loadedSrc!==src){if(loadedSrc)unload(video);loadedSrc=null;await loadVideo(video,src.url,controller.signal,4500*(1+(thumbCache.get(clip.id)?.tries??0)));loadedSrc=src;}
          await seekVideo(video,item.time,controller.signal);
          // WebKit can draw nothing here, which showed as a black clip picture.
          if(video.isConnected&&!await drawableDecoder86(video,controller.signal))await waitForDrawablePreview85(video,src,item.time,controller.signal);
          if(active()&&sources.get(clip.source.id)===src){
            const seen=clip.orient?turned93(video,clip):video,f=fitFrame(seen.videoWidth,seen.videoHeight,surface.width,surface.height);
            ctx.fillStyle='#000';ctx.fillRect(0,0,surface.width,surface.height);ctx.drawImage(seen,f.left,f.top,f.width,f.height);
            const data=surface.toDataURL('image/jpeg',.65);
            if(data.startsWith('data:image/jpeg;')&&data.length<=24000)image=data;
          }
        }catch{unload(video);loadedSrc=null;}
        if(!active()||sources.get(clip.source.id)!==src)continue;
        const entry={image,src,time:item.time,turn:turnKey93(clip),tries:(thumbCache.get(clip.id)?.tries??0)+1};thumbCache.set(clip.id,entry);remember(entry);
        const button=ui.track.children[segment.index];if(button)applyVisualThumbnail(button,entry);
      }
      // Saving the edit comes first: reading a large video a second time meanwhile
      // could hold it up on a slow disk. The single picture stays until then.
      const saving=()=>typeof autosave90!=='undefined'&&autosave90.on&&!!(autosave90.pending||autosave90.saving);
      const saved=async()=>{if(!saving())return;if(loadedSrc)unload(video);loadedSrc=null;while(active()&&saving())await new Promise(r=>setTimeout(r,120));};
      await saved();
      const quiet=async()=>{if(typeof quiet98==='function')await quiet98(active);};
      for(const plan of strips()){
        if(!active())break;
        await saved();await quiet();if(!active())break;
        const segment=t.byId.get(plan.clipId),clip=p.clips[segment.index],src=sources.get(clip.source.id),entry=thumbCache.get(plan.clipId);if(!src||!entry)continue;
        const scale=Math.min(2,4096/plan.width),sheet=document.createElement('canvas');sheet.width=Math.max(2,Math.round(plan.width*scale));sheet.height=Math.max(2,Math.round(tall*scale));
        const pen=sheet.getContext('2d',{alpha:false});if(!pen)break;
        let drawn=0;const step=sheet.width/plan.tiles;
        try{
          if(loadedSrc!==src){if(loadedSrc)unload(video);loadedSrc=null;await loadVideo(video,src.url,controller.signal,4500);loadedSrc=src;}
          for(let i=0;i<plan.times.length&&active();i++){
            await quiet();if(!active())break;
            await seekVideo(video,plan.times[i],controller.signal);
            if(video.isConnected&&!await drawableDecoder86(video,controller.signal))await waitForDrawablePreview85(video,src,plan.times[i],controller.signal);
            if(!active())break;
            const seen=clip.orient?turned93(video,clip):video,w=seen.videoWidth,h=seen.videoHeight,f=Math.max(step/w,sheet.height/h),cw=step/f,ch=sheet.height/f;
            for(let n=0;n<plan.tiles;n++)if(Math.floor((n+.5)/plan.tiles*plan.times.length)===i)pen.drawImage(seen,(w-cw)/2,(h-ch)/2,cw,ch,n*step,0,step,sheet.height);
            drawn++;
          }
        }catch{unload(video);loadedSrc=null;}
        if(!active()||sources.get(clip.source.id)!==src||thumbCache.get(plan.clipId)!==entry)continue;
        const data=drawn===plan.times.length?sheet.toDataURL('image/jpeg',.7):'';sheet.width=sheet.height=1;
        if(data.startsWith('data:image/jpeg;')&&data.length<=1500000){entry.strip=data;entry.stripKey=stripKey98(plan);const button=ui.track.children[segment.index];if(button)applyVisualThumbnail(button,entry);}
        else entry.stripTries=(entry.stripTries??0)+1;
      }
    }catch{}finally{
      if(video){unload(video);video.remove?.();}
      if(thumbJob===job)thumbJob=null;
    }
  })();
  await job.done;
  if(thumbTimer===null&&revision===thumbRevision&&visualThumbnailAllowed(p)&&(pending.some(item=>failed(item.clipId))||strips().length))thumbTimer=setTimeout(()=>{thumbTimer=null;void generateVisualThumbnails(ui,p,revision);},700);
}
function syncVisualExtras(ui,t,time,rebuilt){
  if(!visualExtras(ui))return;
  const p=project(),blocked=!visualThumbnailAllowed(p),changed=thumbOwner!==p,selectionChanged=thumbSelected!==selected;
  if(changed||document.hidden){stopVisualThumbnails(document.hidden);if(changed&&!document.hidden)pruneThumbnails64(p);}
  if(!t.segments.length){
    visualZoomFactor=1;ui.zoom.value='1';ui.rail.style.width='100%';ui.viewport.scrollLeft=0;
  }
  ui.zoom.disabled=busy()||loading||document.hidden||!t.segments.length;ui.snap.disabled=ui.zoom.disabled;
  if(rebuilt){paintVisualThumbnails(ui,p);updateVisualRuler(ui,t);}
  if(selectionChanged)visualCenterPending=true;
  if(visualCenterPending&&t.byId.has(selected)){
    centerVisualTime(ui,t,loading?t.byId.get(selected).projectStart:time);
    if(!loading)visualCenterPending=false;
  }
  if(!visualDrag&&!visualReorderDrag&&(visualScrub||!player.paused||sequenceRun))centerVisualTime(ui,t,time,true);
  const stateChanged=changed||selectionChanged||thumbBlocked!==blocked;
  thumbOwner=p;thumbSelected=selected;thumbBlocked=blocked;
  if(blocked){if(stateChanged)stopVisualThumbnails(document.hidden);if(document.hidden)paintVisualThumbnails(ui,p);}
  else if(stateChanged)queueVisualThumbnails(ui);
}
function visualTrimReady(c){
  return !!c&&!batchMode&&!reorderMode&&!busy()&&!loading&&previewReady&&!document.hidden&&sources.has(c.source.id)&&
    typeof editorCore.trimRangeAtOffset==='function'&&typeof editorCore.trimTimelineClip==='function';
}
const visualMode62=()=>editorCore.timelineHandleEdit62&&$('visualMode62')?$('visualMode62').value||'ripple':'ripple';
function visualBounds62(c,edge,mode=visualMode62()){
  if(!visualTrimReady(c))return null;
  try{
    if(mode==='ripple')return {min:(editorCore.trimRangeAtOffset(c,edge,-Number.MAX_SAFE_INTEGER)[edge]-c[edge])/clipSpeed(c),max:(editorCore.trimRangeAtOffset(c,edge,Number.MAX_SAFE_INTEGER)[edge]-c[edge])/clipSpeed(c)};
    const b=editorCore.timelineHandleBounds62(project(),c.id,edge,mode);
    if(mode==='roll'&&b&&[b.leftId,b.nextId].some(id=>!sources.has(project().clips[timeline().byId.get(id)?.index]?.source.id)))return null;
    return b;
  }catch{return null;}
}
function visualDragValid(d){
  return !!d&&visualTrimReady(current())&&d.owner===project()&&d.clip===current()&&d.id===selected&&d.mode===visualMode62()&&(d.mode!=='roll'||[d.bounds.leftId,d.bounds.nextId].every(id=>sources.has(project().clips[timeline().byId.get(id)?.index]?.source.id)));
}
function cancelVisualTrim(ui){
  const old=visualDrag;visualDrag=null;
  if(ui){ui.ghost.hidden=true;ui.ghost.removeAttribute('data-snapped');ui.hint.textContent=visualHint;}
  if(old)try{if(old.handle.hasPointerCapture(old.pointerId))old.handle.releasePointerCapture(old.pointerId);}catch{}
}
function resetVisualScrub(){visualScrub=null;}
function renderVisualPosition(ui,t,time){
  const value=Math.max(0,Math.min(t.duration,Number.isFinite(time)?time:0));
  ui.seek.max=String(t.duration||1);ui.seek.value=String(value);
  ui.time.textContent=stamp(value)+' / '+stamp(t.duration);ui.seek.setAttribute?.('aria-valuetext',stamp(value)+' of '+stamp(t.duration));
  ui.playhead.style.setProperty('--playhead-pos',visualPercent(value,t.duration));
}
function syncVisualTimeline(t,time){
  const ui=visualTimelineUI();
  if(!ui){if($('visualTimeline'))$('visualTimeline').hidden=true;return;}
  const p=project(),c=current(),blocked=busy()||loading||document.hidden;
  if(visualDrag&&!visualDragValid(visualDrag))cancelVisualTrim(ui);
  if(visualScrub&&(visualScrub.owner!==p||visualScrub.id!==selected||blocked))resetVisualScrub();
  ui.root.hidden=!t.segments.length;
  const rebuilt=visualOwner!==p,selectionChanged=visualSelected!==selected;
  if(rebuilt){
    const nodes=t.segments.map(segment=>{
      const clip=p.clips[segment.index],b=document.createElement('button');
      b.type='button';b.className='visual-clip';b.textContent=clip.source.name;b.title=clip.source.name;
      b.setAttribute('aria-label','Select clip '+(segment.index+1)+': '+clip.source.name);
      b.setAttribute('aria-pressed',String(visualIsPressed(clip.id)));
      b.style.width=visualPercent(segment.projectEnd-segment.projectStart,t.duration);
      b.disabled=blocked;b.onclick=e=>{
        if(reorderSuppress===b){reorderSuppress=null;return;}
        if(project()===p)visualClipAction(clip.id,false,e);
      };
      wireVisualReorder(ui,b,clip.id,p);
      return b;
    });
    ui.track.replaceChildren(...nodes);visualOwner=p;visualBlocked=blocked;
  }else if(visualBlocked!==blocked){
    for(const b of ui.track.children)b.disabled=blocked;
    visualBlocked=blocked;
  }
  if(selectionChanged&&!rebuilt&&!visualBatchUI(ui)){for(let i=0;i<p.clips.length;i++)ui.track.children[i]?.setAttribute('aria-pressed',String(p.clips[i].id===selected));}
  visualSelected=selected;
  ui.seek.disabled=blocked||!t.segments.length;
  const segment=t.byId.get(selected),ready=!!segment&&visualTrimReady(c),mode=visualMode62();
  if(!visualHandleState||visualHandleState.p!==p||visualHandleState.c!==c||visualHandleState.ready!==ready||visualHandleState.mode!==mode){
    visualHandleState={p,c,ready,mode};
    for(const [edge,handle,key] of [['start',ui.start,'projectStart'],['end',ui.end,'projectEnd']]){
      const bounds=ready?visualBounds62(c,edge,mode):null,available=!!bounds&&(mode==='ripple'||bounds.min<0||bounds.max>0);
      handle.disabled=!available;handle.setAttribute('aria-disabled',String(!available));
      if($('visualMode62')){handle.textContent=mode==='roll'?'Roll':mode==='slip'?'Slip':edge==='start'?'In':'Out';
        handle.setAttribute('aria-label',mode==='roll'?'Roll '+(edge==='start'?'incoming':'outgoing')+' cut':mode==='slip'?'Slip source range':'Trim '+edge);}

      if(segment)handle.style.setProperty('--handle-pos',visualPercent(segment[key],t.duration));
      if(available){
        const min=c[edge]+bounds.min*clipSpeed(c),max=c[edge]+bounds.max*clipSpeed(c);
        handle.setAttribute('aria-valuemin',String(min));handle.setAttribute('aria-valuemax',String(max));
        handle.setAttribute('aria-valuenow',String(c[edge]));handle.setAttribute('aria-valuetext',c[edge].toFixed(3)+' source seconds');
      }else{
        for(const attr of ['aria-valuemin','aria-valuemax','aria-valuenow','aria-valuetext'])handle.removeAttribute(attr);
      }
    }
  }
  // The pending scrub controls the visible cursor until change or cancellation.
  renderVisualPosition(ui,t,visualScrub?.time??time);
  if(visualScrub){
    const seek=$('projectSeek'),clock=$('projectTime');
    if(seek)seek.value=String(visualScrub.time);
    if(clock)clock.textContent=stamp(visualScrub.time)+' / '+stamp(t.duration);
  }
  const hint=batchMode||reorderMode?'Turn off Select clips and Reorder to drag trim handles. The clip inspector still edits the previewed clip.':ready?(mode==='roll'?'Drag a shared cut to roll both clips; total duration stays fixed.':mode==='slip'?'Drag either handle to slip the source window; timeline duration stays fixed.':visualHint):'Select a ready clip to trim. The inspector also supports precise source times.';
  if(!visualDrag&&ui.hint.textContent!==hint)ui.hint.textContent=hint;
  syncVisualBatch(ui,rebuilt||selectionChanged);syncWorkflow62(ui);
  syncVisualExtras(ui,t,visualScrub?.time??time,rebuilt);
  if(typeof syncAudioTimeline==='function')syncAudioTimeline();
}
function refreshVisualTimeline(){
  syncProjectTransport();
}
function drawVisualTrim(ui,d,x,bypass=false){
  if(!visualDragValid(d)||!Number.isFinite(x))return false;
  const width=ui.track.getBoundingClientRect().width;
  if(!Number.isFinite(width)||Math.abs(width-d.width)>1||Math.abs((ui.viewport?.scrollLeft??0)-d.scroll)>1)return false;
  const raw=(x-d.origin)/d.width*d.duration,{min,max}=d.bounds,clamp=v=>Math.max(min,Math.min(max,v));
  let delta=clamp(raw),snapped=false;
  try{
    if(d.mode!=='slip'&&!bypass&&Math.abs(x-d.origin)>=1&&visualSnapEnabled(ui)){
      const tolerance=Math.min(.5,d.duration/width*8),t=timeline(),time=d.boundary+raw;
      const target=editorCore.snapTimelineBoundary62?editorCore.snapTimelineBoundary62(t,time,tolerance,{exclude:d.boundary,min:Math.max(-Number.MAX_SAFE_INTEGER,d.boundary+min),max:Math.min(Number.MAX_SAFE_INTEGER,d.boundary+max)}):visualSnapTime(ui,t,time,width,d.boundary);
      if(target!==null&&target!==time&&target>=d.boundary+min&&target<=d.boundary+max){delta=target-d.boundary;snapped=true;}
    }
    const c=d.clip,speed=clipSpeed(c);
    const range=d.mode==='slip'?{start:c.start+delta*speed,end:c.end+delta*speed}:d.mode==='roll'?{start:d.edge==='start'?c.start+delta*speed:c.start,end:d.edge==='end'?c.end+delta*speed:c.end}:editorCore.trimRangeAtOffset(c,d.edge,delta);
    const edgeTime=d.mode==='slip'?d.boundary:d.boundary+(range[d.edge]-c[d.edge])/speed;
    if(snapped&&Math.abs(edgeTime-(d.boundary+delta))>1e-9)snapped=false;
    d.delta=delta;
    ui.ghost.style.setProperty('--ghost-pos',visualPercent(edgeTime,d.duration));
    if(snapped)ui.ghost.setAttribute('data-snapped','true');else ui.ghost.removeAttribute('data-snapped');
    ui.ghost.hidden=false;
    ui.hint.textContent=(d.mode==='roll'?'Roll · ':d.mode==='slip'?'Slip · ':'Ripple · ')+'Source '+range.start.toFixed(3)+'–'+range.end.toFixed(3)+' sec · '+(snapped?'Snapped to cut. ':'')+'Release to apply, Escape to cancel.';
    return true;
  }catch{return false;}
}
function applyVisualTrim(c,edge,delta,mode=visualMode62()){
  if(!visualTrimReady(c)||c!==current()||!visualBounds62(c,edge,mode))return;
  try{
    const p=project(),next=mode==='ripple'?editorCore.trimTimelineClip(p,c.id,edge,delta):editorCore.timelineHandleEdit62(p,c.id,edge,mode,delta);
    if(next!==p){previewStop();commit(next,c.id,true);}
    else refreshVisualTimeline();
  }catch(e){status(errorText(e));refreshVisualTimeline();}
}
// Commands are deliberately scoped to the focusable timeline viewport, not
// global shortcuts: inputs, inspector controls, native buttons and OS/browser
// shortcuts retain their normal behavior.
function syncWorkflow62(ui){
  const previous=$('cutPrevious66'),next=$('cutNext66');
  if(previous&&next){const t=timeline(),time=Number($('projectSeek')?.value),blocked=busy()||loading||document.hidden||visualDrag||visualReorderDrag||visualScrub||!t.segments.length||!Number.isFinite(time);
    previous.disabled=!!blocked||time<=1e-8;next.disabled=!!blocked||time>=t.duration-1e-8;
  }
  const mode=$('visualMode62'),before=$('rippleIn62'),after=$('rippleOut62');
  if(!mode||!before||!after)return;
  const supported=!!editorCore.timelineHandleEdit62&&!!editorCore.rippleToPlayhead62;
  mode.disabled=!supported||busy()||loading||document.hidden||batchMode||reorderMode||!current();
  const c=current(),t=timeline(),segment=t.byId.get(selected),time=Number($('projectSeek')?.value);
  const ready=supported&&visualTrimReady(c)&&!visualDrag&&!visualScrub&&!!segment&&Number.isFinite(time)&&time>=segment.projectStart&&time<=segment.projectEnd;
  before.disabled=!ready||time<=segment?.projectStart;after.disabled=!ready||time>=segment?.projectEnd;
}
function rippleAtPlayhead62(edge){
  const c=current(),ui=visualTimelineUI();if(!visualTrimReady(c)||!editorCore.rippleToPlayhead62||visualDrag||visualScrub)return;
  try{
    const p=project(),time=Number($('projectSeek').value),next=editorCore.rippleToPlayhead62(p,c.id,edge,time);
    if(next!==p){previewStop();commit(next,c.id,true);status(edge==='end'?'The left part is kept. Clips after it moved up; added music stays where it is.':'The right part is kept. Clips after it moved up; added music stays where it is.');}
  }catch(error){status(errorText(error));refreshVisualTimeline();}
}
function jumpTimelineCut62(direction){
  if(busy()||loading||document.hidden||visualDrag||visualReorderDrag||visualScrub)return;
  const t=timeline(),time=Number($('projectSeek')?.value);if(!t.segments.length||!Number.isFinite(time))return;
  const cuts=t.segments.map(s=>s.projectStart).concat(t.duration),target=direction==='first'?0:direction==='last'?t.duration:direction==='previous'?([...cuts].reverse().find(x=>x<time-1e-8)??0):(cuts.find(x=>x>time+1e-8)??t.duration);
  try{const at=locateTimelineTime(t,target);if(at){previewStop();void choose(at.segment.clipId,{time:at.sourceTime});}}catch(error){status(errorText(error));}
}
function workflowKey62(ui,e){
  if(e.target!==ui.viewport||e.defaultPrevented||e.isComposing||e.altKey)return;
  const key=e.key.toLowerCase(),command=e.ctrlKey||e.metaKey;
  const click=id=>{const el=$(id);if(el&&!el.disabled){el.click();return true;}return false;};
  if(key==='escape'&&!command){
    e.preventDefault();cancelVisualTrim(ui);cancelVisualReorder(ui);resetVisualScrub();batchMode=false;reorderMode=false;batchIds.clear();batchAnchor62=null;batchRevision++;refreshVisualTimeline();return;
  }
  if(busy()||loading||document.hidden||visualDrag||visualReorderDrag||visualScrub)return;
  if(command){
    if(!['a','d','z','y'].includes(key))return;
    if(key==='a'&&!e.shiftKey){if(!batchReady(ui))return;e.preventDefault();batchMode=true;batchIds.clear();for(const c of project().clips)batchIds.add(c.id);batchAnchor62=selected;batchRevision++;refreshVisualTimeline();}
    else if(key==='d'&&!e.shiftKey){const ids=batchMode?orderedBatchIds():[selected].filter(Boolean);if(ids.length&&batchReady(ui)){e.preventDefault();if(!e.repeat)applyVisualBatch(ui,'duplicate',ids);}}
    else if(key==='z'||key==='y'){e.preventDefault();if(!e.repeat)click(key==='y'||e.shiftKey?'redo':'undo');}
    return;
  }
  if(e.shiftKey)return;
  if(e.repeat&&!['arrowleft','arrowright'].includes(key))return;
  if(key===' '){e.preventDefault();click('play');}
  else if(key==='s'&&!batchMode&&!reorderMode){e.preventDefault();click('split');}
  else if((key==='q'||key==='w')&&!batchMode&&!reorderMode){e.preventDefault();rippleAtPlayhead62(key==='q'?'start':'end');}
  else if(key==='delete'){
    const ids=batchMode?orderedBatchIds():[selected].filter(Boolean);
    if(ids.length&&batchReady(ui)){e.preventDefault();applyVisualBatch(ui,'delete',ids);}
  }else if(['home','end','arrowleft','arrowright'].includes(key)){e.preventDefault();jumpTimelineCut62({home:'first',end:'last',arrowleft:'previous',arrowright:'next'}[key]);}
}
function initWorkflow62(ui){
  $('cutPrevious66')?.addEventListener('click',()=>jumpTimelineCut62('previous'));
  $('cutNext66')?.addEventListener('click',()=>jumpTimelineCut62('next'));
  const mode=$('visualMode62'),before=$('rippleIn62'),after=$('rippleOut62');
  if(!mode||!before||!after||!ui.viewport||!editorCore.timelineHandleEdit62||!editorCore.rippleToPlayhead62)return;
  mode.value='ripple';
  mode.addEventListener('change',()=>{cancelVisualTrim(ui);cancelVisualReorder(ui);resetVisualScrub();refreshVisualTimeline();});
  before.addEventListener('click',()=>rippleAtPlayhead62('start'));after.addEventListener('click',()=>rippleAtPlayhead62('end'));
  ui.viewport.addEventListener('keydown',e=>workflowKey62(ui,e));
}
function initVisualTimeline(){
  const ui=visualTimelineUI();if(!ui)return;
  initVisualBatch(ui);initWorkflow62(ui);
  if(ui.ruler&&typeof ResizeObserver==='function'){
    const observer=new ResizeObserver(()=>updateVisualRuler(ui,timeline()));observer.observe(ui.track);
  }else if(ui.ruler&&typeof window!=='undefined')window.addEventListener('resize',()=>updateVisualRuler(ui,timeline()));
  if(visualExtras(ui)){
    ui.zoom.value='1';ui.rail.style.width='100%';
    ui.zoom.addEventListener('change',()=>{
      const factor=Number(ui.zoom.value);
      if(![1,2,4,8].includes(factor)||busy()||loading||document.hidden){ui.zoom.value=String(visualZoomFactor);return;}
      cancelVisualTrim(ui);cancelVisualReorder(ui);resetVisualScrub();visualZoomFactor=factor;ui.rail.style.width=String(factor*100)+'%';
      if(factor===1)ui.viewport.scrollLeft=0;else centerVisualTime(ui,timeline(),Number(ui.seek.value));
      refreshVisualTimeline();updateVisualRuler(ui,timeline());queueVisualThumbnails(ui);
    });
    ui.snap.addEventListener('change',()=>{if(visualDrag){cancelVisualTrim(ui);refreshVisualTimeline();}});
    ui.viewport.addEventListener('scroll',()=>{
      if(visualDrag&&Math.abs(ui.viewport.scrollLeft-visualDrag.scroll)>1){cancelVisualTrim(ui);refreshVisualTimeline();}
      queueVisualThumbnails(ui);
    });
    // The timeline comes back after a tool: its pictures are made for its real size.
    if(typeof ResizeObserver==='function'){let had=true;new ResizeObserver(()=>{const has=ui.viewport.clientWidth>0;if(has&&!had)queueVisualThumbnails(ui);had=has;}).observe(ui.viewport);}
  }
  for(const [edge,handle,key] of [['start',ui.start,'projectStart'],['end',ui.end,'projectEnd']]){
    handle.addEventListener('pointerdown',e=>{
      const c=current();
      if(e.button!==0||e.isPrimary===false||visualDrag||visualReorderDrag||!visualTrimReady(c)||!Number.isFinite(e.clientX))return;
      const mode=visualMode62(),bounds=visualBounds62(c,edge,mode);if(!bounds||mode!=='ripple'&&bounds.min===0&&bounds.max===0)return;
      const t=timeline(),segment=t.byId.get(c.id),width=ui.track.getBoundingClientRect().width;
      if(!segment||!Number.isFinite(width)||width<=0||!t.duration)return;
      resetVisualScrub();previewStop();
      const d={owner:project(),clip:c,id:c.id,edge,mode,bounds,handle,pointerId:e.pointerId,origin:e.clientX,width,duration:t.duration,boundary:segment[key],scroll:ui.viewport?.scrollLeft??0,delta:0};
      try{handle.setPointerCapture(e.pointerId);}catch{return;}
      visualDrag=d;if(visualExtras(ui)){thumbBlocked=true;stopVisualThumbnails();}handle.focus({preventScroll:true});e.preventDefault();drawVisualTrim(ui,d,e.clientX,e.altKey);
    });
    handle.addEventListener('pointermove',e=>{
      const d=visualDrag;if(d?.handle!==handle||d.pointerId!==e.pointerId)return;
      if(!drawVisualTrim(ui,d,e.clientX,e.altKey)){cancelVisualTrim(ui);refreshVisualTimeline();}
    });
    handle.addEventListener('pointerup',e=>{
      const d=visualDrag;if(d?.handle!==handle||d.pointerId!==e.pointerId)return;
      const valid=drawVisualTrim(ui,d,e.clientX,e.altKey);
      cancelVisualTrim(ui);
      if(valid)applyVisualTrim(d.clip,d.edge,d.delta,d.mode);else refreshVisualTimeline();
    });
    for(const event of ['pointercancel','lostpointercapture'])handle.addEventListener(event,e=>{
      if(visualDrag?.handle===handle&&visualDrag.pointerId===e.pointerId){cancelVisualTrim(ui);refreshVisualTimeline();}
    });
    handle.addEventListener('keydown',e=>{
      if(e.key==='Escape'&&visualDrag){e.preventDefault();cancelVisualTrim(ui);refreshVisualTimeline();return;}
      if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(e.key)||visualDrag||!visualTrimReady(current())||handle.disabled)return;
      e.preventDefault();resetVisualScrub();
      const delta=e.key==='Home'?-Number.MAX_SAFE_INTEGER:e.key==='End'?Number.MAX_SAFE_INTEGER:
        (e.key==='ArrowLeft'||e.key==='ArrowDown'?-1:1)*(e.shiftKey?1:.1);
      applyVisualTrim(current(),edge,delta);
    });
  }
  let scrubAlt62=false;
  ui.seek.addEventListener('pointerdown',e=>{visualSeekPointer=true;scrubAlt62=!!e?.altKey;});
  ui.seek.addEventListener('pointermove',e=>{scrubAlt62=!!e?.altKey;});
  ui.seek.addEventListener('pointerup',()=>{visualSeekPointer=false;});
  const scrubInput=()=>{
    if(busy()||loading||document.hidden||ui.seek.disabled)return;
    const t=timeline();let value=Number(ui.seek.value);
    if(!Number.isFinite(value)||value<0||value>t.duration||!t.segments.length)return;
    if(visualSeekPointer&&!scrubAlt62)value=visualSnapTime(ui,t,value,ui.seek.getBoundingClientRect().width);
    cancelVisualTrim(ui);cancelVisualReorder(ui);
    visualScrub={owner:project(),id:selected,time:value};
    if(visualExtras(ui)){thumbBlocked=true;stopVisualThumbnails();}
    if(sequenceRun||!player.paused||sequenceCompleted)previewStop();
    renderVisualPosition(ui,t,value);centerVisualTime(ui,t,value,true);
    const seek=$('projectSeek');if(seek)seek.value=String(value);
    const clock=$('projectTime');if(clock)clock.textContent=stamp(value)+' / '+stamp(t.duration);
  };
  const scrubCommit=()=>{
    const pending=visualScrub;resetVisualScrub();
    if(!pending||pending.owner!==project()||pending.id!==selected||busy()||loading||document.hidden){refreshVisualTimeline();return;}
    try{const position=locateTimelineTime(timeline(),pending.time);if(position)void choose(position.segment.clipId,{time:position.sourceTime});}
    catch(e){status(errorText(e));refreshVisualTimeline();}
  };
  ui.seek.addEventListener('input',scrubInput);ui.seek.addEventListener('change',scrubCommit);
  for(const event of ['pointercancel','blur'])ui.seek.addEventListener(event,()=>{visualSeekPointer=false;scrubAlt62=false;if(visualScrub){resetVisualScrub();refreshVisualTimeline();}});
  ui.seek.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&visualScrub){resetVisualScrub();refreshVisualTimeline();return;}
    // Some native range implementations do not commit Home/End with step=any.
    // Use the same validated scrub path, including both cursors and exact end.
    if(!['Home','End'].includes(e.key)||busy()||loading||document.hidden||ui.seek.disabled)return;
    e.preventDefault();visualSeekPointer=false;scrubAlt62=false;
    ui.seek.value=String(e.key==='Home'?0:timeline().duration);scrubInput();scrubCommit();
  });
}
// Audio nodes and waveform pixels never enter
// persistent storage, and an old project/decoder cannot resume after teardown.
let audioSelected=null,audioOwner=null,audioTarget=null,waveJob=null,waveEpoch=0,audioMixer=null;
// While a voice is recorded, the video is silent unless it was asked for.
let voiceQuiet118=false,voice118=null;
const independentNodes=new Map();
const audioWaveCache=new Map();
// decodeAudioData and File.arrayBuffer cannot be interrupted on all engines.
// Release the UI promptly, but keep exactly one native decode/render job in
// flight until it actually settles (including after cancellation/timeout).
let localAudioPending=null;
function localAudioWork(operation,signal,timeout=30000){
  signalCheck(signal);
  if(localAudioPending)throw new Error('A previous local audio decode is still finishing. Try again shortly.');
  const controller=new AbortController(),job={waiters:new Set()};
  localAudioPending=job;
  const work=Promise.resolve().then(()=>{signalCheck(controller.signal);return operation(controller.signal);});
  const release=()=>{
    if(localAudioPending===job)localAudioPending=null;
    for(const ready of job.waiters)ready();job.waiters.clear();
  };
  work.then(release,release);
  return new Promise((resolve,reject)=>{
    let done=false,timer;
    const finish=(error,value)=>{
      if(done)return;done=true;clearTimeout(timer);signal?.removeEventListener('abort',cancel);
      if(error){controller.abort();reject(error);}else resolve(value);
    };
    const cancel=()=>finish(aborted());
    signal?.addEventListener('abort',cancel,{once:true});
    if(signal?.aborted)cancel();
    else timer=setTimeout(()=>finish(new Error('Local audio decoding timed out. No file was saved.')),timeout);
    work.then(value=>finish(null,value),error=>finish(error));
  });
}

// A cancelled export may have already released its UI while the native
// decode is still settling. A new export waits for that exact job, says
// so, and can be cancelled meanwhile. One decode may itself take 60 seconds. It waits
// without starting a second decoder or reusing old audio samples.
// Other local audio operations retain their existing fail-closed behavior.
async function localExportAudioWork(operation,signal,drainTimeout=60000){
  signalCheck(signal);
  const pending=localAudioPending;
  if(pending){
    if(typeof status==='function')status('Finishing the sound work you stopped. The export starts right after it…');
    await new Promise((resolve,reject)=>{
      let done=false,timer;
      const finish=error=>{
        if(done)return;done=true;clearTimeout(timer);signal?.removeEventListener('abort',cancel);pending.waiters.delete(ready);
        error?reject(error):resolve();
      };
      const ready=()=>finish(),cancel=()=>finish(aborted());
      signal?.addEventListener('abort',cancel,{once:true});
      if(signal?.aborted){cancel();return;}
      timer=setTimeout(()=>finish(new Error('Previous local audio decoding did not finish. No file was saved. Reload the page and try again.')),drainTimeout);
      pending.waiters.add(ready);
    });
    signalCheck(signal);
  }
  return localAudioWork(operation,signal,60000);
}

// Same ordered processing graph in live clip, independent track and both
// export routes. Keep legacy neutral audio directly connected.
function trackProcessingNodes(context,audio){
  const settings=editorCore.audioProcessing(audio),nodes=[];
  try{
    if(settings.normalization!==1){
      const node=context.createGain();node.gain.value=settings.normalization;nodes.push(node);
    }
    const filter=(type,frequency,gain=0)=>{
      if(typeof context.createBiquadFilter!=='function')throw new Error('Audio EQ is unavailable in this browser.');
      const node=context.createBiquadFilter();nodes.push(node);node.type=type;node.frequency.value=Math.min(frequency,(context.sampleRate||44100)*.4);node.Q.value=.707;node.gain.value=gain;
    };
    if(settings.eq==='low-cut'||settings.eq==='voice')filter('highpass',90);
    if(settings.eq==='voice'){filter('peaking',2500,3);filter('lowpass',10000);}
    if(settings.eq==='warm')filter('highshelf',3500,-4);
    if(settings.eq==='dialogue59'){filter('highpass',100);filter('peaking',2500,3);filter('lowpass',8000);}
    if(settings.eq==='dehum50'||settings.eq==='dehum60'){
      const hz=settings.eq==='dehum60'?60:50;
      for(let harmonic=1;harmonic<=3;harmonic++){filter('notch',hz*harmonic);nodes.at(-1).Q.value=18;}
    }
    if(settings.compress){
      if(typeof context.createDynamicsCompressor!=='function')throw new Error('Audio compression is unavailable in this browser.');
      const node=context.createDynamicsCompressor();nodes.push(node);
      node.threshold.value=-12;node.knee.value=6;node.ratio.value=8;node.attack.value=.005;node.release.value=.15;
    }
    for(let i=1;i<nodes.length;i++)nodes[i-1].connect(nodes[i]);
    return nodes;
  }catch(e){disconnectProcessing(nodes);throw e;}
}
function disconnectProcessing(nodes){for(const node of nodes??[])try{node.disconnect();}catch{}}
function connectProcessed(context,input,output,audio){
  const nodes=trackProcessingNodes(context,audio);
  try{if(nodes.length){nodes.at(-1).connect(output);input.connect(nodes[0]);}else input.connect(output);return nodes;}
  catch(e){disconnectProcessing(nodes);throw e;}
}
function needsPeakControl(entries){return entries.some(t=>t.volume>0&&!t.audio?.muted&&(t.audio?.normalization||t.audio?.eq||t.audio?.compress));}
// A high-ratio compressor on the final mix reduces overs after EQ/boost.
// This is sample-domain peak protection, not a certified true-peak limiter.
function peakControlNode(context){
  if(typeof context.createDynamicsCompressor!=='function')throw new Error('Audio peak protection is unavailable in this browser.');
  const n=context.createDynamicsCompressor();n.threshold.value=-2;n.knee.value=0;n.ratio.value=20;n.attack.value=.003;n.release.value=.1;return n;
}
function previewPeakControl(p,t){
  const m=audioMixer,enabled=needsPeakControl([...p.clips,...(p.audioTracks??[]).filter(a=>a.offset<t.duration)]);
  if(enabled===!!m.peakControl)return;
  const limiter=enabled?peakControlNode(m.context):null;
  m.master.disconnect();m.peakControl?.disconnect();m.peakControl=limiter;
  if(limiter)m.master.connect(limiter);
  const tail=limiter??m.master;tail.connect(m.context.destination);if(m.mixMeter)tail.connect(m.mixMeter);
}
function clipProcessing(c){
  const m=audioMixer,a=c.volume===0||c.audio?.muted?{}:(c.audio??{}),signature=JSON.stringify([a.normalization??1,a.eq??'flat',a.compress??false]);
  if(m.processingSignature===signature)return;
  m.processingSignature=signature;m.processingError=null;
  // Initial neutral path was established during mixer creation.
  if(!m.processing&&signature==='[1,"flat",false]'){m.processing=[];return;}
  try{
    m.node.disconnect();disconnectProcessing(m.processing);m.processing=[];
    m.processing=connectProcessed(m.context,m.node,m.clipGain,a);
  }catch(e){m.processingError=e; m.clipGain.gain.value=0;}
}

let audioStripState=null,audioStripDrag=null,audioWaveRevision=0;
function drawAudioStrip(canvas,track,visibleEnd=track.end){
  const src=sources.get(track.source.id),cached=audioWaveCache.get(src);
  // No native PCM decode is triggered by timeline rendering. Unanalysed
  // tracks keep a 1px backing store until their waveform is requested.
  if(!cached){if(canvas.width!==1||canvas.height!==1){canvas.width=1;canvas.height=1;}return;}
  if(canvas.width!==192||canvas.height!==32){canvas.width=192;canvas.height=32;}
  const ctx=canvas.getContext('2d');if(!ctx)return;
  const w=canvas.width,h=canvas.height,peaks=editorCore.waveformSlicePeaks(cached,track.start,visibleEnd,w);
  ctx.clearRect(0,0,w,h);ctx.fillStyle='#80efd0';
  for(let i=0;i<w;i++){
    const peak=peaks[i]??0;
    const height=Math.max(1,peak*(h-2));ctx.fillRect(i,(h-height)/2,1,height);
  }
  if(track.audio?.keyframes?.length&&visibleEnd>track.start&&ctx.beginPath){
    ctx.strokeStyle='#ffe09a';ctx.lineWidth=1.5;ctx.beginPath();
    for(let i=0;i<w;i++){const y=(1-editorCore.keyframeGainAt(track.audio.keyframes,track.start+(visibleEnd-track.start)*i/(w-1)))*(h-4)+2;if(i===0)ctx.moveTo(i,y);else ctx.lineTo(i,y);}ctx.stroke();
  }
}
function syncAudioTimeline(){
  const root=$('visualAudioTracks');if(!root||!audioAvailable()||typeof editorCore.waveformSlicePeaks!=='function')return;
  const p=project(),t=timeline(),blocked=busy()||loading||document.hidden||!t.duration;
  if(audioStripState?.p===p&&audioStripState.blocked===blocked&&audioStripState.selected===audioSelected&&audioStripState.wave===audioWaveRevision)return;
  const tracks=p.audioTracks??[],clipWaves=p.clips.filter(c=>audioWaveCache.has(sources.get(c.source.id)));
  root.hidden=(!tracks.length&&!clipWaves.length)||!t.duration;
  audioStripDrag=null;audioStripState={p,blocked,selected:audioSelected,wave:audioWaveRevision};
  const clipLane=clipWaves.length?document.createElement('div'):null;
  if(clipLane){
    clipLane.className='visual-audio-lane visual-clip-audio-lane';clipLane.setAttribute('aria-label','Original clip audio waveforms');
    for(const clip of clipWaves){
      const segment=t.byId.get(clip.id),strip=document.createElement('div'),wave=document.createElement('canvas');
      strip.className='visual-audio-strip';strip.style.left=visualPercent(segment.projectStart,t.duration);strip.style.width=visualPercent(segment.projectEnd-segment.projectStart,t.duration);
      wave.width=192;wave.height=32;drawAudioStrip(wave,clip);strip.title=clip.source.name+' original waveform';strip.append(wave);clipLane.append(strip);
    }
  }
  root.replaceChildren(...(clipLane?[clipLane]:[]),...tracks.map(track=>{
    const lane=document.createElement('div'),button=document.createElement('button'),label=document.createElement('span'),wave=document.createElement('canvas');
    lane.className='visual-audio-lane';button.className='visual-audio-strip';button.type='button';button.disabled=blocked;
    button.setAttribute('aria-pressed',String(track.id===audioSelected));
    button.setAttribute('aria-label',track.source.name+' at '+track.offset.toFixed(2)+' seconds. Move with arrow keys.');
    button.title=button.getAttribute('aria-label');label.textContent=track.source.name+(track.audio.muted?' · Muted':'');
    wave.width=1;wave.height=1;wave.setAttribute('aria-hidden','true');
    button.append(wave,label);lane.append(button);
    const handles=[];
    const render=(offset,patch={})=>{
      const editing={...track,...patch,offset},span=Math.max(0,Math.min(editorCore.audioTrackDuration(editing),t.duration-offset));
      button.style.left=visualPercent(offset,t.duration);button.style.width=visualPercent(span,t.duration);
      drawAudioStrip(wave,editing,Math.min(editing.end,editing.start+span*clipSpeed(editing)));
      for(const [edge,handle] of handles){
        const time=edge==='start'?offset:offset+editorCore.audioTrackDuration(editing);
        handle.hidden=time>t.duration||offset>=t.duration;
        handle.style.left='clamp(22px,'+visualPercent(time,t.duration)+',calc(100% - 22px))';
      }
    };
    render(track.offset);
    if(track.offset>=t.duration){button.style.left='calc(100% - 3px)';button.style.width='3px';}
    const valid=()=>project()===p&&!busy()&&!loading&&!document.hidden;
    const place=(raw,tolerance)=>{
      if(!valid())return;try{
        const offset=editorCore.audioDragOffset(t,track,raw,tolerance);
        previewStop();audioSelected=track.id;const next=editorCore.editIndependentAudio(p,track.id,{offset});
        if(next!==p)commit(next);else syncAudioUI();
      }catch(e){status(errorText(e));syncAudioUI();}
    };
    const snap=width=>$('visualSnap')?.checked?Math.min(.5,8*t.duration/Math.max(1,width)):0;
    button.addEventListener('pointerdown',e=>{
      if(!valid()||e.button!==0||e.isPrimary===false||audioStripDrag||!Number.isFinite(e.clientX))return;
      const width=lane.getBoundingClientRect().width;if(!Number.isFinite(width)||width<=0)return;
      try{button.setPointerCapture(e.pointerId);}catch{return;}
      audioStripDrag={button,id:e.pointerId,x:e.clientX,width,scroll:$('visualViewport')?.scrollLeft??0,offset:track.offset,moved:false};
    });
    button.addEventListener('pointermove',e=>{
      const d=audioStripDrag;if(!d||d.button!==button||d.id!==e.pointerId)return;if(!valid()||!Number.isFinite(e.clientX)){cancel();return;}
      if(Math.abs(lane.getBoundingClientRect().width-d.width)>1||Math.abs(($('visualViewport')?.scrollLeft??0)-d.scroll)>1){cancel();return;}
      if(Math.abs(e.clientX-d.x)<4&&!d.moved)return;
      d.moved=true;d.offset=editorCore.audioDragOffset(t,track,track.offset+(e.clientX-d.x)/d.width*t.duration,(e.altKey?0:snap(d.width)));
      button.setAttribute('data-dragging','');render(d.offset);
    });
    const cancel=e=>{const d=audioStripDrag;if(d?.button===button&&(!e||d.id===e.pointerId)){audioStripDrag=null;try{if(button.hasPointerCapture?.(d.id))button.releasePointerCapture(d.id);}catch{}button.removeAttribute('data-dragging');render(track.offset);}};
    button.addEventListener('pointercancel',cancel);button.addEventListener('lostpointercapture',cancel);
    button.addEventListener('pointerup',e=>{
      const d=audioStripDrag;if(!d||d.button!==button||d.id!==e.pointerId)return;
      audioStripDrag=null;button.removeAttribute('data-dragging');if(!valid()||!Number.isFinite(e.clientX)){render(track.offset);return;}
      if(Math.abs(lane.getBoundingClientRect().width-d.width)>1||Math.abs(($('visualViewport')?.scrollLeft??0)-d.scroll)>1){render(track.offset);return;}
      if(d.moved||Number.isFinite(e.clientX)&&Math.abs(e.clientX-d.x)>=4){const raw=Number.isFinite(e.clientX)?track.offset+(e.clientX-d.x)/d.width*t.duration:d.offset;place(raw,e.altKey?0:snap(d.width));}else{audioSelected=track.id;syncAudioUI();}
    });
    button.addEventListener('keydown',e=>{
      if(e.key==='Escape'){cancel();return;}
      if(!['ArrowLeft','ArrowRight'].includes(e.key)||!valid())return;e.preventDefault();
      place(track.offset+(e.key==='ArrowLeft'?-1:1)*(e.shiftKey?1:.1),0);
    });
    button.onclick=()=>{if(valid()){audioSelected=track.id;syncAudioUI();}};
    if(track.id===audioSelected&&typeof editorCore.audioTrimPatch==='function'){
      lane.setAttribute('data-trimming','true');
      for(const edge of ['start','end']){
        const handle=document.createElement('button');handle.type='button';handle.className='audio-trim-handle audio-trim-'+edge;handle.textContent=edge==='start'?'In':'Out';
        handle.disabled=blocked;handle.setAttribute('aria-label','Trim audio '+edge+' of '+track.source.name);handle.title='Drag or use arrows to trim';
        handles.push([edge,handle]);lane.append(handle);
        const trim=(delta,tolerance)=>editorCore.audioTrimPatch(t,track,edge,delta,tolerance);
        const apply=patch=>{if(!valid())return;try{const next=editorCore.editIndependentAudio(p,track.id,patch);if(next!==p){previewStop();commit(next);}else render(track.offset);}catch(e){status(errorText(e));render(track.offset);}};
        const cancelTrim=e=>{const d=audioStripDrag;if(d?.button===handle&&(!e||d.id===e.pointerId)){audioStripDrag=null;try{if(handle.hasPointerCapture?.(d.id))handle.releasePointerCapture(d.id);}catch{}render(track.offset);}};
        handle.addEventListener('pointerdown',e=>{
          if(!valid()||e.button!==0||e.isPrimary===false||audioStripDrag||!Number.isFinite(e.clientX))return;
          const width=lane.getBoundingClientRect().width;if(!Number.isFinite(width)||width<=0)return;e.preventDefault();
          try{handle.setPointerCapture(e.pointerId);}catch{return;}
          audioStripDrag={button:handle,id:e.pointerId,x:e.clientX,width,scroll:$('visualViewport')?.scrollLeft??0,patch:null};
        });
        handle.addEventListener('pointermove',e=>{
          const d=audioStripDrag;if(!d||d.button!==handle||d.id!==e.pointerId)return;if(!valid()||!Number.isFinite(e.clientX)){cancelTrim();return;}
          if(Math.abs(lane.getBoundingClientRect().width-d.width)>1||Math.abs(($('visualViewport')?.scrollLeft??0)-d.scroll)>1){cancelTrim();return;}
          if(!d.patch&&Math.abs(e.clientX-d.x)<3)return;
          try{d.patch=trim((e.clientX-d.x)/d.width*t.duration,e.altKey?0:snap(d.width));render(d.patch.offset??track.offset,d.patch);}catch{cancelTrim();}
        });
        handle.addEventListener('pointerup',e=>{
          const d=audioStripDrag;if(!d||d.button!==handle||d.id!==e.pointerId)return;
          audioStripDrag=null;if(Number.isFinite(e.clientX)&&(d.patch||Math.abs(e.clientX-d.x)>=3)&&valid()&&Math.abs(lane.getBoundingClientRect().width-d.width)<=1&&Math.abs(($('visualViewport')?.scrollLeft??0)-d.scroll)<=1){try{apply(Number.isFinite(e.clientX)?trim((e.clientX-d.x)/d.width*t.duration,e.altKey?0:snap(d.width)):d.patch);}catch(error){status(errorText(error));render(track.offset);}}else render(track.offset);
        });
        handle.addEventListener('lostpointercapture',cancelTrim);handle.addEventListener('pointercancel',cancelTrim);
        handle.addEventListener('keydown',e=>{
          if(e.key==='Escape'){cancelTrim();return;}
          if(!valid()||!['ArrowLeft','ArrowRight'].includes(e.key))return;e.preventDefault();
          try{apply(trim((e.key==='ArrowLeft'?-1:1)*(e.shiftKey?1:.1),0));}catch(error){status(errorText(error));}
        });
      }
      render(track.offset);
    }
    return lane;
  }));
}
function updateAudioMeters(active){
  for(const [id,analyser] of [['audioClipMeter',audioMixer?.clipMeter],['audioMixMeter',audioMixer?.mixMeter]]){
    const el=$(id);if(!el)continue;
    if(!active||!analyser){el.value=0;continue;}
    try{const data=new Uint8Array(analyser.fftSize);analyser.getByteTimeDomainData(data);
      let peak=0;for(const value of data)peak=Math.max(peak,Math.abs(value-128)/128);el.value=peak;}catch{el.value=0;}
  }
}
const audioAvailable=()=>['clipAudioState','editClipAudio','addImportedAudio','detachClipAudio','editIndependentAudio','removeIndependentAudio','audioTracksAtTime','clipAudioGain','waveformPeaks','audioFileType','validateAudioSource','audioTrackDuration','hasAudioEdits'].every(k=>typeof editorCore[k]==='function');
function audioUI(){
  const u={panel:$('audioPanel'),files:$('audioFiles'),tracks:$('audioTracks'),clipWave:$('audioClipWave'),editor:$('audioTrackEditor'),
    offset:$('audioOffset'),start:$('audioStart'),end:$('audioEnd'),volume:$('audioVolume'),fadeIn:$('audioTrackFadeIn'),fadeOut:$('audioTrackFadeOut'),
    mute:$('audioTrackMute'),apply:$('audioApplyTrack'),remove:$('audioRemoveTrack'),show:$('audioShowWave'),wave:$('audioWave'),waveStatus:$('audioWaveStatus'),
    clipPanel:$('clipAudioControls'),clipMute:$('clipMute'),clipIn:$('clipFadeIn'),clipOut:$('clipFadeOut'),clipApply:$('clipApplyAudio'),detach:$('clipDetachAudio')};
  return Object.values(u).every(Boolean)?u:null;
}
function selectedTrack(){return (project().audioTracks??[]).find(t=>t.id===audioSelected);}
function waveformTarget(){return selectedTrack()||current();}
function resetWaveform(u,message='Select audio and show its waveform.'){
  waveEpoch++;
  if(waveJob){waveJob.controller?.abort();waveJob=null;}
  if(u){u.wave.hidden=true;u.waveStatus.textContent=message;try{u.wave.getContext('2d')?.clearRect(0,0,u.wave.width,u.wave.height);}catch{}}
}
function syncAudioUI(){
  const u=audioUI();if(!u)return;
  u.panel.hidden=u.clipPanel.hidden=!audioAvailable();if(!audioAvailable())return;
  const p=project(),c=current(),blocked=busy()||loading||document.hidden;
  if(audioOwner!==p){audioOwner=p;if(waveJob&&waveJob.owner!==p)resetWaveform(u);if(!selectedTrack())audioSelected=null;}
  const track=selectedTrack(),target=waveformTarget();
  const duplicate=$('audioDuplicateTrack');if(duplicate){duplicate.hidden=typeof editorCore.duplicateIndependentAudio!=='function';duplicate.disabled=blocked||!track; }
  if(target!==audioTarget||document.hidden){audioTarget=target;resetWaveform(u);}
  const ready=!!c&&!blocked&&previewReady;
  u.files.disabled=blocked||!p.clips.length;
  u.clipWave.disabled=blocked||!c;u.editor.disabled=blocked||!track;
  u.clipApply.disabled=!ready;u.detach.disabled=!ready||(p.audioTracks??[]).some(t=>t.kind==='detached'&&t.originClipId===c?.id);
  if(c){
    const a=editorCore.clipAudioState(c);u.clipMute.checked=a.muted;u.clipIn.value=String(a.fadeIn);u.clipOut.value=String(a.fadeOut);
  }
  if(track){
    u.offset.value=String(track.offset);u.start.value=String(track.start);u.end.value=String(track.end);u.start.max=u.end.max=String(track.source.duration);
    u.volume.value=String(track.volume*100);u.fadeIn.value=String(track.audio.fadeIn);u.fadeOut.value=String(track.audio.fadeOut);u.mute.checked=track.audio.muted;
  }
  const duration=timeline().duration;
  u.tracks.replaceChildren(...(p.audioTracks??[]).map(t=>{
    const li=document.createElement('li'),b=document.createElement('button'),name=document.createElement('span'),meta=document.createElement('span'),rail=document.createElement('span'),span=document.createElement('span');
    b.type='button';b.className='audio-track-button';b.disabled=blocked;b.setAttribute('aria-pressed',String(t.id===audioSelected));
    name.className='audio-track-name';name.textContent=(t.kind==='detached'?'Detached · ':'')+t.source.name;
    const end=t.offset+editorCore.audioTrackDuration(t);
    meta.className='audio-track-meta';meta.textContent=t.offset.toFixed(2)+'–'+end.toFixed(2)+'s'+(t.audio.muted?' · Muted':'')+(t.offset>=duration?' · Outside video':'');
    rail.className='audio-track-rail';span.className='audio-track-span';span.style.left=visualPercent(t.offset,duration);
    span.style.width=visualPercent(Math.max(0,Math.min(end,duration)-Math.min(t.offset,duration)),duration);
    rail.append(span);b.append(name,meta,rail);b.onclick=()=>{if(!busy()&&!loading&&!document.hidden&&project()===p){audioSelected=t.id;syncAudioUI();}};
    li.append(b);return li;
  }));
  u.show.disabled=blocked||!target||!sources.has(target.source.id)||!!waveJob||!player.paused;
  syncAudioTimeline();syncAudioAutomation(blocked);
}
function audioAutomationUI(){
  const u={panel:$('audioAutomation'),target:$('audioAutomationTarget'),time:$('audioKeyTime'),gain:$('audioKeyGain'),set:$('audioKeySet'),list:$('audioKeyList'),cross:$('audioCrossfade'),incoming:$('audioCrossfadeTarget'),seconds:$('audioCrossfadeSeconds'),apply:$('audioCrossfadeApply')};
  return Object.values(u).every(Boolean)&&typeof editorCore.keyframeGainAt==='function'&&typeof editorCore.crossfadeAudioTracks==='function'?u:null;
}
// Graph coordinates are source-time and bounded to the visible trim. All
// pointer changes stay transient until release (one Undo).
let keyGraphDrag=null,mixControlTarget=null;
function drawKeyGraph(target,keys=target?.audio?.keyframes??[]){
  const graph=$('audioKeyGraph');if(!graph)return;
  const ctx=graph.getContext?.('2d');if(!ctx)return;
  const w=graph.width,h=graph.height,pad=12,span=target?target.end-target.start:0;
  ctx.clearRect(0,0,w,h);ctx.fillStyle='#18232c';ctx.fillRect(0,0,w,h);
  if(!target||span<=0)return;
  ctx.strokeStyle='#40515e';ctx.lineWidth=1;
  for(const fraction of [0,.25,.5,.75,1]){
    const x=pad+(w-2*pad)*fraction,y=pad+(h-2*pad)*fraction;
    ctx.beginPath();ctx.moveTo(x,pad);ctx.lineTo(x,h-pad);ctx.stroke();
    ctx.beginPath();ctx.moveTo(pad,y);ctx.lineTo(w-pad,y);ctx.stroke();
  }
  const x=time=>pad+(time-target.start)/span*(w-2*pad),y=gain=>pad+(1-gain)*(h-2*pad);
  const visible=keys.filter(k=>k.time>=target.start&&k.time<=target.end);
  const points=[{time:target.start,gain:editorCore.keyframeGainAt(keys,target.start)},...visible,{time:target.end,gain:editorCore.keyframeGainAt(keys,target.end)}];
  ctx.strokeStyle='#ffe09a';ctx.lineWidth=2;ctx.beginPath();points.forEach((point,i)=>i?ctx.lineTo(x(point.time),y(point.gain)):ctx.moveTo(x(point.time),y(point.gain)));ctx.stroke();
  ctx.fillStyle='#ffe09a';for(const point of visible){ctx.beginPath();ctx.arc(x(point.time),y(point.gain),5,0,Math.PI*2);ctx.fill();}
}
function syncAudioMixControls(target,blocked){
  const box=$('audioMixControls'),pan=$('audioPan'),value=$('audioPanValue'),fadeIn=$('audioFadeInCurve'),fadeOut=$('audioFadeOutCurve'),apply=$('audioApplyMix');
  if(!box||!pan||!value||!fadeIn||!fadeOut||!apply)return;
  box.hidden=typeof editorCore.audioPan!=='function';
  if(box.hidden)return;
  for(const button of [pan,fadeIn,fadeOut,apply])button.disabled=blocked||!target;
  // Do not overwrite unfinished controls because of unrelated UI syncs.
  if(mixControlTarget!==target){mixControlTarget=target;pan.value=String((target?.audio?.pan??0)*100);fadeIn.value=target?.audio?.fadeInCurve??'linear';fadeOut.value=target?.audio?.fadeOutCurve??'linear';}
  value.textContent=Number(pan.value)===0?'Center':Math.abs(Number(pan.value))+'% '+(Number(pan.value)<0?'Left':'Right');
}
function applyAudioPatch(target,patch){
  if(!target||target!==waveformTarget()||busy()||loading||document.hidden)return false;
  try{
    const p=project(),track=selectedTrack();
    const next=track?editorCore.editIndependentAudio(p,track.id,{audio:patch}):editorCore.editClipAudio(p,target.id,patch);
    if(next!==p){previewStop();commit(next);}return true;
  }catch(e){status(errorText(e));return false;}
}
function initKeyGraph(){
  const graph=$('audioKeyGraph'),hint=$('audioKeyGraphHint');
  if(!graph||typeof editorCore.moveAudioKeyframe!=='function'){if(graph)graph.hidden=true;if(hint)hint.hidden=true;return;}
  const valid=d=>!busy()&&!loading&&!document.hidden&&project()===d.owner&&waveformTarget()===d.target;
  const coordinate=(target,e)=>{
    const r=graph.getBoundingClientRect(),padX=12/graph.width*r.width,padY=12/graph.height*r.height;
    if(r.width<=2*padX||r.height<=2*padY)return null;
    const unit=v=>Math.max(0,Math.min(1,v));
    const time=target.start+unit((e.clientX-r.left-padX)/(r.width-2*padX))*(target.end-target.start);
    return {time:Math.max(target.start,Math.min(target.end,Math.round(time*1000)/1000)),gain:Math.round(unit(1-(e.clientY-r.top-padY)/(r.height-2*padY))*100)/100,r,padX,padY};
  };
  const update=(d,e)=>{
    const c=coordinate(d.target,e);if(!c)return;
    try{d.keys=editorCore.moveAudioKeyframe(d.target,d.oldTime,c.time,c.gain);drawKeyGraph(d.target,d.keys);if(hint)hint.textContent=c.time.toFixed(3)+'s · '+Math.round(c.gain*100)+'%';}
    catch(error){d.keys=null;if(hint)hint.textContent=errorText(error);}
  };
  const cancel=()=>{if(!keyGraphDrag)return;keyGraphDrag=null;drawKeyGraph(waveformTarget());if(hint)hint.textContent='Tap to add a point; drag a point to change time and gain.';};
  graph.addEventListener('pointerdown',e=>{
    const target=waveformTarget(),owner=project();if(!target||keyGraphDrag||e.button!==0||e.isPrimary===false||!valid({target,owner}))return;
    const c=coordinate(target,e);if(!c)return;
    let oldTime=null,dist=18;
    for(const point of target.audio?.keyframes??[]){
      if(point.time<target.start||point.time>target.end)continue;
      const px=c.r.left+c.padX+(point.time-target.start)/(target.end-target.start)*(c.r.width-2*c.padX),py=c.r.top+c.padY+(1-point.gain)*(c.r.height-2*c.padY);
      const d=Math.hypot(px-e.clientX,py-e.clientY);if(d<dist){dist=d;oldTime=point.time;}
    }
    const drag={owner,target,oldTime,id:e.pointerId,keys:null,x:e.clientX,y:e.clientY,width:c.r.width,height:c.r.height,moved:false};keyGraphDrag=drag;
    e.preventDefault();try{graph.setPointerCapture(e.pointerId);}catch{keyGraphDrag=null;return;}if(oldTime===null)update(drag,e);
  });
  graph.addEventListener('pointermove',e=>{
    const d=keyGraphDrag;if(d?.id!==e.pointerId)return;const r=graph.getBoundingClientRect();
    if(!valid(d)||Math.abs(r.width-d.width)>1||Math.abs(r.height-d.height)>1){cancel();return;}
    if(d.oldTime!==null&&!d.moved&&Math.hypot(e.clientX-d.x,e.clientY-d.y)<3)return;
    d.moved=true;update(d,e);
  });
  graph.addEventListener('pointerup',e=>{
    const d=keyGraphDrag;if(d?.id!==e.pointerId)return;keyGraphDrag=null;
    const r=graph.getBoundingClientRect(),sameSize=Math.abs(r.width-d.width)<=1&&Math.abs(r.height-d.height)<=1;
    if(valid(d)&&sameSize&&d.keys)applyAudioPatch(d.target,{keyframes:d.keys});
    else if(valid(d)&&sameSize&&d.oldTime!==null&&!d.moved){
      const point=d.target.audio?.keyframes?.find(k=>k.time===d.oldTime),u=audioAutomationUI();
      if(point&&u){u.time.value=String(point.time);u.gain.value=String(point.gain*100);}
    }
    drawKeyGraph(waveformTarget());
    if(hint)hint.textContent='Tap to add a point; drag a point to change time and gain.';
  });
  // Only a touch on a point drags it; elsewhere the finger may scroll the page.
  graph.addEventListener('touchstart',e=>{if(keyGraphDrag&&keyGraphDrag.oldTime!==null)e.preventDefault();},{passive:false});
  graph.addEventListener('pointercancel',cancel);graph.addEventListener('lostpointercapture',cancel);
}
function syncAudioAutomation(blocked){
  const u=audioAutomationUI();if(!u)return;
  const p=project(),track=selectedTrack(),target=waveformTarget(),others=(p.audioTracks??[]).filter(t=>t.id!==track?.id);
  u.panel.hidden=false;u.panel.disabled=blocked||!target;u.cross.hidden=!track||!others.length;u.cross.disabled=blocked;
  const previous=u.incoming.value;
  u.incoming.replaceChildren(...others.map(t=>{const o=document.createElement('option');o.value=t.id;o.textContent=t.source.name+' · '+t.offset.toFixed(2)+'s';return o;}));
  if(others.some(t=>t.id===previous))u.incoming.value=previous;
  u.target.textContent=target?(track?'Track: ':'Clip: ')+target.source.name:'Select a clip or audio track.';
  u.time.max=String(target?.source.duration??0);
  const keys=target?.audio?.keyframes??[];
  if(keyGraphDrag&&(keyGraphDrag.owner!==p||keyGraphDrag.target!==target||blocked))keyGraphDrag=null;
  drawKeyGraph(target,keyGraphDrag?.keys??keys);syncAudioMixControls(target,blocked);syncProcessingControls(target,blocked);
  u.list.replaceChildren(...keys.map(point=>{
    const li=document.createElement('li'),label=document.createElement('button'),remove=document.createElement('button');
    label.type=remove.type='button';label.disabled=remove.disabled=blocked;label.textContent=point.time.toFixed(3)+'s · '+(point.gain*100).toFixed(1)+'%';
    label.onclick=()=>{u.time.value=String(point.time);u.gain.value=String(point.gain*100);};
    remove.textContent='Remove';remove.setAttribute('aria-label','Remove keyframe at '+point.time+' seconds');
    remove.onclick=()=>{if(!busy()&&!loading&&project()===p&&waveformTarget()===target)applyAudioKeys(target,keys.filter(k=>k!==point));};
    li.append(label,remove);return li;
  }));
}
function applyAudioKeys(target,keys){applyAudioPatch(target,{keyframes:keys});}
let processingTarget=null;
function syncProcessingControls(target,blocked){
  const panel=$('audioProcessing'),eq=$('audioEQ'),compress=$('audioCompress'),normalize=$('audioNormalize'),reset=$('audioNormalizeReset'),apply=$('audioProcessApply'),value=$('audioNormalizationValue');
  if(!panel||!eq||!compress||!normalize||!reset||!apply||!value)return;
  panel.hidden=typeof editorCore.audioProcessing!=='function';if(panel.hidden)return;
  const settings=editorCore.audioProcessing(target?.audio);
  if(processingTarget!==target){processingTarget=target;eq.value=settings.eq;compress.checked=settings.compress;}
  if($('audio59Panel')&&eq.options)for(const option of eq.options)option.disabled=!editorCore.AUDIO_EQ_PROFILES?.includes(option.value);
  for(const el of [eq,compress,apply,reset,normalize])el.disabled=blocked||!target||!!waveJob;
  reset.disabled=reset.disabled||settings.normalization===1;
  normalize.disabled=normalize.disabled||!player.paused||!sources.has(target?.source.id);
  value.textContent=settings.normalization===1?'Off':(20*Math.log10(settings.normalization)).toFixed(1)+' dB';
  if($('audio59Review'))syncAudioReview59(target,blocked);
}
// Sound over 12 MB or 60 seconds. A video's sound is read in blocks at any file
// size; an added file is decoded once and only its envelope is kept.
const longSound114=(target,file)=>{const l=editorCore.AUDIO_WAVEFORM_LIMITS;return file.size>l.bytes||target.source.duration>l.seconds;};
function soundLimit114(target,file){
  const l=editorCore.SONG114_LIMITS,song=target.kind==='audio';
  if(!longSound114(target,file))return '';
  return target.source.duration>l.sourceSeconds||song&&file.size>l.sourceBytes?'This works for sound of up to 7 minutes'+(song?' and 50 MB.':'.'):'';
}
async function longEnvelope114(target,file,signal,Offline){
  const rate=48000,seconds=target.source.duration,envelope=editorCore.soundEnvelope114(seconds);
  if(target.kind==='audio'){
    const bytes=await file.arrayBuffer();signalCheck(signal);
    const buffer=await new Offline(2,1,rate).decodeAudioData(bytes);signalCheck(signal);
    if(buffer.duration>editorCore.SONG114_LIMITS.sourceSeconds+1||buffer.numberOfChannels>2)throw new Error('Unsupported audio analysis range.');
    envelope.add(0,Array.from({length:buffer.numberOfChannels},(_,c)=>buffer.getChannelData(c)));
  }else{
    const {longAudio86}=await import('./video-offline-export.mjs'),clip={source:target.source,start:0,end:seconds,volume:1};
    const pcm=await longAudio86({duration:seconds,fps:rate,segments:[{clip,speed:1,projectStart:0,projectEnd:seconds}]},()=>file,{signal});
    for(let at=0;at<pcm.length;at+=rate){envelope.add(at,await pcm.read(at,Math.min(rate,pcm.length-at)));signalCheck(signal);}
  }
  return envelope.buffer;
}
async function normalizeSelectedAudio(){
  const target=waveformTarget(),p=project(),src=target&&sources.get(target.source.id),u=audioUI();
  const Offline=window.OfflineAudioContext||window.webkitOfflineAudioContext,limits=editorCore.AUDIO_WAVEFORM_LIMITS;
  if(!target||!src||!u||busy()||loading||document.hidden||!player.paused||waveJob)return;
  if(!Offline||!limits||typeof editorCore.peakNormalization!=='function'){status('Local audio analysis is unavailable.');return;}
  const tooLong=soundLimit114(target,src.file),long=longSound114(target,src.file);if(tooLong){status(tooLong);return;}
  const job={owner:p,target,src,epoch:waveEpoch,controller:new AbortController()};waveJob=job;syncAudioUI();
  const live=()=>waveJob===job&&waveEpoch===job.epoch&&project()===p&&waveformTarget()===target&&sources.get(target.source.id)===src&&!document.hidden&&player.paused&&!busy()&&!loading;
  status('Analyzing source audio locally…');
  try{
    const result=await localAudioWork(async signal=>{
      if(long)return editorCore.peakNormalization(await longEnvelope114(target,src.file,signal,Offline));
      const bytes=await src.file.arrayBuffer();signalCheck(signal);
      const decoder=new Offline(2,1,44100),buffer=await decoder.decodeAudioData(bytes);signalCheck(signal);
      return editorCore.peakNormalization(buffer);
    },job.controller.signal,long?60000:30000);
    if(!live())return;waveJob=null;
    if(applyAudioPatch(target,{normalization:result.gain}))status('Peak normalization applied: '+(20*Math.log10(result.gain)).toFixed(1)+' dB (whole source).');
  }catch(e){if(live())status(errorText(e));}
  finally{if(waveJob===job)waveJob=null;syncAudioUI();}
}
// W59 review results are transient and tied to the exact immutable edit
// snapshot and original File objects. Applying a reviewed gain is one Undo.
let audioReview59=null;
function validAudioReview59(r){
  return !!r&&pReview59(r)&&waveformTarget()===r.target&&sources.get(r.source.source.id)?.file===r.file&&sources.get(r.target.source.id)?.file===r.targetFile;
}
function pReview59(r){return project()===r.owner&&current()===r.clip&&!document.hidden;}
function syncAudioReview59(target,blocked){
  const u=$('audio59Review');if(!u)return;
  const available=typeof editorCore.loudnessReview59==='function',track=selectedTrack(),c=current(),ready=available&&!blocked&&!waveJob&&player.paused&&!!target;
  $('audio59Panel').hidden=!available;if(!available)return;
  if(!validAudioReview59(audioReview59)){audioReview59=null;$('audio59Info').textContent='Analyze a trim or review soundtrack ducking before applying.';}
  u.disabled=!ready;$('audio59Duck').disabled=!ready||track?.kind!=='audio'||!c||!!track.audio.keyframes?.length||!!c.audio?.muted||!c.volume||!track.volume||track.audio.muted;
  $('audio59Apply').disabled=!ready||!audioReview59||audioReview59.mode==='loudness'&&audioReview59.value.gain===null;
  $('audio59Discard').disabled=!audioReview59;
}
async function analyzeAudio59(mode){
  const target=waveformTarget(),clip=current(),p=project(),source=mode==='duck'?clip:target;
  const file=source&&sources.get(source.source.id)?.file,targetFile=target&&sources.get(target.source.id)?.file,Offline=window.OfflineAudioContext||window.webkitOfflineAudioContext;
  if(!source||!target||busy()||loading||document.hidden||!player.paused||waveJob)return;
  if(!file||!targetFile||!Offline){status('Local audio decoding or a required source is unavailable.');return;}
  if(file.size>editorCore.AUDIO_WAVEFORM_LIMITS.bytes||source.source.duration>editorCore.AUDIO_WAVEFORM_LIMITS.seconds){status('Audio review requires a source up to 12 MiB and 60 seconds.');return;}
  if(mode==='duck'&&selectedTrack()!==target)return;
  const options={threshold:Number($('audio59Threshold').value),level:Number($('audio59Level').value)/100};
  audioReview59=null;const job={owner:p,target,src:sources.get(target.source.id),epoch:waveEpoch,controller:new AbortController()},r={owner:p,target,clip,source,file,targetFile,mode};
  waveJob=job;syncAudioUI();$('audio59Info').textContent='Analyzing local audio…';
  const live=()=>waveJob===job&&waveEpoch===job.epoch&&validAudioReview59(r)&&player.paused&&!busy()&&!loading;
  try{
    const value=await localAudioWork(async signal=>{
      const bytes=await file.arrayBuffer();signalCheck(signal);
      const decoder=new Offline(2,1,44100),buffer=await decoder.decodeAudioData(bytes);signalCheck(signal);
      if(mode==='loudness')return editorCore.loudnessReview59(buffer,target.start,target.end);
      if(buffer.numberOfChannels<1||buffer.numberOfChannels>2||buffer.duration<clip.end-.001||buffer.duration>60.01)throw new Error('Unsupported dialogue source.');
      const channels=Array.from({length:buffer.numberOfChannels},(_,i)=>buffer.getChannelData(i));
      return editorCore.duckingDraft59(p,clip.id,target.id,editorCore.audioActivityProfile(channels,buffer.sampleRate,clip.start,Math.min(clip.end,buffer.duration)),options);
    },job.controller.signal);
    if(!live())return;
    audioReview59={...r,value};
    const db=x=>x===null?'silent':x.toFixed(1)+' dBFS';
    $('audio59Info').textContent=mode==='loudness'?'Raw trim: RMS '+db(value.rmsDb)+' · peak '+db(value.peakDb)+' · near-clipped '+(value.clippedFraction*100).toFixed(2)+'% · '+(value.gain===null?'no safe gain within the supported range':(20*Math.log10(value.gain)).toFixed(1)+' dB suggested gain')+'.':value.intervals.length+' activity interval(s), '+value.keys.length+' volume keys. First project interval '+value.intervals[0].start.toFixed(2)+'–'+value.intervals[0].end.toFixed(2)+' s. Review after applying; Undo restores the track.';
  }catch(e){if(live())status(errorText(e));}
  finally{if(waveJob===job){waveJob=null;syncAudioUI();}}
}
function initAudioReview59(){
  if(!$('audio59Review')||typeof editorCore.loudnessReview59!=='function')return;
  $('audio59Review').onclick=()=>analyzeAudio59('loudness');$('audio59Duck').onclick=()=>analyzeAudio59('duck');
  const discard=()=>{audioReview59=null;syncAudioUI();};
  $('audio59Discard').onclick=discard;
  for(const id of ['audio59Threshold','audio59Level'])$(id).onchange=()=>{if(waveJob)resetWaveform(audioUI());discard();};
  $('audio59Apply').onclick=()=>{
    const r=audioReview59;if(!validAudioReview59(r)||busy()||loading||waveJob||!player.paused)return;
    if(r.mode==='loudness'&&r.value.gain===null)return;
    const patch=r.mode==='duck'?{keyframes:r.value.keys}:{normalization:r.value.gain};audioReview59=null;
    if(applyAudioPatch(r.target,patch))status(r.mode==='duck'?'Soundtrack ducking applied. Edit the generated volume keys or Undo.':'Trim-based normalization applied. Review the processed mix.');
    syncAudioUI();
  };
}
function initAudioAutomation(){
  const u=audioAutomationUI();if(!u)return;
  initKeyGraph();
  if($('audio59Review'))initAudioReview59();
  $('audioNormalize')?.addEventListener('click',normalizeSelectedAudio);
  $('audioNormalizeReset')?.addEventListener('click',()=>applyAudioPatch(waveformTarget(),{normalization:1}));
  $('audioProcessApply')?.addEventListener('click',()=>applyAudioPatch(waveformTarget(),{eq:$('audioEQ').value,compress:$('audioCompress').checked}));
  const pan=$('audioPan'),value=$('audioPanValue'),fadeIn=$('audioFadeInCurve'),fadeOut=$('audioFadeOutCurve'),apply=$('audioApplyMix');
  if(pan&&value&&fadeIn&&fadeOut&&apply&&typeof editorCore.audioPan==='function'){
    pan.addEventListener('input',()=>{value.textContent=Number(pan.value)===0?'Center':Math.abs(Number(pan.value))+'% '+(Number(pan.value)<0?'Left':'Right');});
    apply.addEventListener('click',()=>{
      const target=waveformTarget();if(!target)return;
      try{applyAudioPatch(target,{pan:audioNumber(pan,'pan')/100,fadeInCurve:fadeIn.value,fadeOutCurve:fadeOut.value});}
      catch(e){status(errorText(e));}
    });
  }
  u.set.addEventListener('click',()=>{
    const target=waveformTarget();if(!target||busy()||loading||document.hidden)return;
    try{
      const time=audioNumber(u.time,'source time'),gain=audioNumber(u.gain,'gain')/100;
      const keys=(target.audio?.keyframes??[]).filter(k=>k.time!==time).concat({time,gain}).sort((a,b)=>a.time-b.time);
      applyAudioKeys(target,keys);
    }catch(e){status(errorText(e));}
  });
  u.apply.addEventListener('click',()=>{
    const t=selectedTrack();if(!t||busy()||loading||document.hidden)return;
    try{const next=editorCore.crossfadeAudioTracks(project(),t.id,u.incoming.value,audioNumber(u.seconds,'overlap'),$('audioCrossfadeCurve')?.value||'linear');previewStop();commit(next);}
    catch(e){status(errorText(e));}
  });
}
function audioNumber(input,label){
  if(!input.value.trim())throw new Error('Enter '+label+'.');
  const n=Number(input.value);if(!Number.isFinite(n))throw new Error('Invalid '+label+'.');return n;
}
async function loadAudioMedia(media,url,signal){
  signalCheck(signal);const ready=waitFor(media,'loadedmetadata',signal,10000);media.src=url;media.load();await ready;signalCheck(signal);
  if(!Number.isFinite(media.duration)||media.duration<LIMITS.minClip)throw new Error('This browser could not read the audio track.');
}
async function seekAudioMedia(media,time,signal){
  signalCheck(signal);
  if(Math.abs(media.currentTime-time)>.005||media.seeking){const ready=waitFor(media,'seeked',signal,10000);media.currentTime=time;await ready;}
  signalCheck(signal);
}
async function importIndependentAudio(file,offset=null){
  const u=audioUI();if(!u||!audioAvailable()||!file||busy()||loading||document.hidden||!project().clips.length)return;
  previewStop();const p=project(),token=generation,controller=new AbortController();importAbort=controller;
  let media=null,url=null,sourceId=null,success=false;
  try{
    if($('importProgress')){$('importProgress').max=1;$('importProgress').value=0;}
    if($('cancelImport'))$('cancelImport').disabled=false;
    sync();status('Opening local audio…');
    const type=editorCore.audioFileType(file);editorCore.validateFileSize(file.size);
    if(!type)throw new Error('Choose an MP3, M4A, WAV, AAC, Ogg or other supported local audio file.');
    sourceId=uuid();const id=uuid();if(sources.has(sourceId))throw new Error('Source ID collision.');
    media=document.createElement('audio');media.preload='metadata';url=URL.createObjectURL(file);
    await loadAudioMedia(media,url,controller.signal);
    const meta=editorCore.validateAudioSource({id:sourceId,name:file.name,type,size:file.size,duration:media.duration});
    if(token!==generation||importAbort!==controller||project()!==p||document.hidden)throw aborted();
    const t=timeline(),seg=t.byId.get(selected),position=seg?timelineTimeForClip(t,selected,player.currentTime):0;
    const next=editorCore.addImportedAudio(p,meta,id,offset??(position<t.duration?position:0));
    sources.set(sourceId,{file,url});url=null;importAbort=null;audioSelected=id;success=true;
    if($('importProgress'))$('importProgress').value=1;
    commit(next,selected,true);
  }catch(e){if(token===generation&&importAbort===controller)status(controller.signal.aborted?'Audio import cancelled.':errorText(e));}
  finally{
    if(media)unload(media);if(url)URL.revokeObjectURL(url);
    if(token===generation&&importAbort===controller){importAbort=null;sync();}
    if(success&&token===generation)syncAudioUI();
  }
  return success;
}
// W118: the preview plays from the playhead while the microphone is recorded.
function syncVoice118(){
  const b=$('voiceRecord118');if(!b)return;const on=!!voice118;
  setButtonText88(b,!on?'Record from here':voice118.recording?'Stop':'Cancel');b.classList.toggle('danger',on);
  b.disabled=!on&&(busy()||loading||!previewReady||!project().clips.length);$('voiceHear118').disabled=on||busy();$('voiceNow118').hidden=!on;
}
async function recordVoice118(){
  if(voice118){if(voice118.recording)previewStop();else voice118.controller.abort();return;}
  if(busy()||loading||!previewReady||document.hidden||!current()||!audioAvailable())return;
  const controller=new AbortController(),signal=controller.signal,token=generation,p=project(),t=timeline(),job={controller,recording:false};
  const now=()=>timelineTimeForClip(t,selected,player.currentTime),say=x=>{$('voiceTime118').textContent=x;};
  previewStop();const from=sequenceCompleted?t.duration:now(),segment=t.segments.find(x=>from<x.projectEnd-.02),at=segment?.clipId===selected?player.currentTime:segment?.sourceStart,left=t.duration-from;
  if(!segment||left<1){status('Move the playhead back first. The voice is recorded from there to the end of the video.');return;}
  let m=null,mic=null,take=null,to=from,why='';
  // Too many sounds at once would only show after the take was spoken.
  try{editorCore.buildTimeline(editorCore.addImportedAudio(p,{id:'voice118-test',name:'v',type:'audio/wav',size:1000,duration:left},'voice118-track',from));}catch(e){status(errorText(e));return;}
  voice118=job;$('voiceLevel118').value=0;say('Opening the microphone…');syncVoice118();
  const primed=primeAudioPreview();
  try{
    m=await import('./video-voice.mjs');if(!m.voiceHere118())throw new Error('This browser cannot record a voice here. Try a current Safari, Chrome or Edge.');
    const hear=$('voiceHear118').checked;mic=await m.openVoice118({hear,signal,onEnded:()=>{why='The microphone was switched off.';previewStop();}});signalCheck(signal);
    for(let n=3;n>0;n--){say('Starts in '+n+'…');await new Promise(r=>setTimeout(r,700));signalCheck(signal);if(token!==generation||p!==project()||document.hidden||busy())throw aborted();}
    for(let n=0;n<40&&!mic.running;n++)await new Promise(r=>setTimeout(r,50));if(!mic.running)throw new Error('The microphone gives no sound.');
    voiceQuiet118=!hear;const run={project:p,transitioning:true,audioReady:primed??undefined};sequenceRun=run;job.recording=true;syncProjectTransport();syncVoice118();
    void playSequencePart(run,{...segment,sourceStart:at});
    await new Promise(done=>{
      const look=()=>{
        if(sequenceRun!==run||token!==generation||p!==project()){if(sequenceCompleted&&token===generation)to=t.duration;done();return;}
        if(!run.transitioning&&!player.paused&&!player.seeking&&!loading&&player.readyState>2){to=Math.max(to,now());mic.mark(now());}
        $('voiceLevel118').value=mic.level;say('Recording '+stamp(to-from));
        if(to-from>=m.VOICE118.seconds){why='A take can be 7 minutes long.';previewStop();}
        setTimeout(look,30);
      };look();
    });
    take=await mic.stop();
  }catch(e){if(token===generation)status(signal.aborted||e?.name==='AbortError'?'Recording cancelled.':(m?.voiceProblem118(e)??errorText(e)));}
  finally{
    try{mic?.close();}catch{}voiceQuiet118=false;if(sequenceRun)previewStop();voice118=null;
    if(audioMixer)audioMixer.master.gain.value=1/(audioMixer.headroom||1);if(current())applyClipAudioOutput(current());syncVoice118();
  }
  if(!take||token!==generation)return;
  if(to-from<m.VOICE118.shortest){status('That was too short to keep. Nothing was changed.');return;}
  try{
    const placed=m.placeVoice118(take,from,to),n=(project().audioTracks??[]).filter(x=>/^Voice \d+\.wav$/.test(x.source.name)).length+1;
    if(!placed.pcm.some(v=>Math.abs(v)>60)){status('The microphone recorded only silence. Nothing was added.');return;}
    const file=new File([m.wav118(placed.pcm,take.rate)],'Voice '+n+'.wav',{type:'audio/wav'});
    // The take is not lost when the page was left or a job is still ending.
    const wait=new AbortController();for(;;){await pageVisible92(wait.signal);if(token!==generation)return;if(!busy()&&!loading&&!document.hidden)break;await new Promise(r=>setTimeout(r,100));}
    if(await importIndependentAudio(file,from))status((why?why+' ':'')+'Your voice was added: '+stamp(to-from)+'. Undo takes it back.');
  }catch(e){status(errorText(e));}
}
$('voiceRecord118')?.addEventListener('click',()=>void recordVoice118());
// W136: sounds and music calculated here. The list is a file of its own: without it the editor still works.
let sounds136=null,heard136=null;
function hush136(){const h=heard136;heard136=null;if(!h)return;h.media.pause();h.media.removeAttribute('src');h.media.load();URL.revokeObjectURL(h.url);h.button.textContent='Listen';h.button.setAttribute('aria-pressed','false');}
function syncSounds136(){const off=busy()||loading||!project().clips.length||!audioAvailable();for(const b of $('soundList136')?.querySelectorAll('[data-add]')??[])b.disabled=off;if(off&&importAbort)hush136();}
async function addSound136(id){
  if(busy()||loading||!project().clips.length||!audioAvailable())return;hush136();
  try{
    const s=sounds136.sound136(id),t=timeline(),seg=t.byId.get(selected),at=seg?timelineTimeForClip(t,selected,player.currentTime):0,from=at<t.duration-.05?at:0,p=project();
    const {wav118}=await import('./video-voice.mjs');if(project()!==p||busy())return;
    const file=sounds136.soundFile136(id,t.duration-from,wav118);
    // The same sound again needs no second file.
    const known=s.music?null:(p.audioTracks??[]).find(x=>x.kind==='audio'&&x.source.name===file.name&&x.source.size===file.size&&sources.has(x.source.id))?.source;
    if(known){previewStop();const track=uuid();audioSelected=track;commit(editorCore.addImportedAudio(p,known,track,from),selected,true);syncAudioUI();}
    else if(!await importIndependentAudio(file,from))return;
    status(s.name+(s.music?' was added, to the end of the video.':' was added at the playhead.'));
  }catch(e){status(errorText(e));}
}
async function listen136(id,button){
  const same=heard136?.button===button;hush136();if(same)return;
  try{
    previewStop();const {wav118}=await import('./video-voice.mjs'),url=URL.createObjectURL(sounds136.soundFile136(id,12,wav118)),media=new Audio(url);heard136={media,url,button};button.textContent='Stop';button.setAttribute('aria-pressed','true');
    media.onended=()=>{if(heard136?.media===media)hush136();};await media.play();
  }catch(e){if(heard136?.button===button){hush136();status('This sound could not be played here. It can still be added.');}}
}
async function openSounds136(){
  const list=$('soundList136'),find=$('soundFind136');if(!list||sounds136)return;
  try{sounds136=await import('./video-sounds.mjs');}catch{sounds136=null;$('soundNone136').hidden=false;$('soundNone136').textContent='The sounds could not be loaded. Check your connection and open the editor again.';return;}
  const paint=()=>{hush136();const shown=find.value.trim()?sounds136.find136(find.value):[...sounds136.MUSIC136,...sounds136.SOUNDS136];$('soundNone136').hidden=!!shown.length;
    list.replaceChildren(...shown.map(s=>{const li=document.createElement('li'),name=document.createElement('span'),kind=document.createElement('small'),hear=document.createElement('button'),add=document.createElement('button');name.textContent=s.name;kind.textContent=s.music?'Music':'Sound · '+s.seconds+' s';name.append(kind);
      hear.type=add.type='button';hear.textContent='Listen';hear.setAttribute('aria-pressed','false');hear.setAttribute('aria-label','Listen to '+s.name);add.textContent='Add';add.setAttribute('aria-label','Add '+s.name);add.dataset.add=s.id;hear.dataset.hear=s.id;
      hear.addEventListener('click',()=>void listen136(s.id,hear));add.addEventListener('click',()=>void addSound136(s.id));li.append(name,hear,add);return li;}));syncSounds136();};
  find.addEventListener('input',paint);find.addEventListener('keydown',e=>{if(e.key==='Enter')e.preventDefault();});paint();
}
if($('soundList136')){void openSounds136();document.addEventListener('click',e=>{if(heard136&&!$('soundPanel136').contains(e.target))hush136();},true);document.addEventListener('visibilitychange',()=>{if(document.hidden)hush136();});}
async function showAudioWaveform(){
  const u=audioUI(),target=waveformTarget(),p=project(),src=target&&sources.get(target.source.id);
  if(!u||!audioAvailable()||!target||!src||waveJob||busy()||loading||document.hidden||!player.paused)return;
  const limits=editorCore.AUDIO_WAVEFORM_LIMITS,Offline=window.OfflineAudioContext||window.webkitOfflineAudioContext;
  resetWaveform(u);
  if(!Offline||!limits||typeof editorCore.waveformSlicePeaks!=='function'){u.waveStatus.textContent='Waveform decoding is unavailable in this browser or cached editor. Refresh if possible.';return;}
  const tooLong=soundLimit114(target,src.file),long=longSound114(target,src.file);if(tooLong){u.waveStatus.textContent=tooLong+' Audio editing is still available.';return;}
  const job={epoch:waveEpoch,owner:p,target,src,controller:new AbortController()};waveJob=job;u.show.disabled=true;u.waveStatus.textContent='Decoding audio locally…';
  const live=()=>waveJob===job&&waveEpoch===job.epoch&&project()===p&&waveformTarget()===target&&sources.get(target.source.id)===src&&!document.hidden;
  try{
    let cached=audioWaveCache.get(src),reused=!!cached;
    if(!cached){
      cached=await localAudioWork(async signal=>{
        // Enough steps for a short part of a long song to show its shape.
        if(long){const envelope=await longEnvelope114(target,src.file,signal,Offline);return {duration:envelope.duration,peaks:editorCore.waveformPeaks(envelope,0,envelope.duration,Math.min(8192,Math.max(1024,Math.ceil(envelope.duration*16))))};}
        const bytes=await src.file.arrayBuffer();signalCheck(signal);
        const offline=new Offline(1,1,limits.sampleRate),buffer=await offline.decodeAudioData(bytes);signalCheck(signal);
        const length=buffer.length/buffer.sampleRate;
        return {duration:length,peaks:editorCore.waveformPeaks(buffer,0,length,1024)};
      },job.controller.signal,long?60000:30000);
      if(!live())return;
      audioWaveRevision++;
    }
    const start=Math.min(target.start,cached.duration),end=Math.min(target.end,cached.duration);
    if(end<=start)throw new Error('No decoded audio in the selected source range.');
    const peaks=editorCore.waveformSlicePeaks(cached,start,end,limits.bins);
    audioWaveCache.delete(src);audioWaveCache.set(src,cached);
    while(audioWaveCache.size>24){audioWaveCache.delete(audioWaveCache.keys().next().value);audioWaveRevision++;}
    const ctx=u.wave.getContext('2d'),w=u.wave.width,h=u.wave.height;
    if(!ctx)throw new Error('Waveform canvas is unavailable.');
    ctx.clearRect(0,0,w,h);ctx.fillStyle='#80efd0';
    for(let i=0;i<peaks.length;i++){const height=Math.max(1,peaks[i]*(h-4));ctx.fillRect(i*w/peaks.length,(h-height)/2,Math.max(1,w/peaks.length-1),height);}
    u.wave.hidden=false;u.waveStatus.textContent='Original audio amplitude · '+target.source.name+(reused?' · Cached':'');
  }catch(e){if(live())u.waveStatus.textContent=errorText(e)+' Waveform unavailable.';}
  finally{if(waveJob===job){waveJob=null;syncAudioUI();}}
}
function initAudioUI(){
  const u=audioUI();if(!u||!audioAvailable())return;
  initAudioAutomation();
  u.files.addEventListener('change',()=>{const file=u.files.files?.[0];u.files.value='';if(file)void importIndependentAudio(file);});
  u.clipWave.addEventListener('click',()=>{if(!busy()&&!loading){audioSelected=null;syncAudioUI();}});
  u.show.addEventListener('click',()=>void showAudioWaveform());
  u.clipApply.addEventListener('click',()=>{const c=current();if(!c||busy()||loading||!previewReady||document.hidden)return;
    try{const next=editorCore.editClipAudio(project(),c.id,{muted:u.clipMute.checked,fadeIn:audioNumber(u.clipIn,'fade in'),fadeOut:audioNumber(u.clipOut,'fade out')});
      if(next!==project()){previewStop();commit(next);}}catch(e){status(errorText(e));syncAudioUI();}});
  u.detach.addEventListener('click',()=>{const c=current();if(!c||busy()||loading||!previewReady||document.hidden)return;
    try{const id=uuid(),next=editorCore.detachClipAudio(project(),c.id,id);previewStop();audioSelected=id;commit(next);}catch(e){status(errorText(e));syncAudioUI();}});
  u.apply.addEventListener('click',()=>{const t=selectedTrack();if(!t||busy()||loading||document.hidden)return;
    try{const next=editorCore.editIndependentAudio(project(),t.id,{offset:audioNumber(u.offset,'offset'),start:audioNumber(u.start,'source start'),end:audioNumber(u.end,'source end'),
      volume:audioNumber(u.volume,'volume')/100,audio:{muted:u.mute.checked,fadeIn:audioNumber(u.fadeIn,'fade in'),fadeOut:audioNumber(u.fadeOut,'fade out')}});
      if(next!==project()){previewStop();commit(next);}}catch(e){status(errorText(e));syncAudioUI();}});
  $('audioDuplicateTrack')?.addEventListener('click',()=>{
    const t=selectedTrack();if(!t||busy()||loading||document.hidden||typeof editorCore.duplicateIndependentAudio!=='function')return;
    try{const id=uuid(),next=editorCore.duplicateIndependentAudio(project(),t.id,id);previewStop();audioSelected=id;commit(next);}catch(e){status(errorText(e));}
  });
  u.remove.addEventListener('click',()=>{const t=selectedTrack();if(!t||busy()||loading||document.hidden)return;
    try{const next=editorCore.removeIndependentAudio(project(),t.id);previewStop();audioSelected=null;commit(next);}catch(e){status(errorText(e));syncAudioUI();}});
}
function applyClipAudioOutput(c){
  if(!c)return;
  if(voiceQuiet118){player.muted=true;if(audioMixer)audioMixer.master.gain.value=0;return;}
  if(audioMixer){
    player.muted=false;try{player.volume=1;}catch{}
    if(typeof editorCore.audioProcessing==='function'){clipProcessing(c);if(audioMixer.processingError){audioMixer.clipGain.gain.value=0;return;}}
    if(audioMixer.clipPan){
      const value=c.audio?.pan??0,enabled=value!==0,m=audioMixer;
      if(enabled!==!!m.clipPanConnected){
        // Neutral clips preserve the original direct route (especially mono).
        try{m.clipGain.disconnect(m.clipPanConnected?m.clipPan:m.master);m.clipGain.connect(enabled?m.clipPan:m.master);m.clipPanConnected=enabled;}
        catch{try{m.clipGain.disconnect();m.clipGain.connect(m.master);if(m.clipMeter)m.clipGain.connect(m.clipMeter);}catch{}m.clipPan=null;m.clipPanConnected=false;}
      }
      if(m.clipPan)m.clipPan.pan.value=value;
    }
    audioMixer.clipGain.gain.value=editorCore.clipAudioGain(c,Math.max(c.start,Math.min(c.end-.000001,player.currentTime)));
  }else{
    player.volume=c.volume;player.muted=c.volume===0||(audioAvailable()&&editorCore.clipAudioState(c).muted);
  }
}
function primeAudioPreview(){
  if(!audioMixer&&(!audioAvailable()||!editorCore.hasAudioEdits(project())))return null;
  try{
    if(!audioMixer){
      const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)return Promise.resolve(false);
      const context=new Audio(),master=context.createGain(),clipGain=context.createGain();master.connect(context.destination);
      let clipPan=null;
      if(typeof context.createStereoPanner==='function')try{clipPan=context.createStereoPanner();clipPan.connect(master);}catch{try{clipPan?.disconnect();}catch{}clipPan=null;}
      clipGain.connect(master);
      const node=context.createMediaElementSource(player);
      try{node.connect(clipGain);}catch(e){try{node.connect(context.destination);}catch{}throw e;}
      audioMixer={context,master,clipGain,node,clipPan};clipGain.gain.value=0;
      if(typeof context.createAnalyser==='function')try{
        const clipMeter=context.createAnalyser(),mixMeter=context.createAnalyser();clipMeter.fftSize=mixMeter.fftSize=256;
        // Keep the mix analyser in the live output graph (not a dangling
        // parallel branch). Some engines only pull connected audio nodes.
        mixMeter.connect(context.destination);
        try{master.connect(mixMeter);master.disconnect(context.destination);}
        catch(e){try{master.disconnect(mixMeter);}catch{}try{mixMeter.disconnect();}catch{}throw e;}
        audioMixer.mixMeter=mixMeter;
        clipGain.connect(clipMeter);audioMixer.clipMeter=clipMeter;
      }catch{}
    }
    const context=audioMixer.context;
    if(context.state==='running')return Promise.resolve(true);
    return new Promise(resolve=>{
      let done=false;const finish=value=>{if(done)return;done=true;clearTimeout(timer);resolve(value);};
      const timer=setTimeout(()=>finish(false),5000);
      Promise.resolve(context.resume()).then(()=>finish(context.state==='running'),()=>finish(false));
    });
  }catch{return Promise.resolve(false);}
}
// Only small, uncompressed mono/stereo WAVs enter the memory-backed preview
// path. Validate actual container bounds before invoking the native decoder.
function boundedPreviewWav(bytes){
  const v=new DataView(bytes),tag=(i)=>v.getUint32(i,false);
  if(v.byteLength<44||tag(0)!==0x52494646||tag(8)!==0x57415645||v.getUint32(4,true)+8!==v.byteLength)return false;
  let format=null,data=0;
  for(let i=12;i+8<=v.byteLength;){
    const n=v.getUint32(i+4,true),end=i+8+n;if(end>v.byteLength)return false;
    if(tag(i)===0x666d7420){
      if(format||n<16)return false;
      const kind=v.getUint16(i+8,true),channels=v.getUint16(i+10,true),rate=v.getUint32(i+12,true),align=v.getUint16(i+20,true),bits=v.getUint16(i+22,true);
      if(kind!==1||channels<1||channels>2||rate<8000||rate>96000||![8,16,24,32].includes(bits)||align!==channels*bits/8||v.getUint32(i+16,true)!==rate*align)return false;
      format={rate,align};
    }else if(tag(i)===0x64617461){if(data||!n)return false;data=n;}
    i=end+(n%2);
  }
  return !!format&&data>0&&data%format.align===0&&data/(format.rate*format.align)<=8;
}
function stopPreviewBuffer(entry){
  const voice=entry.voice;entry.voice=null;
  if(voice){voice.onended=null;try{voice.stop();}catch{}try{voice.disconnect();}catch{}}
}
function stopAudioNode(id){
  const entry=independentNodes.get(id);if(!entry)return;
  independentNodes.delete(id);entry.controller.abort();entry.gain.gain.value=0;
  stopPreviewBuffer(entry);entry.pcm=null;try{unload(entry.media);}catch{}try{entry.nativeNode?.disconnect();entry.node.disconnect();entry.gain.disconnect();entry.pan?.disconnect();}catch{}disconnectProcessing(entry.processing);
}
function stopIndependentAudio(){
  for(const id of independentNodes.keys())stopAudioNode(id);
  if(audioMixer)audioMixer.master.gain.value=voiceQuiet118?0:1;
  updateAudioMeters(false);
}
function currentAudioPosition(){
  const t=timeline(),seg=t.byId.get(selected);
  return seg?timelineTimeForClip(t,selected,player.currentTime):0;
}
// Load shortly ahead of the playhead so a crossfade does not wait for
// metadata at its first audible frame. A prepared node stays muted/paused
// until its track is actually active; a stale job can never start playback.
function startIndependentNode(item,p,endRecovered=false){
  const t=item.track,src=sources.get(t.source.id);if(!src)throw new Error('An audio source is missing.');
  const {context,master}=audioMixer,media=document.createElement('audio'),gain=context.createGain();
  const pcmEligible=t.speed===1&&['audio/wav','audio/x-wav'].includes(t.source.type)&&t.source.duration<=8&&src.file?.size<=4*1024*1024&&
    typeof src.file.arrayBuffer==='function'&&typeof context.createBufferSource==='function'&&typeof context.decodeAudioData==='function'&&Number.isFinite(context.sampleRate)&&context.sampleRate>=8000&&context.sampleRate<=96000;
  const node=pcmEligible?context.createGain():context.createMediaElementSource(media);
  media.preload='auto';media.playsInline=true;gain.gain.value=0;
  const panValue=t.audio.pan??0;
  let pan=null;
  if(panValue){
    if(typeof context.createStereoPanner!=='function')throw new Error('Stereo panning is unavailable in this browser.');
    pan=context.createStereoPanner();pan.pan.value=panValue;gain.connect(pan);pan.connect(master);
  }else gain.connect(master);
  let processing;
  try{processing=(t.audio.normalization||t.audio.eq||t.audio.compress)?connectProcessed(context,node,gain,t.audio):(node.connect(gain),[]);}
  catch(e){try{node.disconnect();gain.disconnect();pan?.disconnect();}catch{}throw e;}
  const controller=new AbortController(),entry={media,gain,node,pan,processing,controller,owner:p,track:t,loaded:false,starting:false,ready:false,endRecovered};independentNodes.set(t.id,entry);
  entry.live=()=>independentNodes.get(t.id)===entry&&project()===p&&!controller.signal.aborted&&!document.hidden&&!player.paused&&sources.get(t.source.id)===src;
  entry.fail=()=>{
    if(!entry.live())return;
    const active=editorCore.audioTracksAtTime(p,currentAudioPosition()).some(x=>x.track.id===t.id);
    if(!active){entry.failed=true;entry.controller.abort();try{unload(entry.media);}catch{}return;}
    stopAudioNode(t.id);
    if(active){previewStop();status('Independent audio preview failed. Check the source and browser audio support.');}
  };
  media.addEventListener('error',entry.fail);
  void (async()=>{
    try{
      if(pcmEligible){
        try{
          const pcm=await localAudioWork(async signal=>{
            const bytes=await src.file.arrayBuffer();signalCheck(signal);
            if(bytes.byteLength>4*1024*1024||!boundedPreviewWav(bytes))throw new Error('Not a bounded PCM WAV.');
            const buffer=await context.decodeAudioData(bytes);signalCheck(signal);
            if(!buffer||!Number.isFinite(buffer.duration)||buffer.duration>8.01||buffer.duration<t.end-.05||buffer.numberOfChannels<1||buffer.numberOfChannels>2||buffer.length>768960)throw new Error('Decoded audio exceeds preview bounds.');
            return buffer;
          },controller.signal,10000);
          if(!entry.live())return;
          entry.pcm=pcm;entry.loaded=true;activateIndependentNode(entry);return;
        }catch{if(!entry.live())return;}
        entry.nativeNode=context.createMediaElementSource(media);entry.nativeNode.connect(node);
      }
      await loadAudioMedia(media,src.url,controller.signal);if(!entry.live())return;
      media.playbackRate=t.speed;if(media.playbackRate!==t.speed)throw new Error('Unsupported audio speed.');try{media.preservesPitch=true;}catch{}
      const desired=editorCore.audioTracksAtTime(p,currentAudioPosition()).find(x=>x.track.id===t.id);
      if(!desired&&currentAudioPosition()>=t.offset+editorCore.audioTrackDuration(t)){stopAudioNode(t.id);return;}
      await seekAudioMedia(media,desired?.sourceTime??t.start,controller.signal);if(!entry.live())return;
      entry.loaded=true;activateIndependentNode(entry);
    }catch{entry.fail();}
  })();
}
function activateIndependentNode(entry){
  if(!entry?.loaded||entry.starting||entry.ready||!entry.live())return;
  const p=entry.owner,t=entry.track;
  const desired=()=>editorCore.audioTracksAtTime(p,currentAudioPosition()).find(x=>x.track.id===t.id);
  const item=desired();if(!item)return;
  if(entry.pcm){
    try{
      const context=audioMixer.context,voice=context.createBufferSource();
      const duration=Math.min(t.end,entry.pcm.duration)-item.sourceTime;
      if(duration<=0)throw new Error('Audio trim exceeds decoded source.');
      voice.buffer=entry.pcm;voice.connect(entry.node);entry.voice=voice;
      entry.pcmEnded=false;entry.pcmStart=context.currentTime;entry.pcmOffset=item.sourceTime;
      voice.onended=()=>{if(entry.voice===voice){entry.pcmEnded=true;entry.gain.gain.value=0;}};
      voice.start(0,item.sourceTime,duration);entry.ready=true;entry.gain.gain.value=item.gain;
    }catch{entry.fail();}
    return;
  }
  entry.starting=true;
  void (async()=>{
    try{
      await seekAudioMedia(entry.media,item.sourceTime,entry.controller.signal);if(!entry.live())return;
      if(!desired()){stopAudioNode(t.id);return;}
      await entry.media.play();if(!entry.live()){entry.media.pause();return;}
      const current=desired();if(!current){stopAudioNode(t.id);return;}
      entry.ready=true;
      if(Math.abs(entry.media.currentTime-current.sourceTime)<=.2)entry.gain.gain.value=current.gain;
    }catch{entry.fail();}
    finally{entry.starting=false;}
  })();
}
function syncAudioPreview(){
  if(!audioMixer)return true;
  try{
    if(audioMixer.context.state!=='running')throw new Error('Audio preview was interrupted. Tap Play to resume.');
    const p=project(),c=current();if(!c)return false;
    applyClipAudioOutput(c);
    if(audioMixer.processingError)throw audioMixer.processingError;
    if(c.audio?.pan&&c.volume>0&&!c.audio.muted&&!audioMixer.clipPan)throw new Error('Stereo panning is unavailable in this browser.');
    previewPeakControl(p,timeline());
    const position=currentAudioPosition(),active=editorCore.audioTracksAtTime(p,position);
    if(active.length>8)throw new Error('Preview supports up to eight simultaneous independent audio tracks.');
    const ids=new Set(active.map(x=>x.track.id));
    const upcoming=(p.audioTracks??[]).filter(t=>t.offset>position&&t.offset-position<=.75&&!t.audio.muted&&t.volume>0).sort((a,b)=>a.offset-b.offset).slice(0,8-active.length);
    for(const track of upcoming)ids.add(track.id);
    for(const [id,entry] of independentNodes)if(!ids.has(id)||entry.owner!==p)stopAudioNode(id);
    for(const track of upcoming)if(!independentNodes.has(track.id))startIndependentNode({track},p);
    if(audioMixer.owner!==p){audioMixer.owner=p;audioMixer.headroom=typeof editorCore.projectAudioHeadroom==='function'?editorCore.projectAudioHeadroom(p,timeline()):Math.max(1,active.length+(c.volume>0&&!editorCore.clipAudioState(c).muted?1:0));}
    audioMixer.master.gain.value=voiceQuiet118?0:1/audioMixer.headroom;
    for(const item of active){
      const t=item.track;if(!independentNodes.has(t.id))startIndependentNode(item,p);
      const entry=independentNodes.get(t.id);if(entry?.failed)throw new Error('An upcoming audio source could not be prepared. Check the source and retry.');if(!entry?.ready){activateIndependentNode(entry);continue;}
      if(entry.pcm){
        const expected=entry.pcmOffset+audioMixer.context.currentTime-entry.pcmStart;
        if(entry.pcmEnded||Math.abs(expected-item.sourceTime)>.2){
          entry.gain.gain.value=0;
          if(t.end-item.sourceTime<=.05)continue;
          // Sound that stops before its own end is a fault and gets one retry.
          // A picture running behind the sound is only a slow moment: line the
          // sound up again each time, and stay silent while the picture waits.
          // Ten seconds without one steady second means it cannot keep up.
          if(entry.pcmEnded&&expected<Math.min(t.end,entry.pcm.duration)-.2){
            if(entry.endRecovered)throw new Error('Independent PCM audio lost synchronization after recovery.');
            entry.endRecovered=true;
          }else{
            const now=audioMixer.context.currentTime,played=now-entry.pcmStart,waiting=Math.abs(item.sourceTime-entry.pcmOffset)<.02;
            if(!waiting&&(played>=1||entry.driftSince===undefined))entry.driftSince=now;
            if(now-(waiting?entry.pcmStart:entry.driftSince)>10)throw new Error('The picture could not keep up with the sound. Close other apps or tabs, then tap Play.');
            if(waiting)continue;
          }
          stopPreviewBuffer(entry);entry.ready=false;activateIndependentNode(entry);
        }else entry.gain.gain.value=item.gain;
        continue;
      }
      if(entry.media.ended){
        entry.gain.gain.value=0;
        if(t.end-item.sourceTime<=.05)continue;
        // Re-seeking an ended decoder may leave its native playback clock
        // or audio graph latched at the end (observed in WebKit). Dispose
        // of it and build a fresh graph at the current timeline position.
        // The retry budget belongs to the new entry, not the old decoder.
        if(entry.endRecovered)throw new Error('An independent audio track ended early after resynchronizing (media '+entry.media.currentTime.toFixed(3)+' s, expected '+item.sourceTime.toFixed(3)+' s).');
        stopAudioNode(t.id);startIndependentNode(item,p,true);continue;
      }
      if(entry.media.seeking){entry.gain.gain.value=0;continue;}
      if(Math.abs(entry.media.currentTime-item.sourceTime)>.2){entry.gain.gain.value=0;entry.media.currentTime=item.sourceTime;}
      else entry.gain.gain.value=item.gain;
    }
    updateAudioMeters(true);return true;
  }catch(e){previewStop();status(errorText(e));return false;}
}
// W146: Android may take back a picked file as soon as another one is picked: the video was
// there, and after adding a photo it could not be opened any more. The copy this editor saved
// on the device then takes its place, without a word. Nothing is read but one byte.
async function readable146(file){if(typeof file?.slice!=='function'||!file.size)return true;try{await file.slice(0,1).arrayBuffer();return true;}catch{return false;}}
let mending146=null;
async function mendNow146(only){
  const gone=[];for(const [id,src] of [...sources])if((!only||only.includes(id))&&src.file&&!await readable146(src.file))gone.push([id,src]);
  if(!gone.length)return [];
  let kept=new Map();const a=autosave90;
  try{if(a.id){if(a.saving)await a.saving.catch(()=>{});kept=await (await autosaveStore90()).media(a.id);}}catch{}
  const lost=[];
  for(const [id,src] of gone){
    const file=kept.get(id);if(sources.get(id)!==src)continue;
    // The old address stays valid for what was already read from it.
    if(file&&file.size===src.file.size&&await readable146(file)){if(sources.get(id)===src)sources.set(id,{...src,file,url:URL.createObjectURL(file)});}
    else lost.push(src.file.name);
  }
  return lost;
}
// One at a time; gives the names of files that have no copy either.
async function mend146(only){while(mending146)await mending146.catch(()=>{});const job=mending146=mendNow146(only);try{return await job;}finally{mending146=null;}}
const gone146=name=>'Your phone no longer lets this page read “'+name.slice(0,60)+'”. Add it again.';
// After something was picked, and on coming back: mend all, and open what is shown again.
let look146=null;
function lookAfter146(){
  clearTimeout(look146);look146=setTimeout(async()=>{
    if(document.hidden||!sources.size)return;if(busy()||loading){lookAfter146();return;}
    try{const lost=await mend146();if(lost.length&&!busy())status(gone146(lost[0]));}catch{return;}
    const c=current(),src=c&&sources.get(c.source.id);if(!src||busy()||loading||!player.paused||!player.src||player.src===src.url)return;
    await choose(c.id,{time:player.currentTime});
  },700);
}
async function choose(id,{time=null,run=null}={}){
  if(busy()||(run&&sequenceRun!==run))return false;
  const next=project().clips.find(c=>c.id===id),nextSource=next&&sources.get(next.source.id);
  let reuseDecoder=!!nextSource&&previewReady&&!loading&&player.readyState>=2&&!player.seeking&&player.src===nextSource.url;
  previewStop(!!run);previewAbort?.abort();if(typeof previewDissolve!=='undefined'){previewDissolve?.frames.forEach(f=>f.close());previewDissolve=null;previewDissolveError=null;}const controller=new AbortController();previewAbort=controller;
  selected=id;loading=!!current();previewReady=false;lastPaintedPreviewTime85=null;if(!reuseDecoder)unload(player);canvas.width=640;canvas.height=360;discardResult();sync();
  const c=current();
  if(!c){unload(player);canvas.width=640;canvas.height=360;loading=false;sync();return false;}
  let src=sources.get(c.source.id);if(!src){loading=false;status('Source missing. Re-import the video.');sync();return false;}
  try{
    if(typeof mend146==='function'&&!await readable146(src.file)){
      const lost=await mend146([c.source.id]);if(previewAbort!==controller||controller.signal.aborted)return false;
      if(lost.length)throw new Error(gone146(lost[0]));src=sources.get(c.source.id)??src;if(reuseDecoder){unload(player);reuseDecoder=false;}
    }
    const target=time===null?c.start:Math.max(c.start,Math.min(c.end,time));
    // One more try when the player never answers, or refuses a file that it has opened
    // before: a busy device runs out of decoders for a moment.
    const open=async()=>{if(!reuseDecoder)await loadVideo(player,src.url,controller.signal);await seekVideo(player,target,controller.signal);};
    try{await open();}
    catch(e){
      if(previewAbort!==controller||controller.signal.aborted||!/did not become ready|could not decode this video/.test(errorText(e)))throw e;
      unload(player);reuseDecoder=false;
      await new Promise(resolve=>setTimeout(resolve,300));signalCheck(controller.signal);await open();
    }
    if(typeof drawableDecoder86==='function')await drawableDecoder86(player,controller.signal);
    try{await waitForDrawablePreview85(player,c.source,target,controller.signal);}
    catch(error){
      // A reused paused WebKit decoder can remain undrawable after a
      // successful exact-time seek. Retry once with a freshly loaded native
      // decoder, retaining the original clip, time and project history.
      if(!reuseDecoder||previewAbort!==controller||controller.signal.aborted)throw error;
      unload(player);
      await loadVideo(player,src.url,controller.signal);
      await seekVideo(player,target,controller.signal);
      await waitForDrawablePreview85(player,c.source,target,controller.signal);
    }
    if(previewAbort!==controller||controller.signal.aborted)return false;
    resizePreview(c);
    if(c.visualEffects?.dissolve){
      const p=project(),previous=p.clips[p.clips.indexOf(c)-1];status('Preparing cross-dissolve preview…');
      try{
        const prepared=await prepareDissolveFrames(previous,c,canvas.width,canvas.height,controller.signal,true);
        if(previewAbort!==controller||controller.signal.aborted||project()!==p){prepared?.frames.forEach(f=>f.close());return false;}
        previewDissolve=prepared;
      }catch(e){
        if(previewAbort!==controller||controller.signal.aborted||project()!==p)return false;
        previewDissolveError=errorText(e);
      }
    }
    if(previewAbort!==controller||controller.signal.aborted)return false;
    if(typeof applyClipAudioOutput==='function')applyClipAudioOutput(c);else{player.volume=c.volume;player.muted=c.volume===0;}
    loading=false;previewReady=true;if(!paint()){previewReady=false;return false;}
    status((typeof previewDissolveError!=='undefined'&&previewDissolveError)?'Dissolve unavailable; showing the base clip. '+previewDissolveError+' Remove it or select the clip again.':'Selected: '+c.source.name+' · '+c.source.width+' × '+c.source.height);return true;
  }catch(e){if(!controller.signal.aborted){loading=false;status(errorText(e));}return false;}
  finally{if(previewAbort===controller){loading=false;sync();}}
}
// Local still images are decoded once into an immutable bitmap. Abort and
// timeout release the UI; a decoder that resolves late closes its bitmap.
let overlayDecodePending=false;
function decodeOverlayImage(file,signal){
  signalCheck(signal);
  if(typeof window.createImageBitmap!=='function')return Promise.reject(new Error('Still-image decoding is unavailable in this browser.'));
  if(overlayDecodePending)return Promise.reject(new Error('A previous image decode is still finishing. Try again shortly.'));
  overlayDecodePending=true;
  return new Promise((resolve,reject)=>{
    let done=false,timer;
    const finish=(error,bitmap)=>{if(done){bitmap?.close();return;}done=true;clearTimeout(timer);signal?.removeEventListener('abort',cancel);error?reject(error):resolve(bitmap);};
    const cancel=()=>finish(aborted());signal?.addEventListener('abort',cancel,{once:true});
    timer=setTimeout(()=>finish(new Error('Image decoding timed out.')),12000);
    Promise.resolve().then(async()=>{
      signalCheck(signal);
      // Generated canvas frames are already bounded. Uploaded or relinked
      // encoded still images require a header preflight before native decode.
      if(typeof Blob==='function'&&file instanceof Blob){
        if(!Number.isSafeInteger(file.size)||file.size<1||file.size>editorCore.VISUAL_LAYER_LIMITS.bytes)throw new Error('Overlay images must be at most 8 MiB.');
        if(typeof editorCore.overlayImageHeader67!=='function')throw new Error('Image safety tools need a refresh.');
        const bytes=new Uint8Array(await file.arrayBuffer());signalCheck(signal);
        if(bytes.byteLength!==file.size)throw new Error('Image file changed.');
        editorCore.overlayImageHeader67(bytes,editorCore.overlayImageType(file));
      }
      signalCheck(signal);if(done)throw aborted();return window.createImageBitmap(file);
    }).then(bitmap=>{overlayDecodePending=false;finish(null,bitmap);},error=>{overlayDecodePending=false;finish(error instanceof Error?error:new Error('Image could not be decoded.'));});
    if(signal?.aborted)cancel();
  });
}
function openPhoto95(img,url,type,signal){
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(new Error('Opening the photo took too long. Try again.')),20000),stop=()=>reject(aborted());
    signal?.addEventListener('abort',stop,{once:true});const end=f=>{clearTimeout(timer);signal?.removeEventListener('abort',stop);f();};
    img.onload=()=>end(resolve);img.onerror=()=>end(()=>reject(new Error(type==='image/heic'?'This browser cannot open HEIC photos. Share or save the photo as JPEG and add that.':'This photo could not be opened.')));img.src=url;
  });
}
// Gives back the same file when it fits, else a smaller copy the right way up.
async function smallPhoto95(file,signal){
  const type=editorCore.photoType95(file),L=editorCore.VISUAL_LAYER_LIMITS;if(!type||typeof Blob!=='function'||!(file instanceof Blob))return file;
  if(file.size<1||file.size>editorCore.PHOTO_LIMITS95.bytes)throw new Error('Choose a photo of up to 48 MiB.');
  const head=editorCore.photoHeader95(new Uint8Array(await file.arrayBuffer()),type);signalCheck(signal);
  if(type!=='image/heic'&&file.size<=L.bytes&&Math.max(head.width,head.height)<=L.maxEdge&&head.width*head.height<=L.pixels)return file;
  const url=URL.createObjectURL(file),img=new Image(),area=document.createElement('canvas');
  try{
    await openPhoto95(img,url,type,signal);
    signalCheck(signal);
    const jpeg=type==='image/jpeg'||type==='image/heic',kind=jpeg?'image/jpeg':'image/png',name=(file.name||'photo').replace(/\.[^.]*$/,'')+(jpeg?'.jpg':'.png');
    let {width,height}=editorCore.photoFit95(img.naturalWidth,img.naturalHeight);
    for(let i=0;i<4;i++,width=Math.max(1,Math.floor(width*.8)),height=Math.max(1,Math.floor(height*.8))){
      area.width=width;area.height=height;const g=area.getContext('2d');g.imageSmoothingQuality='high';g.drawImage(img,0,0,width,height);
      const blob=await new Promise(done=>area.toBlob(done,kind,.92));signalCheck(signal);
      if(blob?.type===kind&&blob.size<=L.bytes)return new File([blob],name,{type:kind,lastModified:file.lastModified});
    }
    throw new Error('This photo could not be made small enough.');
  }finally{img.onload=img.onerror=null;img.removeAttribute('src');URL.revokeObjectURL(url);area.width=area.height=1;}
}
async function sampleMovingLayer(probe,source,signal,progress=()=>{}){
  const meta=editorCore.validateMovingLayerSource(source),size=editorCore.movingLayerFrameSize(meta),count=editorCore.movingLayerFrameCount(meta);
  const controller=new AbortController(),cancel=()=>controller.abort();signal?.addEventListener('abort',cancel,{once:true});if(signal?.aborted)cancel();
  let expired=false;const timeout=setTimeout(()=>{expired=true;controller.abort();},60000),frames=[];
  let scratch;
  try{
    scratch=document.createElement('canvas');scratch.width=size.width;scratch.height=size.height;
    const ctx=scratch.getContext('2d');if(!ctx)throw new Error('Overlay canvas is unavailable.');
    for(let i=0;i<count;i++){
      const at=Math.min(meta.duration-.001,i/editorCore.MOVING_LAYER_LIMITS.fps);
      signalCheck(controller.signal);await seekVideo(probe,at,controller.signal);signalCheck(controller.signal);
      if(probe.readyState<2||probe.seeking||!Number.isFinite(probe.currentTime)||Math.abs(probe.currentTime-at)>.04)throw new Error('An overlay frame could not be decoded at the requested time.');
      const decoded=await acquireDecoderFrame81(probe,meta,at,controller.signal);
      try{ctx.clearRect(0,0,size.width,size.height);ctx.drawImage(decoded.source,0,0,size.width,size.height);}finally{decoded.release();}
      const bitmap=await decodeOverlayImage(scratch,controller.signal);frames.push(bitmap);signalCheck(controller.signal);
      if(bitmap.width!==size.width||bitmap.height!==size.height)throw new Error('Decoded overlay frame dimensions changed.');progress(i+1,count);
    }
    return frames;
  }catch(e){frames.forEach(f=>f.close());if(expired)throw new Error('Moving overlay preparation timed out. Try a shorter video.');throw e;}
  finally{clearTimeout(timeout);signal?.removeEventListener('abort',cancel);if(scratch)scratch.width=scratch.height=1;}
}
// One player per overlay video, asked for the exact picture each time. A
// picture is drawn at the size it has in the file, never larger than it is.
function openLayers95(width,height,signal){
  const players=new Map(),kept=new Map(),shown=new Map();
  const player95=async source=>{
    let p=players.get(source.id);if(p)return p;
    const item=sources.get(source.id);if(!item)throw new Error('A visual overlay source is missing. Relink the original media.');
    const probe=document.createElement('video');p={probe,back:{shown:null},times:null};players.set(source.id,p);
    probe.playsInline=true;probe.muted=true;probe.preload='auto';await loadVideo(probe,item.url,signal);
    if(probe.videoWidth!==source.width||probe.videoHeight!==source.height||Math.abs(probe.duration-source.duration)>.005)throw new Error('Overlay video metadata changed.');
    p.times=await pictureTimes92(source.id,signal);return p;
  };
  return {shown,
    async at(clip,time){
      shown.clear();const t=Math.min(time,clip.end-1e-6);
      for(const layer of editorCore.activeVisualLayers(clip,t)){
        const media=editorCore.movingLayerTime95(layer,t);if(media===null)continue;
        const p=await player95(layer.source),id=clip.id+'/'+layer.id;
        // The picture that is on screen then; unchanged ones need no work.
        const key=p.times?p.times.reduce((a,b)=>b<=media&&b>a?b:a,-1):media;
        // Its middle is asked for, so rounding never brings the one beside it.
        const next=key<0||!p.times?null:p.times.reduce((a,b)=>b>key&&b<a?b:a,layer.source.duration),at=next>key?(key+Math.min(next,key+.06))/2:Math.min(media,layer.source.duration-1e-6);
        let own=kept.get(id);
        if(own?.key!==key){
          const g=editorCore.visualLayerGeometry({...layer,frame129:undefined,scale:Math.max(...(layer.path131??[layer]).map(q=>q.scale))},width,height),k=Math.min(1,g.width*1.15/layer.source.width);
          own??={canvas:document.createElement('canvas'),key:null};kept.set(id,own);own.key=null;
          const w=Math.max(1,Math.ceil(layer.source.width*k)),h=Math.max(1,Math.ceil(layer.source.height*k));if(own.canvas.width!==w||own.canvas.height!==h){own.canvas.width=w;own.canvas.height=h;}
          await seekVideo(p.probe,at,signal,.0005);signalCheck(signal);await rightPicture92(p.probe,p.times,at,signal,p.back);
          if(Math.abs(p.probe.currentTime-at)>.04)throw new Error('An overlay frame could not be decoded at the requested time.');
          const decoded=await acquireDecoderFrame81(p.probe,layer.source,at,signal);
          try{const ctx=own.canvas.getContext('2d');ctx.imageSmoothingQuality='high';ctx.clearRect(0,0,w,h);ctx.drawImage(decoded.source,0,0,w,h);}finally{decoded.release();}
          signalCheck(signal);own.key=key;
        }
        shown.set(layer.id,own.canvas);
      }
    },
    close(){shown.clear();for(const p of players.values())unload(p.probe);for(const o of kept.values())o.canvas.width=o.canvas.height=1;players.clear();kept.clear();}
  };
}
// The outgoing clip plays on past its cut during the blend, with the material
// the cut left unused; where there is none, its last picture stands still.
async function openOutgoing95(previous,signal){
  const item=sources.get(previous.source.id);if(!item)throw new Error('Previous clip source is missing.');
  const probe=document.createElement('video');
  try{
    probe.playsInline=true;probe.muted=true;probe.preload='auto';await loadVideo(probe,item.url,signal);
    if(probe.duration!==previous.source.duration||probe.videoWidth!==previous.source.width||probe.videoHeight!==previous.source.height)throw new Error('Previous clip metadata changed.');
    const times=await pictureTimes92(previous.source.id,signal),last=times?times.reduce((a,b)=>Math.max(a,b)):Infinity;
    return {
      // local: seconds since the cut, in project time. fit places the clip as in a file of that size.
      async draw(image,local,fit=null){
        const at=editorCore.outgoingTime95(previous,local,last);
        await seekVideo(probe,at,signal,.0005);signalCheck(signal);await rightPicture92(probe,times,at,signal);
        if(Math.abs(probe.currentTime-at)>.04)throw new Error('An outgoing dissolve frame was unavailable.');
        if(typeof liveLayers95!=='undefined')await liveLayers95?.at(previous,at);
        const decoded=await acquireDecoderFrame81(probe,previous.source,at,signal),draw=()=>drawFrame(decoded.source,image,previous,null,true);
        try{if(!(fit?fit(draw):draw()))throw new Error('An outgoing dissolve frame was unavailable.');}finally{decoded.release();}
        signalCheck(signal);
      },
      close(){unload(probe);}
    };
  }catch(e){unload(probe);throw e;}
}
// For exact files: each outgoing picture is made when it is needed, at full size.
async function liveDissolve95(previous,incoming,width,height,signal){
  const duration=editorCore.visualDissolveDuration(previous,incoming);if(!duration)return null;
  const outgoing=await openOutgoing95(previous,signal),image=document.createElement('canvas');image.width=width;image.height=height;
  const frame={image,close(){outgoing.close();image.width=image.height=1;}};
  return {duration,frames:[frame],async at(time){const local=(time-incoming.start)/clipSpeed(incoming);if(local<duration)await outgoing.draw(image,Math.max(0,local));}};
}
async function prepareDissolveFrames(previous,incoming,width,height,signal,screen=false){
  const duration=editorCore.visualDissolveDuration(previous,incoming);if(!duration)return null;
  const controller=new AbortController(),cancel=()=>controller.abort();signal?.addEventListener('abort',cancel,{once:true});if(signal?.aborted)cancel();
  const timeout=setTimeout(()=>controller.abort(),30000),frames=[];let outgoing;
  try{
    signalCheck(controller.signal);outgoing=await openOutgoing95(previous,controller.signal);
    const {count,width:w,height:h}=editorCore.dissolveFrames95(duration,width,height,screen?12:30);
    for(let i=0;i<count;i++){
      // These are generated, bounded frames, not encoded image imports.
      // A private canvas per sample avoids optional native ImageBitmap
      // conversion and contention with the shared still-image decoder.
      const image=document.createElement('canvas');image.width=w;image.height=h;
      frames.push({image,close(){image.width=image.height=1;}});
      // These pictures may be small: place the clip as at full size.
      await outgoing.draw(image,i/count*duration,typeof editorCore.asInFile93!=='function'?null:screen?forScreen93:draw=>editorCore.asInFile93({width,height},draw));
    }
    return {duration,frames};
  }catch(e){frames.forEach(f=>f.close());if(controller.signal.aborted&&!signal?.aborted)throw new Error('Cross-dissolve preparation timed out.');throw e;}
  finally{clearTimeout(timeout);signal?.removeEventListener('abort',cancel);outgoing?.close();}
}
let layerSelection=null,layerOwner=null,visualLayerDrag=null;
function syncGraphicFields(prefix,motion,blocked=false){
  const preset=$(prefix+'Motion'),duration=$(prefix+'MotionDuration');if(!preset||!duration)return;
  preset.value=motion?.preset??'none';duration.value=String(motion?.duration??.4);preset.disabled=blocked||typeof editorCore.validateGraphicMotion!=='function';duration.disabled=preset.disabled;
}
function graphicFieldValue(prefix,existing){
  const preset=$(prefix+'Motion'),duration=$(prefix+'MotionDuration');
  if(!preset||!duration)return existing??null;
  if(preset.value==='none')return null;
  if(typeof editorCore.validateGraphicMotion!=='function')throw new Error('Motion graphics tools need a refresh.');
  return editorCore.validateGraphicMotion({preset:preset.value,duration:duration.value.trim()?Number(duration.value):NaN});
}
function initGraphicFields(prefix){
  const preset=$(prefix+'Motion'),duration=$(prefix+'MotionDuration');if(!preset||!duration)return;
  preset.addEventListener('change',()=>{const template=editorCore.GRAPHIC_MOTION_TEMPLATES?.[preset.value];if(template)duration.value=String(template.duration);});
}
const layerUI=()=>{
  const u={box:$('visualLayerPanel'),file:$('visualLayerFile'),list:$('visualLayerList'),editor:$('visualLayerEditor'),
    start:$('visualLayerStart'),end:$('visualLayerEnd'),x:$('visualLayerX'),y:$('visualLayerY'),scale:$('visualLayerScale'),rotation:$('visualLayerRotation'),
    opacity:$('visualLayerOpacity'),visible:$('visualLayerVisible'),apply:$('visualLayerApply'),remove:$('visualLayerRemove'),back:$('visualLayerBack'),front:$('visualLayerFront'),hint:$('visualLayerHint')};
  return Object.values(u).every(Boolean)?u:null;
};
function selectedVisualLayer(){return current()?.visualLayers?.find(l=>l.id===layerSelection);}
function syncVisualLayerFields(){
  const u=layerUI();if(!u)return;
  u.box.hidden=typeof editorCore.addVisualLayer!=='function';if(u.box.hidden)return;
  const c=current(),layers=c?.visualLayers??[],blocked=busy()||loading||!previewReady||document.hidden;
  if(visualLayerDrag&&(visualLayerDrag.owner!==project()||visualLayerDrag.clip!==c||blocked))visualLayerDrag=null;
  if(layerOwner?.id!==c?.id||!selectedVisualLayer())layerSelection=layers.at(-1)?.id??null;
  const layer=selectedVisualLayer(),changed=layerOwner!==c||u.list.value!==layerSelection;
  if(changed){u.list.replaceChildren(...layers.map((l,i)=>{const option=document.createElement('option');option.value=l.id;option.textContent=(i+1)+'. '+l.source.name+(editorCore.isMovingVisualLayer?.(l)?' · Video':'')+(l.visible?'':' · Hidden')+(l.end<=c.start||l.start>=c.end?' · Outside trim':'');return option;}));u.list.value=layerSelection??'';}
  layerOwner=c;
  u.file.disabled=blocked||!c||typeof window.createImageBitmap!=='function'||layers.length>=editorCore.VISUAL_LAYER_LIMITS.perClip||[...sources.values()].filter(s=>s.bitmap||s.frames).length>=editorCore.VISUAL_LAYER_LIMITS.sources;
  if($('hideAdd135'))$('hideAdd135').disabled=blocked||!c||typeof window.createImageBitmap!=='function'||layers.length>=editorCore.VISUAL_LAYER_LIMITS.perClip;
  u.list.disabled=blocked||!layers.length;u.editor.hidden=!layer;u.editor.disabled=blocked||!layer;
  u.hint.textContent=typeof window.createImageBitmap!=='function'?'Layer decoding is unavailable in this browser.':'4 layers per clip; 8 retained sources (2 moving). Large photos are made smaller (2 megapixels) on this device. Videos up to 8 seconds and 24 MiB, without sound: shown small at 12 pictures a second here, saved in full quality with exact rendering. Clear unused edit history to release removed media.';
  const videoFields=$('visualLayerVideoFields'),mediaStart=$('visualLayerMediaStart'),loop=$('visualLayerLoop');
  if(videoFields){const moving=editorCore.isMovingVisualLayer?.(layer);videoFields.hidden=!moving;videoFields.disabled=blocked||!moving;if(moving&&changed){mediaStart.value=String(layer.mediaStart);mediaStart.max=String(Math.max(0,layer.source.duration-.1));loop.checked=layer.loop;}}
  if(typeof canvas!=='undefined')canvas.classList?.toggle('layer-draggable',!!layers.length&&!blocked&&player.paused);
  if(!layer)return;
  if(changed&&$('visualLayerMotion'))syncGraphicFields('visualLayer',layer.motion,blocked);
  if(changed&&typeof showFrame129==='function')showFrame129(layer);
  if(changed){u.start.value=String(layer.start);u.end.value=String(layer.end);u.x.value=String(layer.x*100);u.y.value=String(layer.y*100);u.scale.value=String(layer.scale*100);u.rotation.value=String(layer.rotation);u.opacity.value=String(layer.opacity*100);u.visible.checked=layer.visible;}
  if(typeof followLayer131==='function'&&(changed||layer.path131))followLayer131();
  u.start.max=u.end.max=String(c.source.duration);u.back.disabled=blocked||layers[0]===layer;u.front.disabled=blocked||layers.at(-1)===layer;
}
function syncVisualLayerUI(){syncVisualLayerFields();if(typeof layersChanged122!=='undefined')layersChanged122?.();}
async function importVisualLayer(file,{repairPlate=false,coverage=0,sticker=false,extra={}}={}){
  const u=layerUI(),c=current(),owner=project();
  if(!u||!file||!c||busy()||loading||!previewReady||document.hidden)return;
  if((c.visualLayers??[]).length>=editorCore.VISUAL_LAYER_LIMITS.perClip||[...sources.values()].filter(s=>s.bitmap||s.frames).length>=editorCore.VISUAL_LAYER_LIMITS.sources){status('Image layer limit reached. Remove a layer or clear unused history.');return;}
  const imageType=editorCore.photoType95?.(file)??editorCore.overlayImageType(file),type=imageType||editorCore.mediaFileType(file),moving=!!type&&!imageType&&editorCore.isMovingVisualLayer?.({source:{type}});
  if((!imageType&&!moving)||file.size<1||file.size>(moving?editorCore.MOVING_LAYER_LIMITS.bytes:(editorCore.PHOTO_LIMITS95??editorCore.VISUAL_LAYER_LIMITS).bytes)){status('Choose a photo up to 48 MiB (JPEG, PNG, WebP or HEIC) or a video up to 24 MiB.');return;}
  if(moving&&(!$('visualLayerMediaStart')||!$('visualLayerLoop'))){status('Moving overlay controls need a refresh.');return;}
  if(moving&&[...sources.values()].filter(s=>s.frames).length>=editorCore.MOVING_LAYER_LIMITS.sourceCount){status('Two retained moving overlays allowed. Remove unused history to release one.');return;}
  previewStop();const controller=new AbortController(),token=generation;importAbort=controller;
  if($('cancelImport'))$('cancelImport').disabled=false;
  if($('importProgress')){$('importProgress').max=1;$('importProgress').value=0;}
  sync();if(!sticker)status(moving?'Preparing local moving overlay…':'Decoding local image…');let bitmap=null,url=null,probe=null,frames=null,smaller=false;
  try{
    if(!moving&&typeof smallPhoto95==='function'){const small=await smallPhoto95(file,controller.signal);signalCheck(controller.signal);smaller=small!==file;file=small;}
    const id=uuid(),layerId=uuid();if(sources.has(id))throw new Error('Overlay source ID collision. Retry importing.');
    let source;
    if(moving){
      url=URL.createObjectURL(file);probe=document.createElement('video');probe.playsInline=true;probe.muted=true;probe.preload='auto';
      await loadVideo(probe,url,controller.signal);
      source=editorCore.validateMovingLayerSource({id,name:file.name,type,size:file.size,duration:probe.duration,width:probe.videoWidth,height:probe.videoHeight});
      frames=await sampleMovingLayer(probe,source,controller.signal,(done,total)=>{const p=$('importProgress');if(p){p.max=total;p.value=done;}if(done===total||done%12===0)status('Preparing moving overlay '+done+' / '+total+' frames…');});
    }else{bitmap=await decodeOverlayImage(file,controller.signal);source=editorCore.validateOverlaySource({id,name:file.name,type:smaller?file.type:type,size:file.size,duration:0,width:bitmap.width,height:bitmap.height});}
    signalCheck(controller.signal);
    if(importAbort!==controller||generation!==token||project()!==owner||current()!==c)return;
    let next=editorCore.addVisualLayer(owner,c.id,source,layerId);if(sticker)next=editorCore.editVisualLayer(next,c.id,layerId,{...stickerSpot122(c),...extra});
    if(repairPlate){next=editorCore.editVisualLayer(next,c.id,layerId,{visible:false});next=editorCore.setClipTools(next,c.id,{repair:{strength:c.effects42?.repair?.strength??1,plateId:layerId}});}
    if(!url)url=URL.createObjectURL(file);sources.set(id,{file,url,...(bitmap?{bitmap}:{}),...(frames?{frames}:{})});bitmap=null;frames=null;url=null;
    importAbort=null;layerSelection=layerId;commit(next);status(sticker?'':repairPlate?'Temporal clean plate added ('+Math.round(coverage*100)+'% consistent coverage). Save the PNG for draft relinking.':moving?'Moving overlay added. Drag it in preview or edit its timing.':(smaller?'Photo added in a smaller size ('+source.width+' × '+source.height+'). ':'Image layer added. ')+'Drag it in preview or edit its placement.');
  }catch(e){if(importAbort===controller&&!controller.signal.aborted)status(errorText(e));}
  finally{if(probe)unload(probe);bitmap?.close();frames?.forEach(f=>f.close());if(url)URL.revokeObjectURL(url);if(importAbort===controller){importAbort=null;sync();}}
}
// W129: crop, shape, border and shadow of the chosen overlay. Seen while a slider
// moves; one undo step when it is let go.
const FRAME_FIELDS129={overlayLeft129:['left',100],overlayRight129:['right',100],overlayTop129:['top',100],overlayBottom129:['bottom',100],overlayBorder129:['border',1000],overlayShadow129:['shadow',100]};
let frameDraft129=null;
function showFrame129(layer){
  // What covers something is chosen in its own words; crop and shape serve it as well.
  if(layer?.id&&$('hideLook135')){$('hideLook135').value=layer.hide135??'';$('hideField135').hidden=$('hideNote135').hidden=!layer.hide135;for(const id of ['visualLayerOpacity','overlayFade131'])$(id).closest('label').hidden=!!layer.hide135;}
  const f=layer?.frame129??editorCore.FRAME129;if(!f||!$('overlayShape129'))return;$('overlayShape129').value=f.shape;$('overlayColor129').value=f.color;
  for(const [id,[key,by]] of Object.entries(FRAME_FIELDS129)){$(id).value=String(Math.round(f[key]*by));$(id+'Value').textContent=(by===1000?(f[key]*100).toFixed(1):Math.round(f[key]*100))+'%';}
}
// W135: hide something in the picture. The overlay itself is a plain square made here;
// it is never seen, only its place, size and shape count.
async function hideSpot135(){
  const c=current();if(!c||!layers122.ready())return;
  const make=()=>new Promise((ok,no)=>{const k=document.createElement('canvas');k.width=k.height=256;const g=k.getContext('2d');g.fillStyle='#202020';g.fillRect(0,0,256,256);k.toBlob(b=>b?ok(new File([b],'Hidden area.png',{type:'image/png'})):no(new Error('This device could not make the hidden area.')),'image/png');});
  try{if(await layers122.add('Hidden area.png',make,{x:.5,y:.5,scale:.3,hide135:'blocks',frame129:{...editorCore.FRAME129,shape:'round'}}))status('Drag the hidden area over what nobody should see. Points in time below make it follow; check the whole clip before sharing.');}
  catch(e){status(errorText(e));}
}
function initHide135(){
  $('hideAdd135')?.addEventListener('click',()=>void hideSpot135());
  $('hideLook135')?.addEventListener('change',()=>layers122.edit({hide135:$('hideLook135').value}));
}
function initFrame129(){
  if(!$('overlayShape129')||typeof editorCore.drawFrame129!=='function')return;
  const read=changed=>{
    const f={shape:$('overlayShape129').value,color:$('overlayColor129').value};for(const [id,[key,by]] of Object.entries(FRAME_FIELDS129))f[key]=Number($(id).value)/by;
    // Two opposite edges never meet: the one that is moved stops.
    for(const [a,b] of [['left','right'],['top','bottom']])if(f[a]+f[b]>.9){const moved=FRAME_FIELDS129[changed]?.[0]===b?b:a;f[moved]=Math.round((.9-f[moved===a?b:a])*100)/100;}
    return f;
  };
  const store=f=>{const c=current(),l=selectedVisualLayer();frameDraft129=null;if(!c||!l||busy())return;try{const next=editorCore.editVisualLayer(project(),c.id,l.id,{frame129:f});if(next===project()){showFrame129(l);paint();return;}previewStop();commit(next);}catch(e){showFrame129(l);status(errorText(e));}};
  for(const id of ['overlayShape129','overlayColor129',...Object.keys(FRAME_FIELDS129)]){
    $(id).addEventListener('input',()=>{const l=selectedVisualLayer();if(!l||busy())return;const f=read(id);showFrame129({frame129:f});frameDraft129={owner:project(),clip:current().id,id:l.id,f};if(player.paused)paint();});
    $(id).addEventListener('change',()=>store(read(id)));
  }
  $('overlayPlain129').onclick=()=>store(null);
}
function visualLayerPreviewClip(clip){
  if(frameDraft129&&frameDraft129.owner===project()&&frameDraft129.clip===clip.id)return {...clip,visualLayers:clip.visualLayers.map(l=>l.id===frameDraft129.id?{...l,frame129:frameDraft129.f}:l)};
  const d=visualLayerDrag;
  if(!d||d.owner!==project()||d.clip!==clip||!d.next||!player.paused||player.seeking||Math.abs(player.currentTime-d.time)>.01)return clip;
  return {...clip,visualLayers:clip.visualLayers.map(l=>l.id===d.layer.id?l.path131?{...shownLayer131(l),...d.next,path131:undefined}:{...l,...d.next}:l)};
}
function initVisualLayerDrag(){
  const valid=d=>!busy()&&!loading&&previewReady&&!document.hidden&&player.paused&&!player.seeking&&
    current()===d.clip&&project()===d.owner&&Math.abs(player.currentTime-d.time)<=.01&&canvas.width===d.width&&canvas.height===d.height;
  const sameRect=(a,b)=>['left','top','width','height'].every(k=>Math.abs(a[k]-b[k])<=1);
  const cancel=()=>{
    if(!visualLayerDrag)return;visualLayerDrag=null;
    if(!busy()&&!loading&&previewReady&&player.paused)paint();
  };
  canvas.addEventListener('pointerdown',e=>{
    const c=current();if(e.button!==0||e.isPrimary===false||visualLayerDrag||!c||!c.visualLayers||canvas.hidden)return;
    const rect=canvas.getBoundingClientRect(),d={id:e.pointerId,owner:project(),clip:c,time:player.currentTime,width:canvas.width,height:canvas.height,rect};
    if(!valid(d))return;
    const point=editorCore.visualCanvasPoint(rect,d.width,d.height,e.clientX,e.clientY);
    const layer=editorCore.hitVisualLayer(c,Math.min(d.time,c.end-1e-6),d.width,d.height,point);if(!layer)return;
    if(c.effects42?.track?.layerId===layer.id||c.effects42?.background?.layerId===layer.id||c.effects42?.repair?.plateId===layer.id){status('Remove tracking or background binding before dragging this layer.');return;}
    try{canvas.setPointerCapture(e.pointerId);}catch{return;}
    e.preventDefault();layerSelection=layer.id;layerOwner={id:c.id};syncVisualLayerUI();
    visualLayerDrag={...d,layer:typeof shownLayer131==='function'?shownLayer131(layer):layer,point,clientX:e.clientX,clientY:e.clientY,next:null};
  });
  canvas.addEventListener('pointermove',e=>{
    const d=visualLayerDrag;if(d?.id!==e.pointerId)return;
    const rect=canvas.getBoundingClientRect();if(!valid(d)||!sameRect(rect,d.rect)){cancel();return;}
    if(!d.next&&Math.hypot(e.clientX-d.clientX,e.clientY-d.clientY)<3)return;
    const point=editorCore.visualCanvasPoint(rect,d.width,d.height,e.clientX,e.clientY);if(!point){cancel();return;}
    const clamp=n=>Math.max(0,Math.min(1,n));
    d.next={x:clamp(d.layer.x+point.x-d.point.x),y:clamp(d.layer.y+point.y-d.point.y)};
    e.preventDefault();paint();
  });
  canvas.addEventListener('pointerup',e=>{
    const d=visualLayerDrag;if(d?.id!==e.pointerId)return;
    visualLayerDrag=null;
    if(valid(d)&&sameRect(canvas.getBoundingClientRect(),d.rect)&&d.next){
      try{const next=(typeof keepPlace131==='function'?keepPlace131:editorCore.editVisualLayer)(d.owner,d.clip.id,d.layer.id,d.next);if(next!==d.owner){commit(next);return;}}catch(error){status(errorText(error));}
    }
    if(!busy()&&!loading&&previewReady&&player.paused)paint();
  });
  canvas.addEventListener('pointercancel',e=>{if(visualLayerDrag?.id===e.pointerId)cancel();});
  canvas.addEventListener('lostpointercapture',e=>{if(visualLayerDrag?.id===e.pointerId)cancel();});
}
// W122: what the Sticker tool of the new look needs. A sticker already used in
// the project is not decoded again, so it takes no second place among the sources.
let layersChanged122=null;
// The middle, and beside it when the clip already has some.
const stickerSpot122=c=>[{x:.5,y:.5},{x:.3,y:.3},{x:.7,y:.7},{x:.7,y:.3}][(c.visualLayers??[]).length%4];
const layers122={
  room(){
    const c=current();if(!c)return 'Add a video first.';
    if((c.visualLayers??[]).length>=editorCore.VISUAL_LAYER_LIMITS.perClip)return 'This clip already has '+editorCore.VISUAL_LAYER_LIMITS.perClip+' stickers or overlays. Remove one first.';
    return '';
  },
  async add(name,build,extra={}){
    const c=current(),owner=project();if(!c||busy()||loading||!previewReady)return false;
    const full=layers122.room();if(full){status(full);return false;}
    const known=owner.clips.flatMap(x=>x.visualLayers??[]).map(l=>l.source).find(x=>x.name===name&&x.type==='image/png'&&sources.get(x.id)?.bitmap);
    if(known){const id=uuid();previewStop();layerSelection=id;commit(editorCore.editVisualLayer(editorCore.addVisualLayer(owner,c.id,known,id),c.id,id,{...stickerSpot122(c),...extra}));return true;}
    if([...sources.values()].filter(x=>x.bitmap||x.frames).length>=editorCore.VISUAL_LAYER_LIMITS.sources){status('This project already holds '+editorCore.VISUAL_LAYER_LIMITS.sources+' different stickers and pictures. Use one of them again, or clear the edit history.');return false;}
    const file=await build();if(current()!==c||project()!==owner)return false;
    await importVisualLayer(file,{sticker:true,extra});return project()!==owner;
  },
  selected:()=>shownLayer131(selectedVisualLayer())??null,
  time:()=>player.currentTime,
  ready:()=>!!current()&&!busy()&&!loading&&previewReady&&!document.hidden,
  // Drawn at once, kept only by edit(); the same way a dragged layer is shown.
  draft(patch){
    const c=current(),layer=shownLayer131(selectedVisualLayer());if(!layer||!layers122.ready()||!player.paused)return;
    const same=Object.keys(patch).every(k=>patch[k]===layer[k]);
    visualLayerDrag=same?null:{id:'slider122',owner:project(),clip:c,layer,time:player.currentTime,next:patch};paint();
  },
  edit(patch){
    const c=current(),layer=selectedVisualLayer();visualLayerDrag=null;if(!layer||!layers122.ready())return;
    try{const next=keepPlace131(project(),c.id,layer.id,patch);if(next!==project()){previewStop();commit(next);}else paint();}catch(e){status(errorText(e));paint();}
  },
  remove(){const c=current(),layer=selectedVisualLayer();if(!layer||!layers122.ready())return;try{previewStop();commit(editorCore.removeVisualLayer(project(),c.id,layer.id));}catch(e){status(errorText(e));}},
  changed(run){layersChanged122=run;}
};
// W131: points in time for the chosen overlay. shownLayer131 is the overlay as it
// stands at the moment on screen; without points that is the overlay itself.
const layerTime131=()=>{const c=current(),t=player.currentTime;return c?Math.max(c.start,Math.min(c.end,Number.isFinite(t)?t:c.start)):0;};
const shownLayer131=layer=>layer?.path131?editorCore.placed131(layer,layerTime131()):layer;
const keepPlace131=(p,clip,id,patch)=>p.clips.find(c=>c.id===clip)?.visualLayers?.some(l=>l.id===id&&l.path131)?editorCore.placeVisualLayer131(p,clip,id,layerTime131(),patch):editorCore.editVisualLayer(p,clip,id,patch);
const PLACE_FIELDS131={visualLayerX:['x',100],visualLayerY:['y',100],visualLayerScale:['scale',100],visualLayerRotation:['rotation',1],visualLayerOpacity:['opacity',100]};
const PLACE_SLIDERS131={overlaySize131:['scale',100,'%'],overlayTurn131:['rotation',1,'°'],overlayFade131:['opacity',100,'%']};
let pathOwner131=null;
function followLayer131(){
  const box=$('overlayPath131'),own=selectedVisualLayer();if(!box||!own)return;const layer=shownLayer131(own),c=current(),time=layerTime131();
  for(const [id,[key,by,unit]] of Object.entries(PLACE_SLIDERS131)){const v=String(Math.round(layer[key]*by));if($(id)!==document.activeElement||!visualLayerDrag)$(id).value=v;$(id+'Value').textContent=$(id).value+unit;}
  if(own.path131)for(const [id,[key,by]] of Object.entries(PLACE_FIELDS131)){const e=$(id);if(e===document.activeElement&&e.value!==e.dataset.shown131)continue;e.value=e.dataset.shown131=String(Math.round(layer[key]*by*100)/100);}
  const near=editorCore.pointNear131(own,time);$('overlayPoint131').textContent=near?'Remove this point':'Add a point here';$('overlayPoint131').dataset.near=near?'yes':'';
  const list=$('overlayPoints131');if(pathOwner131!==own){pathOwner131=own;
    list.replaceChildren(...(own.path131??[]).map(q=>{const b=document.createElement('button'),at=(q.time-c.start)/clipSpeed(c);b.type='button';b.textContent=at.toFixed(1)+' s';b.dataset.time=String(q.time);b.hidden=q.time<c.start-.001||q.time>c.end+.001;b.setAttribute('aria-label','Go to the point at '+at.toFixed(1)+' seconds');
      b.addEventListener('click',()=>{const e=$('seek');e.value=String(q.time);e.dispatchEvent(new Event('input',{bubbles:true}));});return b;}));
    list.hidden=!own.path131;$('overlayStill131').hidden=!own.path131;}
  for(const b of list.children)b.setAttribute('aria-pressed',String(!!near&&Number(b.dataset.time)===near.time));
  $('overlayPathHint131').textContent=!own.path131?'Add a point, go to another moment, then move, resize, turn or fade the overlay. It changes evenly from one point to the next.':own.path131.length<2?'One point so far. Go to another moment and change the overlay there: the second point is set by itself.':'Every change you make to its place, size, turn or fade is kept as a point at the moment on screen.';
}
function initPath131(){
  if(!$('overlayPath131')||typeof editorCore.setLayerPoint131!=='function')return;
  for(const [id,[key,by,unit]] of Object.entries(PLACE_SLIDERS131)){
    $(id).addEventListener('input',()=>{$(id+'Value').textContent=$(id).value+unit;layers122.draft({[key]:Number($(id).value)/by});});
    $(id).addEventListener('change',()=>{layers122.edit({[key]:Number($(id).value)/by});followLayer131();});
  }
  const run=work=>{const c=current(),l=selectedVisualLayer();if(!l||!layers122.ready())return;try{const next=work(project(),c.id,l.id,layerTime131());if(next!==project()){previewStop();commit(next);}}catch(e){status(errorText(e));}followLayer131();};
  $('overlayPoint131').onclick=()=>run((p,c,id,t)=>editorCore.pointNear131(selectedVisualLayer(),t)?editorCore.removeLayerPoint131(p,c,id,t):editorCore.setLayerPoint131(p,c,id,t));
  $('overlayStill131').onclick=()=>run((p,c,id,t)=>editorCore.removeLayerPoint131(p,c,id,null,t));
  // The fields and the sticker tool show the overlay as it is at the moment on screen.
  for(const n of ['seeked','timeupdate','pause'])player.addEventListener(n,()=>{if(selectedVisualLayer()){followLayer131();if(selectedVisualLayer().path131&&!visualLayerDrag)layersChanged122?.();}});
}
function initVisualLayers(){
  const u=layerUI();if(!u||typeof editorCore.addVisualLayer!=='function')return;
  if(typeof canvas!=='undefined'&&typeof editorCore.hitVisualLayer==='function')initVisualLayerDrag();
  if(typeof initFrame129==='function')initFrame129();
  if(typeof initHide135==='function')initHide135();
  if(typeof initPath131==='function')initPath131();
  if($('visualLayerMotion'))initGraphicFields('visualLayer');
  const apply=fn=>{const c=current(),l=selectedVisualLayer();if(!c||!l||busy()||loading||document.hidden||!previewReady)return;
    try{const next=fn(project(),c.id,l.id);if(next!==project()){previewStop();commit(next);}}catch(e){status(errorText(e));}};
  const number=el=>{if(!el.value.trim())throw new Error('Enter a layer value.');return Number(el.value);};
  u.file.addEventListener('change',()=>{const file=u.file.files?.[0];u.file.value='';void importVisualLayer(file);});
  u.list.addEventListener('change',()=>{layerSelection=u.list.value;layerOwner={id:current()?.id};syncVisualLayerUI();});
  // Only a field that was really changed makes a point; the others just show where the overlay is.
  const touched=patch=>{if(!selectedVisualLayer()?.path131)return patch;const next={...patch};for(const [id,[key]] of Object.entries(PLACE_FIELDS131))if($(id).value===$(id).dataset.shown131)delete next[key];return next;};
  u.apply.addEventListener('click',()=>apply((p,c,id)=>(typeof keepPlace131==='function'?keepPlace131:editorCore.editVisualLayer)(p,c,id,touched({start:number(u.start),end:number(u.end),x:number(u.x)/100,y:number(u.y)/100,scale:number(u.scale)/100,rotation:number(u.rotation),opacity:number(u.opacity)/100,visible:u.visible.checked,...($('visualLayerMotion')&&typeof editorCore.validateGraphicMotion==='function'?{motion:graphicFieldValue('visualLayer',selectedVisualLayer().motion)}:{}),...(editorCore.isMovingVisualLayer?.(selectedVisualLayer())?{mediaStart:number($('visualLayerMediaStart')),loop:$('visualLayerLoop').checked}:{})}))));
  u.remove.addEventListener('click',()=>apply(editorCore.removeVisualLayer));
  u.back.addEventListener('click',()=>apply((p,c,id)=>editorCore.moveVisualLayer(p,c,id,-1)));
  u.front.addEventListener('click',()=>apply((p,c,id)=>editorCore.moveVisualLayer(p,c,id,1)));
}
let motionOwner=null;
function motionUI(){
  const u={panel:$('motionPanel'),fadeIn:$('visualFadeIn'),fadeOut:$('visualFadeOut'),dissolve:$('visualDissolve'),effects:$('visualEffectsApply'),
    time:$('motionTime'),zoom:$('motionZoom'),x:$('motionX'),y:$('motionY'),capture:$('motionCapture'),set:$('motionSet'),keys:$('motionKeys'),remove:$('motionRemove'),
    first:$('rampFirst'),middle:$('rampMiddle'),last:$('rampLast'),ramp:$('rampApply'),hint:$('motionHint')};
  return Object.values(u).every(Boolean)?u:null;
}
function syncMotionUI(){
  const u=motionUI();if(!u)return;
  u.panel.hidden=typeof editorCore.editVisualEffects!=='function';if(u.panel.hidden)return;
  const c=current(),p=project(),blocked=busy()||loading||!previewReady||document.hidden||!c;
  for(const control of [u.fadeIn,u.fadeOut,u.dissolve,u.effects,u.time,u.zoom,u.x,u.y,u.capture,u.set,u.keys,u.remove,u.first,u.middle,u.last,u.ramp])control.disabled=blocked;
  if($('joinStyle119'))$('joinStyle119').disabled=blocked||p.clips.indexOf(c)<1;
  if(!c)return;
  if(motionOwner!==c){
    motionOwner=c;const e=editorCore.clipVisualEffects(c);
    u.fadeIn.value=String(e.fadeIn);u.fadeOut.value=String(e.fadeOut);u.dissolve.value=String(e.dissolve);if($('joinStyle119'))$('joinStyle119').value=editorCore.joinStyle119(c);
    const time=Math.max(c.start,Math.min(c.end,Number.isFinite(player.currentTime)?player.currentTime:c.start)),m=editorCore.motionAt(c,time);
    u.time.value=String(Math.round(time*1000)/1000);u.zoom.value=String(m.zoom*100);u.x.value=String(m.x*100);u.y.value=String(m.y*100);
    u.keys.replaceChildren(...(c.motionKeys??[]).map(q=>{const op=document.createElement('option');op.value=String(q.time);op.textContent=q.time.toFixed(3)+'s · '+Math.round(q.zoom*100)+'% zoom';return op;}));
  }
  u.time.max=String(c.source.duration);u.keys.disabled=blocked||!c.motionKeys?.length;u.remove.disabled=u.keys.disabled;
  u.ramp.disabled=blocked||editorCore.hasAudioEdits(p)||!!c.advancedGrade;
  u.hint.textContent=(typeof previewDissolveError!=='undefined'&&previewDissolveError)?'Dissolve unavailable: '+previewDissolveError:p.clips.indexOf(c)===0?'A change needs a clip before this one.':'The clip before plays on past its cut while it leaves. If nothing is left after the cut, its last picture stands still. Length and sound stay the same.';
}
function initMotionUI(){
  const u=motionUI();if(!u||typeof editorCore.editVisualEffects!=='function')return;
  const number=el=>{if(!el.value.trim())throw new Error('Enter a value.');return Number(el.value);};
  const apply=fn=>{const c=current();if(!c||busy()||loading||!previewReady||document.hidden)return;
    try{const next=fn(project(),c);if(next!==project()){previewStop();commit(next);}}catch(e){status(errorText(e));}};
  u.effects.addEventListener('click',()=>apply((p,c)=>{
    const dissolve=number(u.dissolve),previous=p.clips[p.clips.indexOf(c)-1];
    return editorCore.editVisualEffects(p,c.id,{fadeIn:number(u.fadeIn),fadeOut:number(u.fadeOut),dissolve,...($('joinStyle119')?{style:$('joinStyle119').value}:{})});
  }));
  // Choosing a way without a length would do nothing: half a second is a start.
  $('joinStyle119')?.addEventListener('change',()=>{if(!(Number(u.dissolve.value)>0))u.dissolve.value='0.5';});
  const loadAt=time=>{const c=current();if(!c)return;const m=editorCore.motionAt(c,time);u.time.value=String(time);u.zoom.value=String(m.zoom*100);u.x.value=String(m.x*100);u.y.value=String(m.y*100);};
  u.capture.addEventListener('click',()=>{const c=current();if(c&&!busy()&&!loading)loadAt(Math.max(c.start,Math.min(c.end,Math.round(player.currentTime*1000)/1000)));});
  u.keys.addEventListener('change',()=>{if(u.keys.value)loadAt(Number(u.keys.value));});
  u.set.addEventListener('click',()=>apply((p,c)=>editorCore.setMotionKey(p,c.id,{time:number(u.time),zoom:number(u.zoom)/100,x:number(u.x)/100,y:number(u.y)/100})));
  u.remove.addEventListener('click',()=>apply((p,c)=>editorCore.removeMotionKey(p,c.id,number(u.keys))));
  u.ramp.addEventListener('click',()=>apply((p,c)=>editorCore.applySteppedSpeedRamp(p,c.id,[number(u.first),number(u.middle),number(u.last)],[uuid(),uuid()])));
}
function commit(next,id=selected,reload=false){
  if(next===project())return;
  if(typeof editorCore!=='undefined'&&editorCore.pruneMediaBins61)next=editorCore.pruneMediaBins61(next);
  const retainAudioPreview=canRetainAudioPreview85(next,id);
  if(typeof duplicateReview61!=='undefined')duplicateReview61=null;
  
  discardDraftDownload();invalidateAutoEdit('Project changed. Analyze for new suggestions.');
  if(!sequenceRun&&typeof stopIndependentAudio==='function')stopIndependentAudio();
  if(sequenceRun)previewStop();
  discardResult();sequenceCompleted=false;({history,cursor}=appendHistory(history,cursor,next));pruneSources();
  const previous=selected;selected=next.clips.some(x=>x.id===id)?id:(next.clips[0]?.id??null);
  if(retainAudioPreview){refreshRetainedAudioPreview85();return true;}
  if(reload||selected!==previous)return choose(selected);
  const c=current();
  if(c?.visualEffects?.dissolve)return choose(selected,{time:player.currentTime});
  if(typeof previewDissolveError!=='undefined')previewDissolveError=null;
  if(typeof previewDissolve!=='undefined'&&previewDissolve){previewDissolve.frames.forEach(f=>f.close());previewDissolve=null;}
  let painted=true;
  if(c){if(typeof applyClipAudioOutput==='function')applyClipAudioOutput(c);else{player.volume=c.volume;player.muted=c.volume===0;}if(player.currentTime<c.start||player.currentTime>c.end){player.pause();player.currentTime=c.start;}painted=paint();}
  sync();return painted;
}
// Audio edits leave every visual field unchanged. Preserve the already
// rendered paused frame instead of reseeking/reloading a native decoder:
// WebKit may lose the drawable surface during such unnecessary reloads.
// Identity checks are deliberately conservative; visual changes still
// follow the normal render path, even if their values happen to be equal.
function canRetainAudioPreview85(next,id){
  const before=project(),clip=current();
  if(!clip||id!==selected||loading||!previewReady||sequenceRun||Object.hasOwn(clip,'advancedGrade')||clip.visualEffects?.dissolve||clip.textCues||clip.visualLayers)return false;
  const sameFields=(a,b,except)=>Reflect.ownKeys(a).every(k=>except.includes(k)||Object.is(a[k],b[k]))&&Reflect.ownKeys(b).every(k=>except.includes(k)||Object.is(a[k],b[k]));
  if(!sameFields(before,next,['clips','audioTracks'])||before.clips.length!==next.clips.length||
     !before.clips.every((c,i)=>c===next.clips[i]||sameFields(c,next.clips[i],['audio','volume'])))return false;
  if(typeof player==='undefined'||typeof canvas==='undefined'||typeof document==='undefined'||typeof lastPaintedPreviewTime85==='undefined')return false;
  return !document.hidden&&canvas.hidden===false&&player.paused===true&&!player.seeking&&player.readyState>=2&&
    player.src===sources.get(clip.source.id)?.url&&previewFrameOwner===before&&Number.isFinite(lastPaintedPreviewTime85)&&
    Math.abs(player.currentTime-lastPaintedPreviewTime85)<=.05&&player.currentTime>=clip.start&&player.currentTime<=clip.end&&
    !(typeof textLayerDrag!=='undefined'&&textLayerDrag)&&!(typeof visualLayerDrag!=='undefined'&&visualLayerDrag);
}
function refreshRetainedAudioPreview85(){
  previewFrameOwner=project();
  applyClipAudioOutput(current());updateClock();sync();
  status('Selected: '+current().source.name+' · '+current().source.width+' × '+current().source.height);
}
function edit(patch){if(!current()||busy()||loading||!previewReady)return;try{commit(editClip(project(),selected,patch));}catch(e){status(errorText(e));sync();}}
$('files').onchange=async()=>{
  const files=Array.from($('files').files||[]);$('files').value='';
  if(!files.length||busy())return;
  previewStop();previewAbort?.abort();loading=false;previewReady=false;
  const controller=new AbortController();importAbort=controller;const token=generation;
  sync();let next=project(),last=null,ok=0,attempted=0,failures=[];
  if($('importProgress')){$('importProgress').max=files.length;$('importProgress').value=0;}
  if($('cancelImport'))$('cancelImport').disabled=false;
  status('Importing '+files.length+' local video(s)…');
  for(const file of files){
    if(controller.signal.aborted)break;
    const player93=()=>{const v=document.createElement('video');v.playsInline=true;v.preload='metadata';return v;};
    let probe=player93(),url=null;
    try{
      const id=uuid(),clipId=uuid();
      if(sources.has(id))throw new Error('Source ID collision. Please retry this file.');
      validateFileSize(file.size);
      const type=mediaFileType(file);if(!['video/mp4','video/quicktime','video/webm','video/x-m4v','video/m4v'].includes(type))throw new Error('Unsupported video type.');
      // Import metadata can be slow for huge local files; the cancel control
      // is the escape hatch instead of an arbitrary deadline. Stale HTML
      // without the cancel control retains the original timeout.
      // Safari's player sometimes never answers. Two more players get a try, and
      // the last one has no deadline, so a slow file still opens.
      url=URL.createObjectURL(file);
      for(const limit of $('cancelImport')?[8000,12000,null]:[12000]){
        try{await loadVideo(probe,url,controller.signal,limit);break;}
        catch(e){if(controller.signal.aborted||limit===null||!$('cancelImport')||!/did not become ready/.test(errorText(e)))throw e;unload(probe);probe=player93();status('Opening '+file.name+' takes longer than usual. Trying again…');}
      }
      const meta=validateSource({id,name:file.name,type,size:file.size,duration:probe.duration,width:probe.videoWidth,height:probe.videoHeight});
      const updated=editorCore.addClipFitted98(next,meta,clipId);signalCheck(controller.signal);
      sources.set(id,{file,url});url=null;next=updated;last=clipId;ok++;
    }catch(e){if(!controller.signal.aborted)failures.push(errorText(e));}
    finally{
      unload(probe);if(url)URL.revokeObjectURL(url);attempted++;
      if(token===generation&&$('importProgress'))$('importProgress').value=attempted;
    }
  }
  // Clearing the project takes precedence over cancellation; never revive
  // old provisional imports into a new generation.
  if(token!==generation||importAbort!==controller)return;
  importAbort=null;
  const cancelled=controller.signal.aborted;
  const message=(cancelled?'Import cancelled. ':'')+ok+(ok===1?' clip':' clips')+' added.'+
    (failures.length?' '+failures.length+' rejected: '+failures[0]:'');
  if(ok){const opened=await commit(next,last,true);if(token===generation&&!busy()&&selected===last)status(message+(opened===false?' Preview unavailable: '+$('status').textContent:''));}
  else{await choose(selected);if(token===generation&&!busy())status(cancelled?'Import cancelled. Existing project unchanged.':failures[0]||'No video opened.');}
};
$('cancelImport')?.addEventListener('click',()=>{
  if(!importAbort)return;
  $('cancelImport').disabled=true;status('Cancelling remaining imports…');importAbort.abort();
});
async function playCurrent(run=null){
  if(busy()||loading||!previewReady||!current()||document.hidden||(run&&sequenceRun!==run))return false;
  if(typeof previewDissolveError!=='undefined'&&previewDissolveError){status('Playback held: '+previewDissolveError+' Remove the dissolve or select the clip again.');return false;}
  if(typeof waveJob!=='undefined'&&waveJob)resetWaveform(audioUI(),'Waveform inspection cancelled for playback.');
  sequenceCompleted=false;syncProjectTransport();
  const c=current(),controller=previewAbort,nonce=++playNonce;
  const active=()=>nonce===playNonce&&controller===previewAbort&&!controller?.signal.aborted&&c.id===selected&&!busy()&&!document.hidden&&(!run||sequenceRun===run);
  const audioReady=typeof primeAudioPreview==='function'?(run?.audioReady??primeAudioPreview()):null;
  try{
    if(audioReady&&!await audioReady)throw new Error('Audio mixing is unavailable in this browser.');
    if(player.currentTime<c.start||player.currentTime>=c.end-.01)await seekVideo(player,c.start,controller?.signal);
    if(!active())return false;applyPreviewRate(clipSpeed(c));await player.play();
    if(!active()){if(nonce===playNonce||document.hidden||!previewReady)player.pause();return false;}
    if(player.playbackRate!==clipSpeed(c))throw new Error('This browser cannot preview the selected speed.');
    if(typeof syncAudioPreview==='function'&&!syncAudioPreview())return false;
    if(typeof syncAudioUI==='function')syncAudioUI();
    setButtonText88($('play'),'Pause');if(typeof syncPreviewQuality66==='function')syncPreviewQuality66();if(typeof picture93!=='undefined'){picture93.fresh=true;picture93.grace=4;previewFrameOwner=null;}frame=requestAnimationFrame(tick);return true;
  }catch(e){if(active()){previewStop();status(errorText(e));}return false;}
}
async function playSequencePart(run,segment){
  if(sequenceRun!==run||run.project!==project()||document.hidden||busy())return;
  const ready=await choose(segment.clipId,{time:segment.sourceStart,run});
  if(sequenceRun!==run)return;
  if(!ready||document.hidden){const why=$('status').textContent;previewStop();status(/^Your phone no longer/.test(why)?why:'Project preview stopped. Check the selected clip and retry.');return;}
  run.transitioning=false;
  const playing=await playCurrent(run);
  if(!playing&&sequenceRun===run){previewStop();status((typeof previewDissolveError!=='undefined'&&previewDissolveError)?'Project preview stopped: '+previewDissolveError:'Project preview stopped. Tap Play to retry the selected clip.');}
}
$('play').onclick=()=>{
  if(sequenceRun||!player.paused){previewStop();return;}
  void playCurrent();
};
$('playProject')?.addEventListener('click',()=>{
  if(sequenceRun){previewStop();return;}
  if(busy()||loading||document.hidden)return;
  const first=timeline().segments[0];if(!first)return;
  previewStop();const run={project:project(),transitioning:true};if(typeof primeAudioPreview==='function')run.audioReady=primeAudioPreview();sequenceRun=run;syncProjectTransport();
  void playSequencePart(run,first);
});
$('projectSeek')?.addEventListener('input',()=>{
  if(busy()||loading)return;
  const seek=$('projectSeek'),value=seek.value;
  if(typeof resetVisualScrub==='function')resetVisualScrub();
  if(sequenceRun||!player.paused||sequenceCompleted)previewStop();
  seek.value=value;
  if($('projectTime'))$('projectTime').textContent=stamp(Number(value))+' / '+stamp(timeline().duration);
  if(typeof syncVisualTimeline==='function')syncVisualTimeline(timeline(),Number(value));
});
$('projectSeek')?.addEventListener('change',()=>{
  if(busy()||loading)return;
  try{
    const t=timeline(),position=locateTimelineTime(t,Number($('projectSeek').value));
    if(position)void choose(position.segment.clipId,{time:position.sourceTime});
  }catch(e){status(errorText(e));syncProjectTransport();}
});
$('seek').oninput=()=>{if(!current()||busy()||loading||!previewReady)return;previewStop();player.currentTime=Number($('seek').value);};
player.addEventListener('pause',()=>{if(player.paused){stopIndependentAudio();syncAudioUI();syncVisualLayerUI();}});
const jump93={id:0,shown:null,before:null,to:null,out:0,away:false,owed:false,tries:0,timer:null,last:null};
player.addEventListener('seeking',()=>{if(jump93.to===null)visualLayerDrag=null;stopIndependentAudio();});
// Safari can say that a jump is done before it hands over the new picture. Drawn
// only then, the preview would keep showing the old moment: draw again when the
// picture is really there. Now and then it never comes, or comes from the wrong
// moment, and only a real jump away and back brings the right one.
player.addEventListener('seeking',()=>{
  const x=jump93,own=x.to!==null&&Math.abs(player.currentTime-(x.away?x.out:x.to))<.001;
  clearTimeout(x.timer);clearTimeout(x.last);if(!own){x.to=null;x.away=false;x.tries=0;}x.shown=null;
  if(typeof player.requestVideoFrameCallback!=='function'||!player.paused)return;
  const id=++x.id;player.requestVideoFrameCallback((now,info)=>{
    if(id!==x.id)return;x.shown=info.mediaTime;
    if(x.away||!restJump93())return;
    if(x.to!==null){clearTimeout(x.timer);x.timer=setTimeout(checkJump93,150);return;}
    x.owed=false;paint();
  });
});
player.addEventListener('seeked',()=>{
  const x=jump93;if(x.away){x.away=false;player.currentTime=x.to;return;}
  clearTimeout(x.timer);if(!player.paused||typeof player.webkitSetPresentationMode!=='function'){
    paint();
    // Chrome does not report every new picture. Without a report, look once more.
    if(player.paused&&x.shown===null)x.timer=setTimeout(()=>{if(x.shown===null&&restJump93())paint();},600);
    return;
  }
  // Never an empty picture over a good one: a really black one comes with its report.
  // Nor the picture of the detour: it can still stand for a moment after the way
  // back, even when the right one was already reported.
  const early=x.shown!==null;
  x.owed=x.to!==null||!early&&restJump93()&&glow93(player)<=2&&glow93(canvas)>4;if(!x.owed){paint();x.owed=early;}
  x.timer=setTimeout(checkJump93,early?150:600);
});
function restJump93(){return player.paused&&!player.seeking&&player.readyState>=2&&previewReady&&!loading&&!busy()&&!sequenceRun&&!document.hidden;}
function checkJump93(wait=0){
  const x=jump93,done=()=>{x.to=null;if(x.owed){x.owed=false;if(player.paused&&!player.seeking)paint();}
    // The detour's picture can outlast the report of the right one.
    if(x.tries)x.last=setTimeout(()=>{if(restJump93())paint();},400);};if(loading&&wait<20){x.timer=setTimeout(checkJump93,300,wait+1);return;}
  if(!restJump93()||typeof player.requestVideoFrameCallback!=='function'){done();return;}
  // By now the picture of the detour is gone, reported or not.
  if(x.owed&&x.tries&&glow93(player)>2){x.owed=false;paint();}
  const off=x.shown===null?Infinity:Math.abs(x.shown-player.currentTime);
  // Few pictures a second: the same answer twice is the right picture.
  if(off<=.05||x.tries&&off<.5&&x.shown===x.before){done();return;}
  if(x.tries>=3){done();return;}
  x.before=x.shown;x.tries++;x.to=player.currentTime;x.out=x.to>=.5?x.to-.5:Math.min(x.to+.5,player.duration||x.to);
  if(Math.abs(x.out-x.to)<.05){done();return;}x.away=true;player.currentTime=x.out;
}
// Whoever acts in that moment acts at the right time: back at once.
for(const type of ['pointerdown','keydown','click'])window.addEventListener(type,()=>{const x=jump93;clearTimeout(x.timer);if(x.away){x.away=false;player.currentTime=x.to;}},true);
player.addEventListener('ended',finishClip);
player.addEventListener('loadeddata',()=>{if(!loading&&previewReady&&current())paint();});
player.addEventListener('play',()=>{visualLayerDrag=null;syncVisualLayerUI();});
// Every browser canvas, and so every export here, has normal range. Say so when
// a clip in the project is HDR; the answer is kept with the opened file.
const hdr93=new WeakMap();
function syncHdr93(p){
  const note=$('hdrNote93');if(!note)return;const names=new Set();
  for(const c of p.clips){
    const src=sources.get(c.source.id);if(!src?.file)continue;
    if(!hdr93.has(src)){hdr93.set(src,null);void editorCore.videoHdr93(src.file).then(kind=>{if(kind){hdr93.set(src,kind);syncHdr93(project());}});}
    else if(hdr93.get(src))names.add(c.source.name);
  }
  note.hidden=!names.size;const list=[...names],text=!list.length?'':(list.length===1?list[0]+' is an HDR video.':list.length+' of your videos are HDR.')+' The edited video is saved in standard range, so very bright parts can look different. Your original is not changed.';if(note.textContent!==text)note.textContent=text;
}
// Framing of the selected clip. Moving a slider shows the result at once and is
// one undo step when it is let go.
const FRAME_CONTROLS93=['framingX93','framingY93','framingZoom93'];
let framingDraft93=null;
const framingFrom93=()=>{
  const mode=$('framingMode93').value,x=Number($('framingX93').value)/100,y=Number($('framingY93').value)/100;
  if(mode==='color'||mode==='gradient')return {mode,color:$('backColor130').value,...(mode==='gradient'?{color2:$('backColor2130').value}:{})};
  return mode==='fit'?null:mode==='blur'||mode==='enlarge'?{mode}:mode==='fill'?{mode,x,y}:{mode,x,y,zoom:Number($('framingZoom93').value)/100};
};
function syncFraming93(block){
  const mode=$('framingMode93');if(!mode)return;const c=current(),f=framingDraft93??c?.framing??{mode:'fit'};
  $('framingPanel93').hidden=!c;mode.value=f.mode;$('framingX93').value=String(Math.round((f.x??.5)*100));$('framingY93').value=String(Math.round((f.y??.5)*100));$('framingZoom93').value=String(Math.round((f.zoom??1.5)*100));
  const moves=f.mode==='fill'||f.mode==='crop';for(const id of FRAME_CONTROLS93){const row=$(id).closest('label');row.hidden=!moves||id==='framingZoom93'&&f.mode!=='crop';$(id).disabled=block||row.hidden;}
  if($('backColor130')){
    const one=f.mode==='color',two=f.mode==='gradient';if(f.color)$('backColor130').value=f.color;if(f.color2)$('backColor2130').value=f.color2;
    $('backColours130').hidden=!one&&!two;$('backColor2130').closest('label').hidden=!two;$('backColor130').disabled=block||!one&&!two;$('backColor2130').disabled=block||!two;
    for(const b of $('backTiles130').children){const [a,z]=b.dataset.back.split(' ');b.disabled=block||!one&&!two;b.style.background=two?'linear-gradient('+a+','+z+')':a;b.setAttribute('aria-pressed',String(f.color===a&&(one||f.color2===z)));}
  }
  const held=!!c?.reframeKeys;mode.disabled=block||held;$('framingAll93').disabled=block||held||project().clips.length<2;
  for(const id of ['turnLeft93','turnRight93','flipAcross93','flipDown93','reverseClip93','freeze117','freezeSeconds117'])if($(id))$(id).disabled=block;
  $('framingHint93').textContent=held?'Smart crop is following the subject here. Remove it to choose the framing yourself.':f.mode==='fit'?'The whole picture, with black where it does not fill the shape. A small video keeps its size.':f.mode==='enlarge'?'The whole picture. A small video is made larger until it reaches the edges, and looks a little softer.':f.mode==='fill'?'Fills the shape. The edges are cut off.':f.mode==='blur'?'The whole picture in front of a soft copy of itself.':f.mode==='color'||f.mode==='gradient'?'The whole picture in front of your colours. They show where the video does not fill the shape.':'Closer in. Choose which part stays.';
}
function applyFraming93(ids,framing,same=''){
  if(busy()||loading||!current())return;
  try{framingDraft93=null;const next=editorCore.setFraming93(project(),ids,framing);if(next!==project()){previewStop();if(commit(next)!==false&&same)status('Used on every clip.');}else{sync();if(same)status(same);}}
  catch(e){status(errorText(e));sync();}
}
$('framingMode93')?.addEventListener('change',()=>applyFraming93(current()?.id,framingFrom93()));
for(const [id,action] of [['turnLeft93','left'],['turnRight93','right'],['flipAcross93','flip-across'],['flipDown93','flip-down']])$(id)?.addEventListener('click',()=>{
  if(busy()||loading||!current())return;
  try{const next=editorCore.turnClip93(project(),current().id,action);if(next!==project()){previewStop();commit(next);}}catch(e){status(errorText(e));}
});
$('framingAll93')?.addEventListener('click',()=>applyFraming93(project().clips.filter(c=>!c.reframeKeys).map(c=>c.id),framingFrom93(),'Every clip has this already.'));
for(const id of FRAME_CONTROLS93){
  $(id)?.addEventListener('input',()=>{if(busy()||loading||!current())return;framingDraft93=framingFrom93();if(player.paused)paint();});
  $(id)?.addEventListener('change',()=>applyFraming93(current()?.id,framingFrom93()));
}
for(const id of ['backColor130','backColor2130']){
  $(id)?.addEventListener('input',()=>{if(busy()||loading||!current())return;framingDraft93=framingFrom93();if(player.paused)paint();});
  $(id)?.addEventListener('change',()=>applyFraming93(current()?.id,framingFrom93()));
}
for(const b of $('backTiles130')?.children??[])b.addEventListener('click',()=>{const [a,z]=b.dataset.back.split(' ');$('backColor130').value=a;$('backColor2130').value=z;applyFraming93(current()?.id,framingFrom93());});
$('customShape93')?.addEventListener('click',()=>{
  if(busy()||loading||!project().clips.length)return;
  try{const next=setProjectAspect(project(),Number($('customWidth93').value)+':'+Number($('customHeight93').value));if(next!==project()){previewStop();commit(next);}}
  catch{status('Use whole numbers from 1 to 32, and no shape narrower than 1:3 or wider than 3:1.');}
});
$('projectAspect')?.addEventListener('change',()=>{
  if(busy()||loading||!project().clips.length)return;
  if($('projectAspect').value==='custom')return;
  try{const next=setProjectAspect(project(),$('projectAspect').value);if(next!==project()){previewStop();commit(next);}}
  catch(e){status(errorText(e));sync();}
});
$('clipSpeed')?.addEventListener('change',()=>{
  const c=current();if(!c||busy()||loading||!previewReady)return;
  previewStop();
  try{
    const speed=Number($('clipSpeed').value),next=editClip(project(),selected,{speed});
    applyPreviewRate(speed);commit(next);
  }catch(e){try{applyPreviewRate(clipSpeed(c));}catch{}status(errorText(e));sync();}
});
$('trim').onclick=()=>{if($('start').value===''||$('end').value===''){status('Enter start and end times.');return;}previewStop();edit({start:Number($('start').value),end:Number($('end').value)});};
$('volume').onchange=()=>edit({volume:Number($('volume').value)/100});
$('title').onchange=()=>edit({title:$('title').value});
for(const key of [...BASIC_KEYS,...TONE_KEYS])bindSlider108(key);
$('neutral').onclick=()=>edit({grade:Object.fromEntries(BASIC_KEYS.map(k=>[k,0]))});
$('neutralTone').onclick=()=>edit({grade:Object.fromEntries(TONE_KEYS.map(k=>[k,NEUTRAL[k]]))});
$('split').onclick=()=>{if(!current()||busy()||loading||!previewReady)return;try{previewStop();commit(splitClip(project(),selected,player.currentTime,uuid()),selected,true);}catch(e){status(errorText(e));}};
for(const [id,delta] of [['earlier',-1],['later',1]])$(id).onclick=()=>{if(!busy()&&current())commit(moveClip(project(),selected,delta));};
$('remove').onclick=()=>{if(current()&&!busy())commit(removeClip(project(),selected),null,true);};
function browseHistory(delta){
  if(busy()||cursor+delta<0||cursor+delta>=history.length)return;
  const next=history[cursor+delta],id=next.clips.some(c=>c.id===selected)?selected:next.clips[0]?.id??null;
  const retainAudioPreview=canRetainAudioPreview85(next,id);
  discardDraftDownload();invalidateAutoEdit('Project history changed. Analyze again.');
  if(retainAudioPreview){previewStop();discardResult();cursor+=delta;refreshRetainedAudioPreview85();return;}
  // The moment on screen stays, as after any other change, while it is the same video.
  const before=current(),after=next.clips.find(c=>c.id===id),time=typeof player!=='undefined'&&before&&after&&before.id===id&&before.source.id===after.source.id&&Number.isFinite(player.currentTime)?player.currentTime:null;
  cursor+=delta;void choose(id,{time});
}
$('undo').onclick=()=>browseHistory(-1);$('redo').onclick=()=>browseHistory(1);
$('clearHistory')?.addEventListener('click',()=>{
  if(busy()||loading||history.length<=1)return;
  if(!confirm('Clear undo and redo history? The current project and original files will remain unchanged.'))return;
  invalidateAutoEdit('Edit history cleared. Analyze again.');history=[project()];cursor=0;pruneSources();sync();
  status('Undo and redo history cleared. Current project preserved.');
});
function clear(event){
  copiedCorrection109=null;
  if(typeof suspendRecovery63==='function')suspendRecovery63(event?.type==='pagehide');
  if(typeof releaseAutosave90==='function')releaseAutosave90(event?.type==='pagehide');
  if(typeof editorCore!=='undefined')editorCore.clearDecodedCaches64?.();
  if(typeof duplicateReview61!=='undefined')duplicateReview61=null;
  if(typeof clearExportQueue51==='function')clearExportQueue51();
  if(typeof autoColorOwner50!=='undefined')autoColorOwner50=null;
  if(typeof reference49!=='undefined'){reference49=null;colorOwner49=null;selectedColor49=null;}
  if(typeof colorGpu49!=='undefined'){if(colorGpu49){colorGpu49.gl.getExtension('WEBGL_lose_context')?.loseContext();colorGpu49=null;}colorGpuFailed49=false;colorBackend49='Not used';}
  if(typeof scopeScratch47!=='undefined'&&scopeScratch47){scopeScratch47.width=scopeScratch47.height=1;scopeScratch47=null;colorReference47=null;}
  if(typeof releaseEffectsRender==='function')releaseEffectsRender();if(typeof effectsAnalysis!=='undefined')effectsAnalysis=null;
  if(typeof translationCheck!=='undefined'){translationCheck?.abort();translationCheck=null;}
  if(typeof previewDissolve!=='undefined'){previewDissolve?.frames.forEach(f=>f.close());previewDissolve=null;previewDissolveError=null;}
  cancelDraft('Draft operation discarded.');discardDraftDownload();interruptAutoEdit('Project discarded.');generation++;if(typeof releaseExportWake66==='function'&&typeof exportWakeLease66!=='undefined')releaseExportWake66(exportWakeLease66);previewAbort?.abort();importAbort?.abort();exportAbort?.abort();previewAbort=importAbort=exportAbort=null;
  previewStop();if(typeof resetWaveform==='function')resetWaveform(audioUI());unload(player);for(const s of sources.values()){URL.revokeObjectURL(s.url);s.bitmap?.close();s.frames?.forEach(f=>f.close());}sources.clear();
  if(typeof audioWaveCache!=='undefined'){audioWaveCache.clear();audioWaveRevision++;}
  history=[newProject()];cursor=0;selected=null;loading=false;previewReady=false;lastPaintedPreviewTime85=null;previewFrameOwner=previewFrameSize=null;discardResult();canvas.width=640;canvas.height=360;
  $('export-panel').hidden=true;$('files').value='';$('time').textContent='0:00 / 0:00';sync();status('Project discarded. Original files are untouched.');
}
$('clear').onclick=()=>{if((!sources.size&&!draftJob)||confirm('Discard the temporary project and its saved copy on this device? Other saved projects and original files will not be changed.'))clear();};
// A call, a locked screen or another app hides the page. An exact render waits
// at the picture it had reached; a real-time recording starts again. If the
// phone took the encoder away meanwhile, the exact render starts again too.
let exportKeeps92=false,exportExact92=false,exportLeft92=false;
function pageVisible92(signal){
  return document.hidden?new Promise((resolve,reject)=>{
    const done=()=>{if(document.hidden&&!signal.aborted)return;document.removeEventListener('visibilitychange',done);signal.removeEventListener('abort',done);signal.aborted?reject(aborted()):resolve();};
    document.addEventListener('visibilitychange',done);signal.addEventListener('abort',done);
  }):Promise.resolve();
}
// The next message would replace the reason within a blink: it repeats it.
let exportAgain93=false;
async function exportThroughBreaks92(p,plan,mime,signal,onProgress){
  exportKeeps92=true;let wake=null;
  try{
    for(let restarts=0;;restarts++){
      const attempt=new AbortController(),cancel=()=>attempt.abort();exportLeft92=false;
      const moved=()=>{
        if(document.hidden){exportLeft92=true;if(!exportExact92)attempt.abort();}
        else{if(typeof releaseExportWake66==='function')releaseExportWake66(wake);wake=typeof requestExportWake66==='function'?requestExportWake66():null;if(exportExact92)status('Export continues where it stopped. Keep this page open.');}
      };
      signal.addEventListener('abort',cancel,{once:true});if(signal.aborted)cancel();document.addEventListener('visibilitychange',moved);
      try{return await renderExport82(p,plan,mime,attempt.signal,onProgress);}
      catch(error){if(signal.aborted||!exportLeft92||restarts>=5)throw error;}
      finally{signal.removeEventListener('abort',cancel);document.removeEventListener('visibilitychange',moved);}
      await pageVisible92(signal);signalCheck(signal);onProgress?.(0);
      exportAgain93=true;status('The page was left, so the export starts again. Your edit is safe. Keep this page open.');
    }
  }finally{exportKeeps92=exportAgain93=false;if(typeof releaseExportWake66==='function')releaseExportWake66(wake);}
}
// Closing the page would lose a running export.
window.addEventListener('beforeunload',event=>{if(exportKeeps92){event.preventDefault();event.returnValue='';}});
window.addEventListener('pagehide',clear);
document.addEventListener('visibilitychange',()=>{if(document.hidden){sliderVisibility108();if(typeof releaseExportWake66==='function'&&typeof exportWakeLease66!=='undefined')releaseExportWake66(exportWakeLease66);if(typeof flushRecovery63==='function')void flushRecovery63();if(typeof flushAutosave90==='function')void flushAutosave90();if(typeof effectsJob!=='undefined')effectsJob?.abort();if(typeof smartJob!=='undefined')smartJob?.abort();if(typeof transcriptJob!=='undefined')transcriptJob?.abort();if(typeof translationCheck!=='undefined'){translationCheck?.abort();translationCheck=null;}if(typeof captionRecognitionJob!=='undefined')captionRecognitionJob?.abort();if(typeof cancelSubtitleTrim==='function')cancelSubtitleTrim();previewStop();if(!(typeof exportKeeps92!=='undefined'&&exportKeeps92))exportAbort?.abort();if(analysisAbort||autoEditResult)interruptAutoEdit('Auto Edit cleared when page was hidden. Analyze again.');}else sliderVisibility108();if(typeof syncExportAvailability68==='function')syncExportAvailability68();syncAutoEdit();syncAdvancedUI();syncTimelineEdits();if(typeof syncProjectTransport==='function')syncProjectTransport();if(typeof syncAudioUI==='function')syncAudioUI();if(typeof syncVisualLayerUI==='function')syncVisualLayerUI();if(typeof syncTranscriptUI==='function')syncTranscriptUI();if(typeof syncSmartUI==='function')syncSmartUI();if(typeof syncEffectsUI==='function')syncEffectsUI();});

// Real-time recording is not an offline renderer: fail closed on material
// gaps or decoder interruptions instead of exporting a stretched/frozen frame.
const RECORD_END_EPSILON=.005, RECORD_MAX_FRAME_GAP=.25, RECORD_MAX_LAG87=1, RECORD_MAX_START88=5;
// Native playback is the clock for the real-time recorder. For changed
// rates require a readable, enabled pitch-preservation capability as well.
// This is a capability check, not evidence of output pitch or fidelity.
function recordingPitchProperty(video){
  return 'preservesPitch' in video?'preservesPitch':('webkitPreservesPitch' in video?'webkitPreservesPitch':null);
}
function verifyRecordingRate(video,speed){
  if(video.playbackRate!==speed)throw new Error('Playback speed changed during export. No file was saved.');
  if(speed!==1){const property=recordingPitchProperty(video);
    if(!property||video[property]!==true)throw new Error('Pitch preservation is unavailable during export. No file was saved.');
  }
}
function applyRecordingRate(video,speed){
  if(speed!==1){const property=recordingPitchProperty(video);
    if(!property)throw new Error('Pitch preservation is unavailable during export. No file was saved.');
    video[property]=true;
  }
  video.playbackRate=speed;verifyRecordingRate(video,speed);
}
function verifyRecordingStart(video,plan){
  const c=plan.clip,source=c.source;
  if(!Number.isFinite(video.duration)||video.duration+RECORD_END_EPSILON<c.end||
     video.videoWidth!==source.width||video.videoHeight!==source.height)
    throw new Error('Source metadata changed or the trim is unavailable. No file was saved.');
  if(!Number.isFinite(video.currentTime)||Math.abs(video.currentTime-c.start)>RECORD_END_EPSILON*Math.min(1,plan.speed)||
     video.ended||video.seeking||video.readyState<3)
    throw new Error('The first trimmed frame could not be decoded. No file was saved.');
}
function recordingPosition(video,plan,lastTime){
  const time=video.currentTime,end=plan.clip.end,speed=plan.speed;
  const epsilon=RECORD_END_EPSILON*Math.min(1,speed);
  verifyRecordingRate(video,speed);
  if(!Number.isFinite(time)||video.seeking||time<lastTime-epsilon||
     time<plan.clip.start-epsilon||(time-lastTime)/speed>RECORD_MAX_FRAME_GAP+1e-9)
    throw Object.assign(new Error('Playback time jumped during export (position '+time.toFixed(3)+' s, previous '+lastTime.toFixed(3)+' s, speed '+speed+', seeking '+video.seeking+', ready '+video.readyState+'). No file was saved.'),{realtimeTiming:!video.seeking&&time>=lastTime-epsilon});
  if(video.ended&&time<end-epsilon)
    throw new Error('Source ended before the selected trim. No file was saved.');
  const complete=time>=end||(video.ended&&time>=end-epsilon);
  // Same fault as the 'waiting' event, whichever is noticed first.
  if(!complete&&(video.paused||video.readyState<2))
    throw Object.assign(new Error('Decoded playback was interrupted. No file was saved.'),{realtimeTiming:true});
  return {time,complete};
}
// Queue the actual encoder transition, not merely its synchronous state change.
// Loading waits for actual pause; drawing waits for actual resume. A bounded
// initial source position is checked before and after starting capture.
function recorderTransition(recorder,event,state,signal){
  return new Promise((resolve,reject)=>{
    let timer,done=false;
    const finish=e=>{
      if(done)return;done=true;clearTimeout(timer);
      recorder.removeEventListener(event,ready);recorder.removeEventListener('error',fault);recorder.removeEventListener('stop',fault);
      signal.removeEventListener('abort',cancel);e?reject(e):resolve();
    };
    const ready=()=>finish(recorder.state===state?null:new Error('Encoder transition failed.'));
    const fault=()=>finish(new Error('Encoder stopped during a clip transition.'));
    const cancel=()=>finish(aborted());
    try{
      signalCheck(signal);recorder.addEventListener(event,ready,{once:true});
      recorder.addEventListener('error',fault,{once:true});recorder.addEventListener('stop',fault,{once:true});
      signal.addEventListener('abort',cancel,{once:true});
      timer=setTimeout(()=>finish(new Error('Encoder transition timed out.')),5000);
      recorder[event]();
    }catch(e){finish(e);}
  });
}
// Offline local mix: fail if a required source cannot be decoded. The
// recorder still verifies video timing and never publishes a partial file.
async function prepareExportAudio(plan,signal){
  return localExportAudioWork(inner=>renderExportAudio(plan,inner),signal);
}
async function decodeSource88(file,source,context,signal){
  const {longAudio86}=await import('./video-offline-export.mjs'),rate=48000,duration=Math.ceil(source.duration*30)/30;
  if(!(duration>0&&duration<=editorCore.AUDIO_EXPORT_LIMITS.sourceSeconds+.1))throw new Error('Audio source exceeds the supported range.');
  const clip={source,start:0,end:duration,volume:1};
  const pcm=await longAudio86({duration,fps:30,segments:[{clip,speed:1,projectStart:0,projectEnd:duration}]},()=>file,{signal});
  const buffer=context.createBuffer(2,pcm.length,rate);
  for(let at=0;at<pcm.length;at+=rate){const block=await pcm.read(at,Math.min(rate,pcm.length-at));signalCheck(signal);for(let c=0;c<2;c++)buffer.copyToChannel(block[c],c,at);}
  return buffer;
}
// One sound at its changed speed and original pitch, trimmed to its own length.
// A video clip's sound is read in blocks, so a large phone clip is not decoded
// whole. Anything else is decoded first, within the usual limits.
async function speedAudio92(t,context,signal,decode,heard=Infinity,small=false){
  const {longAudio86,stretch88}=await import('./video-offline-export.mjs'),rate=48000,duration=editorCore.audioTrackDuration(t),total=Math.round(Math.min(duration,heard)*rate);
  let read=null;
  if(t.nativeClip||t.kind==='detached')try{
    const file=sources.get(t.source.id)?.file;if(!file||file.size!==t.source.size)throw new Error('Audio source is missing or changed.');
    const pcm=await longAudio86({duration,fps:rate,segments:[{clip:{source:t.source,start:t.start,end:t.end,volume:1},speed:t.speed,projectStart:0,projectEnd:duration}]},()=>file,{signal});read=(at,n)=>pcm.read(at,n);
  }catch(error){signalCheck(signal);const l=editorCore.AUDIO_EXPORT_LIMITS;if(t.source.size>l.sourceBytes||t.source.duration>l.sourceSeconds)throw error;}
  if(!read){
    const buffer=await decode(),first=Math.round(t.start*rate),span=Math.round((t.end-t.start)*rate),planes=[0,1].map(c=>buffer.getChannelData(Math.min(c,buffer.numberOfChannels-1)));
    if(buffer.sampleRate!==rate||buffer.duration+.05<t.end)throw new Error('Audio source is shorter than the saved range.');
    const pull=small?kept143(planes,first,Math.min(span,Math.ceil(total*t.speed)+rate)):async(from,n)=>planes.map(p=>{const out=new Float32Array(n),lo=Math.max(0,first+from),hi=Math.min(p.length,first+from+n);if(hi>lo)out.set(p.subarray(lo,hi),lo-first-from);return out;});
    read=t.speed===1?pull:stretch88(pull,span,t.speed);
  }
  if(small)return {total,read};
  const out=context.createBuffer(2,Math.max(1,total),rate);
  for(let at=0;at<total;at+=rate){const block=await read(at,Math.min(rate,total-at));signalCheck(signal);for(let c=0;c<2;c++)out.copyToChannel(block[c],c,at);}
  return out;
}
async function decodeExport143(t,offline,decoded,signal,includeNative,exact){
    let buffer=decoded.get(t.source.id);if(!buffer){
      const src=sources.get(t.source.id),file=src?.file;
      if(!file||file.size!==t.source.size)throw new Error('Audio source is missing or changed.');
      const bytes=await file.arrayBuffer();signalCheck(signal);
      // WebKit may refuse the sound of an iPhone .mov here. Read it from the
      // file's own index instead; anything it cannot place exactly is refused.
      try{buffer=await offline.decodeAudioData(bytes);}catch{try{if(!includeNative||!t.nativeClip)throw new Error('Unsupported audio.');buffer=await decodeSource88(file,t.source,offline,signal);}catch{signalCheck(signal);throw new Error('Audio export could not decode '+t.source.name+(includeNative&&t.nativeClip?'. If this footage has no audio, mute the clip and retry, or use real-time export.':'.')+' No file was saved.');}}
      signalCheck(signal);
      if(buffer.duration>(exact&&t.kind==='audio'?editorCore.SONG114_LIMITS:editorCore.AUDIO_EXPORT_LIMITS).sourceSeconds+.1||buffer.numberOfChannels>2)
        throw new Error('Audio source exceeds the supported stereo decode range.');
      decoded.set(t.source.id,buffer);
    }return buffer;
}
// W148: a block of sound that nobody reads any more goes back at once. Left to the
// browser, hundreds of megabytes of them wait while the pictures are made.
function drop148(planes){for(const p of planes??[])try{p.buffer.transfer?.(0);}catch{}}
// W142: the used part of a decoded sound in half the memory, 16 bits a sample.
function kept143(planes,first,span){
  const kept=planes.map((p,c)=>{
    if(c&&p===planes[0])return null;
    const from=Math.max(0,first),to=Math.min(p.length,first+span);let top=1;for(let i=from;i<to;i++){const v=Math.abs(p[i]);if(v>top)top=v;}
    const k=32767/top,data=new Int16Array(Math.max(0,to-from));for(let i=from;i<to;i++)data[i-from]=Math.round(p[i]*k);return {data,k:1/k,shift:from-first};
  });
  const read=async(from,n)=>{const out=kept.map(q=>{if(!q)return null;const a=new Float32Array(n),lo=Math.max(0,from-q.shift),hi=Math.min(q.data.length,from-q.shift+n);for(let i=lo;i<hi;i++)a[i-(from-q.shift)]=q.data[i]*q.k;return a;});if(!out[1])out[1]=out[0].slice();return out;};
  read.free=()=>drop148(kept.map(q=>q?.data).filter(Boolean));return read;
}
// A reader that is asked for the last seconds again, without starting over.
function again143(read,keep){
  let at=0,have=[new Float32Array(0),new Float32Array(0)];
  return async(from,n)=>{
    const end=at+have[0].length,fits=from>=at&&from<=end,old=fits?Math.min(n,end-from):0,more=n>old?await read(from+old,n-old):null;
    const out=[0,1].map(c=>{const a=new Float32Array(n);if(old)a.set(have[c].subarray(from-at,from-at+old));if(more)a.set(more[c],old);return a;});
    const cut=Math.max(0,n-keep),spent=have;at=from+cut;have=out.map(a=>a.slice(cut));if(typeof drop148==='function')drop148([...spent,...(more??[])]);return out;
  };
}
// The mix of a video over three minutes, twenty seconds at a time: the whole of it
// would not fit on a phone. Every piece starts three seconds early, so that
// compressors and filters are where they would be, and that start is thrown away.
const PART143=20*48000,LEAD143=3*48000;
async function mixInParts143(plan,signal){
  const rate=48000,total=Math.ceil(plan.duration*rate),Offline=window.OfflineAudioContext||window.webkitOfflineAudioContext,offline=new Offline(2,rate,rate),decoded=new Map(),sounds=new Map();
  await localExportAudioWork(async inner=>{
    // The decoded whole of a file is not needed once its used part is kept.
    const clear=()=>{for(const b of decoded.values())drop148(Array.from({length:b.numberOfChannels},(_,c)=>b.getChannelData(c)));decoded.clear();};
    for(const t of [...plan.audioMix].sort((a,b)=>a.source.id<b.source.id?-1:a.source.id>b.source.id?1:0)){
      if(!decoded.has(t.source.id))clear();
      const length=Math.min(editorCore.audioTrackDuration(t),plan.duration-t.offset);if(length<=0)continue;
      const sound=await speedAudio92(t,offline,inner,()=>decodeExport143(t,offline,decoded,inner,true,true),length,true);sounds.set(t,{total:sound.total,read:again143(sound.read,LEAD143),free:sound.read.free});
    }clear();
  },signal);
  const made=[];
  const piece=async index=>{
    const have=made.find(x=>x.index===index);if(have)return have.pcm;
    const start=index*PART143,lead=Math.min(LEAD143,start),from=start-lead,length=Math.min(total,start+PART143)-from;
    const buffer=await localExportAudioWork(inner=>renderExportAudio(plan,inner,true,{from,length,sounds}),signal),planes=[0,1].map(c=>buffer.getChannelData(c)),pcm=planes.map(p=>p.slice(lead));drop148(planes);
    if(made.length>1)drop148(made.shift().pcm);made.push({index,pcm});return pcm;
  };
  return {sampleRate:rate,numberOfChannels:2,length:total,free(){for(const x of made)drop148(x.pcm);made.length=0;for(const x of sounds.values())x.free?.();sounds.clear();},read:async(at,n)=>{
    const out=[new Float32Array(n),new Float32Array(n)];
    for(let i=Math.max(0,-at);i<n&&at+i<total;){const index=Math.floor((at+i)/PART143),inside=at+i-index*PART143,pcm=await piece(index),count=Math.min(n-i,pcm[0].length-inside);signalCheck(signal);if(count<1)break;for(let c=0;c<2;c++)out[c].set(pcm[c].subarray(inside,inside+count),i);i+=count;}
    return out;
  }};
}
async function partBuffer143(sound,context,from,n,signal){const got=await sound.read(from,n),buffer=context.createBuffer(2,n,48000);signalCheck(signal);for(let c=0;c<2;c++)buffer.copyToChannel(got[c],c,0);drop148(got);return buffer;}
// The points of a volume line that a piece needs, counted from its start.
function pointsIn143(points,from){
  const out=[];
  for(let i=0;i<points.length;i++){const q=points[i];if(q.time>=from){const a=points[i-1];if(!out.length&&a&&q.time>from)out.push({time:0,gain:a.gain+(q.gain-a.gain)*(from-a.time)/(q.time-a.time)});out.push({time:q.time-from,gain:q.gain});}}
  return out.length||!points.length?out:[{time:0,gain:points.at(-1).gain}];
}
async function renderExportAudio(plan,signal,includeNative=false,part=null){
  const sampleRate=includeNative?48000:editorCore.AUDIO_EXPORT_LIMITS.sampleRate,Offline=window.OfflineAudioContext||window.webkitOfflineAudioContext;
  const offline=new Offline(2,part?part.length:Math.ceil(plan.duration*sampleRate),sampleRate),decoded=new Map();
  const finalPeak=includeNative&&needsPeakControl(plan.audioMix)?peakControlNode(offline):null;
  if(finalPeak)finalPeak.connect(offline.destination);
  // The exact renderer keeps only the used part of each sound, so one decoded
  // file at a time is enough: tracks of the same file follow each other.
  const exact=plan.exactOnly92&&includeNative,mix=exact?[...plan.audioMix].sort((a,b)=>a.source.id<b.source.id?-1:a.source.id>b.source.id?1:0):plan.audioMix;
  for(const t of mix){
    if(exact&&!decoded.has(t.source.id))decoded.clear();
    signalCheck(signal);if(t.nativeClip&&!includeNative)continue;if(t.speed!==1&&!includeNative)throw new Error('Speed-adjusted audio export is not supported here.');
    const decode=()=>decodeExport143(t,offline,decoded,signal,includeNative,exact);
    const length=Math.min(editorCore.audioTrackDuration(t),plan.duration-t.offset);
    if(length<=0)continue;
    const begin=part?Math.round(t.offset*sampleRate):0,skip=part?Math.max(0,part.from-begin):0;let count=0;
    if(part){count=Math.min(part.sounds.get(t).total-skip,part.from+part.length-begin-skip);if(count<=0)continue;}
    const ready=exact,buffer=part?await partBuffer143(part.sounds.get(t),offline,skip,count,signal):ready?await speedAudio92(t,offline,signal,decode,length):await decode();
    if(!ready&&buffer.duration+.05<t.start+length)throw new Error('Audio source is shorter than the saved range.');
    const node=offline.createBufferSource(),gain=offline.createGain();node.buffer=buffer;
    if(t.audio.normalization||t.audio.eq||t.audio.compress)connectProcessed(offline,node,gain,t.audio);else node.connect(gain);
    let tail=gain;
    if(t.audio.keyframes?.length){
      const automation=offline.createGain();gain.connect(automation);tail=automation;
      (part?pointsIn143(editorCore.audioKeyframeEnvelope(t,plan.duration),part.from/sampleRate):editorCore.audioKeyframeEnvelope(t,plan.duration)).forEach((point,i)=>{if(i===0)automation.gain.setValueAtTime(point.gain,point.time);else automation.gain.linearRampToValueAtTime(point.gain,point.time);});
    }
    if(t.audio.pan){
      if(typeof offline.createStereoPanner!=='function')throw new Error('Stereo panning is unavailable for local audio export.');
      const pan=offline.createStereoPanner();pan.pan.value=t.audio.pan;tail.connect(pan);tail=pan;
    }
    tail.connect(finalPeak??offline.destination);
    const whole=editorCore.audioExportEnvelope(t,plan.duration),envelope=part?pointsIn143(whole,part.from/sampleRate):whole,headroom=plan.headroom??Math.max(1,plan.audioMix.length);
    envelope.forEach((point,i)=>{if(i===0)gain.gain.setValueAtTime(point.gain/headroom,point.time);else gain.gain.linearRampToValueAtTime(point.gain/headroom,point.time);});
    if(part)node.start((begin+skip-part.from)/sampleRate);else node.start(t.offset,ready?0:t.start,length);
  }
  const buffer=await offline.startRendering();signalCheck(signal);return buffer;
}
async function recordClip(plan,mime,signal,onProgress){
  return recordSequence({...plan,segments:[{clip:plan.clip,speed:1,sourceStart:plan.clip.start,sourceEnd:plan.clip.end,projectStart:0,projectEnd:plan.duration}]},mime,signal,onProgress);
}
// Experimental sequence renderer. A single audio destination spans encoder
// pauses; each segment starts the corresponding slice of the same offline mix.
async function recordSequence(plan,mime,signal,onProgress){
  const out=document.createElement('canvas');if(typeof inMemory140==='function'&&inMemory140(plan.segments.map(s=>s.clip)))out.getContext('2d',{willReadFrequently:true});
  const Audio=window.AudioContext||window.webkitAudioContext;const audio=new Audio();
  let transition=null,video=null,stream=null,recorder=null,mediaNode=null,gain=null,automation=null,nativePan=null,nativeProcessing=null,dest=null,mixOutput=null,animation=0,mixedNode=null,mixClock=null,mixedBuffer=null,nativeMix=null;
  const chunks=[];let timeout,finishPlayback=null,recordingError=null,acceptingChunks=true,drawCount=0,disk=null,diskTransferred=false,captureMs=0,startupMs=0,verifying=false;
  const stopMixed=()=>{
    if(mixedNode){try{mixedNode.stop();}catch{}try{mixedNode.disconnect();}catch{}mixedNode=null;}
  };
  const closeSegment=()=>{
    transition?.frames.forEach(f=>f.close());transition=null;
    video?.pause();mediaNode?.disconnect();gain?.disconnect();automation?.disconnect();nativePan?.disconnect();if(nativeProcessing)disconnectProcessing(nativeProcessing);nativeProcessing=null;
    if(video)unload(video);
    video=mediaNode=gain=automation=nativePan=nativeMix=null;
  };
  const openSegment=async(segment,index)=>{
    signalCheck(signal);
    const clip=segment.clip,src=sources.get(clip.source.id);if(!src)throw new Error('Source missing.');
    if(index>0&&clip.visualEffects?.dissolve)transition=await prepareDissolveFrames(plan.segments[index-1].clip,clip,plan.width,plan.height,signal);
    video=document.createElement('video');video.playsInline=true;video.preload='auto';
    await loadVideo(video,src.url,signal);await seekVideo(video,clip.start,signal);
    if(video.readyState<3)await waitFor(video,'canplay',signal);
    await drawableDecoder86(video,signal);await waitForDrawablePreview85(video,clip.source,clip.start,signal);
    signalCheck(signal);applyRecordingRate(video,segment.speed);verifyRecordingStart(video,segment);
    if(!(transition?drawFrame(video,out,clip,transition):drawFrame(video,out,clip)))throw new Error('The first trimmed frame could not be rendered. No file was saved.');
    mediaNode=audio.createMediaElementSource(video);gain=audio.createGain();gain.gain.value=plan.audioMix?0:clip.volume;
    nativeMix=plan.audioMix?.find(t=>t.nativeClip&&t.id===clip.id)??null;
    if(nativeMix?.audio.normalization||nativeMix?.audio.eq||nativeMix?.audio.compress)nativeProcessing=connectProcessed(audio,mediaNode,gain,nativeMix.audio);else mediaNode.connect(gain);
    let tail=gain;
    if(nativeMix?.audio.keyframes?.length){automation=audio.createGain();gain.connect(automation);tail=automation;}
    if(nativeMix?.audio.pan){
      if(typeof audio.createStereoPanner!=='function')throw new Error('Stereo panning is unavailable for video export.');
      nativePan=audio.createStereoPanner();nativePan.pan.value=nativeMix.audio.pan;tail.connect(nativePan);tail=nativePan;
    }
    tail.connect(mixOutput??dest);
  };
  try{
    if(!Array.isArray(plan.segments)||!plan.segments.length||!Number.isFinite(plan.duration)||
       plan.duration<1||plan.duration>(plan.stream54?editorCore.EXPORT54_LIMITS.seconds:LIMITS.exportSeconds))
      throw new Error('Invalid bounded render sequence.');
    editorCore.validateRecordingSize51(plan);out.width=plan.width;out.height=plan.height;
    const maxBytes=plan.stream54?editorCore.EXPORT54_LIMITS.bytes:LIMITS.recordingBytes;
    const byteLimit=plan.recordingByteLimit??maxBytes;if(!Number.isSafeInteger(byteLimit)||byteLimit<1||byteLimit>maxBytes)throw new Error('Invalid export buffer budget.');
    if(plan.stream54&&(plan.audioMix||plan.segments.length>editorCore.AUDIO_EXPORT_LIMITS.segments))throw new Error('Invalid disk-backed render plan.');
    if(plan.stream54){
      const mod=await import('./video-export-storage.mjs');
      await mod.waitForStorage54(resultCleanup54,signal);signalCheck(signal);
      disk=await mod.openDiskExport54({limit:byteLimit,signal,onError:e=>{recordingError=e;finishPlayback?.(e);}});
      signalCheck(signal);
    }
    let boundary=0;
    for(const segment of plan.segments){
      const c=segment.clip,span=c?.end-c?.start,speed=c?clipSpeed(c):NaN;
      if(!Number.isFinite(span)||span<LIMITS.minClip-1e-9||!Number.isFinite(c.start)||!Number.isFinite(c.end)||c.start<0||
         !Number.isFinite(c.source?.duration)||c.end>c.source.duration||
         segment.speed!==speed||segment.sourceStart!==c.start||segment.sourceEnd!==c.end||
         span/speed<LIMITS.minClip-1e-9||
         !Number.isFinite(c.volume)||c.volume<0||c.volume>1||
         !Number.isFinite(segment.projectStart)||!Number.isFinite(segment.projectEnd)||
         Math.abs(segment.projectStart-boundary)>1e-9||Math.abs(segment.projectEnd-boundary-span/speed)>1e-9)
        throw new Error('Invalid render segment.');
      boundary=segment.projectEnd;
    }
    if(Math.abs(boundary-plan.duration)>1e-9)throw new Error('Invalid render duration.');
    // Browsers allow live sound and playback only shortly after a tap, so the
    // second item of a queue may be refused. An exact render needs neither.
    try{await Promise.race([audio.resume(),new Promise((_,reject)=>{timeout=setTimeout(()=>reject(new Error('Audio processing did not start.')),5000);})]);}
    catch(error){signalCheck(signal);throw Object.assign(new Error('Audio processing did not start. No file was saved.',{cause:error}),{realtimeTiming:true});}
    finally{clearTimeout(timeout);}
    signalCheck(signal);
    if(audio.state!=='running')throw new Error('Audio processing is unavailable.');
    if(plan.requirePowerEfficient){const capability=await probeEncoder51(plan,mime,signal);if(!capability?.supported||!capability.powerEfficient)throw new Error('The browser did not report a power-efficient encoder for these settings.');}
    dest=audio.createMediaStreamDestination();
    if(plan.audioMix?.some(t=>t.audio?.normalization||t.audio?.eq||t.audio?.compress)){
      mixOutput=peakControlNode(audio);mixOutput.connect(dest);
    }
    if(plan.audioMix?.some(t=>!t.nativeClip)){
      mixedBuffer=await prepareExportAudio(plan,signal);signalCheck(signal);
    }
    await openSegment(plan.segments[0],0);stream=out.captureStream(plan.fps??30);
    const audioTracks=dest.stream.getAudioTracks(),videoTracks=stream.getVideoTracks();
    if(audioTracks.length!==1||videoTracks.length!==1||[...audioTracks,...videoTracks].some(t=>t.readyState!=='live'))
      throw new Error('Audio/video recording unavailable.');
    if(plan.fps>30){const rate=videoTracks[0].getSettings?.().frameRate;if(Number.isFinite(rate)&&rate<plan.fps-1)throw new Error('The canvas track does not support the '+plan.fps+' FPS target.');}
    const tracks=[...audioTracks,...videoTracks];audioTracks.forEach(t=>stream.addTrack(t));
    recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:plan.videoBitrate??8_000_000,audioBitsPerSecond:plan.audioBitrate??128_000});
    let recordedBytes=0,recordedType='';
    recorder.ondataavailable=e=>{
      if(!acceptingChunks||recordingError||!e.data.size)return;
      try{
        recordedBytes=disk?recordedBytes+e.data.size:advanceRecordingBytes(recordedBytes,e.data.size);if(recordedBytes>byteLimit)throw new Error(disk?'Export exceeded the available disk recording budget. No file was saved.':'Export exceeded the available queue recording buffer. No file was saved.');
        recordedType||=e.data.type;
        if(disk)disk.append(e.data);else chunks.push(e.data);
      }catch(e){
        recordingError=e;chunks.length=0;finishPlayback?.(e);
      }
    };
    const stopped=new Promise((resolve,reject)=>{
      recorder.onstop=resolve;recorder.onerror=()=>{recordingError=new Error('Encoding failed.');reject(recordingError);finishPlayback?.(recordingError);};
    });
    stopped.catch(()=>{});
    const checkLive=state=>{
      signalCheck(signal);if(recordingError)throw recordingError;
      if(recorder.state!==state||audio.state!=='running'||tracks.some(t=>t.readyState!=='live'))
        throw new Error('Audio/video recording was interrupted. No file was saved.');
    };
    for(let index=0;index<plan.segments.length;index++){
      const segment=plan.segments[index],clip=segment.clip;
      const segmentDuration=segment.projectEnd-segment.projectStart;
      if(index){
        await recorderTransition(recorder,'pause','paused',signal);checkLive('paused');
        closeSegment();await openSegment(segment,index);checkLive('paused');
      }
      const activeVideo=video;
      const ended=new Promise((resolve,reject)=>{
        let startWatch,done=false,lastTime=activeVideo.currentTime,lastDrawIndex=-1,progressFrame=false,playing=false,captureStart=null;
        const finish=e=>{
          if(done)return;done=true;cancelAnimationFrame(animation);clearTimeout(timeout);clearTimeout(startWatch);
          signal.removeEventListener('abort',cancel);activeVideo.removeEventListener('error',fail);
          activeVideo.removeEventListener('waiting',interrupt);activeVideo.removeEventListener('ended',onEnded);
          activeVideo.removeEventListener('ratechange',rateChange);
          if(captureStart!==null)captureMs+=performance.now()-captureStart;
          activeVideo.pause();stopMixed();e?reject(e):resolve();
        };
        finishPlayback=finish;
        const cancel=()=>finish(aborted()),fail=()=>finish(new Error('Playback failed during export.'));
        // The sources are local, so 'waiting' means this device decodes too slowly.
        const interrupt=()=>finish(Object.assign(new Error('Decoded playback was interrupted. No file was saved.'),{realtimeTiming:true}));
        const rateChange=()=>{if(!done)try{verifyRecordingRate(activeVideo,segment.speed);}catch(e){finish(e);}};
        const sample=()=>{
          checkLive('recording');
          const {time,complete}=recordingPosition(activeVideo,segment,lastTime);
          if(plan.audioMix&&Math.abs((audio.currentTime-mixClock)-(time-clip.start)/segment.speed)>.20)
            throw Object.assign(new Error('Audio and video clocks diverged. No file was saved.'),{realtimeTiming:true});
          // The recording runs on the wall clock. A second of lag can no longer
          // pass the final duration check, so stop now and re-render exactly.
          if(progressFrame&&captureStart!==null&&(performance.now()-captureStart)/1000-(time-clip.start)/segment.speed>RECORD_MAX_LAG87)
            throw Object.assign(new Error('This device plays the video slower than real time. No file was saved.'),{realtimeTiming:true});
          if(complete){
            if(!playing||!progressFrame)throw new Error('No advancing video frames were rendered. No file was saved.');
            onProgress(Math.min(1,segment.projectEnd/plan.duration));finish();return;
          }
          // A fixed project-time grid avoids cumulative overshoot when rAF
          // and media clocks do not tick at integer frame intervals.
          const drawIndex=Math.floor(Math.max(0,(time-clip.start)/segment.speed)*(plan.fps??30)+1e-6);
          if(drawIndex>lastDrawIndex){
            if(!(transition?drawFrame(activeVideo,out,clip,transition):drawFrame(activeVideo,out,clip)))throw new Error('A video frame could not be rendered. No file was saved.');
            lastDrawIndex=drawIndex;drawCount++;
          }
          if((time-clip.start)/segment.speed>RECORD_END_EPSILON)progressFrame=true;
          lastTime=Math.max(lastTime,time);
          onProgress(Math.min(1,Math.max(0,(segment.projectStart+Math.max(0,lastTime-clip.start)/segment.speed)/plan.duration)));
        };
        const draw=()=>{if(done)return;try{sample();if(!done)animation=requestAnimationFrame(draw);}catch(e){finish(e);}};
        const onEnded=()=>{if(done)return;try{sample();if(!done)interrupt();}catch(e){finish(e);}};
        signal.addEventListener('abort',cancel,{once:true});activeVideo.addEventListener('error',fail,{once:true});
        activeVideo.addEventListener('waiting',interrupt,{once:true});activeVideo.addEventListener('ended',onEnded,{once:true});
        activeVideo.addEventListener('ratechange',rateChange);
        timeout=setTimeout(()=>finish(Object.assign(new Error('Export timed out; no file was saved.'),{realtimeTiming:progressFrame})),Math.ceil((segmentDuration+15)*1000));
        // Playback that never starts would otherwise hold the page for the whole clip length.
        startWatch=setTimeout(()=>{if(!progressFrame)finish(Object.assign(new Error('Playback did not start in time. No file was saved.'),{realtimeTiming:true}));},RECORD_MAX_START88*1000);
        const requestedAt=performance.now();
        const beginCapture=async()=>{
          if(done){activeVideo.pause();return;}
          signalCheck(signal);checkLive(index===0?'inactive':'paused');
          // Never record the silent/still-frame wait before play() resolves.
          // Conversely, fail closed if native playback has already advanced
          // more than one target frame: an omitted prefix is not acceptable.
          const checkPrefix=()=>{
            const {time,complete}=recordingPosition(activeVideo,segment,clip.start);
            if(complete||(time-clip.start)/segment.speed>1/(plan.fps??30)+RECORD_END_EPSILON)
              throw Object.assign(new Error('Playback advanced before capture could start. No file was saved.'),{realtimeTiming:true});
          };
          checkPrefix();startupMs+=performance.now()-requestedAt;
          captureStart=performance.now();
          if(index===0)recorder.start(250);else await recorderTransition(recorder,'resume','recording',signal);
          if(done)return;checkLive('recording');checkPrefix();
          if(plan.audioMix){
            mixClock=audio.currentTime;
            if(nativeMix){
              const schedule=(param,points,scale)=>points.forEach((point,i)=>{
                const at=mixClock+Math.max(0,point.time-segment.projectStart),value=point.gain/scale;
                if(i===0)param.setValueAtTime(value,at);else param.linearRampToValueAtTime(value,at);
              });
              schedule(gain.gain,editorCore.audioExportEnvelope(nativeMix,plan.duration),plan.headroom??1);
              if(automation)schedule(automation.gain,editorCore.audioKeyframeEnvelope(nativeMix,plan.duration),1);
            }
            if(mixedBuffer){
              mixedNode=audio.createBufferSource();mixedNode.buffer=mixedBuffer;mixedNode.connect(mixOutput??dest);
              mixedNode.start(mixClock,segment.projectStart,segmentDuration);
            }
          }
          playing=true;animation=requestAnimationFrame(draw);
        };
        try{signalCheck(signal);activeVideo.play().then(beginCapture,error=>{throw error?.name==='NotAllowedError'?Object.assign(new Error('The browser did not allow playback to start. No file was saved.',{cause:error}),{realtimeTiming:true}):error;}).catch(finish);}catch(e){finish(e);}
      });
      await Promise.race([ended,stopped.then(()=>{throw new Error('Recorder stopped before the clip ended.');})]);finishPlayback=null;
      checkLive('recording');
    }
    signalCheck(signal);editorCore.verifyFrameCadence51(plan,drawCount);if(recorder.state!=='inactive')recorder.stop();
    await Promise.race([stopped,new Promise((_,reject)=>{timeout=setTimeout(()=>reject(Object.assign(new Error('The recorder did not finish. No file was saved.'),{realtimeTiming:true})),10000);})]);
    signalCheck(signal);if(recordingError)throw recordingError;
    const type=recorder.mimeType||recordedType||chunks[0]?.type||'';
    if(!/^video\/(mp4|webm)(;|$)/i.test(type)||type.split(';')[0].toLowerCase()!==mime.split(';')[0].toLowerCase())throw new Error('Unexpected recording format.');
    let blob=disk?await disk.finish(type,signal):new Blob(chunks,{type});if(!blob.size||blob.size>byteLimit)throw new Error('Empty or oversized recording.');
    verifying=true;let verification=await verifyContainer55(blob,{format:type.toLowerCase().startsWith('video/mp4')?'mp4':'webm',audio:true,signal});
    const url=URL.createObjectURL(blob);const probe=document.createElement('video');probe.preload='auto';probe.muted=true;probe.playsInline=true;
    try{
      await loadVideo(probe,url,signal,12000,type.toLowerCase().startsWith('video/webm'));
      if(probe.videoWidth!==plan.width||probe.videoHeight!==plan.height||!Number.isFinite(probe.duration)||Math.abs(probe.duration-plan.duration)>Math.min(.35,Math.max(.10,plan.duration*.10)))
        throw Object.assign(new Error('Export duration or dimensions could not be verified (decoded '+probe.videoWidth+' × '+probe.videoHeight+', '+probe.duration.toFixed(3)+' s; expected '+plan.width+' × '+plan.height+', '+plan.duration.toFixed(3)+' s; capture wall '+(captureMs/1000).toFixed(3)+' s; playback startup '+(startupMs/1000).toFixed(3)+' s). No file was saved.'),{realtimeTiming:probe.videoWidth===plan.width&&probe.videoHeight===plan.height&&probe.duration>plan.duration});
      await seekVideo(probe,0,signal);
      if(probe.readyState<2||probe.seeking||probe.ended||!Number.isFinite(probe.currentTime)||Math.abs(probe.currentTime)>RECORD_END_EPSILON)
        throw new Error('The recorded video could not be decoded. No file was saved.');
      if(probe.audioTracks&&typeof probe.audioTracks.length==='number'&&probe.audioTracks.length!==1)
        throw new Error('The recorded audio stream could not be verified. No file was saved.');
      const endCheck=Math.max(0,Math.min(probe.duration,plan.duration)-Math.min(.1,plan.duration/4));
      await seekVideo(probe,endCheck,signal);
      if(probe.readyState<2||probe.seeking||probe.ended||!Number.isFinite(probe.currentTime)||Math.abs(probe.currentTime-endCheck)>.05)
        throw new Error('The recorded ending could not be decoded. No file was saved.');
      signalCheck(signal);
      const decodedDuration=probe.duration;
      const seen93=verifyRecordedFrames88(await recordedFrameTimes88(blob,{format:verification.format,signal}),{duration:plan.duration,fps:plan.fps??30});signalCheck(signal);
      if(verification.format==='webm'){
        const finalized=await finalizeRecordedWebm82(blob,decodedDuration,{signal});
        if(finalized!==blob){
          if(finalized.size>byteLimit)throw new Error('Finalized recording exceeds the export buffer budget.');
          verification=await verifyContainer55(finalized,{format:'webm',audio:true,signal});
          blob=finalized;
        }
      }
      await verifyRecordedSound92(blob,plan,signal);
      signalCheck(signal);diskTransferred=!!disk;return {blob,ext:type.toLowerCase().startsWith('video/mp4')?'mp4':'webm',duration:decodedDuration,verification,...(seen93?.frames<plan.duration*(plan.fps??30)*.95?{rate93:Math.floor(seen93.frames/plan.duration)}:{}),...(seen93?{lost99:editorCore.lostPictures99?.(seen93.frames,plan.duration,plan.fps??30)}:{}),...(disk?{release:()=>disk.dispose()}: {})};
    }finally{unload(probe);URL.revokeObjectURL(url);}
  }catch(error){
    // A finished recording this browser cannot read back is never offered. It
    // is a failure of real-time recording, so the exact render may replace it.
    if(!verifying||signal.aborted||error?.name==='AbortError')throw error;
    const message=String(error?.message||'unknown error');
    throw Object.assign(new Error(/No file was saved/.test(message)?message:'The finished recording could not be verified ('+message+'). No file was saved.',{cause:error}),{realtimeTiming:true,unverified88:error?.realtimeTiming!==true});
  }finally{
    acceptingChunks=false;chunks.length=0;if(disk&&!diskTransferred)resultCleanup54=disk.dispose().catch(()=>{});finishPlayback?.(aborted());cancelAnimationFrame(animation);clearTimeout(timeout);
    if(recorder&&recorder.state!=='inactive')try{recorder.stop();}catch{}
    try{
      stopMixed();mixedBuffer=null;
      closeSegment();try{mixOutput?.disconnect();}catch{}stream?.getTracks().forEach(t=>t.stop());dest?.stream.getTracks().forEach(t=>t.stop());
      out.width=out.height=1;await audio.close().catch(()=>{});
    }catch(e){if(disk&&diskTransferred)resultCleanup54=disk.dispose().catch(()=>{});throw e;}
  }
}
// Refuse a silent recording of a project that has sound. Files over 64 MB are
// not read back whole on a phone; exact rendering checks its sound at any size.
async function verifyRecordedSound92(blob,plan,signal){
  const Offline=window.OfflineAudioContext||window.webkitOfflineAudioContext;if(!Offline||blob.size>64*1024*1024)return;
  const {audible92}=await import('./video-offline-export.mjs'),read=async file=>{const bytes=await file.arrayBuffer();signalCheck(signal);try{return await new Offline(2,1,44100).decodeAudioData(bytes);}catch{return null;}finally{signalCheck(signal);}};
  const saved=await read(blob);if(!saved||audible92(saved,0,saved.duration,.001))return;
  const heard=(plan.audioMix??(plan.segments??[{clip:plan.clip}]).map(s=>({source:s.clip.source,start:s.clip.start,end:s.clip.end,volume:s.clip.volume??1}))).filter(t=>t.volume>0&&!t.audio?.muted&&!t.audio?.keyframes?.length);
  for(const id of new Set(heard.map(t=>t.source.id))){
    const file=sources.get(id)?.file;if(!file||file.size>64*1024*1024)continue;const buffer=await read(file);
    if(buffer&&heard.some(t=>t.source.id===id&&audible92(buffer,t.start,t.end,.02/t.volume)))throw new Error('The recording came out without sound. No file was saved.');
  }
}
// Preserve cancellation while identifying which native decoder operation
// failed. Diagnostics carry timing and stage only, not media names or URLs.
async function offlineDecodeStep75(label,signal,work){
  try{return await work();}catch(error){signalCheck(signal);throw new Error(label+': '+errorText(error));}
}
async function verifyOfflineDecode75(r,plan,signal){
  const url=URL.createObjectURL(r.blob),probe=document.createElement('video');
  // Verification needs decoded frames, not only headers. Metadata-only
  // preload can stall a paused WebKit decoder when seeking a new Blob.
  probe.preload='auto';probe.muted=true;probe.playsInline=true;
  try{
    await offlineDecodeStep75('Offline output metadata',signal,()=>loadVideo(probe,url,signal));
    if(probe.videoWidth!==plan.width||probe.videoHeight!==plan.height||!Number.isFinite(probe.duration)||Math.abs(probe.duration-r.duration)>.08)throw new Error('Offline output dimensions or duration could not be verified.');
    for(const [label,time] of [['start',0],['ending',Math.max(0,r.duration-.1)]]){
      await offlineDecodeStep75('Offline output '+label,signal,()=>seekVideo(probe,time,signal));
      if(probe.readyState<2||probe.seeking||probe.ended||!Number.isFinite(probe.currentTime)||Math.abs(probe.currentTime-time)>.05)throw new Error('Offline output '+label+' could not be decoded.');
    }
    signalCheck(signal);
  }finally{try{unload(probe);}finally{URL.revokeObjectURL(url);}}
}
// Run the chosen engine. Only when a real-time recording is refused because
// this device could not keep time, re-render the same snapshot with fixed
// timestamps. The switch is announced and recorded in the result. If no
// equivalent offline render exists, the original refusal stands: no file.
async function renderExport82(p,plan,mime,signal,onProgress){
  const render=plan.offline52?recordOffline52:plan.segments?recordSequence:recordClip;
  let format=mime.toLowerCase().startsWith('video/mp4')?'mp4':'webm';
  const onlyExact=plan.exactOnly92||plan.light95||plan.large99;
  const exactModule=()=>import('./video-offline-export.mjs');
  // The same edit as a frame-by-frame render with its sound, and which formats
  // this browser can encode that way. Throws when it cannot be done.
  const exactPlan=async()=>{
    if(typeof window.VideoEncoder!=='function'||typeof window.VideoFrame!=='function'||window.AudioEncoder!==undefined&&(typeof window.AudioEncoder!=='function'||typeof window.AudioData!=='function')||!(window.OfflineAudioContext||window.webkitOfflineAudioContext))throw new Error('Frame-accurate encoding is unavailable in this browser.');
    const exact={...editorCore.timingFallbackPlan82(p,plan),recordingByteLimit:plan.recordingByteLimit},m=await exactModule();
    return {exact,can:async f=>!!(await m.supportedEncoder52(exact,f,'no-preference')&&await m.supportedAudioEncoder53(exact,f))};
  };
  // A recording runs against the clock and can lose pictures. Render exactly
  // first, in the same format only.
  // Only Automatic may change the format, and only where no H.264 and AAC MP4 is
  // recorded: an exact file is then worth more than an MP4 few apps open anyway.
  const plainMp4=/avc[13].*mp4a/i.test(mime);
  let tried=null;
  // Only exact rendering corrects a browser that reads tones lighter than stored.
  const lighter93=async()=>{try{return await(await exactModule()).readsLighter93?.()===true;}catch{return false;}};
  if(!plan.offline52&&!signal.aborted&&!document.hidden&&(editorCore.prefersExact91(plan)||plan.light95||plan.large99||await lighter93())){
    let exact=null;try{const x=await exactPlan();if(await x.can(format))exact=x.exact;else if(plan.autoFormat87&&(onlyExact||!plainMp4)&&await x.can(format==='mp4'?'webm':'mp4')){exact=x.exact;format=format==='mp4'?'webm':'mp4';}}catch{}
    signalCheck(signal);
    if(plan.light95&&!exact)throw new Error('This device cannot save light changes or advanced colours in this format and size. Choose Automatic or a smaller size, or reset them. No file was saved.');
    if(plan.large99&&!exact)throw new Error('This device cannot save a look, colour layer or cross-dissolve in this format and size. Choose Automatic, or Standard or a smaller size. No file was saved.');
    if(plan.exactOnly92&&!exact&&plan.stream54&&plan.duration>180&&!plan.audioMix)throw new Error('This device cannot save a video over 3 minutes in this format and size. Choose Automatic or a smaller size. No file was saved.');
    if(plan.exactOnly92&&!exact)throw new Error('This device cannot export this sound or changed speed in this format and size. Choose Automatic or a smaller size, or set clips and tracks to 1x. No file was saved.');
    if(exact){
      status((typeof exportAgain93!=='undefined'&&exportAgain93?'The page was left, so the export starts again. ':'')+'Rendering every picture with exact timing. This can take longer than the video. Keep this page open.');
      try{return {...await recordOffline52(exact,'video/'+format,signal,onProgress),preferredExact91:true};}
      catch(error){signalCheck(signal);if(document.hidden||typeof exportLeft92!=='undefined'&&exportLeft92||onlyExact)throw error;tried=error;onProgress?.(0);status('Exact rendering did not work here. Trying a checked real-time recording.');}
    }
  }
  // Never record what only exact rendering can mix or draw in time.
  if(plan.light95&&!plan.offline52)throw new Error('Keep this page open and visible to save light changes or advanced colours. No file was saved.');
  if(plan.large99&&!plan.offline52)throw new Error('Keep this page open and visible to save a look, colour layer or cross-dissolve at this size. No file was saved.');
  if(plan.exactOnly92)throw new Error('Keep this page open and visible to save this video. No file was saved.');
  try{const done=await render(plan,mime,signal,onProgress);return !plan.offline52&&await lighter93()?{...done,lighter93:true}:done;}
  catch(error){
    if(signal.aborted||document.hidden||error?.realtimeTiming!==true)throw error;
    let fallback,target=format;
    try{
      if(tried)throw tried;
      const x=await exactPlan();fallback=x.exact;
      // Format "Automatic" lets the browser choose; a chosen format is never changed.
      if(!await x.can(target)&&!(plan.autoFormat87&&await x.can(target==='mp4'?'webm':'mp4')&&(target=target==='mp4'?'webm':'mp4')))throw new Error('No frame-accurate '+target.toUpperCase()+' encoder with audio in this browser.');
    }catch(reason){signalCheck(signal);throw new Error(errorText(error)+' Frame-accurate export cannot replace it: '+explainExport82(errorText(reason),plan.duration));}
    signalCheck(signal);onProgress?.(0);
    status((error.unverified88?'The real-time recording could not be verified.':'This device could not record in real time.')+' Re-rendering every frame with exact timing instead. Keep this page open.');
    return {...await recordOffline52(fallback,'video/'+target,signal,onProgress),timingFallback82:true,...(error.unverified88?{unverified88:true}:{})};
  }
}
// Browsers keep a seek time in whole microseconds, rounded down, so asking for
// 2/30 s showed the picture before it: every third one was repeated and the next
// lost. One millisecond later is the same picture at any supported frame rate.
const inFrame92=(time,end)=>Math.min(end-1e-6,time+.001);
// A busy device can report a finished seek while the player still shows the
// picture before it. Each picture carries its own time, so an old one is known
// by its age: older than the longest pause between pictures around there.
async function pictureTimes92(id,signal){
  const file=sources.get(id)?.file;if(!file)return null;
  try{const times=await recordedFrameTimes88(file,{format:/webm/i.test(file.type)||/\.webm$/i.test(file.name)?'webm':'mp4',signal});return times.length>1?times:null;}
  catch{signalCheck(signal);return null;}
}
// Going backwards (back.shown is the picture drawn last), a picture that has not
// changed yet is one from after the wanted moment instead of before it.
async function rightPicture92(video,times,at,signal,back=null){
  if(!times||typeof window.VideoFrame!=='function')return;
  const longest=longestPause92(times,at);
  const shown=()=>{let f;try{f=new window.VideoFrame(video);return f.timestamp/1e6;}catch{return null;}finally{f?.close();}};
  const old=t=>t!==null&&(at-t>longest+.0005||!!back&&t>at+.0005&&t===back.shown);
  const settle=async(ms,done)=>{const until=performance.now()+ms;let t=shown();while(!done(t)&&performance.now()<until){await new Promise(resolve=>setTimeout(resolve,4));signalCheck(signal);t=shown();}return t;};
  const first=await settle(150,t=>!old(t));if(!old(first)){if(back)back.shown=first;return;}
  // Go elsewhere and come back. The same picture again means the file really
  // has nothing newer there, for example when its sound runs longer.
  const away=at>.5?at-.5:Math.min(video.duration-.001,at+.5);
  await seekVideo(video,away,signal,.0005);const other=await settle(1000,t=>t===null||t!==first);
  await seekVideo(video,at,signal,.0005);const again=await settle(1000,t=>!old(t));if(back)back.shown=again;
  if(old(again)&&(again!==first||other===first))throw new Error('The player kept showing an older picture. No file was saved. Close other apps and try again.');
}
// Pictures read in order are used only while the player shows the same ones: at
// the start of every clip, once a second and at its end both are compared.
function samePicture97(a,b,w,h){
  const cw=64,ch=Math.max(2,Math.round(64*h/w)),c=document.createElement('canvas');c.width=cw;c.height=ch;const g=c.getContext('2d',{willReadFrequently:true});
  const read=x=>{g.fillStyle='#000';g.fillRect(0,0,cw,ch);g.imageSmoothingQuality='high';g.drawImage(x,0,0,w,h,0,0,cw,ch);return g.getImageData(0,0,cw,ch).data;};
  const p=read(a),q=read(b);let sum=0,worst=0;for(let i=0;i<p.length;i++)if(i%4!==3){const d=Math.abs(p[i]-q[i]);sum+=d;if(d>worst)worst=d;}
  c.width=c.height=1;return {average:sum/(cw*ch*3),worst};
}
async function recordOffline52(plan,mime,signal,onProgress){
  const report={read:0,compared:0,average:0,worst:0,why:null,ms:performance.now()};
  const make=async read=>(await import('./video-offline-export.mjs')).encodeAgain132(()=>recordExact97(plan,mime,signal,onProgress,read),{signal,again:()=>{
    onProgress?.(0);status('This browser stopped while making the video. Starting once more from the beginning. Keep this page open.');}});
  try{return await make(!plan.reverse93?report:null);}
  catch(error){
    // Nothing made from pictures that turned out different may stay.
    if(error?.differs97!==true||signal.aborted)throw error;
    onProgress?.(0);status('Checking found a different picture. Starting again the careful way. Keep this page open.');
    return await make(null);
  }finally{report.ms=Math.round(performance.now()-report.ms);try{performance.clearMarks('pictures97');performance.mark('pictures97',{detail:report});}catch{}}
}
async function recordExact97(plan,mime,signal,onProgress,report){
  editorCore.validateRecordingSize51(plan);
  const mod=await import('./video-offline-export.mjs'),out=document.createElement('canvas');out.width=plan.width;out.height=plan.height;
  // Light changes read every picture back. Safari's engine is faster when the
  // picture stays in memory, as in the preview; Chrome is not.
  if(plan.light95&&!canColour||typeof inMemory140==='function'&&inMemory140(plan.segments?.map(s=>s.clip)??[plan.clip]))out.getContext('2d',{willReadFrequently:true});
  let video=null,index=-1,transition=null,disk=null,kept=false,times=null,reader=null,checked=null;const files=new Map(),known=new Map(),back=plan.reverse93?{shown:null}:null;exportExact92=true;
  const close=()=>{
    const oldReader=reader,oldTransition=transition,oldVideo=video;
    reader=transition=video=null;checked=null;
    try{oldReader?.close();}finally{try{oldTransition?.frames.forEach(f=>f.close());}finally{if(oldVideo)unload(oldVideo);}}
  };
  // Render-only resources are large at 4K. The verification decoder should
  // not compete with them once encoding and muxing have finished.
  const releaseRender103=()=>{
    const layers=liveLayers95;liveLayers95=null;
    try{layers?.close();}finally{try{close();}finally{out.width=out.height=1;}}
  };
  try{
    liveLayers95=plan.segments.some(s=>s.clip.visualLayers?.some(l=>editorCore.isMovingVisualLayer(l)))?openLayers95(plan.width,plan.height,signal):null;
    let audio=null;
    if(plan.offlineAudio53){
      const pcm=plan.reverse93?await reversedSound93(plan,mod,signal):plan.stream54&&!plan.audioMix||plan.blockAudio88?await mod.longAudio86(plan,id=>{const file=sources.get(id)?.file;if(!file)throw new Error('Source missing.');return file;},{signal}):plan.stream54&&plan.duration>180?await mixInParts143(plan,signal):await localExportAudioWork(inner=>renderExportAudio(plan,inner,true),signal);
      const meter=mod.loudness92();
      audio=await mod.encodeSound144(plan,pcm,{format:mime.slice(6),signal,meter,onProgress:x=>onProgress?.(x*.15)});
      pcm.free?.();
    }
    if(plan.stream54){
      const storage=await import('./video-export-storage.mjs');
      await storage.waitForStorage54(resultCleanup54,signal);signalCheck(signal);
      disk=await storage.openDiskExport54({limit:plan.recordingByteLimit??editorCore.EXPORT54_LIMITS.bytes,need:Math.ceil((plan.videoBitrate+plan.audioBitrate)*plan.duration/8),signal});signalCheck(signal);
    }
    const r=await mod.encodeOffline52(plan,{format:mime.slice(6),hardware:plan.hardware52,signal,audio,sink:disk,onProgress:plan.offlineAudio53?x=>onProgress?.(.15+.85*x):onProgress,draw:async f=>{
      signalCheck(signal);if(document.hidden)await pageVisible92(signal);const clip=plan.segments[f.index].clip;
      if(index!==f.index){
        close();const src=sources.get(clip.source.id);if(!src)throw new Error('Source missing.');
        // A cross-dissolve blends the outgoing clip over the first part of this one. Its pictures follow
        // the project time, so the result does not depend on processing speed.
        if(f.index>0&&clip.visualEffects?.dissolve)transition=await liveDissolve95(plan.segments[f.index-1].clip,clip,plan.width,plan.height,signal);
        video=document.createElement('video');video.preload='auto';video.muted=true;video.playsInline=true;
        await offlineDecodeStep75('Offline source '+(f.index+1)+' metadata',signal,()=>loadVideo(video,src.url,signal));
        if(video.videoWidth!==clip.source.width||video.videoHeight!==clip.source.height||video.duration+.005<clip.end)throw new Error('Source metadata changed.');
        if(!known.has(clip.source.id))known.set(clip.source.id,await pictureTimes92(clip.source.id,signal));times=known.get(clip.source.id);
        if(report){
          if(!files.has(clip.source.id))files.set(clip.source.id,src.file?await mod.openPictures97(src.file):null);
          const pictures=files.get(clip.source.id);reader=pictures?mod.pictureReader97(pictures,{signal}):null;if(!pictures)report.why??='format';signalCheck(signal);
        }
        index=f.index;
      }
      const at=inFrame92(f.sourceTime,clip.end);
      const jump=async()=>{
        await offlineDecodeStep75('Offline source '+(f.index+1)+' frame '+f.timestamp+' µs',signal,()=>seekVideo(video,at,signal,.0005));
        signalCheck(signal);if(video.seeking||Math.abs(video.currentTime-at)>.05)throw new Error('Offline frame could not be decoded.');
        await rightPicture92(video,times,at,signal,back);
      };
      // The player's own picture, or the one read in order.
      let own=null,decoded=null;
      try{
        if(reader){
          try{
            const frame=await reader.at(at),pictures=files.get(clip.source.id);
            // Safari on Apple devices names these colours wrongly and draws them too dark. Under their right
            // name they fit, but measured on a Mac nothing was gained by reading in order, so it jumps as before.
            if(frame.colorSpace?.fullRange&&frame.colorSpace.transfer==='iec61966-2-1')throw new Error('colours');
            const upright=mod.upright97(frame,pictures.matrix??=await editorCore.videoMatrix86(pictures.file),video.videoWidth,video.videoHeight);
            if(!upright)throw new Error('turned');
            own={source:Object.assign(upright,{videoWidth:video.videoWidth,videoHeight:video.videoHeight,currentTime:at,readyState:2,seeking:false,paused:true}),release(){if(upright!==frame)upright.width=upright.height=1;}};
          }catch(error){signalCheck(signal);report.why??=errorText(error);reader.close();reader=null;}
        }
        const last=(f.timestamp+f.duration)/1e6>=plan.segments[f.index].projectEnd-1e-4;
        if(own&&(checked===null||Math.abs(at-checked)>=1||last)){
          const first=checked===null;let same=null;
          for(let n=0;n<2&&!same;n++){
            if(n)await seekVideo(video,at>.5?at-.5:Math.min(video.duration-.001,at+.5),signal,.0005);
            await jump();const shown=await acquireDecoderFrame81(video,clip.source,at,signal);
            try{const d=samePicture97(own.source,shown.source,video.videoWidth,video.videoHeight);report.compared++;report.average=Math.max(report.average,d.average);report.worst=Math.max(report.worst,d.worst);if(d.average<=1.5&&d.worst<=16)same=d;}finally{shown.release();}
          }
          if(!same){
            own.release();own=null;report.why='different picture';
            if(!first)throw Object.assign(new Error('The pictures of this video could not be confirmed.'),{differs97:true});
            reader.close();reader=null;
          }else checked=at;
        }
        if(own)report.read++;else await jump();
        await transition?.at(f.sourceTime);
        await liveLayers95?.at(clip,at);
        decoded=own??await acquireDecoderFrame81(video,clip.source,at,signal);
        if(!(transition?drawFrame(decoded.source,out,clip,transition):drawFrame(decoded.source,out,clip)))throw new Error('Offline frame could not be decoded.');
      }finally{try{if(decoded!==own)decoded?.release();}finally{own?.release();}}
      return out;
    }});
    releaseRender103();
    signalCheck(signal);const verification=await verifyContainer55(r.blob,{format:mime.slice(6),audio:!!plan.offlineAudio53,signal});
    await verifyOfflineDecode75(r,plan,signal);kept=true;return {...r,verification,...(disk?{release:()=>disk.dispose()}:{})};
  }finally{exportExact92=false;try{releaseRender103();}finally{if(disk&&!kept)resultCleanup54=disk.dispose().catch(()=>{});}}
}

async function probeEncoder51(plan,mime,signal){
  const mc=window.navigator?.mediaCapabilities;
  if(typeof mc?.encodingInfo!=='function')return null;
  let timer,cancel;try{
    const result=await Promise.race([mc.encodingInfo(editorCore.encodingConfig51(plan,mime)),new Promise((resolve,reject)=>{timer=setTimeout(()=>resolve(null),5000);cancel=()=>reject(aborted());signal?.addEventListener('abort',cancel,{once:true});if(signal?.aborted)cancel();})]);
    signalCheck(signal);return result&&typeof result.supported==='boolean'?result:null;
  }catch(e){signalCheck(signal);return null;}finally{clearTimeout(timer);if(cancel)signal?.removeEventListener('abort',cancel);}
}
function invalidateCapability51(){
  capabilityRevision51++;if($('exportCapability51'))$('exportCapability51').textContent='Hardware acceleration depends on the browser and device.';
}
function queue51(){return exportQueue51??(exportQueue51=new editorCore.ExportQueue51());}
function removeExportJob51(id){
  const removed=queue51().remove(id);if(!removed)return;
  const url=queueUrls51.get(id);if(url)URL.revokeObjectURL(url);queueUrls51.delete(id);pruneSources();sync();
}
function clearExportQueue51(){
  if(typeof exportQueue51==='undefined')return;
  for(const url of queueUrls51.values())URL.revokeObjectURL(url);queueUrls51.clear();exportQueue51?.clear();queueRunning51=false;invalidateCapability51();
}
function exportDiagnostic65(choice,queueBytes,settings){
  if(!choice?.plan)return choice?.mode==='original'?'Original copy: unchanged bytes and metadata, without rendering.':exportIssue51||'No export plan available.';
  const p=choice.plan,b=editorCore.exportBudget65(p,queueBytes),mib=x=>(x/1048576).toFixed(1)+' MiB';
  const lines=[(p.stream54?'Local disk':p.offline52?'Offline WebCodecs':'Real-time recording')+' · '+(p.offline52&&!p.offlineAudio53?'VIDEO ONLY (audio omitted)':'Audio stream included'),
    p.duration.toFixed(2)+' s · '+p.width+' × '+p.height+' · '+(p.fps??30)+(p.offline52?' FPS fixed timestamps':' FPS target'),
    choice.mime.split(';')[0].toUpperCase()+' · '+(p.videoBitrate/1e6).toFixed(1)+' Mbps video · '+(p.audioBitrate/1000)+' kbps audio',
    'Estimated '+mib(b.estimatedBytes)+' / '+mib(b.available)+' available (5% safety margin; actual size varies).'];
  const edge=settings&&editorCore.EXPORT51_PROFILES[settings.profile]?.edge;
  if(edge&&Math.max(p.width,p.height)<edge)lines.push('Output is below the profile edge due to source, framing or pixel limits.');
  if(!b.withinBudget)lines.push('Direct export blocked: remove saved queue results or lower bitrate.');
  if(p.stream54)lines.push('Direct export only. Private disk quota is checked when recording starts.');
  if(p.requirePowerEfficient)lines.push('A power-efficient codec report is required; this is not proof of hardware encoding.');
  lines.push('Capability and final container, duration and boundary decoding checks are separate from this estimate.');
  return lines.join('\n');
}
function applyExportPreset65(){
  if(busy()||loading)return;
  try{
    const preset=editorCore.exportPreset65($('exportPreset65').value);
    for(const [id,value] of Object.entries({exportEngine52:preset.engine,exportHardware52:preset.hardware,exportProfile:preset.profile,exportFormat51:preset.format,exportFPS51:preset.fps,exportBitrate51:preset.bitrate/1e6,exportAudio51:preset.audioBitrate,exportEncoder51:preset.encoder,exportMode51:preset.mode}))$(id).value=String(value);
    discardResult();invalidateCapability51();sync();
    status(exportChoice()?.plan?'Preset applied. Review actual dimensions and encoder capability before exporting.':'Preset selected; check export diagnostics before exporting. No settings were silently substituted.');
  }catch(e){status(errorText(e));}
}
function requestExportWake66(){
  const control=$('exportWake66'),info=$('exportWakeStatus66');
  if(!control?.checked||document.hidden)return null;
  if(!navigator.wakeLock?.request){if(info)info.textContent='Screen wake lock unavailable; keep the screen awake manually.';return null;}
  const lease={active:true,lock:null};exportWakeLease66=lease;
  if(info)info.textContent='Requesting screen wake lock…';
  let request;try{request=navigator.wakeLock.request('screen');}catch{request=Promise.reject(new Error('Unavailable'));}
  Promise.resolve(request).then(lock=>{
    if(!lease.active||exportWakeLease66!==lease||document.hidden){return Promise.resolve(lock.release()).catch(()=>{});}
    lease.lock=lock;
    if(info)info.textContent=lock.released?'Screen wake lock unavailable; keep the screen awake manually.':'Screen wake lock active while rendering.';
    lock.addEventListener?.('release',()=>{if(lease.active&&exportWakeLease66===lease&&info)info.textContent='Screen wake lock released; keep the screen awake manually.';},{once:true});
  }).catch(()=>{if(lease.active&&exportWakeLease66===lease&&info)info.textContent='Screen wake lock denied; keep the screen awake manually.';});
  return lease;
}
function releaseExportWake66(lease){
  if(!lease)return;
  lease.active=false;
  if(exportWakeLease66===lease){exportWakeLease66=null;const info=$('exportWakeStatus66');if(info)info.textContent='On by itself, where the browser allows it: a phone whose screen turns off can stop the saving.';}
  const lock=lease.lock;lease.lock=null;if(lock&&!lock.released)try{void Promise.resolve(lock.release()).catch(()=>{});}catch{}
}
async function purgeDisk67(){
  const button=$('exportPurge67'),info=$('exportPurgeStatus67');
  if(!button||!info||diskPurgeBusy67||busy()||loading||document.hidden)return;
  if(!confirm('Delete any abandoned temporary video from private browser storage? Active exports, unsaved disk results, downloaded videos and original media will not be deleted.'))return;
  diskPurgeBusy67=true;button.disabled=true;info.textContent='Checking private export storage…';
  try{
    const module=await import('./video-export-storage.mjs');
    if(typeof module.purgeDiskExport67!=='function')throw new Error('Export cleanup tools need a refresh.');
    if(document.hidden||busy()||loading){info.textContent='Cleanup not started. Try again while the editor is idle.';return;}
    const removed=await module.purgeDiskExport67();
    info.textContent=removed?'Abandoned temporary video deleted.':'No abandoned temporary video found.';
  }catch(error){info.textContent=errorText(error);}
  finally{diskPurgeBusy67=false;button.disabled=busy()||loading||document.hidden;}
}
function syncExport51(choice,blocked){
  if($('exportWake66'))$('exportWake66').disabled=blocked;
  if($('exportPurge67'))$('exportPurge67').disabled=blocked||document.hidden||(typeof diskPurgeBusy67!=='undefined'&&diskPurgeBusy67);
  if(!$('export51Controls')||typeof editorCore.ExportQueue51!=='function')return;
  if(capabilityOwner51!==project()){capabilityOwner51=project();invalidateCapability51();}
  const q=queue51(),plan=choice?.plan,hasPlan=!!plan;
  if($('exportEngine52')){$('exportEngine52').disabled=blocked;$('exportHardware52').disabled=blocked||!['offline','offline-audio'].includes($('exportEngine52').value);}
  for(const id of ['exportMode51','exportFormat51','exportFPS51','exportBitrate51','exportAudio51','exportEncoder51','exportProfile'])$(id).disabled=blocked;
  if($('exportSound115'))$('exportSound115').disabled=blocked;
  if($('exportAudio120'))$('exportAudio120').disabled=blocked||!project().clips.length;
  $('exportProbe51').disabled=blocked||!hasPlan;
  if($('exportFallback55'))$('exportFallback55').disabled=blocked||!previewReady||!project().clips.length;
  $('exportEnqueue51').disabled=blocked||!hasPlan||plan.stream54||q.jobs.length>=editorCore.EXPORT51_LIMITS.jobs;
  $('exportRun51').disabled=blocked||document.hidden||!q.jobs.some(j=>j.state==='queued');
  const spec=hasPlan?plan.width+' × '+plan.height+' · '+(plan.fps??30)+(plan.offline52?(plan.offlineAudio53?' FPS fixed timestamps · mixed audio · ':' FPS fixed timestamps · no audio · '):' FPS target · ')+(plan.videoBitrate/1e6).toFixed(1)+' Mbps · '+(choice.mime.split(';')[0].slice(6).toUpperCase())+' · est. '+((plan.videoBitrate+plan.audioBitrate)*plan.duration/8/1048576).toFixed(1)+' MiB'+(plan.stream54?' · local disk (direct export only)':''):choice?.mode==='original'?'Unchanged original; select Always encode or change output settings to render.':exportIssue51||'Choose a compatible project.';$('exportSpec51').textContent=typeof plain115==='function'?plain115(spec):spec;
  if($('exportDiagnostics65')&&editorCore.exportBudget65){
    try{
      let settings=null;try{settings=readExportSettings51();}catch{}
      $('exportDiagnostics65').textContent=exportDiagnostic65(choice,q.bytes(),settings);
      if(hasPlan&&!editorCore.exportBudget65(plan,q.bytes()).withinBudget){
        $('export').disabled=true;const hint=$('exportHint');if(hint&&!blocked){hint.hidden=false;hint.textContent='Export buffer is occupied by completed queue results. Remove saved results or reduce bitrate.';}
      }
    }catch(e){$('exportDiagnostics65').textContent=errorText(e);}
  }
  if($('exportPreset65')&&$('exportApply65')){const ready=typeof editorCore.exportPreset65==='function';$('exportPreset65').disabled=blocked||!ready;$('exportApply65').disabled=blocked||!ready||!$('exportPreset65').value;}
  $('exportQueueInfo51').textContent=q.jobs.length+' / '+editorCore.EXPORT51_LIMITS.jobs+' jobs · '+(q.bytes()/1048576).toFixed(1)+' MiB of 100 MiB result buffer';
  const host=$('exportQueue51');
  host.replaceChildren(...q.jobs.map(j=>{
    const row=document.createElement('div');row.className='export-queue-row';
    const p=j.choice.plan,label=document.createElement('span');label.textContent=p.width+' × '+p.height+' · '+(p.fps??30)+(j.result&&!j.preferredExact91&&!j.timingFallback82&&!p.offline52?' FPS target':' FPS')+' · '+(j.actualFormat100??j.choice.mime.split(';')[0].slice(6).toUpperCase())+(p.offline52?(p.offlineAudio53?' · mixed audio':' · video only'):'')+' · '+j.state;
    const progress=document.createElement('progress');progress.id='queueProgress51_'+j.id;progress.max=1;progress.value=j.progress;progress.hidden=j.state!=='running';progress.setAttribute('aria-label','Queued export progress');
    const b=document.createElement('button');b.type='button';b.textContent=j.state==='running'?'Cancel':'Remove';b.disabled=blocked&&j.state!=='running';b.onclick=()=>j.state==='running'?exportAbort?.abort():removeExportJob51(j.id);
    row.append(label,progress);
    if(j.result){let url=queueUrls51.get(j.id);if(!url){url=URL.createObjectURL(j.result);queueUrls51.set(j.id,url);}const a=document.createElement('a');a.href=url;a.download=j.result.name;a.textContent='Save video';a.className='primary';row.append(a);}
    if(j.verification){const report=document.createElement('span');report.className='notice';report.textContent=verificationLabel55(j.verification)+(Number.isFinite(j.duration)?' · '+j.duration.toFixed(2)+' s':'')+(j.result?' · '+(j.result.size/1048576).toFixed(1)+' MiB':'')+(j.timingFallback82?' · re-rendered frame by frame':j.preferredExact91?' · rendered frame by frame':'');row.append(report);}
    if(j.pictureNotice100){const notice=document.createElement('span');notice.className='notice';notice.textContent=j.pictureNotice100.trim();row.append(notice);}
    if(j.error){const error=document.createElement('span');error.className='notice';error.textContent=j.error;row.append(error);}
    row.append(b);return row;
  }));
}
async function runExportQueue51(){
  if(busy()||loading||document.hidden)return;
  const q=queue51(),first=q.jobs.find(j=>j.state==='queued');if(!first)return;
  // Do not discard a ready direct download for a queue that cannot start.
  if(typeof editorCore.exportBudget65!=='function'){status('Export tools need a refresh. Queued snapshots are retained.');return;}
  try{if(!editorCore.exportBudget65(first.choice.plan,q.bytes()).withinBudget){status('Queue paused: free completed result storage or remove the queued job. The snapshot is retained.');return;}}
  catch(e){status(errorText(e));return;}
  const token=generation;queueRunning51=true;previewStop();discardResult();
  const wake=typeof requestExportWake66==='function'?requestExportWake66():null;
  if(typeof waveJob!=='undefined'&&waveJob)resetWaveform(audioUI(),'Waveform inspection cancelled for export.');
  try{
    for(let j;(j=q.jobs.find(job=>job.state==='queued'));){
      const budget=typeof editorCore.exportBudget65==='function'?editorCore.exportBudget65(j.choice.plan,q.bytes()):null;
      if(!budget){status('Export tools need a refresh. Queued snapshots are retained.');break;}
      if(!budget.withinBudget){status('Queue paused: free completed result storage or remove the queued job. The snapshot is retained.');break;}
      j=q.next();if(!j)break;
      const controller=new AbortController();exportAbort=controller;
      $('export-panel').hidden=false;$('progress').value=0;if(typeof showLeft99==='function')showLeft99(0);sync();status('Rendering queued export locally. Keep this page open.');
      try{
        const {plan,mime}=j.choice,available=budget.available;
        const r=await (typeof exportThroughBreaks92==='function'?exportThroughBreaks92:renderExport82)(j.project,{...plan,recordingByteLimit:available},mime,controller.signal,p=>{if(token===generation){j.progress=p;$('progress').value=p;if(typeof showLeft99==='function')showLeft99(p);const el=$('queueProgress51_'+j.id);if(el)el.value=p;}});
        if(token!==generation)return;signalCheck(controller.signal);
        q.complete(j,new File([r.blob],'sarah-queued-'+j.id.slice(0,8)+'.'+r.ext,{type:r.blob.type}));j.verification=r.verification??null;j.duration=r.duration;j.timingFallback82=r.timingFallback82===true;j.preferredExact91=r.preferredExact91===true;j.pictureNotice100=editorCore.exportPictureNotice100(r,plan.fps??30);j.actualFormat100=r.ext.toUpperCase();status(r.timingFallback82?'Queued video ready to save. It was re-rendered frame by frame because '+(r.unverified88?'the real-time recording could not be verified':'real-time recording could not keep up')+'.':'Queued video ready to save.');
      }catch(e){if(token!==generation)return;q.fail(j,controller.signal.aborted?'Export cancelled. No partial file saved.':errorText(e),controller.signal.aborted);status(j.error+' Queue paused.');break;}
      finally{if(exportAbort===controller)exportAbort=null;if(token===generation){pruneSources();sync();}}
      if(document.hidden)break;
    }
  }finally{if(typeof releaseExportWake66==='function')releaseExportWake66(wake);if(token===generation){queueRunning51=false;$('export-panel').hidden=true;sync();}}
}
function initExport51(){
  if(!$('export51Controls')||typeof editorCore.ExportQueue51!=='function')return;
  if($('exportPurge67'))$('exportPurge67').onclick=purgeDisk67;
  for(const id of ['exportMode51','exportFormat51','exportFPS51','exportBitrate51','exportAudio51','exportEncoder51','exportEngine52','exportHardware52'])if($(id))$(id).onchange=()=>{if($('exportPreset65'))$('exportPreset65').value='';discardResult();invalidateCapability51();sync();};
  if($('exportPreset65')&&$('exportApply65')&&editorCore.exportPreset65){
    $('exportPreset65').onchange=()=>{$('exportApply65').disabled=busy()||loading||!$('exportPreset65').value;};
    $('exportApply65').onclick=applyExportPreset65;
  }
  $('exportProbe51').onclick=async()=>{const choice=exportChoice();if(!choice?.plan)return;const revision=++capabilityRevision51,owner=project();$('exportCapability51').textContent='Checking encoder capability…';
    if(choice.plan.offline52){try{const m=await import('./video-offline-export.mjs'),v=await m.supportedEncoder52(choice.plan,choice.mime.slice(6),choice.plan.hardware52);const a=choice.plan.offlineAudio53?await m.supportedAudioEncoder53(choice.plan,choice.mime.slice(6)):true;if(revision===capabilityRevision51&&owner===project())$('exportCapability51').textContent=v&&a?'WebCodecs candidate '+v.codec+(choice.plan.offlineAudio53?' + '+a.codec:'')+' is supported. Hardware preference is advisory.':'No compatible WebCodecs candidate.';}catch{if(revision===capabilityRevision51)$('exportCapability51').textContent='Offline capability check failed.';}return;}
    const v=await probeEncoder51(choice.plan,choice.mime);if(revision!==capabilityRevision51||owner!==project())return;
    $('exportCapability51').textContent=v?'Candidate codec: '+(v.supported?'supported':'not reported supported')+' · '+(v.smooth?'smooth estimate':'smoothness not confirmed')+' · '+(v.powerEfficient?'power-efficient estimate':'power efficiency not confirmed')+'. Not proof of hardware use.':'No reliable encoder capability report. Browser-managed recording may still work.';
  };
  $('exportEnqueue51').onclick=()=>{const choice=exportChoice();if(!choice?.plan||choice.plan.stream54)return;try{queue51().add(uuid(),exportProject115(),choice);sync();status('Export snapshot queued.');}catch(e){status(errorText(e));}};
  if($('exportFallback55'))$('exportFallback55').onclick=async()=>{
    if(busy()||loading||!previewReady||document.hidden)return;
    const p=project(),revision=++capabilityRevision51;
    const live=()=>revision===capabilityRevision51&&p===project()&&!busy()&&!loading&&previewReady&&!document.hidden;
    try{
      const Audio=window.AudioContext||window.webkitAudioContext;
      const recording=!!Audio&&typeof canvas.captureStream==='function'&&typeof window.MediaRecorder?.isTypeSupported==='function'&&!!editorCore.pickExportMime51(t=>MediaRecorder.isTypeSupported(t),'auto',30);
      const disk=typeof window.navigator?.storage?.getDirectory==='function'&&typeof window.navigator?.locks?.request==='function';
      const duration=timeline().duration;
      let preset=compatibilityPreset55({duration,recording,disk});
      if(!preset&&duration<=60&&typeof window.VideoEncoder==='function'&&typeof window.VideoFrame==='function'&&soundHere99()&&(window.OfflineAudioContext||window.webkitOfflineAudioContext)){
        // Probe both encoders against the actual bounded render plan before
        // modifying settings. The compatibility action never drops audio.
        const settings=editorCore.exportSettings51({profile:'compact',format:'auto',fps:30,bitrate:0,audioBitrate:128000,encoder:'auto',mode:'encode'});
        const plan=editorCore.advancedExportPlan51(p,{...editorCore.offlineAudioPlan53(p),offline52:true,offlineAudio53:true},settings);
        status('Checking local mixed-audio WebCodecs support…');
        const m=await import('./video-offline-export.mjs');
        let timer;
        try{
          const candidate=await Promise.race([(async()=>{
            for(const format of ['mp4','webm']){
              if(!live())return null;
              const v=await m.supportedEncoder52(plan,format,'no-preference'),a=await m.supportedAudioEncoder53(plan,format);
              if(v&&a)return format;
            }
            return null;
          })(),new Promise(resolve=>{timer=setTimeout(()=>resolve(null),8000);})]);
          preset=compatibilityPreset55({duration,recording,disk,offlineAudioFormat:candidate});
        }finally{clearTimeout(timer);}
      }
      if(!live())return;
      if(!preset)throw new Error('No compatible local video and audio encoder. Try a shorter project or a browser with canvas recording or mixed-audio WebCodecs support.');
      if(preset.engine==='disk')editorCore.longSequenceExportPlan54(p);
      if($('exportPreset65'))$('exportPreset65').value='';
      if($('exportSound115'))$('exportSound115').checked=true;
      discardResult();$('exportEngine52').value=preset.engine;$('exportProfile').value=preset.profile;$('exportFormat51').value=preset.format;$('exportFPS51').value=String(preset.fps);
      $('exportBitrate51').value=String(preset.bitrate);$('exportAudio51').value=String(preset.audioBitrate);$('exportEncoder51').value=preset.encoder;$('exportMode51').value=preset.mode;
      if(preset.engine==='offline-audio')$('exportHardware52').value='no-preference';
      invalidateCapability51();sync();status(exportChoice()?.plan?(preset.engine==='offline-audio'?'Compatibility preset applied: compact, 30 FPS, '+preset.format.toUpperCase()+' WebCodecs with mixed audio.':'Compatibility preset applied: compact, 30 FPS, browser-selected format, with audio.'):'Preset selected; this project still has unsupported edits. Check export details.');
    }catch(e){if(live())status(errorText(e));}
  };
  $('exportRun51').onclick=runExportQueue51;
}

function showResult(file,details){
  if($('compatible92'))$('compatible92').hidden=true;
  resultFile=file;resultUrl=URL.createObjectURL(file);
  if($('exportAudio120'))$('download').textContent=/^audio\//.test(file.type)?'Save sound':'Save video';
  $('download').href=resultUrl;$('download').download=file.name;$('result').hidden=false;
  $('result-details').textContent=details;
  if($('discardExport54'))$('discardExport54').hidden=!resultRelease54;
  $('share').hidden=true;
  try{$('share').hidden=!(navigator.canShare?.({files:[file]}));}catch{}
}
$('export').onclick=async()=>{
  const choice=exportChoice();if(!choice)return;
  if(choice.plan?.export51){
    if(typeof editorCore.exportBudget65!=='function'){status('Export tools need a refresh.');return;}
    try{if(!editorCore.exportBudget65(choice.plan,exportQueue51?.bytes()??0).withinBudget){status('Insufficient export buffer. Remove saved queue results or reduce bitrate.');return;}}catch(e){status(errorText(e));return;}
  }
  previewStop();discardResult();
  if(waveJob)resetWaveform(audioUI(),'Waveform inspection cancelled for export.');
  if(choice.mode==='original'){
    try{
      const src=sources.get(choice.original.source.id);
      let file=originalCopyFile(project(),src?.file),found=null;const token=generation,p=project();
      if(/mp4|quicktime|m4v/i.test(file.type)){
        const controller=new AbortController();exportAbort=controller;sync();status('Checking the original for a saved location…');
        try{found=await inspectOriginal92(file,{signal:controller.signal});}catch{if(controller.signal.aborted)throw aborted();}
        finally{if(exportAbort===controller){exportAbort=null;sync();}}
        if(token!==generation||p!==project())return;
        if(found?.location)file=new File([found.blob],file.name,{type:file.type,lastModified:file.lastModified});
      }
      const wide=found?.codec&&!/^avc[13]$/.test(found.codec)&&$('compatible92');
      showResult(file,choice.original.source.width+' × '+choice.original.source.height+' · '+choice.original.source.duration.toFixed(2)+' s · '+(file.size/1048576).toFixed(1)+' MB. '+(found?.location?'The place of filming and phone details were removed from the file description. Picture and sound are unchanged, and your own file keeps them.':found?'No saved location was found. Original bytes and metadata retained.':'Original bytes and metadata retained, including location if present. Share only if you intend to disclose that metadata.')+(wide?' This video is not H.264, so some phones, WhatsApp and Windows apps may not open it.':''));
      if(wide)wide.hidden=false;
      status(found?.location?'Video ready to save, without its location.':'Unchanged original ready to save. No re-encoding or quality loss from copying.');
    }catch(e){discardResult();status(errorText(e));}
    return;
  }
  const controller=new AbortController();exportAbort=controller;const token=generation;
  const wake=typeof requestExportWake66==='function'?requestExportWake66():null;
  const {plan,mime}=choice;
  $('export-panel').hidden=false;$('progress').value=0;if(typeof showLeft99==='function')showLeft99(0);sync();status(choice.mode==='disk'?'Recording directly to temporary local storage. Keep this page open.':choice.mode==='offline'?(plan.offlineAudio53?'Encoding mixed audio and video locally. Keep this page open.':'Encoding video-only frames locally. Keep this page open.'):choice.mode==='audio'?'Mixing and recording audio locally. Keep this page open.':'Recording the video locally. Keep this page open.');
  try{
    const stored=typeof exportQueue51!=='undefined'&&exportQueue51?exportQueue51.bytes():0;
    const budget=plan.export51?editorCore.exportBudget65(plan,stored):null;
    const available=budget?.available??LIMITS.recordingBytes-stored;
    if(available<1||budget&&!budget.withinBudget)throw new Error('Insufficient export buffer. Remove saved queue results or reduce bitrate.');
    const r=await (typeof exportThroughBreaks92==='function'?exportThroughBreaks92:renderExport82)(typeof exportProject115==='function'?exportProject115():project(),{...plan,recordingByteLimit:available},mime,controller.signal,p=>{$('progress').value=p;if(typeof showLeft99==='function')showLeft99(p);});
    if(token!==generation||controller.signal.aborted){if(r.release)resultCleanup54=r.release().catch(()=>{});return;}
    resultRelease54=r.release??null;
    const file=new File([r.blob],'sarah-video-edited.'+r.ext,{type:r.blob.type});
    showResult(file,plan.width+' × '+plan.height+' · '+r.duration.toFixed(2)+' s · '+(r.blob.size/1048576).toFixed(1)+' MB · '+r.ext.toUpperCase()+' · '+(plan.fps??30)+(r.preferredExact91?' FPS fixed timestamps · mixed audio. Rendered frame by frame for exact timing. Review after saving.':r.timingFallback82?' FPS fixed timestamps · mixed audio. Re-rendered frame by frame because '+(r.unverified88?'the real-time recording could not be verified':'real-time recording could not keep up')+'. Review after saving.':plan.offline52?(plan.offlineAudio53?' FPS fixed timestamps · mixed audio. Review after saving.':' FPS fixed timestamps · video only. Review after saving.'):' FPS target. Audio and colour quality must be reviewed after saving.')+(r.verification?' '+verificationLabel55(r.verification)+'. '+compatibility90(r.verification):'')+editorCore.exportPictureNotice100(r,plan.fps??30)+(r.lighter93?' Dark colours may look slightly lighter than in your clip, because this browser recorded them live.':''));
    status(plan.stream54?'Disk recording ready. Save the video before editing, clearing or closing this page.':'Local recording ready to save. Source video unchanged.');
  }catch(e){if(token===generation){discardResult();status(controller.signal.aborted?'Export cancelled. No partial file saved.':errorText(e));}}
  finally{if(typeof releaseExportWake66==='function')releaseExportWake66(wake);if(exportAbort===controller){exportAbort=null;$('export-panel').hidden=true;sync();}}
};
// W120: only the sound of the edit, as an M4A file. The switch above is about
// the video, so it does not matter here.
if($('exportAudio120'))$('exportAudio120').onclick=async()=>{
  if(busy()||loading||!project().clips.length)return;
  const Offline=window.OfflineAudioContext||window.webkitOfflineAudioContext;let plan;
  try{
    plan=editorCore.soundOnlyPlan120(project(),Number($('exportAudio51')?.value)||128000);
    if(typeof Offline!=='function'||!soundHere99())throw new Error('This browser cannot save only the sound. Try a current Safari, Chrome or Edge.');
    if(![...plan.segments.map(s=>s.clip),...plan.audioMix??[]].every(x=>sources.has(x.source.id)))throw new Error('Missing video or audio source media. Relink the original files.');
  }catch(e){status(errorText(e));return;}
  previewStop();discardResult();if(waveJob)resetWaveform(audioUI(),'Waveform inspection cancelled for export.');
  const controller=new AbortController(),signal=controller.signal,token=generation;exportAbort=controller;
  $('export-panel').hidden=false;$('progress').value=0;if(typeof showLeft99==='function')showLeft99(0);sync();status('Saving only the sound. Keep this page open.');
  const wake=typeof requestExportWake66==='function'?requestExportWake66():null;
  try{
    const mod=await import('./video-offline-export.mjs');signalCheck(signal);
    const pcm=plan.stream54&&!plan.audioMix||plan.blockAudio88?await mod.longAudio86(plan,id=>{const file=sources.get(id)?.file;if(!file)throw new Error('Source missing.');return file;},{signal}):await localExportAudioWork(inner=>renderExportAudio(plan,inner,true),signal);
    const meter=mod.loudness92(),audio=await mod.encodeSound144(plan,pcm,{format:'mp4',signal,meter,onProgress:x=>{$('progress').value=x*.9;if(typeof showLeft99==='function')showLeft99(x*.9);}});
    if(!(meter.power(0,meter.length)>1e-9))throw new Error('There is no sound to save: this edit is silent.');
    const blob=mod.muxSound120(plan,audio);await mod.verifySoundFile120(blob,plan,meter,{signal});
    if(token!==generation||signal.aborted)return;
    showResult(new File([blob],'sarah-sound.m4a',{type:'audio/mp4'}),'Only the sound · '+plan.duration.toFixed(2)+' s · '+(blob.size/1048576).toFixed(1)+' MB · M4A (AAC). Same mix as in the video.');
    status('Sound ready to save.');
  }catch(e){if(token===generation){discardResult();status(signal.aborted?'Export cancelled. No partial file saved.':errorText(e));}}
  finally{if(typeof releaseExportWake66==='function')releaseExportWake66(wake);if(exportAbort===controller){exportAbort=null;$('export-panel').hidden=true;sync();}}
};
$('cancel').onclick=()=>exportAbort?.abort();
// The clip's sound, last sample first. A video without sound stays silent.
async function reversedSound93(plan,mod,signal){
  const length=Math.round(plan.duration*plan.fps)*48000/plan.fps;let read;
  try{const pcm=await mod.longAudio86(plan,id=>{const file=sources.get(id)?.file;if(!file)throw new Error('Source missing.');return file;},{signal});read=(at,n)=>pcm.read(at,n);await read(0,Math.min(48000,length));}
  catch{
    signalCheck(signal);
    try{
      const buffer=await localExportAudioWork(inner=>renderExportAudio(plan,inner,true),signal),planes=[0,1].map(c=>buffer.getChannelData(c));
      read=async(at,n)=>planes.map(p=>{const out=new Float32Array(n);out.set(p.subarray(at,Math.min(p.length,at+n)));return out;});
    }catch{
      signalCheck(signal);const c=current();if(c&&c.volume>0&&!c.audio?.muted)throw new Error('The sound of this video could not be read, or it has none. Mute the clip, then reverse it. Nothing was changed.');
      read=async(at,n)=>[new Float32Array(n),new Float32Array(n)];
    }
  }
  return {sampleRate:48000,numberOfChannels:2,length,read:editorCore.reversePull93(read,length)};
}
async function reverseClip93(){
  if(busy()||loading||!previewReady||document.hidden)return;
  const c=current(),box=$('reverseJob93'),bar=$('reverseProgress93'),token=generation;if(!c)return;
  const problem=editorCore.reverseProblem93(c);if(problem){status(problem);return;}
  if(typeof window.VideoEncoder!=='function'||!soundHere99()){status('This browser cannot make a reversed copy. Try a current Safari, Chrome or Edge.');return;}
  previewStop();discardResult();const p=project(),controller=new AbortController(),signal=controller.signal;exportAbort=controller;
  const wake=typeof requestExportWake66==='function'?requestExportWake66():null;let url=null,probe=null,next=null;
  bar.value=0;if($('jobText93'))$('jobText93').textContent='Making a reversed copy…';box.hidden=false;sync();status('Making a reversed copy. This can take longer than the clip. Keep this page open.');
  try{
    const m=await import('./video-offline-export.mjs'),times=await pictureTimes92(c.source.id,signal),fps=times&&(times.length-1)/(times.at(-1)-times[0])>45?60:30;
    let plan=null,format=null;
    for(const profile of ['uhd','fullhd','standard']){
      const at=editorCore.reversePlan93(c,fps,profile);
      for(const f of ['mp4','webm'])if(!format&&await m.supportedEncoder52(at,f,'no-preference')&&await m.supportedAudioEncoder53(at,f)){plan=at;format=f;}
      signalCheck(signal);if(format)break;
    }
    if(!format)throw new Error('This browser has no video encoder for a reversed copy. Nothing was changed.');
    const r=await recordOffline52(plan,'video/'+format,signal,x=>{bar.value=x;});signalCheck(signal);
    const id=uuid(),file=new File([r.blob],c.source.name.replace(/\.[^.]*$/,'').slice(0,150)+' (reversed).'+format,{type:'video/'+format});
    probe=document.createElement('video');probe.playsInline=true;probe.preload='metadata';url=URL.createObjectURL(file);await loadVideo(probe,url,signal);
    if(token!==generation||p!==project())return;
    next=editorCore.useReversed93(p,c.id,{id,name:file.name,type:file.type,size:file.size,duration:probe.duration,width:probe.videoWidth,height:probe.videoHeight});
    sources.set(id,{file,url});url=null;
  }catch(e){next=null;if(token===generation)status(signal.aborted?'Reversing cancelled. Nothing was changed.':/Nothing was changed/.test(errorText(e))?errorText(e):'The reversed copy could not be made. Nothing was changed. '+errorText(e));}
  finally{
    if(probe)unload(probe);if(url)URL.revokeObjectURL(url);if(typeof releaseExportWake66==='function')releaseExportWake66(wake);
    if(exportAbort===controller)exportAbort=null;box.hidden=true;sync();
  }
  if(next&&token===generation){const size=next.clips.find(x=>x.id===c.id).source,small=size.width*size.height<c.source.width*c.source.height*.9;if(await commit(next,c.id,true)!==false)status('The clip now plays backwards, with its sound.'+(small?' This device could make the copy at '+size.width+' × '+size.height+' only.':'')+' Undo brings the original back.');}
}
// W117: a photo, or one picture of a clip, becomes a short video of its own.
async function decodedStill117(blob,read,signal){
  const url=URL.createObjectURL(blob),video=document.createElement('video');video.muted=video.playsInline=true;video.preload='auto';
  try{await loadVideo(video,url,signal);await seekVideo(video,Math.min(1,video.duration/2),signal,.0005);const shown=await acquireDecoderFrame81(video,{type:blob.type},video.currentTime,signal);try{return read(shown.source);}finally{shown.release();}}
  finally{unload(video);URL.revokeObjectURL(url);}
}
// A photo of 12 megapixels took a phone most of a minute. There it becomes Full HD, or as
// large as the largest video of the project.
function stillEdge146(){
  if(!window.matchMedia?.('(pointer:coarse)').matches)return 3840;
  return Math.min(3840,Math.max(1920,...project().clips.map(c=>Math.max(c.source.width||0,c.source.height||0))));
}
async function addStill117(picture,width,height,name,signal,onProgress){
  const {makeStill117}=await import('./video-still.mjs'),id=uuid();
  const r=await makeStill117(picture,width,height,{seconds:editorCore.FREEZE117.fileSeconds,edge:stillEdge146(),signal,onProgress,decoded:(blob,read)=>decodedStill117(blob,read,signal)});signalCheck(signal);
  const file=new File([r.blob],name.replace(/\.[^.]*$/,'').slice(0,150)+'.'+r.format,{type:'video/'+r.format}),url=URL.createObjectURL(file),probe=document.createElement('video');probe.playsInline=true;probe.preload='metadata';
  try{await loadVideo(probe,url,signal);return {id,file,url,meta:validateSource({id,name:file.name,type:file.type,size:file.size,duration:probe.duration,width:probe.videoWidth,height:probe.videoHeight})};}
  catch(e){URL.revokeObjectURL(url);throw e;}finally{unload(probe);}
}
// One job at a time, with progress and Cancel. work gives the next project.
async function stillJob117(text,work){
  previewStop();discardResult();const p=project(),box=$('reverseJob93'),bar=$('reverseProgress93'),token=generation,controller=new AbortController(),signal=controller.signal,made=[];exportAbort=controller;
  const wake=typeof requestExportWake66==='function'?requestExportWake66():null;let done=null;
  bar.value=0;$('jobText93').textContent=text;box.hidden=false;sync();status(text+' Keep this page open.');
  try{done=await work(signal,x=>{bar.value=x;},made);signalCheck(signal);if(token!==generation||p!==project())done=null;}
  catch(e){done=null;if(token===generation)status(signal.aborted?'Cancelled. Nothing was changed.':errorText(e)+' Nothing was changed.');}
  finally{
    if(typeof releaseExportWake66==='function')releaseExportWake66(wake);
    if(done)for(const s of made)sources.set(s.id,{file:s.file,url:s.url});else for(const s of made)URL.revokeObjectURL(s.url);
    if(exportAbort===controller)exportAbort=null;box.hidden=true;sync();
  }
  if(done&&token===generation&&await commit(done.project,done.select,true)!==false)status(done.say);
}
const stillsHere117=()=>typeof window.VideoEncoder==='function'&&typeof window.VideoFrame==='function'&&soundHere99();
async function freezePicture117(){
  if(busy()||loading||!previewReady||document.hidden)return;
  const c=current(),p=project();if(!c)return;const time=Math.max(c.start,Math.min(c.end,player.currentTime)),problem=editorCore.freezeProblem117(p,c.id,time);if(problem){status(problem);return;}
  if(!stillsHere117()){status('This browser cannot make a frozen picture. Try a current Safari, Chrome or Edge.');return;}
  const seconds=Number($('freezeSeconds117').value),at=inFrame92(editorCore.freezeAt117(p,c.id,time).picture,c.end);
  await stillJob117('Freezing the picture…',async(signal,progress,made)=>{
    const src=sources.get(c.source.id),video=document.createElement('video'),canvas=document.createElement('canvas');video.muted=video.playsInline=true;video.preload='auto';
    try{
      await loadVideo(video,src.url,signal);await seekVideo(video,at,signal,.0005);await rightPicture92(video,await pictureTimes92(c.source.id,signal),at,signal);
      const shown=await acquireDecoderFrame81(video,c.source,at,signal);try{canvas.width=video.videoWidth;canvas.height=video.videoHeight;canvas.getContext('2d').drawImage(shown.source,0,0,canvas.width,canvas.height);}finally{shown.release();}
      const still=await addStill117(canvas,canvas.width,canvas.height,c.source.name.replace(/\.[^.]*$/,'')+' (still)',signal,progress);made.push(still);
      const id=uuid();return {project:editorCore.insertFreeze117(p,c.id,time,still.meta,id,uuid(),seconds),select:id,say:'The picture is held for '+seconds+' second'+(seconds===1?'':'s')+'. Undo takes it back.'};
    }finally{unload(video);canvas.width=canvas.height=1;}
  });
}
async function addPhotos117(files){
  if(!files.length||busy())return;
  if(!stillsHere117()){status('This browser cannot turn a photo into a clip. Try a current Safari, Chrome or Edge.');return;}
  const failures=[];
  await stillJob117(files.length===1?'Adding the photo…':'Adding '+files.length+' photos…',async(signal,progress,made)=>{
    let next=project(),last=null;
    for(const [i,file] of files.entries()){
      signalCheck(signal);const url=URL.createObjectURL(file),img=new Image();
      try{
        const type=editorCore.photoType95(file);if(!type)throw new Error('Choose a JPEG, PNG, WebP or HEIC photo.');
        if(file.size<1||file.size>editorCore.PHOTO_LIMITS95.bytes)throw new Error('Choose a photo of up to 48 MiB.');
        editorCore.photoHeader95(new Uint8Array(await file.arrayBuffer()),type);signalCheck(signal);await openPhoto95(img,url,type,signal);signalCheck(signal);
        const still=await addStill117(img,img.naturalWidth,img.naturalHeight,file.name||'photo',signal,x=>progress((i+x)/files.length));made.push(still);
        const id=uuid();next=editorCore.addClipFitted98(next,still.meta,id);next=editorCore.editClip(next,id,{start:0,end:editorCore.FREEZE117.photoSeconds});last=id;
      }catch(e){signalCheck(signal);failures.push(errorText(e));}
      finally{img.onload=img.onerror=null;img.removeAttribute('src');URL.revokeObjectURL(url);}
    }
    if(!last)throw new Error(failures[0]);
    const n=made.length;return {project:next,select:last,say:(n===1?'The photo is a clip of 3 seconds.':n+' photos are clips of 3 seconds each.')+' Trim to change the length, up to 10 seconds.'+(failures.length?' '+failures.length+' could not be added: '+failures[0]:'')};
  });
}
$('freeze117')?.addEventListener('click',()=>void freezePicture117());
// On Android the next pick waits until the copy of the last one is kept.
function unkept146(){const a=autosave90;if(!/Android/.test(navigator.userAgent)||!a.on||a.failed||!(a.saving||a.pending))return false;const held=new Set((a.last?.clips??[]).map(c=>c.source.id));return project().clips.some(c=>!held.has(c.source.id));}
document.addEventListener('click',e=>{if(e.target?.type==='file'&&unkept146()){e.preventDefault();e.stopPropagation();status('Saving your video on this phone first. Try again in a moment.');}},true);
document.addEventListener('change',e=>{if(e.target?.type==='file')lookAfter146();},true);document.addEventListener('visibilitychange',()=>{if(!document.hidden)lookAfter146();});
$('photos117')?.addEventListener('change',()=>{const files=[...$('photos117').files];$('photos117').value='';void addPhotos117(files);});
$('reverseClip93')?.addEventListener('click',()=>void reverseClip93());
$('reverseCancel93')?.addEventListener('click',()=>exportAbort?.abort());
if($('compatible92'))$('compatible92').onclick=()=>{
  if(busy()||loading)return;const format=$('exportFormat51');if(!format)return;
  format.value='mp4';format.dispatchEvent(new Event('change',{bubbles:true}));
  if(exportChoice()?.plan)$('export').click();else{format.value='auto';format.dispatchEvent(new Event('change',{bubbles:true}));status('This browser cannot make an H.264 copy. Try Safari on iPhone, or Chrome on Android, Windows or Mac.');}
};
if($('discardExport54'))$('discardExport54').onclick=()=>{discardResult();status('Temporary export discarded. Original media is unchanged.');sync();};
$('share').onclick=async()=>{if(!resultFile)return;try{await navigator.share({files:[resultFile],title:/^audio\//.test(resultFile.type)?'SARAH AI sound':'SARAH AI video'});}catch(e){if(e.name!=='AbortError')status('Sharing unavailable. Use '+$('download').textContent+'.');}};
function initInspector(){
  const picker=$('quick-panels');
  if(!picker)return; // Older cached HTML still exposes all fieldsets.
  const buttons=[...picker.querySelectorAll('button[data-panel]')];
  const panels=buttons.map(button=>$(button.dataset.panel));
  if(![3,4].includes(buttons.length)||panels.some(panel=>!panel))return;
  if(buttons.length===4&&!advancedUI()){buttons.pop();panels.pop();}
  const select=index=>{
    buttons.forEach((button,i)=>button.setAttribute('aria-pressed',String(i===index)));
    panels.forEach((panel,i)=>{panel.hidden=i!==index;});
  };
  buttons.forEach((button,i)=>button.addEventListener('click',()=>select(i)));
  select(0);picker.hidden=false;
}

function drawTimedText(ctx,w,h,c,time,kind){
  const t=Math.min(time,c.end-1e-6),cues=editorCore.activeTextCues(c,t,kind),hits=[];
  if(!cues.length)return hits;
  const segmenter=!editorCore.captionGraphemes60&&typeof Intl.Segmenter==='function'?new Intl.Segmenter(undefined,{granularity:'grapheme'}):null;
  ctx.save();try{
    for(const pos of ['top','center','bottom','free']){
      const group=cues.filter(q=>(q.placement?'free':q.style.position)===pos);if(!group.length)continue;
      const blocks=group.map(q=>{
        const s=q.style,a=editorCore.textCueAnimation(q,t,clipSpeed(c)),font=editorCore.fontFamily124(s.font);
        let size=Math.max(6,Math.min(Math.min(w,h)*s.size/100,h/((pos==='free'?1:group.length)*8))),lines=[];
        const layout=()=>{ctx.font=(s.bold?'bold ':'')+size+'px '+font;lines=[];
          let offset=0;for(const paragraph of a.text.split('\n')){
            // Grapheme clusters prevent splitting a combining character or emoji.
            const parts=editorCore.captionGraphemes60?editorCore.captionGraphemes60(paragraph):segmenter?Array.from(segmenter.segment(paragraph),p=>p.segment):Array.from(paragraph);
            let text='',from=offset;for(const ch of parts){if(text&&ctx.measureText(text+ch).width>w*.84){lines.push({text,from});from+=text.length;text='';}text+=ch;}lines.push({text,from});offset+=paragraph.length+1;
          }
        };layout();while(lines.length>5&&size>6){size=Math.max(6,size*.85);layout();}
        if(lines.length>5){lines=lines.slice(0,5);lines[4]={...lines[4],text:lines[4].text+'…'};}
        return {q,s,a,font,size,lines,height:lines.length*size*1.25+size*.65};
      });
      const total=blocks.reduce((n,b)=>n+b.height,0);let y=pos==='top'?h*.05:pos==='center'?(h-total)/2:h*.95-total;
      for(const b of blocks){
        const {q,s,a,font,size,lines,height}=b;
        ctx.font=(s.bold?'bold ':'')+size+'px '+font;ctx.textAlign=s.align;ctx.textBaseline='top';
        const boxWidth=Math.min(w*.92,Math.max(...lines.map(line=>ctx.measureText(line.text).width))+size*.7);
        const anchor=s.align==='left'?w*.07:s.align==='right'?w*.93:w/2,baseLeft=s.align==='left'?anchor-size*.35:s.align==='right'?anchor-boxWidth+size*.35:anchor-boxWidth/2;
        const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
        const left=clamp(q.placement?q.placement.x*w-boxWidth/2:baseLeft,0,w-boxWidth),top=clamp((q.placement?q.placement.y*h-height/2:y)+a.slide*h*.07,0,Math.max(0,h-height));
        const x=s.align==='left'?left+size*.35:s.align==='right'?left+boxWidth-size*.35:left+boxWidth/2;
        const motion=q.motion?editorCore.graphicMotionAt(q,t,clipSpeed(c)):null;
        const alpha=a.alpha*(motion?.alpha??1),cx=left+boxWidth/2,cy=top+height/2;
        if(motion){ctx.save();ctx.translate(cx+motion.x*w,cy+motion.y*h);ctx.scale(motion.scale,motion.scale);ctx.translate(-cx,-cy);}
        try{
        ctx.globalAlpha=s.backgroundOpacity*alpha*(a.text?1:0);ctx.fillStyle=s.background;editorCore.drawBox124(ctx,s,size,left,top,boxWidth,height);
        ctx.globalAlpha=alpha;ctx.fillStyle=s.color;const word=s.animation==='karaoke'?editorCore.activeCaptionWord(q,t):null;
        lines.forEach(({text,from},i)=>{
          const lineTop=top+size*.3+i*size*1.25,rtl=editorCore.captionDirection60?editorCore.captionDirection60(text,q.direction)==='rtl':/^[\s\p{P}\p{N}]*[\p{Script=Arabic}\p{Script=Hebrew}]/u.test(text);
          ctx.direction=rtl?'rtl':'ltr';ctx.fillStyle=s.color;editorCore.drawLetters124(ctx,s,size,text,x,lineTop,w*.84);
          if(word&&word.from<from+text.length&&word.to>from){
            if(editorCore.mixedCaptionDirection60?.(text)){ctx.fillStyle=q.highlight??'#ffe45c';ctx.fillText(text,x,lineTop,w*.84);return;}
            const a=Math.max(0,word.from-from),b=Math.min(text.length,word.to-from),full=ctx.measureText(text).width;
            const begin=ctx.measureText(text.slice(0,a)).width,end=ctx.measureText(text.slice(0,b)).width,lineLeft=s.align==='left'?x:s.align==='right'?x-full:x-full/2;
            const progress=Math.max(0,Math.min(1,(t-word.start)/(word.end-word.start)));
            // Highlight the active word; a progressive underline shows sub-word progress.
            const markLeft=lineLeft+(rtl?full-end:begin),markWidth=Math.max(0,end-begin);
            ctx.save();try{ctx.beginPath();ctx.rect(markLeft,lineTop-size*.15,markWidth,size*1.35);ctx.clip();ctx.fillStyle=q.highlight??'#ffe45c';ctx.fillText(text,x,lineTop,w*.84);}finally{ctx.restore();}
            ctx.fillStyle=q.highlight??'#ffe45c';ctx.fillRect(rtl?markLeft+markWidth*(1-progress):markLeft,lineTop+size*1.08,markWidth*progress,Math.max(1,size*.06));
          }
        });
        }finally{if(motion)ctx.restore();}
        if(alpha>0&&a.text){const scale=motion?.scale??1;hits.push({id:q.id,left:(cx-boxWidth*scale/2)/w+(motion?.x??0),top:(cy-height*scale/2)/h+(motion?.y??0),width:boxWidth*scale/w,height:height*scale/h,...(motion?{baseX:cx/w,baseY:cy/h,baseWidth:boxWidth/w,baseHeight:height/h}:{})});}y+=height;
      }
    }
  }finally{ctx.restore();}
  return hits;
}
let textOwner=null,textSelection=null,subtitleDownloadUrl=null,subtitleDownloadOwner=null;
const textFields=['Kind','Text','Start','End','Font','Size','Color','Background','BackgroundOpacity','Bold','Align','Position','Animation'];
function releaseSubtitleDownload(){if(subtitleDownloadUrl)URL.revokeObjectURL(subtitleDownloadUrl);subtitleDownloadUrl=null;subtitleDownloadOwner=null;const a=$('subtitleDownload');if(a){a.hidden=true;a.removeAttribute('href');}}
function localCaptionRecognizer(){
  const R=window.SpeechRecognition||window.webkitSpeechRecognition,ua=navigator.userAgent||'',version=Number(ua.match(/Chrome\/(\d+)/)?.[1]);
  return R&&version>=142&&!/Android|Mobile|iPhone|iPad/i.test(ua)&&typeof R.available==='function'&&'processLocally' in R.prototype?R:null;
}
function syncTextUI(force=false){
  if(!$('textPanel')||typeof editorCore.setTextCue!=='function')return;
  const c=current(),p=project(),blocked=busy()||loading||!previewReady;
  if(subtitleDownloadOwner&&subtitleDownloadOwner!==p)releaseSubtitleDownload();
  canvas.classList.toggle('text-draggable',!!c?.textCues?.length&&!blocked);
  $('textPanel').hidden=!c;if(!c){textOwner=null;textSelection=null;if($('captionReview60'))syncCaptionReview60();return;}
  if(force||textOwner!==c){
    const same=textOwner?.id===c.id;textOwner=c;
    if(!same){textSelection=null;wordSelection=0;}
    const list=c.textCues??[];if(textSelection&&!list.some(q=>q.id===textSelection))textSelection=null;
    const empty=document.createElement('option');empty.value='';empty.textContent='New text';
    $('textCueList').replaceChildren(empty,...list.map(q=>{const o=document.createElement('option');o.value=q.id;o.textContent=q.kind+' · '+q.start.toFixed(2)+'–'+q.end.toFixed(2)+'s · '+q.text.slice(0,45);return o;}));
    $('textCueList').value=textSelection??'';
    const q=list.find(q=>q.id===textSelection),t=Math.max(c.start,Math.min(c.end-.001,player.currentTime||c.start)),style=q?.style??editorCore.TEXT_DEFAULT_STYLE;
    const values={Kind:q?.kind??'caption',Text:q?.text??'',Start:q?.start??t,End:q?.end??Math.min(c.end,t+2*clipSpeed(c)),Font:style.font,Size:style.size,Color:style.color,Background:style.background,BackgroundOpacity:style.backgroundOpacity,Bold:style.bold,Align:style.align,Position:style.position,Animation:style.animation};
    for(const key of textFields){const el=$('textCue'+key);if(key==='Bold')el.checked=values[key];else el.value=String(values[key]);}
    for(const key of ['Start','End'])$('textCue'+key).max=String(c.source.duration);
    if($('textCueMotion'))syncGraphicFields('textCue',q?.motion,blocked);
    if($('textCueLanguage60')){$('textCueLanguage60').value=q?.language??'';$('textCueDirection60').value=q?.direction??'auto';}
    if($('textCueFree')){$('textCueFree').checked=!!q?.placement;$('textCueX').value=String((q?.placement?.x??.5)*100);$('textCueY').value=String((q?.placement?.y??(style.position==='top'?.12:style.position==='bottom'?.88:.5))*100);$('textCueHighlight').value=q?.highlight??'#ffe45c';syncedWordInputs(q,true);}
  }
  if($('textCueMotion')&&$('textCueMotionDuration')){$('textCueMotion').disabled=blocked||typeof editorCore.validateGraphicMotion!=='function';$('textCueMotionDuration').disabled=$('textCueMotion').disabled;}
  if($('textCueLanguage60')){$('textCueLanguage60').disabled=blocked||!editorCore.canonicalCaptionLanguage60;$('textCueDirection60').disabled=$('textCueLanguage60').disabled;}
  $('textCueRemove').disabled=blocked||!textSelection;
  syncedWordInputs(selectedTextCue());if($('subtitleTimeline'))syncSubtitleTimeline(timeline(),Number($('projectSeek').value));
  $('captionAuto').disabled=blocked||!localCaptionRecognizer();
  $('captionHint').textContent=localCaptionRecognizer()?'Device-only experimental recognition: installed language pack required. Select up to 20 seconds; timing uses 4-second windows and audio-energy-assisted word intervals. Review against the audio.':'Device-only recognition is unavailable in this browser. Import subtitles or type captions instead.';
  if($('captionReview60'))syncCaptionReview60();
  const has=projectCaptionPresent(p);$('subtitleSrt').disabled=$('subtitleVtt').disabled=blocked||!has;
}
// W124: what the Text tool of the new look needs. Titles only; captions keep their own part.
const texts124={
  ready:()=>textCanEdit()&&!!current(),
  list:()=>(current()?.textCues??[]).filter(q=>q.kind==='title').sort((a,b)=>a.start-b.start),
  selected:()=>{const q=selectedTextCue();return q?.kind==='title'?q:null;},
  time:()=>player.currentTime,
  range:()=>{const c=current();return c?[c.start,c.end]:[0,0];},
  select(id){
    const c=current(),q=c?.textCues?.find(q=>q.id===id);textDraft124=null;textSelection=q?.id??null;wordSelection=0;syncTextUI(true);
    if(q&&texts124.ready()&&(player.currentTime<q.start||player.currentTime>=q.end)){previewStop();void choose(c.id,{time:Math.max(c.start,Math.min(c.end-.001,q.start+Math.min(.5,(q.end-q.start)/2)))});}
  },
  add({style,motion}){
    const c=current();if(!c||!texts124.ready())return false;
    const long=Math.min(3*clipSpeed(c),c.end-c.start),start=Math.max(c.start,Math.min(player.currentTime,c.end-long)),q={id:uuid(),kind:'title',text:'Your text',start,end:start+long,style:{...style},...(motion?{motion:{...motion}}:{})};
    try{const next=editorCore.setTextCue(project(),c.id,q);previewStop();textDraft124=null;textSelection=q.id;if(commit(next)===false)return false;texts124.settle();return true;}catch(e){status(errorText(e));return false;}
  },
  // Null in a patch takes a part away: the outline, the movement or a dragged place.
  next(patch){
    const q=texts124.selected();if(!q)return null;const cue={...q,...patch,style:{...q.style,...patch.style}};
    for(const k of ['motion','placement'])if(cue[k]===null)delete cue[k];for(const k of STYLE_EXTRAS124)if(!cue.style[k])delete cue.style[k];return cue;
  },
  draft(patch){const cue=texts124.next(patch);if(!cue||!texts124.ready()||!cue.text.trim())return;textDraft124={owner:project(),clip:current().id,cue};if(player.currentTime<cue.start||player.currentTime>=cue.end)texts124.settle();else if(player.paused)paint();},
  edit(patch){
    const c=current(),q=texts124.selected(),cue=texts124.next(patch);textDraft124=null;if(!cue||!texts124.ready())return false;
    if(!cue.text.trim()||JSON.stringify(cue)===JSON.stringify(q)){paint();return false;}
    try{const next=editorCore.setTextCue(project(),c.id,cue);previewStop();if(commit(next)===false)return false;if(!('start' in patch||'end' in patch))texts124.settle();return true;}catch(e){status(errorText(e));paint();return false;}
  },
  // Words can only be judged where they are shown: not before or after them, nor while they still move in.
  settle(){
    const c=current(),q=texts124.selected();if(!q||!player.paused)return;const speed=clipSpeed(c),span=q.end-q.start,a=q.style.animation;
    const need=Math.min(span*.65,speed*(q.motion?q.motion.duration+.05:a==='typewriter'?1.55:a==='none'?0:.35));
    if(player.currentTime<q.start+need||player.currentTime>=q.end)void choose(c.id,{time:Math.min(c.end-.001,q.start+need)});
  },
  remove(){const c=current(),q=texts124.selected();if(!q||!texts124.ready())return;const next=editorCore.removeTextCue(project(),c.id,q.id);textDraft124=null;textSelection=null;previewStop();commit(next);}
};
let subtitleState=null,captionRecognitionJob=null,wordSelection=0,customTextTemplate=null;
const textStyleFields={font:'Font',size:'Size',color:'Color',background:'Background',backgroundOpacity:'BackgroundOpacity',bold:'Bold',align:'Align',position:'Position',animation:'Animation'};
const selectedTextCue=()=>current()?.textCues?.find(q=>q.id===textSelection);
const textCanEdit=()=>!busy()&&!loading&&previewReady&&!document.hidden;
// W124: the text being typed or changed in the new look, shown at once.
let textDraft124=null;
function textPreviewClip(c){
  if(typeof textDraft124!=='undefined'&&textDraft124&&textDraft124.owner===project()&&textDraft124.clip===c.id&&!textLayerDrag)return {...c,textCues:c.textCues.map(q=>q.id===textDraft124.cue.id?textDraft124.cue:q)};
  const d=textLayerDrag;if(!d||d.owner!==project()||d.clip!==c||!d.next||!player.paused||player.seeking||Math.abs(player.currentTime-d.time)>.01)return c;
  return {...c,textCues:c.textCues.map(q=>q.id===d.cue.id?{...q,placement:d.next}:q)};
}
function cancelTextDrag(repaint=true){
  const d=textLayerDrag;textLayerDrag=null;if(d){try{if(canvas.hasPointerCapture(d.pointer))canvas.releasePointerCapture(d.pointer);}catch{}}
  if(repaint&&d&&textCanEdit()&&player.paused)paint();
}
function initTextDrag(){
  const valid=d=>textCanEdit()&&player.paused&&!player.seeking&&current()===d.clip&&project()===d.owner&&Math.abs(player.currentTime-d.time)<=.01&&canvas.width===d.width&&canvas.height===d.height;
  const rectEqual=(a,b)=>['left','top','width','height'].every(k=>Math.abs(a[k]-b[k])<=1);
  canvas.addEventListener('pointerdown',e=>{
    const c=current(),h=textPreviewHits;if(e.button!==0||e.isPrimary===false||textLayerDrag||!c||!h||h.owner!==project()||h.clip!==c||Math.abs(h.time-player.currentTime)>.01||canvas.hidden)return;
    const rect=canvas.getBoundingClientRect(),d={pointer:e.pointerId,owner:project(),clip:c,time:player.currentTime,width:canvas.width,height:canvas.height,rect};
    if(!valid(d))return;const pt=editorCore.visualCanvasPoint(rect,d.width,d.height,e.clientX,e.clientY);
    const hit=pt&&[...h.hits].reverse().find(b=>pt.x>=b.left&&pt.x<=b.left+b.width&&pt.y>=b.top&&pt.y<=b.top+b.height);if(!hit)return;
    const cue=c.textCues.find(q=>q.id===hit.id);if(!cue)return;
    if(cue.kind==='title'&&c.effects42?.composite58?.order==='titles-first'&&editorCore.hitVisualLayer(c,d.time,d.width,d.height,pt))return;if(c.effects42?.track?.textId===cue.id){status('Remove tracking before dragging this text cue.');return;}
    try{canvas.setPointerCapture(e.pointerId);}catch{return;}
    e.preventDefault();e.stopImmediatePropagation();
    textSelection=cue.id;wordSelection=0;syncTextUI(true);
    textLayerDrag={...d,cue,pt,hit,clientX:e.clientX,clientY:e.clientY,next:null};
  },true);
  canvas.addEventListener('pointermove',e=>{
    const d=textLayerDrag;if(d?.pointer!==e.pointerId)return;
    if(!valid(d)||!rectEqual(canvas.getBoundingClientRect(),d.rect)){cancelTextDrag();return;}
    if(!d.next&&Math.hypot(e.clientX-d.clientX,e.clientY-d.clientY)<3)return;
    const pt=editorCore.visualCanvasPoint(d.rect,d.width,d.height,e.clientX,e.clientY);if(!pt){cancelTextDrag();return;}
    const clamp=(v,half)=>Math.max(half,Math.min(1-half,v));d.next={x:clamp((d.hit.baseX??(d.hit.left+d.hit.width/2))+pt.x-d.pt.x,(d.hit.baseWidth??d.hit.width)/2),y:clamp((d.hit.baseY??(d.hit.top+d.hit.height/2))+pt.y-d.pt.y,(d.hit.baseHeight??d.hit.height)/2)};
    e.preventDefault();e.stopImmediatePropagation();paint();
  },true);
  canvas.addEventListener('pointerup',e=>{
    const d=textLayerDrag;if(d?.pointer!==e.pointerId)return;
    e.preventDefault();e.stopImmediatePropagation();cancelTextDrag(false);
    if(d.next&&valid(d)&&rectEqual(canvas.getBoundingClientRect(),d.rect)){try{commit(editorCore.setTextCue(d.owner,d.clip.id,{...d.cue,placement:d.next}));status('Text placement saved.');return;}catch(err){status(errorText(err));}}
    if(textCanEdit()&&player.paused)paint();
  },true);
  for(const event of ['pointercancel','lostpointercapture'])canvas.addEventListener(event,e=>{if(textLayerDrag?.pointer===e.pointerId)cancelTextDrag();},true);
}
function subtitleInfo(t,c,q){
  const s=t.byId.get(c.id);if(!s||!q||q.end<=s.sourceStart||q.start>=s.sourceEnd)return null;
  return {c,q,s,start:s.projectStart+(Math.max(q.start,s.sourceStart)-s.sourceStart)/s.speed,end:s.projectStart+(Math.min(q.end,s.sourceEnd)-s.sourceStart)/s.speed};
}
function subtitleItems(p,t){
  return t.segments.flatMap(s=>(p.clips[s.index].textCues??[]).map(q=>subtitleInfo(t,p.clips[s.index],q)).filter(Boolean)).sort((a,b)=>a.start-b.start||a.end-b.end);
}
function syncSubtitleTimeline(t,time){
  const root=$('subtitleTimeline');if(!root||typeof editorCore.trimTextCue!=='function')return;
  const p=project(),c=current(),q=selectedTextCue(),ready=textCanEdit(),blocked=busy()||loading||document.hidden;
  if(typeof textTrimDrag!=='undefined'&&textTrimDrag&&(textTrimDrag.owner!==p||textTrimDrag.c!==c||textTrimDrag.q!==q||!ready))cancelSubtitleTrim();
  const prior=subtitleState;
  if(prior?.p!==p||prior?.c!==c||prior?.q!==q||prior?.blocked!==blocked||prior?.ready!==ready){
    const items=subtitleItems(p,t),rows=[],ends=[];
    for(const item of items){
      let lane=ends.findIndex(v=>v<=item.start+1e-8);if(lane<0){lane=rows.length;rows.push(document.createElement('div'));rows[lane].className='subtitle-lane';}
      ends[lane]=item.end;
      const b=document.createElement('button');b.type='button';b.className='subtitle-strip';b.dataset.kind=item.q.kind;
      b.style.left=visualPercent(item.start,t.duration);b.style.width=visualPercent(item.end-item.start,t.duration);b.textContent=item.q.text;b.dir=item.q.direction??'auto';if(item.q.language)b.lang=item.q.language;b.title=item.q.kind+' · '+item.start.toFixed(2)+'–'+item.end.toFixed(2)+'s · '+item.q.text;
      b.setAttribute('aria-label',b.title);b.setAttribute('aria-pressed',String(item.c===c&&item.q===q));b.disabled=blocked;
      b.onclick=async()=>{if(project()!==p||busy()||loading)return;const at=Math.max(item.c.start,Math.min(item.c.end-.001,item.q.start));await choose(item.c.id,{time:at});if(project()===p&&current()===item.c){textSelection=item.q.id;wordSelection=0;syncTextUI(true);syncSubtitleTimeline(t,item.start);}};
      rows[lane].append(b);
    }
    $('subtitleRows').replaceChildren(...rows);root.hidden=!items.length;
    subtitleState={p,c,q,blocked,ready,items,info:q&&c?subtitleInfo(t,c,q):null};
  }
  const i=subtitleState.info;
  for(const [edge,key] of [['start','Start'],['end','End']]){
    const h=$('subtitleTrim'+key),row=$('subtitleHandle'+key+'Row');row.hidden=!i;
    h.disabled=!i||!ready; if(i){
      const pending=textTrimDrag?.next?.clips.find(c=>c.id===i.c.id)?.textCues?.find(q=>q.id===i.q.id);
      const shown=pending?subtitleInfo(t,i.c,pending):i;
      h.style.setProperty('--handle-pos',visualPercent(shown[edge],t.duration));
      h.setAttribute('aria-valuemin',String(i.c.start));h.setAttribute('aria-valuemax',String(i.c.end));h.setAttribute('aria-valuenow',String((pending??i.q)[edge]));h.setAttribute('aria-valuetext',(pending??i.q)[edge].toFixed(3)+' source seconds');
    }
  }
}
function cancelSubtitleTrim(){
  const d=textTrimDrag;textTrimDrag=null;if(d)try{if(d.handle.hasPointerCapture(d.pointer))d.handle.releasePointerCapture(d.pointer);}catch{}
}
function initSubtitleTimeline(){
  if(!$('subtitleTimeline'))return;
  const geometry=()=>{const r=$('visualRail').getBoundingClientRect();return {width:r.width,left:r.left??0,scroll:$('visualViewport')?.scrollLeft??0};};
  const valid=d=>{const g=geometry();return textCanEdit()&&project()===d.owner&&current()===d.c&&subtitleState?.info?.q===d.q&&Math.abs(g.width-d.width)<=1&&Math.abs(g.left-d.left)<=1&&Math.abs(g.scroll-d.scroll)<=1&&!(typeof document!=='undefined'&&document.hidden);};
  const update=(d,e)=>{
    if(!valid(d)||!Number.isFinite(e.clientX)){cancelSubtitleTrim();syncSubtitleTimeline(timeline(),0);return false;}
    if(!d.moved&&Math.abs(e.clientX-d.x)<3)return true;
    d.moved=true;
    let target=d[d.edge]+(e.clientX-d.x)*d.t.duration/d.width;
    const playhead=Number($('projectSeek').value),snap=[d.s.projectStart,d.s.projectEnd,playhead,...subtitleState.items.filter(i=>i.c===d.c&&i.q!==d.q).flatMap(i=>[i.start,i.end])],threshold=Math.min(.5,8*d.t.duration/d.width);
    const nearest=snap.filter(n=>Number.isFinite(n)&&Math.abs(n-target)<=threshold).sort((a,b)=>Math.abs(a-target)-Math.abs(b-target))[0];if(nearest!==undefined&&!e.altKey&&$('visualSnap')?.checked!==false)target=nearest;
    try{d.next=editorCore.trimTextCue(d.owner,d.c.id,d.q.id,d.edge,d.s.sourceStart+(target-d.s.projectStart)*d.s.speed);}catch{d.next=null;}
    syncSubtitleTimeline(d.t,playhead);return textTrimDrag===d;
  };
  for(const [edge,key] of [['start','Start'],['end','End']]){
    const h=$('subtitleTrim'+key);
    h.addEventListener('pointerdown',e=>{
      const i=subtitleState?.info;if(e.button!==0||e.isPrimary===false||!Number.isFinite(e.clientX)||!i||!textCanEdit()||textTrimDrag)return;
      const g=geometry(),t=timeline();if(!Number.isFinite(g.width)||g.width<=0||t.duration<=0)return;
      previewStop();try{h.setPointerCapture(e.pointerId);}catch{return;}
      textTrimDrag={...i,...g,owner:project(),pointer:e.pointerId,handle:h,x:e.clientX,t,edge,next:null,moved:false};e.preventDefault();
    });
    h.addEventListener('pointermove',e=>{
      const d=textTrimDrag;if(d?.pointer!==e.pointerId)return;
      if(update(d,e))e.preventDefault();
    });
    h.addEventListener('pointerup',e=>{
      const d=textTrimDrag;if(d?.pointer!==e.pointerId||!update(d,e))return;cancelSubtitleTrim();
      if(d.next&&valid(d)){commit(d.next);status('Subtitle timing updated.');}else syncSubtitleTimeline(timeline(),0);
    });
    for(const event of ['pointercancel','lostpointercapture'])h.addEventListener(event,e=>{if(textTrimDrag?.pointer===e.pointerId){cancelSubtitleTrim();syncSubtitleTimeline(timeline(),0);}});
    h.addEventListener('keydown',e=>{if(e.key==='Escape'&&textTrimDrag){e.preventDefault();cancelSubtitleTrim();syncSubtitleTimeline(timeline(),0);return;}const i=subtitleState?.info;if(!i||!textCanEdit()||!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();
      const value=e.key==='Home'?i.c.start:e.key==='End'?i.c.end:i.q[edge]+(e.key==='ArrowLeft'?-1:1)*(e.shiftKey ? .5 : .05)*i.s.speed;
      try{previewStop();commit(editorCore.trimTextCue(project(),i.c.id,i.q.id,edge,value));status('Subtitle timing updated.');}catch(err){status(errorText(err));}
    });
  }
}
function captionLanguage(){
  const value=$('captionLanguage').value==='custom'?($('captionCustomLanguage')?.value??'').trim():$('captionLanguage').value;
  if(!value||value.length>40)throw new Error('Choose a valid speech language tag.');
  try{return new Intl.Locale(value).toString();}catch{throw new Error('Choose a valid speech language tag (e.g. hi-IN).');}
}
function syncedWordInputs(q,reset=false){
  if(!$('captionWords'))return;
  if(reset){
    const words=q?.words??[];wordSelection=Math.min(wordSelection,Math.max(0,words.length-1));
    $('captionWords').replaceChildren(...words.map((w,i)=>{const o=document.createElement('option');o.value=String(i);o.textContent=q.text.slice(w.from,w.to)+' · '+w.start.toFixed(3)+'–'+w.end.toFixed(3)+'s';return o;}));
    $('captionWords').value=String(wordSelection);
    const w=words[wordSelection];$('wordStart').value=w?String(w.start):'';$('wordEnd').value=w?String(w.end):'';
  }
  const blocked=!textCanEdit(),has=!!q?.words?.length;
  $('estimateWords').disabled=blocked||q?.kind!=='caption';
  for(const key of ['captionWords','wordStart','wordEnd','wordSetStart','wordSetEnd','wordApply','wordSeek'])$(key).disabled=blocked||!has;
}
function readTextStyle(){
  const result={};for(const [k,key] of Object.entries(textStyleFields)){const el=$('textCue'+key);result[k]=k==='bold'?el.checked:['size','backgroundOpacity'].includes(k)?(el.value===''?NaN:Number(el.value)):el.value;}return result;
}
function applyTextStyle(s){for(const [k,key] of Object.entries(textStyleFields)){const el=$('textCue'+key);if(k==='bold')el.checked=s[k];else el.value=String(s[k]);}}
function initTextW39(){
  if(!$('textTemplate')||typeof editorCore.estimateCaptionWords!=='function')return;
  initTextDrag();initSubtitleTimeline();
  $('applyTextTemplate').onclick=()=>{const k=$('textTemplate').value,graphic=editorCore.GRAPHIC_TITLE_TEMPLATES?.[k],s=k==='custom'?customTextTemplate?.style:graphic?.style??editorCore.TEXT_TEMPLATES[k];if(!s)return;applyTextStyle(s);if($('textCueMotion'))syncGraphicFields('textCue',k==='custom'?customTextTemplate.motion:graphic?.motion);if(graphic)$('textCueKind').value='title';else if(s.animation==='karaoke'||k==='accessible')$('textCueKind').value='caption';status('Template selected. Apply text to save.');};
  $('saveTextTemplate').onclick=()=>{try{customTextTemplate={style:readTextStyle(),motion:$('textCueMotion')?graphicFieldValue('textCue'):null};}catch(e){status(errorText(e));return;}$('textTemplate').querySelector('[value="custom"]').disabled=false;$('textTemplate').value='custom';status('Saved current style for reuse in this session.');};
  $('captionLanguage').onchange=()=>{$('captionCustomLabel').hidden=$('captionLanguage').value!=='custom';};
  $('estimateWords').onclick=()=>{const q=selectedTextCue(),c=current();if(!q||!c||!textCanEdit())return;try{previewStop();commit(editorCore.setTextCue(project(),c.id,{...q,words:editorCore.estimateCaptionWords(q,captionLanguage())}));status('Estimated word timing. Review against clip audio.');}catch(e){status(errorText(e));}};
  $('captionWords').onchange=()=>{wordSelection=Number($('captionWords').value);syncedWordInputs(selectedTextCue(),true);};
  for(const key of ['Start','End'])$('wordSet'+key).onclick=()=>{$('word'+key).value=String(player.currentTime);};
  $('wordSeek').onclick=()=>{const q=selectedTextCue(),c=current(),w=q?.words?.[wordSelection];if(w&&c&&textCanEdit())void choose(c.id,{time:Math.max(c.start,Math.min(c.end-.001,w.start))});};
  $('wordApply').onclick=()=>{const q=selectedTextCue(),c=current(),w=q?.words?.[wordSelection];if(!w||!c||!textCanEdit())return;try{
    const read=id=>$(id).value===''?NaN:Number($(id).value),words=q.words.map((x,i)=>i===wordSelection?{...x,start:read('wordStart'),end:read('wordEnd')}:x);
    previewStop();commit(editorCore.setTextCue(project(),c.id,{...q,words}));status('Word timing saved.');
  }catch(e){status(errorText(e));}};
}

let effectsOwner=null,effectsAnalysis=null,effectsJob=null;
const fxNumber=id=>$(id).value===''?NaN:Number($(id).value);
function currentEffectsAnalysis(){
  const c=current(),a=effectsAnalysis;if(!a||!c||a.clipId!==c.id||a.start!==c.start||a.end!==c.end||a.file!==sources.get(c.source.id)?.file){effectsAnalysis=null;return null;}return a;
}
function effectsOptionsList(id,values,selected,empty){
  const first=document.createElement('option');first.value='';first.textContent=empty;
  $(id).replaceChildren(first,...values.map(({id,label})=>{const o=document.createElement('option');o.value=id;o.textContent=label;return o;}));$(id).value=values.some(v=>v.id===selected)?selected:'';
}
let matteViewOwner58=null,matteViewLast58=-Infinity;
function paintMattePreview(c){
  const el=$('fxMattePreview');if(!el)return;const m=c?.effects42?.cutout;el.hidden=!m;if(!m){matteViewOwner58=null;return;}
  const now=performance.now();if(matteViewOwner58===c&&!player.paused&&now-matteViewLast58<200)return;matteViewOwner58=c;matteViewLast58=now;
  const g=el.getContext('2d');if(!g)return;if(el.width!==m.width)el.width=m.width;if(el.height!==m.height)el.height=m.height;
  const a=editorCore.matteAt(m,player.currentTime,c.effects42.temporal),im=g.createImageData(m.width,m.height);
  for(let i=0;i<a.length;i++){im.data[i*4]=im.data[i*4+1]=im.data[i*4+2]=a[i];im.data[i*4+3]=255;}g.putImageData(im,0,0);
}
let scopeScratch47=null,scopeLast47=0,colorReference47=null;
function colorSample47(source,w,h){
  const c=scopeScratch47??(scopeScratch47=document.createElement('canvas')),scale=Math.min(1,128/Math.max(w,h)),sw=Math.max(2,Math.round(w*scale)),sh=Math.max(2,Math.round(h*scale));
  if(c.width!==sw)c.width=sw;if(c.height!==sh)c.height=sh;const g=c.getContext('2d',{willReadFrequently:true});if(!g)throw new Error('Color analysis canvas unavailable.');
  g.clearRect(0,0,sw,sh);g.drawImage(source,0,0,sw,sh);return {pixels:g.getImageData(0,0,sw,sh).data,width:sw,height:sh};
}
function paintScope47(c,force=false){
  const el=$('fxScopeCanvas');if(!el)return;const enabled=$('fxScopeEnabled').checked&&!!c&&!canvas.hidden&&!loading&&previewReady&&!busy();el.hidden=!enabled;
  if(!enabled||!force&&!player.paused&&performance.now()-scopeLast47<250)return;
  scopeLast47=performance.now();const g=el.getContext('2d');if(!g)return;
  try{
    const sample=colorSample47(canvas,canvas.width,canvas.height),s=editorCore.videoScopes47(sample.pixels,sample.width,sample.height),n=s.bins,w=el.width,h=el.height,mode=$('fxScopeMode').value;
    g.fillStyle='#11131a';g.fillRect(0,0,w,h);g.strokeStyle='#37404d';g.lineWidth=1;
    for(let y=0;y<=4;y++){g.beginPath();g.moveTo(0,y*h/4);g.lineTo(w,y*h/4);g.stroke();}
    const grid=(data,color,left,width)=>{const peak=Math.max(1,...data);for(let i=0;i<data.length;i++)if(data[i]){g.globalAlpha=Math.max(.08,Math.sqrt(data[i]/peak));g.fillStyle=color;g.fillRect(left+(i%n)*width/n,Math.floor(i/n)*h/n,Math.ceil(width/n),Math.ceil(h/n));}g.globalAlpha=1;};
    if(mode==='wave')grid(s.wave,'#e3e6ed',0,w);
    else if(mode==='parade')s.parade.forEach((v,i)=>grid(v,['#ff6f75','#72ed91','#78aaff'][i],i*w/3,w/3));
    else if(mode==='vector'){g.beginPath();g.moveTo(w/2,0);g.lineTo(w/2,h);g.moveTo(0,h/2);g.lineTo(w,h/2);g.stroke();grid(s.vector,'#8edfd4',(w-h)/2,h);}
    else{const peak=Math.max(1,...s.hist.flatMap(v=>Array.from(v)));s.hist.forEach((v,k)=>{g.strokeStyle=['#ff6f75','#72ed91','#78aaff'][k];g.beginPath();v.forEach((q,i)=>{const x=i*w/(n-1),y=h-1-q*(h-2)/peak;if(i===0)g.moveTo(x,y);else g.lineTo(x,y);});g.stroke();});}
  }catch{el.hidden=true;}
}
function sourceStats47(){
  if(player.readyState<2||player.seeking)throw new Error('Wait for the source frame to load.');
  return editorCore.colorStats47(colorSample47(player,player.videoWidth,player.videoHeight).pixels);
}
function colorState47(){return current()?.effects42?.color47??editorCore.COLOR47_DEFAULT;}
let color48Draft=null,mask48Last=0;
function cloneColor48(v){return {secondary:{...v.secondary},curves:Object.fromEntries(editorCore.CURVE48_CHANNELS.map(k=>[k,[...v.curves[k]]])),wheels:Object.fromEntries(editorCore.WHEEL48_TONES.map(k=>[k,{...v.wheels[k]}])),skin:{...v.skin},grain:{...v.grain},vignette:{...v.vignette}};}
const fx48Fields={fx48Hue:['secondary','hue',1],fx48Width:['secondary','width',1],fx48Soft:['secondary','softness',100],fx48SatMin:['secondary','satMin',100],fx48SatMax:['secondary','satMax',100],fx48LumMin:['secondary','lumMin',100],fx48LumMax:['secondary','lumMax',100],fx48Shift:['secondary','shift',1],fx48Saturation:['secondary','saturation',100],fx48Lightness:['secondary','lightness',100],fx48Skin:['skin','amount',100],fx48SkinHue:['skin','target',1],fx48Grain:['grain','amount',100],fx48GrainSize:['grain','size',1],fx48Vignette:['vignette','amount',100],fx48Radius:['vignette','radius',100],fx48Feather:['vignette','feather',100]};
function drawCurve48(){
  const el=$('fx48CurvePlot'),g=el?.getContext('2d');if(!g||!color48Draft)return;
  const w=el.width,h=el.height,k=$('fx48CurveChannel').value,v=color48Draft.curves[k];
  g.fillStyle='#131722';g.fillRect(0,0,w,h);g.strokeStyle='#3a4051';g.lineWidth=1;
  for(let i=0;i<=4;i++){g.beginPath();g.moveTo(i*w/4,0);g.lineTo(i*w/4,h);g.moveTo(0,i*h/4);g.lineTo(w,i*h/4);g.stroke();}
  g.strokeStyle='#677180';g.beginPath();g.moveTo(0,h);g.lineTo(w,0);g.stroke();g.strokeStyle=({master:'#f5f6fc',red:'#ff777d',green:'#78e39e',blue:'#84afff'})[k];g.lineWidth=2;g.beginPath();
  v.forEach((q,i)=>{const x=4+i*(w-8)/4,y=4+(1-q)*(h-8);if(i===0)g.moveTo(x,y);else g.lineTo(x,y);});g.stroke();
  g.fillStyle=g.strokeStyle;v.forEach((q,i)=>{g.beginPath();g.arc(4+i*(w-8)/4,4+(1-q)*(h-8),4,0,Math.PI*2);g.fill();});
}
function syncCurve48(){if(!color48Draft)return;const v=color48Draft.curves[$('fx48CurveChannel').value];for(let i=0;i<5;i++)$('fx48Curve'+i).value=String(v[i]*100);drawCurve48();}
let wheelBackground48=null;
function drawWheel48(){
  const el=$('fx48WheelPlot'),g=el?.getContext('2d');if(!g||!color48Draft)return;
  const w=el.width,h=el.height,cx=w/2,cy=h/2,r=Math.min(cx,cy)-4;
  if(!wheelBackground48){const data=g.createImageData(w,h),rgb=[0,0,0];for(let y=0;y<h;y++)for(let x=0;x<w;x++){const dx=x-cx,dy=y-cy,d=Math.hypot(dx,dy)/r,i=4*(y*w+x);if(d<=1){editorCore.hslToRgb48(Math.atan2(dy,dx)*180/Math.PI,Math.min(1,d),.5,rgb);data.data[i]=rgb[0]*255;data.data[i+1]=rgb[1]*255;data.data[i+2]=rgb[2]*255;data.data[i+3]=255;}}wheelBackground48=data;}
  g.clearRect(0,0,w,h);g.putImageData(wheelBackground48,0,0);const v=color48Draft.wheels[$('fx48WheelTone').value],a=v.hue*Math.PI/180;
  if(!Number.isFinite(a)||!Number.isFinite(v.amount))return;
  const amount=Math.max(0,Math.min(1,v.amount));g.beginPath();g.arc(cx+Math.cos(a)*r*amount,cy+Math.sin(a)*r*amount,5,0,Math.PI*2);g.strokeStyle='#101218';g.lineWidth=4;g.stroke();g.strokeStyle='#fff';g.lineWidth=2;g.stroke();
}
function syncWheel48(){if(!color48Draft)return;const v=color48Draft.wheels[$('fx48WheelTone').value];$('fx48WheelHue').value=String(v.hue);$('fx48WheelTint').value=String(v.amount*100);$('fx48WheelLift').value=String(v.lift*100);drawWheel48();}
function loadColor48(v){
  color48Draft=cloneColor48(v);for(const [id,[group,key,scale]] of Object.entries(fx48Fields))$(id).value=String(v[group][key]*scale);
  $('fx48Secondary').checked=v.secondary.enabled;$('fx48Invert').checked=v.secondary.invert;syncCurve48();syncWheel48();
}
function paintSecondaryMask48(pixels,w,h,v,force=false){
  const el=$('fx48MaskCanvas');if(!el||!$('fx48MaskPreview').checked)return;
  const now=performance.now();if(!force&&!player.paused&&now-mask48Last<200)return;mask48Last=now;
  const {width,height,alpha}=editorCore.secondaryMask48(pixels,w,h,v,$('fx48MaskMode').value);
  el.hidden=false;if(el.width!==width)el.width=width;if(el.height!==height)el.height=height;
  const g=el.getContext('2d');if(!g)return;const im=g.createImageData(width,height);
  for(let i=0;i<alpha.length;i++){im.data[i*4]=im.data[i*4+1]=im.data[i*4+2]=alpha[i];im.data[i*4+3]=255;}g.putImageData(im,0,0);
}
// A finger drags only when it lands on the handle. Elsewhere it may scroll the
// page, and only a tap that stays in place sets the value.
function bindColorDrag48(el,move,near){
  let pointer=null,tap=null;el.style.touchAction='pan-y';
  el.onpointerdown=e=>{if(pointer!==null||e.button!==0||e.isPrimary===false||$('fx48Apply').disabled)return;
    if(e.pointerType==='touch'&&!near(e)){tap={id:e.pointerId,x:e.clientX,y:e.clientY};return;}
    try{el.setPointerCapture?.(e.pointerId);}catch{return;}pointer=e.pointerId;move(e);};
  el.addEventListener('touchstart',e=>{if(pointer!==null)e.preventDefault();},{passive:false});
  el.onpointermove=e=>{if(e.pointerId===pointer)move(e);else if(tap?.id===e.pointerId&&Math.hypot(e.clientX-tap.x,e.clientY-tap.y)>8)tap=null;};
  el.onpointerup=e=>{if(e.pointerId===pointer)pointer=null;else if(tap?.id===e.pointerId){tap=null;move(e);}};
  el.onpointercancel=el.onlostpointercapture=e=>{if(e.pointerId===pointer)pointer=null;if(tap?.id===e.pointerId)tap=null;};
}
function initColor48(){
  if(!$('fx48Apply')||!editorCore.COLOR48_DEFAULT)return;
  $('fx48CurveChannel').onchange=syncCurve48;
  for(let i=0;i<5;i++)$('fx48Curve'+i).oninput=()=>{if(color48Draft){color48Draft.curves[$('fx48CurveChannel').value][i]=fxNumber('fx48Curve'+i)/100;drawCurve48();}};
  const cp=$('fx48CurvePlot'),curvePoint=e=>{if(!color48Draft||$('fx48Apply').disabled)return;const r=cp.getBoundingClientRect();if(!r.width||!r.height)return;const i=Math.max(0,Math.min(4,Math.round((e.clientX-r.left)/r.width*4))),v=Math.max(0,Math.min(1,1-(e.clientY-r.top)/r.height));color48Draft.curves[$('fx48CurveChannel').value][i]=Math.round(v*100)/100;syncCurve48();};
  bindColorDrag48(cp,curvePoint,e=>{const r=cp.getBoundingClientRect();return !!color48Draft&&color48Draft.curves[$('fx48CurveChannel').value].some((v,i)=>Math.hypot(r.left+i*r.width/4-e.clientX,r.top+(1-v)*r.height-e.clientY)<=26);});
  $('fx48CurveReset').onclick=()=>{if(color48Draft){color48Draft.curves[$('fx48CurveChannel').value]=[0,.25,.5,.75,1];syncCurve48();}};
  $('fx48WheelTone').onchange=syncWheel48;
  for(const [id,key,scale] of [['fx48WheelHue','hue',1],['fx48WheelTint','amount',100],['fx48WheelLift','lift',100]])$(id).oninput=()=>{if(color48Draft){color48Draft.wheels[$('fx48WheelTone').value][key]=fxNumber(id)/scale;drawWheel48();}};
  const wp=$('fx48WheelPlot'),wheelPoint=e=>{if(!color48Draft||$('fx48Apply').disabled)return;const r=wp.getBoundingClientRect();if(!r.width||!r.height)return;const x=(e.clientX-r.left-r.width/2)/(r.width*60/128),y=(e.clientY-r.top-r.height/2)/(r.height*60/128),v=color48Draft.wheels[$('fx48WheelTone').value];v.hue=Math.round((Math.atan2(y,x)*180/Math.PI+360)%360);v.amount=Math.min(1,Math.round(Math.hypot(x,y)*100)/100);syncWheel48();};
  bindColorDrag48(wp,wheelPoint,e=>{if(!color48Draft)return false;const r=wp.getBoundingClientRect(),v=color48Draft.wheels[$('fx48WheelTone').value],a=v.hue*Math.PI/180;return Math.hypot(r.left+r.width/2+Math.cos(a)*v.amount*r.width*60/128-e.clientX,r.top+r.height/2+Math.sin(a)*v.amount*r.height*60/128-e.clientY)<=26;});
  $('fx48WheelReset').onclick=()=>{if(color48Draft){color48Draft.wheels[$('fx48WheelTone').value]={hue:0,amount:0,lift:0};syncWheel48();}};
  $('fx48Apply').onclick=()=>{if(!color48Draft)return;const v=cloneColor48(color48Draft);for(const [id,[group,key,scale]] of Object.entries(fx48Fields))v[group][key]=fxNumber(id)/scale;v.secondary.enabled=$('fx48Secondary').checked;v.secondary.invert=$('fx48Invert').checked;applyEffectsPatch({color48:v},'Secondary color and finish saved.');};
  $('fx48Clear').onclick=()=>applyEffectsPatch({color48:null},'Secondary color and finish removed.');
  for(const id of ['fx48MaskPreview','fx48MaskMode'])$(id).onchange=()=>{const el=$('fx48MaskCanvas');el.hidden=true;if(!loading&&!busy()&&previewReady&&current()?.effects42?.color48)paint();};
}
let selectedColor49=null,reference49=null,colorOwner49=null;
const layers49=()=>current()?.effects42?.color49??[];
const active49=()=>layers49().find(v=>v.id===selectedColor49);
const maskFields49={fx49Hue:['hue',1],fx49Width:['width',1],fx49SatMin:['satMin',100],fx49Soft:['softness',100],fx49X:['x',100],fx49Y:['y',100],fx49Rx:['rx',100],fx49Ry:['ry',100],fx49Feather:['feather',100]};
function showValues49(v){$('fx49Mix').value=String(v.mix*100);$('fx49Exposure').value=String(v.exposure);$('fx49Sat').value=String(v.saturation*100);}
function loadLayer49(){
  const list=layers49();if(!list.some(v=>v.id===selectedColor49))selectedColor49=list[0]?.id??null;
  effectsOptionsList('fx49Layer',list.map((v,i)=>({id:v.id,label:'Layer '+(i+1)+(v.enabled?'':' (off)')})),selectedColor49,'No layer');
  const v=active49()??editorCore.newColorLayer49('empty');$('fx49Enabled').checked=v.enabled;showValues49(editorCore.colorLayerValues49(v,player.currentTime));
  for(let i=0;i<3;i++){$('fx49Gain'+i).value=String(v.gain[i]);$('fx49Offset'+i).value=String(v.offset[i]);}
  $('fx49Selective').checked=v.mask.selective;$('fx49Region').checked=v.mask.region;
  for(const [id,[key,scale]] of Object.entries(maskFields49))$(id).value=String(v.mask[key]*scale);
  effectsOptionsList('fx49Keys',v.keys.map(q=>({id:String(q.time),label:q.time.toFixed(3)+'s source'})),null,'Choose key');
  $('fx49TrackInfo').textContent=v.mask.points.length?v.mask.points.length+' tracked source points. Center follows the track.':'Static region. Analyze a tracking region below to follow its motion.';
}
function readValues49(){return {mix:fxNumber('fx49Mix')/100,exposure:fxNumber('fx49Exposure'),saturation:fxNumber('fx49Sat')/100};}
function readLayer49(v){
  const mask={...v.mask,selective:$('fx49Selective').checked,region:$('fx49Region').checked};
  for(const [id,[key,scale]] of Object.entries(maskFields49))mask[key]=fxNumber(id)/scale;
  if(!mask.region)mask.points=[];
  return {...v,enabled:$('fx49Enabled').checked,...readValues49(),gain:[0,1,2].map(i=>fxNumber('fx49Gain'+i)),offset:[0,1,2].map(i=>fxNumber('fx49Offset'+i)),mask};
}
function saveStack49(list,message,id=selectedColor49){
  if(!current()||busy()||loading||!previewReady||current().advancedGrade)return;
  try{
    const next=editorCore.setClipTools(project(),current().id,{color49:list.length?list:null});
    selectedColor49=id;previewStop();commit(next);status(message);
  }catch(e){status(errorText(e));sync();}
}
function updateLayer49(fn,message){const v=active49();if(!v)return;saveStack49(layers49().map(q=>q===v?fn(v):q),message);}
function syncColor49(c,cannot,a){
  if(!$('fx49Controls'))return;
  if(colorOwner49!==c){colorOwner49=c;loadLayer49();}
  const list=layers49(),v=active49(),i=list.indexOf(v),none=!v;
  for(const el of $('fx49Controls').querySelectorAll('input,select,button'))el.disabled=cannot||none;
  for(const id of ['fx49Add','fx49Reference','fx49Match','fx49CPU'])$(id).disabled=cannot;
  for(const id of ['fx49Compare','fx49Split'])$(id).disabled=cannot||(none&&!c.effects42?.color50);
  $('fx49Add').disabled=cannot||list.length>=editorCore.COLOR49_LIMITS.layers;
  $('fx49Match').disabled=cannot||!reference49||list.length>=editorCore.COLOR49_LIMITS.layers;
  $('fx49Up').disabled=cannot||i<=0;$('fx49Down').disabled=cannot||i<0||i>=list.length-1;
  $('fx49Track').disabled=cannot||none||!a?.result.points.length;
  $('fx49Untrack').disabled=cannot||!v?.mask.points.length;
  $('fx49KeyDelete').disabled=cannot||!v?.keys.length||$('fx49Keys').value==='';$('fx49KeyClear').disabled=cannot||!v?.keys.length;
  $('fx49RefInfo').textContent=reference49?'Reference: '+reference49.label:'No reference captured.';
  $('fx49Backend').textContent='Renderer: '+(list.some(v=>v.enabled)||c.effects42?.color50?colorBackend49:'Not used')+'. WebGL with CPU fallback.';
}
function stats49(){
  const c=current();if(!c||player.seeking||player.readyState<2)throw new Error('Wait for a source frame.');
  const backend=colorBackend49,size=projectFrameSize(project(),c,128),dest=document.createElement('canvas');dest.width=size.width;dest.height=size.height;
  try{
    const ctx=dest.getContext('2d',{willReadFrequently:true});if(!ctx)throw new Error('Color sample unavailable.');
    ctx.fillStyle='#000';ctx.fillRect(0,0,dest.width,dest.height);
    if(c.effects42)drawEffectsBase(ctx,dest,player,c);else if(!drawFrame(player,dest,{...c,title:'',visualLayers:undefined,textCues:undefined,visualEffects:undefined}))throw new Error('Color sample unavailable.');
    if(c.effects42?.color49||c.effects42?.color50)drawColorStack49(ctx,dest,player,c,false,true);
    return editorCore.colorStats47(ctx.getImageData(0,0,dest.width,dest.height).data);
  }finally{dest.width=dest.height=1;colorBackend49=backend;}
}
function initColor49(){
  if(!$('fx49Controls'))return;
  $('fx49Layer').onchange=()=>{selectedColor49=$('fx49Layer').value;loadLayer49();syncEffectsUI();};
  $('fx49Add').onclick=()=>{const v=editorCore.newColorLayer49(uuid());saveStack49([...layers49(),v],'Color layer added.',v.id);};
  $('fx49Delete').onclick=()=>saveStack49(layers49().filter(v=>v.id!==selectedColor49),'Color layer removed.',null);
  for(const [id,step] of [['fx49Up',-1],['fx49Down',1]])$(id).onclick=()=>{const list=[...layers49()],i=list.findIndex(v=>v.id===selectedColor49),j=i+step;if(i>=0&&j>=0&&j<list.length){[list[i],list[j]]=[list[j],list[i]];saveStack49(list,'Color layers reordered.');}};
  $('fx49Apply').onclick=()=>updateLayer49(readLayer49,$('fx49Keys')?.options.length>1?'Layer settings saved. Keyframes override animated values.':'Layer settings saved.');
  $('fx49Track').onclick=()=>{const a=currentEffectsAnalysis();if(a?.result.points.length)updateLayer49(v=>{const q=readLayer49(v);return {...q,mask:{...q.mask,region:true,points:a.result.points}};},'Layer tracking saved. Review the tracked region.');};
  $('fx49Untrack').onclick=()=>updateLayer49(v=>({...v,mask:{...v.mask,points:[]}}),'Layer tracking removed.');
  $('fx49Keys').onchange=()=>{const v=active49(),key=v?.keys.find(k=>String(k.time)===$('fx49Keys').value);if(key){showValues49(key);const c=current();if(key.time>=c.start&&key.time<c.end){previewStop();player.currentTime=key.time;}}syncEffectsUI();};
  $('fx49KeyAdd').onclick=()=>updateLayer49(v=>{const time=Math.max(0,Math.min(current().source.duration,Math.round(player.currentTime*1000)/1000)),key={time,...readValues49()};return {...readLayer49(v),keys:[...v.keys.filter(k=>Math.abs(k.time-time)>.0005),key].sort((a,b)=>a.time-b.time)};},'Color keyframe saved.');
  $('fx49KeyDelete').onclick=()=>updateLayer49(v=>({...v,keys:v.keys.filter(k=>String(k.time)!== $('fx49Keys').value)}),'Color keyframe removed.');
  $('fx49KeyClear').onclick=()=>updateLayer49(v=>({...v,...editorCore.colorLayerValues49(v,player.currentTime),keys:[]}), 'Keyframes cleared; current values retained.');
  for(const id of ['fx49Compare','fx49Split','fx49CPU'])$(id).oninput=()=>{if(!busy()&&!loading&&previewReady){paint();syncEffectsUI();}};
  $('fx49Reference').onclick=()=>{try{reference49={stats:stats49(),label:current().source.name+' · '+player.currentTime.toFixed(2)+'s'};syncEffectsUI();status('Graded reference captured locally. Choose another clip.');}catch(e){status(errorText(e));}};
  $('fx49Match').onclick=()=>{try{if(!reference49)return;const v={...editorCore.newColorLayer49(uuid()),...editorCore.matchColor47(stats49(),reference49.stats)};saveStack49([...layers49(),v],'Shot matched with a new non-destructive color layer.',v.id);}catch(e){status(errorText(e));}};
}

let autoColorOwner50=null;
function readAutoColor50(){return {mix:fxNumber('fx50Mix')/100,autoExposure:$('fx50Exposure').checked,autoWhiteBalance:$('fx50Balance').checked,look:$('fx50Look').value};}
function syncColor50(c,cannot){
  if(!$('fx50Controls'))return;
  const v=c.effects42?.color50;
  if(autoColorOwner50!==c){
    autoColorOwner50=c;const a=v??{mix:1,autoExposure:true,autoWhiteBalance:true,look:'natural',scenes:[]};
    $('fx50Mix').value=String(a.mix*100);$('fx50Exposure').checked=a.autoExposure;$('fx50Balance').checked=a.autoWhiteBalance;$('fx50Look').value=a.look;
    effectsOptionsList('fx50Scenes',a.scenes.map((q,i)=>({id:String(q.time),label:'Scene '+(i+1)+' · '+q.time.toFixed(2)+'s · WB '+Math.round(q.confidence*100)+'%'})),null,'Choose scene');
    $('fx50Info').textContent=v?v.scenes.length+' correction region(s). Review changes using split preview.':'No analyzed scenes.';
  }
  for(const el of $('fx50Controls').querySelectorAll('input,select,button'))el.disabled=cannot;
  $('fx50Apply').disabled=cannot||!v;$('fx50Clear').disabled=cannot||!v;$('fx50Scenes').disabled=cannot||!v;
  $('fx50SavePreset').disabled=cannot||!active49();$('fx50Preset').disabled=cannot||layers49().length>=editorCore.COLOR49_LIMITS.layers;
}
async function analyzeColor50(){
  const c=current(),p=project(),file=c&&sources.get(c.source.id)?.file;if(!c||!file||busy()||loading||!previewReady||c.advancedGrade)return;
  const settings=readAutoColor50(),adaptive=$('fx50Adaptive').checked;
  previewStop();const controller=new AbortController(),signal=controller.signal;importAbort=effectsJob=controller;
  $('cancelImport').disabled=false;$('importProgress').max=1;$('importProgress').value=0;sync();status('Analyzing local source color…');
  try{
    const modules=await loadAutoEditModules(signal);
    if(typeof modules.sampler.sampleColorProject50!=='function')throw new Error('Refresh the automatic grading tools.');
    const [v]=await modules.sampler.sampleColorProject50({clips:[c]},new Map([[c.source.id,file]]),adaptive,{signal,onProgress:({completed,total})=>{if(importAbort===controller){$('importProgress').max=Math.max(1,total);$('importProgress').value=completed;}}});
    signalCheck(signal);if(importAbort!==controller||project()!==p||current()!==c||document.hidden)return;
    importAbort=null;effectsJob=null;applyEffectsPatch({color50:{...v,...settings}},'Automatic grading saved for '+v.scenes.length+' region(s). Review the final picture.');
  }catch(e){if(importAbort===controller)status(signal.aborted?'Color analysis cancelled.':errorText(e)+' Project unchanged.');}
  finally{if(effectsJob===controller)effectsJob=null;if(importAbort===controller)importAbort=null;sync();}
}
function initColor50(){
  if(!$('fx50Controls'))return;
  $('fx50Frame').onclick=()=>{try{
    const c=current();if(!c||busy()||loading||player.seeking||player.readyState<2)return;
    const time=Math.max(c.start,Math.min(c.end,player.currentTime)),pixels=colorSample47(player,player.videoWidth,player.videoHeight).pixels;
    const v=editorCore.analyzeColorScenes50(c,[{time,pixels}],false);applyEffectsPatch({color50:{...v,...readAutoColor50()}},'Single-frame automatic grade saved.');
  }catch(e){status(errorText(e));}};
  $('fx50Analyze').onclick=analyzeColor50;
  $('fx50Apply').onclick=()=>{const v=current()?.effects42?.color50;if(v)applyEffectsPatch({color50:{...v,...readAutoColor50()}},'Automatic grade settings saved.');};
  $('fx50Clear').onclick=()=>applyEffectsPatch({color50:null},'Automatic grade removed.');
  $('fx50Scenes').onchange=()=>{const c=current(),time=Number($('fx50Scenes').value);if(c&&$('fx50Scenes').value!==''&&time>=c.start&&time<c.end){previewStop();player.currentTime=time;}};
  $('fx50SavePreset').onclick=()=>{try{
    const v=active49();if(!v)return;
    const text=editorCore.serializeColorPreset50({...v,...editorCore.colorLayerValues49(v,player.currentTime)}),blob=new Blob([text],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');
    a.href=url;a.download='sarah-color-preset.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);
  }catch(e){status(errorText(e));}};
  $('fx50Preset').onchange=async()=>{const el=$('fx50Preset'),file=el.files?.[0],c=current(),p=project();el.value='';if(!file||!c||busy()||loading)return;
    try{if(file.size>editorCore.COLOR50_LIMITS.presetBytes)throw new Error('Color preset is too large.');
      const v=editorCore.parseColorPreset50(await readEffectText67(file,editorCore.COLOR50_LIMITS.presetBytes),uuid());if(current()!==c||project()!==p||busy()||loading||document.hidden)return;
      saveStack49([...layers49(),v],'Imported color preset as a new layer.',v.id);
    }catch(e){status(errorText(e));}
  };
}

// Preview-only diagnostic display: never modify the render destination or
// read back exported frames. Bound mask sampling to 128px and 5 Hz playback.
let diagnosticFrame58=null,diagnosticLast58=-Infinity,diagnosticOwner58=null;
function hideEffectsDiagnostic58(){
  diagnosticFrame58=null;diagnosticOwner58=null;diagnosticLast58=-Infinity;
  const el=$('fx58MaskCanvas'),info=$('fx58DiagnosticInfo'),track=$('fx58TrackInfo');
  if(el)el.hidden=true;if(info)info.textContent='';if(track)track.textContent='';
}
function beginEffectsDiagnostic58(dest,video,clip,mask){
  if(dest!==canvas||video!==player&&video.from93!==player)return;
  diagnosticFrame58=null;
  if(!$('fx58Diagnostics')?.checked||!$('fx58Panel')?.open||document.hidden||busy()){if(diagnosticOwner58)hideEffectsDiagnostic58();return;}
  const now=performance.now();if(diagnosticOwner58===clip&&!video.paused&&now-diagnosticLast58<200)return;
  diagnosticLast58=now;diagnosticOwner58=clip;diagnosticFrame58={clip,time:video.currentTime};
  try{
    const t=editorCore.trackDiagnostic58(clip,video.currentTime,video.videoWidth,video.videoHeight,dest.width,dest.height);
    const state=t?{'held-before':'Before first sample; holding first point','held-after':'After last sample; holding last point',sample:'At recorded point',interpolated:'Interpolated between recorded points'}[t.mode]:'No applied tracking';
    $('fx58TrackInfo').textContent=t?state+' · '+t.count+' point(s)'+(t.gap?' · '+t.gap.toFixed(2)+' s sample gap':'')+(t.outside?' · Outside visible crop; rendered position may be clamped':'')+' · '+t.targets.map(q=>q.kind+': '+q.status).join(', ')+'.':'No applied tracking.';
    if(!mask){$('fx58MaskCanvas').hidden=true;$('fx58DiagnosticInfo').textContent='No active mask.';}
  }catch{hideEffectsDiagnostic58();}
}
function paintEffectsDiagnostic58(dest,video,clip,mask,matte,label){
  if(dest!==canvas||video!==player&&video.from93!==player||diagnosticFrame58?.clip!==clip||diagnosticFrame58.time!==video.currentTime)return;
  diagnosticFrame58=null;
  const el=$('fx58MaskCanvas'),info=$('fx58DiagnosticInfo');if(!el||!info)return;
  try{
    const scale=Math.min(1,128/Math.max(dest.width,dest.height)),w=Math.max(2,Math.round(dest.width*scale)),h=Math.max(2,Math.round(dest.height*scale));
    if(el.width!==w)el.width=w;if(el.height!==h)el.height=h;const g=el.getContext('2d',{willReadFrequently:true});if(!g)throw new Error('Diagnostic canvas unavailable.');
    let alpha;
    if(matte){g.clearRect(0,0,w,h);g.drawImage(matte,0,0,w,h);const data=g.getImageData(0,0,w,h).data;alpha=Uint8ClampedArray.from({length:w*h},(_,i)=>data[i*4+3]);}
    else alpha=editorCore.shapeMatte(w,h,mask);
    const im=g.createImageData(w,h);let sum=0,partial=0;
    for(let i=0;i<alpha.length;i++){const a=alpha[i];sum+=a;if(a>0&&a<255)partial++;im.data[i*4]=im.data[i*4+1]=im.data[i*4+2]=a;im.data[i*4+3]=255;}
    g.putImageData(im,0,0);el.hidden=false;
    info.textContent=label+' · '+(sum/(255*alpha.length)*100).toFixed(1)+'% mean coverage · '+(partial/alpha.length*100).toFixed(1)+'% partial alpha'+(sum===0?' · Empty selection':sum===255*alpha.length?' · Full selection':'')+'. Approximate sampled output-space view.';
  }catch{el.hidden=true;info.textContent='Mask diagnostic unavailable on this device.';}
}
function syncEffectsUI(){
  if(!$('effects42Panel')||!$('fxAutoCutout')||typeof editorCore.paintSubjectMatte!=='function')return;
  const c=current(),blocked=busy()||loading||!previewReady||document.hidden,advanced=!!c?.advancedGrade;
  $('effects42Panel').hidden=!c;if(!c){effectsOwner=null;effectsAnalysis=null;paintMattePreview(null);hideEffectsDiagnostic58();return;}
  const e=c.effects42??{},a=currentEffectsAnalysis();
  if(effectsOwner!==c){
    effectsOwner=c;if(diagnosticOwner58!==c)hideEffectsDiagnostic58();
    if($('fx58Apply')&&editorCore.COMPOSITE58_DEFAULT){const v=e.composite58??editorCore.COMPOSITE58_DEFAULT;$('fx58Order').value=v.order;$('fx58Finish').value=v.finish;$('fx58Opacity').value=String(v.overlayOpacity*100);}
    const m=e.mask??editorCore.EFFECTS42_DEFAULT_MASK,b=e.background??editorCore.EFFECTS42_DEFAULT_BACKGROUND;
    for(const [id,value] of [['fxMask',m.mode],['fxBackground',b.mode],['fxX',m.x*100],['fxY',m.y*100],['fxWidth',m.width*100],['fxHeight',m.height*100],['fxKeyColor',m.color],['fxBgColor',b.color],['fxTolerance',m.tolerance*100],['fxSoftness',m.softness*100],['fxBlur',b.blur]])$(id).value=String(value);
    const layers=(c.visualLayers??[]).map(l=>({id:l.id,label:l.source.name}));
    effectsOptionsList('fxImage',(c.visualLayers??[]).filter(l=>!editorCore.isMovingVisualLayer(l)).map(l=>({id:l.id,label:l.source.name})),b.layerId,'Choose still layer');
    effectsOptionsList('fxTrackLayer',layers,e.track?.layerId,'No overlay');
    effectsOptionsList('fxTrackText',(c.textCues??[]).map(q=>({id:q.id,label:q.text.slice(0,60)})),e.track?.textId,'No text');
    $('fxTrackMask').checked=!!e.track?.mask;
    const r=e.refine??editorCore.MASK_REFINE_DEFAULT;if(r){$('fxFeather').value=String(r.feather*100);$('fxExpand').value=String(r.expand*100);$('fxInvert').checked=r.invert;}
    const points=e.track?.points??[];effectsOptionsList('fxPoints',points.filter(q=>q.time>=c.start&&q.time<=c.end).map(q=>({id:String(q.time),label:q.time.toFixed(3)+' s · '+Math.round(q.x*100)+'%, '+Math.round(q.y*100)+'%'})),$('fxPoints').value,'Choose keyframe');
    if($('fxTemporal')){$('fxTemporal').value=e.temporal?.mode??'linear';$('fxRepairStrength').value=String((e.repair?.strength??1)*100);effectsOptionsList('fxMattePoints',(e.cutout?.frames??[]).filter(f=>f.time>=c.start&&f.time<=c.end).map(f=>({id:String(f.time),label:f.time.toFixed(3)+' s'})),$('fxMattePoints').value,'Choose matte frame');}
    if($('fxEnhanceApply')){
      const v=e.enhance??{denoise:0,sharpen:0,upscale:false};$('fxDenoise').value=String(v.denoise*100);$('fxSharpen').value=String(v.sharpen*100);$('fxUpscale').checked=v.upscale;
      effectsOptionsList('fxPlateSelect',(c.visualLayers??[]).filter(l=>!editorCore.isMovingVisualLayer(l)&&l.id!==e.track?.layerId).map(l=>({id:l.id,label:l.source.name})),e.repair?.plateId,'No clean plate');
    }
    if($('fxRestoreApply')){
      const r=e.motionRestore??editorCore.MOTION_RESTORE_DEFAULT;
      $('fxMotionBlur').value=String(r.blur*100);$('fxMotionAngle').value=String(r.angle);$('fxMotionTrack').checked=r.followTrack;$('fxRolling').value=String(r.rolling*100);$('fxNoiseLuma').value=String(r.denoise*100);$('fxNoiseChroma').value=String(r.chroma*100);
    }
    if($('fxColorApply')){
      const v=e.color47??editorCore.COLOR47_DEFAULT;$('fxColorLook').value=v.look;$('fxColorMix').value=String(v.mix*100);
      for(let i=0;i<3;i++){$('fxColorGain'+i).value=String(v.gain[i].toFixed(3));$('fxColorOffset'+i).value=String(v.offset[i].toFixed(3));}
      $('fxLutInfo').textContent=v.lut?v.lut.title+' · '+v.lut.size+'³ SDR LUT':'No imported LUT';
    }
    if($('fx48Apply')&&editorCore.COLOR48_DEFAULT)loadColor48(e.color48??editorCore.COLOR48_DEFAULT);
    $('fxMatteInfo').textContent=e.cutout?e.cutout.frames.length+' sampled '+(e.cutout.method==='imported'?'imported AI/externally generated':e.cutout.method==='neural'?'local neural-model':'local color-based')+' matte frames. Brush coordinates refer to the original source.':'No subject matte applied.';
  }
  const face=typeof window.FaceDetector==='function';
  const faceOption=$('fxMode').querySelector('[value="face"]');if(faceOption)faceOption.disabled=!face;
  if(!face&&$('fxMode').value==='face')$('fxMode').value='saliency';
  const cannot=blocked||advanced;
  if($('fx58Apply')){
    const unavailable=typeof editorCore.validateComposite58!=='function';
    for(const id of ['fx58Order','fx58Finish','fx58Opacity','fx58Apply'])$(id).disabled=cannot||unavailable;
    $('fx58Reset').disabled=cannot||unavailable||!e.composite58;
    $('fx58Diagnostics').disabled=cannot||unavailable||!e.mask&&!e.track;
    if($('fx58Diagnostics').disabled)hideEffectsDiagnostic58();
  }
  for(const id of ['fxApply','fxAnalyze'])$(id).disabled=cannot;
  $('fxApplyTrack').disabled=cannot||!a?.result.points.length;
  $('fxStabilize').disabled=cannot||!a?.result.stabilize.length;
  $('fxClearTrack').disabled=blocked||!e.track;$('fxClearStabilize').disabled=blocked||!e.stabilize;$('fxReset').disabled=blocked||!c.effects42;
  $('fxStatus').textContent=advanced?'Reset advanced grading before adding W42 effects.':a?a.result.observed+' / '+a.result.total+' sampled regions matched. Review source tracking and stabilization.':face?'Analyze a source region. Face detection is experimental and may be unsupported by the device.':'Analyze a source region. Native face detection is unavailable; use texture or saliency tracking.';
  $('fxGpu').textContent='Mask renderer: '+effectsGpuState+'. WebGL chroma and refined matte compositing with local CPU/Canvas fallback.';
  for(const id of ['fxAutoCutout','fxMatteFile'])$(id).disabled=cannot;
  $('fxRefine').disabled=cannot||!['rect','ellipse','cutout'].includes(e.mask?.mode);
  for(const id of ['fxPaintKeep','fxPaintRemove'])$(id).disabled=cannot||!e.cutout;
  if($('fxModelFile')){
    $('fxModelFile').disabled=cannot;$('fxModelGpu').disabled=cannot||!navigator.gpu;
    $('fxTemporalApply').disabled=cannot||!e.cutout;$('fxMattePoints').disabled=cannot||!e.cutout;$('fxMatteSeek').disabled=cannot||!e.cutout;$('fxMatteDelete').disabled=cannot||!(e.cutout?.frames.length>1);$('fxRepair').disabled=cannot||!e.cutout||!!e.background;$('fxRepairClear').disabled=cannot||!e.repair;
    $('fxRepairInfo').textContent=e.repair?'Removal active — review the filled region.':e.background?'Remove the replacement background before enabling object repair.':'Use the subject matte to select the region to remove.';
  }
  if($('fxEnhanceApply')){
    $('fxEnhanceApply').disabled=cannot;$('fxEnhanceClear').disabled=cannot||!e.enhance;
    $('fxPlateBuild').disabled=cannot||!e.cutout||!!e.background||typeof createImageBitmap!=='function'||(c.visualLayers??[]).length>=editorCore.VISUAL_LAYER_LIMITS.perClip||[...sources.values()].filter(s=>s.bitmap||s.frames).length>=editorCore.VISUAL_LAYER_LIMITS.sources;
    $('fxPlateBind').disabled=cannot||!e.cutout||!!e.background;$('fxAutoRemove').disabled=cannot||!!e.background;$('fxPlateSave').disabled=cannot||!e.repair?.plateId;
    if(e.repair?.plateId)$('fxRepairInfo').textContent='Temporal clean plate active. Spatial fill covers unseen regions. Save the PNG for draft relinking.';
  }
  if($('fxRestoreApply')){
    $('fxRestoreApply').disabled=cannot;$('fxRestoreClear').disabled=cannot||!e.motionRestore;
    $('fxRestoreInfo').textContent=e.motionRestore?.followTrack&&!e.track?'Tracking direction requested but no tracking path is applied; motion blur is inactive.':'Spatial motion restoration is non-destructive. Heavy pixel effects use a reduced preview resolution; export retains its selected size.';
  }
  if($('fxColorApply')){
    for(const id of ['fxColorApply','fxLutFile','fxAutoColor','fxReferenceColor'])$(id).disabled=cannot;
    $('fxColorClear').disabled=cannot||!e.color47;$('fxLutClear').disabled=cannot||!e.color47?.lut;$('fxLutExport').disabled=cannot||!e.color47;
    $('fxMatchColor').disabled=cannot||!colorReference47;$('fxScopeEnabled').disabled=blocked||advanced;$('fxScopeMode').disabled=blocked||advanced;
    $('fxReferenceInfo').textContent=colorReference47?'Reference: '+colorReference47.label:'Capture a source frame from another shot to match its statistics.';
    paintScope47(c);
  }
  if($('fx48Apply')){
    $('fx48Apply').disabled=cannot;$('fx48Clear').disabled=cannot||!e.color48;$('fx48MaskPreview').disabled=cannot||!e.color48;$('fx48MaskMode').disabled=cannot||!e.color48;
    for(const el of $('fx48Controls').querySelectorAll('input,select,button'))if(!['fx48Apply','fx48Clear','fx48MaskPreview','fx48MaskMode'].includes(el.id))el.disabled=cannot;
    if(cannot||!e.color48||!$('fx48MaskPreview').checked)$('fx48MaskCanvas').hidden=true;
  }
  syncColor49(c,cannot,a);syncColor50(c,cannot);
  $('fxCorrect').disabled=cannot||!e.track;for(const id of ['fxDeletePoint','fxSeekPoint','fxPoints'])$(id).disabled=cannot||!e.track;paintMattePreview(c);
}
async function analyzeEffectsClip(override,model=null){
  const c=current(),p=project(),file=c&&sources.get(c.source.id)?.file;if(!c||!file||busy()||loading||!previewReady||c.advancedGrade)return;
  const autoRemove=override==='remove',mode=autoRemove?'cutout':['cutout','neural'].includes(override)?override:$('fxMode').value,seed={x:fxNumber('fxSeedX')/100,y:fxNumber('fxSeedY')/100,width:fxNumber('fxSeedW')/100,height:fxNumber('fxSeedH')/100};
  if(mode!=='neural'&&(![seed.x,seed.y,seed.width,seed.height].every(Number.isFinite)||seed.x<0||seed.x>1||seed.y<0||seed.y>1||seed.width<.08||seed.width>.8||seed.height<.08||seed.height>.8)){status('Choose valid seed coordinates and dimensions.');return;}
  if(mode==='face'&&typeof window.FaceDetector!=='function'){status('Native face detection is unavailable.');return;}
  previewStop();const controller=new AbortController(),signal=controller.signal;importAbort=effectsJob=controller;
  $('cancelImport').disabled=false;$('importProgress').max=1;$('importProgress').value=0;sync();status(mode==='neural'?'Running local segmentation model…':'Analyzing local source frames…');
  try{
    const modules=await loadAutoEditModules(signal);if(typeof modules.sampler.sampleEffectsProject!=='function')throw new Error('Refresh the tracking tools.');
    const [result]=await modules.sampler.sampleEffectsProject({clips:[c]},new Map([[c.source.id,file]]),{mode,seed,...(mode==='neural'?{model,gpu:$('fxModelGpu').checked}:{})},{signal,onProgress:({completed,total})=>{if(importAbort===controller&&!signal.aborted){$('importProgress').max=Math.max(1,total);$('importProgress').value=completed;}}});
    if(signal.aborted||importAbort!==controller||p!==project()||current()!==c||document.hidden)return;
    if(mode==='cutout'||mode==='neural'){importAbort=null;effectsAnalysis=null;applyEffectsPatch({mask:{...editorCore.EFFECTS42_DEFAULT_MASK,mode:'cutout'},cutout:result.cutout,...(autoRemove?{repair:{strength:1},refine:null,temporal:{mode:'motion'}}:{})},autoRemove?'Automatic local foreground repair applied. Review the matte and fill.':mode==='neural'?'Neural matte generated with '+result.backend+'. Review '+result.total+' sampled frames.':'Local cutout: '+result.observed+' / '+result.total+' frames matched. Review the matte and brush corrections.');return;}
    effectsAnalysis={clipId:c.id,start:c.start,end:c.end,file,result};importAbort=null;sync();status(result.points.length?'Tracking and stabilization estimates ready. Choose targets and apply.':'No tracking region matched. Stabilization may still be applied.');
  }catch(e){if(importAbort===controller)status(signal.aborted?'Tracking analysis cancelled.':errorText(e)+' Project unchanged.');}
  finally{if(effectsJob===controller)effectsJob=null;if(importAbort===controller){importAbort=null;sync();}}
}
async function buildCleanPlate(){
  const c=current(),p=project(),file=c&&sources.get(c.source.id)?.file;if(!c?.effects42?.cutout||c.effects42.background||!file||busy()||loading||!previewReady)return;
  previewStop();const controller=new AbortController(),signal=controller.signal;importAbort=effectsJob=controller;$('cancelImport').disabled=false;$('importProgress').max=1;$('importProgress').value=0;sync();status('Sampling visible backgrounds for temporal repair…');
  let surface=null;
  try{
    const modules=await loadAutoEditModules(signal),[plate]=await modules.sampler.sampleEffectsProject({clips:[c]},new Map([[c.source.id,file]]),{mode:'plate'},{signal,onProgress:({completed,total})=>{if(importAbort===controller){$('importProgress').max=Math.max(1,total);$('importProgress').value=completed;}}});
    signalCheck(signal);surface=document.createElement('canvas');surface.width=plate.width;surface.height=plate.height;const g=surface.getContext('2d'),im=g.createImageData(plate.width,plate.height);im.data.set(plate.pixels);g.putImageData(im,0,0);
    const blob=await new Promise((resolve,reject)=>surface.toBlob(b=>b?resolve(b):reject(new Error('PNG encoding failed.')),'image/png'));signalCheck(signal);
    if(importAbort!==controller||current()!==c||project()!==p||document.hidden)return;
    importAbort=null;effectsJob=null;await importVisualLayer(new File([blob],'clean-plate-'+c.id+'.png',{type:'image/png'}),{repairPlate:true,coverage:plate.coverage});
  }catch(e){if(importAbort===controller)status(signal.aborted?'Clean plate cancelled.':errorText(e));}
  finally{if(surface)surface.width=surface.height=1;if(effectsJob===controller)effectsJob=null;if(importAbort===controller)importAbort=null;sync();}
}
function applyEffectsPatch(patch,message){
  if(busy()||loading||!current())return;
  try{const next=editorCore.setClipTools(project(),current().id,patch);previewStop();if(commit(next)!==false)status(message);}
  catch(e){status(errorText(e));sync();}
}
function initEffectsUI(){
  if(!$('effects42Panel')||!$('fxAutoCutout')||typeof editorCore.paintSubjectMatte!=='function')return;
  if($('fx58Apply')&&typeof editorCore.validateComposite58==='function'){
    $('fx58Apply').onclick=()=>applyEffectsPatch({composite58:{order:$('fx58Order').value,finish:$('fx58Finish').value,overlayOpacity:fxNumber('fx58Opacity')/100}},'Compositing settings saved.');
    $('fx58Reset').onclick=()=>applyEffectsPatch({composite58:null},'Default compositing restored.');
    const review=()=>{hideEffectsDiagnostic58();if($('fx58Diagnostics').checked&&$('fx58Panel')?.open&&current()&&!busy()&&!loading)paint();};
    $('fx58Diagnostics').onchange=review;if($('fx58Panel'))$('fx58Panel').addEventListener('toggle',review);
  }
  $('fxApply').onclick=()=>{
    const mode=$('fxMask').value,bg=$('fxBackground').value;
    const mask=mode==='none'?null:{mode,x:fxNumber('fxX')/100,y:fxNumber('fxY')/100,width:fxNumber('fxWidth')/100,height:fxNumber('fxHeight')/100,color:$('fxKeyColor').value,tolerance:fxNumber('fxTolerance')/100,softness:fxNumber('fxSoftness')/100};
    const background=bg==='none'?null:{mode:bg,color:$('fxBgColor').value,blur:fxNumber('fxBlur'),layerId:bg==='image'?$('fxImage').value:null};
    applyEffectsPatch({mask,background},'Mask and background saved.');
  };
  $('fxAutoCutout').onclick=()=>analyzeEffectsClip('cutout');
  initColor48();initColor49();initColor50();
  if($('fxColorApply')){
    const apply=v=>applyEffectsPatch({color47:v},'Color settings saved. Review the final picture and scopes.');
    $('fxColorApply').onclick=()=>apply({...colorState47(),look:$('fxColorLook').value,mix:fxNumber('fxColorMix')/100,gain:[0,1,2].map(i=>fxNumber('fxColorGain'+i)),offset:[0,1,2].map(i=>fxNumber('fxColorOffset'+i))});
    $('fxColorClear').onclick=()=>applyEffectsPatch({color47:null},'Color settings removed.');
    $('fxLutClear').onclick=()=>{const {lut,...v}=colorState47();apply(v);};
    $('fxLutFile').onchange=async()=>{const el=$('fxLutFile'),file=el.files?.[0],c=current(),p=project();el.value='';if(!file||!c||busy()||loading)return;try{if(file.size>editorCore.LUT47_LIMITS.textBytes)throw new Error('LUT file is too large.');const lut=editorCore.parseCube47(await readEffectText67(file,editorCore.LUT47_LIMITS.textBytes));if(current()!==c||project()!==p||busy()||loading||document.hidden)return;apply({...colorState47(),lut});}catch(e){status(errorText(e));}};
    $('fxLutExport').onclick=()=>{try{const v=current()?.effects42?.color47;if(!v)return;const blob=new Blob([editorCore.exportCube47(editorCore.bakeColor47(v))],{type:'text/plain'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='sarah-color-look.cube';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);}catch(e){status(errorText(e));}};
    $('fxAutoColor').onclick=()=>{try{apply({...colorState47(),...editorCore.autoColor47(sourceStats47())});}catch(e){status(errorText(e));}};
    $('fxReferenceColor').onclick=()=>{try{colorReference47={stats:sourceStats47(),label:current().source.name+' · '+player.currentTime.toFixed(2)+'s'};syncEffectsUI();status('Reference statistics captured locally. Choose a target clip.');}catch(e){status(errorText(e));}};
    $('fxMatchColor').onclick=()=>{try{if(colorReference47)apply({...colorState47(),...editorCore.matchColor47(sourceStats47(),colorReference47.stats)});}catch(e){status(errorText(e));}};
    for(const id of ['fxScopeEnabled','fxScopeMode'])$(id).onchange=()=>paintScope47(current(),true);
  }

  if($('fxRestoreApply')){
    $('fxRestoreApply').onclick=()=>{const r={blur:fxNumber('fxMotionBlur')/100,angle:fxNumber('fxMotionAngle'),followTrack:$('fxMotionTrack').checked,rolling:fxNumber('fxRolling')/100,denoise:fxNumber('fxNoiseLuma')/100,chroma:fxNumber('fxNoiseChroma')/100};applyEffectsPatch({motionRestore:r.blur||r.rolling||r.denoise||r.chroma?r:null},'Motion restoration saved. Review tracking, skew and noise in preview.');};
    $('fxRestoreClear').onclick=()=>applyEffectsPatch({motionRestore:null},'Motion restoration removed.');
  }

  if($('fxEnhanceApply')){
    $('fxEnhanceApply').onclick=()=>applyEffectsPatch({enhance:{denoise:fxNumber('fxDenoise')/100,sharpen:fxNumber('fxSharpen')/100,upscale:$('fxUpscale').checked}},'Enhancement saved. Upscale uses high-quality interpolation, not neural synthesis.');
    $('fxEnhanceClear').onclick=()=>applyEffectsPatch({enhance:null},'Enhancement removed.');
    $('fxAutoRemove').onclick=()=>analyzeEffectsClip('remove');
    $('fxPlateBuild').onclick=buildCleanPlate;
    $('fxPlateBind').onclick=()=>{const c=current(),id=$('fxPlateSelect').value;if(c)applyEffectsPatch({repair:{strength:c.effects42?.repair?.strength??1,...(id?{plateId:id}:{})}},id?'Clean plate bound.':'Spatial repair selected.');};
    $('fxPlateSave').onclick=()=>{const c=current(),l=c?.visualLayers?.find(l=>l.id===c.effects42?.repair?.plateId),item=l&&sources.get(l.source.id);if(item?.url){const a=document.createElement('a');a.href=item.url;a.download=l.source.name;document.body.append(a);a.click();a.remove();}};
  }

  if($('fxModelFile')){
    $('fxModelFile').onchange=async()=>{const el=$('fxModelFile'),file=el.files?.[0],c=current(),p=project();el.value='';if(!file||!c||busy()||loading)return;
      try{if(file.size>editorCore.MATTE_MODEL_LIMITS.bytes)throw new Error('Model file is too large.');const model=editorCore.parseMatteModel(await readEffectText67(file,editorCore.MATTE_MODEL_LIMITS.bytes));if(current()!==c||project()!==p||busy()||loading||document.hidden)return;await analyzeEffectsClip('neural',model);}catch(e){status(errorText(e));}};
    $('fxTemporalApply').onclick=()=>applyEffectsPatch({temporal:$('fxTemporal').value==='linear'?null:{mode:$('fxTemporal').value}},'Matte interpolation saved.');
    $('fxRepair').onclick=()=>applyEffectsPatch({repair:{...current()?.effects42?.repair,strength:fxNumber('fxRepairStrength')/100}},'Object repair enabled. Review approximate fill in preview.');
    $('fxRepairClear').onclick=()=>applyEffectsPatch({repair:null},'Object repair removed.');
  }

  $('fxMatteFile').onchange=async()=>{
    const input=$('fxMatteFile'),file=input.files?.[0],c=current(),p=project();input.value='';
    if(!file||!c||busy()||loading)return;
    try{if(file.size>editorCore.CUTOUT_LIMITS.importBytes)throw new Error('Matte file is too large.');
      const cutout=editorCore.importSubjectMatte(c,await readEffectText67(file,editorCore.CUTOUT_LIMITS.importBytes));
      if(current()!==c||project()!==p||busy()||loading||document.hidden)return;
      applyEffectsPatch({mask:{...editorCore.EFFECTS42_DEFAULT_MASK,mode:'cutout'},cutout},'Imported source-space matte. Review timing and edges.');}catch(e){status(errorText(e));}
  };
  $('fxRefine').onclick=()=>applyEffectsPatch({refine:{feather:fxNumber('fxFeather')/100,expand:fxNumber('fxExpand')/100,invert:$('fxInvert').checked}},'Mask refinement saved.');
  const fxEdit=(fn,message)=>{const c=current();if(!c||busy()||loading||!previewReady)return;try{const next=fn(c);previewStop();commit(next);status(message);}catch(e){status(errorText(e));}};
  const sourceTime=c=>Math.max(c.start,Math.min(c.end,player.currentTime));
  for(const [id,keep] of [['fxPaintKeep',true],['fxPaintRemove',false]])$(id).onclick=()=>fxEdit(c=>editorCore.paintSubjectMatte(project(),c.id,{time:c.effects42.cutout.frames.find(f=>Math.abs(f.time-sourceTime(c))<=.001)?.time??sourceTime(c),x:fxNumber('fxBrushX')/100,y:fxNumber('fxBrushY')/100,radius:fxNumber('fxBrushRadius')/100,keep}),'Matte correction saved at playhead.');
  if($('fxMattePoints')){
    $('fxMatteSeek').onclick=()=>{const c=current(),time=fxNumber('fxMattePoints');if(c&&Number.isFinite(time)&&!busy()&&!loading)void choose(c.id,{time:Math.min(c.end-.0001,time)});};
    $('fxMatteDelete').onclick=()=>fxEdit(c=>editorCore.removeSubjectMatteFrame(project(),c.id,fxNumber('fxMattePoints')),'Matte keyframe removed.');
  }
  $('fxCorrect').onclick=()=>fxEdit(c=>editorCore.correctEffectTrack(project(),c.id,{time:sourceTime(c),x:fxNumber('fxCorrectX')/100,y:fxNumber('fxCorrectY')/100}),'Tracking point updated.');
  $('fxDeletePoint').onclick=()=>fxEdit(c=>editorCore.correctEffectTrack(project(),c.id,{time:fxNumber('fxPoints'),remove:true}),'Tracking point removed.');
  $('fxPoints').onchange=()=>{const q=current()?.effects42?.track?.points.find(q=>q.time===fxNumber('fxPoints'));if(q){$('fxCorrectX').value=String(q.x*100);$('fxCorrectY').value=String(q.y*100);}};
  $('fxSeekPoint').onclick=()=>{const c=current(),time=fxNumber('fxPoints');if(c&&Number.isFinite(time)&&!busy()&&!loading)void choose(c.id,{time:Math.min(c.end-.0001,time)});};
  $('fxMattePreview').onclick=e=>{const r=e.currentTarget.getBoundingClientRect();if(r.width&&r.height){$('fxBrushX').value=String(Math.max(0,Math.min(100,(e.clientX-r.left)/r.width*100)).toFixed(1));$('fxBrushY').value=String(Math.max(0,Math.min(100,(e.clientY-r.top)/r.height*100)).toFixed(1));}};
  $('fxAnalyze').onclick=analyzeEffectsClip;
  for(const id of ['fxMode','fxSeedX','fxSeedY','fxSeedW','fxSeedH'])$(id).onchange=()=>{effectsAnalysis=null;syncEffectsUI();};
  $('fxApplyTrack').onclick=()=>{const a=currentEffectsAnalysis(),c=current();if(!a?.result.points.length||!c)return;
    const mask=$('fxTrackMask').checked;if(mask&&!['rect','ellipse'].includes(c.effects42?.mask?.mode)){status('Apply a rectangle or ellipse mask first.');return;}
    const layerId=$('fxTrackLayer').value||null;if(layerId&&(c.effects42?.background?.layerId===layerId||c.effects42?.repair?.plateId===layerId)){status('Choose an overlay that is not the replacement background.');return;}
    applyEffectsPatch({track:{points:a.result.points,textId:$('fxTrackText').value||null,layerId,mask}},'Motion tracking saved. Review movement in preview.');
  };
  $('fxStabilize').onclick=()=>{const a=currentEffectsAnalysis();if(a?.result.stabilize.length)applyEffectsPatch({stabilize:a.result.stabilize},'Sampled stabilization saved. Review the crop and movement.');};
  $('fxClearTrack').onclick=()=>applyEffectsPatch({track:null},'Tracking removed.');
  $('fxClearStabilize').onclick=()=>applyEffectsPatch({stabilize:null},'Stabilization removed.');
  $('fxReset').onclick=()=>applyEffectsPatch({mask:null,background:null,track:null,stabilize:null,enhance:null,motionRestore:null,color47:null,color48:null,color49:null,color50:null,...(editorCore.COMPOSITE58_DEFAULT?{composite58:null}:{})},'Mask, tracking and enhancement effects removed.');
}

// W41 analysis shares the bounded local decoder, but is separate from the
// legacy Auto Edit planner so advanced timeline edits remain intact.
let smartState=null,smartJob=null;
function smartOptions(){
  const targetSeconds=Number($('smartTarget').value),threshold=Number($('smartSensitivity').value);
  if($('smartTarget').value===''||!Number.isFinite(targetSeconds)||targetSeconds<1||targetSeconds>60)throw new Error('Choose a short duration from 1 to 60 seconds.');
  return {targetSeconds,threshold};
}
function smartCurrent(){
  if(smartState&&smartState.owner!==project())smartState=null;
  return smartState;
}
function syncSmartUI(){
  if(!$('smartPanel'))return;
  const p=project(),c=current(),s=smartCurrent(),blocked=busy()||loading||document.hidden;
  $('smartPanel').hidden=false;$('smartAnalyze').disabled=blocked||!p.clips.length;
  $('smartTarget').disabled=$('smartSensitivity').disabled=$('smartVertical').disabled=$('smartTrack').disabled=blocked;
  const scenes=s?.plan.scenes.find(x=>x.clipId===c?.id)?.cuts??[],analysis=s?.analyses.find(a=>a.clipId===c?.id);
  $('smartSplit').disabled=blocked||!previewReady||!scenes.length||!!editorCore.smartEditBlock?.(p,c?.id);
  $('smartApply').disabled=blocked||!s?.selected.size;
  $('smartReframe').disabled=blocked||!previewReady||!analysis||!!c?.motionKeys;
  $('smartReset').disabled=blocked||!c?.reframeKeys;
  if($('exportProfile'))$('exportProfile').disabled=blocked||(!$('exportMode51')&&!!originalCopyPlan(p));
  const statusText=s?s.plan.frames+' sampled frames · '+s.plan.scenes.reduce((n,q)=>n+q.cuts.length,0)+' likely scene cuts · '+s.plan.duration.toFixed(2)+' s suggested. Review highlights below.':p.clips.length?'Analyze local videos to detect scenes and propose highlights.':'Choose local videos to begin.';
  $('smartStatus').textContent=statusText;
  const sceneHost=$('smartScenes'),highlightHost=$('smartHighlights');
  const seek=(clip,time)=>{if(project()===p&&!busy()&&!loading)void choose(clip.id,{time:Math.max(clip.start,Math.min(clip.end-.001,time))});};
  if(!s||s.renderScenes!==c||s.renderBlocked!==blocked){
    sceneHost.replaceChildren(...scenes.map(q=>{const row=document.createElement('div');row.className='transcript-suggestion';const name=document.createElement('span'),b=document.createElement('button');name.textContent='Scene cut · '+q.time.toFixed(2)+' source s';b.type='button';b.textContent='Seek';b.disabled=blocked;b.onclick=()=>seek(c,q.time);row.append(name,b);return row;}));
    if(s)s.renderScenes=c;
  }
  if(!s||s.rendered!==s.plan||s.renderBlocked!==blocked){
    highlightHost.replaceChildren(...(s?.plan.segments??[]).map((q,i)=>{
      const clip=p.clips.find(c=>c.id===q.clipId),row=document.createElement('div');row.className='transcript-suggestion';
      const label=document.createElement('label'),check=document.createElement('input'),name=document.createElement('span'),b=document.createElement('button');
      check.type='checkbox';check.checked=s.selected.has(i);check.disabled=blocked;name.textContent=(clip?.source.name??'Clip')+' · '+q.start.toFixed(2)+'–'+q.end.toFixed(2)+'s ('+q.duration.toFixed(2)+'s)';
      check.onchange=()=>{if(smartCurrent()!==s||busy())return;if(check.checked)s.selected.add(i);else s.selected.delete(i);$('smartApply').disabled=!s.selected.size;};label.append(check,name);
      b.type='button';b.textContent='Seek';b.disabled=blocked;b.onclick=()=>{if(clip)seek(clip,q.start);};row.append(label,b);return row;
    }));
    if(s)s.rendered=s.plan;
  }
  if(s)s.renderBlocked=blocked;
}
function replanSmart(){
  const s=smartCurrent();if(!s||busy())return;
  try{s.plan=s.planner.suggestSmartHighlights(s.owner,s.analyses,smartOptions());s.selected=new Set(s.plan.segments.map((_,i)=>i));s.renderScenes=null;syncSmartUI();}catch(e){status(errorText(e));}
}
async function analyzeSmartVideos(){
  if(busy()||loading||document.hidden||!project().clips.length)return;
  let options;try{options=smartOptions();}catch(e){status(errorText(e));return;}
  const p=project(),files=new Map();for(const c of p.clips){const file=sources.get(c.source.id)?.file;if(!file){status('Missing local source. Re-import the video.');return;}files.set(c.source.id,file);}
  previewStop();const controller=new AbortController(),signal=controller.signal;importAbort=smartJob=controller;
  $('cancelImport').disabled=false;$('importProgress').max=1;$('importProgress').value=0;sync();status('Analyzing local scene changes and visual saliency…');
  try{
    const modules=await loadAutoEditModules(signal);signalCheck(signal);
    if(typeof modules.sampler.sampleSmartEditProject!=='function'||typeof modules.planner.suggestSmartHighlights!=='function')throw new Error('Smart editing tools need a refresh.');
    const analyses=await modules.sampler.sampleSmartEditProject(p,files,{signal,onProgress:({completed,total})=>{if(importAbort===controller&&!signal.aborted){$('importProgress').max=Math.max(1,total);$('importProgress').value=completed;}}});
    if(signal.aborted||project()!==p||importAbort!==controller||document.hidden||!matchingAutoEditFiles(files))return;
    const plan=modules.planner.suggestSmartHighlights(p,analyses,options);
    smartState={owner:p,analyses,planner:modules.planner,plan,selected:new Set(plan.segments.map((_,i)=>i))};importAbort=null;sync();status('Scene and highlight suggestions ready. Review before applying.');
  }catch(e){if(importAbort===controller)status(signal.aborted?'Smart analysis cancelled. Project unchanged.':errorText(e)+' Project unchanged.');}
  finally{if(smartJob===controller)smartJob=null;if(importAbort===controller){importAbort=null;sync();}}
}
function applySmartShort(){
  const s=smartCurrent();if(!s||busy()||loading)return;
  try{
    const segments=s.plan.segments.filter((_,i)=>s.selected.has(i));if(!segments.length)throw new Error('Select highlights first.');
    let next=editorCore.applyHighlightMontage(s.owner,segments,uuid,captionLanguage());
    if($('smartVertical').checked){
      next=setProjectAspect(next,'9:16');for(const [i,c] of next.clips.entries()){
        const original=segments[i],a=s.analyses.find(a=>a.clipId===original.clipId);if(!a)throw new Error('Missing highlight framing analysis.');
        next=editorCore.setSmartReframe(next,c.id,s.planner.smartReframeKeys(a,c.start,c.end,$('smartTrack').checked));
      }
    }
    if(!confirm('Create a '+totalDuration(next).toFixed(2)+'-second short with '+next.clips.length+' highlights? Captions and retained audio will follow the new timeline. Undo restores the original project.'))return;
    previewStop();commit(next,next.clips[0].id,true);status('Short-video draft created. Review cropping, captions and audio before export.');
  }catch(e){status(errorText(e));}
}
function initSmartUI(){
  if(!$('smartPanel')||typeof editorCore.setSmartReframe!=='function')return;
  $('smartAnalyze').onclick=analyzeSmartVideos;$('smartTarget').onchange=$('smartSensitivity').onchange=replanSmart;
  $('smartApply').onclick=applySmartShort;
  $('smartSplit').onclick=()=>{const s=smartCurrent(),c=current();if(!s||!c||busy()||loading)return;try{
    const points=s.plan.scenes.find(x=>x.clipId===c.id)?.cuts.map(q=>q.time)??[];if(!points.length)return;
    const next=editorCore.applyTranscriptEdit(s.owner,c.id,{points,language:captionLanguage()},uuid);previewStop();commit(next,c.id,true);status('Scene boundaries applied. Review the individual clips.');
  }catch(e){status(errorText(e));}};
  $('smartReframe').onclick=()=>{const s=smartCurrent(),c=current(),a=s?.analyses.find(q=>q.clipId===c?.id);if(!a||!c||busy()||loading)return;try{
    let next=setProjectAspect(project(),'9:16');next=editorCore.setSmartReframe(next,c.id,s.planner.smartReframeKeys(a,c.start,c.end,$('smartTrack').checked));
    previewStop();commit(next);status('Vertical smart crop applied to selected clip. Review the salient region in preview.');
  }catch(e){status(errorText(e));}};
  $('smartReset').onclick=()=>{const c=current();if(!c||busy()||loading)return;previewStop();commit(editorCore.setSmartReframe(project(),c.id,[]));status('Selected clip restored to fit framing.');};
  $('exportSound115')?.addEventListener('change',()=>{discardResult();if(typeof invalidateCapability51==='function')invalidateCapability51();sync();});
  $('exportProfile')?.addEventListener('change',()=>{if($('exportPreset65'))$('exportPreset65').value='';discardResult();if(typeof invalidateCapability51==='function')invalidateCapability51();sync();});
  if(typeof initExport51==='function')initExport51();
}

// W40 transient analysis and translation state. No waveform, transcript
// candidates or model handles are persisted outside the existing draft.
let transcriptState=null,transcriptJob=null,translationPair=null,translationCheck=null;
const transcriptPageSize=200;
function transcriptNumber(id){const v=$(id).value;return v===''?NaN:Number(v);}
function transcriptOptions(){return {threshold:transcriptNumber('transcriptThreshold'),min:transcriptNumber('transcriptSilence'),padding:transcriptNumber('transcriptPadding')};}
function transcriptCurrent(){
  const p=project(),c=current();if(!c)return null;
  if(transcriptState?.owner!==p||transcriptState.clip!==c){transcriptState={owner:p,clip:c,frames:null,suggestions:[],page:0,words:[],language:null,wordKey:null,rendered:null};if($('transcriptStart')){$('transcriptStart').value='';$('transcriptEnd').value='';}}
  return transcriptState;
}
function transcriptWordList(s,force=false){
  let lang;try{lang=captionLanguage();}catch{lang='en';}
  if(s.language===lang&&!force)return;
  s.language=lang;s.page=0;s.suggestions=s.suggestions.filter(q=>q.kind!=='filler');s.words=editorCore.transcriptWords(s.clip,lang);s.wordError=null;s.wordKey=null;
}
function renderTranscriptWords(s){
  const page=s.words.slice(s.page*transcriptPageSize,(s.page+1)*transcriptPageSize),list=$('transcriptWords'),nodes=page.map((w,i)=>{
    const o=document.createElement('option');o.value=String(s.page*transcriptPageSize+i);o.textContent=(w.filler?'[Filler?] ':'')+w.text+' · '+w.start.toFixed(2)+'–'+w.end.toFixed(2)+'s'+(w.estimated?' · estimated':'');return o;
  });
  list.replaceChildren(...nodes);if(nodes.length)list.value=String(s.page*transcriptPageSize);
}
function currentTranscriptWord(s){const value=$('transcriptWords').value;return value===''?null:s?.words[Number(value)]??null;}
function syncTranscriptUI(){
  if(!$('transcriptPanel')||typeof editorCore.transcriptWords!=='function')return;
  const s=transcriptCurrent(),blocked=busy()||loading||!previewReady||document.hidden;
  if(!s){transcriptState=null;$('transcriptSuggestions').replaceChildren();$('transcriptWords').replaceChildren();return;}
  try{transcriptWordList(s);}catch(e){s.words=[];s.wordError=errorText(e);}
  const key=s.language+'|'+s.page;if(s.wordKey!==key){s.wordKey=key;renderTranscriptWords(s);}
  const reason=editorCore.transcriptEditBlock(s.owner,s.clip.id),canEdit=!blocked&&!reason,hasWords=!!s.words.length;
  $('transcriptAnalyze').disabled=blocked;$('transcriptFillers').disabled=!canEdit||!hasWords;$('transcriptSegments').disabled=!canEdit;
  $('transcriptAlign').disabled=blocked||!s.frames||!hasWords;
  $('transcriptPrev').disabled=blocked||s.page===0;$('transcriptNext').disabled=blocked||(s.page+1)*transcriptPageSize>=s.words.length;
  for(const id of ['transcriptWords','transcriptSeek','transcriptMarkStart','transcriptMarkEnd'])$(id).disabled=blocked||!hasWords;
  $('transcriptAddCut').disabled=!canEdit;
  $('transcriptSelectAll').disabled=!canEdit||!s.suggestions.length;$('transcriptClear').disabled=blocked||!s.suggestions.length;
  $('transcriptApply').disabled=!canEdit||!s.suggestions.some(x=>x.selected);
  $('transcriptBlock').textContent=reason??'Selected edits ripple subsequent clips and remap retained independent audio. Affected fades or compression may block cuts. One undo restores the previous project.';
  $('transcriptInfo').textContent=(s.frames?'Local audio analyzed. ':'Analyze audio to find quiet gaps or refine timing. ')+s.words.length+' transcript words; '+s.suggestions.length+' proposals. Word timestamps may be estimates.'+(s.wordError?' '+s.wordError:'');
  if(s.rendered!==s.suggestions||s.renderBlocked!==blocked){
    s.rendered=s.suggestions;s.renderBlocked=blocked;
    $('transcriptSuggestions').replaceChildren(...s.suggestions.map((q,i)=>{
      const row=document.createElement('div');row.className='transcript-suggestion';
      const label=document.createElement('label'),check=document.createElement('input'),name=document.createElement('span'),seek=document.createElement('button');
      check.type='checkbox';check.checked=q.selected;check.disabled=!canEdit;name.textContent=q.label+' · '+q.start.toFixed(2)+(q.kind==='segment'?'s':'–'+q.end.toFixed(2)+'s');
      check.onchange=()=>{if(transcriptState!==s||!canEdit)return;q.selected=check.checked;$('transcriptApply').disabled=!s.suggestions.some(q=>q.selected);};label.append(check,name);
      seek.type='button';seek.textContent='Seek';seek.disabled=blocked;seek.onclick=()=>{if(transcriptState===s&&!busy())void choose(s.clip.id,{time:Math.min(s.clip.end-.001,Math.max(s.clip.start,q.start))});};row.append(label,seek);return row;
    }));
  }
  syncTranslationUI();
}
function addTranscriptSuggestions(s,kind,items){
  // Replace one analysis type; retain explicit selections of other types.
  const old=s.suggestions.filter(q=>q.kind!==kind),available=editorCore.TRANSCRIPT_LIMITS.suggestions-old.length;
  s.suggestions=[...old,...items.slice(0,Math.max(0,available)).map(q=>({...q,selected:false}))].sort((a,b)=>a.start-b.start||a.end-b.end);
  syncTranscriptUI();
  if(!items.length)status('Nothing found to suggest.');
}
function profileFromBuffer(buffer,c){
  if(!buffer||buffer.numberOfChannels<1||buffer.numberOfChannels>2||buffer.duration<c.end-.001||buffer.duration>editorCore.TRANSCRIPT_LIMITS.sourceSeconds+.01)throw new Error('Audio is absent, unsupported or exceeds the local analysis budget.');
  const channels=Array.from({length:buffer.numberOfChannels},(_,i)=>buffer.getChannelData(i));
  return editorCore.audioActivityProfile(channels,buffer.sampleRate,c.start,Math.min(c.end,buffer.duration));
}
async function analyzeTranscriptAudio(){
  const s=transcriptCurrent(),file=s&&sources.get(s.clip.source.id)?.file,Offline=window.OfflineAudioContext||window.webkitOfflineAudioContext;
  if(!s||!file||busy()||loading||!previewReady)return;
  if(!Offline||file.size>editorCore.TRANSCRIPT_LIMITS.sourceBytes||s.clip.source.duration>editorCore.TRANSCRIPT_LIMITS.sourceSeconds){status('Local analysis requires decodable audio and a source up to 60 seconds / 12 MiB.');return;}
  let options;try{options=transcriptOptions();editorCore.silenceSuggestions([{start:0,end:1,db:0}],options.threshold,options.min,options.padding);}catch(e){status(errorText(e));return;}
  previewStop();const controller=new AbortController(),signal=controller.signal;importAbort=transcriptJob=controller;
  $('cancelImport').disabled=false;$('importProgress').max=1;$('importProgress').value=0;sync();status('Analyzing original clip audio locally…');
  try{
    const frames=await localAudioWork(async inner=>{const bytes=await file.arrayBuffer();signalCheck(inner);const ctx=new Offline(2,1,16000),buffer=await ctx.decodeAudioData(bytes);signalCheck(inner);return profileFromBuffer(buffer,s.clip);},signal);
    if(signal.aborted||transcriptState!==s||project()!==s.owner||document.hidden)return;
    s.frames=frames;importAbort=null;$('importProgress').value=1;addTranscriptSuggestions(s,'silence',editorCore.silenceSuggestions(frames,options.threshold,options.min,options.padding));sync();
    status(s.suggestions.some(q=>q.kind==='silence')?'Quiet ranges found. Select only ranges you want to remove.':'No removable quiet gaps found; fully quiet clips are not automatically removed.');
  }catch(e){if(importAbort===controller)status(signal.aborted?'Audio analysis cancelled.':errorText(e));}
  finally{if(transcriptJob===controller)transcriptJob=null;if(importAbort===controller){importAbort=null;sync();}}
}
function refineTranscriptTiming(){
  const s=transcriptCurrent();if(!s?.frames||busy()||loading)return;
  try{
    const lang=captionLanguage(),threshold=transcriptOptions().threshold;let next=s.owner,count=0;
    for(const q of s.clip.textCues??[]){if(q.kind!=='caption'||q.start<s.clip.start||q.end>s.clip.end)continue;
      const words=editorCore.activityAlignedWords(q,s.frames,lang,threshold);if(!words)continue;
      next=editorCore.setTextCue(next,s.clip.id,{...q,words});count++;
    }
    if(!count){status('Insufficient audio activity or no fully visible captions to refine.');return;}
    if(!confirm('Replace word timing for '+count+' captions with audio-energy estimates? Review the result; this is not phoneme alignment.'))return;
    previewStop();commit(next);status('Refined '+count+' caption timings using active audio windows. Review against the speech.');
  }catch(e){status(errorText(e));}
}
function applyTranscriptSuggestions(){
  const s=transcriptCurrent();if(!s||busy()||loading)return;
  try{
    const selected=s.suggestions.filter(q=>q.selected),cuts=selected.filter(q=>q.kind!=='segment'),points=selected.filter(q=>q.kind==='segment').map(q=>q.start);
    if(!selected.length)return;
    const next=editorCore.applyTranscriptEdit(s.owner,s.clip.id,{cuts,points,language:captionLanguage()},uuid);
    const removed=Math.max(0,totalDuration(s.owner)-totalDuration(next));
    if(!confirm('Apply '+selected.length+' selected suggestions? '+removed.toFixed(2)+' seconds removed; '+(next.clips.length-s.owner.clips.length+1)+' retained clip segments. Caption text will be mapped by word timing.'))return;
    previewStop();textSelection=null;commit(next,s.clip.id,true);status('Transcript edits applied as one undoable operation. Original media unchanged.');
  }catch(e){status(errorText(e));}
}
function translationAPI(){const T=window.Translator;return T&&typeof T.availability==='function'&&typeof T.create==='function'?T:null;}
function translationLanguages(){
  const read=id=>{const v=$(id).value.trim();if(!v||v.length>40)throw new Error('Enter a valid language tag.');try{return new Intl.Locale(v).toString();}catch{throw new Error('Enter a valid BCP 47 language tag (e.g. en, hi).');}};
  const sourceLanguage=read('translateFrom'),targetLanguage=read('translateTo');if(sourceLanguage===targetLanguage)throw new Error('Choose two different languages.');
  return {sourceLanguage,targetLanguage};
}
function translationCandidates(p,c,scope){
  return (scope==='project'?p.clips:c?[c]:[]).flatMap(clip=>(clip.textCues??[]).filter(q=>q.kind==='caption'&&q.end>clip.start&&q.start<clip.end).map(q=>({clipId:clip.id,cueId:q.id,text:q.text})));
}
function syncTranslationUI(){
  if(!$('translateCheck'))return;
  const T=translationAPI(),blocked=busy()||loading||!previewReady||document.hidden;
  $('translateCheck').disabled=!T||blocked||!!translationCheck;
  let pair=null;try{pair=translationLanguages();}catch{}
  const same=pair&&translationPair&&pair.sourceLanguage===translationPair.sourceLanguage&&pair.targetLanguage===translationPair.targetLanguage;
  const count=translationCandidates(project(),current(),$('translateScope').value).length,ready=same&&['available','downloadable','downloading'].includes(translationPair.state);
  $('translateRun').disabled=!T||blocked||!ready||count===0||count>editorCore.TRANSCRIPT_LIMITS.translationCues;
  setButtonText88($('translateRun'),ready&&translationPair.state!=='available'?'Download model & translate':'Translate captions');
  $('translateHint').textContent=!T?'On-device translation is unavailable in this browser. Import translated SRT/WebVTT or edit the captions manually.':!same?'Check the local model for the selected language pair. No caption data is sent to a cloud service.':translationPair.state==='available'?'Local model ready · '+count+' visible captions. Translation replaces text, keeps cue timing and styling, and re-estimates word intervals.':ready?'A browser language-model download may be required. Choose Download model & translate to authorize it.':translationPair.state==='unavailable'?'This language pair or device is unsupported. No cloud fallback.':'Model check failed. Try again.';
  if(count>editorCore.TRANSCRIPT_LIMITS.translationCues)$('translateHint').textContent+=' Limit: 100 captions per operation; choose a clip.';
}
async function checkTranslation(){
  const T=translationAPI();if(!T||busy()||translationCheck)return;
  let pair;try{pair=translationLanguages();}catch(e){status(errorText(e));return;}
  const controller=new AbortController();translationCheck=controller;translationPair=null;syncTranslationUI();status('Checking local translation model…');
  try{const state=await captionAwait(T.availability(pair),controller.signal,10000);if(translationCheck!==controller)return;translationPair={...pair,state:['available','downloadable','downloading','unavailable'].includes(state)?state:'error'};status('Local translation model: '+translationPair.state+'.');}
  catch(e){if(translationCheck===controller&&!controller.signal.aborted){translationPair={...pair,state:'error'};status(errorText(e));}}
  finally{if(translationCheck===controller){translationCheck=null;syncTranslationUI();}}
}
async function translateTranscript(){
  const T=translationAPI(),p=project(),c=current();if(!T||busy()||loading||!translationPair)return;
  let pair,candidates;try{pair=translationLanguages();if(pair.sourceLanguage!==translationPair.sourceLanguage||pair.targetLanguage!==translationPair.targetLanguage||!['available','downloadable','downloading'].includes(translationPair.state))throw new Error('Check the local language model first.');candidates=translationCandidates(p,c,$('translateScope').value);if(!candidates.length||candidates.length>editorCore.TRANSCRIPT_LIMITS.translationCues)throw new Error('Choose 1–100 captions.');}catch(e){status(errorText(e));return;}
  if(!confirm('Translate '+candidates.length+' captions and replace their text? Original text is available via undo. The browser may download a language model; there is no cloud translation fallback.'))return;
  const controller=new AbortController(),signal=controller.signal;let translator,created;previewStop();importAbort=transcriptJob=controller;
  try{
    // Invoke create in the original user-activation turn for model downloads.
    created=Promise.resolve(T.create({...pair,signal,monitor(m){m.addEventListener('downloadprogress',e=>{if(!signal.aborted&&importAbort===controller)status('Preparing local translation model '+Math.round(e.loaded*100)+'%…');});}}));
    created.then(value=>{if(signal.aborted||importAbort!==controller){try{value.destroy();}catch{}}},()=>{});
    $('cancelImport').disabled=false;$('importProgress').max=candidates.length;$('importProgress').value=0;sync();
    translator=await captionAwait(created,signal,180000);let next=p;
    for(const item of candidates){
      signalCheck(signal);status('Translating captions locally…');
      const result=await captionAwait(translator.translate(item.text,{signal}),signal,30000);
      if(typeof result!=='string'||!result.trim())throw new Error('Translation returned no text.');
      next=editorCore.replaceTranslatedCaption(next,item.clipId,item.cueId,result.trim(),pair.targetLanguage);$('importProgress').value++;
    }
    if(signal.aborted||importAbort!==controller||project()!==p||document.hidden)return;
    importAbort=null;translationPair={...pair,state:'available'};commit(next);status('Translated '+candidates.length+' captions locally. Review wording and estimated word timing.');
  }catch(e){if(importAbort===controller)status(signal.aborted?'Translation cancelled. Original captions unchanged.':errorText(e)+' Original captions unchanged.');}
  finally{try{translator?.destroy();}catch{}if(transcriptJob===controller)transcriptJob=null;if(importAbort===controller){importAbort=null;sync();}}
}
function initTranscriptUI(){
  if(!$('transcriptPanel')||typeof editorCore.transcriptWords!=='function')return;
  $('transcriptAnalyze').onclick=analyzeTranscriptAudio;
  for(const id of ['transcriptThreshold','transcriptSilence','transcriptPadding'])$(id).onchange=()=>{const s=transcriptCurrent();if(!s?.frames||busy())return;try{const o=transcriptOptions();addTranscriptSuggestions(s,'silence',editorCore.silenceSuggestions(s.frames,o.threshold,o.min,o.padding));}catch(e){status(errorText(e));}};
  $('transcriptFillers').onclick=()=>{const s=transcriptCurrent();if(!s||busy())return;try{transcriptWordList(s);addTranscriptSuggestions(s,'filler',s.words.filter(w=>w.filler).map(w=>({kind:'filler',start:w.start,end:w.end,label:'Possible filler: '+w.text})));status('Filler candidates are text matches, not confirmed speech. Review each one before cutting.');}catch(e){status(errorText(e));}};
  $('transcriptSegments').onclick=()=>{const s=transcriptCurrent();if(!s||busy())return;try{const o=transcriptOptions(),quiet=s.frames?editorCore.silenceSuggestions(s.frames,o.threshold,o.min,o.padding):[];addTranscriptSuggestions(s,'segment',editorCore.segmentSuggestions(s.clip,quiet));}catch(e){status(errorText(e));}};
  $('transcriptAlign').onclick=refineTranscriptTiming;
  for(const [id,delta] of [['transcriptPrev',-1],['transcriptNext',1]])$(id).onclick=()=>{const s=transcriptCurrent();if(s){s.page=Math.max(0,Math.min(Math.floor(Math.max(0,s.words.length-1)/transcriptPageSize),s.page+delta));syncTranscriptUI();}};
  $('transcriptSeek').onclick=()=>{const s=transcriptCurrent(),w=currentTranscriptWord(s);if(w&&!busy())void choose(s.clip.id,{time:Math.min(s.clip.end-.001,w.start)});};
  $('transcriptMarkStart').onclick=()=>{const w=currentTranscriptWord(transcriptCurrent());if(w)$('transcriptStart').value=String(w.start);};
  $('transcriptMarkEnd').onclick=()=>{const w=currentTranscriptWord(transcriptCurrent());if(w)$('transcriptEnd').value=String(w.end);};
  $('transcriptAddCut').onclick=()=>{const s=transcriptCurrent();if(!s||busy())return;try{const start=transcriptNumber('transcriptStart'),end=transcriptNumber('transcriptEnd');if(!Number.isFinite(start)||!Number.isFinite(end)||start<s.clip.start||end>s.clip.end||end<=start)throw new Error('Choose a valid source range inside the clip.');if(s.suggestions.length>=editorCore.TRANSCRIPT_LIMITS.suggestions)throw new Error('Suggestion limit reached. Clear earlier suggestions.');s.suggestions=[...s.suggestions,{kind:'manual',start,end,label:'Transcript range',selected:true}];syncTranscriptUI();}catch(e){status(errorText(e));}};
  $('transcriptSelectAll').onclick=()=>{const s=transcriptCurrent();if(s){s.suggestions=s.suggestions.map(q=>({...q,selected:true}));syncTranscriptUI();}};
  $('transcriptClear').onclick=()=>{const s=transcriptCurrent();if(s){s.suggestions=[];syncTranscriptUI();}};
  $('transcriptApply').onclick=applyTranscriptSuggestions;
  for(const id of ['translateFrom','translateTo'])$(id).oninput=()=>{translationPair=null;translationCheck?.abort();translationCheck=null;syncTranslationUI();};
  $('translateScope').onchange=syncTranslationUI;$('translateCheck').onclick=checkTranslation;$('translateRun').onclick=translateTranscript;
  $('captionLanguage').addEventListener('change',()=>{if(transcriptState){transcriptState.language=null;syncTranscriptUI();}});
  $('captionCustomLanguage')?.addEventListener('change',()=>{if(transcriptState){transcriptState.language=null;syncTranscriptUI();}});
}

function projectCaptionPresent(p){return p.clips.some(c=>c.textCues?.some(q=>q.kind==='caption'&&q.end>c.start&&q.start<c.end));}
function captionAwait(promise,signal,ms){return new Promise((resolve,reject)=>{let timer;const done=(err,value)=>{clearTimeout(timer);signal.removeEventListener('abort',cancel);err?reject(err):resolve(value);},cancel=()=>done(aborted());signal.addEventListener('abort',cancel,{once:true});timer=setTimeout(()=>done(new Error('Recognition timed out.')),ms);Promise.resolve(promise).then(v=>done(null,v),e=>done(e));if(signal.aborted)cancel();});}
function recognizeCaptionWindow(R,ctx,buffer,start,duration,lang,signal){
  return new Promise((resolve,reject)=>{
    const r=new R(),dest=ctx.createMediaStreamDestination(),src=ctx.createBufferSource(),track=dest.stream.getAudioTracks()[0],results=new Map();let finished=false,played=false,started=false,grace,timer;
    const clean=(error)=>{if(finished)return;finished=true;clearTimeout(timer);clearTimeout(grace);signal.removeEventListener('abort',cancel);r.onstart=r.onend=r.onresult=r.onerror=null;src.onended=null;try{r.abort();}catch{}try{src.stop();}catch{}src.disconnect();track?.stop();dest.disconnect();error?reject(error):resolve([...results.entries()].sort((a,b)=>a[0]-b[0]).map(x=>x[1]).join(' ').trim());};
    const cancel=()=>clean(aborted());
    try{
      if(!track||signal.aborted)throw aborted();r.processLocally=true;if(r.processLocally!==true)throw new Error('Device-only recognition could not be enabled.');
      r.lang=lang;r.continuous=true;r.interimResults=false;src.buffer=buffer;src.connect(dest);
      r.onstart=()=>{if(finished||started)return;started=true;try{src.start(0,start,duration);}catch(e){clean(e);}};
      r.onresult=e=>{for(let i=e.resultIndex;i<e.results.length;i++)if(e.results[i].isFinal)results.set(i,e.results[i][0].transcript.trim());};
      src.onended=()=>{played=true;grace=setTimeout(()=>{try{r.stop();}catch(e){clean(e);}},400);};
      r.onerror=e=>{if(e.error==='no-speech'&&played)clean();else clean(new Error('Local speech recognition: '+e.error));};
      r.onend=()=>clean(played?null:new Error('Speech recognition ended before the audio window completed.'));
      signal.addEventListener('abort',cancel,{once:true});timer=setTimeout(()=>clean(new Error('Local recognition timed out.')),duration*1000+12000);
      r.start(track); // Never fall back to microphone or online recognition.
    }catch(e){clean(e);}
  });
}
async function generateLocalCaptions(){
  const R=localCaptionRecognizer(),c=current(),p=project(),file=c&&sources.get(c.source.id)?.file,Audio=window.AudioContext||window.webkitAudioContext;
  if(!R||!Audio||!c||!file||busy()||loading)return;
  if(file.size>12*1024*1024||c.source.duration>60||c.end-c.start>20){status('For local recognition select up to 20 seconds of a source up to 60 seconds and 12 MiB.');return;}
  if(c.textCues?.some(q=>q.kind==='caption')&&!confirm('Replace captions on this clip? Titles are preserved.'))return;
  previewStop();const controller=new AbortController(),signal=controller.signal;let ctx;importAbort=captionRecognitionJob=controller;
  try{
    ctx=new Audio();const resumed=ctx.resume();$('cancelImport').disabled=false;$('importProgress').max=Math.ceil((c.end-c.start)/4);$('importProgress').value=0;sync();status('Checking installed local speech language…');
    await captionAwait(resumed,signal,5000);const lang=captionLanguage(),karaoke=$('captionKaraoke')?.checked===true;
    if(await captionAwait(R.available({langs:[lang],processLocally:true}),signal,8000)!=='available')throw new Error('Install the selected browser speech language pack first. No audio was sent.');
    status('Decoding local clip audio…');const buffer=await localAudioWork(async inner=>{const bytes=await file.arrayBuffer();signalCheck(inner);return ctx.decodeAudioData(bytes);},signal);
    if(buffer.duration<c.end||buffer.numberOfChannels>2)throw new Error('Clip audio could not be decoded for local recognition.');
    let activity=null;try{if(typeof editorCore.audioActivityProfile==='function')activity=profileFromBuffer(buffer,c);}catch{}
    let next=p;for(const q of c.textCues??[])if(q.kind==='caption')next=editorCore.removeTextCue(next,c.id,q.id);
    let count=0;for(let t=c.start;t<c.end-1e-6;t+=4){signalCheck(signal);const end=Math.min(c.end,t+4,buffer.duration);status('Recognizing speech locally…');const text=await recognizeCaptionWindow(R,ctx,buffer,t,end-t,lang,signal);if(text){const q={id:uuid(),kind:'caption',start:t,end,text,style:{...editorCore.TEXT_DEFAULT_STYLE,animation:karaoke?'karaoke':'none'},...(editorCore.canonicalCaptionLanguage60?{language:lang}:{})};q.words=(activity&&editorCore.activityAlignedWords(q,activity,lang))??editorCore.estimateCaptionWords(q,lang);next=editorCore.setTextCue(next,c.id,q);count++;}$('importProgress').value++;}
    if(signal.aborted||importAbort!==controller||project()!==p||document.hidden)return;
    importAbort=null;if(count){textSelection=null;commit(next);status('Generated '+count+' draft captions with '+(activity?'audio-energy-assisted':'evenly spaced')+' timing estimates. Review and edit each cue.');}else{sync();status('No speech recognized. Existing captions unchanged.');}
  }catch(e){if(importAbort===controller)status(signal.aborted?'Caption generation cancelled. Existing project unchanged.':errorText(e)+' Existing project unchanged.');}
  finally{if(captionRecognitionJob===controller)captionRecognitionJob=null;if(ctx)void ctx.close().catch(()=>{});if(importAbort===controller){importAbort=null;sync();}}
}
// W60 accessible project caption review; audit recalculates only on edits.
let captionReviewOwner60=null,captionRows60=[],captionSelected60=null;
function updateCaptionLive60(c,t){
  const live=$('captionLive60'),enabled=$('captionRead60')?.checked;
  if(!live)return;
  const active=enabled&&c?(c.textCues??[]).filter(q=>q.kind==='caption'&&q.start<=t&&q.end>t&&t>=c.start&&t<c.end):[];
  const text=active.map(q=>q.text).join('\n'),lang=active.length&&active.every(q=>q.language===active[0].language)?active[0].language??'':'';
  if(live.lang!==lang)live.lang=lang;if(live.textContent!==text)live.textContent=text;
}
function syncCaptionReview60(){
  const box=$('captionReview60');if(!box)return;
  box.hidden=typeof editorCore.captionAudit60!=='function';if(box.hidden)return;
  const p=project(),list=$('captionAuditList60'),blocked=busy()||loading||!previewReady||document.hidden;
  if(captionReviewOwner60!==p){
    captionReviewOwner60=p;captionRows60=editorCore.captionAudit60(p);captionSelected60=null;
    list.replaceChildren(...captionRows60.map((r,i)=>{const o=document.createElement('option');o.value=String(i);o.textContent=(r.visible?r.start.toFixed(2)+'–'+r.end.toFixed(2)+' s':'Outside trim')+' · '+r.text;return o;}));
    $('captionAuditSummary60').textContent=captionRows60.length+' captions · '+captionRows60.filter(r=>r.flags.length).length+' with review notes.';
  }
  const selected=selectedTextCue(),index=captionRows60.findIndex(r=>r.clipId===current()?.id&&r.cueId===selected?.id);
  if(selected!==captionSelected60){captionSelected60=selected;if(index>=0)list.value=String(index);}
  const r=list.value===''?null:captionRows60[Number(list.value)],valid=!!r;
  list.disabled=blocked||!captionRows60.length;$('captionAuditGo60').disabled=blocked||!r?.visible;
  $('captionAuditPrev60').disabled=blocked||Number(list.value)<=0||!valid;
  $('captionAuditNext60').disabled=blocked||!valid||Number(list.value)>=captionRows60.length-1;
  $('captionAuditDetail60').textContent=r?(r.visible?r.duration.toFixed(2)+' s · '+r.cps.toFixed(1)+' graphemes/s · '+r.contrast.toFixed(1)+':1 nominal contrast':'Not visible on the timeline')+' · '+(r.flags.join('; ')||'No heuristic warnings'):'No captions to review.';
  const canShift=!blocked&&selected?.kind==='caption'&&selected.start>=current().start&&selected.end<=current().end;
  $('captionNudgeBack60').disabled=!canShift;$('captionNudgeForward60').disabled=!canShift;
  updateCaptionLive60(current(),player.currentTime);
}
function initCaptionReview60(){
  if(!$('captionReview60')||!editorCore.captionAudit60)return;
  const list=$('captionAuditList60'),show=()=>{const r=captionRows60[Number(list.value)];if(!r)return;$('captionAuditGo60').disabled=!r.visible;$('captionAuditPrev60').disabled=Number(list.value)<=0;$('captionAuditNext60').disabled=Number(list.value)>=captionRows60.length-1;$('captionAuditDetail60').textContent=(r.visible?r.duration.toFixed(2)+' s · '+r.cps.toFixed(1)+' graphemes/s · '+r.contrast.toFixed(1)+':1 nominal contrast':'Not visible on the timeline')+' · '+(r.flags.join('; ')||'No heuristic warnings');};
  list.onchange=show;
  for(const [id,delta] of [['captionAuditPrev60',-1],['captionAuditNext60',1]])$(id).onclick=()=>{list.value=String(Math.max(0,Math.min(captionRows60.length-1,Number(list.value)+delta)));show();};
  $('captionAuditGo60').onclick=async()=>{
    const r=captionRows60[Number(list.value)],p=project();if(!r?.visible||p!==captionReviewOwner60||busy()||loading)return;
    const c=p.clips.find(c=>c.id===r.clipId),q=c?.textCues?.find(q=>q.id===r.cueId);if(!c||!q)return;
    const ok=await choose(c.id,{time:Math.max(c.start,q.start)});if(ok&&project()===p&&current()===c){textSelection=q.id;wordSelection=0;syncTextUI(true);}
  };
  for(const [id,sign] of [['captionNudgeBack60',-1],['captionNudgeForward60',1]])$(id).onclick=()=>{
    const c=current(),q=selectedTextCue();if(!c||!q||!textCanEdit())return;
    try{const delta=Number($('captionNudgeStep60').value);if(!Number.isFinite(delta)||delta<.01||delta>5)throw new Error('Choose a nudge from 0.01 to 5 seconds.');
      const next=editorCore.shiftCaption60(project(),c.id,q.id,delta*sign);if(next!==project()){previewStop();commit(next);status('Caption shifted with word timing preserved.');}}
    catch(e){status(errorText(e));}
  };
  $('captionRead60').onchange=()=>{const live=$('captionLive60');live.setAttribute('aria-live',$('captionRead60').checked?'polite':'off');updateCaptionLive60(current(),player.currentTime);};
}
function initTextUI(){
  if(!$('textPanel')||typeof editorCore.setTextCue!=='function')return;
  if($('textCueMotion'))initGraphicFields('textCue');
  $('textCueList').onchange=()=>{textSelection=$('textCueList').value||null;wordSelection=0;syncTextUI(true);};
  $('textCueNew').onclick=()=>{textSelection=null;wordSelection=0;syncTextUI(true);$('textCueText').focus();};
  for(const key of ['Start','End'])$('textCueSet'+key).onclick=()=>{$('textCue'+key).value=String(player.currentTime);};
  $('textCueApply').onclick=()=>{if(busy()||!current())return;try{
    const get=k=>$('textCue'+k).value,num=k=>get(k)===''?NaN:Number(get(k)),q={id:textSelection??uuid(),kind:get('Kind'),text:get('Text').trim(),start:num('Start'),end:num('End'),style:{font:get('Font'),size:num('Size'),color:get('Color'),background:get('Background'),backgroundOpacity:num('BackgroundOpacity'),bold:$('textCueBold').checked,align:get('Align'),position:get('Position'),animation:get('Animation')}};
    const old=selectedTextCue(),lang=()=>captionLanguage();for(const k of STYLE_EXTRAS124)if(old&&Object.hasOwn(old.style,k))q.style[k]=old.style[k];
    if($('textCueLanguage60')&&editorCore.canonicalCaptionLanguage60){const value=$('textCueLanguage60').value.trim(),dir=$('textCueDirection60').value;if(value)q.language=editorCore.canonicalCaptionLanguage60(value);if(dir!=='auto')q.direction=dir;}else{if(old?.language)q.language=old.language;if(old?.direction)q.direction=old.direction;}
    const motion=$('textCueMotion')?graphicFieldValue('textCue',old?.motion):old?.motion;if(motion)q.motion=motion;
    if($('textCueFree')?.checked)q.placement={x:num('X')/100,y:num('Y')/100};
    if($('textCueHighlight')&&($('textCueHighlight').value!=='#ffe45c'||q.style.animation==='karaoke'||old?.highlight))q.highlight=get('Highlight');
    if(q.kind==='caption'&&(old?.words||q.style.animation==='karaoke'))q.words=old?.words&&old.text===q.text?editorCore.retimeTextCue(old,q.start,q.end).words:editorCore.estimateCaptionWords(q,lang());
    const next=editorCore.setTextCue(project(),current().id,q);previewStop();textSelection=q.id;commit(next);status('Text cue saved.');
  }catch(e){status(errorText(e));}};
  $('textCueRemove').onclick=()=>{if(!current()||busy()||!textSelection)return;const next=editorCore.removeTextCue(project(),current().id,textSelection);textSelection=null;previewStop();commit(next);};
  $('subtitleFile').onchange=async e=>{const file=e.target.files?.[0];e.target.value='';if(!file||busy()||!current())return;const p=project();try{
    if(file.size>editorCore.TEXT_LIMITS.bytes)throw new Error('Subtitle file exceeds 256 KiB.');
    const format=file.name.toLowerCase().endsWith('.srt')?'srt':file.name.toLowerCase().endsWith('.vtt')?'vtt':null;if(!format)throw new Error('Choose an SRT or WebVTT file.');
    const raw=editorCore.decodeSubtitleBytes60?editorCore.decodeSubtitleBytes60(await file.arrayBuffer()):await file.text();const cues=editorCore.parseSubtitles(raw,format);if(!cues.length)throw new Error('Subtitle file contains no cues.');if(p!==project()||busy()||document.hidden)return;
    if(p.clips.some(c=>c.textCues?.some(q=>q.kind==='caption'))&&!confirm('Replace all project captions? Titles are preserved.'))return;
    const result=editorCore.importProjectCaptions(p,cues,uuid);if(!result.added)throw new Error('No subtitles overlap this project.');previewStop();textSelection=null;commit(result.project);status('Imported '+result.added+' caption segments; '+result.skipped+' outside project; '+result.clipped+' split or trimmed.');
  }catch(e){status(errorText(e));}};
  for(const [id,format] of [['subtitleSrt','srt'],['subtitleVtt','vtt']])$(id).onclick=()=>{if(busy())return;try{const text=editorCore.serializeSubtitles(editorCore.projectCaptionCues(project()),format);releaseSubtitleDownload();subtitleDownloadOwner=project();subtitleDownloadUrl=URL.createObjectURL(new Blob([text],{type:format==='vtt'?'text/vtt;charset=utf-8':'text/plain;charset=utf-8'}));const a=$('subtitleDownload');a.href=subtitleDownloadUrl;a.download='sarah-captions.'+format;a.textContent='Save '+format.toUpperCase()+' captions';a.hidden=false;}catch(e){status(errorText(e));}};
  initTextW39();initTranscriptUI();initCaptionReview60();$('captionAuto').onclick=generateLocalCaptions;window.addEventListener('pagehide',releaseSubtitleDownload);
}

// W61 media review never opens a media decoder or reads file bytes for search.
let duplicateReview61=null,mediaBinField80=null;
function syncMedia61(){
  const panel=$('mediaPanel61');if(!panel||!editorCore.mediaInventory61||!editorCore.duplicateMediaCandidates61)return;
  panel.hidden=false;if(!panel.open){mediaBinField80=null;return;}
  const rows=editorCore.mediaInventory61(project(),sources),list=$('mediaList61'),bin=$('mediaBinFilter61'),previous=bin.value;
  const bins=[...new Set(rows.map(r=>r.bin).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
  const options=[['all','All bins'],['none','Unassigned'],...bins.map(v=>['bin:'+v,v])];
  if(JSON.stringify(options.map(o=>o[0]))!==JSON.stringify([...bin.options].map(o=>o.value))){
    bin.replaceChildren(...options.map(([value,label])=>{const o=document.createElement('option');o.value=value;o.textContent=label;return o;}));if(options.some(o=>o[0]===previous))bin.value=previous;
  }
  if(duplicateReview61&&duplicateReview61.owner!==project())duplicateReview61=null;
  const verified=duplicateReview61?.ids??new Set();
  const filtered=editorCore.filterMedia61(rows.map(r=>({...r,possibleDuplicate:r.possibleDuplicate||verified.has(r.source.id)})),{query:$('mediaSearch61').value,kind:$('mediaKind61').value,issues:$('mediaIssues61').value,bin:bin.value==='all'?null:bin.value==='none'?'':bin.value.slice(4)});
  const selectedId=list.value,blocked=busy()||loading;
  list.replaceChildren(...filtered.map(r=>{const o=document.createElement('option');o.value=r.source.id;o.textContent=r.source.name+' · '+r.kind+' · '+r.uses+' use(s)'+(r.bin?' · '+r.bin:'')+(r.missing?' · Missing':'')+(verified.has(r.source.id)?' · Matching fingerprint':r.possibleDuplicate?' · Possible duplicate':'');return o;}));
  if(filtered.some(r=>r.source.id===selectedId))list.value=selectedId;else if(filtered.length)list.selectedIndex=0;
  const row=filtered.find(r=>r.source.id===list.value);
  $('mediaSummary61').textContent=filtered.length+' of '+rows.length+' sources · '+rows.filter(r=>r.missing).length+' missing · '+rows.filter(r=>r.possibleDuplicate).length+' possible duplicates · '+verified.size+' fingerprint matches'+(rows.some(r=>r.missing)?' · Recover using a saved draft and original files.':'');
  $('mediaDetail61').textContent=row?row.source.size.toLocaleString()+' bytes · '+(row.kind==='image'?'Still image':row.source.duration.toFixed(2)+' s')+(row.source.width?' · '+row.source.width+' × '+row.source.height:'')+(row.bin?' · Bin: '+row.bin:''):'No matching media.';
  // Background thumbnail/recovery/status refreshes must not reset a
  // bin name that is being edited. Reset when the selected source or
  // its committed bin changes (including undo, restore and apply).
  const binField=$('mediaBinName61'),rowId=row?.source.id??null,committed=row?.bin??'';
  if(!mediaBinField80||mediaBinField80.id!==rowId||mediaBinField80.bin!==committed||mediaBinField80.src!==sources.get(rowId)){
    binField.value=committed;mediaBinField80={id:rowId,bin:committed,src:sources.get(rowId)};
  }
  for(const id of ['mediaBinName61','mediaBinApply61','mediaList61'])$(id).disabled=blocked||!row;
  $('mediaGo61').disabled=blocked||!row?.clipIds.length||row.missing;
  const candidates=editorCore.duplicateMediaCandidates61(rows);
  $('mediaHash61').disabled=blocked||!candidates.length||candidates.length>256||!draftUI()?.verified;
  $('mediaHashCancel61').hidden=draftJob?.mode!=='duplicates';
  $('mediaHashInfo61').textContent=draftJob?.mode==='duplicates'?'Reading full local files…':duplicateReview61?verified.size+' sources share matching full-content fingerprints. No media changed.':candidates.length+' same-size sources eligible for full-content duplicate review.';
  $('mediaReuse61').disabled=blocked||!row||row.kind!=='video'||row.missing||!sources.get(row.source.id)?.file||(!project().clips.some(c=>c.source.id===row.source.id));
}
async function reviewMediaDuplicates61(){
  if(busy()||loading)return;
  const rows=editorCore.mediaInventory61(project(),sources),ids=editorCore.duplicateMediaCandidates61(rows);
  if(!ids.length||ids.length>256||!draftUI()?.verified)return;
  const job=beginDraft('duplicates');if(!job)return;duplicateReview61=null;syncMedia61();
  try{
    job.hashModule=await loadDraftFingerprintModule(job.controller.signal);if(!activeDraft(job))return;
    const byHash=new Map();
    for(const [index,id] of ids.entries()){
      const item=sources.get(id),file=item?.file;
      if(!file||!activeDraft(job))throw aborted();
      const value=await hashDraftFile(job,file,index+1,ids.length);
      if(!activeDraft(job)||sources.get(id)!==item)throw aborted();
      if(!byHash.has(value))byHash.set(value,[]);byHash.get(value).push(id);
    }
    duplicateReview61={owner:job.captured,ids:new Set([...byHash.values()].filter(group=>group.length>1).flat())};
    finishDraft(job,'Duplicate media review complete. Original files unchanged.');
  }catch(e){if(activeDraft(job))finishDraft(job,errorText(e)+' Original files unchanged.');}
}
function initMedia61(){
  if(!$('mediaPanel61')||!editorCore.mediaInventory61)return;
  $('mediaPanel61').addEventListener('toggle',syncMedia61);
  $('mediaHash61').onclick=()=>void reviewMediaDuplicates61();$('mediaHashCancel61').onclick=()=>cancelDraft('Duplicate review cancelled. Original files unchanged.');
  for(const id of ['mediaSearch61','mediaKind61','mediaIssues61','mediaBinFilter61','mediaList61'])$(id).addEventListener(id==='mediaSearch61'?'input':'change',syncMedia61);
  $('mediaBinApply61').onclick=()=>{if(busy()||loading)return;try{const id=$('mediaList61').value;const next=editorCore.assignMediaBin61(project(),id,$('mediaBinName61').value);mediaBinField80=null;commit(next);syncMedia61();status('Media bin updated.');}catch(e){status(errorText(e));}};
  $('mediaGo61').onclick=()=>{if(busy()||loading)return;const row=editorCore.mediaInventory61(project(),sources).find(r=>r.source.id===$('mediaList61').value);if(row?.clipIds.length&&!row.missing)void choose(row.clipIds[0]);};
  $('mediaReuse61').onclick=()=>{if(busy()||loading)return;const source=project().clips.find(c=>c.source.id===$('mediaList61').value)?.source;if(!source||!sources.get(source.id)?.file)return;try{const id=uuid();previewStop();commit(editorCore.addClipFitted98(project(),source,id),id,true);status('Added another full-length clip using existing media.');}catch(e){status(errorText(e));}};
}

// W63 local journal is optional and lazy. Each page requires fresh consent;
// only a completed immutable project snapshot can be queued for autosave.
const recovery63={module:null,store:null,record:null,enabled:false,working:false,saving:false,pending:null,last:null,timer:null,closing:false,needsRefresh:false,invalid:false,message:'Check for saved versions or enable local recovery.'};
function recoveryUI63(){
  const ui={panel:$('recoveryPanel63'),refresh:$('recoveryRefresh63'),enable:$('recoveryEnable63'),pause:$('recoveryPause63'),save:$('recoverySave63'),list:$('recoveryList63'),restore:$('recoveryRestore63'),remove:$('recoveryClear63'),status:$('recoveryStatus63')};
  return Object.values(ui).every(Boolean)?ui:null;
}
let recoveryPainted63=null;
function syncRecovery63(){
  const ui=recoveryUI63();if(!ui)return;const r=recovery63,locked=r.working||r.saving||r.closing,blocked=busy()||loading;
  ui.panel.hidden=false;ui.refresh.disabled=locked||blocked;
  ui.enable.disabled=locked||blocked||r.enabled||!r.record;
  ui.pause.disabled=r.working||r.closing||!r.enabled;
  ui.save.disabled=locked||blocked||!r.enabled||!project().clips.length;
  ui.list.disabled=locked||blocked||!r.record?.versions.length;
  ui.restore.disabled=locked||blocked||!r.record?.versions.some(v=>String(v.id)===ui.list.value);
  ui.remove.disabled=locked||blocked||(!r.invalid&&!r.record?.versions.length);
  ui.remove.textContent=r.invalid?'Delete unreadable recovery history':'Delete local versions';
  ui.status.textContent=(r.enabled?'Autosave on. ':'Autosave off. ')+r.message;
  if(recoveryPainted63!==r.record){
    recoveryPainted63=r.record;const selection=ui.list.value,versions=[...(r.record?.versions??[])].reverse();
    ui.list.replaceChildren(...versions.map(v=>{const o=document.createElement('option');o.value=String(v.id);o.textContent='Version '+v.id+' · '+new Date(v.time).toLocaleString()+' · '+v.clips+' clips / '+v.sources+' sources';return o;}));
    if(versions.some(v=>String(v.id)===selection))ui.list.value=selection;else if(versions.length)ui.list.selectedIndex=0;
    ui.restore.disabled=locked||blocked||!versions.length;
  }
}
function pauseRecovery63(message){
  const r=recovery63;r.enabled=false;r.pending=null;clearTimeout(r.timer);r.timer=null;
  if(message)r.message=message;syncRecovery63();
}
function recoveryFailure63(error){
  const r=recovery63;
  // An uncertain write must never be retried with a stale lease, even if
  // it failed for quota, browser shutdown or a changed storage connection.
  r.record=null;r.store?.close();r.store=null;
  pauseRecovery63(error?.name==='RecoveryConflict63'?errorText(error):errorText(error)+' Check saved versions before retrying.');
}
async function refreshRecovery63(){
  const r=recovery63;if(r.working||r.saving||r.closing||busy()||loading)return;
  pauseRecovery63();r.needsRefresh=false;r.invalid=false;r.working=true;r.message='Reading local recovery history…';syncRecovery63();
  try{
    if(!r.module){
      const module=await import('./video-project-recovery.mjs');
      if(module.RECOVERY63_LIMITS?.versions!==6||!['openRecoveryStorage63','prepareRecovery63','verifyRecovery63'].every(k=>typeof module[k]==='function'))throw new Error('Recovery tools need a refresh.');
      r.module=module;
    }
    if(r.closing)return;
    if(!r.store)r.store=await r.module.openRecoveryStorage63();
    if(r.closing){r.store.close();r.store=null;return;}
    const record=await r.store.read();if(r.closing||r.needsRefresh){r.store.close();r.store=null;return;}
    r.record=record;r.last=null;
    r.message=r.record.versions.length?r.record.versions.length+' local versions found. Choose a version to recover, or explicitly enable autosave.':'No saved versions. Enable autosave to keep future edit metadata.';
  }catch(error){recoveryFailure63(error);if(error?.name==='RecoveryInvalid67'&&r.module?.purgeInvalidRecovery67){r.invalid=true;r.message='Recovery history is unreadable. You can explicitly delete it; existing project and downloaded drafts will remain unchanged.';}}
  finally{r.working=false;if(r.needsRefresh){r.record=null;r.store?.close();r.store=null;}syncRecovery63();}
}
function observeRecovery63(){
  const r=recovery63;if(!recoveryUI63())return;
  const p=project();
  if(r.enabled&&!r.closing){
    const base=r.inflight??r.last;
    if(!p.clips.length||p===base){r.pending=null;clearTimeout(r.timer);r.timer=null;}
    else if(p!==r.pending){
      r.pending=p;r.message='Edit metadata waiting to save…';clearTimeout(r.timer);r.timer=setTimeout(()=>void flushRecovery63(),650);
    }
  }
  syncRecovery63();
}
async function flushRecovery63(){
  const r=recovery63;clearTimeout(r.timer);r.timer=null;
  if(!r.enabled||r.saving||r.working||!r.pending||!r.store||!r.record)return;
  const snapshot=r.pending,expected=r.record.revision;r.pending=null;r.inflight=snapshot;r.saving=true;r.message='Saving local edit metadata…';syncRecovery63();
  try{
    const payload=await r.module.prepareRecovery63(snapshot);
    if(!r.enabled||r.needsRefresh)return;
    // Capture only the intended journal revision. The database transaction
    // will reject a newer revision instead of replacing another tab's work.
    r.record=await r.store.append(expected,payload);r.last=snapshot;
    if(r.enabled)r.message='Saved '+r.record.versions.length+' local version(s). Last completed: '+new Date(r.record.versions.at(-1).time).toLocaleTimeString()+'. Original media is not saved.';
    else if(!r.needsRefresh)r.message='Paused. The already-started write completed; previously saved metadata remains until deleted.';
  }catch(error){recoveryFailure63(error);}
  finally{
    r.saving=false;r.inflight=null;
    if(r.needsRefresh){r.record=null;r.store?.close();r.store=null;}
    if(r.enabled&&!r.closing)observeRecovery63();
    else syncRecovery63();
    if(r.enabled&&r.pending&&!r.timer)r.timer=setTimeout(()=>void flushRecovery63(),0);
  }
}
function suspendRecovery63(closing){
  const r=recovery63;
  if(closing){
    // Best effort only. The latest completed version is reliable; browsers
    // may terminate asynchronous writes immediately after pagehide.
    if(!r.closing){r.closing=true;void flushRecovery63();}
  }else pauseRecovery63('Project discarded from the editor. Saved recovery versions are retained; enable autosave again to save another project.');
}
async function recoverVersion63(){
  const r=recovery63,ui=recoveryUI63();
  if(!ui||r.working||r.saving||r.closing||busy()||loading||!r.record||!r.store)return;
  const version=r.record.versions.find(v=>String(v.id)===ui.list.value);if(!version)return;
  const owner=project(),token=generation,revision=r.record.revision;
  pauseRecovery63();r.working=true;r.message='Checking selected recovery version…';syncRecovery63();
  try{
    const latest=await r.store.read();
    if(latest.revision!==revision)throw new r.module.RecoveryConflict63();
    const saved=latest.versions.find(v=>v.id===version.id);if(!saved)throw new r.module.RecoveryConflict63();
    const text=await r.module.verifyRecovery63(saved);
    if(r.closing||r.needsRefresh||generation!==token||project()!==owner||busy()||loading||document.hidden){r.message='Recovery selection expired. Existing project unchanged.';return;}
    r.message='Version '+saved.id+' passed metadata integrity checks. Relink the original media and confirm in Project drafts.';
    // Reuse the same strict parser, source decoding and confirmation flow.
    // A local checksum is not proof of media content identity.
    await openDraftFile(new File([text],'sarah-recovery-'+saved.id+'.json',{type:'application/json'}));
  }catch(error){
    if(error?.name==='RecoveryConflict63')recoveryFailure63(error);
    else r.message=errorText(error)+' Existing project unchanged. Try an older version.';
  }finally{r.working=false;if(r.needsRefresh){r.record=null;r.store?.close();r.store=null;}syncRecovery63();}
}
async function clearRecovery63(){
  const r=recovery63,invalid=r.invalid;
  if(r.working||r.saving||r.closing||busy()||loading||(!invalid&&(!r.record?.versions.length||!r.store)))return;
  if(!confirm(invalid?'Permanently delete the unreadable local recovery history? All its versions will be lost. Your active project, downloaded drafts and original media will not be changed.':'Delete all local Video Studio recovery versions in this browser profile? Your active project, downloaded drafts and original media will not be changed.'))return;
  pauseRecovery63();r.working=true;r.message='Deleting local recovery metadata…';syncRecovery63();
  try{
    if(invalid){
      if(!r.store)r.store=await r.module.openRecoveryStorage63();
      if(r.closing||r.needsRefresh)return;
      if(typeof r.store.purgeInvalid!=='function')throw new Error('Recovery reset tools need a refresh.');
    }
    const record=invalid?await r.store.purgeInvalid():await r.store.clear(r.record.revision);
    if(!r.needsRefresh){r.invalid=false;r.record=record;r.last=null;r.message='Local recovery versions deleted. Autosave is off.';}
  }catch(error){r.invalid=false;recoveryFailure63(error);}
  finally{r.working=false;if(r.needsRefresh||r.closing){r.store?.close();r.store=null;}if(r.needsRefresh)r.record=null;syncRecovery63();}
}
function resumeRecovery63(){
  const r=recovery63;if(!r.closing)return;
  r.closing=false;r.needsRefresh=true;r.invalid=false;r.record=null;r.last=null;
  // A restored page can have a stale lease or an unfinished write.
  // Require a fresh read rather than offering autosave on stale metadata.
  if(!r.saving&&!r.working){r.store?.close();r.store=null;}
  pauseRecovery63('Editor resumed. Check saved versions; autosave remains off.');
}
function initRecovery63(){
  const ui=recoveryUI63();if(!ui||!draftUI())return;
  ui.refresh.addEventListener('click',()=>void refreshRecovery63());
  ui.enable.addEventListener('click',()=>{
    const r=recovery63;if(r.enabled||r.working||r.saving||r.closing||!r.record||!r.store||busy()||loading)return;
    r.enabled=true;r.last=null;r.message='Consent recorded for this page session. Changes will save locally.';observeRecovery63();
  });
  ui.pause.addEventListener('click',()=>pauseRecovery63('Paused. Previously saved metadata remains until deleted.'));
  ui.save.addEventListener('click',()=>{const r=recovery63;if(!r.enabled||r.saving||r.working||busy()||loading||!project().clips.length)return;r.pending=project();void flushRecovery63();});
  ui.list.addEventListener('change',syncRecovery63);
  ui.restore.addEventListener('click',()=>void recoverVersion63());ui.remove.addEventListener('click',()=>void clearRecovery63());
  window.addEventListener('pageshow',event=>{if(event.persisted)resumeRecovery63();});
  syncRecovery63();
}

// W69: local static-file readiness is separate from media/draft storage.
// Never ask an active service worker to force an update or reload a project.
function offlineOperation69(promise,timeout=12000){
  // Native registration/update may finish later; a timeout releases the
  // controls and lets the user check again without reloading media.
  let timer;
  return Promise.race([Promise.resolve(promise),new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('Offline service did not respond in time.')),timeout);})]).finally(()=>clearTimeout(timer));
}
function offlineWorkerStatus69(worker,timeout=3500,prepare=false){
  if(!worker||typeof MessageChannel!=='function')return Promise.resolve(null);
  return new Promise(resolve=>{
    const channel=new MessageChannel();let done=false,timer;
    const finish=value=>{if(done)return;done=true;clearTimeout(timer);channel.port1.close();try{channel.port2.close();}catch{}resolve(value);};
    channel.port1.onmessage=e=>{
      const data=e.data;
      finish(data?.kind==='VIDEO_OFFLINE_STATUS_69'&&typeof data.ready==='boolean'&&typeof data.version==='string'&&/^sara-web-v[0-9]+-[a-f0-9]{20}$/.test(data.version)?{ready:data.ready,version:data.version}:null);
    };
    timer=setTimeout(()=>finish(null),timeout);
    try{worker.postMessage({kind:prepare?'VIDEO_OFFLINE_PREPARE_69':'VIDEO_OFFLINE_STATUS_69'},[channel.port2]);}catch{finish(null);}
  });
}
function offlineStatusText69({controlled=false,report=null,waiting=false,installing=false,registered=false,online=true}={}){
  let text;
  if(installing&&!report)text='Preparing static application files. Check again when installation finishes.';
  else if(!registered)text='Offline files are not prepared. Connect and choose Prepare or check for updates.';
  else if(!report)text='The installed worker could not confirm offline readiness. Reconnect and check for updates.';
  else if(!report.ready)text='Some editor files are missing from the local cache. Reconnect and reopen the editor to repair or update them.';
  else if(!controlled)text='Static editor files are prepared. Save your work and close and reopen this page before going offline.';
  else text='Static editor files are prepared for offline use. Original media must still be selected or relinked.';
  if(waiting)text+=' An update is waiting. Save drafts and exports, close all SARAH tabs, then reopen. No automatic reload.';
  if(!online)text+=' Browser reports no network connection.';
  return text;
}
function initOffline69(){
  const panel=$('offlinePanel69'),check=$('offlineCheck69'),prepare=$('offlinePrepare69'),info=$('offlineStatus69');
  if(!panel||!check||!prepare||!info)return;
  let sw;try{sw=navigator.serviceWorker;}catch{}
  if(!window.isSecureContext||!sw||typeof sw.getRegistration!=='function'){check.disabled=prepare.disabled=true;info.textContent='Offline access requires a secure HTTPS context and browser service-worker support.';return;}
  let revision=0,registration=null,watched=new WeakSet(),preparing=false,queued=false;
  const refresh=async(install=false)=>{
    if(preparing){queued=true;return;}
    const token=++revision;preparing=install;
    check.disabled=prepare.disabled=install;
    info.textContent=install?'Preparing static application files or checking for an update…':'Checking local editor files…';
    try{
      let reg=await offlineOperation69(sw.getRegistration()),updateFailed=false;
      const expectedScope=new URL('./',location.href).href;
      if(reg&&reg.scope!==expectedScope){if(token===revision)info.textContent='A different application scope controls this page. Open Video Studio from SARAH AI to prepare offline access.';return;}
      if(install){
        if(!reg)reg=await offlineOperation69(sw.register(new URL('./sw.js',location.href),{scope:'./',updateViaCache:'none'}));
        else if(navigator.onLine!==false&&!reg.installing&&!reg.waiting)try{await offlineOperation69(reg.update());}catch{updateFailed=true;}
      }
      if(token!==revision)return;
      registration=reg;
      if(reg&&!watched.has(reg)){
        watched.add(reg);reg.addEventListener('updatefound',()=>{if(panel.open)void refresh();});
      }
      const pending=registration?.installing;
      if(pending&&!watched.has(pending)){
        watched.add(pending);pending.addEventListener('statechange',()=>{if(panel.open)void refresh();});
      }
      const repair=install&&navigator.onLine!==false,controller=sw.controller,report=await offlineWorkerStatus69(controller??reg?.active,repair?12000:3500,repair);
      if(token===revision)info.textContent=offlineStatusText69({controlled:!!controller,report,waiting:!!registration?.waiting,installing:!!registration?.installing,registered:!!registration,online:navigator.onLine!==false})+(updateFailed?' Could not check for a newer release. Try again when connected.':'');
    }catch(error){if(token===revision)info.textContent='Offline access could not be checked or prepared. Reconnect and retry. '+errorText(error);}
    finally{if(token===revision){preparing=false;check.disabled=prepare.disabled=false;if(queued){queued=false;if(panel.open)void refresh();}}}
  };
  check.onclick=()=>void refresh();prepare.onclick=()=>void refresh(true);
  panel.addEventListener('toggle',()=>{if(panel.open)void refresh();});
  sw.addEventListener('controllerchange',()=>{if(panel.open)void refresh();});
  for(const event of ['online','offline'])window.addEventListener(event,()=>{if(panel.open)void refresh();});
}

// The editor installs on its own, next to SARAH AI, and starts right here. Some browsers let the page ask.
function initInstall98(){
  const box=$('install98'),go=$('installStudio98'),note=$('installNote98');if(!box||!go||!note)return;
  if(window.matchMedia?.('(display-mode: standalone)').matches||navigator.standalone===true){box.hidden=true;return;}
  let ask=null;
  window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();ask=e;go.hidden=false;});
  window.addEventListener('appinstalled',()=>{ask=null;go.hidden=true;note.textContent='Installed. Open Video Studio from your home screen or app list.';});
  go.onclick=async()=>{const now=ask;ask=null;go.hidden=true;try{await now?.prompt();}catch{note.textContent='The browser did not open its question. Use its menu: Install app or Add to Home screen.';}};
}

initInspector();
initOffline69();
// W144: a new release reaches an open page. An empty editor loads it by itself, once; with
// work on the page a bar offers it, and the edit is saved first. Nothing is replaced unasked.
async function initUpdate144(){
  const sw=navigator.serviceWorker;if(!window.isSecureContext||!sw||typeof sw.getRegistration!=='function')return;
  const reg=await sw.getRegistration().catch(()=>null);if(!reg||reg.scope!==new URL('./',location.href).href)return;
  const bar=document.createElement('div'),text=document.createElement('span'),now=document.createElement('button'),later=document.createElement('button');
  bar.id='update144';bar.className='update144';bar.setAttribute('role','status');bar.hidden=true;text.textContent='A new version of Video Studio is ready.';now.type=later.type='button';now.className='primary';now.textContent='Update';later.textContent='Later';bar.append(text,now,later);document.body.append(bar);
  const empty=()=>!project().clips.length&&!busy()&&!loading&&!$('files').files?.length;let asked=0,mine=false;
  const take=async()=>{
    const waiting=reg.waiting;if(!waiting)return false;
    const channel=new MessageChannel(),answer=new Promise(done=>{const timer=setTimeout(()=>done(false),4000);channel.port1.onmessage=e=>{clearTimeout(timer);done(e.data?.ok===true);};});
    mine=true;waiting.postMessage({kind:'VIDEO_UPDATE_144'},[channel.port2]);const ok=await answer;channel.port1.close();if(!ok)mine=false;return ok;
  };
  const offer=async()=>{
    if(!reg.waiting||!sw.controller)return;
    let tried=true;try{tried=history.state?.update144===true;if(!tried)history.replaceState({...history.state,update144:true},'');}catch{}
    if(empty()&&!tried&&await take())return;
    bar.hidden=false;
  };
  sw.addEventListener('controllerchange',()=>{if(mine){mine=false;location.reload();}});
  now.onclick=async()=>{
    if(busy()||loading){status('Update when the current task has ended.');return;}
    now.disabled=true;try{await flushAutosave90();if(!await take())status('Close the other Video Studio pages first, then update.');}finally{now.disabled=false;}
  };
  later.onclick=()=>{bar.hidden=true;};
  const watch=()=>{const w=reg.installing;w?.addEventListener('statechange',()=>{if(w.state==='installed')void offer();});};
  reg.addEventListener('updatefound',watch);watch();
  const ask=()=>{if(navigator.onLine===false||Date.now()-asked<600000)return;asked=Date.now();reg.update().catch(()=>{});};
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)ask();});ask();await offer();
}
void initUpdate144().catch(()=>{});
// W144: one button takes back everything a tool did to this clip. Undo brings it back.
const RESET144={
  adjust:['Light and colour',p=>resetColour144(p)],effects:['Filter',p=>resetColour144(p)],
  clipfx:['Effect',p=>({...p,clips:p.clips.map(c=>{if(c.id!==selected||!c.effect123)return c;const {effect123,...rest}=c;return rest;})})]
};
function resetColour144(p){
  const c=p.clips.find(x=>x.id===selected);if(!c)return p;
  let next=editorCore.editClip(p,c.id,{grade:Object.fromEntries([...BASIC_KEYS,...TONE_KEYS].map(k=>[k,0])),...(c.advancedGrade?{advancedGrade:Object.fromEntries(editorCore.ADVANCED_GRADE_KEYS.map(k=>[k,0]))}:{})});
  const own=['color47','color48','color49','color50'].filter(k=>c.effects42?.[k]);if(own.length)next=editorCore.setClipTools(next,c.id,Object.fromEntries(own.map(k=>[k,null])));return next;
}
function canReset144(tool){
  const c=current();if(!RESET144[tool]||!c||busy()||loading)return false;
  return tool==='clipfx'?!!c.effect123:[...BASIC_KEYS,...TONE_KEYS].some(k=>c.grade[k])||!!c.advancedGrade||['color47','color48','color49','color50'].some(k=>c.effects42?.[k]);
}
function reset144(tool){
  if(!canReset144(tool))return;previewStop();
  try{if(commit(RESET144[tool][1](project()))!==false)status(RESET144[tool][0]+' reset on this clip. Undo brings it back.');}catch(e){status(errorText(e));sync();}
}
initInstall98();
initPreviewQuality66();
initCompare93();
initAdvancedUI();
initCorrection109();
initAutoEdit();
initSmartUI();
initEffectsUI();
initDraft();
// Automatic saving: the edit and its media stay in this browser. The offer to
// continue reuses the draft reader, so every file is decoded and checked again.
const autosave90={module:null,store:null,opening:null,on:false,id:null,revision:0,last:null,failed:null,tries:0,retry:null,pending:null,saving:null,timer:null,offer:null,epoch:0,persisted:false};
const autosaveUI90=()=>$('continue90')&&$('autosave90')?{offer:$('continue90'),info:$('continueInfo90'),open:$('continueOpen90'),remove:$('continueDelete90'),later:$('continueLater90'),on:$('autosaveOn90'),state:$('autosaveState90'),why:$('autosaveWhy90'),clear:$('autosaveClear90')}:null;
// The status stays on one line, so saving never moves the page under a finger.
// The reason, when there is one, is shown inside the panel.
function autosaveState90(text,why=''){
  const ui=autosaveUI90();if(!ui)return;
  // What to say again when a change that could not be stored is undone.
  if(text!=='saving…'&&text!=='not saved')autosave90.held=[text,why];
  if(why)text+=' · details';if(ui.state.textContent!==text)ui.state.textContent=text;
  if(text==='saving…')return;ui.why.textContent=why;ui.why.hidden=!why;
}
const savedAt90=time=>'saved '+new Date(time).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'});
async function autosaveStore90(){
  const a=autosave90;if(a.store)return a.store;
  a.opening??=(async()=>{a.module??=await import('./video-autosave.mjs');a.store=await a.module.openAutosave90();return a.store;})().finally(()=>{a.opening=null;});
  return a.opening;
}
// a.last is only ever what the device really holds. An edit it refused waits in
// a.failed, so nothing takes it for saved.
function forgetFailed90(){const a=autosave90;clearTimeout(a.retry);a.retry=a.failed=null;}
function retryAutosave90(){const a=autosave90;if(!a.failed||a.saving)return;if(busy()){a.retry=setTimeout(retryAutosave90,3000);return;}forgetFailed90();observeAutosave90();}
function observeAutosave90(){
  const a=autosave90,p=project();
  if(!a.on||!autosaveUI90()||busy()||!p.clips.length||p===a.pending)return;
  if(p===a.inFlight||p===a.deleted){
    // Undo can return to an in-flight or deliberately unsaved snapshot.
    // Do not leave a superseded pending edit queued for storage.
    clearTimeout(a.timer);a.timer=null;a.pending=null;return;
  }
  if(p===a.last&&!a.saving){
    // Undone before it was stored: what is on the device is right again.
    if((a.pending||a.failed)&&!a.saving){forgetFailed90();clearTimeout(a.timer);a.timer=null;a.pending=null;autosaveState90(...(a.held??['on']));}
    return;
  }
  // This one could not be stored; it is tried again a little later, not at once.
  if(p===a.failed){clearTimeout(a.timer);a.timer=null;a.pending=null;return;}
  // Never show "saved" while the newest change is not.
  autosaveState90('saving…');
  // Capture the durable deletion stamp when this edit is observed, not when
  // a debounce/retry finally reaches storage. A retry keeps its original stamp.
  if(p!==a.fenceProject){
    a.fenceProject=p;
    if(a.store)a.fence=a.store.generation(a.id).then(value=>({value}),error=>({error}));
    else if(a.id===null){
      // Added while storage is still opening. Nothing of this edit was ever
      // stored, so no deletion can have meant it: it is stamped as soon as
      // storage is there. If that fails, a later try asks again.
      a.fence=autosaveStore90().then(s=>s.generation(null)).then(value=>({value}),error=>{if(a.fenceProject===p)a.fenceProject=null;return {error};});
    }else{
      a.fence=Promise.resolve({error:new Error('Storage was unavailable when this edit was observed.')});
      void autosaveStore90().catch(()=>{});
    }
  }
  a.pending=p;clearTimeout(a.timer);a.timer=setTimeout(()=>void flushAutosave90(),650);
}
function flushAutosave90(){
  const a=autosave90;clearTimeout(a.timer);a.timer=null;
  if(a.saving||!a.on||!a.pending)return a.saving??Promise.resolve();
  const snapshot=a.pending,epoch=a.epoch,fence=a.fence,files=new Map([...sources].map(([id,s])=>[id,s.file]));a.pending=null;a.inFlight=snapshot;
  a.saving=(async()=>{
    autosaveState90('saving…');
    try{
      const store=await autosaveStore90(),stamp=await fence,prepared=await a.module.prepareAutosave90(snapshot);
      if(!Number.isSafeInteger(stamp?.value?.clear)||!Number.isSafeInteger(stamp?.value?.project)){
        // Without an original stamp a retry cannot prove that no deletion
        // intervened. Keep the edit open and wait for a distinct new edit.
        throw Object.assign(new Error('Saving could not establish the deletion stamp.'),{name:'AutosaveUnfenced90'});
      }
      if(epoch!==a.epoch)return;
      a.id??=uuid();let result;
      try{result=await store.save(a.id,a.revision,prepared,files,{epoch:stamp.value,active:()=>epoch===a.epoch,cover:cover93(snapshot)});}
      catch(e){
        // Another tab holds this edit: keep this one as its own copy.
        if(e?.name!=='AutosaveConflict90'||epoch!==a.epoch)throw e;
        a.id=uuid();a.revision=0;result=await store.save(a.id,0,prepared,files,{epoch:stamp.value,active:()=>epoch===a.epoch,cover:cover93(snapshot)});
      }
      const {row,refused}=result;if(epoch!==a.epoch){await store.remove(row.id);return;}
      a.revision=row.revision;a.last=snapshot;a.deleted=null;forgetFailed90();a.tries=0;
      const names=row.missing.map(id=>prepared.sources.find(s=>s.id===id)?.name);
      const several=names.length>1;
      if(names.length)autosaveState90('edit saved, '+names.length+(several?' files':' file')+' not kept',(refused?'This browser would not keep ':'There is not enough space for ')+names[0]+(several?' and '+(names.length-1)+' more':'')+(refused?' (normal in Private Browsing)':'')+'. You will need to choose '+(several?'them':'it')+' again after a reload.'+(refused?'':' Deleting an older project makes room.'));
      else autosaveState90(savedAt90(row.time));
      if(row.cover)void showGallery93();else setTimeout(()=>void lateCover93(row.id),1800);
      // Ask the browser not to evict saved edits. Firefox shows a prompt, so skip it there.
      if(!a.persisted&&!/Firefox/.test(navigator.userAgent)){a.persisted=true;void navigator.storage?.persist?.().catch?.(()=>{});}
    }catch(e){
      if(epoch===a.epoch){
        forgetFailed90();
        if(e?.name==='AutosaveDeleted90'||e?.name==='AutosaveUnfenced90'){
          // Never auto-copy or auto-retry an edit invalidated by deletion.
          // A later, distinct intentional edit may start a fresh project.
          a.id=null;a.revision=0;a.last=null;a.deleted=snapshot;a.tries=0;
          autosaveState90('not saved',(e.name==='AutosaveDeleted90'?'Saved edits changed by deletion in another tab. ':'Saving could not confirm that saved edits were not deleted. ')+'Your edit is still open here and will save again only after a new edit.');void showGallery93();
        }else{
          a.failed=snapshot;autosaveState90('not saved',errorText(e)+' Your edit is still open here. Saving is tried again by itself.');
          if(a.on)a.retry=setTimeout(retryAutosave90,Math.min(60000,3000*2**a.tries++));
        }
      }
    }
    finally{a.saving=null;a.inFlight=null;if(!a.on&&epoch===a.epoch){forgetFailed90();autosaveState90('off','Edits already saved stay until you delete them.');}if(a.pending)a.timer??=setTimeout(()=>void flushAutosave90(),0);else if(epoch===a.epoch&&a.id)observeAutosave90();}
  })();
  return a.saving;
}
// Leaving the page keeps the saved edit. Discarding the project deletes it.
function releaseAutosave90(leaving){
  const a=autosave90;let deletion;
  if(leaving){a.left=a.on?a.id:null;void flushAutosave90();a.offer=null;}
  else{const id=a.id,saving=a.saving,epoch=++a.epoch;clearTimeout(a.timer);a.timer=null;a.pending=null;
    if(id)deletion=Promise.resolve(saving).catch(()=>{}).then(()=>autosaveStore90()).then(s=>s.remove(id)).then(()=>showGallery93()).catch(()=>{
      // Clearing the live editor is not evidence that its stored files were
      // deleted. Keep this warning even if a new project is already open.
      const why='The discarded project may still be saved on this device. Delete it under Your projects or use Delete all saved edits.';
      const info=$('galleryInfo93');if(info)info.textContent=why;
      if(a.epoch===epoch&&!a.id){autosaveState90('not deleted',why);status('Project discarded, but saved files could not be confirmed deleted. '+why);}
    });autosaveState90(a.on?'on':'off');}
  forgetFailed90();a.tries=0;a.id=null;a.revision=0;a.last=null;a.deleted=null;a.fenceProject=null;a.fence=null;
  return deletion;
}
async function offerAutosave90(back=null){
  const a=autosave90,ui=autosaveUI90();if(!ui)return;
  try{
    // The saved on/off choice is read before anything can be stored.
    a.module??=await import('./video-autosave.mjs');
    if(a.choice===undefined){a.choice=a.on=a.module.autosaveChoice90();ui.on.checked=a.on;ui.on.disabled=false;autosaveState90(a.on?'on':'off');}
    const store=await autosaveStore90();if(a.on)observeAutosave90();void store.sweep().catch(()=>{});
    const rows=await store.list();void showGallery93();
    if(project().clips.length||draftJob){return;}
    const reopen=a.module.reopenNow93?.()??back;
    if(reopen==='new'){a.offer=null;ui.offer.hidden=true;return;}
    a.offer=(reopen&&rows.find(r=>r.id===reopen))||rows[0]||null;ui.offer.hidden=!a.offer;
    if(reopen&&a.offer?.id===reopen){ui.info.textContent='Opening your edit…';void continueAutosave90();return;}
    if(a.offer)ui.info.textContent=a.offer.clips+(a.offer.clips===1?' clip':' clips')+', saved '+new Date(a.offer.time).toLocaleString([],{day:'numeric',month:'short',hour:'numeric',minute:'2-digit'})+(a.offer.missing.length?'. '+a.offer.missing.length+' file(s) could not be kept and must be chosen again.':'.');
  }catch(e){autosaveState90('not available',errorText(e));}
}
async function continueAutosave90(){
  const a=autosave90,ui=autosaveUI90(),row=a.offer;if(!ui||!row||a.continuing||busy()||loading)return;
  a.continuing=true;
  const buttons=[ui.open,ui.remove,ui.later];buttons.forEach(b=>b.disabled=true);ui.info.textContent='Opening your edit…';
  const owner=project(),empty=!owner.clips.length,token=generation;
  let job=null;
  const selected=()=>token===generation&&project()===owner&&a.offer===row;
  // An asynchronous restore may only use the exact draft operation it created.
  // A cancellation, another draft or an edit during storage reads invalidates it.
  const check=()=>{if(!selected()||!job||!activeDraft(job))throw new Error('Opening was cancelled. Your saved edit is still here.');};
  try{
    const needed=await a.module.verifyAutosave90(row),files=await a.store.media(row.id,{revision:row.revision});
    if(!selected()||busy()||loading)throw new Error('The editor has changed or is busy. Try opening your saved edit again.');
    job=await openDraftFile(new File([row.text],'saved-edit.json',{type:'application/json'}));
    if(!job?.parsed)throw new Error($('draftStatus').textContent);
    check();
    let ready=0,problem='';
    for(const [i,s] of needed.entries()){
      check();ui.info.textContent='Checking file '+(i+1)+' of '+needed.length+'…';
      // A busy phone can fail to open a large video once; try it again.
      const open=async()=>{check();return files.has(s.id)&&await relinkDraftFile(files.get(s.id),s.id);};
      if(await open()||await open())ready++;
      else if(files.has(s.id)&&draftJob===job)problem=s.name+': '+$('draftStatus').textContent+' ';
    }
    check();
    if(ready<needed.length){
      ui.offer.hidden=true;$('draftStatus').textContent=problem+ready+' of '+needed.length+' files found. Choose the missing original file(s) below, then restore.';
      $('draftHeading')?.scrollIntoView({block:'start'});return;
    }
    // These are this browser's own copies of the originals, checked above.
    $('draftConfirm').checked=true;restoreDraft();
    if(draftJob)throw new Error($('draftStatus').textContent);
    a.offer=null;ui.offer.hidden=true;
    // Exactly what is stored: nothing waits to be saved.
    if(empty){a.id=row.id;a.revision=row.revision;a.last=project();if(!a.saving){clearTimeout(a.timer);a.timer=null;a.pending=null;}}
    autosaveState90(!empty?'on':row.missing.length?'edit saved, some files not kept':savedAt90(row.time));void showGallery93();
  }catch(e){if(job&&draftJob===job)cancelDraft();ui.info.textContent=errorText(e);}
  finally{a.continuing=false;buttons.forEach(b=>b.disabled=false);}
}
// Is the open edit, with all of its media, really saved?
async function keptOnDevice93(){
  const a=autosave90;let kept=!project().clips.length;
  if(!kept&&a.on){
    forgetFailed90();observeAutosave90();for(let i=0;i<3&&(a.pending||a.saving);i++)await flushAutosave90();
    try{const row=a.id&&(await a.store.list()).find(r=>r.id===a.id);kept=!!row&&row.revision===a.revision&&!row.missing.length&&a.last===project();}catch{}
  }
  return kept;
}
// The gallery: every project this browser keeps, with its first picture.
const cover93=p=>(typeof thumbCache!=='undefined'&&p.clips[0]&&thumbCache.get(p.clips[0].id)?.image)||null;
async function lateCover93(id){
  const a=autosave90,cover=a.id===id&&a.store&&cover93(project());
  try{if(cover)await a.store.describe(id,{cover});}catch{}
  void showGallery93();
}
// Another project opens on a fresh page, the way changing the look does, so
// nothing of the first one stays in memory.
async function switchProject93(id){
  if(busy()||loading){status('Wait until the current task is finished.');return;}
  if(!await keptOnDevice93()&&!confirm('The open project is not fully saved on this device. Leaving it now would lose it or ask for its videos again. Leave it anyway?'))return;
  if(!autosave90.module.reopenNext93(id)){status('This browser does not let the page remember which project to open. Nothing was changed.');return;}
  autosave90.left=true; // asked already
  location.reload();
}
// A copy to try something else on. The open project is stored first, so its
// copy has the newest change too.
async function copyProject93(id,button){
  const a=autosave90,info=$('galleryInfo93');if(busy()||loading){info.textContent='Wait until the current task is finished.';return;}
  button.disabled=true;info.textContent='Copying…';
  try{
    if(id===a.id&&!await keptOnDevice93())throw new Error('The open project is not fully saved yet, so it was not copied.');
    const row=await a.store.copy(id,uuid(),{open:a.id});info.textContent='“'+row.name+'” added.';
  }catch(e){info.textContent=e?.name==='QuotaExceededError'?'There is not enough space for a copy. Deleting an older project makes room.':errorText(e);}
  finally{button.disabled=false;}
  void showGallery93();
}
let galleryRun93=0;
async function showGallery93(){
  const box=$('gallery93'),list=$('galleryList93'),a=autosave90;if(!box||!list||!a.store)return;
  const run=++galleryRun93;let rows;try{rows=await a.store.list();}catch{return;}
  if(run!==galleryRun93||list.contains(document.activeElement)&&document.activeElement.matches('input'))return;
  // Always in its place: a line that appears by itself moves the buttons below it
  // away from the finger, and Safari does not correct the scroll position.
  if($('galleryEmpty93'))$('galleryEmpty93').hidden=!!rows.length;const size=n=>n>=1e9?(n/1e9).toFixed(1)+' GB':Math.max(1,Math.round(n/1e6))+' MB';
  list.replaceChildren(...rows.map(row=>{
    const item=document.createElement('li'),cover=document.createElement('div'),name=document.createElement('input'),facts=document.createElement('p'),buttons=document.createElement('div'),now=row.id===a.id;
    const when=new Date(row.time).toLocaleString([],{day:'numeric',month:'short',hour:'numeric',minute:'2-digit'}),called=row.name??'Project of '+when,picture=a.module.projectCover93(row.cover);
    item.dataset.open=String(now);cover.className='cover93';if(picture)cover.style.backgroundImage='url("'+picture+'")';
    name.type='text';name.maxLength=60;name.value=row.name??'';name.placeholder=called;name.setAttribute('aria-label','Name of '+called);
    name.addEventListener('change',async()=>{const ok=await a.store.describe(row.id,{name:name.value}).catch(()=>false);$('galleryInfo93').textContent=ok?'Name saved.':'The name could not be saved.';name.blur();void showGallery93();});
    const length=Number.isFinite(row.seconds)?' · '+Math.floor(row.seconds/60)+':'+String(Math.floor(row.seconds%60)).padStart(2,'0'):'';
    facts.textContent=(now?'Open now · ':'')+row.clips+(row.clips===1?' clip':' clips')+length+' · '+size(row.mediaBytes??0)+' · '+when+(row.missing.length?' · '+row.missing.length+' file(s) not kept':'');
    const copy=document.createElement('button');copy.type='button';copy.textContent='Copy';copy.setAttribute('aria-label','Copy '+called);copy.addEventListener('click',()=>void copyProject93(row.id,copy));
    buttons.className='tool-group';item.append(cover,name,facts,buttons);
    if(now)buttons.append(copy);
    else{
      const open=document.createElement('button'),remove=document.createElement('button');open.type=remove.type='button';open.textContent='Open';remove.textContent='Delete';remove.className='danger';
      open.setAttribute('aria-label','Open '+called);remove.setAttribute('aria-label','Delete '+called);
      open.addEventListener('click',()=>void switchProject93(row.id));
      remove.addEventListener('click',async()=>{
        if(!confirm('Delete “'+called+'” from this device? Original files are not touched.'))return;
        try{await a.store.remove(row.id);if(a.offer?.id===row.id){a.offer=null;autosaveUI90().offer.hidden=true;}$('galleryInfo93').textContent='Project deleted.';}catch(e){$('galleryInfo93').textContent=errorText(e);}
        void showGallery93();
      });
      buttons.append(open,copy,remove);
    }
    return item;
  }));
}
$('galleryNew93')?.addEventListener('click',()=>void switchProject93('new'));
async function deleteAutosave90(all){
  const a=autosave90,ui=autosaveUI90(),row=a.offer;if(!ui||(!all&&!row))return;
  if(!confirm(all?'Delete all saved edits from this device? The edit open now stays open but is no longer saved until you change it. Original files are not touched.':'Delete this saved edit from this device? Original files are not touched.'))return;
  try{
    const store=await autosaveStore90();
    if(all){a.epoch++;clearTimeout(a.timer);a.timer=null;a.pending=null;forgetFailed90();await a.saving;await store.clear();a.id=null;a.revision=0;a.last=project();a.deleted=null;a.fenceProject=null;a.fence=null;ui.offer.hidden=true;a.offer=null;autosaveState90('all saved edits deleted');}
    else{await store.remove(row.id);await offerAutosave90();}
    void showGallery93();
  }catch(e){ui.info.textContent=errorText(e);autosaveState90('not deleted',errorText(e));}
}
function initAutosave90(){
  const a=autosave90,ui=autosaveUI90();if(!ui)return;
  ui.on.addEventListener('change',()=>{
    a.on=ui.on.checked;const kept=a.module.rememberAutosave90(a.on);
    clearTimeout(a.timer);a.timer=null;a.pending=null;forgetFailed90();a.tries=0;autosaveState90(a.on?'on':'off',a.on?'':'Edits already saved stay until you delete them.'+(kept?'':' This choice lasts for this visit only.'));if(a.on)observeAutosave90();
  });
  ui.open.addEventListener('click',()=>void continueAutosave90());
  ui.remove.addEventListener('click',()=>void deleteAutosave90(false));
  ui.later.addEventListener('click',()=>{ui.offer.hidden=true;});
  ui.clear.addEventListener('click',()=>void deleteAutosave90(true));
  window.addEventListener('pageshow',e=>{
    if(!e.persisted)return;const left=a.left;a.left=null;
    // The project was closed to free memory, not thrown away: open it again.
    if(/^Project discarded/.test($('status').textContent))status(left?'Opening your edit again…':'The page was left, so the edit was closed. Original files are untouched.');
    void Promise.resolve(a.saving).catch(()=>{}).then(()=>offerAutosave90(left));
  });
  void offerAutosave90();
}
initRecovery63();
initAutosave90();
// A change is stored a moment after it is made. Leaving before that asks first.
window.addEventListener('beforeunload',event=>{
  const a=autosave90;if(a.left||!a.on||!a.pending&&!a.saving&&!(a.failed&&a.failed===project()))return;
  void flushAutosave90();event.preventDefault();event.returnValue='';
});
// Two open tabs share Safari's graphics process and can stop each other, so
// say it when there is a second one. Only "I am here" is sent, on this device.
{
  const box=$('twoTabs93'),me=uuid(),others=new Set();let channel=null,closed=false;
  try{channel=box&&typeof BroadcastChannel==='function'?new BroadcastChannel('sarah-video-tabs'):null;}catch{}
  if(channel){
    const show=()=>{if(!others.size)closed=false;box.hidden=closed||!others.size;},say=type=>{try{channel.postMessage({type,id:me});}catch{}};
    channel.onmessage=({data})=>{
      if(typeof data?.id!=='string'||data.id===me||!['hello','here','bye'].includes(data.type))return;
      if(data.type==='bye')others.delete(data.id);else others.add(data.id);
      if(data.type==='hello')say('here');show();
    };
    // A tab that crashed cannot say goodbye, so ask again on every return.
    const ask=()=>{others.clear();say('hello');setTimeout(show,800);};
    $('twoTabsClose93').onclick=()=>{closed=true;show();};
    window.addEventListener('pagehide',()=>say('bye'));window.addEventListener('pageshow',e=>{if(e.persisted)ask();});
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)ask();});ask();
  }
}
initMedia61();
initTimelineEdits();
initVisualTimeline();
initAudioUI();
initVisualLayers();
initMotionUI();
initTextUI();
sync();
// Two looks for the same editor and the same project. The new one opens by itself;
// who goes back keeps the look of before, and that choice stays on this device.
async function openNewLook93(){
  const module=await import('./video-workspace.mjs');
  await module.openWorkspace91({project,busy:()=>busy()||loading||!previewReady&&project().clips.length>0,status,errorText,commit:next=>{previewStop();return commit(next);},restore:next=>{previewStop();return commit(next,selected,true);},current:()=>current()?.id??null,draft:draftGrade112,layers:layers122,effect:draftEffect123,texts:texts124,back:()=>void leaveNewLook93(),home:()=>void goHome124(),picture126,captions:()=>!!localCaptionRecognizer(),canReset:canReset144,reset:reset144});
  if($('look93'))$('look93').hidden=true;
}
// W126: the finished picture at one moment, for a thumbnail. Drawn at up to Full HD on a canvas of its own.
const picture126={
  seconds:()=>project().clips.length?Number($('projectSeek').max)||0:0,time:()=>Number($('projectSeek').value)||0,shape:()=>{const p=project();if(!p.clips.length)return 16/9;const s=projectFrameSize(p,p.clips[0],1920);return s.width/s.height;},
  name:()=>document.querySelector('#galleryList93 [data-open=true] input')?.value??'',
  async go(time){
    if(busy())throw new Error('Wait until the current task is finished.');const seek=$('projectSeek');seek.value=String(time);for(const n of ['input','change'])seek.dispatchEvent(new Event(n,{bubbles:true}));
    // The picture counts once the player rests at the new moment, twice in a row.
    for(let i=0,calm=0;i<200&&calm<3;i++){await new Promise(r=>setTimeout(r,50));calm=!loading&&previewReady&&!player.seeking&&player.readyState>=2?calm+1:0;if(i===199)throw new Error('This moment could not be opened. Try another one.');}
  },
  draw(area){
    const c=current();if(!c||loading||!previewReady)throw new Error('The preview is not ready yet. Try again.');
    const size=projectFrameSize(project(),c,Math.min(1920,editorCore.exportFrameLimit51(project().clips)));area.width=size.width;area.height=size.height;forScreen93(()=>drawFrame(player,area,c));
  }
};
// W124: to the start pages. What is on the page is saved first; nothing is left behind unasked.
async function goHome124(){
  if(busy()||loading){status('Wait until the current task is finished.');return;}
  if(project().clips.length&&!await keptOnDevice93()&&!confirm('This edit is not fully saved on this device. Leaving now would lose it or ask for your videos again. Leave anyway?'))return;
  autosave90.left=true;location.assign('./video-home.html');
}
// Going back rebuilds the page, so the edit is saved first and opened again.
async function leaveNewLook93(){
  if(busy()||loading){status('Wait until the current task is finished.');return;}
  const a=autosave90,kept=await keptOnDevice93();
  if(!kept&&!confirm('This edit is not fully saved on this device. Going back now would lose it or ask for your videos again. Go back anyway?'))return;
  a.left=true; // asked already
  a.module??=await import('./video-autosave.mjs');
  if(kept&&project().clips.length)a.module.reopenNext93(a.id);
  a.module.rememberLook93('current');const url=new URL(location.href);url.searchParams.set('studio','current');location.replace(url.href);
}
{
  const asked=new URLSearchParams(globalThis.location?.search??'').get('studio');
  if($('tryLook93'))$('tryLook93').onclick=async()=>{const b=$('tryLook93');b.disabled=true;try{await openNewLook93();(await import('./video-autosave.mjs')).rememberLook93('new');const url=new URL(location.href);url.searchParams.delete('studio');window.history.replaceState(null,'',url.href);}catch{status('The new look could not be loaded. Check your connection and try again.');}finally{b.disabled=false;}};
  if($('tryLook93'))void (async()=>{if(asked==='new'||asked!=='current'&&(await import('./video-autosave.mjs')).savedLook93()==='new')await openNewLook93();})().catch(()=>{}).finally(()=>document.documentElement.setAttribute('data-look122',''));
}
