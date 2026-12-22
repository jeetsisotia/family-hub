// Local Auto Edit planning foundation. Only small, caller-decoded RGBA samples
// enter the analyzer; no media decoding, uploads, face models or pixel edits.
// Metrics are visual heuristics, not semantic recognition or quality guarantees.
// Bounds apply to one analysis job, not source import/export size or duration.
export const AUTO_EDIT_LIMITS=Object.freeze({
  clips:64,frames:240,sampleEdge:96,targetSeconds:3600,variantCount:3,minSpan:.1,
  minComparisonGap:1/120,maxComparisonGap:2
});
const preset=(aspect,targetSeconds,shotSeconds,energy)=>Object.freeze({aspect,targetSeconds,shotSeconds,energy});
export const AUTO_EDIT_PRESETS=Object.freeze({
  reels:preset('9:16',30,2.5,.85),
  story:preset('9:16',15,3.5,.6),
  post:preset('4:5',30,4,.5),
  vlog:preset('16:9',90,8,.35),
  cinematic:preset('16:9',60,6,.2),
  travel:preset('16:9',45,3.5,.7),
  custom:preset('source',30,4,.5)
});
const SPEEDS=new Set([.5,.75,1,1.25,1.5,2]);
const ASPECTS=new Set(['source','9:16','16:9','1:1','4:5']);
const OPTION_KEYS=new Set(['mode','aspect','targetSeconds','shotSeconds']);
const STYLES=Object.freeze(['balanced','energetic','detail']);
const MAX_TIME=Number.MAX_SAFE_INTEGER;
const EPS=1e-9;
const own=(o,k)=>Object.hasOwn(o,k);
const clamp01=n=>Math.min(1,Math.max(0,n));
function number(n,min,max,label) {
  if(typeof n!=='number'||!Number.isFinite(n)||n<min||n>max)throw new Error('Invalid Auto Edit '+label+'.');
  return n;
}
function identifier(id){
  if(typeof id!=='string'||!(/^[a-zA-Z0-9_-]{1,80}$/).test(id))throw new Error('Invalid Auto Edit clip/source ID.');
  return id;
}
function clipInfo(clip){
  if(!clip||!clip.source)throw new Error('Invalid Auto Edit clip.');
  const clipId=identifier(clip.id),sourceId=identifier(clip.source.id);
  const sourceDuration=number(clip.source.duration,AUTO_EDIT_LIMITS.minSpan,MAX_TIME,'source duration');
  const start=number(clip.start,0,sourceDuration,'trim start'),end=number(clip.end,start,sourceDuration,'trim end');
  const speed=own(clip,'speed')?clip.speed:1;
  if(!SPEEDS.has(speed)||end-start<AUTO_EDIT_LIMITS.minSpan*Math.max(1,speed)-EPS)throw new Error('Invalid Auto Edit clip interval or speed.');
  return {clipId,sourceId,sourceDuration,start,end,speed};
}
function frameShape(frame){
  if(!frame)throw new Error('Invalid Auto Edit frame.');
  const width=number(frame.width,2,AUTO_EDIT_LIMITS.sampleEdge,'sample width');
  const height=number(frame.height,2,AUTO_EDIT_LIMITS.sampleEdge,'sample height');
  const pixels=frame.pixels;
  if(!Number.isInteger(width)||!Number.isInteger(height)||
    (!(pixels instanceof Uint8ClampedArray)&&!(pixels instanceof Uint8Array))||pixels.length!==width*height*4)
    throw new Error('Invalid Auto Edit RGBA sample.');
  return {width,height,pixels};
}
function comparableGap(gap){
  return gap>=AUTO_EDIT_LIMITS.minComparisonGap&&gap<=AUTO_EDIT_LIMITS.maxComparisonGap;
}
function measure(shape,previous){
  const {width,height,pixels}=shape,count=width*height,lum=new Float64Array(count),hist=new Uint32Array(24);
  let sum=0,clipped=0,spatialDelta=0,edge=0,chromaDelta=0;
  for(let p=0;p<count;p++){
    const i=p*4,r=pixels[i],g=pixels[i+1],b=pixels[i+2];
    if(pixels[i+3]!==255)throw new Error('Auto Edit requires opaque decoded video samples.');
    const l=(.2126*r+.7152*g+.0722*b)/255;
    lum[p]=l;sum+=l;if(l<=.03||l>=.97)clipped++;
    hist[Math.min(7,r>>5)]++;hist[8+(g>>5)]++;hist[16+(b>>5)]++;
    if(p%width)edge+=Math.abs(l-lum[p-1]);
    if(p>=width)edge+=Math.abs(l-lum[p-width]);
    if(previous){
      const pr=previous.pixels[i],pg=previous.pixels[i+1],pb=previous.pixels[i+2];
      spatialDelta+=(Math.abs(r-pr)+Math.abs(g-pg)+Math.abs(b-pb))/(3*255);
      // Chroma changes are less sensitive to a uniform brightness fluctuation.
      chromaDelta+=(Math.abs((r-g)-(pr-pg))+Math.abs((b-g)-(pb-pg)))/(4*255);
    }
  }
  const mean=sum/count,clippedFraction=clipped/count;
  const exposure=clamp01(1-Math.abs(mean-.5)*1.2-clippedFraction*.8);
  const edgeCount=(width-1)*height+(height-1)*width;
  const detail=clamp01(edge/edgeCount*4);
  let sceneChange=0,motion=0;
  if(previous){
    let histogramDelta=0;
    for(let i=0;i<hist.length;i++)histogramDelta+=Math.abs(hist[i]-previous.hist[i]);
    histogramDelta/=count*6;
    const difference=spatialDelta/count;
    sceneChange=clamp01(.65*histogramDelta+.35*difference);
    motion=clamp01((.75*difference+.25*chromaDelta/count)*(1-histogramDelta)*2);
  }
  return {metrics:{meanLuma:mean,clippedFraction,exposure,detail,sceneChange,motion},hist};
}
// Frames must be strictly increasing source timestamps and have a consistent
// small analysis size. The original frame objects/buffers are never mutated or
// returned. At most one prior buffer reference is kept during the call.
export function analyzeClipFrames(clip,samples){
  const info=clipInfo(clip);
  if(!Array.isArray(samples)||samples.length<1||samples.length>AUTO_EDIT_LIMITS.frames)throw new Error('Invalid Auto Edit sample count.');
  const frames=[];let previous=null,priorTime=-1;
  for(const frame of samples){
    const shape=frameShape(frame),time=number(frame.time,info.start,info.end,'sample time');
    if(time<=priorTime)throw new Error('Auto Edit sample times must strictly increase.');
    if(previous&&(shape.width!==previous.width||shape.height!==previous.height))throw new Error('Auto Edit sample dimensions must match within a clip.');
    // Sparse observations cannot reliably distinguish motion, cuts or a
    // lighting change. Omit the inter-frame proxy on long/very short gaps.
    const gap=time-priorTime,comparisonSeconds=previous&&comparableGap(gap)?gap:null;
    const {metrics,hist}=measure(shape,comparisonSeconds===null?null:previous);
    frames.push({time,comparisonSeconds,...metrics});
    previous={...shape,hist};priorTime=time;
  }
  return {clipId:info.clipId,sourceId:info.sourceId,sourceDuration:info.sourceDuration,start:info.start,end:info.end,frames};
}
function optionsInfo(options){
  if(!options||typeof options!=='object'||Array.isArray(options))throw new Error('Invalid Auto Edit options.');
  if(Reflect.ownKeys(options).some(key=>!OPTION_KEYS.has(key)))throw new Error('Unsupported Auto Edit option.');
  const mode=own(options,'mode')?options.mode:'reels';
  if(typeof mode!=='string'||!own(AUTO_EDIT_PRESETS,mode))throw new Error('Invalid Auto Edit mode.');
  const defaults=AUTO_EDIT_PRESETS[mode];
  const aspect=own(options,'aspect')?options.aspect:defaults.aspect;
  if(!ASPECTS.has(aspect))throw new Error('Invalid Auto Edit aspect.');
  const targetSeconds=number(own(options,'targetSeconds')?options.targetSeconds:defaults.targetSeconds,
    AUTO_EDIT_LIMITS.minSpan,AUTO_EDIT_LIMITS.targetSeconds,'target seconds');
  const shotSeconds=number(own(options,'shotSeconds')?options.shotSeconds:defaults.shotSeconds,
    AUTO_EDIT_LIMITS.minSpan,60,'shot seconds');
  return {mode,aspect,targetSeconds,shotSeconds,energy:defaults.energy};
}
const METRICS=['meanLuma','clippedFraction','exposure','detail','sceneChange','motion'];
function score(frame,energy,style){
  const activityWeight=style==='energetic'?Math.min(.85,.45+energy*.45):style==='detail'?energy*.25:energy*.65;
  // Favor useful exposure/detail even in high-energy modes; a large visual
  // change is only a possible edit point, not proof of a subject or highlight.
  const detailWeight=style==='detail'?.65:.38;
  const clarity=(1-detailWeight)*frame.exposure+detailWeight*frame.detail;
  const action=.65*frame.motion+.35*frame.sceneChange;
  return (1-activityWeight)*clarity+activityWeight*action;
}
function windowAround(clip,time,seconds){
  const span=Math.min(clip.end-clip.start,seconds*clip.speed);
  const start=Math.max(clip.start,Math.min(clip.end-span,time-span/2));
  const end=Math.min(clip.end,start+span);
  const sourceSpan=end-start,duration=sourceSpan/clip.speed;
  // Near large timestamps, floating-point rounding can widen a short interval
  // or shift it away from its sampled frame. Skip unrepresentable windows.
  if(sourceSpan<AUTO_EDIT_LIMITS.minSpan-EPS||duration<AUTO_EDIT_LIMITS.minSpan-EPS||
     duration>seconds+EPS||time<start||time>end)return null;
  return {start,end,duration};
}
function choose(candidates,config,style){
  const ranked=candidates.map(c=>({...c,score:score(c.frame,config.energy,style)}))
    .sort((a,b)=>b.score-a.score||a.index-b.index||a.frame.time-b.frame.time);
  const ranges=new Map(),segments=[];let used=0;
  for(const c of ranked){
    const remaining=config.targetSeconds-used;if(remaining<AUTO_EDIT_LIMITS.minSpan-EPS)break;
    const w=windowAround(c.clip,c.frame.time,Math.min(config.shotSeconds,remaining));
    if(!w||w.duration>remaining+EPS)continue;
    const other=ranges.get(c.clip.sourceId)||[];
    if(other.some(r=>w.start<r.end&&r.start<w.end))continue;
    other.push(w);ranges.set(c.clip.sourceId,other);used+=w.duration;
    segments.push({clipId:c.clip.clipId,sourceId:c.clip.sourceId,start:w.start,end:w.end,speed:c.clip.speed,
      duration:w.duration,sampleTime:c.frame.time,score:c.score,index:c.index});
  }
  segments.sort((a,b)=>a.index-b.index||a.start-b.start);
  let projectTime=0;
  const editable=segments.map(({index:_,...seg})=>{
    const projectStart=projectTime;projectTime+=seg.duration;
    return {...seg,projectStart,projectEnd:projectTime};
  });
  return {style,duration:projectTime,targetReached:Math.abs(projectTime-config.targetSeconds)<=EPS,segments:editable};
}
// Suggest editable *source ranges* from already measured frames. Preserve
// source ordering and existing constant speeds; never invent cuts outside trim,
// duplicate overlapping material (including split clips), or mutate a project.
// Alternatives may overlap each other; each individual plan is non-overlapping.
// This is a draft planner only, not an application/export of edits.
export function suggestAutoEdits(project,analyses,options={}){
  const config=optionsInfo(options);
  if(!Array.isArray(project?.clips)||project.clips.length>AUTO_EDIT_LIMITS.clips||
     !Array.isArray(analyses)||analyses.length>AUTO_EDIT_LIMITS.clips)throw new Error('Invalid Auto Edit analysis job.');
  const sourceDurations=new Map(),clips=new Map();
  for(const [index,value] of project.clips.entries()){
    const clip=clipInfo(value);
    if(clips.has(clip.clipId))throw new Error('Duplicate Auto Edit clip ID.');
    if(sourceDurations.has(clip.sourceId)&&sourceDurations.get(clip.sourceId)!==clip.sourceDuration)
      throw new Error('Inconsistent Auto Edit source duration.');
    sourceDurations.set(clip.sourceId,clip.sourceDuration);
    clips.set(clip.clipId,{clip,index});
  }
  const seen=new Set(),candidates=[];
  for(const analysis of analyses){
    if(!analysis)throw new Error('Invalid Auto Edit analysis.');
    const entry=clips.get(analysis.clipId);
    if(!entry||seen.has(analysis.clipId))throw new Error('Unknown or duplicate Auto Edit analysis clip.');
    seen.add(analysis.clipId);
    const {clip,index}=entry;
    if(clip.sourceId!==analysis.sourceId||clip.sourceDuration!==analysis.sourceDuration||
       clip.start!==analysis.start||clip.end!==analysis.end)throw new Error('Auto Edit analysis no longer matches the clip.');
    if(!Array.isArray(analysis.frames)||!analysis.frames.length||
       analysis.frames.length>AUTO_EDIT_LIMITS.frames-candidates.length)throw new Error('Auto Edit analysis frame budget exceeded.');
    let prev=-1;
    for(const sample of analysis.frames){
      if(!sample)throw new Error('Invalid Auto Edit metrics.');
      const time=number(sample.time,clip.start,clip.end,'sample time');
      if(time<=prev)throw new Error('Auto Edit sample times must strictly increase.');
      const gap=time-prev,expectedGap=prev>=0&&comparableGap(gap)?gap:null;
      prev=time;
      const frame={time};
      for(const key of METRICS)frame[key]=number(sample[key],0,1,key);
      if(sample.comparisonSeconds!==expectedGap||(expectedGap===null&&(frame.motion!==0||frame.sceneChange!==0)))
        throw new Error('Invalid Auto Edit temporal comparison.');
      candidates.push({clip,index,frame});
    }
  }
  const variants=[],keys=new Set();
  for(const style of STYLES){
    const variant=choose(candidates,config,style);
    // Never pad the results with identical alternatives on sparse footage.
    const key=JSON.stringify(variant.segments.map(s=>[s.clipId,s.start,s.end]));
    if(variant.segments.length&&!keys.has(key)){keys.add(key);variants.push(variant);}
  }
  return {mode:config.mode,aspect:config.aspect,targetSeconds:config.targetSeconds,
    analyzedClips:seen.size,analyzedFrames:candidates.length,variants};
}

