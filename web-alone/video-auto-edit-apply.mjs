// Apply one local suggestion as a reversible project replacement. The caller
// must hold the immutable project snapshot used for analysis; never apply to
// a more recent edit, even if its values happen to be equal. No rendering,
// storage, upload, hidden effects or changes to source files occur here.
import {AUTO_EDIT_LIMITS,AUTO_EDIT_PRESETS} from './video-auto-edit.mjs';
import {NEUTRAL,validateSource,clipSpeed,clipAdvancedGrade,editClip,buildTimeline,setProjectAspect,mediaBinName61,pruneMediaBins61,validateFraming93} from './video-editor-core.mjs';

const EPS=1e-9;
const PROJECT_KEYS=['clips'],CLIP_KEYS=['id','source','start','end','grade','volume','title'];
const SOURCE_KEYS=['id','name','type','size','duration','width','height'];
const SUGGESTION_KEYS=['mode','aspect','targetSeconds','analyzedClips','analyzedFrames','variants'];
const VARIANT_KEYS=['style','duration','targetReached','segments'];
const SEGMENT_KEYS=['clipId','sourceId','start','end','speed','duration','sampleTime','score','projectStart','projectEnd'];
const STYLES=new Set(['balanced','energetic','detail']);
function fail(label){throw new Error('Invalid Auto Edit '+label+'.');}
function exactObject(value,required,optional=[],label='record'){
  if(!value||typeof value!=='object'||Array.isArray(value)||
     ![Object.prototype,null].includes(Object.getPrototypeOf(value)))fail(label);
  const keys=Reflect.ownKeys(value),allowed=new Set([...required,...optional]);
  if(!required.every(key=>keys.includes(key))||keys.some(key=>!allowed.has(key)))fail(label);
  const detached={};
  for(const key of keys){
    const property=Object.getOwnPropertyDescriptor(value,key);
    if(!property||!property.enumerable||!Object.hasOwn(property,'value'))fail(label);
    detached[key]=property.value;
  }
  return detached;
}
function array(value,min,max,label){
  // Subclasses/custom prototypes can replace iteration or map even when the
  // indexed values are valid. Copy verified own data once into a plain array.
  if(!Array.isArray(value)||Object.getPrototypeOf(value)!==Array.prototype)fail(label);
  const length=Object.getOwnPropertyDescriptor(value,'length')?.value;
  if(!Number.isInteger(length)||length<min||length>max||Reflect.ownKeys(value).length!==length+1)fail(label);
  const detached=[];
  for(let i=0;i<length;i++){
    const property=Object.getOwnPropertyDescriptor(value,String(i));
    if(!property||!property.enumerable||!Object.hasOwn(property,'value'))fail(label);
    detached.push(property.value);
  }
  return detached;
}
function number(value,min,max,label){
  if(typeof value!=='number'||!Number.isFinite(value)||value<min||value>max)fail(label);
  return value;
}
function integer(value,min,max,label){
  number(value,min,max,label);if(!Number.isInteger(value))fail(label);
}
function identifier(id){
  if(typeof id!=='string'||!/^[a-zA-Z0-9_-]{1,80}$/.test(id))fail('ID');
  return id;
}
function near(a,b){return Math.abs(a-b)<=EPS;}
function captureClips(project){
  project=exactObject(project,PROJECT_KEYS,['aspect','mediaBins'],'project');
  project.clips=array(project.clips,1,AUTO_EDIT_LIMITS.clips,'project clips');
  if(Object.hasOwn(project,'aspect'))setProjectAspect(project,project.aspect);
  const clips=new Map(),sources=new Map();
  for(const [index,value] of project.clips.entries()){
    const clip=exactObject(value,CLIP_KEYS,['speed','advancedGrade','framing'],'clip');
    project.clips[index]=clip;
    const id=identifier(clip.id);
    if(clips.has(id))fail('duplicate clip ID');
    clip.source=exactObject(clip.source,SOURCE_KEYS,[],'source metadata');
    const source=validateSource(clip.source);
    if(SOURCE_KEYS.some(key=>clip.source[key]!==source[key]))fail('source metadata');
    const signature=JSON.stringify(source);
    if(sources.has(source.id)&&sources.get(source.id)!==signature)fail('conflicting source metadata');
    sources.set(source.id,signature);
    clip.grade=exactObject(clip.grade,Object.keys(NEUTRAL),[],'grade');
    for(const value of Object.values(clip.grade))number(value,-100,100,'grade');
    if(Object.hasOwn(clip,'advancedGrade'))clip.advancedGrade=clipAdvancedGrade(clip);
    // Only the whole picture, enlarged: other framings depend on the shape, which Auto Edit may change.
    if(Object.hasOwn(clip,'framing')&&(clip.framing=validateFraming93(clip)).mode!=='enlarge')fail('framing');
    number(clip.volume,0,1,'volume');
    if(typeof clip.title!=='string'||clip.title.length>120)fail('title');
    const speed=clipSpeed(clip);
    // Core timeline validates source bounds, finite coordinates and both
    // minimum source and playback durations. Keep original clip metadata.
    clips.set(id,{index,clip,speed});
  }
  if(Object.hasOwn(project,'mediaBins')){
    const seen=new Set();project.mediaBins=array(project.mediaBins,1,256,'media bins').map(value=>{
      const r=exactObject(value,['sourceId','bin'],[],'media bin');
      if(!sources.has(r.sourceId)||seen.has(r.sourceId)||!r.bin||mediaBinName61(r.bin)!==r.bin)fail('media bin');
      seen.add(r.sourceId);return r;
    });
  }
  buildTimeline(project);
  return {clips,project};
}
function validateSuggestion(suggestions,clips){
  suggestions=exactObject(suggestions,SUGGESTION_KEYS,[],'suggestion');
  if(typeof suggestions.mode!=='string'||!Object.hasOwn(AUTO_EDIT_PRESETS,suggestions.mode))fail('mode');
  // Use core's aspect allowlist, including source with canonical absent state.
  setProjectAspect({clips:[]},suggestions.aspect);
  const target=number(suggestions.targetSeconds,AUTO_EDIT_LIMITS.minSpan,AUTO_EDIT_LIMITS.targetSeconds,'target seconds');
  integer(suggestions.analyzedClips,1,clips.size,'analyzed clips');
  integer(suggestions.analyzedFrames,suggestions.analyzedClips,AUTO_EDIT_LIMITS.frames,'analyzed frames');
  suggestions.variants=array(suggestions.variants,1,AUTO_EDIT_LIMITS.variantCount,'variants');
  const styles=new Set(),signatures=new Set(),allClips=new Set();
  for(const [i,value] of suggestions.variants.entries()){
    const variant=exactObject(value,VARIANT_KEYS,[],'variant');
    suggestions.variants[i]=variant;
    if(!STYLES.has(variant.style)||styles.has(variant.style))fail('variant style');
    styles.add(variant.style);
    number(variant.duration,AUTO_EDIT_LIMITS.minSpan-EPS,target+EPS,'variant duration');
    if(typeof variant.targetReached!=='boolean'||variant.targetReached!==near(variant.duration,target))fail('target status');
    variant.segments=array(variant.segments,1,suggestions.analyzedFrames,'segments');
    let boundary=0,previousIndex=-1,previousStart=-1;
    const bySource=new Map();
    for(const [j,value] of variant.segments.entries()){
      const segment=exactObject(value,SEGMENT_KEYS,[],'segment');
      variant.segments[j]=segment;
      const entry=clips.get(identifier(segment.clipId));
      if(!entry||segment.sourceId!==entry.clip.source.id||segment.speed!==entry.speed)fail('segment source or speed');
      const {clip,speed,index}=entry;
      allClips.add(clip.id);
      const start=number(segment.start,clip.start,clip.end,'segment start');
      const end=number(segment.end,start,clip.end,'segment end');
      const span=end-start,duration=span/speed;
      if(span<AUTO_EDIT_LIMITS.minSpan-EPS||duration<AUTO_EDIT_LIMITS.minSpan-EPS||
         !near(number(segment.duration,AUTO_EDIT_LIMITS.minSpan-EPS,target+EPS,'segment duration'),duration))fail('segment duration');
      number(segment.sampleTime,start,end,'sample time');
      number(segment.score,0,1,'score');
      if(index<previousIndex||(index===previousIndex&&start<previousStart))fail('segment ordering');
      previousIndex=index;previousStart=start;
      const ranges=bySource.get(clip.source.id)||[];
      // Distinct clip IDs can still reference overlapping source bytes.
      if(ranges.some(r=>start<r.end&&r.start<end))fail('overlapping source ranges');
      ranges.push({start,end});bySource.set(clip.source.id,ranges);
      if(!near(number(segment.projectStart,0,target+EPS,'project start'),boundary)||
         !near(number(segment.projectEnd,0,target+EPS,'project end'),boundary+duration))fail('project time');
      boundary+=duration;
    }
    if(!near(variant.duration,boundary)||boundary>target+EPS)fail('variant duration');
    const signature=JSON.stringify(variant.segments.map(s=>[s.clipId,s.start,s.end]));
    if(signatures.has(signature))fail('duplicate variant ranges');
    signatures.add(signature);
  }
  if(allClips.size>suggestions.analyzedClips)fail('analyzed clips');
  return suggestions;
}
export function applyAutoEditSuggestion(currentProject,capturedProject,suggestions,variantIndex,allocateId){
  if(arguments.length>5)fail('application options');
  if(!currentProject||currentProject!==capturedProject)throw new Error('Auto Edit suggestions are stale. Analyze the current project again.');
  const {clips,project}=captureClips(currentProject);
  suggestions=validateSuggestion(suggestions,clips);
  integer(variantIndex,0,suggestions.variants.length-1,'variant selection');
  if(allocateId!==undefined&&typeof allocateId!=='function')fail('ID allocator');
  const selected=suggestions.variants[variantIndex],aspect=suggestions.aspect;
  const expectedDuration=selected.duration,expectedTimes=selected.segments.map(s=>[s.projectStart,s.projectEnd]);
  const IDs=new Set([...clips.keys(),...Array.from(clips.values(),entry=>entry.clip.source.id)]);
  let nextIndex=0;
  const nextId=()=>{
    let id;
    if(allocateId!==undefined){id=identifier(allocateId());}
    else do{id='auto-edit-'+(++nextIndex);}while(IDs.has(id));
    if(IDs.has(id))fail('duplicate allocated ID');
    IDs.add(id);return id;
  };
  // Fully detach the selected data before asking a caller-supplied allocator
  // for IDs. No callback can accidentally change the copied clip data.
  const draftClips=selected.segments.map(segment=>{
    const {clip}=clips.get(segment.clipId);
    const edited=editClip({clips:[clip]},clip.id,{start:segment.start,end:segment.end}).clips[0];
    // Detach mutable metadata objects from the original snapshot. Preserve an
    // explicitly present speed field (even 1) rather than silently removing
    // it and potentially bypassing the existing exact-copy/export gates.
    return {...edited,source:{...clip.source},grade:{...clip.grade},
      ...(Object.hasOwn(clip,'speed')?{speed:clip.speed}:{})};
  });
  const draft=setProjectAspect({...project,clips:draftClips},aspect);
  const next={...draft,clips:draftClips.map(clip=>({...clip,id:nextId()}))};
  const timeline=buildTimeline(next);
  if(!near(timeline.duration,expectedDuration)||timeline.segments.some((segment,i)=>
    !near(segment.projectStart,expectedTimes[i][0])||!near(segment.projectEnd,expectedTimes[i][1])))fail('result timeline');
  return pruneMediaBins61(next);
}

