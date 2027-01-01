// Local, non-destructive Video Studio project model. No account or network access.
// Source files remain local File references: there is no application byte or
// ten-minute duration quota. Default recording is bounded in memory;
// W54 adds an optional disk-backed real-time path.
import {checkOrient93,isUpright93,orientedSize93,orient93} from './video-turn-reverse.mjs';
import {ADVANCED_GRADE_KEYS,ADVANCED_GRADE_NEUTRAL,applyAdvancedGrade,normalizeAdvancedGrade} from './video-grade-advanced.mjs';
export {ADVANCED_GRADE_KEYS,ADVANCED_GRADE_NEUTRAL,applyAdvancedGrade};
import {validateEffect123} from './video-effects.mjs';
import {PATH_LIMIT131,PLACE131,frameBox129,isHide135,placed131,plainFrame129,pointNear131,validateFrame129,validatePath131} from './video-overlay.mjs';
export {drawFrame129,drawHide135,HIDE135,FRAME129,PLACE131,placed131,pointNear131} from './video-overlay.mjs';
import {STYLE_EXTRAS124,validateStyle124} from './video-text-styles.mjs';
export {fontFamily124,drawLetters124,drawBox124,outlineShadow140} from './video-text-styles.mjs';
export const LIMITS = Object.freeze({historyStates:31, recordingBytes:100*1024*1024,
  exportSeconds:60, maxEdge:4096, minClip:0.1});
