import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import * as m from '../../web/video-editor-core.mjs';
import * as d from '../../web/video-draft.mjs';
import {VIDEO_DRAFT_FINGERPRINT_ALGORITHM as algorithm} from '../../web/video-draft-fingerprint.mjs';
const src={id:'s',name:'clip.mp4',duration:10,width:640,height:360,size:1000,type:'video/mp4'};
const one=()=>m.addClip(m.newProject(),src,'c');
const cue=(patch={})=>({id:'q',kind:'caption',start:1,end:5,text:'Hello world',style:{...m.TEXT_DEFAULT_STYLE},...patch});
const karaoke=(patch={})=>{const q=cue({style:{...m.TEXT_TEMPLATES.karaoke},placement:{x:.3,y:.6},highlight:'#ffdd00',...patch});return {...q,words:m.estimateCaptionWords(q,'en-IN')};};
test('multilingual word estimation preserves source text indices and ordered intervals',()=>{
 for(const [text,language] of [['नमस्ते दुनिया','hi-IN'],['你好世界','zh-CN'],['こんにちは世界','ja-JP'],['مرحبا بالعالم','ar-SA'],['வணக்கம் உலகம்','ta-IN'],['😀','en-IN']]){
  const q=cue({text}),words=m.estimateCaptionWords(q,language);
  assert.ok(words.length);assert.equal(words[0].start,1);assert.equal(words.at(-1).end,5);
  assert.ok(words.every(w=>text.slice(w.from,w.to).trim()&&w.start<w.end));
  assert.doesNotThrow(()=>m.setTextCue(one(),'c',{...q,words}));
 }
 assert.deepEqual(m.estimateCaptionWords(cue(),'en-IN'),[{from:0,to:5,start:1,end:3},{from:6,to:11,start:3,end:5}]);
});
test('karaoke validation fails closed for invalid placement, style, overlap, inherited fields and broken Unicode offsets',()=>{
 const q=karaoke(),p=m.setTextCue(one(),'c',q);
 assert.deepEqual(m.exportPlan(p).clip.textCues[0],q);assert.equal(m.activeCaptionWord(q,3).from,6);assert.equal(m.activeCaptionWord(q,5),null);assert.ok(Object.isFrozen(p.clips[0].textCues[0].words[0]));
 for(const patch of [{placement:{x:1.1,y:0}},{highlight:'red'},{kind:'title'},{words:[]},{words:[{...q.words[0],end:4},q.words[1]]},{words:[{...q.words[0],from:10,to:12}]},{words:[{...q.words[0],end:6}]}])assert.throws(()=>m.setTextCue(one(),'c',{...q,...patch}));
 const {words,...noWords}=q;assert.throws(()=>m.setTextCue(one(),'c',noWords),/Karaoke/);
 assert.throws(()=>m.setTextCue(one(),'c',cue({text:'😀',words:[{from:1,to:2,start:1,end:2}]})),/boundary/);
 let reads=0;const bad={...q,get id(){reads++;return 'q';}};assert.throws(()=>m.setTextCue(one(),'c',bad));assert.equal(reads,0);
});
test('timeline trims preserve actual word timing while numeric retime stretches, and split/reorder maps project timing',()=>{
 const q=karaoke(),p=m.setTextCue(one(),'c',q);
 const trimmed=m.trimTextCue(p,'c','q','start',2),t=trimmed.clips[0].textCues[0];
 assert.deepEqual(t.words,[{from:0,to:5,start:2,end:3},{from:6,to:11,start:3,end:5}]);
 const shorter=m.trimTextCue(trimmed,'c','q','end',2.5).clips[0].textCues[0];assert.equal(shorter.words.length,1);assert.equal(shorter.words[0].end,2.5);
 assert.deepEqual(m.retimeTextCue(q,2,8).words.map(w=>[w.start,w.end]),[[2,5],[5,8]]);
 const speed=m.editClip(p,'c',{start:2,end:6,speed:2}),split=m.splitClip(speed,'c',3,'b');
 assert.equal(split.clips[1].textCues[0].words[1].start,3);
 assert.deepEqual(m.projectCaptionCues(split).map(x=>[x.start,x.end]),[[0,.5],[.5,1.5]]);
 assert.equal(m.duplicateClip(p,'c','b').clips[1].textCues[0].placement.x,.3);
});
test('W39 drafts v20/v21 preserve word data; W38 and older schemas reject W39 fields',()=>{
 const p=m.setTextCue(one(),'c',karaoke()),plain=d.serializeVideoDraft(p),raw=JSON.parse(plain);
 assert.equal(raw.version,20);assert.deepEqual(d.parseVideoDraft(plain).project,p);
 assert.throws(()=>d.parseVideoDraft(JSON.stringify({...raw,version:18})));
 const verified=d.serializeVerifiedVideoDraft(p,[{sourceId:'s',fingerprint:algorithm+':'+ 'a'.repeat(64)}]);
 assert.equal(JSON.parse(verified).version,21);assert.deepEqual(d.parsePortableVideoDraft(verified).project,p);
 const old=m.setTextCue(one(),'c',cue());assert.equal(JSON.parse(d.serializeVideoDraft(old)).version,18);
 const bad=JSON.parse(plain);bad.clips[0].textCues[0].words[0].end=20;assert.throws(()=>d.parseVideoDraft(JSON.stringify(bad)));
});
test('renderer highlights active word and returns normalized hit rectangles for drag',async()=>{
 const script=await readFile(new URL('../../web/video-studio.mjs',import.meta.url),'utf8');
 const draw=runInNewContext(script.slice(script.indexOf('function drawTimedText('),script.indexOf('let textOwner='))+';drawTimedText',{editorCore:m,clipSpeed:m.clipSpeed});
 const calls=[],ctx={save(){},restore(){},measureText(s){return {width:s.length*10};},fillRect(...args){calls.push(['rect',this.fillStyle,...args]);},fillText(s){calls.push(['text',this.fillStyle,s]);},beginPath(){},rect(...args){calls.push(['clip',...args]);},clip(){}};
 const c=m.setTextCue(one(),'c',karaoke()).clips[0],hits=draw(ctx,640,360,c,4,'caption');
 assert.equal(hits.length,1);assert.ok(Math.abs(hits[0].left+hits[0].width/2-.3)<1e-6);assert.ok(Math.abs(hits[0].top+hits[0].height/2-.6)<1e-6);
 assert.ok(calls.some(a=>a[0]==='text'&&a[1]==='#ffdd00'));assert.ok(calls.some(a=>a[0]==='clip'));
 assert.equal(draw(ctx,640,360,c,6,'caption').length,0);
});
test('subtitle lane uses source-to-project mapping and hides cues outside clip trims',async()=>{
 const script=await readFile(new URL('../../web/video-studio.mjs',import.meta.url),'utf8');
 const items=runInNewContext(script.slice(script.indexOf('function subtitleInfo('),script.indexOf('function syncSubtitleTimeline('))+';subtitleItems');
 let p=m.setTextCue(one(),'c',karaoke());p=m.setTextCue(p,'c',cue({id:'hidden',start:7,end:9}));p=m.editClip(p,'c',{start:2,end:6,speed:2});
 const rows=items(p,m.buildTimeline(p));assert.equal(rows.length,1);assert.equal(rows[0].start,0);assert.equal(rows[0].end,1.5);
});
test('preview pointer drag is transient until pointerup, commits once, and respects cancellation',async()=>{
 const script=await readFile(new URL('../../web/video-studio.mjs',import.meta.url),'utf8');
 const q=karaoke(),p=m.setTextCue(one(),'c',q),clip=p.clips[0],handlers=new Map(),commits=[];
 const canvas={width:640,height:360,hidden:false,getBoundingClientRect:()=>({left:0,top:0,width:640,height:360}),addEventListener:(name,fn)=>handlers.set(name,fn),setPointerCapture(){},hasPointerCapture(){return true;},releasePointerCapture(){}};
 let paints=0;
 const context={canvas,player:{paused:true,seeking:false,currentTime:2},textLayerDrag:null,textPreviewHits:{owner:p,clip,time:2,hits:[{id:'q',left:.2,top:.5,width:.2,height:.2}]},project:()=>p,current:()=>clip,textCanEdit:()=>true,textSelection:null,wordSelection:0,syncTextUI(){},paint(){paints++;},status(){},errorText:e=>e.message,commit:x=>commits.push(x),editorCore:{visualCanvasPoint:m.visualCanvasPoint,setTextCue:(_p,_id,q)=>q}};
 runInNewContext(script.slice(script.indexOf('function textPreviewClip('),script.indexOf('function subtitleInfo('))+';initTextDrag()',context);
 const send=(name,x,y)=>handlers.get(name)({button:0,pointerId:1,clientX:x,clientY:y,preventDefault(){},stopImmediatePropagation(){}});
 send('pointerdown',192,216);send('pointermove',320,180);
 assert.equal(commits.length,0);assert.ok(paints);assert.ok(Math.abs(context.textPreviewClip(clip).textCues[0].placement.x-.5)<1e-8);
 send('pointerup',320,180);assert.equal(commits.length,1);assert.ok(Math.abs(commits[0].placement.y-.5)<1e-8);
 send('pointerdown',192,216);send('pointermove',256,216);send('pointercancel',256,216);
 assert.equal(commits.length,1);assert.equal(context.textLayerDrag,null);
});
test('subtitle handle drag snaps to nearby playhead, commits only on release, keyboard trims',async()=>{
 const script=await readFile(new URL('../../web/video-studio.mjs',import.meta.url),'utf8');
 const p=m.setTextCue(one(),'c',karaoke()),c=p.clips[0],q=c.textCues[0],t=m.buildTimeline(p),s=t.segments[0],commits=[];
 const handle=()=>({handlers:{},addEventListener(name,fn){this.handlers[name]=fn;},setPointerCapture(){},hasPointerCapture(){return true;},releasePointerCapture(){}});
 const start=handle(),end=handle(),viewport={scrollLeft:0};
 const ctx={$:id=>({subtitleTimeline:{},subtitleTrimStart:start,subtitleTrimEnd:end,visualViewport:viewport,visualRail:{getBoundingClientRect:()=>({width:1000})},projectSeek:{value:'2'}}[id]),textTrimDrag:null,subtitleState:{info:{c,q,s,start:1,end:5},items:[]},project:()=>p,current:()=>c,textCanEdit:()=>true,timeline:()=>t,previewStop(){},syncSubtitleTimeline(){},commit:next=>commits.push(next),status(){},errorText:e=>e.message,editorCore:m};
 runInNewContext(script.slice(script.indexOf('function cancelSubtitleTrim('),script.indexOf('function captionLanguage('))+';initSubtitleTimeline()',ctx);
 const send=(event,x,more={})=>start.handlers[event]({button:0,pointerId:1,clientX:x,preventDefault(){},...more});
 send('pointerdown',100);send('pointermove',196);assert.equal(commits.length,0);assert.equal(ctx.textTrimDrag.next.clips[0].textCues[0].start,2);
 send('pointerup',196);assert.equal(commits.length,1);
 send('keydown',0,{key:'ArrowRight',shiftKey:true});assert.equal(commits[1].clips[0].textCues[0].start,1.5);
 // W66: secondary contacts, failed capture, scrolling and final release.
 send('pointerdown',100,{isPrimary:false});assert.equal(ctx.textTrimDrag,null);
 const capture=start.setPointerCapture;start.setPointerCapture=()=>{throw Error('lost');};
 send('pointerdown',100);assert.equal(ctx.textTrimDrag,null);start.setPointerCapture=capture;
 send('pointerdown',100);send('pointermove',196);viewport.scrollLeft=25;send('pointerup',196);assert.equal(commits.length,2);assert.equal(ctx.textTrimDrag,null);
 viewport.scrollLeft=0;send('pointerdown',100);send('pointerup',196);assert.equal(commits.length,3);assert.equal(commits[2].clips[0].textCues[0].start,2);
 send('pointerdown',100);send('pointermove',196);send('keydown',0,{key:'Escape'});send('pointerup',196);assert.equal(commits.length,3);

});
