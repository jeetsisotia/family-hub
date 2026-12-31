// User-controlled Video Studio draft files. These contain source names,
// titles, editing parameters and optional explicitly computed content
// fingerprints, not media bytes, media URLs, credentials or a history.
// They are not encrypted; all metadata (including fingerprints) may be
// personal. No storage, file reading, hashing or network I/O here.
import {validateFraming93,validateOrient93,NEUTRAL,ADVANCED_GRADE_KEYS,validateClipAdvancedGrade,validateSource,clipSpeed,buildTimeline,setProjectAspect,mediaFileType,audioFileType,validateAudioSource,validateAudioTrack,clipAudioState,AUDIO_KEYFRAME_LIMIT,AUDIO_MIX_KEYS,AUDIO_PROCESS_KEYS,VISUAL_LAYER_LIMITS,VISUAL_LAYER_KEYS,validateVisualLayers,validateOverlaySource,visualLayerSources,isOverlayImageType,overlayImageType,MOVING_LAYER_KEYS,isMovingVisualLayer,clipVisualEffects,validateMotionKeys,MOTION_KEY_LIMIT,VISUAL_EFFECT_KEYS,validateTextCues,validateTextProject,hasWordTextEdits,validateReframeKeys,validateClipTools,hasW43Effects,hasW44Effects,hasW45Effects,hasW46Effects,hasW47Effects,hasW48Effects,hasW49Effects,hasW50Effects,hasGraphicMotion,hasW58Effects,hasAudioRepair59,hasCaptionMetadata60,mediaBinName61} from './video-editor-core.mjs';
import {validateEffect123} from './video-effects.mjs';
import {isVideoDraftFingerprint} from './video-draft-fingerprint.mjs';