// W64: deterministic, weighted LRU for disposable derived media data.
export const DECODE_CACHE64_LIMITS=Object.freeze({
  matteBytes:2*1024*1024,matteEntries:64,cubeBytes:4*1024*1024,cubeEntries:8
});
export function createWeightedCache64(maxBytes,maxEntries){
  if(!Number.isSafeInteger(maxBytes)||maxBytes<1||!Number.isSafeInteger(maxEntries)||maxEntries<1)throw new Error('Invalid cache budget.');
  const entries=new Map();let bytes=0;
  const remove=key=>{const old=entries.get(key);if(!old)return false;entries.delete(key);bytes-=old.weight;return true;};
  return {
    get(key){const entry=entries.get(key);if(!entry)return undefined;entries.delete(key);entries.set(key,entry);return entry.value;},
    set(key,value,weight){
      if(!Number.isSafeInteger(weight)||weight<1)throw new Error('Invalid cache weight.');
      remove(key);if(weight>maxBytes)return false;
      while(entries.size>=maxEntries||bytes>maxBytes-weight)remove(entries.keys().next().value);
      entries.set(key,{value,weight});bytes+=weight;return true;
    },
    delete:remove,clear(){entries.clear();bytes=0;},
    get size(){return entries.size;},get bytes(){return bytes;}
  };
}
const EXTENSIONS = Object.freeze({'video/mp4':'mp4','video/quicktime':'mov','video/webm':'webm','video/x-m4v':'m4v','video/m4v':'m4v'});
const ALLOWED = new Set(Object.keys(EXTENSIONS));
// Some phones and file apps hand over a file without its kind. Then the name decides.
const named93=file=>!file.type||file.type==='application/octet-stream';
export function mediaFileType(file){
  if(!named93(file))return file.type;
  const ext=file.name.split('.').pop()?.toLowerCase();
  return ({mp4:'video/mp4',mov:'video/quicktime',m4v:'video/x-m4v',webm:'video/webm'})[ext]||'';
}
export const TONE_KEYS = Object.freeze(['exposure','highlights','shadows','whites','blacks','warmth','tint','vibrance']);
export const BASIC_KEYS = Object.freeze(['brightness','contrast','saturation']);
export const NEUTRAL = Object.freeze(Object.fromEntries([...BASIC_KEYS,...TONE_KEYS].map(key=>[key,0])));
function finite(v,min,max,label) {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) throw new Error('Invalid '+label+'.');
  return v;
}
function identifier(v) {
  if (typeof v !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(v)) throw new Error('Invalid project ID.');
  return v;
}
export function validateFileSize(size){
  if(!Number.isSafeInteger(size)||size<1)throw new Error('Invalid file size.');
  return size;
}
export function advanceRecordingBytes(current,chunk){
  if(!Number.isSafeInteger(current)||current<0||!Number.isSafeInteger(chunk)||chunk<0||
     current>LIMITS.recordingBytes||chunk>LIMITS.recordingBytes-current)
    throw new Error('Edited export exceeded the temporary recording buffer. No file was saved.');
  return current+chunk;
}
export function validateSource(s) {
  if (!s || !ALLOWED.has(s.type)) throw new Error('Choose a supported MP4, MOV or WebM video.');
  identifier(s.id); validateFileSize(s.size);
  finite(s.duration,LIMITS.minClip,Number.MAX_SAFE_INTEGER,'duration');
  for (const k of ['width','height']) {
    finite(s[k],2,LIMITS.maxEdge,k); if (!Number.isInteger(s[k])) throw new Error('Invalid dimensions.');
  }
  if (typeof s.name !== 'string') throw new Error('Invalid file name.');
  return {id:s.id,name:s.name.slice(0,200),type:s.type,size:s.size,duration:s.duration,width:s.width,height:s.height};
}
// W36: bounded still-image layers, anchored to the clip's source time.
export const VISUAL_LAYER_LIMITS=Object.freeze({perClip:4,sources:8,bytes:8*1024*1024,maxEdge:2048,pixels:2*1024*1024});
const IMAGE_TYPES=Object.freeze({'image/png':'png','image/jpeg':'jpg','image/webp':'webp'});
export function isOverlayImageType(type){return Object.hasOwn(IMAGE_TYPES,type);}
export function overlayImageType(file){
  if(!named93(file))return isOverlayImageType(file.type)?file.type:'';
  return ({png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp'})[file.name.split('.').pop()?.toLowerCase()]||'';
}
export function validateOverlaySource(s){
  if(!s||!isOverlayImageType(s.type)||s.duration!==0)throw new Error('Choose a PNG, JPEG or WebP still image.');
  identifier(s.id);validateFileSize(s.size);
  if(s.size>VISUAL_LAYER_LIMITS.bytes)throw new Error('Overlay images must be at most 8 MiB.');
  for(const k of ['width','height'])if(!Number.isInteger(s[k])||s[k]<1||s[k]>VISUAL_LAYER_LIMITS.maxEdge)throw new Error('Overlay image dimensions exceed 2048 px.');
  if(s.width*s.height>VISUAL_LAYER_LIMITS.pixels)throw new Error('Overlay images must be at most 2 megapixels.');
  if(typeof s.name!=='string')throw new Error('Invalid overlay name.');
  return {id:s.id,name:s.name.slice(0,200),type:s.type,size:s.size,duration:0,width:s.width,height:s.height};
}
// A phone photo is far larger than a layer may be. It is made smaller on the
// device when it is added; only what no phone camera makes is refused.
export const PHOTO_LIMITS95=Object.freeze({bytes:48*1024*1024,maxEdge:12288,pixels:50*1000*1000});
export function photoType95(file){
  if(/^image\/hei[cf]$/.test(file?.type)||/\.hei[cf]$/i.test(typeof file?.name==='string'?file.name:''))return 'image/heic';
  return overlayImageType(file);
}
export function photoFit95(width,height){
  const L=VISUAL_LAYER_LIMITS,k=Math.min(1,L.maxEdge/Math.max(width,height),Math.sqrt(L.pixels/(width*height)));
  return {width:Math.max(1,Math.floor(width*k)),height:Math.max(1,Math.floor(height*k))};
}
export function photoHeader95(bytes,type){
  if(type!=='image/heic')return overlayImageHeader67(bytes,type,PHOTO_LIMITS95);
  // The largest declared picture: a phone stores the photo in tiles, and a small one beside it.
  let width=0,height=0;const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),is=(at,name)=>[...name].every((c,i)=>bytes[at+i]===c.charCodeAt(0));
  if(bytes.length<32||!is(4,'ftyp'))throw new Error('Invalid or mismatched overlay image header.');
  for(let i=8;i+16<=Math.min(bytes.length,1024*1024);i++)if(bytes[i]===0x69&&is(i,'ispe')){const w=v.getUint32(i+8),h=v.getUint32(i+12);if(w*h>width*height){width=w;height=h;}}
  if(!width)throw new Error('Invalid or mismatched overlay image header.');
  if(Math.max(width,height)>PHOTO_LIMITS95.maxEdge||width*height>PHOTO_LIMITS95.pixels)throw new Error('This photo is larger than 50 megapixels.');
  return {width,height};
}
// Validate declared image dimensions before invoking a native decoder.
// These checks are a resource guard, not a replacement for codec validation.
export function overlayImageHeader67(bytes,type,limits=VISUAL_LAYER_LIMITS){
  if(!(bytes instanceof Uint8Array)||bytes.byteLength<12||bytes.byteLength>limits.bytes||!isOverlayImageType(type))throw new Error('Invalid overlay image header.');
  const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),n=bytes.length;
  const tag=(at,name)=>at+name.length<=n&&[...name].every((ch,i)=>bytes[at+i]===ch.charCodeAt(0));
  const invalid=()=>new Error('Invalid or mismatched overlay image header.');
  let width,height;
  if(type==='image/png'){
    if(n<33||![137,80,78,71,13,10,26,10].every((x,i)=>bytes[i]===x)||v.getUint32(8)!==13||!tag(12,'IHDR'))throw invalid();
    width=v.getUint32(16);height=v.getUint32(20);
  }else if(type==='image/jpeg'){
    if(bytes[0]!==255||bytes[1]!==216)throw invalid();
    let at=2;
    while(at<n){
      if(bytes[at++]!==255)throw invalid();while(at<n&&bytes[at]===255)at++;
      if(at>=n)throw invalid();const marker=bytes[at++];
      if(marker===0xd9||marker===0xda||marker===0||at+2>n)throw invalid();
      if(marker===1||marker>=0xd0&&marker<=0xd7)continue;
      const length=v.getUint16(at);if(length<2||at+length>n)throw invalid();
      if(marker>=0xc0&&marker<=0xcf&&![0xc4,0xc8,0xcc].includes(marker)){
        if(length<8)throw invalid();height=v.getUint16(at+3);width=v.getUint16(at+5);break;
      }
      at+=length;
    }
  }else{
    if(n<20||!tag(0,'RIFF')||!tag(8,'WEBP')||v.getUint32(4,true)+8!==n)throw invalid();
    const length=v.getUint32(16,true);if(20+length+(length%2)>n)throw invalid();
    if(tag(12,'VP8X')&&length===10){
      width=1+bytes[24]+bytes[25]*256+bytes[26]*65536;height=1+bytes[27]+bytes[28]*256+bytes[29]*65536;
    }else if(tag(12,'VP8L')&&length>=5&&bytes[20]===0x2f){
      const packed=v.getUint32(21,true);width=1+(packed&0x3fff);height=1+((packed>>>14)&0x3fff);
    }else if(tag(12,'VP8 ')&&length>=10&&bytes[23]===0x9d&&bytes[24]===1&&bytes[25]===0x2a){
      width=v.getUint16(26,true)&0x3fff;height=v.getUint16(28,true)&0x3fff;
    }else throw invalid();
  }
  if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1)throw invalid();
  if(width>limits.maxEdge||height>limits.maxEdge||width*height>limits.pixels)throw new Error(limits===PHOTO_LIMITS95?'This photo is larger than 50 megapixels.':'Overlay image header exceeds the 2048 px / 2 megapixel limit.');
  return {width,height};
}
// Moving overlays use a small deterministic frame cache shared by preview
// and export. No live secondary audio or decoder is kept during playback.
export const MOVING_LAYER_LIMITS=Object.freeze({seconds:8,bytes:24*1024*1024,sourceCount:2,fps:12,maxEdge:320,pixels:57600});
export function isMovingVisualLayer(layer){return ALLOWED.has(layer?.source?.type);}
export function validateMovingLayerSource(s){
  const source=validateSource(s);
  if(source.duration>MOVING_LAYER_LIMITS.seconds||source.size>MOVING_LAYER_LIMITS.bytes)throw new Error('Moving overlays support videos up to 8 seconds and 24 MiB.');
  return source;
}
export function movingLayerFrameCount(source){return Math.max(1,Math.ceil(source.duration*MOVING_LAYER_LIMITS.fps));}
export function movingLayerFrameSize(source){
  const ratio=Math.min(1,MOVING_LAYER_LIMITS.maxEdge/Math.max(source.width,source.height),Math.sqrt(MOVING_LAYER_LIMITS.pixels/(source.width*source.height)));
  return {width:Math.max(1,Math.floor(source.width*ratio)),height:Math.max(1,Math.floor(source.height*ratio))};
}
export const MOVING_LAYER_KEYS=Object.freeze(['mediaStart','loop']);
export const VISUAL_LAYER_KEYS=Object.freeze(['id','source','start','end','x','y','scale','rotation','opacity','visible']);
// W57: deterministic, source-clock motion graphics shared by title and overlay
// rendering. Reusable presets are data, never user-supplied executable code.
export const GRAPHIC_MOTION_TEMPLATES=Object.freeze({
  dissolve:Object.freeze({preset:'dissolve',duration:.4}),
  rise:Object.freeze({preset:'rise',duration:.45}),
  slide:Object.freeze({preset:'slide',duration:.45}),
  pop:Object.freeze({preset:'pop',duration:.35}),
  drift:Object.freeze({preset:'drift',duration:1})
});
export function validateGraphicMotion(value){
  textRecord(value,['preset','duration']);
  if(typeof value.preset!=='string'||!Object.hasOwn(GRAPHIC_MOTION_TEMPLATES,value.preset))throw new Error('Choose a motion graphics preset.');
  return Object.freeze({preset:value.preset,duration:finite(value.duration,.05,5,'motion duration')});
}
export function hasGraphicMotion(c){return !!(c.visualLayers?.some(l=>Object.hasOwn(l,'motion'))||c.textCues?.some(q=>Object.hasOwn(q,'motion')));}
export function graphicMotionAt(item,time,speed=1){
  const motion=item.motion;
  if(!motion)return {alpha:1,x:0,y:0,scale:1};
  const span=(item.end-item.start)/speed,edge=Math.min(motion.duration,span/2);
  const clamp=x=>Math.max(0,Math.min(1,x)),smooth=x=>x*x*(3-2*x);
  const enter=smooth(clamp((time-item.start)/speed/edge)),exit=smooth(clamp((item.end-time)/speed/edge)),alpha=Math.min(enter,exit);
  const state={alpha,x:0,y:0,scale:1};
  if(motion.preset==='rise')state.y=.12*(1-enter)-.08*(1-exit);
  if(motion.preset==='slide')state.x=-.18*(1-enter)+.18*(1-exit);
  if(motion.preset==='pop')state.scale=.65+.35*alpha;
  if(motion.preset==='drift'){const progress=clamp((time-item.start)/(item.end-item.start));state.x=.08*(progress-.5);state.scale=1+.08*progress;}
  return state;
}
export function animatedVisualLayer(layer,time,speed=1){
  layer=placed131(layer,time);
  if(!layer.motion)return layer;
  const a=graphicMotionAt(layer,time,speed);return {...layer,x:layer.x+a.x,y:layer.y+a.y,scale:layer.scale*a.scale,opacity:layer.opacity*a.alpha};
}
export function validateVisualLayers(clip){
  if(!Object.hasOwn(clip,'visualLayers'))return [];
  const list=clip.visualLayers;
  if(!Array.isArray(list)||!list.length||list.length>VISUAL_LAYER_LIMITS.perClip||Reflect.ownKeys(list).length!==list.length+1)throw new Error('Invalid image layer list.');
  const ids=new Set();
  return Array.from({length:list.length},(_,i)=>{
    const d=Object.getOwnPropertyDescriptor(list,String(i)),raw=d?.value;
    if(!d?.enumerable||!raw||typeof raw!=='object')throw new Error('Invalid visual layer.');
    const sourceDescriptor=Object.getOwnPropertyDescriptor(raw,'source');if(!sourceDescriptor?.enumerable||!Object.hasOwn(sourceDescriptor,'value'))throw new Error('Invalid visual layer source.');
    const moving=isMovingVisualLayer(raw),keys=[...VISUAL_LAYER_KEYS,...(moving?MOVING_LAYER_KEYS:[]),...(Object.hasOwn(raw,'motion')?['motion']:[]),...(Object.hasOwn(raw,'frame129')?['frame129']:[]),...(Object.hasOwn(raw,'path131')?['path131']:[]),...(Object.hasOwn(raw,'hide135')?['hide135']:[])];
    if(Object.hasOwn(raw,'hide135')&&(moving||!isHide135(raw.hide135)))throw new Error('Invalid hidden area.');
    if(Reflect.ownKeys(raw).length!==keys.length||keys.some(k=>!Object.getOwnPropertyDescriptor(raw,k)?.enumerable||!Object.hasOwn(Object.getOwnPropertyDescriptor(raw,k),'value')))throw new Error('Invalid visual layer.');
    const id=identifier(raw.id);if(ids.has(id))throw new Error('Duplicate layer ID.');ids.add(id);
    const source=moving?validateMovingLayerSource(raw.source):validateOverlaySource(raw.source),start=finite(raw.start,0,clip.source.duration,'layer start'),end=finite(raw.end,start,clip.source.duration,'layer end');
    if(end-start<LIMITS.minClip-1e-9||typeof raw.visible!=='boolean')throw new Error('Invalid image layer range or visibility.');
    let movingState={};
    if(moving){
      const mediaStart=finite(raw.mediaStart,0,Math.max(0,source.duration-LIMITS.minClip),'overlay media start');
      if(typeof raw.loop!=='boolean'||(!raw.loop&&end-start>source.duration-mediaStart+1e-8))throw new Error('Shorten the layer range or enable looping.');
      movingState={mediaStart,loop:raw.loop};
    }
    return Object.freeze({id,source:Object.freeze(source),start,end,x:finite(raw.x,0,1,'layer X'),y:finite(raw.y,0,1,'layer Y'),
      scale:finite(raw.scale,.05,1,'layer scale'),rotation:finite(raw.rotation,-180,180,'layer rotation'),opacity:finite(raw.opacity,0,1,'layer opacity'),visible:raw.visible,...movingState,...(Object.hasOwn(raw,'motion')?{motion:validateGraphicMotion(raw.motion)}:{}),...(Object.hasOwn(raw,'frame129')?{frame129:validateFrame129(raw.frame129)}:{}),...(Object.hasOwn(raw,'path131')?{path131:validatePath131(raw.path131,clip.source.duration)}:{}),...(Object.hasOwn(raw,'hide135')?{hide135:raw.hide135}:{})});
  });
}
export function visualLayerSources(p){
  const metadata=new Map(),images=new Map();
  const add=s=>{const sig=JSON.stringify(s);if(metadata.has(s.id)&&metadata.get(s.id)!==sig)throw new Error('Conflicting layer source ID.');metadata.set(s.id,sig);};
  for(const c of p.clips){add(validateSource(c.source));for(const layer of validateVisualLayers(c)){add(layer.source);images.set(layer.source.id,layer.source);}}
  for(const t of p.audioTracks??[])add(t.kind==='audio'?validateAudioSource(t.source):validateSource(t.source));
  if(images.size>VISUAL_LAYER_LIMITS.sources)throw new Error('Up to eight visual layer sources per project.');
  if([...images.values()].filter(s=>ALLOWED.has(s.type)).length>MOVING_LAYER_LIMITS.sourceCount)throw new Error('Up to two moving overlay sources per project.');
  return [...images.values()];
}
function setLayers(p,clipId,layers){
  const i=locate(p,clipId),clip={...p.clips[i]};
  if(layers.length){clip.visualLayers=layers;clip.visualLayers=Object.freeze(validateVisualLayers(clip));}
  else delete clip.visualLayers;
  const next={...p,clips:p.clips.map((c,j)=>i===j?clip:c)};visualLayerSources(next);return next;
}
export function addVisualLayer(p,clipId,source,id){
  const c=p.clips[locate(p,clipId)],layers=validateVisualLayers(c);
  const moving=ALLOWED.has(source.type),end=moving?Math.min(c.end,c.start+source.duration):c.end;
  return setLayers(p,clipId,[...layers,{id,source,start:c.start,end,x:.75,y:.25,scale:.3,rotation:0,opacity:1,visible:true,...(moving?{mediaStart:0,loop:false}:{})}]);
}
export function editVisualLayer(p,clipId,id,patch){
  const c=p.clips[locate(p,clipId)],layers=validateVisualLayers(c),i=layers.findIndex(l=>l.id===id);
  if(i<0||!patch||Reflect.ownKeys(patch).some(k=>![...VISUAL_LAYER_KEYS.slice(2),'motion','frame129','hide135',...(isMovingVisualLayer(layers[i])?MOVING_LAYER_KEYS:[])].includes(k)))throw new Error('Invalid layer edit.');
  const next={...layers[i],...patch};if(next.motion===null)delete next.motion;
  if(next.hide135===null)delete next.hide135;
  if(next.frame129){const f=plainFrame129(next.frame129);if(f)next.frame129=f;else delete next.frame129;}else delete next.frame129;
  if(JSON.stringify(next)===JSON.stringify(layers[i]))return p;
  return setLayers(p,clipId,layers.map((l,j)=>i===j?next:l));
}
// W131: points in time. A change of place, size, turn or fade of an overlay that has
// points belongs to the moment on screen; everything else belongs to the overlay.
function changePath131(p,clipId,id,change){
  const c=p.clips[locate(p,clipId)],layers=validateVisualLayers(c),i=layers.findIndex(l=>l.id===id);if(i<0)throw new Error('Choose an overlay.');
  const next=change(layers[i],c);if(JSON.stringify(next)===JSON.stringify(layers[i]))return p;return setLayers(p,clipId,layers.map((l,j)=>j===i?next:l));
}
export function setLayerPoint131(p,clipId,id,time,patch={}){
  if(Reflect.ownKeys(patch).some(k=>!PLACE131.includes(k)))throw new Error('Invalid overlay point.');
  return changePath131(p,clipId,id,(l,c)=>{
    if(c.effects42?.track?.layerId===id)throw new Error('This overlay follows something in the picture. Remove the tracking first.');
    const near=pointNear131(l,time),at=near?.time??Math.round(finite(time,0,c.source.duration,'overlay point')*1000)/1000,now=placed131(l,near?.time??time),old=(l.path131??[]).filter(q=>q.time!==at);
    if(old.length>=PATH_LIMIT131)throw new Error('Up to '+PATH_LIMIT131+' points for each overlay.');
    return {...l,path131:[...old,{time:at,...Object.fromEntries(PLACE131.map(k=>[k,patch[k]??now[k]]))}].sort((a,b)=>a.time-b.time)};
  });
}
// Without a time all points go; the overlay then stays as it stands at 'now'.
export function removeLayerPoint131(p,clipId,id,time,now=time){
  return changePath131(p,clipId,id,l=>{
    if(!l.path131)return l;const near=time===null?null:pointNear131(l,time);if(time!==null&&!near)return l;
    const left=time===null?[]:l.path131.filter(q=>q!==near),{path131,...rest}=l;if(left.length)return {...rest,path131:left};
    const at=placed131(l,now);return {...rest,...Object.fromEntries(PLACE131.map(k=>[k,at[k]]))};
  });
}
export function placeVisualLayer131(p,clipId,id,time,patch){
  const l=p.clips[locate(p,clipId)].visualLayers?.find(x=>x.id===id);if(!l?.path131)return editVisualLayer(p,clipId,id,patch);
  const place={},rest={};for(const [k,v] of Object.entries(patch))(PLACE131.includes(k)?place:rest)[k]=v;
  const next=Object.keys(rest).length?editVisualLayer(p,clipId,id,rest):p;return Object.keys(place).length?setLayerPoint131(next,clipId,id,time,place):next;
}
export function removeVisualLayer(p,clipId,id){
  const layers=validateVisualLayers(p.clips[locate(p,clipId)]);if(!layers.some(l=>l.id===id))throw new Error('Choose an image layer.');
  let next=p;const e=p.clips[locate(p,clipId)].effects42;
  if(e?.background?.layerId===id)next=setClipTools(next,clipId,{background:null});
  if(e?.repair?.plateId===id)next=setClipTools(next,clipId,{repair:{strength:e.repair.strength}});
  if(e?.track?.layerId===id)next=setClipTools(next,clipId,{track:e.track.textId||e.track.mask?{...e.track,layerId:null}:null});
  return setLayers(next,clipId,layers.filter(l=>l.id!==id));
}
export function moveVisualLayer(p,clipId,id,delta){
  if(delta!==1&&delta!==-1)throw new Error('Invalid layer move.');
  const layers=validateVisualLayers(p.clips[locate(p,clipId)]),i=layers.findIndex(l=>l.id===id);
  if(i<0)throw new Error('Choose an image layer.');if(i+delta<0||i+delta>=layers.length)return p;
  [layers[i],layers[i+delta]]=[layers[i+delta],layers[i]];return setLayers(p,clipId,layers);
}
export function activeVisualLayers(clip,time){
  return (clip.visualLayers??[]).filter(l=>l.visible&&(l.path131||l.hide135||l.opacity>0)&&time>=l.start&&time<l.end);
}
// The moment of a moving layer's own video that is shown at a clip's source time, or null.
export function movingLayerTime95(layer,time){
  if(!isMovingVisualLayer(layer)||!Number.isFinite(time)||time<layer.start||time>=layer.end)return null;
  const length=layer.source.duration-layer.mediaStart,delta=time-layer.start;
  let elapsed=layer.loop?delta%length:delta;
  if(layer.loop&&length-elapsed<1e-8)elapsed=0;
  return elapsed>=length?null:layer.mediaStart+elapsed;
}
export function movingLayerFrameIndex(layer,time){
  const at=movingLayerTime95(layer,time);
  return at===null?-1:Math.min(movingLayerFrameCount(layer.source)-1,Math.floor(at*MOVING_LAYER_LIMITS.fps+1e-8));
}
export function visualLayerGeometry(layer,width,height){
  const fit=Math.min(width/layer.source.width,height/layer.source.height)*layer.scale;
  const g={x:layer.x*width,y:layer.y*height,width:layer.source.width*fit,height:layer.source.height*fit,radians:layer.rotation*Math.PI/180};
  if(!layer.frame129)return g;
  const b=frameBox129(layer.frame129,g.width,g.height);return {...g,width:b.width,height:b.height,crop:{x:b.x,y:b.y,w:b.w,h:b.h}};
}
// Map a pointer through the actual object-fit:contain content rectangle,
// then test the rotated layer in local coordinates.
export function visualCanvasPoint(rect,width,height,x,y){
  if(!rect||rect.width<=0||rect.height<=0||width<=0||height<=0)return null;
  const ratio=Math.min(rect.width/width,rect.height/height),w=width*ratio,h=height*ratio;
  return {x:(x-rect.left-(rect.width-w)/2)/w,y:(y-rect.top-(rect.height-h)/2)/h};
}
export function hitVisualLayer(clip,time,width,height,point){
  if(!point||point.x<0||point.x>1||point.y<0||point.y>1)return null;
  if(clip.effects42?.composite58?.overlayOpacity===0)return null;
  const shown=clip.effects42?trackedEffectsClip(clip,time,clip.source.width,clip.source.height,width,height):clip;
  for(const layer of activeVisualLayers(shown,time).reverse()){
    const animated=animatedVisualLayer(layer,time,clipSpeed(clip));if(animated.opacity<=0&&!layer.hide135)continue;
    const g=visualLayerGeometry(animated,width,height),dx=point.x*width-g.x,dy=point.y*height-g.y;
    const x=dx*Math.cos(g.radians)+dy*Math.sin(g.radians),y=-dx*Math.sin(g.radians)+dy*Math.cos(g.radians);
    if(Math.abs(x)<=g.width/2&&Math.abs(y)<=g.height/2)return clip.visualLayers.find(l=>l.id===layer.id);
  }
  return null;
}
// W37 visual timing: transform points stay anchored to the original
// source clock. Fades are playback seconds, independent of native rate.
export const MOTION_KEY_LIMIT=16;
export const VISUAL_EFFECT_KEYS=Object.freeze(['fadeIn','fadeOut','dissolve']);
// W119: how one clip gives way to the next. Without a style the pictures blend,
// as before; only the four others are written into the project.
export const JOIN_STYLES119=Object.freeze(['slide','rise','wipe','zoom']);
export const joinStyle119=c=>c?.visualEffects?.style??'blend';
export function clipVisualEffects(c){
  if(!Object.hasOwn(c,'visualEffects'))return {fadeIn:0,fadeOut:0,dissolve:0};
  const e=c.visualEffects,styled=!!e&&Object.hasOwn(e,'style');
  if(!e||Reflect.ownKeys(e).length!==(styled?4:3)||VISUAL_EFFECT_KEYS.some(k=>!Object.hasOwn(e,k)))throw new Error('Invalid visual effects.');
  if(styled&&(!JOIN_STYLES119.includes(e.style)||!e.dissolve))throw new Error('Invalid transition.');
  return Object.freeze({fadeIn:finite(e.fadeIn,0,5,'video fade in'),fadeOut:finite(e.fadeOut,0,5,'video fade out'),dissolve:finite(e.dissolve,0,2,'cross-dissolve'),...(styled?{style:e.style}:{})});
}
function setVisualEffects(c,e){
  const next={...c},{style,...rest}=e;
  if(e.fadeIn||e.fadeOut||e.dissolve)next.visualEffects=Object.freeze({...rest,...(style&&e.dissolve?{style}:{})});else delete next.visualEffects;
  return next;
}
// The canvas shows the next clip; image is the clip that leaves. part runs from
// 0 to 1. A picture that moves starts and ends slowly.
export function drawJoin119(ctx,image,width,height,style,part){
  const p=Math.max(0,Math.min(1,part)),q=p*p*(3-2*p);ctx.save();
  try{
    if(style==='slide'||style==='rise'){
      const x=style==='slide'?Math.round(q*width):0,y=style==='rise'?Math.round(q*height):0,rest={x:style==='slide'?width-x:0,y:style==='rise'?height-y:0};
      ctx.globalCompositeOperation='copy';ctx.drawImage(ctx.canvas,rest.x,rest.y);ctx.globalCompositeOperation='source-over';ctx.drawImage(image,-x,-y,width,height);
    }else if(style==='wipe'){
      const x=Math.round(q*width);if(x<width){ctx.beginPath();ctx.rect(x,0,width-x,height);ctx.clip();ctx.drawImage(image,0,0,width,height);}
    }else if(style==='zoom'){
      const k=1+q;ctx.globalAlpha=1-p;ctx.drawImage(image,(1-k)*width/2,(1-k)*height/2,width*k,height*k);
    }else{ctx.globalAlpha=1-part;ctx.drawImage(image,0,0,width,height);}
  }finally{ctx.restore();}
}
export function editVisualEffects(p,id,patch){
  const i=locate(p,id),c=p.clips[i],old=clipVisualEffects(c);
  if(!patch||Reflect.ownKeys(patch).some(k=>!VISUAL_EFFECT_KEYS.includes(k)&&k!=='style')||patch.style!==undefined&&patch.style!=='blend'&&!JOIN_STYLES119.includes(patch.style))throw new Error('Invalid visual effect edit.');
  // 'blend' is the way without a name; without a length there is no transition.
  const {style,...lengths}={...old,...patch},effects=clipVisualEffects({visualEffects:{...lengths,...(style&&style!=='blend'&&lengths.dissolve?{style}:{})}});
  if(JSON.stringify(effects)===JSON.stringify(old))return p;
  return {...p,clips:p.clips.map((v,j)=>i===j?setVisualEffects(c,effects):v)};
}
export function visualFadeAlpha(c,time){
  const e=clipVisualEffects(c),duration=clipDuration(c),local=Math.max(0,Math.min(duration,(time-c.start)/clipSpeed(c)));
  const fade=(v,d)=>d?Math.max(0,Math.min(1,v/Math.min(d,duration))):1;
  return 1-Math.min(fade(local,e.fadeIn),fade(duration-local,e.fadeOut));
}
export function visualDissolveDuration(previous,c){
  return previous?Math.min(clipVisualEffects(c).dissolve,clipDuration(previous),clipDuration(c)):0;
}
// Where the outgoing clip is, local seconds after its cut. picture: the time
// of the last picture in the file, when known.
export function outgoingTime95(previous,local,picture=Infinity){
  const last=Math.min(previous.source.duration-.001,picture+.001);
  return Math.max(previous.start,Math.min(last,previous.end+local*clipSpeed(previous)+.001));
}
// Pictures prepared before a dissolve plays, together 64 MiB at most. The
// preview takes 12 a second: more would delay it at every cut.
export function dissolveFrames95(duration,width,height,rate=30){
  const count=Math.max(1,Math.ceil(duration*rate-1e-9)),scale=Math.min(1,Math.sqrt(64*1048576/(count*width*height*4)));
  return {count,width:Math.max(2,Math.round(width*scale)),height:Math.max(2,Math.round(height*scale))};
}
export function visualDissolveFrame(c,time,duration,count){
  const local=(time-c.start)/clipSpeed(c);
  if(!duration||!count||local<0||local>=duration)return null;
  return {index:Math.min(count-1,Math.floor(local/duration*count)),alpha:1-local/duration};
}
export function validateMotionKeys(c){
  if(!Object.hasOwn(c,'motionKeys'))return [];
  const points=c.motionKeys;
  if(!Array.isArray(points)||!points.length||points.length>MOTION_KEY_LIMIT||Reflect.ownKeys(points).length!==points.length+1)throw new Error('Invalid motion keyframes.');
  let last=-1;
  return Array.from({length:points.length},(_,i)=>{
    const q=Object.getOwnPropertyDescriptor(points,String(i))?.value;
    if(!q||Reflect.ownKeys(q).length!==4||['time','zoom','x','y'].some(k=>!Object.hasOwn(q,k)))throw new Error('Invalid motion keyframe.');
    const time=finite(q.time,0,c.source.duration,'motion source time');
    if(time<=last)throw new Error('Motion keyframes must have unique ascending times.');last=time;
    return Object.freeze({time,zoom:finite(q.zoom,1,3,'zoom'),x:finite(q.x,0,1,'pan X'),y:finite(q.y,0,1,'pan Y')});
  });
}
export function motionAt(c,time){
  const points=c.motionKeys??[];
  if(!points.length)return {zoom:1,x:.5,y:.5};
  if(time<=points[0].time)return points[0];
  for(let i=1;i<points.length;i++)if(time<=points[i].time){
    const a=points[i-1],b=points[i],t=(time-a.time)/(b.time-a.time);
    return {zoom:a.zoom+(b.zoom-a.zoom)*t,x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t};
  }
  return points.at(-1);
}
export function motionCrop(c,time,width,height){
  const {zoom,x,y}=motionAt(c,time),w=width/zoom,h=height/zoom;
  return {x:(width-w)*x,y:(height-h)*y,width:w,height:h};
}
export function setMotionKey(p,id,key){
  const i=locate(p,id),c=p.clips[i],points=validateMotionKeys(c);
  if(!key||Reflect.ownKeys(key).length!==4||['time','zoom','x','y'].some(k=>!Object.hasOwn(key,k)))throw new Error('Invalid motion key.');
  if(c.reframeKeys)throw new Error('Remove smart reframing before manual motion edits.');
  const next={...c,motionKeys:[...points.filter(q=>q.time!==key.time),key].sort((a,b)=>a.time-b.time)};
  next.motionKeys=Object.freeze(validateMotionKeys(next));
  if(JSON.stringify(points)===JSON.stringify(next.motionKeys))return p;
  return {...p,clips:p.clips.map((q,j)=>i===j?next:q)};
}
export function removeMotionKey(p,id,time){
  const i=locate(p,id),c=p.clips[i],points=validateMotionKeys(c),next={...c};
  if(!points.some(q=>q.time===time))return p;
  const keys=points.filter(q=>q.time!==time);if(keys.length)next.motionKeys=Object.freeze(keys);else delete next.motionKeys;
  return {...p,clips:p.clips.map((q,j)=>i===j?next:q)};
}
// A stepped ramp deliberately creates three ordinary contiguous clips;
// no variable-rate clock is hidden inside the legacy timeline.
export function applySteppedSpeedRamp(p,id,rates,newIds){
  if(hasAudioEdits(p))throw new Error('Stepped speed ramps currently require a project without audio edits.');
  if(!Array.isArray(rates)||rates.length!==3||rates.some(r=>!CLIP_SPEEDS.includes(r))||!Array.isArray(newIds)||newIds.length!==2)throw new Error('Choose three supported speed steps.');
  const c=p.clips[locate(p,id)],span=c.end-c.start;
  if(c.advancedGrade||span/3<Math.max(...rates.map(minimumSourceSpan))-1e-9)throw new Error('Choose a longer clip without advanced grading.');
  let next=editClip(p,id,{speed:1});next=splitClip(next,id,c.start+span/3,newIds[0]);next=splitClip(next,newIds[0],c.start+span*2/3,newIds[1]);
  for(const [i,clipId] of [id,...newIds].entries())next=editClip(next,clipId,{speed:rates[i]});
  const ids=new Set([id,...newIds]);next={...next,clips:next.clips.map(q=>ids.has(q.id)?{...q,rampStep:true}:q)};
  buildTimeline(next);return validateTextProject(next);
}
export const newProject = () => ({clips:[]});
export const CLIP_SPEEDS=Object.freeze([.25,.5,.75,1,1.25,1.5,2,3,4]);
export function clipSpeed(c){
  const value=Object.hasOwn(c,'speed')?c.speed:1;
  if(!CLIP_SPEEDS.includes(value))throw new Error('Invalid clip speed.');
  return value;
}
export function clipDuration(c){return (c.end-c.start)/clipSpeed(c);}
function minimumSourceSpan(speed){return LIMITS.minClip*Math.max(1,speed);}
function grade(g) {
  return Object.fromEntries(Object.keys(NEUTRAL).map(key=>[key,finite(g[key] === undefined ? 0 : g[key],-100,100,key)]));
}
// Canonical persisted clip state is absent when neutral, otherwise a complete,
// frozen local grade. Partial controls are accepted only as an explicit edit
// patch. Do not silently normalize an invalid captured/restored clip.
function advancedGradeRecord(value,complete){
  if(!value||typeof value!=='object'||![Object.prototype,null].includes(Object.getPrototypeOf(value)))
    throw new Error('Invalid advanced clip grade.');
  const keys=Reflect.ownKeys(value);
  if((complete&&keys.length!==ADVANCED_GRADE_KEYS.length)||keys.some(key=>!ADVANCED_GRADE_KEYS.includes(key)))
    throw new Error('Invalid advanced clip grade.');
  const detached={};
  for(const key of keys){
    const d=Object.getOwnPropertyDescriptor(value,key);
    if(!d||!d.enumerable||!Object.hasOwn(d,'value')||(complete&&Object.is(d.value,-0)))
      throw new Error('Invalid advanced clip grade.');
    detached[key]=d.value;
  }
  return detached;
}
export function validateClipAdvancedGrade(value){
  const values=normalizeAdvancedGrade(advancedGradeRecord(value,true));
  if(!ADVANCED_GRADE_KEYS.some(key=>values[key]!==0))
    throw new Error('Invalid advanced clip grade.');
  return Object.freeze(values);
}
export function clipAdvancedGrade(clip){
  const d=Object.getOwnPropertyDescriptor(clip,'advancedGrade');
  if(!d){
    if('advancedGrade' in clip)throw new Error('Invalid advanced clip grade.');
    return ADVANCED_GRADE_NEUTRAL;
  }
  if(!d.enumerable||!Object.hasOwn(d,'value'))throw new Error('Invalid advanced clip grade.');
  return validateClipAdvancedGrade(d.value);
}
function editedAdvancedGrade(clip,patch){
  const current=clipAdvancedGrade(clip);
  const d=Object.getOwnPropertyDescriptor(patch,'advancedGrade');
  if(!d){
    if('advancedGrade' in patch)throw new Error('Invalid advanced grade edit.');
    return current;
  }
  if(!d.enumerable||!Object.hasOwn(d,'value')||d.value===undefined)throw new Error('Invalid advanced grade edit.');
  const detached=advancedGradeRecord(d.value,false),values=normalizeAdvancedGrade(detached);
  // The normalizer produces all controls. Merge only the validated own
  // patch keys, so moving one slider does not reset every other slider.
  const next={...current};
  for(const key of Object.keys(detached))next[key]=values[key];
  return Object.freeze(next);
}
function setAdvancedState(clip,values){
  if(ADVANCED_GRADE_KEYS.some(key=>values[key]!==0)){if(clip.effects42)throw new Error('Remove W42 effects before applying advanced grading.');clip.advancedGrade=values;}
  else delete clip.advancedGrade;
  return clip;
}
// Audio metadata is optional; neutral clips and legacy drafts remain unchanged.
const AUDIO_TYPES=Object.freeze({'audio/mpeg':'mp3','audio/mp4':'m4a','audio/aac':'aac','audio/wav':'wav','audio/x-wav':'wav','audio/ogg':'ogg','audio/webm':'webm','audio/flac':'flac','audio/x-flac':'flac'});
const AUDIO_ALIASES=Object.freeze({'audio/m4a':'audio/mp4','audio/x-m4a':'audio/mp4','audio/mp3':'audio/mpeg','audio/x-mp3':'audio/mpeg','audio/wave':'audio/wav','audio/vnd.wave':'audio/wav','audio/x-aac':'audio/aac'});
export function audioFileType(file){
  if(Object.hasOwn(AUDIO_TYPES,file.type))return file.type;
  if(Object.hasOwn(AUDIO_ALIASES,file.type))return AUDIO_ALIASES[file.type];
  if(file.type&&file.type!=='application/octet-stream')return '';
  return ({mp3:'audio/mpeg',m4a:'audio/mp4',aac:'audio/aac',wav:'audio/wav',ogg:'audio/ogg',opus:'audio/ogg',webm:'audio/webm',flac:'audio/flac'})[file.name.split('.').pop()?.toLowerCase()]||'';
}
export function validateAudioSource(s){
  if(!s||!Object.hasOwn(AUDIO_TYPES,s.type))throw new Error('Choose a supported local audio file.');
  identifier(s.id);validateFileSize(s.size);finite(s.duration,LIMITS.minClip,Number.MAX_SAFE_INTEGER,'audio duration');
  if(typeof s.name!=='string')throw new Error('Invalid audio file name.');
  return {id:s.id,name:s.name.slice(0,200),type:s.type,size:s.size,duration:s.duration};
}
const NEUTRAL_AUDIO=Object.freeze({muted:false,fadeIn:0,fadeOut:0});
export const AUDIO_KEYFRAME_LIMIT=32;
export const AUDIO_MIX_KEYS=Object.freeze(['pan','fadeInCurve','fadeOutCurve']);
export const AUDIO_PROCESS_KEYS=Object.freeze(['normalization','eq','compress']);
export const AUDIO_EQ_PROFILES=Object.freeze(['flat','low-cut','voice','warm','dehum50','dehum60','dialogue59']);
const validAudioKey=k=>Object.hasOwn(NEUTRAL_AUDIO,k)||k==='keyframes'||AUDIO_MIX_KEYS.includes(k)||AUDIO_PROCESS_KEYS.includes(k);
export function audioProcessing(audio={}){
  return {normalization:audio.normalization??1,eq:audio.eq??'flat',compress:audio.compress??false};
}
// Whole-source, sample-peak (not LUFS/true-peak) normalization. A bounded
// boost avoids amplifying silence/noise without limit; the trim can change.
export function peakNormalization(buffer){
  if(!buffer||!Number.isInteger(buffer.numberOfChannels)||buffer.numberOfChannels<1||buffer.numberOfChannels>2||
     !Number.isFinite(buffer.sampleRate)||buffer.sampleRate<1||buffer.sampleRate>192000||
     !Number.isInteger(buffer.length)||buffer.length<1||buffer.length>buffer.sampleRate*(SONG114_LIMITS.sourceSeconds+1))throw new Error('Unsupported audio analysis range.');
  let peak=0;
  for(let ch=0;ch<buffer.numberOfChannels;ch++){
    const samples=buffer.getChannelData(ch);if(samples.length!==buffer.length)throw new Error('Invalid audio samples.');
    for(let i=0;i<samples.length;i++){
      const v=Math.abs(samples[i]);if(!Number.isFinite(v))throw new Error('Invalid audio samples.');
      peak=Math.max(peak,v);
    }
  }
  if(peak<.001)throw new Error('Audio is silent or too quiet to normalize safely.');
  return {peak,gain:Math.max(.01,Math.min(4,Math.pow(10,-3/20)/peak))};
}
// W59 bounded raw trimmed-source sample review, expressly not LUFS or true peak.
export function hasAudioRepair59(t){return ['dehum50','dehum60','dialogue59'].includes(t.audio?.eq);}
export function loudnessReview59(buffer,start,end){
  const n=buffer?.numberOfChannels,rate=buffer?.sampleRate,length=buffer?.length;
  if(!Number.isInteger(n)||n<1||n>2||!Number.isInteger(rate)||rate<8000||rate>192000||!Number.isInteger(length)||length<1||length>rate*61||!Number.isFinite(start)||!Number.isFinite(end)||start<0||end<=start||end>length/rate+.001)throw new Error('Unsupported trimmed audio analysis range.');
  const from=Math.max(0,Math.round(start*rate)),to=Math.min(length,Math.round(end*rate));
  if(to<=from)throw new Error('No samples in the selected trim.');
  let peak=0,sum=0,clipped=0;
  for(let ch=0;ch<n;ch++){const a=buffer.getChannelData(ch);if(a.length!==length)throw new Error('Invalid audio samples.');
    for(let i=from;i<to;i++){const x=Math.abs(a[i]);if(!Number.isFinite(x))throw new Error('Invalid audio samples.');peak=Math.max(peak,x);sum+=x*x;if(x>=.999)clipped++;}}
  const count=(to-from)*n,rms=Math.sqrt(sum/count),db=x=>x>0?20*Math.log10(x):null;
  const gain=Math.min(4,10**(-18/20)/rms,10**(-3/20)/peak);
  return {peakDb:db(peak),rmsDb:db(rms),clippedFraction:clipped/count,gain:rms<.001||peak<.001||gain<.01?null:gain};
}
// Generate ordinary source-clock volume keys, so preview and both export
// engines consume the same automation. Refuse to overwrite hand-edited keys.
export function duckingDraft59(p,clipId,trackId,frames,{threshold=-35,level=.25}={}){
  finite(threshold,-80,-10,'activity threshold');finite(level,.05,.9,'duck gain');
  const c=p.clips[locate(p,clipId)],t=trackList(p).find(t=>t.id===trackId);
  if(!t||t.kind!=='audio'||t.source.id===c.source.id||t.audio.muted||!t.volume||c.audio?.muted||!c.volume)throw new Error('Choose an audible clip and separate imported soundtrack.');
  if(t.audio.keyframes?.length)throw new Error('Soundtrack already has volume keyframes. Keep them or clear them manually first.');
  checkedActivityFrames(frames);
  const timeline=buildTimeline(p),s=timeline.byId.get(c.id),end=Math.min(t.offset+audioTrackDuration(t),timeline.duration);
  const start=t.offset;if(end<=start)throw new Error('Soundtrack does not overlap the video.');
  const runs=[];let run=null;
  for(const f of frames){
    const a=Math.max(c.start,f.start),b=Math.min(c.end,f.end);
    if(b<=a||f.db<threshold)continue;
    const x=s.projectStart+(a-c.start)/s.speed,y=s.projectStart+(b-c.start)/s.speed;
    if(run&&x-run.end<=.45){run.end=y;run.active+=y-x;}else{run={start:x,end:y,active:y-x};runs.push(run);}
  }
  const intervals=[];
  for(const r of runs){if(r.active<.12||r.end<=start||r.start>=end)continue;
    const a=Math.max(start,r.start),b=Math.min(end,r.end);
    intervals.push({start:a,end:b});}
  if(!intervals.length)throw new Error('No sustained audio activity overlaps the soundtrack.');
  const points=new Map([[start,1],[end,1]]);
  const set=(time,gain)=>points.set(time,Math.min(points.get(time)??1,gain));
  for(const r of intervals){set(Math.max(start,r.start-.12),1);set(r.start,level);set(r.end,level);set(Math.min(end,r.end+.25),1);}
  const keys=[...points].sort((a,b)=>a[0]-b[0]).map(([time,gain])=>({time:Math.min(t.end,t.start+(time-start)*clipSpeed(t)),gain}));
  if(keys.length>AUDIO_KEYFRAME_LIMIT)throw new Error('Too many activity intervals for 32 volume keys. Use a shorter clip or adjust the threshold.');
  return {intervals,keys:checkedAudioState({...t.audio,keyframes:keys},t.source.duration).keyframes};
}
function fadeCurve(value){
  if(!['linear','equal-power'].includes(value))throw new Error('Invalid audio fade curve.');
  return value;
}
export function audioPan(audio){return audio.pan??0;}
function checkedAudioState(value,sourceDuration=Number.MAX_SAFE_INTEGER){
  if(!value||typeof value!=='object'||Reflect.ownKeys(value).some(k=>!validAudioKey(k))||typeof value.muted!=='boolean')throw new Error('Invalid audio settings.');
  const next={muted:value.muted,fadeIn:finite(value.fadeIn,0,Number.MAX_SAFE_INTEGER,'fade in'),fadeOut:finite(value.fadeOut,0,Number.MAX_SAFE_INTEGER,'fade out')};
  if(Object.hasOwn(value,'pan')){
    const pan=finite(value.pan,-1,1,'stereo pan');if(pan!==0)next.pan=pan;
  }
  for(const key of ['fadeInCurve','fadeOutCurve']){
    if(Object.hasOwn(value,key)&&fadeCurve(value[key])!=='linear')next[key]=value[key];
  }
  if(Object.hasOwn(value,'normalization')){
    const gain=finite(value.normalization,.01,4,'normalization gain');if(gain!==1)next.normalization=gain;
  }
  if(Object.hasOwn(value,'eq')){
    if(!AUDIO_EQ_PROFILES.includes(value.eq))throw new Error('Invalid audio EQ profile.');
    if(value.eq!=='flat')next.eq=value.eq;
  }
  if(Object.hasOwn(value,'compress')){
    if(typeof value.compress!=='boolean')throw new Error('Invalid audio compressor setting.');
    if(value.compress)next.compress=true;
  }
  if(Object.hasOwn(value,'keyframes')){
    const keys=value.keyframes;
    if(!Array.isArray(keys)||keys.length>AUDIO_KEYFRAME_LIMIT||Object.keys(keys).length!==keys.length)throw new Error('Invalid volume keyframes.');
    let previous=-1;
    const points=Array.from({length:keys.length},(_,index)=>{
      const descriptor=Object.getOwnPropertyDescriptor(keys,String(index));
      if(!descriptor?.enumerable||!Object.hasOwn(descriptor,'value'))throw new Error('Invalid volume keyframe.');
      const point=descriptor.value;
      if(!point||Reflect.ownKeys(point).length!==2||!Object.hasOwn(point,'time')||!Object.hasOwn(point,'gain'))throw new Error('Invalid volume keyframe.');
      const time=finite(point.time,0,sourceDuration,'keyframe source time'),gain=finite(point.gain,0,1,'keyframe gain');
      if(time<=previous)throw new Error('Volume keyframes must have unique ascending source times.');
      previous=time;return Object.freeze({time,gain});
    });
    if(points.length)next.keyframes=Object.freeze(points);
  }
  return Object.freeze(next);
}
export function clipAudioState(c){return Object.hasOwn(c,'audio')?checkedAudioState(c.audio,c.source?.duration):NEUTRAL_AUDIO;}
function setClipAudio(c,audio){
  const next={...c};
  if(audio.muted||audio.fadeIn||audio.fadeOut||audio.keyframes?.length||[...AUDIO_MIX_KEYS,...AUDIO_PROCESS_KEYS].some(k=>Object.hasOwn(audio,k)))next.audio=audio;else delete next.audio;
  return next;
}
export function hasAudioEdits(p){return Object.hasOwn(p,'audioTracks')||p.clips.some(c=>Object.hasOwn(c,'audio'));}
export function editClipAudio(p,id,patch){
  const i=locate(p,id),c=p.clips[i],old=clipAudioState(c);
  if(!patch||typeof patch!=='object'||Reflect.ownKeys(patch).some(k=>!validAudioKey(k)))throw new Error('Invalid audio edit.');
  const next=checkedAudioState({...old,...patch},c.source.duration);
  if(JSON.stringify(next)===JSON.stringify(old))return p;
  return {...p,clips:p.clips.map((x,j)=>j===i?setClipAudio(c,next):x)};
}
export function keyframeGainAt(points,time){
  if(!points?.length)return 1;
  if(time<=points[0].time)return points[0].gain;
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i];
    if(time<=b.time)return a.gain+(b.gain-a.gain)*(time-a.time)/(b.time-a.time);
  }
  return points.at(-1).gain;
}
function fadeFactor(fraction,curve){
  const x=Math.max(0,Math.min(1,fraction));
  return curve==='equal-power'?Math.sin(x*Math.PI/2):x;
}
function fadeGain(audio,localTime,duration){
  return Math.min(audio.fadeIn?fadeFactor(localTime/audio.fadeIn,audio.fadeInCurve):1,
    audio.fadeOut?fadeFactor((duration-localTime)/audio.fadeOut,audio.fadeOutCurve):1);
}
export function audioGainAt(volume,audio,localTime,duration,sourceTime=localTime){
  finite(volume,0,1,'volume');const a=checkedAudioState(audio);
  if(!Number.isFinite(localTime)||!Number.isFinite(duration)||duration<=0||localTime<0||localTime>=duration||a.muted)return 0;
  return volume*keyframeGainAt(a.keyframes,sourceTime)*fadeGain(a,localTime,duration);
}
export function clipAudioGain(c,sourceTime){
  return audioGainAt(c.volume,clipAudioState(c),(sourceTime-c.start)/clipSpeed(c),clipDuration(c),sourceTime);
}
export function audioTrackDuration(track){return (track.end-track.start)/clipSpeed(track);}
export function validateAudioTrack(t){
  if(!t||!['audio','detached'].includes(t.kind))throw new Error('Invalid audio track.');
  identifier(t.id);
  const source=t.kind==='audio'?validateAudioSource(t.source):validateSource(t.source);
  const speed=clipSpeed(t),start=finite(t.start,0,source.duration,'audio start'),end=finite(t.end,start,source.duration,'audio end');
  if(end-start<minimumSourceSpan(speed)-1e-9)throw new Error('Keep at least 0.1 seconds of audio.');
  const offset=finite(t.offset,0,Number.MAX_SAFE_INTEGER,'audio offset'),duration=(end-start)/speed;
  if(!Number.isSafeInteger(Math.floor(offset+duration))||offset+duration<=offset)throw new Error('Invalid audio timeline interval.');
  const audio=checkedAudioState(t.audio,source.duration);
  return {id:t.id,kind:t.kind,source,start,end,offset,speed,volume:finite(t.volume,0,1,'volume'),audio,...(t.kind==='detached'?{originClipId:identifier(t.originClipId)}:{})};
}
function trackList(p){
  const tracks=p.audioTracks??[];
  if(!Array.isArray(tracks))throw new Error('Invalid audio tracks.');
  return tracks;
}
function setTracks(p,tracks){const next={...p};if(tracks.length)next.audioTracks=tracks;else delete next.audioTracks;return next;}
function addAudioTrack(p,t){
  const tracks=trackList(p),next=validateAudioTrack(t);
  if(tracks.some(x=>x.id===next.id)||p.clips.some(x=>x.id===next.id))throw new Error('Duplicate track ID.');
  return setTracks(p,[...tracks,next]);
}
export function addImportedAudio(p,source,id,offset=0){
  const s=validateAudioSource(source);
  return addAudioTrack(p,{id,kind:'audio',source:s,start:0,end:s.duration,offset,speed:1,volume:1,audio:NEUTRAL_AUDIO});
}
export function detachClipAudio(p,id,trackId){
  const c=p.clips[locate(p,id)],segment=buildTimeline(p).byId.get(id);
  if(trackList(p).some(t=>t.kind==='detached'&&t.originClipId===id))throw new Error('This clip already has a detached track.');
  const audio=clipAudioState(c);
  const next=addAudioTrack(p,{id:trackId,kind:'detached',originClipId:id,source:c.source,start:c.start,end:c.end,offset:segment.projectStart,
    speed:clipSpeed(c),volume:c.volume,audio});
  return editClipAudio(next,id,{muted:true});
}
export function editIndependentAudio(p,id,patch){
  const tracks=trackList(p),i=tracks.findIndex(t=>t.id===id);
  if(i<0)throw new Error('Choose an audio track.');
  if(!patch||typeof patch!=='object'||Reflect.ownKeys(patch).some(k=>!['start','end','offset','volume','audio'].includes(k)))throw new Error('Invalid track edit.');
  if(Object.hasOwn(patch,'audio')&&(!patch.audio||Reflect.ownKeys(patch.audio).some(k=>!validAudioKey(k))))throw new Error('Invalid audio edit.');
  const t=tracks[i],next=validateAudioTrack({...t,...patch,audio:{...t.audio,...patch.audio}});
  if(JSON.stringify(next)===JSON.stringify(t))return p;
  return setTracks(p,tracks.map((x,j)=>j===i?next:x));
}
export function removeIndependentAudio(p,id){
  const tracks=trackList(p);if(!tracks.some(t=>t.id===id))throw new Error('Choose an audio track.');
  return setTracks(p,tracks.filter(t=>t.id!==id));
}
export function audioTracksAtTime(p,time){
  if(!Number.isFinite(time)||time<0)return [];
  const result=[];
  for(const t of trackList(p)){
    const local=time-t.offset,duration=audioTrackDuration(t);
    if(local>=0&&local<duration&&!t.audio.muted&&t.volume>0)
      result.push({track:t,sourceTime:t.start+local*clipSpeed(t),gain:audioGainAt(t.volume,t.audio,local,duration,t.start+local*clipSpeed(t))});
  }
  return result;
}
// Waveforms are opt-in bounded local decoded data, not generated decoration.
export const AUDIO_WAVEFORM_LIMITS=Object.freeze({bytes:12*1024*1024,seconds:60,bins:96,sampleRate:16000});
export function waveformPeaks(buffer,start,end,bins=AUDIO_WAVEFORM_LIMITS.bins){
  if(!buffer||!Number.isInteger(buffer.numberOfChannels)||buffer.numberOfChannels<1||buffer.numberOfChannels>8||
     !Number.isFinite(buffer.sampleRate)||buffer.sampleRate<=0||buffer.sampleRate>192000||!Number.isInteger(buffer.length)||buffer.length<1||
     buffer.length>buffer.sampleRate*(SONG114_LIMITS.sourceSeconds+1)||!Number.isInteger(bins)||bins<1||bins>8192)throw new Error('Unsupported waveform data.');
  finite(start,0,buffer.length/buffer.sampleRate,'waveform start');finite(end,start,buffer.length/buffer.sampleRate+.05,'waveform end');
  const first=Math.min(buffer.length-1,Math.floor(start*buffer.sampleRate)),last=Math.min(buffer.length,Math.max(first+1,Math.ceil(end*buffer.sampleRate)));
  const peaks=new Float32Array(bins);
  for(let ch=0;ch<buffer.numberOfChannels;ch++){
    const samples=buffer.getChannelData(ch);if(samples.length!==buffer.length)throw new Error('Invalid waveform samples.');
    for(let i=first;i<last;i++){
      const bin=Math.min(bins-1,Math.floor((i-first)*bins/(last-first))),v=Math.abs(samples[i]);
      if(Number.isFinite(v))peaks[bin]=Math.max(peaks[bin],Math.min(1,v));
    }
  }
  return peaks;
}
export function addClip(p,s,id) {
  const source=validateSource(s); identifier(id);
  if(p.clips.some(c=>c.id===id)||trackList(p).some(t=>t.id===id)) throw new Error('Duplicate clip ID.');
  return {...p,clips:[...p.clips,{id,source,start:0,end:source.duration,grade:{...NEUTRAL},volume:1,title:''}]};
}
// A video with fewer pixels than the project would sit in a wide black border.
// It is enlarged when it is added, unless the project already keeps a small one
// at its own size. Clips that are in the project are never changed here.
export function addClipFitted98(p,s,id){
  const next=addClip(p,s,id),added=next.clips.at(-1);
  if(!small98(next,added)||p.clips.some(c=>!c.framing&&!c.reframeKeys&&small98(p,c)))return next;
  return setFraming93(next,[id],{mode:'enlarge'});
}
function small98(p,c){
  const {width,height}=projectFrameSize(p,p.clips[0],LIMITS.maxEdge),size=clipSize93(c);
  return size.width<width&&size.height<height;
}
function locate(p,id) {
  const i=p.clips.findIndex(c=>c.id===id);
  if(i<0) throw new Error('Choose a clip first.');
  return i;
}
export function editClip(p,id,patch) {
  const i=locate(p,id), c=p.clips[i];
  const start=finite(patch.start??c.start,0,c.source.duration,'start');
  const end=finite(patch.end??c.end,0,c.source.duration,'end');
  const speed=Object.hasOwn(patch,'speed')?clipSpeed({speed:patch.speed}):clipSpeed(c);
  if(end-start<minimumSourceSpan(speed)-1e-9) throw new Error('Keep at least 0.1 seconds of source and playback time.');
  const volume=finite(patch.volume??c.volume,0,1,'volume');
  const title=patch.title??c.title;
  if(typeof title!=='string'||title.length>120) throw new Error('Title is limited to 120 characters.');
  const advanced=editedAdvancedGrade(c,patch);
  const next=setAdvancedState({...c,start,end,grade:grade({...c.grade,...patch.grade}),volume,title},advanced);
  if(speed===1)delete next.speed;else next.speed=speed;
  return {...p,clips:p.clips.map((x,n)=>n===i?next:x)};
}
// Correction clipboard is deliberately numeric only: no source media, masks,
// tracking paths or time-dependent colour layers are copied.
export function copyCorrection109(clip){
  return Object.freeze({grade:Object.freeze(grade(clip.grade)),advancedGrade:Object.freeze({...clipAdvancedGrade(clip)})});
}
export function pasteCorrection109(p,ids,correction){
  if(!Array.isArray(ids)||!ids.length||new Set(ids).size!==ids.length)throw new Error('Select clips for colour correction.');
  const exact=(record,keys)=>{
    if(!record||typeof record!=='object'||![Object.prototype,null].includes(Object.getPrototypeOf(record))||Reflect.ownKeys(record).length!==keys.length||keys.some(k=>{const d=Object.getOwnPropertyDescriptor(record,k);return !d?.enumerable||!Object.hasOwn(d,'value');}))throw new Error('Invalid colour correction.');
    return Object.fromEntries(keys.map(k=>[k,record[k]]));
  };
  const gradeKeys=Object.keys(NEUTRAL),fields=exact(correction,['grade','advancedGrade']);
  const basic=exact(fields.grade,gradeKeys),advanced=exact(fields.advancedGrade,ADVANCED_GRADE_KEYS);
  for(const k of gradeKeys)finite(basic[k],-100,100,k);
  const patch={grade:grade(basic),advancedGrade:normalizeAdvancedGrade(advanced)};
  let next=p;
  for(const id of ids){
    const c=p.clips[locate(p,id)],a=clipAdvancedGrade(c);
    if(gradeKeys.every(k=>c.grade[k]===patch.grade[k])&&ADVANCED_GRADE_KEYS.every(k=>a[k]===patch.advancedGrade[k]))continue;
    // The immutable intermediate projects never escape on failure. Incompatible
    // advanced corrections fail atomically, without stripping existing effects.
    next=editClip(next,id,patch);
  }
  return next;
}
export function splitClip(p,id,t,newId) {
  const i=locate(p,id),c=p.clips[i]; identifier(newId);
  if(p.clips.some(x=>x.id===newId)||trackList(p).some(t=>t.id===newId)) throw new Error('Duplicate clip ID.');
  const minimum=minimumSourceSpan(clipSpeed(c));
  finite(t,c.start+minimum,c.end-minimum,'split point');
  const advanced=clipAdvancedGrade(c);
  let a=setAdvancedState({...c,end:t},advanced),b=setAdvancedState({...c,id:newId,start:t,grade:{...c.grade}},advanced);
  if(c.visualEffects){const e=clipVisualEffects(c);a=setVisualEffects(a,{...e,fadeOut:0});b=setVisualEffects(b,{fadeIn:0,fadeOut:e.fadeOut,dissolve:0});}
  if(c.textCues){a=withText(a,c.textCues.filter(q=>q.start<t));b=withText(b,c.textCues.filter(q=>q.end>t));}
  return validateTextProject({...p,clips:[...p.clips.slice(0,i),a,b,...p.clips.slice(i+1)]});
}
function validateTimelineEditClip(c){
  identifier(c.id);validateSource(c.source);
  finite(c.volume,0,1,'volume');
  if(typeof c.title!=='string'||c.title.length>120)throw new Error('Invalid title.');
  if(!c.grade||typeof c.grade!=='object'||![Object.prototype,null].includes(Object.getPrototypeOf(c.grade))||Reflect.ownKeys(c.grade).length!==Object.keys(NEUTRAL).length)
    throw new Error('Invalid clip grade.');
  for(const key of Object.keys(NEUTRAL)){
    const d=Object.getOwnPropertyDescriptor(c.grade,key);
    if(!d?.enumerable||!Object.hasOwn(d,'value'))throw new Error('Invalid clip grade.');
    finite(d.value,-100,100,key);
  }
  clipAudioState(c);validateTextCues(c);validateVisualLayers(c);clipVisualEffects(c);validateMotionKeys(c);validateReframeKeys(c);validateClipTools(c);validateEffect123(c);if(Object.hasOwn(c,'rampStep')&&c.rampStep!==true)throw new Error('Invalid speed ramp marker.');return clipAdvancedGrade(c);
}
// Copy the edit, not the media. The retained source ID is shared with the
// original and every history state; the new clip ID is independently edited.
export function duplicateClip(p,id,newId){
  const i=locate(p,id),c=p.clips[i];identifier(newId);
  if(p.clips.some(x=>x.id===newId)||trackList(p).some(t=>t.id===newId))throw new Error('Duplicate clip ID.');
  buildTimeline(p);
  const advanced=validateTimelineEditClip(c);
  const copy=setAdvancedState({...c,id:newId,grade:{...c.grade}},advanced);
  const next={...p,clips:[...p.clips.slice(0,i+1),copy,...p.clips.slice(i+1)]};
  buildTimeline(next);return validateTextProject(next);
}
// Slip the underlying source window without adding a new edit type or
// changing its timeline duration, speed, grade, volume, title or placement.
export function slipClip(p,id,newStart){
  const i=locate(p,id),c=p.clips[i],before=buildTimeline(p);validateTimelineEditClip(c);
  const span=c.end-c.start,maxStart=c.source.duration-span;
  const start=finite(newStart,0,c.source.duration,'slip start');
  if(start===c.start)return p;
  if(start>maxStart)throw new Error('Invalid slip start.');
  const end=start===maxStart?c.source.duration:start+span;
  // At very large source times the requested interval may be unrepresentable.
  // Never silently shorten the edit or change the project timeline.
  if(end>c.source.duration||Math.abs((end-start)-span)>1e-9)
    throw new Error('The source range cannot preserve the clip duration.');
  const next={...p,clips:p.clips.map((x,n)=>n===i?{...c,start,end}:x)};
  const after=buildTimeline(next);
  // Even a tiny source-time roundoff can cross a large cumulative timeline
  // representability boundary. Reject rather than move any later edit.
  if(after.segments.some((s,n)=>Math.abs(s.projectStart-before.segments[n].projectStart)>1e-9||Math.abs(s.projectEnd-before.segments[n].projectEnd)>1e-9))
    throw new Error('The source range cannot preserve the project timeline.');
  return next;
}
// Roll the outgoing cut against the next clip. Delta is in project seconds,
// not source seconds, so different playback speeds remain duration-neutral.
export function rollBounds(p,id){
  const i=locate(p,id),left=p.clips[i],right=p.clips[i+1];
  if(!right)return null;
  buildTimeline(p);validateTimelineEditClip(left);validateTimelineEditClip(right);
  const a=clipSpeed(left),b=clipSpeed(right);
  return {
    min:Math.min(0,Math.max((minimumSourceSpan(a)-(left.end-left.start))/a,-right.start/b))||0,
    max:Math.max(0,Math.min((left.source.duration-left.end)/a,((right.end-right.start)-minimumSourceSpan(b))/b)),
    nextId:right.id
  };
}
export function rollClip(p,id,delta){
  const bounds=rollBounds(p,id);
  if(!bounds)throw new Error('Select a clip with a following clip.');
  finite(delta,bounds.min,bounds.max,'roll offset');
  if(delta===0)return p;
  const i=locate(p,id),left=p.clips[i],right=p.clips[i+1],before=buildTimeline(p);
  const a=clipSpeed(left),b=clipSpeed(right);
  const end=Math.min(left.source.duration,left.end+delta*a);
  const start=Math.max(0,right.start+delta*b);
  if(Math.abs((end-left.end)/a-delta)>1e-9||Math.abs((start-right.start)/b-delta)>1e-9||
     end===left.end||start===right.start)
    throw new Error('The source ranges cannot represent this roll offset.');
  const next={...p,clips:p.clips.map((c,n)=>n===i?{...left,end}:n===i+1?{...right,start}:c)};
  const after=buildTimeline(next);
  if(after.segments.some((s,n)=>{
    const old=before.segments[n];
    return Math.abs(s.projectStart-old.projectStart-(n===i+1?delta:0))>1e-9||
           Math.abs(s.projectEnd-old.projectEnd-(n===i?delta:0))>1e-9;
  }))throw new Error('The roll cannot preserve the project timeline.');
  return next;
}
// Slide a middle clip in project time, keeping its source range and duration
// intact. The outgoing left edge and incoming right edge absorb the move.
export function slideBounds(p,id){
  const i=locate(p,id),left=p.clips[i-1],middle=p.clips[i],right=p.clips[i+1];
  if(!left||!right)return null;
  buildTimeline(p);
  for(const c of [left,middle,right])validateTimelineEditClip(c);
  const a=clipSpeed(left),b=clipSpeed(right);
  return {
    min:Math.min(0,Math.max((minimumSourceSpan(a)-(left.end-left.start))/a,-right.start/b))||0,
    max:Math.max(0,Math.min((left.source.duration-left.end)/a,((right.end-right.start)-minimumSourceSpan(b))/b)),
    previousId:left.id,nextId:right.id
  };
}
export function slideClip(p,id,delta){
  const bounds=slideBounds(p,id);
  if(!bounds)throw new Error('Select a clip between two other clips.');
  finite(delta,bounds.min,bounds.max,'slide offset');
  if(delta===0)return p;
  const i=locate(p,id),left=p.clips[i-1],right=p.clips[i+1],before=buildTimeline(p);
  const a=clipSpeed(left),b=clipSpeed(right);
  const end=Math.min(left.source.duration,left.end+delta*a);
  const start=Math.max(0,right.start+delta*b);
  if(Math.abs((end-left.end)/a-delta)>1e-9||Math.abs((start-right.start)/b-delta)>1e-9||
     end===left.end||start===right.start)
    throw new Error('The source ranges cannot represent this slide offset.');
  const next={...p,clips:p.clips.map((c,n)=>n===i-1?{...left,end}:n===i+1?{...right,start}:c)};
  const after=buildTimeline(next);
  if(after.segments[i].projectStart===before.segments[i].projectStart||
     after.segments[i].projectEnd===before.segments[i].projectEnd)
    throw new Error('The timeline cannot represent this slide offset.');
  if(after.segments.some((s,n)=>{
    const old=before.segments[n];
    return Math.abs(s.projectStart-old.projectStart-(n===i||n===i+1?delta:0))>1e-9||
           Math.abs(s.projectEnd-old.projectEnd-(n===i-1||n===i?delta:0))>1e-9;
  }))throw new Error('The slide cannot preserve the project timeline.');
  return next;
}
// Timeline trim offsets are measured in playback seconds, converted to
// source seconds with the selected clip's speed. Clamp only at legal handles.
export function trimRangeAtOffset(c,edge,delta){
  if(edge!=='start'&&edge!=='end')throw new Error('Invalid trim edge.');
  finite(delta,-Number.MAX_SAFE_INTEGER,Number.MAX_SAFE_INTEGER,'trim offset');
  validateTimelineEditClip(c);
  const speed=clipSpeed(c),span=minimumSourceSpan(speed);
  finite(c.start,0,c.source.duration,'clip start');finite(c.end,c.start,c.source.duration,'clip end');
  if(c.end-c.start<span-1e-9)throw new Error('Invalid trim range.');
  if(delta===0)return {start:c.start,end:c.end};
  const value=c[edge]+delta*speed;
  if(!Number.isFinite(value))throw new Error('Invalid trim offset.');
  return edge==='start'?
    {start:Math.max(0,Math.min(Math.max(c.start,c.end-span),value)),end:c.end}:
    {start:c.start,end:Math.min(c.source.duration,Math.max(Math.min(c.end,c.start+span),value))};
}
export function trimTimelineClip(p,id,edge,delta){
  const i=locate(p,id),c=p.clips[i],before=buildTimeline(p);
  const range=trimRangeAtOffset(c,edge,delta);
  if(range[edge]===c[edge])return p;
  const next={...p,clips:p.clips.map((clip,n)=>n===i?{...clip,...range}:clip)};
  const after=buildTimeline(next);
  const shift=clipDuration(next.clips[i])-clipDuration(c);
  if(shift===0||after.segments[i].projectEnd===before.segments[i].projectEnd||
     after.segments.some((s,n)=>{
       const old=before.segments[n];
       return Math.abs(s.projectStart-old.projectStart-(n>i?shift:0))>1e-9||
              Math.abs(s.projectEnd-old.projectEnd-(n>=i?shift:0))>1e-9;
     }))throw new Error('The timeline cannot represent this trim.');
  return next;
}
// Batch selection is a view concern: never persist it in a project/draft.
function checkedClipSelection(p,ids){
  if(!Array.isArray(ids)||!ids.length||new Set(ids).size!==ids.length)throw new Error('Choose distinct clips.');
  const chosen=new Set(ids),clips=p.clips.filter(c=>chosen.has(c.id));
  if(clips.length!==ids.length)throw new Error('A selected clip is missing.');
  buildTimeline(p);for(const c of clips)validateTimelineEditClip(c);
  return {chosen,clips};
}
// Boundary is an insertion slot in the original project (0 through length).
// Selected clips move together in original timeline order.
export function reorderClips(p,ids,boundary){
  const {chosen,clips}=checkedClipSelection(p,ids);
  if(!Number.isInteger(boundary)||boundary<0||boundary>p.clips.length)throw new Error('Invalid drop boundary.');
  const remaining=p.clips.filter(c=>!chosen.has(c.id));
  const slot=p.clips.slice(0,boundary).filter(c=>!chosen.has(c.id)).length;
  const order=remaining.slice(0,slot).concat(clips,remaining.slice(slot));
  if(order.every((c,i)=>c===p.clips[i]))return p;
  const next={...p,clips:order},before=buildTimeline(p),after=buildTimeline(next);
  if(Math.abs(after.duration-before.duration)>1e-9)throw new Error('The reordered timeline cannot preserve project duration.');
  return next;
}
export function removeClips(p,ids){
  const {chosen}=checkedClipSelection(p,ids);
  const next={...p,clips:p.clips.filter(c=>!chosen.has(c.id))};
  buildTimeline(next);return validateTextProject(next);
}
// New IDs correspond to selected clips in timeline order. Copies form one
// contiguous block after the last selected original and share source media.
export function duplicateClips(p,ids,newIds){
  const {chosen,clips}=checkedClipSelection(p,ids);
  if(!Array.isArray(newIds)||newIds.length!==clips.length||new Set(newIds).size!==newIds.length)throw new Error('Choose distinct copy IDs.');
  const existing=new Set([...p.clips,...trackList(p)].map(c=>c.id));
  const copies=clips.map((c,i)=>{
    const id=identifier(newIds[i]);if(existing.has(id))throw new Error('Duplicate clip ID.');
    return setAdvancedState({...c,id,grade:{...c.grade}},clipAdvancedGrade(c));
  });
  let end=p.clips.length;while(end>0&&!chosen.has(p.clips[end-1].id))end--;
  const next={...p,clips:p.clips.slice(0,end).concat(copies,p.clips.slice(end))};
  buildTimeline(next);return validateTextProject(next);
}
export function moveClip(p,id,delta) {
  const i=locate(p,id); if(delta!==-1&&delta!==1) throw new Error('Invalid direction.');
  const j=i+delta; if(j<0||j>=p.clips.length) return p;
  const clips=p.clips.slice(); [clips[i],clips[j]]=[clips[j],clips[i]];
  return {...p,clips};
}
export function removeClip(p,id) {locate(p,id);return {...p,clips:p.clips.filter(c=>c.id!==id)};}
export function totalDuration(p) {return p.clips.reduce((sum,c)=>sum+clipDuration(c),0);}
// Project coordinates are distinct from the underlying source time.
// Build once per immutable project snapshot; binary search avoids a per-frame
// scan when a large timeline is scrubbed.
export function buildTimeline(p){
  const segments=[],byId=new Map();let duration=0;
  for(const c of p.clips){
    const sourceStart=finite(c.start,0,c.source.duration,'clip start');
    const sourceEnd=finite(c.end,sourceStart,c.source.duration,'clip end');
    const speed=clipSpeed(c),sourceSpan=sourceEnd-sourceStart,span=sourceSpan/speed,end=duration+span;
    if(sourceSpan<minimumSourceSpan(speed)-1e-9||!Number.isSafeInteger(Math.floor(end))||end<=duration||byId.has(c.id))throw new Error('Invalid timeline interval or duplicate clip.');
    const segment={clipId:c.id,index:segments.length,sourceStart,sourceEnd,speed,projectStart:duration,projectEnd:end};
    segments.push(segment);byId.set(c.id,segment);duration=end;
  }
  return {segments,byId,duration};
}
export function locateTimelineTime(timeline,time){
  finite(time,0,timeline.duration,'project time');
  const {segments,duration}=timeline;if(!segments.length)return null;
  if(time===duration){const last=segments.at(-1);return {segment:last,sourceTime:last.sourceEnd};}
  let lo=0,hi=segments.length-1;
  while(lo<hi){const mid=Math.floor((lo+hi)/2);if(time<segments[mid].projectEnd)hi=mid;else lo=mid+1;}
  const segment=segments[lo];
  return {segment,sourceTime:Math.min(segment.sourceEnd,segment.sourceStart+Math.max(0,time-segment.projectStart)*segment.speed)};
}
// Snap to the nearest actual project cut, including the start/end. Binary
// search keeps this cheap during a pointer drag even for large projects.
// A null result distinctly means no eligible cut. Search only the bounded
// legal interval (and skip the active cut), not an O(n) list per pointer move.
export function snapTimelineBoundary62(t,time,tolerance,{exclude=null,min=-Number.MAX_SAFE_INTEGER,max=Number.MAX_SAFE_INTEGER}={}){
  finite(time,-Number.MAX_SAFE_INTEGER,Number.MAX_SAFE_INTEGER,'snap time');
  finite(tolerance,0,Number.MAX_SAFE_INTEGER,'snap tolerance');
  finite(min,-Number.MAX_SAFE_INTEGER,Number.MAX_SAFE_INTEGER,'snap minimum');
  finite(max,-Number.MAX_SAFE_INTEGER,Number.MAX_SAFE_INTEGER,'snap maximum');
  const n=t.segments.length;if(!n||min>max)return null;
  const boundary=i=>i===n?t.duration:t.segments[i].projectStart;
  const lower=x=>{let lo=0,hi=n+1;while(lo<hi){const mid=Math.floor((lo+hi)/2);if(boundary(mid)<x)lo=mid+1;else hi=mid;}return lo;};
  const first=lower(min),at=lower(Math.max(min,Math.min(max,time)));
  let best=null,distance=tolerance;
  // Only adjacent candidates are needed; the extra neighbor covers exclusion.
  for(let i=Math.max(first,at-2);i<=Math.min(n,at+1);i++){
    const cut=boundary(i),gap=Math.abs(cut-time);
    if(cut<min||cut>max||cut===exclude||gap>tolerance)continue;
    if(best===null||gap<distance||gap===distance&&cut<best){best=cut;distance=gap;}
  }
  return best;
}
export function snapTimelineTime(t,time,tolerance,exclude=null){
  return snapTimelineBoundary62(t,time,tolerance,{exclude})??time;
}
// Convert a project coordinate to the closest original insertion slot.
export function timelineDropIndex(t,time){
  if(typeof time!=='number'||!Number.isFinite(time))throw new Error('Invalid drop position.');
  if(!t.segments.length||time<=0)return 0;
  if(time>=t.duration)return t.segments.length;
  const s=locateTimelineTime(t,time).segment;
  return time-s.projectStart<s.projectEnd-time?s.index:s.index+1;
}
// Readable, bounded 1/2/5 ruler intervals with a minimum visual spacing.
export function timelineRulerTicks(duration,width){
  finite(duration,0,Number.MAX_SAFE_INTEGER,'ruler duration');
  finite(width,1,Number.MAX_SAFE_INTEGER,'ruler width');
  if(!duration)return {step:0,ticks:[0]};
  const target=Math.max(duration/128,duration*76/width);
  if(target<=0)return {step:duration,ticks:[0]};
  const power=10**Math.floor(Math.log10(target)),scaled=target/power;
  const step=(scaled<=1?1:scaled<=2?2:scaled<=5?5:10)*power;
  const ticks=[];
  for(let i=0;i<=128;i++){
    const time=i*step;if(time>duration)break;ticks.push(time);
  }
  return {step,ticks};
}
export function timelineRulerLabel(time,step){
  finite(time,0,Number.MAX_SAFE_INTEGER,'ruler time');
  finite(step,0,Number.MAX_VALUE,'ruler step');
  const precision=step>0&&step<1?Math.min(6,Math.max(0,Math.ceil(-Math.log10(step)))):0;
  if(time<60)return time.toFixed(precision)+'s';
  const hours=Math.floor(time/3600),minutes=Math.floor(time/60)%60,seconds=time%60;
  const sec=seconds.toFixed(precision).padStart(precision?3+precision:2,'0');
  return hours?hours+':'+String(minutes).padStart(2,'0')+':'+sec:minutes+':'+sec;
}
export const TIMELINE_THUMB_LIMIT=24;
// Sample one representative source frame per visible clip, not a filmstrip.
// Evenly sample dense views; prioritize the selected clip if it is visible.
export function timelineThumbnailPlan(t,from,to,selectedId=null){
  finite(from,0,t.duration,'visible start');finite(to,from,t.duration,'visible end');
  if(!t.segments.length)return [];
  const first=locateTimelineTime(t,from).segment.index,last=locateTimelineTime(t,to).segment.index;
  const count=last-first+1,limit=Math.min(count,TIMELINE_THUMB_LIMIT),selected=t.byId.get(selectedId);
  const indexes=new Set();
  if(selected&&selected.index>=first&&selected.index<=last)indexes.add(selected.index);
  for(let j=0;j<limit&&indexes.size<limit;j++)
    indexes.add(first+Math.round(j*(count-1)/Math.max(1,limit-1)));
  // A selected index can overlap an evenly sampled index; fill any gap.
  for(let i=first;indexes.size<limit;i++)indexes.add(i);
  return [...indexes].map(i=>{const s=t.segments[i];return {clipId:s.clipId,time:s.sourceStart+(s.sourceEnd-s.sourceStart)/2};});
}
// Which moments a wide clip shows along the timeline. Tiles keep the shape of
// the picture; with more tiles than moments, neighbours share one. The number
// of moments is bounded for the whole view, so many clips cost no more than one.
export function timelineStripPlan98(t,clipIds,width,height,ratios,limit=TIMELINE_THUMB_LIMIT){
  finite(width,1,1e6,'timeline width');finite(height,1,1e4,'timeline height');
  const wide=[];
  for(const id of clipIds){
    const s=t.byId.get(id),ratio=ratios(id);if(!s||!(ratio>0))continue;
    const w=(s.projectEnd-s.projectStart)/t.duration*width,tile=height*Math.min(2.4,Math.max(.5,ratio)),tiles=Math.min(400,Math.round(w/tile));
    if(tiles>=2)wide.push({s,w,tiles});
  }
  const each=Math.min(16,Math.floor(limit/Math.max(1,wide.length)));if(each<2)return [];
  return wide.map(({s,w,tiles})=>{const count=Math.min(tiles,each);return {clipId:s.clipId,width:w,tiles,times:Array.from({length:count},(v,i)=>s.sourceStart+(s.sourceEnd-s.sourceStart)*(i+.5)/count)};});
}
export function timelineTimeForClip(timeline,clipId,sourceTime){
  const segment=timeline.byId.get(clipId);if(!segment)throw new Error('Clip is not on the timeline.');
  if(!Number.isFinite(sourceTime))throw new Error('Invalid source time.');
  if(sourceTime<=segment.sourceStart)return segment.projectStart;
  if(sourceTime>=segment.sourceEnd)return segment.projectEnd;
  return Math.min(segment.projectEnd,segment.projectStart+(sourceTime-segment.sourceStart)/segment.speed);
}

