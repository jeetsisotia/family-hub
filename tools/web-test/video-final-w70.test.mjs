import test from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../../web/video-editor-core.mjs';
import * as d from '../../web/video-draft.mjs';
import * as r from '../../web/video-project-recovery.mjs';
import {VIDEO_DRAFT_FINGERPRINT_ALGORITHM as algorithm} from '../../web/video-draft-fingerprint.mjs';

const video={id:'video',name:'video.mp4',type:'video/mp4',size:1000,duration:6,width:640,height:360};
const music={id:'music',name:'music.wav',type:'audio/wav',size:1000,duration:4};
const image={id:'logo',name:'logo.png',type:'image/png',size:1000,duration:0,width:160,height:100};
function integrated(){
 let p=m.addClip(m.newProject(),video,'a');
 p=m.editClip(p,'a',{start:.5,end:4});
 p=m.addVisualLayer(p,'a',image,'l');
 p=m.editVisualLayer(p,'a','l',{motion:m.GRAPHIC_MOTION_TEMPLATES.slide});
 const q={id:'q',kind:'caption',start:1,end:3,text:'नमस्ते दुनिया',style:{...m.TEXT_TEMPLATES.karaoke},language:'hi-IN'};
 q.words=m.estimateCaptionWords(q);
 p=m.setTextCue(p,'a',q);
 p=m.addImportedAudio(p,music,'track',.25);
 p=m.editIndependentAudio(p,'track',{volume:.6,audio:{eq:'dialogue59',fadeIn:.3,fadeOut:.4}});
 p=m.addClip(p,{...video,id:'other',name:'other.mp4'},'b');
 p=m.editClip(p,'b',{start:0,end:3});
 p=m.setProjectAspect(p,'9:16');
 return p;
}
function organize(p){
 for(const [id,bin] of [['video','Camera'],['other','Camera'],['music','Music'],['logo','Brand']])p=m.assignMediaBin61(p,id,bin);
 return p;
}
test('W70 all media bins are metadata only for combined audio, motion graphics, multilingual captions and portrait export',()=>{
 const plain=integrated(),p=organize(plain),before=structuredClone(p);
 assert.deepEqual(m.audioExportPlan(p),m.audioExportPlan(plain));
 assert.deepEqual(m.offlineAudioPlan53(p),m.offlineAudioPlan53(plain));
 const base=m.audioExportPlan(p);
 assert.ok(base.audioMix.some(t=>t.source.id==='music'));
 const {engine,hardware,...settings}=m.exportPreset65('share');
 const out=m.advancedExportPlan51(p,base,settings);
 assert.equal(out.width/out.height,9/16);
 assert.ok(out.audioBitrate>0);
 assert.equal(m.exportBudget65(out).withinBudget,true);
 assert.equal(m.originalCopyPlan(p),null);
 assert.deepEqual(p,before);
 assert.throws(()=>m.audioExportPlan({...p,mediaBins:[...p.mediaBins,{sourceId:'missing',bin:'Music'}]}));
});
test('W70 combined project survives plain, verified and recovery draft roundtrips without losing export semantics',async()=>{
 const p=organize(integrated()),text=d.serializeVideoDraft(p),parsed=d.parseVideoDraft(text);
 assert.deepEqual(parsed.project,p);
 const ids=parsed.sources.map(s=>s.id).sort();
 assert.deepEqual(ids,['logo','music','other','video']);
 const verified=d.serializeVerifiedVideoDraft(p,ids.map(sourceId=>({sourceId,fingerprint:algorithm+':'+ 'a'.repeat(64)})));
 assert.deepEqual(d.parsePortableVideoDraft(verified).project,p);
 const snapshot=await r.prepareRecovery63(p,{time:100});
 const recovered=d.parseVideoDraft(await r.verifyRecovery63({...snapshot,id:1})).project;
 assert.deepEqual(recovered,p);
 assert.deepEqual(m.audioExportPlan(recovered),m.audioExportPlan(p));
});
test('W70 queued export retains all source types independently of subsequent project changes',()=>{
 const p=organize(integrated()),queue=new m.ExportQueue51();
 const {engine,hardware,...settings}=m.exportPreset65('share');
 const plan=m.advancedExportPlan51(p,m.audioExportPlan(p),settings);
 const job=queue.add('job',p,{mode:'record',mime:'video/webm',plan});
 const edited=m.editClip(p,'a',{title:'Changed after queue'});
 assert.notDeepEqual(edited,job.project);
 assert.deepEqual(job.project,p);
 assert.deepEqual(m.unreferencedSourceIds([job.project],['video','other','music','logo','unused']),['unused']);
 assert.equal(queue.next(),job);
 queue.fail(job,'Cancelled',true);
 assert.equal(job.project,null);assert.equal(job.state,'cancelled');
 assert.equal(queue.bytes(),0);
});
test('release browser follow-up preserves a synchronous render failure rather than reporting effect success',async()=>{
 const {readFile}=await import('node:fs/promises'),{runInNewContext}=await import('node:vm');
 const script=await readFile(new URL('../../web/video-studio.mjs',import.meta.url),'utf8');
 const messages=[],ctx={busy:()=>false,loading:false,current:()=>({id:'a'}),project:()=>({}),editorCore:{setClipTools:()=>({})},previewStop(){},commit:()=>false,status:m=>messages.push(m),sync(){},errorText:e=>e.message};
 runInNewContext(script.slice(script.indexOf('function applyEffectsPatch('),script.indexOf('function initEffectsUI(')),ctx);
 ctx.applyEffectsPatch({},'Effect saved');assert.deepEqual(messages,[]);
 ctx.commit=()=>true;ctx.applyEffectsPatch({},'Effect saved');assert.deepEqual(messages,['Effect saved']);
});