// W56: review a subset of a previously validated draft. Do not mutate either
// the project or the original suggestion. Recalculate only timeline placement.
export function reviewAutoEdit56(currentProject,capturedProject,suggestions,variantIndex,keep,keepAspect=false){
  if(!currentProject||currentProject!==capturedProject)throw new Error('Auto Edit suggestions are stale. Analyze the current project again.');
  const {clips,project}=captureClips(currentProject);
  const validated=validateSuggestion(suggestions,clips);
  integer(variantIndex,0,validated.variants.length-1,'variant selection');
  const variant=validated.variants[variantIndex],selection=array(keep,variant.segments.length,variant.segments.length,'review selection');
  if(selection.some(v=>typeof v!=='boolean')||typeof keepAspect!=='boolean')fail('review selection');
  let boundary=0;
  const segments=variant.segments.filter((_,i)=>selection[i]).map(segment=>{
    const projectStart=boundary;boundary+=segment.duration;return {...segment,projectStart,projectEnd:boundary};
  });
  if(!segments.length)throw new Error('Keep at least one proposed cut.');
  const reviewed={...validated,aspect:keepAspect?(project.aspect??'source'):validated.aspect,variants:[{...variant,segments,duration:boundary,targetReached:near(boundary,validated.targetSeconds)}]};
  return validateSuggestion(reviewed,clips);
}
