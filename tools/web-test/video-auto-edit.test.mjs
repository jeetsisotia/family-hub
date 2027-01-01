import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AUTO_EDIT_LIMITS,AUTO_EDIT_PRESETS,analyzeClipFrames,suggestAutoEdits
} from '../../web/video-auto-edit.mjs';
import {addClip,editClip,newProject} from '../../web/video-editor-core.mjs';

const base={id:'s1',name:'local.mp4',duration:120,width:1920,height:1080,size:999,type:'video/mp4'};
const clip=(id='c1',sourceId='s1',start=0,end=20,speed=1)=>({
  id,source:{...base,id:sourceId},start,end,...(speed!==1?{speed}:{})
});
function image(time,paint,width=8,height=8,ArrayType=Uint8ClampedArray){
  const pixels=new ArrayType(width*height*4);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++)pixels.set([...paint(x,y),255],(y*width+x)*4);
  return {time,width,height,pixels};
}
const gray=v=>()=>[v,v,v];
const pattern=(x,y)=>[(x+y)%2?80:170,(x+y)%2?80:170,(x+y)%2?80:170];
const inverse=(x,y)=>pattern(x,y).map(n=>250-n);
const blocks=x=>[x<4?20:230,x<4?20:230,x<4?20:230];
const flipBlocks=x=>blocks(x).map(n=>250-n);
const checkRange=(range,min,max)=>assert.ok(range>=min&&range<=max,`${range} outside ${min}..${max}`);
const epsilon=1e-8;

test('actual RGBA metrics differentiate exposure, clipping and spatial edge detail without changing input',()=>{
  const samples=[image(0,gray(0)),image(1,gray(128)),image(2,pattern),image(3,gray(255))];
  const before=samples.map(s=>s.pixels.slice());
  const analysis=analyzeClipFrames(clip(),samples),[dark,neutral,detail,bright]=analysis.frames;
  assert.equal(dark.meanLuma,0);assert.equal(dark.clippedFraction,1);assert.equal(dark.exposure,0);
  assert.equal(neutral.clippedFraction,0);assert.ok(neutral.exposure>.99);
  assert.ok(detail.detail>neutral.detail+.5);
  assert.equal(bright.clippedFraction,1);assert.ok(bright.exposure<neutral.exposure);
  assert.equal(dark.motion,0);assert.equal(dark.sceneChange,0);assert.equal(dark.comparisonSeconds,null);
  assert.equal(analysis.clipId,'c1');assert.equal(analysis.sourceId,'s1');
  for(const [i,s] of samples.entries())assert.deepEqual(s.pixels,before[i]);
  for(const f of analysis.frames){
    assert.equal(Object.hasOwn(f,'pixels'),false);
    for(const k of ['meanLuma','clippedFraction','exposure','detail','motion','sceneChange'])checkRange(f[k],0,1);
  }
  assert.equal(JSON.stringify(analysis).includes('pixels'),false);
});

test('spatial motion proxy and scene-change proxy are bounded and gap-aware, not subject recognition',()=>{
  const frames=analyzeClipFrames(clip(),[
    image(0,pattern),image(.5,pattern),image(1,inverse),
    image(1.5,()=>[215,30,30]),image(6,gray(0)),image(6.001,gray(255))
  ]).frames;
  assert.equal(frames[1].motion,0);assert.equal(frames[1].sceneChange,0);
  assert.ok(frames[2].motion>.3);
  assert.ok(frames[3].sceneChange>frames[2].sceneChange);
  for(const f of frames.slice(4)){
    assert.equal(f.comparisonSeconds,null);assert.equal(f.motion,0);assert.equal(f.sceneChange,0);
  }
  assert.equal(frames[1].comparisonSeconds,.5);
});

test('analysis rejects malformed, transparent, mismatched, unordered or out-of-trim samples and budget overflow',()=>{
  const c=clip('c1','s1',2,10),good=image(3,gray(128)),badAlpha={...good,pixels:good.pixels.slice()};badAlpha.pixels[3]=0;
  for(const samples of [null,[],[null],[{...good,width:1}],[{...good,height:97}],
    [{...good,width:2.1}],[{...good,pixels:new Uint16Array(good.pixels.length)}],
    [{...good,pixels:good.pixels.slice(0,-1)}],[badAlpha],
    [good,image(4,gray(100),4,8)],[good,good],[good,image(2.9,gray(120))],
    [image(1,gray(0))],[image(11,gray(0))],[{...good,time:NaN}],
    Array(AUTO_EDIT_LIMITS.frames+1).fill(good)])assert.throws(()=>analyzeClipFrames(c,samples));
  assert.throws(()=>analyzeClipFrames({...c,id:'../../unsafe'},[good]));
  assert.throws(()=>analyzeClipFrames({...c,speed:0},[good]));
  assert.doesNotThrow(()=>analyzeClipFrames(c,[image(2,gray(128),2,2,Uint8Array),image(10,gray(128),2,2,Uint8Array)]));
});

