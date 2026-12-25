import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import * as m from '../../web/video-editor-core.mjs';
import * as draft from '../../web/video-draft.mjs';
const src={id:'s',name:'clip.mp4',duration:10,width:640,height:360,size:1000,type:'video/mp4'};
const one=()=>m.addClip(m.newProject(),src,'c');
function cue(patch={}){const q={id:'q',kind:'caption',start:1,end:4,text:'Hello um world',style:{...m.TEXT_TEMPLATES.karaoke},placement:{x:.5,y:.7},...patch};return {...q,words:m.estimateCaptionWords(q,'en')};}
const ids=()=>{let i=0;return ()=> 'piece'+(++i);};
const profile=(spans,rate=16000,duration=5)=>{const channel=new Float32Array(rate*duration);for(const [a,b] of spans)channel.fill(.2,Math.round(a*rate),Math.round(b*rate));return m.audioActivityProfile([channel],rate,0,duration);};
test('stereo RMS detects quiet gaps with speech padding, preserves completely quiet clips',()=>{
 const r=profile([[.5,1.5],[3,4.5]]),suggestions=m.silenceSuggestions(r,-42,.4,.1);
 assert.deepEqual(suggestions.map(q=>[+q.start.toFixed(2),+q.end.toFixed(2)]),[[0,.4],[1.6,2.9],[4.6,5]]);
 assert.deepEqual(m.silenceSuggestions(profile([])),[]);
 const a=new Float32Array(16000),b=new Float32Array(16000).fill(.2);
 assert.deepEqual(m.silenceSuggestions(m.audioActivityProfile([a,b],16000,0,1)),[]);
 assert.throws(()=>m.audioActivityProfile([new Float32Array([NaN])],16000,0,1));
 assert.throws(()=>m.silenceSuggestions([{start:1,end:0,db:0}]));
});
test('activity-weighted timing avoids silence boundaries and handles no acoustic evidence',()=>{
 const q={...cue({start:0,end:4,text:'hello world'}),start:0,end:4},r=profile([[.5,1.5],[2.5,3.5]],16000,4);
 const words=m.activityAlignedWords(q,r,'en');assert.ok(words);
 assert.ok(Math.abs(words[0].start-.5)<1e-8);assert.ok(Math.abs(words[0].end-1.5)<1e-8);assert.ok(Math.abs(words[1].start-2.5)<1e-8);assert.ok(Math.abs(words[1].end-3.5)<1e-8);
 assert.equal(m.activityAlignedWords(q,profile([],16000,4),'en'),null);
 assert.doesNotThrow(()=>m.setTextCue(one(),'c',{...q,words}));
});
test('filler matching is language-specific, case-insensitive and clipped to selected source range',()=>{
 let p=m.setTextCue(one(),'c',cue({text:'Hello UM world'}));
 assert.deepEqual(m.transcriptWords(p.clips[0],'en-IN').filter(w=>w.filler).map(w=>w.text),['UM']);
 assert.equal(m.transcriptWords(p.clips[0],'fr').filter(w=>w.filler).length,0);
 const hindi=cue({text:'नमस्ते हम्म दुनिया'});p=m.setTextCue(one(),'c',hindi);assert.ok(m.transcriptWords(p.clips[0],'hi-IN').some(w=>w.filler));
 const {words,...plain}=cue();plain.style={...m.TEXT_DEFAULT_STYLE};p=m.setTextCue(one(),'c',plain);assert.ok(m.transcriptWords(p.clips[0],'en').every(w=>w.estimated));
});
test('removing filler via ripple cut retains source metadata, trims caption words and keeps titles',()=>{
 let p=m.setTextCue(one(),'c',cue());p=m.setTextCue(p,'c',{id:'title',kind:'title',start:0,end:10,text:'Title',style:{...m.TEXT_DEFAULT_STYLE}});p=m.addClip(p,{...src,id:'second'},'b');
 const filler=m.transcriptWords(p.clips[0],'en').find(w=>w.filler),next=m.applyTranscriptEdit(p,'c',{cuts:[filler],language:'en'},ids());
 assert.deepEqual(next.clips.map(c=>[c.id,c.start,c.end]),[['c',0,2],['piece1',3,10],['b',0,10]]);
 assert.equal(m.totalDuration(p)-m.totalDuration(next),1);assert.equal(p.clips.length,2);
 assert.deepEqual(next.clips.slice(0,2).map(c=>c.textCues.find(q=>q.kind==='caption').text),['Hello','world']);
 assert.equal(next.clips[0].textCues.find(q=>q.kind==='title').text,'Title');assert.equal(next.clips[1].source.id,'s');assert.equal(next.clips[1].textCues.find(q=>q.kind==='caption').words[0].from,0);
 assert.deepEqual(draft.parseVideoDraft(draft.serializeVideoDraft(next)).project,next);
});
test('segments use quiet gaps and caption boundaries, preserve timeline duration and reject tiny or unsafe edits',()=>{
 let p=m.setTextCue(one(),'c',cue()),c=p.clips[0];const suggestions=m.segmentSuggestions(c,[{start:5,end:7}],1);
 assert.ok(suggestions.some(s=>s.start===6));const next=m.applyTranscriptEdit(p,'c',{points:suggestions.map(s=>s.start)},ids());
 assert.equal(m.totalDuration(next),10);assert.ok(next.clips.length>1);
 assert.throws(()=>m.applyTranscriptEdit(p,'c',{cuts:[{start:0,end:10}]},ids()),/entire clip/);
 assert.throws(()=>m.applyTranscriptEdit(p,'c',{points:[.02]},ids()),/too close/);
 assert.throws(()=>m.applyTranscriptEdit(p,'c',{points:[5]},()=> 'c'),/Duplicate/);
 assert.throws(()=>m.applyTranscriptEdit({...p,audioTracks:[{}]},'c',{points:[5]},ids()),/independent/);
 assert.throws(()=>m.applyTranscriptEdit({...p,clips:[{...c,visualEffects:{fadeIn:.2}}]},'c',{points:[5]},ids()),/transitions/);
});
test('translation preserves source range, style and placement; resets controlled word timing',()=>{
 const p=m.setTextCue(one(),'c',cue()),q=p.clips[0].textCues[0],next=m.replaceTranslatedCaption(p,'c','q','नमस्ते दुनिया','hi');
 const translated=next.clips[0].textCues[0];assert.equal(translated.text,'नमस्ते दुनिया');assert.deepEqual(translated.style,q.style);assert.deepEqual(translated.placement,q.placement);assert.equal(translated.start,q.start);assert.equal(translated.end,q.end);assert.ok(translated.words.every(w=>w.to<=translated.text.length));
 assert.equal(p.clips[0].textCues[0].text,'Hello um world');assert.throws(()=>m.replaceTranslatedCaption(p,'c','q','x'.repeat(321),'hi'));
});
test('translation candidate scope excludes off-trim subtitles and titles',async()=>{
 const code=await readFile(new URL('../../web/video-studio.mjs',import.meta.url),'utf8');
 const fn=runInNewContext(code.slice(code.indexOf('function translationCandidates('),code.indexOf('function syncTranslationUI('))+';translationCandidates');
 let p=m.setTextCue(one(),'c',cue());p=m.setTextCue(p,'c',{id:'title',kind:'title',start:0,end:10,text:'Title',style:{...m.TEXT_DEFAULT_STYLE}});p=m.addClip(p,{...src,id:'second'},'b');p=m.setTextCue(p,'b',cue());
 assert.equal(fn(p,p.clips[0],'clip').length,1);assert.equal(fn(p,p.clips[0],'project').length,2);
 p=m.editClip(p,'c',{start:5,end:10});assert.equal(fn(p,p.clips[0],'clip').length,0);
});
test('local translator applies all captions atomically and cancels without partial edit',async()=>{
 const script=await readFile(new URL('../../web/video-studio.mjs',import.meta.url),'utf8');
 const source=script.slice(script.indexOf('async function translateTranscript('),script.indexOf('function initTranscriptUI('));
 let p=m.setTextCue(one(),'c',cue());p=m.setTextCue(p,'c',cue({id:'q2',start:5,end:8,text:'Second caption'}));
 const candidates=p.clips[0].textCues.map(q=>({clipId:'c',cueId:q.id,text:q.text})),pair={sourceLanguage:'en',targetLanguage:'hi'},dom={cancelImport:{},importProgress:{value:0},translateScope:{value:'clip'}};
 const run=async(cancel)=>{
  let calls=0,cleans=0,commits=[],context;
  const translator={async translate(){calls++;if(cancel&&calls===2)context.importAbort.abort();return calls===1?'नमस्ते दुनिया':'दूसरा कैप्शन';},destroy(){cleans++;}};
  const T={create(options){assert.equal(options.sourceLanguage,'en');assert.equal(options.targetLanguage,'hi');assert.ok(options.signal);return Promise.resolve(translator);}};
  context={translationAPI:()=>T,project:()=>p,current:()=>p.clips[0],busy:()=>false,loading:false,translationPair:{...pair,state:'available'},translationLanguages:()=>pair,translationCandidates:()=>candidates,editorCore:m,AbortController,importAbort:null,transcriptJob:null,confirm:()=>true,previewStop(){},$:k=>dom[k],sync(){},status(){},errorText:e=>e.message,signalCheck:s=>{if(s.aborted)throw Error('cancelled');},captionAwait:async(value,signal)=>{const r=await value;if(signal.aborted)throw Error('cancelled');return r;},document:{hidden:false},commit:next=>commits.push(next)};
  const fn=runInNewContext(source+';translateTranscript',context);await fn();
  return {calls,cleans,commits,context};
 };
 const ok=await run(false);assert.equal(ok.commits.length,1);assert.deepEqual(ok.commits[0].clips[0].textCues.map(q=>q.text),['नमस्ते दुनिया','दूसरा कैप्शन']);assert.equal(ok.cleans,1);
 const cancelled=await run(true);assert.equal(cancelled.commits.length,0);assert.equal(cancelled.cleans,1);assert.equal(cancelled.context.importAbort,null);
});