// The history bound limits retained project metadata, not active clips or
// sources. All undo/redo states keep their source references until discarded.
export function appendHistory(history,cursor,next){
  if(!Array.isArray(history)||!Number.isInteger(cursor)||cursor<0||cursor>=history.length)
    throw new Error('Invalid edit history.');
  const states=[...history.slice(0,cursor+1),next].slice(-LIMITS.historyStates);
  return {history:states,cursor:states.length-1};
}
export function unreferencedSourceIds(history,sourceIds){
  const retained=new Set();
  for(const p of history){for(const c of p.clips){retained.add(c.source.id);for(const l of c.visualLayers??[])retained.add(l.source.id);}for(const t of p.audioTracks??[])retained.add(t.source.id);}
  return [...sourceIds].filter(id=>!retained.has(id));
}
export function gradeFilter(g) {
  const x=grade(g),f=v=>String(Math.round((1+v/100)*100)/100);
  // Do not invoke the browser's filter compositor for an identity operation.
  // Some accelerated video-to-canvas paths return transparent/black frames.
  if(!BASIC_KEYS.some(k=>x[k]!==0))return 'none';
  return 'brightness('+f(x.brightness)+') contrast('+f(x.contrast)+') saturate('+f(x.saturation)+')';
}
// Brightness, contrast and saturation for browsers whose canvas has no filter
// (Safari). Same formulas, order and 8-bit steps as the filter string above:
// https://www.w3.org/TR/filter-effects-1/
export function applyBasic92(pixels,g){
  if(!(pixels instanceof Uint8ClampedArray)||pixels.length%4)throw new Error('Invalid RGBA buffer.');
  const x=grade(g);if(!BASIC_KEYS.some(k=>x[k]!==0))return pixels;
  const step=v=>Math.round((1+v/100)*100)/100,bright=step(x.brightness),contrast=step(x.contrast),s=step(x.saturation);
  const lut=Uint8ClampedArray.from({length:256},(_,i)=>Math.floor((Math.min(255,Math.floor(i*bright))-127.5)*contrast+127.5)); // Chrome rounds down here
  for(let i=0;i<pixels.length;i+=4){
    if(!pixels[i+3])continue;
    const r=lut[pixels[i]],green=lut[pixels[i+1]],b=lut[pixels[i+2]];
    if(s===1){pixels[i]=r;pixels[i+1]=green;pixels[i+2]=b;continue;}
    const luma=(.213*r+.715*green+.072*b)*(1-s);
    pixels[i]=luma+r*s;pixels[i+1]=luma+green*s;pixels[i+2]=luma+b*s;
  }
  return pixels;
}
// Deterministic SDR 8-bit tone correction. All values are bounded and zero is
// byte-identical. No spatial smoothing, geometry changes, or face detection.
export function applyTone(pixels, g) {
  if (!(pixels instanceof Uint8ClampedArray) || pixels.length % 4) throw new Error('Invalid RGBA buffer.');
  const x=grade(g);
  if(!TONE_KEYS.some(k=>x[k]!==0))return pixels;
  const exposure=2**(x.exposure/50),n=pixels.length;
  const toLinear=v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4;
  const toSrgb=v=>v<=.0031308?12.92*v:1.055*v**(1/2.4)-.055;
  const lut=new Float64Array(256);for(let i=0;i<256;i++)lut[i]=255*toSrgb(Math.min(1,toLinear(i/255)*exposure));
  const shadows=x.shadows*.45,highlights=x.highlights*.45,whites=x.whites*.4,blacks=x.blacks*.4;
  const warm=x.warmth*.35,tint=x.tint*.25,vibrance=x.vibrance/100;
  // Both loops run for every pixel of every saved picture. Plain comparisons
  // take about half the time of Math.min and Math.max; the order of the sums
  // stays, so every byte stays (golden digests in the tests).
  // Exposure/vibrance-only edits have no tonal or chroma displacement: skip the
  // two lookup tables. The table already lies between 0 and 255.
  if(!shadows&&!highlights&&!whites&&!blacks&&!warm&&!tint){
    for(let i=0;i<n;i+=4){
      if(!pixels[i+3])continue;
      const r=lut[pixels[i]],green=lut[pixels[i+1]],b=lut[pixels[i+2]],luma=.2126*r+.7152*green+.0722*b;
      let strength=1+vibrance;
      if(vibrance>0){
        let hi=r,lo=r;if(green>hi)hi=green;else if(green<lo)lo=green;if(b>hi)hi=b;else if(b<lo)lo=b;
        strength=1+vibrance*(1-(hi?(hi-lo)/hi:0));
      }
      pixels[i]=luma+(r-luma)*strength;
      pixels[i+1]=luma+(green-luma)*strength;
      pixels[i+2]=luma+(b-luma)*strength;
    }
    return pixels;
  }
  // Precompute smooth tonal weights (linear interpolation below avoids a
  // banded 8-bit mask). The per-pixel path has no exponentiation.
  const tone=new Float64Array(257),chromaWeights=new Float64Array(257);
  for(let k=0;k<=256;k++){
    const y=k/256,z=1-y,y2=y*y,z2=z*z;
    tone[k]=shadows*4*y*z*z2+highlights*4*y*y2*z+whites*y2*y2+blacks*z2*z2;
    chromaWeights[k]=4*y*z;
  }
  const toRed=warm+tint*.5,toBlue=-warm+tint*.5;
  for(let i=0;i<n;i+=4){
    if(!pixels[i+3])continue;
    let r=lut[pixels[i]],green=lut[pixels[i+1]],b=lut[pixels[i+2]];
    const y=(.2126*r+.7152*green+.0722*b)*256/255;
    let bin=y|0;if(bin>255)bin=255;let fraction=y-bin;if(fraction>1)fraction=1;
    const delta=tone[bin]+(tone[bin+1]-tone[bin])*fraction;
    // Midtone-biased temperature/tint avoids tinting neutral end points.
    const chroma=chromaWeights[bin]+(chromaWeights[bin+1]-chromaWeights[bin])*fraction;
    r=r+delta+chroma*toRed;green=green+delta-chroma*tint;b=b+delta+chroma*toBlue;
    if(r<0)r=0;else if(r>255)r=255;
    if(green<0)green=0;else if(green>255)green=255;
    if(b<0)b=0;else if(b>255)b=255;
    const luma=.2126*r+.7152*green+.0722*b;
    let strength=1+vibrance;
    if(vibrance>0){
      let hi=r,lo=r;if(green>hi)hi=green;else if(green<lo)lo=green;if(b>hi)hi=b;else if(b<lo)lo=b;
      strength=1+vibrance*(1-(hi?(hi-lo)/hi:0));
    }
    // The array itself limits to 0-255 and rounds.
    pixels[i]=luma+(r-luma)*strength;
    pixels[i+1]=luma+(green-luma)*strength;
    pixels[i+2]=luma+(b-luma)*strength;
  }
  return pixels;
}
export function renderSize(w,h,max) {
  finite(w,2,LIMITS.maxEdge,'width');finite(h,2,LIMITS.maxEdge,'height');finite(max,2,LIMITS.maxEdge,'output size');
  const scale=Math.min(1,max/Math.max(w,h)),even=v=>Math.max(2,2*Math.floor(v*scale/2));
  return {width:even(w),height:even(h)};
}
// Keep source framing as the default (no added state, so exact-copy remains
// possible). Presets apply to the entire timeline and are reversible in history.
const FRAME_ASPECTS=Object.freeze({'16:9':[16,9],'9:16':[9,16],'1:1':[1,1],'4:5':[4,5]});
// W93: any other whole-number shape from 1:3 to 3:1, such as 3:2 or 21:9.
export function aspectPair93(aspect){
  if(typeof aspect!=='string')return null;if(Object.hasOwn(FRAME_ASPECTS,aspect))return FRAME_ASPECTS[aspect];
  const m=/^([1-9]\d?):([1-9]\d?)$/.exec(aspect);if(!m)return null;const w=Number(m[1]),h=Number(m[2]);
  return w<=32&&h<=32&&w<=3*h&&h<=3*w?[w,h]:null;
}
export function setProjectAspect(p,aspect){
  if(aspect!=='source'&&!aspectPair93(aspect))throw new Error('Invalid project aspect.');
  if(aspect==='source'){if(!Object.hasOwn(p,'aspect'))return p;const {aspect:_,...rest}=p;return rest;}
  if(p.aspect===aspect)return p;
  return {...p,aspect};
}
export function projectFrameSize(p,clip,max){
  if(!p.clips[0]?.source)throw new Error('Choose a clip first.');const anchor=clipSize93(p.clips[0]);
  const upscale=!!p.clips[0]?.effects42?.enhance?.upscale;
  if(!Object.hasOwn(p,'aspect')||p.aspect==='source')return upscale?upscaledFrameSize(anchor.width,anchor.height,max):renderSize(anchor.width,anchor.height,max);
  const pair=aspectPair93(p.aspect);if(!pair)throw new Error('Invalid project aspect.');
  const [w,h]=pair;
  finite(max,2,LIMITS.maxEdge,'output size');
  const unit=2*Math.max(w,h);
  if(max<unit)throw new Error('Output too small for selected aspect.');
  const scale=Math.max(1,Math.floor(Math.min(max,Math.max(anchor.width,anchor.height)*(upscale?2:1))/unit));
  return {width:2*w*scale,height:2*h*scale};
}
// Fit the decoded image without crop, distortion or upscaling. Round only to
// integer pixel placement; any unused output area remains black.
export function fitFrame(width,height,outWidth,outHeight){
  for(const value of [width,height,outWidth,outHeight]){finite(value,2,LIMITS.maxEdge,'frame dimension');if(!Number.isInteger(value))throw new Error('Invalid frame dimension.');}
  const ratio=Math.min(1,outWidth/width,outHeight/height);
  const w=Math.min(outWidth,Math.max(1,Math.round(width*ratio)));
  const h=Math.min(outHeight,Math.max(1,Math.round(height*ratio)));
  return {width:w,height:h,left:Math.floor((outWidth-w)/2),top:Math.floor((outHeight-h)/2)};
}