test('all modes have explicit aspect/duration defaults and no unsupported edit or identity promises',()=>{
  const c=clip(),analysis=analyzeClipFrames(c,[image(1,pattern)]);
  for(const [mode,preset] of Object.entries(AUTO_EDIT_PRESETS)){
    const result=suggestAutoEdits({clips:[c]},[analysis],{mode});
    assert.equal(result.mode,mode);assert.equal(result.aspect,preset.aspect);assert.equal(result.targetSeconds,preset.targetSeconds);
    assert.equal(result.variants.length,1);assert.equal(result.analyzedFrames,1);
    assert.equal(result.variants[0].segments.length,1);
    assert.equal(result.variants[0].targetReached,false);
    assert.deepEqual(Object.keys(result.variants[0].segments[0]).sort(),[
      'clipId','duration','end','projectEnd','projectStart','sampleTime','score','sourceId','speed','start'
    ]);
  }
  for(const bad of [{mode:'__proto__'},{mode:null},{mode:'shorts'},{aspect:'2:1'},{targetSeconds:Infinity},{targetSeconds:0},
    {targetSeconds:3601},{shotSeconds:0},{shotSeconds:61},{effects:['blur']},{transitions:'fade'},
    {speedRamp:true},{[Symbol('extra')]:true},null,[]])assert.throws(()=>suggestAutoEdits({clips:[c]},[analysis],bad));
});

test('deterministic ranking yields distinct editable alternatives and accurate timeline, respects original speed',()=>{
  const c=clip('c1','s1',1,20,2),d=clip('c2','s2',4,20,.5);
  const a=analyzeClipFrames(c,[image(2,pattern),image(5,gray(20)),image(8,blocks),image(9,flipBlocks),image(14,pattern)]);
  const b=analyzeClipFrames(d,[image(4,pattern),image(8,blocks),image(9,flipBlocks),image(12,pattern)]);
  const project={clips:[c,d]},options={mode:'custom',targetSeconds:4,shotSeconds:2,aspect:'1:1'};
  const before=structuredClone({project,a,b});
  const result=suggestAutoEdits(project,[a,b],options),again=suggestAutoEdits(project,[b,a],options);
  assert.deepEqual(result,again);assert.deepEqual({project,a,b},before);
  assert.equal(result.aspect,'1:1');assert.ok(result.variants.length>=2);
  const distinct=new Set();
  for(const v of result.variants){
    assert.ok(v.targetReached);assert.ok(Math.abs(v.duration-4)<epsilon);
    assert.equal(v.segments[0].projectStart,0);
    distinct.add(JSON.stringify(v.segments.map(s=>[s.clipId,s.start,s.end])));
    let last=0,index=0;
    for(const s of v.segments){
      const orig=project.clips.find(c=>c.id===s.clipId);
      assert.ok(project.clips.indexOf(orig)>=index);index=project.clips.indexOf(orig);
      checkRange(s.start,orig.start,orig.end);checkRange(s.end,s.start,orig.end);
      checkRange(s.sampleTime,s.start-epsilon,s.end+epsilon);
      assert.equal(s.speed,orig.speed);assert.ok(Math.abs(s.duration-(s.end-s.start)/s.speed)<epsilon);
      assert.ok(Math.abs(s.projectStart-last)<epsilon);assert.ok(Math.abs(s.projectEnd-s.projectStart-s.duration)<epsilon);
      last=s.projectEnd;
    }
    assert.ok(Math.abs(last-v.duration)<epsilon);
  }
  assert.equal(distinct.size,result.variants.length);
});

