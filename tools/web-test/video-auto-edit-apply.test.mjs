import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addClip,addClipFitted98,setFraming93,editClip,splitClip,newProject,setProjectAspect,appendHistory,
  unreferencedSourceIds,buildTimeline,exportPlan,sequenceExportPlan,originalCopyPlan,
} from '../../web/video-editor-core.mjs';
import {analyzeClipFrames,suggestAutoEdits} from '../../web/video-auto-edit.mjs';
import {applyAutoEditSuggestion} from '../../web/video-auto-edit-apply.mjs';

const source={id:'src1',name:'video.mp4',type:'video/mp4',size:3456,duration:20,width:1920,height:1080};
const project=()=>addClip(newProject(),source,'c1');
function proposal(p,intervals,options={}){
  const segments=[];let duration=0;
  for(const [id,start,end] of intervals){
    const clip=p.clips.find(c=>c.id===id),speed=clip.speed??1,d=(end-start)/speed;
    const projectStart=duration;duration+=d;
    segments.push({clipId:id,sourceId:clip.source.id,start,end,speed,duration:d,
      sampleTime:(start+end)/2,score:.6,projectStart,projectEnd:duration});
  }
  return {mode:'reels',aspect:'9:16',targetSeconds:duration,
    analyzedClips:new Set(intervals.map(i=>i[0])).size,analyzedFrames:intervals.length,
    variants:[{style:'balanced',duration,targetReached:true,segments}],...options};
}
function deepFreeze(obj){
  if(obj&&typeof obj==='object'){for(const value of Object.values(obj))deepFreeze(value);Object.freeze(obj);}return obj;
}
const copy=structuredClone;

test('apply real analyzed suggestions to exact captured snapshot; preserve speed, grade, title, gain, source and undo',()=>{
 let p=project();
 p=editClip(p,'c1',{start:1,end:15,speed:.5,title:'Keep title',volume:.25,grade:{contrast:12,exposure:9}});
 p=splitClip(p,'c1',8,'c2');
 p=editClip(p,'c2',{speed:2,title:'Second',volume:.8,grade:{warmth:-12}});
 p=addClip(p,{...source,id:'unused'},'unused');
 deepFreeze(p);const before=copy(p);
 const pattern=new Uint8ClampedArray(4*4*4);
 for(let i=0;i<pattern.length;i+=4)pattern.set([i%8?64:200,i%8?64:200,i%8?64:200,255],i);
 const analyses=p.clips.slice(0,2).map(c=>analyzeClipFrames(c,[c.start+1,c.end-1].map(time=>({width:4,height:4,pixels:pattern,time}))));
 const suggestions=deepFreeze(suggestAutoEdits(p,analyses,{mode:'story',targetSeconds:10,shotSeconds:1}));
 assert.ok(suggestions.variants.length);
 const selected=suggestions.variants[0];
 const next=applyAutoEditSuggestion(p,p,suggestions,0);
 assert.equal(next.aspect,'9:16');
 assert.deepEqual(p,before);
 assert.equal(next.clips.length,selected.segments.length);
 for(let i=0;i<next.clips.length;i++){
   const actual=next.clips[i],segment=selected.segments[i],original=p.clips.find(c=>c.id===segment.clipId);
   assert.deepEqual(actual,{...original,id:'auto-edit-'+(i+1),start:segment.start,end:segment.end});
   assert.notEqual(actual.source,original.source);assert.notEqual(actual.grade,original.grade);
 }
 assert.deepEqual(buildTimeline(next).segments.map(s=>[s.projectStart,s.projectEnd]),selected.segments.map(s=>[s.projectStart,s.projectEnd]));
 const h=appendHistory([p],0,next);assert.equal(h.history[h.cursor],next);assert.equal(h.history[h.cursor-1],p);
 assert.deepEqual(unreferencedSourceIds(h.history,['src1','unused']),[]);
 assert.deepEqual(unreferencedSourceIds([next],['src1','unused']),['unused']);
 assert.equal(originalCopyPlan(next),null);assert.throws(()=>exportPlan(next),/Multi-clip/);
 assert.throws(()=>sequenceExportPlan(next),/Speed-adjusted export/);
});

