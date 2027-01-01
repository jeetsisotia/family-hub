import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const m = await import('../../web/video-editor-core.mjs').catch(() => ({}));
const src = {id:'s1',name:'clip.mp4',duration:10,width:1920,height:1080,size:1000,type:'video/mp4'};
test('import creates immutable full clip with safe neutral adjustments', () => {
 const clean = m.newProject(); const p = m.addClip(clean, src, 'c1');
 assert.deepEqual(clean.clips, []); assert.equal(p.clips[0].end,10);
 assert.deepEqual(p.clips[0].grade, m.NEUTRAL);
 assert.equal(p.clips[0].volume,1); assert.equal(p.clips[0].title,'');
});
test('trim and split keep source boundaries and preserve grade', () => {
 let p=m.addClip(m.newProject(),src,'c1');
 p=m.editClip(p,'c1',{start:2,end:8,grade:{brightness:12,contrast:0,saturation:10},title:'Hello'});
 const q=m.splitClip(p,'c1',5,'c2');
 assert.deepEqual(q.clips.map(c=>[c.start,c.end,c.title,c.grade.brightness]),[[2,5,'Hello',12],[5,8,'Hello',12]]);
 assert.equal(p.clips.length,1); assert.equal(m.totalDuration(q),6);
 assert.throws(()=>m.splitClip(q,'c2',8,'c3'));
});
test('reorder/delete do not modify original or accept unknown/duplicate IDs', () => {
 const p=m.addClip(m.addClip(m.newProject(),src,'c1'),{...src,id:'s2'},'c2');
 assert.deepEqual(m.moveClip(p,'c2',-1).clips.map(c=>c.id),['c2','c1']);
 assert.deepEqual(m.removeClip(p,'c1').clips.map(c=>c.id),['c2']);
 assert.deepEqual(p.clips.map(c=>c.id),['c1','c2']);
 assert.throws(()=>m.addClip(p,src,'c1')); assert.throws(()=>m.removeClip(p,'unknown'));
});
test('unsupported media, malformed intervals and overlarge inputs are rejected', () => {
 for(const patch of [{duration:NaN},{duration:Infinity},{duration:0},{width:0},{size:0},{size:NaN},{size:Infinity},{size:1.5},{size:Number.MAX_SAFE_INTEGER+1},{type:'text/html'}]) assert.throws(()=>m.validateSource({...src,...patch}));
 const p=m.addClip(m.newProject(),src,'c1');
 for(const patch of [{start:-1},{end:11},{start:7,end:7},{end:NaN},{grade:{brightness:Infinity}},{volume:-1},{title:'x'.repeat(121)}]) assert.throws(()=>m.editClip(p,'c1',patch));
});
test('filter neutral, positive and negative controls; invalid values fail', () => {
 assert.equal(m.gradeFilter({brightness:0,contrast:0,saturation:0}),'none');
 assert.equal(m.gradeFilter({brightness:20,contrast:-30,saturation:10}),'brightness(1.2) contrast(0.7) saturate(1.1)');
 assert.throws(()=>m.gradeFilter({brightness:101,contrast:0,saturation:0}));
});
test('export size limits landscape portrait and never upscales', () => {
 assert.deepEqual(m.renderSize(1920,1080,1280),{width:1280,height:720});
 assert.deepEqual(m.renderSize(1080,1920,1280),{width:720,height:1280});
 assert.deepEqual(m.renderSize(321,241,1280),{width:320,height:240});
});
test('bounded export plan refuses split/merged sequence until supported', () => {
 const p=m.addClip(m.newProject(),src,'c1');
 assert.equal(m.exportPlan(p).duration,10);
 assert.equal(m.exportPlan(m.editClip(p,'c1',{grade:{exposure:20}})).light95,true);assert.equal(Object.hasOwn(m.exportPlan(p),'light95'),false);
 assert.throws(()=>m.exportPlan(m.splitClip(p,'c1',5,'c2')));
 assert.throws(()=>m.exportPlan(m.addClip(m.newProject(),{...src,duration:61},'c1')));
 assert.throws(()=>m.exportPlan(m.editClip(p,'c1',{end:.5})));
});
test('MIME selection is ordered and returns null when browser cannot encode', ()=> {
 assert.equal(m.pickMime(t=>t==='video/mp4'),'video/mp4');
 assert.equal(m.pickMime(t=>t==='video/webm;codecs=vp8,opus'),'video/webm;codecs=vp8,opus');
 assert.equal(m.pickMime(()=>false),null);
});

test('manual controls persist through split, edit and neutral reset without mutating original',()=>{
 const p=m.addClip(m.newProject(),src,'c1');
 const q=m.editClip(p,'c1',{grade:{exposure:35,shadows:20,warmth:-15,vibrance:12}});
 const r=m.splitClip(q,'c1',5,'c2');
 assert.deepEqual(r.clips[0].grade,r.clips[1].grade);
 assert.equal(r.clips[1].grade.exposure,35);assert.equal(p.clips[0].grade.exposure,0);
 assert.throws(()=>m.editClip(q,'c1',{grade:{tint:NaN}}));
 assert.throws(()=>m.editClip(q,'c1',{grade:{whites:101}}));
 assert.deepEqual(m.editClip(q,'c1',{grade:m.NEUTRAL}).clips[0].grade,m.NEUTRAL);
});
const pixel=(rgb,g)=>Array.from(m.applyTone(new Uint8ClampedArray([...rgb,255]),g)).slice(0,3);
test('neutral tone is byte-exact, alpha preserved and invalid input rejected',()=>{
 const original=new Uint8ClampedArray([255,18,0,255,8,160,230,0,2,5,8,128]);
 const data=original.slice();assert.equal(m.applyTone(data,m.NEUTRAL),data);
 assert.deepEqual(data,original);
 m.applyTone(data,{exposure:50,tint:35});assert.deepEqual([...data.slice(4,8)],[8,160,230,0]);assert.equal(data[11],128);
 assert.throws(()=>m.applyTone(new Uint8ClampedArray(3),{}));assert.throws(()=>m.applyTone(data,{exposure:Infinity}));
});
test('exposure adjusts light; white/black and highlight/shadow controls target their tonal regions',()=>{
 const gray=n=>[n,n,n];
 assert.ok(pixel(gray(100),{exposure:50})[0]>100);
 assert.ok(pixel(gray(100),{exposure:-50})[0]<100);
 assert.ok(pixel(gray(64),{shadows:100})[0]-64>pixel(gray(192),{shadows:100})[0]-192);
 assert.ok(pixel(gray(192),{highlights:100})[0]-192>pixel(gray(64),{highlights:100})[0]-64);
 assert.ok(pixel(gray(16),{blacks:100})[0]-16>pixel(gray(220),{blacks:100})[0]-220);
 assert.ok(pixel(gray(220),{whites:-100})[0]<220);
});
test('warmth, tint and vibrance move expected channels; grayscale stays grayscale',()=>{
 let p=pixel([120,120,120],{warmth:50});assert.ok(p[0]>p[2]);
 p=pixel([120,120,120],{tint:50});assert.ok(p[0]>p[1]&&p[2]>p[1]);
 p=pixel([120,100,90],{vibrance:60});assert.ok(Math.max(...p)-Math.min(...p)>30);
 p=pixel([120,100,90],{vibrance:-100});assert.equal(p[0],p[1]);assert.equal(p[1],p[2]);
 assert.deepEqual(pixel([100,100,100],{vibrance:100}),[100,100,100]);
});
test('unchanged original copy preserves every byte, verified type, metadata and source dimensions without re-encoding',async()=>{
 const {File:NodeFile}=await import('node:buffer');
 const FileCtor=globalThis.File??NodeFile;
 const bytes=Uint8Array.from({length:1000},(_,i)=>(i*113)%256);
 const file=new FileCtor([bytes],'private-name.mp4',{type:'video/mp4',lastModified:12345});
 const p=m.addClip(m.newProject(),{...src,duration:120,width:3840,height:2160},'c1');
 const plan=m.originalCopyPlan(p);assert.equal(plan.filename,'sarah-video-original.mp4');assert.equal(plan.source.width,3840);
 const copy=m.originalCopyFile(p,file);
 assert.equal(copy.name,'sarah-video-original.mp4');assert.equal(copy.type,file.type);assert.equal(copy.lastModified,file.lastModified);
 assert.deepEqual(new Uint8Array(await copy.arrayBuffer()),bytes);
 assert.deepEqual(new Uint8Array(await file.arrayBuffer()),bytes);
 assert.equal(file.name,'private-name.mp4');assert.throws(()=>m.exportPlan(p));
});
test('original copy eligibility is exact and never bypasses any present edit or unknown transform',()=>{
 const p=m.addClip(m.newProject(),src,'c1');
 assert.ok(m.originalCopyPlan(p));
 for(const patch of [{start:.0001},{end:9.9999},{volume:.99999},{title:' '},...Object.keys(m.NEUTRAL).map(k=>({grade:{[k]:.001}}))]){
  const q=m.editClip(p,'c1',patch);assert.equal(m.originalCopyPlan(q),null,JSON.stringify(patch));
 }
 assert.equal(m.originalCopyPlan(m.splitClip(p,'c1',5,'c2')),null);
 assert.equal(m.originalCopyPlan({clips:[]}),null);
 assert.equal(m.originalCopyPlan({...p,speed:2}),null);
 assert.equal(m.originalCopyPlan({clips:[{...p.clips[0],speed:2}]}),null);
 assert.equal(m.originalCopyPlan({clips:[{...p.clips[0],grade:{...m.NEUTRAL,unknown:0}}]}),null);
 assert.ok(m.originalCopyPlan(m.editClip(m.editClip(p,'c1',{grade:{exposure:30}}),'c1',{grade:m.NEUTRAL})));
 assert.throws(()=>m.originalCopyFile(p,new File([new Uint8Array(999)],'test.mp4',{type:'video/mp4'})));
 assert.throws(()=>m.originalCopyFile(p,new File([new Uint8Array(1000)],'test.mov',{type:'video/quicktime'})));
 assert.throws(()=>m.originalCopyFile(m.editClip(p,'c1',{title:'Changed'}),new File([new Uint8Array(1000)],'test.mp4',{type:'video/mp4'})));
});
test('MIME fallback retains the correct MOV, WebM and M4V extensions',()=>{
 for(const [type,ext] of [['video/mp4','mp4'],['video/quicktime','mov'],['video/webm','webm'],['video/x-m4v','m4v']]){
  const p=m.addClip(m.newProject(),{...src,type},'c1');
  const file=new File([new Uint8Array(1000)],'original.'+ext);
  assert.equal(m.mediaFileType(file),type);
  assert.equal(m.mediaFileType(new File([new Uint8Array(1000)],'IMG_1.'+ext.toUpperCase(),{type:'application/octet-stream'})),type,'a phone that does not say the kind');
  const result=m.originalCopyFile(p,file);
  assert.equal(result.name,'sarah-video-original.'+ext);assert.equal(result.type,type);
 }
});

