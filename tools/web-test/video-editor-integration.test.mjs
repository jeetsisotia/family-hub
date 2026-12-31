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
 for(const asset of ['video-studio.html','video-studio.css','video-editor-core.mjs','video-studio.mjs','video-auto-edit.mjs','video-auto-edit-sampler.mjs','video-auto-edit-apply.mjs','video-draft.mjs','video-draft-fingerprint.mjs','video-grade-advanced.mjs'])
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
 assert.match(script,/drawFrame\(video,out,clip\)/);assert.match(script,/drawFrame\(activeVideo,out,clip\)/);assert.match(script,/TONE_KEYS.some\(k=>clip.grade\[k\]\)/);
 assert.match(script,/\$\('tone'\).disabled=.*!canTone/);
 assert.match(script,/TONE_KEYS.some\(k=>clip.grade\[k\]\)\)\?480:editorCore.restorationPreviewEdge/);
 assert.doesNotMatch(html,/Export with these adjustments is not yet available/);assert.match(html,/Every picture is drawn one by one, so saving can take longer/);
 // Light is only rendered exactly, and the message speaks of light, not of speed.
 assert.match(script,/if\(plan\.light95&&!plan\.offline52\)throw new Error\('Keep this page open and visible to save light changes/);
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
 assert.match(html,/<main class="workspace"[^>]*>\s*<div class="editing-column">[\s\S]*?<section class="viewer"[\s\S]*?<section class="timeline"[\s\S]*?<\/section>\s*<\/div>\s*<section class="controls"/);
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
 assert.doesNotMatch(script,/\bLIMITS\.(fileBytes|bytes)/);
 const videoImport=script.slice(script.indexOf("$('files').onchange=async()=>{"),script.indexOf('async function playCurrent'));
 const audioImport=script.slice(script.indexOf('async function importIndependentAudio'),script.indexOf('async function showAudioWaveform'));
 assert.doesNotMatch(videoImport+audioImport,/\.arrayBuffer\(/);
 const waveform=script.slice(script.indexOf('async function showAudioWaveform'),script.indexOf('function initAudioUI'));
 assert.ok(waveform.indexOf('src.file.size>limits.bytes')<waveform.indexOf('src.file.arrayBuffer()'));
 assert.ok(waveform.indexOf('target.source.duration>limits.seconds')<waveform.indexOf('src.file.arrayBuffer()'));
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
     unload(){},validateFileSize:m.validateFileSize,mediaFileType:m.mediaFileType,validateSource:m.validateSource,addClip:m.addClip,editorCore:m,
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
 assert.match(script,/exportQueue51\.pins\(\)/);
 assert.match(script,/history=\[project\(\)\];cursor=0;pruneSources\(\);sync\(\)/);
 assert.match(html,/id="clearHistory"[^>]*disabled/);
 assert.match(html,/id="import-panel" hidden/);
 assert.doesNotMatch(script,/LIMITS\.(files|clips)/);
 assert.match(script,/if\(sources.has\(id\)\)throw new Error\('Source ID collision/);
 // With a Cancel button no deadline ends an import: the last try has none.
 assert.match(script,/for\(const limit of \$\('cancelImport'\)\?\[8000,12000,null\]:\[12000\]\)\{\s*try\{await loadVideo\(probe,url,controller\.signal,limit\);break;\}/);
 assert.match(script,/if\(controller\.signal\.aborted\|\|limit===null\|\|/);
});
test('project preview advances only in current run, stops at end or stale transition, and scrubs source offsets',async()=>{
 const {runInNewContext}=await import('node:vm');
 const m=await import('../../web/video-editor-core.mjs'),script=file('video-studio.mjs');
 const preview=script.slice(script.indexOf('function applyPreviewRate(rate){'),script.indexOf('function exportSupport(){'));
 const playback=script.slice(script.indexOf('async function playCurrent(run=null){'),script.indexOf("$('seek').oninput="));
 const p={clips:[
   {id:'a',source:{duration:10},start:2,end:5,speed:.5},
   {id:'b',source:{duration:8},start:1,end:4,speed:2}
 ]},timeline=m.buildTimeline(p);
 const calls=[],messages=[],elements={play:{},playProject:{},projectSeek:{value:'0'},projectTime:{}};
 for(const id of ['playProject','projectSeek'])elements[id].addEventListener=function(event,fn){this[event]=fn;};
 let deferred=null;
 const ctx={setButtonText88:(el,text)=>{el.textContent=text;},
   $:id=>elements[id], project:()=>p, timeline:()=>timeline,
   locateTimelineTime:m.locateTimelineTime,clipSpeed:m.clipSpeed,current:()=>p.clips.find(c=>c.id===ctx.selected),
   selected:'a',busy:()=>false,loading:false,previewReady:true,document:{hidden:false},
   sequenceRun:null,sequenceCompleted:false,playNonce:0,previewAbort:new AbortController(),frame:0,
   player:{currentTime:2,playbackRate:1,preservesPitch:false,paused:true,ended:false,pause(){this.paused=true;},async play(){this.paused=false;calls.push('play:'+ctx.selected);}},
   previewStop(keep=false){if(keep!==true)ctx.sequenceRun=null;ctx.sequenceCompleted=false;ctx.playNonce++;ctx.player.pause();},
   syncProjectTransport(){},updateClock(){},status(s){messages.push(s);},errorText:e=>e.message,paint:()=>true,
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
 assert.deepEqual(calls,['choose:a:2','play:a']);assert.equal(ctx.player.playbackRate,.5);assert.equal(ctx.player.preservesPitch,true);
 assert.ok(ctx.sequenceRun);
 ctx.player.currentTime=5;ctx.finishClip();await settle();
 assert.deepEqual(calls,['choose:a:2','play:a','choose:b:1','play:b']);assert.equal(ctx.player.playbackRate,2);
 ctx.player.currentTime=3.999;ctx.player.ended=true;ctx.finishClip();await settle();
 assert.equal(ctx.sequenceRun,null);assert.equal(ctx.sequenceCompleted,true);assert.equal(messages.at(-1),'Project preview finished.');
 // A queued native ended event after the animation-frame completion must not reset the project clock.
 ctx.finishClip();assert.equal(ctx.sequenceCompleted,true);
 elements.projectSeek.value='6.5';elements.projectSeek.change();await settle();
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
 // Advanced colours play like every other clip.
 p.clips[0].advancedGrade={texture:20};ctx.selected='a';ctx.player.paused=true;ctx.player.ended=false;ctx.player.currentTime=0;
 assert.equal(await ctx.playCurrent(),true);assert.equal(ctx.player.paused,false);ctx.previewStop();
});
test('project transport remains separate from clip inspector and edited export gate',()=>{
 const html=file('video-studio.html'),script=file('video-studio.mjs');
 assert.match(html,/id="projectTransport"[^>]*hidden/);
 assert.match(html,/id="projectSeek" aria-label="Seek through entire project"[^>]*step="any"/);
 assert.match(script,/if\(sequenceRun\)previewStop\(\);\s*discardResult/);
 assert.match(script,/if\(sequenceRun!==run\)return;/);
 assert.match(script,/if\(p!==timelineOwner\)\{timelineCache=buildTimeline\(p\)/);
 assert.match(script,/plan:optimize\(exportPlan\(p\)\)/);
});

test('project transport displays exact completed offset even when media ends slightly early, and resets on stop',async()=>{
 const {runInNewContext}=await import('node:vm');
 const m=await import('../../web/video-editor-core.mjs'),script=file('video-studio.mjs');
 const t=m.buildTimeline({clips:[{id:'a',source:{duration:3.003},start:0,end:3.003}]});
 const elements={projectTransport:{},projectSeek:{},playProject:{},projectTime:{},play:{}};
 const ctx={setButtonText88:(el,text)=>{el.textContent=text;},$:id=>elements[id],project:()=>({clips:[]}),timeline:()=>t,timelineTimeForClip:m.timelineTimeForClip,selected:'a',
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
 assert.match(script,/projectFrameSize\(p,c,/);
 assert.match(script,/clipFit93\(clip,video.videoWidth,video.videoHeight,dest.width,dest.height\)/);
 const c={id:'c1',source:{id:'s1',type:'video/mp4',name:'sample',size:100,duration:2,width:320,height:180}};
 let p={clips:[c]},busy=false,committed=0,stopped=0,synced=0;
 const control={value:'9:16',addEventListener(event,handler){this[event]=handler;}};
 const content=script.slice(script.indexOf("$('projectAspect')?.addEventListener"),script.indexOf("$('clipSpeed')?.addEventListener"));
 const ctx={$:()=>control,project:()=>p,busy:()=>busy,loading:false,setProjectAspect:m.setProjectAspect,
   previewStop(){stopped++;},commit(next){p=next;committed++;},sync(){synced++;},status(){},errorText:e=>e.message};
 runInNewContext(content,ctx);control.change();assert.equal(p.aspect,'9:16');assert.equal(committed,1);assert.equal(stopped,1);
 control.change();assert.equal(committed,1);busy=true;control.value='1:1';control.change();assert.equal(committed,1);
 busy=false;control.value='bad';control.change();assert.equal(synced,1);assert.equal(p.aspect,'9:16');
 control.value='source';control.change();assert.equal(p.aspect,undefined);assert.equal(committed,2);
 runInNewContext(content,{...ctx,$:()=>null}); // older cached markup
});

test('recorder accepts verified advancing frames and rejects incomplete or interrupted output without exposing partial bytes',async()=>{
 const {runInNewContext}=await import('node:vm');
 const m=await import('../../web/video-editor-core.mjs'),script=file('video-studio.mjs');
 const code=script.slice(script.indexOf('const RECORD_END_EPSILON='),script.indexOf('function showResult('));
 const source={id:'src',width:320,height:180,duration:4};
 const plan={clip:{source,start:1,end:3,volume:1},width:320,height:180,duration:2};
 async function simulate(mode){
   const multi=mode.startsWith('sequence '),speedTest=mode.startsWith('speed '),mixed=mode==='sequence speed',mixedAudio=mode.startsWith('sequence mixed'),nativeAudio=mode==='sequence mixed native'||mode==='sequence mixed processing';
   const speed=(mode==='speed slow'||mixed||mode==='speed slow gap') ? .5 : speedTest ? 2 : 1;
   const first={...plan.clip,id:'first',...(speed===1?{}:{speed})},firstDuration=2/speed;
   const secondSpeed=mixed?2:1,secondDuration=2/secondSpeed;
   const renderDuration=firstDuration+(multi?secondDuration:0);
   const events=[],progress=[],urls=[],controller=new AbortController(),gains=[];
   class Video extends EventTarget{
     constructor(){super();this.currentTime=0;this.duration=4;this.videoWidth=320;this.videoHeight=180;this.readyState=4;this.paused=true;this.ended=false;this.seeking=false;this.rate=1;if(mode!=='speed no pitch'&&mode!=='speed prefixed pitch')Object.defineProperty(this,'preservesPitch',{get:()=>this.pitch??false,set:v=>{if(mode!=='speed ignored pitch')this.pitch=v;}});if(mode==='speed prefixed pitch')this.webkitPreservesPitch=false;}
     get playbackRate(){return this.rate;}
     set playbackRate(v){if(mode!=='speed wrong rate')this.rate=v;}
     pause(){this.paused=true;}
     async play(){
       if(mode==='startup delay'){events.push('waiting for playback');assert.equal(recorder.state,'inactive');await new Promise(resolve=>setImmediate(resolve));assert.equal(recorder.state,'inactive');}
       this.paused=false;active=this;frames=0;events.push(this===input?'play first':'play second');if(mode==='speed play reset')this.rate=1;
       if(mode==='startup missed prefix')this.currentTime+=.12;
     }
   }
   const input=new Video(),second=new Video(),probe=new Video();if(mode==='missing output audio')probe.audioTracks=[];let videoCount=0,draws=0,frames=0,recorder,active=input;
   const track=kind=>({kind,readyState:'live',stop(){this.readyState='ended';events.push('stop:'+kind);}});
   const vt=track('video'),at=track('audio'),all=[vt];if(mode==='60 track capped')vt.getSettings=()=>({frameRate:30});
   const stream={getVideoTracks:()=>[vt],getTracks:()=>all,addTrack(t){all.push(t);}};
   const dest={stream:{getAudioTracks:()=>[at],getTracks:()=>[at]}};
   const node=()=>({connect(){},disconnect(){events.push('disconnect');}});
   class Audio{
     constructor(){this.state='suspended';this.currentTime=0;}
     async resume(){this.state='running';}
     async close(){this.state='closed';events.push('audio closed');}
     createMediaElementSource(){return node();}
     createGain(){const gain={...node(),gain:{value:1,setValueAtTime(value,time){events.push(['native set',value,time]);},linearRampToValueAtTime(value,time){events.push(['native ramp',value,time]);}}};gains.push(gain);return gain;}
     createDynamicsCompressor(){events.push('compressor');return {...node(),threshold:{value:0},knee:{value:0},ratio:{value:0},attack:{value:0},release:{value:0}};}
     createMediaStreamDestination(){return dest;}
     createBufferSource(){return {...node(),start(_time,offset,duration){events.push('mixed start '+offset+' '+duration);},stop(){events.push('mixed stop');}};}
   }
   let audio;
   class Recorder extends EventTarget{
     constructor(){super();recorder=this;this.state='inactive';this.mimeType=mode==='format mismatch'?'video/webm':'video/mp4';}
     start(){this.state='recording';events.push('started');}
     pause(){this.state='paused';events.push('pause encoder');queueMicrotask(()=>{
       if(mode==='sequence cancel pause'){controller.abort();return;}
       if(mode==='sequence stop pause'){this.stop();return;}
       if(mode==='sequence buffer pause')this.ondataavailable?.({data:{size:m.LIMITS.recordingBytes+1}});
       this.dispatchEvent(new Event('pause'));
     });}
     resume(){if(mode==='sequence resume failed')throw new Error('Resume failed');this.state='recording';events.push('resume encoder');queueMicrotask(()=>this.dispatchEvent(new Event('resume')));}
     stop(){
       if(this.state==='inactive')return;
       this.state='inactive';events.push('recorder stopped');
       queueMicrotask(()=>{this.ondataavailable?.({data:mode==='oversize'?{size:m.LIMITS.recordingBytes+1}:new Blob(['video'],{type:this.mimeType})});this.onstop?.();this.dispatchEvent(new Event('stop'));});
     }
   }
   const ctx={
     document:{createElement(tag){if(tag==='video'){const n=videoCount++;return n===0?input:multi&&n===1?second:probe;}return {captureStream:()=>stream};}},
     window:{AudioContext:class extends Audio{constructor(){super();audio=this;}}},
     MediaRecorder:Recorder,sources:new Map([['src',{url:'input'}],...(mode==='sequence missing second'?[]:[['src2',{url:'second'}]])]),Blob,
     LIMITS:m.LIMITS,advanceRecordingBytes:m.advanceRecordingBytes,clipSpeed:m.clipSpeed,editorCore:m,
     recordedFrameTimes88:async()=>[],verifyRecordedFrames88(){if(mode==='lost pictures')throw Error('The recording lost pictures. No file was saved.');},
     verifyContainer55:async(_blob,{format})=>{if(mode==='invalid container')throw Error('Export verification: invalid container.');assert.equal(format,'mp4');return {format,videoCodec:'avc1',audioCodec:'mp4a'};},
     URL:{createObjectURL(){urls.push('blob:probe');return 'blob:probe';},revokeObjectURL(url){events.push('revoked:'+url);}},
     async loadVideo(v){
       if(v===input){if(mode==='short metadata')v.duration=2.8;if(mode==='dimensions')v.videoWidth=180;}
       else if(v===second){events.push('load second');assert.equal(recorder.state,'paused');assert.ok(events.includes('unload input'));v.videoWidth=180;v.videoHeight=320;if(mode==='sequence short second')v.duration=2.8;if(mode==='sequence cancel load')controller.abort();}
       else{v.duration=mode==='nonfinite output duration'?NaN:mode==='bad output duration'?1:mode==='speed output wrong duration'?2:renderDuration;}
     },
     async seekVideo(v,time){
       v.currentTime=mode==='wrong seek'&&v===input?time+.04:time;
       if(mode==='preflight missing data'&&v===input)v.readyState=2;
       if((mode==='undecoded output'||mode==='undecoded ending'&&time>0)&&v===probe)v.readyState=1;
     },
     async drawableDecoder86(v){assert.ok(v===input||v===second);return true;},
     async waitForDrawablePreview85(v,from,time){events.push('drawable witness');assert.equal(from.width,v===second?180:320);if(v===input)assert.equal(time,1);assert.ok(v===input||v===second);},
     async waitFor(v){if(mode==='preflight missing data')throw new Error('Video did not become ready.');v.readyState=4;},
     drawFrame(_video,_out,_clip,transition){draws++;if(transition)events.push('transition drawn');return !(mode==='no initial draw'&&draws===1)&&!(mode==='no later draw'&&draws===3);},
     prepareDissolveFrames:async(previous,incoming)=>{assert.equal(previous.id,'first');assert.equal(incoming.visualEffects.dissolve,1);events.push('transition prepared');return {duration:1,frames:[{close(){events.push('transition closed');}}]};},
     unload(v){events.push(v===input?'unload input':v===second?'unload second':'unload probe');v.pause();},
     signalCheck(s){if(s.aborted)throw new Error('cancelled');},aborted:()=>new Error('cancelled'),
     setTimeout,clearTimeout,performance,cancelAnimationFrame:clearImmediate,
     requestAnimationFrame(fn){return setImmediate(()=>{
       frames++;
       active.currentTime=Math.min(3,active.currentTime+(mode==='clock drift frames'?.026:.1)*active.playbackRate);
       if(mixedAudio)audio.currentTime+=mode==='sequence mixed drift'?.5:.1;
       if(frames===4){
         if(mode==='sequence early second'&&active===second){active.ended=true;active.dispatchEvent(new Event('ended'));}
         if(mode==='early end'){input.ended=true;input.dispatchEvent(new Event('ended'));}
         if(mode==='gap')input.currentTime+=.4;
         if(mode==='speed slow gap')input.currentTime+=.1;
         if(mode==='speed fast valid gap')input.currentTime+=.2;
         if(mode==='speed fast gap')input.currentTime+=.4;
         if(mode==='speed rate change'){input.rate=1;input.dispatchEvent(new Event('ratechange'));}
         if(mode==='speed rate drift')input.rate=1;
         if(mode==='speed pitch drift')input.pitch=false;
         if(mode==='backwards')input.currentTime=1.1;
         if(mode==='waiting')input.dispatchEvent(new Event('waiting'));
         if(mode==='not decoded')input.readyState=1;
         if(mode==='seek during playback')input.seeking=true;
         if(mode==='audio suspended')audio.state='suspended';
         if(mode==='track ended')vt.readyState='ended';
         if(mode==='early recorder stop')recorder.stop();
         if(mode==='cancel')controller.abort();
       }
       if(frames===20){
         if(mode==='near-end')input.currentTime=2.997;
         if(mode==='near-end'||mode==='ended event'){input.ended=true;input.paused=true;input.dispatchEvent(new Event('ended'));}
       }
       fn();
     });}
   };
   runInNewContext(script.slice(script.indexOf('function trackProcessingNodes('),script.indexOf('let audioStripState=')),ctx);
   runInNewContext(code,ctx);
   if(mixedAudio)ctx.prepareExportAudio=async()=>{if(nativeAudio)throw Error('Native clips should not enter the offline decoder');return {duration:renderDuration};};
   let result,error;try{
     const sink=p=>progress.push(p);
     if(multi||speedTest){
       const seg=(clip,rate,start,end)=>({clip,speed:rate,sourceStart:clip.start,sourceEnd:clip.end,projectStart:start,projectEnd:end});
       const segments=[seg(first,speed,0,firstDuration)];
       if(multi){const next={...plan.clip,source:{...source,id:'src2',width:180,height:320},volume:.25,...(mixed?{speed:secondSpeed}:{}),...(mode==='sequence transition'?{visualEffects:{fadeIn:0,fadeOut:0,dissolve:1}}:{})};
         segments.push(seg(next,secondSpeed,firstDuration,renderDuration));}
       if(mode==='speed wrong span')segments[0].projectEnd=2;
       if(mode==='speed wrong segment rate')segments[0].speed=1;
       if(mode==='speed wrong source span')segments[0].sourceEnd=2.5;
       result=await ctx.recordSequence({...plan,duration:renderDuration,segments,...(nativeAudio?{audioMix:[{id:'first',nativeClip:true,start:1,end:3,offset:0,speed:1,volume:.8,audio:{muted:false,fadeIn:1,fadeOut:0,keyframes:[{time:1,gain:.2},{time:3,gain:1}],...(mode==='sequence mixed processing'?{normalization:2,compress:true}:{})}}],headroom:2}:mixedAudio?{audioMix:[{id:'independent'}]}:{})},'video/mp4',controller.signal,sink);
     }else result=await ctx.recordClip({...plan,...(mode.startsWith('60 ')?{export51:true,fps:60}:{}),...(mode==='queue byte cap'?{recordingByteLimit:4}:{})},'video/mp4',controller.signal,sink);
   }catch(e){error=e;}
   assert.ok(events.includes('audio closed'),mode+' closes audio');
   if(!['speed wrong span','speed wrong segment rate','speed wrong source span'].includes(mode))assert.ok(events.includes('unload input'),mode+' unloads video');
   if(events.includes('started'))assert.equal(vt.readyState,'ended',mode+' stops track');
   if(urls.length)assert.ok(events.includes('revoked:blob:probe'),mode+' revokes temporary URL');
   return {result,error,events,progress,draws,gains:gains.map(g=>g.gain.value),rates:[input.playbackRate,second.playbackRate]};
 }
 const mixedResult=await simulate('sequence mixed valid');assert.ifError(mixedResult.error);assert.equal(mixedResult.result.blob.size,5);
 assert.deepEqual(mixedResult.events.filter(e=>e.startsWith('mixed ')),['mixed start 0 2','mixed stop','mixed start 2 2','mixed stop']);
 assert.deepEqual(mixedResult.gains,[0,0]);
 const transition=await simulate('sequence transition');assert.ifError(transition.error);assert.ok(transition.events.includes('transition prepared'));assert.ok(transition.events.includes('transition drawn'));assert.equal(transition.events.filter(x=>x==='transition closed').length,1);
 const processed=await simulate('sequence mixed processing');assert.ifError(processed.error);assert.equal(processed.events.filter(x=>x==='compressor').length,2);assert.ok(processed.gains.includes(2));
 const native=await simulate('sequence mixed native');assert.ifError(native.error);assert.equal(native.result.blob.size,5);
 assert.ok(native.events.some(e=>Array.isArray(e)&&e[0]==='native ramp'&&e[1]===.4));assert.ok(native.events.some(e=>Array.isArray(e)&&e[0]==='native set'&&e[1]===.2));
 assert.match((await simulate('sequence mixed drift')).error.message,/clocks diverged/);
 for(const mode of ['valid','near-end','ended event']){
   const {result,error,progress}=await simulate(mode);assert.ifError(error);assert.equal(result.blob.size,5);assert.equal(progress.at(-1),1);
 }
 for(const [mode,expected] of [
   ['short metadata',/metadata changed/],['dimensions',/metadata changed/],['wrong seek',/first trimmed frame/],
   ['preflight missing data',/did not become ready/],['no initial draw',/first trimmed frame/],
   ['no later draw',/could not be rendered/],['early end',/ended before/],['gap',/time jumped/],
   ['backwards',/time jumped/],['waiting',/interrupted/],['not decoded',/interrupted/],
   ['seek during playback',/time jumped/],['audio suspended',/recording was interrupted/],
   ['track ended',/recording was interrupted/],['early recorder stop',/interrupted|stopped before/],['cancel',/cancelled/],
   ['format mismatch',/Unexpected recording format/],['invalid container',/Export verification/],['lost pictures',/lost pictures/],['60 target too slow',/could not sustain/],['60 track capped',/does not support the 60 FPS/],['queue byte cap',/available queue recording buffer/],['oversize',/temporary recording buffer/],['bad output duration',/duration or dimensions/],['nonfinite output duration',/duration or dimensions/],['undecoded output',/could not be decoded/],['undecoded ending',/ending could not be decoded/],['missing output audio',/audio stream could not be verified/]
 ]){
   const {result,error}=await simulate(mode);assert.equal(result,undefined,mode);assert.match(String(error?.message),expected,mode);
  // W88: only a finished recording that fails its read-back may be replaced by the exact render.
  if(['invalid container','lost pictures','undecoded output','nonfinite output duration'].includes(mode)){assert.equal(error.realtimeTiming,true,mode);assert.match(error.message,/No file was saved/,mode);}
  if(['invalid container','lost pictures'].includes(mode))assert.equal(error.unverified88,true);
  if(['waiting','not decoded'].includes(mode))assert.equal(error.realtimeTiming,true,mode);
  if(['cancel','format mismatch','oversize','track ended'].includes(mode))assert.notEqual(error.realtimeTiming,true,mode);
 }
 const delayed=await simulate('startup delay');assert.ifError(delayed.error);assert.ok(delayed.events.indexOf('started')>delayed.events.indexOf('play first'),'capture starts after the asynchronous playback startup');
 const missed=await simulate('startup missed prefix');assert.equal(missed.result,undefined);assert.match(missed.error.message,/advanced before capture/);assert.ok(!missed.events.includes('started'));
 const irregular=await simulate('clock drift frames');assert.ifError(irregular.error);assert.ok(irregular.draws>=57&&irregular.draws<=61,'30 FPS must not accumulate drift at 26 ms sample intervals: '+irregular.draws);
 const success=await simulate('sequence valid');assert.ifError(success.error);assert.equal(success.result.duration,4);
 assert.deepEqual(success.gains,[1,.25]);assert.equal(success.events.filter(e=>e==='started').length,1);
 assert.equal(success.events.filter(e=>e==='recorder stopped').length,1);
 const order=['play first','started','pause encoder','unload input','load second','play second','resume encoder','recorder stopped','unload second'];
 assert.ok(order.every((e,i)=>i===0||success.events.indexOf(e)>success.events.indexOf(order[i-1])),JSON.stringify(success.events));
 assert.equal(success.progress.at(-1),1);assert.ok(success.progress.every((v,i)=>i===0||v>=success.progress[i-1]));
 for(const [mode,duration,rate] of [['speed slow',4,.5],['speed fast',1,2],['speed fast valid gap',1,2],['speed prefixed pitch',1,2],['sequence speed',5,.5]]){
   const r=await simulate(mode);assert.ifError(r.error);assert.equal(r.result.duration,duration);
   assert.equal(r.rates[0],rate);assert.equal(r.progress.at(-1),1);
   assert.ok(r.progress.every((v,i)=>v<=1&&(i===0||v>=r.progress[i-1])));
   assert.ok(Math.abs(r.progress[0]-.1/duration)<1e-8,mode+' advances by project time');
   if(mode==='sequence speed'){assert.equal(r.rates[1],2);assert.ok(r.progress.includes(.8));assert.deepEqual(r.gains,[1,.25]);}
 }
 for(const [mode,re] of [['speed wrong rate',/Playback speed changed/],['speed play reset',/Playback speed changed/],
   ['speed rate change',/Playback speed changed/],['speed rate drift',/Playback speed changed/],
   ['speed no pitch',/Pitch preservation/],['speed ignored pitch',/Pitch preservation/],['speed pitch drift',/Pitch preservation/],
   ['speed slow gap',/time jumped/],['speed fast gap',/time jumped/],['speed wrong span',/Invalid render segment/],
   ['speed wrong segment rate',/Invalid render segment/],['speed wrong source span',/Invalid render segment/],
   ['speed output wrong duration',/duration or dimensions/]]){
   const r=await simulate(mode);assert.equal(r.result,undefined,mode);assert.match(String(r.error?.message),re,mode);
 }
 for(const [mode,re] of [['sequence missing second',/Source missing/],['sequence short second',/metadata changed/],
   ['sequence early second',/ended before/],['sequence cancel pause',/cancelled/],['sequence cancel load',/cancelled/],
   ['sequence stop pause',/stopped during/],['sequence buffer pause',/temporary recording buffer/],['sequence resume failed',/Resume failed/]]){
   const r=await simulate(mode);assert.equal(r.result,undefined,mode);assert.match(String(r.error?.message),re,mode);
   if(r.events.includes('load second'))assert.ok(r.events.includes('unload second'),mode);
 }

});

test('preview caches a fixed canvas per immutable project, including mixed tone clips',async()=>{
 const {runInNewContext}=await import('node:vm'),m=await import('../../web/video-editor-core.mjs'),script=file('video-studio.mjs');
 let p=m.addClip(m.addClip(m.newProject(),{id:'a',name:'landscape',type:'video/mp4',size:100,duration:2,width:1920,height:1080},'a'),{id:'b',name:'portrait',type:'video/mp4',size:100,duration:2,width:1080,height:1920},'b');
 const canvas={width:0,height:0};let draft=null;
 const ctx={project:()=>p,canvas,TONE_KEYS:m.TONE_KEYS,projectFrameSize:m.projectFrameSize,editorCore:m,previewFrameOwner:null,previewFrameSize:null,
  sliderLive108:()=>draft,previewLowEdge93:()=>960};
 runInNewContext(script.slice(script.indexOf('function resizePreview(c){'),script.indexOf('function paint(){')),ctx);
 ctx.resizePreview(p.clips[0]);assert.deepEqual(canvas,{width:960,height:540});
 ctx.resizePreview(p.clips[1]);assert.deepEqual(canvas,{width:960,height:540});
 const original=p;draft={advanced:false};ctx.resizePreview(p.clips[0]);assert.deepEqual(canvas,{width:480,height:270});
 draft={advanced:true};ctx.resizePreview(p.clips[0]);assert.deepEqual(canvas,{width:360,height:202});
 draft=null;ctx.resizePreview(p.clips[0]);assert.deepEqual(canvas,{width:960,height:540});assert.equal(p,original);
 p=m.editClip(p,'b',{grade:{exposure:10}});ctx.resizePreview(p.clips[0]);assert.deepEqual(canvas,{width:480,height:270});
 ctx.resizePreview(p.clips[1]);assert.deepEqual(canvas,{width:480,height:270});
 p=m.moveClip(p,'b',-1);ctx.resizePreview(p.clips[1]);assert.deepEqual(canvas,{width:270,height:480});
});

test('speed inspector rejects unsupported native playback without committing, and normal reset removes speed',async()=>{
 const {runInNewContext}=await import('node:vm'),m=await import('../../web/video-editor-core.mjs'),script=file('video-studio.mjs');
 let p=m.addClip(m.newProject(),{id:'s',name:'clip',type:'video/mp4',size:100,duration:4,width:320,height:180},'c'),commits=0,blocked=false,rate=1;
 const control={value:'0.5',addEventListener(event,fn){this[event]=fn;}};
 const player={preservesPitch:false,get playbackRate(){return rate;},set playbackRate(v){if(!blocked||v===1)rate=v;}};
 const body=script.slice(script.indexOf('function applyPreviewRate(rate){'),script.indexOf('function finishClip(){'))+script.slice(script.indexOf("$('clipSpeed')?.addEventListener"),script.indexOf("$('trim').onclick"));
 const messages=[],ctx={$:()=>control,current:()=>p.clips[0],project:()=>p,selected:'c',busy:()=>false,loading:false,previewReady:true,player,
   clipSpeed:m.clipSpeed,editClip:m.editClip,previewStop(){},commit(next){p=next;commits++;},sync(){},status(s){messages.push(s);},errorText:e=>e.message};
 runInNewContext(body,ctx);control.change();assert.equal(p.clips[0].speed,.5);assert.equal(commits,1);assert.equal(rate,.5);
 blocked=true;control.value='2';control.change();assert.equal(commits,1);assert.equal(p.clips[0].speed,.5);assert.match(messages.at(-1),/cannot preview/);
 control.value='1';control.change();assert.equal(commits,2);assert.equal(p.clips[0].speed,undefined);assert.equal(rate,1);assert.ok(m.originalCopyPlan(p));
 runInNewContext(body,{...ctx,$:()=>null});
});

test('Auto Edit markup is opt-in on stale HTML, seven modes, local limits, accessible progress and responsive draft cards',()=>{
 const html=file('video-studio.html'),script=file('video-studio.mjs'),css=file('video-studio.css');
 assert.match(html,/id="autoEditPanel"[^>]*hidden/);
 for(const mode of ['reels','story','post','vlog','cinematic','travel','custom'])assert.match(html,new RegExp('<option value="'+mode+'"'));
 assert.match(html,/id="autoEditTarget"[^>]*min="\.1" max="3600"/);
 assert.match(html,/id="autoEditStatus" role="status" aria-live="polite"/);
 assert.match(html,/id="autoEditProgress"[^>]*aria-label="Local video analysis progress"/);
 assert.match(html,/No uploads, face changes or semantic recognition/);
 assert.match(html,/Review proposed cut ranges, evidence scores and timing/);
 assert.match(html,/No automatic speed changes, effects or audio edits\. Existing export limitations still apply/);
 assert.match(css,/\.auto-edit-results\s*\{[^}]*minmax\(min\(100%,146px\),1fr\)/);
 assert.match(css,/\.auto-edit-review summary\s*\{[^}]*min-height:44px/);
 assert.match(css,/\.auto-edit-review summary:focus-visible\s*\{[^}]*outline:3px/);
 assert.match(css,/\.auto-edit-cuts li\s*\{[^}]*overflow-wrap:anywhere/);
 assert.match(script,/const busy=\(\)=>!!importAbort\|\|!!exportAbort\|\|!!analysisAbort/);
 for(const module of ['video-auto-edit.mjs','video-auto-edit-sampler.mjs','video-auto-edit-apply.mjs'])
  assert.match(script,new RegExp("import\\('\\./"+module.replaceAll('.','\\.')+"'\\)"));
 assert.match(script,/interruptAutoEdit\('Project discarded\.'\)/);
 assert.match(script,/visibilitychange[^\n]+interruptAutoEdit/);
});

async function autoEditHarness({missingMarkup=false,seedProject}={}){
 const {runInNewContext}=await import('node:vm'),m=await import('../../web/video-editor-core.mjs');
 const planner=await import('../../web/video-auto-edit.mjs'),apply=await import('../../web/video-auto-edit-apply.mjs');
 const script=file('video-studio.mjs'),src={id:'s1',name:'local.mp4',size:31,type:'video/mp4',duration:10,width:640,height:360};
 const initial=seedProject??m.addClip(m.newProject(),src,'c1'),fileRefs=new Map();
 for(const clip of initial.clips)if(!fileRefs.has(clip.source.id))
   fileRefs.set(clip.source.id,new File([new Uint8Array(clip.source.size)],clip.source.name,{type:clip.source.type}));
 const fileRef=fileRefs.get('s1');
 const ids=['autoEditPanel','autoEditMode','autoEditTarget','autoEditTargetLabel','autoEditAnalyze','autoEditCancel','autoEditProgress','autoEditProgressText','autoEditProgressRow','autoEditStatus','autoEditResults','autoEditDiscard','undo','redo','clear','export-panel','files','time'];
 const make=(tag='div')=>({
   tag,dataset:{},children:[],events:{},hidden:true,disabled:false,value:'',textContent:'',
   addEventListener(name,fn){this.events[name]=fn;},setAttribute(){},focus(){this.focused=true;},
   append(...children){this.children.push(...children);},replaceChildren(...children){this.children=children;},
   querySelectorAll(selector='button[data-auto-edit-apply]'){const key=selector.includes('review')?'autoEditReview':'autoEditApply';const walk=e=>e.children.flatMap(x=>[...(Object.hasOwn(x.dataset??{},key)?[x]:[]),...(x.children?walk(x):[])]);return walk(this);}
 });
 const elements=Object.fromEntries(ids.map(id=>[id,make()]));
 elements.autoEditMode.value='custom';elements.autoEditTarget.value='4';
 if(missingMarkup)delete elements.autoEditCancel;
 let generated=0,sampleCalls=0,commitCalls=0;
 const messages=[],document={hidden:false,createElement:make,createTextNode:text=>({...make('text'),textContent:text}),events:{},addEventListener(name,fn){this.events[name]=fn;}};
 let sample=async(captured,map,{signal,onProgress})=>{
   sampleCalls++;assert.equal(map.size,fileRefs.size);
   for(const [id,file] of fileRefs)assert.equal(map.get(id),file);
   assert.equal(signal.aborted,false);
   const total=captured.clips.length*2;onProgress({completed:0,total});onProgress({completed:total,total});
   const rgba=new Uint8ClampedArray([100,100,100,255,120,120,120,255,140,140,140,255,150,150,150,255]);
   return captured.clips.map(clip=>planner.analyzeClipFrames(clip,[.2,.8].map(fraction=>({
     time:clip.start+(clip.end-clip.start)*fraction,width:2,height:2,pixels:rgba
   }))));
 };
 const ctx={
   $:id=>elements[id],document,window:{events:{},addEventListener(name,fn){this.events[name]=fn;}},
   BASIC_KEYS:m.BASIC_KEYS,TONE_KEYS:m.TONE_KEYS,canTone:true,canColour:true,
   sources:new Map(Array.from(fileRefs,([id,file])=>[id,{file,url:'blob:'+id}])),
   history:[initial],cursor:0,selected:initial.clips[0]?.id??null,generation:0,loading:false,previewReady:true,
   analysisAbort:null,autoEditRevision:0,autoEditResult:null,autoEditModules:null,importAbort:null,exportAbort:null,previewAbort:null,draftJob:null,draftDownloadUrl:null,
   sequenceRun:null,sequenceCompleted:false,previewFrameOwner:null,previewFrameSize:null,
   player:{},canvas:{},AbortController,DOMException,URL:{revokeObjectURL(){}},
   project:()=>ctx.history[ctx.cursor],current:()=>ctx.project().clips.find(c=>c.id===ctx.selected),
   busy:()=>!!ctx.importAbort||!!ctx.exportAbort||!!ctx.analysisAbort,
   previewStop(){},discardResult(){},pruneSources(){},unload(){},paint(){},sync(){ctx.syncAutoEdit();},
   choose(id){ctx.selected=id;ctx.sync();},status:text=>messages.push(text),errorText:error=>error.message,
   appendHistory(...args){commitCalls++;return m.appendHistory(...args);},newProject:m.newProject,totalDuration:m.totalDuration,confirm:()=>true,
   uuid:()=> 'generated-'+(++generated)
 };
 const code=script.slice(script.indexOf('function autoEditUI(){'),script.indexOf('// Refresh capability controls independently'))+
   script.slice(script.indexOf('function commit(next'),script.indexOf('function edit(patch)'))+
   script.slice(script.indexOf('function browseHistory(delta)'),script.indexOf("$('undo').onclick"))+
   script.slice(script.indexOf('function clear(event){'),script.indexOf('// Real-time recording'));
 runInNewContext(code,ctx);
 ctx.loadAutoEditModules=async()=>({planner,apply,sampler:{sampleAutoEditProject:(...args)=>sample(...args)}});
 ctx.initAutoEdit();ctx.sync();
 return {ctx,initial,elements,fileRef,fileRefs,document,planner,
   setSample:fn=>{sample=fn;},sampleCalls:()=>sampleCalls,commitCalls:()=>commitCalls,
   resultButtons:()=>elements.autoEditResults.querySelectorAll()};
}

test('Auto Edit cut review lists actual ordered source ranges, draft offsets, retained duration and existing speed without applying',async()=>{
 const m=await import('../../web/video-editor-core.mjs');
 const source=(id,name)=>({id,name,size:31,type:'video/mp4',duration:10,width:640,height:360});
 const name='<img src=x onerror=bad> long '.repeat(8)+'.mp4';
 let seed=m.addClip(m.newProject(),source('s1',name),'c1');
 seed=m.addClip(seed,source('s2','second.mp4'),'c2');
 seed=m.editClip(seed,'c1',{start:1.5,end:8.5,speed:.5});
 seed=m.editClip(seed,'c2',{start:.4,end:7.4,speed:2});
 const h=await autoEditHarness({seedProject:seed}),{ctx,elements,initial}=h;
 elements.autoEditTarget.value='20';await ctx.analyzeAutoEdit();
 const {variants}=ctx.autoEditResult.suggestions,cards=elements.autoEditResults.children;
 assert.equal(cards.length,variants.length);assert.ok(cards.length);
 const seconds=n=>n.toFixed(3)+' s',range=(a,b)=>a.toFixed(3)+'–'+seconds(b);
 for(const [i,card] of cards.entries()){
   const draft=variants[i],review=card.children.find(el=>el.tag==='details');
   assert.ok(review);assert.equal(review.className,'auto-edit-review');assert.equal(review.open,undefined,'native details starts closed');
   const [summary,coverage,list]=review.children;
   assert.equal(summary.tag,'summary');assert.equal(summary.textContent,'Review '+card.children[0].textContent+' cuts');
   assert.equal(coverage.textContent,'Keeps '+seconds(draft.duration)+' of '+seconds(m.totalDuration(seed))+' on the current timeline.');
   assert.equal(list.tag,'ol');assert.equal(list.children.length,draft.segments.length);
   assert.deepEqual([...new Set(draft.segments.map(s=>s.sourceId))],['s1','s2']);
   draft.segments.forEach((segment,index)=>{
     const row=list.children[index],clipIndex=seed.clips.findIndex(c=>c.id===segment.clipId),clip=seed.clips[clipIndex];
     assert.equal(row.tag,'li');
     const [keep,title,sourceRange,draftRange,timing,why]=row.children;
     assert.equal(keep.children[0].checked,true);assert.match(why.textContent,/Visual rank .* evidence/);
     assert.equal(title.textContent,'Original clip '+(clipIndex+1)+' · ');
     assert.equal(title.children[0].tag,'bdi');assert.equal(title.children[0].textContent,clip.source.name);
     assert.equal(title.children[0].children.length,0,'source names are text, not markup');
     assert.equal(sourceRange.textContent,'Source: '+range(segment.start,segment.end));
     assert.equal(draftRange.textContent,'Draft timeline: '+range(segment.projectStart,segment.projectEnd));
     assert.equal(timing.textContent,'Duration: '+seconds(segment.duration)+' · Existing speed: '+segment.speed+'×');
   });
   review.open=true;review.open=false;
 }
 assert.equal(ctx.project(),initial);assert.equal(h.commitCalls(),0);assert.equal(ctx.analysisAbort,null);
 assert.equal(ctx.sources.get('s1').file,h.fileRefs.get('s1'));assert.equal(ctx.sources.get('s2').file,h.fileRefs.get('s2'));
 const priorReview=cards[0].children.find(el=>el.tag==='details');
 const plan=variants[0];h.resultButtons()[0].events.click();
 assert.equal(h.commitCalls(),1);assert.equal(ctx.project().clips.length,plan.segments.length);
 ctx.project().clips.forEach((clip,index)=>{
   const segment=plan.segments[index];assert.equal(clip.source.id,segment.sourceId);assert.equal(clip.start,segment.start);
   assert.equal(clip.end,segment.end);assert.equal(m.clipSpeed(clip),segment.speed);
 });
 assert.equal(elements.autoEditResults.children.length,0);ctx.browseHistory(-1);assert.equal(ctx.project(),initial);
 priorReview.open=true;assert.equal(ctx.project(),initial);assert.equal(h.commitCalls(),1);
});

test('Auto Edit cut review fails closed if a proposed segment has no captured source match',async()=>{
 const h=await autoEditHarness(),{ctx,elements,initial}=h,load=ctx.loadAutoEditModules;
 ctx.loadAutoEditModules=async()=>{
   const modules=await load();return {...modules,planner:{...modules.planner,suggestAutoEditsWithReview56(...args){
     const result=modules.planner.suggestAutoEditsWithReview56(...args);
     result.suggestions.variants[0].segments[0].sourceId='unknown-source';return result;
   }}};
 };
 await ctx.analyzeAutoEdit();assert.equal(ctx.project(),initial);assert.equal(ctx.autoEditResult,null);
 assert.equal(elements.autoEditResults.hidden,true);assert.equal(elements.autoEditResults.children.length,0);
 assert.match(elements.autoEditStatus.textContent,/Draft source no longer matches the clip\. Project unchanged/);
 assert.equal(h.commitCalls(),0);
});

test('Auto Edit analyzes without mutation, applies exactly one history step, preserves files and Undo rejects detached stale controls',async()=>{
 const h=await autoEditHarness(),{ctx,elements,initial}=h;
 assert.equal(elements.autoEditPanel.hidden,false);assert.equal(elements.autoEditAnalyze.disabled,false);
 await ctx.analyzeAutoEdit();
 assert.equal(ctx.project(),initial);assert.equal(h.commitCalls(),0);assert.equal(ctx.analysisAbort,null);
 assert.equal(elements.autoEditProgress.value,2);assert.equal(elements.autoEditProgressRow.hidden,true);
 assert.match(elements.autoEditStatus.textContent,/editable draft\(s\)/);
 assert.ok(h.resultButtons().length);const old=h.resultButtons()[0];
 old.events.click();
 assert.equal(h.commitCalls(),1);assert.notEqual(ctx.project(),initial);assert.equal(ctx.cursor,1);
 assert.equal(ctx.sources.get('s1').file,h.fileRef);assert.equal(elements.autoEditResults.hidden,true);
 assert.match(elements.autoEditStatus.textContent,/Draft applied.*Undo/);
 ctx.browseHistory(-1);assert.equal(ctx.project(),initial);assert.equal(ctx.cursor,0);
 old.events.click();assert.equal(h.commitCalls(),1);assert.equal(ctx.project(),initial);
 await ctx.analyzeAutoEdit();assert.ok(h.resultButtons().length);
 old.events.click();assert.equal(h.commitCalls(),1,'detached result must not apply current suggestions');
 h.resultButtons()[0].events.click();assert.equal(h.commitCalls(),2);
});

test('Auto Edit busy state, explicit cancellation, late progress and success cannot apply or resurrect results',async()=>{
 const h=await autoEditHarness(),{ctx,elements,initial}=h;
 let entered,release,progress;
 const ready=new Promise(resolve=>entered=resolve);
 h.setSample(async(_,map,options)=>{progress=options.onProgress;entered();return new Promise(resolve=>release=resolve);});
 const job=ctx.analyzeAutoEdit();await ready;
 assert.equal(ctx.busy(),true);assert.equal(elements.autoEditAnalyze.disabled,true);
 assert.equal(elements.autoEditMode.disabled,true);assert.equal(elements.autoEditTarget.disabled,true);
 assert.equal(elements.autoEditCancel.disabled,false);assert.equal(elements.autoEditProgressRow.hidden,false);
 progress({completed:1,total:3});assert.equal(elements.autoEditProgress.value,1);
 await ctx.analyzeAutoEdit();ctx.browseHistory(-1);assert.equal(h.commitCalls(),0);
 elements.autoEditCancel.events.click();assert.equal(ctx.analysisAbort.signal.aborted,true);assert.equal(elements.autoEditCancel.disabled,true);
 progress({completed:2,total:3});assert.equal(elements.autoEditProgress.value,1);
 release([]);await job;
 assert.equal(ctx.busy(),false);assert.equal(ctx.project(),initial);assert.equal(ctx.autoEditResult,null);
 assert.match(elements.autoEditStatus.textContent,/Analysis cancelled\. Project unchanged/);
});

test('Auto Edit options, edit/undo cycles, source replacement, visibility and page clear invalidate stale drafts',async()=>{
 const h=await autoEditHarness(),{ctx,elements,initial,document}=h;
 await ctx.analyzeAutoEdit();const originalButton=h.resultButtons()[0];
 elements.autoEditMode.value='reels';elements.autoEditMode.events.change();
 assert.equal(elements.autoEditTargetLabel.hidden,true);assert.equal(elements.autoEditResults.hidden,true);assert.equal(ctx.autoEditResult,null);
 originalButton.events.click();assert.equal(h.commitCalls(),0);
 await ctx.analyzeAutoEdit();const staleButton=h.resultButtons()[0];
 ctx.commit({...initial,aspect:'1:1'},'c1',true);ctx.browseHistory(-1);
 assert.equal(ctx.project(),initial);staleButton.events.click();assert.equal(h.commitCalls(),1);
 await ctx.analyzeAutoEdit();ctx.sources.get('s1').file=new File([new Uint8Array(31)],'local.mp4',{type:'video/mp4'});
 h.resultButtons()[0].events.click();assert.equal(h.commitCalls(),1);assert.match(elements.autoEditStatus.textContent,/stale/);
 ctx.sources.get('s1').file=h.fileRef;
 await ctx.analyzeAutoEdit();document.hidden=true;document.events.visibilitychange();
 assert.equal(ctx.autoEditResult,null);assert.equal(elements.autoEditResults.hidden,true);
 assert.equal(elements.brightness,undefined,'Auto Edit fixture intentionally lacks grade markup');
 document.hidden=false;document.events.visibilitychange();assert.equal(ctx.project(),initial);
 let entered,release;const ready=new Promise(resolve=>entered=resolve);
 h.setSample(async()=>{entered();return new Promise(resolve=>release=resolve);});
 const job=ctx.analyzeAutoEdit();await ready;ctx.window.events.pagehide();
 assert.equal(ctx.project().clips.length,0);assert.equal(ctx.sources.size,0);
 assert.equal(ctx.analysisAbort.signal.aborted,true);assert.equal(ctx.busy(),true);
 release([]);await job;assert.equal(ctx.busy(),false);assert.equal(ctx.autoEditResult,null);assert.equal(ctx.project().clips.length,0);
});

test('Auto Edit discard, invalid duration, missing modules or markup, and analysis errors leave normal project intact',async()=>{
 const h=await autoEditHarness(),{ctx,elements,initial}=h;
 elements.autoEditTarget.value='0';await ctx.analyzeAutoEdit();assert.match(elements.autoEditStatus.textContent,/Enter a target duration/);assert.equal(h.sampleCalls(),0);
 elements.autoEditTarget.value='4';await ctx.analyzeAutoEdit();elements.autoEditDiscard.events.click();
 assert.equal(ctx.autoEditResult,null);assert.equal(elements.autoEditResults.hidden,true);
 assert.match(elements.autoEditStatus.textContent,/discarded/);assert.equal(ctx.project(),initial);
 const loader=ctx.loadAutoEditModules;ctx.loadAutoEditModules=async()=>{throw new Error('Modules unavailable.');};
 await ctx.analyzeAutoEdit();assert.match(elements.autoEditStatus.textContent,/Modules unavailable.*Project unchanged/);assert.equal(ctx.busy(),false);
 ctx.loadAutoEditModules=loader;h.setSample(async()=>{throw new Error('Decoder failed.');});
 await ctx.analyzeAutoEdit();assert.match(elements.autoEditStatus.textContent,/Decoder failed.*Project unchanged/);assert.equal(ctx.project(),initial);
 const old=await autoEditHarness({missingMarkup:true});
 assert.equal(old.elements.autoEditPanel.hidden,true);await old.ctx.analyzeAutoEdit();assert.equal(old.sampleCalls(),0);
 assert.equal(old.ctx.busy(),false);assert.equal(old.ctx.project(),old.initial);
});

test('draft controls are opt-in, explicit private metadata download, local relink and responsive confirmation',()=>{
 const html=file('video-studio.html'),script=file('video-studio.mjs'),css=file('video-studio.css'),sw=file('sw.js');
 assert.match(html,/id="draftPanel"[^>]*hidden/);
 assert.match(html,/unencrypted JSON, not original media\. Manual drafts are not automatically saved or uploaded/);
 assert.match(html,/id="draftDownload"[^>]*download="sarah-video-draft.json" hidden/);
 assert.match(html,/id="draftRelink"[^>]*aria-describedby="draftSource"[^>]*disabled/);
 assert.match(html,/id="draftConfirm" type="checkbox" disabled/);
 assert.match(html,/id="draftStatus" role="status" aria-live="polite"/);
 assert.match(html,/id="draftVerifiedSave"[^>]*hidden disabled[^>]*aria-describedby="draftVerifiedNote"/);
 assert.match(html,/Content verification reads every byte of each original media file on this device/);
 assert.match(html,/potentially personal content fingerprints, not authentication or proof of origin/);
 assert.match(html,/id="draftHashProgress"[^>]*hidden/);
 assert.match(css,/\.draft-actions\s*\{[^}]*minmax\(min\(100%,140px\),1fr\)/);
 assert.match(script,/import\('\.\/video-draft.mjs'\)/);
 assert.match(sw,/"video-draft\.mjs"/);assert.match(sw,/"video-draft-fingerprint\.mjs"/);
 assert.match(sw,/"video-grade-advanced\.mjs"/);
 for(const name of ['sequence','layout','export','auto-edit']){
   const fixture=readFileSync(new URL('./browser-video-studio-'+name+'.mjs',import.meta.url),'utf8');
   assert.match(fixture,/\['\/video-draft\.mjs'/);assert.match(fixture,/\['\/video-draft-fingerprint\.mjs'/);assert.match(fixture,/\['\/video-grade-advanced\.mjs'/);
 }
});

async function draftHarness({missingMarkup=false,missingVerifiedMarkup=false,oldDraftModule=false}={}){
 const {runInNewContext}=await import('node:vm'),m=await import('../../web/video-editor-core.mjs'),draft=await import('../../web/video-draft.mjs');
 const fingerprints=await import('../../web/video-draft-fingerprint.mjs');
 const script=file('video-studio.mjs'),files=[new File(['abc'],'same.mp4',{type:'video/mp4'}),new File(['12345'],'other.mov',{type:'video/quicktime'})];
 const meta=(f,id)=>({id,name:f.name,type:f.type,size:f.size,duration:10,width:640,height:360});
 const sourceIds=['same','other'];
 let saved=m.addClip(m.addClip(m.newProject(),meta(files[0],sourceIds[0]),'c1'),meta(files[1],sourceIds[1]),'c2');
 saved=m.splitClip(saved,'c1',4,'c3');saved=m.editClip(saved,'c1',{start:1,end:3.5,title:'Draft title',grade:{brightness:10},speed:.5,volume:.3});
 saved=m.setProjectAspect(saved,'9:16');
 const priorFile=new File(['prior'],'prior.mp4',{type:'video/mp4'}),prior=m.addClip(m.newProject(),meta(priorFile,'same'),'p1');
 const initialItem={file:priorFile,url:'blob:prior'};
 const make=()=>({events:{},hidden:true,disabled:false,value:'',textContent:'',checked:false,files:[],
   addEventListener(name,fn){this.events[name]=fn;},removeAttribute(name){delete this[name];},focus(){this.focused=true;}});
 const ids=['draftPanel','draftSave','draftDownload','draftOpen','draftStatus','draftRestorePanel','draftSource','draftRelink','draftRelinkLabel','draftConfirm','draftConfirmLabel','draftRestore','draftCancel','draftVerifiedSave','draftVerifiedNote','draftHashProgress','draftConfirmText','draftBatch61','draftBatchLabel61','draftMissing61','undo'];
 const elements=Object.fromEntries(ids.map(id=>[id,make()]));if(missingMarkup)delete elements.draftCancel;if(missingVerifiedMarkup)delete elements.draftVerifiedSave;
 const revoked=[],urls=new Map(),probes=[],seeks=[];let serial=0,decoder,seekFailure=false,uuidCount=0;
 const ctx={
   $:id=>elements[id],history:[prior],cursor:0,selected:'p1',draftJob:null,draftDownloadUrl:null,generation:0,loading:false,
   sequenceCompleted:false,project:()=>ctx.history[ctx.cursor],busy:()=>!!ctx.draftJob,
   sources:new Map([['same',initialItem]]),AbortController,DOMException,File,Blob,TextDecoder,
   URL:{createObjectURL(file){const token='blob:'+ ++serial;urls.set(token,file);return token;},revokeObjectURL(url){revoked.push(url);urls.delete(url);}},
   previewStop(){},sync(){ctx.syncDraft();},errorText:e=>e.message,aborted:()=>new DOMException('Cancelled','AbortError'),
   canColour:true,canTone:true,BASIC_KEYS:m.BASIC_KEYS,TONE_KEYS:m.TONE_KEYS,advancedUIAvailable:()=>false,audioAvailable:()=>true,editorCore:m,signalCheck:s=>{if(s.aborted)throw new Error('Cancelled');},
   document:{createElement(){const probe={duration:10,videoWidth:640,videoHeight:360,currentTime:0,readyState:2,seeking:false};probes.push(probe);return probe;}},
   loadVideo:async(probe,url,signal)=>{if(decoder)await decoder(probe,url,signal);},
   loadAudioMedia:async(probe,url,signal)=>{if(decoder)await decoder(probe,url,signal);},
   seekAudioMedia:async(probe,time)=>{probe.currentTime=time;seeks.push(time);},
   seekVideo:async(probe,time)=>{if(seekFailure)throw new Error('Missing trim frame.');probe.currentTime=time;seeks.push(time);},
   unload(probe){probe.unloaded=true;},mediaFileType:m.mediaFileType,buildTimeline:m.buildTimeline,appendHistory:m.appendHistory,
   uuid:()=>`replacement-${++uuidCount}`,discardResult(){},invalidateAutoEdit(){},
   pruneSources(){for(const id of m.unreferencedSourceIds(ctx.history,ctx.sources.keys())){ctx.URL.revokeObjectURL(ctx.sources.get(id).url);ctx.sources.delete(id);}},
   choose(id){ctx.selected=id;ctx.sync();}
 };
 runInNewContext(script.slice(script.indexOf('function draftUI(){'),script.indexOf('function sync(){'))+'\nthis.activeDraft=activeDraft;',ctx);
 // Imported strict validator sees this module's realm; reconstruct decoded
 // metadata in that realm just as a normal browser module would.
 ctx.loadDraftModule=async()=>({...draft,
   ...(oldDraftModule?{parsePortableVideoDraft:undefined,serializeVerifiedVideoDraft:undefined,VIDEO_DRAFT_VERIFIED_VERSION:undefined}:{}),
   serializeVerifiedVideoDraft:oldDraftModule?undefined:(project,entries)=>draft.serializeVerifiedVideoDraft(project,Array.from(entries,item=>({sourceId:item.sourceId,fingerprint:item.fingerprint}))),
   checkVideoDraftRelinkCandidate(expected,file,decoded){return draft.checkVideoDraftRelinkCandidate(expected,file,Object.hasOwn(expected,'width')?{duration:decoded.duration,width:decoded.width,height:decoded.height}:{duration:decoded.duration});}});
 const hashed=[];
 ctx.loadDraftFingerprintModule=async()=>({...fingerprints,fingerprintVideoDraftSource(file,options){hashed.push(file);return fingerprints.fingerprintVideoDraftSource(file,{signal:options.signal,onProgress:options.onProgress});}});
 ctx.initDraft();ctx.sync();
 const manifest=()=>new File([draft.serializeVideoDraft(saved)],'draft.json',{type:'application/json'});
 const verifiedManifest=async()=>{
   const entries=[];
   for(const [index,f] of files.entries())entries.push({sourceId:sourceIds[index],fingerprint:await fingerprints.fingerprintVideoDraftSource(f)});
   return new File([draft.serializeVerifiedVideoDraft(saved,entries)],'verified.json',{type:'application/json'});
 };
 return {ctx,elements,prior,initialItem,saved,files,manifest,verifiedManifest,revoked,urls,probes,seeks,draft,m,fingerprints,hashed,
   setDecoder:fn=>{decoder=fn;},setSeekFailure:v=>{seekFailure=v;}};
}

test('draft download is a local metadata snapshot; stale markup and unsupported modules leave editing intact',async()=>{
 const h=await draftHarness(),{ctx,elements,prior,urls,revoked,draft}=h;
 await ctx.prepareDraftDownload();assert.equal(ctx.project(),prior);assert.equal(ctx.draftJob,null);
 assert.equal(elements.draftDownload.hidden,false);const first=elements.draftDownload.href;
 const text=await urls.get(first).text();assert.deepEqual(draft.parseVideoDraft(text).project,prior);
 assert.equal(text.includes('blob:'),false);assert.equal(text.includes('prior.mp4'),true);
 await ctx.prepareDraftDownload();assert.ok(revoked.includes(first));
 const second=elements.draftDownload.href;ctx.discardDraftDownload();assert.ok(revoked.includes(second));assert.equal(urls.size,0);
 ctx.loadDraftModule=async()=>{throw new Error('Offline module mismatch.');};await ctx.prepareDraftDownload();
 assert.match(elements.draftStatus.textContent,/Offline module mismatch.*Existing project unchanged/);assert.equal(ctx.project(),prior);
 const stale=await draftHarness({missingMarkup:true});assert.equal(stale.elements.draftPanel.hidden,true);
 await stale.ctx.prepareDraftDownload();assert.equal(stale.ctx.draftJob,null);
});

test('draft relink stages every candidate before explicit confirmation, restores one history step with safe source ID collisions',async()=>{
 const h=await draftHarness(),{ctx,elements,prior,initialItem,saved,files,manifest,urls,probes,seeks}=h;
 const opened=await ctx.openDraftFile(manifest());assert.equal(opened,ctx.draftJob);assert.equal(ctx.project(),prior);assert.equal(ctx.busy(),true);
 assert.equal(elements.draftOpen.disabled,true);assert.equal(elements.draftRestore.hidden,true);assert.match(elements.draftSource.textContent,/Source 1 of 2: same.mp4/);
 await ctx.relinkDraftFile(files[1]);assert.equal(ctx.draftJob.staged.size,0);assert.equal(ctx.sources.size,1);
 await ctx.relinkDraftFile(files[0]);assert.equal(ctx.draftJob.staged.size,1);assert.equal(ctx.sources.size,1);assert.equal(ctx.project(),prior);
 assert.equal(elements.draftRestore.hidden,true);assert.match(elements.draftSource.textContent,/Source 2 of 2: other.mov/);
 await ctx.relinkDraftFile(files[1]);assert.equal(ctx.project(),prior);assert.equal(ctx.sources.size,1);assert.deepEqual(seeks,[1,0]);
 assert.equal(elements.draftConfirmLabel.hidden,false);assert.equal(elements.draftRestore.disabled,true);
 ctx.restoreDraft();assert.equal(ctx.project(),prior);
 elements.draftConfirm.checked=true;elements.draftConfirm.events.change();assert.equal(elements.draftRestore.disabled,false);
 ctx.restoreDraft();assert.equal(ctx.history.length,2);assert.equal(ctx.history[0],prior);assert.equal(ctx.draftJob,null);
 const restored=ctx.project();assert.equal(restored.aspect,saved.aspect);assert.equal(restored.clips.length,saved.clips.length);
 assert.equal(ctx.sources.get('same'),initialItem);assert.equal(restored.clips[0].source.id,'replacement-1');assert.equal(restored.clips[1].source.id,'replacement-1');
 assert.equal(ctx.sources.get('replacement-1').file,files[0]);assert.equal(ctx.sources.get('other').file,files[1]);
 for(let i=0;i<saved.clips.length;i++)assert.deepEqual(JSON.parse(JSON.stringify({...restored.clips[i],source:saved.clips[i].source})),saved.clips[i]);
 assert.ok(probes.every(probe=>probe.unloaded));assert.equal(urls.size,2);
 ctx.cursor=0;assert.equal(ctx.project(),prior);assert.equal(ctx.sources.get('same').file,initialItem.file);
 ctx.cursor=1;assert.equal(ctx.project(),restored);assert.match(elements.draftStatus.textContent,/Use Undo/);
});

test('draft rejects hostile, oversized and unreadable files but keeps existing project; failed relink allows retry',async()=>{
 const h=await draftHarness(),{ctx,elements,prior,files,manifest,revoked,urls}=h;
 for(const bad of [new File(['{"schema":"sarah-video-draft","schema":"duplicate"}'],'a.json'),new File([new Uint8Array(1024*1024+1)],'big.json'),new File([Uint8Array.of(0xff)],'invalid.json')]){
   await ctx.openDraftFile(bad);assert.equal(ctx.draftJob,null);assert.equal(ctx.project(),prior);assert.match(elements.draftStatus.textContent,/Existing project unchanged/);
 }
 await ctx.openDraftFile(manifest());h.setDecoder(probe=>{probe.duration=15;});await ctx.relinkDraftFile(files[0]);
 assert.equal(ctx.draftJob.staged.size,0);assert.equal(urls.size,0);assert.ok(revoked.length);assert.equal(ctx.project(),prior);
 h.setDecoder(null);h.setSeekFailure(true);await ctx.relinkDraftFile(files[0]);assert.equal(ctx.draftJob.staged.size,0);assert.equal(urls.size,0);
 h.setSeekFailure(false);await ctx.relinkDraftFile(files[0]);assert.equal(ctx.draftJob.staged.size,1);ctx.cancelDraft();
 assert.equal(ctx.draftJob,null);assert.equal(ctx.sources.size,1);assert.equal(ctx.project(),prior);assert.equal(urls.size,0);
});

test('draft cancel or generation clear during decode never publishes late sources or revives discarded projects',async()=>{
 for(const clear of [false,true]){
   const h=await draftHarness(),{ctx,prior,files,manifest,urls,probes}=h;
   await ctx.openDraftFile(manifest());await ctx.relinkDraftFile(files[0]);let enter,release;
   const entered=new Promise(resolve=>enter=resolve);h.setDecoder(async()=>{enter();await new Promise(resolve=>release=resolve);});
   const work=ctx.relinkDraftFile(files[1]);await entered;ctx.cancelDraft();
   if(clear){ctx.generation++;ctx.sources.clear();ctx.history=[h.m.newProject()];ctx.cursor=0;}
   release();await work;assert.equal(ctx.draftJob,null);assert.equal(urls.size,0);assert.ok(probes.every(probe=>probe.unloaded));
   assert.equal(ctx.history.length,1);assert.equal(ctx.sources.size,clear?0:1);assert.equal(ctx.project().clips.length,clear?0:1);if(!clear)assert.equal(ctx.project(),prior);
 }
});

test('advanced inspector provides all eight HSL ranges, manual detail/warm-colour controls and says what is saved',()=>{
 const html=file('video-studio.html'),script=file('video-studio.mjs'),sw=file('sw.js'),css=file('video-studio.css');
 assert.match(html,/id="advancedTab"[^>]*data-panel="advanced"[^>]*hidden/);
 assert.match(html,/id="advanced" hidden disabled/);
 for(const band of ['red','orange','yellow','green','cyan','blue','purple','magenta'])assert.match(html,new RegExp('option value="'+band+'"'));
 for(const key of ['advancedHue','advancedSaturation','advancedLightness','texture','clarity','noiseReduction','skinHue','skinSaturation','skinLightness','skinGlow'])
   assert.match(html,new RegExp('id="'+key+'" type="range"'));
 assert.match(html,/not AI face or skin detection/);assert.match(html,/Works in the preview and in the saved video, up to 1280 pixels/);assert.doesNotMatch(html,/export remains unavailable|retryAdvanced/);
 assert.match(css,/\.advanced-group summary\s*\{[^}]*min-height:44px/);
 assert.doesNotMatch(script,/video-grade-preview/);
 for(const asset of ['video-grade-preview.mjs','video-grade-worker.mjs']){
   assert.ok(sw.includes('"'+asset+'"'));
   for(const name of ['sequence','layout','export','auto-edit'])assert.ok(readFileSync(new URL('./browser-video-studio-'+name+'.mjs',import.meta.url),'utf8').includes("['/"+asset+"'"));
 }
});

async function advancedHarness({neutral=false,tones=true,missingMarkup=false}={}){
 const {runInNewContext}=await import('node:vm'),m=await import('../../web/video-editor-core.mjs');
 const grade=await import('../../web/video-grade-advanced.mjs');
 let snapshot=m.addClip(m.newProject(),{id:'src',name:'fixture.mp4',type:'video/mp4',size:1000,duration:12,width:640,height:360},'c');
 snapshot=m.setProjectAspect(snapshot,'1:1');
 if(!neutral)snapshot=m.editClip(snapshot,'c',{grade:{brightness:12,exposure:10},title:'Title',advancedGrade:{texture:25,orangeSaturation:30}});
 const make=()=>({hidden:false,disabled:false,value:'0',textContent:'',events:{},addEventListener(name,fn){this.events[name]=fn;}});
 const ids=['advanced','advancedTab','advancedBand','resetAdvanced','advancedStatus','empty',
   ...['advancedHue','advancedSaturation','advancedLightness','texture','clarity','noiseReduction','skinHue','skinSaturation','skinLightness','skinGlow'].flatMap(k=>[k,k+'Value'])];
 const elements=Object.fromEntries(ids.map(id=>[id,make()]));elements.advancedBand.value='red';
 if(missingMarkup)delete elements.skinGlow;
 const canvas={hidden:false,width:640,height:360};
 const ctx={
   $:id=>elements[id],editorCore:{...m,editClip:(p,id,patch)=>m.editClip(p,id,JSON.parse(JSON.stringify(patch)))},canTone:tones,errorText:e=>e.message,status:message=>{throw Error(message);},
   project:()=>snapshot,current:()=>snapshot.clips[0],generation:0,loading:false,previewReady:true,
   busy:()=>false,canvas,
   player:{paused:true,seeking:false,currentTime:1,readyState:2,videoWidth:640,videoHeight:360},
   document:{hidden:false},requestAnimationFrame:()=>1,cancelAnimationFrame(){},
   previewStop(){ctx.player.paused=true;},edit(patch){snapshot=m.editClip(snapshot,'c',JSON.parse(JSON.stringify(patch)));ctx.syncAdvancedUI();}
 };
 runInNewContext(file('video-studio.mjs').slice(file('video-studio.mjs').indexOf('const advancedBands='),file('video-studio.mjs').indexOf('function sync(){')),ctx);
 ctx.initAdvancedUI();ctx.syncAdvancedUI();
 return {ctx,elements,m,snapshot:()=>snapshot};
}

test('advanced HSL range controls edit all 31 settings independently and reset without losing base controls',async()=>{
 const h=await advancedHarness({neutral:true}),{ctx,elements}=h;
 ctx.player.paused=false;
 let n=1;
 for(const band of ['red','orange','yellow','green','cyan','blue','purple','magenta']){
   elements.advancedBand.value=band;elements.advancedBand.events.change();
   for(const channel of ['Hue','Saturation','Lightness']){
     const input=elements['advanced'+channel];input.value=String(n++);input.events.input();input.events.change();
     assert.equal(h.snapshot().clips[0].advancedGrade[band+channel],n-1);
   }
 }
 for(const key of ['texture','clarity','noiseReduction','skinHue','skinSaturation','skinLightness','skinGlow']){
   elements[key].value=String(n++);elements[key].events.input();elements[key].events.change();
   assert.equal(h.snapshot().clips[0].advancedGrade[key],n-1);
 }
 const clip=h.snapshot().clips[0];assert.equal(Object.keys(clip.advancedGrade).length,31);
 assert.ok(Object.values(clip.advancedGrade).every(v=>v!==0));assert.equal(ctx.player.paused,true);
 elements.resetAdvanced.events.click();assert.equal(Object.hasOwn(h.snapshot().clips[0],'advancedGrade'),false);
 assert.deepEqual(h.snapshot().clips[0].grade,clip.grade);
});

test('W96 advanced colours are drawn on the video pixels only, after light and before titles, with the settings of the clip',async()=>{
 const {runInNewContext}=await import('node:vm'),m=await import('../../web/video-editor-core.mjs'),{applyAdvancedGrade}=await import('../../web/video-grade-advanced.mjs'),script=file('video-studio.mjs');
 const p=m.editClip(m.addClip(m.newProject(),{id:'src',name:'x.mp4',type:'video/mp4',size:1,duration:4,width:640,height:360},'c'),'c',{title:'T',grade:{exposure:10},advancedGrade:{orangeSaturation:60}});
 const log=[],colour=()=>{const d=new Uint8ClampedArray(320*180*4);for(let i=0;i<d.length;i+=4)d.set([170,100,80,255],i);return d;};let put;
 const g={save(){},restore(){},fillRect(){},drawImage(){log.push('picture');},getImageData(x,y,w,h){log.push(['read',x,y,w,h].join());return {data:colour(),width:w,height:h};},putImageData(image,x,y){put=image.data;log.push(['write',x,y].join());}},canvas={width:320,height:320,getContext:()=>g};
 const ctx={canvas,player:{},editorCore:m,canColour:true,canTone:true,BASIC_KEYS:m.BASIC_KEYS,TONE_KEYS:m.TONE_KEYS,gradeFilter:()=>'none',applyTone(){log.push('light');},drawTitle(){log.push('title');}};
 runInNewContext(script.slice(script.indexOf('function drawFrame('),script.indexOf('function drawVisualFinish(')),ctx);
 assert.equal(ctx.drawFrame({readyState:4,videoWidth:640,videoHeight:360,currentTime:0},canvas,p.clips[0]),true);
 assert.deepEqual(log,['picture','read,0,70,320,180','light','write,0,70','title']);
 assert.deepEqual([...put.slice(0,4)],[...applyAdvancedGrade(colour(),320,180,p.clips[0].advancedGrade).slice(0,4)]);assert.notEqual(put[1],100);
});

test('W96 advanced colour controls say what is saved, and stay off without pixel access or in an old page',async()=>{
 const h=await advancedHarness();assert.match(h.elements.advancedStatus.textContent,/saved with your video/);h.ctx.canvas.hidden=true;h.ctx.syncAdvancedUI();assert.equal(h.ctx.canvas.hidden,false);
 const none=await advancedHarness({tones:false});assert.equal(none.elements.texture.disabled,true);assert.match(none.elements.advancedStatus.textContent,/unavailable/);
 // A saved setting can still be taken away.
 assert.equal(none.elements.resetAdvanced.disabled,false);none.elements.resetAdvanced.events.click();assert.equal(Object.hasOwn(none.snapshot().clips[0],'advancedGrade'),false);
 const old=await advancedHarness({missingMarkup:true});assert.equal(old.ctx.advancedUIAvailable(),false);
});

test('advanced project file is refused without pixel access and otherwise retains every grade control',async()=>{
 const h=await draftHarness(),{ctx,m,draft,prior,files}=h;
 const advanced=m.editClip(h.saved,'c1',{advancedGrade:{texture:20,skinGlow:15,cyanHue:-13}});
 const manifest=new File([draft.serializeVideoDraft(advanced)],'advanced.json');
 await ctx.openDraftFile(manifest);assert.equal(ctx.project(),prior);assert.equal(ctx.draftJob,null);
 ctx.advancedUIAvailable=()=>true;await ctx.openDraftFile(manifest);assert.ok(ctx.draftJob);
 await ctx.relinkDraftFile(files[0]);await ctx.relinkDraftFile(files[1]);h.elements.draftConfirm.checked=true;ctx.restoreDraft();
 assert.deepEqual(JSON.parse(JSON.stringify(ctx.project().clips[0].advancedGrade)),advanced.clips[0].advancedGrade);
});


test('verified draft save is explicit, hashes each unique source once and keeps metadata mode unchanged',async()=>{
 const h=await draftHarness(),{ctx,elements,prior,saved,files,urls,draft,hashed,fingerprints}=h;
 await ctx.prepareDraftDownload();
 assert.equal(hashed.length,0);assert.deepEqual(draft.parseVideoDraft(await urls.get(elements.draftDownload.href).text()).project,prior);
 ctx.history=[saved];ctx.sources=new Map(files.map((file,index)=>[['same','other'][index],{file,url:'blob:original'+index}]));
 await ctx.prepareDraftDownload(true);
 assert.equal(elements.draftVerifiedSave.hidden,false);assert.equal(ctx.project(),saved);assert.deepEqual(hashed,files);
 assert.equal(elements.draftHashProgress.hidden,true);
 const text=await urls.get(elements.draftDownload.href).text(),parsed=draft.parsePortableVideoDraft(text);
 assert.equal(parsed.verification,'content');assert.deepEqual(parsed.project,saved);
 assert.throws(()=>draft.parseVideoDraft(text));
 for(const [index,file] of files.entries())assert.equal(parsed.fingerprints[index].fingerprint,await fingerprints.fingerprintVideoDraftSource(file));
 assert.equal(text.includes('blob:'),false);
});

test('verified draft rejects same-size same-name changed bytes, requires all matches and explicit confirmation before one Undo',async()=>{
 const h=await draftHarness(),{ctx,elements,prior,saved,files,verifiedManifest,urls,hashed}=h;
 await ctx.openDraftFile(await verifiedManifest());
 assert.match(elements.draftStatus.textContent,/Every byte will be read locally/);assert.equal(hashed.length,0);
 const wrong=new File(['xyz'],files[0].name,{type:files[0].type});
 await ctx.relinkDraftFile(wrong);
 assert.match(elements.draftStatus.textContent,/content does not match/);assert.equal(ctx.draftJob.staged.size,0);
 assert.equal(ctx.project(),prior);assert.equal(urls.size,0);assert.equal(elements.draftRestore.hidden,true);
 await ctx.relinkDraftFile(files[0]);assert.equal(ctx.draftJob.staged.size,1);assert.equal(ctx.project(),prior);
 await ctx.relinkDraftFile(files[1]);assert.equal(ctx.draftJob.staged.size,2);assert.equal(elements.draftRestore.disabled,true);
 assert.match(elements.draftConfirmText.textContent,/do not authenticate/);
 ctx.restoreDraft();assert.equal(ctx.project(),prior);
 elements.draftConfirm.checked=true;ctx.restoreDraft();
 assert.equal(ctx.history.length,2);assert.equal(ctx.history[0],prior);assert.equal(ctx.draftJob,null);
 assert.deepEqual(ctx.project().clips.map(c=>({...c,source:{...c.source,id:c.source.name==='same.mp4'?'same':'other'}})),saved.clips);
 assert.ok([...ctx.sources.values()].every(item=>!Object.hasOwn(item,'fingerprint')));
 assert.deepEqual(hashed,[wrong,...files]);ctx.cursor=0;assert.equal(ctx.project(),prior);
});

test('verified draft cancel during hash suppresses late download/stage/progress and allows retry',async()=>{
 for(const restore of [false,true]){
  const h=await draftHarness(),{ctx,elements,prior,verifiedManifest,files,urls,fingerprints}=h;
  let started,release,lateProgress,signal;
  const ready=new Promise(resolve=>{started=resolve;}),hold=new Promise(resolve=>{release=resolve;});
  ctx.loadDraftFingerprintModule=async()=>({...fingerprints,async fingerprintVideoDraftSource(file,options){
    signal=options.signal;lateProgress=options.onProgress;started();await hold;return 'sarah-video-draft-sha256-chain-v1:'+ '0'.repeat(64);
  }});
  if(restore)await ctx.openDraftFile(await verifiedManifest());
  const work=restore?ctx.relinkDraftFile(files[0]):ctx.prepareDraftDownload(true);
  await ready;assert.equal(elements.draftHashProgress.hidden,false);
  ctx.cancelDraft();assert.equal(signal.aborted,true);assert.equal(ctx.project(),prior);assert.equal(ctx.draftJob,null);
  assert.equal(elements.draftHashProgress.hidden,true);assert.throws(()=>lateProgress({bytesHashed:1,totalBytes:3}),/Cancelled/);
  release();await work;assert.equal(ctx.project(),prior);assert.equal(ctx.draftJob,null);assert.equal(urls.size,0);assert.equal(elements.draftDownload.hidden,true);
  await ctx.prepareDraftDownload();assert.equal(elements.draftDownload.hidden,false);
 }
});

test('mixed cache or missing local crypto cannot silently downgrade content verification',async()=>{
 for(const options of [{missingVerifiedMarkup:true},{oldDraftModule:true},{}]){
  const h=await draftHarness(options),{ctx,elements,prior,verifiedManifest,hashed}=h;
  const originalLoader=ctx.loadDraftFingerprintModule;
  if(!Object.keys(options).length)ctx.loadDraftFingerprintModule=async()=>{throw new Error('Local SHA-256 unavailable');};
  await ctx.openDraftFile(await verifiedManifest());assert.equal(ctx.draftJob,null);assert.equal(ctx.project(),prior);
  assert.match(elements.draftStatus.textContent,/Existing project unchanged/);assert.equal(hashed.length,0);
  await ctx.prepareDraftDownload(true);assert.equal(ctx.draftJob,null);assert.equal(elements.draftDownload.hidden,true);
  ctx.loadDraftFingerprintModule=originalLoader;
  await ctx.prepareDraftDownload();assert.equal(elements.draftDownload.hidden,false);
  assert.equal(h.draft.parsePortableVideoDraft(await h.urls.get(elements.draftDownload.href).text()).verification,'metadata');
 }
});

async function timelineEditHarness({missingMarkup=[],oldCore=false,fullSource=false,threeClips=false}={}){
 const {runInNewContext}=await import('node:vm'),m=await import('../../web/video-editor-core.mjs');
 const src={id:'s1',name:'local.mp4',size:31,type:'video/mp4',duration:12,width:640,height:360};
 let initial=m.addClip(m.newProject(),src,'c1');
 if(!fullSource)initial=m.editClip(initial,'c1',{start:.25,end:4.25,speed:.5,volume:.35,title:'Local edit',grade:{contrast:20},advancedGrade:{texture:12,skinGlow:8}});
 initial=m.addClip(initial,{...src,id:'s2',name:'other.mp4'},'c2');
 if(threeClips){
  initial=m.editClip(initial,'c2',{start:1,end:5,speed:1.25,grade:{warmth:30}});
  initial=m.addClip(initial,{...src,id:'s3',name:'third.mp4'},'c3');
  initial=m.editClip(initial,'c3',{start:2,end:8,speed:2});
 }
 const ids=['duplicateClip','slipControls','slipStart','slipRange','slipHint','applySlip','rollControls','rollOffset','rollHint','applyRoll','slideControls','slideOffset','slideHint','applySlide'];
 const elements=Object.fromEntries(ids.filter(id=>!missingMarkup.includes(id)).map(id=>[id,{
   events:{},hidden:true,disabled:true,value:'',textContent:'',addEventListener(name,fn){this.events[name]=fn;}
 }]));
 const fileRef={},otherRef={},sources=new Map([['s1',{file:fileRef,url:'blob:local'}],['s2',{file:otherRef,url:'blob:other'}]]);
 if(threeClips)sources.set('s3',{file:{},url:'blob:third'});
 const calls={preview:0,history:0,choose:[],prune:0,draft:0,auto:0,result:0},messages=[];
 const ctx={$:id=>elements[id],editorCore:oldCore?{...m,duplicateClip:undefined,slipClip:undefined,rollBounds:undefined,rollClip:undefined,slideBounds:undefined,slideClip:undefined}:m,clipDuration:m.clipDuration,history:[initial],
   cursor:0,selected:threeClips?'c2':'c1',loading:false,previewReady:true,document:{hidden:false},blocked:false,sources,sequenceRun:null,sequenceCompleted:true,
   busy:()=>ctx.blocked,project:()=>ctx.history[ctx.cursor],current:()=>ctx.project().clips.find(c=>c.id===ctx.selected),
   uuid:()=> 'copy-1',errorText:e=>e.message,status:message=>messages.push(message),
   previewStop(){calls.preview++;},discardDraftDownload(){calls.draft++;},
   invalidateAutoEdit(){calls.auto++;},discardResult(){calls.result++;},pruneSources(){calls.prune++;},
   appendHistory(...args){calls.history++;return m.appendHistory(...args);},choose(id){ctx.selected=id;calls.choose.push(id);ctx.syncTimelineEdits();}
 };
 const script=file('video-studio.mjs');
 runInNewContext(script.slice(script.indexOf('let timelineEditOwner='),script.indexOf('function sync(){'))+
   script.slice(script.indexOf('function commit(next'),script.indexOf('function edit(patch)'))+
   script.slice(script.indexOf('function browseHistory(delta)'),script.indexOf("$('undo').onclick")),ctx);
 ctx.initTimelineEdits();ctx.syncTimelineEdits();
 return {ctx,m,initial,elements,calls,messages,sources,fileRef};
}

test('duplicate and slip use one history commit each, preserve source identity and edits, reload and undo safely',async()=>{
 const {ctx,m,initial,elements:e,calls,sources,fileRef}=await timelineEditHarness(),base=initial.clips[0];
 assert.equal(e.duplicateClip.disabled,false);assert.equal(e.slipStart.value,'0.25');assert.equal(e.slipStart.max,'8');
 assert.equal(e.applySlip.disabled,true);
 e.duplicateClip.events.click();
 const duplicated=ctx.project(),copy=duplicated.clips[1];
 assert.deepEqual(duplicated.clips.map(c=>c.id),['c1','copy-1','c2']);
 assert.deepEqual(copy,{...base,id:'copy-1'});
 assert.notEqual(copy.grade,base.grade);assert.equal(copy.source.id,base.source.id);
 assert.equal(ctx.selected,'copy-1');assert.equal(ctx.history.length,2);assert.equal(calls.history,1);
 assert.equal(m.totalDuration(duplicated),m.totalDuration(initial)+m.clipDuration(base));
 assert.equal(sources.size,2);assert.equal(sources.get('s1').file,fileRef);
 e.slipStart.value='6.5';e.slipStart.events.input();
 assert.equal(e.applySlip.disabled,false);assert.match(e.slipRange.textContent,/6\.500–10\.500 sec · timeline duration 8\.000 sec/);
 e.applySlip.events.click();
 const slipped=ctx.project();
 assert.deepEqual(slipped.clips[1],{...copy,start:6.5,end:10.5});
 assert.equal(slipped.clips[0],base);assert.equal(m.totalDuration(slipped),m.totalDuration(duplicated));
 assert.equal(ctx.selected,'copy-1');assert.equal(e.applySlip.disabled,true);
 assert.equal(ctx.history.length,3);
 assert.deepEqual(calls,{preview:2,history:2,choose:['copy-1','copy-1'],prune:2,draft:2,auto:2,result:2});
 assert.throws(()=>m.exportPlan(slipped),/Multi-clip export is not ready/);
 const draft=await import('../../web/video-draft.mjs');
 assert.deepEqual(draft.parseVideoDraft(draft.serializeVideoDraft(slipped)).project,slipped);
 ctx.browseHistory(-1);assert.equal(ctx.project(),duplicated);assert.equal(e.slipStart.value,'0.25');
 ctx.browseHistory(-1);assert.equal(ctx.project(),initial);assert.equal(ctx.selected,'c1');assert.equal(sources.size,2);
 ctx.browseHistory(1);ctx.browseHistory(1);assert.equal(ctx.project(),slipped);
});

test('slip rejects invalid and unchanged ranges, and duplicate ID collision never mutates history',async()=>{
 const {ctx,initial,elements:e,calls,messages}=await timelineEditHarness();
 for(const value of ['',' ','NaN','Infinity','-1','8.1','0.25']){
   e.slipStart.value=value;e.slipStart.events.input();assert.equal(e.applySlip.disabled,true,value);
   e.applySlip.events.click();assert.equal(ctx.project(),initial,value);
 }
 ctx.uuid=()=> 'c2';e.duplicateClip.events.click();
 assert.equal(ctx.project(),initial);assert.match(messages.at(-1),/Duplicate clip ID/);
 assert.equal(calls.preview,0);assert.equal(calls.history,0);assert.deepEqual(calls.choose,[]);
});

test('timeline editing fails closed while busy, loading, hidden, source missing or stale project/selection',async()=>{
 for(const blocker of ['busy','loading','hidden','unready','source','project','selection']){
   const {ctx,m,elements:e,calls}=await timelineEditHarness();
   e.slipStart.value='2';e.slipStart.events.input();assert.equal(e.applySlip.disabled,false);
   if(blocker==='busy')ctx.blocked=true;
   if(blocker==='loading')ctx.loading=true;
   if(blocker==='hidden')ctx.document.hidden=true;
   if(blocker==='unready')ctx.previewReady=false;
   if(blocker==='source')ctx.sources.delete('s1');
   if(blocker==='project')ctx.history[0]=m.editClip(ctx.project(),'c2',{title:'Another edit'});
   if(blocker==='selection')ctx.selected='c2';
   const before=ctx.project();
   // Dispatch directly even if UI has not yet synchronized.
   e.duplicateClip.events.click();e.applySlip.events.click();assert.equal(ctx.project(),before,blocker);
   assert.equal(calls.preview,0,blocker);assert.equal(calls.history,0,blocker);
   ctx.syncTimelineEdits();
   if(['project','selection'].includes(blocker)){
     assert.equal(e.slipStart.value,String(ctx.current().start));assert.equal(e.applySlip.disabled,true);
   }else{assert.equal(e.duplicateClip.disabled,true,blocker);assert.equal(e.applySlip.disabled,true,blocker);}
 }
});

test('full-length source cannot slip; missing markup or old core methods keep controls safe',async()=>{
 const full=await timelineEditHarness({fullSource:true});
 assert.equal(full.elements.slipStart.disabled,true);assert.equal(full.elements.applySlip.disabled,true);
 assert.match(full.elements.slipHint.textContent,/Trim this clip first/);
 full.elements.slipStart.value='1';full.elements.applySlip.events.click();assert.equal(full.calls.history,0);
 const old=await timelineEditHarness({oldCore:true});
 assert.equal(old.elements.duplicateClip.hidden,true);assert.equal(old.elements.slipControls.hidden,true);
 old.elements.duplicateClip.events.click();old.elements.slipStart.value='1';old.elements.applySlip.events.click();assert.equal(old.calls.history,0);
 const partial=await timelineEditHarness({missingMarkup:['slipRange']});
 assert.equal(partial.elements.slipControls.hidden,true);assert.equal(partial.elements.applySlip.events.click,undefined);
 assert.equal(partial.elements.duplicateClip.disabled,false);
 const absent=await timelineEditHarness({missingMarkup:['duplicateClip','slipControls','slipStart','slipRange','slipHint','applySlip']});
 assert.equal(absent.ctx.project(),absent.initial);
});

test('roll cut is a single atomic, undoable edit and round-trips through the existing draft format',async()=>{
 const {ctx,m,initial,elements:e,calls}=await timelineEditHarness();
 assert.equal(e.rollControls.hidden,false);assert.equal(e.rollOffset.disabled,false);
 assert.equal(e.applyRoll.disabled,true);
 e.rollOffset.value='1.5';e.rollOffset.events.input();assert.equal(e.applyRoll.disabled,false);
 e.applyRoll.events.click();const rolled=ctx.project();
 assert.deepEqual(rolled.clips[0],{...initial.clips[0],end:5});
 assert.deepEqual(rolled.clips[1],{...initial.clips[1],start:1.5});
 assert.equal(m.totalDuration(rolled),m.totalDuration(initial));
 assert.equal(calls.history,1);assert.equal(calls.preview,1);assert.deepEqual(calls.choose,['c1']);
 assert.equal(e.rollOffset.value,'0');assert.equal(e.applyRoll.disabled,true);
 const draft=await import('../../web/video-draft.mjs');
 assert.deepEqual(draft.parseVideoDraft(draft.serializeVideoDraft(rolled)).project,rolled);
 ctx.browseHistory(-1);assert.equal(ctx.project(),initial);
 ctx.browseHistory(1);assert.equal(ctx.project(),rolled);
 ctx.selected='c2';ctx.syncTimelineEdits();assert.equal(e.rollOffset.disabled,true);
});
test('roll rejects invalid offsets, unavailable neighbor, old markup/core and stale operations',async()=>{
 const {ctx,m,initial,elements:e,calls}=await timelineEditHarness();
 for(const v of ['',' ','NaN','Infinity','-1','100','0']){
  e.rollOffset.value=v;e.rollOffset.events.input();assert.equal(e.applyRoll.disabled,true);
  e.applyRoll.events.click();assert.equal(ctx.project(),initial);
 }
 for(const blocker of ['busy','loading','hidden','unready','source','neighbor','selection','project']){
  const h=await timelineEditHarness();
  h.elements.rollOffset.value='1';h.elements.rollOffset.events.input();
  assert.equal(h.elements.applyRoll.disabled,false);
  if(blocker==='busy')h.ctx.blocked=true;
  if(blocker==='loading')h.ctx.loading=true;
  if(blocker==='hidden')h.ctx.document.hidden=true;
  if(blocker==='unready')h.ctx.previewReady=false;
  if(blocker==='source')h.sources.delete('s1');
  if(blocker==='neighbor')h.sources.delete('s2');
  if(blocker==='selection')h.ctx.selected='c2';
  if(blocker==='project')h.ctx.history[0]=m.editClip(h.ctx.project(),'c2',{title:'New edit'});
  const p=h.ctx.project();h.elements.applyRoll.events.click();
  assert.equal(h.ctx.project(),p,blocker);assert.equal(h.calls.history,0,blocker);
  h.ctx.syncTimelineEdits();assert.equal(h.elements.applyRoll.disabled,true,blocker);
 }
 assert.equal(calls.history,0);
 const old=await timelineEditHarness({oldCore:true});
 assert.equal(old.elements.rollControls.hidden,true);
 old.elements.rollOffset.value='1';old.elements.applyRoll.events.click();assert.equal(old.calls.history,0);
 const partial=await timelineEditHarness({missingMarkup:['rollHint']});
 assert.equal(partial.elements.rollControls.hidden,true);assert.equal(partial.elements.applyRoll.events.click,undefined);
});

test('slide atomically trims both neighbors, keeps middle clip unchanged and supports draft/undo/redo',async()=>{
 const {ctx,m,initial,elements:e,calls}=await timelineEditHarness({threeClips:true});
 assert.equal(e.slideControls.hidden,false);assert.equal(e.slideOffset.disabled,false);assert.equal(e.applySlide.disabled,true);
 e.slideOffset.value='.75';e.slideOffset.events.input();assert.equal(e.applySlide.disabled,false);
 e.applySlide.events.click();const slid=ctx.project();
 assert.deepEqual(slid.clips[0],{...initial.clips[0],end:4.625});
 assert.equal(slid.clips[1],initial.clips[1]);
 assert.deepEqual(slid.clips[2],{...initial.clips[2],start:3.5});
 assert.ok(Math.abs(m.totalDuration(slid)-m.totalDuration(initial))<1e-9);
 assert.equal(calls.history,1);assert.equal(calls.preview,1);assert.deepEqual(calls.choose,['c2']);
 assert.equal(e.slideOffset.value,'0');assert.equal(e.applySlide.disabled,true);
 const draft=await import('../../web/video-draft.mjs');
 assert.deepEqual(draft.parseVideoDraft(draft.serializeVideoDraft(slid)).project,slid);
 ctx.browseHistory(-1);assert.equal(ctx.project(),initial);
 ctx.browseHistory(1);assert.equal(ctx.project(),slid);
 for(const id of ['c1','c3']){ctx.selected=id;ctx.syncTimelineEdits();assert.equal(e.slideOffset.disabled,true);}
});
test('slide rejects invalid offsets, stale state and missing source or cached markup',async()=>{
 const {ctx,initial,elements:e,calls}=await timelineEditHarness({threeClips:true});
 for(const value of ['',' ','NaN','Infinity','-2','100','0']){
  e.slideOffset.value=value;e.slideOffset.events.input();assert.equal(e.applySlide.disabled,true);
  e.applySlide.events.click();assert.equal(ctx.project(),initial);
 }
 for(const blocker of ['busy','loading','hidden','unready','left','middle','right','selection','project']){
  const h=await timelineEditHarness({threeClips:true});
  h.elements.slideOffset.value='.5';h.elements.slideOffset.events.input();assert.equal(h.elements.applySlide.disabled,false);
  if(blocker==='busy')h.ctx.blocked=true;
  if(blocker==='loading')h.ctx.loading=true;
  if(blocker==='hidden')h.ctx.document.hidden=true;
  if(blocker==='unready')h.ctx.previewReady=false;
  if(blocker==='left')h.sources.delete('s1');
  if(blocker==='middle')h.sources.delete('s2');
  if(blocker==='right')h.sources.delete('s3');
  if(blocker==='selection')h.ctx.selected='c3';
  if(blocker==='project')h.ctx.history[0]=h.m.editClip(h.ctx.project(),'c3',{title:'New edit'});
  const before=h.ctx.project();h.elements.applySlide.events.click();assert.equal(h.ctx.project(),before,blocker);
  assert.equal(h.calls.history,0,blocker);h.ctx.syncTimelineEdits();assert.equal(h.elements.applySlide.disabled,true,blocker);
 }
 assert.equal(calls.history,0);
 const old=await timelineEditHarness({threeClips:true,oldCore:true});assert.equal(old.elements.slideControls.hidden,true);
 old.elements.slideOffset.value='.5';old.elements.applySlide.events.click();assert.equal(old.calls.history,0);
 const partial=await timelineEditHarness({threeClips:true,missingMarkup:['slideHint']});
 assert.equal(partial.elements.slideControls.hidden,true);assert.equal(partial.elements.applySlide.events.click,undefined);
});

async function visualTimelineHarness({oldCore=false,missing=[],extras=false,deferDecode=false,batch=false,workflow=false}={}){
 const {runInNewContext}=await import('node:vm'),m=await import('../../web/video-editor-core.mjs');
 const source={id:'s1',name:'First.mp4',size:32,type:'video/mp4',duration:12,width:640,height:360};
 let initial=m.addClip(m.newProject(),source,'a');initial=m.editClip(initial,'a',{start:2,end:6,speed:.5,grade:{contrast:10}});
 initial=m.addClip(initial,{...source,id:'s2',name:'Second.mp4',duration:4},'b');
 if(batch){
  initial=m.addClip(initial,{...source,id:'s3',name:'Third.mp4',duration:4},'c');
  initial=m.addClip(initial,{...source,id:'s4',name:'Fourth.mp4',duration:2},'d');
 }
 function element(){
  return {events:{},attrs:{},style:{setProperty(key,value){this[key]=value;}},children:[],hidden:true,disabled:false,value:'',captures:new Set(),
   addEventListener(name,fn){this.events[name]=fn;},setAttribute(k,v){this.attrs[k]=v;},removeAttribute(k){delete this.attrs[k];},
   replaceChildren(...children){this.children=children;this.rebuilds=(this.rebuilds??0)+1;},append(...children){this.children.push(...children);},getBoundingClientRect(){return {width:240,left:0,right:240};},
   setPointerCapture(id){this.captures.add(id);},hasPointerCapture(id){return this.captures.has(id);},releasePointerCapture(id){this.captures.delete(id);},focus(){}};
 }
 const ids=['visualTimeline','visualTrack','visualSeek','visualTime','visualPlayhead','visualTrimStart','visualTrimEnd','visualGhost','visualTrimHint','projectSeek','projectTime'];
 if(batch||workflow)extras=true;
 if(extras)ids.push('visualViewport','visualRail','visualZoom','visualSnap');
 if(batch)ids.push('visualMulti','visualReorder','visualBatchActions','visualBatchCount','visualSelectAll','visualClearSelected','visualBatchDuplicate','visualBatchDelete','visualReorderHint','visualDropLine','visualRuler');
 if(workflow)ids.push('visualMode62','rippleIn62','rippleOut62');
 const e=Object.fromEntries(ids.filter(id=>!missing.includes(id)).map(id=>[id,element()]));
 if(workflow)e.projectSeek.value='2';
 if(extras){
  e.visualViewport.clientWidth=240;e.visualViewport.scrollLeft=0;e.visualSnap.checked=true;
  e.visualTrack.getBoundingClientRect=()=>({width:240*parseFloat(e.visualRail.style.width||'100%')/100,left:-e.visualViewport.scrollLeft,top:50,bottom:98});
 }
 const calls={commits:[],choices:[],stops:0},sources=new Map([['s1',{url:'blob:first'}],['s2',{url:'blob:second'}]]);
 if(batch){sources.set('s3',{url:'blob:third'});sources.set('s4',{url:'blob:fourth'});}
 const timers=new Map(),decode={created:0,seeks:[],loads:[],unloads:0,active:0,peak:0,release:null};
 let timerId=0,copyId=0;
 function createElement(tag){
  if(tag==='video'){decode.created++;return {videoWidth:640,videoHeight:360};}
  if(tag==='canvas')return {getContext:()=>({fillRect(){},drawImage(){}}),toDataURL:()=> 'data:image/jpeg;base64,TEST'};
  return element();
 }
 async function loadVideo(video,url,signal){
  decode.loads.push(url);video.active=true;decode.active++;decode.peak=Math.max(decode.peak,decode.active);
  if(!deferDecode)return;
  await new Promise((resolve,reject)=>{
    decode.release=resolve;signal.addEventListener('abort',()=>reject(new Error('aborted')),{once:true});
  });
 }
 const unload=v=>{if(v.active){v.active=false;decode.active--;decode.unloads++;}};
 const ctx={$:id=>e[id],editorCore:oldCore?{...m,trimRangeAtOffset:undefined,trimTimelineClip:undefined,reorderClips:undefined,removeClips:undefined,duplicateClips:undefined}:m,
   owner:initial,selected:'a',loading:false,previewReady:true,blocked:false,document:{hidden:false,createElement},sources,
   setTimeout(fn){const id=++timerId;timers.set(id,fn);return id;},clearTimeout(id){timers.delete(id);},AbortController,
   loadVideo,seekVideo:async(v,time)=>{decode.seeks.push(time);},unload,fitFrame:m.fitFrame,
   player:{paused:true},sequenceRun:null,sequenceCompleted:false,time:2,clipSpeed:m.clipSpeed,locateTimelineTime:m.locateTimelineTime,
   project:()=>ctx.owner,current:()=>ctx.owner.clips.find(c=>c.id===ctx.selected),timeline:()=>m.buildTimeline(ctx.owner),
   busy:()=>ctx.blocked,uuid:()=> 'copy-'+(++copyId),stamp:t=>String(t),errorText:e=>e.message,status(){},
   syncProjectTransport(){ctx.syncVisualTimeline(ctx.timeline(),ctx.time);},
   previewStop(){calls.stops++;ctx.sequenceRun=null;ctx.sequenceCompleted=false;ctx.player.paused=true;ctx.syncProjectTransport();},
   commit(next,id,reload){calls.commits.push({next,id,reload});ctx.owner=next;ctx.selected=id;ctx.syncProjectTransport();},
   choose(id,options){calls.choices.push({id,time:options?.time});ctx.selected=id;
    if(options)ctx.time=m.timelineTimeForClip(ctx.timeline(),id,options.time);ctx.syncProjectTransport();}
 };
 const script=file('video-studio.mjs');
 runInNewContext(script.slice(script.indexOf('let visualOwner='),script.indexOf('async function choose(id')),ctx);
 ctx.initVisualTimeline();ctx.syncProjectTransport();
 const pointer=(handle,name,x,id=1,y=74)=>handle.events[name]({button:0,isPrimary:true,pointerId:id,clientX:x,clientY:y,preventDefault(){}});
 const flush=async()=>{for(const [id,fn] of [...timers]){timers.delete(id);fn();}await new Promise(resolve=>setImmediate(resolve));};
 return {ctx,m,initial,e,calls,sources,pointer,decode,flush,timers};
}
test('visual timeline proportions and playhead track the project without rebuilding during playback',async()=>{
 const {ctx,e,calls}=await visualTimelineHarness();
 assert.equal(e.visualTimeline.hidden,false);assert.equal(e.visualTrack.children.length,2);
 assert.ok(Math.abs(parseFloat(e.visualTrack.children[0].style.width)-200/3)<1e-9);
 assert.equal(e.visualTrack.children[0].attrs['aria-pressed'],'true');
 assert.equal(e.visualTrimStart.style['--handle-pos'],'0%');
 assert.ok(Math.abs(parseFloat(e.visualPlayhead.style['--playhead-pos'])-100/6)<1e-9);
 const first=e.visualTrack.children[0];ctx.time=6;ctx.syncProjectTransport();
 assert.equal(e.visualTrack.children[0],first);assert.equal(e.visualTrack.rebuilds,1);
 assert.equal(e.visualPlayhead.style['--playhead-pos'],'50%');
 e.visualTrack.children[1].onclick();assert.equal(calls.choices[0].id,'b');assert.equal(e.visualTrack.children[1].attrs['aria-pressed'],'true');
});
test('trim pointer drag previews without mutating, then creates exactly one speed-aware undoable change',async()=>{
 const {ctx,m,initial,e,calls,pointer}=await visualTimelineHarness(),handle=e.visualTrimStart;
 pointer(handle,'pointerdown',20);assert.equal(handle.hasPointerCapture(1),true);
 pointer(handle,'pointermove',40);assert.equal(ctx.owner,initial);assert.equal(calls.commits.length,0);
 assert.equal(e.visualGhost.hidden,false);assert.match(e.visualTrimHint.textContent,/2\.500–6\.000/);
 pointer(handle,'pointerup',40);assert.equal(calls.commits.length,1);
 assert.deepEqual(ctx.owner.clips[0],{...initial.clips[0],start:2.5});
 assert.equal(ctx.owner.clips[1],initial.clips[1]);assert.equal(m.totalDuration(ctx.owner),11);
 assert.equal(calls.commits[0].reload,true);assert.equal(e.visualGhost.hidden,true);assert.equal(handle.hasPointerCapture(1),false);
 pointer(handle,'pointerup',40);assert.equal(calls.commits.length,1);
 handle.events.keydown({key:'ArrowLeft',shiftKey:true,preventDefault(){}});
 assert.equal(calls.commits.length,2);assert.equal(ctx.owner.clips[0].start,2);
});
test('visual trim rejects stale/cancelled gestures, lost capture and unavailable sources',async()=>{
 for(const blocker of ['cancel','lost','escape','hidden','busy','loading','unready','source','project','selection','resize']){
  const {ctx,m,initial,e,calls,sources,pointer}=await visualTimelineHarness(),h=e.visualTrimEnd;
  pointer(h,'pointerdown',100);pointer(h,'pointermove',120);
  if(blocker==='cancel')pointer(h,'pointercancel',120);
  if(blocker==='lost')pointer(h,'lostpointercapture',120);
  if(blocker==='escape')h.events.keydown({key:'Escape',preventDefault(){}});
  if(blocker==='hidden')ctx.document.hidden=true;
  if(blocker==='busy')ctx.blocked=true;
  if(blocker==='loading')ctx.loading=true;
  if(blocker==='unready')ctx.previewReady=false;
  if(blocker==='source')sources.delete('s1');
  if(blocker==='project')ctx.owner=m.editClip(initial,'b',{title:'Changed'});
  if(blocker==='selection')ctx.selected='b';
  if(blocker==='resize')e.visualTrack.getBoundingClientRect=()=>({width:300});
  const before=ctx.owner;pointer(h,'pointerup',120);
  assert.equal(ctx.owner,before,blocker);assert.equal(calls.commits.length,0,blocker);
  assert.equal(e.visualGhost.hidden,true,blocker);
 }
 const old=await visualTimelineHarness({oldCore:true});assert.equal(old.e.visualTrimStart.disabled,true);
 old.pointer(old.e.visualTrimStart,'pointerdown',0);assert.equal(old.e.visualGhost.hidden,true);
 const incomplete=await visualTimelineHarness({missing:['visualGhost']});assert.equal(incomplete.e.visualTimeline.hidden,true);
});
test('visual scrub maps project time across clip speeds, updates both cursors and rejects stale pending seek',async()=>{
 const {ctx,m,initial,e,calls}=await visualTimelineHarness();
 e.visualSeek.value='9';e.visualSeek.events.input();
 assert.equal(e.projectSeek.value,'9');assert.equal(e.visualPlayhead.style['--playhead-pos'],'75%');assert.equal(calls.choices.length,0);
 e.visualSeek.events.change();assert.deepEqual(calls.choices[0],{id:'b',time:1});
 e.visualSeek.value='2';e.visualSeek.events.input();ctx.owner=m.editClip(initial,'b',{title:'New'});
 e.visualSeek.events.change();assert.equal(calls.choices.length,1);
 e.visualSeek.value='3';e.visualSeek.events.input();e.visualSeek.events.pointercancel();e.visualSeek.events.change();assert.equal(calls.choices.length,1);
 e.visualSeek.value='11';e.visualSeek.events.input();ctx.document.hidden=true;e.visualSeek.events.change();assert.equal(calls.choices.length,1);
});

test('visual scrub Home/End commit exact endpoints even without native range input events',async()=>{
 const {ctx,e,calls}=await visualTimelineHarness();let prevented=0;
 const press=key=>e.visualSeek.events.keydown({key,preventDefault(){prevented++;}});
 press('End');assert.equal(e.visualPlayhead.style['--playhead-pos'],'100%');assert.equal(e.projectSeek.value,'12');assert.equal(calls.choices.at(-1).id,'b');
 press('Home');assert.equal(e.visualPlayhead.style['--playhead-pos'],'0%');assert.equal(e.projectSeek.value,'0');assert.equal(calls.choices.at(-1).id,'a');assert.equal(prevented,2);
 ctx.document.hidden=true;press('End');assert.equal(calls.choices.length,2);assert.equal(prevented,2);
});

test('zoom scales the rail without editing project, centers playhead and invalidates geometry during trim',async()=>{
 const {ctx,initial,e,calls,pointer}=await visualTimelineHarness({extras:true});
 assert.equal(e.visualRail.style.width,'100%');
 ctx.time=6;ctx.syncProjectTransport();
 e.visualZoom.value='4';e.visualZoom.events.change();
 assert.equal(e.visualRail.style.width,'400%');assert.equal(e.visualViewport.scrollLeft,360);
 assert.equal(ctx.owner,initial);assert.equal(calls.commits.length,0);
 e.visualZoom.value='99';e.visualZoom.events.change();assert.equal(e.visualZoom.value,'4');
 const h=e.visualTrimEnd;pointer(h,'pointerdown',90);pointer(h,'pointermove',120);
 e.visualViewport.scrollLeft+=30;e.visualViewport.events.scroll();pointer(h,'pointerup',120);
 assert.equal(calls.commits.length,0);assert.equal(e.visualGhost.hidden,true);
 e.visualZoom.value='1';e.visualZoom.events.change();assert.equal(e.visualViewport.scrollLeft,0);
 ctx.owner=ctx.editorCore.newProject();ctx.selected=null;ctx.syncProjectTransport();
 assert.equal(e.visualZoom.value,'1');assert.equal(e.visualTimeline.hidden,true);
});
test('trim drag snaps only to legal nearby cuts, respects toggle and scales tolerance with zoom',async()=>{
 for(const [enabled,zoom,delta,expected,snapped] of [[true,1,3.9,8,true],[false,1,3.9,7.95,false],[true,4,3.8,7.9,false]]){
  const {ctx,e,calls,pointer}=await visualTimelineHarness({extras:true});
  e.visualSnap.checked=enabled;e.visualZoom.value=String(zoom);e.visualZoom.events.change();
  const h=e.visualTrimEnd,w=e.visualTrack.getBoundingClientRect().width;
  pointer(h,'pointerdown',50);pointer(h,'pointermove',50+delta*w/12);
  assert.equal(e.visualGhost.attrs['data-snapped']==='true',snapped);
  pointer(h,'pointerup',50+delta*w/12);
  assert.equal(calls.commits.length,1);assert.ok(Math.abs(ctx.owner.clips[0].end-expected)<1e-9);
 }
 const {ctx,e,calls,pointer}=await visualTimelineHarness({extras:true});const h=e.visualTrimStart;
 // Snapping to its opposite edge would violate minimum duration; do not mark as snapped.
 pointer(h,'pointerdown',10);pointer(h,'pointermove',170);
 assert.notEqual(e.visualGhost.attrs['data-snapped'],'true');
 pointer(h,'pointerup',170);assert.equal(calls.commits.length,1);
 assert.ok(ctx.owner.clips[0].end-ctx.owner.clips[0].start>=.1-1e-9);
});
test('pointer scrubbing snaps to cut while keyboard precision remains unsnapped',async()=>{
 const {e,calls}=await visualTimelineHarness({extras:true});
 e.visualSeek.events.pointerdown();e.visualSeek.value='7.8';e.visualSeek.events.input();
 assert.equal(e.projectSeek.value,'8');e.visualSeek.events.pointerup();e.visualSeek.events.change();
 assert.deepEqual(calls.choices[0],{id:'b',time:0});
 e.visualSeek.value='7.8';e.visualSeek.events.input();e.visualSeek.events.change();
 assert.deepEqual(calls.choices[1],{id:'a',time:5.9});
});
test('local thumbnails use one bounded decoder, source midpoint, cached frames and hide cleanup',async()=>{
 const {ctx,e,decode,flush}=await visualTimelineHarness({extras:true});
 await flush();assert.equal(decode.created,1);assert.equal(decode.peak,1);
 assert.deepEqual(decode.loads,['blob:first','blob:second']);assert.deepEqual(decode.seeks,[4,2]);
 assert.ok(e.visualTrack.children.every(b=>b.attrs['data-thumbnail']==='true'));
 ctx.selected='b';ctx.syncProjectTransport();await flush();assert.equal(decode.created,1);
 ctx.document.hidden=true;ctx.syncProjectTransport();
 assert.ok(e.visualTrack.children.every(b=>!b.attrs['data-thumbnail']&&!b.style.backgroundImage));
 ctx.document.hidden=false;ctx.syncProjectTransport();await flush();assert.equal(decode.created,2);assert.equal(decode.active,0);
 ctx.owner=ctx.editorCore.newProject();ctx.selected=null;ctx.syncProjectTransport();
 assert.equal(e.visualTrack.children.length,0);assert.equal(e.visualTimeline.hidden,true);
});
test('thumbnail decode is cancelled on stale project or playback, never paints old scope',async()=>{
 const {ctx,e,decode,flush}=await visualTimelineHarness({extras:true,deferDecode:true});
 await flush();assert.equal(decode.active,1);
 ctx.owner=ctx.editorCore.editClip(ctx.owner,'a',{start:3});ctx.syncProjectTransport();
 await flush();assert.equal(decode.peak,1);assert.ok(e.visualTrack.children.every(b=>!b.attrs['data-thumbnail']));
 ctx.player.paused=false;ctx.syncProjectTransport();await flush();
 assert.equal(decode.active,0);assert.ok(e.visualTrack.children.every(b=>!b.attrs['data-thumbnail']));
 ctx.player.paused=true;ctx.syncProjectTransport();await flush();
 ctx.document.hidden=true;ctx.syncProjectTransport();await flush();assert.equal(decode.active,0);
 assert.ok(e.visualTrack.children.every(b=>!b.attrs['data-thumbnail']));
});

test('multi-selection toggles independently of preview; batch duplicate/delete each make one edit',async()=>{
 const {ctx,m,initial,e,calls}=await visualTimelineHarness({batch:true});
 e.visualMulti.events.click();assert.equal(e.visualBatchCount.textContent,'1 selected');
 assert.equal(e.visualTrimStart.disabled,true);
 e.visualTrack.children[2].onclick();assert.equal(e.visualBatchCount.textContent,'2 selected');
 assert.equal(calls.choices.length,0);assert.equal(ctx.selected,'a');
 assert.equal(e.visualTrack.children[2].attrs['aria-pressed'],'true');
 ctx.visualClipAction('c',true);assert.equal(e.visualBatchCount.textContent,'1 selected');
 ctx.visualClipAction('c',true);assert.equal(e.visualBatchCount.textContent,'2 selected');
 e.visualBatchDuplicate.events.click();
 assert.deepEqual(ctx.owner.clips.map(c=>c.id),['a','b','c','copy-1','copy-2','d']);
 assert.equal(ctx.owner.clips[3].source,initial.clips[0].source);
 assert.equal(calls.commits.length,1);assert.equal(e.visualBatchCount.textContent,'2 selected');assert.equal(e.visualTrack.children[3].attrs['aria-pressed'],'true');assert.equal(e.visualTrack.children[4].attrs['aria-pressed'],'true');
 e.visualSelectAll.events.click();assert.equal(e.visualBatchCount.textContent,'6 selected');
 e.visualClearSelected.events.click();assert.equal(e.visualBatchDelete.disabled,true);
 e.visualSelectAll.events.click();e.visualBatchDelete.events.click();
 assert.equal(calls.commits.length,2);assert.equal(ctx.owner.clips.length,0);assert.equal(ctx.selected,null);
 assert.equal(e.visualTimeline.hidden,true);assert.equal(e.visualBatchActions.hidden,true);
 assert.equal(m.totalDuration(initial),18);
});
test('drag reordered selection as a group with drop indicator; keyboard reorder single clip',async()=>{
 const {ctx,initial,e,calls,pointer}=await visualTimelineHarness({batch:true});
 e.visualMulti.events.click();e.visualTrack.children[2].onclick();e.visualReorder.events.click();
 const block=e.visualTrack.children[0];
 pointer(block,'pointerdown',40);pointer(block,'pointermove',235);
 assert.equal(e.visualDropLine.hidden,false);assert.match(e.visualReorderHint.textContent,/Drop at end/);
 assert.equal(ctx.owner,initial);assert.equal(calls.commits.length,0);
 pointer(block,'pointerup',235);
 assert.deepEqual(ctx.owner.clips.map(c=>c.id),['b','d','a','c']);
 assert.equal(calls.commits.length,1);assert.equal(e.visualDropLine.hidden,true);
 block.onclick();assert.equal(calls.choices.length,0);
 e.visualMulti.events.click(); // single clip mode, reorder stays on
 const first=e.visualTrack.children[0];
 first.events.keydown({key:'ArrowRight',altKey:true,preventDefault(){}});
 assert.deepEqual(ctx.owner.clips.map(c=>c.id),['d','b','a','c']);assert.equal(calls.commits.length,2);
});
test('reorder cancels on stale scope, invalid geometry, pointer cancellation and no-op drops',async()=>{
 for(const blocker of ['cancel','lost','escape','hidden','busy','loading','source','project','resize','toggle','outside']){
  const {ctx,m,initial,e,calls,sources,pointer}=await visualTimelineHarness({batch:true});
  e.visualReorder.events.click();const block=e.visualTrack.children[0];
  pointer(block,'pointerdown',40);pointer(block,'pointermove',235);
  if(blocker==='cancel')pointer(block,'pointercancel',235);
  if(blocker==='lost')pointer(block,'lostpointercapture',235);
  if(blocker==='escape')block.events.keydown({key:'Escape',preventDefault(){}});
  if(blocker==='hidden')ctx.document.hidden=true;
  if(blocker==='busy')ctx.blocked=true;
  if(blocker==='loading')ctx.loading=true;
  if(blocker==='source')sources.delete('s1');
  if(blocker==='project')ctx.owner=m.editClip(initial,'b',{title:'Changed'});
  if(blocker==='resize')e.visualTrack.getBoundingClientRect=()=>({width:400,left:0});
  if(blocker==='toggle')e.visualReorder.events.click();
  const before=ctx.owner;pointer(block,'pointerup',235,1,blocker==='outside'?300:74);
  assert.equal(ctx.owner,before,blocker);assert.equal(calls.commits.length,0,blocker);
  assert.equal(e.visualDropLine.hidden,true,blocker);
 }
 const {e,calls,pointer}=await visualTimelineHarness({batch:true});
 e.visualReorder.events.click();const block=e.visualTrack.children[0];
 pointer(block,'pointerdown',15);pointer(block,'pointermove',2);pointer(block,'pointerup',2);block.onclick();
 assert.equal(calls.commits.length,0);assert.equal(calls.choices.length,0);
});
test('batch actions reject stale selection, unavailable source and old core; ruler zoom updates without playback rebuild',async()=>{
 const {ctx,m,initial,e,calls,sources}=await visualTimelineHarness({batch:true});
 assert.equal(e.visualRuler.hidden,false);const fitCount=e.visualRuler.children.length,renderCount=e.visualRuler.rebuilds;
 ctx.time=5;ctx.syncProjectTransport();assert.equal(e.visualRuler.rebuilds,renderCount);
 e.visualZoom.value='4';e.visualZoom.events.change();assert.ok(e.visualRuler.children.length>fitCount);
 e.visualMulti.events.click();sources.delete('s1');e.visualBatchDelete.events.click();assert.equal(calls.commits.length,0);
 ctx.owner=m.editClip(initial,'b',{title:'Changed'});e.visualBatchDuplicate.events.click();assert.equal(calls.commits.length,0);
 ctx.syncProjectTransport();assert.equal(e.visualBatchCount.textContent,'0 selected');
 const old=await visualTimelineHarness({batch:true,oldCore:true});assert.equal(old.e.visualMulti.disabled,true);assert.equal(old.e.visualReorder.disabled,true);
 old.e.visualMulti.events.click();old.e.visualBatchDelete.events.click();assert.equal(old.calls.commits.length,0);
});

async function audioHarness({deferDecode=false,panSupport=false,processingSupport=false,pcmSupport=false}={}){
 const {runInNewContext}=await import('node:vm'),m=await import('../../web/video-editor-core.mjs');
 const source={id:'s1',name:'Local.mp4',size:32,type:'video/mp4',duration:10,width:640,height:360};
 let initial=m.addClip(m.newProject(),source,'a');initial=m.editClip(initial,'a',{start:2,end:8,volume:.8});
 const ids=['audioPanel','audioFiles','audioTracks','audioClipWave','audioTrackEditor','audioOffset','audioStart','audioEnd','audioVolume','audioTrackFadeIn','audioTrackFadeOut',
  'audioTrackMute','audioApplyTrack','audioRemoveTrack','audioShowWave','audioWave','audioWaveStatus','clipAudioControls','clipMute','clipFadeIn','clipFadeOut','clipApplyAudio','clipDetachAudio','audioAutomation','audioAutomationTarget','audioKeyTime','audioKeyGain','audioKeySet','audioKeyList','audioCrossfade','audioCrossfadeTarget','audioCrossfadeSeconds','audioCrossfadeApply','cancelImport','importProgress','audioKeyGraph','audioKeyGraphHint','audioMixControls','audioPan','audioPanValue','audioFadeInCurve','audioFadeOutCurve','audioApplyMix','audioCrossfadeCurve','audioDuplicateTrack','audioProcessing','audioEQ','audioCompress','audioNormalize','audioNormalizeReset','audioProcessApply','audioNormalizationValue'];
 const calls={commits:0,stops:0,reads:0,draws:0,nodes:0,disconnects:0,resumes:0,media:[],revoked:[],status:[]};
 function element(){return {events:{},attrs:{},style:{},children:[],value:'',checked:false,hidden:true,disabled:false,
  addEventListener(k,f){this.events[k]=f;},setAttribute(k,v){this.attrs[k]=v;},append(...x){this.children.push(...x);},replaceChildren(...x){this.children=x;}};}
 const e=Object.fromEntries(ids.map(id=>[id,element()]));
 Object.assign(e.audioWave,{width:384,height:72,getContext:()=>({clearRect(){},fillRect(){calls.draws++;}})});
 Object.assign(e.audioKeyGraph,{width:640,height:180,getBoundingClientRect:()=>({left:0,top:0,width:640,height:180}),setPointerCapture(){},getContext:()=>({clearRect(){},fillRect(){},beginPath(){},moveTo(){},lineTo(){},stroke(){},arc(){},fill(){}})});
 const fileRef={size:32,name:'Local.mp4',type:'video/mp4',arrayBuffer:async()=>{calls.reads++;return new ArrayBuffer(32);}};
 const sources=new Map([['s1',{file:fileRef,url:'blob:local'}]]);
 let serial=0,releaseDecode=null;
 function media(){const el={...element(),duration:10,currentTime:0,paused:true,seeking:false,ended:false,playbackRate:1,volume:1,muted:false,
  load(){},removeAttribute(){this.src='';},pause(){this.paused=true;},play(){this.paused=false;return Promise.resolve();}};calls.media.push(el);return el;}
 const player=media();player.currentTime=3;
 class AudioContext{
  constructor(){this.state='suspended';this.destination={};this.gains=[];}
  createGain(){const gain={gain:{value:1},connect(){},disconnect(){calls.disconnects++;}};this.gains.push(gain);return gain;}
  createMediaElementSource(){calls.nodes++;return {connect(){},disconnect(){calls.disconnects++;}};}
  resume(){calls.resumes++;this.state='running';return Promise.resolve();}
 }
 if(pcmSupport){
  calls.voices=[];calls.decodes=0;
  AudioContext.prototype.sampleRate=48000;AudioContext.prototype.currentTime=0;
  AudioContext.prototype.decodeAudioData=function(){calls.decodes++;const buffer={duration:4,numberOfChannels:1,length:192000};
    return deferDecode?new Promise(resolve=>{releaseDecode=()=>resolve(buffer);}):Promise.resolve(buffer);};
  AudioContext.prototype.createBufferSource=function(){const voice={connect(){},disconnect(){this.disconnected=true;},start(...args){this.args=args;},stop(){this.stopped=true;}};calls.voices.push(voice);return voice;};
 }
 if(processingSupport){
  AudioContext.prototype.createBiquadFilter=function(){return {frequency:{value:0},Q:{value:0},gain:{value:0},connect(){},disconnect(){}};};
  AudioContext.prototype.createDynamicsCompressor=function(){return {threshold:{value:0},knee:{value:0},ratio:{value:0},attack:{value:0},release:{value:0},connect(){},disconnect(){}};};
 }
 if(panSupport)AudioContext.prototype.createStereoPanner=function(){return {pan:{value:0},connect(){},disconnect(){calls.disconnects++;}};};
 class OfflineAudioContext{
  decodeAudioData(){const buf={numberOfChannels:1,sampleRate:4,length:40,getChannelData:()=>Float32Array.from({length:40},(_,i)=>i%2?.5:0)};
   return deferDecode?new Promise(resolve=>{releaseDecode=()=>resolve(buf);}):Promise.resolve(buf);}
 }
 const ctx={$:id=>e[id],editorCore:m,player,window:{AudioContext,OfflineAudioContext},document:{hidden:false,createElement:tag=>tag==='audio'?media():element()},
  owner:initial,selected:'a',loading:false,previewReady:true,blocked:false,importAbort:null,generation:0,sources,AbortController,DOMException,setTimeout,clearTimeout,
  LIMITS:m.LIMITS,project:()=>ctx.owner,current:()=>ctx.owner.clips.find(c=>c.id===ctx.selected),timeline:()=>m.buildTimeline(ctx.owner),timelineTimeForClip:m.timelineTimeForClip,
  clipSpeed:m.clipSpeed,visualPercent:(a,b)=>String(b?100*a/b:0)+'%',busy:()=>ctx.blocked||!!ctx.importAbort,
  uuid:()=> 'new-'+(++serial),status:msg=>calls.status.push(msg),errorText:e=>e.message,
  previewStop(){calls.stops++;player.pause();ctx.stopIndependentAudio();},sync(){ctx.syncAudioUI();},
  commit(next,id){calls.commits++;ctx.owner=next;if(id)ctx.selected=id;ctx.applyClipAudioOutput(ctx.current());ctx.syncAudioUI();},
  signalCheck:s=>{if(s?.aborted)throw new DOMException('Aborted','AbortError');},aborted:()=>new DOMException('Aborted','AbortError'),
  waitFor:async(media,event,signal)=>{if(signal?.aborted)throw new DOMException('Aborted','AbortError');},
  unload:el=>{el.pause();el.removeAttribute('src');},URL:{createObjectURL:()=> 'blob:imported',revokeObjectURL:u=>calls.revoked.push(u)}
 };
 const script=file('video-studio.mjs');
 runInNewContext(script.slice(script.indexOf('let audioSelected='),script.indexOf('async function choose(id'))+'\nthis.audioState=()=>({mixer:audioMixer,nodes:independentNodes});',ctx);
 ctx.initAudioUI();ctx.syncAudioUI();
 return {ctx,m,initial,e,calls,sources,fileRef,player,releaseDecode:()=>releaseDecode?.()};
}
test('audio inspector mute/fades and detachment are local one-step edits; independent track edits retain source',async()=>{
 const {ctx,e,calls,m,initial,sources,player}=await audioHarness();
 assert.equal(e.clipApplyAudio.disabled,false);
 e.clipMute.checked=true;e.clipFadeIn.value='1';e.clipFadeOut.value='.5';e.clipApplyAudio.events.click();
 assert.equal(calls.commits,1);assert.equal(ctx.owner.clips[0].audio.muted,true);assert.equal(player.muted,true);
 assert.equal(ctx.owner.clips[0].volume,initial.clips[0].volume);
 e.clipMute.checked=false;e.clipApplyAudio.events.click();
 e.clipDetachAudio.events.click();assert.equal(calls.commits,3);
 assert.equal(ctx.owner.audioTracks.length,1);assert.equal(ctx.owner.clips[0].audio.muted,true);assert.equal(e.clipDetachAudio.disabled,true);
 assert.equal(ctx.owner.audioTracks[0].audio.muted,false);assert.equal(sources.size,1);
 e.audioOffset.value='1';e.audioVolume.value='40';e.audioTrackFadeIn.value='.75';e.audioApplyTrack.events.click();
 assert.equal(ctx.owner.audioTracks[0].offset,1);assert.equal(ctx.owner.audioTracks[0].volume,.4);assert.equal(calls.commits,4);
 e.audioRemoveTrack.events.click();assert.equal(ctx.owner.audioTracks,undefined);assert.equal(calls.commits,5);
 assert.equal(m.hasAudioEdits(ctx.owner),true);assert.equal(sources.size,1);
});
test('audio import adds independent track at project playhead without reading the file; rejects non-audio',async()=>{
 const {ctx,e,calls,sources,player}=await audioHarness();
 const file={name:'sound.wav',type:'audio/wav',size:1000,arrayBuffer:()=>{throw Error('must not read');}};
 await ctx.importIndependentAudio(file);
 assert.equal(calls.commits,1);assert.equal(ctx.owner.audioTracks[0].offset,1);
 assert.equal(ctx.owner.audioTracks[0].source.name,'sound.wav');assert.equal(sources.size,2);assert.equal(calls.reads,0);
 assert.equal(e.audioFiles.disabled,false);
 await ctx.importIndependentAudio({...file,type:'text/html'});assert.equal(calls.commits,1);assert.equal(sources.size,2);
});
test('audio preview routes clip and active independent tracks through gain nodes, stops independent media on pause',async()=>{
 const {ctx,m,player,calls,sources}=await audioHarness();
 assert.equal(ctx.primeAudioPreview(),null);
 const source={id:'s2',name:'sound.wav',type:'audio/wav',size:100,duration:10};sources.set('s2',{file:{size:100},url:'blob:sound'});
 ctx.owner=m.editClipAudio(ctx.owner,'a',{fadeIn:2});
 ctx.owner=m.addImportedAudio(ctx.owner,source,'sound',0);ctx.syncAudioUI();
 assert.equal(await ctx.primeAudioPreview(),true);assert.equal(calls.nodes,1);assert.equal(calls.resumes,1);
 player.paused=false;player.currentTime=3;
 assert.equal(ctx.syncAudioPreview(),true);await new Promise(resolve=>setImmediate(resolve));
 const state=ctx.audioState(),entry=state.nodes.get('sound');assert.ok(entry?.ready);assert.equal(entry.media.currentTime,1);
 assert.equal(ctx.syncAudioPreview(),true);assert.equal(state.mixer.clipGain.gain.value,.4);assert.equal(entry.gain.gain.value,1);
 assert.equal(state.mixer.master.gain.value,.5);assert.equal(calls.nodes,2);
 ctx.previewStop();assert.equal(state.nodes.size,0);assert.equal(entry.media.paused,true);assert.equal(state.mixer.master.gain.value,1);
 assert.equal(await ctx.primeAudioPreview(),true);assert.equal(calls.nodes,2);
});
function previewWavFixture(){
 const data=new ArrayBuffer(44+8000*4*2),v=new DataView(data);
 for(const [i,tag] of [[0,'RIFF'],[8,'WAVE'],[12,'fmt '],[36,'data']])for(let j=0;j<4;j++)v.setUint8(i+j,tag.charCodeAt(j));
 v.setUint32(4,data.byteLength-8,true);v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);
 v.setUint32(24,8000,true);v.setUint32(28,16000,true);v.setUint16(32,2,true);v.setUint16(34,16,true);v.setUint32(40,data.byteLength-44,true);
 return data;
}
test('W78 bounded WAV preview uses local PCM clock, trim, gain, one recovery and teardown',async()=>{
 const {ctx,m,player,calls,sources}=await audioHarness({pcmSupport:true});
 const bytes=previewWavFixture(),source={id:'wav',name:'sound.wav',type:'audio/wav',size:bytes.byteLength,duration:4};
 sources.set('wav',{file:{size:bytes.byteLength,arrayBuffer:async()=>bytes},url:'blob:wav'});
 ctx.owner=m.addImportedAudio(ctx.owner,source,'sound',0);await ctx.primeAudioPreview();
 player.paused=false;assert.equal(ctx.syncAudioPreview(),true);await new Promise(resolve=>setImmediate(resolve));
 const {mixer,nodes}=ctx.audioState(),entry=nodes.get('sound');
 assert.ok(entry.ready);assert.equal(calls.decodes,1);assert.equal(calls.nodes,1);assert.deepEqual(calls.voices[0].args,[0,1,3]);
 mixer.context.currentTime=.5;player.currentTime=3.5;assert.equal(ctx.syncAudioPreview(),true);assert.equal(entry.gain.gain.value,1);
 calls.voices[0].onended();assert.equal(ctx.syncAudioPreview(),true);assert.ok(calls.voices[0].stopped);
 assert.deepEqual(calls.voices[1].args,[0,1.5,2.5]);assert.equal(calls.decodes,1);
 ctx.previewStop();assert.equal(nodes.size,0);assert.ok(calls.voices[1].stopped);assert.ok(calls.voices.every(v=>v.disconnected));assert.equal(entry.pcm,null);
});
test('W89 a slow picture realigns decoded sound every time; sound that really ends early still stops after one retry',async()=>{
 const start=async()=>{
  const h=await audioHarness({pcmSupport:true}),bytes=previewWavFixture(),source={id:'wav',name:'sound.wav',type:'audio/wav',size:bytes.byteLength,duration:4};
  h.sources.set('wav',{file:{size:bytes.byteLength,arrayBuffer:async()=>bytes},url:'blob:wav'});
  h.ctx.owner=h.m.addImportedAudio(h.ctx.owner,source,'sound',0);await h.ctx.primeAudioPreview();
  h.player.paused=false;h.ctx.syncAudioPreview();await new Promise(resolve=>setImmediate(resolve));
  const {mixer,nodes}=h.ctx.audioState();return {...h,mixer,entry:nodes.get('sound')};
 };
 const {ctx,player,calls,mixer,entry}=await start();
 // The picture waits: no sound is repeated over a still frame.
 mixer.context.currentTime=.5;assert.equal(ctx.syncAudioPreview(),true);assert.equal(entry.gain.gain.value,0);assert.equal(calls.voices.length,1);
 // It moves at half speed: each time the sound restarts exactly at the picture.
 for(let i=1;i<=6;i++){
  mixer.context.currentTime=.5*i+.3;player.currentTime=3+.25*i;
  assert.equal(ctx.syncAudioPreview(),true,'correction '+i);
  assert.ok(Math.abs(calls.voices.at(-1).args[1]-(1+.25*i))<1e-9);assert.equal(calls.voices.length,i+1);assert.equal(entry.gain.gain.value,1);
  assert.equal(calls.voices[i-1].stopped,true);
 }
 assert.equal(calls.decodes,1);
 // A picture that never keeps up, or never moves, stops with a reason.
 for(const rate of [.5,0]){
  const slow=await start();let t=0,ok=true;
  while(ok&&t<30){t+=.1;slow.mixer.context.currentTime=t;slow.player.currentTime=3+Math.min(2.8,rate*t*.1);ok=slow.ctx.syncAudioPreview();}
  assert.equal(ok,false);assert.ok(t>9.9&&t<12.5,'stopped at '+t);assert.match(slow.calls.status.at(-1),/could not keep up/);assert.equal(slow.ctx.audioState().nodes.size,0);
 }
 const bad=await start();
 for(const [t,ok] of [[.3,true],[.6,false]]){
  bad.mixer.context.currentTime=t;bad.player.currentTime=3+t;bad.calls.voices.at(-1).onended();assert.equal(bad.ctx.syncAudioPreview(),ok);
 }
 assert.match(bad.calls.status.at(-1),/lost synchronization after recovery/);
});
test('W78 invalid WAV falls back to streaming and cancelled decode cannot start PCM',async()=>{
 for(const cancel of [false,true]){
  const {ctx,m,player,calls,sources,releaseDecode}=await audioHarness({pcmSupport:true,deferDecode:cancel});
  const bytes=previewWavFixture();if(!cancel)new DataView(bytes).setUint16(20,17,true);
  const source={id:'wav',name:'sound.wav',type:'audio/wav',size:bytes.byteLength,duration:4};
  sources.set('wav',{file:{size:bytes.byteLength,arrayBuffer:async()=>bytes},url:'blob:wav'});
  ctx.owner=m.addImportedAudio(ctx.owner,source,'sound',0);await ctx.primeAudioPreview();player.paused=false;ctx.syncAudioPreview();
  await new Promise(resolve=>setImmediate(resolve));
  if(cancel){assert.equal(calls.decodes,1);ctx.previewStop();releaseDecode();await new Promise(resolve=>setImmediate(resolve));assert.equal(ctx.audioState().nodes.size,0);}
  else{assert.equal(calls.decodes,0);assert.equal(calls.nodes,2);assert.ok(ctx.audioState().nodes.get('sound').ready);ctx.previewStop();}
  assert.equal(calls.voices.length,0);
 }
});

test('real waveform logic renders decoded peaks and discards hidden/stale jobs without raw media reads beyond cap',async()=>{
 const h=await audioHarness();await h.ctx.showAudioWaveform();
 assert.equal(h.calls.reads,1);assert.equal(h.calls.draws,96);assert.equal(h.e.audioWave.hidden,false);
 const large=await audioHarness();large.fileRef.size=13*1024*1024;await large.ctx.showAudioWaveform();
 assert.equal(large.calls.reads,0,'a large video is never read whole');assert.match(large.e.audioWaveStatus.textContent,/unavailable/);assert.equal(large.e.audioWave.hidden,true);
 const pending=await audioHarness({deferDecode:true});const job=pending.ctx.showAudioWaveform();
 await new Promise(resolve=>setImmediate(resolve));pending.ctx.document.hidden=true;pending.ctx.syncAudioUI();pending.releaseDecode();await job;
 assert.equal(pending.calls.draws,0);assert.equal(pending.e.audioWave.hidden,true);
});

test('independent audio startup is cancelled before playback on stale scope; simultaneous decoder limit fails closed',async()=>{
 const {ctx,m,player,calls,sources}=await audioHarness();
 const source={id:'s2',name:'sound.wav',type:'audio/wav',size:100,duration:10};sources.set('s2',{file:{size:100},url:'blob:sound'});
 ctx.owner=m.addImportedAudio(ctx.owner,source,'sound',0);await ctx.primeAudioPreview();
 let release;ctx.waitFor=(media,event,signal)=>new Promise((resolve,reject)=>{
  release=resolve;signal.addEventListener('abort',()=>reject(new Error('cancelled')),{once:true});
 });
 player.paused=false;assert.equal(ctx.syncAudioPreview(),true);
 const old=ctx.audioState().nodes.get('sound');assert.ok(old);ctx.previewStop();release();await new Promise(resolve=>setImmediate(resolve));
 assert.equal(ctx.audioState().nodes.size,0);assert.equal(old.media.paused,true);assert.equal(calls.nodes,2);
 for(let i=0;i<8;i++)ctx.owner=m.addImportedAudio(ctx.owner,source,'more-'+i,0);
 player.paused=false;assert.equal(ctx.syncAudioPreview(),false);assert.equal(player.paused,true);
 assert.match(calls.status.at(-1),/eight simultaneous/);assert.equal(ctx.audioState().nodes.size,0);
});

test('W32 offline audio render decodes each unique source once, schedules source trims and envelopes, cancels without rendering',async()=>{
 const {runInNewContext}=await import('node:vm'),core=await import('../../web/video-editor-core.mjs');
 const script=file('video-studio.mjs'),events=[],pans=[];
 const src={id:'wav',name:'audio.wav',type:'audio/wav',size:10,duration:6};
 let reads=0,created;
 class OfflineAudioContext{
   constructor(channels,length,rate){created={channels,length,rate};this.destination={};}
   async decodeAudioData(){events.push('decode');return {duration:6,numberOfChannels:1};}
   createBufferSource(){return {connect(){},start(...x){events.push(['start',...x]);}};}
   createGain(){return {connect(){},gain:{setValueAtTime(...x){events.push(['set',...x]);},linearRampToValueAtTime(...x){events.push(['ramp',...x]);}}};}
   createStereoPanner(){const p={pan:{value:0},connect(){}};pans.push(p);return p;}
   createBiquadFilter(){const n={frequency:{value:0},Q:{value:0},gain:{value:0},connect(){}};events.push(n);return n;}
   async startRendering(){events.push('render');return {duration:4};}
 }
 const audio={muted:false,fadeIn:1,fadeOut:1},track={id:'one',source:src,start:1,end:4,offset:0,speed:1,volume:.8,audio};
 const controller=new AbortController(),sources=new Map([['wav',{file:{size:10,arrayBuffer:async()=>{reads++;return new ArrayBuffer(10);}}}]]);
 const ctx={editorCore:core,window:{OfflineAudioContext},sources,AbortController,setTimeout,clearTimeout,aborted:()=>Error('cancelled'),signalCheck:s=>{if(s.aborted)throw Error('cancelled');}};
 runInNewContext(script.slice(script.indexOf('let localAudioPending='),script.indexOf('let audioStripState=')),ctx);
 runInNewContext(script.slice(script.indexOf('async function prepareExportAudio'),script.indexOf('async function recordClip')),ctx);
 assert.equal((await ctx.prepareExportAudio({duration:4,headroom:2,audioMix:[{nativeClip:true,source:{id:'not-a-decoder-source'}},track,{...track,id:'two',offset:2,audio:{...audio,pan:.5,eq:'low-cut',keyframes:[{time:1,gain:.2},{time:3,gain:.8}]}}]},controller.signal)).duration,4);
 assert.equal(reads,1);assert.deepEqual(created,{channels:2,length:176400,rate:44100});assert.equal(pans[0].pan.value,.5);assert.ok(events.some(e=>e.type==='highpass'&&e.frequency.value===90));
 assert.deepEqual(events.filter(e=>Array.isArray(e)&&e[0]==='start'),[['start',0,1,3],['start',2,1,2]]);
 assert.ok(events.some(e=>Array.isArray(e)&&e[0]==='ramp'&&e[1]===.4));
 assert.ok(events.some(e=>Array.isArray(e)&&e[0]==='set'&&e[1]===.2&&e[2]===2),'keyframe gain is separate from fade and base volume');
 assert.ok(events.some(e=>Array.isArray(e)&&e[0]==='ramp'&&e[1]===.8&&e[2]===4));
 controller.abort();await assert.rejects(ctx.prepareExportAudio({duration:4,audioMix:[track]},controller.signal),/cancelled/);assert.equal(reads,1);
});

test('cancelled native audio export drains before new export without overlapping decoders',async()=>{
 const {runInNewContext}=await import('node:vm'),script=file('video-studio.mjs');
 const ctx={AbortController,setTimeout,clearTimeout,aborted:()=>Error('cancelled'),signalCheck:s=>{if(s?.aborted)throw Error('cancelled');}};
 runInNewContext(script.slice(script.indexOf('let localAudioPending='),script.indexOf('// Same ordered processing graph')),ctx);
 const first=new AbortController(),second=new AbortController();let release,active=0,max=0,created=0;
 const track=()=>{active++;created++;max=Math.max(active,max);};
 const old=ctx.localAudioWork(()=>{track();return new Promise(resolve=>{release=()=>{active--;resolve('old private audio');};});},first.signal);
 const cancelled=assert.rejects(old,/cancelled/);
 await new Promise(resolve=>setImmediate(resolve));first.abort();await cancelled;
 const said=[];ctx.status=text=>said.push(text);assert.match(script,/localExportAudioWork\(operation,signal,drainTimeout=60000\)/);
 const fresh=ctx.localExportAudioWork(()=>{track();active--;return 'new audio';},second.signal);
 await new Promise(resolve=>setImmediate(resolve));assert.equal(created,1);assert.equal(active,1);assert.match(said.join(),/starts right after/,'the wait is explained');
 release();assert.equal(await fresh,'new audio');assert.equal(created,2);assert.equal(max,1);assert.equal(active,0);
});

test('export waiting for a cancelled audio decode remains abortable, bounded and fail-closed',async()=>{
 const {runInNewContext}=await import('node:vm'),script=file('video-studio.mjs');
 const ctx={AbortController,setTimeout,clearTimeout,aborted:()=>Error('cancelled'),signalCheck:s=>{if(s?.aborted)throw Error('cancelled');}};
 runInNewContext(script.slice(script.indexOf('let localAudioPending='),script.indexOf('// Same ordered processing graph')),ctx);
 const first=new AbortController();let release,calls=0;
 const old=ctx.localAudioWork(()=>new Promise(resolve=>{release=resolve;}),first.signal);
 const cancelled=assert.rejects(old,/cancelled/);
 await new Promise(resolve=>setImmediate(resolve));first.abort();await cancelled;
 const second=new AbortController(),start=()=>{calls++;return 7;};
 const waiting=ctx.localExportAudioWork(start,second.signal),cancelWaiting=assert.rejects(waiting,/cancelled/);
 second.abort();await cancelWaiting;assert.equal(runInNewContext('localAudioPending.waiters.size',ctx),0);
 await assert.rejects(ctx.localExportAudioWork(start,new AbortController().signal,1),/did not finish.*No file was saved/);
 assert.equal(calls,0);assert.equal(runInNewContext('localAudioPending.waiters.size',ctx),0);assert.throws(()=>ctx.localAudioWork(start,new AbortController().signal),/still finishing/);
 release();await new Promise(resolve=>setImmediate(resolve));
 assert.equal(await ctx.localExportAudioWork(start,new AbortController().signal),7);assert.equal(calls,1);
});

test('W32 audio drafts relink audio with the audio picker, preserve detached video IDs on collisions and restore in one edit',async()=>{
 const h=await draftHarness(),{ctx,elements,files,draft,m}=h;
 const wav=new File(['audio bytes'],'sound.wav',{type:'audio/wav'});
 let p=m.addClip(m.newProject(),h.saved.clips[0].source,'c1');
 p=m.detachClipAudio(p,'c1','det');p=m.addImportedAudio(p,{id:'sound',name:wav.name,size:wav.size,type:wav.type,duration:10},'music',2);
 const manifest=new File([draft.serializeVideoDraft(p)],'draft.json',{type:'application/json'});
 await ctx.openDraftFile(manifest);assert.match(elements.draftRelink.accept,/video/);
 await ctx.relinkDraftFile(files[0]);assert.match(elements.draftRelink.accept,/audio/);assert.match(elements.draftSource.textContent,/sound.wav · Audio/);
 await ctx.relinkDraftFile(files[1]);assert.equal(ctx.draftJob.staged.size,1);
 await ctx.relinkDraftFile(wav);assert.equal(ctx.draftJob.staged.size,2);assert.equal(elements.draftRestore.disabled,true);
 elements.draftConfirm.checked=true;ctx.restoreDraft();const restored=ctx.project();
 assert.equal(ctx.history.length,2);assert.equal(restored.clips[0].audio.muted,true);
 assert.notEqual(restored.clips[0].source.id,'same');assert.equal(restored.audioTracks[0].source.id,restored.clips[0].source.id);
 assert.equal(restored.audioTracks[1].source.id,'sound');assert.equal(ctx.sources.get('sound').file,wav);assert.equal(restored.audioTracks[1].offset,2);
});

test('W33 waveform cache reuses local decoded peaks on repeat and changed trims, with no extra file reads',async()=>{
 const h=await audioHarness();await h.ctx.showAudioWaveform();assert.equal(h.calls.reads,1);
 await h.ctx.showAudioWaveform();assert.equal(h.calls.reads,1);assert.match(h.e.audioWaveStatus.textContent,/Cached/);
 h.ctx.owner=h.m.editClip(h.ctx.owner,'a',{start:3,end:5});h.ctx.syncAudioUI();
 await h.ctx.showAudioWaveform();assert.equal(h.calls.reads,1);assert.match(h.e.audioWaveStatus.textContent,/Cached/);
 assert.equal(h.calls.draws,288);
});

test('W33 automation inspector adds, edits, removes keyframes and crossfades in single undoable commits',async()=>{
 const h=await audioHarness(),{ctx,e,calls,m,sources}=h;
 e.audioKeyTime.value='3';e.audioKeyGain.value='25';e.audioKeySet.events.click();
 assert.deepEqual(ctx.owner.clips[0].audio.keyframes,[{time:3,gain:.25}]);assert.equal(calls.commits,1);
 e.audioKeyGain.value='75';e.audioKeySet.events.click();assert.equal(ctx.owner.clips[0].audio.keyframes[0].gain,.75);
 e.audioKeyList.children[0].children[1].onclick();assert.equal(ctx.owner.clips[0].audio,undefined);
 const source={id:'music',name:'music.wav',type:'audio/wav',duration:4,size:100};sources.set('music',{file:{size:100},url:'blob:music'});
 ctx.owner=m.addImportedAudio(m.addImportedAudio(ctx.owner,source,'x',0),source,'y',0);ctx.syncAudioUI();
 e.audioTracks.children[0].children[0].onclick();e.audioCrossfadeTarget.value='y';e.audioCrossfadeSeconds.value='1';e.audioCrossfadeApply.events.click();
 assert.equal(ctx.owner.audioTracks[1].offset,3);assert.equal(ctx.owner.audioTracks[0].audio.fadeOut,1);assert.equal(ctx.owner.audioTracks[1].audio.fadeIn,1);
 assert.equal(calls.commits,4);
});

test('audit: cancelling stale waveform work releases UI immediately but prevents overlapping native decoder jobs',async()=>{
 const h=await audioHarness({deferDecode:true});
 const first=h.ctx.showAudioWaveform();await new Promise(resolve=>setImmediate(resolve));
 assert.equal(h.calls.reads,1);
 h.ctx.document.hidden=true;h.ctx.syncAudioUI();await first;
 assert.equal(h.e.audioWave.hidden,true);
 h.ctx.document.hidden=false;h.ctx.syncAudioUI();assert.equal(h.e.audioShowWave.disabled,false);
 await h.ctx.showAudioWaveform();assert.equal(h.calls.reads,1);assert.match(h.e.audioWaveStatus.textContent,/still finishing/);
 h.releaseDecode();await new Promise(resolve=>setImmediate(resolve));
 const retry=h.ctx.showAudioWaveform();await new Promise(resolve=>setImmediate(resolve));assert.equal(h.calls.reads,2);
 h.releaseDecode();await retry;assert.equal(h.e.audioWave.hidden,false);
});

test('audit: upcoming crossfade track is prepared while silent and activates only at its timeline offset',async()=>{
 const {ctx,m,player,calls,sources}=await audioHarness();
 const source={id:'next',name:'music.wav',type:'audio/wav',duration:5,size:100};
 sources.set('next',{file:{size:100},url:'blob:music'});
 ctx.owner=m.addImportedAudio(ctx.owner,source,'future',1.5);
 assert.equal(await ctx.primeAudioPreview(),true);player.paused=false;player.currentTime=3;
 assert.equal(ctx.syncAudioPreview(),true);await new Promise(resolve=>setImmediate(resolve));
 const node=ctx.audioState().nodes.get('future');assert.ok(node?.loaded);assert.equal(node.media.paused,true);assert.equal(node.gain.gain.value,0);
 player.currentTime=3.6;assert.equal(ctx.syncAudioPreview(),true);await new Promise(resolve=>setImmediate(resolve));
 assert.equal(node.ready,true);assert.equal(node.media.paused,false);
 ctx.previewStop();assert.equal(ctx.audioState().nodes.size,0);
});

test('audit: audio import re-enables Cancel after a previous cancellation and completes progress',async()=>{
 const {ctx,e}=await audioHarness();e.cancelImport.disabled=true;
 const file={name:'voice.wav',type:'audio/wav',size:1000};
 await ctx.importIndependentAudio(file);assert.equal(e.cancelImport.disabled,false);assert.equal(e.importProgress.value,1);
});

test('W34 graph pointer editing, mix controls and soundtrack duplication commit independently',async()=>{
 const {ctx,e,calls,m,sources,player}=await audioHarness({panSupport:true});
 const pointer=(x,y)=>({clientX:x,clientY:y,pointerId:1,button:0,preventDefault(){}});
 const graph=e.audioKeyGraph.events;
 graph.pointerdown(pointer(320,90));assert.equal(calls.commits,0);
 graph.pointerup(pointer(320,90));assert.equal(calls.commits,1);
 assert.deepEqual(ctx.owner.clips[0].audio.keyframes,[{time:5,gain:.5}]);
 graph.pointerdown(pointer(320,90));graph.pointermove(pointer(423,51));graph.pointercancel(pointer(423,51));
 assert.equal(calls.commits,1);
 graph.pointerdown(pointer(320,90));graph.pointermove(pointer(423,51));graph.pointerup(pointer(423,51));
 assert.equal(calls.commits,2);
 assert.ok(Math.abs(ctx.owner.clips[0].audio.keyframes[0].time-6)<.01);
 assert.equal(ctx.owner.clips[0].audio.keyframes[0].gain,.75);
 e.audioPan.value='-50';e.audioFadeInCurve.value='equal-power';e.audioFadeOutCurve.value='linear';e.audioApplyMix.events.click();
 assert.equal(ctx.owner.clips[0].audio.pan,-.5);assert.equal(ctx.owner.clips[0].audio.fadeInCurve,'equal-power');
 await ctx.primeAudioPreview();player.paused=false;ctx.syncAudioPreview();
 assert.equal(ctx.audioState().mixer.clipPan.pan.value,-.5);
 const source={id:'music',name:'music.wav',type:'audio/wav',duration:2,size:100};sources.set('music',{file:{size:100},url:'blob:music'});
 ctx.owner=m.addImportedAudio(ctx.owner,source,'x',0);ctx.syncAudioUI();e.audioTracks.children[0].children[0].onclick();
 e.audioDuplicateTrack.events.click();
 assert.equal(ctx.owner.audioTracks.length,2);assert.equal(ctx.owner.audioTracks[1].offset,2);
 assert.equal(ctx.owner.audioTracks[1].source.id,ctx.owner.audioTracks[0].source.id);
 assert.equal(calls.commits,4);
});

test('W35 audio quality applies in separate undoable operations, routes preview and rejects stale analysis',async()=>{
 const {ctx,e,calls,player}=await audioHarness({processingSupport:true});
 await e.audioNormalize.events.click();
 const gain=ctx.owner.clips[0].audio.normalization;
 assert.ok(Math.abs(gain-Math.pow(10,-3/20)/.5)<1e-9);assert.equal(calls.commits,1);
 e.audioEQ.value='voice';e.audioCompress.checked=true;e.audioProcessApply.events.click();
 assert.equal(calls.commits,2);assert.equal(ctx.owner.clips[0].audio.eq,'voice');
 await ctx.primeAudioPreview();player.paused=false;assert.equal(ctx.syncAudioPreview(),true);
 const mixer=ctx.audioState().mixer;
 assert.equal(mixer.processing.length,5);assert.equal(mixer.processing[0].gain.value,gain);
 assert.deepEqual(Array.from(mixer.processing.slice(1,4),n=>n.type),['highpass','peaking','lowpass']);
 assert.equal(mixer.processing[4].ratio.value,8);assert.equal(mixer.peakControl.ratio.value,20);
 player.paused=true;e.audioNormalizeReset.events.click();assert.equal(ctx.owner.clips[0].audio.normalization,undefined);assert.equal(calls.commits,3);
 const pending=await audioHarness({deferDecode:true,processingSupport:true});
 const job=pending.e.audioNormalize.events.click();await new Promise(resolve=>setImmediate(resolve));
 pending.ctx.owner=pending.m.editClip(pending.ctx.owner,'a',{end:7});pending.ctx.syncAudioUI();pending.releaseDecode();await job;
 assert.equal(pending.calls.commits,0);assert.equal(pending.ctx.owner.clips[0].audio,undefined);
});
test('W35 unsupported processing fails preview closed rather than silently playing original',async()=>{
 const {ctx,e,player,calls}=await audioHarness();
 e.audioEQ.value='voice';e.audioProcessApply.events.click();await ctx.primeAudioPreview();
 player.paused=false;assert.equal(ctx.syncAudioPreview(),false);assert.equal(player.paused,true);
 assert.ok(calls.status.some(x=>x.includes('EQ is unavailable')));
});

test('W36 composites timed layers in order and restores transform/opacity even on missing image',async()=>{
 const {runInNewContext}=await import('node:vm'),m=await import('../../web/video-editor-core.mjs'),script=file('video-studio.mjs');
 const image={id:'img',name:'logo.png',type:'image/png',size:1,duration:0,width:100,height:50};
 let p=m.addClip(m.newProject(),{id:'vid',name:'v.mp4',type:'video/mp4',size:10,duration:4,width:640,height:360},'c');
 p=m.addVisualLayer(p,'c',image,'a');p=m.editVisualLayer(p,'c','a',{start:1,end:3,x:.5,y:.5,scale:.5,opacity:.4});
 const bitmap={width:100,height:50},sources=new Map([['img',{bitmap}]]),ctx={editorCore:m,sources};
 runInNewContext(script.slice(script.indexOf('function drawVisualLayers('),script.indexOf('function drawTitle(')),ctx);
 const events=[],canvas={save(){events.push('save');},restore(){events.push('restore');},translate(...v){events.push(v);},rotate(v){events.push(v);},drawImage(...v){events.push([this.globalAlpha,...v]);}};
 ctx.drawVisualLayers(canvas,640,360,p.clips[0],.5);assert.deepEqual(events,[]);
 ctx.drawVisualLayers(canvas,640,360,p.clips[0],2);
 assert.deepEqual(events,['save',[320,180],0,[.4,bitmap,-160,-80,320,160],'restore']);
 sources.clear();assert.throws(()=>ctx.drawVisualLayers(canvas,640,360,p.clips[0],2),/missing/);
});
test('W36 draft restore relinks image picker and remaps image IDs without replacing history assets',async()=>{
 const h=await draftHarness(),{ctx,elements,draft,m,files}=h;
 const image=new File(['image'],'logo.png',{type:'image/png'}),metadata={id:'logo',name:image.name,type:image.type,size:image.size,duration:0,width:12,height:8};
 const p=m.addVisualLayer(h.saved,'c1',metadata,'layer');
 const existing={file:image,url:'blob:old-image',bitmap:{width:12,height:8,close(){}}};ctx.sources.set('logo',existing);
 let closes=0;ctx.window={createImageBitmap(){}};ctx.decodeOverlayImage=async()=>({width:12,height:8,close(){closes++;}});
 await ctx.openDraftFile(new File([draft.serializeVideoDraft(p)],'layers.json',{type:'application/json'}));
 await ctx.relinkDraftFile(files[0]);assert.match(elements.draftRelink.accept,/image\/png/);
 await ctx.relinkDraftFile(image);assert.equal(ctx.draftJob.staged.get('logo').bitmap.width,12);
 await ctx.relinkDraftFile(files[1]);elements.draftConfirm.checked=true;ctx.restoreDraft();
 const restored=ctx.project(),id=restored.clips[0].visualLayers[0].source.id;
 assert.notEqual(id,'logo');assert.equal(ctx.sources.get(id).file,image);assert.ok(ctx.sources.get(id).bitmap);
 assert.equal(closes,0);assert.equal(restored.clips[0].visualLayers[0].start,p.clips[0].start);
});
test('W36 bitmap decode cancellation closes late results and prevents overlapping decode jobs',async()=>{
 const {runInNewContext}=await import('node:vm'),script=file('video-studio.mjs');let release,closes=0;
 const ctx={window:{createImageBitmap:()=>new Promise(resolve=>{release=resolve;})},setTimeout,clearTimeout,AbortController,aborted:()=>Error('cancelled'),signalCheck:s=>{if(s?.aborted)throw Error('cancelled');}};
 runInNewContext(script.slice(script.indexOf('let overlayDecodePending='),script.indexOf('let layerSelection=')),ctx);
 const controller=new AbortController(),job=ctx.decodeOverlayImage({},controller.signal);await new Promise(resolve=>setImmediate(resolve));controller.abort();await assert.rejects(job,/cancelled/);
 await assert.rejects(ctx.decodeOverlayImage({},new AbortController().signal),/still finishing/);
 release({close(){closes++;}});await new Promise(resolve=>setImmediate(resolve));assert.equal(closes,1);
});
test('W36 image import inspector, edit, order and removal commit only checked changes',async()=>{
 const {runInNewContext}=await import('node:vm'),m=await import('../../web/video-editor-core.mjs'),script=file('video-studio.mjs');
 const ids=['visualLayerPanel','visualLayerFile','visualLayerList','visualLayerEditor','visualLayerStart','visualLayerEnd','visualLayerX','visualLayerY','visualLayerScale','visualLayerRotation','visualLayerOpacity','visualLayerVisible','visualLayerApply','visualLayerRemove','visualLayerBack','visualLayerFront','visualLayerHint'];
 const make=()=>({events:{},value:'',checked:false,children:[],addEventListener(k,f){this.events[k]=f;},replaceChildren(...children){this.children=children;}});
 const e=Object.fromEntries(ids.map(id=>[id,make()])),sources=new Map(),events=[];let serial=0,closes=0;
 const owner=m.addClip(m.newProject(),{id:'vid',name:'base.mp4',type:'video/mp4',size:10,duration:4,width:640,height:360},'c');
 const ctx={$:id=>e[id],owner,editorCore:m,sources,project:()=>ctx.owner,current:()=>ctx.owner.clips[0],
   busy:()=>!!ctx.importAbort,loading:false,previewReady:true,generation:0,importAbort:null,
   document:{hidden:false,createElement:()=>make()},window:{createImageBitmap:async()=>({width:10,height:10,close(){closes++;}})},
   status:msg=>events.push(msg),errorText:e=>e.message,previewStop(){},sync(){ctx.syncVisualLayerUI();},commit(next){events.push('commit');ctx.owner=next;ctx.sync();},
   uuid:()=> 'new-'+(++serial),URL:{createObjectURL:()=> 'blob:image',revokeObjectURL(){}},
   AbortController,setTimeout,clearTimeout,signalCheck:s=>{if(s?.aborted)throw Error('cancelled');},aborted:()=>Error('cancelled')};
 runInNewContext(script.slice(script.indexOf('let overlayDecodePending='),script.indexOf('function commit(next,')),ctx);
 ctx.initVisualLayers();ctx.sync();
 await ctx.importVisualLayer({name:'logo.png',type:'image/png',size:20});
 assert.equal(ctx.owner.clips[0].visualLayers.length,1);assert.equal(sources.size,1);assert.equal(e.visualLayerList.children.length,1);
 e.visualLayerX.value='20';e.visualLayerOpacity.value='40';e.visualLayerApply.events.click();assert.equal(ctx.owner.clips[0].visualLayers[0].x,.2);
 e.visualLayerScale.value='0';e.visualLayerApply.events.click();assert.equal(ctx.owner.clips[0].visualLayers[0].scale,.3);
 await ctx.importVisualLayer({name:'second.png',type:'image/png',size:20});assert.equal(ctx.owner.clips[0].visualLayers.length,2);
 const second=ctx.owner.clips[0].visualLayers[1].id;e.visualLayerBack.events.click();assert.equal(ctx.owner.clips[0].visualLayers[0].id,second);
 e.visualLayerRemove.events.click();assert.equal(ctx.owner.clips[0].visualLayers.length,1);assert.equal(closes,0,'history retains removed image');
 assert.equal(events.filter(x=>x==='commit').length,5);
});
test('W36.1 proxy sampling selects deterministic times, validates dimensions and cleans partial frames on cancellation',async()=>{
 const {runInNewContext}=await import('node:vm'),m=await import('../../web/video-editor-core.mjs'),script=file('video-studio.mjs');
 const source={id:'pip',name:'pip.mp4',type:'video/mp4',size:10,duration:.5,width:640,height:360};
 const probe={currentTime:0,readyState:2,seeking:false},times=[],closed=[];
 const ctx={editorCore:m,AbortController,setTimeout,clearTimeout,signalCheck:s=>{if(s?.aborted)throw Error('cancelled');},
  seekVideo:async(p,t)=>{p.currentTime=t;times.push(t);},acquireDecoderFrame81:async v=>({source:v,release(){}}),document:{createElement(){return {getContext:()=>({drawImage(){},clearRect(){}})};}},
  decodeOverlayImage:async scratch=>({width:scratch.width,height:scratch.height,at:probe.currentTime,close(){closed.push(this.at);}})};
 runInNewContext(script.slice(script.indexOf('async function sampleMovingLayer('),script.indexOf('let layerSelection=')),ctx);
 const first=await ctx.sampleMovingLayer(probe,source,new AbortController().signal);
 assert.equal(first.length,6);assert.deepEqual(times,[0,1/12,2/12,3/12,4/12,5/12]);assert.ok(first.every(f=>f.width===320&&f.height===180));
 const controller=new AbortController();
 await assert.rejects(ctx.sampleMovingLayer(probe,source,controller.signal,done=>{if(done===2)controller.abort();}),/cancelled/);
 assert.deepEqual(closed,[0,1/12]);
 ctx.decodeOverlayImage=async()=>({width:1,height:1,close(){closed.push('invalid');}});
 await assert.rejects(ctx.sampleMovingLayer(probe,source,new AbortController().signal),/dimensions changed/);
 assert.equal(closed.at(-1),'invalid');
});
test('W36.1 compositor chooses successive and looped proxy frames; missing frames fail closed',async()=>{
 const {runInNewContext}=await import('node:vm'),m=await import('../../web/video-editor-core.mjs'),script=file('video-studio.mjs');
 const src={id:'base',name:'base.mp4',type:'video/mp4',size:10,duration:5,width:640,height:360};
 const pip={...src,id:'pip',duration:1};let p=m.addVisualLayer(m.addClip(m.newProject(),src,'c'), 'c',pip,'v');
 p=m.editVisualLayer(p,'c','v',{loop:true,end:4});
 const frames=Array.from({length:12},(_,i)=>({width:320,height:180,i})),ctx={editorCore:m,sources:new Map([['pip',{frames}]])};
 runInNewContext(script.slice(script.indexOf('function drawVisualLayers('),script.indexOf('function drawTitle(')),ctx);
 const seen=[],target={save(){},restore(){},translate(){},rotate(){},drawImage(f){seen.push(f.i);}};
 for(const t of [0,.5,1.5,2.25,4])ctx.drawVisualLayers(target,640,360,p.clips[0],t);
 assert.deepEqual(seen,[0,6,6,3]);
 frames[6]=null;assert.throws(()=>ctx.drawVisualLayers(target,640,360,p.clips[0],.5),/missing/);
});
test('W36.1 draft moving overlays relink their own video, retain proxy frames and remap collisions',async()=>{
 const h=await draftHarness(),{ctx,elements,draft,m,files}=h;
 const video=new File(['motion'],'pip.mp4',{type:'video/mp4'}),metadata={id:'pip',name:video.name,type:video.type,size:video.size,duration:2,width:640,height:360};
 const p=m.addVisualLayer(h.saved,'c1',metadata,'layer');
 const existing={url:'blob:old',file:video,frames:[{}]};ctx.sources.set('pip',existing);
 ctx.window={createImageBitmap(){}};let sampled=0;
 const frames=Array.from({length:24},()=>({width:320,height:180,close(){}}));
 ctx.sampleMovingLayer=async(probe,source)=>{assert.equal(source.id,'pip');sampled++;return frames;};
 h.setDecoder((probe,url)=>{if(h.urls.get(url)===video)probe.duration=2;});
 await ctx.openDraftFile(new File([draft.serializeVideoDraft(p)],'pip.json',{type:'application/json'}));
 await ctx.relinkDraftFile(files[0]);await ctx.relinkDraftFile(video);assert.equal(sampled,1);
 assert.equal(ctx.draftJob.staged.get('pip').frames,frames);
 await ctx.relinkDraftFile(files[1]);elements.draftConfirm.checked=true;ctx.restoreDraft();
 const layer=ctx.project().clips[0].visualLayers[0];assert.notEqual(layer.source.id,'pip');
 assert.equal(ctx.sources.get(layer.source.id).frames,frames);assert.equal(layer.mediaStart,0);
});
test('W36.1 direct drag is transient, commits once and cancels after pointer loss or stale geometry',async()=>{
 const {runInNewContext}=await import('node:vm'),m=await import('../../web/video-editor-core.mjs'),script=file('video-studio.mjs');
 const src={id:'base',name:'base.mp4',type:'video/mp4',size:10,duration:5,width:640,height:360},img={id:'i',name:'logo.png',type:'image/png',size:10,duration:0,width:100,height:100};
 const owner=m.addVisualLayer(m.addClip(m.newProject(),src,'c'),'c',img,'l');
 let rect={left:0,top:0,width:640,height:360},commits=0,painted;
 const events={},canvas={width:640,height:360,hidden:false,getBoundingClientRect:()=>rect,setPointerCapture(){},addEventListener(k,f){events[k]=f;}};
 const ctx={editorCore:m,owner,canvas,player:{paused:true,seeking:false,currentTime:1},project:()=>ctx.owner,current:()=>ctx.owner.clips[0],
  busy:()=>false,loading:false,previewReady:true,document:{hidden:false},status(){},errorText:e=>e.message,
  paint(){painted=ctx.visualLayerPreviewClip(ctx.current());},commit(p){commits++;ctx.owner=p;ctx.paint();}};
 runInNewContext(script.slice(script.indexOf('let layerSelection='),script.indexOf('function commit(next,')),ctx);
 ctx.syncVisualLayerUI=()=>{};ctx.initVisualLayerDrag();
 const pointer=(x,y)=>({clientX:x,clientY:y,pointerId:1,button:0,preventDefault(){}});
 events.pointerdown(pointer(480,90));events.pointermove(pointer(544,126));assert.equal(commits,0);
 assert.ok(Math.abs(painted.visualLayers[0].x-.85)<1e-9);
 events.pointerup(pointer(544,126));assert.equal(commits,1);assert.ok(Math.abs(ctx.current().visualLayers[0].y-.35)<1e-9);
 events.pointerdown(pointer(544,126));events.pointermove(pointer(600,160));events.pointercancel(pointer(600,160));
 assert.equal(commits,1);assert.equal(painted,ctx.current());
 events.pointerdown(pointer(544,126));events.pointermove(pointer(600,160));rect={...rect,width:700};events.pointerup(pointer(600,160));
 assert.equal(commits,1);assert.equal(painted,ctx.current());
});

test('W37 compositor applies outgoing mix opacity and black fade in the same canvas finish pass',async()=>{
 const {runInNewContext}=await import('node:vm'),m=await import('../../web/video-editor-core.mjs'),script=file('video-studio.mjs');
 const c={start:0,end:4,visualEffects:{fadeIn:1,fadeOut:1,dissolve:2}};
 const events=[],frames=[{id:0},{id:1},{id:2},{id:3}],ctx={editorCore:m};
 runInNewContext(script.slice(script.indexOf('function drawVisualFinish('),script.indexOf('function drawVisualLayers(')),ctx);
 const target={save(){events.push('save');},restore(){events.push('restore');},drawImage(f){events.push(['frame',f.id,this.globalAlpha]);},fillRect(){events.push(['black',this.globalAlpha]);}};
 ctx.drawVisualFinish(target,640,360,c,.5,{duration:2,frames});
 assert.deepEqual(events,['save',['frame',1,.75],'restore','save',['black',.5],'restore']);
 events.length=0;ctx.drawVisualFinish(target,640,360,c,3.5,{duration:2,frames});
 assert.deepEqual(events,['save',['black',.5],'restore']);
 events.length=0;ctx.drawVisualFinish(target,640,360,c,.5,{duration:2,frames},true);
 assert.deepEqual(events,['save',['black',.5],'restore']);
});
test('W37 outgoing dissolve sampler uses previous playback clock and releases frames on cancellation',async()=>{
 const {runInNewContext}=await import('node:vm'),m=await import('../../web/video-editor-core.mjs'),script=file('video-studio.mjs');
 const previous={source:{id:'a',duration:10,width:640,height:360},start:2,end:8,speed:2},incoming={start:1,end:4,visualEffects:{fadeIn:0,fadeOut:0,dissolve:1}};
 const probe={duration:10,videoWidth:640,videoHeight:360,currentTime:0},times=[],images=[];let unloaded=0,controller,samples=0;
 const ctx={editorCore:m,clipSpeed:m.clipSpeed,sources:new Map([['a',{url:'blob:a'}]]),AbortController,setTimeout,clearTimeout,
  document:{createElement:tag=>{if(tag==='video')return probe;const image={};images.push(image);return image;}},loadVideo:async()=>{},seekVideo:async(p,t)=>{p.currentTime=t;times.push(t);},
  signalCheck:s=>{if(s?.aborted)throw Error('cancelled');},acquireDecoderFrame81:async v=>({source:v,release(){}}),drawFrame:(v,_s,c,tr,skip)=>{assert.equal(c,previous);assert.equal(tr,null);assert.equal(skip,true);return true;},
  inFrame92:(t,end)=>Math.min(end-1e-6,t+.001),pictureTimes92:async()=>null,rightPicture92:async()=>{},
  decodeOverlayImage:async()=>{throw Error('Generated dissolve must not require the image decoder.');},unload:()=>unloaded++};
 runInNewContext(script.slice(script.indexOf('async function openOutgoing95('),script.indexOf('let layerSelection=')),ctx);
 const result=await ctx.prepareDissolveFrames(previous,incoming,640,360,new AbortController().signal);
 assert.equal(result.duration,1);assert.equal(result.frames.length,30);assert.ok(Math.abs(times[0]-8.001)<1e-9,'it goes on after the cut');assert.ok(Math.abs(times.at(-1)-(8.001+29/15))<1e-9);assert.equal(unloaded,1);
 assert.equal(new Set(result.frames.map(f=>f.image)).size,30);
 assert.ok(result.frames.every(f=>f.image.width===640&&f.image.height===360));
 result.frames.forEach(f=>f.close());assert.ok(images.every(i=>i.width===1&&i.height===1));
 controller=new AbortController();ctx.drawFrame=()=>{if(++samples===2)controller.abort();return true;};
 await assert.rejects(ctx.prepareDissolveFrames(previous,incoming,640,360,controller.signal),/cancelled/);
 assert.equal(images.length,32);assert.ok(images.every(i=>i.width===1&&i.height===1));assert.equal(unloaded,2);
});
test('W37 shared base renderer applies interpolated zoom/pan crop before overlays and titles',async()=>{
 const {runInNewContext}=await import('node:vm'),m=await import('../../web/video-editor-core.mjs'),script=file('video-studio.mjs');
 const source={id:'a',name:'a.mp4',type:'video/mp4',size:10,duration:4,width:640,height:360};
 let p=m.addClip(m.newProject(),source,'c');p=m.setMotionKey(p,'c',{time:0,zoom:1,x:0,y:.5});p=m.setMotionKey(p,'c',{time:4,zoom:3,x:1,y:.5});
 const calls=[],video={videoWidth:640,videoHeight:360,currentTime:2,readyState:2,seeking:false};
 const target={save(){},restore(){},fillRect(){},drawImage(...args){calls.push(args);}};
 const canvas={width:640,height:360,getContext:()=>target},ctx={canvas,player:video,editorCore:m,canColour:true,canTone:true,gradeFilter:m.gradeFilter,BASIC_KEYS:m.BASIC_KEYS,TONE_KEYS:m.TONE_KEYS,fitFrame:m.fitFrame,drawTitle(){calls.push('title');}};
 runInNewContext(script.slice(script.indexOf('function drawFrame('),script.indexOf('function drawVisualFinish(')),ctx);
 assert.equal(ctx.drawFrame(video,canvas,p.clips[0]),true);assert.deepEqual(calls,[[video,160,90,320,180,0,0,640,360],'title']);
});

test('W56 cut review disables empty drafts, recalculates times and applies only selected cuts with retained framing',async()=>{
 const h=await autoEditHarness(),{ctx,elements,initial}=h;
 elements.autoEditMode.value='reels';await ctx.analyzeAutoEdit();
 const card=elements.autoEditResults.children[0],review=card.children.find(el=>el.tag==='details');
 const rows=review.children[2].children,checks=rows.map(row=>row.children[0].children[0]),button=h.resultButtons()[0];
 assert.ok(checks.length>=2);for(const check of checks){check.checked=false;check.events.change();}
 assert.equal(button.disabled,true);assert.match(review.children[1].textContent,/Keeps 0.000 s/);assert.equal(h.commitCalls(),0);
 checks.at(-1).checked=true;checks.at(-1).events.change();assert.equal(button.disabled,false);
 assert.match(rows.at(-1).children[3].textContent,/Draft timeline: 0.000/);assert.equal(ctx.project(),initial);
 const framing=card.children.find(el=>el.tag==='label').children[0];framing.checked=true;framing.events.change();
 const cut=ctx.autoEditResult.suggestions.variants[0].segments.at(-1);button.events.click();
 assert.equal(h.commitCalls(),1);assert.equal(ctx.project().clips.length,1);assert.equal(ctx.project().clips[0].start,cut.start);
 assert.equal(ctx.project().aspect??'source',initial.aspect??'source');ctx.browseHistory(-1);assert.equal(ctx.project(),initial);
});


test('W61 verified batch relink accepts out-of-order sources, rejects same-metadata changed bytes, remaps bin IDs and commits atomically',async()=>{
 const h=await draftHarness(),{ctx,elements,prior,files,saved,draft,m,fingerprints}=h;
 const p=m.assignMediaBin61(m.assignMediaBin61(saved,'same','Camera A'),'other','B-roll');
 const entries=[];for(const [i,f] of files.entries())entries.push({sourceId:i?'other':'same',fingerprint:await fingerprints.fingerprintVideoDraftSource(f)});
 const manifest=new File([draft.serializeVerifiedVideoDraft(p,entries)],'draft.json',{type:'application/json'});
 await ctx.openDraftFile(manifest);assert.equal(elements.draftBatch61.disabled,false);
 const wrong=new File(['xyz'],files[0].name,{type:files[0].type});
 await ctx.relinkDraftBatch61([files[1],wrong]);
 assert.equal(ctx.project(),prior);assert.deepEqual([...ctx.draftJob.staged.keys()],['other']);
 assert.match(elements.draftMissing61.textContent,/1 of 2.*same.mp4/);assert.equal(elements.draftRestore.hidden,true);
 await ctx.relinkDraftBatch61([files[0]]);assert.equal(ctx.draftJob.staged.size,2);assert.equal(elements.draftRestore.disabled,true);
 elements.draftConfirm.checked=true;ctx.restoreDraft();
 assert.equal(ctx.history.length,2);assert.equal(ctx.history[0],prior);
 const result=ctx.project();assert.equal(result.clips[0].source.id,'replacement-1');
 assert.deepEqual(JSON.parse(JSON.stringify(result.mediaBins)),[{sourceId:'replacement-1',bin:'Camera A'},{sourceId:'other',bin:'B-roll'}]);
 assert.equal(ctx.sources.get('same').file,h.initialItem.file);assert.equal(ctx.sources.get('replacement-1').file,files[0]);
});

test('W61 abort during batch decoding releases staged URLs and never publishes a partial project',async()=>{
 const h=await draftHarness(),{ctx,prior,files,manifest,urls,elements}=h;
 await ctx.openDraftFile(manifest());await ctx.relinkDraftBatch61([files[1]]);assert.equal(ctx.draftJob.staged.size,1);
 h.setDecoder(async()=>ctx.cancelDraft());
 await ctx.relinkDraftBatch61([files[0]]);
 assert.equal(ctx.draftJob,null);assert.equal(ctx.project(),prior);assert.equal(ctx.history.length,1);assert.equal(ctx.sources.size,1);assert.equal(urls.size,0);
 assert.equal(elements.draftRestore.hidden,true);
});


test('W62 direct roll and slip modes respect source speed, legal bounds and cancel when mode changes',async()=>{
 const h=await visualTimelineHarness({workflow:true}),{ctx,initial,e,calls,pointer,m}=h;
 e.visualMode62.value='roll';e.visualMode62.events.change();
 assert.equal(e.visualTrimStart.disabled,true);assert.equal(e.visualTrimEnd.disabled,false);assert.equal(e.visualTrimEnd.attrs['aria-label'],'Roll outgoing cut');
 pointer(e.visualTrimEnd,'pointerdown',160);pointer(e.visualTrimEnd,'pointermove',180);
 assert.match(e.visualTrimHint.textContent,/Roll/);assert.equal(ctx.owner,initial);
 pointer(e.visualTrimEnd,'pointerup',180);
 assert.equal(calls.commits.length,1);assert.equal(ctx.owner.clips[0].end,6.5);assert.equal(ctx.owner.clips[1].start,1);assert.equal(m.totalDuration(ctx.owner),12);
 e.visualMode62.value='slip';e.visualMode62.events.change();const rolled=ctx.owner;
 pointer(e.visualTrimStart,'pointerdown',0);pointer(e.visualTrimStart,'pointermove',40);
 assert.equal(e.visualGhost.style['--ghost-pos'],'0%');assert.match(e.visualTrimHint.textContent,/Slip/);pointer(e.visualTrimStart,'pointerup',40);
 assert.equal(ctx.owner.clips[0].start,3);assert.equal(ctx.owner.clips[0].end,7.5);assert.equal(m.totalDuration(ctx.owner),m.totalDuration(rolled));
 const slipped=ctx.owner;pointer(e.visualTrimStart,'pointerdown',0);pointer(e.visualTrimStart,'pointermove',20);
 e.visualMode62.value='ripple';e.visualMode62.events.change();pointer(e.visualTrimStart,'pointerup',20);assert.equal(ctx.owner,slipped);assert.equal(calls.commits.length,2);
});

test('W62 modifier range selection, retained selection and viewport-only keyboard shortcuts',async()=>{
 const h=await visualTimelineHarness({batch:true,workflow:true}),{ctx,e,calls}=h;
 const send=(key,options={})=>{let prevented=false;e.visualViewport.events.keydown({key,target:e.visualViewport,preventDefault(){prevented=true;},...options});return prevented;};
 e.visualTrack.children[2].onclick({shiftKey:true});assert.equal(e.visualBatchCount.textContent,'3 selected');assert.equal(calls.choices.length,0);
 e.visualTrack.children[1].onclick({ctrlKey:true});assert.equal(e.visualBatchCount.textContent,'2 selected');
 assert.equal(send('d',{ctrlKey:true,target:e.visualTrack.children[0]}),false);assert.equal(calls.commits.length,0);
 assert.equal(send('d',{ctrlKey:true}),true);assert.equal(calls.commits.length,1);assert.equal(e.visualBatchCount.textContent,'2 selected');
 assert.equal(send('Delete',{repeat:true}),false);assert.equal(calls.commits.length,1);
 assert.equal(send('Escape'),true);assert.equal(e.visualBatchActions.hidden,true);
 assert.equal(send('a',{metaKey:true}),true);assert.equal(e.visualBatchCount.textContent,'6 selected');
 assert.equal(send('Escape'),true);assert.equal(send('Home'),true);assert.equal(calls.choices.at(-1).id,'a');
 e.projectSeek.value='2';assert.equal(send('q'),true);assert.equal(ctx.owner.clips[0].start,3);
});

test('W62 holding Alt bypasses pointer snap at release and preserves precise ripple trim',async()=>{
 const {ctx,e,calls,pointer}=await visualTimelineHarness({extras:true,workflow:true});
 // At fit width 240 / 12 seconds, a 3.9s move is within snap tolerance of cut at 12.
 pointer(e.visualTrimEnd,'pointerdown',160);
 e.visualTrimEnd.events.pointermove({pointerId:1,clientX:238,altKey:true,preventDefault(){}});
 assert.notEqual(e.visualGhost.attrs['data-snapped'],'true');
 e.visualTrimEnd.events.pointerup({pointerId:1,clientX:238,altKey:true,preventDefault(){}});
 assert.equal(calls.commits.length,1);assert.ok(Math.abs(ctx.owner.clips[0].end-7.95)<1e-9);
});

test('W62 focused clip Shift+arrow extends selection without moving preview; unrelated edits clear it',async()=>{
 const {ctx,e,m,calls}=await visualTimelineHarness({batch:true,workflow:true});
 let handled=false;
 const press=(i,key)=>e.visualTrack.children[i].events.keydown({key,shiftKey:true,preventDefault(){handled=true;}});
 press(1,'ArrowRight');assert.equal(handled,true);assert.equal(e.visualBatchCount.textContent,'2 selected');
 assert.equal(e.visualTrack.children[1].attrs['aria-pressed'],'true');assert.equal(e.visualTrack.children[2].attrs['aria-pressed'],'true');
 press(2,'ArrowRight');assert.equal(e.visualBatchCount.textContent,'3 selected');assert.equal(ctx.selected,'a');assert.equal(calls.choices.length,0);
 ctx.owner=m.editClip(ctx.owner,'a',{title:'Other edit'});ctx.syncProjectTransport();assert.equal(e.visualBatchCount.textContent,'0 selected');
});

test('W64 selection preserves timeline buttons, metadata edits reuse thumbnails, changed trim decodes once',async()=>{
 const {ctx,e,decode,flush}=await visualTimelineHarness({extras:true,batch:true});
 await flush();const first=e.visualTrack.children[0],loads=decode.loads.length;
 ctx.selected='b';ctx.syncProjectTransport();await flush();
 assert.equal(e.visualTrack.children[0],first);assert.equal(e.visualTrack.children[1].attrs['aria-pressed'],'true');assert.equal(decode.loads.length,loads);
 ctx.owner=ctx.editorCore.editClip(ctx.owner,'a',{title:'Updated title'});ctx.syncProjectTransport();await flush();
 assert.equal(decode.loads.length,loads);assert.ok(e.visualTrack.children.every(b=>b.attrs['data-thumbnail']==='true'));
 ctx.owner=ctx.editorCore.editClip(ctx.owner,'a',{start:3});ctx.syncProjectTransport();await flush();assert.equal(decode.loads.length,loads+1);
 const before=decode.loads.length;ctx.owner=ctx.editorCore.duplicateClips(ctx.owner,['a'],['copy-w64']);ctx.syncProjectTransport();await flush();
 assert.equal(decode.loads.length,before);assert.ok(e.visualTrack.children.every(b=>b.attrs['data-thumbnail']==='true'));
});


test('W74 early independent audio end replaces decoder once and fails closed if repeated',async()=>{
 const {ctx,m,player,calls,sources}=await audioHarness();
 const source={id:'music',name:'music.wav',type:'audio/wav',duration:5,size:100};sources.set('music',{file:{size:100},url:'blob:music'});
 ctx.owner=m.addImportedAudio(ctx.owner,source,'sound',0);
 await ctx.primeAudioPreview();player.paused=false;player.currentTime=3;
 assert.equal(ctx.syncAudioPreview(),true);await new Promise(resolve=>setImmediate(resolve));
 const entry=ctx.audioState().nodes.get('sound');assert.ok(entry.ready);
 // The old decoder is intentionally latched ended: recovery must
 // disconnect it and build a new graph without replaying stale media.
 entry.media.currentTime=5;entry.media.ended=true;
 assert.equal(ctx.syncAudioPreview(),true);assert.equal(entry.gain.gain.value,0);assert.equal(entry.controller.signal.aborted,true);
 const replacement=ctx.audioState().nodes.get('sound');assert.notEqual(replacement,entry);assert.equal(replacement.endRecovered,true);
 await new Promise(resolve=>setImmediate(resolve));assert.equal(replacement.media.currentTime,1);assert.equal(replacement.ready,true);assert.equal(replacement.media.ended,false);assert.equal(entry.media.paused,true);
 assert.equal(ctx.syncAudioPreview(),true);assert.ok(replacement.gain.gain.value>0);
 replacement.media.ended=true;replacement.media.currentTime=5;assert.equal(ctx.syncAudioPreview(),false);assert.match(calls.status.at(-1),/ended early after resynchronizing/);
 assert.equal(player.paused,true);assert.equal(ctx.audioState().nodes.size,0);
});

test('W112 exact-grade buttons include their displayed value in their accessible name before initialization',()=>{
 const html=file('video-studio.html');
 const names=[...html.matchAll(/<button[^>]*class="grade-value108"[^>]*id="([^"]+)"[^>]*aria-label="([^"]+)"[^>]*>([^<]+)<\/button>/g)];
 assert.equal(names.length,21);
 for(const [,id,name,value] of names)assert.ok(name.endsWith(': '+value),id+' omits its visible value');
});

test('W108 grade sliders preview continuously, commit one history edit, and preserve exact/reset and stale gesture safety',async()=>{
 const {runInNewContext}=await import('node:vm'),m=await import('../../web/video-editor-core.mjs'),script=file('video-studio.mjs');
 const src={id:'src',name:'fixture.mp4',type:'video/mp4',size:1000,duration:12,width:640,height:360};
 let history=[m.addClip(m.newProject(),src,'c')],cursor=0,selected='c',saves=[],paints=[],frames=new Map(),nextFrame=0;
 const project=()=>history[cursor],current=()=>project().clips.find(c=>c.id===selected),elements=new Map();
 const element=(id)=>{if(!elements.has(id))elements.set(id,{id,value:'0',min:'-100',max:'100',textContent:'0',hidden:false,disabled:false,events:{},attrs:{},getAttribute(name){return this.attrs[name]??null;},setAttribute(name,value){this.attrs[name]=value;},addEventListener(name,fn){this.events[name]=fn;},focus(){},select(){}});return elements.get(id);};
 const ctx={$:element,editorCore:{...m,editClip:(p,id,patch)=>m.editClip(p,id,JSON.parse(JSON.stringify(patch)))},project,current,busy:()=>false,loading:false,previewReady:true,document:{hidden:false},player:{paused:true},canvas:{hidden:false},canTone:true,canColour:true,BASIC_KEYS:m.BASIC_KEYS,TONE_KEYS:m.TONE_KEYS,errorText:e=>e.message,
  requestAnimationFrame:fn=>{frames.set(++nextFrame,fn);return nextFrame;},cancelAnimationFrame:id=>frames.delete(id),
  paint:()=>paints.push(ctx.sliderPreview108(current())),previewStop:()=>{},status:()=>{},
  edit:patch=>{({history,cursor}=m.appendHistory(history,cursor,m.editClip(project(),selected,JSON.parse(JSON.stringify(patch)))));saves.push(project());sync();}
 };
 runInNewContext(script.slice(script.indexOf('const advancedBands='),script.indexOf('function sync(){')),ctx);
 element('advancedBand').value='red';element('noiseReduction').min='0';
 for(const [id,label] of [['brightness','Brightness'],['exposure','Exposure'],['advancedHue','Hue']])element(id+'Label110').textContent=label;
 const sync=()=>{for(const id of ['brightness','exposure'])ctx.syncSlider108(id,false,current().grade[id],false);ctx.syncAdvancedUI();};
 for(const id of ['brightness','exposure'])ctx.bindSlider108(id);ctx.initAdvancedUI();sync();
 const send=(id,event,value,details={})=>{const node=element(id);if(value!==undefined)node.value=String(value);node.events[event]({preventDefault(){},...details});};
 const draw=()=>{for(const [id,fn] of [...frames]){frames.delete(id);fn();}};
 send('brightness','pointerdown');send('brightness','input',12);send('brightness','input',28);
 assert.equal(element('brightnessValue').textContent,'28');assert.equal(element('brightnessValue').getAttribute('aria-label'),'Enter exact Brightness: 28');assert.equal(current().grade.brightness,0);assert.equal(saves.length,0);assert.equal(history.length,1);assert.equal(frames.size,1);
 draw();assert.equal(paints.at(-1).grade.brightness,28);
 sync();assert.equal(element('brightness').value,'28');
 send('brightness','change');assert.equal(current().grade.brightness,28);assert.equal(history.length,2);assert.equal(saves.length,1);
 cursor--;sync();assert.equal(element('brightnessValue').textContent,'0');assert.equal(element('brightnessValue').getAttribute('aria-label'),'Enter exact Brightness: 0');cursor++;sync();assert.equal(element('brightnessValue').textContent,'28');assert.equal(element('brightnessValue').getAttribute('aria-label'),'Enter exact Brightness: 28');
 send('brightnessValue','click');assert.equal(element('brightnessExact108').hidden,false);
 send('brightnessExact108','change',-17);send('brightnessExact108','blur');assert.equal(current().grade.brightness,-17);assert.equal(saves.length,2);
 send('brightnessReset108','click');assert.equal(current().grade.brightness,0);assert.equal(saves.length,3);
 send('exposure','pointerdown');send('exposure','input',40);send('exposure','pointercancel');draw();
 assert.equal(element('exposureValue').textContent,'0');assert.equal(element('exposureValue').getAttribute('aria-label'),'Enter exact Exposure: 0');assert.equal(paints.at(-1).grade.exposure,0);send('exposure','change',40);assert.equal(current().grade.exposure,0);assert.equal(saves.length,3);
 send('advancedHue','pointerdown');send('advancedHue','input',30);assert.equal(element('advancedHueValue').getAttribute('aria-label'),'Enter exact Hue: 30');draw();assert.equal(paints.at(-1).advancedGrade.redHue,30);assert.equal(current().advancedGrade,undefined);
 element('advancedBand').value='blue';send('advancedBand','change');send('advancedHue','input',31);send('advancedHue','change');
 assert.equal(current().advancedGrade,undefined,'stale red gesture must not affect blue');assert.equal(element('advancedHueValue').getAttribute('aria-label'),'Enter exact Hue: 0');assert.equal(saves.length,3);
 send('advancedHue','pointerdown');send('advancedHue','input',15);send('advancedHue','change');assert.equal(current().advancedGrade.blueHue,15);assert.equal(saves.length,4);
 send('advancedHueReset108','click');assert.equal(current().advancedGrade,undefined);assert.equal(saves.length,5);
 send('brightness','pointerdown');send('brightness','input',53);draw();assert.equal(paints.at(-1).grade.brightness,53);
 ctx.document.hidden=true;ctx.sliderVisibility108();assert.equal(element('brightnessValue').textContent,'0');
 ctx.document.hidden=false;ctx.sliderVisibility108();assert.equal(paints.at(-1).grade.brightness,0);
 send('brightness','change',53);assert.equal(current().grade.brightness,0);assert.equal(saves.length,5);
 send('exposure','pointerdown');send('exposure','input',90);cursor--;sync();send('exposure','input',80);send('exposure','change');assert.equal(current().grade.exposure,0);assert.equal(saves.length,5);
 cursor++;sync();
 send('brightnessPlus110','click');assert.equal(current().grade.brightness,1);assert.equal(saves.length,6);
 send('brightnessMinus110','click');assert.equal(current().grade.brightness,0);assert.equal(saves.length,7);
 send('brightnessValue','click');send('brightnessExact108','change',100);assert.equal(element('brightnessPlus110').disabled,true);
 send('brightnessPlus110','click');assert.equal(current().grade.brightness,100);assert.equal(saves.length,8);
 send('brightnessLabel110','dblclick');assert.equal(current().grade.brightness,0);assert.equal(saves.length,9);
 send('noiseReductionMinus110','click');assert.equal(current().advancedGrade,undefined);assert.equal(saves.length,9);
 send('advancedHuePlus110','click');assert.equal(current().advancedGrade.blueHue,1);assert.equal(saves.length,10);
 send('advancedHueLabel110','dblclick');assert.equal(current().advancedGrade,undefined);assert.equal(saves.length,11);
 send('brightnessPlus110','click');assert.equal(saves.length,12);
 const tap=(time,x=10)=>{const e={pointerType:'touch',pointerId:1,isPrimary:true,clientX:x,clientY:20,timeStamp:time};send('brightnessLabel110','pointerdown',undefined,e);send('brightnessLabel110','pointerup',undefined,e);};
 tap(100);assert.equal(current().grade.brightness,1);tap(250);assert.equal(current().grade.brightness,0);assert.equal(saves.length,13);
 send('brightnessLabel110','dblclick',undefined,{sourceCapabilities:{firesTouchEvents:true}});assert.equal(saves.length,13);
 send('brightnessPlus110','click');tap(500);tap(650,100);assert.equal(current().grade.brightness,1);assert.equal(saves.length,14);
 tap(900,100);assert.equal(current().grade.brightness,0);assert.equal(saves.length,15);
 const interrupt=()=>{ctx.document.hidden=true;ctx.sliderVisibility108();ctx.document.hidden=false;ctx.sliderVisibility108();};
 // A keyboard or assistive input has the same owner and cancellation rules as a pointer.
 send('brightness','keydown',undefined,{key:'ArrowRight'});send('brightness','input',53);interrupt();
 send('brightness','change',53);send('brightness','input',53);send('brightness','change',53);
 assert.equal(current().grade.brightness,0,'late keyboard input/change must not create history');assert.equal(saves.length,15);
 send('brightness','pointerdown');send('brightness','input',45);send('brightness','pointercancel');interrupt();
 send('brightness','change',45);send('brightness','change',45);
 assert.equal(current().grade.brightness,0,'repeated late change must stay cancelled');assert.equal(saves.length,15);
 send('brightness','focus');send('brightness','input',25);interrupt();send('brightness','change',25);
 assert.equal(current().grade.brightness,0,'implicit assistive input must retain ownership');assert.equal(saves.length,15);
 send('brightness','keydown',undefined,{key:'ArrowRight'});send('brightness','input',1);send('brightness','change',1);
 assert.equal(current().grade.brightness,1);assert.equal(saves.length,16);
 send('brightness','input',3);send('brightness','change',3);
 assert.equal(current().grade.brightness,3,'assistive input/change can start without a pointer');assert.equal(saves.length,17);
 send('brightness','change',47);assert.equal(current().grade.brightness,3,'ownerless change must not commit');assert.equal(saves.length,17);
 send('brightness','pointerdown');send('brightness','input',55);send('exposure','change',70);
 assert.equal(element('brightnessValue').textContent,'55');send('brightness','change',55);
 assert.equal(current().grade.brightness,55);assert.equal(current().grade.exposure,0);assert.equal(saves.length,18);
 send('brightness','pointerdown');send('brightness','input',60);
 send('brightness','pointerdown',undefined,{isPrimary:false});send('brightness','input',80);send('brightness','change',80);
 assert.equal(current().grade.brightness,55,'multi-touch must not commit an unintended adjustment');assert.equal(saves.length,18);
 send('brightness','pointerdown');send('brightness','input',56);send('brightness','change',56);
 assert.equal(current().grade.brightness,56);assert.equal(saves.length,19);
 // Away and back cannot restore a once-cancelled owner, even when immutable
 // project/clip identity and the HSL band are the same again.
 send('brightness','pointerdown');send('brightness','input',65);
 cursor--;sync();cursor++;sync();send('brightness','input',65);send('brightness','change',65);
 assert.equal(current().grade.brightness,56);assert.equal(saves.length,19);
 send('advancedHue','pointerdown');send('advancedHue','input',20);
 element('advancedBand').value='red';send('advancedBand','change');
 element('advancedBand').value='blue';send('advancedBand','change');
 send('advancedHue','input',20);send('advancedHue','change',20);
 assert.equal(current().advancedGrade,undefined);assert.equal(saves.length,19);
 // New explicit focus or keyboard actions remain accessible after cancellation.
 send('advancedHue','focus');send('advancedHue','input',1);send('advancedHue','change',1);
 assert.equal(current().advancedGrade.blueHue,1);assert.equal(saves.length,20);
 send('brightnessValue','click');send('brightnessExact108','change',99.5);
 assert.equal(current().grade.brightness,99.5);assert.equal(element('brightnessValue').textContent,'99.5');assert.equal(saves.length,21);
 send('brightnessPlus110','click');assert.equal(current().grade.brightness,100);assert.equal(element('brightnessPlus110').disabled,true);assert.equal(saves.length,22);
 send('brightnessValue','click');send('brightnessExact108','change',-12.5);
 send('brightnessMinus110','click');assert.equal(current().grade.brightness,-13.5);assert.equal(saves.length,24);
 // A final change that disagrees with its validated preview is not a commit.
 // Do not leave an unsaved look on screen or let repeated late events commit it.
 send('brightness','pointerdown');send('brightness','input',20);draw();assert.equal(paints.at(-1).grade.brightness,20);
 send('brightness','change',21);draw();
 assert.equal(element('brightnessValue').textContent,'-13.5','a mismatched final event must restore the committed number');
 assert.equal(paints.at(-1).grade.brightness,-13.5,'the committed preview must be restored');
 assert.equal(current().grade.brightness,-13.5);assert.equal(saves.length,24);
 send('brightness','input',21);send('brightness','change',21);assert.equal(current().grade.brightness,-13.5);assert.equal(saves.length,24);
 send('brightness','pointerdown');send('brightness','input',22);send('brightness','change',22);
 assert.equal(current().grade.brightness,22,'a new genuine gesture must remain usable');assert.equal(saves.length,25);
});

test('W108 signed exact input, vertical swipe and focus-aware portrait scrolling retain accessible controls',()=>{
 const html=file('video-studio.html'),css=file('video-studio.css'),workspace=file('video-workspace.css');
 const fields=[...html.matchAll(/<input type="number" hidden id="([^"]+Exact108)"[^>]*min="(-?\d+)"[^>]*inputmode="([^"]+)"/g)];
 assert.equal(fields.length,21);for(const [,id,min,mode] of fields)assert.equal(mode,Number(min)<0?'text':'decimal',id);
 for(const [,id] of fields){const key=id.replace('Exact108','');for(const suffix of ['Minus110','Plus110','Label110'])assert.ok(html.includes('id="'+key+suffix+'"'),key+suffix);}
 assert.match(css,/\.grade-step110\s*\{[^}]*44px minmax\(0,1fr\) 44px/);
 assert.match(css,/input\[type=range\]\s*\{[^}]*min-height:44px[^}]*touch-action:pan-y/);
 assert.match(workspace,/\.sheet91:has\(\.grade-slider108 input:focus\)\{scroll-snap-type:none;\}/);
 assert.match(workspace,/\.grade-slider108\{scroll-snap-align:start;scroll-margin-block:4px;\}/);
});

test('Preview grip ignores secondary pointers and restores the committed layout on interrupted drags',async()=>{
 const {runInNewContext}=await import('node:vm');
 const source=file('video-workspace.mjs'),start=source.indexOf('  const room=()=>'),end=source.indexOf('  // One playback row',start);
 const shapeStart=source.indexOf('  function shape(){'),shapeEnd=source.indexOf('  for(const b of',shapeStart);
 assert.ok(start>=0&&end>start&&shapeStart>=0&&shapeEnd>shapeStart);
 const listeners=new Map(),windowListeners=new Map(),attrs=new Map([['aria-valuenow','300'],['aria-valuetext','Normal']]),css=new Map(),saved=new Map();let frame,fullscreen=false,normalHeight=300;const fullListeners=new Map();
 const stage={dataset:{},get offsetHeight(){return screen.offsetHeight+160;},style:{setProperty:(k,v)=>css.set(k,v),getPropertyValue:k=>css.get(k)??'',removeProperty:k=>css.delete(k)},getBoundingClientRect:()=>({top:0}),hasAttribute:k=>k==='data-full'&&fullscreen,toggleAttribute:(k,v)=>{if(k==='data-full')fullscreen=v;}};
 const screen={get offsetHeight(){return fullscreen?800:Number.parseInt(css.get('--want91'))||normalHeight;}};
 const grip={addEventListener:(k,v)=>listeners.set(k,v),setPointerCapture(){},setAttribute:(k,v)=>attrs.set(k,v),getAttribute:k=>attrs.get(k)??null,removeAttribute:k=>attrs.delete(k)};
 const ctx={resting:()=>false,stage,screen,grip,canvas:{width:16,height:9},root:{toggleAttribute(){}},full:{addEventListener:(k,v)=>fullListeners.set(k,v),setAttribute(){},focus(){}},document:{addEventListener(){}},tabs:{offsetHeight:44},innerHeight:900,kept:k=>saved.get(k),keep:(k,v)=>saved.set(k,v),window:{addEventListener:(k,v)=>windowListeners.set(k,v)},cancelAnimationFrame(){},requestAnimationFrame:f=>{frame=f;return 1;}};runInNewContext(source.slice(start,end)+source.slice(shapeStart,shapeEnd),ctx);
 const fire=(type,id,y,primary=true)=>listeners.get(type)?.({pointerId:id,clientY:y,isPrimary:primary,button:0});
 const key=key=>listeners.get('keydown')({key,preventDefault(){}});
 const normalShape=(height,width)=>{normalHeight=height;ctx.canvas.width=width;ctx.shape();};
 ctx.shape();
 assert.equal(attrs.get('aria-valuemin'),'72');assert.equal(attrs.get('aria-valuemax'),'576');assert.equal(attrs.get('aria-valuenow'),'300');
 assert.equal(attrs.get('aria-valuetext'),'Normal, 300 pixels high');assert.equal(saved.has('height'),false);

 fire('pointerdown',1,200);fire('pointerdown',2,200,false);fire('pointermove',2,280,false);fire('pointerup',2,280,false);
 assert.equal(screen.offsetHeight,300,'secondary finger must not resize or finish the primary gesture');
 assert.equal(saved.has('height'),false);
 fire('pointermove',1,240);assert.equal(screen.offsetHeight,340);
 fire('pointercancel',1,240);assert.equal(screen.offsetHeight,300);assert.equal('sized' in stage.dataset,false);assert.equal(attrs.get('aria-valuetext'),'Normal, 300 pixels high');assert.equal(saved.has('height'),false);
 fire('pointerdown',3,200);fire('pointermove',3,260);fire('pointerup',3,260);
 assert.equal(screen.offsetHeight,360);assert.equal(saved.get('height'),360);
 fire('pointerdown',4,200);fire('pointermove',4,150);assert.equal(screen.offsetHeight,310);
 fire('lostpointercapture',4,150);assert.equal(screen.offsetHeight,360);assert.equal(saved.get('height'),360);assert.equal(attrs.get('aria-valuenow'),'360');
 fire('pointermove',4,300);assert.equal(screen.offsetHeight,360,'late events must not resize after capture loss');
 fire('pointerdown',5,200);fire('pointermove',5,150);assert.equal(screen.offsetHeight,310);
 ctx.innerHeight=450;windowListeners.get('resize')();frame();assert.equal(screen.offsetHeight,126);
 fire('pointercancel',5,150);assert.equal(screen.offsetHeight,126,'cancel after rotation must not undo the viewport clamp');
 assert.equal(attrs.get('aria-valuemax'),'126');assert.equal(saved.get('height'),360,'retain the user preference despite temporary clamp');
 ctx.innerHeight=900;windowListeners.get('resize')();frame();assert.equal(screen.offsetHeight,360);
 fire('pointerdown',6,200);fire('pointermove',6,250);assert.equal(screen.offsetHeight,410);
 ctx.innerHeight=450;windowListeners.get('resize')();fire('pointerup',6,250);frame();
 assert.equal(screen.offsetHeight,126);assert.equal(saved.get('height'),360,'release before the refit frame must not persist an interrupted size');
 ctx.innerHeight=900;windowListeners.get('resize')();frame();assert.equal(screen.offsetHeight,360);
 fire('pointerdown',7,200);fire('pointermove',7,250);assert.equal(screen.offsetHeight,410);
 fullListeners.get('click')();assert.equal(screen.offsetHeight,800);fire('pointerup',7,250);
 fullListeners.get('click')();assert.equal(saved.get('height'),360,'fullscreen height must never become a resize preference');
 assert.equal(screen.offsetHeight,360);
 key('Home');assert.equal(screen.offsetHeight,72);assert.equal(attrs.get('aria-valuenow'),'72');
 key('End');assert.equal(screen.offsetHeight,576);assert.equal(attrs.get('aria-valuenow'),'576');
 for(let id=8;id<=10;id++){fire('pointerdown',id,200);fire('pointerup',id,200);}
 assert.equal(saved.get('height'),'');assert.equal(screen.offsetHeight,300);
 normalShape(42,80);assert.equal(attrs.get('aria-valuemin'),'72');assert.equal(attrs.get('aria-valuemax'),'576');
 assert.equal(attrs.get('aria-valuenow'),'72');assert.equal(attrs.get('aria-valuetext'),'Normal, 42 pixels high');assert.equal(saved.get('height'),'');
 key('ArrowRight');assert.equal(screen.offsetHeight,96);key('Home');assert.equal(screen.offsetHeight,72);
 for(let id=11;id<=13;id++){fire('pointerdown',id,200);fire('pointerup',id,200);}
 normalShape(650,4);assert.equal(attrs.get('aria-valuenow'),'576');assert.equal(attrs.get('aria-valuetext'),'Normal, 650 pixels high');
 key('ArrowLeft');assert.equal(screen.offsetHeight,552);key('End');assert.equal(screen.offsetHeight,576);
 for(let id=14;id<=16;id++){fire('pointerdown',id,200);fire('pointerup',id,200);}
 normalShape(300,16);fire('pointerdown',17,200);fire('pointermove',17,240);
 assert.equal(screen.offsetHeight,340);
 normalShape(420,8);fire('pointercancel',17,240);
 assert.equal(screen.offsetHeight,420);assert.equal('sized' in stage.dataset,false);assert.equal(attrs.get('aria-valuenow'),'420');assert.equal(attrs.get('aria-valuetext'),'Normal, 420 pixels high');assert.equal(saved.get('height'),'');
 fire('pointerdown',18,200);fire('pointermove',18,150);normalShape(42,80);fire('lostpointercapture',18,150);
 assert.equal(screen.offsetHeight,42);assert.equal(attrs.get('aria-valuenow'),'72');assert.equal(attrs.get('aria-valuetext'),'Normal, 42 pixels high');assert.equal(saved.get('height'),'');
 ctx.innerHeight=450;windowListeners.get('resize')();frame();
 assert.equal(attrs.get('aria-valuemax'),'126');assert.equal(saved.get('height'),'');
});
