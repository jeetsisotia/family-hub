// W123: moving effects are part of a clip, survive every edit and a saved project.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../../web/video-editor-core.mjs';
import {EFFECTS123,KINDS123,validateEffect123,setEffect123,chance123,beat123} from '../../web/video-effects.mjs';
import {serializeVideoDraft,parseVideoDraft} from '../../web/video-draft.mjs';
const video=id=>({id,name:id+'.mp4',type:'video/mp4',size:9e6,duration:6,width:3840,height:2160}),two=()=>['a','b'].reduce((p,id)=>m.addClip(p,video('s'+id),id),m.newProject());
test('W123 choosing, changing and removing; nothing to undo when nothing changes',()=>{
 const p=two(),q=setEffect123(p,'a',{id:'vhs',amount:.6});assert.deepEqual(q.clips[0].effect123,{id:'vhs',amount:.6});assert.equal(q.clips[1],p.clips[1]);
 assert.equal(setEffect123(q,'a',{id:'vhs',amount:.6}),q);assert.equal(setEffect123(p,['a','b'],null),p);assert.deepEqual(setEffect123(q,'a',null),p);
 const all=setEffect123(q,['a','b'],q.clips[0].effect123);assert.deepEqual(all.clips.map(c=>c.effect123.id),['vhs','vhs']);
 assert.equal(m.lookChanged93(q.clips[0]),true);assert.equal(Object.hasOwn(m.plainClip93(q.clips[0]),'effect123'),false,'the original has no effect');
 for(const bad of [{id:'spin',amount:.5},{id:'vhs'},{id:'vhs',amount:0},{id:'vhs',amount:2},{id:'vhs',amount:NaN},{id:'vhs',amount:.5,more:1},'vhs'])assert.throws(()=>setEffect123(p,'a',bad),/Invalid effect/);
 assert.throws(()=>setEffect123(p,'x',null),/not found/);
 for(const e of EFFECTS123){validateEffect123({effect123:{id:e.id,amount:e.amount}});assert.ok(KINDS123.some(([id])=>id===e.kind));}
});
test('W123 split, copy and a frozen picture keep the effect; export takes it up to 4K, only drawn exactly there',()=>{
 let p=setEffect123(two(),'a',{id:'film',amount:.8});p=m.splitClip(p,'a',3,'c');assert.deepEqual(p.clips.map(c=>c.effect123?.id),['film','film',undefined]);
 p=m.duplicateClip(p,'c','d');assert.equal(p.clips[2].effect123.id,'film');
 const plan=m.sequenceRenderPlan(p);assert.equal(plan.segments[0].clip.effect123.amount,.8);
 const settings={mode:'encode',profile:'uhd',format:'auto',fps:30,bitrate:0,audioBitrate:128000,encoder:'auto'};
 const big=m.advancedExportPlan51(p,plan,settings);assert.deepEqual([big.width,big.height,big.large99],[3840,2160,true]);
 assert.throws(()=>m.sequenceRenderPlan({...p,clips:[{...p.clips[0],effect123:{id:'x',amount:1}}]}),/Invalid effect/);
 assert.equal(m.originalCopyPlan(setEffect123(m.addClip(m.newProject(),video('s'),'a'),'a',{id:'vhs',amount:.5})),null,'never copied unchanged');
});
test('W123 a saved project brings the effect back and refuses a broken one',()=>{
 const p=setEffect123(two(),'b',{id:'glitch',amount:.35}),text=serializeVideoDraft(p),back=parseVideoDraft(text);
 assert.deepEqual((back.project??back).clips[1].effect123,{id:'glitch',amount:.35});
 assert.throws(()=>parseVideoDraft(text.replace('"glitch"','"unknown"')));
 const plain=serializeVideoDraft(two());assert.ok(!plain.includes('effect123'));
});
test('W123 what moves depends on place and time only',()=>{
 assert.equal(chance123(5,7),chance123(5,7));const all=Array.from({length:2000},(_,i)=>chance123(i,3));assert.ok(all.every(v=>v>=0&&v<1));const mean=all.reduce((a,b)=>a+b)/2000;assert.ok(mean>.46&&mean<.54,'mean '+mean);
 // Picture 10 of 30 a second, read a little early or late, is the same beat.
 for(let i=0;i<300;i++)assert.equal(beat123(i/30),beat123(i/30+.0005));
});
