import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import * as m from '../../web/video-editor-core.mjs';
import * as planner from '../../web/video-auto-edit.mjs';
import * as draft from '../../web/video-draft.mjs';
import {VIDEO_DRAFT_FINGERPRINT_ALGORITHM as algorithm} from '../../web/video-draft-fingerprint.mjs';
const source={id:'s',name:'video.mp4',duration:8,width:1920,height:1080,size:1000,type:'video/mp4'};
const p1=()=>m.addClip(m.newProject(),source,'c');
const idFactory=()=>{let n=0;return ()=> 'new'+(++n);};
function frame(time,background,object){
 const width=64,height=36,pixels=new Uint8ClampedArray(width*height*4);
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){const i=(y*width+x)*4,c=object&&x>=object.x&&x<object.x+8&&y>=12&&y<24?[255,255,255]:background;pixels.set([...c,255],i);}
 return {time,width,height,pixels};
}
const audio={id:'music',name:'music.wav',duration:8,size:1000,type:'audio/wav'};
test('smart frame analysis estimates scene cuts and salient-region motion with neutral fallback',()=>{
 const c=p1().clips[0],samples=[frame(.25,[20,20,20],{x:5}),frame(.75,[20,20,20],{x:18}),frame(1.25,[20,20,20],{x:40}),frame(1.75,[20,20,20],{x:49}),frame(2.25,[220,30,30]),frame(2.75,[30,220,30])];
 const a=planner.analyzeSmartClipFrames(c,samples);assert.equal(a.frames.length,6);
 assert.ok(a.frames[0].focus.x<.35);assert.ok(a.frames[3].focus.x>a.frames[0].focus.x+.15);
 const cuts=planner.smartSceneCuts(a,.25);assert.ok(cuts.some(c=>c.time>=2&&c.time<=2.5));
 const flat=planner.analyzeSmartClipFrames(c,[frame(.25,[10,10,10]),frame(.75,[10,10,10])]);assert.ok(Math.abs(flat.frames[0].focus.x-.5)<1e-5);assert.equal(flat.frames[0].focus.confidence,0);
 const keys=planner.smartReframeKeys(a,0,3,true);assert.equal(keys[0].time,0);assert.equal(keys.at(-1).time,3);assert.ok(keys.length<=32);assert.ok(keys.every((k,i)=>!i||k.time>keys[i-1].time));
});
test('highlight drafts stay within scene bounds, target duration, chronological order and source exclusivity',()=>{
 const p=m.addClip(p1(),{...source,id:'s2'},'b'),samples=Array.from({length:16},(_,i)=>frame((i+.5)/2,i<8?[20,20,20]:[220,20,20],{x:5+i*2}));
 const analyses=p.clips.map(c=>planner.analyzeSmartClipFrames(c,samples));
 const plan=planner.suggestSmartHighlights(p,analyses,{targetSeconds:6,threshold:.25,shotSeconds:2});
 assert.ok(plan.duration<=6+1e-9&&plan.segments.length>1);assert.equal(plan.scenes.length,2);
 assert.ok(plan.segments.every((s,i)=>!i||s.index>plan.segments[i-1].index||s.start>=plan.segments[i-1].end));
 assert.throws(()=>planner.suggestSmartHighlights(m.editClip(p,'c',{start:1}),analyses,{targetSeconds:6}),/Stale/);
});
test('smart reframe fills portrait aspect, clamps subject center and interpolates source timestamps',()=>{
 let p=m.setProjectAspect(p1(),'9:16');p=m.setSmartReframe(p,'c',[{time:0,x:0,y:.5},{time:8,x:1,y:.5}]);const c=p.clips[0],crop0=m.smartCropRect(c,0,1920,1080,360,640),crop4=m.smartCropRect(c,4,1920,1080,360,640),crop8=m.smartCropRect(c,8,1920,1080,360,640);
 assert.equal(crop0.x,0);assert.equal(crop0.height,1080);assert.ok(Math.abs(crop4.x-(1920-crop4.width)/2)<1e-8);assert.equal(crop8.x,1920-crop8.width);assert.equal(crop0.width/crop0.height,360/640);
 assert.deepEqual(m.exportPlan(p).clip.reframeKeys,c.reframeKeys);assert.equal(m.originalCopyPlan(p),null);
 assert.throws(()=>m.setMotionKey(p,'c',{time:1,x:.5,y:.5,zoom:2}),/reframing/);
 assert.throws(()=>m.setSmartReframe(p,'c',[{time:1,x:2,y:.5}]));
 assert.equal(m.setSmartReframe(p,'c',[]).clips[0].reframeKeys,undefined);
});
test('reframe draft v22 and verified v23 preserve crop tracking and reject older schema downgrade',()=>{
 const p=m.setSmartReframe(p1(),'c',[{time:0,x:.3,y:.5}]),text=draft.serializeVideoDraft(p),raw=JSON.parse(text);
 assert.equal(raw.version,22);assert.deepEqual(draft.parseVideoDraft(text).project,p);assert.throws(()=>draft.parseVideoDraft(JSON.stringify({...raw,version:20})));
 const verified=draft.serializeVerifiedVideoDraft(p,[{sourceId:'s',fingerprint:algorithm+':'+ 'a'.repeat(64)}]);assert.equal(JSON.parse(verified).version,23);assert.deepEqual(draft.parsePortableVideoDraft(verified).project,p);
});
test('ripple removes corresponding audio intervals, shifts later audio and retains keyframe source time',()=>{
 let p=m.addImportedAudio(p1(),audio,'a',0);p=m.editIndependentAudio(p,'a',{audio:{keyframes:[{time:1,gain:.5},{time:6,gain:.7}]}});
 p=m.addImportedAudio(p,{...audio,id:'late',duration:1},'b',6);
 const next=m.applyTranscriptEdit(p,'c',{cuts:[{start:2,end:4}]},idFactory());assert.equal(m.totalDuration(next),6);
 const tracks=next.audioTracks;assert.equal(tracks.length,3);assert.deepEqual(tracks.slice(0,2).map(t=>[t.start,t.end,t.offset]),[[0,2,0],[4,8,2]]);assert.equal(tracks[2].offset,4);assert.deepEqual(tracks[1].audio.keyframes,p.audioTracks[0].audio.keyframes);
 assert.equal(p.audioTracks.length,2);assert.doesNotThrow(()=>m.audioExportPlan(next));
 const split=m.applyTranscriptEdit(p,'c',{points:[3]},idFactory());assert.deepEqual(split.audioTracks,p.audioTracks);
});
test('short montage preserves selected captions, source identity, detached audio, and rejects complex affected fades',()=>{
 let p=m.detachClipAudio(p1(),'c','d');const c=p.clips[0];
 const q={id:'q',kind:'caption',start:0,end:8,text:'one two three four',style:{...m.TEXT_DEFAULT_STYLE}};p=m.setTextCue(p,'c',{...q,words:m.estimateCaptionWords(q,'en')});
 const next=m.applyHighlightMontage(p,[{clipId:'c',start:0,end:2},{clipId:'c',start:6,end:8}],idFactory());
 assert.equal(m.totalDuration(next),4);assert.equal(next.clips[0].source.id,c.source.id);assert.ok(next.clips.every(c=>c.audio.muted));
 assert.deepEqual(next.clips.map(c=>c.textCues[0].text),['one','four']);assert.deepEqual(next.audioTracks.map(t=>[t.start,t.end,t.offset]),[[0,2,0],[6,8,2]]);
 assert.doesNotThrow(()=>draft.serializeVideoDraft(next));
 const faded=m.editIndependentAudio(p,'d',{audio:{fadeIn:1}});assert.throws(()=>m.applyHighlightMontage(faded,[{clipId:'c',start:2,end:4}],idFactory()),/fades/);
});
test('export profiles reduce canvas and bitrate without changing time or audio contracts',()=>{
 let p=m.setProjectAspect(m.addImportedAudio(p1(),audio,'a'),'9:16');p=m.setSmartReframe(p,'c',[{time:0,x:.7,y:.5}]);
 const base=m.audioExportPlan(p),compact=m.optimizeExportPlan(p,base,'compact');
 assert.ok(compact.height<base.height&&compact.height<=640);assert.equal(compact.videoBitrate,2500000);assert.equal(compact.duration,base.duration);assert.equal(compact.audioMix,base.audioMix);assert.deepEqual(compact.segments[0].fit,{width:compact.width,height:compact.height,left:0,top:0});
 assert.equal(m.optimizeExportPlan(p,base,'standard'),base);assert.throws(()=>m.optimizeExportPlan(p,base,'invalid'));
});
test('shared renderer applies smart crop to the full output frame',async()=>{
 const s=await readFile(new URL('../../web/video-studio.mjs',import.meta.url),'utf8'),p=m.setSmartReframe(p1(),'c',[{time:0,x:1,y:.5}]);
 const calls=[],ctx={save(){},restore(){},fillRect(){},drawImage(...args){calls.push(args);}},canvas={width:360,height:640,getContext:()=>ctx},video={videoWidth:1920,videoHeight:1080,currentTime:1,readyState:2,seeking:false},vm={canvas,player:video,editorCore:m,canColour:true,canTone:true,gradeFilter:m.gradeFilter,BASIC_KEYS:m.BASIC_KEYS,TONE_KEYS:m.TONE_KEYS,fitFrame:m.fitFrame,drawTitle(){}};
 const draw=runInNewContext(s.slice(s.indexOf('function drawFrame('),s.indexOf('function drawVisualFinish('))+';drawFrame',vm);
 assert.equal(draw(video,canvas,p.clips[0]),true);assert.deepEqual(calls[0].slice(-4),[0,0,360,640]);assert.ok(calls[0][1]>1000);
});