test('W73 fresh paused decoder warms up once and returns to exact boundary; cancellation stops recovery',async()=>{
 const {readFile}=await import('node:fs/promises'),{runInNewContext}=await import('node:vm');
 const source=await readFile(new URL('../../web/video-studio.mjs',import.meta.url),'utf8');
 const context={freshVideoDecoders73:new WeakSet(),signalCheck:s=>{if(s?.aborted)throw new DOMException('Cancelled','AbortError');},waitFor:async()=>{}};
 runInNewContext(source.slice(source.indexOf('function pictureArrives93('),source.indexOf('function colourSupported(')),context);
 const seeks=[];let time=0;
 const video={paused:true,seeking:false,readyState:4,duration:5,get currentTime(){return time;},set currentTime(t){time=t;seeks.push(t);}};
 context.freshVideoDecoders73.add(video);
 await context.seekVideo(video,0);assert.deepEqual(seeks,[.05,0]);assert.equal(time,0);
 await context.seekVideo(video,0);assert.deepEqual(seeks,[.05,0]);
 await context.seekVideo(video,.001,undefined,.0005);assert.equal(time,.001);
 time=0;context.freshVideoDecoders73.add(video);
 const ac=new AbortController();context.waitFor=async()=>{ac.abort();};
 await assert.rejects(context.seekVideo(video,0,ac.signal),/Cancelled/);assert.equal(time,.05);
 assert.ok(context.freshVideoDecoders73.has(video));
});

test('W75 offline output verification preloads frames, verifies both boundaries and always revokes its URL',async()=>{
 const {readFile}=await import('node:fs/promises'),{runInNewContext}=await import('node:vm');
 const source=await readFile(new URL('../../web/video-studio.mjs',import.meta.url),'utf8');
 const calls=[],probe={videoWidth:320,videoHeight:180,duration:5,readyState:4,seeking:false,ended:false,currentTime:0};
 const ctx={document:{createElement(tag){assert.equal(tag,'video');return probe;}},URL:{createObjectURL:()=> 'blob:output',revokeObjectURL:url=>calls.push(['revoke',url])},unload:v=>calls.push(['unload',v===probe]),signalCheck:s=>{if(s?.aborted)throw new DOMException('Cancelled','AbortError');},errorText:e=>e.message,
 loadVideo:async(v)=>{assert.equal(v.preload,'auto');assert.equal(v.playsInline,true);calls.push(['load']);},
 seekVideo:async(v,t)=>{v.currentTime=t;calls.push(['seek',t]);}};
 runInNewContext(source.slice(source.indexOf('async function offlineDecodeStep75('),source.indexOf('async function recordOffline52(')),ctx);
 const r={blob:{},duration:5},plan={width:320,height:180};
 await ctx.verifyOfflineDecode75(r,plan);
 assert.deepEqual(calls,[['load'],['seek',0],['seek',4.9],['unload',true],['revoke','blob:output']]);
 calls.length=0;ctx.seekVideo=async()=>{throw Error('Video did not become ready (seeked).');};
 await assert.rejects(ctx.verifyOfflineDecode75(r,plan),/Offline output start: Video did not become ready/);
 assert.deepEqual(calls,[['load'],['unload',true],['revoke','blob:output']]);
 const ac=new AbortController();ctx.seekVideo=async()=>{ac.abort();throw Error('cancel');};
 await assert.rejects(ctx.verifyOfflineDecode75(r,plan,ac.signal),e=>e.name==='AbortError');
});