test('a photo without its kind is known by its name, and a wrong kind still is not',()=>{
 assert.equal(m.overlayImageType({name:'a.JPG',type:'application/octet-stream'}),'image/jpeg');assert.equal(m.overlayImageType({name:'a.jpg',type:'text/html'}),'');
 assert.equal(m.mediaFileType({name:'a.exe',type:'application/octet-stream'}),'');assert.equal(m.mediaFileType({name:'a.mp4',type:'text/html'}),'text/html');
});
test('large file and long source metadata have no artificial byte or ten-minute quota',()=>{
 for(const size of [100*1024*1024+1,400*1024*1024,5*1024**3,100*1024**3]){
   const source={...src,size,duration:2*3600,width:3840,height:2160};
   assert.equal(m.validateSource(source).size,size);
   const p=m.addClip(m.newProject(),source,'c1');assert.equal(m.originalCopyPlan(p).source.size,size);
   assert.equal(m.originalCopyPlan(p).source.duration,7200);
   assert.throws(()=>m.exportPlan(p),/export duration/);
   assert.equal(m.exportPlan(m.editClip(p,'c1',{start:4000,end:4050})).duration,50);
 }
 for(const bad of [0,-1,NaN,Infinity,1.5,Number.MAX_SAFE_INTEGER+1,'1024'])assert.throws(()=>m.validateFileSize(bad));
 assert.equal(m.validateFileSize(Number.MAX_SAFE_INTEGER),Number.MAX_SAFE_INTEGER);
 assert.equal(m.LIMITS.fileBytes,undefined);assert.equal(m.LIMITS.bytes,undefined);
});
test('encoded recording guard remains separate and rejects oversized chunks before accumulation',()=>{
 const cap=m.LIMITS.recordingBytes;
 assert.equal(m.advanceRecordingBytes(0,cap),cap);
 assert.equal(m.advanceRecordingBytes(cap,0),cap);
 for(const [current,chunk] of [[cap,1],[0,cap+1],[cap+1,0],[-1,1],[0,-1],[NaN,1],[1,Infinity],[1,1.5]])assert.throws(()=>m.advanceRecordingBytes(current,chunk),/recording buffer/);
});
test('large projects exceed old source/clip quotas while retaining unique clip IDs and split integrity',()=>{
 let p=m.newProject();
 for(let i=0;i<100;i++)p=m.addClip(p,{...src,id:'src'+i},'clip'+i);
 assert.equal(p.clips.length,100);
 assert.equal(new Set(p.clips.map(c=>c.source.id)).size,100);
 assert.throws(()=>m.addClip(p,src,'clip0'),/Duplicate/);
 p=m.splitClip(p,'clip0',5,'splitPart');
 assert.equal(p.clips.length,101);
 assert.equal(p.clips[0].source.id,p.clips[1].source.id);
 assert.throws(()=>m.splitClip(p,'clip1',5,'splitPart'),/Duplicate/);
 assert.equal(m.LIMITS.files,undefined);assert.equal(m.LIMITS.clips,undefined);
});
test('history-aware reclamation preserves active/undo/redo/shared split sources and releases abandoned branches',()=>{
 const empty=m.newProject(),a=m.addClip(empty,{...src,id:'a'},'ca'),ab=m.addClip(a,{...src,id:'b'},'cb');
 const ac=m.addClip(a,{...src,id:'c'},'cc');
 const h=[empty,a,ab];
 assert.deepEqual(m.unreferencedSourceIds(h,['a','b','unused']),['unused']);
 const branch=m.appendHistory(h,1,ac);
 assert.equal(branch.cursor,2);
 assert.deepEqual(m.unreferencedSourceIds(branch.history,['a','b','c']),['b']);
 const split=m.splitClip(ac,'ca',5,'a2'),removed=m.removeClip(split,'ca');
 assert.deepEqual(m.unreferencedSourceIds([removed],['a','c']),[]);
 const onlyC=m.removeClip(removed,'a2');
 assert.deepEqual(m.unreferencedSourceIds([removed,onlyC],['a','c']),[]);
 assert.deepEqual(m.unreferencedSourceIds([onlyC],['a','c']),['a']);
});
test('history eviction bounds snapshots, allowing old unreachable sources to be reclaimed',()=>{
 let state={history:[m.addClip(m.newProject(),{...src,id:'old'},'oldclip')],cursor:0};
 for(let i=0;i<m.LIMITS.historyStates;i++){
   state=m.appendHistory(state.history,state.cursor,m.addClip(m.newProject(),{...src,id:'new'},'newclip'));
 }
 assert.equal(state.history.length,31);assert.equal(state.cursor,30);
 assert.deepEqual(m.unreferencedSourceIds(state.history,['old','new']),['old']);
});

test('project time uses ordered trim boundaries, split/reorder and exact terminal frame',()=>{
 let p=m.addClip(m.addClip(m.newProject(),src,'c1'),{...src,id:'s2',duration:20},'c2');
 p=m.editClip(m.editClip(p,'c1',{start:2,end:5}),'c2',{start:7,end:11});
 let t=m.buildTimeline(p);assert.equal(t.duration,7);
 assert.deepEqual(m.locateTimelineTime(t,0),{segment:t.segments[0],sourceTime:2});
 assert.equal(m.locateTimelineTime(t,2.5).sourceTime,4.5);
 assert.equal(m.locateTimelineTime(t,3).segment.clipId,'c2');assert.equal(m.locateTimelineTime(t,3).sourceTime,7);
 assert.equal(m.locateTimelineTime(t,7).sourceTime,11);
 assert.equal(m.timelineTimeForClip(t,'c2',8.5),4.5);
 assert.equal(m.timelineTimeForClip(t,'c1',99),3);assert.equal(m.timelineTimeForClip(t,'c2',0),3);
 assert.throws(()=>m.locateTimelineTime(t,7.01));assert.throws(()=>m.locateTimelineTime(t,NaN));
 assert.throws(()=>m.timelineTimeForClip(t,'missing',1));assert.equal(m.locateTimelineTime(m.buildTimeline(m.newProject()),0),null);
 p=m.splitClip(p,'c1',3,'c3');t=m.buildTimeline(p);assert.equal(t.duration,7);
 assert.equal(m.locateTimelineTime(t,1).segment.clipId,'c3');
 t=m.buildTimeline(m.moveClip(p,'c2',-1));assert.equal(m.locateTimelineTime(t,1).segment.clipId,'c2');assert.equal(t.duration,7);
});
test('large timeline uses accurate bidirectional project-time mapping and rejects duplicate/invalid intervals',()=>{
 let p=m.newProject();for(let i=0;i<1000;i++)p=m.addClip(p,{...src,id:'s'+i},'c'+i);
 const t=m.buildTimeline(p);assert.equal(t.duration,10000);
 for(const i of [0,1,19,503,999]){
   assert.equal(m.locateTimelineTime(t,i*10+2.5).segment.clipId,'c'+i);
   assert.equal(m.timelineTimeForClip(t,'c'+i,2.5),i*10+2.5);
 }
 assert.throws(()=>m.buildTimeline({clips:[p.clips[0],p.clips[0]]}),/duplicate/);
 assert.throws(()=>m.buildTimeline({clips:[{...p.clips[0],end:0}]}),/Invalid/);
});

test('project aspect is reversible, immutable and cannot bypass edited export',()=>{
 const p=m.addClip(m.newProject(),src,'c1');
 assert.equal(m.setProjectAspect(p,'source'),p);
 for(const aspect of ['16:9','9:16','1:1','4:5']){
   const q=m.setProjectAspect(p,aspect);
   assert.equal(q.aspect,aspect);assert.equal(p.aspect,undefined);assert.equal(m.originalCopyPlan(q),null);
   const plan=m.exportPlan(q),[w,h]=aspect.split(':').map(Number);
   assert.equal(plan.width*h,plan.height*w);assert.ok(Math.max(plan.width,plan.height)<=1280);
   assert.equal(plan.width%2,0);assert.equal(plan.height%2,0);
   assert.equal(m.setProjectAspect(q,aspect),q);assert.deepEqual(m.setProjectAspect(q,'source'),p);
   assert.ok(m.originalCopyPlan(m.setProjectAspect(q,'source')));
   const split=m.splitClip(q,'c1',5,'c2');assert.equal(split.aspect,aspect);assert.throws(()=>m.exportPlan(split),/Multi-clip/);
 }
 for(const invalid of ['__proto__','constructor','',null,undefined,'7:2','33:20','3:0','03:2','3:2 ',['9:16'],{toString:()=> '9:16'}])assert.throws(()=>m.setProjectAspect(p,invalid),/Invalid project aspect/);
 for(const bad of ['',null,['9:16'],{toString:()=> '9:16'}])assert.throws(()=>m.exportPlan({...p,aspect:bad}),/Invalid project aspect/);
 assert.deepEqual(m.setProjectAspect({...p,aspect:'source'},'source'),p);assert.deepEqual(m.setProjectAspect({...p,aspect:null},'source'),p);
});
test('project framing preserves stable mixed-source rectangle and never upscales or crops decoded content',()=>{
 const p=m.setProjectAspect(m.addClip(m.addClip(m.newProject(),src,'c1'),{...src,id:'s2',width:1080,height:1920},'c2'),'9:16');
 assert.deepEqual(m.projectFrameSize(p,p.clips[0],960),{width:540,height:960});
 assert.deepEqual(m.projectFrameSize(p,p.clips[1],960),{width:540,height:960});
 assert.deepEqual(m.fitFrame(1920,1080,540,960),{width:540,height:304,left:0,top:328});
 assert.deepEqual(m.fitFrame(1080,1920,540,960),{width:540,height:960,left:0,top:0});
 assert.deepEqual(m.fitFrame(3,5,18,32),{width:3,height:5,left:7,top:13});
 const tiny=m.setProjectAspect(m.addClip(m.newProject(),{...src,width:3,height:5},'c1'),'9:16');
 assert.deepEqual(m.projectFrameSize(tiny,tiny.clips[0],960),{width:18,height:32});
 for(const dims of [[0,5,18,32],[3.5,5,18,32],[Infinity,5,18,32],[3,5,4097,32]])assert.throws(()=>m.fitFrame(...dims));
});

test('bounded sequence plan preserves ordered trims, volume and fixed canvas across mixed orientation; single export remains gated',()=>{
 let p=m.addClip(m.addClip(m.newProject(),src,'a'),{...src,id:'s2',width:1080,height:1920},'b');
 p=m.editClip(p,'a',{start:1,end:3,volume:.5,title:'intro'});
 p=m.editClip(p,'b',{start:4,end:7,volume:0,grade:{contrast:12}});
 const plan=m.sequenceExportPlan(p);
 assert.deepEqual([plan.width,plan.height,plan.duration],[1280,720,5]);
 assert.deepEqual(plan.segments.map(s=>[s.clipId,s.sourceStart,s.sourceEnd,s.projectStart,s.projectEnd,s.clip.volume]),[['a',1,3,0,2,.5],['b',4,7,2,5,0]]);
 assert.equal(plan.segments[0].clip.title,'intro');assert.equal(plan.segments[1].clip.grade.contrast,12);
 assert.deepEqual(plan.segments[1].fit,{width:405,height:720,left:437,top:0});
 assert.deepEqual(m.projectFrameSize(p,p.clips[0],960),m.projectFrameSize(p,p.clips[1],960));
 const reordered=m.moveClip(p,'b',-1);assert.deepEqual([m.sequenceExportPlan(reordered).width,m.sequenceExportPlan(reordered).height],[720,1280]);
 const portrait=m.sequenceExportPlan(m.setProjectAspect(p,'9:16'));assert.deepEqual([portrait.width,portrait.height],[720,1280]);
 plan.segments[0].clip.source.width=2;plan.segments[0].clip.grade.contrast=99;
 assert.equal(p.clips[0].source.width,1920);assert.equal(p.clips[0].grade.contrast,0);
 assert.throws(()=>m.exportPlan(p),/Multi-clip/);
});
test('sequence render plan rejects unsafe/unsupported states while retaining split-source references',()=>{
 const p=m.addClip(m.newProject(),src,'a'),q=m.splitClip(p,'a',5,'b');
 assert.equal(m.sequenceExportPlan(q).segments.length,2);
 assert.throws(()=>m.sequenceExportPlan({...q,clips:[q.clips[0],{...q.clips[1],id:'a'}]}),/duplicate clip/);
 assert.throws(()=>m.sequenceExportPlan({...q,clips:[q.clips[0],{...q.clips[1],source:{...src,width:640}}]}),/Conflicting source/);
 assert.throws(()=>m.sequenceExportPlan({...q,clips:[q.clips[0],{...q.clips[1],speed:2}]}),/Speed-adjusted export/);
 assert.throws(()=>m.sequenceExportPlan({...q,clips:[q.clips[0],{...q.clips[1],grade:{...q.clips[1].grade,contrast:undefined}}]}),/Invalid contrast/);
 assert.equal(m.sequenceExportPlan(m.editClip(q,'b',{grade:{exposure:10}})).light95,true);
 assert.throws(()=>m.sequenceExportPlan({...q,clips:[q.clips[0],{...q.clips[1],end:11}]}),/clip end/);
 assert.throws(()=>m.sequenceExportPlan({...q,extra:true}),/Invalid project/);
 assert.throws(()=>m.sequenceExportPlan(m.addClip(m.newProject(),{...src,duration:61},'a')),/export duration/);
 assert.throws(()=>m.sequenceExportPlan(m.newProject()),/Invalid project/);
});

