import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import * as m from '../../web/video-editor-core.mjs';
import * as d from '../../web/video-draft.mjs';
import {VIDEO_DRAFT_FINGERPRINT_ALGORITHM as algorithm} from '../../web/video-draft-fingerprint.mjs';
const src={id:'v',name:'dialogue.mp4',type:'video/mp4',size:2000,duration:10,width:640,height:360};
const music={id:'a',name:'music.wav',type:'audio/wav',duration:10,size:2000};
const one=()=>m.addClip(m.newProject(),src,'c');
const mix=()=>m.addImportedAudio(one(),music,'music',1);
const script=await readFile(new URL('../../web/video-studio.mjs',import.meta.url),'utf8');
const approx=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} != ${b}`);
function buffer(samples,rate=8000){return {numberOfChannels:1,sampleRate:rate,length:samples.length,getChannelData:()=>samples};}

test('W59 trim loudness uses actual sample RMS and peak, handles quiet/clipped and respects gain bounds',()=>{
 const samples=new Float32Array(16000).fill(.1);samples.fill(1,8000);const b=buffer(samples),r=m.loudnessReview59(b,0,1);
 approx(r.rmsDb,-20);approx(r.peakDb,-20);approx(r.gain,10**(.1));assert.equal(r.clippedFraction,0);
 const clipped=m.loudnessReview59(b,1,2);assert.equal(clipped.clippedFraction,1);assert.ok(clipped.gain<=10**(-3/20));
 const silent=m.loudnessReview59(buffer(new Float32Array(8000)),0,1);assert.deepEqual(silent,{peakDb:null,rmsDb:null,clippedFraction:0,gain:null});
 assert.throws(()=>m.loudnessReview59(b,0,3));samples[0]=NaN;assert.throws(()=>m.loudnessReview59(b,0,1));
});

test('W59 ducking generates source-time editable keyframes with attack/release and preserves original project',()=>{
 const p=mix(),frames=[{start:0,end:1,db:-80},{start:2,end:3,db:-12},{start:3.2,end:4,db:-15},{start:6,end:7,db:-20}];
 const draft=m.duckingDraft59(p,'c','music',frames,{level:.2});
 assert.deepEqual(draft.intervals,[{start:2,end:4},{start:6,end:7}]);
 const t=p.audioTracks[0];assert.equal(t.audio.keyframes,undefined);
 const next=m.editIndependentAudio(p,'music',{audio:{keyframes:draft.keys}});
 const track=next.audioTracks[0];assert.equal(m.keyframeGainAt(track.audio.keyframes,0),1);approx(m.keyframeGainAt(track.audio.keyframes,2),.2);
 approx(m.keyframeGainAt(track.audio.keyframes,4),1);assert.equal(m.audioGainAt(track.volume,track.audio,2,10,2),.2);
 const plan=m.audioExportPlan(next),offline=m.offlineAudioPlan53(next);
 assert.deepEqual(m.audioKeyframeEnvelope(plan.audioMix.find(a=>a.id==='music'),plan.duration),m.audioKeyframeEnvelope(offline.audioMix.find(a=>a.id==='music'),offline.duration));
 assert.throws(()=>m.duckingDraft59(next,'c','music',frames),/already has/);
 assert.throws(()=>m.duckingDraft59(p,'c','music',[{start:0,end:1,db:-80}]),/No sustained/);
 assert.throws(()=>m.duckingDraft59(m.editClipAudio(p,'c',{muted:true}),'c','music',frames),/audible/);
 const moved=m.editClip(p,'c',{start:2,end:8,speed:2});
 const shifted=m.duckingDraft59(moved,'c','music',[{start:4,end:6,db:-10}]);
 assert.deepEqual(shifted.intervals,[{start:1,end:2}]);assert.equal(shifted.keys[0].gain,.25);
});

test('W59 dehum preset drafts v46/v47 preserve processing and prevent downgrade',()=>{
 let p=m.editClipAudio(mix(),'c',{eq:'dehum50'});p=m.editIndependentAudio(p,'music',{audio:{eq:'dialogue59'}});
 const serialized=d.serializeVideoDraft(p);assert.equal(JSON.parse(serialized).version,46);assert.deepEqual(d.parseVideoDraft(serialized).project,p);
 const verified=d.serializeVerifiedVideoDraft(p,[src,music].map(s=>({sourceId:s.id,fingerprint:algorithm+':'+ 'a'.repeat(64)})));
 assert.equal(JSON.parse(verified).version,47);assert.deepEqual(d.parsePortableVideoDraft(verified).project,p);
 for(const version of [10,44])assert.throws(()=>d.parseVideoDraft(JSON.stringify({...JSON.parse(serialized),version})));
 assert.throws(()=>m.editClipAudio(p,'c',{eq:'arbitrary'}));
 assert.equal(m.audioExportPlan(p).audioMix[0].audio.eq,'dehum50');
});

test('W59 shared filter graph creates correct frequency-specific notches and dialogue EQ',()=>{
 const graph=runInNewContext(script.slice(script.indexOf('function trackProcessingNodes('),script.indexOf('function needsPeakControl('))+';trackProcessingNodes',{editorCore:m});
 const param=()=>({value:0}),context={sampleRate:48000,createBiquadFilter:()=>({frequency:param(),Q:param(),gain:param(),connect(n){this.next=n;},disconnect(){}})};
 for(const hz of [50,60]){
  const nodes=graph(context,{eq:'dehum'+hz});assert.deepEqual(Array.from(nodes,n=>[n.type,n.frequency.value,n.Q.value]),[[ 'notch',hz,18],['notch',hz*2,18],['notch',hz*3,18]]);
  assert.equal(nodes[0].next,nodes[1]);
 }
 assert.deepEqual(Array.from(graph(context,{eq:'dialogue59'}),n=>[n.type,n.frequency.value]),[['highpass',100],['peaking',2500],['lowpass',8000]]);
});

test('W59 full offline mix uses final peak control once; independent pre-mix does not double-limit',async()=>{
 const body=script.slice(script.indexOf('async function renderExportAudio('),script.indexOf('async function recordClip('));
 const p=m.editClipAudio(mix(),'c',{eq:'dehum60'}),plan=m.offlineAudioPlan53(p),calls=[];
 const node=name=>({connect(t){calls.push([name,t.name]);},name,gain:{setValueAtTime(){},linearRampToValueAtTime(){}},start(){}});
 class Offline{constructor(){this.destination=node('destination');}async decodeAudioData(){return {duration:10,numberOfChannels:1};}createBufferSource(){return node('source');}createGain(){return node('gain');}async startRendering(){return {};}}
 const ctx={window:{OfflineAudioContext:Offline},editorCore:m,sources:new Map([src,music].map(s=>[s.id,{file:{size:s.size,arrayBuffer:async()=>new ArrayBuffer(2)}}])),signalCheck(){},connectProcessed(_c,input,out){input.connect(out);},needsPeakControl:()=>true,peakControlNode:()=>node('limiter')};
 const render=runInNewContext(body+';renderExportAudio',ctx);
 await render(plan,{},true);assert.equal(calls.filter(c=>c[0]==='limiter'&&c[1]==='destination').length,1);assert.equal(calls.filter(c=>c[0]==='gain'&&c[1]==='limiter').length,2);
 calls.length=0;await render(plan,{},false);assert.equal(calls.some(c=>c.includes('limiter')),false);assert.equal(calls.filter(c=>c[0]==='gain'&&c[1]==='destination').length,1);
});

test('W59 stale reviews cannot apply after project or source replacement',()=>{
 const body=script.slice(script.indexOf('let audioReview59=null;'),script.indexOf('function initAudioAutomation('));
 let p=mix(),target=p.audioTracks[0],clip=p.clips[0],applied=0;
 const sources=new Map([src,music].map(s=>[s.id,{file:{size:s.size}}])),els=Object.fromEntries(['audio59Panel','audio59Review','audio59Duck','audio59Info','audio59Apply','audio59Discard','audio59Threshold','audio59Level'].map(id=>[id,{}]));
 const ctx={$:id=>els[id],editorCore:m,document:{hidden:false},project:()=>p,current:()=>clip,waveformTarget:()=>target,selectedTrack:()=>target,sources,player:{paused:true},busy:()=>false,loading:false,waveJob:null,applyAudioPatch(){applied++;return true;},syncAudioUI(){ctx.syncAudioReview59(target,false);},status(){}};
 runInNewContext(body+';initAudioReview59()',ctx);
 const review={owner:p,target,clip,source:target,file:sources.get('a').file,targetFile:sources.get('a').file,mode:'loudness',value:{gain:1.2}};
 ctx.review=review;runInNewContext('audioReview59=review',ctx);ctx.syncAudioReview59(target,false);assert.equal(els.audio59Apply.disabled,false);
 sources.get('a').file={size:2000};els.audio59Apply.onclick();assert.equal(applied,0);ctx.syncAudioReview59(target,false);assert.equal(els.audio59Apply.disabled,true);
 review.file=review.targetFile=sources.get('a').file;runInNewContext('audioReview59=review',ctx);p={...p};els.audio59Apply.onclick();assert.equal(applied,0);
});
