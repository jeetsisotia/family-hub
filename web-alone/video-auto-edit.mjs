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
const SPEEDS=new Set([.25,.5,.75,1,1.25,1.5,2,3,4]);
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
function planAutoEdits(project,analyses,options={}){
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
      const frame={time,comparisonSeconds:expectedGap};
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
  return {suggestions:{mode:config.mode,aspect:config.aspect,targetSeconds:config.targetSeconds,
    analyzedClips:seen.size,analyzedFrames:candidates.length,variants},candidates};
}
export function suggestAutoEdits(project,analyses,options={}){
  return planAutoEdits(project,analyses,options).suggestions;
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

// W42 sampled template matching and global translational stabilization.
// All returned points are normalized source coordinates, never identities.
function graySample(s){const out=new Float32Array(s.width*s.height);for(let i=0;i<out.length;i++){const p=i*4;out[i]=(.2126*s.pixels[p]+.7152*s.pixels[p+1]+.0722*s.pixels[p+2])/255;}return out;}
function normalizedPatch(gray,w,h,cx,cy,rx,ry){
  const values=[];let sum=0;
  for(let y=-ry;y<=ry;y+=2)for(let x=-rx;x<=rx;x+=2){const v=gray[(cy+y)*w+cx+x];values.push(v);sum+=v;}
  const mean=sum/values.length;let variance=0;for(let i=0;i<values.length;i++){values[i]-=mean;variance+=values[i]*values[i];}
  const sd=Math.sqrt(variance/values.length);if(sd>.01)for(let i=0;i<values.length;i++)values[i]/=sd;
  return {values,sd};
}
function matchPatch(gray,w,h,template,cx,cy,rx,ry){
  let best=null;const loX=Math.max(rx,cx-12),hiX=Math.min(w-rx-1,cx+12),loY=Math.max(ry,cy-12),hiY=Math.min(h-ry-1,cy+12);
  for(let y=loY;y<=hiY;y++)for(let x=loX;x<=hiX;x++){
    const q=normalizedPatch(gray,w,h,x,y,rx,ry);if(q.sd<.025)continue;
    let error=0;for(let i=0;i<q.values.length;i++)error+=(q.values[i]-template.values[i])**2;
    error/=q.values.length;error+=.002*Math.hypot(x-cx,y-cy);
    if(!best||error<best.error)best={x,y,error};
  }return best&&best.error<1.1?best:null;
}
// W45 sparse optical block flow, with a reverse consistency check. A lost
// feature or hard cut stops propagation instead of matching a new subject.
export function sparseBlockFlow(a,b,w,h,x,y,rx,ry){
  if(!Number.isInteger(w)||!Number.isInteger(h)||w<8||h<8||a.length!==w*h||b.length!==w*h||x<rx||x>=w-rx||y<ry||y>=h-ry)return null;
  const template=normalizedPatch(a,w,h,x,y,rx,ry);if(template.sd<.025)return null;
  const hit=matchPatch(b,w,h,template,x,y,rx,ry);if(!hit||hit.error>.65)return null;
  const back=matchPatch(a,w,h,normalizedPatch(b,w,h,hit.x,hit.y,rx,ry),hit.x,hit.y,rx,ry);
  return back&&Math.hypot(back.x-x,back.y-y)<=1.5?{x:hit.x,y:hit.y,dx:hit.x-x,dy:hit.y-y,error:hit.error}:null;
}
function registration(a,b,w,h){
  // Compare the same central region at every displacement, minimizing
  // brightness-offset-sensitive absolute error with a slight zero bias.
  const r=4;let best={dx:0,dy:0,error:Infinity},zero=Infinity;
  for(let dy=-r;dy<=r;dy++)for(let dx=-r;dx<=r;dx++){
    let error=0,n=0;for(let y=r;y<h-r;y+=3)for(let x=r;x<w-r;x+=3){error+=Math.abs(a[y*w+x]-b[(y+dy)*w+x+dx]);n++;}
    const score=n?error/n+.0008*Math.hypot(dx,dy):Infinity;if(!dx&&!dy)zero=score;
    if(score<best.error)best={dx,dy,error:score};
  }
  return zero-best.error>.006?best:{dx:0,dy:0,error:zero};
}
function boundedPoints(points,start,end,keys){
  if(!points.length)return [];
  const pick=Math.min(62,points.length),result=[];
  for(let i=0;i<pick;i++){const q=points[Math.floor(i*points.length/pick)];if(q.time>start&&q.time<end)result.push(q);}
  const copy=(time,q)=>({time,...Object.fromEntries(keys.map(k=>[k,q[k]]))});
  return [copy(start,points[0]),...result,copy(end,points.at(-1))];
}
export function analyzeEffectsSamples(clip,samples,{mode='saliency',seed={x:.5,y:.5,width:.25,height:.25}}={}){
  if(!['saliency','object','face','flow'].includes(mode)||!seed||![seed.x,seed.y,seed.width,seed.height].every(Number.isFinite)||seed.x<0||seed.x>1||seed.y<0||seed.y>1||seed.width<.08||seed.width>.8||seed.height<.08||seed.height>.8)throw new Error('Invalid tracking region.');
  const a=analyzeSmartClipFrames(clip,samples),{width:w,height:h}=samples[0],tracks=[],paths=[];
  let previous=null,cx=0,cy=0,template=null,last=null,px=0,py=0,group=0,observed=0,flowLost=false;
  const rx=Math.min(Math.floor((w-1)/2),Math.max(1,Math.floor(w*seed.width/2))),ry=Math.min(Math.floor((h-1)/2),Math.max(1,Math.floor(h*seed.height/2)));
  if(['object','flow'].includes(mode)&&(w<8||h<8))throw new Error('Source samples are too small for template tracking.');
  cx=Math.max(rx,Math.min(w-rx-1,Math.round(seed.x*w-.5)));cy=Math.max(ry,Math.min(h-ry-1,Math.round(seed.y*h-.5)));
  for(const [i,s] of samples.entries()){
    const gray=graySample(s),metric=a.frames[i],cut=i===0||metric.comparisonSeconds===null||metric.sceneChange>=.32;
    if(cut){px=py=0;group++;}
    else if(previous&&metric.comparisonSeconds<=1&&w>=12&&h>=12){const q=registration(previous,gray,w,h);px+=q.dx/w;py+=q.dy/h;}
    paths.push({time:s.time,x:px,y:py,group});
    let p=null;
    if(mode==='saliency'){p=metric.focus;if(p.confidence>.08)observed++;}
    else if(mode==='face'){
      const faces=Array.isArray(s.faces)?s.faces.filter(f=>Number.isFinite(f.x)&&Number.isFinite(f.y)&&f.x>=0&&f.x<=1&&f.y>=0&&f.y<=1):[];
      if(faces.length){const origin=cut?seed:last??seed;p=faces.reduce((best,f)=>Math.hypot(f.x-origin.x,f.y-origin.y)<Math.hypot(best.x-origin.x,best.y-origin.y)?f:best);observed++;}
    }else if(mode==='flow'){
      if(i===0){const q=normalizedPatch(gray,w,h,cx,cy,rx,ry);if(q.sd<.025)throw new Error('Choose a textured region for optical-flow tracking.');p={x:(cx+.5)/w,y:(cy+.5)/h};observed++;}
      else if(cut||metric.comparisonSeconds>1){flowLost=true;}
      else if(!flowLost&&previous){const hit=sparseBlockFlow(previous,gray,w,h,cx,cy,rx,ry);if(hit){cx=hit.x;cy=hit.y;p={x:(cx+.5)/w,y:(cy+.5)/h};observed++;}else flowLost=true;}
    }else{
      if(!template){template=normalizedPatch(gray,w,h,cx,cy,rx,ry);if(template.sd<.025)throw new Error('Choose a region with visible texture for object tracking.');p={x:(cx+.5)/w,y:(cy+.5)/h};observed++;}
      else if(!cut){const hit=matchPatch(gray,w,h,template,cx,cy,rx,ry);if(hit){cx=hit.x;cy=hit.y;p={x:(cx+.5)/w,y:(cy+.5)/h};observed++;}}
      // Hold the last matched location across missed samples, never claim a
      // new match at an unrelated scene cut.
    }
    const point=p??last??{x:seed.x,y:seed.y};last={x:clamp01(point.x),y:clamp01(point.y)};tracks.push({time:s.time,...last});previous=gray;
  }
  const stabilization=paths.map((p,i)=>{
    const nearby=paths.slice(Math.max(0,i-2),i+3).filter(q=>q.group===p.group),x=nearby.reduce((n,q)=>n+q.x,0)/nearby.length,y=nearby.reduce((n,q)=>n+q.y,0)/nearby.length;
    const clamp=v=>Math.max(-.05,Math.min(.05,v));return {time:p.time,dx:clamp(p.x-x),dy:clamp(p.y-y)};
  });
  // Face and object modes with no reliable matches do not fabricate tracking.
  return {clipId:clip.id,start:clip.start,end:clip.end,observed,total:samples.length,points:observed?boundedPoints(tracks,clip.start,clip.end,['x','y']):[],stabilize:boundedPoints(stabilization,clip.start,clip.end,['dx','dy'])};
}

// W56: visual ranking and evidence strength are separate. Coverage is an
// approximate fraction of a proposed range within half a source second of
// an observed frame, not confidence that the cut is semantically meaningful.
export function suggestAutoEditsWithReview56(project,analyses,options={}){
  const {suggestions,candidates}=planAutoEdits(project,analyses,options);
  const framesByClip=new Map();
  for(const {clip,frame} of candidates){const frames=framesByClip.get(clip.clipId)??[];frames.push(frame);framesByClip.set(clip.clipId,frames);}
  const evidence=suggestions.variants.map(variant=>variant.segments.map(segment=>{
    const frames=framesByClip.get(segment.clipId).filter(f=>f.time>=segment.start&&f.time<=segment.end);
    const selected=frames.find(f=>f.time===segment.sampleTime);
    if(!selected)throw new Error('Draft evidence no longer matches the sample.');
    let covered=0,right=segment.start;
    for(const frame of frames){
      const start=Math.max(segment.start,frame.time-.5),end=Math.min(segment.end,frame.time+.5);
      covered+=Math.max(0,end-Math.max(start,right));right=Math.max(right,end);
    }
    const coverage=clamp01(covered/(segment.end-segment.start));
    const comparisons=frames.filter(f=>f.comparisonSeconds!==null&&f.time-f.comparisonSeconds>=segment.start).length;
    const temporal=frames.length>1?comparisons/(frames.length-1):0;
    const support=Math.round(100*(.6*coverage+.25*Math.min(1,frames.length/4)+.15*temporal));
    const level=frames.length>=4&&support>=75?'strong':frames.length>=2&&support>=40?'moderate':'limited';
    const reasons=[];
    if(selected.exposure>=.7)reasons.push('Balanced exposure at sampled frame');
    if(selected.detail>=.45)reasons.push('Visible edge detail at sampled frame');
    if(selected.comparisonSeconds!==null&&selected.time-selected.comparisonSeconds>=segment.start){
      if(selected.motion>=.2)reasons.push('Local motion proxy');
      if(selected.sceneChange>=.3)reasons.push('Possible visual change');
    }
    if(!reasons.length)reasons.push('Selected by relative visual ranking');
    const warnings=[];
    if(level==='limited')warnings.push('Sparse evidence; review the actual footage');
    if(!comparisons)warnings.push('No comparable frame pair inside this cut');
    if(selected.clippedFraction>.2)warnings.push('Sample has substantial clipped highlights or shadows');
    return {rank:Math.round(segment.score*100),support,level,samples:frames.length,coverage:Math.round(coverage*100),comparisons,reasons,warnings};
  }));
  return {suggestions,evidence};
}