test('overlapping source ranges across repeated/split source clips are not duplicated within a variant',()=>{
  const c=clip('a','s1',2,10),d=clip('b','s1',5,15),e=clip('c','s2',3,6);
  const analyses=[c,d,e].map(v=>analyzeClipFrames(v,[image(v.start,pattern),image((v.start+v.end)/2,pattern),image(v.end,pattern)]));
  const result=suggestAutoEdits({clips:[c,d,e]},analyses,{mode:'custom',targetSeconds:60,shotSeconds:3});
  assert.ok(result.variants.length);
  for(const variant of result.variants){
    assert.equal(variant.targetReached,false);assert.ok(variant.duration<=16+epsilon);
    for(let i=0;i<variant.segments.length;i++)for(let j=i+1;j<variant.segments.length;j++){
      const a=variant.segments[i],b=variant.segments[j];
      if(a.sourceId===b.sourceId)assert.ok(a.end<=b.start||b.end<=a.start);
    }
  }
});

test('sparse footage and ties remain honest; no duplicate variants and no invented target duration',()=>{
  const c=clip('c','s',5,5.21),a=analyzeClipFrames(c,[image(5.1,gray(128))]);
  const out=suggestAutoEdits({clips:[c]},[a],{mode:'reels',targetSeconds:15});
  assert.equal(out.variants.length,1);assert.ok(out.variants[0].duration<.22);assert.equal(out.variants[0].targetReached,false);
  assert.deepEqual(suggestAutoEdits({clips:[c]},[],{}).variants,[]);
  assert.deepEqual(suggestAutoEdits({clips:[]},[],{}).variants,[]);
  const d=clip('d','s2',0,10),b=analyzeClipFrames(d,[image(2,pattern),image(8,pattern)]);
  const tie=suggestAutoEdits({clips:[d]},[b],{targetSeconds:1,shotSeconds:1});
  assert.equal(tie.variants.length,1);assert.equal(tie.variants[0].segments[0].sampleTime,2);
  const slow=clip('slow','slow-source',0,1,.5),slowAnalysis=analyzeClipFrames(slow,[image(.4,pattern)]);
  assert.deepEqual(suggestAutoEdits({clips:[slow]},[slowAnalysis],{targetSeconds:.1}).variants,[]);
});

test('planner rejects stale or forged metrics, invalid IDs, sparse arrays and cross-clip frame budget overflow',()=>{
  const c=clip(),d=clip('c2','s2'),a=analyzeClipFrames(c,[image(1,pattern),image(2,pattern)]);
  const p={clips:[c,d]};
  for(const analyses of [[null],[a,a],[{...a,clipId:'unknown'}],[{...a,sourceId:'old'}],[{...a,sourceDuration:1}],
    [{...a,start:1}],[{...a,frames:[]}],[{...a,frames:[...a.frames,a.frames[1]]}],
    [{...a,frames:[{...a.frames[0],motion:NaN}]}],[{...a,frames:[{...a.frames[0],motion:.5}]}],
    [{...a,frames:[{...a.frames[0],comparisonSeconds:1}]}],
    [{...a,frames:[{...a.frames[0],time:30}]}]])assert.throws(()=>suggestAutoEdits(p,analyses));
  assert.throws(()=>suggestAutoEdits({clips:[c,c]},[a]));
  assert.throws(()=>suggestAutoEdits({clips:[c,{...d,source:{...c.source,duration:121}}]},[a]));
  assert.throws(()=>suggestAutoEdits({clips:Array(2)},[]));
  assert.throws(()=>suggestAutoEdits({clips:Array(AUTO_EDIT_LIMITS.clips+1).fill(c)},[]));
  const frames=Array.from({length:AUTO_EDIT_LIMITS.frames},(_,i)=>image(i/15,gray(128),2,2));
  const full=analyzeClipFrames(c,frames),extra=analyzeClipFrames(d,[image(1,pattern)]);
  assert.equal(suggestAutoEdits(p,[full]).analyzedFrames,AUTO_EDIT_LIMITS.frames);
  assert.throws(()=>suggestAutoEdits(p,[full,extra]));
});

test('actual immutable editor clip contract works, clip speed changes reuse source metrics but changed trims are rejected',()=>{
  const p=addClip(newProject(),base,'c1'),trimmed=editClip(p,'c1',{start:3,end:9});
  const a=analyzeClipFrames(trimmed.clips[0],[image(4,pattern),image(6,pattern)]);
  const q=editClip(trimmed,'c1',{speed:2});
  const plan=suggestAutoEdits(q,[a],{targetSeconds:2,shotSeconds:1});
  assert.ok(plan.variants[0].segments.every(s=>s.speed===2));
  assert.throws(()=>suggestAutoEdits(editClip(q,'c1',{start:3.5}),[a]));
  assert.deepEqual(trimmed.clips[0].grade,p.clips[0].grade);
});

