import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import * as m from '../../web/video-editor-core.mjs';
import {compatibility90} from '../../web/video-export-verify.mjs';
const source=(id,duration=6)=>({id,name:id+'.mp4',type:'video/mp4',size:1000,duration,width:1280,height:720});
const one=()=>m.addClip(m.newProject(),source('a'),'a');
test('W90 a steady speed exports at the changed length; mixed clips keep their order and speeds',()=>{
 const slow=m.editClip(one(),'a',{speed:.5}),plan=m.steadySpeedExportPlan90(slow);
 assert.equal(plan.duration,12);assert.deepEqual(plan.segments.map(s=>s.speed),[.5]);
 const two=m.editClip(m.addClip(one(),source('b'),'b'),'b',{speed:2}),both=m.steadySpeedExportPlan90(two);
 assert.equal(both.duration,9);assert.deepEqual(both.segments.map(s=>[s.clip.id,s.speed,s.projectStart]),[['a',1,0],['b',2,6]]);
});
test('W90 speed still refuses what the renderer cannot do',()=>{
 const slow=m.editClip(one(),'a',{speed:.5});
 assert.throws(()=>m.steadySpeedExportPlan90(one()),/No clip speed/);
 assert.throws(()=>m.steadySpeedExportPlan90({...slow,audioTracks:[]}),/added or edited sound/);
 assert.throws(()=>m.steadySpeedExportPlan90(m.editClipAudio(slow,'a',{muted:true})),/added or edited sound/);
 const long=m.editClip(m.addClip(m.newProject(),source('l',31),'l'),'l',{speed:.5});assert.throws(()=>m.steadySpeedExportPlan90(long),/Invalid export duration/);
});
const plan=(width,height,fps=30)=>({width,height,fps});
test('W90 an ambiguous MP4 is asked for as H.264 and AAC, at a level that fits the frame',()=>{
 const chrome=()=>true;
 for(const [p,level] of [[plan(1280,720),'1F'],[plan(720,1280,60),'20'],[plan(1920,1080),'28'],[plan(1080,1920,60),'2A'],[plan(3840,2160),'33'],[plan(3840,2160,60),'34']])
   assert.equal(m.compatibleMime90('video/mp4',p,chrome),'video/mp4;codecs=avc1.6400'+level+',mp4a.40.2');
 const baseline=t=>!/6400|4D00/.test(t);assert.equal(m.compatibleMime90('video/mp4',plan(1280,720),baseline),'video/mp4;codecs=avc1.42001F,mp4a.40.2');
});
test('W90 Safari, WebM, and browsers without H.264 keep their own request',()=>{
 const safari=t=>!/vp0?9/.test(t),noH264=t=>!/avc1/.test(t);
 assert.equal(m.compatibleMime90('video/mp4',plan(1280,720),safari),'video/mp4');
 assert.equal(m.compatibleMime90('video/mp4',plan(1280,720),noH264),'video/mp4');
 assert.equal(m.compatibleMime90('video/webm;codecs=vp8,opus',plan(1280,720),()=>true),'video/webm;codecs=vp8,opus');
 assert.equal(m.compatibleMime90(null,plan(1280,720),()=>true),null);
 assert.equal(m.compatibleMime90('video/mp4',plan(1280,720),()=>{throw Error('no');}),'video/mp4');
});
test('W90 the saved file is described by what it contains',()=>{
 assert.match(compatibility90({videoCodec:'avc1',audioCodec:'mp4a'}),/^H\.264 and AAC/);assert.match(compatibility90({videoCodec:'avc1',audioCodec:null}),/^H\.264:/);
 for(const r of [{videoCodec:'vp09',audioCodec:'Opus'},{videoCodec:'avc1',audioCodec:'Opus'},{videoCodec:'V_VP8',audioCodec:'A_OPUS'}])assert.match(compatibility90(r),/may not open/);
 assert.equal(compatibility90(null),'');
});

test('W98 the note about a less common format appears before saving, only when it is certain',async()=>{
 const js=await readFile(new URL('../../web/video-studio.mjs',import.meta.url),'utf8'),part=js.slice(js.indexOf('let plainMp4Here98'),js.indexOf('// Refresh capability controls'));
 const make=(window,choice,format='auto')=>{const note={hidden:true},asks=[];const ctx=vm.createContext({window,$:id=>id==='formatNote98'?note:{value:format},exportChoice:()=>{asks.push(1);return choice;}});vm.runInContext(part,ctx);return {note,ctx,run:async()=>{ctx.syncFormatNote98(choice);assert.equal(note.hidden,true,'never before the answer');await new Promise(r=>setTimeout(r,5));ctx.syncFormatNote98(choice);return note.hidden;}};};
 const E=ok=>({isConfigSupported:async()=>({supported:ok})}),recorder=ok=>({isTypeSupported:()=>ok}),clip={mode:'sequence'};
 assert.equal(await make({MediaRecorder:recorder(false),VideoEncoder:E(false),AudioEncoder:E(false)},clip).run(),false);
 assert.equal(await make({MediaRecorder:recorder(false),VideoEncoder:E(true),AudioEncoder:E(false)},clip).run(),true,'H.264 without AAC: the sound comes from video-aac.mjs (W144)');
 assert.equal(await make({},clip).run(),false);
 assert.equal(await make({MediaRecorder:recorder(true)},clip).run(),true);
 assert.equal(await make({MediaRecorder:recorder(false),VideoEncoder:E(true),AudioEncoder:E(true)},clip).run(),true);
 assert.equal(await make({},{mode:'original'}).run(),true,'an untouched copy');
 assert.equal(await make({},clip,'webm').run(),true,'WebM chosen by hand');
 assert.equal(await make({},null).run(),true,'nothing to save');
});