export const VIDEO_DRAFT_FRAMING_VERSION=52;
export const VIDEO_DRAFT_VERIFIED_FRAMING_VERSION=53;
export const VIDEO_DRAFT_MEDIA_BINS_VERSION=50;
export const VIDEO_DRAFT_VERIFIED_MEDIA_BINS_VERSION=51;
export const VIDEO_DRAFT_CAPTION_METADATA_VERSION=48;
export const VIDEO_DRAFT_VERIFIED_CAPTION_METADATA_VERSION=49;
export const VIDEO_DRAFT_AUDIO_REPAIR_VERSION=46;
export const VIDEO_DRAFT_VERIFIED_AUDIO_REPAIR_VERSION=47;
export const VIDEO_DRAFT_COMPOSITE_VERSION=44;
export const VIDEO_DRAFT_VERIFIED_COMPOSITE_VERSION=45;
export const VIDEO_DRAFT_GRAPHICS_VERSION=42;
export const VIDEO_DRAFT_VERIFIED_GRAPHICS_VERSION=43;
export const VIDEO_DRAFT_SCHEMA='sarah-video-draft';
// Continue emitting v1 if no advanced edit is present. Older readers reject
// v2 outright instead of accidentally dropping unsupported advanced edits.
export const VIDEO_DRAFT_VERSION=1;
export const VIDEO_DRAFT_ADVANCED_VERSION=2;
// v3 requires exactly one explicit full-content fingerprint per source.
// Keep the legacy reader closed to v3: older cached callers may ignore
// newly returned fields and accidentally restore using metadata alone.
export const VIDEO_DRAFT_VERIFIED_VERSION=3;
export const VIDEO_DRAFT_AUDIO_VERSION=4;
export const VIDEO_DRAFT_VERIFIED_AUDIO_VERSION=5;
export const VIDEO_DRAFT_KEYFRAME_VERSION=6;
export const VIDEO_DRAFT_VERIFIED_KEYFRAME_VERSION=7;
export const VIDEO_DRAFT_MIX_VERSION=8;
export const VIDEO_DRAFT_VERIFIED_MIX_VERSION=9;
export const VIDEO_DRAFT_PROCESS_VERSION=10;
export const VIDEO_DRAFT_VERIFIED_PROCESS_VERSION=11;
export const VIDEO_DRAFT_LAYER_VERSION=12;
export const VIDEO_DRAFT_VERIFIED_LAYER_VERSION=13;
export const VIDEO_DRAFT_MOVING_LAYER_VERSION=14;
export const VIDEO_DRAFT_VERIFIED_MOVING_LAYER_VERSION=15;
export const VIDEO_DRAFT_MOTION_VERSION=16;
export const VIDEO_DRAFT_VERIFIED_MOTION_VERSION=17;
export const VIDEO_DRAFT_TEXT_VERSION=18;
export const VIDEO_DRAFT_VERIFIED_TEXT_VERSION=19;
export const VIDEO_DRAFT_WORD_TEXT_VERSION=20;
export const VIDEO_DRAFT_VERIFIED_WORD_TEXT_VERSION=21;
export const VIDEO_DRAFT_REFRAME_VERSION=22;
export const VIDEO_DRAFT_VERIFIED_REFRAME_VERSION=23;
export const VIDEO_DRAFT_EFFECTS_VERSION=24;
export const VIDEO_DRAFT_VERIFIED_EFFECTS_VERSION=25;
export const VIDEO_DRAFT_MASK_VERSION=26;
export const VIDEO_DRAFT_VERIFIED_MASK_VERSION=27;
export const VIDEO_DRAFT_REPAIR_VERSION=28;
export const VIDEO_DRAFT_VERIFIED_REPAIR_VERSION=29;
export const VIDEO_DRAFT_ENHANCE_VERSION=30;
export const VIDEO_DRAFT_VERIFIED_ENHANCE_VERSION=31;
export const VIDEO_DRAFT_MOTION_RESTORE_VERSION=32;
export const VIDEO_DRAFT_VERIFIED_MOTION_RESTORE_VERSION=33;
export const VIDEO_DRAFT_COLOR_VERSION=34;
export const VIDEO_DRAFT_VERIFIED_COLOR_VERSION=35;
export const VIDEO_DRAFT_ADAPTIVE_COLOR_VERSION=40;
export const VIDEO_DRAFT_VERIFIED_ADAPTIVE_COLOR_VERSION=41;
export const VIDEO_DRAFT_STACK_VERSION=38;
export const VIDEO_DRAFT_VERIFIED_STACK_VERSION=39;
export const VIDEO_DRAFT_SECONDARY_VERSION=36;
export const VIDEO_DRAFT_VERIFIED_SECONDARY_VERSION=37;
// Draft-document limits only, NOT file import, playback or export limits.
// Full advanced records have 31 controls; at 512 clips and 256 sources the
// maximum legitimate container count is 1+2+256+512*3=1795.
export const VIDEO_DRAFT_LIMITS=Object.freeze({bytes:1024*1024,clips:512,sources:256,depth:9,containers:15000,audioTracks:256,keysPerObject:ADVANCED_GRADE_KEYS.length});
const SOURCE_KEYS=['id','name','type','size','duration','width','height'];
const AUDIO_SOURCE_KEYS=SOURCE_KEYS.slice(0,5);
const TRACK_KEYS=['id','kind','source','start','end','offset','speed','volume','audio'];
const AUDIO_KEYS=['muted','fadeIn','fadeOut'];
const PROJECT_KEYS=['clips'];
const CLIP_KEYS=['id','source','start','end','grade','volume','title'];
const DRAFT_KEYS=['schema','version','sources','clips'];
const DRAFT_CLIP_KEYS=['id','sourceId','start','end','grade','volume','title'];
const GRADE_KEYS=Object.keys(NEUTRAL);
const own=(value,key)=>Object.hasOwn(value,key);
function fail(label){throw new Error('Invalid Video Studio draft '+label+'.');}
// Never execute application-provided getters, custom array iteration or
// toJSON. Detach only checked own data descriptors into canonical key order.
function record(value,required,optional,label){
  if(value===null||typeof value!=='object'||Array.isArray(value)||
     ![Object.prototype,null].includes(Object.getPrototypeOf(value)))fail(label);
  const keys=Reflect.ownKeys(value),allowed=[...required,...optional];
  if(!required.every(key=>keys.includes(key))||keys.some(key=>!allowed.includes(key)))fail(label);
  const copy={};
  for(const key of allowed){
    if(!keys.includes(key))continue;
    const property=Object.getOwnPropertyDescriptor(value,key);
    if(!property||!property.enumerable||!own(property,'value'))fail(label);
    copy[key]=property.value;
  }
  return copy;
}
function array(value,max,label){
  if(!Array.isArray(value)||Object.getPrototypeOf(value)!==Array.prototype)fail(label);
  const length=Object.getOwnPropertyDescriptor(value,'length')?.value;
  if(!Number.isInteger(length)||length<0||length>max||Reflect.ownKeys(value).length!==length+1)fail(label);
  const copy=[];
  for(let i=0;i<length;i++){
    const property=Object.getOwnPropertyDescriptor(value,String(i));
    if(!property||!property.enumerable||!own(property,'value'))fail(label);
    copy.push(property.value);
  }
  return copy;
}
function id(value){
  if(typeof value!=='string'||!/^[a-zA-Z0-9_-]{1,80}$/.test(value))fail('ID');
  return value;
}
function number(value,min,max,label){
  if(typeof value!=='number'||!Number.isFinite(value)||value<min||value>max)fail(label);
  return value;
}
function checkedSource(value,allowAudio=false,allowImage=false){
  const keys=allowAudio&&value&&!own(value,'width')?AUDIO_SOURCE_KEYS:SOURCE_KEYS;
  const source=record(value,keys,[],'source metadata');
  const checked=keys===AUDIO_SOURCE_KEYS?validateAudioSource(source):allowImage&&isOverlayImageType(source.type)?validateOverlaySource(source):validateSource(source);
  // Core import truncates display names to 200 characters. A saved document
  // must already be canonical; do not silently change the restored metadata.
  if(keys.some(key=>!Object.is(source[key],checked[key])))fail('source metadata');
  return checked;
}
function checkedGrade(value){
  const grade=record(value,GRADE_KEYS,[],'grade');
  for(const key of GRADE_KEYS)number(grade[key],-100,100,'grade');
  return grade;
}
function checkAspect(project){
  if(own(project,'aspect'))setProjectAspect({clips:[]},project.aspect);
  // Do not normalize explicitly present 'source' or speed=1 state away.
  // A roundtrip must not accidentally open the exact-original export gate.
  return own(project,'aspect')?{aspect:project.aspect}:{};
}
function checkedAudioRecord(value,allowKeys,allowMix,allowProcess){
  const audio=record(value,AUDIO_KEYS,[...(allowKeys?['keyframes']:[]),...(allowMix?AUDIO_MIX_KEYS:[]),...(allowProcess?AUDIO_PROCESS_KEYS:[])],'audio settings');
  if(own(audio,'keyframes'))audio.keyframes=array(audio.keyframes,AUDIO_KEYFRAME_LIMIT,'keyframe list').map(point=>record(point,['time','gain'],[],'volume keyframe'));
  return audio;
}
function checkedClip(value,source,allowKeys=true,allowMix=true,allowProcess=true){
  const clip={id:id(value.id),source:{...source},
    start:number(value.start,0,source.duration,'clip start'),end:number(value.end,0,source.duration,'clip end'),
    grade:checkedGrade(value.grade),volume:number(value.volume,0,1,'volume'),title:value.title};
  if(typeof clip.title!=='string'||clip.title.length>120)fail('title');
  if(own(value,'speed'))clip.speed=value.speed;
  if(own(value,'advancedGrade'))clip.advancedGrade=validateClipAdvancedGrade(value.advancedGrade);
  if(own(value,'audio'))clip.audio=clipAudioState({source,audio:checkedAudioRecord(value.audio,allowKeys,allowMix,allowProcess)});
  if(own(value,'visualEffects'))clip.visualEffects=clipVisualEffects({visualEffects:record(value.visualEffects,VISUAL_EFFECT_KEYS,['style'],'visual effects')});
  if(own(value,'motionKeys'))clip.motionKeys=validateMotionKeys({...clip,motionKeys:array(value.motionKeys,MOTION_KEY_LIMIT,'motion keys').map(q=>record(q,['time','zoom','x','y'],[],'motion key'))});
  if(own(value,'rampStep')){if(value.rampStep!==true)fail('speed ramp step');clip.rampStep=true;}
  clipSpeed(clip);return clip;
}
// Versions before these settings must refuse the file instead of dropping them.
const newer129=c=>own(c,'framing')||own(c,'orient')||own(c,'effect123')||!!c.visualLayers?.some(l=>own(l,'frame129')||own(l,'path131')||own(l,'hide135'));
function checkedLayers(raw,clip,resolve=null,allowMoving=true,allowGraphics=true){
  const values=array(raw,VISUAL_LAYER_LIMITS.perClip,'image layer list');
  if(!values.length)fail('image layer list');
  const visualLayers=values.map(value=>{
    if(resolve){
      const {sourceId,...info}=record(value,VISUAL_LAYER_KEYS.filter(k=>k!=='source').concat('sourceId'),[...(allowMoving?MOVING_LAYER_KEYS:[]),...(allowGraphics?['motion','frame129','path131','hide135']:[])],'visual layer');
      const source=resolve(id(sourceId));if(!source||(!isOverlayImageType(source.type)&&(!allowMoving||!isMovingVisualLayer({source}))))fail('visual source reference');
      return {...info,source};
    }
    const info=record(value,VISUAL_LAYER_KEYS,[...MOVING_LAYER_KEYS,'motion','frame129','path131','hide135'],'visual layer');
    return {...info,source:checkedSource(info.source,false,true)};
  });
  return validateVisualLayers({...clip,visualLayers});
}
function countBytes(text){
  if(typeof text!=='string'||text.length>VIDEO_DRAFT_LIMITS.bytes||
     new TextEncoder().encode(text).byteLength>VIDEO_DRAFT_LIMITS.bytes)fail('document size');
}
// A bounded lexical preflight rejects excessive nesting/containers and
// repeated JSON object member names (including equivalent escaped names)
// before JSON.parse. JSON.parse remains responsible for full JSON grammar.
function preflight(text){
  const stack=[];let containers=0;
  const whitespace=c=>c===' '||c==='\t'||c==='\n'||c==='\r';
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(c==='"'){
      const begin=i;let closed=false;
      while(++i<text.length){
        if(text[i]==='\\'){i++;continue;}
        if(text[i]==='"'){closed=true;break;}
      }
      if(!closed)fail('JSON');
      const top=stack.at(-1);let after=i+1;
      while(after<text.length&&whitespace(text[after]))after++;
      if(top?.kind==='{'&&text[after]===':'){
        let key;
        try{key=JSON.parse(text.slice(begin,i+1));}catch{fail('JSON');}
        if(top.keys.has(key))fail('duplicate JSON member');
        if(top.keys.size>=VIDEO_DRAFT_LIMITS.keysPerObject)fail('object size');
        top.keys.add(key);
      }
    }else if(c==='{'||c==='['){
      if(++containers>VIDEO_DRAFT_LIMITS.containers||stack.length>=VIDEO_DRAFT_LIMITS.depth)fail('document structure');
      stack.push({kind:c,keys:c==='{'?new Set():null});
    }else if(c==='}'||c===']'){
      if(stack.pop()?.kind!==(c==='}'?'{':'['))fail('JSON');
    }
  }
  if(stack.length)fail('JSON');
}
// JSON.stringify(-0) writes 0. Preserve the signed numeric zero accepted by
// the core model too, while escaping all strings using native JSON rules.
function encode(value){
  if(typeof value==='number'&&Object.is(value,-0))return '-0';
  if(Array.isArray(value))return '['+value.map(encode).join(',')+']';
  if(typeof value==='object'&&value!==null)return '{'+Object.keys(value).map(key=>JSON.stringify(key)+':'+encode(value[key])).join(',')+'}';
  return JSON.stringify(value);
}
// Deterministic first-use source order; split clips refer to one source
// record. All existing edits survive; unrecognized future edits fail closed.
function checkedMediaBins61(value,sources){
  const seen=new Set(),rows=array(value,VIDEO_DRAFT_LIMITS.sources,'media bins').map(value=>{
    const r=record(value,['sourceId','bin'],[],'media bin'),sourceId=id(r.sourceId);
    if(!sources.has(sourceId)||seen.has(sourceId)||!r.bin||mediaBinName61(r.bin)!==r.bin)fail('media bin');
    seen.add(sourceId);return {sourceId,bin:r.bin};
  });
  if(!rows.length)fail('media bins');return rows;
}
function draftDocument(project){
  const input=record(project,PROJECT_KEYS,['aspect','audioTracks','mediaBins'],'project');
  const values=array(input.clips,VIDEO_DRAFT_LIMITS.clips,'clip list'),aspect=checkAspect(input);
  const sources=new Map(),ids=new Set(),clips=[];
  for(const value of values){
    const clipRecord=record(value,CLIP_KEYS,['speed','advancedGrade','audio','visualLayers','visualEffects','motionKeys','rampStep','textCues','reframeKeys','framing','orient','effects42','effect123'],'clip');
    const source=checkedSource(clipRecord.source),clip=checkedClip(clipRecord,source);
    if(ids.has(clip.id))fail('duplicate clip ID');ids.add(clip.id);
    const previous=sources.get(source.id);
    if(previous){
      if(SOURCE_KEYS.some(key=>!Object.is(previous[key],source[key])))fail('conflicting source metadata');
    }else{
      if(sources.size>=VIDEO_DRAFT_LIMITS.sources)fail('source count');sources.set(source.id,source);
    }
    if(own(clipRecord,'visualLayers')){
      clip.visualLayers=checkedLayers(clipRecord.visualLayers,clip);
      for(const layer of clip.visualLayers){
        const src=layer.source,previous=sources.get(src.id);
        if(previous){if(SOURCE_KEYS.some(k=>!Object.is(previous[k],src[k])))fail('conflicting source metadata');}
        else{if(sources.size>=VIDEO_DRAFT_LIMITS.sources)fail('source count');sources.set(src.id,src);}
      }
    }
    if(own(clipRecord,'textCues'))clip.textCues=validateTextCues({...clip,textCues:clipRecord.textCues});
    if(own(clipRecord,'reframeKeys'))clip.reframeKeys=validateReframeKeys({...clip,reframeKeys:clipRecord.reframeKeys});
    if(own(clipRecord,'framing'))clip.framing=validateFraming93({...clip,framing:clipRecord.framing});
    if(own(clipRecord,'effect123'))clip.effect123=validateEffect123(clipRecord);
    if(own(clipRecord,'orient'))clip.orient=clipRecord.orient;
    if(own(clipRecord,'effects42'))clip.effects42=validateClipTools({...clip,effects42:clipRecord.effects42});
    if(own(clip,'orient'))clip.orient=validateOrient93(clip);
    clips.push(clip);
  }
  const tracks=[];
  if(own(input,'audioTracks')){
    for(const value of array(input.audioTracks,VIDEO_DRAFT_LIMITS.audioTracks,'audio track list')){
      const info=record(value,TRACK_KEYS,['originClipId'],'audio track');
      const source=checkedSource(info.source,info.kind==='audio');
      const track=checkedTrack(info,source,ids);
      const previous=sources.get(source.id);
      if(previous){
        if(SOURCE_KEYS.some(key=>!Object.is(previous[key],source[key])))fail('conflicting source metadata');
      }else{
        if(sources.size>=VIDEO_DRAFT_LIMITS.sources)fail('source count');sources.set(source.id,source);
      }
      tracks.push(track);
    }
  }
  buildTimeline({clips,...aspect});
  const audio=own(input,'audioTracks')||clips.some(c=>own(c,'audio'));
  const keys=[...clips,...tracks].some(t=>t.audio?.keyframes?.length);
  const mix=[...clips,...tracks].some(t=>t.audio&&AUDIO_MIX_KEYS.some(k=>own(t.audio,k)));
  const processing=[...clips,...tracks].some(t=>t.audio&&AUDIO_PROCESS_KEYS.some(k=>own(t.audio,k)));
  const layers=clips.some(c=>own(c,'visualLayers'));if(layers)visualLayerSources({clips,audioTracks:tracks});
  const moving=clips.some(c=>c.visualLayers?.some(isMovingVisualLayer));
  const motion=clips.some(c=>own(c,'visualEffects')||own(c,'motionKeys')||own(c,'rampStep'));
  validateTextProject({clips});
  const mediaBins=own(input,'mediaBins')?checkedMediaBins61(input.mediaBins,sources):null;
  const version=clips.some(newer129)?VIDEO_DRAFT_FRAMING_VERSION:mediaBins?VIDEO_DRAFT_MEDIA_BINS_VERSION:clips.some(hasCaptionMetadata60)?VIDEO_DRAFT_CAPTION_METADATA_VERSION:[...clips,...tracks].some(hasAudioRepair59)?VIDEO_DRAFT_AUDIO_REPAIR_VERSION:clips.some(hasW58Effects)?VIDEO_DRAFT_COMPOSITE_VERSION:clips.some(hasGraphicMotion)?VIDEO_DRAFT_GRAPHICS_VERSION:clips.some(hasW50Effects)?VIDEO_DRAFT_ADAPTIVE_COLOR_VERSION:clips.some(hasW49Effects)?VIDEO_DRAFT_STACK_VERSION:clips.some(hasW48Effects)?VIDEO_DRAFT_SECONDARY_VERSION:clips.some(hasW47Effects)?VIDEO_DRAFT_COLOR_VERSION:clips.some(hasW46Effects)?VIDEO_DRAFT_MOTION_RESTORE_VERSION:clips.some(hasW45Effects)?VIDEO_DRAFT_ENHANCE_VERSION:clips.some(hasW44Effects)?VIDEO_DRAFT_REPAIR_VERSION:clips.some(hasW43Effects)?VIDEO_DRAFT_MASK_VERSION:clips.some(c=>c.effects42)?VIDEO_DRAFT_EFFECTS_VERSION:clips.some(c=>c.reframeKeys)?VIDEO_DRAFT_REFRAME_VERSION:clips.some(hasWordTextEdits)?VIDEO_DRAFT_WORD_TEXT_VERSION:clips.some(c=>c.textCues)?VIDEO_DRAFT_TEXT_VERSION:motion?VIDEO_DRAFT_MOTION_VERSION:moving?VIDEO_DRAFT_MOVING_LAYER_VERSION:layers?VIDEO_DRAFT_LAYER_VERSION:processing?VIDEO_DRAFT_PROCESS_VERSION:mix?VIDEO_DRAFT_MIX_VERSION:keys?VIDEO_DRAFT_KEYFRAME_VERSION:audio?VIDEO_DRAFT_AUDIO_VERSION:clips.some(c=>own(c,'advancedGrade'))?VIDEO_DRAFT_ADVANCED_VERSION:VIDEO_DRAFT_VERSION;
  return {schema:VIDEO_DRAFT_SCHEMA,version,sources:Array.from(sources.values()),
    ...(mediaBins?{mediaBins}:{}),clips:clips.map(({id,source,visualLayers,...rest})=>({id,sourceId:source.id,...rest,...(visualLayers?{visualLayers:visualLayers.map(({source,...layer})=>({...layer,sourceId:source.id}))}:{})})),...aspect,
    ...(own(input,'audioTracks')?{audioTracks:tracks.map(({source,...rest})=>({...rest,sourceId:source.id}))}:{})};
}
function checkedTrack(info,source,ids,allowKeys=true,allowMix=true,allowProcess=true){
  if((info.kind==='audio')!==!own(source,'width')|| (info.kind==='detached')!==own(info,'originClipId'))fail('audio source kind');
  const track=validateAudioTrack({...info,source,audio:checkedAudioRecord(info.audio,allowKeys,allowMix,allowProcess)});
  if(ids.has(track.id))fail('duplicate track ID');ids.add(track.id);
  return track;
}
export function serializeVideoDraft(project){
  const document=draftDocument(project);
  const text=encode(document);countBytes(text);preflight(text);return text;
}
// Receives previously computed fingerprints from an explicit caller job.
// The caller must bind each result to the exact File and source slot; this
// manifest validation alone does not prove that bytes were checked.
export function serializeVerifiedVideoDraft(project,fingerprints){
  const document=draftDocument(project),bySource=new Map();
  for(const value of array(fingerprints,VIDEO_DRAFT_LIMITS.sources,'fingerprint list')){
    const entry=record(value,['sourceId','fingerprint'],[],'fingerprint record');
    const sourceId=id(entry.sourceId);
    if(!isVideoDraftFingerprint(entry.fingerprint)||bySource.has(sourceId))fail('source fingerprint');
    bySource.set(sourceId,entry.fingerprint);
  }
  if(!document.sources.length||bySource.size!==document.sources.length)fail('fingerprint source count');
  document.version=document.version===VIDEO_DRAFT_FRAMING_VERSION?VIDEO_DRAFT_VERIFIED_FRAMING_VERSION:document.version===VIDEO_DRAFT_MEDIA_BINS_VERSION?VIDEO_DRAFT_VERIFIED_MEDIA_BINS_VERSION:document.version===VIDEO_DRAFT_CAPTION_METADATA_VERSION?VIDEO_DRAFT_VERIFIED_CAPTION_METADATA_VERSION:document.version===VIDEO_DRAFT_AUDIO_REPAIR_VERSION?VIDEO_DRAFT_VERIFIED_AUDIO_REPAIR_VERSION:document.version===VIDEO_DRAFT_COMPOSITE_VERSION?VIDEO_DRAFT_VERIFIED_COMPOSITE_VERSION:document.version===VIDEO_DRAFT_GRAPHICS_VERSION?VIDEO_DRAFT_VERIFIED_GRAPHICS_VERSION:document.version===VIDEO_DRAFT_ADAPTIVE_COLOR_VERSION?VIDEO_DRAFT_VERIFIED_ADAPTIVE_COLOR_VERSION:document.version===VIDEO_DRAFT_STACK_VERSION?VIDEO_DRAFT_VERIFIED_STACK_VERSION:document.version===VIDEO_DRAFT_SECONDARY_VERSION?VIDEO_DRAFT_VERIFIED_SECONDARY_VERSION:document.version===VIDEO_DRAFT_COLOR_VERSION?VIDEO_DRAFT_VERIFIED_COLOR_VERSION:document.version===VIDEO_DRAFT_MOTION_RESTORE_VERSION?VIDEO_DRAFT_VERIFIED_MOTION_RESTORE_VERSION:document.version===VIDEO_DRAFT_ENHANCE_VERSION?VIDEO_DRAFT_VERIFIED_ENHANCE_VERSION:document.version===VIDEO_DRAFT_REPAIR_VERSION?VIDEO_DRAFT_VERIFIED_REPAIR_VERSION:document.version===VIDEO_DRAFT_MASK_VERSION?VIDEO_DRAFT_VERIFIED_MASK_VERSION:document.version===VIDEO_DRAFT_EFFECTS_VERSION?VIDEO_DRAFT_VERIFIED_EFFECTS_VERSION:document.version===VIDEO_DRAFT_REFRAME_VERSION?VIDEO_DRAFT_VERIFIED_REFRAME_VERSION:document.version===VIDEO_DRAFT_WORD_TEXT_VERSION?VIDEO_DRAFT_VERIFIED_WORD_TEXT_VERSION:document.version===VIDEO_DRAFT_TEXT_VERSION?VIDEO_DRAFT_VERIFIED_TEXT_VERSION:document.version===VIDEO_DRAFT_MOTION_VERSION?VIDEO_DRAFT_VERIFIED_MOTION_VERSION:document.version===VIDEO_DRAFT_MOVING_LAYER_VERSION?VIDEO_DRAFT_VERIFIED_MOVING_LAYER_VERSION:document.version===VIDEO_DRAFT_LAYER_VERSION?VIDEO_DRAFT_VERIFIED_LAYER_VERSION:document.version===VIDEO_DRAFT_PROCESS_VERSION?VIDEO_DRAFT_VERIFIED_PROCESS_VERSION:document.version===VIDEO_DRAFT_MIX_VERSION?VIDEO_DRAFT_VERIFIED_MIX_VERSION:document.version===VIDEO_DRAFT_KEYFRAME_VERSION?VIDEO_DRAFT_VERIFIED_KEYFRAME_VERSION:document.version===VIDEO_DRAFT_AUDIO_VERSION?VIDEO_DRAFT_VERIFIED_AUDIO_VERSION:VIDEO_DRAFT_VERIFIED_VERSION;
  document.sources=document.sources.map(source=>{
    if(!bySource.has(source.id))fail('missing source fingerprint');
    return {...source,fingerprint:bySource.get(source.id)};
  });
  const text=encode(document);countBytes(text);preflight(text);return text;
}