test('application rejects stale projects even if structurally identical, allows choosing a distinct actual alternative',()=>{
 const p=project(),base=proposal(p,[['c1',1,2]]);
 assert.throws(()=>applyAutoEditSuggestion(copy(p),p,base,0),/stale/);
 assert.throws(()=>applyAutoEditSuggestion(editClip(p,'c1',{title:'edit'}),p,base,0),/stale/);
 assert.throws(()=>applyAutoEditSuggestion(null,null,base,0),/stale/);
 const alternative=proposal(p,[['c1',7,8]]).variants[0];alternative.style='detail';base.variants.push(alternative);
 let calls=0;const next=applyAutoEditSuggestion(p,p,base,1,()=>{calls++;return 'chosen';});
 assert.equal(calls,1);assert.deepEqual(next.clips.map(c=>[c.id,c.start,c.end]),[['chosen',7,8]]);
 for(const i of [-1,2,1.1,'0',NaN])assert.throws(()=>applyAutoEditSuggestion(p,p,base,i),/variant selection/);
});

test('reject forged modes, aspects, hidden effects, invalid budgets, malformed data, inconsistent timing or score before allocating IDs',()=>{
 const p=project(),base=proposal(p,[['c1',1,2]]);
 const mutate=[
   s=>s.mode='unknown',s=>s.mode='constructor',s=>s.aspect='7:2',s=>s.targetSeconds=0,
   s=>s.targetSeconds=3601,s=>s.analyzedClips=0,s=>s.analyzedClips=2,s=>s.analyzedFrames=0,s=>s.analyzedFrames=241,
   s=>s.upload=true,s=>s.variants=[],s=>s.variants.push(copy(s.variants[0])),
   s=>{const duplicate=copy(s.variants[0]);duplicate.style='detail';s.variants.push(duplicate);},
   s=>s.variants[0].style='fancy',s=>s.variants[0].duration=2,s=>s.variants[0].targetReached=false,
   s=>s.variants[0].segments=[],s=>s.variants[0].fx='transition',
   s=>s.variants[0].segments[0].sourceId='unknown',s=>s.variants[0].segments[0].clipId='unknown',
   s=>s.variants[0].segments[0].speed=2,s=>s.variants[0].segments[0].start=-1,s=>s.variants[0].segments[0].end=21,
   s=>s.variants[0].segments[0].end=1.02,s=>s.variants[0].segments[0].duration=.9,
   s=>s.variants[0].segments[0].sampleTime=3,s=>s.variants[0].segments[0].score=1.1,
   s=>s.variants[0].segments[0].score=Infinity,s=>s.variants[0].segments[0].projectStart=.1,
   s=>s.variants[0].segments[0].projectEnd=2,s=>s.variants[0].segments[0].animation='zoomin',
   s=>s.variants[0].segments[0].grade={},s=>s.variants[0].segments[0][Symbol('hidden')]=true,
   s=>{delete s.variants[0].segments[0].duration;},
   s=>{delete s.variants[0].segments[0];},
   s=>Object.defineProperty(s.variants[0].segments[0],'score',{get(){throw new Error('must not execute getter');}}),
   s=>Object.defineProperty(s.variants[0].segments[0],'score',{enumerable:false}),
   s=>s.variants.extra=true
 ];
 for(const change of mutate){
   const s=copy(base);change(s);let calls=0;
   assert.throws(()=>applyAutoEditSuggestion(p,p,s,0,()=>{calls++;return 'id';}),/Invalid/);
   assert.equal(calls,0);
 }
});

