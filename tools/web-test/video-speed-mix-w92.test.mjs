import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import * as m from '../../web/video-editor-core.mjs';
const script=await readFile(new URL('../../web/video-studio.mjs',import.meta.url),'utf8');
const source=(id,size=1000)=>({id,name:id+'.mp4',size,type:'video/mp4',duration:4,width:640,height:360});
const slow=(size)=>m.editClip(m.addClip(m.addClip(m.newProject(),source('a',size),'a'),source('b'),'b'),'a',{speed:.5});
const settings={profile:'standard',format:'auto',fps:30,bitrate:0,audioBitrate:128000,mode:'auto',encoder:'auto'};
test('W92 a changed speed with edited sound gets an exact-only plan with every sound at its own speed',()=>{
 const p=m.editClipAudio(slow(),'b',{fadeIn:1}),plan=m.speedMixExportPlan92(p);
 assert.equal(m.hasSpeedMix92(p),true);assert.equal(plan.exactOnly92,true);assert.equal(plan.duration,12);
 assert.deepEqual(plan.audioMix.map(t=>[t.id,t.speed,t.offset]),[['a',.5,0],['b',1,8]]);
 assert.equal(m.hasSpeedMix92(slow()),false);assert.throws(()=>m.speedMixExportPlan92(slow()),/No changed speed/);
 assert.throws(()=>m.audioExportPlan(p),/Speed-adjusted/,'the live recorder still refuses it');assert.throws(()=>m.offlineAudioPlan53(p),/Speed-adjusted/);
});
test('W92 the exact render keeps the plan, also for a large phone clip',()=>{
 const p=m.editClipAudio(slow(90*1024*1024),'b',{fadeIn:1}),plan=m.advancedExportPlan51(p,m.speedMixExportPlan92(p),settings),out=m.timingFallbackPlan82(p,plan);
 assert.equal(m.prefersExact91(plan),true);assert.equal(out.exactOnly92,true);assert.equal(out.offlineAudio53,true);assert.equal(out.audioMix.length,2);assert.equal(out.duration,12);
});
test('W92 such a project is never recorded live: no exact encoder, a failure or a hidden page all refuse',async()=>{
 const at=script.indexOf('async function renderExport82('),code=script.slice(at,script.indexOf('async function recordOffline52(')).replace("import('./video-offline-export.mjs')",'load()');
 const p=m.editClipAudio(slow(),'b',{fadeIn:1}),fn=()=>{};
 const run=async({format='mp4',available=['mp4'],fail=false,hidden=false})=>{
  const plan=m.advancedExportPlan51(p,m.speedMixExportPlan92(p),{...settings,format}),calls=[];
  const ctx={editorCore:m,document:{hidden},status:()=>{},errorText:e=>e.message,signalCheck:()=>{},explainExport82:x=>x,window:{VideoEncoder:fn,VideoFrame:fn,AudioEncoder:fn,AudioData:fn,OfflineAudioContext:fn},
   load:async()=>({supportedEncoder52:async()=>({}),supportedAudioEncoder53:async(_,f)=>available.includes(f)?{}:null}),
   recordSequence:async()=>{calls.push('realtime');return {};},recordOffline52:async(_,type)=>{calls.push(type);if(fail)throw Error('decode failed');return {};}};
  runInNewContext(code,ctx);try{await ctx.renderExport82(p,plan,'video/mp4',new AbortController().signal);return calls;}catch(e){return [...calls,e.message];}
 };
 assert.deepEqual(await run({}),['video/mp4']);assert.deepEqual(await run({fail:true}),['video/mp4','decode failed']);
 assert.match((await run({available:['webm']})).join(),/^This device cannot export/,'a chosen MP4 is never swapped');
 assert.deepEqual(await run({format:'auto',available:['webm']}),['video/webm']);
 assert.match((await run({hidden:true})).join(),/^Keep this page open/);
});
