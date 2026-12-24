import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import * as m from '../../web/video-editor-core.mjs';
const source=(id,duration=3)=>({id,name:id+'.mp4',type:'video/mp4',size:100,duration,width:640,height:360});
const settings={profile:'standard',format:'auto',fps:30,bitrate:0,audioBitrate:128000,mode:'auto',encoder:'auto'};
const two=()=>m.addClip(m.addClip(m.newProject(),source('a'),'a'),source('b'),'b');
const planOf=p=>m.advancedExportPlan51(p,p.clips.length>1?m.experimentalSequenceExportPlan(p):m.exportPlan(p),settings);
const script=await readFile(new URL('../../web/video-studio.mjs',import.meta.url),'utf8');
const code=script.slice(script.indexOf('async function renderExport82('),script.indexOf('async function recordOffline52('));

test('W82 deterministic fallback keeps size, rate, bitrates, duration and every clip',()=>{
 for(const p of [two(),m.addClip(m.newProject(),source('a'),'a')]){
   const plan=planOf(p),out=m.timingFallbackPlan82(p,plan);
   for(const k of ['width','height','fps','videoBitrate','audioBitrate','duration'])assert.equal(out[k],plan[k],k);
   assert.equal(out.offline52,true);assert.equal(out.offlineAudio53,true);
   assert.deepEqual(out.segments.map(s=>s.clip.id),p.clips.map(c=>c.id));assert.ok(out.audioMix.length);
 }
});
test('W82 fallback refuses what the offline engine cannot reproduce',()=>{
 const p=two(),plan=planOf(p);
 for(const extra of [{offline52:true},{stream54:true},{requirePowerEfficient:true}])assert.throws(()=>m.timingFallbackPlan82(p,{...plan,...extra}),/No deterministic alternative/);
 assert.throws(()=>m.timingFallbackPlan82(p,{...plan,duration:plan.duration+1}),/60 seconds/);
 const long=m.addClip(m.newProject(),source('l',61),'l');assert.throws(()=>m.timingFallbackPlan82(long,planOf(long)));
 const ramp=m.applySteppedSpeedRamp(m.addClip(m.newProject(),source('r',6),'r'),'r',[1,2,1],['r2','r3']),rampPlan=m.advancedExportPlan51(ramp,m.experimentalRampExportPlan(ramp),settings);
 assert.throws(()=>m.timingFallbackPlan82(ramp,rampPlan),/[Ss]peed/);
});
test('W82 only a timing refusal re-renders; every other failure and cancellation stays a failure',async()=>{
 const p=two(),plan=planOf(p);
 const run=async(error,{abort=false,hidden=false,encoder=true}={})=>{
   const calls=[],c=new AbortController(),fn=()=>{},ctx={editorCore:m,document:{hidden},status:()=>{},errorText:e=>e.message,signalCheck:s=>{if(s.aborted)throw Error('cancelled');},explainExport82:x=>x,
     window:encoder?{VideoEncoder:fn,VideoFrame:fn,AudioEncoder:fn,AudioData:fn,OfflineAudioContext:fn}:{},
     load:async()=>({supportedEncoder52:async()=>({}),supportedAudioEncoder53:async()=>({})}),
     recordSequence:async()=>{calls.push('realtime');if(abort)c.abort();throw error;},recordOffline52:async()=>{calls.push('offline');return {blob:'exact'};}};
   // vm contexts have no module loader; only the import expression is replaced.
   assert.equal(code.split("import('./video-offline-export.mjs')").length,2);
   runInNewContext(code.replace("import('./video-offline-export.mjs')",'load()'),ctx);
   try{return {calls,result:await ctx.renderExport82(p,plan,'video/webm',c.signal)};}catch(e){return {calls,error:e.message};}
 };
 const timing=()=>Object.assign(new Error('Too slow. No file was saved.'),{realtimeTiming:true});
 const ok=await run(timing());assert.deepEqual(ok.calls,['realtime','offline']);assert.equal(ok.result.timingFallback82,true);
 for(const [error,options] of [[new Error('Recorder failed'),{}],[timing(),{abort:true}],[timing(),{hidden:true}]]){
   const r=await run(error,options);assert.deepEqual(r.calls,['realtime']);assert.equal(r.error,error.message);
 }
 const none=await run(timing(),{encoder:false});assert.deepEqual(none.calls,['realtime']);assert.match(none.error,/No file was saved\..*cannot replace it/);
});
test('W82 unsupported exports keep the reason and add a next step; unknown reasons are untouched',()=>{
 const ctx={};runInNewContext(script.slice(script.indexOf('function explainExport82('),script.indexOf('function projectSeconds82('))+';this.explain=explainExport82;',ctx);const e=ctx.explain;
 assert.match(e('Invalid export duration (1–60s).',90),/^Invalid export duration.*90\.0 s long.*180 s/);assert.match(e('Invalid export duration (1–60s).',.5),/at least 1 second/);
 assert.match(e('Offline audio encoding is unavailable in this browser.'),/iOS 26.*Real-time with audio/);
 assert.equal(e('Missing source media.'),'Missing source media.');const once=e('No compatible WebCodecs audio encoder for these settings.');assert.equal(e(once),once,'never appended twice');
});