// W93 framing of one clip inside the project shape. A clip without the record
// fits whole with black around it, as before, so saved projects look the same.
//  fill: covers the shape, cut at the edges; x and y choose which part stays.
//  enlarge: whole picture, and a small one grows until it touches an edge pair.
//  blur: whole picture in front of a blurred copy that covers the shape.
//  crop: like fill, closer by zoom.
//  color, gradient: whole picture in front of one colour, or two from top to bottom.
const AROUND130=['blur','enlarge','color','gradient'];
// The preview, every export and the clip pictures use these same functions.
export const FRAMING93=Object.freeze(['fit','enlarge','fill','blur','crop','color','gradient']);
export function validateFraming93(c){
  if(!Object.hasOwn(c,'framing'))return null;
  const d=Object.getOwnPropertyDescriptor(c,'framing');if(!d?.enumerable||!Object.hasOwn(d,'value'))throw new Error('Invalid framing.');
  const v=d.value;if(!v||typeof v!=='object'||Array.isArray(v)||![Object.prototype,null].includes(Object.getPrototypeOf(v)))throw new Error('Invalid framing.');
  const keys=v.mode==='blur'||v.mode==='enlarge'?['mode']:v.mode==='fill'?['mode','x','y']:v.mode==='crop'?['mode','x','y','zoom']:v.mode==='color'?['mode','color']:v.mode==='gradient'?['mode','color','color2']:null;
  if(!keys||Reflect.ownKeys(v).length!==keys.length||!keys.every(k=>Object.hasOwn(v,k)))throw new Error('Invalid framing.');
  if(c.reframeKeys)throw new Error('Remove smart reframing before changing the framing.');
  for(const k of ['color','color2'])if(keys.includes(k)&&(typeof v[k]!=='string'||!/^#[0-9a-f]{6}$/i.test(v[k])))throw new Error('Invalid background colour.');
  return Object.freeze(Object.fromEntries(keys.map(k=>[k,k==='color'||k==='color2'?v[k]:k==='mode'?v.mode:k==='zoom'?finite(v.zoom,1,4,'framing zoom'):finite(v[k],0,1,'framing position')])));
}
// W93 rotate and flip. A clip without the record is upright, as before. Results
// that were measured on the picture (tracks, cutouts, smart crop) belong to the
// position they were measured in, so they and a turned clip exclude each other.
export function measuredPicture93(c){
  const e=c.effects42;
  return !!(c.reframeKeys||e&&(e.cutout||e.track||e.stabilize||e.repair||e.motionRestore?.followTrack||[...e.color49??[]].some(l=>l.mask?.points?.length)||/"(points|track)":[[{][^\]}]/.test(JSON.stringify(e.color50??null))));
}
export function validateOrient93(c){
  if(!Object.hasOwn(c,'orient'))return null;
  const d=Object.getOwnPropertyDescriptor(c,'orient');if(!d?.enumerable||!Object.hasOwn(d,'value')||d.value===undefined)throw new Error('Invalid clip rotation.');
  const v=checkOrient93(d.value);if(isUpright93(v))throw new Error('Invalid clip rotation.');
  if(measuredPicture93(c))throw new Error('Remove tracking, cutout and smart crop from this clip before turning it.');
  return v;
}
export function turnClip93(p,id,action){
  const i=locate(p,id),{orient:old,...rest}=p.clips[i],next=orient93(old,action);
  if(isUpright93(next)&&!old)return p;
  const clip=isUpright93(next)?rest:{...rest,orient:next};validateOrient93(clip);
  return {...p,clips:p.clips.map((c,j)=>j===i?clip:c)};
}
// W93 reverse. No browser can play a video backwards, so the clip gets a copy
// whose pictures and sound are stored in the opposite order. Everything after
// that sees a normal video. What is tied to a moment in the clip would end up
// on another picture, so it has to be added afterwards.
export function reverseProblem93(c){
  if(c.end-c.start<1)return 'Reversing needs at least 1 second.';
  if(c.end-c.start>60)return 'Reversing works for up to 60 seconds. Shorten or split the clip first.';
  if(c.advancedGrade)return 'Reset the advanced grade before reversing this clip.';
  if(c.textCues||c.visualLayers||c.motionKeys||c.audio?.keyframes?.length||measuredPicture93(c)||c.effects42?.color49||c.effects42?.color50)
    return 'Reverse the clip first, then add captions, overlays, zoom, tracking or sound changes over time.';
  return null;
}
// W117: a frozen picture is its own clip between the two halves of this one. It
// keeps the look and the frame. What moves over time has to come afterwards.
export const FREEZE117=Object.freeze({fileSeconds:10,photoSeconds:3});
export function freezeProblem117(p,id,time){
  const c=p.clips[locate(p,id)],min=minimumSourceSpan(clipSpeed(c));
  if(c.end-c.start<2*min)return 'This clip is too short for a frozen picture.';
  if(p.clips.length>30)return 'A project can hold 32 clips. Remove one first.';
  if(c.rampStep)return 'Freeze the picture first, then add the speed ramp.';
  if(c.textCues||c.visualLayers||c.motionKeys||measuredPicture93(c))return 'Freeze the picture first, then add captions, overlays, zoom, masks or tracking.';
  const at=freezeAt117(p,id,time);
  if(trackList(p).some(t=>t.kind==='detached'&&t.offset<at.project-1e-6&&t.offset+audioTrackDuration(t)>at.project+1e-6))return 'Sound that was detached from a video plays here. Freeze the picture first, then detach the sound.';
  return null;
}
// Near the start the first part keeps its shortest length; near the end the
// picture follows the clip.
export function freezeAt117(p,id,time){
  const c=p.clips[locate(p,id)],speed=clipSpeed(c),min=minimumSourceSpan(speed),s=buildTimeline(p).byId.get(id),t=finite(time,0,Number.MAX_SAFE_INTEGER,'freeze time');
  const after=c.end-t<min,source=after?c.end:Math.max(c.start+min,t);
  return {after,source,picture:Math.min(source,c.end),project:s.projectStart+(source-c.start)/speed};
}
export function insertFreeze117(p,id,time,source,stillId,splitId,seconds){
  const problem=freezeProblem117(p,id,time);if(problem)throw new Error(problem);
  const at=freezeAt117(p,id,time),meta=validateSource(source),length=finite(seconds,.1,meta.duration,'freeze length');identifier(stillId);
  if(stillId===splitId||p.clips.some(c=>c.id===stillId)||trackList(p).some(t=>t.id===stillId))throw new Error('Duplicate clip ID.');
  let next=at.after?p:splitClip(p,id,at.source,splitId);const i=locate(next,id),c=next.clips[i];
  const still={id:stillId,source:meta,start:0,end:length,grade:{...c.grade},volume:1,title:c.title};
  for(const k of ['advancedGrade','framing','orient','effects42','effect123'])if(Object.hasOwn(c,k))still[k]=structuredClone(c[k]);
  let first=c;const fade=c.visualEffects?.fadeOut??0;
  if(at.after&&fade){first=setVisualEffects({...c},{...clipVisualEffects(c),fadeOut:0});Object.assign(still,setVisualEffects({...still},{fadeIn:0,fadeOut:Math.min(fade,length/2),dissolve:0}));}
  next={...next,clips:[...next.clips.slice(0,i),first,still,...next.clips.slice(i+1)]};
  // Detached speech belongs to its picture and moves along; added music plays on.
  if(p.audioTracks)next.audioTracks=trackList(next).map(t=>t.kind==='detached'&&t.offset>=at.project-1e-6?{...t,offset:t.offset+length}:t);
  buildTimeline(next);return validateTextProject(next);
}
export function reversePlan93(c,fps,profile='uhd'){
  const problem=reverseProblem93(c);if(problem)throw new Error(problem);
  const p={clips:[{id:c.id,source:c.source,start:c.start,end:c.end,grade:{...NEUTRAL},volume:1,title:''}]},base=experimentalSequenceExportPlan(p),audioBitrate=192000;
  // Better than an export, because this copy is encoded once more later.
  const room=EXPORT51_LIMITS.queueBytes*.85*8/base.duration-audioBitrate,bitrate=Math.round(Math.max(500000,Math.min(EXPORT51_LIMITS.maxBitrate,EXPORT51_PROFILES[profile].bitrate*1.5*extra125(fps),room)));
  const plan=advancedExportPlan51(p,base,exportSettings51({profile,format:'auto',fps,bitrate,audioBitrate,mode:'encode',encoder:'auto'}));
  return {...plan,offline52:true,offlineAudio53:true,blockAudio88:true,hardware52:'no-preference',reverse93:true,audioMix:[{id:c.id,source:c.source,start:c.start,end:c.end,offset:0,speed:1,volume:1,audio:NEUTRAL_AUDIO,nativeClip:true}],headroom:1};
}
// The copy takes the clip's place; its own settings stay.
export function useReversed93(p,id,source){
  const i=locate(p,id),c=p.clips[i],problem=reverseProblem93(c);if(problem)throw new Error(problem);
  // A copy that lost its end would shorten the project and move everything after it.
  if(source.duration<c.end-c.start-.1)throw new Error('The reversed copy came out too short. Nothing was changed.');
  const next={...c,source:validateSource(source),start:0,end:Math.min(source.duration,c.end-c.start)};
  return {...p,clips:p.clips.map((x,j)=>j===i?next:x)};
}
// The size a clip is seen in: its own, or on its side.
export function clipSize93(c){return orientedSize93(c.source.width,c.source.height,c.orient);}
export function setFraming93(p,ids,framing){
  const wanted=new Set(Array.isArray(ids)?ids:[ids]);for(const id of wanted)locate(p,id);
  const clips=p.clips.map(c=>{
    if(!wanted.has(c.id))return c;const {framing:old,...rest}=c;
    if(!framing||framing.mode==='fit')return old?rest:c;
    const next={...rest,framing};next.framing=validateFraming93(next);
    return JSON.stringify(old)===JSON.stringify(next.framing)?c:next;
  });
  return clips.every((c,i)=>c===p.clips[i])?p:{...p,clips};
}
function coverRect93(w,h,outW,outH,{x=.5,y=.5,zoom=1}={}){
  const ratio=outW/outH,width=Math.min(w,h*ratio)/zoom,height=Math.min(h,w/ratio)/zoom;
  return {x:(w-width)*x,y:(h-height)*y,width,height};
}
// Where the picture lands in the output, without knowing the moment in time.
// A small clip is never enlarged, so its share of the picture depends on the
// size of the saved file. The preview is drawn at other sizes: inside this
// call every clip is placed as in a file of that size, then scaled.
let fileFrame93=null;
export function asInFile93(frame,draw){
  const before=fileFrame93;fileFrame93=frame?.width>0&&frame?.height>0?frame:null;
  try{return draw();}finally{fileFrame93=before;}
}
// The size a file of this project would have with this export choice.
export function fileSize93(p,profile='standard'){
  const wanted=EXPORT51_PROFILES[profile]?.edge??EXPORT51_PROFILES.standard.edge,edge=Math.min(wanted,exportFrameLimit51(p.clips)),size=projectFrameSize(p,p.clips[0],edge),area=size.width*size.height;
  return area>EXPORT51_LIMITS.maxPixels?projectFrameSize(p,p.clips[0],Math.floor(Math.max(size.width,size.height)*Math.sqrt(EXPORT51_LIMITS.maxPixels/area))):size;
}
function fitAsInFile93(w,h,outW,outH,most){
  const share=Math.min(1,most/Math.min(fileFrame93.width/w,fileFrame93.height/h)),scale=Math.min(outW/w,outH/h)*share;
  const width=Math.min(outW,Math.max(1,Math.round(w*scale))),height=Math.min(outH,Math.max(1,Math.round(h*scale)));
  return {width,height,left:Math.floor((outW-width)/2),top:Math.floor((outH-height)/2)};
}
export function clipFit93(c,w,h,outW,outH){
  if(c.reframeKeys||c.framing?.mode==='fill'||c.framing?.mode==='crop')return {width:outW,height:outH,left:0,top:0};
  // A blurred surround leaves no reason to keep a small clip small.
  if(AROUND130.includes(c.framing?.mode)){const scale=Math.min(outW/w,outH/h),width=Math.min(outW,Math.max(1,Math.round(w*scale))),height=Math.min(outH,Math.max(1,Math.round(h*scale)));return {width,height,left:Math.floor((outW-width)/2),top:Math.floor((outH-height)/2)};}
  if(fileFrame93)return fitAsInFile93(w,h,outW,outH,c.effects42?.enhance?.upscale?2:1);
  return c.effects42?.enhance?.upscale?fitFrameUpscale(w,h,outW,outH):fitFrame(w,h,outW,outH);
}
// Which part of the source is shown at this moment.
export function clipCrop93(c,time,w,h,outW,outH){
  if(c.reframeKeys)return smartCropRect(c,time,w,h,outW,outH);
  const base=c.framing&&!AROUND130.includes(c.framing.mode)?coverRect93(w,h,outW,outH,c.framing):{x:0,y:0,width:w,height:h};
  if(!c.motionKeys)return base;
  const inner=motionCrop(c,time,base.width,base.height);
  return {x:base.x+inner.x,y:base.y+inner.y,width:inner.width,height:inner.height};
}
export function backdropRect93(c,w,h,outW,outH){
  return c.framing?.mode==='blur'?coverRect93(w,h,outW,outH):null;
}

// Exact equality is intentional: never silently save the original when a trim,
// title, audio, colour, tone or sequence edit is present.
export function originalCopyPlan(p) {
  if(!Array.isArray(p?.clips)||p.clips.length!==1||Reflect.ownKeys(p).some(k=>!['clips','mediaBins'].includes(k))||
     !Object.prototype.hasOwnProperty.call(p,'clips'))return null;
  try{
    validateExportBins65(p);const c=p.clips[0],source=validateSource(c.source);
    const clipKeys=['id','source','start','end','grade','volume','title'];
    if(Object.hasOwn(c,'advancedGrade')||'advancedGrade' in c||Reflect.ownKeys(c).length!==clipKeys.length||!clipKeys.every(k=>Object.prototype.hasOwnProperty.call(c,k))||
       c.start!==0||c.end!==source.duration||c.volume!==1||c.title!==''||
       !c.grade||Object.keys(c.grade).length!==Object.keys(NEUTRAL).length||
       !Object.keys(NEUTRAL).every(k=>Object.prototype.hasOwnProperty.call(c.grade,k)&&c.grade[k]===0))return null;
    identifier(c.id);
    return {source,filename:'sarah-video-original.'+EXTENSIONS[source.type]};
  }catch{return null;}
}
// Blob composition copies the original byte stream, without decoding,
// resizing, re-encoding or removing metadata.
export function originalCopyFile(p,file){
  const plan=originalCopyPlan(p);
  if(!plan||!(file instanceof File)||file.size!==plan.source.size||
     mediaFileType(file)!==plan.source.type)throw new Error('The unchanged source could not be verified.');
  return new File([file],plan.filename,{type:plan.source.type,lastModified:file.lastModified});
}
// Validated, detached sequence render contract for a future continuous A/V
// recorder. This does not enable multi-clip export: that remains runtime-gated.
export function sequenceExportPlan(p) {
  if(hasAudioEdits(p))throw new Error('Audio edits are preview-only until audio rendering is verified.');
  return validatedSequencePlan(p,false);
}
// Internal speed-aware render contract, never selected by public exportPlan.
// Rate and audio fidelity still require actual browser/device acceptance.
export function sequenceRenderPlan(p) {
  return validatedSequencePlan(p,true);
}
// Light sliders and advanced colours are calculated point by point. A recording runs against the
// clock and would lose pictures, so such a project is only rendered exactly.
function light95(clips){return clips.some(c=>c.advancedGrade||TONE_KEYS.some(k=>c.grade[k]))?{light95:true}:{};}
function validatedSequencePlan(p,allowSpeed,maxSeconds=LIMITS.exportSeconds) {
  if(!Array.isArray(p?.clips)||!p.clips.length||Reflect.ownKeys(p).some(k=>!['clips','aspect','mediaBins'].includes(k)))
    throw new Error('Invalid project for export.');
  validateExportBins65(p);
  const knownClipKeys=['id','source','start','end','grade','volume','title'];
  validateTextProject(p);const sourceMetadata=new Map();if(p.clips.some(c=>c?.visualLayers))visualLayerSources(p);
  const clips=p.clips.map(c=>{
    const hasSpeed=c&&Object.hasOwn(c,'speed');
    if(hasSpeed&&!allowSpeed)throw new Error('Speed-adjusted export is held until playback and audio quality are verified.');
    // Refuses a broken record before anything is drawn with it.
    if(c&&(Object.hasOwn(c,'advancedGrade')||'advancedGrade' in c))clipAdvancedGrade(c);
    if(!c||Reflect.ownKeys(c).length!==knownClipKeys.length+(hasSpeed?1:0)+['advancedGrade','visualLayers','visualEffects','motionKeys','rampStep','textCues','reframeKeys','framing','orient','effects42','effect123'].filter(k=>Object.hasOwn(c,k)).length||!knownClipKeys.every(k=>Object.hasOwn(c,k)))
      throw new Error('Unsupported clip edits.');
    identifier(c.id);const source=validateSource(c.source);
    const signature=JSON.stringify(source);
    if(sourceMetadata.has(source.id)&&sourceMetadata.get(source.id)!==signature)
      throw new Error('Conflicting source metadata.');
    sourceMetadata.set(source.id,signature);
    if(!c.grade||Object.keys(c.grade).length!==Object.keys(NEUTRAL).length||
       !Object.keys(NEUTRAL).every(k=>Object.hasOwn(c.grade,k)))throw new Error('Unsupported clip grade.');
    const adjustments=Object.fromEntries(Object.keys(NEUTRAL).map(k=>[k,finite(c.grade[k],-100,100,k)]));
    const volume=finite(c.volume,0,1,'volume');
    if(typeof c.title!=='string'||c.title.length>120)throw new Error('Invalid title.');
    const speed=clipSpeed(c);if(Object.hasOwn(c,'rampStep')&&c.rampStep!==true)throw new Error('Invalid speed ramp marker.');
    return {id:c.id,source,start:c.start,end:c.end,grade:adjustments,volume,title:c.title,...(speed===1?{}:{speed}),...(Object.hasOwn(c,'advancedGrade')?{advancedGrade:clipAdvancedGrade(c)}:{}),...(Object.hasOwn(c,'visualLayers')?{visualLayers:validateVisualLayers(c)}:{}),...(c.textCues?{textCues:validateTextCues(c)}:{}),...(Object.hasOwn(c,'visualEffects')?{visualEffects:clipVisualEffects(c)}:{}),...(Object.hasOwn(c,'motionKeys')?{motionKeys:validateMotionKeys(c)}:{}),...(Object.hasOwn(c,'reframeKeys')?{reframeKeys:validateReframeKeys(c)}:{}),...(Object.hasOwn(c,'framing')?{framing:validateFraming93(c)}:{}),...(Object.hasOwn(c,'orient')?{orient:validateOrient93(c)}:{}),...(Object.hasOwn(c,'effects42')?{effects42:validateClipTools(c)}:{}),...(Object.hasOwn(c,'effect123')?{effect123:validateEffect123(c)}:{}),...(c.rampStep?{rampStep:true}:{})};
  });
  const snapshot={...p,clips},timeline=buildTimeline(snapshot);
  const duration=finite(timeline.duration,1,maxSeconds,'export duration (1–'+maxSeconds+'s)');
  const {width,height}=projectFrameSize(snapshot,clips[0],1280);
  return {duration,width,height,...light95(clips),segments:timeline.segments.map((segment,i)=>({
    ...segment,clip:clips[i],fit:clipFit93(clips[i],clipSize93(clips[i]).width,clipSize93(clips[i]).height,width,height)
  }))};
}
export function exportPlan(p) {
  if(hasAudioEdits(p))throw new Error('Audio edits are preview-only until audio rendering is verified.');
  if(p.clips.length!==1) throw new Error('This build exports one clip. Multi-clip export is not ready.');
  const {duration,width,height,segments}=sequenceExportPlan(p);
  return {clip:segments[0].clip,duration,width,height,...light95([segments[0].clip])};
}
export function pickMime(supported) {
  for(const mime of ['video/mp4','video/mp4;codecs=avc1.42001F,mp4a.40.2','video/webm;codecs=vp8,opus','video/webm'])
    try{if(supported(mime))return mime;}catch{}
  return null;
}

// W33: bounded experimental sequence rendering, with a single pre-mixed
// timeline for audio edits. The legacy public gate remains unchanged.
export const AUDIO_EXPORT_LIMITS=Object.freeze({sources:8,voices:8,segments:32,entries:64,bytes:24*1024*1024,sourceBytes:12*1024*1024,sourceSeconds:60,totalSeconds:120,sampleRate:44100});
export function audioMixHeadroom(entries,duration,panAware=true){
  const edges=[];
  for(const t of entries){
    if(t.audio.muted||!t.volume||t.offset>=duration)continue;
    // A stereo panner can sum the two input channels toward one side.
    // Budget its worst-case channel peak (mono is conservatively included).
    const weight=panAware?1+Math.sin(Math.abs(audioPan(t.audio))*Math.PI/2):1;
    edges.push([t.offset,weight],[Math.min(duration,t.offset+audioTrackDuration(t)),-weight]);
  }
  edges.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
  let count=0,max=1;
  for(const [,delta] of edges){count+=delta;max=Math.max(max,count);}
  return max;
}
export function projectAudioHeadroom(p,timeline=buildTimeline(p)){
  const entries=timeline.segments.map(s=>({...p.clips[s.index],offset:s.projectStart,audio:clipAudioState(p.clips[s.index])}));
  return audioMixHeadroom([...entries,...trackList(p)],timeline.duration);
}
export function experimentalSequenceExportPlan(p){
  const plan=sequenceExportPlan(p);
  if(plan.segments.length>AUDIO_EXPORT_LIMITS.segments)throw new Error('Export supports up to 32 video clips.');
  return plan;
}
export function experimentalRampExportPlan(p){
  if(!p.clips.some(c=>c.rampStep)||hasAudioEdits(p))throw new Error('Stepped ramp export requires no audio edits.');
  const plan=sequenceRenderPlan(p);if(plan.segments.length>AUDIO_EXPORT_LIMITS.segments)throw new Error('Export supports up to 32 video clips.');
  return {...plan,exactOnly92:true};
}
// An ordinary song is longer than the 60 seconds above. The exact renderer reads
// a video's own sound in blocks, at any size, and decodes added files one after
// another, keeping only the part that is used. heardSeconds bounds those parts.
export const SONG114_LIMITS=Object.freeze({sourceBytes:50*1024*1024,sourceSeconds:420,heardSeconds:480});
export function audioExportPlan(p){return mixedAudioPlan(p,false);}
// Added or edited sound beyond the limits of a live recording. A plan from here
// must never be recorded live.
export function songExportPlan114(p){return {...mixedAudioPlan(p,true,LIMITS.exportSeconds,true),exactOnly92:true};}
function mixedAudioPlan(p,allowSpeed,maxSeconds=LIMITS.exportSeconds,wide=false){
  if(!hasAudioEdits(p)||!p.clips.length)throw new Error('Choose a video project with audio edits.');
  if(Reflect.ownKeys(p).some(k=>!['clips','aspect','audioTracks','mediaBins'].includes(k)))throw new Error('Unsupported project edits.');
  validateExportBins65(p);
  if(p.clips.some(c=>c.visualLayers))visualLayerSources(p);
  // All bins were validated against the complete project above. Audio bins
  // do not belong in this intermediate video-only sequence.
  const clean=p.clips.map(({audio,...clip})=>clip);
  const video={clips:clean,...(Object.hasOwn(p,'aspect')?{aspect:p.aspect}:{})},plan=validatedSequencePlan(video,allowSpeed,maxSeconds);
  if(plan.segments.length>AUDIO_EXPORT_LIMITS.segments)throw new Error('Export supports up to 32 video clips.');
  const segments=plan.segments.map((s,i)=>({...s,clip:{...s.clip,...(Object.hasOwn(p.clips[i],'audio')?{audio:clipAudioState(p.clips[i])}:{})}}));
  const entries=segments.map(s=>({id:s.clip.id,source:s.clip.source,start:s.clip.start,end:s.clip.end,offset:s.projectStart,speed:s.speed,volume:s.clip.volume,audio:clipAudioState(s.clip),nativeClip:true}));
  const ids=new Set(entries.map(t=>t.id)),metadata=new Map(entries.map(t=>[t.source.id,JSON.stringify(t.source)]));
  if(ids.size!==segments.length)throw new Error('Duplicate clip ID.');
  for(const raw of trackList(p)){
    if(!raw||Reflect.ownKeys(raw).some(k=>!['id','kind','source','start','end','offset','speed','volume','audio','originClipId'].includes(k)))throw new Error('Unsupported track edits.');
    const t=validateAudioTrack(raw),signature=JSON.stringify(t.source);
    if(ids.has(t.id)||metadata.has(t.source.id)&&metadata.get(t.source.id)!==signature)throw new Error('Conflicting audio source or track ID.');
    ids.add(t.id);metadata.set(t.source.id,signature);
    if(t.offset>=plan.duration||t.audio.muted||!t.volume)continue;
    if(t.speed!==1&&!allowSpeed)throw new Error('Speed-adjusted audio export is not supported.');
    entries.push(t);
  }
  const audible=entries.filter(t=>!t.audio.muted&&t.volume>0);
  // Native clip audio is already decoded by the video element (including
  // silent footage). Only independent/detached audio needs whole-file decode.
  const unique=new Map(audible.filter(t=>!t.nativeClip).map(t=>[t.source.id,t.source]));
  let bytes=0,seconds=0;
  if(wide){
    for(const t of audible)if(t.kind==='audio'&&(t.source.size>SONG114_LIMITS.sourceBytes||t.source.duration>SONG114_LIMITS.sourceSeconds))throw new Error('Added sound file is over 7 minutes or 50 MB.');
    const heard=audible.filter(t=>!t.nativeClip).reduce((n,t)=>n+Math.min(audioTrackDuration(t),plan.duration-t.offset),0);
    if(heard>(plan.duration>180?720:SONG114_LIMITS.heardSeconds))throw new Error('Audio export exceeds the bounded mix budget.');
  }else for(const source of unique.values()){
    bytes+=source.size;seconds+=source.duration;
    if(source.size>AUDIO_EXPORT_LIMITS.sourceBytes||source.duration>AUDIO_EXPORT_LIMITS.sourceSeconds)throw new Error('Audio export source exceeds 12 MiB or 60 seconds.');
  }
  const headroom=audioMixHeadroom(audible,plan.duration);
  if(unique.size>AUDIO_EXPORT_LIMITS.sources||audible.length>AUDIO_EXPORT_LIMITS.entries||audioMixHeadroom(audible,plan.duration,false)>AUDIO_EXPORT_LIMITS.voices||bytes>AUDIO_EXPORT_LIMITS.bytes||seconds>AUDIO_EXPORT_LIMITS.totalSeconds)throw new Error('Audio export exceeds the bounded mix budget.');
  return {...plan,segments,...(segments.length===1?{clip:segments[0].clip}:{}),audioMix:audible,headroom};
}
// W53: offline decoding includes native footage as well as detached tracks.
// Keep the same mix and envelope rules, but count all decoded sources.
export function offlineAudioPlan53(p){
  const plan=audioExportPlan(hasAudioEdits(p)?p:{...p,audioTracks:[]});
  const unique=new Map(plan.audioMix.map(t=>[t.source.id,t.source]));
  let bytes=0,seconds=0;
  for(const source of unique.values()){
    bytes+=source.size;seconds+=source.duration;
    if(source.size>AUDIO_EXPORT_LIMITS.sourceBytes||source.duration>AUDIO_EXPORT_LIMITS.sourceSeconds)
      throw new Error('Offline audio source exceeds 12 MiB or 60 seconds.');
  }
  if(unique.size>AUDIO_EXPORT_LIMITS.sources||bytes>AUDIO_EXPORT_LIMITS.bytes||seconds>AUDIO_EXPORT_LIMITS.totalSeconds)
    throw new Error('Offline audio exceeds the bounded decode budget.');
  return plan;
}
// Piecewise-linear envelope, including the crossing when fades overlap.
export function audioExportEnvelope(track,projectDuration){
  const duration=audioTrackDuration(track),length=Math.min(duration,projectDuration-track.offset);
  if(length<=0)return [];
  const {fadeIn,fadeOut}=track.audio,points=[0,length,fadeIn,duration-fadeOut];
  if(fadeIn&&fadeOut){
    // Find the crossing of unlike monotonic fade curves, so no interpolation
    // bridges the minimum-envelope cusp. Equal curves retain the exact cut.
    if((track.audio.fadeInCurve??'linear')===(track.audio.fadeOutCurve??'linear'))points.push(duration*(fadeIn/(fadeIn+fadeOut)));
    else{
      let lo=0,hi=duration;
      for(let i=0;i<48;i++){const m=(lo+hi)/2;
        if(fadeFactor(m/fadeIn,track.audio.fadeInCurve)<fadeFactor((duration-m)/fadeOut,track.audio.fadeOutCurve))lo=m;else hi=m;
      }
      points.push((lo+hi)/2);
    }
  }
  // Bound roughly 64 linear ramps per nonlinear fade, including clipped
  // regions. Linear legacy envelopes retain the existing exact points.
  const sample=(start,end)=>{if(end>start)for(let i=1;i<64;i++)points.push(start+(end-start)*i/64);};
  if(track.audio.fadeInCurve==='equal-power'&&fadeIn)sample(0,Math.min(length,fadeIn));
  if(track.audio.fadeOutCurve==='equal-power'&&fadeOut)sample(Math.max(0,duration-fadeOut),length);
  return [...new Set(points.filter(x=>x>=0&&x<=length))].sort((a,b)=>a-b).map(time=>({
    time:track.offset+time,gain:track.audio.muted?0:track.volume*fadeGain(track.audio,time,duration)
  }));
}
// Snap either edge, then clamp the start to the visible video timeline.
export function audioDragOffset(timeline,track,raw,tolerance){
  finite(raw,-Number.MAX_SAFE_INTEGER,Number.MAX_SAFE_INTEGER,'audio position');
  finite(tolerance,0,Number.MAX_SAFE_INTEGER,'snap tolerance');
  const max=Math.max(0,timeline.duration-LIMITS.minClip),start=Math.max(0,Math.min(max,raw)),span=audioTrackDuration(track);
  if(!tolerance)return start;
  const a=snapTimelineBoundary62(timeline,start,tolerance,{min:0,max});
  const edge=span<=timeline.duration&&start+span<=Number.MAX_SAFE_INTEGER?snapTimelineBoundary62(timeline,start+span,tolerance,{min:span,max:Math.min(timeline.duration,span+max)}):null;
  const candidates=[...(a===null?[]:[a]),...(edge===null?[]:[edge-span])].filter(x=>x>=0&&x<=max&&Math.abs(x-start)<=tolerance);
  return candidates.sort((x,y)=>Math.abs(x-start)-Math.abs(y-start)||x-y)[0]??start;
}

// Separate gain stages for fades and source-time volume keyframes preserve
// the exact product of two independently linear envelopes during export.
export function audioKeyframeEnvelope(track,projectDuration){
  const length=Math.min(audioTrackDuration(track),projectDuration-track.offset);
  if(length<=0||!track.audio.keyframes?.length)return [];
  const speed=clipSpeed(track),end=track.start+length*speed,keys=track.audio.keyframes;
  const times=[track.start,...keys.filter(k=>k.time>track.start&&k.time<end).map(k=>k.time),end];
  return times.map(time=>({time:track.offset+(time-track.start)/speed,gain:keyframeGainAt(keys,time)}));
}
// A left trim moves the project offset with its source in-point; the other
// edge remains fixed. Right trims leave the start unchanged. No video ripple.
export function audioTrimPatch(timeline,track,edge,delta,tolerance=0){
  finite(delta,-Number.MAX_SAFE_INTEGER,Number.MAX_SAFE_INTEGER,'trim delta');
  finite(tolerance,0,Number.MAX_SAFE_INTEGER,'snap tolerance');
  if(!['start','end'].includes(edge))throw new Error('Invalid audio trim edge.');
  const speed=clipSpeed(track),min=minimumSourceSpan(speed),duration=audioTrackDuration(track);
  const boundary=edge==='start'?track.offset:track.offset+duration;
  const low=edge==='start'?Math.max(-track.offset,-track.start/speed):(track.start+min-track.end)/speed;
  const high=edge==='start'?Math.min((track.end-min-track.start)/speed,Math.max(0,timeline.duration-track.offset-LIMITS.minClip)):Math.min((track.source.duration-track.end)/speed,Math.max(0,timeline.duration-boundary));
  const clamp=x=>Math.max(low,Math.min(high,x));
  let change=clamp(delta);
  if(tolerance){
    const target=snapTimelineBoundary62(timeline,boundary+change,tolerance,{min:Math.max(0,boundary+low),max:Math.min(timeline.duration,boundary+high)});
    if(target!==null)change=clamp(target-boundary);
  }
  if(Math.abs(change)<1e-12)return edge==='start'?{start:track.start,offset:track.offset}:{end:track.end};
  if(edge==='start'){
    const start=Math.max(0,Math.min(track.end-min,track.start+change*speed));
    return {start,offset:Math.max(0,track.offset+(start-track.start)/speed)};
  }
  return {end:Math.min(track.source.duration,Math.max(track.start+min,track.end+change*speed))};
}
// Linear audio-only crossfade: align incoming start to outgoing end minus
// overlap. Existing source trims, volume and source-time automation survive.
export function crossfadeAudioTracks(p,outgoingId,incomingId,seconds,curve='linear'){
  fadeCurve(curve);
  const tracks=trackList(p),a=tracks.find(t=>t.id===outgoingId),b=tracks.find(t=>t.id===incomingId);
  if(!a||!b||a===b)throw new Error('Choose two different audio tracks.');
  finite(seconds,LIMITS.minClip,Math.min(audioTrackDuration(a),audioTrackDuration(b)),'crossfade duration');
  const offset=a.offset+audioTrackDuration(a)-seconds;
  if(offset+seconds>buildTimeline(p).duration+1e-9)throw new Error('Crossfade must fit inside the video timeline.');
  return editIndependentAudio(editIndependentAudio(p,a.id,{audio:{fadeOut:seconds,fadeOutCurve:curve}}),b.id,{offset,audio:{fadeIn:seconds,fadeInCurve:curve}});
}
export function waveformSlicePeaks(cached,start,end,bins){
  if(!Number.isFinite(start)||!Number.isFinite(end)||start<0||end<start||!cached?.peaks?.length||!Number.isFinite(cached.duration)||cached.duration<=0||!Number.isInteger(bins)||bins<1||bins>1024)throw new Error('Invalid cached waveform.');
  const result=new Float32Array(bins),n=cached.peaks.length;
  for(let i=0;i<bins;i++){
    const a=start+(end-start)*i/bins,b=start+(end-start)*(i+1)/bins;
    if(end===start||a>=cached.duration||b<=0)continue;
    const first=Math.max(0,Math.min(n-1,Math.floor(a/cached.duration*n))),last=Math.min(n,Math.max(first+1,Math.ceil(b/cached.duration*n)));
    for(let j=first;j<last;j++)result[i]=Math.max(result[i],cached.peaks[j]);
  }
  return result;
}

// The loudest sample of each millisecond, in the shape of a decoded buffer: all
// that a waveform or a peak measurement needs, without keeping a whole song.
export function soundEnvelope114(seconds){
  const rate=1000,step=48,length=Math.max(1,Math.ceil(finite(seconds,.001,SONG114_LIMITS.sourceSeconds+1,'sound length')*rate)),peaks=new Float32Array(length);
  return {
    // Samples at 48 kHz, starting at sample `at`.
    add(at,channels){for(const samples of channels)for(let i=0;i<samples.length;i++){
      const v=Math.abs(samples[i]);if(!Number.isFinite(v))throw new Error('Invalid audio samples.');
      const k=Math.floor((at+i)/step);if(k<length&&v>peaks[k])peaks[k]=v;}},
    buffer:{numberOfChannels:1,sampleRate:rate,length,duration:length/rate,getChannelData:()=>peaks}
  };
}

// Direct graph edits preserve source-time keyframes outside the visible trim.
export function moveAudioKeyframe(track,oldTime,time,gain){
  finite(time,track.start,track.end,'keyframe time');
  finite(gain,0,1,'keyframe gain');
  const keys=track.audio?.keyframes??[];
  if(oldTime!==null&&!keys.some(k=>k.time===oldTime))throw new Error('Keyframe is no longer present.');
  if(oldTime!==null&&oldTime!==time&&keys.some(k=>k.time===time))throw new Error('Another keyframe already uses that time.');
  const next=keys.filter(k=>k.time!==oldTime&&k.time!==time).concat({time,gain}).sort((a,b)=>a.time-b.time);
  if(next.length>AUDIO_KEYFRAME_LIMIT)throw new Error('Up to 32 volume keyframes per clip or track.');
  return next;
}
export function duplicateIndependentAudio(p,id,newId,offset){
  const track=trackList(p).find(t=>t.id===id);
  if(!track)throw new Error('Choose an audio track.');
  const start=offset??track.offset+audioTrackDuration(track);
  if(start>=buildTimeline(p).duration)throw new Error('No room after this track. Trim it or extend the video first.');
  return addAudioTrack(p,{...track,id:newId,offset:start});
}

// W38: source-time text cues, shared by preview, recorder and sidecar files.
export const TEXT_LIMITS=Object.freeze({perClip:128,project:1000,characters:320,bytes:262144,simultaneous:4,wordsPerCue:128,wordsPerProject:8000});
export const TEXT_DEFAULT_STYLE=Object.freeze({font:'sans',size:5,color:'#ffffff',background:'#000000',backgroundOpacity:.72,bold:true,align:'center',position:'bottom',animation:'none'});
function textRecord(value,keys,optional=[]){
  if(!value||typeof value!=='object'||![Object.prototype,null].includes(Object.getPrototypeOf(value))||!keys.every(k=>Object.hasOwn(value,k))||Reflect.ownKeys(value).some(k=>![...keys,...optional].includes(k)))throw new Error('Invalid text cue fields.');
  for(const k of Reflect.ownKeys(value)){const d=Object.getOwnPropertyDescriptor(value,k);if(!d?.enumerable||!Object.hasOwn(d,'value'))throw new Error('Invalid text cue fields.');}
}
function textArray(value,max){
  if(!Array.isArray(value)||Object.getPrototypeOf(value)!==Array.prototype||!value.length||value.length>max||Reflect.ownKeys(value).length!==value.length+1)throw new Error('Invalid text cue list.');
  return Array.from({length:value.length},(_,i)=>{const d=Object.getOwnPropertyDescriptor(value,String(i));if(!d?.enumerable||!Object.hasOwn(d,'value'))throw new Error('Invalid text cue list.');return d.value;});
}
function cueText(t){
  if(typeof t!=='string'||!t.trim()||t.length>TEXT_LIMITS.characters||/[\x00-\x08\x0b-\x1f\x7f]/.test(t))throw new Error('Use 1–320 characters of plain text.');
  return t;
}
// W60 per-cue language metadata, direction and grapheme-safe reveal.
export function canonicalCaptionLanguage60(value){
  if(typeof value!=='string'||!value.trim()||value.length>40)throw new Error('Use a valid BCP 47 language tag.');
  try{return Intl.getCanonicalLocales(value)[0];}catch{throw new Error('Use a valid BCP 47 language tag.');}
}
export function hasCaptionMetadata60(c){return !!c.textCues?.some(q=>Object.hasOwn(q,'language')||Object.hasOwn(q,'direction'));}
let graphemeSegmenter60=null;
export function captionGraphemes60(text){
  if(typeof Intl.Segmenter==='function'){graphemeSegmenter60??=new Intl.Segmenter(undefined,{granularity:'grapheme'});return Array.from(graphemeSegmenter60.segment(text),s=>s.segment);}
  const out=[];for(const ch of text){
    const last=out.at(-1),regional=/^\p{Regional_Indicator}$/u;
    if(last&&(/^[\p{Mark}\p{Emoji_Modifier}\uFE0E\uFE0F\u200D]$/u.test(ch)||last.endsWith('\u200D')||regional.test(ch)&&regional.test(last)))out[out.length-1]+=ch;
    else out.push(ch);
  }return out;
}
export function captionDirection60(text,override='auto'){
  if(override==='rtl'||override==='ltr')return override;
  for(const ch of text){if(!/\p{Letter}/u.test(ch))continue;
    return /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}\p{Script=Adlam}]/u.test(ch)?'rtl':'ltr';}
  return 'ltr';
}
export function mixedCaptionDirection60(text){
  let ltr=false,rtl=false;for(const ch of text){if(!/\p{Letter}/u.test(ch))continue;if(captionDirection60(ch)==='rtl')rtl=true;else ltr=true;}return ltr&&rtl;
}
export function decodeSubtitleBytes60(bytes){
  if(!(bytes instanceof ArrayBuffer)&&!ArrayBuffer.isView(bytes))throw new Error('Invalid subtitle bytes.');
  const a=bytes instanceof ArrayBuffer?new Uint8Array(bytes):new Uint8Array(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  if(a.length>TEXT_LIMITS.bytes)throw new Error('Subtitle file exceeds 256 KiB.');
  const encoding=a[0]===255&&a[1]===254?'utf-16le':a[0]===254&&a[1]===255?'utf-16be':'utf-8';
  try{return new TextDecoder(encoding,{fatal:true}).decode(a);}catch{throw new Error('Subtitle file must be valid UTF-8 or BOM-marked UTF-16.');}
}
export function validateTextCues(c){
  if(!Object.hasOwn(c,'textCues'))return [];
  const descriptor=Object.getOwnPropertyDescriptor(c,'textCues');if(!descriptor?.enumerable||!Object.hasOwn(descriptor,'value'))throw new Error('Invalid text cue list.');
  const list=descriptor.value;
  if(!Array.isArray(list)||!list.length||list.length>TEXT_LIMITS.perClip)throw new Error('Invalid text cue count.');
  const ids=new Set(),edges=[];
  const cues=textArray(list,TEXT_LIMITS.perClip).map(q=>{
    textRecord(q,['id','kind','start','end','text','style'],['placement','words','highlight','motion','language','direction']);identifier(q.id);
    if(ids.has(q.id)||!['title','caption'].includes(q.kind))throw new Error('Invalid or duplicate text cue.');ids.add(q.id);
    finite(q.start,0,c.source.duration,'text start');finite(q.end,0,c.source.duration,'text end');
    if(q.end<=q.start)throw new Error('Text end must follow start.');
    cueText(q.text);const s=q.style;textRecord(s,Object.keys(TEXT_DEFAULT_STYLE),STYLE_EXTRAS124);validateStyle124(s);
    finite(s.size,3,12,'text size');finite(s.backgroundOpacity,0,1,'text background opacity');
    if(!['left','center','right'].includes(s.align)||!['top','center','bottom'].includes(s.position)||!['none','fade','slide','typewriter','karaoke'].includes(s.animation)||typeof s.bold!=='boolean'||![s.color,s.background].every(x=>typeof x==='string'&&/^#[0-9a-f]{6}$/i.test(x)))throw new Error('Invalid text style.');
    const extra={};
    if(Object.hasOwn(q,'language'))extra.language=canonicalCaptionLanguage60(q.language);
    if(Object.hasOwn(q,'direction')){if(!['ltr','rtl'].includes(q.direction))throw new Error('Invalid text direction.');extra.direction=q.direction;}
    if(Object.hasOwn(q,'motion'))extra.motion=validateGraphicMotion(q.motion);
    if(Object.hasOwn(q,'placement')){textRecord(q.placement,['x','y']);finite(q.placement.x,0,1,'text x');finite(q.placement.y,0,1,'text y');extra.placement=Object.freeze({...q.placement});}
    if(Object.hasOwn(q,'highlight')){if(typeof q.highlight!=='string'||!/^#[0-9a-f]{6}$/i.test(q.highlight))throw new Error('Invalid highlight color.');extra.highlight=q.highlight;}
    if(Object.hasOwn(q,'words'))extra.words=Object.freeze(validateCaptionWords(q));
    if(s.animation==='karaoke'&&(!extra.words||q.kind!=='caption'))throw new Error('Karaoke requires caption word timings.');
    edges.push([q.start,1],[q.end,-1]);return Object.freeze({...q,...extra,style:Object.freeze({...s})});
  });
  let n=0;for(const [,d] of edges.sort((a,b)=>a[0]-b[0]||a[1]-b[1]))if((n+=d)>TEXT_LIMITS.simultaneous)throw new Error('At most four overlapping text cues.');
  return cues.sort((a,b)=>a.start-b.start||a.end-b.end);
}
export function validateTextProject(p){
  let count=0,words=0;for(const c of p.clips){const cues=validateTextCues(c);count+=cues.length;words+=cues.reduce((n,q)=>n+(q.words?.length??0),0);}
  if(count>TEXT_LIMITS.project||words>TEXT_LIMITS.wordsPerProject)throw new Error('Text project limit: 1000 cues or 8000 timed words.');
  return p;
}
function withText(c,cues){const next={...c};if(cues.length){next.textCues=cues;next.textCues=Object.freeze(validateTextCues(next));}else delete next.textCues;return next;}
export function setTextCue(p,id,q){
  textRecord(q,['id','kind','start','end','text','style'],['placement','words','highlight','motion','language','direction']);
  const i=locate(p,id),c=p.clips[i],next=withText(c,[...(c.textCues??[]).filter(x=>x.id!==q.id),q]);
  return validateTextProject({...p,clips:p.clips.map((x,j)=>j===i?next:x)});
}
export function removeTextCue(p,id,qid){
  let next=p;const i=locate(p,id),t=p.clips[i].effects42?.track;if(t?.textId===qid)next=setClipTools(p,id,{track:t.layerId||t.mask?{...t,textId:null}:null});const c=next.clips[i];return {...next,clips:next.clips.map((x,j)=>j===i?withText(c,(c.textCues??[]).filter(q=>q.id!==qid)):x)};
}
export function activeTextCues(c,t,kind){return (c.textCues??[]).filter(q=>q.kind===kind&&q.start<=t&&t<q.end);}
export function textCueAnimation(q,t,speed=1){
  const elapsed=(t-q.start)/speed,left=(q.end-t)/speed,span=(q.end-q.start)/speed,fade=Math.max(.001,Math.min(.3,span/2));
  const a=q.style.animation,parts=a==='typewriter'?captionGraphemes60(q.text):null;return {alpha:a==='fade'?Math.max(0,Math.min(1,elapsed/fade,left/fade)):1,slide:a==='slide'?Math.max(0,1-elapsed/fade):0,text:a==='typewriter'?parts.slice(0,Math.max(0,Math.ceil(parts.length*Math.min(1,elapsed/Math.max(.001,Math.min(1.5,span*.6)))))).join(''):q.text};
}
function subtitleTime(s,format){
  const m=s.match(format==='srt'?/^(\d{2,}:\d{2}:\d{2}),(\d{3})$/:/^((?:\d{2,}:)?\d{2}:\d{2})\.(\d{3})$/);
  if(!m)throw new Error('Invalid subtitle timestamp.');
  const n=m[1].split(':').map(Number),sec=n.pop(),min=n.pop(),h=n.pop()??0;
  if(h>99||min>59||sec>59)throw new Error('Invalid subtitle timestamp.');
  return h*3600+min*60+sec+Number(m[2])/1000;
}
function vttDecode(s){return s.replace(/&(amp|lt|gt|nbsp|lrm|rlm);/g,(_,x)=>({amp:'&',lt:'<',gt:'>',nbsp:'\u00a0',lrm:'\u200e',rlm:'\u200f'})[x]);}
export function parseSubtitles(text,format){
  if(typeof text!=='string'||new TextEncoder().encode(text).length>TEXT_LIMITS.bytes||!['srt','vtt'].includes(format))throw new Error('Invalid or oversized subtitle file.');
  let content=text.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').trim();
  if(format==='vtt'){if(!/^WEBVTT(?:[ \t][^\n]*)?(?:\n|$)/.test(content))throw new Error('Missing WEBVTT header.');content=content.replace(/^WEBVTT[^\n]*(?:\n|$)/,'').trim();}
  if(!content)return [];
  const cues=[];
  for(const block of content.split(/\n[ \t]*\n+/)){
    const lines=block.split('\n');if(format==='vtt'&&/^NOTE(?:[ \t]|$)/.test(lines[0]))continue;
    if(!lines[0].includes('-->'))lines.shift();
    const m=lines.shift()?.match(/^(\S+)\s+-->\s+(\S+)(?:[ \t]+.*)?$/);
    if(!m)throw new Error('Invalid subtitle cue timing.');
    const start=subtitleTime(m[1],format),end=subtitleTime(m[2],format),raw=lines.join('\n'),value=cueText(format==='vtt'?vttDecode(raw):raw);
    if(end<=start||cues.length>=TEXT_LIMITS.project)throw new Error('Invalid subtitle range or count.');
    cues.push({start,end,text:value});
  }return cues;
}
function formatSubtitleTime(t,format){
  let ms=Math.round(t*1000);if(!Number.isSafeInteger(ms)||ms<0||ms>=360000000)throw new Error('Subtitle time out of range.');
  const pad=(n,k=2)=>String(n).padStart(k,'0');
  return pad(Math.floor(ms/3600000))+':'+pad(Math.floor(ms/60000)%60)+':'+pad(Math.floor(ms/1000)%60)+(format==='srt'?',':'.')+pad(ms%1000,3);
}
export function serializeSubtitles(cues,format){
  if(!['srt','vtt'].includes(format)||!Array.isArray(cues)||cues.length>TEXT_LIMITS.project)throw new Error('Invalid subtitle export.');
  const body=cues.map((q,i)=>{if(!Number.isFinite(q.start)||!Number.isFinite(q.end)||q.start<0||Math.round(q.start*1000)>=Math.round(q.end*1000))throw new Error('Subtitle duration is too short.');
    const text=cueText(q.text).replace(/\n\s*\n/g,'\n'),safe=format==='vtt'?text.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'):text;
    return (format==='srt'?i+1+'\n':'')+formatSubtitleTime(q.start,format)+' --> '+formatSubtitleTime(q.end,format)+'\n'+safe;
  }).join('\n\n');const result=(format==='vtt'?'WEBVTT\n\n':'')+body+'\n';if(new TextEncoder().encode(result).length>TEXT_LIMITS.bytes)throw new Error('Subtitle export exceeds 256 KiB.');return result;
}
export function projectCaptionCues(p){
  validateTextProject(p);return buildTimeline(p).segments.flatMap(s=>(p.clips[s.index].textCues??[]).filter(q=>q.kind==='caption'&&q.end>s.sourceStart&&q.start<s.sourceEnd).map(q=>({start:s.projectStart+(Math.max(q.start,s.sourceStart)-s.sourceStart)/s.speed,end:s.projectStart+(Math.min(q.end,s.sourceEnd)-s.sourceStart)/s.speed,text:q.text}))).sort((a,b)=>a.start-b.start||a.end-b.end);
}
export function importProjectCaptions(p,cues,makeId){
  if(!Array.isArray(cues)||cues.length>TEXT_LIMITS.project)throw new Error('Invalid subtitle list.');
  const timeline=buildTimeline(p),lists=p.clips.map(c=>(c.textCues??[]).filter(q=>q.kind!=='caption'));let added=0,skipped=0,clipped=0;
  for(const q of cues){cueText(q.text);if(!Number.isFinite(q.start)||!Number.isFinite(q.end)||q.start<0||q.end<=q.start)throw new Error('Invalid subtitle range.');let parts=0;
    for(const s of timeline.segments){const start=Math.max(q.start,s.projectStart),end=Math.min(q.end,s.projectEnd);if(end<=start)continue;
      const sourceStart=Math.min(s.sourceEnd,s.sourceStart+(start-s.projectStart)*s.speed),sourceEnd=Math.min(s.sourceEnd,s.sourceStart+(end-s.projectStart)*s.speed);if(sourceEnd<=sourceStart)continue;lists[s.index].push({id:makeId(),kind:'caption',start:sourceStart,end:sourceEnd,text:q.text,style:{...TEXT_DEFAULT_STYLE}});parts++;added++;}
    if(!parts)skipped++;else if(parts>1||q.end>timeline.duration)clipped++;
  }let next={...p,clips:p.clips.map((c,i)=>withText(c,lists[i]))};
  for(const c of next.clips){const t=c.effects42?.track;if(t?.textId&&!c.textCues?.some(q=>q.id===t.textId))next=setClipTools(next,c.id,{track:t.layerId||t.mask?{...t,textId:null}:null});}
  return {project:validateTextProject(next),added,skipped,clipped};
}

// W39: deterministic source-time word bounds and normalized free placement.
export function hasWordTextEdits(c){return c.textCues?.some(q=>Object.hasOwn(q,'placement')||Object.hasOwn(q,'words')||Object.hasOwn(q,'highlight')||q.style.animation==='karaoke')??false;}
export const TEXT_TEMPLATES=Object.freeze({
  classic:Object.freeze({...TEXT_DEFAULT_STYLE}),
  accessible:Object.freeze({...TEXT_DEFAULT_STYLE,size:7,backgroundOpacity:1,animation:'none'}),
  lowerThird:Object.freeze({...TEXT_DEFAULT_STYLE,align:'left',size:6,background:'#142c48',animation:'slide'}),
  cinematic:Object.freeze({...TEXT_DEFAULT_STYLE,font:'serif',size:9,position:'center',backgroundOpacity:0,animation:'fade'}),
  punch:Object.freeze({...TEXT_DEFAULT_STYLE,size:9,color:'#fff0a0',background:'#202020',animation:'typewriter'}),
  karaoke:Object.freeze({...TEXT_DEFAULT_STYLE,size:7,animation:'karaoke'})
});
export const GRAPHIC_TITLE_TEMPLATES=Object.freeze({
  motionLowerThird:Object.freeze({style:Object.freeze({...TEXT_TEMPLATES.lowerThird,animation:'none'}),motion:GRAPHIC_MOTION_TEMPLATES.rise}),
  motionHeadline:Object.freeze({style:Object.freeze({...TEXT_DEFAULT_STYLE,size:10,position:'center',color:'#fff0a0',background:'#202020',backgroundOpacity:.75}),motion:GRAPHIC_MOTION_TEMPLATES.pop}),
  motionCredits:Object.freeze({style:Object.freeze({...TEXT_TEMPLATES.cinematic,size:7,animation:'none'}),motion:GRAPHIC_MOTION_TEMPLATES.drift})
});
export function captionWordRanges(text,language){
  cueText(text);let ranges=[];
  if(typeof Intl.Segmenter==='function'){
    const segmenter=new Intl.Segmenter(language||undefined,{granularity:'word'});
    for(const s of segmenter.segment(text))if(s.isWordLike)ranges.push({from:s.index,to:s.index+s.segment.length});
  }
  if(!ranges.length)ranges=Array.from(text.matchAll(/\S+/gu),m=>({from:m.index,to:m.index+m[0].length}));
  // Bound unusual languages/text; don't silently lose words.
  if(!ranges.length||ranges.length>TEXT_LIMITS.wordsPerCue)throw new Error('Use a shorter caption for word timing.');
  return ranges;
}
export function estimateCaptionWords(q,language){
  if(!Number.isFinite(q.start)||!Number.isFinite(q.end)||q.end<=q.start)throw new Error('Invalid caption range.');
  const ranges=captionWordRanges(q.text,q.language??language),span=q.end-q.start;
  return ranges.map((r,i)=>({...r,start:q.start+span*i/ranges.length,end:i===ranges.length-1?q.end:q.start+span*(i+1)/ranges.length}));
}
export function validateCaptionWords(q){
  if(q.kind!=='caption')throw new Error('Word timing is available for captions.');
  let lastChar=0,lastTime=q.start;
  return textArray(q.words,TEXT_LIMITS.wordsPerCue).map(w=>{
    textRecord(w,['from','to','start','end']);
    if(!Number.isInteger(w.from)||!Number.isInteger(w.to)||w.from<lastChar||w.to<=w.from||w.to>q.text.length||!q.text.slice(w.from,w.to).trim())throw new Error('Invalid word text range.');
    // Do not split UTF-16 surrogate pairs.
    if([w.from,w.to].some(i=>i>0&&i<q.text.length&&/[\uD800-\uDBFF]/.test(q.text[i-1])&&/[\uDC00-\uDFFF]/.test(q.text[i])))throw new Error('Invalid word text boundary.');
    finite(w.start,q.start,q.end,'word start');finite(w.end,q.start,q.end,'word end');
    if(w.start<lastTime||w.end<=w.start)throw new Error('Word times must be ordered and non-overlapping.');
    lastChar=w.to;lastTime=w.end;return Object.freeze({...w});
  });
}
export function retimeTextCue(q,start,end){
  if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start)throw new Error('Text end must follow start.');
  const next={...q,start,end};if(q.words){const map=t=>t===q.start?start:t===q.end?end:Math.max(start,Math.min(end,start+(t-q.start)*(end-start)/(q.end-q.start)));next.words=q.words.map(w=>({...w,start:map(w.start),end:map(w.end)}));}return next;
}
export function activeCaptionWord(q,t){return q.words?.find(w=>w.start<=t&&t<w.end)??null;}
export function trimTextCue(p,clipId,cueId,edge,sourceTime){
  const c=p.clips[locate(p,clipId)],q=c.textCues?.find(q=>q.id===cueId);
  if(!q||!['start','end'].includes(edge)||!Number.isFinite(sourceTime))throw new Error('Invalid text trim.');
  const min=Math.min(.05*clipSpeed(c),(q.end-q.start)/2);
  const start=edge==='start'?Math.max(c.start,Math.min(q.end-min,c.end-min,sourceTime)):q.start;
  const end=edge==='end'?Math.min(c.end,Math.max(c.start+min,q.start+min,sourceTime)):q.end;
  // Trim rather than stretch word intervals: already aligned speech stays aligned.
  const next={...q,start,end};
  if(q.words){const words=q.words.filter(w=>w.end>start&&w.start<end).map(w=>({...w,start:Math.max(w.start,start),end:Math.min(w.end,end)}));
    if(!words.length&&q.style.animation==='karaoke')throw new Error('Keep at least one timed word in a karaoke cue.');
    if(words.length)next.words=words;else delete next.words;
  }
  return setTextCue(p,clipId,next);
}

// W60 timeline nudges preserve source-duration and existing word offsets.
export function shiftCaption60(p,clipId,cueId,playbackDelta){
  const c=p.clips[locate(p,clipId)],q=c.textCues?.find(q=>q.id===cueId);
  if(!q||q.kind!=='caption'||!Number.isFinite(playbackDelta)||q.start<c.start||q.end>c.end)throw new Error('Choose a caption fully inside its clip trim.');
  const delta=Math.max(c.start-q.start,Math.min(c.end-q.end,playbackDelta*clipSpeed(c)));
  if(!delta)return p;
  const start=Math.max(c.start,q.start+delta),end=Math.min(c.end,q.end+delta);
  return setTextCue(p,clipId,retimeTextCue(q,start,end));
}
function contrast60(a,b){
  const lum=h=>{const s=[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);return .2126*s[0]+.7152*s[1]+.0722*s[2];};
  const x=lum(a),y=lum(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);
}
export function captionAudit60(p){
  validateTextProject(p);const t=buildTimeline(p),items=[];
  for(const s of t.segments){const c=p.clips[s.index],captions=(c.textCues??[]).filter(q=>q.kind==='caption');
    for(const q of captions){const a=Math.max(q.start,c.start),b=Math.min(q.end,c.end),visible=b>a,duration=visible?(b-a)/s.speed:0;
      const chars=captionGraphemes60(q.text.replace(/\s/gu,'')).length,cps=duration?chars/duration:0,flags=[];
      if(!visible)flags.push('Outside clip trim');else{
        if(q.start<c.start||q.end>c.end)flags.push('Clipped by trim');
        if(duration<1)flags.push('Short display');if(duration>7)flags.push('Long display');if(cps>20)flags.push('Fast reading rate');
        if(captions.some(o=>o!==q&&Math.min(b,o.end)>Math.max(a,o.start)))flags.push('Overlapping captions');
      }
      const contrast=contrast60(q.style.color,q.style.background);
      if(contrast<4.5)flags.push('Low nominal contrast');if(q.style.backgroundOpacity<.5)flags.push('Background contrast depends on footage');
      if(q.style.animation==='karaoke'&&mixedCaptionDirection60(q.text))flags.push('Mixed-direction karaoke may use line highlight');
      items.push({clipId:c.id,cueId:q.id,text:q.text,language:q.language??null,visible,start:visible?s.projectStart+(a-c.start)/s.speed:s.projectStart,end:visible?s.projectStart+(b-c.start)/s.speed:s.projectStart,duration,cps,contrast,flags});
    }
  }return items.sort((a,b)=>a.start-b.start||a.end-b.end);
}
// W40: bounded source-audio analysis and reviewable, non-destructive transcript edits.
export const TRANSCRIPT_LIMITS=Object.freeze({sourceSeconds:60,sourceBytes:12*1024*1024,windows:3001,suggestions:64,parts:32,translationCues:100});
export function audioActivityProfile(channels,sampleRate,start,end){
  if(!Array.isArray(channels)||!channels.length||channels.length>2||!Number.isInteger(sampleRate)||sampleRate<8000||sampleRate>192000||!Number.isFinite(start)||!Number.isFinite(end)||start<0||end<=start||end>TRANSCRIPT_LIMITS.sourceSeconds+.001)throw new Error('Invalid local audio range.');
  const length=channels[0]?.length;
  if(!channels.every(c=>c instanceof Float32Array&&c.length===length)||length>sampleRate*(TRANSCRIPT_LIMITS.sourceSeconds+.01)||end>length/sampleRate+.001)throw new Error('Invalid or oversized local audio buffer.');
  const step=Math.max(1,Math.round(sampleRate*.02)),from=Math.round(start*sampleRate),to=Math.min(length,Math.round(end*sampleRate)),frames=[];
  for(let i=from;i<to;i+=step){
    const stop=Math.min(to,i+step);let peakEnergy=0;
    for(const channel of channels){let sum=0;for(let j=i;j<stop;j++){const x=channel[j];if(!Number.isFinite(x))throw new Error('Invalid PCM sample.');sum+=x*x;}peakEnergy=Math.max(peakEnergy,sum/(stop-i));}
    if(frames.length>=TRANSCRIPT_LIMITS.windows)throw new Error('Audio analysis exceeds window limit.');
    frames.push(Object.freeze({start:Math.max(start,i/sampleRate),end:Math.min(end,stop/sampleRate),db:10*Math.log10(Math.max(peakEnergy,1e-12))}));
  }
  if(!frames.length)throw new Error('No decodable audio in this range.');
  return Object.freeze(frames);
}
function checkedActivityFrames(frames){
  if(!Array.isArray(frames)||!frames.length||frames.length>TRANSCRIPT_LIMITS.windows)throw new Error('Invalid audio activity profile.');
  let previous=0;for(const f of frames){if(!f||!Number.isFinite(f.start)||!Number.isFinite(f.end)||!Number.isFinite(f.db)||f.start<0||f.end<=f.start||f.start<previous-1e-6||f.end>TRANSCRIPT_LIMITS.sourceSeconds+.001)throw new Error('Invalid audio activity frame.');previous=f.end;}return frames;
}
export function silenceSuggestions(frames,threshold=-42,minDuration=.45,padding=.08){
  finite(threshold,-80,-10,'silence threshold');finite(minDuration,.15,5,'minimum silence');finite(padding,0,.5,'speech padding');
  checkedActivityFrames(frames);
  const suggestions=[];let begin=null;
  // A completely quiet clip may have no speech, not necessarily unwanted media.
  if(frames.every(f=>f.db<=threshold))return [];
  for(let i=0;i<=frames.length;i++){
    if(i<frames.length&&frames[i].db<=threshold){if(begin===null)begin=i;continue;}
    if(begin===null)continue;
    const rawStart=frames[begin].start,rawEnd=frames[i-1].end;
    if(rawEnd-rawStart>=minDuration-1e-6){
      const start=rawStart+(begin===0?0:padding),end=rawEnd-(i===frames.length?0:padding);
      if(end-start>=.05)suggestions.push({kind:'silence',start,end,label:'Quiet audio'});
    }begin=null;
  }
  return suggestions.slice(0,TRANSCRIPT_LIMITS.suggestions);
}
export function activityAlignedWords(q,frames,language,threshold=-42){
  const ranges=captionWordRanges(q.text,q.language??language),active=[];
  checkedActivityFrames(frames);
  finite(threshold,-80,-10,'alignment threshold');let duration=0;
  for(const f of frames){const start=Math.max(q.start,f.start),end=Math.min(q.end,f.end);if(f.db>threshold&&end>start){active.push({start,end,offset:duration});duration+=end-start;}}
  // Insufficient acoustic evidence: preserve the user's existing timing.
  if(duration<Math.max(.04,ranges.length*.025))return null;
  const weights=ranges.map(r=>Math.max(1,Math.sqrt(Array.from(q.text.slice(r.from,r.to)).length))),total=weights.reduce((n,x)=>n+x,0);
  const at=(position,ending)=>{
    for(const f of active){const limit=f.offset+f.end-f.start;if(position<limit-1e-9||(ending&&position<=limit+1e-9))return Math.max(f.start,Math.min(f.end,f.start+position-f.offset));}
    return active.at(-1).end;
  };
  let offset=0;const words=ranges.map((r,i)=>{const start=at(duration*offset/total,false);offset+=weights[i];const end=at(i===ranges.length-1?duration:duration*offset/total,true);return {...r,start,end};});
  const ordered=words.map((w,i)=>({...w,start:i?Math.max(w.start,words[i-1].end):w.start}));return ordered.every((w,i)=>w.end>w.start&&(!i||w.start>=ordered[i-1].end))?ordered:null;
}
const FILLER_WORDS=Object.freeze({
  en:['um','uh','erm','er','umm','uhh','hmm','ah'],hi:['अं','अम्','उम्','हम्म','हूँ','उह'],es:['eh','em','mmm'],fr:['euh','heu'],de:['äh','ähm','hm'],ja:['えー','あの','ええと'],ko:['음','어'],zh:['嗯','呃'],ta:['அம்','ம்'],bn:['উম','হুম']
});
export function transcriptWords(c,language='en'){
  validateTextCues(c);const lang=language.split('-')[0].toLowerCase(),fillers=new Set(FILLER_WORDS[lang]??[]);
  return (c.textCues??[]).filter(q=>q.kind==='caption'&&q.end>c.start&&q.start<c.end).flatMap(q=>{
    const supplied=!!q.words,words=q.words??estimateCaptionWords(q,language);
    return words.flatMap((w,index)=>{const start=Math.max(c.start,w.start),end=Math.min(c.end,w.end),text=q.text.slice(w.from,w.to);
      if(end<=start)return [];const normalized=text.normalize('NFKC').toLocaleLowerCase(language).replace(/^[\p{P}\s]+|[\p{P}\s]+$/gu,'');
      return [{cueId:q.id,index,text,start,end,estimated:!supplied,filler:fillers.has(normalized)}];
    });
  }).sort((a,b)=>a.start-b.start||a.end-b.end);
}
export function segmentSuggestions(c,silences=[],minLength=1.2){
  finite(minLength,.5,10,'minimum segment length');const gap=minLength*clipSpeed(c),points=[];
  for(const r of silences)if(Number.isFinite(r.start)&&Number.isFinite(r.end)&&r.end>r.start)points.push({time:(r.start+r.end)/2,priority:2,label:'Quiet gap'});
  const captions=(c.textCues??[]).filter(q=>q.kind==='caption'&&q.end>c.start&&q.start<c.end).sort((a,b)=>a.start-b.start);
  for(let i=0;i<captions.length;i++){
    const q=captions[i],next=captions[i+1],time=next&&next.start>=q.end?(q.end+next.start)/2:q.end;
    points.push({time,priority:1,label:'Caption boundary'});
  }
  const accepted=[];
  for(const q of points.sort((a,b)=>b.priority-a.priority||a.time-b.time)){
    if(q.time<c.start+gap||q.time>c.end-gap||accepted.some(p=>Math.abs(p.time-q.time)<gap))continue;
    accepted.push(q);if(accepted.length>=TRANSCRIPT_LIMITS.parts-1)break;
  }
  return accepted.sort((a,b)=>a.time-b.time).map(({time,label})=>({kind:'segment',start:time,end:time,label}));
}
export function transcriptEditBlock(p,clipId){
  try{for(const t of trackList(p))validateAudioTrack(t);}catch{return 'Invalid independent or detached audio track.';}
  return smartEditBlock(p,clipId);
}
function retainedRanges(c,cuts,points){
  const min=minimumSourceSpan(clipSpeed(c)),sorted=cuts.map(r=>{
    if(!r||!Number.isFinite(r.start)||!Number.isFinite(r.end)||r.end<=r.start||r.start<c.start||r.end>c.end)throw new Error('Invalid transcript cut range.');return {start:r.start,end:r.end};
  }).sort((a,b)=>a.start-b.start),merged=[];
  for(const r of sorted){const last=merged.at(-1);if(last&&r.start<=last.end+1e-9)last.end=Math.max(last.end,r.end);else merged.push({...r});}
  const ranges=[];let cursor=c.start;
  for(const r of merged){if(r.start>cursor+1e-9)ranges.push({start:cursor,end:r.start});cursor=r.end;}if(c.end>cursor+1e-9)ranges.push({start:cursor,end:c.end});
  if(!ranges.length||ranges.some(r=>r.end-r.start<min-1e-9))throw new Error('The cuts would remove the entire clip or leave a segment shorter than 0.1 seconds. Adjust the selection.');
  const result=[];
  for(const r of ranges){const inside=points.filter(t=>t>r.start+1e-9&&t<r.end-1e-9).sort((a,b)=>a-b);let at=r.start;
    for(const t of [...inside,r.end]){if(t-at<min-1e-9)throw new Error('Segment boundaries are too close.');result.push({start:at,end:t});at=t;}}
  if(result.length>TRANSCRIPT_LIMITS.parts)throw new Error('Up to 32 retained segments per operation.');
  return result;
}
function slicedTranscriptCue(q,range,rangeIndex,ranges,language){
  if(q.end<=range.start||q.start>=range.end)return null;
  if(q.kind!=='caption'||q.start>=range.start&&q.end<=range.end)return q;
  const words=q.words??estimateCaptionWords(q,language);
  // A word spanning a new boundary belongs to the retained fragment with the
  // largest overlap, preventing duplicated filler/caption words across cuts.
  const selected=words.filter(w=>{let best=-1,overlap=0;for(let i=0;i<ranges.length;i++){const n=Math.min(w.end,ranges[i].end)-Math.max(w.start,ranges[i].start);if(n>overlap+1e-9){best=i;overlap=n;}}return best===rangeIndex;});
  if(!selected.length)return null;
  const first=words.indexOf(selected[0]),last=words.indexOf(selected.at(-1)),from=first===0?0:selected[0].from,to=last===words.length-1?q.text.length:words[last+1].from;
  const text=q.text.slice(from,to).trimEnd(),start=Math.max(q.start,range.start),end=Math.min(q.end,range.end);
  const mapped=selected.map(w=>({...w,from:w.from-from,to:w.to-from,start:Math.max(w.start,start),end:Math.min(w.end,end)})).filter(w=>w.end>w.start);
  if(!text.trim()||!mapped.length)return null;
  // Only introduce word metadata when it existed before, or for an explicit
  // karaoke cue. Untimed captions are cropped using estimates and remain plain.
  const next={...q,start,end,text};if(q.words)next.words=mapped;else delete next.words;return next;
}
export function applyTranscriptEdit(p,clipId,{cuts=[],points=[],language='en'}={},makeId){
  const reason=transcriptEditBlock(p,clipId);if(reason)throw new Error(reason);
  if(!Array.isArray(cuts)||!Array.isArray(points)||cuts.length+points.length>TRANSCRIPT_LIMITS.suggestions||!points.every(t=>Number.isFinite(t))||typeof makeId!=='function')throw new Error('Invalid transcript edit.');
  if(!cuts.length&&!points.length)return p;
  const i=locate(p,clipId),c=p.clips[i];validateTimelineEditClip(c);
  if(points.some(t=>t<=c.start||t>=c.end))throw new Error('Segment boundary outside clip.');
  const ranges=retainedRanges(c,cuts,[...new Set(points)]),ids=new Set([...p.clips,...trackList(p)].map(c=>c.id));
  if(p.clips.length-1+ranges.length>512)throw new Error('Project clip limit exceeded.');
  const parts=ranges.map((r,j)=>{
    const id=j?makeId():c.id;identifier(id);if(j&&ids.has(id))throw new Error('Duplicate segment ID.');ids.add(id);
    let part={...c,id,...r,grade:{...c.grade}};
    if(c.textCues)part=withText(part,c.textCues.map(q=>slicedTranscriptCue(q,r,j,ranges,language)).filter(Boolean));return part;
  });
  const next={...p,clips:[...p.clips.slice(0,i),...parts,...p.clips.slice(i+1)]};buildTimeline(next);validateTextProject(next);
  const retained=[...p.clips.slice(0,i).map(original=>({original,part:original})),...parts.map(part=>({original:c,part})),...p.clips.slice(i+1).map(original=>({original,part:original}))];
  return remapRippleAudio(p,next,retainedIntervalMap(p,retained),makeId);
}
export function replaceTranslatedCaption(p,clipId,cueId,text,language){
  const c=p.clips[locate(p,clipId)],q=c.textCues?.find(q=>q.id===cueId&&q.kind==='caption');if(!q)throw new Error('Caption no longer exists.');
  cueText(text);const next={...q,text,language:canonicalCaptionLanguage60(language)};delete next.direction;if(q.words||q.style.animation==='karaoke')next.words=estimateCaptionWords(next,language);
  return setTextCue(p,clipId,next);
}

// W41: source-time subject framing; unlike manual zoom, this fills the
// chosen output aspect and follows a normalized center without stretching.
export const SMART_REFRAME_LIMIT=32;
export function validateReframeKeys(c){
  if(!Object.hasOwn(c,'reframeKeys'))return [];
  if(c.motionKeys)throw new Error('Remove manual motion keys before smart reframing.');
  if(c.orient)throw new Error('Turn this clip back before smart reframing.');
  const d=Object.getOwnPropertyDescriptor(c,'reframeKeys');if(!d?.enumerable||!Object.hasOwn(d,'value'))throw new Error('Invalid reframe keys.');
  let last=-1;return textArray(d.value,SMART_REFRAME_LIMIT).map(q=>{
    textRecord(q,['time','x','y']);const time=finite(q.time,0,c.source.duration,'reframe time');
    if(time<=last)throw new Error('Reframe times must increase.');last=time;
    return Object.freeze({time,x:finite(q.x,0,1,'reframe X'),y:finite(q.y,0,1,'reframe Y')});
  });
}
export function setSmartReframe(p,clipId,keys){
  const i=locate(p,clipId),c=p.clips[i],next={...c};if(!keys?.length)delete next.reframeKeys;
  else{delete next.framing;next.reframeKeys=keys;next.reframeKeys=Object.freeze(validateReframeKeys(next));}
  return {...p,clips:p.clips.map((q,j)=>j===i?next:q)};
}
export function smartReframeAt(c,time){
  const keys=c.reframeKeys??[];if(!keys.length)return {x:.5,y:.5};
  if(time<=keys[0].time)return keys[0];
  for(let i=1;i<keys.length;i++)if(time<=keys[i].time){
    const a=keys[i-1],b=keys[i],t=(time-a.time)/(b.time-a.time);return {x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t};
  }return keys.at(-1);
}
export function smartCropRect(c,time,w,h,outW,outH){
  for(const value of [w,h,outW,outH])finite(value,2,LIMITS.maxEdge,'crop dimension');
  const ratio=outW/outH,width=Math.min(w,h*ratio),height=Math.min(h,w/ratio),point=smartReframeAt(c,time);
  const clamp=(v,max)=>Math.max(0,Math.min(max,v));
  return {x:clamp(point.x*w-width/2,w-width),y:clamp(point.y*h-height/2,h-height),width,height};
}
// Retained old-project intervals map audio (including detached audio) by
// intersection rather than global offset estimation. Contiguous intervals
// are merged so ordinary segmentation does not split an audio track.
export function remapRippleAudio(before,after,intervals,makeId){
  const oldDuration=buildTimeline(before).duration,newDuration=buildTimeline(after).duration,tracks=trackList(before);
  if(!tracks.length)return after;
  if(!Array.isArray(intervals)||!intervals.length||typeof makeId!=='function')throw new Error('Invalid audio ripple map.');
  const merged=[];let cursor=0,previous=0;
  for(const r of intervals){
    if(!Number.isFinite(r.oldStart)||!Number.isFinite(r.oldEnd)||!Number.isFinite(r.newStart)||r.oldStart<previous-1e-8||r.oldEnd<=r.oldStart||r.oldEnd>oldDuration+1e-8||Math.abs(r.newStart-cursor)>1e-8)throw new Error('Invalid audio ripple interval.');
    const last=merged.at(-1);if(last&&Math.abs(last.oldEnd-r.oldStart)<=1e-8)last.oldEnd=r.oldEnd;else merged.push({...r});
    cursor+=r.oldEnd-r.oldStart;previous=r.oldEnd;
  }
  if(Math.abs(cursor-newDuration)>1e-7)throw new Error('Audio ripple map does not match new timeline.');
  if(merged.length===1&&Math.abs(merged[0].oldStart)<=1e-8&&Math.abs(merged[0].oldEnd-oldDuration)<=1e-8)return setTracks(after,tracks);
  const used=new Set([...before.clips,...tracks,...after.clips].map(x=>x.id)),result=[];
  for(const value of tracks){
    const t=validateAudioTrack(value),duration=audioTrackDuration(t),trackEnd=t.offset+duration,speed=clipSpeed(t);
    let count=0;
    for(const r of merged){const begin=Math.max(t.offset,r.oldStart),end=Math.min(trackEnd,r.oldEnd);if(end<=begin+1e-9)continue;
      const start=Math.max(t.start,Math.min(t.end,t.start+(begin-t.offset)*speed)),stop=Math.max(start,Math.min(t.end,t.start+(end-t.offset)*speed));
      const partial=Math.abs(start-t.start)>1e-8||Math.abs(stop-t.end)>1e-8;
      if(partial&&(t.audio.fadeIn||t.audio.fadeOut||t.audio.compress))throw new Error('A cut intersects independent audio with fades or compression. Remove those effects first to preserve audio timing.');
      const id=count++?makeId():t.id;identifier(id);if(id!==t.id&&used.has(id)||id===t.id&&count>1)throw new Error('Duplicate ripple audio ID.');used.add(id);
      if(stop-start<minimumSourceSpan(speed)-1e-9)throw new Error('A ripple cut leaves an audio fragment shorter than 0.1 seconds. Adjust the cut.');
      result.push(validateAudioTrack({...t,id,start,end:stop,offset:r.newStart+begin-r.oldStart}));
      if(result.length>256)throw new Error('Ripple audio exceeds the 256-track limit.');
    }
  }
  return setTracks(after,result);
}
function retainedIntervalMap(p,parts){
  const t=buildTimeline(p);let newStart=0;
  return parts.map(({original,part})=>{
    const s=t.byId.get(original.id),oldStart=s.projectStart+(part.start-original.start)/s.speed,oldEnd=s.projectStart+(part.end-original.start)/s.speed;
    const entry={oldStart,oldEnd,newStart};newStart+=oldEnd-oldStart;return entry;
  });
}
export function smartEditBlock(p,clipId){
  const c=p.clips.find(c=>c.id===clipId);if(!c)return 'Choose a clip.';
  const i=p.clips.indexOf(c),next=p.clips[i+1];
  if(c.visualEffects||next?.visualEffects?.dissolve||c.audio?.fadeIn||c.audio?.fadeOut||c.audio?.compress)return 'Remove affected fades, compression or transitions before automated cuts.';
  return null;
}
export function applyHighlightMontage(p,segments,makeId,language='en'){
  if(!Array.isArray(segments)||!segments.length||segments.length>32||typeof makeId!=='function')throw new Error('Choose up to 32 highlight segments.');
  const t=buildTimeline(p),groups=new Map(),reserved=new Set([...p.clips,...trackList(p)].map(x=>x.id));let lastProjectEnd=-1;
  for(const r of segments){const s=t.byId.get(r.clipId),c=s&&p.clips[s.index];if(!c||!Number.isFinite(r.start)||!Number.isFinite(r.end)||r.start<c.start||r.end>c.end||r.end-r.start<minimumSourceSpan(s.speed)-1e-9)throw new Error('Invalid highlight segment.');
    const oldStart=s.projectStart+(r.start-c.start)/s.speed,oldEnd=s.projectStart+(r.end-c.start)/s.speed;
    if(oldStart<lastProjectEnd-1e-9)throw new Error('Highlights must be ordered and non-overlapping.');lastProjectEnd=oldEnd;
    if(!groups.has(c.id))groups.set(c.id,[]);groups.get(c.id).push({start:r.start,end:r.end});
  }
  // Any transition changes adjacency when a montage drops footage.
  if(p.clips.some(c=>c.visualEffects))throw new Error('Remove clip transitions before creating a highlight montage.');
  const parts=[];
  for(const original of p.clips){const ranges=groups.get(original.id);if(!ranges)continue;validateTimelineEditClip(original);
    const full=ranges.length===1&&ranges[0].start===original.start&&ranges[0].end===original.end;
    if(!full){const reason=smartEditBlock(p,original.id);if(reason)throw new Error(reason);}
    for(const [j,r] of ranges.entries()){
      if(full){parts.push({original,part:original});continue;}
      const id=j?makeId():original.id;identifier(id);if(j&&reserved.has(id))throw new Error('Duplicate highlight ID.');reserved.add(id);
      let part={...original,id,...r,grade:{...original.grade}};
      if(original.textCues)part=withText(part,original.textCues.map(q=>slicedTranscriptCue(q,r,j,ranges,language)).filter(Boolean));parts.push({original,part});
    }
  }
  let next={...p,clips:parts.map(x=>x.part)};buildTimeline(next);validateTextProject(next);
  return remapRippleAudio(p,next,retainedIntervalMap(p,parts),makeId);
}
export const EXPORT_PROFILES=Object.freeze({standard:Object.freeze({edge:1280,bitrate:8000000}),balanced:Object.freeze({edge:960,bitrate:5000000}),compact:Object.freeze({edge:640,bitrate:2500000})});
export function optimizeExportPlan(p,plan,profile='standard'){
  if(!Object.hasOwn(EXPORT_PROFILES,profile))throw new Error('Invalid export profile.');
  if(profile==='standard')return plan;
  const {edge,bitrate}=EXPORT_PROFILES[profile],{width,height}=projectFrameSize(p,p.clips[0],edge);
  return {...plan,width,height,videoBitrate:bitrate,...(plan.segments?{segments:plan.segments.map(s=>({...s,fit:clipFit93(s.clip,clipSize93(s.clip).width,clipSize93(s.clip).height,width,height)}))}:{})};
}

// W42: immutable per-clip compositing, sampled tracking and stabilization.
export const EFFECTS42_DEFAULT_MASK=Object.freeze({mode:'none',x:.5,y:.5,width:.5,height:.7,color:'#00ff00',tolerance:.24,softness:.12});
export const EFFECTS42_DEFAULT_BACKGROUND=Object.freeze({mode:'none',color:'#101820',blur:18,layerId:null});
export const EFFECTS42_LIMIT=64;
function checkedEffectPoints(c,points,kind){
  let last=-1;if(!points?.length)throw new Error('Choose at least one effect point.');return Object.freeze(textArray(points,EFFECTS42_LIMIT).map(q=>{
    textRecord(q,kind==='track'?['time','x','y']:['time','dx','dy']);
    const time=finite(q.time,0,c.source.duration,'effect time');if(time<=last)throw new Error('Effect times must increase.');last=time;
    return Object.freeze(kind==='track'?{time,x:finite(q.x,0,1,'track X'),y:finite(q.y,0,1,'track Y')}:{time,dx:finite(q.dx,-.05,.05,'stabilization X'),dy:finite(q.dy,-.05,.05,'stabilization Y')});
  }));
}
// W58: graphics pass ordering is independent of source masks and color
// grading. Captions remain above visual transitions, as in older projects.
export const COMPOSITE58_DEFAULT=Object.freeze({order:'overlays-first',finish:'base',overlayOpacity:1});
export function validateComposite58(value){
  textRecord(value,Object.keys(COMPOSITE58_DEFAULT));
  if(!['overlays-first','titles-first'].includes(value.order)||!['base','graphics'].includes(value.finish))throw new Error('Invalid compositing order.');
  return Object.freeze({order:value.order,finish:value.finish,overlayOpacity:finite(value.overlayOpacity,0,1,'overlay opacity')});
}
export function hasW58Effects(c){return !!c.effects42?.composite58;}
export function validateClipTools(c){
  if(!Object.hasOwn(c,'effects42'))return null;
  const d=Object.getOwnPropertyDescriptor(c,'effects42');if(!d?.enumerable||!Object.hasOwn(d,'value'))throw new Error('Invalid clip effects.');
  const e=d.value;textRecord(e,[],['mask','background','track','stabilize','refine','cutout','temporal','repair','enhance','motionRestore','color47','color48','color49','color50','composite58']);const next={};
  if(!Reflect.ownKeys(e).length)throw new Error('Empty clip effects.');
  if(c.orient&&measuredPicture93(c))throw new Error('Turn this clip back before using tracking or cutout.');
  if(c.advancedGrade)throw new Error('Reset advanced grading before using W42 effects.');
  if(Object.hasOwn(e,'mask')){
    const m=e.mask;textRecord(m,Object.keys(EFFECTS42_DEFAULT_MASK));
    if(!['rect','ellipse','chroma','cutout'].includes(m.mode)||typeof m.color!=='string'||!/^#[0-9a-f]{6}$/i.test(m.color))throw new Error('Invalid object mask.');
    for(const key of ['x','y'])finite(m[key],0,1,'mask center');for(const key of ['width','height'])finite(m[key],.05,1,'mask size');
    finite(m.tolerance,0,1,'chroma tolerance');finite(m.softness,0,.5,'chroma softness');next.mask=Object.freeze({...m});
  }
  if(Object.hasOwn(e,'cutout')){
    if(e.mask?.mode!=='cutout')throw new Error('Choose the subject cutout mask.');
    next.cutout=validateCutout(c,e.cutout);
  }else if(e.mask?.mode==='cutout')throw new Error('Import or generate a subject matte first.');
  if(Object.hasOwn(e,'refine')){
    if(!['rect','ellipse','cutout'].includes(e.mask?.mode))throw new Error('Refinement requires a shape or subject matte.');
    const r=e.refine;textRecord(r,['feather','expand','invert']);
    if(typeof r.invert!=='boolean')throw new Error('Invalid mask inversion.');
    next.refine=Object.freeze({feather:finite(r.feather,0,.15,'mask feather'),expand:finite(r.expand,-.15,.15,'mask expansion'),invert:r.invert});
  }
  if(Object.hasOwn(e,'temporal')){
    if(!e.cutout)throw new Error('Temporal consistency requires a subject matte.');
    const a=e.temporal;textRecord(a,['mode']);if(!['motion','nearest'].includes(a.mode))throw new Error('Invalid matte interpolation.');next.temporal=Object.freeze({...a});
  }
  if(Object.hasOwn(e,'repair')){
    if(!e.cutout||e.background)throw new Error('Object removal requires a subject matte and no replacement background.');
    const r=e.repair;textRecord(r,['strength'],['plateId']);const strength=finite(r.strength,0,1,'repair strength');
    if(Object.hasOwn(r,'plateId')){identifier(r.plateId);if(!c.visualLayers?.some(l=>l.id===r.plateId&&!isMovingVisualLayer(l)&&Math.abs(Math.log((l.source.width/l.source.height)/(c.source.width/c.source.height)))<=.08)||e.track?.layerId===r.plateId)throw new Error('Choose an untracked still layer with the source aspect ratio for the clean plate.');}
    next.repair=Object.freeze({strength,...(r.plateId?{plateId:r.plateId}:{})});
  }
  if(Object.hasOwn(e,'enhance')){
    const v=e.enhance;textRecord(v,['denoise','sharpen','upscale']);if(typeof v.upscale!=='boolean')throw new Error('Invalid upscale setting.');
    next.enhance=Object.freeze({denoise:finite(v.denoise,0,1,'denoise'),sharpen:finite(v.sharpen,0,1,'sharpen'),upscale:v.upscale});
  }
  if(Object.hasOwn(e,'motionRestore')){
    const v=e.motionRestore;textRecord(v,Object.keys(MOTION_RESTORE_DEFAULT));
    if(typeof v.followTrack!=='boolean')throw new Error('Invalid motion blur mode.');
    next.motionRestore=Object.freeze({blur:finite(v.blur,0,1,'motion blur'),angle:finite(v.angle,-180,180,'blur angle'),followTrack:v.followTrack,rolling:finite(v.rolling,-.12,.12,'rolling correction'),denoise:finite(v.denoise,0,1,'luma denoise'),chroma:finite(v.chroma,0,1,'chroma denoise')});
  }
  if(Object.hasOwn(e,'color47'))next.color47=validateColor47(e.color47);
  if(Object.hasOwn(e,'color48'))next.color48=validateColor48(e.color48);
  if(Object.hasOwn(e,'color49'))next.color49=validateColor49(c,e.color49);
  if(Object.hasOwn(e,'color50'))next.color50=validateColor50(c,e.color50);
  if(Object.hasOwn(e,'composite58'))next.composite58=validateComposite58(e.composite58);
  if(Object.hasOwn(e,'background')){
    const b=e.background;textRecord(b,Object.keys(EFFECTS42_DEFAULT_BACKGROUND));
    if(!['color','blur','image'].includes(b.mode)||typeof b.color!=='string'||!/^#[0-9a-f]{6}$/i.test(b.color))throw new Error('Invalid background.');
    finite(b.blur,2,40,'background blur');
    if(b.mode==='image'){identifier(b.layerId);if(!c.visualLayers?.some(l=>l.id===b.layerId&&!isMovingVisualLayer(l)))throw new Error('Choose an imported still-image layer for background replacement.');}
    else if(b.layerId!==null)throw new Error('Invalid background layer.');
    next.background=Object.freeze({...b});
  }
  if(Object.hasOwn(e,'track')){
    const t=e.track;textRecord(t,['points','textId','layerId','mask']);
    for(const id of [t.textId,t.layerId])if(id!==null)identifier(id);
    if(t.layerId!==null&&c.visualLayers?.some(l=>l.id===t.layerId&&l.path131))throw new Error('This overlay has its own points in time. Remove them before it follows something.');
    if(t.layerId!==null&&e.background?.layerId===t.layerId)throw new Error('Background image cannot also be a tracked overlay.');
    if(typeof t.mask!=='boolean'||t.mask&&!['rect','ellipse'].includes(e.mask?.mode)||t.textId===null&&t.layerId===null&&!t.mask)throw new Error('Choose at least one tracking target.');
    next.track=Object.freeze({...t,points:checkedEffectPoints(c,t.points,'track')});
  }
  if(Object.hasOwn(e,'stabilize'))next.stabilize=checkedEffectPoints(c,e.stabilize,'stabilize');
  return Object.freeze(next);
}
export function setClipTools(p,id,patch){
  const i=locate(p,id),c=p.clips[i];textRecord(patch,[],['mask','background','track','stabilize','refine','cutout','temporal','repair','enhance','motionRestore','color47','color48','color49','color50','composite58']);
  const next={...c},e={...(c.effects42??{})};
  for(const k of Object.keys(patch)){if(patch[k]===null)delete e[k];else e[k]=patch[k];}
  if(Object.hasOwn(patch,'mask')){if(e.mask?.mode!=='cutout'){delete e.cutout;delete e.temporal;delete e.repair;}if(!['rect','ellipse','cutout'].includes(e.mask?.mode))delete e.refine;}
  if(Object.hasOwn(patch,'mask')&&e.track?.mask&&!['rect','ellipse'].includes(e.mask?.mode)){if(e.track.textId||e.track.layerId)e.track={...e.track,mask:false};else delete e.track;}
  if(Object.hasOwn(patch,'background')&&e.track?.layerId&&e.background?.layerId===e.track.layerId){if(e.track.textId||e.track.mask)e.track={...e.track,layerId:null};else delete e.track;}
  if(Object.hasOwn(e,'composite58')){const v=validateComposite58(e.composite58);if(Object.keys(v).every(k=>v[k]===COMPOSITE58_DEFAULT[k]))delete e.composite58;}
  if(Object.keys(e).length){next.effects42=e;next.effects42=validateClipTools(next);}else delete next.effects42;
  return {...p,clips:p.clips.map((q,j)=>j===i?next:q)};
}
function interpolateEffect(points,time,keys){
  if(!points?.length)return null;if(time<=points[0].time)return points[0];
  for(let i=1;i<points.length;i++)if(time<=points[i].time){const a=points[i-1],b=points[i],t=(time-a.time)/(b.time-a.time);return Object.fromEntries(keys.map(k=>[k,a[k]+(b[k]-a[k])*t]));}
  return points.at(-1);
}
export function effectFrameGeometry(c,time,w,h,outW,outH){
  const fit=clipFit93(c,w,h,outW,outH);
  let crop=clipCrop93(c,time,w,h,outW,outH);
  const correction=interpolateEffect(c.effects42?.stabilize,time,['dx','dy']);
  if(correction){
    const width=crop.width/1.12,height=crop.height/1.12;
    crop={x:Math.max(0,Math.min(w-width,crop.x+(crop.width-width)/2+correction.dx*w)),y:Math.max(0,Math.min(h-height,crop.y+(crop.height-height)/2+correction.dy*h)),width,height};
  }
  return {fit,crop};
}
export function effectTrackMapping58(c,time,w,h,outW,outH){
  const point=interpolateEffect(c.effects42?.track?.points,time,['x','y']);if(!point)return null;
  const {crop,fit}=effectFrameGeometry(c,time,w,h,outW,outH);
  const mapped=rollingFramePoint(fit,{x:fit.left+(point.x*w-crop.x)/crop.width*fit.width,y:fit.top+(point.y*h-crop.y)/crop.height*fit.height},c.effects42?.motionRestore?.rolling??0);
  const raw={x:mapped.x/outW,y:mapped.y/outH};
  return {source:{x:point.x,y:point.y},raw,point:{x:Math.max(0,Math.min(1,raw.x)),y:Math.max(0,Math.min(1,raw.y))},outside:raw.x<0||raw.x>1||raw.y<0||raw.y>1||point.x*w<crop.x||point.x*w>crop.x+crop.width||point.y*h<crop.y||point.y*h>crop.y+crop.height};
}
export function effectTrackPoint(c,time,w,h,outW,outH){return effectTrackMapping58(c,time,w,h,outW,outH)?.point??null;}
export function trackDiagnostic58(c,time,w,h,outW,outH){
  const track=c.effects42?.track;if(!track)return null;
  const points=track.points,last=points.at(-1),first=points[0],right=points.findIndex(p=>p.time>=time);
  const exact=right>=0&&Math.abs(points[right].time-time)<=1e-6;
  const mode=time<first.time?'held-before':time>last.time?'held-after':exact?'sample':'interpolated';
  const gap=mode==='interpolated'?points[right].time-points[right-1].time:0;
  const targets=[];
  for(const [kind,id,list] of [['text',track.textId,c.textCues],['overlay',track.layerId,c.visualLayers]]){
    if(id===null)continue;
    const target=list?.find(q=>q.id===id);
    targets.push({kind,status:!target?'missing':time<target.start||time>=target.end||target.visible===false||target.opacity===0&&!target.hide135||kind==='overlay'&&c.effects42?.composite58?.overlayOpacity===0?'inactive':'active'});
  }
  if(track.mask)targets.push({kind:'mask',status:'active'});
  return {mode,gap,first:first.time,last:last.time,count:points.length,targets,...effectTrackMapping58(c,time,w,h,outW,outH)};
}
export function trackedEffectsClip(c,time,w,h,outW,outH){
  const e=c.effects42,t=e?.track,point=effectTrackPoint(c,time,w,h,outW,outH);if(!e)return c;
  const layers=c.visualLayers?.filter(l=>(e.background?.mode!=='image'||l.id!==e.background.layerId)&&l.id!==e.repair?.plateId);
  const next={...c,...(layers?{visualLayers:layers}:{}),...(point&&t.textId&&c.textCues?{textCues:c.textCues.map(q=>q.id===t.textId?{...q,placement:point}:q)}:{})};
  if(point&&t.layerId&&layers)next.visualLayers=layers.map(l=>l.id===t.layerId?{...l,...point}:l);
  return next;
}
export function effectMaskRect(c,time,w,h,outW,outH){
  const mask=c.effects42?.mask;if(!mask)return null;
  const point=c.effects42?.track?.mask?effectTrackPoint(c,time,w,h,outW,outH):null;
  return {...mask,x:point?.x??mask.x,y:point?.y??mask.y};
}
export function chromaKeyPixels(pixels,color,tolerance,softness){
  if(!(pixels instanceof Uint8ClampedArray)||pixels.length%4||pixels.length>1280*1280*4||typeof color!=='string'||!/^#[0-9a-f]{6}$/i.test(color))throw new Error('Invalid chroma pixels.');
  finite(tolerance,0,1,'chroma tolerance');finite(softness,0,.5,'chroma softness');
  const r=parseInt(color.slice(1,3),16),g=parseInt(color.slice(3,5),16),b=parseInt(color.slice(5,7),16);
  for(let i=0;i<pixels.length;i+=4){
    if(!pixels[i+3])continue;
    const distance=Math.hypot(pixels[i]-r,pixels[i+1]-g,pixels[i+2]-b)/(255*Math.sqrt(3));
    const v=softness===0?(distance>=tolerance?1:0):Math.max(0,Math.min(1,(distance-tolerance)/softness));
    pixels[i+3]=Math.round(pixels[i+3]*v*v*(3-2*v));
  }return pixels;
}

// W43: portable, bounded source-space mattes. Hex encodes one alpha byte per
// cell, never source RGB or model code. Source-time coordinates survive trims.
export const CUTOUT_LIMITS=Object.freeze({edge:128,frames:32,highFrames:16,importBytes:600000,cells:262144});
export const MASK_REFINE_DEFAULT=Object.freeze({feather:0,expand:0,invert:false});
export function hasW43Effects(c){return !!(c.effects42?.cutout||c.effects42?.refine);}
export function hasW45Effects(c){return !!(c.effects42?.enhance||c.effects42?.repair?.plateId);}
export function hasW46Effects(c){return !!c.effects42?.motionRestore;}
export function hasW47Effects(c){return !!c.effects42?.color47;}
export function hasW50Effects(c){return !!c.effects42?.color50;}
export function hasW49Effects(c){return !!c.effects42?.color49;}
export function hasW48Effects(c){return !!c.effects42?.color48;}
export function hasW44Effects(c){const e=c.effects42,m=e?.cutout;return !!(e?.temporal||e?.repair||m&&(m.width>64||m.height>64||m.method==='neural'));}
export function validateCutout(c,m){
  textRecord(m,['width','height','method','frames']);
  const {width:w,height:h}=m;
  if(!Number.isInteger(w)||!Number.isInteger(h)||w<4||h<4||w>CUTOUT_LIMITS.edge||h>CUTOUT_LIMITS.edge||!['seeded','imported','neural'].includes(m.method))throw new Error('Invalid subject matte dimensions or method.');
  let last=-1;const frames=textArray(m.frames,Math.min(w>64||h>64?CUTOUT_LIMITS.highFrames:CUTOUT_LIMITS.frames,Math.floor(CUTOUT_LIMITS.cells/(w*h)))).map(f=>{
    textRecord(f,['time','alpha']);const time=finite(f.time,0,c.source.duration,'matte time');
    if(time<=last||typeof f.alpha!=='string'||f.alpha.length!==w*h*2||!/^[0-9a-f]+$/.test(f.alpha))throw new Error('Invalid subject matte frame.');
    last=time;return Object.freeze({time,alpha:f.alpha});
  });
  if(!frames.length)throw new Error('Choose at least one subject matte.');
  return Object.freeze({width:w,height:h,method:m.method,frames:Object.freeze(frames)});
}
// Metadata imports are data-only. Bound UTF-8 bytes, nesting and object
// count before parsing; reject ambiguous member names, including escaped keys.
function parseEffectJSON67(text,limit,label){
  if(typeof text!=='string'||text.length>limit||new TextEncoder().encode(text).byteLength>limit)throw new Error(label+' file is too large.');
  const invalid=()=>new Error('Invalid '+label.toLowerCase()+' JSON.');
  const stack=[];let containers=0;
  for(let i=0;i<text.length;i++){
    const ch=text[i];
    if(ch==='"'){
      const begin=i;let closed=false;
      while(++i<text.length){if(text[i]==='\\'){i++;continue;}if(text[i]==='"'){closed=true;break;}}
      if(!closed)throw invalid();
      const top=stack.at(-1);let after=i+1;
      while(after<text.length&&/[ \t\r\n]/.test(text[after]))after++;
      if(top?.kind==='{'&&text[after]===':'){
        let key;try{key=JSON.parse(text.slice(begin,i+1));}catch{throw invalid();}
        if(top.keys.has(key)||top.keys.size>=64)throw invalid();top.keys.add(key);
      }
    }else if(ch==='{'||ch==='['){
      if(++containers>4096||stack.length>=12)throw invalid();
      stack.push({kind:ch,keys:ch==='{'?new Set():null});
    }else if(ch==='}'||ch===']'){
      if(stack.pop()?.kind!==(ch==='}'?'{':'['))throw invalid();
    }
  }
  if(stack.length)throw invalid();
  try{return JSON.parse(text);}catch{throw invalid();}
}
export function importSubjectMatte(c,text){
  const v=parseEffectJSON67(text,CUTOUT_LIMITS.importBytes,'Matte');
  textRecord(v,['schema','width','height','frames']);if(!['sarah-subject-matte-v1','sarah-subject-matte-v2'].includes(v.schema)||v.schema==='sarah-subject-matte-v1'&&(v.width>64||v.height>64))throw new Error('Unsupported matte format.');
  return validateCutout(c,{width:v.width,height:v.height,frames:v.frames,method:'imported'});
}
const encodeAlpha=a=>Array.from(a,v=>v.toString(16).padStart(2,'0')).join('');
const decodeAlpha=s=>Uint8ClampedArray.from({length:s.length/2},(_,i)=>parseInt(s.slice(i*2,i*2+2),16));
const matteBytes=createWeightedCache64(DECODE_CACHE64_LIMITS.matteBytes,DECODE_CACHE64_LIMITS.matteEntries);
function decodedMatteFrame(f){if(!Object.isFrozen(f))return decodeAlpha(f.alpha);let a=matteBytes.get(f);if(!a){a=decodeAlpha(f.alpha);matteBytes.set(f,a,a.byteLength+2*f.alpha.length);}return a.slice();}
export function matteAt(m,t,temporal=null){
  const frames=m.frames;let a=frames[0],b=a;
  for(const f of frames){if(f.time<=t)a=f;if(f.time>=t){b=f;break;}b=f;}
  const alpha=decodedMatteFrame(a);if(a===b)return alpha;
  const other=decodedMatteFrame(b),p=Math.max(0,Math.min(1,(t-a.time)/(b.time-a.time)));
  if(temporal?.mode==='nearest')return p<.5?alpha:other;
  if(temporal?.mode==='motion'){
    const w=m.width,h=m.height,centroid=data=>{let x=0,y=0,n=0;for(let i=0;i<data.length;i++){const v=data[i];x+=(i%w)*v;y+=Math.floor(i/w)*v;n+=v;}return n?{x:x/n,y:y/n,n}:null;};
    const c=centroid(alpha),d=centroid(other);
    if(!c||!d||Math.max(c.n,d.n)>Math.min(c.n,d.n)*2.5||Math.hypot((d.x-c.x)/w,(d.y-c.y)/h)>.35)return p<.5?alpha:other;
    const dx=d.x-c.x,dy=d.y-c.y,out=new Uint8ClampedArray(alpha.length);
    const sample=(data,x,y)=>{const i=Math.floor(x),j=Math.floor(y),u=x-i,v=y-j,get=(xx,yy)=>xx<0||yy<0||xx>=w||yy>=h?0:data[yy*w+xx];return (1-v)*((1-u)*get(i,j)+u*get(i+1,j))+v*((1-u)*get(i,j+1)+u*get(i+1,j+1));};
    for(let y=0;y<h;y++)for(let x=0;x<w;x++)out[y*w+x]=sample(alpha,x-dx*p,y-dy*p)*(1-p)+sample(other,x+dx*(1-p),y+dy*(1-p))*p;
    return out;
  }
  for(let i=0;i<alpha.length;i++)alpha[i]=Math.round(alpha[i]+(other[i]-alpha[i])*p);return alpha;
}
// Bounded separable morphology then box feather, including zero padding.
export function refineMatte(alpha,w,h,ref=MASK_REFINE_DEFAULT){
  let a=alpha;const dim=Math.min(w,h),expand=Math.round(Math.abs(ref.expand)*dim),blur=Math.round(ref.feather*dim);
  function pass(input,r,axis,kind){
    if(!r)return input;const out=new Uint8ClampedArray(w*h),length=axis===0?w:h,lines=axis===0?h:w;
    const queue=new Int32Array(length+2*r+1),values=new Uint8Array(length+2*r+1);
    for(let line=0;line<lines;line++){
      const index=i=>axis===0?line*w+i:i*w+line;
      const read=i=>i<0||i>=length?0:input[index(i)];
      let head=0,tail=0,sum=0;
      for(let i=-r;i<length+r;i++){
        const value=read(i),expired=i-2*r-1;
        if(kind==='mean'){sum+=value-read(expired);}
        else{
          while(head<tail&&queue[head]<=expired)head++;
          while(head<tail&&(kind==='max'?values[tail-1]<=value:values[tail-1]>=value))tail--;
          queue[tail]=i;values[tail++]=value;
        }
        if(i>=r)out[index(i-r)]=kind==='mean'?sum/(2*r+1):values[head];
      }
    }return out;
  }
  if(expand){const mode=ref.expand>0?'max':'min';a=pass(pass(a,expand,0,mode),expand,1,mode);}
  if(blur)a=pass(pass(a,blur,0,'mean'),blur,1,'mean');
  if(ref.invert)a=Uint8ClampedArray.from(a,v=>255-v);return a;
}
export function paintSubjectMatte(p,id,{time,x,y,radius,keep}){
  const c=p.clips[locate(p,id)],m=c.effects42?.cutout;if(!m)throw new Error('Choose a subject matte.');
  finite(time,c.start,c.end,'brush time');finite(x,0,1,'brush X');finite(y,0,1,'brush Y');finite(radius,.01,.5,'brush radius');if(typeof keep!=='boolean')throw new Error('Invalid brush mode.');
  const a=matteAt(m,time,c.effects42.temporal);
  for(let j=0;j<m.height;j++)for(let i=0;i<m.width;i++)if(Math.hypot((i+.5)/m.width-x,(j+.5)/m.height-y)<=radius)a[j*m.width+i]=keep?255:0;
  const frames=m.frames.filter(f=>Math.abs(f.time-time)>.001);frames.push({time,alpha:encodeAlpha(a)});frames.sort((a,b)=>a.time-b.time);
  return setClipTools(p,id,{cutout:{...m,frames}});
}
export function removeSubjectMatteFrame(p,id,time){
  const c=p.clips[locate(p,id)],m=c.effects42?.cutout;if(!m)throw new Error('Choose a subject matte.');
  finite(time,0,c.source.duration,'matte time');const frames=m.frames.filter(f=>f.time!==time);
  if(frames.length===m.frames.length)throw new Error('Choose an existing matte frame.');
  if(!frames.length)throw new Error('Keep at least one matte frame, or remove the subject matte.');
  return setClipTools(p,id,{cutout:{...m,frames}});
}
export function correctEffectTrack(p,id,{time,x,y,remove=false}){
  const c=p.clips[locate(p,id)],t=c.effects42?.track;if(!t)throw new Error('Apply tracking first.');
  finite(time,c.start,c.end,'correction time');const points=t.points.filter(q=>Math.abs(q.time-time)>.001);
  if(remove&&points.length===t.points.length)throw new Error('No tracking point at the playhead. Seek to its source time.');
  if(!remove){points.push({time,x:finite(x,0,1,'track X'),y:finite(y,0,1,'track Y')});points.sort((a,b)=>a.time-b.time);}
  return setClipTools(p,id,{track:points.length?{...t,points}:null});
}
// Shape matte at a small output-space grid; shared by WebGL and CPU.
export function shapeMatte(w,h,m,ref=MASK_REFINE_DEFAULT){
  const a=new Uint8ClampedArray(w*h),rx=Math.max(.001,m.width/2+ref.expand),ry=Math.max(.001,m.height/2+ref.expand);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const dx=Math.abs((x+.5)/w-m.x)/rx,dy=Math.abs((y+.5)/h-m.y)/ry,d=m.mode==='ellipse'?Math.hypot(dx,dy):Math.max(dx,dy);
    const dist=(1-d)*Math.min(rx,ry),v=ref.feather?Math.max(0,Math.min(1,.5+dist/ref.feather)):Number(dist>=0);
    a[y*w+x]=255*(ref.invert?1-v:v);
  }return a;
}
// Class-agnostic seeded foreground extraction, not semantic AI. Compare
// colors to central foreground and border backgrounds, then retain only a
// component connected to the seed. Reject ambiguous/empty results.
export function sampleSubjectCutout(c,samples,seed){
  if(!samples.length||!seed||![seed.x,seed.y].every(v=>Number.isFinite(v)&&v>=0&&v<=1))throw new Error('Choose a valid foreground seed.');
  const w=48,h=Math.max(8,Math.min(48,Math.round(48*samples[0].height/samples[0].width))),frames=[];
  let cx=seed.x,cy=seed.y,observed=0;
  const selected=samples.filter((_,i)=>i===0||i===samples.length-1||i%Math.ceil(samples.length/(CUTOUT_LIMITS.frames-2))===0);
  for(const s of selected){
    const colors=Array.from({length:w*h},(_,i)=>{const x=Math.min(s.width-1,Math.floor((i%w+.5)/w*s.width)),y=Math.min(s.height-1,Math.floor((Math.floor(i/w)+.5)/h*s.height)),j=4*(y*s.width+x);return [s.pixels[j],s.pixels[j+1],s.pixels[j+2]];});
    const sx=Math.min(w-1,Math.floor(cx*w)),sy=Math.min(h-1,Math.floor(cy*h)),fg=colors[sy*w+sx],bg=colors.filter((_,i)=>i%w===0||i%w===w-1||i<w||i>=w*(h-1));
    const dist=(a,b)=>(a[0]-b[0])**2+(a[1]-b[1])**2+(a[2]-b[2])**2;
    const nearBg=a=>Math.min(...bg.map(b=>dist(a,b))), contrast=nearBg(fg);
    if(contrast<900){frames.push({time:s.time,alpha:'00'.repeat(w*h)});continue;}
    const eligible=colors.map(a=>dist(a,fg)<Math.min(30000,nearBg(a)*.8)),a=new Uint8ClampedArray(w*h),queue=[sy*w+sx];a[queue[0]]=255;
    for(let k=0;k<queue.length;k++){const i=queue[k],x=i%w,y=Math.floor(i/w);for(const j of [x>0?i-1:-1,x<w-1?i+1:-1,y>0?i-w:-1,y<h-1?i+w:-1])if(j>=0&&eligible[j]&&!a[j]){a[j]=255;queue.push(j);}}
    if(queue.length<4||queue.length>w*h*.9){frames.push({time:s.time,alpha:'00'.repeat(w*h)});continue;}
    cx=queue.reduce((sum,i)=>sum+(i%w+.5)/w,0)/queue.length;cy=queue.reduce((sum,i)=>sum+(Math.floor(i/w)+.5)/h,0)/queue.length;observed++;
    frames.push({time:s.time,alpha:encodeAlpha(a)});
  }
  if(!observed)throw new Error('No distinct foreground matched. Try a contrasting seed or import a semantic matte.');
  return {clipId:c.id,observed,total:selected.length,cutout:validateCutout(c,{width:w,height:h,method:'seeded',frames})};
}

// W44: bounded non-generative object repair. Fill masked cells from the nearest
// known surroundings, then diffuse inside the hole. Never modify known cells.
export function inpaintMaskedPixels(pixels,alpha,w,h,strength=1){
  if(!(pixels instanceof Uint8ClampedArray)||!(alpha instanceof Uint8ClampedArray)||!Number.isInteger(w)||!Number.isInteger(h)||w<2||h<2||w>256||h>256||pixels.length!==w*h*4||alpha.length!==w*h)throw new Error('Invalid inpaint frame.');
  finite(strength,0,1,'repair strength');const n=w*h,filled=new Uint8ClampedArray(pixels),dist=new Int32Array(n).fill(-1),queue=new Int32Array(n);let head=0,tail=0;
  for(let i=0;i<n;i++)if(alpha[i]<32){dist[i]=0;queue[tail++]=i;}
  if(!tail||tail===n)return filled;
  const neighbors=i=>{const x=i%w,y=Math.floor(i/w);return [x?i-1:-1,x<w-1?i+1:-1,y?i-w:-1,y<h-1?i+w:-1];};
  while(head<tail){const i=queue[head++];for(const j of neighbors(i))if(j>=0&&dist[j]<0){dist[j]=dist[i]+1;queue[tail++]=j;for(let k=0;k<3;k++)filled[4*j+k]=filled[4*i+k];}}
  let a=filled;for(let pass=0;pass<4;pass++){const b=new Uint8ClampedArray(a);for(let i=0;i<n;i++)if(dist[i]>0){const ns=neighbors(i).filter(j=>j>=0);for(let k=0;k<3;k++){let sum=a[4*i+k];for(const j of ns)sum+=a[4*j+k];b[4*i+k]=sum/(ns.length+1);}}a=b;}
  for(let i=0;i<n;i++)for(let k=0;k<3;k++)filled[4*i+k]=pixels[4*i+k]+(a[4*i+k]-pixels[4*i+k])*alpha[i]/255*strength;
  return filled;
}

// Compact, data-only local segmentation network. No arbitrary model code,
// URLs, credentials, or model weights are persisted in a draft. NCHW kernels
// use [out,in,y,x] ordering; inference uses RGB [0,1], zero-padded convolution.
export const MATTE_MODEL_LIMITS=Object.freeze({bytes:250000,layers:4,channels:8});
export function parseMatteModel(text){
  const model=parseEffectJSON67(text,MATTE_MODEL_LIMITS.bytes,'Segmentation model');
  return validateMatteModel(model);
}
export function validateMatteModel(model){
  textRecord(model,['schema','layers']);if(model.schema!=='sarah-matte-network-v1')throw new Error('Unsupported segmentation model format.');
  if(Array.isArray(model.layers)&&!model.layers.length)throw new Error('Choose at least one segmentation layer.');
  let inc=3;const layers=textArray(model.layers,MATTE_MODEL_LIMITS.layers).map((l,i,all)=>{
    textRecord(l,['channels','kernel','weights','bias']);
    const k=l.kernel,o=l.channels;if(![1,3].includes(k)||!Number.isInteger(o)||o<1||o>MATTE_MODEL_LIMITS.channels||i===all.length-1&&o!==1)throw new Error('Invalid segmentation layer.');
    const weights=Object.freeze(textArray(l.weights,o*inc*k*k).map(v=>finite(v,-32,32,'model weight'))),bias=Object.freeze(textArray(l.bias,o).map(v=>finite(v,-32,32,'model bias')));
    if(weights.length!==o*inc*k*k||bias.length!==o)throw new Error('Invalid segmentation tensor length.');
    const a=Object.freeze({channels:o,kernel:k,weights,bias});inc=o;return a;
  });return Object.freeze({schema:model.schema,layers:Object.freeze(layers)});
}
export function matteNetworkInput(sample,w,h){
  const rgb=new Float32Array(w*h*3);for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=(Math.min(sample.height-1,Math.floor((y+.5)*sample.height/h))*sample.width+Math.min(sample.width-1,Math.floor((x+.5)*sample.width/w)))*4,j=(y*w+x)*3;for(let k=0;k<3;k++)rgb[j+k]=sample.pixels[i+k]/255;}
  return rgb;
}
export const matteLogitAlpha=v=>Math.round(255/(1+Math.exp(-Math.max(-80,Math.min(80,v)))));
export function inferMatteNetwork(input,w,h,model){
  if(!(input instanceof Float32Array)||input.length!==w*h*3||!Number.isInteger(w)||!Number.isInteger(h)||w<4||h<4||w>128||h>128)throw new Error('Invalid segmentation input.');
  let a=input,inc=3;
  for(const [i,l] of model.layers.entries()){
    const out=new Float32Array(w*h*l.channels),r=(l.kernel-1)/2,last=i===model.layers.length-1;
    for(let y=0;y<h;y++)for(let x=0;x<w;x++)for(let o=0;o<l.channels;o++){
      let z=l.bias[o];
      for(let c=0;c<inc;c++)for(let ky=0;ky<l.kernel;ky++)for(let kx=0;kx<l.kernel;kx++){
        const xx=x+kx-r,yy=y+ky-r;if(xx>=0&&xx<w&&yy>=0&&yy<h)z+=a[(yy*w+xx)*inc+c]*l.weights[((o*inc+c)*l.kernel+ky)*l.kernel+kx];
      }
      out[(y*w+x)*l.channels+o]=last?z:Math.max(0,z);
    }
    a=out;inc=l.channels;
  }return Uint8ClampedArray.from(a,matteLogitAlpha);
}
export async function sampleNeuralMattes(c,samples,model,infer,signal){
  const w=Math.max(4,Math.round(128*c.source.width/Math.max(c.source.width,c.source.height))),h=Math.max(4,Math.round(128*c.source.height/Math.max(c.source.width,c.source.height))),max=Math.min(CUTOUT_LIMITS.highFrames,Math.floor(CUTOUT_LIMITS.cells/(w*h)));
  const chosen=samples.filter((_,i)=>i===0||i===samples.length-1||i%Math.max(1,Math.ceil(samples.length/(max-2)))===0),frames=[];
  for(const s of chosen){if(signal?.aborted)throw new DOMException('Segmentation cancelled.','AbortError');const alpha=await infer(matteNetworkInput(s,w,h),w,h,model);if(signal?.aborted)throw new DOMException('Segmentation cancelled.','AbortError');if(!(alpha instanceof Uint8ClampedArray)||alpha.length!==w*h)throw new Error('Invalid neural matte output.');frames.push({time:s.time,alpha:encodeAlpha(alpha)});await new Promise(resolve=>setTimeout(resolve,0));}
  return validateCutout(c,{width:w,height:h,method:'neural',frames});
}

// W45 explicit 2x geometric resize, never more than the existing render cap.
function upscaledFrameSize(w,h,max){finite(max,2,LIMITS.maxEdge,'output size');const s=Math.min(2,max/Math.max(w,h));return {width:Math.max(2,2*Math.floor(w*s/2)),height:Math.max(2,2*Math.floor(h*s/2))};}
export function fitFrameUpscale(w,h,outW,outH){const s=Math.min(2,outW/w,outH/h),width=Math.min(outW,Math.max(1,Math.round(w*s))),height=Math.min(outH,Math.max(1,Math.round(h*s)));return {width,height,left:Math.floor((outW-width)/2),top:Math.floor((outH-height)/2)};}
// Bounded edge-aware spatial denoise and unsharp mask, alpha unchanged.
export function enhanceVideoPixels(data,w,h,settings){
  if(!(data instanceof Uint8ClampedArray)||!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w*h>1280*1280||data.length!==4*w*h)throw new Error('Invalid enhancement frame.');
  const denoise=finite(settings.denoise,0,1,'denoise'),sharpen=finite(settings.sharpen,0,1,'sharpen');if(!denoise&&!sharpen)return data;
  const source=data.slice();
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=(y*w+x)*4,li=x?i-4:i,ri=x<w-1?i+4:i,ti=y?i-w*4:i,bi=y<h-1?i+w*4:i;
    for(let k=0;k<3;k++){const v=source[i+k],a=source[li+k],b=source[ri+k],c=source[ti+k],d=source[bi+k],avg=(a+b+c+d)*.25;
      const soft=(v+(Math.abs(v-a)<36?a:v)+(Math.abs(v-b)<36?b:v)+(Math.abs(v-c)<36?c:v)+(Math.abs(v-d)<36?d:v))/5;
      data[i+k]=v+(soft-v)*denoise+(v-avg)*sharpen*.65;
    }
  }return data;
}
// Static-camera clean plate: use medians of unmasked pixels at other source
// times. Unseen or inconsistent regions stay transparent for spatial fallback.
// RGB plate is a local media asset, not serialized in the draft JSON.
export function buildTemporalPlate(samples,cutout,temporal=null,refine=null){
  if(!samples.length)throw new Error('No sampled frames for clean plate.');
  const {width:w,height:h}=samples[0];if(w<2||h<2||w>256||h>256||samples.some(s=>s.width!==w||s.height!==h||s.pixels.length!==w*h*4))throw new Error('Invalid plate samples.');
  const step=Math.max(1,Math.ceil(samples.length/32)),chosen=[],masks=[];
  for(const [i,s] of samples.entries())if(i%step===0){const raw=matteAt(cutout,s.time,temporal);if(cutout.method==='seeded'&&!raw.some(v=>v>=32))continue;chosen.push(s);masks.push(refineMatte(raw,cutout.width,cutout.height,refine??MASK_REFINE_DEFAULT));}
  const rgba=new Uint8ClampedArray(w*h*4);let covered=0;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=y*w+x,mx=Math.min(cutout.width-1,Math.floor((x+.5)*cutout.width/w)),my=Math.min(cutout.height-1,Math.floor((y+.5)*cutout.height/h)),j=my*cutout.width+mx,values=[[],[],[]];
    for(let n=0;n<chosen.length;n++)if(masks[n][j]<32){for(let k=0;k<3;k++)values[k].push(chosen[n].pixels[i*4+k]);}
    if(!values[0].length)continue;
    let consistent=true;const rgb=values.map(ch=>{ch.sort((a,b)=>a-b);if(ch[Math.ceil((ch.length-1)*.8)]-ch[Math.floor((ch.length-1)*.2)]>72)consistent=false;return ch[Math.floor(ch.length/2)];});
    if(consistent){rgba.set([...rgb,255],i*4);covered++;}
  }
  if(!covered)throw new Error('No clean background pixels found. Try a smaller matte or another clip.');
  return {width:w,height:h,pixels:rgba,coverage:covered/(w*h),samples:chosen.length};
}

// W46 rolling-shutter approximation. Horizontal row-dependent shear and
// compensating horizontal zoom keep the corrected frame inside the fit rect.
export const MOTION_RESTORE_DEFAULT=Object.freeze({blur:0,angle:0,followTrack:false,rolling:0,denoise:0,chroma:0});
export function rollingFrameTransform(fit,amount){
  finite(amount,-.12,.12,'rolling correction');const cx=fit.left+fit.width/2,cy=fit.top+fit.height/2;
  return {cx,cy,scaleX:1+Math.abs(amount),skewX:amount*fit.width/fit.height};
}
export function rollingFramePoint(fit,point,amount){
  if(amount===0)return point;const {cx,cy,scaleX,skewX}=rollingFrameTransform(fit,amount);return {x:cx+(point.x-cx)*scaleX+(point.y-cy)*skewX,y:point.y};
}
export function motionRestoreVector(c,time,w,h,sourceW=c.source.width,sourceH=c.source.height){
  const v=c.effects42?.motionRestore;if(!v?.blur)return {x:0,y:0};
  const r=Math.max(1,Math.max(w,h)*.012)*v.blur;
  let angle=v.angle*Math.PI/180;
  if(v.followTrack){
    const a=effectTrackPoint(c,Math.max(c.start,time-.05),sourceW,sourceH,w,h),b=effectTrackPoint(c,Math.min(c.end,time+.05),sourceW,sourceH,w,h);
    if(!a||!b)return {x:0,y:0};const dx=(b.x-a.x)*w,dy=(b.y-a.y)*h;if(Math.hypot(dx,dy)<.1)return {x:0,y:0};angle=Math.atan2(dy,dx);
  }
  return {x:Math.cos(angle)*r,y:Math.sin(angle)*r};
}
// Luma-guided cross-neighbor denoising keeps high-contrast edges; independent
// chroma averaging suppresses color speckle. Optional five-tap directional blur
// runs on the restored pixels. One caller-owned canvas readback/writeback.
export function restoreMotionPixels(pixels,w,h,v,vector={x:0,y:0}){
  if(!(pixels instanceof Uint8ClampedArray)||!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w*h>1280*1280||pixels.length!==w*h*4)throw new Error('Invalid restoration frame.');
  const denoise=finite(v.denoise,0,1,'luma denoise'),chroma=finite(v.chroma,0,1,'chroma denoise'),dx=finite(vector.x,-20,20,'blur X'),dy=finite(vector.y,-20,20,'blur Y');
  if(denoise||chroma){
    const src=pixels.slice(),n=w*h,luma=new Uint8Array(n);
    for(let q=0;q<n;q++){const i=q*4;luma[q]=(77*src[i]+150*src[i+1]+29*src[i+2]+128)>>8;}
    const threshold=12+42*Math.max(denoise,chroma);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const q=y*w+x,i=q*4,base=luma[q];let sr=src[i]*2,sg=src[i+1]*2,sb=src[i+2]*2,sl=base*2,weight=2;
      for(let k=0;k<4;k++){const j=k===0?(x?q-1:q):k===1?(x<w-1?q+1:q):k===2?(y?q-w:q):(y<h-1?q+w:q);if(j===q)continue;const a=Math.max(0,1-Math.abs(luma[j]-base)/threshold),p=j*4;sr+=src[p]*a;sg+=src[p+1]*a;sb+=src[p+2]*a;sl+=luma[j]*a;weight+=a;}
      const ml=sl/weight,l=base+(ml-base)*denoise;
      pixels[i]=l+(src[i]-base)*(1-chroma)+(sr/weight-ml)*chroma;
      pixels[i+1]=l+(src[i+1]-base)*(1-chroma)+(sg/weight-ml)*chroma;
      pixels[i+2]=l+(src[i+2]-base)*(1-chroma)+(sb/weight-ml)*chroma;
    }
  }
  if(Math.hypot(dx,dy)>=.5){
    const src=pixels.slice(),ix=[-dx,-dx*.5,0,dx*.5,dx].map(Math.round),iy=[-dy,-dy*.5,0,dy*.5,dy].map(Math.round);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const i=4*(y*w+x);let r=0,g=0,b=0;
      for(let k=0;k<5;k++){const j=4*(Math.max(0,Math.min(h-1,y+iy[k]))*w+Math.max(0,Math.min(w-1,x+ix[k])));r+=src[j];g+=src[j+1];b+=src[j+2];}
      pixels[i]=r*.2;pixels[i+1]=g*.2;pixels[i+2]=b*.2;
    }
  }
  return pixels;
}
// W66 preview-only policy. Existing effect-specific caps always win;
// viewport and input modality do not alter the project or export plan.
export function previewEdge66(base,mode='auto',mobile=false){
  if(!Number.isFinite(base)||base<2||base>960||!['auto','detail','original','eco'].includes(mode))throw new Error('Invalid preview quality.');
  return Math.min(base,mode==='eco'?480:mode==='auto'&&mobile?640:960);
}
// A picture that stands still is drawn as large as this screen really shows it.
// frame: its shape; box: its place on the page in CSS pixels. Never below low.
export function sharpPreviewEdge93(frame,box,ratio=1,low=640,limit=1440){
  const all=[frame?.width,frame?.height,box?.width,box?.height,ratio,low,limit];
  if(!all.every(n=>Number.isFinite(n)&&n>0))return low;
  const shown=Math.max(frame.width,frame.height)*Math.min(box.width/frame.width,box.height/frame.height)*Math.min(3,ratio),edge=2*Math.ceil(Math.min(1440,limit,shown)/2);
  return edge>low*1.08?edge:low;
}
// Original size, chosen by hand: the picture's own size up to 4K, reached in steps,
// each only when the last one says that the next stays under most milliseconds.
export function originalPreviewEdge99(own,low,limit){return Number.isFinite(own)&&own>low?Math.max(low,2*Math.floor(Math.min(own,limit)/2)):low;}
export function originalPreviewLimit99(edge,ms,most=700){return Math.min(3840,Math.max(480,Math.floor(edge*Math.min(2,Math.sqrt(most/Math.max(1,ms))))));}
// The first video sets the project's size. Where the shown clip has another
// size, name the project's too, or a small picture of a large clip is a riddle.
export function previewSizeText99(width,height,clip,playing,project){
  const other=project&&clip&&(Math.max(project.width,project.height)!==Math.max(clip.width,clip.height)||Math.min(project.width,project.height)!==Math.min(clip.width,clip.height));
  return (playing?'Playing ':'Shown ')+width+' × '+height+(other?' · project '+project.width+' × '+project.height:'')+(clip?' · clip '+clip.width+' × '+clip.height:'');
}
// How large the next still picture may be, from how long this one took.
export function sharpPreviewLimit93(edge,ms){return ms>200?Math.max(320,Math.floor(edge*Math.sqrt(160/ms))):ms<80?Math.min(1440,Math.ceil(edge*1.5)):edge;}
// Before / After: the clip's own picture, cut, turned and framed as now, and nothing else.
const PLAIN93=Object.freeze(['id','source','start','end','volume','speed','orient','framing','reframeKeys','motionKeys']);
export function plainClip93(c){return {...Object.fromEntries(PLAIN93.filter(k=>Object.hasOwn(c,k)).map(k=>[k,c[k]])),grade:NEUTRAL,title:''};}
export function lookChanged93(c){
  return !!c&&(Object.keys(NEUTRAL).some(k=>c.grade?.[k])||!!c.title?.trim()||!!c.textCues?.length||!!c.visualLayers?.length||
    ['advancedGrade','effects42','effect123','visualEffects'].some(k=>Object.hasOwn(c,k)));
}
export function restorationPreviewEdge(p){
  // Pixel-heavy preview uses a smaller canvas; export retains its chosen cap.
  if(p.clips.some(c=>c.effects42?.color47||c.effects42?.color48||c.effects42?.color49||c.effects42?.color50))return 480;
  if(p.clips.some(c=>{const v=c.effects42?.motionRestore;return v&&(v.blur||v.denoise||v.chroma);}))return 480;
  if(p.clips.some(c=>c.effects42?.enhance?.denoise||c.effects42?.enhance?.sharpen))return 720;
  return 960;
}

// W47 SDR color pipeline. LUTs store a bounded 16-bit quantized cube, red
// fastest, in draft-safe hex. No code, source pixels, or remote URLs.
// Colour work on whole pictures goes up to 4K, also square and upright.
const COLOUR99_PIXELS=3840*2160;
export const COLOR47_LOOKS=Object.freeze(['none','warm-film','cool-teal','soft-film','monochrome']);
export const COLOR47_DEFAULT=Object.freeze({look:'none',mix:1,gain:Object.freeze([1,1,1]),offset:Object.freeze([0,0,0])});
export const LUT47_LIMITS=Object.freeze({size:33,textBytes:4*1024*1024});
const clampColor47=v=>Math.max(0,Math.min(1,v));
function colorTriple(v,lo,hi,label){const a=textArray(v,3);if(a.length!==3)throw new Error('Invalid '+label);return Object.freeze(a.map(n=>finite(n,lo,hi,label)));}
export function validateLut47(lut){
  textRecord(lut,['title','size','min','max','data']);
  if(typeof lut.title!=='string'||lut.title.length>100||/[\x00-\x1f\x7f"]/u.test(lut.title)||!Number.isInteger(lut.size)||lut.size<2||lut.size>LUT47_LIMITS.size)throw new Error('Invalid 3D LUT.');
  const min=colorTriple(lut.min,-16,16,'LUT domain'),max=colorTriple(lut.max,-16,16,'LUT domain');
  if(min.some((v,i)=>max[i]-v<.000001)||typeof lut.data!=='string'||lut.data.length!==lut.size**3*12||!/^[0-9a-f]+$/.test(lut.data))throw new Error('Invalid LUT data or domain.');
  return Object.freeze({title:lut.title,size:lut.size,min,max,data:lut.data});
}
export function parseCube47(text){
  if(typeof text!=='string'||text.length>LUT47_LIMITS.textBytes)throw new Error('LUT file is too large.');
  let title='Imported LUT',size=0,min=[0,0,0],max=[1,1,1],titleSeen=false,minSeen=false,maxSeen=false,rows=[];
  for(const raw of text.replace(/^\uFEFF/,'').split(/\r?\n/)){
    const line=raw.trim();if(!line||line.startsWith('#'))continue;
    if(/^TITLE\s/.test(line)){if(titleSeen||rows.length)throw new Error('Unexpected LUT title.');const m=line.match(/^TITLE\s+"([^"]{0,100})"\s*(?:#.*)?$/);if(!m)throw new Error('Invalid LUT title.');title=m[1];titleSeen=true;continue;}
    const parts=line.split('#')[0].trim().split(/\s+/),key=parts[0];
    if(key==='LUT_3D_SIZE'){if(size||rows.length||parts.length!==2||!/^\d+$/.test(parts[1]))throw new Error('Invalid 3D LUT size.');size=Number(parts[1]);if(size<2||size>LUT47_LIMITS.size)throw new Error('Choose a 2–33 edge 3D LUT.');continue;}
    if(key==='DOMAIN_MIN'||key==='DOMAIN_MAX'){if(rows.length||parts.length!==4||(key==='DOMAIN_MIN'?minSeen:maxSeen))throw new Error('Invalid LUT domain.');const q=parts.slice(1).map(Number);if(key==='DOMAIN_MIN'){min=q;minSeen=true;}else{max=q;maxSeen=true;}continue;}
    if(!size||parts.length!==3||parts.some(s=>!/^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i.test(s))||rows.length>=size**3)throw new Error('Unsupported or malformed 3D LUT.');
    const rgb=parts.map(Number);if(rgb.some(v=>!Number.isFinite(v)||v<0||v>1))throw new Error('SDR LUT values must be in [0,1].');
    rows.push(rgb.map(v=>Math.round(v*65535).toString(16).padStart(4,'0')).join(''));
  }
  if(!size||rows.length!==size**3)throw new Error('Incomplete 3D LUT.');
  return validateLut47({title,size,min,max,data:rows.join('')});
}
export function exportCube47(lut){
  const v=validateLut47(lut),lines=['TITLE "'+v.title+'"','LUT_3D_SIZE '+v.size,'DOMAIN_MIN '+v.min.join(' '),'DOMAIN_MAX '+v.max.join(' ')];
  for(let i=0;i<v.data.length;i+=12)lines.push([0,4,8].map(k=>(parseInt(v.data.slice(i+k,i+k+4),16)/65535).toFixed(8)).join(' '));return lines.join('\n')+'\n';
}
export function validateColor47(v){
  textRecord(v,['look','mix','gain','offset'],['lut']);if(!COLOR47_LOOKS.includes(v.look))throw new Error('Unknown cinematic look.');
  return Object.freeze({look:v.look,mix:finite(v.mix,0,1,'color mix'),gain:colorTriple(v.gain,.5,2,'color gain'),offset:colorTriple(v.offset,-.25,.25,'color offset'),...(Object.hasOwn(v,'lut')?{lut:validateLut47(v.lut)}:{})});
}
const cubeCache47=createWeightedCache64(DECODE_CACHE64_LIMITS.cubeBytes,DECODE_CACHE64_LIMITS.cubeEntries);
export function clearDecodedCaches64(){matteBytes.clear();cubeCache47.clear();memo99.look=memo99.selective=memo99.layers=null;}
export function decodedCacheStats64(){return {matte:{bytes:matteBytes.bytes,entries:matteBytes.size},cube:{bytes:cubeCache47.bytes,entries:cubeCache47.size}};}
function decodedCube47(lut){let a=cubeCache47.get(lut);if(!a){a=new Uint16Array(lut.data.length/4);for(let i=0;i<a.length;i++)a[i]=parseInt(lut.data.slice(i*4,i*4+4),16);if(Object.isFrozen(lut))cubeCache47.set(lut,a,a.byteLength+2*lut.data.length+2*lut.title.length);}return a;}
export function sampleCube47(lut,r,g,b,decoded=decodedCube47(lut),out=[0,0,0]){
  const n=lut.size,m=n-1,x=clampColor47((r-lut.min[0])/(lut.max[0]-lut.min[0]))*m,y=clampColor47((g-lut.min[1])/(lut.max[1]-lut.min[1]))*m,z=clampColor47((b-lut.min[2])/(lut.max[2]-lut.min[2]))*m;
  const x0=Math.floor(x),y0=Math.floor(y),z0=Math.floor(z),x1=Math.min(m,x0+1),y1=Math.min(m,y0+1),z1=Math.min(m,z0+1),u=x-x0,v=y-y0,w=z-z0;
  const a=3*(x0+n*(y0+n*z0)),c=3*(x1+n*(y0+n*z0)),d=3*(x0+n*(y1+n*z0)),e=3*(x1+n*(y1+n*z0)),f=3*(x0+n*(y0+n*z1)),h=3*(x1+n*(y0+n*z1)),i=3*(x0+n*(y1+n*z1)),j=3*(x1+n*(y1+n*z1));
  for(let k=0;k<3;k++)out[k]=((1-w)*((1-v)*(decoded[a+k]*(1-u)+decoded[c+k]*u)+v*(decoded[d+k]*(1-u)+decoded[e+k]*u))+w*((1-v)*(decoded[f+k]*(1-u)+decoded[h+k]*u)+v*(decoded[i+k]*(1-u)+decoded[j+k]*u)))/65535;
  return out;
}
function transformColor47(r0,g0,b0,v,table,out){
  const {gain,offset,mix,look}=v;
  const r=clampColor47(r0*gain[0]+offset[0]),g=clampColor47(g0*gain[1]+offset[1]),b=clampColor47(b0*gain[2]+offset[2]),l=.2126*r+.7152*g+.0722*b;
  let x=r,y=g,z=b;
  if(look==='warm-film'){x=clampColor47((r-.5)*1.08+.53+.045*l);y=clampColor47((g-.5)*1.04+.5);z=clampColor47((b-.5)*.94+.48-.025*l);}
  else if(look==='cool-teal'){x=clampColor47(r-.055*(1-l)+.035*l);y=clampColor47(g+.025*(1-l));z=clampColor47(b+.055*(1-l)-.025*l);}
  else if(look==='soft-film'){x=.06+.87*(l+.8*(r-l));y=.06+.87*(l+.8*(g-l));z=.06+.87*(l+.8*(b-l));}
  else if(look==='monochrome')x=y=z=l;
  if(table){sampleCube47(v.lut,x,y,z,table,out);x=out[0];y=out[1];z=out[2];}
  out[0]=r+(x-r)*mix;out[1]=g+(y-g)*mix;out[2]=b+(z-b)*mix;return out;
}
// Looks, selective colour and skin tone cost most of all colour changes, and a
// video repeats its colours from picture to picture. So each result is kept
// under its complete input colour: the same bytes as before, only sooner. A
// colour that lands on a used place replaces it. Each kind keeps one set of
// changes at a time, and only settings that can no longer change.
const MEMO99_BITS=20,memo99={look:null,selective:null,layers:null};
function colourMemo99(kind,v,pixels){
  // A text names its settings completely, so it cannot change either.
  if(typeof v!=='string'&&!Object.isFrozen(v)||pixels<65536)return null;
  const m=memo99[kind]??(memo99[kind]={v:null,keys:new Int32Array(1<<MEMO99_BITS),values:new Int32Array(1<<MEMO99_BITS)});
  if(m.v!==v){m.keys.fill(-1);m.v=v;}
  return m;
}
export function applyColor47Pixels(data,v){
  if(!(data instanceof Uint8ClampedArray)||data.length%4||data.length>COLOUR99_PIXELS*4)throw new Error('Invalid color frame.');
  const table=v.lut?decodedCube47(v.lut):null,out=[0,0,0],memo=colourMemo99('look',v,data.length/4),keys=memo?.keys,values=memo?.values;
  for(let i=0;i<data.length;i+=4){
    let colour=0,place=0;
    if(memo){
      colour=data[i]|data[i+1]<<8|data[i+2]<<16;place=Math.imul(colour,0x9E3779B1)>>>32-MEMO99_BITS;
      if(keys[place]===colour){const known=values[place];data[i]=known&255;data[i+1]=known>>8&255;data[i+2]=known>>16&255;continue;}
    }
    transformColor47(data[i]/255,data[i+1]/255,data[i+2]/255,v,table,out);data[i]=out[0]*255;data[i+1]=out[1]*255;data[i+2]=out[2]*255;
    if(memo){keys[place]=colour;values[place]=data[i]|data[i+1]<<8|data[i+2]<<16;}
  }
  return data;
}
export function bakeColor47(settings,size=17){
  const v=validateColor47(settings);if(!Number.isInteger(size)||size<2||size>33)throw new Error('Invalid LUT size.');
  const table=v.lut?decodedCube47(v.lut):null,out=[0,0,0],rows=[];
  for(let b=0;b<size;b++)for(let g=0;g<size;g++)for(let r=0;r<size;r++){transformColor47(r/(size-1),g/(size-1),b/(size-1),v,table,out);rows.push(out.map(q=>Math.round(clampColor47(q)*65535).toString(16).padStart(4,'0')).join(''));}
  return validateLut47({title:'SARAH W47 color look',size,min:[0,0,0],max:[1,1,1],data:rows.join('')});
}
// Local source-frame statistics, no media is retained or transmitted.
export function colorStats47(data){
  if(!(data instanceof Uint8ClampedArray)||data.length%4||data.length>256*256*4)throw new Error('Invalid color sample.');
  const sums=[0,0,0],sq=[0,0,0],hist=new Uint32Array(256);let n=0;
  for(let i=0;i<data.length;i+=4){if(data[i+3]<128)continue;n++;for(let k=0;k<3;k++){const v=data[i+k]/255;sums[k]+=v;sq[k]+=v*v;}hist[Math.round(.2126*data[i]+.7152*data[i+1]+.0722*data[i+2])]++;}
  if(!n)throw new Error('No visible pixels for color analysis.');
  const mean=sums.map(v=>v/n),sd=sq.map((v,k)=>Math.sqrt(Math.max(0,v/n-mean[k]**2)));
  const q=p=>{let count=0;for(let i=0;i<256;i++){count+=hist[i];if(count>=n*p)return i/255;}return 1;};
  return {mean,sd,low:q(.05),high:q(.95)};
}
function correction47(gain,offset){return {gain:gain.map(v=>Math.max(.5,Math.min(2,v))),offset:offset.map(v=>Math.max(-.25,Math.min(.25,v)))};}
export function autoColor47(stats){
  const mean=(stats.mean[0]+stats.mean[1]+stats.mean[2])/3,span=stats.high-stats.low;
  const contrast=span>.08?Math.max(.75,Math.min(1.45,.82/span)):1;
  const gain=stats.mean.map(v=>Math.max(.85,Math.min(1.18,mean/Math.max(.04,v)))*contrast);
  const off=Math.max(-.15,Math.min(.15,.09-stats.low*contrast));
  return correction47(gain,[off,off,off]);
}
export function matchColor47(stats,reference){
  const gain=stats.sd.map((s,i)=>s>.015?Math.max(.7,Math.min(1.5,reference.sd[i]/s)):1);
  return correction47(gain,stats.mean.map((v,i)=>reference.mean[i]-v*gain[i]));
}
// Final composed preview scopes, sampled to a bounded grid.
export function videoScopes47(data,w,h,bins=64){
  if(!(data instanceof Uint8ClampedArray)||!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w*h>256*256||data.length!==w*h*4||bins!==64)throw new Error('Invalid scope sample.');
  const hist=[new Uint32Array(bins),new Uint32Array(bins),new Uint32Array(bins)],wave=new Uint32Array(bins*bins),parade=hist.map(()=>new Uint32Array(bins*bins)),vector=new Uint32Array(bins*bins);
  const bucket=v=>Math.max(0,Math.min(bins-1,Math.floor(v*bins)));
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=(y*w+x)*4;if(data[i+3]<128)continue;const r=data[i]/255,g=data[i+1]/255,b=data[i+2]/255,l=.2126*r+.7152*g+.0722*b,col=bucket(x/w);
    wave[(bins-1-bucket(l))*bins+col]++;
    for(const [k,v] of [r,g,b].entries()){hist[k][bucket(v)]++;parade[k][(bins-1-bucket(v))*bins+col]++;}
    vector[(bins-1-bucket(.5+(r-l)/1.5748))*bins+bucket(.5+(b-l)/1.8556)]++;
  }return {bins,hist,wave,parade,vector};
}

// W48 selective SDR grading. Five fixed-input curve nodes per channel,
// three luma-weighted color wheels, HSL key, warm-hue correction and finish.
const curveDefault48=Object.freeze([0,.25,.5,.75,1]);
const wheelDefault48=Object.freeze({hue:0,amount:0,lift:0});
export const COLOR48_DEFAULT=Object.freeze({
  secondary:Object.freeze({enabled:false,hue:30,width:35,softness:.3,satMin:.12,satMax:1,lumMin:.05,lumMax:.95,invert:false,shift:0,saturation:0,lightness:0}),
  curves:Object.freeze({master:curveDefault48,red:curveDefault48,green:curveDefault48,blue:curveDefault48}),
  wheels:Object.freeze({shadows:wheelDefault48,midtones:wheelDefault48,highlights:wheelDefault48}),
  skin:Object.freeze({amount:0,target:32}),
  grain:Object.freeze({amount:0,size:2}),
  vignette:Object.freeze({amount:0,radius:.65,feather:.4})
});
export const CURVE48_CHANNELS=Object.freeze(['master','red','green','blue']);
export const WHEEL48_TONES=Object.freeze(['shadows','midtones','highlights']);
export function validateColor48(v){
  textRecord(v,Object.keys(COLOR48_DEFAULT));const d=COLOR48_DEFAULT,s=v.secondary;
  textRecord(s,Object.keys(d.secondary));if(typeof s.enabled!=='boolean'||typeof s.invert!=='boolean')throw new Error('Invalid secondary mask mode.');
  const secondary=Object.freeze({enabled:s.enabled,hue:finite(s.hue,0,360,'mask hue'),width:finite(s.width,1,180,'mask width'),softness:finite(s.softness,0,1,'mask softness'),satMin:finite(s.satMin,0,1,'saturation minimum'),satMax:finite(s.satMax,0,1,'saturation maximum'),lumMin:finite(s.lumMin,0,1,'lightness minimum'),lumMax:finite(s.lumMax,0,1,'lightness maximum'),invert:s.invert,shift:finite(s.shift,-180,180,'hue shift'),saturation:finite(s.saturation,-1,1,'saturation adjustment'),lightness:finite(s.lightness,-1,1,'lightness adjustment')});
  if(secondary.satMin>secondary.satMax||secondary.lumMin>secondary.lumMax)throw new Error('Mask minimum must not exceed maximum.');
  textRecord(v.curves,CURVE48_CHANNELS);const curves={};for(const key of CURVE48_CHANNELS){const a=textArray(v.curves[key],5);if(a.length!==5)throw new Error('Curve requires five control points.');curves[key]=Object.freeze(a.map(q=>finite(q,0,1,'curve point')));}
  textRecord(v.wheels,WHEEL48_TONES);const wheels={};for(const key of WHEEL48_TONES){const a=v.wheels[key];textRecord(a,Object.keys(wheelDefault48));wheels[key]=Object.freeze({hue:finite(a.hue,0,360,'wheel hue'),amount:finite(a.amount,0,1,'wheel tint'),lift:finite(a.lift,-.25,.25,'wheel brightness')});}
  for(const key of ['skin','grain','vignette'])textRecord(v[key],Object.keys(d[key]));
  return Object.freeze({secondary,curves:Object.freeze(curves),wheels:Object.freeze(wheels),skin:Object.freeze({amount:finite(v.skin.amount,0,1,'skin-tone strength'),target:finite(v.skin.target,15,55,'skin target hue')}),grain:Object.freeze({amount:finite(v.grain.amount,0,1,'grain strength'),size:finite(v.grain.size,1,5,'grain size')}),vignette:Object.freeze({amount:finite(v.vignette.amount,0,1,'vignette strength'),radius:finite(v.vignette.radius,.1,1,'vignette radius'),feather:finite(v.vignette.feather,.05,1,'vignette feather')})});
}
const wrap48=h=>((h%360)+360)%360;
const deltaHue48=(a,b)=>((b-a+540)%360)-180;
const smooth48=(a,b,x)=>{if(a===b)return x<a?0:1;const t=clampColor47((x-a)/(b-a));return t*t*(3-2*t);};
export function rgbToHsl48(r,g,b,out=[0,0,0]){
  const mx=Math.max(r,g,b),mn=Math.min(r,g,b),d=mx-mn,l=(mx+mn)/2;let h=0,s=0;
  if(d>1e-8){s=d/(1-Math.abs(2*l-1));h=mx===r?60*((g-b)/d):mx===g?60*((b-r)/d+2):60*((r-g)/d+4);}
  out[0]=wrap48(h);out[1]=clampColor47(s);out[2]=l;return out;
}
export function hslToRgb48(h,s,l,out=[0,0,0]){
  h=wrap48(h)/60;const c=(1-Math.abs(2*l-1))*s,x=c*(1-Math.abs(h%2-1)),m=l-c/2;let r=0,g=0,b=0;
  if(h<1){r=c;g=x;}else if(h<2){r=x;g=c;}else if(h<3){g=c;b=x;}else if(h<4){g=x;b=c;}else if(h<5){r=x;b=c;}else{r=c;b=x;}
  out[0]=r+m;out[1]=g+m;out[2]=b+m;return out;
}
const range48=(v,lo,hi,f)=>v<lo?(f?1-smooth48(0,f,lo-v):0):v>hi?(f?1-smooth48(0,f,v-hi):0):1;
export function secondaryWeight48(hsl,s){
  if(!s.enabled)return 0;
  const [h,sat,l]=hsl,d=Math.abs(deltaHue48(h,s.hue)),f=s.softness*.18;
  const hue=s.width>=180?1:d<=s.width?1:s.softness?1-smooth48(s.width,s.width+(180-s.width)*s.softness*.45,d):0;
  const weight=hue*range48(sat,s.satMin,s.satMax,f)*range48(l,s.lumMin,s.lumMax,f);
  return s.invert?1-weight:weight;
}
export function skinWeight48(hsl){
  const [h,s,l]=hsl,d=Math.abs(deltaHue48(h,32));
  return (1-smooth48(18,42,d))*range48(s,.16,.82,.10)*range48(l,.15,.83,.10);
}
export function curveValue48(points,x){
  const z=clampColor47(x)*4,i=Math.min(3,Math.floor(z)),t=z-i;return points[i]+(points[i+1]-points[i])*t;
}
const cache48=new WeakMap();
function compile48(v){
  let c=cache48.get(v);if(c)return c;
  const curves=['red','green','blue'].map(k=>Float32Array.from({length:256},(_,i)=>curveValue48(v.curves[k],curveValue48(v.curves.master,i/255))));
  const wheels=WHEEL48_TONES.map(k=>{const a=v.wheels[k],rgb=hslToRgb48(a.hue,1,.5),l=.2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];return {rgb:rgb.map(q=>(q-l)*a.amount*.24),lift:a.lift};});
  const wheelActive=WHEEL48_TONES.some(k=>v.wheels[k].amount||v.wheels[k].lift);
  c={curves,wheels,wheelActive};if(Object.isFrozen(v))cache48.set(v,c);return c;
}
export function colorAdjust48Active(v){return !!(v&&(v.secondary.enabled||v.skin.amount||CURVE48_CHANNELS.some(k=>v.curves[k].some((q,i)=>q!==curveDefault48[i]))||WHEEL48_TONES.some(k=>v.wheels[k].amount||v.wheels[k].lift)));}
export function applyColor48Pixels(data,v){
  if(!(data instanceof Uint8ClampedArray)||data.length%4||data.length>COLOUR99_PIXELS*4)throw new Error('Invalid secondary color frame.');
  if(!colorAdjust48Active(v))return data;
  const {curves,wheels,wheelActive}=compile48(v),origin=[0,0,0],hsl=[0,0,0],rgb=[0,0,0],sec=v.secondary,skin=v.skin,selective=sec.enabled||skin.amount;
  const memo=selective?colourMemo99('selective',v,data.length/4):null,keys=memo?.keys,values=memo?.values;
  for(let i=0;i<data.length;i+=4){
    let colour=0,place=0;
    if(memo){
      colour=data[i]|data[i+1]<<8|data[i+2]<<16;place=Math.imul(colour,0x9E3779B1)>>>32-MEMO99_BITS;
      if(keys[place]===colour){const known=values[place];data[i]=known&255;data[i+1]=known>>8&255;data[i+2]=known>>16&255;continue;}
    }
    if(selective)rgbToHsl48(data[i]/255,data[i+1]/255,data[i+2]/255,origin);
    let r=curves[0][data[i]],g=curves[1][data[i+1]],b=curves[2][data[i+2]];
    if(wheelActive){const l=.2126*r+.7152*g+.0722*b,sh=Math.max(0,1-2*l),hi=Math.max(0,2*l-1),mid=1-Math.abs(2*l-1);
      for(let k=0;k<3;k++){const a=k===0?sh:k===1?mid:hi,q=wheels[k];r+=(q.rgb[0]+q.lift)*a;g+=(q.rgb[1]+q.lift)*a;b+=(q.rgb[2]+q.lift)*a;}
    }
    r=clampColor47(r);g=clampColor47(g);b=clampColor47(b);
    if(selective){const mask=secondaryWeight48(origin,sec),skinMix=skin.amount*skinWeight48(origin);if(mask||skinMix){
      rgbToHsl48(r,g,b,hsl);
      hsl[0]=wrap48(hsl[0]+sec.shift*mask);
      hsl[1]=clampColor47(hsl[1]+sec.saturation*mask*(sec.saturation>=0?1-hsl[1]:hsl[1]));
      hsl[2]=clampColor47(hsl[2]+sec.lightness*mask*(sec.lightness>=0?1-hsl[2]:hsl[2]));
      hsl[0]=wrap48(hsl[0]+deltaHue48(hsl[0],skin.target)*skinMix);
      hslToRgb48(hsl[0],hsl[1],hsl[2],rgb);r=rgb[0];g=rgb[1];b=rgb[2];
    }}
    data[i]=r*255;data[i+1]=g*255;data[i+2]=b*255;
    if(memo){keys[place]=colour;values[place]=data[i]|data[i+1]<<8|data[i+2]<<16;}
  }return data;
}
// Diagnostic mask is from the same input to secondary grading, not the
// corrected output. Sample a bounded raster for the inspector only.
export function secondaryMask48(data,w,h,v,kind='secondary'){
  if(!(data instanceof Uint8ClampedArray)||data.length!==w*h*4||!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w*h>1280*1280||!['secondary','skin'].includes(kind))throw new Error('Invalid mask preview.');
  const scale=Math.min(1,128/Math.max(w,h)),width=Math.max(1,Math.round(w*scale)),height=Math.max(1,Math.round(h*scale)),alpha=new Uint8ClampedArray(width*height),hsl=[0,0,0];
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){const i=4*(Math.min(h-1,Math.floor((y+.5)*h/height))*w+Math.min(w-1,Math.floor((x+.5)*w/width)));rgbToHsl48(data[i]/255,data[i+1]/255,data[i+2]/255,hsl);alpha[y*width+x]=(kind==='skin'?skinWeight48(hsl):secondaryWeight48(hsl,v.secondary))*data[i+3];}
  return {width,height,alpha};
}
function noise48(x,y,frame){let seed=Math.imul(x+1,0x1f123bb5)^Math.imul(y+1,0x5f356495)^Math.imul(frame+1,0x2c1b3c6d);seed=Math.imul(seed^(seed>>>16),0x45d9f3b);seed=Math.imul(seed^(seed>>>16),0x45d9f3b);return ((seed^(seed>>>16))>>>0)/4294967295*2-1;}
export function applyFinish48(data,w,h,v,time){
  if(!(data instanceof Uint8ClampedArray)||!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w*h>COLOUR99_PIXELS||data.length!==w*h*4)throw new Error('Invalid finishing frame.');
  const grain=v.grain,vig=v.vignette;if(!grain.amount&&!vig.amount)return data;const frame=Math.floor(time*30+1e-7),step=640/(Math.max(w,h)*grain.size);
  // Each column's part of the distance is the same in every row, and inside the
  // clear middle, or where no change is left, nothing needs to be calculated.
  const across=Float64Array.from({length:w},(_,x)=>((x+.5)/w*2-1)**2),clear=vig.radius*.999999,end=vig.radius+vig.feather;
  for(let y=0;y<h;y++){const ny=((y+.5)/h*2-1)**2,gy=Math.floor(y*step);let gx=-1,noise=0;for(let x=0;x<w;x++){
    const i=4*(y*w+x),d=vig.amount?Math.sqrt(across[x]+ny)/Math.SQRT2:0,edge=vig.amount&&d>clear?1-vig.amount*smooth48(vig.radius,end,d):1;
    if(!grain.amount){if(edge!==1){data[i]*=edge;data[i+1]*=edge;data[i+2]*=edge;}continue;}
    const column=Math.floor(x*step);if(column!==gx){gx=column;noise=noise48(column,gy,frame);}
    const l=(.2126*data[i]+.7152*data[i+1]+.0722*data[i+2])/255,n=noise*grain.amount*24*(.35+.65*(1-Math.abs(2*l-1)))*Math.min(1,l*12,(1-l)*12);
    data[i]=(data[i]+n)*edge;data[i+1]=(data[i+1]+n)*edge;data[i+2]=(data[i+2]+n)*edge;
  }}return data;
}