test('constant clip speeds are non-destructive and mapped between project and source time',()=>{
 let p=m.addClip(m.addClip(m.newProject(),src,'a'),{...src,id:'s2'},'b');
 const normal=p;
 p=m.editClip(p,'a',{start:1,end:5,speed:.5});p=m.editClip(p,'b',{start:2,end:8,speed:2});
 assert.equal(m.clipSpeed(normal.clips[0]),1);assert.equal(normal.clips[0].speed,undefined);
 assert.equal(m.clipDuration(p.clips[0]),8);assert.equal(m.clipDuration(p.clips[1]),3);assert.equal(m.totalDuration(p),11);
 const t=m.buildTimeline(p);assert.equal(t.duration,11);
 assert.equal(m.locateTimelineTime(t,4).sourceTime,3);assert.equal(m.locateTimelineTime(t,8).segment.clipId,'b');
 assert.equal(m.locateTimelineTime(t,9.5).sourceTime,5);assert.equal(m.locateTimelineTime(t,11).sourceTime,8);
 assert.equal(m.timelineTimeForClip(t,'b',5),9.5);assert.equal(m.timelineTimeForClip(t,'a',3),4);
 const split=m.splitClip(p,'b',5,'c');assert.equal(split.clips[2].speed,2);assert.equal(m.totalDuration(split),11);
 const reversed=m.moveClip(p,'b',-1);assert.equal(m.locateTimelineTime(m.buildTimeline(reversed),1).sourceTime,4);
 assert.throws(()=>m.sequenceExportPlan(p),/Speed-adjusted export/);
 const single=m.editClip(m.addClip(m.newProject(),src,'a'), 'a',{speed:2});
 assert.equal(m.originalCopyPlan(single),null);assert.throws(()=>m.exportPlan(single),/Speed-adjusted export/);
 const reset=m.editClip(single,'a',{speed:1});assert.ok(m.originalCopyPlan(reset));assert.equal(m.exportPlan(reset).duration,10);
 for(const bad of [0,-1,2.5,5,.2,Infinity,NaN,null,undefined,'2'])assert.throws(()=>m.editClip(single,'a',{speed:bad}),/Invalid clip speed/);
 assert.throws(()=>m.editClip(single,'a',{end:.15}),/0.1 seconds/);
 assert.throws(()=>m.splitClip(single,'a',.15,'tiny'),/split point/);
 assert.throws(()=>m.buildTimeline({clips:[{...single.clips[0],end:.15}]}),/Invalid timeline/);
 for(const speed of m.CLIP_SPEEDS){
   const q=m.editClip(reset,'a',{speed});const timeline=m.buildTimeline(q);
   for(let i=0;i<=100;i++){const t=i===100?timeline.duration:timeline.duration*(i/100);const x=m.locateTimelineTime(timeline,t).sourceTime;assert.ok(Math.abs(m.timelineTimeForClip(timeline,'a',x)-t)<1e-10);}
 }
});

test('internal sequence render plan supports bounded mixed speeds without enabling public exports',()=>{
 let p=m.addClip(m.addClip(m.newProject(),src,'a'),{...src,id:'s2'},'b');
 p=m.editClip(p,'a',{start:1,end:3,speed:.5,volume:.5});p=m.editClip(p,'b',{start:2,end:4,speed:2});
 const render=m.sequenceRenderPlan(p);
 assert.equal(render.duration,5);
 assert.deepEqual(render.segments.map(s=>[s.sourceStart,s.sourceEnd,s.speed,s.projectStart,s.projectEnd,s.clip.speed]),[[1,3,.5,0,4,.5],[2,4,2,4,5,2]]);
 render.segments[0].clip.speed=1;assert.equal(p.clips[0].speed,.5);
 assert.throws(()=>m.sequenceExportPlan(p),/Speed-adjusted export/);
 assert.throws(()=>m.exportPlan(p),/Multi-clip/);
 const single={clips:[p.clips[0]]};assert.throws(()=>m.exportPlan(single),/Speed-adjusted export/);assert.equal(m.originalCopyPlan(single),null);
 const normal=m.editClip(single,'a',{speed:1});
 assert.deepEqual(m.sequenceRenderPlan(normal),m.sequenceExportPlan(normal));
 for(const bad of [0,5,NaN,Infinity,'2',null,undefined]){
   assert.throws(()=>m.sequenceRenderPlan({clips:[{...p.clips[0],speed:bad}]}),/Invalid clip speed/);
 }
 assert.throws(()=>m.sequenceRenderPlan({clips:[{...p.clips[1],end:2.15}]}),/Invalid timeline/);
 assert.equal(m.sequenceRenderPlan(m.editClip(single,'a',{grade:{exposure:1}})).light95,true);
 const long=m.addClip(m.newProject(),{...src,duration:45},'long');
 assert.throws(()=>m.sequenceRenderPlan(m.editClip(long,'long',{speed:.5})),/export duration/);
 const longer=m.addClip(m.newProject(),{...src,duration:80},'long');
 assert.equal(m.sequenceRenderPlan(m.editClip(longer,'long',{speed:2})).duration,40);
});

test('advanced controls are a detached immutable nonneutral clip edit, with canonical neutral reset and partial updates',()=>{
 const p=m.addClip(m.newProject(),src,'a');
 assert.equal(Object.hasOwn(p.clips[0],'advancedGrade'),false);
 assert.deepEqual(m.clipAdvancedGrade(p.clips[0]),m.ADVANCED_GRADE_NEUTRAL);
 const input={redHue:24,clarity:-18,skinGlow:7};
 const q=m.editClip(p,'a',{advancedGrade:input,grade:{contrast:8}});
 input.redHue=-100;
 assert.deepEqual(q.clips[0].advancedGrade,{...m.ADVANCED_GRADE_NEUTRAL,redHue:24,clarity:-18,skinGlow:7});
 assert.ok(Object.isFrozen(q.clips[0].advancedGrade));
 assert.throws(()=>{q.clips[0].advancedGrade.skinGlow=90;},TypeError);
 const r=m.editClip(q,'a',{advancedGrade:{redHue:0,noiseReduction:15},start:1,end:8,speed:.5,volume:.3,title:'keep'});
 assert.deepEqual(r.clips[0].advancedGrade,{...m.ADVANCED_GRADE_NEUTRAL,clarity:-18,skinGlow:7,noiseReduction:15});
 assert.equal(r.clips[0].grade.contrast,8);assert.equal(q.clips[0].advancedGrade.redHue,24);
 const split=m.splitClip(r,'a',5,'b');
 for(const c of split.clips){assert.deepEqual(c.advancedGrade,r.clips[0].advancedGrade);assert.ok(Object.isFrozen(c.advancedGrade));assert.equal(c.speed,.5);}
 const changed=m.editClip(split,'b',{advancedGrade:{skinGlow:90}});
 assert.equal(changed.clips[0].advancedGrade.skinGlow,7);assert.equal(split.clips[1].advancedGrade.skinGlow,7);
 const reordered=m.moveClip(changed,'b',-1);assert.equal(reordered.clips[0].advancedGrade.skinGlow,90);
 const states=m.appendHistory([p,q,r,split],3,changed);
 assert.equal(states.history[states.cursor-1].clips[1].advancedGrade.skinGlow,7);
 const reset=m.editClip(q,'a',{grade:m.NEUTRAL,advancedGrade:m.ADVANCED_GRADE_NEUTRAL});
 assert.deepEqual(reset,p);assert.ok(m.originalCopyPlan(reset));
});

test('advanced model rejects malformed partial patches and noncanonical captured state without executing getters',()=>{
 const p=m.addClip(m.newProject(),src,'a'),c=p.clips[0];
 let reads=0;
 const getter={};Object.defineProperty(getter,'skinGlow',{enumerable:true,get(){reads++;return 3;}});
 for(const value of [undefined,null,[],true,0,{redHue:NaN},{skinGlow:-1},{noiseReduction:-1},{texture:101},{shadow:2},{skinHue:'2'},getter,Object.create({redHue:3}),{[Symbol('extra')]:1}]){
   assert.throws(()=>m.editClip(p,'a',{advancedGrade:value}),/Invalid/);
 }
 const patch={};Object.defineProperty(patch,'advancedGrade',{enumerable:true,get(){reads++;return {};}});assert.throws(()=>m.editClip(p,'a',patch));
 const canonical={...m.ADVANCED_GRADE_NEUTRAL,skinGlow:6};
 const hidden={...canonical};Object.defineProperty(hidden,'skinGlow',{enumerable:false});
 for(const value of [undefined,null,{},canonical.skinGlow,m.ADVANCED_GRADE_NEUTRAL,{skinGlow:6},{...canonical,skinGlow:Infinity},{...canonical,texture:-0},hidden,getter]){
   const bad={clips:[{...c,advancedGrade:value}]};
   assert.throws(()=>m.editClip(bad,'a',{title:'unrelated'}),/Invalid/);
   assert.throws(()=>m.splitClip(bad,'a',5,'b'),/Invalid/);
   assert.equal(m.originalCopyPlan(bad),null);
   assert.throws(()=>m.sequenceExportPlan(bad),/Invalid/);assert.throws(()=>m.sequenceRenderPlan(bad),/Invalid/);
 }
 const hiddenClip={...c};Object.defineProperty(hiddenClip,'advancedGrade',{value:canonical,enumerable:false});
 const getterClip={...c};Object.defineProperty(getterClip,'advancedGrade',{enumerable:true,get(){reads++;return canonical;}});
 const inheritedClip=Object.assign(Object.create({advancedGrade:canonical}),c);
 for(const clip of [hiddenClip,getterClip,inheritedClip]){
   const bad={clips:[clip]};
   assert.equal(m.originalCopyPlan(bad),null);assert.throws(()=>m.sequenceRenderPlan(bad));
   assert.throws(()=>m.editClip(bad,'a',{title:'unrelated'}));assert.throws(()=>m.splitClip(bad,'a',5,'b'));
 }
 assert.equal(reads,0);
});

test('every advanced control refuses an exact copy and reaches every export plan, rendered exactly and never recorded',()=>{
 const p=m.addClip(m.newProject(),src,'a');
 for(const key of m.ADVANCED_GRADE_KEYS){
   const q=m.editClip(p,'a',{advancedGrade:{[key]:.001}});
   assert.equal(m.originalCopyPlan(q),null);
   for(const plan of [m.exportPlan(q),m.sequenceExportPlan(q),m.sequenceRenderPlan(q)]){assert.equal(plan.light95,true);assert.deepEqual((plan.clip??plan.segments[0].clip).advancedGrade,q.clips[0].advancedGrade);}
   assert.throws(()=>m.sequenceRenderPlan({clips:[{...q.clips[0],advancedGrade:{[key]:5}}]}),/Invalid advanced clip grade/);
   assert.throws(()=>m.originalCopyFile(q,new File(['x'],'clip.mp4',{type:'video/mp4'})));
   const clean=m.editClip(q,'a',{advancedGrade:{[key]:0}});
   assert.ok(m.originalCopyPlan(clean));assert.deepEqual(clean,p);
 }
});