test('split-source overlap, reversed clip order and foreign trim ranges fail; adjacency is legal',()=>{
 let p=splitClip(project(),'c1',10,'c2');
 const valid=proposal(p,[['c1',8,10],['c2',10,12]]);
 assert.equal(applyAutoEditSuggestion(p,p,valid,0).clips.length,2);
 assert.throws(()=>applyAutoEditSuggestion(p,p,proposal(p,[['c2',11,12],['c1',1,2]]),0),/ordering/);
 assert.throws(()=>applyAutoEditSuggestion(p,p,proposal(p,[['c1',4,5],['c1',1,2]]),0),/ordering/);
 assert.throws(()=>applyAutoEditSuggestion(p,p,proposal(p,[['c1',9,11]]),0),/segment end/);
 p=editClip(p,'c2',{start:5});
 assert.throws(()=>applyAutoEditSuggestion(p,p,proposal(p,[['c1',6,9],['c2',7,10]]),0),/overlapping source/);
 assert.throws(()=>applyAutoEditSuggestion(p,p,proposal(p,[['c1',1,3],['c1',2,4]]),0),/overlapping source/);
 const separate=addClip(p,{...source,id:'src2'},'c3');
 const result=applyAutoEditSuggestion(separate,separate,proposal(separate,[['c1',1,3],['c3',1,3]]),0);
 assert.deepEqual(result.clips.map(c=>c.source.id),['src1','src2']);
});

test('validated distinct IDs cannot collide with current or other chosen clips; source aspect reset remains canonical',()=>{
 let p=setProjectAspect(project(),'16:9');p=addClip(p,{...source,id:'other'},'auto-edit-1');
 const s=proposal(p,[['c1',1,2],['c1',4,5]],{aspect:'source'});
 const next=applyAutoEditSuggestion(p,p,s,0);
 assert.deepEqual(next.clips.map(c=>c.id),['auto-edit-2','auto-edit-3']);
 assert.equal(Object.hasOwn(next,'aspect'),false);assert.equal(p.aspect,'16:9');
 for(const allocator of [()=> 'c1',()=> 'src1',()=> 'same',()=> 'invalid id!',()=>'',()=>null]){
   assert.throws(()=>applyAutoEditSuggestion(p,p,s,0,allocator),/ID/);
 }
 assert.throws(()=>applyAutoEditSuggestion(p,p,s,0,'bad allocator'),/allocator/);
 assert.throws(()=>applyAutoEditSuggestion(p,p,s,0,undefined,{effects:true}),/application options/);
});

test('malformed captured records and unsupported edits cannot be silently normalized or stripped',()=>{
 const valid=project(),s=proposal(valid,[['c1',0,20]],{aspect:'source'});
 for(const change of [
   p=>p.extra=true,p=>p.clips[0].effect='unknown',p=>p.clips[0].grade.extra=1,
   p=>{delete p.clips[0].grade.contrast;},p=>p.clips[0].source.extra='unknown',
   p=>p.clips[0].source.name='x'.repeat(201),p=>p.clips[0].volume=2,p=>p.clips[0].title='x'.repeat(121),
   p=>p.clips[0].speed=3,p=>p.clips[0].end=Infinity,p=>p.clips.push(copy(p.clips[0])),
   p=>p.aspect='unknown'
 ]){
   const p=copy(valid);change(p);assert.throws(()=>applyAutoEditSuggestion(p,p,s,0),/Invalid/);
 }
 const conflicting=splitClip(valid,'c1',10,'c2');conflicting.clips[1]={...conflicting.clips[1],source:{...source,width:1280}};
 assert.throws(()=>applyAutoEditSuggestion(conflicting,conflicting,proposal(conflicting,[['c1',1,2]]),0),/conflicting source metadata/);
 // Exact unchanged source bytes remain eligible. Edited tone/speed must not
 // bypass held exports even when the selected range covers the entire source.
 const untouched=applyAutoEditSuggestion(valid,valid,s,0);assert.ok(originalCopyPlan(untouched));
 const tone=editClip(valid,'c1',{grade:{exposure:12}});
 const toneApplied=applyAutoEditSuggestion(tone,tone,proposal(tone,[['c1',0,20]],{aspect:'source'}),0);
 assert.equal(originalCopyPlan(toneApplied),null);assert.equal(exportPlan(toneApplied).light95,true);
 const speed=editClip(valid,'c1',{speed:2});
 const speedApplied=applyAutoEditSuggestion(speed,speed,proposal(speed,[['c1',0,20]],{aspect:'source'}),0);
 assert.equal(originalCopyPlan(speedApplied),null);assert.throws(()=>exportPlan(speedApplied),/Speed-adjusted export/);
 const explicit={clips:[{...valid.clips[0],speed:1}]};
 const explicitApplied=applyAutoEditSuggestion(explicit,explicit,proposal(explicit,[['c1',0,20]],{aspect:'source'}),0);
 assert.equal(explicitApplied.clips[0].speed,1);assert.equal(originalCopyPlan(explicitApplied),null);
 assert.throws(()=>exportPlan(explicitApplied),/Speed-adjusted export/);
});

