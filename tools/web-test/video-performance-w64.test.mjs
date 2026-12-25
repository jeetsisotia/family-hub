import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import * as m from '../../web/video-editor-core.mjs';

const source={id:'src',name:'local.mp4',type:'video/mp4',size:42,duration:6,width:640,height:360};
test('W64 weighted LRU uses access order, both limits, replacement and explicit cleanup',()=>{
 const c=m.createWeightedCache64(10,3);
 c.set('a','A',4);c.set('b','B',4);assert.equal(c.get('a'),'A');
 c.set('c','C',4);assert.equal(c.get('b'),undefined);assert.equal(c.bytes,8);
 c.set('a','updated',2);assert.equal(c.bytes,6);
 c.set('d','D',1);c.set('e','E',1);assert.equal(c.size,3);assert.equal(c.get('c'),undefined);
 assert.equal(c.set('huge',{},11),false);assert.equal(c.bytes,4);assert.equal(c.delete('a'),true);assert.equal(c.bytes,2);
 assert.throws(()=>c.set('bad',1,NaN));c.clear();assert.equal(c.size,0);assert.equal(c.bytes,0);
 assert.throws(()=>m.createWeightedCache64(0,1));
});
test('W64 large decoded matte and LUT caches stay bounded with bit-identical recomputation after eviction',()=>{
 m.clearDecodedCaches64();const limits=m.DECODE_CACHE64_LIMITS;
 const frame=n=>Object.freeze({time:0,alpha:n.toString(16).padStart(2,'0').repeat(128*128)});
 const original=frame(31),matte=f=>({frames:[f],width:128,height:128});
 const expected=m.matteAt(matte(original),0);expected[0]=255;
 assert.equal(m.matteAt(matte(original),0)[0],31);
 for(let i=0;i<100;i++)assert.equal(m.matteAt(matte(frame(i)),0)[0],i);
 const stats=m.decodedCacheStats64();assert.ok(stats.matte.entries<=limits.matteEntries);assert.ok(stats.matte.bytes<=limits.matteBytes);
 assert.equal(m.matteAt(matte(original),0)[0],31);
 const lut=n=>m.validateLut47({title:'LUT '+n,size:33,min:[0,0,0],max:[1,1,1],data:n.toString(16).padStart(4,'0').repeat(33**3*3)});
 const first=lut(500),before=m.sampleCube47(first,.1,.5,.7);
 for(let i=0;i<10;i++)m.sampleCube47(lut(i),.1,.5,.7);
 const cube=m.decodedCacheStats64().cube;assert.ok(cube.entries<=limits.cubeEntries);assert.ok(cube.bytes<=limits.cubeBytes);
 assert.deepEqual(m.sampleCube47(first,.1,.5,.7),before);m.clearDecodedCaches64();
 assert.deepEqual(m.decodedCacheStats64(),{matte:{bytes:0,entries:0},cube:{bytes:0,entries:0}});
});
const script=await readFile(new URL('../../web/video-studio.mjs',import.meta.url),'utf8');
test('W64 512-clip list keeps existing DOM/focus across selection and busy transitions',()=>{
 const create=tag=>({tag,children:[],attrs:{},append(...c){this.children.push(...c);},replaceChildren(...c){this.children=c;this.rebuilds=(this.rebuilds??0)+1;},get firstElementChild(){return this.children[0];},setAttribute(k,v){this.attrs[k]=v;}});
 const root=create('root');let owner=m.newProject();for(let i=0;i<512;i++)owner=m.addClip(owner,source,'c'+i);
 const ctx={$:()=>root,document:{createElement:create},project:()=>ctx.owner,owner,selected:'c0',blocked:false,busy:()=>ctx.blocked,clipSpeed:m.clipSpeed,clipDuration:m.clipDuration,chosen:null,choose:id=>{ctx.chosen=id;}};
 runInNewContext(script.slice(script.indexOf('let clipListOwner64='),script.indexOf('function sync(){')),ctx);
 ctx.syncClipList64(owner);const first=root.children[0].firstElementChild,last=root.children[511].firstElementChild;
 for(let i=0;i<20;i++)ctx.syncClipList64(owner);ctx.selected='c511';ctx.syncClipList64(owner);ctx.blocked=true;ctx.syncClipList64(owner);
 assert.equal(root.rebuilds,1);assert.equal(root.children[0].firstElementChild,first);assert.equal(last.attrs['aria-pressed'],'true');assert.equal(first.attrs['aria-pressed'],'false');assert.equal(last.disabled,true);
 ctx.blocked=false;ctx.syncClipList64(owner);last.onclick();assert.equal(ctx.chosen,'c511');
 ctx.owner=m.editClip(owner,'c511',{end:3});ctx.syncClipList64(ctx.owner);
 assert.equal(root.rebuilds,2);ctx.chosen=null;last.onclick();assert.equal(ctx.chosen,null);
});
test('W64 512 segment timeline keeps cut accuracy and visible thumbnail work bounded',()=>{
 let p=m.newProject();for(let i=0;i<512;i++)p=m.addClip(p,source,'c'+i);
 const t=m.buildTimeline(p);assert.equal(t.duration,3072);
 for(let i=0;i<512;i++)assert.equal(m.locateTimelineTime(t,i*6+.25).segment.clipId,'c'+i);
 const visible=m.timelineThumbnailPlan(t,0,t.duration,'c420');assert.equal(visible.length,m.TIMELINE_THUMB_LIMIT);assert.ok(visible.some(v=>v.clipId==='c420'));
 assert.equal(m.timelineThumbnailPlan(t,600.1,605.9).length,1);
});
test('W64 preview reuses a settled same-source decoder, but switches and stale seeks reload safely',async()=>{
 const owner=m.addClip(m.addClip(m.addClip(m.newProject(),source,'a'),source,'b'),{...source,id:'other'},'c');
 const calls=[],ctx={AbortController,owner,project:()=>ctx.owner,current:()=>ctx.owner.clips.find(c=>c.id===ctx.selected),
  selected:'a',previewReady:true,loading:false,previewAbort:null,sequenceRun:null,
  sources:new Map([['src',{url:'blob:source'}],['other',{url:'blob:other'}]]),
  player:{src:'blob:source',readyState:2,seeking:false},canvas:{},busy:()=>false,
  invalidateAdvancedPreview(){},previewStop(){},discardResult(){},sync(){},resizePreview(){},status(){},paint:()=>true,errorText:e=>e.message,
  unload(v){calls.push('unload');v.src='';v.readyState=0;},async loadVideo(v,url){calls.push('load:'+url);v.src=url;v.readyState=2;},
  async seekVideo(v,time){calls.push('seek:'+time);v.currentTime=time;},async waitForDrawablePreview85(){}
 };
 runInNewContext(script.slice(script.indexOf('async function choose(id'),script.indexOf('// Local still images are decoded once')),ctx);
 assert.equal(await ctx.choose('b',{time:2}),true);assert.deepEqual(calls,['seek:2']);
 calls.length=0;assert.equal(await ctx.choose('c',{time:4}),true);assert.deepEqual(calls,['unload','load:blob:other','seek:4']);
 calls.length=0;ctx.player.seeking=true;assert.equal(await ctx.choose('c',{time:1}),true);assert.deepEqual(calls,['unload','load:blob:other','seek:1']);
 calls.length=0;ctx.player.seeking=false;ctx.sources.set('other',{url:'blob:replacement'});
 assert.equal(await ctx.choose('c'),true);assert.deepEqual(calls,['unload','load:blob:replacement','seek:0']);
 calls.length=0;let witnesses=0;ctx.waitForDrawablePreview85=async()=>{if(++witnesses===1)throw Error('undrawable');};
 assert.equal(await ctx.choose('c',{time:1}),true);assert.deepEqual(calls,['seek:1','unload','load:blob:replacement','seek:1']);assert.equal(witnesses,2);
 calls.length=0;ctx.waitForDrawablePreview85=async()=>{ctx.previewAbort.abort();throw Error('cancelled');};
 assert.equal(await ctx.choose('c',{time:2}),false);assert.deepEqual(calls,['seek:2']);

});
test('W64 audio strip allocates a full waveform canvas only once cached data exists',()=>{
 const src={},calls=[],canvas={width:192,height:32,getContext(){calls.push('context');return{clearRect(){},fillRect(){calls.push('bar');}};}};
 const clip=m.addClip(m.newProject(),source,'a').clips[0],ctx={sources:new Map([['src',src]]),audioWaveCache:new Map(),editorCore:m};
 runInNewContext(script.slice(script.indexOf('function drawAudioStrip('),script.indexOf('function syncAudioTimeline(){')),ctx);
 ctx.drawAudioStrip(canvas,clip);assert.equal(canvas.width,1);assert.equal(canvas.height,1);assert.deepEqual(calls,[]);
 ctx.audioWaveCache.set(src,{duration:6,peaks:new Float32Array([.1,.5,.9])});
 ctx.drawAudioStrip(canvas,clip);assert.equal(canvas.width,192);assert.equal(canvas.height,32);assert.equal(calls.filter(c=>c==='bar').length,192);
 ctx.audioWaveCache.clear();ctx.drawAudioStrip(canvas,clip);assert.equal(canvas.width,1);assert.equal(canvas.height,1);
});