test('W79 recorded WebM discovers real duration from native seek, never assumes project duration',async()=>{
 const {readFile}=await import('node:fs/promises'),{runInNewContext}=await import('node:vm');
 const source=await readFile(new URL('../../web/video-studio.mjs',import.meta.url),'utf8');
 const events=[],seeks=[];let actual=4.021,time=0;
 const context={signalCheck:s=>{if(s?.aborted)throw new DOMException('Cancelled','AbortError');},waitFor:async(v,event,signal)=>{events.push(event);if(event==='seeked')await Promise.resolve().then(()=>{v.duration=actual;});}};
 runInNewContext(source.slice(source.indexOf('const freshVideoDecoders73='),source.indexOf('function colourSupported(')),context);
 const video={duration:Infinity,videoWidth:320,videoHeight:180,paused:true,readyState:4,seeking:false,load(){},get currentTime(){return time;},set currentTime(t){seeks.push(t);time=t;}};
 await assert.rejects(context.loadVideo(video,'blob:import'),/Unsupported video metadata/);assert.deepEqual(seeks,[]);
 await context.loadVideo(video,'blob:recording',undefined,12000,true);
 assert.equal(video.duration,4.021);assert.deepEqual(seeks,[1000000]);assert.deepEqual(events,['loadedmetadata','loadedmetadata','seeked']);
 video.duration=Infinity;actual=Infinity;await assert.rejects(context.loadVideo(video,'blob:bad',undefined,12000,true),/Unsupported video metadata/);
 const ac=new AbortController();context.waitFor=async(v,event)=>{if(event==='seeked')ac.abort();};
 await assert.rejects(context.loadVideo(video,'blob:cancel',ac.signal,12000,true),e=>e.name==='AbortError');
});

test('W80 offscreen native decoder mounts once and unload removes only owned temporary video',async()=>{
 const {readFile}=await import('node:fs/promises'),{runInNewContext}=await import('node:vm');
 const source=await readFile(new URL('../../web/video-studio.mjs',import.meta.url),'utf8');
 const mounted=[],removed=[],ctx={document:{body:{append(v){mounted.push(v);v.isConnected=true;}}},signalCheck(){},waitFor:async()=>{}};
 runInNewContext(source.slice(source.indexOf('const freshVideoDecoders73='),source.indexOf('function colourSupported(')),ctx);
 function video(isConnected){return {isConnected,style:{},duration:4,videoWidth:320,videoHeight:180,load(){},pause(){},removeAttribute(){},setAttribute(k,v){this[k]=v;},remove(){removed.push(this);this.isConnected=false;}};}
 const temp=video(false),main=video(true);
 await ctx.loadVideo(temp,'blob:local');await ctx.loadVideo(temp,'blob:other');await ctx.loadVideo(main,'blob:main');
 assert.deepEqual(mounted,[temp]);assert.equal(temp['aria-hidden'],'true');assert.equal(temp.tabIndex,-1);
 ctx.unload(temp);ctx.unload(main);assert.deepEqual(removed,[temp]);assert.equal(main.isConnected,true);
 await ctx.loadVideo(temp,'blob:retry');ctx.unload(temp);assert.deepEqual(mounted,[temp,temp]);assert.deepEqual(removed,[temp,temp]);
});
test('W80 media bin draft survives background UI sync and resets on changed selection or committed value',async()=>{
 const {readFile}=await import('node:fs/promises'),{runInNewContext}=await import('node:vm');
 const source=await readFile(new URL('../../web/video-studio.mjs',import.meta.url),'utf8');
 let p=integrated();const refs=new Map([['video',{}],['music',{}],['other',{}],['logo',{}]]);
 const ids=['mediaPanel61','mediaList61','mediaBinFilter61','mediaSearch61','mediaKind61','mediaIssues61','mediaSummary61','mediaDetail61','mediaBinName61','mediaBinApply61','mediaGo61','mediaHash61','mediaHashCancel61','mediaHashInfo61','mediaReuse61'];
 const fields=Object.fromEntries(ids.map(id=>[id,{value:'',options:[],replaceChildren(...items){this.options=items;this.value=items[0]?.value??'';},set selectedIndex(i){this.value=this.options[i]?.value??'';}}]));
 fields.mediaPanel61.open=true;fields.mediaKind61.value='all';fields.mediaIssues61.value='all';
 const ctx={$:id=>fields[id],editorCore:m,project:()=>p,sources:refs,busy:()=>false,loading:false,draftJob:null,draftUI:()=>null,document:{createElement:()=>({})}};
 runInNewContext(source.slice(source.indexOf('let duplicateReview61='),source.indexOf('async function reviewMediaDuplicates61(')),ctx);
 ctx.syncMedia61();fields.mediaList61.value='music';ctx.syncMedia61();fields.mediaBinName61.value='Music';ctx.syncMedia61();assert.equal(fields.mediaBinName61.value,'Music');
 p=m.assignMediaBin61(p,'music','Soundtrack');ctx.syncMedia61();assert.equal(fields.mediaBinName61.value,'Soundtrack');
 fields.mediaBinName61.value='Unsaved';fields.mediaList61.value='video';ctx.syncMedia61();assert.equal(fields.mediaBinName61.value,'');
 fields.mediaList61.value='music';ctx.syncMedia61();assert.equal(fields.mediaBinName61.value,'Soundtrack');
});