test('duplicate and slip retain an independently editable source window and one-step history',()=>{
 const p=m.setProjectAspect(m.addClip(m.addClip(m.newProject(),src,'a'),{...src,id:'s2'},'b'),'9:16');
 const q=m.editClip(p,'a',{start:1,end:5,speed:.5,grade:{exposure:20},advancedGrade:{skinGlow:9},volume:.7,title:'Original'});
 const d=m.duplicateClip(q,'a','copy');
 assert.deepEqual(d.clips.map(c=>c.id),['a','copy','b']);
 const [a,copy]=d.clips;assert.deepEqual({...copy,id:'a'},a);assert.equal(copy.source,a.source);assert.notEqual(copy.grade,a.grade);
 assert.equal(m.totalDuration(d),m.totalDuration(q)+8);assert.equal(d.aspect,'9:16');
 const slipped=m.slipClip(d,'copy',6);
 assert.deepEqual(slipped.clips.map(c=>[c.id,c.start,c.end]),[['a',1,5],['copy',6,10],['b',0,10]]);
 assert.deepEqual({...slipped.clips[1],start:1,end:5},copy);
 assert.equal(m.totalDuration(slipped),m.totalDuration(d));assert.equal(m.buildTimeline(slipped).byId.get('b').projectStart,16);
 assert.equal(m.slipClip(slipped,'copy',6),slipped);
 const h=m.appendHistory([q,d],1,slipped);assert.equal(h.history[h.cursor-1],d);assert.equal(h.history[0],q);
 assert.deepEqual(m.unreferencedSourceIds(h.history,['s1','s2','unused']),['unused']);
 const change=m.editClip(slipped,'copy',{grade:{exposure:-20},advancedGrade:{skinGlow:0},volume:.1});
 assert.equal(change.clips[0].grade.exposure,20);assert.equal(change.clips[0].advancedGrade.skinGlow,9);
 assert.equal(m.originalCopyPlan(d),null);assert.throws(()=>m.exportPlan(d));
});
test('duplicate and slip preserve explicitly present speed=1 and reject invalid input or unrepresentable span',()=>{
 const p=m.addClip(m.newProject(),src,'a'),base=p.clips[0];
 const explicit={clips:[{...base,start:.1,end:10,speed:1}],aspect:'source'};
 assert.equal(m.slipClip(explicit,'a',.1),explicit);
 const duplicate=m.duplicateClip(explicit,'a','b');assert.equal(duplicate.clips[1].speed,1);assert.equal(duplicate.aspect,'source');
 assert.equal(m.originalCopyPlan(duplicate),null);
 for(const id of ['a','',null,'$ bad'])assert.throws(()=>m.duplicateClip(p,'a',id));
 assert.throws(()=>m.duplicateClip(p,'unknown','b'));assert.throws(()=>m.slipClip(p,'unknown',0));
 for(const start of [-1,1,NaN,Infinity,'0',undefined])assert.throws(()=>m.slipClip(p,'a',start));
 const huge=m.addClip(m.newProject(),{...src,duration:Number.MAX_SAFE_INTEGER},'a');
 assert.throws(()=>m.duplicateClip(huge,'a','b'));
 const tiny=m.editClip(huge,'a',{end:.2});assert.throws(()=>m.slipClip(tiny,'a',1e15),/preserve/);
 const longTimeline=m.editClip(m.addClip(m.addClip(m.newProject(),{...src,duration:1e15},'a'),src,'b'),'b',{end:.1875});
 assert.throws(()=>m.slipClip(longTimeline,'b',.1),/preserve the project timeline/);
 let reads=0;const getterGrade={...base.grade};Object.defineProperty(getterGrade,'exposure',{enumerable:true,get(){reads++;return 0;}});
 for(const patch of [{speed:5},{volume:NaN},{title:4},{grade:getterGrade},{grade:{...base.grade,exposure:Infinity}},{source:{...base.source,size:0}},{advancedGrade:{skinGlow:3}}]){
   const bad={clips:[{...base,...patch}]};assert.throws(()=>m.duplicateClip(bad,'a','b'));assert.throws(()=>m.slipClip(bad,'a',0));
 }
 assert.equal(reads,0);
 assert.throws(()=>m.duplicateClip({clips:[base,base]},'a','b'));assert.throws(()=>m.slipClip({clips:[base,base]},'a',0));
});
test('exposure/vibrance-only fast path preserves W24 exact SDR bytes over fractional controls and alpha grid',()=>{
 // Golden digest from the exact prior W24 core at 698d9f9, not from the optimized implementation.
 const grid=new Uint8ClampedArray(256*256*4);for(let r=0;r<256;r++)for(let g=0;g<256;g++){
   const i=(r*256+g)*4;grid[i]=r;grid[i+1]=g;grid[i+2]=(r*71+g*113)&255;grid[i+3]=(r+g)%7?255:0;
 }
 const digest=createHash('sha256');
 for(const exposure of [-100,-95.125,-40,-.01,0,.01,39.5,99.99,100])for(const vibrance of [-100,-54,-.005,0,.005,55.9,100])digest.update(m.applyTone(grid.slice(),{exposure,vibrance}));
 assert.equal(digest.digest('hex'),'11417892a557c0865b47f722f067ecc5ed6d6c01230387760d48768c00a27a7b');
});

test('W99 the faster light sums give the bytes of the version before them, for 160 settings of all eight sliders',()=>{
 // Golden digest from the core at 9070c3d4, before the loops were rewritten.
 const grid=new Uint8ClampedArray(256*256*4);for(let r=0;r<256;r++)for(let g=0;g<256;g++){const i=(r*256+g)*4;grid[i]=r;grid[i+1]=g;grid[i+2]=(r*71+g*113)&255;grid[i+3]=(r+g)%7?255:0;}
 const keys=['exposure','highlights','shadows','whites','blacks','warmth','tint','vibrance'],digest=createHash('sha256');let s=11;const next=()=>(s=(s*48271)%2147483647)/2147483647;
 for(let n=0;n<160;n++){const g={};for(const k of keys){const v=next(),pick=next();g[k]=pick<.25?0:pick<.35?100:pick<.45?-100:Math.round((v*200-100)*(pick<.8?1:1000))/(pick<.8?1:1000);}digest.update(m.applyTone(grid.slice(),g));}
 assert.equal(digest.digest('hex'),'e840d319e86b2c2b73ebefafea8091f9f94b928319d7675b9f3ea2b506f103bc');
});

test('roll edit changes only a neighboring cut, in project seconds even at mixed speeds',()=>{
 const src2={...src,id:'s2'};
 let p=m.addClip(m.addClip(m.addClip(m.newProject(),src,'a'),src2,'b'),src,'c');
 p=m.editClip(p,'a',{start:1,end:5,speed:.5,volume:.6,title:'Left',advancedGrade:{skinGlow:9}});
 p=m.editClip(p,'b',{start:2,end:8,speed:2,grade:{exposure:20},title:'Right'});
 const before=m.buildTimeline(p);
 assert.deepEqual(m.rollBounds(p,'a'),{min:-1,max:2.9,nextId:'b'});
 for(const d of [-1,.75,2.9]){
  const rolled=m.rollClip(p,'a',d),after=m.buildTimeline(rolled);
  assert.deepEqual(rolled.clips[0],{...p.clips[0],end:5+d*.5});
  assert.deepEqual(rolled.clips[1],{...p.clips[1],start:2+d*2});
  assert.equal(rolled.clips[2],p.clips[2]);
  assert.ok(Math.abs(after.duration-before.duration)<1e-9);
  assert.ok(Math.abs(after.byId.get('b').projectStart-before.byId.get('b').projectStart-d)<1e-9);
  assert.ok(Math.abs(after.byId.get('c').projectStart-before.byId.get('c').projectStart)<1e-9);
  assert.throws(()=>m.exportPlan(rolled),/Multi-clip export is not ready/);
 }
 assert.equal(m.rollClip(p,'a',0),p);
 assert.equal(m.rollBounds(p,'c'),null);
 for(const d of [-1.1,3,NaN,Infinity,'1',null,undefined])assert.throws(()=>m.rollClip(p,'a',d));
 assert.throws(()=>m.rollClip(p,'c',0));
 assert.throws(()=>m.rollClip(p,'missing',0));
 assert.throws(()=>m.rollClip({...p,clips:[p.clips[0],{...p.clips[1],volume:NaN}]},'a',1));
 assert.throws(()=>m.rollClip(p,'a',Number.MIN_VALUE),/represent/);
});
test('roll cannot extend beyond source handles or reduce either clip below minimum',()=>{
 let p=m.addClip(m.addClip(m.newProject(),src,'a'),{...src,id:'s2'},'b');
 assert.deepEqual(m.rollBounds(p,'a'),{min:0,max:0,nextId:'b'});
 assert.throws(()=>m.rollClip(p,'a',.1));
 p=m.editClip(p,'a',{start:1,end:1.5,speed:.5});
 p=m.editClip(p,'b',{start:2,end:2.7,speed:2});
 const bounds=m.rollBounds(p,'a');
 assert.ok(Math.abs(bounds.min+.8)<1e-9);assert.ok(Math.abs(bounds.max-.25)<1e-9);
 assert.throws(()=>m.rollClip(p,'a',bounds.min-.01));
 assert.throws(()=>m.rollClip(p,'a',bounds.max+.01));
 for(const d of [bounds.min,bounds.max]){
  const q=m.rollClip(p,'a',d);
  assert.ok(q.clips.every(c=>m.clipDuration(c)>=m.LIMITS.minClip-1e-9));
 }
});

test('slide shifts a middle clip as a unit at mixed speeds, retaining every other edit',()=>{
 let p=m.newProject();
 for(const id of ['pre','a','b','c','post'])p=m.addClip(p,{...src,id:'src-'+id},id);
 p=m.editClip(p,'a',{start:1,end:5,speed:.5,advancedGrade:{skinGlow:9}});
 p=m.editClip(p,'b',{start:3,end:7,speed:1.25,grade:{contrast:20},title:'Center',volume:.6});
 p=m.editClip(p,'c',{start:2,end:8,speed:2,grade:{exposure:20}});
 p=m.setProjectAspect(p,'9:16');
 const before=m.buildTimeline(p);
 assert.deepEqual(m.slideBounds(p,'b'),{min:-1,max:2.9,previousId:'a',nextId:'c'});
 for(const d of [-1,.75,2.9]){
  const q=m.slideClip(p,'b',d),after=m.buildTimeline(q);
  assert.equal(q.clips[0],p.clips[0]);assert.equal(q.clips[2],p.clips[2]);assert.equal(q.clips[4],p.clips[4]);
  assert.deepEqual(q.clips[1],{...p.clips[1],end:5+d*.5});
  assert.deepEqual(q.clips[3],{...p.clips[3],start:2+d*2});
  assert.equal(q.aspect,p.aspect);assert.ok(Math.abs(after.duration-before.duration)<1e-9);
  for(const edge of ['projectStart','projectEnd'])assert.ok(Math.abs(after.byId.get('b')[edge]-before.byId.get('b')[edge]-d)<1e-9);
  assert.ok(Math.abs(after.byId.get('post').projectStart-before.byId.get('post').projectStart)<1e-9);
  assert.throws(()=>m.exportPlan(q),/Multi-clip export is not ready/);
 }
 assert.equal(m.slideClip(p,'b',0),p);
 for(const invalid of [-1.1,3,NaN,Infinity,'1',null,undefined,Number.MIN_VALUE])assert.throws(()=>m.slideClip(p,'b',invalid));
 assert.equal(m.slideBounds(p,'pre'),null);assert.equal(m.slideBounds(p,'post'),null);
 assert.throws(()=>m.slideClip(p,'pre',0));assert.throws(()=>m.slideClip(p,'missing',0));
 assert.throws(()=>m.slideClip({...p,clips:p.clips.map(c=>c.id==='b'?{...c,volume:NaN}:c)},'b',0));
});
test('slide is bounded by adjacent source handles and rejects unrepresentable timeline movements',()=>{
 let p=m.newProject();
 for(const id of ['a','b','c'])p=m.addClip(p,{...src,id:'src-'+id},id);
 assert.deepEqual(m.slideBounds(p,'b'),{min:0,max:0,previousId:'a',nextId:'c'});
 p=m.editClip(p,'a',{start:1,end:1.5,speed:.5});p=m.editClip(p,'c',{start:2,end:2.7,speed:2});
 const bounds=m.slideBounds(p,'b');
 assert.ok(Math.abs(bounds.min+.8)<1e-9);assert.ok(Math.abs(bounds.max-.25)<1e-9);
 for(const d of [bounds.min,bounds.max])assert.ok(m.slideClip(p,'b',d).clips.every(c=>m.clipDuration(c)>=m.LIMITS.minClip-1e-9));
 assert.throws(()=>m.slideClip(p,'b',bounds.min-.01));assert.throws(()=>m.slideClip(p,'b',bounds.max+.01));
 const preceding=m.addClip(m.newProject(),{...src,id:'huge',duration:1e15},'huge');
 const long={clips:[...preceding.clips,...p.clips]};
 assert.throws(()=>m.slideClip(long,'b',.001),/timeline/i);
});

