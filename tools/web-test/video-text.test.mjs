import test from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../../web/video-editor-core.mjs';
import * as d from '../../web/video-draft.mjs';
import {VIDEO_DRAFT_FINGERPRINT_ALGORITHM} from '../../web/video-draft-fingerprint.mjs';
import {createHash} from 'node:crypto';
const src={id:'s',name:'clip.mp4',duration:10,width:320,height:180,size:1000,type:'video/mp4'};
const one=()=>m.addClip(m.newProject(),src,'a');
const cue=(patch={})=>({id:'q',kind:'caption',start:1,end:4,text:'नमस्ते & <hello>',style:{...m.TEXT_DEFAULT_STYLE},...patch});
test('timed text is immutable, validated and passed to the recorder rather than original copy',()=>{
 const p=one(),q=m.setTextCue(p,'a',cue());assert.equal(p.clips[0].textCues,undefined);assert.equal(m.originalCopyPlan(q),null);
 assert.deepEqual(m.exportPlan(q).clip.textCues,[cue()]);assert.equal(m.activeTextCues(q.clips[0],4,'caption').length,0);
 assert.throws(()=>m.setTextCue(q,'a',cue({end:11})));assert.throws(()=>m.setTextCue(q,'a',cue({text:'x\u0000'})));
 assert.throws(()=>m.setTextCue(q,'a',cue({style:{...m.TEXT_DEFAULT_STYLE,color:'url(x)'}})));
 let next=q;for(let i=0;i<3;i++)next=m.setTextCue(next,'a',cue({id:'q'+i}));assert.throws(()=>m.setTextCue(next,'a',cue({id:'extra'})),/overlapping/);
 assert.equal(m.removeTextCue(q,'a','q').clips[0].textCues,undefined);
});
test('SRT and VTT parse UTF-8, preserve literal text, roundtrip and reject bad timing',()=>{
 const cues=[{start:1.125,end:3.25,text:'नमस्ते & <hello>\nSecond line'}];
 for(const f of ['srt','vtt'])assert.deepEqual(m.parseSubtitles(m.serializeSubtitles(cues,f),f),cues);
 assert.deepEqual(m.parseSubtitles('\uFEFFWEBVTT\r\n\r\nNOTE note\r\n\r\n00:01.000 --> 00:02.000 align:center\r\nHello','vtt'),[{start:1,end:2,text:'Hello'}]);
 for(const bad of ['1\n00:00:03,000 --> 00:00:01,000\nBad','1\n00:60:00,000 --> 00:61:01,000\nBad'])assert.throws(()=>m.parseSubtitles(bad,'srt'));
 assert.throws(()=>m.parseSubtitles('bad','vtt'));
});
test('project caption import splits across clip boundaries, respects trim and speed and preserves titles',()=>{
 let p=m.editClip(one(),'a',{start:2,end:6,speed:2});p=m.addClip(p,{...src,id:'s2'},'b');
 p=m.setTextCue(p,'a',cue({kind:'title',start:2,end:3}));
 let i=0;const result=m.importProjectCaptions(p,[{start:1,end:3,text:'Across'},{start:11,end:20,text:'Clipped'},{start:30,end:32,text:'Outside'}],()=> 'id'+(++i));
 assert.deepEqual([result.added,result.skipped,result.clipped],[3,1,2]);
 assert.deepEqual(result.project.clips[0].textCues.map(q=>[q.kind,q.start,q.end]),[['title',2,3],['caption',4,6]]);
 assert.deepEqual(m.projectCaptionCues(result.project),[{start:1,end:2,text:'Across'},{start:2,end:3,text:'Across'},{start:11,end:12,text:'Clipped'}]);
});
test('split, duplicate, trim, animation and undo preserve source-time edits',()=>{
 const p=m.setTextCue(one(),'a',cue()),split=m.splitClip(p,'a',2,'b');
 assert.deepEqual(m.projectCaptionCues(split).map(q=>[q.start,q.end]),[[1,2],[2,4]]);
 assert.equal(m.duplicateClip(p,'a','b').clips[1].textCues[0].text,cue().text);
 const trim=m.editClip(p,'a',{start:2,end:3});assert.deepEqual(m.projectCaptionCues(trim).map(q=>[q.start,q.end]),[[0,1]]);
 const fade=cue({style:{...m.TEXT_DEFAULT_STYLE,animation:'fade'}});assert.equal(m.textCueAnimation(fade,1).alpha,0);assert.equal(m.textCueAnimation(fade,2).alpha,1);
 const typing=cue({text:'😀 hello',style:{...m.TEXT_DEFAULT_STYLE,animation:'typewriter'}});assert.equal(m.textCueAnimation(typing,1).text,'');assert.equal(m.textCueAnimation(typing,3).text,'😀 hello');
});
test('draft v18 and verified v19 preserve styled text and reject downgrade',()=>{
 const p=m.setTextCue(one(),'a',cue()),text=d.serializeVideoDraft(p),manifest=JSON.parse(text);assert.equal(manifest.version,18);
 assert.deepEqual(d.parseVideoDraft(text).project,p);assert.throws(()=>d.parseVideoDraft(JSON.stringify({...manifest,version:17})));
 const fingerprint=VIDEO_DRAFT_FINGERPRINT_ALGORITHM+':'+createHash('sha256').update('x').digest('hex');
 // The fingerprint format is defined by the existing portable draft module.
 const binding={sourceId:'s',fingerprint};
 const verified=d.serializeVerifiedVideoDraft(p,[binding]);assert.equal(JSON.parse(verified).version,19);assert.deepEqual(d.parsePortableVideoDraft(verified).project,p);
});