test('reject overridden array prototypes and use detached validated descriptors instead of alternate property reads',()=>{
 const p=project(),s=proposal(p,[['c1',1,2]]);
 const forged={...s.variants[0].segments[0],start:10,end:11,sampleTime:10.5};
 class ForgedSegments extends Array{
   map(callback){return [forged].map(callback);}
 }
 const subclass=copy(s);subclass.variants[0].segments=new ForgedSegments(...subclass.variants[0].segments);
 assert.throws(()=>applyAutoEditSuggestion(p,p,subclass,0),/Invalid Auto Edit segments/);
 const custom=copy(s);Object.setPrototypeOf(custom.variants[0].segments,Object.assign(Object.create(Array.prototype),{map:callback=>[forged].map(callback)}));
 assert.throws(()=>applyAutoEditSuggestion(p,p,custom,0),/Invalid Auto Edit segments/);
 const variants=copy(s);Object.setPrototypeOf(variants.variants,Object.create(Array.prototype));
 assert.throws(()=>applyAutoEditSuggestion(p,p,variants,0),/Invalid Auto Edit variants/);
 const altered=copy(p);Object.setPrototypeOf(altered.clips,Object.create(Array.prototype));
 assert.throws(()=>applyAutoEditSuggestion(altered,altered,s,0),/Invalid Auto Edit project clips/);
 let reads=0;
 const proxy=copy(s);
 proxy.variants[0].segments=new Proxy(proxy.variants[0].segments,{
   get(target,key,receiver){reads++;if(key==='0')return forged;return Reflect.get(target,key,receiver);}
 });
 const applied=applyAutoEditSuggestion(p,p,proxy,0);
 assert.deepEqual(applied.clips.map(c=>[c.start,c.end]),[[1,2]]);
 assert.equal(reads,0);
 const proxiedRecord=copy(s);
 proxiedRecord.variants[0].segments[0]=new Proxy(proxiedRecord.variants[0].segments[0],{
   get(target,key,receiver){reads++;if(key==='start')return 10;if(key==='end')return 11;return Reflect.get(target,key,receiver);}
 });
 const appliedRecord=applyAutoEditSuggestion(p,p,proxiedRecord,0);
 assert.deepEqual(appliedRecord.clips.map(c=>[c.start,c.end]),[[1,2]]);
 assert.equal(reads,0);
});