test('timeline trim converts playback offsets to source time, ripples following clips and preserves edits',()=>{
 let p=m.addClip(m.addClip(m.newProject(),src,'a'),{...src,id:'s2'},'b');
 p=m.editClip(p,'a',{start:2,end:8,speed:2,volume:.4,grade:{contrast:12},advancedGrade:{texture:10}});
 assert.deepEqual(m.trimRangeAtOffset(p.clips[0],'start',.5),{start:3,end:8});
 assert.deepEqual(m.trimRangeAtOffset(p.clips[0],'end',-.5),{start:2,end:7});
 const q=m.trimTimelineClip(p,'a','start',.5);
 assert.deepEqual(q.clips[0],{...p.clips[0],start:3});
 assert.equal(q.clips[1],p.clips[1]);
 assert.equal(m.totalDuration(q),m.totalDuration(p)-.5);
 assert.equal(m.buildTimeline(q).byId.get('b').projectStart,2.5);
 const r=m.trimTimelineClip(q,'a','end',1);
 assert.equal(r.clips[0].end,10);assert.equal(m.totalDuration(r),m.totalDuration(q)+1);
 assert.equal(m.trimTimelineClip(r,'a','end',1),r);
 assert.equal(m.trimTimelineClip(r,'a','start',0),r);
 assert.throws(()=>m.exportPlan(r),/Multi-clip export is not ready/);
});
test('timeline trim clamps both handles, enforces minimum source/playback duration and rejects invalid or unrepresentable input',()=>{
 let p=m.editClip(m.addClip(m.newProject(),src,'a'),'a',{start:2,end:8,speed:.5});
 assert.equal(m.trimTimelineClip(p,'a','start',-100).clips[0].start,0);
 assert.equal(m.trimTimelineClip(p,'a','end',100).clips[0].end,10);
 assert.ok(Math.abs(m.trimTimelineClip(p,'a','start',100).clips[0].start-7.9)<1e-9);
 assert.ok(Math.abs(m.trimTimelineClip(p,'a','end',-100).clips[0].end-2.1)<1e-9);
 for(const delta of [NaN,Infinity,'1',null,undefined])assert.throws(()=>m.trimTimelineClip(p,'a','start',delta));
 assert.throws(()=>m.trimTimelineClip(p,'a','invalid',1));
 assert.throws(()=>m.trimTimelineClip(p,'missing','end',1));
 const fast=m.editClip(p,'a',{speed:2});
 assert.ok(Math.abs(m.clipDuration(m.trimTimelineClip(fast,'a','end',-100).clips[0])-.1)<1e-9);
 const huge=m.addClip(m.newProject(),{...src,id:'huge',duration:1e15},'huge');
 assert.throws(()=>m.trimTimelineClip({clips:[...huge.clips,...p.clips]},'a','end',.001),/timeline/i);
});

test('timeline snapping finds nearest cut in mixed-speed project coordinates and excludes originating edge',()=>{
 let p=m.newProject();for(const id of ['a','b','c'])p=m.addClip(p,{...src,id:'s-'+id},id);
 p=m.editClip(p,'a',{start:1,end:5,speed:2});p=m.editClip(p,'b',{start:2,end:5,speed:.5});
 p=m.editClip(p,'c',{start:3,end:5});
 const t=m.buildTimeline(p); // 0, 2, 8, 10
 for(const [time,tolerance,expected] of [[1.8,.3,2],[8.2,.3,8],[9.95,.1,10],[-.05,.1,0],[4,.3,4],[5,3,2],[2,0,2]])
  assert.equal(m.snapTimelineTime(t,time,tolerance),expected);
 assert.equal(m.snapTimelineTime(t,2.05,.2,2),2.05);
 assert.equal(m.snapTimelineTime(t,2,6,2),0);
 assert.throws(()=>m.snapTimelineTime(t,NaN,.2));assert.throws(()=>m.snapTimelineTime(t,5,-1));
 assert.equal(m.snapTimelineTime(m.buildTimeline(m.newProject()),1,.1),1);
});
test('thumbnail plan is bounded, visible, source-time aware and prioritizes selected clip',()=>{
 let p=m.newProject();for(let i=0;i<80;i++)p=m.addClip(p,{...src,id:'s-'+i},'c'+i);
 p=m.editClip(p,'c10',{start:2,end:6,speed:2});
 const t=m.buildTimeline(p),seg=t.byId.get('c10');
 const small=m.timelineThumbnailPlan(t,seg.projectStart+.1,seg.projectEnd-.1,'c10');
 assert.deepEqual(small,[{clipId:'c10',time:4}]);
 const dense=m.timelineThumbnailPlan(t,0,t.duration,'c33');
 assert.equal(dense.length,m.TIMELINE_THUMB_LIMIT);assert.equal(dense[0].clipId,'c33');
 assert.equal(new Set(dense.map(x=>x.clipId)).size,dense.length);
 assert.ok(dense.every(x=>x.time>=0&&x.time<=10));
 const view=m.timelineThumbnailPlan(t,t.byId.get('c40').projectStart,t.byId.get('c43').projectEnd-.1,'c0');
 assert.deepEqual(view.map(x=>x.clipId),['c40','c41','c42','c43']);
 assert.deepEqual(m.timelineThumbnailPlan(m.buildTimeline(m.newProject()),0,0),[]);
 assert.throws(()=>m.timelineThumbnailPlan(t,-1,10));assert.throws(()=>m.timelineThumbnailPlan(t,10,9));
});

test('reorderClips moves arbitrary selections as one stable block without changing clip metadata or project duration',()=>{
 let p=m.newProject();for(const id of ['a','b','c','d','e'])p=m.addClip(p,{...src,id:'src-'+id},id);
 p=m.editClip(p,'b',{start:2,end:6,speed:.5,title:'b',grade:{contrast:22}});
 p=m.editClip(p,'d',{start:1,end:4,speed:2,advancedGrade:{skinGlow:12}});
 const order=q=>q.clips.map(c=>c.id);
 const q=m.reorderClips(p,['d','b'],5);
 assert.deepEqual(order(q),['a','c','e','b','d']);
 assert.equal(m.totalDuration(q),m.totalDuration(p));assert.ok(q.clips.every(c=>p.clips.includes(c)));
 assert.deepEqual(order(m.reorderClips(p,['d','b'],0)),['b','d','a','c','e']);
 assert.equal(m.reorderClips(p,['b','c'],3),p);
 assert.deepEqual(order(p),['a','b','c','d','e']);
 for(const bad of [[],['b','b'],['missing'],null])assert.throws(()=>m.reorderClips(p,bad,0));
 for(const boundary of [-1,6,1.1,'2',NaN])assert.throws(()=>m.reorderClips(p,['b'],boundary));
});
test('batch duplication and deletion are atomic, non-destructive, draft-compatible and retain history sources',async()=>{
 let p=m.newProject();for(const id of ['a','b','c','d'])p=m.addClip(p,{...src,id:'src-'+id},id);
 p=m.editClip(p,'a',{start:2,end:6,speed:2,title:'A',grade:{brightness:10},advancedGrade:{skinGlow:8}});
 const q=m.duplicateClips(p,['c','a'],['copy-a','copy-c']);
 assert.deepEqual(q.clips.map(c=>c.id),['a','b','c','copy-a','copy-c','d']);
 assert.deepEqual(q.clips[3],{...p.clips[0],id:'copy-a'});
 assert.equal(q.clips[3].source,p.clips[0].source);assert.notEqual(q.clips[3].grade,p.clips[0].grade);
 const r=m.removeClips(q,['a','c','d']);
 assert.deepEqual(r.clips.map(c=>c.id),['b','copy-a','copy-c']);
 assert.equal(m.removeClips(r,['b','copy-a','copy-c']).clips.length,0);
 const h=m.appendHistory([p,q],1,r);
 assert.deepEqual(m.unreferencedSourceIds(h.history,['src-a','src-b','src-c','src-d','unused']),['unused']);
 const draft=await import('../../web/video-draft.mjs');
 assert.deepEqual(draft.parseVideoDraft(draft.serializeVideoDraft(q)).project,q);
 for(const ids of [['a'],['same','same'],['a','copy'],['x','bad id']])assert.throws(()=>m.duplicateClips(p,['a','c'],ids));
 for(const ids of [[],['x'],['a','a'],null])assert.throws(()=>m.removeClips(p,ids));
});
test('drop index uses nearest original cut and ruler intervals are bounded and zoom-aware',()=>{
 let p=m.addClip(m.addClip(m.newProject(),src,'a'),{...src,id:'s2'},'b');
 p=m.editClip(p,'a',{start:1,end:5,speed:.5});p=m.editClip(p,'b',{start:2,end:6,speed:2});
 const t=m.buildTimeline(p);
 for(const [time,index] of [[-1,0],[3.99,0],[4,1],[7.99,1],[8,1],[9,2],[20,2]])assert.equal(m.timelineDropIndex(t,time),index);
 assert.throws(()=>m.timelineDropIndex(t,NaN));
 const fit=m.timelineRulerTicks(50,300),zoom=m.timelineRulerTicks(50,1200);
 assert.ok(zoom.step<fit.step);assert.ok(zoom.ticks.length>fit.ticks.length);
 for(const [duration,width] of [[.1,300],[65,500],[3600,8000],[Number.MAX_SAFE_INTEGER,10000]]){
  const {step,ticks}=m.timelineRulerTicks(duration,width);
  assert.equal(ticks[0],0);assert.ok(ticks.length<=129);assert.ok(ticks.every(x=>x>=0&&x<=duration));
  assert.ok(step>0);assert.ok(ticks.every((x,i)=>i===0||x>ticks[i-1]));
 }
 assert.equal(m.timelineRulerLabel(.05,.01),'0.05s');assert.equal(m.timelineRulerLabel(65,1),'1:05');
 assert.equal(m.timelineRulerLabel(3661,1),'1:01:01');
 assert.deepEqual(m.timelineRulerTicks(0,300),{step:0,ticks:[0]});
 assert.throws(()=>m.timelineRulerTicks(10,0));
});

