import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import * as m from '../../web/video-editor-core.mjs';
const source=(id='s',duration=3,width=1920,height=1080)=>({id,name:id+'.mp4',type:'video/mp4',size:42,duration,width,height});
const p=(src=source())=>m.addClip(m.newProject(),src,'c');
const settings=(id='fullhd')=>{const {engine,hardware,...v}=m.exportPreset65(id);return v;};
const plan=(project=p(),id='fullhd')=>m.advancedExportPlan51(project,m.exportPlan(project),settings(id));
const script=await readFile(new URL('../../web/video-studio.mjs',import.meta.url),'utf8');

test('W65 all seven presets are explicit, bounded, audio-preserving and never mutate aspect',()=>{
 assert.equal(Object.keys(m.EXPORT_PRESETS65).length,7);
 for(const [id,preset] of Object.entries(m.EXPORT_PRESETS65)){
  assert.equal(preset.mode,'encode');assert.equal(preset.hardware,'no-preference');assert.ok(preset.audioBitrate>0);
  assert.ok(Object.isFrozen(preset));assert.ok(m.forceEncoding51(settings(id)));
  const project=m.setProjectAspect(p(source('s',3,640,360)),'9:16');
  const before=structuredClone(project),base=id==='long'?m.longSequenceExportPlan54(project):m.exportPlan(project);
  const out=m.advancedExportPlan51(project,base,settings(id));
  assert.equal(out.fps,preset.fps);assert.equal(out.videoBitrate,preset.bitrate);assert.equal(out.audioBitrate,preset.audioBitrate);
  assert.ok(Math.max(out.width,out.height)<=640);assert.deepEqual(project,before);
  assert.equal(out.width/out.height,9/16);
 }
 assert.equal(m.exportPreset65('motion').fps,60);assert.equal(m.exportPreset65('long').engine,'disk');assert.equal(m.exportPreset65('webm').format,'webm');
 assert.throws(()=>m.exportPreset65('unknown'));
});
test('W65 bin assignments do not change original-copy or real-time, disk, audio and offline plans',()=>{
 const plain=p(),named=m.assignMediaBin61(plain,'s','Camera');
 assert.deepEqual(m.originalCopyPlan(named),m.originalCopyPlan(plain));assert.deepEqual(m.exportPlan(named),m.exportPlan(plain));
 assert.deepEqual(m.sequenceRenderPlan(named),m.sequenceRenderPlan(plain));
 assert.deepEqual(m.longSequenceExportPlan54(named),m.longSequenceExportPlan54(plain));
 assert.deepEqual(m.offlineAudioPlan53(named),m.offlineAudioPlan53(plain));
 const duo=m.addClip(plain,source('s2'),'d'),bins=m.assignMediaBin61(duo,'s2','B-roll');
 assert.deepEqual(m.experimentalSequenceExportPlan(bins),m.experimentalSequenceExportPlan(duo));
 const a=m.editClipAudio(plain,'c',{muted:true}),b=m.assignMediaBin61(a,'s','Camera');
 assert.deepEqual(m.audioExportPlan(b),m.audioExportPlan(a));
 for(const mediaBins of [[],[{sourceId:'bad',bin:'Camera'}],[{sourceId:'s',bin:' x '}],[{sourceId:'s',bin:'Camera',url:'blob:x'}],[{sourceId:'s',bin:'A'},{sourceId:'s',bin:'B'}]]){
  const bad={...plain,mediaBins};assert.equal(m.originalCopyPlan(bad),null);assert.throws(()=>m.exportPlan(bad));
 }
 assert.throws(()=>m.exportPlan({...named,unsupported:true}));
});
test('W65 budget includes actual audio, ignores memory queue for disk, and rejects a full shared buffer',()=>{
 const project=p(source('s',60)),opts={...settings(),bitrate:13_200_000,audioBitrate:256000};
 assert.throws(()=>m.advancedExportPlan51(project,m.exportPlan(project),opts),/100 MiB/);
 const silent=m.advancedExportPlan51(project,{...m.sequenceRenderPlan(project),offline52:true,offlineAudio53:false},opts);
 assert.equal(silent.audioBitrate,0);assert.equal(m.exportBudget65(silent).withinBudget,true);
 const base=plan(),max=m.LIMITS.recordingBytes;
 assert.equal(m.exportBudget65(base,max).withinBudget,false);assert.equal(m.exportBudget65(base,max).available,0);
 assert.throws(()=>m.exportBudget65(base,-1));assert.throws(()=>m.exportBudget65(base,max+1));
 const long=m.advancedExportPlan51(project,m.longSequenceExportPlan54(project),settings('long'));
 assert.equal(m.exportBudget65(long,max).available,m.EXPORT54_LIMITS.bytes);
 assert.equal(m.exportBudget65(long,max).withinBudget,true);
});
test('W65 preset controls use exact Mbps values, reset hardware, and show source caps and shared budget warnings',()=>{
 const elements=new Map(),$=id=>{if(!elements.has(id))elements.set(id,{});return elements.get(id);};
 const project=p(source('s',3,640,360)),events=[],ctx={editorCore:m,$,busy:()=>false,loading:false,exportIssue51:'Missing source media.',
   project:()=>project,discardResult(){events.push('discard');},invalidateCapability51(){events.push('invalidate');},sync(){events.push('sync');},status:v=>events.push(v),errorText:e=>e.message,
   exportChoice:()=>({mode:'record',mime:'video/mp4',plan:plan(project)})};
 runInNewContext(script.slice(script.indexOf('function exportDiagnostic65('),script.indexOf('function syncExport51(')),ctx);
 $('exportPreset65').value='motion';ctx.applyExportPreset65();
 assert.equal($('exportFPS51').value,'60');assert.equal($('exportBitrate51').value,'16');assert.equal($('exportFormat51').value,'mp4');assert.equal($('exportHardware52').value,'no-preference');assert.equal($('exportEngine52').value,'realtime');assert.deepEqual(events.slice(0,3),['discard','invalidate','sync']);
 const choice=ctx.exportChoice();const report=ctx.exportDiagnostic65(choice,m.LIMITS.recordingBytes,settings());
 assert.match(report,/640 × 360/);assert.match(report,/below the profile edge/);assert.match(report,/Direct export blocked/);assert.match(report,/Audio stream included/);
 assert.match(ctx.exportDiagnostic65(null,0,settings()),/Missing source/);
 const silent={...choice,plan:{...choice.plan,offline52:true,offlineAudio53:false,audioBitrate:0}};assert.match(ctx.exportDiagnostic65(silent,0,settings()),/VIDEO ONLY/);
 assert.match(ctx.exportDiagnostic65({mode:'original'},0,settings()),/unchanged bytes/);
});
test('W65 missing source and unsupported container are actionable, and busy state clears stale error',()=>{
 const project=p(),ctx={editorCore:m,originalCopyPlan:m.originalCopyPlan,project:()=>project,exportPlan:m.exportPlan,
  sources:new Map(),previewReady:true,loading:false,blocked:false,busy:()=>ctx.blocked,File,
  $:()=>null,readExportSettings51:()=>settings(),exportSupport:()=>null,window:{},exportIssue51:'old',errorText:e=>e.message};
 runInNewContext(script.slice(script.indexOf('function exportChoice(){'),script.indexOf('// New Auto Edit controls')),ctx);
 assert.equal(ctx.exportChoice(),null);assert.match(ctx.exportIssue51,/recording format/);
 ctx.exportSupport=()=> 'video/mp4';assert.equal(ctx.exportChoice(),null);assert.match(ctx.exportIssue51,/Missing source media/);
 ctx.sources.set('s',{});assert.equal(ctx.exportChoice().mode,'record');assert.equal(ctx.exportIssue51,'');
 ctx.blocked=true;assert.equal(ctx.exportChoice(),null);assert.match(ctx.exportIssue51,/active operation/);
});
test('W65 queue buffer preflight preserves pending snapshots until completed results are removed',async()=>{
 const q=new m.ExportQueue51(),project=p(),choice={mode:'record',mime:'video/mp4',plan:plan(project)};
 q.add('saved',project,choice);const saved=q.next();q.complete(saved,{size:m.LIMITS.recordingBytes-1});
 const pending=q.add('pending',project,choice),events=[],elements=new Map(),ctx={editorCore:m,queue51:()=>q,queueRunning51:false,generation:1,document:{hidden:false},loading:false,exportAbort:null,busy:()=>false,previewStop(){},discardResult(){events.push('discard direct result');},pruneSources(){},sync(){},status:v=>events.push(v),
   $:id=>{if(!elements.has(id))elements.set(id,{});return elements.get(id);},LIMITS:m.LIMITS,AbortController,File,signalCheck:s=>{if(s.aborted)throw Error('cancelled');},errorText:e=>e.message,
   recordClip:async()=>({blob:new Blob(['test'],{type:'video/mp4'}),ext:'mp4',duration:3,verification:{videoCodec:'avc1',audioCodec:'mp4a'}})};
 runInNewContext(script.slice(script.indexOf('async function renderExport82('),script.indexOf('async function recordOffline52('))+script.slice(script.indexOf('async function runExportQueue51(){'),script.indexOf('function initExport51(){')),ctx);
 await ctx.runExportQueue51();assert.equal(pending.state,'queued');assert.equal(q.pins().length,1);assert.match(events.at(-1),/snapshot is retained/);assert.ok(!events.includes('discard direct result'));
 q.remove('saved');await ctx.runExportQueue51();assert.equal(pending.state,'done');assert.equal(pending.duration,3);assert.equal(pending.verification.videoCodec,'avc1');assert.equal(q.pins().length,0);
});