test('W81 offline decoder frame witness accepts real opaque black and closes native fallback frames',async()=>{
 const {readFile}=await import('node:fs/promises'),{runInNewContext}=await import('node:vm');
 const source=await readFile(new URL('../../web/video-studio.mjs',import.meta.url),'utf8');
 let drawn=null,closed=0,blackOpaque=true;
 const video={duration:4,videoWidth:320,videoHeight:180,currentTime:1,readyState:3,seeking:false,paused:true,muted:true};
 class VideoFrame{constructor(input,opts){this.displayWidth=320;this.displayHeight=180;this.rotation=0;assert.equal(input,video);assert.equal(opts.timestamp,1000000);}close(){closed++;}}
 const canvas={width:0,height:0,getContext(){return {clearRect(){},drawImage(v){drawn=v;},getImageData(){return {data:Uint8Array.from([0,0,0,drawn===video&&!blackOpaque?0:255])};}};}};
 const {uprightFrame86}=await import('../../web/video-editor-core.mjs');
 const ctx={sources:new Map(),editorCore:{uprightFrame86,videoMatrix86:async()=>null},document:{createElement:()=>canvas},window:{VideoFrame},signalCheck(){},seekVideo:async(v,t)=>{v.currentTime=t;}};
 runInNewContext(source.slice(source.indexOf('let nativeFrameScratch81='),source.indexOf('function colourSupported(')),ctx);
 let result=await ctx.acquireDecoderFrame81(video,{type:'video/mp4'},1);assert.equal(result.source,video);
 blackOpaque=false;result=await ctx.acquireDecoderFrame81(video,{type:'video/mp4'},1);
 assert.ok(result.source instanceof VideoFrame);assert.equal(result.source.currentTime,1);assert.equal(result.source.videoWidth,320);result.release();assert.equal(closed,1);
 ctx.window.VideoFrame=undefined;await assert.rejects(ctx.acquireDecoderFrame81(video,{type:'video/mp4'},1),/drawable frame/);
 // iPhone recordings are MOV: a blank one is refused, not exported as black. WebM may be transparent.
 await assert.rejects(ctx.acquireDecoderFrame81(video,{type:'video/quicktime'},1),/drawable frame/);
 assert.equal((await ctx.acquireDecoderFrame81(video,{type:'video/webm'},1)).source,video);
 // A sideways surface of unknown rotation is refused and closed.
 class Sideways{constructor(){this.displayWidth=180;this.displayHeight=320;}close(){closed++;}}
 ctx.window.VideoFrame=Sideways;const before=closed;
 await assert.rejects(ctx.acquireDecoderFrame81(video,{type:'video/quicktime'},1),/drawable frame/);assert.ok(closed>before);
});