// W49: ordered, bounded per-clip grading layers. Tracked masks own their
// source-time samples, independent of W42 overlay/background tracking.
export const COLOR49_LIMITS=Object.freeze({layers:4,keys:32});
export function newColorLayer49(id){
  return {id,enabled:true,gain:[1,1,1],offset:[0,0,0],mix:1,exposure:0,saturation:1,
    mask:{selective:false,hue:30,width:35,softness:.3,satMin:.15,region:false,x:.5,y:.5,rx:.25,ry:.25,feather:.3,points:[]},keys:[]};
}
const optionalArray49=(a,max)=>Array.isArray(a)&&Object.getPrototypeOf(a)===Array.prototype&&a.length===0&&Reflect.ownKeys(a).length===1?[]:textArray(a,max);
export function validateColor49(c,list){
  const layers=textArray(list,COLOR49_LIMITS.layers),ids=new Set();
  if(!layers.length)throw new Error('Add at least one color layer.');
  return Object.freeze(layers.map(v=>{
    const d=newColorLayer49('layer');textRecord(v,Object.keys(d));identifier(v.id);
    if(ids.has(v.id)||typeof v.enabled!=='boolean')throw new Error('Invalid color layer.');ids.add(v.id);
    const triplet=(a,lo,hi)=>{const q=textArray(a,3);if(q.length!==3)throw new Error('RGB correction requires three channels.');return Object.freeze(q.map(x=>finite(x,lo,hi,'RGB correction')));};
    const m=v.mask;textRecord(m,Object.keys(d.mask));
    if(typeof m.selective!=='boolean'||typeof m.region!=='boolean')throw new Error('Invalid color mask.');
    const points=optionalArray49(m.points,EFFECTS42_LIMIT);
    if(points.length&&!m.region)throw new Error('Tracking requires a region mask.');
    const mask=Object.freeze({selective:m.selective,hue:finite(m.hue,0,360,'mask hue'),width:finite(m.width,1,180,'mask width'),softness:finite(m.softness,0,1,'mask softness'),satMin:finite(m.satMin,0,1,'mask saturation'),region:m.region,x:finite(m.x,0,1,'mask X'),y:finite(m.y,0,1,'mask Y'),rx:finite(m.rx,.025,1,'mask horizontal radius'),ry:finite(m.ry,.025,1,'mask vertical radius'),feather:finite(m.feather,0,1,'mask feather'),points:points.length?checkedEffectPoints(c,points,'track'):Object.freeze([])});
    const values=q=>({mix:finite(q.mix,0,1,'layer mix'),exposure:finite(q.exposure,-2,2,'exposure'),saturation:finite(q.saturation,0,2,'saturation')});
    let last=-1;const keys=Object.freeze(optionalArray49(v.keys,COLOR49_LIMITS.keys).map(q=>{textRecord(q,['time','mix','exposure','saturation']);const time=finite(q.time,0,c.source.duration,'keyframe time');if(time<=last)throw new Error('Color keyframes must increase.');last=time;return Object.freeze({time,...values(q)});}));
    return Object.freeze({id:v.id,enabled:v.enabled,gain:triplet(v.gain,.5,2),offset:triplet(v.offset,-.25,.25),...values(v),mask,keys});
  }));
}
export function colorLayerValues49(layer,time){const {mix,exposure,saturation}=interpolateEffect(layer.keys,time,['mix','exposure','saturation'])??layer;return {mix,exposure,saturation};}
export function colorStackFrame49(c,time,w,h,outW,outH){
  const manual=(c.effects42?.color49??[]).filter(v=>v.enabled).map(v=>{
    const a=colorLayerValues49(v,time),m=v.mask,point=interpolateEffect(m.points,time,['x','y']);let x=m.x,y=m.y;
    if(point){
      const {fit,crop}=effectFrameGeometry(c,time,w,h,outW,outH);
      const p=rollingFramePoint(fit,{x:fit.left+(point.x*w-crop.x)/crop.width*fit.width,y:fit.top+(point.y*h-crop.y)/crop.height*fit.height},c.effects42?.motionRestore?.rolling??0);
      x=p.x/outW;y=p.y/outH;
    }
    return {gain:v.gain,offset:v.offset,mix:a.mix,exposure:2**a.exposure,saturation:a.saturation,mask:{...m,x,y}};
  }).filter(a=>a.mix>0);
  const auto=colorSceneLayer50(c.effects42?.color50,time);return auto?[auto,...manual]:manual;
}
const selective49=m=>({enabled:true,hue:m.hue,width:m.width,softness:m.softness,satMin:m.satMin,satMax:1,lumMin:0,lumMax:1,invert:false});
export function colorMaskWeight49(r,g,b,x,y,m,hsl=[0,0,0],selection=null){
  let weight=1;
  if(m.selective){rgbToHsl48(r,g,b,hsl);weight=secondaryWeight48(hsl,selection??selective49(m));}
  if(m.region){const d=Math.hypot((x-m.x)/m.rx,(y-m.y)/m.ry);weight*=m.feather?1-smooth48(1-m.feather,1,d):d<=1?1:0;}
  return weight;
}
// Without a region the place in the picture does not matter, only the colour.
export function wholeStack99(layers){return layers.length>0&&layers.every(l=>!l.mask.region);}
export function applyColorStack49(data,w,h,layers,cut=0){
  if(!(data instanceof Uint8ClampedArray)||!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w*h>COLOUR99_PIXELS||data.length!==w*h*4||layers.length>COLOR49_LIMITS.layers+1)throw new Error('Invalid color stack frame.');
  const hsl=[0,0,0],startX=Math.max(0,Math.min(w,Math.ceil(cut*w-.5)));
  const work=layers.map(v=>{
    const m=v.mask,selection=m.selective?selective49(m):null;
    return {v,m,selection,lut:!m.selective&&!m.region&&v.saturation===1?v.gain.map((gain,k)=>Uint8ClampedArray.from({length:256},(_,i)=>Math.round(255*(i/255+(clampColor47(i/255*gain*v.exposure+v.offset[k])-i/255)*v.mix)))):null};
  });
  const change=(i,x,y,{v,m,selection,lut})=>{
    if(lut){data[i]=lut[0][data[i]];data[i+1]=lut[1][data[i+1]];data[i+2]=lut[2][data[i+2]];return;}
    const r=data[i]/255,g=data[i+1]/255,b=data[i+2]/255,weight=v.mix*colorMaskWeight49(r,g,b,(x+.5)/w,(y+.5)/h,m,hsl,selection);
    if(!weight)return;
    const rr=r*v.gain[0]*v.exposure+v.offset[0],gg=g*v.gain[1]*v.exposure+v.offset[1],bb=b*v.gain[2]*v.exposure+v.offset[2],l=.2126*rr+.7152*gg+.0722*bb;
    data[i]=Math.round(255*(r+(clampColor47(l+(rr-l)*v.saturation)-r)*weight));
    data[i+1]=Math.round(255*(g+(clampColor47(l+(gg-l)*v.saturation)-g)*weight));
    data[i+2]=Math.round(255*(b+(clampColor47(l+(bb-l)*v.saturation)-b)*weight));
  };
  const memo=wholeStack99(layers)&&work.some(q=>!q.lut)?colourMemo99('layers',JSON.stringify(layers),w*h):null;
  if(memo){
    const {keys,values}=memo;
    for(let y=0;y<h;y++)for(let x=startX;x<w;x++){
      const i=4*(y*w+x);if(!data[i+3])continue;
      const colour=data[i]|data[i+1]<<8|data[i+2]<<16,place=Math.imul(colour,0x9E3779B1)>>>32-MEMO99_BITS;
      if(keys[place]===colour){const known=values[place];data[i]=known&255;data[i+1]=known>>8&255;data[i+2]=known>>16&255;continue;}
      for(const step of work)change(i,x,y,step);
      keys[place]=colour;values[place]=data[i]|data[i+1]<<8|data[i+2]<<16;
    }
    return data;
  }
  for(const step of work)for(let y=0;y<h;y++)for(let x=startX;x<w;x++){
    const i=4*(y*w+x);if(data[i+3])change(i,x,y,step);
  }return data;
}