test('clip audio mute and timeline-second fades preserve volume, speed and neutral legacy shape',()=>{
 let p=m.addClip(m.newProject(),src,'a');p=m.editClip(p,'a',{start:2,end:8,speed:2,volume:.8});
 assert.equal(m.hasAudioEdits(p),false);
 const q=m.editClipAudio(p,'a',{fadeIn:1,fadeOut:1});
 assert.equal(q.clips[0].volume,.8);assert.equal(m.clipAudioGain(q.clips[0],2),0);
 assert.ok(Math.abs(m.clipAudioGain(q.clips[0],3)-.4)<1e-9);
 assert.equal(m.clipAudioGain(q.clips[0],5),.8);
 assert.ok(Math.abs(m.clipAudioGain(q.clips[0],7)-.4)<1e-9);
 assert.equal(m.clipAudioGain(q.clips[0],8),0);
 const muted=m.editClipAudio(q,'a',{muted:true});assert.equal(m.clipAudioGain(muted.clips[0],5),0);
 assert.equal(muted.clips[0].volume,.8);assert.equal(m.editClipAudio(muted,'a',{muted:true}),muted);
 const reset=m.editClipAudio(muted,'a',{muted:false,fadeIn:0,fadeOut:0});assert.deepEqual(reset,p);
 assert.throws(()=>m.editClipAudio(p,'a',{muted:'false'}));assert.throws(()=>m.editClipAudio(p,'a',{fadeIn:-1}));
 assert.throws(()=>m.exportPlan(q),/Audio edits are preview-only/);assert.equal(m.originalCopyPlan(q),null);
});
test('detach audio uses original source trim, speed, project offset and fade; stays independent on clip removal',async()=>{
 let p=m.addClip(m.addClip(m.newProject(),{...src,id:'s0'},'first'),src,'a');
 p=m.editClip(p,'a',{start:2,end:8,speed:.5,volume:.6});
 p=m.editClipAudio(p,'a',{fadeIn:.5,fadeOut:1});
 const q=m.detachClipAudio(p,'a','sound');
 assert.equal(q.clips[1].audio.muted,true);assert.equal(p.clips[1].audio.muted,false);
 const t=q.audioTracks[0];assert.equal(t.kind,'detached');assert.equal(t.source.id,'s1');assert.equal(t.offset,10);
 assert.equal(t.start,2);assert.equal(t.end,8);assert.equal(t.speed,.5);assert.equal(t.volume,.6);assert.equal(t.audio.fadeIn,.5);
 const at=m.audioTracksAtTime(q,12)[0];assert.equal(at.sourceTime,3);assert.equal(at.gain,.6);
 assert.deepEqual(m.audioTracksAtTime(q,22),[]);
 assert.throws(()=>m.detachClipAudio(q,'a','sound2'),/already/);
 const reordered=m.reorderClips(q,['a'],0);assert.equal(reordered.audioTracks,q.audioTracks);
 const removed=m.removeClip(q,'a');assert.equal(removed.audioTracks,q.audioTracks);
 assert.deepEqual(m.unreferencedSourceIds([removed],['s0','s1','unused']),['unused']);
 assert.throws(()=>m.exportPlan(q),/Audio edits/);
 const draft=await import('../../web/video-draft.mjs');assert.deepEqual(draft.parseVideoDraft(draft.serializeVideoDraft(q)).project,q);
});
test('independent imported audio has absolute offset, editable trim/volume/fades and removable history source',()=>{
 const p=m.addClip(m.newProject(),src,'a'),sound={id:'audio1',type:'audio/wav',name:'voice.wav',size:1000,duration:10};
 assert.equal(m.audioFileType({name:'voice.WAV',type:''}),'audio/wav');assert.equal(m.audioFileType({name:'fake.wav',type:'text/html'}),'');
 const q=m.addImportedAudio(p,sound,'sound',2);
 const r=m.editIndependentAudio(q,'sound',{start:1,end:5,offset:3,volume:.5,audio:{fadeIn:2,fadeOut:1}});
 assert.deepEqual(m.audioTracksAtTime(r,2),[]);
 const at=m.audioTracksAtTime(r,4)[0];assert.equal(at.sourceTime,2);assert.equal(at.gain,.25);
 assert.equal(m.audioTracksAtTime(r,6.5)[0].gain,.25);
 assert.deepEqual(m.audioTracksAtTime(r,7),[]);
 assert.deepEqual(m.audioTracksAtTime(m.editIndependentAudio(r,'sound',{audio:{muted:true}}),4),[]);
 assert.equal(m.totalDuration(r),m.totalDuration(p));assert.equal(m.hasAudioEdits(r),true);
 const removed=m.removeIndependentAudio(r,'sound');assert.deepEqual(removed,p);assert.equal(m.hasAudioEdits(removed),false);
 assert.deepEqual(m.unreferencedSourceIds([r,removed],['s1','audio1']),[]);
 assert.deepEqual(m.unreferencedSourceIds([removed],['s1','audio1']),['audio1']);
 for(const change of [{offset:-1},{volume:2},{start:5,end:4},{audio:{fadeOut:Infinity}},{speed:2}])assert.throws(()=>m.editIndependentAudio(r,'sound',change));
 assert.throws(()=>m.addImportedAudio(p,{...sound,type:'text/html'},'x'));
});
test('waveform peaks are actual channel amplitudes over selected source range, with strict decode bounds',()=>{
 const channels=[Float32Array.from([0,.25,-.5,0,.1,0,1,-.2]),Float32Array.from([.1,.2,.3,-.75,0,.4,0,.5])];
 const buffer={numberOfChannels:2,sampleRate:4,length:8,getChannelData:i=>channels[i]};
 const peaks=m.waveformPeaks(buffer,0,2,4);
 assert.deepEqual(Array.from(peaks,x=>Math.round(x*100)),[25,75,40,100]);
 assert.deepEqual(Array.from(m.waveformPeaks(buffer,.5,1,2),x=>Math.round(x*100)),[50,75]);
 assert.throws(()=>m.waveformPeaks({...buffer,numberOfChannels:9},0,2));
 assert.throws(()=>m.waveformPeaks({...buffer,length:1000},0,2));
 assert.throws(()=>m.waveformPeaks(buffer,0,3));
});

test('W32 audio export plan retains mute, detachment, trim and bounded independent mixes without opening sequence/speed gates',()=>{
 const sound={id:'wav',name:'music.wav',type:'audio/wav',duration:8,size:100};
 let p=m.addClip(m.newProject(),src,'a');
 p=m.editClipAudio(p,'a',{fadeIn:1,fadeOut:2});
 p=m.detachClipAudio(p,'a','det');
 p=m.addImportedAudio(p,sound,'music',2);
 p=m.editIndependentAudio(p,'music',{start:1,end:5,volume:.4,audio:{fadeIn:1}});
 const plan=m.audioExportPlan(p);
 assert.equal(plan.clip.audio.muted,true);assert.deepEqual(plan.audioMix.map(x=>x.id),['det','music']);
 assert.equal(plan.audioMix[1].offset,2);assert.equal(plan.audioMix[1].start,1);
 assert.equal(plan.audioMix[0].source.id,src.id);assert.equal(plan.duration,10);
 const sequence=m.audioExportPlan(m.duplicateClip(p,'a','b'));assert.equal(sequence.segments.length,2);assert.equal(sequence.duration,20);
 assert.throws(()=>m.audioExportPlan(m.editClip(p,'a',{speed:.75})),/Speed-adjusted/);
 {const lit=m.audioExportPlan(m.editClip(p,'a',{grade:{exposure:10}}));assert.equal(lit.light95,true);assert.equal(lit.exactOnly92,undefined,'light does not change how sound is read');}
 let oversize=m.addImportedAudio(p,{...sound,id:'big',size:13*1024*1024},'large',0);
 assert.throws(()=>m.audioExportPlan(oversize),/12 MiB/);
 oversize=m.editIndependentAudio(oversize,'large',{audio:{muted:true}});
 assert.equal(m.audioExportPlan(oversize).audioMix.length,2);
 let many=p;for(let i=0;i<7;i++)many=m.addImportedAudio(many,sound,'other'+i,0);
 assert.throws(()=>m.audioExportPlan(many),/mix budget/);
});

test('W32 export envelope matches overlapping fades and truncates at project end',()=>{
 const track={start:1,end:5,offset:2,speed:1,volume:.8,audio:{muted:false,fadeIn:4,fadeOut:4}};
 const points=m.audioExportEnvelope(track,5);
 assert.deepEqual(points,[{time:2,gain:0},{time:4,gain:.4},{time:5,gain:.2}]);
 assert.deepEqual(m.audioExportEnvelope(track,1),[]);
 const noFade={...track,audio:{muted:false,fadeIn:0,fadeOut:0}};
 assert.deepEqual(m.audioExportEnvelope(noFade,10),[{time:2,gain:.8},{time:6,gain:.8}]);
});

test('W32 audio dragging snaps either edge, prefers an exact cut, clamps and preserves source trim',()=>{
 const p=m.addClip(m.addClip(m.newProject(),src,'a'),src,'b'),t=m.buildTimeline(p);
 const track={start:1,end:4,offset:0,speed:1};
 assert.equal(m.audioDragOffset(t,track,9.85,.2),10);
 assert.equal(m.audioDragOffset(t,track,7.15,.2),7);
 assert.equal(m.audioDragOffset(t,track,7.15,0),7.15);
 assert.equal(m.audioDragOffset(t,track,10,.5),10);
 assert.equal(m.audioDragOffset(t,track,-4,.2),0);
 assert.equal(m.audioDragOffset(t,track,50,.2),19.9);
});

test('W33 keyframes interpolate source time, multiply base volume and fades, survive edits and validate point bounds',()=>{
 let p=m.addClip(m.newProject(),src,'a');
 p=m.editClip(p,'a',{start:2,end:8,volume:.5,speed:.5});
 const keys=[{time:2,gain:.2},{time:6,gain:1}];
 p=m.editClipAudio(p,'a',{keyframes:keys,fadeIn:2});
 const c=p.clips[0];assert.equal(m.clipAudioGain(c,2),0);
 assert.ok(Math.abs(m.clipAudioGain(c,2.5)-.075)<1e-9);
 assert.ok(Math.abs(m.clipAudioGain(c,4)-.3)<1e-9);assert.equal(m.clipAudioGain(c,7),.5);
 const trimmed=m.editClip(p,'a',{start:3,end:7});assert.deepEqual(trimmed.clips[0].audio.keyframes,keys);
 const detached=m.detachClipAudio(trimmed,'a','det');assert.deepEqual(detached.audioTracks[0].audio.keyframes,keys);
 assert.ok(Math.abs(m.audioTracksAtTime(detached,2)[0].gain-.3)<1e-9);
 for(const bad of [[{time:-1,gain:.5}],[{time:11,gain:.5}],[{time:0,gain:1.1}],[{time:2,gain:0},{time:2,gain:1}],[{time:3,gain:1},{time:2,gain:0}]])assert.throws(()=>m.editClipAudio(p,'a',{keyframes:bad}));
 assert.equal(m.editClipAudio(m.editClipAudio(p,'a',{fadeIn:0}),'a',{keyframes:[]}).clips[0].audio,undefined);
});

test('W33 trim handles snap both edges, respect speed and no-ripple semantics; crossfade aligns tracks',()=>{
 let p=m.addClip(m.addClip(m.newProject(),src,'a'),src,'b');
 const audio={id:'music',name:'music.wav',type:'audio/wav',duration:10,size:100};
 p=m.addImportedAudio(p,audio,'x',5);p=m.editIndependentAudio(p,'x',{start:2,end:7});
 p=m.addImportedAudio(p,audio,'y',0);
 const t=p.audioTracks[0],timeline=m.buildTimeline(p);
 assert.deepEqual(m.audioTrimPatch(timeline,t,'start',-1),{start:1,offset:4});
 assert.deepEqual(m.audioTrimPatch(timeline,t,'end',-.15,.2),{end:7});
 assert.deepEqual(m.audioTrimPatch(timeline,t,'start',-20),{start:0,offset:3});
 const faster={...t,speed:2};assert.deepEqual(m.audioTrimPatch(timeline,faster,'start',.5),{start:3,offset:5.5});
 const next=m.crossfadeAudioTracks(p,'x','y',2);
 assert.equal(next.audioTracks[0].audio.fadeOut,2);assert.equal(next.audioTracks[1].offset,8);assert.equal(next.audioTracks[1].audio.fadeIn,2);
 assert.equal(next.clips,p.clips);
 const mix=m.audioTracksAtTime(next,9);assert.equal(mix[0].gain,.5);assert.equal(mix[1].gain,.5);
 assert.equal(m.projectAudioHeadroom(next),3);assert.throws(()=>m.crossfadeAudioTracks(next,'x','x',1));assert.throws(()=>m.crossfadeAudioTracks(next,'x','y',6));
});