test('W86 rotation is read from the file and a frame that cannot be proven upright is refused',async()=>{
 const {videoMatrix86,uprightFrame86}=await import('../../web/video-editor-core.mjs');
 const box=(type,...parts)=>{const body=Buffer.concat(parts),h=Buffer.alloc(8);h.writeUInt32BE(body.length+8);h.write(type,4,'latin1');return Buffer.concat([h,body]);};
 const file=([a,b,c,d],version=0,kind='vide')=>{
  const tkhd=Buffer.alloc(version?96:84);tkhd[0]=version;[a,b,0,c,d].forEach((v,i)=>tkhd.writeInt32BE(v*65536,(version?52:40)+i*4));
  const hdlr=Buffer.alloc(25);hdlr.write(kind,8,'latin1');
  return new File([box('ftyp',Buffer.alloc(8)),box('mdat',Buffer.alloc(100)),box('moov',box('mvhd',Buffer.alloc(100)),box('trak',box('tkhd',tkhd),box('mdia',box('hdlr',hdlr))))],'x.mov');
 };
 for(const m of [[1,0,0,1],[0,1,-1,0],[0,-1,1,0],[-1,0,0,-1]])for(const v of [0,1])assert.deepEqual((await videoMatrix86(file(m,v))).map(x=>x+0),m);
 assert.equal(await videoMatrix86(file([1,0,0,1],0,'soun')),null);assert.equal(await videoMatrix86(new File(['not a video'],'x.mp4')),null);
 const video={videoWidth:180,videoHeight:320},calls=[];
 const make=(w,h,rotation)=>({displayWidth:w,displayHeight:h,...(rotation===undefined?{}:{rotation})});
 const old=globalThis.document;globalThis.document={createElement:()=>({getContext:()=>({setTransform:(...a)=>calls.push(a),drawImage(){}})})};
 try{
  const told=make(180,320,90);assert.equal(uprightFrame86(told,video,null,true),told);
  const done=make(180,320);assert.equal(uprightFrame86(done,video,[0,1,-1,0],true),done);
  const turned=uprightFrame86(make(320,180),video,[0,1,-1,0],true);assert.deepEqual([turned.width,turned.height],[180,320]);
  uprightFrame86(make(320,180),video,[0,-1,1,0],true);assert.deepEqual(calls,[[0,1,-1,0,180,0],[0,-1,1,0,0,320]]);
  assert.equal(uprightFrame86(make(320,180),video,null,true),null);
  assert.equal(uprightFrame86(make(180,320),video,null,true),null,'an unreadable file proves nothing');
  assert.equal(uprightFrame86(make(180,320),video,[-1,0,0,-1],true),null,'upside down looks the same size');
  assert.equal(uprightFrame86(make(200,200),{videoWidth:200,videoHeight:200},[0,1,-1,0],true),null,'square proves nothing');
  const webm=make(180,320);assert.equal(uprightFrame86(webm,video,null,false),webm);
 }finally{globalThis.document=old;}
});

test('release preview waits for a drawable paused MP4 frame without treating opaque black as missing',async()=>{
 const {readFile}=await import('node:fs/promises'),{runInNewContext}=await import('node:vm');
 const source=await readFile(new URL('../../web/video-studio.mjs',import.meta.url),'utf8');
 let draws=0,transparent=2,timers=0;const scratch={width:4,height:4,getContext(){return {clearRect(){},drawImage(){draws++;},getImageData(){return {data:Uint8Array.from([0,0,0,draws<=transparent?0:255])};}};}};
 const ac=new AbortController(),v={readyState:4,seeking:false,currentTime:0};
 const ctx={document:{createElement:()=>scratch},signalCheck:s=>{if(s?.aborted)throw Error('cancelled');},setTimeout(resolve){timers++;queueMicrotask(resolve);}};
 runInNewContext(source.slice(source.indexOf('async function waitForDrawablePreview85('),source.indexOf('function colourSupported(')),ctx);
 await ctx.waitForDrawablePreview85(v,{type:'video/mp4'},0,ac.signal);assert.equal(draws,3);assert.equal(timers,2);assert.equal(scratch.width,1);
 transparent=Infinity;await assert.rejects(ctx.waitForDrawablePreview85(v,{type:'video/mp4'},0,ac.signal),/decoded frame/);assert.equal(draws,63);
 const count=draws;await ctx.waitForDrawablePreview85(v,{type:'video/webm'},0,ac.signal);assert.equal(draws,count);
 ac.abort();await assert.rejects(ctx.waitForDrawablePreview85(v,{type:'video/mp4'},0,ac.signal),/cancelled/);assert.equal(draws,count);
});