// W50: local statistical grading, held per sampled scene to avoid flicker.
// All values are SDR, applied before manual W49 layers.
const looks50=Object.freeze({
  natural:Object.freeze({gain:Object.freeze([1,1,1]),saturation:1}),
  warm:Object.freeze({gain:Object.freeze([1.06,1.01,.94]),saturation:.92}),
  cool:Object.freeze({gain:Object.freeze([.95,1,1.06]),saturation:.9}),
  muted:Object.freeze({gain:Object.freeze([1.02,1,.98]),saturation:.72}),
  mono:Object.freeze({gain:Object.freeze([1,1,1]),saturation:0})
});
export const COLOR50_LOOKS=Object.freeze(Object.keys(looks50));
export const COLOR50_LIMITS=Object.freeze({scenes:24,samples:240,presetBytes:16*1024});
export function validateColor50(c,v){
  textRecord(v,['mix','autoExposure','autoWhiteBalance','look','scenes']);
  if(typeof v.autoExposure!=='boolean'||typeof v.autoWhiteBalance!=='boolean'||!COLOR50_LOOKS.includes(v.look))throw new Error('Invalid automatic color settings.');
  let last=-1;
  const scenes=textArray(v.scenes,COLOR50_LIMITS.scenes).map(q=>{
    textRecord(q,['time','exposure','gain','confidence']);const time=finite(q.time,0,c.source.duration,'scene time');
    if(time<=last)throw new Error('Scene times must increase.');last=time;
    const g=textArray(q.gain,3);if(g.length!==3)throw new Error('Invalid white balance.');
    return Object.freeze({time,exposure:finite(q.exposure,-1,1,'automatic exposure'),gain:Object.freeze(g.map(n=>finite(n,.8,1.25,'white balance gain'))),confidence:finite(q.confidence,0,1,'white balance confidence')});
  });
  return Object.freeze({mix:finite(v.mix,0,1,'automatic grade mix'),autoExposure:v.autoExposure,autoWhiteBalance:v.autoWhiteBalance,look:v.look,scenes:Object.freeze(scenes)});
}
function frameMetrics50(pixels){
  if(!(pixels instanceof Uint8ClampedArray)||!pixels.length||pixels.length%4||pixels.length>256*256*4)throw new Error('Invalid automatic color sample.');
  const hist=new Uint32Array(256),peaks=new Uint32Array(256),signature=new Float64Array(64),neutral=[0,0,0];let n=0,nn=0;
  for(let i=0;i<pixels.length;i+=4){if(pixels[i+3]<128)continue;n++;const r=pixels[i]/255,g=pixels[i+1]/255,b=pixels[i+2]/255,l=.2126*r+.7152*g+.0722*b;
    hist[Math.round(l*255)]++;peaks[Math.max(pixels[i],pixels[i+1],pixels[i+2])]++;signature[Math.min(3,Math.floor(r*4))*16+Math.min(3,Math.floor(g*4))*4+Math.min(3,Math.floor(b*4))]++;
    if(l>=.15&&l<=.85&&Math.max(r,g,b)-Math.min(r,g,b)<=.22){nn++;neutral[0]+=r;neutral[1]+=g;neutral[2]+=b;}
  }
  if(!n)throw new Error('No visible pixels for automatic color.');
  const quantile=(bins,p)=>{let count=0;for(let i=0;i<256;i++){count+=bins[i];if(count>=n*p)return i/255;}return 1;};
  const mid=quantile(hist,.5),high=quantile(peaks,.95);
  // Near-black shots retain intentional blacks; protect bright highlights.
  const proposed=mid>.035?Math.log2(.43/mid):0;
  const confidence=Math.min(1,nn/n*3),mean=(neutral[0]+neutral[1]+neutral[2])/3;
  const gain=neutral.map(v=>nn&&v>0?Math.max(.8,Math.min(1.25,1+(mean/v-1)*confidence)):1);
  const headroom=Math.log2(.98/Math.max(high*Math.max(...gain),.01)),exposure=Math.max(-1,Math.min(1,proposed*.65,headroom));
  return {signature:signature.map(x=>x/n),exposure,gain,confidence};
}
const median50=a=>{const b=[...a].sort((x,y)=>x-y),i=Math.floor(b.length/2);return b.length%2?b[i]:(b[i-1]+b[i])/2;};
const distance50=(a,b)=>a.signature.reduce((n,x,i)=>n+Math.abs(x-b.signature[i]),0)/2;
export function analyzeColorScenes50(c,samples,adaptive=true){
  if(typeof adaptive!=='boolean'||!Array.isArray(samples)||!samples.length||samples.length>COLOR50_LIMITS.samples)throw new Error('Invalid automatic color sample list.');
  let last=-1;const metrics=samples.map(s=>{const time=finite(s.time,c.start,c.end,'sample time');if(time<=last)throw new Error('Sample times must increase.');last=time;return {time,...frameMetrics50(s.pixels)};});
  const groups=[{time:c.start,frames:[]}];
  for(let i=0;i<metrics.length;i++){
    const m=metrics[i],previous=metrics[i-1],next=metrics[i+1],group=groups.at(-1);
    // Require two observations on both sides, avoiding one-frame flashes.
    if(adaptive&&i>=2&&next&&group.frames.length>=2&&groups.length<COLOR50_LIMITS.scenes&&distance50(metrics[i-2],previous)<.36&&distance50(previous,m)>.48&&distance50(m,next)<.36&&distance50(previous,next)>.4)
      groups.push({time:(previous.time+m.time)/2,frames:[]});
    groups.at(-1).frames.push(m);
  }
  return validateColor50(c,{mix:1,autoExposure:true,autoWhiteBalance:true,look:'natural',scenes:groups.map(g=>{
    const exposure=median50(g.frames.map(f=>f.exposure)),gain=[0,1,2].map(k=>median50(g.frames.map(f=>f.gain[k]))),confidence=median50(g.frames.map(f=>f.confidence));
    return {time:g.time,exposure,gain,confidence};
  })});
}
export function colorSceneLayer50(v,time){
  if(!v||!v.mix)return null;let scene=v.scenes[0];for(const q of v.scenes){if(q.time>time)break;scene=q;}const look=looks50[v.look];
  const gain=scene.gain.map((n,k)=>(v.autoWhiteBalance?n:1)*look.gain[k]);
  return {gain,offset:[0,0,0],mix:v.mix,exposure:v.autoExposure?2**scene.exposure:1,saturation:look.saturation,mask:newColorLayer49('auto').mask};
}
// Static layer presets are portable, intentionally excluding source-specific
// tracking and keyframes. Strict schema, finite values and bounded JSON.
export function serializeColorPreset50(layer){
  const v={...layer,id:'preset',mask:{...layer.mask,points:[]},keys:[]};
  const checked=validateColor49({source:{duration:1}},[v])[0];return JSON.stringify({schema:'sarah-color-preset',version:1,layer:checked});
}
export function parseColorPreset50(text,id){
  const raw=parseEffectJSON67(text,COLOR50_LIMITS.presetBytes,'Color preset');
  textRecord(raw,['schema','version','layer']);if(raw.schema!=='sarah-color-preset'||raw.version!==1)throw new Error('Unsupported color preset.');
  const v=validateColor49({source:{duration:1}},[raw.layer])[0];
  if(v.keys.length||v.mask.points.length)throw new Error('Color presets cannot contain source-time data.');
  identifier(id);return {...v,id};
}