test('W33 mix plan schedules clip audio at sequence cuts, deduplicates sources and uses constant overlap headroom',()=>{
 let p=m.addClip(m.addClip(m.newProject(),src,'a'),src,'b');
 p=m.editClip(p,'a',{start:2,end:5});p=m.editClip(p,'b',{start:0,end:4});
 p=m.editClipAudio(p,'a',{fadeOut:1,keyframes:[{time:2,gain:0},{time:5,gain:1}]});
 p=m.addImportedAudio(p,{id:'music',name:'music.wav',type:'audio/wav',size:100,duration:10},'x',1);
 const plan=m.audioExportPlan(p);
 assert.equal(plan.duration,7);assert.deepEqual(plan.segments.map(s=>s.projectStart),[0,3]);
 assert.deepEqual(plan.audioMix.map(t=>[t.id,t.offset]),[['a',0],['b',3],['x',1]]);
 assert.equal(plan.headroom,2);assert.equal(plan.headroom,m.projectAudioHeadroom(p));
 assert.deepEqual(m.audioKeyframeEnvelope(plan.audioMix[0],7),[{time:0,gain:0},{time:3,gain:1}]);
 assert.equal(m.experimentalSequenceExportPlan({clips:p.clips.map(({audio,...c})=>c)}).duration,7);
 assert.throws(()=>m.experimentalSequenceExportPlan({clips:Array.from({length:33},(_,i)=>({...p.clips[1],id:'c'+i,end:1}))}),/32 video clips/);
});

test('W33 cached waveform pooling retains narrow transients and clips visible source range',()=>{
 const cached={duration:4,peaks:Float32Array.from([0,1,0,.25,0,.5,0,0])};
 assert.deepEqual(Array.from(m.waveformSlicePeaks(cached,0,4,2)),[1,.5]);
 assert.deepEqual(Array.from(m.waveformSlicePeaks(cached,2,3,2)),[0,.5]);
 assert.deepEqual(Array.from(m.waveformSlicePeaks(cached,4,5,2)),[0,0]);
});

test('audit: video operations reject audio ID collisions so saved drafts and mixed export remain valid',()=>{
 let p=m.addClip(m.newProject(),src,'clip');
 p=m.addImportedAudio(p,{id:'sound',name:'sound.wav',type:'audio/wav',duration:4,size:100},'track',0);
 for(const f of [()=>m.addClip(p,src,'track'),()=>m.splitClip(p,'clip',4,'track'),()=>m.duplicateClip(p,'clip','track'),()=>m.duplicateClips(p,['clip'],['track'])])
   assert.throws(f,/Duplicate clip ID/);
 assert.equal(m.audioFileType({name:'recording.m4a',type:'audio/x-m4a'}),'audio/mp4');
 assert.equal(m.audioFileType({name:'voice.mp3',type:'audio/mp3'}),'audio/mpeg');
 assert.equal(m.audioFileType({name:'fake.wav',type:'text/html'}),'');
});

test('audit: mixed export keeps native video audio out of offline decode budgets, but detached audio remains bounded',()=>{
 let p=m.addClip(m.newProject(),{...src,size:50*1024*1024,duration:120},'long');
 p=m.editClip(p,'long',{start:30,end:40});
 p=m.editClipAudio(p,'long',{fadeIn:1});
 p=m.addImportedAudio(p,{id:'music',name:'music.wav',type:'audio/wav',duration:5,size:100},'music',0);
 const plan=m.audioExportPlan(p);
 assert.equal(plan.duration,10);assert.equal(plan.audioMix[0].nativeClip,true);assert.equal(plan.audioMix[1].nativeClip,undefined);
 assert.equal(plan.headroom,2);
 assert.throws(()=>m.audioExportPlan(m.detachClipAudio(p,'long','detached')),/12 MiB/);
});

test('W34 equal-power crossfade uses complementary curves and output envelope matches preview',()=>{
 let p=m.addClip(m.newProject(),src,'a');
 const sound={id:'music',name:'music.wav',type:'audio/wav',duration:4,size:100};
 p=m.addImportedAudio(m.addImportedAudio(p,sound,'x',0),sound,'y',0);
 p=m.crossfadeAudioTracks(p,'x','y',2,'equal-power');
 const [a,b]=p.audioTracks;
 assert.equal(a.audio.fadeOutCurve,'equal-power');assert.equal(b.audio.fadeInCurve,'equal-power');assert.equal(b.offset,2);
 const active=m.audioTracksAtTime(p,3);assert.equal(active.length,2);
 assert.ok(Math.abs(active[0].gain**2+active[1].gain**2-1)<1e-12);
 const env=m.audioExportEnvelope(a,10);assert.ok(env.length>32&&env.length<140);
 assert.ok(Math.abs(env.find(x=>x.time===3).gain-active[0].gain)<1e-12);
 const linear=m.crossfadeAudioTracks(p,'x','y',2,'linear');assert.equal(linear.audioTracks[0].audio.fadeOutCurve,undefined);
 assert.equal(m.audioTracksAtTime(linear,3)[0].gain,.5);
 assert.throws(()=>m.crossfadeAudioTracks(p,'x','y',2,'unknown'));
});

test('W34 stereo pan is canonical, preserves source time and reserves additional stereo headroom without reducing voice allowance',()=>{
 let p=m.addClip(m.newProject(),src,'a');
 p=m.editClipAudio(p,'a',{pan:-1,fadeInCurve:'equal-power',fadeIn:2});
 assert.equal(m.audioPan(m.clipAudioState(p.clips[0])),-1);
 assert.ok(Math.abs(m.clipAudioGain(p.clips[0],1)-Math.SQRT1_2)<1e-12);
 assert.equal(m.audioExportPlan(p).headroom,2);
 const sound={id:'music',name:'music.wav',type:'audio/wav',duration:4,size:100};
 for(let i=0;i<7;i++){p=m.addImportedAudio(p,sound,'t'+i,0);p=m.editIndependentAudio(p,'t'+i,{audio:{pan:1}});}
 const plan=m.audioExportPlan(p);assert.equal(plan.audioMix.length,8);assert.equal(plan.headroom,16);
 assert.throws(()=>m.editClipAudio(p,'a',{pan:2}));
 const reset=m.editClipAudio(p,'a',{pan:0,fadeIn:0,fadeInCurve:'linear'});assert.equal(reset.clips[0].audio,undefined);
});

test('W34 graph keyframe edits preserve out-of-trim points and duplicate audio after its source without ripple',()=>{
 let p=m.addClip(m.newProject(),src,'a');
 const sound={id:'music',name:'music.wav',type:'audio/wav',duration:4,size:100};
 p=m.addImportedAudio(p,sound,'x',0);p=m.editIndependentAudio(p,'x',{start:1,end:3,audio:{keyframes:[{time:0,gain:.2},{time:2,gain:.5},{time:4,gain:.9}]}});
 const track=p.audioTracks[0],points=m.moveAudioKeyframe(track,2,2.5,.75);
 assert.deepEqual(points,[{time:0,gain:.2},{time:2.5,gain:.75},{time:4,gain:.9}]);
 assert.throws(()=>m.moveAudioKeyframe(track,2,4,.5));
 const next=m.duplicateIndependentAudio(p,'x','copy');assert.equal(next.clips,p.clips);assert.equal(next.audioTracks[1].offset,2);
 assert.equal(next.audioTracks[1].source.id,track.source.id);assert.deepEqual(next.audioTracks[1].audio,track.audio);
 assert.throws(()=>m.duplicateIndependentAudio(p,'x','copy',10),/No room/);
});

test('W35 whole-source sample peak analysis is stereo-aware, bounded and rejects silence',()=>{
 const buf=channels=>({numberOfChannels:channels.length,sampleRate:4,length:channels[0].length,getChannelData:i=>Float32Array.from(channels[i])});
 const r=m.peakNormalization(buf([[.1,.2],[-.5,.25]]));
 assert.equal(r.peak,.5);assert.ok(Math.abs(r.gain*.5-Math.pow(10,-3/20))<1e-9);
 assert.equal(m.peakNormalization(buf([[.02,.01]])).gain,4);
 assert.ok(m.peakNormalization(buf([[1,.5]])).gain<1);
 for(const invalid of [buf([[0,0]]),buf([[NaN,.2]]),buf([[.1],[.2],[.3]]),{...buf([[.2]]),length:9999}])assert.throws(()=>m.peakNormalization(invalid));
 let p=m.addClip(m.newProject(),src,'c1');
 p=m.editClipAudio(p,'c1',{normalization:2,eq:'voice',compress:true});
 assert.deepEqual(m.audioProcessing(p.clips[0].audio),{normalization:2,eq:'voice',compress:true});
 assert.equal(m.clipAudioGain(p.clips[0],2),1,'normalization is a separate DSP stage');
 for(const patch of [{normalization:5},{normalization:0},{eq:'custom'},{compress:1}])assert.throws(()=>m.editClipAudio(p,'c1',patch));
 assert.deepEqual(m.editClipAudio(p,'c1',{normalization:1,eq:'flat',compress:false}).clips[0].audio,undefined);
});