// No media is linked on parse. The detached source list identifies slots for
// explicit file selections; each project clip receives independent metadata.
function parseDraft(text,portable){
  countBytes(text);preflight(text);let raw;
  try{raw=JSON.parse(text);}catch{fail('JSON');}
  const input=record(raw,DRAFT_KEYS,['aspect','audioTracks','mediaBins'],'manifest');
  const framed=[VIDEO_DRAFT_FRAMING_VERSION,VIDEO_DRAFT_VERIFIED_FRAMING_VERSION].includes(input.version);
  const bins=framed?own(input,'mediaBins'):[VIDEO_DRAFT_MEDIA_BINS_VERSION,VIDEO_DRAFT_VERIFIED_MEDIA_BINS_VERSION].includes(input.version);
  if(bins!==own(input,'mediaBins'))fail('schema/version');
  const captionMetadata=bins||framed||[VIDEO_DRAFT_CAPTION_METADATA_VERSION,VIDEO_DRAFT_VERIFIED_CAPTION_METADATA_VERSION].includes(input.version);
  const audioRepair=captionMetadata||[VIDEO_DRAFT_AUDIO_REPAIR_VERSION,VIDEO_DRAFT_VERIFIED_AUDIO_REPAIR_VERSION].includes(input.version);
  const composite=audioRepair||[VIDEO_DRAFT_COMPOSITE_VERSION,VIDEO_DRAFT_VERIFIED_COMPOSITE_VERSION].includes(input.version);
  const graphics=composite||[VIDEO_DRAFT_GRAPHICS_VERSION,VIDEO_DRAFT_VERIFIED_GRAPHICS_VERSION].includes(input.version);
  const adaptiveColor=graphics||[VIDEO_DRAFT_ADAPTIVE_COLOR_VERSION,VIDEO_DRAFT_VERIFIED_ADAPTIVE_COLOR_VERSION].includes(input.version);
  const stack=adaptiveColor||[VIDEO_DRAFT_STACK_VERSION,VIDEO_DRAFT_VERIFIED_STACK_VERSION].includes(input.version);
  const secondary=stack||[VIDEO_DRAFT_SECONDARY_VERSION,VIDEO_DRAFT_VERIFIED_SECONDARY_VERSION].includes(input.version);
  const color=secondary||[VIDEO_DRAFT_COLOR_VERSION,VIDEO_DRAFT_VERIFIED_COLOR_VERSION].includes(input.version);
  const restore=color||[VIDEO_DRAFT_MOTION_RESTORE_VERSION,VIDEO_DRAFT_VERIFIED_MOTION_RESTORE_VERSION].includes(input.version);
  const enhance=restore||[VIDEO_DRAFT_ENHANCE_VERSION,VIDEO_DRAFT_VERIFIED_ENHANCE_VERSION].includes(input.version);
  const repair=enhance||[VIDEO_DRAFT_REPAIR_VERSION,VIDEO_DRAFT_VERIFIED_REPAIR_VERSION].includes(input.version);
  const masks=repair||[VIDEO_DRAFT_MASK_VERSION,VIDEO_DRAFT_VERIFIED_MASK_VERSION].includes(input.version);
  const effects=masks||[VIDEO_DRAFT_EFFECTS_VERSION,VIDEO_DRAFT_VERIFIED_EFFECTS_VERSION].includes(input.version);
  const reframe=effects||[VIDEO_DRAFT_REFRAME_VERSION,VIDEO_DRAFT_VERIFIED_REFRAME_VERSION].includes(input.version);
  const wordText=reframe||[VIDEO_DRAFT_WORD_TEXT_VERSION,VIDEO_DRAFT_VERIFIED_WORD_TEXT_VERSION].includes(input.version);
  const timed=wordText||[VIDEO_DRAFT_TEXT_VERSION,VIDEO_DRAFT_VERIFIED_TEXT_VERSION].includes(input.version);
  const motion=timed||[VIDEO_DRAFT_MOTION_VERSION,VIDEO_DRAFT_VERIFIED_MOTION_VERSION].includes(input.version);
  const moving=motion||[VIDEO_DRAFT_MOVING_LAYER_VERSION,VIDEO_DRAFT_VERIFIED_MOVING_LAYER_VERSION].includes(input.version);
  const layers=moving||[VIDEO_DRAFT_LAYER_VERSION,VIDEO_DRAFT_VERIFIED_LAYER_VERSION].includes(input.version);
  const processing=layers||[VIDEO_DRAFT_PROCESS_VERSION,VIDEO_DRAFT_VERIFIED_PROCESS_VERSION].includes(input.version);
  const mix=processing||[VIDEO_DRAFT_MIX_VERSION,VIDEO_DRAFT_VERIFIED_MIX_VERSION].includes(input.version);
  const keys=mix||[VIDEO_DRAFT_KEYFRAME_VERSION,VIDEO_DRAFT_VERIFIED_KEYFRAME_VERSION].includes(input.version);
  const audio=keys||[VIDEO_DRAFT_AUDIO_VERSION,VIDEO_DRAFT_VERIFIED_AUDIO_VERSION].includes(input.version);
  const verified=[VIDEO_DRAFT_VERIFIED_FRAMING_VERSION,VIDEO_DRAFT_VERIFIED_VERSION,VIDEO_DRAFT_VERIFIED_AUDIO_VERSION,VIDEO_DRAFT_VERIFIED_KEYFRAME_VERSION,VIDEO_DRAFT_VERIFIED_MIX_VERSION,VIDEO_DRAFT_VERIFIED_PROCESS_VERSION,VIDEO_DRAFT_VERIFIED_LAYER_VERSION,VIDEO_DRAFT_VERIFIED_MOVING_LAYER_VERSION,VIDEO_DRAFT_VERIFIED_MOTION_VERSION,VIDEO_DRAFT_VERIFIED_TEXT_VERSION,VIDEO_DRAFT_VERIFIED_WORD_TEXT_VERSION,VIDEO_DRAFT_VERIFIED_REFRAME_VERSION,VIDEO_DRAFT_VERIFIED_EFFECTS_VERSION,VIDEO_DRAFT_VERIFIED_MASK_VERSION,VIDEO_DRAFT_VERIFIED_REPAIR_VERSION,VIDEO_DRAFT_VERIFIED_ENHANCE_VERSION,VIDEO_DRAFT_VERIFIED_MOTION_RESTORE_VERSION,VIDEO_DRAFT_VERIFIED_COLOR_VERSION,VIDEO_DRAFT_VERIFIED_SECONDARY_VERSION,VIDEO_DRAFT_VERIFIED_STACK_VERSION,VIDEO_DRAFT_VERIFIED_ADAPTIVE_COLOR_VERSION,VIDEO_DRAFT_VERIFIED_GRAPHICS_VERSION,VIDEO_DRAFT_VERIFIED_COMPOSITE_VERSION,VIDEO_DRAFT_VERIFIED_AUDIO_REPAIR_VERSION,VIDEO_DRAFT_VERIFIED_CAPTION_METADATA_VERSION,VIDEO_DRAFT_VERIFIED_MEDIA_BINS_VERSION].includes(input.version);
  if(!audio&&own(input,'audioTracks'))fail('schema/version');
  if(input.schema!==VIDEO_DRAFT_SCHEMA||
     (![VIDEO_DRAFT_FRAMING_VERSION,VIDEO_DRAFT_VERSION,VIDEO_DRAFT_ADVANCED_VERSION,VIDEO_DRAFT_AUDIO_VERSION,VIDEO_DRAFT_KEYFRAME_VERSION,VIDEO_DRAFT_MIX_VERSION,VIDEO_DRAFT_PROCESS_VERSION,VIDEO_DRAFT_LAYER_VERSION,VIDEO_DRAFT_MOVING_LAYER_VERSION,VIDEO_DRAFT_MOTION_VERSION,VIDEO_DRAFT_TEXT_VERSION,VIDEO_DRAFT_WORD_TEXT_VERSION,VIDEO_DRAFT_REFRAME_VERSION,VIDEO_DRAFT_EFFECTS_VERSION,VIDEO_DRAFT_MASK_VERSION,VIDEO_DRAFT_REPAIR_VERSION,VIDEO_DRAFT_ENHANCE_VERSION,VIDEO_DRAFT_MOTION_RESTORE_VERSION,VIDEO_DRAFT_COLOR_VERSION,VIDEO_DRAFT_SECONDARY_VERSION,VIDEO_DRAFT_STACK_VERSION,VIDEO_DRAFT_ADAPTIVE_COLOR_VERSION,VIDEO_DRAFT_GRAPHICS_VERSION,VIDEO_DRAFT_COMPOSITE_VERSION,VIDEO_DRAFT_AUDIO_REPAIR_VERSION,VIDEO_DRAFT_CAPTION_METADATA_VERSION,VIDEO_DRAFT_MEDIA_BINS_VERSION].includes(input.version)&&!(portable&&verified)))fail('schema/version');
  const aspect=checkAspect(input),sourceRecords=array(input.sources,VIDEO_DRAFT_LIMITS.sources,'source list');
  const clipRecords=array(input.clips,VIDEO_DRAFT_LIMITS.clips,'clip list'),bySource=new Map(),fingerprints=new Map();
  if(verified&&!sourceRecords.length)fail('fingerprint source count');
  for(const value of sourceRecords){
    let src;
    if(verified){
      const keys=audio&&value&&!own(value,'width')?AUDIO_SOURCE_KEYS:SOURCE_KEYS;
      const {fingerprint,...metadata}=record(value,[...keys,'fingerprint'],[],'source metadata');
      if(!isVideoDraftFingerprint(fingerprint))fail('source fingerprint');
      src=checkedSource(metadata,audio,layers);
      fingerprints.set(src.id,fingerprint);
    }else src=checkedSource(value,audio,layers);
    if(bySource.has(src.id))fail('duplicate source ID');bySource.set(src.id,src);
  }
  const used=new Set(),ids=new Set(),clips=[];
  for(const value of clipRecords){
    const info=record(value,DRAFT_CLIP_KEYS,input.version===VIDEO_DRAFT_VERSION?['speed']:effects?['speed','advancedGrade','audio','visualLayers','visualEffects','motionKeys','rampStep','textCues','reframeKeys',...(framed?['framing','orient','effect123']:[]),'effects42']:reframe?['speed','advancedGrade','audio','visualLayers','visualEffects','motionKeys','rampStep','textCues','reframeKeys']:timed?['speed','advancedGrade','audio','visualLayers','visualEffects','motionKeys','rampStep','textCues']:motion?['speed','advancedGrade','audio','visualLayers','visualEffects','motionKeys','rampStep']:layers?['speed','advancedGrade','audio','visualLayers']:audio?['speed','advancedGrade','audio']:['speed','advancedGrade'],'clip');
    const sourceId=id(info.sourceId),source=bySource.get(sourceId);
    if(!source||!own(source,'width')||isOverlayImageType(source.type))fail('missing source reference');
    const clip=checkedClip(info,source,keys,mix,processing);
    if(ids.has(clip.id))fail('duplicate clip ID');ids.add(clip.id);
    used.add(sourceId);
    if(own(info,'visualLayers'))clip.visualLayers=checkedLayers(info.visualLayers,clip,sourceId=>{const src=bySource.get(sourceId);if(src)used.add(sourceId);return src;},moving,graphics);
    if(own(info,'textCues'))clip.textCues=validateTextCues({...clip,textCues:info.textCues});
    if(own(info,'reframeKeys'))clip.reframeKeys=validateReframeKeys({...clip,reframeKeys:info.reframeKeys});
    if(own(info,'framing'))clip.framing=validateFraming93({...clip,framing:info.framing});
    if(own(info,'orient'))clip.orient=info.orient;
    if(own(info,'effect123'))clip.effect123=validateEffect123(info);
    if(own(info,'effects42'))clip.effects42=validateClipTools({...clip,effects42:info.effects42});
    if(own(clip,'orient'))clip.orient=validateOrient93(clip);
    clips.push(clip);
  }
  validateTextProject({clips});if(!audioRepair&&(composite!==clips.some(hasW58Effects)||!composite&&graphics!==clips.some(hasGraphicMotion)))fail('schema/version');if(!graphics&&(adaptiveColor!==clips.some(hasW50Effects)||!adaptiveColor&&stack!==clips.some(hasW49Effects)||!stack&&secondary!==clips.some(hasW48Effects)||!secondary&&(color!==clips.some(hasW47Effects)||!color&&(restore!==clips.some(hasW46Effects)||!restore&&(enhance!==clips.some(hasW45Effects)||!enhance&&(repair!==clips.some(hasW44Effects)||masks!==clips.some(hasW43Effects)))))||effects!==clips.some(c=>Boolean(c.effects42))||!effects&&(reframe!==clips.some(c=>Boolean(c.reframeKeys))||!reframe&&(timed&&!clips.some(c=>c.textCues)||wordText!==clips.some(hasWordTextEdits)))))fail('schema/version');
  if(input.version===VIDEO_DRAFT_ADVANCED_VERSION&&!clips.some(c=>own(c,'advancedGrade')))fail('schema/version');
  const tracks=[];
  if(own(input,'audioTracks')){
    for(const value of array(input.audioTracks,VIDEO_DRAFT_LIMITS.audioTracks,'audio track list')){
      const {sourceId,...info}=record(value,TRACK_KEYS.filter(k=>k!=='source').concat('sourceId'),['originClipId'],'audio track');
      const source=bySource.get(id(sourceId));if(!source)fail('missing audio source reference');
      tracks.push(checkedTrack(info,source,ids,keys,mix,processing));used.add(sourceId);
    }
  }
  if(framed!==clips.some(newer129))fail('schema/version');
  if(!bins&&!framed&&(captionMetadata!==clips.some(hasCaptionMetadata60)||!captionMetadata&&audioRepair!==[...clips,...tracks].some(hasAudioRepair59)))fail('schema/version');
  if(keys&&!mix&&![...clips,...tracks].some(t=>t.audio?.keyframes?.length))fail('schema/version');
  if(mix&&!processing&&![...clips,...tracks].some(t=>t.audio&&AUDIO_MIX_KEYS.some(k=>own(t.audio,k))))fail('schema/version');
  if(processing&&!layers&&![...clips,...tracks].some(t=>t.audio&&AUDIO_PROCESS_KEYS.some(k=>own(t.audio,k))))fail('schema/version');
  if(audio&&!layers&&!own(input,'audioTracks')&&!clips.some(c=>own(c,'audio')))fail('schema/version');
  if(used.size!==bySource.size)fail('unused source reference');
  const project={clips,...aspect,...(own(input,'audioTracks')?{audioTracks:tracks}:{}),...(bins?{mediaBins:checkedMediaBins61(input.mediaBins,bySource)}:{})};buildTimeline(project);
  if(layers&&!motion){if(!clips.some(c=>own(c,'visualLayers'))||moving&&!clips.some(c=>c.visualLayers?.some(isMovingVisualLayer)))fail('schema/version');}
  if(motion&&!timed&&!clips.some(c=>own(c,'visualEffects')||own(c,'motionKeys')||own(c,'rampStep')))fail('schema/version');
  if(clips.some(c=>own(c,'visualLayers')))visualLayerSources(project);
  const result={project,sources:Array.from(used,id=>({...bySource.get(id)}))};
  if(portable){
    result.verification=verified?'content':'metadata';
    result.fingerprints=Object.freeze(verified?
      Array.from(used,sourceId=>Object.freeze({sourceId,fingerprint:fingerprints.get(sourceId)})):[]);
  }
  return result;
}
export function parseVideoDraft(text){
  return parseDraft(text,false);
}
// Only callers implementing mandatory content comparison may use this
// reader. 'content' describes required future verification, not that media
// was read or authenticated. Legacy drafts are explicitly 'metadata' only.
export function parsePortableVideoDraft(text){
  return parseDraft(text,true);
}

