import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import * as core from '../../web/video-editor-core.mjs';
const script=await readFile(new URL('../../web/video-studio.mjs',import.meta.url),'utf8');
const html=await readFile(new URL('../../web/video-studio.html',import.meta.url),'utf8');
const css=await readFile(new URL('../../web/video-studio.css',import.meta.url),'utf8');
test('W66 mobile preview reduces frame work without overriding stricter effect limits',()=>{
 assert.equal(core.previewEdge66(960,'auto',true),640);
 assert.equal(core.previewEdge66(960,'auto',false),960);
 assert.equal(core.previewEdge66(960,'detail',true),960);
 assert.equal(core.previewEdge66(960,'eco',false),480);
 assert.equal(core.previewEdge66(320,'detail',true),320);
 assert.throws(()=>core.previewEdge66(961));assert.throws(()=>core.previewEdge66(640,'unknown'));
});
test('W93 a still preview is as sharp as the screen shows it, and lighter on a slow device',()=>{
 const tall={width:360,height:640},wide={width:640,height:360};
 assert.equal(core.sharpPreviewEdge93(wide,{width:410,height:266},3),1230);assert.equal(core.sharpPreviewEdge93(tall,{width:410,height:266},3),798);
 assert.equal(core.sharpPreviewEdge93(wide,{width:1400,height:900},2,960),1440,'never above the limit');assert.equal(core.sharpPreviewEdge93(tall,{width:370,height:190},1),640,'never below the light picture');
 assert.equal(core.sharpPreviewEdge93(wide,{width:410,height:266},3,640,800),800);assert.equal(core.sharpPreviewEdge93(wide,{width:0,height:0},3),640,'a hidden picture stays light');
 assert.equal(core.sharpPreviewLimit93(1200,20),1440);assert.equal(core.sharpPreviewLimit93(1200,150),1200);assert.ok(core.sharpPreviewLimit93(1200,800)<=600);
});
test('W93 no hidden video player is drawn by the compositor',async()=>{
 const sampler=await readFile(new URL('../../web/video-auto-edit-sampler.mjs',import.meta.url),'utf8');
 for(const code of [script,sampler]){assert.match(code,/function showDecoder86\(video\)\{Object\.assign\(video\.style,\{left:'0',top:'0',width:'2px',height:'2px',opacity:'0'/);assert.ok(!/opacity:'\.01'/.test(code));}
 assert.match(css,/#player \{ position:fixed; left:0; top:0; width:2px; height:2px; opacity:0; pointer-events:none; \}/);
});
test('W66 touch cut navigation goes to boundaries and blocks during active drag',()=>{
 const t={segments:[{projectStart:0},{projectStart:4},{projectStart:8}],duration:12};
 const seek={value:'5'},calls=[];
 const ctx={$:()=>seek,timeline:()=>t,document:{hidden:false},busy:()=>false,loading:false,visualDrag:null,visualReorderDrag:null,visualScrub:null,locateTimelineTime:(_,n)=>({segment:{clipId:'c'},sourceTime:n}),previewStop(){},choose:(_,o)=>calls.push(o.time),status(){},errorText:e=>e.message};
 runInNewContext(script.slice(script.indexOf('function jumpTimelineCut62'),script.indexOf('function workflowKey62'))+';this.jump=jumpTimelineCut62;',ctx);
 ctx.jump('previous');ctx.jump('next');assert.deepEqual(calls,[4,8]);ctx.visualDrag={};ctx.jump('next');assert.deepEqual(calls,[4,8]);
 ctx.visualDrag=null;ctx.document.hidden=true;ctx.jump('next');assert.equal(calls.length,2);
});
test('W66 wake lock follows its switch, releases after export and handles late/denied requests',async()=>{
 const control={checked:false},info={textContent:''};let resolve,reject,count=0,releases=0;
 const lock={released:false,release(){releases++;this.released=true;return Promise.resolve();},addEventListener(){}};
 const ctx={$:id=>id==='exportWake66'?control:info,document:{hidden:false},navigator:{wakeLock:{request(kind){assert.equal(kind,'screen');count++;return new Promise((a,b)=>{resolve=a;reject=b;});}}},exportWakeLease66:null};
 runInNewContext(script.slice(script.indexOf('function requestExportWake66'),script.indexOf('function syncExport51'))+';this.request=requestExportWake66;this.release=releaseExportWake66;',ctx);
 const settle=()=>new Promise(r=>setImmediate(r));
 assert.equal(ctx.request(),null);assert.equal(count,0);control.checked=true;
 const first=ctx.request();resolve(lock);await settle();assert.match(info.textContent,/active/);ctx.release(first);ctx.release(first);assert.equal(releases,1);
 lock.released=false;const late=ctx.request();ctx.release(late);resolve(lock);await settle();assert.equal(releases,2);assert.equal(ctx.exportWakeLease66,null);
 const denied=ctx.request();reject(new Error('Denied'));await settle();assert.match(info.textContent,/denied/);ctx.release(denied);
 ctx.document.hidden=true;assert.equal(ctx.request(),null);
});
test('W66 editor navigation and controls have names, touch targets and responsive settings',()=>{
 for(const id of ['studioMain66','preview66','timeline66','inspector66']){assert.ok(html.includes('href="#'+id+'"'));assert.match(html,new RegExp('id="'+id+'" tabindex="-1"'));}
 assert.match(html,/id="previewQuality66" aria-describedby="previewInfo66"/);
 assert.match(html,/role="group" aria-label="Navigate timeline cuts"/);
 assert.match(css,/\.subtitle-lane,\.subtitle-strip\{height:44px/);
 assert.match(css,/@media\(max-width:390px\)/);
 assert.match(html,/id="exportWake66" checked>/); // W151: on by itself since videos of 10 minutes; it can be switched off
});
test('W66 audio touch capture failure and stale scrolling do not commit offsets',()=>{
 const el=()=>({children:[],style:{},attrs:new Map(),handlers:{},setAttribute(k,v){this.attrs.set(k,v);},getAttribute(k){return this.attrs.get(k);},removeAttribute(k){this.attrs.delete(k);},append(...x){this.children.push(...x);},replaceChildren(...x){this.children=x;},addEventListener(k,v){this.handlers[k]=v;},getBoundingClientRect(){return{width:1000};},setPointerCapture(){},hasPointerCapture(){return true;},releasePointerCapture(){}});
 const root=el(),viewport={scrollLeft:0},track={id:'a',source:{id:'s',name:'Audio'},offset:1,start:0,end:2,audio:{muted:false}},p={clips:[],audioTracks:[track]},commits=[];
 const ctx={$:id=>({visualAudioTracks:root,visualViewport:viewport,visualSnap:{checked:false}}[id]),project:()=>p,timeline:()=>({duration:10}),document:{hidden:false,createElement:el},audioAvailable:()=>true,editorCore:{waveformSlicePeaks(){},audioTrackDuration:()=>2,audioDragOffset:(_,__,n)=>n,editIndependentAudio:(_,__,patch)=>patch},audioStripState:null,audioStripDrag:null,audioSelected:null,audioWaveRevision:0,audioWaveCache:new Map(),sources:new Map(),busy:()=>false,loading:false,visualPercent:(n,d)=>n/d*100+'%',clipSpeed:()=>1,drawAudioStrip(){},previewStop(){},commit:next=>commits.push(next),syncAudioUI(){},status(){},errorText:e=>e.message};
 runInNewContext(script.slice(script.indexOf('function syncAudioTimeline(){'),script.indexOf('\nfunction ',script.indexOf('function syncAudioTimeline(){')+10))+';syncAudioTimeline()',ctx);
 const button=root.children[0].children[0],send=(event,x,more={})=>button.handlers[event]({button:0,pointerId:1,clientX:x,preventDefault(){},...more});
 send('pointerdown',0,{isPrimary:false});assert.equal(ctx.audioStripDrag,null);
 const capture=button.setPointerCapture;button.setPointerCapture=()=>{throw Error('Capture failed');};send('pointerdown',0);assert.equal(ctx.audioStripDrag,null);button.setPointerCapture=capture;
 send('pointerdown',0);send('pointermove',100);viewport.scrollLeft=40;send('pointerup',100);assert.equal(commits.length,0);
 viewport.scrollLeft=0;send('pointerdown',0);send('pointerup',100);assert.equal(commits.length,1);assert.equal(commits[0].offset,2);
 send('pointerdown',0);send('pointercancel',0,{pointerId:2});assert.ok(ctx.audioStripDrag);send('pointercancel',0);assert.equal(ctx.audioStripDrag,null);
});
