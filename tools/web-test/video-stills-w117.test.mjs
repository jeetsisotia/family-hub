// W117: where a frozen picture goes, and which sizes a still picture gets.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../../web/video-editor-core.mjs';
import {stillSize117,stillPlan117,difference117} from '../../web/video-still.mjs';
import {frameSchedule52} from '../../web/video-offline-export.mjs';
const video={id:'v',name:'v.mp4',type:'video/mp4',size:9e6,duration:12,width:1280,height:720},still={id:'s',name:'v (still).mp4',type:'video/mp4',size:9e4,duration:10,width:1280,height:720};
const one=()=>m.addClip(m.newProject(),video,'c'),put=(p,t,s=2)=>m.insertFreeze117(p,'c',t,still,'f','d',s),parts=p=>p.clips.map(c=>[c.id,c.start,c.end]);
test('W117 a frozen picture stands between the two halves and only adds its own time',()=>{
 const p=put(one(),5);assert.deepEqual(parts(p),[['c',0,5],['f',0,2],['d',5,12]]);assert.equal(m.buildTimeline(p).duration,14);
 // At the very start and end no half gets too short.
 const early=put(one(),0);assert.equal(early.clips.length,3);assert.ok(early.clips[0].end>0&&early.clips[0].end<=.5);
 assert.deepEqual(parts(put(one(),12)),[['c',0,12],['f',0,2]]);
 const fast=put(m.editClip(one(),'c',{speed:4}),4);assert.equal(m.buildTimeline(fast).duration,5);assert.equal(fast.clips[1].speed,undefined,'the still runs at its own speed');
});
test('W117 the still keeps the look, detached sound moves along and added music does not',()=>{
 let p=m.editClip(one(),'c',{grade:{...m.NEUTRAL,brightness:20}});p=m.addImportedAudio(p,{id:'a',name:'a.mp3',type:'audio/mpeg',size:1e6,duration:10},'t');
 const q=put(p,5);assert.equal(q.clips[1].grade.brightness,20);assert.equal(q.audioTracks[0].offset,p.audioTracks[0].offset);
 const d=m.detachClipAudio(one(),'c','t');assert.match(m.freezeProblem117(d,'c',5),/detached/);
 const two=m.detachClipAudio(m.addClip(one(),{...video,id:'w'},'e'),'e','t'),moved=put(two,5);assert.equal(moved.audioTracks[0].offset,two.audioTracks[0].offset+2);
});
test('W117 what cannot be carried over is refused with a reason, and nothing changes',()=>{
 const p=one();assert.match(m.freezeProblem117({...p,clips:[{...p.clips[0],end:.05}]},'c',0),/too short/);
 assert.throws(()=>put(p,5,11),/freeze length/);assert.throws(()=>m.insertFreeze117(p,'c',5,still,'c','d',2),/Duplicate/);assert.deepEqual(parts(p),[['c',0,12]]);
});
test('W117 a still picture gets an even size inside 4K in its own shape',()=>{
 for(const [w,h] of [[4032,3024],[3024,4032],[12000,2000],[8000,8000],[1280,720],[40,30],[1081,1921]]){const s=stillSize117(w,h);assert.ok(s.width%2===0&&s.height%2===0&&s.width*s.height<=3840*2160&&Math.max(s.width,s.height)<=3840&&Math.min(s.width,s.height)>=100,[w,h,s.width,s.height].join());assert.ok(Math.abs(s.width/s.height/(w/h)-1)<.02);}
 assert.deepEqual(stillSize117(1280,720),{width:1280,height:720});assert.throws(()=>stillSize117(9000,100),/narrow/);
 const plan=stillPlan117({width:1280,height:720},10);assert.equal(frameSchedule52(plan).length,300);assert.throws(()=>stillPlan117({width:2,height:2},31));
 assert.equal(difference117([0,0,0,255],[255,255,255,255]),255);
});