test('seeded mixed-speed and repeated-source jobs keep every suggested interval bounded and source-exclusive',()=>{
  let state=12345;
  const random=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/2**32);
  const speeds=[.25,.5,.75,1,1.25,1.5,2,3,4];
  for(let run=0;run<150;run++){
    const clips=Array.from({length:4},(_,i)=>{
      const start=random()*8,end=start+.4+random()*15,speed=speeds[Math.floor(random()*speeds.length)];
      return clip('clip'+i,'source'+(i%2),start,end,speed);
    });
    const analyses=clips.map(c=>analyzeClipFrames(c,Array.from({length:6},(_,i)=>
      image(i===5?c.end:c.start+(c.end-c.start)*i/5,i%2?pattern:gray(Math.floor(random()*256)),2,2))));
    const target=.1+random()*15,shot=.1+random()*5;
    const out=suggestAutoEdits({clips},analyses,{mode:'custom',targetSeconds:target,shotSeconds:shot});
    for(const v of out.variants){
      assert.ok(v.duration<=target+epsilon);
      let end=0;
      for(const [i,s] of v.segments.entries()){
        const c=clips.find(c=>c.id===s.clipId);
        assert.equal(c.source.id,s.sourceId);assert.equal(s.speed,c.speed??1);
        assert.ok(s.start>=c.start&&s.end<=c.end&&s.end-s.start>=.1-epsilon);
        assert.ok(s.duration>=.1-epsilon&&s.duration<=shot+epsilon);
        assert.ok(Math.abs(s.projectStart-end)<epsilon);
        end=s.projectEnd;
        for(const earlier of v.segments.slice(0,i))if(earlier.sourceId===s.sourceId)
          assert.ok(s.start>=earlier.end||earlier.start>=s.end);
      }
      assert.ok(Math.abs(end-v.duration)<epsilon);
    }
  }
});

test('large source timestamps never widen suggestions beyond the requested shot duration',()=>{
  const max=Number.MAX_SAFE_INTEGER,c={id:'large',source:{id:'large-source',duration:max},start:max-8,end:max};
  const a=analyzeClipFrames(c,[image(max-2,pattern)]);
  for(const shotSeconds of [.51,.6,.7,.9]){
    const result=suggestAutoEdits({clips:[c]},[a],{mode:'custom',targetSeconds:3,shotSeconds});
    assert.deepEqual(result.variants,[]);
  }
  const result=suggestAutoEdits({clips:[c]},[a],{mode:'custom',targetSeconds:3,shotSeconds:1.1});
  assert.equal(result.variants.length,1);
  const s=result.variants[0].segments[0];
  assert.ok(s.duration<=1.1&&s.start<=s.sampleTime&&s.end>=s.sampleTime);
});

test('W56 review evidence distinguishes dense local observations from sparse samples without claiming semantic confidence',async()=>{
 const {suggestAutoEditsWithReview56}=await import('../../web/video-auto-edit.mjs');
 const c=clip(),project={clips:[c]},options={mode:'custom',targetSeconds:4,shotSeconds:4};
 const dense=analyzeClipFrames(c,Array.from({length:21},(_,i)=>image(i/2,pattern)));
 const sparse=analyzeClipFrames(c,[image(5,pattern)]);
 const before=structuredClone(dense);
 const a=suggestAutoEditsWithReview56(project,[dense],options),b=suggestAutoEditsWithReview56(project,[sparse],options);
 assert.deepEqual(a.suggestions,suggestAutoEdits(project,[dense],options));
 assert.deepEqual(dense,before);
 for(const [i,variant] of a.suggestions.variants.entries()){
  assert.equal(a.evidence[i].length,variant.segments.length);
  for(const [j,info] of a.evidence[i].entries()){
   assert.equal(info.rank,Math.round(variant.segments[j].score*100));
   assert.ok(info.support>=0&&info.support<=100);assert.ok(info.coverage>=0&&info.coverage<=100);
   assert.ok(info.reasons.length);assert.ok(info.support>b.evidence[0][0].support);
  }
 }
 assert.equal(b.evidence[0][0].level,'limited');assert.match(b.evidence[0][0].warnings.join(' '),/Sparse evidence/);
 assert.equal(JSON.stringify(a.evidence).includes('pixels'),false);
});