// A future UI must ask the user to select the actual local File for the
// specified source slot and decode its metadata from THAT candidate, not
// from the manifest or another File. Exact metadata is only a consistency
// check. Different footage can have the same metadata; even a matching name
// may be truncated by the core importer. No automatic name-based matching,
// content-identity claim, byte read, URL creation or media decode occurs here.
export function checkVideoDraftRelinkCandidate(expectedSource,file,decoded){
  const source=checkedSource(expectedSource,true,true),audio=!own(source,'width'),image=isOverlayImageType(source.type);
  if(typeof File!=='function'||typeof Blob!=='function'||!file||Object.getPrototypeOf(file)!==File.prototype||
     ['name','type','size'].some(key=>own(file,key)))fail('local File candidate');
  let name,type,size;
  try{
    // Native brand-checking getters reject forged prototype objects in the
    // browser. The caller still must supply the actual file-picker result;
    // non-browser File implementations may handle wrappers differently.
    name=Reflect.apply(Object.getOwnPropertyDescriptor(File.prototype,'name').get,file,[]);
    type=Reflect.apply(Object.getOwnPropertyDescriptor(Blob.prototype,'type').get,file,[]);
    size=Reflect.apply(Object.getOwnPropertyDescriptor(Blob.prototype,'size').get,file,[]);
  }catch{fail('local File candidate');}
  if(name.slice(0,200)!==source.name||size!==source.size||(image?overlayImageType({name,type}):audio?audioFileType({name,type}):mediaFileType({name,type}))!==source.type)fail('File metadata mismatch');
  const keys=audio?['duration']:['duration','width','height'];
  const metadata=record(decoded,keys,[],'decoded metadata');
  if(!keys.every(key=>Object.is(source[key],metadata[key])))fail('decoded metadata mismatch');
  return {sourceId:source.id,file,match:'metadata-only',identityVerified:false,requiresConfirmation:true};
}