// W51: capability-gated real-time encoding. Higher output sizes are allowed
// only for the bounded simple-render path; existing pixel effects stay capped.
export const EXPORT51_LIMITS=Object.freeze({jobs:4,queueBytes:100*1024*1024,maxEdge:3840,maxPixels:3840*2160,maxBitrate:50_000_000});
export const EXPORT51_PROFILES=Object.freeze({compact:{edge:640,bitrate:2_500_000},balanced:{edge:960,bitrate:5_000_000},standard:{edge:1280,bitrate:8_000_000},fullhd:{edge:1920,bitrate:12_000_000},qhd:{edge:2560,bitrate:18_000_000},uhd:{edge:3840,bitrate:24_000_000}});
// W125: the pictures a second a file can be saved with. Above 30 needs a faster
// codec level, a little more data and a device that keeps up.
export const RATES125=Object.freeze([24,25,30,50,60]);
const fast125=fps=>(fps??30)>30,extra125=fps=>fps===60?1.35:fps===50?1.25:1;
export function exportSettings51(v){
  textRecord(v,['profile','format','fps','bitrate','audioBitrate','mode','encoder']);
  if(!Object.hasOwn(EXPORT51_PROFILES,v.profile)||!['auto','mp4','webm'].includes(v.format)||!RATES125.includes(v.fps)||!['auto','encode'].includes(v.mode)||!['auto','efficient'].includes(v.encoder)||![128000,192000,256000].includes(v.audioBitrate))throw new Error('Invalid export settings.');
  const bitrate=finite(v.bitrate,0,EXPORT51_LIMITS.maxBitrate,'video bitrate');if(bitrate!==0&&bitrate<500000)throw new Error('Video bitrate must be at least 0.5 Mbps.');
  return Object.freeze({...v,bitrate});
}
// W65 presets are explicit targets, never automatic fallbacks. Source caps,
 // effect gates, actual encoder support and project aspect remain authoritative.