test('release preview performs one bounded exact-time re-seek when a reused decoder stays undrawable',async()=>{
 const {readFile}=await import('node:fs/promises'),{runInNewContext}=await import('node:vm');
 const source=await readFile(new URL('../../web/video-studio.mjs',import.meta.url),'utf8');
 let draws=0,opaque=false,time=1;const seeks=[],ac=new AbortController();
 const v={readyState:4,seeking:false,duration:4,get currentTime(){return time;},set currentTime(t){time=t;seeks.push(t);if(seeks.length===2)opaque=true;}};
 const scratch={width:4,height:4,getContext(){return {clearRect(){},drawImage(){draws++;},getImageData(){return {data:Uint8Array.from([0,0,0,opaque?255:0])};}};}};
 const ctx={document:{createElement:()=>scratch},signalCheck:s=>{if(s?.aborted)throw Error('cancelled');},waitFor(_v,event,_s,timeout){assert.equal(event,'seeked');assert.equal(timeout,1500);return Promise.resolve();},setTimeout(resolve){queueMicrotask(resolve);}};
 runInNewContext(source.slice(source.indexOf('async function waitForDrawablePreview85('),source.indexOf('function colourSupported(')),ctx);
 await ctx.waitForDrawablePreview85(v,{type:'video/mp4'},1,ac.signal);
 assert.deepEqual(seeks,[1.05,1]);assert.equal(time,1);assert.equal(draws,21);assert.equal(scratch.width,1);
});

test('W86 a decoder is moved on screen only when the browser draws nothing off screen, and that is remembered',async()=>{
 const {readFile}=await import('node:fs/promises'),{runInNewContext}=await import('node:vm');
 const source=await readFile(new URL('../../web/video-studio.mjs',import.meta.url),'utf8');
 const code=source.slice(source.indexOf('let offscreenBlank86='),source.indexOf('// Never tear a decoder down'))+source.slice(source.indexOf('async function drawableDecoder86('),source.indexOf('function colourSupported('));
 const make=(rule)=>{
  const seeks=[],ctx={mountedVideoDecoders80:new WeakSet(),signalCheck:s=>{if(s?.aborted)throw Error('cancelled');},setTimeout:f=>queueMicrotask(f),seekVideo:async(v,t)=>{seeks.push(t);v.currentTime=t;},
   document:{body:{append(v){v.isConnected=true;}},createElement:()=>{let seen=null;return {getContext:()=>({clearRect(){seen=null;},drawImage(v){seen=v;},getImageData:()=>({data:[0,0,0,rule(seen,seeks)?255:0]})})};}}};
  runInNewContext(code+';globalThis.t={mountVideoDecoder80,drawableDecoder86,known:()=>offscreenBlank86};',ctx);
  const video=()=>({isConnected:false,style:{},paused:true,duration:4,currentTime:1,setAttribute(){},getBoundingClientRect(){return {right:parseInt(this.style.left)+parseInt(this.style.width)};}});
  return {...ctx.t,video,seeks};
 };
 const shown=v=>v.style.left==='0';
 const healthy=make(()=>true);let v=healthy.video();healthy.mountVideoDecoder80(v);assert.equal(await healthy.drawableDecoder86(v),true);
 assert.equal(shown(v),false,'a browser that draws off screen is left alone');assert.equal(healthy.known(),false);
 const blank=make(shown);v=blank.video();blank.mountVideoDecoder80(v);assert.equal(shown(v),false);
 assert.equal(await blank.drawableDecoder86(v),true);assert.ok(shown(v));assert.equal(blank.known(),true);assert.deepEqual(blank.seeks,[]);
 v=blank.video();blank.mountVideoDecoder80(v);assert.ok(shown(v),'later decoders start on screen');
 const latched=make((x,seeks)=>shown(x)&&seeks.length===2);v=latched.video();latched.mountVideoDecoder80(v);
 assert.equal(await latched.drawableDecoder86(v),true);assert.deepEqual(latched.seeks,[1.05,1]);assert.equal(v.currentTime,1);
 const never=make(()=>false);v=never.video();never.mountVideoDecoder80(v);assert.equal(await never.drawableDecoder86(v),false);assert.equal(never.known(),false);
 v=never.video();never.mountVideoDecoder80(v);await assert.rejects(never.drawableDecoder86(v,{aborted:true}),/cancelled/);
});
test('W86 a starved local decoder counts as too slow, so the exact render can take over',async()=>{
 const {readFile}=await import('node:fs/promises');const source=await readFile(new URL('../../web/video-studio.mjs',import.meta.url),'utf8');
 assert.match(source,/const interrupt=\(\)=>finish\(Object\.assign\(new Error\('Decoded playback was interrupted\. No file was saved\.'\),\{realtimeTiming:true\}\)\);/);
});
