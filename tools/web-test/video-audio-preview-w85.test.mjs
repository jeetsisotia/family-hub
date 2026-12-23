// Audio-only edits may reuse a real paused frame; visual edits must not.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import * as core from '../../web/video-editor-core.mjs';
const script=readFileSync(new URL('../../web/video-studio.mjs',import.meta.url),'utf8');
const source={id:'s1',name:'fixture.mp4',size:40,type:'video/mp4',duration:6,width:320,height:180};
function harness(){
 const original=core.addClip(core.newProject(),source,'c1');
 const calls={choose:0,paint:0,audio:0,clock:0,sync:0,discard:0};
 const ctx={editorCore:core,history:[original],cursor:0,selected:'c1',loading:false,previewReady:true,sequenceRun:null,sequenceCompleted:false,
  document:{hidden:false},canvas:{hidden:false},player:{paused:true,seeking:false,readyState:4,src:'blob:video',currentTime:0},
  sources:new Map([['s1',{url:'blob:video'}]]),previewFrameOwner:original,lastPaintedPreviewTime85:0,
  project:()=>ctx.history[ctx.cursor],current:()=>ctx.project().clips.find(c=>c.id===ctx.selected),busy:()=>false,
  appendHistory:core.appendHistory,pruneSources(){},invalidateAdvancedPreview(){},discardDraftDownload(){},invalidateAutoEdit(){},
  discardResult(){calls.discard++;},previewStop(){},applyClipAudioOutput(){calls.audio++;},updateClock(){calls.clock++;},sync(){calls.sync++;},status(){},
  choose(){calls.choose++;return true;},paint(){calls.paint++;return true;}};
 runInNewContext(script.slice(script.indexOf('function commit(next'),script.indexOf('function edit(patch)'))+
  script.slice(script.indexOf('function browseHistory(delta)'),script.indexOf("$('undo').onclick")),ctx);
 return {ctx,calls,original};
}
test('independent audio import and audio-only history reuse the paused frame while refreshing audio and result state',()=>{
 const {ctx,calls,original}=harness();
 const audio=core.addImportedAudio(original,{id:'a1',name:'tone.wav',size:100,type:'audio/wav',duration:4},'t1');
 assert.equal(ctx.commit(audio,'c1',true),true);
 assert.equal(ctx.previewFrameOwner,audio);assert.equal(ctx.project(),audio);
 ctx.commit(core.editClipAudio(audio,'c1',{muted:true}));
 ctx.browseHistory(-1);assert.equal(ctx.project(),audio);
 ctx.browseHistory(-1);assert.equal(ctx.project(),original);
 ctx.browseHistory(1);assert.equal(ctx.project(),audio);
 assert.deepEqual(calls,{choose:0,paint:0,audio:5,clock:5,sync:5,discard:5});
});
test('visual changes, unverified frame, seek, playing, changed source and missing preview fall back to normal rendering',()=>{
 const candidates=[
  ({ctx,original})=>core.editClip(original,'c1',{title:'New title'}),
  ({ctx,original})=>core.setProjectAspect(original,'1:1'),
  ({ctx,original})=>{ctx.lastPaintedPreviewTime85=null;return core.editClipAudio(original,'c1',{muted:true});},
  ({ctx,original})=>{ctx.player.seeking=true;return core.editClipAudio(original,'c1',{muted:true});},
  ({ctx,original})=>{ctx.player.paused=false;return core.editClipAudio(original,'c1',{muted:true});},
  ({ctx,original})=>{ctx.player.src='blob:other';return core.editClipAudio(original,'c1',{muted:true});},
  ({ctx,original})=>{ctx.previewReady=false;return core.editClipAudio(original,'c1',{muted:true});}
 ];
 for(const change of candidates){const h=harness(),next=change(h);assert.equal(h.ctx.canRetainAudioPreview85(next,'c1'),false);h.ctx.commit(next,'c1',true);assert.equal(h.calls.choose,1);}
});