// W41: visual-only scene and saliency analysis. No identity/face/object
// recognition. The small decoded samples are discarded by the sampler.
export function analyzeSmartClipFrames(clip,samples){
  const result=analyzeClipFrames(clip,samples);let previous=null,position={x:.5,y:.5};
  const frames=result.frames.map((frame,i)=>{
    const {width:w,height:h,pixels}=samples[i],n=w*h,lum=new Float32Array(n);let mean=0;
    for(let j=0;j<n;j++){const p=j*4;mean+=(lum[j]=(.2126*pixels[p]+.7152*pixels[p+1]+.0722*pixels[p+2])/255);}
    mean/=n;let mass=0,sx=0,sy=0,max=0;const cut=frame.comparisonSeconds===null||frame.sceneChange>=.32;
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const j=y*w+x,p=j*4,l=lum[j],edge=(x?Math.abs(l-lum[j-1]):0)+(y?Math.abs(l-lum[j-w]):0);
      const chroma=(Math.max(pixels[p],pixels[p+1],pixels[p+2])-Math.min(pixels[p],pixels[p+1],pixels[p+2]))/255;
      const delta=!cut&&previous?Math.abs(l-previous[j]):0;
      const weight=Math.pow(.75*edge+.6*Math.abs(l-mean)+.22*chroma+1.2*delta,2);
      const central=1-.22*Math.hypot((x+.5)/w-.5,(y+.5)/h-.5),v=weight*central;
      mass+=v;sx+=v*(x+.5)/w;sy+=v*(y+.5)/h;max=Math.max(max,v);
    }
    const confidence=mass>1e-8?clamp01((max/(mass/n)-1)/12)*clamp01(mass/n/.012):0;
    const target=mass>1e-8&&confidence>.08?{x:sx/mass,y:sy/mass}:{x:.5,y:.5};
    const alpha=cut?1:Math.max(.15,Math.min(.65,confidence*.8));
    position={x:clamp01(position.x+(target.x-position.x)*alpha),y:clamp01(position.y+(target.y-position.y)*alpha)};
    previous=lum;return {...frame,focus:{...position,confidence}};
  });
  return {...result,frames};
}
export function smartSceneCuts(analysis,threshold=.32,minGap=.5){
  number(threshold,.1,.85,'scene sensitivity');number(minGap,.25,5,'scene gap');
  if(!analysis||!Number.isFinite(analysis.start)||!Number.isFinite(analysis.end)||analysis.end<=analysis.start||!Array.isArray(analysis.frames)||!analysis.frames.length||analysis.frames.length>AUTO_EDIT_LIMITS.frames)throw new Error('Invalid smart scene analysis.');
  const cuts=[];let previous=null;
  for(const f of analysis.frames){
    if(!Number.isFinite(f.time)||!Number.isFinite(f.sceneChange)||f.time<analysis.start||f.time>analysis.end||previous&&f.time<=previous.time)throw new Error('Invalid smart scene frame.');
    if(previous&&Number.isFinite(f.comparisonSeconds)&&f.comparisonSeconds>0&&f.comparisonSeconds<=1&&f.sceneChange>=threshold){
      const time=(previous.time+f.time)/2;if(time-analysis.start>=minGap&&analysis.end-time>=minGap&&(!cuts.length||time-cuts.at(-1).time>=minGap))cuts.push({time,score:f.sceneChange});
    }previous=f;
  }return cuts.slice(0,31);
}
export function smartReframeKeys(analysis,start=analysis.start,end=analysis.end,track=true){
  if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start||start<analysis.start||end>analysis.end)throw new Error('Invalid smart reframe range.');
  const all=analysis.frames.filter(f=>f.focus&&Number.isFinite(f.time)&&f.time>=analysis.start&&f.time<=analysis.end);
  const valid=f=>[f.focus.x,f.focus.y,f.focus.confidence].every(v=>Number.isFinite(v)&&v>=0&&v<=1);
  if(!all.length||!all.every(valid))throw new Error('Invalid focus samples.');
  const inside=all.filter(f=>f.time>=start&&f.time<=end),nearest=time=>all.reduce((a,b)=>Math.abs(b.time-time)<Math.abs(a.time-time)?b:a);
  const point=f=>f.focus.confidence>.08?{x:f.focus.x,y:f.focus.y}:{x:.5,y:.5};
  if(!track){const frames=inside.length?inside:[nearest((start+end)/2)],weight=frames.reduce((n,f)=>n+f.focus.confidence,0);const center=weight>.08?{x:frames.reduce((n,f)=>n+f.focus.x*f.focus.confidence,0)/weight,y:frames.reduce((n,f)=>n+f.focus.y*f.focus.confidence,0)/weight}:{x:.5,y:.5};return [{time:start,...center}];}
  const count=Math.min(30,inside.length),chosen=[];
  for(let i=0;i<count;i++){const f=inside[Math.floor(i*inside.length/count)];if(f.time>start&&f.time<end)chosen.push({time:f.time,...point(f)});}
  return [{time:start,...point(nearest(start))},...chosen,{time:end,...point(nearest(end))}];
}
export function suggestSmartHighlights(project,analyses,{targetSeconds=30,threshold=.32,shotSeconds=4}={}){
  number(targetSeconds,1,60,'short-video duration');number(shotSeconds,.5,12,'highlight length');
  if(!Array.isArray(project?.clips)||!Array.isArray(analyses)||analyses.length!==project.clips.length||analyses.length>AUTO_EDIT_LIMITS.clips)throw new Error('Invalid smart project analysis.');
  const candidates=[],scenes=[];
  for(const [i,c] of project.clips.entries()){
    const a=analyses[i],info=clipInfo(c);if(a.clipId!==info.clipId||a.sourceId!==info.sourceId||a.start!==info.start||a.end!==info.end)throw new Error('Stale smart analysis.');
    if(a.frames.some(f=>![f.exposure,f.detail,f.motion,f.focus?.confidence].every(v=>Number.isFinite(v)&&v>=0&&v<=1)))throw new Error('Invalid smart highlight metrics.');
    const cuts=smartSceneCuts(a,threshold,Math.max(.5,info.speed*.25)),bounds=[info.start,...cuts.map(q=>q.time),info.end];
    scenes.push({clipId:c.id,cuts});
    // Tile each scene into bounded shots; rank useful exposure, detail and
    // movement. Keep chronological order and avoid duplicate source ranges.
    for(let j=0;j<bounds.length-1;j++){
      const from=bounds[j],to=bounds[j+1],span=shotSeconds*info.speed,count=Math.max(1,Math.ceil((to-from)/span));
      // Sampling is bounded even for very long source footage.
      const frames=a.frames.filter(f=>f.time>=from&&f.time<=to);
      const slots=new Set(frames.map(f=>Math.min(count-1,Math.floor((f.time-from)/span))));
      if(!slots.size)slots.add(0);
      for(const slot of slots){
        const start=from+slot*span,end=Math.min(to,start+span),duration=(end-start)/info.speed;
        if(duration<Math.max(.1,.1/info.speed)-1e-9)continue;
        const found=frames.filter(f=>f.time>=start&&f.time<=end),data=found.length?found:frames;
        const value=data.length?data.reduce((n,f)=>n+.43*f.exposure+.27*f.detail+.23*f.motion+.07*(f.focus?.confidence??0),0)/data.length:0;
        const captionBonus=(c.textCues??[]).some(q=>q.kind==='caption'&&q.end>start&&q.start<end)?.05:0;
        candidates.push({clipId:c.id,sourceId:info.sourceId,index:i,start,end,speed:info.speed,duration,score:Math.min(1,value+captionBonus)});
      }
    }
  }
  const picked=[],bySource=new Map();let duration=0;
  for(const c of candidates.sort((a,b)=>b.score-a.score||a.index-b.index||a.start-b.start)){
    const left=targetSeconds-duration,minimum=Math.max(.1,.1/c.speed);if(left<.1||picked.length>=32)break;
    const end=Math.min(c.end,c.start+left*c.speed),span=(end-c.start)/c.speed;if(span<minimum-1e-9)continue;
    const prior=bySource.get(c.sourceId)??[];if(prior.some(x=>c.start<x.end&&x.start<end))continue;
    const seg={...c,end,duration:span};picked.push(seg);prior.push(seg);bySource.set(c.sourceId,prior);duration+=span;
  }
  return {duration,targetSeconds,scenes,segments:picked.sort((a,b)=>a.index-b.index||a.start-b.start),frames:analyses.reduce((n,a)=>n+a.frames.length,0)};
}