test('caption recognition starts with an explicit audio track, collects final results and aborts safely',async()=>{
 const {readFile}=await import('node:fs/promises'),{runInNewContext}=await import('node:vm');
 const script=await readFile(new URL('../../web/video-studio.mjs',import.meta.url),'utf8');
 const mock=runInNewContext(script.slice(script.indexOf('function recognizeCaptionWindow('),script.indexOf('async function generateLocalCaptions('))+';recognizeCaptionWindow',{setTimeout,clearTimeout,Error,Map,aborted:()=>new Error('cancelled')});
 const track={stopped:false,stop(){this.stopped=true;}};
 let recognizer,source;
 class Recognizer{constructor(){recognizer=this;}start(t){assert.equal(t,track);assert.equal(this.processLocally,true);this.onstart();}stop(){this.onend();}abort(){}}
 const ctx={createMediaStreamDestination(){return {stream:{getAudioTracks:()=>[track]},disconnect(){}};},createBufferSource(){return source={connect(){},disconnect(){},stop(){},start(_when,start,duration){assert.equal(start,2);assert.equal(duration,4);}};}};
 let controller=new AbortController(),promise=mock(Recognizer,ctx,{},2,4,'hi-IN',controller.signal);
 recognizer.onresult({resultIndex:0,results:[Object.assign([{transcript:'नमस्ते'}],{isFinal:true})]});
 source.onended();recognizer.onend();assert.equal(await promise,'नमस्ते');assert.equal(track.stopped,true);
 controller=new AbortController();promise=mock(Recognizer,ctx,{},2,4,'hi-IN',controller.signal);controller.abort();await assert.rejects(promise,/cancelled/);
});
test('canvas renderer draws only active text and restores canvas state',async()=>{
 const {readFile}=await import('node:fs/promises'),{runInNewContext}=await import('node:vm');
 const script=await readFile(new URL('../../web/video-studio.mjs',import.meta.url),'utf8');
 const draw=runInNewContext(script.slice(script.indexOf('function drawTimedText('),script.indexOf('let textOwner='))+';drawTimedText',{editorCore:m,clipSpeed:m.clipSpeed});
 const calls=[],ctx={save(){calls.push('save');},restore(){calls.push('restore');},measureText(s){return {width:s.length*5};},fillRect(){calls.push('background');},fillText(s){calls.push(s);}};
 const c=m.setTextCue(one(),'a',cue({text:'HELLO'})).clips[0];
 draw(ctx,320,180,c,0,'caption');assert.deepEqual(calls,[]);
 draw(ctx,320,180,c,2,'caption');assert.deepEqual(calls,['save','background','HELLO','restore']);
});
