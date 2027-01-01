// W114: an ordinary song (over 60 seconds or 12 MB), and added sound or a
// changed speed in projects of 60 to 180 seconds.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import * as m from '../../web/video-editor-core.mjs';
const MB=1024*1024,settings={profile:'standard',format:'auto',fps:30,bitrate:0,audioBitrate:128000,mode:'auto',encoder:'auto'};
const video=(seconds,size=9)=>m.addClip(m.newProject(),{id:'v',name:'v.mp4',type:'video/mp4',size,duration:seconds,width:1280,height:720},'c');
const song=(p,{duration=200,size=5*MB,id='t',offset=0}={})=>m.addImportedAudio(p,{id:'s'+id,name:'song.mp3',type:'audio/mpeg',size,duration},id,offset);
test('W114 a song over 60 seconds or 12 MB is mixed by the exact renderer only',()=>{
 for(const p of [song(video(20)),song(video(20),{duration:30,size:40*MB})]){
  assert.throws(()=>m.audioExportPlan(p),/12 MiB/,'a live recording still refuses it');
  const plan=m.songExportPlan114(p),out=m.timingFallbackPlan82(p,m.advancedExportPlan51(p,plan,settings));
  for(const x of [plan,out]){assert.equal(x.exactOnly92,true);assert.equal(x.duration,20);assert.deepEqual(x.audioMix.map(t=>t.id),['c','t']);}
  assert.equal(out.offlineAudio53,true);assert.equal(out.blockAudio88,undefined);
 }
});
test('W114 file and mix limits stay bounded',()=>{
 assert.throws(()=>m.songExportPlan114(song(video(20),{duration:421})),/over 7 minutes or 50 MB/);
 assert.throws(()=>m.songExportPlan114(song(video(20),{size:51*MB})),/over 7 minutes or 50 MB/);
 let p=video(20);for(let i=0;i<8;i++)p=song(p,{id:'t'+i});assert.throws(()=>m.songExportPlan114(p),/bounded mix budget/,'nine sounds at once');
 let long=video(170);for(let i=0;i<3;i++)long=song(long,{id:'t'+i});assert.throws(()=>m.longSequenceExportPlan54(long),/bounded mix budget/,'510 seconds of used sound');
 assert.throws(()=>m.songExportPlan114(video(20)),/audio edits/);
});
test('W114 a large phone clip with edited sound is rendered exactly instead of recorded live',()=>{
 const p=m.editClipAudio(video(20,90*MB),'c',{fadeIn:1}),plan=m.advancedExportPlan51(p,m.audioExportPlan(p),settings),out=m.timingFallbackPlan82(p,plan);
 assert.equal(plan.exactOnly92,undefined,'the live recording stays as a way out');assert.equal(out.exactOnly92,true);assert.equal(out.audioMix.length,1);
});
test('W114 60 to 180 seconds: added sound, edited sound, speed and ramps are exact-only and still go to disk',()=>{
 const cases=[song(video(90)),m.editClipAudio(video(90),'c',{fadeIn:1}),m.editClip(video(150),'c',{speed:1.5}),m.editClip(song(video(150)),'c',{speed:1.5})];
 for(const p of cases){
  const plan=m.advancedExportPlan51(p,m.longSequenceExportPlan54(p),settings),out=m.timingFallbackPlan82(p,plan);
  for(const x of [plan,out]){assert.equal(x.exactOnly92,true);assert.equal(x.stream54,true);}
  assert.equal(!!out.audioMix,m.hasAudioEdits(p));assert.ok(out.duration>60&&out.duration<=180);
 }
 assert.equal(m.longSequenceExportPlan54(song(video(181))).exactOnly92,true);assert.throws(()=>m.longSequenceExportPlan54(song(video(601))),/600s/);
});
test('W114 the reasons name what to do, and an old browser is told why',async()=>{
 const script=await readFile(new URL('../../web/video-studio.mjs',import.meta.url),'utf8'),ctx={$:()=>null,editorCore:m};
 runInNewContext(script.slice(script.indexOf('const noExact92='),script.indexOf('const exactHere92='))+script.slice(script.indexOf('function explainExport82('),script.indexOf('function projectSeconds82('))+';this.why=noExactFor114;this.say=explainExport82;',ctx);
 assert.match(ctx.why(song(video(90))),/^This sound needs/);assert.match(ctx.why(m.editClip(video(150),'c',{speed:2})),/^A changed speed needs/);
 assert.match(ctx.say(ctx.why(song(video(90)))),/iOS 26/);assert.match(ctx.say(ctx.why(video(200))),/^A video over 3 minutes needs.*iOS 26/);assert.match(ctx.say('Added sound file is over 7 minutes or 50 MB.'),/shorter or smaller sound file/);
});
test('W114 the envelope of a long sound gives the same waveform and the same loudest sample',()=>{
 const rate=48000,seconds=70,pcm=new Float32Array(rate*seconds);for(let i=0;i<pcm.length;i++)pcm[i]=.2*Math.sin(i/7)*(i>rate*30&&i<rate*31?3:1);
 const e=m.soundEnvelope114(seconds);for(let at=0;at<pcm.length;at+=rate)e.add(at,[pcm.subarray(at,at+rate)]);
 const top=pcm.reduce((a,b)=>Math.max(a,Math.abs(b)),0);assert.equal(m.peakNormalization(e.buffer).peak,top);
 const peaks=m.waveformPeaks(e.buffer,0,seconds,1120);assert.ok(peaks[30*16+4]>.55&&peaks[29*16]<.21&&peaks[32*16]<.21);
 assert.throws(()=>m.soundEnvelope114(422));assert.throws(()=>m.soundEnvelope114(1).add(0,[new Float32Array([NaN])]),/Invalid/);
});