test('W36 image layers stay immutable, source-anchored and ordered through trim/split/duplicate/export',()=>{
 const image={id:'img',name:'logo.png',type:'image/png',size:30,duration:0,width:300,height:150};
 let p=m.addClip(m.newProject(),src,'c1');p=m.addVisualLayer(p,'c1',image,'a');p=m.addVisualLayer(p,'c1',image,'b');
 const before=p;p=m.editVisualLayer(p,'c1','a',{start:2,end:6,x:.5,y:.5,scale:.5,rotation:90,opacity:.4});
 assert.equal(before.clips[0].visualLayers[0].start,0);
 assert.deepEqual(m.visualLayerGeometry(p.clips[0].visualLayers[0],800,600),{x:400,y:300,width:400,height:200,radians:Math.PI/2});
 assert.deepEqual(m.activeVisualLayers(p.clips[0],1).map(l=>l.id),['b']);
 assert.deepEqual(m.activeVisualLayers(p.clips[0],3).map(l=>l.id),['a','b']);
 p=m.moveVisualLayer(p,'c1','a',1);assert.deepEqual(p.clips[0].visualLayers.map(l=>l.id),['b','a']);
 assert.equal(m.originalCopyPlan(p),null);assert.deepEqual(m.exportPlan(p).clip.visualLayers,p.clips[0].visualLayers);
 const split=m.splitClip(p,'c1',4,'c2'),dup=m.duplicateClip(split,'c2','c3');
 assert.deepEqual(dup.clips[2].visualLayers,split.clips[1].visualLayers);
 assert.deepEqual(m.activeVisualLayers(dup.clips[2],7).map(l=>l.id),['b']);
 assert.deepEqual(m.unreferencedSourceIds([p,m.removeClip(p,'c1')],['s1','img']),[]);
 assert.deepEqual(m.unreferencedSourceIds([m.removeClip(p,'c1')],['s1','img']),['s1','img']);
 const mixed=m.editClipAudio(p,'c1',{fadeIn:1});assert.deepEqual(m.audioExportPlan(mixed).segments[0].clip.visualLayers,p.clips[0].visualLayers);
 assert.throws(()=>m.editVisualLayer(p,'c1','b',{scale:2}));assert.throws(()=>m.editVisualLayer(p,'c1','b',{source:image}));
 assert.throws(()=>m.addVisualLayer(p,'c1',{...image,id:'s1'},'c'));
 assert.throws(()=>m.validateOverlaySource({...image,width:2048,height:2048}));
 const hidden=m.editVisualLayer(p,'c1','a',{visible:false});assert.deepEqual(m.activeVisualLayers(hidden.clips[0],3).map(l=>l.id),['b']);
 let empty=m.removeVisualLayer(m.removeVisualLayer(p,'c1','a'),'c1','b');assert.equal(empty.clips[0].visualLayers,undefined);
 assert.ok(m.originalCopyPlan(empty));
});
test('W36.1 moving PiP layers have bounded frames, source-anchored timing, in-point and optional loop',()=>{
 const overlay={id:'pip',name:'pip.mp4',type:'video/mp4',size:100,duration:2,width:640,height:360};
 let p=m.addClip(m.newProject(),src,'c1');p=m.addVisualLayer(p,'c1',overlay,'v');
 const l=p.clips[0].visualLayers[0];assert.equal(l.end,2);assert.equal(l.mediaStart,0);assert.equal(l.loop,false);
 assert.equal(m.movingLayerFrameCount(overlay),24);assert.deepEqual(m.movingLayerFrameSize(overlay),{width:320,height:180});
 assert.equal(m.movingLayerFrameIndex(l,0),0);assert.equal(m.movingLayerFrameIndex(l,1),12);assert.equal(m.movingLayerFrameIndex(l,2),-1);
 assert.throws(()=>m.editVisualLayer(p,'c1','v',{end:8}),/looping/);
 p=m.editVisualLayer(p,'c1','v',{start:1,end:8,mediaStart:.5,loop:true});
 const loop=p.clips[0].visualLayers[0];assert.equal(m.movingLayerFrameIndex(loop,1),6);assert.equal(m.movingLayerFrameIndex(loop,2),18);assert.equal(m.movingLayerFrameIndex(loop,2.5),6);
 assert.equal(m.movingLayerFrameIndex(loop,8),-1);assert.equal(m.movingLayerFrameIndex(loop,NaN),-1);
 assert.deepEqual(m.exportPlan(p).clip.visualLayers,p.clips[0].visualLayers);
 const split=m.splitClip(p,'c1',4,'c2');assert.equal(m.movingLayerFrameIndex(split.clips[1].visualLayers[0],4),6);
 assert.throws(()=>m.addVisualLayer(p,'c1',{...overlay,id:'bad',duration:9},'bad'));
 p=m.addVisualLayer(p,'c1',{...overlay,id:'pip2'},'v2');
 assert.throws(()=>m.addVisualLayer(p,'c1',{...overlay,id:'pip3'},'v3'),/two moving/);
 assert.throws(()=>m.editVisualLayer(p,'c1','v',{mediaStart:2}));
});
test('W36.1 pointer mapping excludes letterbox and hit testing respects rotation, visibility and stacking',()=>{
 const image={id:'i',name:'image.png',type:'image/png',size:10,duration:0,width:200,height:100};
 let p=m.addClip(m.newProject(),src,'c1');
 p=m.addVisualLayer(p,'c1',image,'one');p=m.editVisualLayer(p,'c1','one',{x:.5,y:.5,scale:.5,rotation:90});
 p=m.addVisualLayer(p,'c1',image,'two');p=m.editVisualLayer(p,'c1','two',{x:.5,y:.5});
 const rect={left:10,top:20,width:400,height:400};
 assert.deepEqual(m.visualCanvasPoint(rect,400,200,210,220),{x:.5,y:.5});
 assert.equal(m.hitVisualLayer(p.clips[0],1,400,200,m.visualCanvasPoint(rect,400,200,210,40)),null);
 assert.equal(m.hitVisualLayer(p.clips[0],1,400,200,{x:.5,y:.5}).id,'two');
 p=m.editVisualLayer(p,'c1','two',{visible:false});
 assert.equal(m.hitVisualLayer(p.clips[0],1,400,200,{x:.5,y:.85}).id,'one');
 assert.equal(m.hitVisualLayer(p.clips[0],1,400,200,{x:.72,y:.5}),null);
});
test('W37 visual fades, cut-preserving dissolve and source-time motion survive trim and split',()=>{
 let p=m.addClip(m.addClip(m.newProject(),src,'a'),{...src,id:'s2'},'b');
 p=m.editVisualEffects(p,'b',{fadeIn:1,fadeOut:2,dissolve:1.5});
 const c=p.clips[1];assert.equal(m.visualFadeAlpha(c,0),1);assert.equal(m.visualFadeAlpha(c,.5),.5);
 assert.equal(m.visualFadeAlpha(c,3),0);assert.equal(m.visualFadeAlpha(c,9),.5);assert.equal(m.visualFadeAlpha(c,10),1);
 const d=m.visualDissolveDuration(p.clips[0],c);assert.equal(d,1.5);
 assert.deepEqual(m.visualDissolveFrame(c,.75,d,18),{index:9,alpha:.5});
 assert.equal(m.visualDissolveFrame(c,1.5,d,18),null);
 assert.equal(m.totalDuration(p),20,'cross-dissolve preserves timeline length');
 p=m.setMotionKey(p,'b',{time:0,zoom:1,x:0,y:.5});
 p=m.setMotionKey(p,'b',{time:10,zoom:3,x:1,y:.5});
 assert.deepEqual(m.motionAt(p.clips[1],5),{zoom:2,x:.5,y:.5});
 assert.deepEqual(m.motionCrop(p.clips[1],5,640,360),{x:160,y:90,width:320,height:180});
 const split=m.splitClip(p,'b',4,'b2');
 assert.deepEqual(split.clips[1].visualEffects,{fadeIn:1,fadeOut:0,dissolve:1.5});
 assert.deepEqual(split.clips[2].visualEffects,{fadeIn:0,fadeOut:2,dissolve:0});
 assert.deepEqual(m.motionAt(split.clips[2],5),m.motionAt(p.clips[1],5));
 assert.deepEqual(m.experimentalSequenceExportPlan(p).segments[1].clip.motionKeys,p.clips[1].motionKeys);
 assert.throws(()=>m.setMotionKey(p,'b',{time:2,zoom:4,x:.5,y:.5}));
 assert.throws(()=>m.editVisualEffects(p,'b',{dissolve:3}));
});
test('W37 stepped ramp creates three contiguous source ranges, preserves outer fades and uses explicit export gate',()=>{
 let p=m.addClip(m.newProject(),{...src,duration:6},'a');p=m.editVisualEffects(p,'a',{fadeIn:.5,fadeOut:1});
 p=m.setMotionKey(p,'a',{time:0,zoom:1,x:.5,y:.5});p=m.setMotionKey(p,'a',{time:6,zoom:2,x:.5,y:.5});
 const next=m.applySteppedSpeedRamp(p,'a',[.5,1,2],['b','c']);
 assert.equal(p.clips.length,1);assert.deepEqual(next.clips.map(q=>[q.start,q.end,m.clipSpeed(q)]),[[0,2,.5],[2,4,1],[4,6,2]]);
 assert.equal(m.totalDuration(next),7);assert.ok(next.clips.every(q=>q.rampStep));
 assert.equal(next.clips[0].visualEffects.fadeOut,0);assert.equal(next.clips[1].visualEffects,undefined);assert.equal(next.clips[2].visualEffects.fadeOut,1);
 assert.deepEqual(next.clips[2].motionKeys,p.clips[0].motionKeys);
 assert.throws(()=>m.sequenceExportPlan(next),/Speed-adjusted/);
 assert.deepEqual(m.experimentalRampExportPlan(next).segments.map(q=>q.speed),[.5,1,2]);
 assert.throws(()=>m.experimentalRampExportPlan(m.editClip(p,'a',{speed:2})));
 assert.throws(()=>m.applySteppedSpeedRamp(m.editClipAudio(p,'a',{fadeIn:1}),'a',[.5,1,2],['b','c']),/audio edits/);
});
test('W95 a clip that fades out plays on after its cut, then holds its last picture',()=>{
 const c={source:{duration:5},start:0,end:2,speed:2},near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,a+' '+b);
 near(m.outgoingTime95(c,0),2.001);near(m.outgoingTime95(c,1),4.001);near(m.outgoingTime95(c,2),4.999);
 near(m.outgoingTime95(c,2,4.5),4.501);near(m.outgoingTime95({...c,end:5},.5,4.9667),4.9677);
 assert.deepEqual(m.dissolveFrames95(1,640,360),{count:30,width:640,height:360});
 assert.equal(m.dissolveFrames95(.4,640,360,12).count,5);
 const big=m.dissolveFrames95(2,3840,2160);assert.equal(big.count,60);assert.ok(big.count*big.width*big.height*4<=64.5*1048576);assert.ok(big.width>=640);
});
test('W95 a moving layer tells which moment of its own video is shown',()=>{
 const layer={source:{type:'video/mp4',duration:2},start:.5,end:5,mediaStart:.5,loop:true};
 assert.equal(m.movingLayerTime95(layer,.49),null);assert.equal(m.movingLayerTime95(layer,.5),.5);assert.equal(m.movingLayerTime95(layer,1.5),1.5);assert.equal(m.movingLayerTime95(layer,2),.5,'repeats from where it starts');assert.equal(m.movingLayerTime95(layer,5),null);
 assert.equal(m.movingLayerTime95({...layer,loop:false},2),null,'over, not repeated');assert.equal(m.movingLayerTime95({...layer,source:{type:'image/png'}},1),null);
 for(const t of [.5,.9,1.99,2,3.3])assert.equal(m.movingLayerFrameIndex(layer,t),Math.floor(m.movingLayerTime95(layer,t)*12+1e-8));
});

test('no layer movement grows past the picture prepared for the saved file',async()=>{
  const {readFile}=await import('node:fs/promises'),{GRAPHIC_MOTION_TEMPLATES,graphicMotionAt}=await import('../../web/video-editor-core.mjs');
  const room=Number((await readFile(new URL('../../web/video-studio.mjs',import.meta.url),'utf8')).match(/g\.width\*([\d.]+)\/layer\.source\.width/)[1]);
  for(const [name,motion] of Object.entries(GRAPHIC_MOTION_TEMPLATES))for(const speed of [.25,1,4])for(let i=0;i<=600;i++)
    assert.ok(graphicMotionAt({start:0,end:3,motion},i/200,speed).scale<=room,name+' grows past '+room);
});
test('timeline strips are bounded, keep the shape of the picture and follow the kept part',()=>{
 const src={id:'s',name:'a.mp4',size:9,type:'video/mp4',duration:100,width:1600,height:900};
 let p=m.addClip(m.newProject(),src,'a');p=m.editClip(p,'a',{start:10,end:90});p=m.addClip(p,{...src,id:'n',duration:20},'b');
 const t=m.buildTimeline(p),plan=m.timelineStripPlan98(t,['a','b'],1000,50,()=>16/9);
 assert.equal(plan.length,2);assert.equal(plan[0].tiles,9);assert.equal(plan[1].tiles,2);assert.equal(plan[0].times.length,9);assert.ok(plan[0].times[0]>10&&plan[0].times.at(-1)<90);
 assert.deepEqual(m.timelineStripPlan98(t,['b'],1000,50,()=>0),[]);assert.deepEqual(m.timelineStripPlan98(t,['b'],300,50,()=>2.4),[]);
 assert.ok(m.timelineStripPlan98(t,['a','b'],20000,50,()=>.5).reduce((n,x)=>n+x.times.length,0)<=m.TIMELINE_THUMB_LIMIT);
});