const preset65=(profile,format,fps,bitrate,audioBitrate,engine='realtime')=>Object.freeze({
  ...exportSettings51({profile,format,fps,bitrate,audioBitrate,mode:'encode',encoder:'auto'}),
  engine,hardware:'no-preference'
});
export const EXPORT_PRESETS65=Object.freeze({
  share:preset65('compact','auto',30,2_500_000,128000),
  hd:preset65('standard','mp4',30,8_000_000,192000),
  fullhd:preset65('fullhd','mp4',30,12_000_000,192000),
  motion:preset65('fullhd','mp4',60,16_000_000,192000),
  uhd:preset65('uhd','mp4',30,24_000_000,256000),
  webm:preset65('fullhd','webm',30,10_000_000,192000),
  long:preset65('standard','auto',30,4_000_000,128000,'disk')
});
export function exportPreset65(id){if(!Object.hasOwn(EXPORT_PRESETS65,id))throw new Error('Choose an export preset.');return EXPORT_PRESETS65[id];}
export function forceEncoding51(v){return v.mode==='encode'||v.profile!=='standard'||v.format!=='auto'||v.fps!==30||v.bitrate!==0||v.audioBitrate!==128000||v.encoder!=='auto';}
export function pickExportMime51(supported,format='auto',fps=30){
  if(format==='auto')return pickMime(supported);
  const candidates=format==='mp4'?(fast125(fps)?['video/mp4;codecs=avc1.640034,mp4a.40.2','video/mp4']:['video/mp4','video/mp4;codecs=avc1.42001F,mp4a.40.2']):format==='webm'?['video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/webm']:[];
  for(const mime of candidates)try{if(supported(mime))return mime;}catch{}return null;
}
// Chrome can put VP9 and Opus in a file it calls plain video/mp4, which phone
// galleries and chat apps may refuse. Where MP4 is ambiguous like that, ask for
// H.264 and AAC by name, at a level that fits the frame. Safari's MP4 is always
// H.264 and AAC, so its request stays unchanged.
export function compatibleMime90(mime,plan,supported){
  const ok=type=>{try{return !!supported(type);}catch{return false;}};
  if(!/^video\/mp4/i.test(mime??'')||!ok('video/mp4;codecs=vp9,opus')&&!ok('video/mp4;codecs=vp09.00.10.08,opus'))return mime;
  const size=plan.width*plan.height,fast=fast125(plan.fps),level=size>1920*1088?(fast?'34':'33'):size>1280*720?(fast?'2A':'28'):(fast?'20':'1F');
  for(const profile of ['6400','4D00','4200']){const type='video/mp4;codecs=avc1.'+profile+level+',mp4a.40.2';if(ok(type))return type;}
  return mime;
}
// One steady speed per clip, rendered frame by frame with its pitch kept. A live
// recording at a changed speed can run 0.1 s out of step, so it is never used.
// Added or edited sound goes through speedMixExportPlan92.
export function steadySpeedExportPlan90(p){
  if(hasAudioEdits(p))throw new Error('Speed-adjusted audio export is not supported with added or edited sound.');
  if(!p.clips.some(c=>Object.hasOwn(c,'speed')))throw new Error('No clip speed was changed.');
  const plan=sequenceRenderPlan(p);if(plan.segments.length>AUDIO_EXPORT_LIMITS.segments)throw new Error('Export supports up to 32 video clips.');
  return {...plan,exactOnly92:true};
}
// Changed speed together with added or edited sound. Every sound is stretched
// at its own speed with its pitch kept, then mixed once. Only the exact
// renderer can do that, so a plan from here must never be recorded live.
export function hasSpeedMix92(p){return hasAudioEdits(p)&&[...p.clips,...(p.audioTracks??[])].some(x=>clipSpeed(x)!==1);}
export function speedMixExportPlan92(p){
  if(!hasSpeedMix92(p))throw new Error('No changed speed with added or edited sound.');
  return songExportPlan114(p);
}
export function exportFrameLimit51(clips){
  // Light sliders change each pixel by itself and are only saved by exact
  // rendering, so they take longer at 4K but lose no picture.
  // A cross-dissolve only lays one picture over another. Looks, curves and
  // colour layers also change each pixel by itself. Above 1280 px all of them
  // need exact rendering: large99.
  if(clips.some(c=>c.advancedGrade||c.effects42&&!colourOnly99(c)))return 1280;
  return EXPORT51_LIMITS.maxEdge;
}
// Effects that only change colours and their order: no masks, matte or neighbours.
export function colourOnly99(c){return !!c.effects42&&Object.keys(c.effects42).every(k=>['color47','color48','color49','color50','composite58'].includes(k));}
// What a chosen size or rate cannot add. rates holds the real pictures a second
// of each source file, where they are known; a faster clip shows more of them.
export function exportNotes99(p,plan,profile,rates=new Map()){
  const notes=[],edge=EXPORT51_PROFILES[profile]?.edge??0,name={fullhd:'Full HD',qhd:'1440p',uhd:'4K'}[profile];
  if(name&&Math.max(plan.width,plan.height)<edge*.95){
    // A square picture reaches the limit on all its pixels before its edge does.
    const full=projectFrameSize(p,p.clips[0],edge);
    const most=clip=>Math.max(clip.source.width,clip.source.height),larger=p.clips.some(c=>most(c)>most(p.clips[0]));
    notes.push('The file will be '+plan.width+' × '+plan.height+', '+(full.width*full.height>EXPORT51_LIMITS.maxPixels?'the largest size possible in this shape.':'not '+name+': the first video has no more detail than that.'+(larger?' It sets the size for the whole project, so put the largest video first to keep its detail.':'')));
  }
  if(plan.stream54)notes.push('Longer than 60 seconds: the video is first kept in private storage on this device. Save it before you close or change the project.');
  // W142: measured on a slow Mac: 10 minutes of small video with a song took 20 minutes.
  if(plan.stream54&&plan.duration>180)notes.push('A long video can take twice its length to save, '+(Math.ceil(plan.duration*2/60))+' minutes or more on a slow device. Keep this page open, the screen on and the device charged. The time left is shown while saving.'+(Math.max(plan.width,plan.height)>1280?' A smaller size is faster.':''));
  const colours=p.clips.some(c=>c.effects42);
  if((plan.light95||colours)&&Math.max(plan.width,plan.height)>1920)notes.push((colours?'Colour changes':'Light changes')+' at this size can take several times as long to save as at 1280 px. The time left is shown while saving.');
  if(fast125(plan.fps)){
    // A slower clip shows fewer different pictures a second, a faster one more.
    // Phones film "60" with small gaps, so only clearly lower rates count.
    const low=p.clips.map(c=>(rates.get(c.source.id)??0)*clipSpeed(c)).filter(rate=>rate>0&&rate<plan.fps*11/12).map(Math.round),same=low.every(rate=>Math.abs(rate-low[0])<=1);
    if(low.length)notes.push(low.length===p.clips.length&&same?'Your video shows about '+low[0]+' different pictures a second. At '+plan.fps+' FPS some are repeated: the file gets larger, not smoother.':(low.length===p.clips.length?'All clips':low.length+' of '+p.clips.length+' clips')+' show fewer than '+plan.fps+' different pictures a second. Some are repeated, which does not make them smoother.');
  }
  // A file shows evenly spaced pictures only when they fit the filmed ones: 50 into 25, but not 30 into 25.
  if(plan.fps<30&&p.clips.some(c=>{const rate=(rates.get(c.source.id)??0)*clipSpeed(c),times=Math.round(rate/plan.fps);return rate>0&&(times<1||Math.abs(rate/plan.fps-times)>.03);}))notes.push('Your video was not filmed at '+plan.fps+' FPS, so movement can look a little uneven. 30 or 60 FPS is usually smoother.');
  return notes;
}
// A live recording may lose a few pictures and still be worth keeping. It says so.
export function lostPictures99(seen,duration,fps=30){const all=Math.round(duration*fps),lost=all-seen;return lost>1?' '+lost+' of '+all+' pictures are missing, because this browser had to record live.':'';}
// Keep the exact loss count even when the slower average also needs a warning.
// Both direct and queued downloads use the verified output, not the target rate.
export function exportPictureNotice100(result,fps=30){
  return (result.lost99??'')+(Number.isFinite(result.rate93)?' This device kept about '+result.rate93+' of the '+fps+' pictures a second. Close other apps, or choose a smaller size, for smoother motion.':'');
}
// How long an export still takes, from its own speed. mark holds where measuring
// began: the sound is done first and much faster, so the first 15% do not count,
// and the first pictures are slow, so neither do they.
export function exportLeft99(mark,progress,now){
  if(!(progress>=.15)||progress>=1)return {mark:null,text:''};
  if(!mark||progress<mark.progress)return {mark:{progress,now,start:now},text:''};
  if(now-mark.start<6000)return {mark:{...mark,progress,now},text:''};
  const done=progress-mark.progress,ms=now-mark.now;if(ms<4000||done<.02)return {mark,text:''};
  const seconds=(1-progress)*ms/done/1000,minutes=Math.round(seconds/60);
  return {mark,text:seconds<50?'Less than a minute left':minutes<=1?'About a minute left':'About '+minutes+' minutes left'};
}
// W54 is intentionally distinct from the in-memory and offline encoding
// paths. Untouched clip sound is read in blocks; edited or added sound is mixed
// once for the whole timeline and only by the exact renderer. W142: untouched sound
// up to 10 minutes, measured with memory that does not grow with the length; over
// 3 minutes only by the exact renderer, which loses no picture, and with the
// mix made in pieces. Saving only the sound keeps its 3 minutes.
export const EXPORT54_LIMITS=Object.freeze({seconds:600,mixedSeconds:180,bytes:1024*1024*1024});
export function longSequenceExportPlan54(p){
  // Added or edited sound and changed speed need the exact renderer. The mix of
  // 180 seconds is about 70 MB; everything else is read piece by piece.
  const mixed=hasAudioEdits(p),exact=mixed||buildTimeline(p).duration>EXPORT54_LIMITS.mixedSeconds||p.clips.some(c=>c.rampStep||Object.hasOwn(c,'speed'));
  const plan=mixed?mixedAudioPlan(p,true,EXPORT54_LIMITS.seconds,true):validatedSequencePlan(p,exact,EXPORT54_LIMITS.seconds);
  if(plan.segments.length>AUDIO_EXPORT_LIMITS.segments)throw new Error('Export supports up to 32 video clips.');
  return {...plan,stream54:true,...(exact?{exactOnly92:true}:{})};
}
// The estimate is not a guarantee of final size. A margin and the exact
// recorder/mux byte limit both apply; the disk path has its own budget.
export function exportBudget65(plan,queueBytes=0){
  const disk=plan.stream54===true,max=disk?EXPORT54_LIMITS.bytes:LIMITS.recordingBytes;
  if(!Number.isSafeInteger(queueBytes)||queueBytes<0||queueBytes>LIMITS.recordingBytes)throw new Error('Invalid queue buffer usage.');
  const duration=finite(plan.duration,1,disk?EXPORT54_LIMITS.seconds:LIMITS.exportSeconds,'export duration');
  const video=finite(plan.videoBitrate,1,EXPORT51_LIMITS.maxBitrate,'video bitrate'),audio=finite(plan.audioBitrate,0,256000,'audio bitrate');
  const available=max-(disk?0:queueBytes),estimatedBytes=Math.ceil((video+audio)*duration/8);
  return {max,available,estimatedBytes,withinBudget:available>0&&estimatedBytes<=available*.95,disk};
}
export function advancedExportPlan51(p,plan,settings){
  const v=exportSettings51(settings),profile=EXPORT51_PROFILES[v.profile];
  let {width,height}=projectFrameSize(p,p.clips[0],profile.edge);
  if(width*height>EXPORT51_LIMITS.maxPixels){const edge=Math.floor(Math.max(width,height)*Math.sqrt(EXPORT51_LIMITS.maxPixels/(width*height)));({width,height}=projectFrameSize(p,p.clips[0],edge));}
  const cap=exportFrameLimit51(p.clips);
  if(Math.max(width,height)>cap){
    const why=[[c=>c.advancedGrade,'texture, clarity, noise or colour ranges'],[c=>c.effects42&&!colourOnly99(c),'a mask, background, sharpening or other effect']].filter(([has])=>p.clips.some(has)).map(x=>x[1]).join(', ');
    throw new Error('This project has '+why+'. These are saved at up to '+cap+' px. Choose Standard or a smaller size.');
  }
  // Live recording cannot keep up with these at such sizes, and would hold too
  // many pictures of a dissolve in memory. Only exact rendering may save them.
  const large99=Math.max(width,height)>1280&&p.clips.some(c=>c.effects42||c.effect123||c.visualEffects?.dissolve);
  if(large99&&v.encoder==='efficient')throw new Error('Effects, looks, colour layers and cross-dissolves above 1280 px cannot use power-efficient encoding. Choose Browser-managed or Standard.');
  const bitrate=v.bitrate||Math.round(profile.bitrate*extra125(v.fps));
  const audioBitrate=plan.offline52&&!plan.offlineAudio53?0:v.audioBitrate;
  const {max,withinBudget}=exportBudget65({...plan,videoBitrate:bitrate,audioBitrate});
  if(!withinBudget)throw new Error('Estimated export exceeds the '+(max/1048576)+' MiB '+(plan.stream54?'disk':'buffer')+' limit. Reduce bitrate or duration.');
  return {...plan,width,height,fps:v.fps,videoBitrate:bitrate,audioBitrate,requirePowerEfficient:v.encoder==='efficient',export51:true,...(large99?{large99}:{}),...(v.format==='auto'?{autoFormat87:true}:{}),
    ...(plan.segments?{segments:plan.segments.map(s=>({...s,fit:clipFit93(s.clip,clipSize93(s.clip).width,clipSize93(s.clip).height,width,height)}))}:{})};
}
export function validateRecordingSize51(plan){
  const clips=plan.segments?.map(s=>s.clip)??(plan.clip?[plan.clip]:[]);
  const cap=plan.export51===true?exportFrameLimit51(clips):1280;
  if([plan.width,plan.height].some(n=>!Number.isInteger(n)||n<2||n>cap||n%2)||plan.width*plan.height>EXPORT51_LIMITS.maxPixels||!RATES125.includes(plan.fps??30)||(!plan.export51&&(plan.fps??30)!==30))throw new Error('Invalid bounded render sequence.');
}
export function encodingConfig51(plan,mime){
  const mp4=mime.toLowerCase().startsWith('video/mp4'),codecs=mime.match(/codecs\s*=\s*"?([^";]+)/i)?.[1]?.split(',').map(x=>x.trim())??[];
  const video=codecs[0]||(mp4?(fast125(plan.fps)?'avc1.640034':'avc1.640033'):'vp8'),audio=codecs[1]||(mp4?'mp4a.40.2':'opus');
  return {type:'record',video:{contentType:'video/'+(mp4?'mp4':'webm')+';codecs="'+video+'"',width:plan.width,height:plan.height,bitrate:plan.videoBitrate,framerate:plan.fps??30},audio:{contentType:'audio/'+(mp4?'mp4':'webm')+';codecs="'+audio+'"',channels:'2',bitrate:plan.audioBitrate??128000,samplerate:48000}};
}
export function verifyFrameCadence51(plan,draws){
  if(fast125(plan.fps)&&draws<Math.max(1,Math.floor(plan.duration*plan.fps*5/6)))throw Object.assign(new Error('The device could not sustain the '+plan.fps+' FPS render target. Retry at 30 FPS. No file was saved.'),{realtimeTiming:true});
}
// Real-time recording stretches the file when a device plays below 1x; the
// studio refuses such a file. This plan re-renders the same project snapshot
// with fixed timestamps. Size, frame rate and bitrates are copied unchanged.
// It throws (no fallback) whenever the offline engine cannot match the
// request. Speed ramps keep their pitch (stretch88).
// A recording runs against the clock: on a busy device even one plain clip can
// lose a third of its pictures. So render every picture first wherever this
// browser can, also above 60 seconds. Only power-saving exports keep the
// checked recorder; see timingFallbackPlan82.
export function prefersExact91(plan){
  return !plan.offline52&&!plan.requirePowerEfficient;
}
export function timingFallbackPlan82(p,plan){
  if(plan.offline52||plan.requirePowerEfficient)throw new Error('No deterministic alternative for this engine.');
  // A long export keeps its own limits and is still written to disk. Its sound
  // is read from the source in blocks instead of one whole-timeline mix.
  // The same reader covers speed ramps, and phone clips too large to decode whole.
  let base,blockAudio88=false;
  if(plan.stream54)base=longSequenceExportPlan54(p);
  else if(plan.exactOnly92&&plan.audioMix)base=songExportPlan114(p);
  else if(p.clips.some(c=>c.rampStep)){base=experimentalRampExportPlan(p);blockAudio88=true;}
  // One steady speed per clip uses the same pitch-preserving reader.
  else if(!hasAudioEdits(p)&&p.clips.some(c=>Object.hasOwn(c,'speed'))){
    base=sequenceRenderPlan(p);blockAudio88=true;
    if(base.segments.length>AUDIO_EXPORT_LIMITS.segments)throw new Error('Export supports up to 32 video clips.');
  }
  else try{base=offlineAudioPlan53(p);}
  catch(error){
    if(!/^Offline audio (source )?exceeds/.test(error.message))throw error;
    // With edited sound, a large phone clip is read in blocks inside the mix.
    if(hasAudioEdits(p))base=songExportPlan114(p);else{base=experimentalSequenceExportPlan(p);blockAudio88=true;}
  }
  if(!plan.stream54&&base.duration>60||Math.abs(base.duration-plan.duration)>1e-6)throw new Error('Deterministic export covers projects up to 60 seconds.');
  const segments=base.segments.map((s,i)=>plan.segments?.[i]?.fit?{...s,fit:plan.segments[i].fit}:s);
  return {...base,segments,width:plan.width,height:plan.height,fps:plan.fps??30,videoBitrate:plan.videoBitrate,audioBitrate:plan.audioBitrate,
    ...(plan.export51?{export51:true}:{}),offline52:true,offlineAudio53:true,hardware52:'no-preference',...(blockAudio88?{blockAudio88}:{})};
}
// W120: only the sound, mixed by the same rules and the same reader as in the
// saved video. No picture is drawn, so its size and rate do not matter.
export function soundOnlyPlan120(p,audioBitrate=128000){
  if(!p?.clips?.length)throw new Error('Add a video first.');
  if(![128000,192000,256000].includes(audioBitrate))throw new Error('Unsupported sound quality.');
  const total=buildTimeline(p).duration;
  if(!(total>=1&&total<=EXPORT54_LIMITS.mixedSeconds))throw new Error('Saving only the sound works for projects of 1 second to '+EXPORT54_LIMITS.mixedSeconds/60+' minutes.');
  let plan;
  if(total>LIMITS.exportSeconds)plan=longSequenceExportPlan54(p);
  else if(hasSpeedMix92(p))plan=songExportPlan114(p);
  else if(hasAudioEdits(p))try{plan=audioExportPlan(p);}catch(error){if(!/^Audio export (source )?exceeds/.test(error?.message))throw error;plan=songExportPlan114(p);}
  else plan={duration:total};
  const made=timingFallbackPlan82(p,{...plan,width:640,height:360,fps:30,videoBitrate:1,audioBitrate});
  if(made.audioMix?!made.audioMix.length:!made.segments.some(s=>s.clip.volume>0))throw new Error('There is no sound to save: every sound is muted or at zero.');
  return {...made,soundOnly120:true};
}
// Queue holds at most four immutable render snapshots and a shared result
// budget. Media references are pinned by the studio until the job finishes.
export class ExportQueue51{
  constructor(){this.jobs=[];}
  add(id,project,choice){
    identifier(id);if(this.jobs.length>=EXPORT51_LIMITS.jobs||this.jobs.some(j=>j.id===id))throw new Error('Export queue is full. Remove a job first.');
    if(!choice?.plan||!choice.mime||choice.mode==='original'||choice.plan.stream54)throw new Error('Choose an in-memory encoded export to queue.');
    const j={id,project:structuredClone(project),choice:structuredClone(choice),state:'queued',progress:0,result:null,error:''};this.jobs.push(j);return j;
  }
  next(){if(this.jobs.some(j=>j.state==='running'))return null;const j=this.jobs.find(j=>j.state==='queued');if(j)j.state='running';return j??null;}
  bytes(){return this.jobs.reduce((n,j)=>n+(j.result?.size??0),0);}
  complete(j,file){if(!this.jobs.includes(j)||j.state!=='running')throw new Error('Export job is no longer active.');
    if(!Number.isSafeInteger(file?.size)||file.size<1||file.size>EXPORT51_LIMITS.queueBytes-this.bytes())throw new Error('Export queue result buffer is full. Remove saved results and retry.');
    j.result=file;j.progress=1;j.state='done';j.project=null;return j;
  }
  fail(j,message,cancelled=false){if(!this.jobs.includes(j)||j.state!=='running')return;j.error=String(message);j.state=cancelled?'cancelled':'failed';j.project=null;}
  remove(id){const i=this.jobs.findIndex(j=>j.id===id);if(i<0||this.jobs[i].state==='running')return null;return this.jobs.splice(i,1)[0];}
  pins(){return this.jobs.filter(j=>j.state==='queued'||j.state==='running').map(j=>j.project);}
  clear(){this.jobs.length=0;}
}

// Media bins are organizational metadata only. Validate existing assignments
// without making them an encoded edit or weakening the render field allowlist.
function validateExportBins65(p){
  if(!Object.hasOwn(p,'mediaBins'))return;
  const rows=textArray(p.mediaBins,256),ids=new Set();
  for(const c of p.clips){ids.add(c.source.id);for(const l of c.visualLayers??[])ids.add(l.source.id);}
  for(const t of p.audioTracks??[])ids.add(t.source.id);
  const seen=new Set();
  for(const row of rows){textRecord(row,['sourceId','bin']);identifier(row.sourceId);
    if(!ids.has(row.sourceId)||seen.has(row.sourceId)||!row.bin||mediaBinName61(row.bin)!==row.bin)throw new Error('Invalid media bin assignment.');
    seen.add(row.sourceId);
  }
  if(!rows.length)throw new Error('Invalid media bin assignment.');
}
// W61: inventory is derived from active timeline references, never from
// paths on disk. A split or duplicate shares one source/bin entry.
export function mediaInventory61(p,available=null){
  const rows=new Map(),bins=new Map((p.mediaBins??[]).map(b=>[b.sourceId,b.bin]));
  const add=(source,clipId)=>{
    let row=rows.get(source.id);
    if(!row){row={source,bin:bins.get(source.id)??'',kind:isOverlayImageType(source.type)?'image':Object.hasOwn(source,'width')?'video':'audio',uses:0,clipIds:new Set(),missing:available!==null&&!available.has(source.id)};rows.set(source.id,row);}
    row.uses++;if(clipId)row.clipIds.add(clipId);
  };
  for(const c of p.clips){add(c.source,c.id);for(const l of c.visualLayers??[])add(l.source,c.id);}
  for(const t of p.audioTracks??[])add(t.source,null);
  const signatures=new Map();
  for(const r of rows.values()){
    const s=r.source,key=JSON.stringify([s.name,s.type,s.size,s.duration,s.width,s.height]);
    signatures.set(key,(signatures.get(key)??0)+1);r.signature=key;
  }
  return [...rows.values()].map(({signature,...r})=>({...r,clipIds:[...r.clipIds],possibleDuplicate:signatures.get(signature)>1}));
}
export function filterMedia61(rows,{query='',kind='all',bin=null,issues='all'}={}){
  const q=query.trim().normalize('NFC').toLowerCase();
  return rows.filter(r=>(kind==='all'||r.kind===kind)&&(bin===null||r.bin===bin)&&
    (issues==='all'||issues==='missing'&&r.missing||issues==='duplicates'&&r.possibleDuplicate)&&
    (!q||[r.source.name,r.bin].some(v=>v.normalize('NFC').toLowerCase().includes(q))));
}
export function mediaBinName61(value){
  if(typeof value!=='string'||value.length>80||/[\p{Cc}\p{Cf}]/u.test(value))throw new Error('Bin name must be plain text, at most 80 characters.');
  return value.trim().normalize('NFC');
}
export function assignMediaBin61(p,sourceId,value){
  if(!mediaInventory61(p).some(r=>r.source.id===sourceId))throw new Error('Choose a project source.');
  const bin=mediaBinName61(value);if(((p.mediaBins??[]).find(r=>r.sourceId===sourceId)?.bin??'')===bin)return p;
  const rows=(p.mediaBins??[]).filter(r=>r.sourceId!==sourceId);
  if(bin)rows.push({sourceId,bin});
  if(rows.length>256)throw new Error('Up to 256 named media assignments per project.');
  const next={...p};if(rows.length)next.mediaBins=rows;else delete next.mediaBins;
  return next;
}
export function pruneMediaBins61(p){
  if(!p.mediaBins)return p;
  const ids=new Set(mediaInventory61(p).map(r=>r.source.id)),rows=p.mediaBins.filter(b=>ids.has(b.sourceId));
  if(rows.length===p.mediaBins.length)return p;
  const next={...p};if(rows.length)next.mediaBins=rows;else delete next.mediaBins;return next;
}
// File picker metadata is only a prefilter. Never claim identity or stage a
// candidate here; both slot and file must be unambiguous across the batch.
export function matchMediaBatch61(slots,files){
  const key=s=>JSON.stringify([s.name,s.size,s.type]);
  const groups=new Map(),candidates=new Map();
  for(const slot of slots){const k=key(slot);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(slot);}
  for(const file of files){
    const name=file.name.slice(0,200);
    for(const type of new Set([mediaFileType(file),audioFileType(file),overlayImageType(file)])){
      const k=key({name,size:file.size,type});if(!groups.has(k))continue;
      if(!candidates.has(k))candidates.set(k,[]);candidates.get(k).push(file);
    }
  }
  const pairs=[],used=new Map();
  for(const [k,group] of groups){const matches=candidates.get(k)??[];if(group.length===1&&matches.length===1){pairs.push({sourceId:group[0].id,file:matches[0]});used.set(matches[0],(used.get(matches[0])??0)+1);}}
  return pairs.filter(p=>used.get(p.file)===1);
}

// Equal file size is necessary for identical bytes; hash all such groups on
// explicit request, including renamed files, with no automatic deduplication.
export function duplicateMediaCandidates61(rows){
  const bySize=new Map();
  for(const r of rows){if(r.missing)continue;const size=r.source.size;if(!bySize.has(size))bySize.set(size,[]);bySize.get(size).push(r.source.id);}
  return Array.from(bySize.values()).filter(ids=>ids.length>1).flat();
}


// W62 handle modes use project-clock offsets, including mixed clip speeds.
// Slip moves only the source window; roll moves the shared cut.
export function timelineHandleBounds62(p,id,edge,mode='ripple'){
  if(!['start','end'].includes(edge)||!['ripple','roll','slip'].includes(mode))throw new Error('Invalid timeline handle mode.');
  const i=locate(p,id),c=p.clips[i],speed=clipSpeed(c);
  validateTimelineEditClip(c);buildTimeline(p);
  if(mode==='roll'){
    const left=edge==='start'?p.clips[i-1]:c;if(!left)return null;
    const bounds=rollBounds(p,left.id);return bounds?{min:bounds.min,max:bounds.max,leftId:left.id,nextId:bounds.nextId}:null;
  }
  if(mode==='slip')return {min:-c.start/speed,max:(c.source.duration-c.end)/speed};
  return {min:(trimRangeAtOffset(c,edge,-Number.MAX_SAFE_INTEGER)[edge]-c[edge])/speed,max:(trimRangeAtOffset(c,edge,Number.MAX_SAFE_INTEGER)[edge]-c[edge])/speed};
}
export function timelineHandleEdit62(p,id,edge,mode,delta){
  finite(delta,-Number.MAX_SAFE_INTEGER,Number.MAX_SAFE_INTEGER,'handle offset');
  const bounds=timelineHandleBounds62(p,id,edge,mode);if(!bounds)throw new Error('No adjacent cut to roll.');
  const c=p.clips[locate(p,id)],change=Math.max(bounds.min,Math.min(bounds.max,delta));
  if(change===0)return p;
  if(mode==='roll')return rollClip(p,bounds.leftId,change);
  if(mode==='slip'){
    const span=c.end-c.start,start=Math.max(0,Math.min(c.source.duration-span,c.start+change*clipSpeed(c)));
    return slipClip(p,id,start);
  }
  return trimTimelineClip(p,id,edge,change);
}
export function rippleToPlayhead62(p,id,edge,time){
  if(!['start','end'].includes(edge))throw new Error('Invalid trim edge.');
  const t=buildTimeline(p),s=t.byId.get(id);
  if(!s)throw new Error('Choose a clip.');
  finite(time,s.projectStart,s.projectEnd,'playhead');
  return trimTimelineClip(p,id,edge,time-(edge==='start'?s.projectStart:s.projectEnd));
}
// Selection range in timeline order. Do not persist selection in drafts.
export function clipSelectionRange62(p,anchor,target){
  const a=locate(p,anchor),b=locate(p,target);
  return p.clips.slice(Math.min(a,b),Math.max(a,b)+1).map(c=>c.id);
}

// Phones store portrait video sideways plus a rotation matrix. Read that
// matrix from a local MP4/MOV: [a,b,c,d] of the first video track, or null
// when the file has none we can read. Only small header slices are loaded.
export async function videoMatrix86(file){return videoTrack93(file,({v,tkhd})=>{const m=tkhd.from+(v.getUint8(tkhd.from)===1?52:40);return [0,4,12,16].map(o=>v.getInt32(m+o)/65536);});}
// W93: 'PQ' or 'HLG' when an MP4/MOV says that its first video is HDR, else
// null. Files that do not say so, and other formats, are never guessed at.
export async function videoHdr93(file){
  return videoTrack93(file,({v,mdia,boxes})=>{
    const inside=(b,name)=>b&&boxes(v,b.from,b.to).find(x=>x.type===name),stsd=inside(inside(inside(mdia,'minf'),'stbl'),'stsd');
    for(const entry of stsd?boxes(v,stsd.from+8,stsd.to):[])for(const b of boxes(v,entry.from+78,entry.to))
      if(b.type==='colr'&&b.to-b.from>=10&&['nclx','nclc'].includes(String.fromCharCode(...[0,1,2,3].map(i=>v.getUint8(b.from+i)))))return {16:'PQ',18:'HLG'}[v.getUint16(b.from+6)]??null;
    return null;
  });
}
async function videoTrack93(file,use){
  try{
    const read=async(from,to)=>new DataView(await file.slice(from,to).arrayBuffer());
    const type=(v,at)=>String.fromCharCode(v.getUint8(at),v.getUint8(at+1),v.getUint8(at+2),v.getUint8(at+3));
    const boxes=(v,from,to)=>{const out=[];for(let at=from;at+8<=to;){let size=v.getUint32(at),head=8;if(size===1){size=Number(v.getBigUint64(at+8));head=16;}else if(size===0)size=to-at;if(size<head||at+size>to)throw new Error('Invalid box.');out.push({type:type(v,at+4),from:at+head,to:at+size});at+=size;}return out;};
    for(let at=0,i=0;i<64&&at+8<=file.size;i++){
      const h=await read(at,Math.min(file.size,at+16));let size=h.getUint32(0);
      if(size===1)size=Number(h.getBigUint64(8));else if(size===0)size=file.size-at;
      if(size<8||at+size>file.size)return null;
      if(type(h,4)==='moov'){
        if(size>32*1024*1024)return null;
        const v=await read(at,at+size),head=v.getUint32(0)===1?16:8;
        for(const trak of boxes(v,head,size).filter(b=>b.type==='trak')){
          const parts=boxes(v,trak.from,trak.to),mdia=parts.find(b=>b.type==='mdia'),tkhd=parts.find(b=>b.type==='tkhd');if(!mdia||!tkhd)continue;
          const hdlr=boxes(v,mdia.from,mdia.to).find(b=>b.type==='hdlr');if(!hdlr||type(v,hdlr.from+8)!=='vide')continue;
          return use({v,mdia,tkhd,boxes});
        }
        return null;
      }
      at+=size;
    }
  }catch{}
  return null;
}
// A VideoFrame taken from a player is upright only if the browser says so or
// its shape proves it. Returns the frame, a corrected canvas, or null when
// the orientation cannot be proven: sideways footage is never passed on.
export function uprightFrame86(frame,video,matrix,iso){
  const w=frame.displayWidth,h=frame.displayHeight,same=w===video.videoWidth&&h===video.videoHeight;
  if(typeof frame.rotation==='number'&&same)return frame;
  if(!matrix)return !iso&&same?frame:null;
  const [a,b,c,d]=matrix;
  if(a===1&&d===1&&b===0&&c===0)return same?frame:null;
  if(a!==0||d!==0||Math.abs(b)!==1||Math.abs(c)!==1||w===h)return null;
  if(same)return frame;
  if(w!==video.videoHeight||h!==video.videoWidth)return null;
  const canvas=document.createElement('canvas');canvas.width=h;canvas.height=w;const ctx=canvas.getContext('2d');if(!ctx)return null;
  ctx.setTransform(a,b,c,d,c<0?h:0,b<0?w:0);ctx.drawImage(frame,0,0);return canvas;
}

export {drawOriented93,reversePull93} from './video-turn-reverse.mjs';

// W115: the export screen in plain words.
// The same project saved without any sound. The edit itself is never changed.
// Volume 0 with no other sound setting needs no mixing, so it works wherever
// the picture alone can be saved.
export function withoutSound115(p){
  const next={...p,clips:p.clips.map(c=>{const clip={...c,volume:0};delete clip.audio;return clip;})};delete next.audioTracks;return next;
}
// What each size really gives for this project. A size that adds nothing over
// the one below it is marked, so nobody waits for a larger file for no gain.
export function sizeChoices115(p){
  let below=0;
  return ['compact','balanced','standard','fullhd','qhd','uhd'].map(id=>{
    const f=p.clips.length?fileSize93(p,id):null,area=f?f.width*f.height:0,more=!f||area>below;below=Math.max(below,area);
    return {id,width:f?.width??0,height:f?.height??0,more};
  });
}
export function exportSay115(choice,sound=true){
  if(choice?.mode==='original')return 'Nothing is edited, so your own file is saved as it is, in full quality.';
  const p=choice?.plan;if(!p)return '';
  const mb=(p.videoBitrate+p.audioBitrate)*p.duration/8/1048576,s=Math.round(p.duration);
  return [p.width+' × '+p.height,(p.fps??30)+' pictures a second',/webm/.test(choice.mime)?'WebM':'MP4',Math.floor(s/60)+':'+String(s%60).padStart(2,'0'),'up to about '+(mb<10?Math.max(.1,mb).toFixed(1):Math.round(mb))+' MB',...(sound&&!(p.offline52&&!p.offlineAudio53)?[]:['no sound'])].join(' · ');
}
// Messages name the choices as this screen names them.
const PLAIN115=[
  [/Choose Real-time with audio/g,'Choose Automatic in More export choices, Expert settings'],[/Real-time with audio/g,'Automatic'],
  [/Offline WebCodecs \(mixed audio\)/g,'Picture by picture, with sound'],[/Offline WebCodecs is/g,'Saving picture by picture is'],
  [/Choose Browser-managed/g,'Set Encoder to Any in Expert settings'],[/select Always encode/g,'choose Make a new file'],
  [/Set the format to/g,'Set File type to'],[/Choose an offline engine under Export settings/g,'Choose Picture by picture in More export choices, Expert settings'],
  [/This render engine/g,'This way of saving'],[/real-time export/g,'export']
];
export function plainExport115(text){return PLAIN115.reduce((t,[from,to])=>t.replace(from,to),String(text));}