test('advanced edits survive cuts, speed and undo; malformed captured state is rejected before ID allocation',()=>{
 let p=editClip(project(),'c1',{advancedGrade:{texture:13,skinGlow:4,redHue:-8},speed:.75});
 p=splitClip(p,'c1',10,'c2');
 p=editClip(p,'c2',{advancedGrade:{blueSaturation:20}});
 const before=copy(p),s=proposal(p,[['c1',1,3],['c2',10,13],['c2',15,17]]);
 const next=applyAutoEditSuggestion(p,p,s,0);
 assert.deepEqual(p,before);
 for(const [i,clip] of next.clips.entries()){
   assert.deepEqual(clip.advancedGrade,p.clips[i===0?0:1].advancedGrade);
   assert.notEqual(clip.advancedGrade,p.clips[i===0?0:1].advancedGrade);
   assert.equal(clip.speed,.75);assert.ok(Object.isFrozen(clip.advancedGrade));
 }
 assert.notEqual(next.clips[1].advancedGrade,next.clips[2].advancedGrade);
 const h=appendHistory([p],0,next);assert.equal(h.history[0],p);
 const single=editClip(project(),'c1',{advancedGrade:{noiseReduction:10}});
 const q=applyAutoEditSuggestion(single,single,proposal(single,[['c1',0,20]],{aspect:'source'}),0);
 assert.equal(originalCopyPlan(q),null);assert.equal(exportPlan(q).light95,true);assert.deepEqual(exportPlan(q).clip.advancedGrade,q.clips[0].advancedGrade);
 let reads=0;const getter={};Object.defineProperty(getter,'texture',{enumerable:true,get(){reads++;return 12;}});
 for(const value of [undefined,{},null,{texture:12},getter,{...single.clips[0].advancedGrade,texture:Infinity}]){
   const bad={clips:[{...single.clips[0],advancedGrade:value}]};
   let calls=0;assert.throws(()=>applyAutoEditSuggestion(bad,bad,proposal(single,[['c1',1,2]]),0,()=>{calls++;return 'new';}));
   assert.equal(calls,0);
 }
 assert.equal(reads,0);
});

test('W56 reviewed subset validates, closes timeline gaps, preserves optional framing and never mutates original draft',async()=>{
 const {reviewAutoEdit56}=await import('../../web/video-auto-edit-apply.mjs');
 const p=deepFreeze(setProjectAspect(project(),'1:1')),draft=deepFreeze(proposal(p,[['c1',1,3],['c1',5,7],['c1',9,11]]));
 const before=copy(draft),selection=[true,false,true];
 const reviewed=reviewAutoEdit56(p,p,draft,0,selection,true);
 assert.equal(reviewed.aspect,'1:1');assert.equal(reviewed.variants[0].duration,4);
 assert.equal(reviewed.variants[0].targetReached,false);
 assert.deepEqual(reviewed.variants[0].segments.map(s=>[s.start,s.end,s.projectStart,s.projectEnd]),[[1,3,0,2],[9,11,2,4]]);
 assert.deepEqual(draft,before);assert.deepEqual(selection,[true,false,true]);
 const next=applyAutoEditSuggestion(p,p,reviewed,0);
 assert.equal(next.aspect,'1:1');assert.deepEqual(next.clips.map(c=>[c.start,c.end]),[[1,3],[9,11]]);
 assert.equal(reviewAutoEdit56(p,p,draft,0,[true,true,true]).aspect,'9:16');
 for(const invalid of [[false,false,false],[true],['true',false,true],new Array(3)])assert.throws(()=>reviewAutoEdit56(p,p,draft,0,invalid));
 assert.throws(()=>reviewAutoEdit56(copy(p),p,draft,0,selection),/stale/);
 const bad=copy(draft);bad.variants[0].segments[0].sourceId='wrong';assert.throws(()=>reviewAutoEdit56(p,p,bad,0,selection));
});

test('W98 Auto Edit keeps an enlarged small video enlarged and still refuses other framings',()=>{
 let p=addClipFitted98(project(),{...source,id:'small',width:640,height:360},'c2');assert.equal(p.clips[1].framing.mode,'enlarge');
 deepFreeze(p);const intervals=[['c1',1,3],['c2',2,4]];
 const next=applyAutoEditSuggestion(p,p,proposal(p,intervals),0);
 assert.deepEqual(next.clips.map(c=>c.framing?.mode),[undefined,'enlarge']);assert.equal(Object.hasOwn(next.clips[0],'framing'),false);
 for(const framing of [{mode:'fill',x:.5,y:.5},{mode:'blur'}]){const other=setFraming93(p,'c2',framing);assert.throws(()=>applyAutoEditSuggestion(other,other,proposal(other,intervals),0),/framing/);}
});
