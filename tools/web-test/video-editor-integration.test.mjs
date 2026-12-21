import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const file=name=>readFileSync(new URL('../../web/'+name,import.meta.url),'utf8');
test('standalone page has unique controls, local assets and direct separate destination',()=>{
 const html=file('video-studio.html'),script=file('video-studio.mjs'),ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
 assert.equal(ids.length,new Set(ids).size);
 for(const m of script.matchAll(/\$\('([^']+)'\)/g))assert.ok(ids.includes(m[1]),'Missing element '+m[1]);
 assert.match(html,/src="\.\/video-studio\.mjs"/);
 assert.match(html,/href="\.\/video-studio\.css"/);
 assert.match(file('local-studio.mjs'),/href="\.\/video-studio\.html"/);
 assert.match(file('local-studio.mjs'),/mountLocalMedia\(container\)/);
 assert.doesNotMatch(html,/https?:\/\//);
});
test('static service worker recognizes standalone page without caching selected media',()=>{
 const sw=file('sw.js');
 for(const asset of ['video-studio.html','video-studio.css','video-editor-core.mjs','video-studio.mjs'])
  assert.match(sw,new RegExp('"'+asset.replaceAll('.','\\.')+'"'));
 assert.match(sw,/studioNavigation \? studioUrl.href/);
 assert.match(sw,/!navigation && !studioNavigation && !shellUrls\.has\(url.href\)/);
 assert.match(sw,/url.origin !== location.origin/);
});
test('editor keeps original data out of persistent storage and network calls',()=>{
 const source=file('video-studio.mjs');
 assert.doesNotMatch(source,/\b(?:fetch|XMLHttpRequest|WebSocket|sendBeacon|localStorage|sessionStorage|indexedDB)\b/);
 assert.match(source,/pagehide',clear/);
 assert.match(source,/URL\.revokeObjectURL\(s.url\)/);
 assert.match(source,/exportAbort\?\.abort\(\)/);
});

test('manual grade controls have unique labels and use one renderer for preview/export',()=>{
 const html=file('video-studio.html'),script=file('video-studio.mjs');
 for(const key of ['exposure','highlights','shadows','whites','blacks','warmth','tint','vibrance']){
  assert.match(html,new RegExp('id="'+key+'" type="range" min="-100" max="100"'));
  assert.match(html,new RegExp('id="'+key+'Value"'));
 }
 assert.match(script,/applyTone\(image.data,clip.grade\)/);assert.match(script,/drawFrame\(player,canvas,c\)/);
 assert.match(script,/drawFrame\(video,out,plan.clip\)/);assert.match(script,/TONE_KEYS.some\(k=>clip.grade\[k\]\)/);
 assert.match(script,/\$\('tone'\).disabled=.*!canTone/);
 assert.match(script,/TONE_KEYS.some\(k=>c.grade\[k\]\)\?480:960/);
 assert.match(html,/Export with these adjustments is not yet available/);
});

test('inspector options control exactly one existing fieldset, preserve disabled states and handle stale HTML', async()=>{
 const html=file('video-studio.html'),script=file('video-studio.mjs');
 const keys=['editor','grades','tone'];
 for(const key of keys)assert.match(html,new RegExp('data-panel="'+key+'" aria-controls="'+key+'"'));
 assert.match(html,/id="quick-panels"[^>]*hidden/);
 const init=script.slice(script.indexOf('function initInspector(){'),script.indexOf('\ninitInspector();'));
 assert.ok(init.startsWith('function initInspector(){'));
 const {runInNewContext}=await import('node:vm');
 const panels=keys.map((id,i)=>({id,hidden:false,disabled:i!==1}));
 const buttons=keys.map(panel=>({
   dataset:{panel},pressed:null,click:null,
   setAttribute(name,value){assert.equal(name,'aria-pressed');this.pressed=value;},
   addEventListener(name,fn){assert.equal(name,'click');this.click=fn;}
 }));
 const picker={hidden:true,querySelectorAll(){return buttons;}};
 const map=new Map([['quick-panels',picker],...panels.map(p=>[p.id,p])]);
 runInNewContext(init+'\ninitInspector();',{$:id=>map.get(id)});
 assert.equal(picker.hidden,false);
 assert.deepEqual(panels.map(p=>p.hidden),[false,true,true]);
 assert.deepEqual(buttons.map(b=>b.pressed),['true','false','false']);
 for(let i=1;i<3;i++){
   buttons[i].click();
   assert.deepEqual(panels.map(p=>p.hidden),keys.map((_,j)=>i!==j));
   assert.deepEqual(buttons.map(b=>b.pressed),keys.map((_,j)=>String(i===j)));
 }
 assert.deepEqual(panels.map(p=>p.disabled),[true,false,true]);
 assert.doesNotThrow(()=>runInNewContext(init+'\ninitInspector();',{$:()=>null}));
});
test('responsive source preserves safe areas, touch targets, landscape layout and explicit hidden state',()=>{
 const css=file('video-studio.css');
 assert.match(css,/safe-area-inset-top/);
 assert.match(css,/min-height:44px/);
 assert.match(css,/@media\(max-width:820px\)/);
 assert.match(css,/@media\(orientation:landscape\)/);
 assert.match(css,/\[hidden\]\s*\{\s*display:none!important/);
 assert.match(css,/#clips\s*\{[^}]*overflow-x:auto/);
 assert.match(css,/prefers-reduced-motion/);
});
test('header and independent editing column share responsive gutters and inspector cannot stretch timeline rows',()=>{
 const html=file('video-studio.html'),css=file('video-studio.css');
 assert.match(html,/<header class="top">\s*<div class="top-inner">/);
 assert.match(html,/<main class="workspace">\s*<div class="editing-column">[\s\S]*?<section class="viewer"[\s\S]*?<section class="timeline"[\s\S]*?<\/section>\s*<\/div>\s*<section class="controls"/);
 assert.match(css,/\.top-inner,\.workspace\s*\{[^}]*max-width:var\(--workspace-max\)[^}]*padding-inline:var\(--gutter\)/);
 assert.match(css,/\.editing-column\s*\{[^}]*grid-template-columns:minmax\(0,1fr\)[^}]*gap:var\(--layout-gap\)/);
 assert.doesNotMatch(css,/grid-row:1\/span 2/);
 assert.match(css,/#preview\s*\{[^}]*width:100%;\s*height:100%;\s*object-fit:contain/);
 assert.match(css,/\.tool-group\s*\{[^}]*grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
});
test('unchanged copy chooses before encoder capability, edited export still gated, and share warns about metadata',()=>{
 const script=file('video-studio.mjs');
 const choose=script.slice(script.indexOf('function exportChoice(){'),script.indexOf('function sync(){'));
 assert.ok(choose.indexOf("mode:'original'")<choose.indexOf('exportSupport()'));
 assert.match(choose,/exportPlan\(p\)/);
 assert.match(script,/originalCopyFile\(project\(\),src\?\.file\)/);
 assert.match(script,/Original bytes and metadata retained, including location if present/);
 assert.match(script,/discardResult\(\);status\(errorText\(e\)\)/);
 assert.match(script,/navigator\.canShare/);
});

test('source import uses File references, no byte quota or read-all, and recorder rejects oversized chunks including final chunk',()=>{
 const html=file('video-studio.html'),script=file('video-studio.mjs');
 assert.match(html,/No fixed import byte, duration, source-count or clip-count quota/);
 assert.match(html,/temporary 100 MiB recording buffer/);
 assert.match(script,/validateFileSize\(file.size\)/);
 assert.match(script,/URL.createObjectURL\(file\)/);
 assert.doesNotMatch(script,/LIMITS\.(fileBytes|bytes)|file\.arrayBuffer\(/);
 const recorder=script.slice(script.indexOf('recorder.ondataavailable='),script.indexOf("const stopped=new Promise"));
 assert.ok(recorder.indexOf('advanceRecordingBytes')<recorder.indexOf('chunks.push'));
 assert.match(recorder,/recordingError=e;chunks.length=0;finishPlayback/);
 assert.match(script,/signalCheck\(signal\);if\(recordingError\)throw recordingError;\s*const type=recorder.mimeType/);
 assert.match(script,/acceptingChunks=false;chunks.length=0/);
});
test('import cancellation preserves completed clips and prior project, clear-race never resurrects discarded media',async()=>{
 const {runInNewContext}=await import('node:vm');
 const m=await import('../../web/video-editor-core.mjs');
 const script=file('video-studio.mjs');
 const source=script.slice(script.indexOf("$('files').onchange=async()=>{"),script.indexOf("$('play').onclick="));
 const prior=m.addClip(m.newProject(),{id:'old',name:'old.mp4',type:'video/mp4',size:1000,duration:10,width:320,height:180},'oldclip');
 async function simulate(clear,collision=false){
   let p=prior,sequence=0;const revoked=[],messages=[],sources=new Map([['old',{url:'url:old',file:{}}]]);
   let entered;const secondEntered=new Promise(resolve=>entered=resolve);
   const files=[{name:'first.mp4',size:1000,type:'video/mp4'},{name:'second.mp4',size:1000,type:'video/mp4'},{name:'third.mp4',size:1000,type:'video/mp4'}];
   const elements={files:{files,value:'chosen'},importProgress:{},cancelImport:{addEventListener(_,fn){this.click=fn;}}};
   const ctx={
     $:id=>elements[id],sources,project:()=>p,busy:()=>!!ctx.importAbort,previewStop(){},previewAbort:null,
     loading:false,previewReady:false,AbortController,generation:0,importAbort:null,selected:'oldclip',
     sync(){},status(s){messages.push(s);},uuid:()=>++sequence===1&&collision?'old':String(sequence),
     document:{createElement:()=>({duration:10,videoWidth:320,videoHeight:180})},
     URL:{createObjectURL:f=>'url:'+f.name,revokeObjectURL:u=>revoked.push(u)},
     loadVideo:async(_,url,signal)=>{
       if(url==='url:second.mp4'){entered();await new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(new Error('cancel')),{once:true}));}
     },
     unload(){},validateFileSize:m.validateFileSize,mediaFileType:m.mediaFileType,validateSource:m.validateSource,addClip:m.addClip,
     signalCheck:s=>{if(s.aborted)throw new Error('cancel');},errorText:e=>e.message,
     commit:async(next,id)=>{p=next;ctx.selected=id;},choose:async()=>{}
   };
   runInNewContext(source,ctx);const job=elements.files.onchange();await secondEntered;
   if(clear){ctx.generation++;ctx.importAbort.abort();ctx.importAbort=null;for(const item of sources.values())revoked.push(item.url);sources.clear();p=m.newProject();}
   else elements.cancelImport.click();
   await job;
   assert.equal(ctx.importAbort,null);
   if(clear){assert.equal(p.clips.length,0);assert.equal(sources.size,0);}
   else if(collision){
     assert.equal(p.clips.length,1);assert.equal(p.clips[0].id,'oldclip');assert.equal(sources.size,1);
     assert.equal(sources.get('old').url,'url:old');assert.match(messages.at(-1),/Existing project unchanged/);
     assert.equal(revoked.includes('url:first.mp4'),false);
   }else{
     assert.equal(p.clips.length,2);assert.equal(p.clips[0].id,'oldclip');assert.equal(p.clips[1].source.name,'first.mp4');
     assert.equal(sources.size,2);assert.match(messages.at(-1),/Import cancelled. 1 clip/);
   }
   assert.ok(revoked.includes('url:second.mp4'));
   assert.equal(revoked.includes('url:third.mp4'),false);
 }
 await simulate(false);await simulate(true);await simulate(false,true);
});
test('source lifecycle is tied to retained history and manual clear retains current project',()=>{
 const html=file('video-studio.html'),script=file('video-studio.mjs');
 assert.match(script,/appendHistory\(history,cursor,next\)\);pruneSources\(\)/);
 assert.match(script,/unreferencedSourceIds\(history,sources.keys\(\)\)/);
 assert.match(script,/history=\[project\(\)\];cursor=0;pruneSources\(\);sync\(\)/);
 assert.match(html,/id="clearHistory"[^>]*disabled/);
 assert.match(html,/id="import-panel" hidden/);
 assert.doesNotMatch(script,/LIMITS\.(files|clips)/);
 assert.match(script,/if\(sources.has\(id\)\)throw new Error\('Source ID collision/);
 assert.match(script,/loadVideo\(probe,url,controller.signal,\$\('cancelImport'\)\?null:12000\)/);
});
test('project preview advances only in current run, stops at end or stale transition, and scrubs source offsets',async()=>{
 const {runInNewContext}=await import('node:vm');
 const m=await import('../../web/video-editor-core.mjs'),script=file('video-studio.mjs');
 const preview=script.slice(script.indexOf('function finishClip(){'),script.indexOf('function exportSupport(){'));
 const playback=script.slice(script.indexOf('async function playCurrent(run=null){'),script.indexOf("$('seek').oninput="));
 const p={clips:[
   {id:'a',source:{duration:10},start:2,end:5},
   {id:'b',source:{duration:8},start:1,end:4}
 ]},timeline=m.buildTimeline(p);
 const calls=[],messages=[],elements={play:{},playProject:{},projectSeek:{value:'0'},projectTime:{}};
 for(const id of ['playProject','projectSeek'])elements[id].addEventListener=function(event,fn){this[event]=fn;};
 let deferred=null;
 const ctx={
   $:id=>elements[id], project:()=>p, timeline:()=>timeline,
   locateTimelineTime:m.locateTimelineTime,current:()=>p.clips.find(c=>c.id===ctx.selected),
   selected:'a',busy:()=>false,loading:false,previewReady:true,document:{hidden:false},
   sequenceRun:null,sequenceCompleted:false,playNonce:0,previewAbort:new AbortController(),frame:0,
   player:{currentTime:2,paused:true,ended:false,pause(){this.paused=true;},async play(){this.paused=false;calls.push('play:'+ctx.selected);}},
   previewStop(keep=false){if(keep!==true)ctx.sequenceRun=null;ctx.sequenceCompleted=false;ctx.playNonce++;ctx.player.pause();},
   syncProjectTransport(){},updateClock(){},status(s){messages.push(s);},paint:()=>true,
   requestAnimationFrame:()=>1,seekVideo:async(_,t)=>{ctx.player.currentTime=t;},
   choose:async(id,{time,run}={})=>{
     if(!run)ctx.previewStop();
     ctx.selected=id;ctx.player.currentTime=time;ctx.player.ended=false;
     ctx.previewAbort=new AbortController();calls.push('choose:'+id+':'+time);
     if(deferred)await deferred;
     return true;
   },stamp:String
 };
 runInNewContext(preview+'\n'+playback,ctx);
 const settle=()=>new Promise(resolve=>setImmediate(resolve));
 elements.playProject.click();await settle();
 assert.deepEqual(calls,['choose:a:2','play:a']);
 assert.ok(ctx.sequenceRun);
 ctx.player.currentTime=5;ctx.finishClip();await settle();
 assert.deepEqual(calls,['choose:a:2','play:a','choose:b:1','play:b']);
 ctx.player.currentTime=3.999;ctx.player.ended=true;ctx.finishClip();await settle();
 assert.equal(ctx.sequenceRun,null);assert.equal(ctx.sequenceCompleted,true);assert.equal(messages.at(-1),'Project preview finished.');
 // A queued native ended event after the animation-frame completion must not reset the project clock.
 ctx.finishClip();assert.equal(ctx.sequenceCompleted,true);
 elements.projectSeek.value='4';elements.projectSeek.change();await settle();
 assert.equal(ctx.selected,'b');assert.equal(ctx.player.currentTime,2);assert.equal(ctx.sequenceCompleted,false);
 // Stop while a new clip is opening: a late decode must not start playback.
 let release;deferred=new Promise(resolve=>release=resolve);
 elements.playProject.click();await settle();
 const count=calls.filter(x=>x.startsWith('play:')).length;
 elements.playProject.click();release();await settle();
 assert.equal(ctx.sequenceRun,null);assert.equal(calls.filter(x=>x.startsWith('play:')).length,count);
 // Early truncated source must stop, never skip to next clip.
 deferred=null;elements.playProject.click();await settle();
 ctx.player.currentTime=3;ctx.player.ended=true;ctx.finishClip();await settle();
 assert.equal(ctx.sequenceRun,null);assert.match(messages.at(-1),/ended before/);
});
test('project transport remains separate from clip inspector and edited export gate',()=>{
 const html=file('video-studio.html'),script=file('video-studio.mjs');
 assert.match(html,/id="projectTransport"[^>]*hidden/);
 assert.match(html,/id="projectSeek" aria-label="Seek through entire project"[^>]*step="any"/);
 assert.match(script,/if\(sequenceRun\)previewStop\(\);\s*discardResult/);
 assert.match(script,/if\(sequenceRun!==run\)return;/);
 assert.match(script,/if\(p!==timelineOwner\)\{timelineCache=buildTimeline\(p\)/);
 assert.match(script,/plan:exportPlan\(p\)/);
});

test('project transport displays exact completed offset even when media ends slightly early, and resets on stop',async()=>{
 const {runInNewContext}=await import('node:vm');
 const m=await import('../../web/video-editor-core.mjs'),script=file('video-studio.mjs');
 const t=m.buildTimeline({clips:[{id:'a',source:{duration:3.003},start:0,end:3.003}]});
 const elements={projectTransport:{},projectSeek:{},playProject:{},projectTime:{},play:{}};
 const ctx={$:id=>elements[id],timeline:()=>t,timelineTimeForClip:m.timelineTimeForClip,selected:'a',
   player:{currentTime:2.999,pause(){}},sequenceCompleted:true,sequenceRun:null,playNonce:0,
   frame:0,cancelAnimationFrame(){},busy:()=>false,loading:false,stamp:s=>String(Math.floor(s))};
 runInNewContext(script.slice(script.indexOf('function syncProjectTransport(){'),script.indexOf('function updateClock(){')),ctx);
 ctx.syncProjectTransport();assert.equal(elements.projectSeek.value,'3.003');assert.equal(elements.projectTime.textContent,'3 / 3');
 ctx.previewStop();assert.equal(ctx.sequenceCompleted,false);assert.equal(elements.projectSeek.value,'2.999');
});

test('project ratio controls use the same validated project state and frame fit for preview and export',async()=>{
 const {runInNewContext}=await import('node:vm'),m=await import('../../web/video-editor-core.mjs');
 const html=file('video-studio.html'),script=file('video-studio.mjs'),css=file('video-studio.css');
 assert.match(html,/id="projectAspect" aria-describedby="frameHint" disabled/);
 for(const v of ['source','16:9','9:16','1:1','4:5'])assert.ok(html.includes('value="'+v+'"'));
 assert.match(css,/\.frame-control select\s*\{[^}]*min-height:44px/);
 assert.match(script,/projectFrameSize\(project\(\),c,/);
 assert.match(script,/fitFrame\(video.videoWidth,video.videoHeight,dest.width,dest.height\)/);
 const c={id:'c1',source:{id:'s1',type:'video/mp4',name:'sample',size:100,duration:2,width:320,height:180}};
 let p={clips:[c]},busy=false,committed=0,stopped=0,synced=0;
 const control={value:'9:16',addEventListener(event,handler){this[event]=handler;}};
 const content=script.slice(script.indexOf("$('projectAspect')?.addEventListener"),script.indexOf("$('trim').onclick"));
 const ctx={$:()=>control,project:()=>p,busy:()=>busy,loading:false,setProjectAspect:m.setProjectAspect,
   previewStop(){stopped++;},commit(next){p=next;committed++;},sync(){synced++;},status(){},errorText:e=>e.message};
 runInNewContext(content,ctx);control.change();assert.equal(p.aspect,'9:16');assert.equal(committed,1);assert.equal(stopped,1);
 control.change();assert.equal(committed,1);busy=true;control.value='1:1';control.change();assert.equal(committed,1);
 busy=false;control.value='bad';control.change();assert.equal(synced,1);assert.equal(p.aspect,'9:16');
 control.value='source';control.change();assert.equal(p.aspect,undefined);assert.equal(committed,2);
 runInNewContext(content,{...ctx,$:()=>null}); // older cached markup
});
