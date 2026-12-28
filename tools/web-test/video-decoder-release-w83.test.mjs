import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
const read=name=>readFile(new URL('../../web/'+name,import.meta.url),'utf8');
const cut=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i);assert.ok(i>=0&&j>i,a);return s.slice(i,j);};
const studio=await read('video-studio.mjs'),sampler=await read('video-auto-edit-sampler.mjs');
// WebKit's GStreamer port deadlocks when a decoder is torn down while it is
// still opening, so nothing may call load() or drop src in that state.
class Media extends EventTarget{
 constructor(networkState,readyState){super();Object.assign(this,{networkState,readyState,calls:[],isConnected:true,style:{}});}
 pause(){this.calls.push('pause');}
 load(){this.calls.push('load@'+this.networkState+this.readyState);if(this.url){this.networkState=2;this.readyState=0;}else{this.networkState=0;this.readyState=0;}}
 removeAttribute(name){this.calls.push('remove '+name);this.url=null;}
 remove(){this.calls.push('detach');}
 set src(v){this.calls.push('src '+v);this.url=v;}
 opened(){this.networkState=1;this.readyState=4;Object.assign(this,{duration:3,videoWidth:64,videoHeight:36});this.dispatchEvent(new Event('loadedmetadata'));}
}
const settle=()=>new Promise(resolve=>setImmediate(resolve));
function app(){
 const timers=[],code=cut(studio,'const aborted=','async function readEffectText67(')+cut(studio,'function waitFor(','async function seekVideo(');
 const api=runInNewContext(code+'\n({unload,loadVideo,mounted:mountedVideoDecoders80})',{DOMException,Error,Promise,WeakSet,WeakMap,Object,Number,document:undefined,setTimeout:(fn,ms)=>timers.push({fn,ms}),clearTimeout:id=>{if(id)timers[id-1].cleared=true;}});
 return {...api,timers};
}
test('W83 an opened decoder is still released immediately',()=>{
 const {unload}=app(),v=new Media(1,4);unload(v);assert.deepEqual(v.calls,['pause','remove src','load@14']);
});
test('W83 a decoder that is still opening is paused, then released once when it has opened',async()=>{
 const {unload,mounted}=app(),v=new Media(2,0);v.url='blob:a';mounted.add(v);
 unload(v);unload(v);await settle();assert.deepEqual(v.calls,['pause','pause'],'no teardown while opening');
 v.opened();await settle();assert.deepEqual(v.calls.slice(2),['pause','remove src','load@14','detach']);
});
test('W83 a failed open is released, and a decoder that never answers is released after 10 s',async()=>{
 for(const end of [(v)=>v.dispatchEvent(new Event('error')),(v,t)=>{const limit=t.filter(x=>!x.cleared);assert.deepEqual(limit.map(x=>x.ms),[10000]);limit[0].fn();}]){
   const {unload,timers}=app(),v=new Media(2,0);v.url='blob:a';unload(v);await settle();assert.equal(v.calls.length,1);
   end(v,timers);await settle();assert.equal(v.calls.filter(c=>c==='remove src').length,1);
 }
});
test('W83 reusing a decoder that is still opening waits, and a cancelled reuse never starts',async()=>{
 const {loadVideo}=app(),v=new Media(2,0);v.url='blob:old';
 const first=new AbortController(),cancelled=loadVideo(v,'blob:x',first.signal);cancelled.catch(()=>{});
 const ready=loadVideo(v,'blob:new',null);first.abort();await settle();assert.deepEqual(v.calls.filter(c=>c.startsWith('src')||c.startsWith('load')),[]);
 v.opened();await settle();await assert.rejects(cancelled,{name:'AbortError'});
 assert.deepEqual(v.calls.filter(c=>c!=='pause'),['remove src','load@14','src blob:new','load@00']);
 v.opened();await ready;
});
test('W83 Auto Edit keeps an opening decoder and its file until the open finishes',async()=>{
 const revoked=[],code=cut(sampler,'let active=false,openingCloses=0;','const abortError=')+cut(sampler,'function releaseOpening82(','let facePending=');
 const {clearResources,closing}=runInNewContext(code+'\n({clearResources,closing:()=>openingCloses})',{Error,setTimeout:()=>1,clearTimeout(){},URL:{revokeObjectURL:u=>revoked.push(u)}});
 const v=new Media(2,0),canvas={width:9,height:9};v.url='blob:a';clearResources(v,canvas,'blob:a');
 assert.deepEqual(v.calls,['pause']);assert.deepEqual(revoked,[]);assert.equal(closing(),1,'opening decoder retains its slot');assert.equal(canvas.width,0,'pixels are dropped at once');
 v.opened();assert.deepEqual(v.calls,['pause','pause','remove src','load@14','detach']);assert.deepEqual(revoked,['blob:a']);assert.equal(closing(),0,'settled decoder releases its slot');
 const open=new Media(1,4);clearResources(open,null,'blob:b');assert.deepEqual(open.calls,['pause','remove src','load@14','detach']);assert.deepEqual(revoked,['blob:a','blob:b']);
});
