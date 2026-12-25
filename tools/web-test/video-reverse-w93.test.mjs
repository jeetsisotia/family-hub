import test from 'node:test';import assert from 'node:assert/strict';
import * as core from '../../web/video-editor-core.mjs';import {frameSchedule52} from '../../web/video-offline-export.mjs';
const source={id:'s',name:'a.mp4',type:'video/mp4',size:1000,duration:10,width:1920,height:1080};
const clip=(more={})=>({id:'c',source,start:2,end:5,grade:{...core.NEUTRAL},volume:1,title:'',...more});
test('W93 reverse: the plan reads the same pictures in the opposite order, once each',()=>{
 for(const fps of [30,60]){
  const plan=core.reversePlan93(clip(),fps),back=frameSchedule52(plan),forward=frameSchedule52({...plan,reverse93:undefined});
  assert.equal(back.length,3*fps);assert.deepEqual(back.map(f=>f.sourceTime),forward.map(f=>f.sourceTime).reverse());
  assert.deepEqual(back.map(f=>f.timestamp),forward.map(f=>f.timestamp),'file times still run forward');assert.equal(back[0].key,true);
  assert.deepEqual([plan.width,plan.height],[1920,1080],'full size');
 }
 assert.throws(()=>frameSchedule52({...core.reversePlan93(clip(),30),segments:[]}));
 const long=core.reversePlan93(clip({start:0,end:60,source:{...source,duration:60}}),60);assert.ok(long.videoBitrate*60/8<100*1024*1024,'a full minute fits the buffer');
});
test('W93 reverse: refuses what is tied to a moment, and keeps every other setting',()=>{
 assert.match(core.reverseProblem93(clip({end:2.5})),/1 second/);assert.match(core.reverseProblem93(clip({start:0,end:61,source:{...source,duration:90}})),/60 seconds/);
 assert.match(core.reverseProblem93(clip({textCues:[{}]})),/Reverse the clip first/);assert.match(core.reverseProblem93(clip({motionKeys:[{}]})),/Reverse the clip first/);
 const c=clip({speed:2,orient:{turn:90,mirror:false},title:'Hi',volume:.5}),copy={...source,id:'r',name:'a (reversed).mp4',duration:3.01},p=core.useReversed93({clips:[c]},'c',copy),n=p.clips[0];
 assert.deepEqual([n.source.id,n.start,n.end,n.speed,n.title,n.volume,n.orient.turn],['r',0,3,2,'Hi',.5,90]);assert.equal(c.source.id,'s','the project before it is untouched, so Undo works');
});
