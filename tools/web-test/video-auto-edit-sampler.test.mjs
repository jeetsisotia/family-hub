import test from 'node:test';
import assert from 'node:assert/strict';
import {autoEditSamplePlan,sampleAutoEditProject,sampleSmartEditProject,sampleEffectsProject,sampleColorProject50,AUTO_EDIT_SAMPLER_LIMITS} from '../../web/video-auto-edit-sampler.mjs';
import {AUTO_EDIT_LIMITS,suggestAutoEdits} from '../../web/video-auto-edit.mjs';
import {addClip,editClip,newProject,setClipTools,EFFECTS42_DEFAULT_MASK} from '../../web/video-editor-core.mjs';

const file1=new File([new Uint8Array(17)],'landscape.mp4',{type:'video/mp4'});
const file2=new File([new Uint8Array(19)],'portrait.mov',{type:'video/quicktime'});
const meta=(file,id,duration=4,width=1920,height=1080)=>({id,name:file.name.slice(0,200),size:file.size,type:file.type,duration,width,height});
const source1=meta(file1,'s1'),source2=meta(file2,'s2',3,1080,1920);
const p1=addClip(newProject(),source1,'c1');
const mixed=editClip(addClip(p1,source2,'c2'),'c2',{start:.4,end:2.4,speed:2});
const files=new Map([['s1',file1],['s2',file2]]);
const metadata=new Map([[file1,source1],[file2,source2]]);
const microtask=()=>new Promise(resolve=>queueMicrotask(resolve));

function fakeBrowser(t,config={}){
  const originalDocument=globalThis.document,originalCreate=URL.createObjectURL,originalRevoke=URL.revokeObjectURL;
  const state={videos:[],canvases:[],created:[],revoked:[],urls:new Map(),draws:[],seeks:[],live:0,maxLive:0};
  class Video extends EventTarget{
    constructor(){
      super();this.networkState=0;this.readyState=0;this.duration=NaN;this.videoWidth=0;this.videoHeight=0;this.seeking=false;
      this.paused=true;this.muted=false;this._currentTime=0;this.src='';this.error=null;this.released=false;
      state.videos.push(this);state.live++;state.maxLive=Math.max(state.live,state.maxLive);
    }
    pause(){this.paused=true;}
    setAttribute(k,v){this[k]=v;}
    removeAttribute(name){assert.equal(name,'src');this.src='';}
    load(){
      if(!this.src){
        this.readyState=0;this.networkState=0;this.seeking=false;
        if(!this.released){this.released=true;state.live--;}
        return;
      }
      if(config.deferredOpening)this.networkState=2; // NETWORK_LOADING + HAVE_NOTHING
      if(config.metadataHold)return;
      queueMicrotask(()=>{
        if(this.released)return;
        if(config.metadataError){this.error={code:4};this.dispatchEvent(new Event('error'));return;}
        const source=metadata.get(state.urls.get(this.src));
        assert.ok(source,'only mapped local files should be loaded');
        this.duration=config.transientMetadata?Infinity:source.duration+(config.metadataMismatch??0);
        this.videoWidth=source.width;this.videoHeight=source.height;this.readyState=1;this.networkState=1;
        this.dispatchEvent(new Event('loadedmetadata'));
        if(config.transientMetadata)queueMicrotask(()=>{this.duration=source.duration+(config.metadataMismatch??0);this.dispatchEvent(new Event('durationchange'));});
      });
    }
    get currentTime(){return this._currentTime;}
    set currentTime(value){
      const oldTime=this._currentTime;state.seeks.push(value);const seekIndex=state.seeks.length;assert.ok(value>=0&&value<this.duration,'must not seek terminal duration');
      this._currentTime=value;this.seeking=true;this.readyState=1;
      if(config.seekHold)return;
      queueMicrotask(()=>{
        if(this.released)return;
        if(config.seekError){this.error={code:3};this.dispatchEvent(new Event('error'));return;}
        if(config.staleSeeked)this.dispatchEvent(new Event('seeked'));
        this._currentTime=seekIndex===config.staleClockAt?oldTime:value+(config.seekMismatch??0);
        if(config.dimensionsChange)this.videoWidth++;
        this.seeking=false;
        if(!config.noSeeked)this.dispatchEvent(new Event('seeked'));
        this.readyState=2;this.dispatchEvent(new Event('loadeddata'));
      });
    }
  }
  if(config.mutedPrime)Video.prototype.play=function(){this.paused=false;this._currentTime+=config.primeDrift??.01;return Promise.resolve();};
  class NativeFrame {
    constructor(video){this.video=video;this.displayWidth=video.videoWidth;this.displayHeight=video.videoHeight;this.rotation=0;state.nativeFrames=(state.nativeFrames??0)+1;}
    close(){state.closedFrames=(state.closedFrames??0)+1;}
  }
  if(config.nativeSurface){
    const original=Object.getOwnPropertyDescriptor(globalThis,'VideoFrame');
    Object.defineProperty(globalThis,'VideoFrame',{configurable:true,value:NativeFrame});
    t.after(()=>{if(original)Object.defineProperty(globalThis,'VideoFrame',original);else delete globalThis.VideoFrame;});
  }
  globalThis.document={createElement(tag){
    if(tag==='video')return new Video();
    assert.equal(tag,'canvas');
    const canvas={width:0,height:0,getContext(type,options){
      assert.equal(type,'2d');assert.equal(options.alpha,!!options.willReadFrequently);
      if(config.canvasUnavailable)return null;
      return {
        fillStyle:'',fillRect(){},clearRect(){},
        drawImage(video,x,y,w,h){
          const native=video instanceof NativeFrame;if(native)video=video.video;
          assert.equal(video.readyState,2);assert.equal(video.seeking,false);assert.ok(video.paused||config.mutedPrime);
          assert.equal(video.muted,true);assert.equal(x,0);assert.equal(y,0);
          if(config.drawError)throw new Error('Synthetic draw failure');
          state.draws.push({w,h,time:video.currentTime,video,native});
        },
        getImageData(x,y,w,h){
          const data=new Uint8ClampedArray(w*h*4);
          for(let i=0;i<data.length;i+=4){const x=(i/4)%w,y=Math.floor(i/4/w),fg=config.subject&&x>w*.3&&x<w*.7&&y>h*.25&&y<h*.75;data[i]=config.subject?(fg?255:0):70;data[i+1]=config.subject?(fg?0:255):100;data[i+2]=config.subject?0:160;data[i+3]=config.transparent||config.blankFirst&&state.draws.length===1||config.mutedPrime&&state.draws.at(-1).video.paused?0:255;}
          if(config.nativeSurface){
            const draw=state.draws.at(-1);
            // Simulate a native surface at the requested clock and a
            // transparent direct draw. Genuine black samples are opaque.
            const opaque=draw.native&&(!config.nativeUnavailableFirst||state.nativeFrames>1);
            const luma=draw.time<2?128:0;
            for(let i=0;i<data.length;i+=4){data[i]=data[i+1]=data[i+2]=luma;data[i+3]=opaque?255:0;}
          }
          return {data};
        }
      };
    }};
    state.canvases.push(canvas);return canvas;
  }};
  URL.createObjectURL=file=>{
    assert.ok(file instanceof File);const url='blob:synthetic/'+state.created.length;
    state.created.push(file);state.urls.set(url,file);return url;
  };
  URL.revokeObjectURL=url=>{state.revoked.push(url);assert.ok(state.urls.delete(url));};
  t.after(()=>{
    if(originalDocument===undefined)delete globalThis.document;else globalThis.document=originalDocument;
    URL.createObjectURL=originalCreate;URL.revokeObjectURL=originalRevoke;
  });
  return state;
}
function released(state){
  assert.equal(state.live,0);assert.equal(state.urls.size,0);
  assert.equal(state.revoked.length,state.created.length);
  assert.ok(state.videos.every(v=>v.released&&v.paused&&v.src===''));
  assert.ok(state.canvases.every(c=>c.width===0&&c.height===0));
}

test('sample planning is deterministic, balanced, bounded, trim-aware and never seeks terminal duration',()=>{
  const clips=Array.from({length:64},(_,i)=>({
    ...p1.clips[0],id:'clip'+i,source:{...source1,duration:10000},start:100,end:10000
  }));
  const plan=autoEditSamplePlan({clips});
  assert.deepEqual(plan,autoEditSamplePlan({clips}));
  assert.equal(plan.length,64);assert.equal(plan.reduce((sum,c)=>sum+c.times.length,0),AUTO_EDIT_LIMITS.frames);
  for(const c of plan){
    assert.ok(c.times.length>=3&&c.times.length<=4);
    assert.ok(c.times[0]>100&&c.times.at(-1)<10000);
    assert.ok(c.times[1]-c.times[0]<=AUTO_EDIT_LIMITS.maxComparisonGap);
    assert.ok(c.times.every((v,i)=>!i||v>c.times[i-1]));
  }
  const short={...p1.clips[0],end:.1};
  assert.deepEqual(autoEditSamplePlan({clips:[short]})[0].times,[.05]);
  assert.deepEqual(autoEditSamplePlan({clips:[]}),[]);
  const max=Number.MAX_SAFE_INTEGER,unrepresentable={...p1.clips[0],source:{...source1,duration:max},start:max-1,end:max};
  assert.throws(()=>autoEditSamplePlan({clips:[unrepresentable]}),/interior sample times/);
});

test('actual adapter contract with fake media collects local canvas samples, preserves aspect, metrics only and serial decoders',async t=>{
  const state=fakeBrowser(t),progress=[];
  const analyses=await sampleAutoEditProject(mixed,files,{onProgress:p=>progress.push(p)});
  const total=autoEditSamplePlan(mixed).reduce((sum,c)=>sum+c.times.length,0);
  assert.equal(state.maxLive,1);assert.deepEqual(state.created,[file1,file2]);released(state);
  assert.deepEqual(progress[0],{completed:0,total,clipId:null});
  assert.equal(progress.length,total+1);
  assert.equal(progress.at(-1).completed,total);assert.equal(progress.at(-1).clipId,'c2');
  assert.ok(progress.every((p,i)=>p.completed===i&&p.total===total));
  assert.deepEqual(state.seeks,autoEditSamplePlan(mixed).flatMap(c=>c.times));
  assert.ok(state.draws.some(d=>d.w===96&&d.h===54));assert.ok(state.draws.some(d=>d.w===54&&d.h===96));
  assert.equal(analyses.length,2);assert.equal(analyses.flatMap(a=>a.frames).length,total);
  assert.equal(JSON.stringify(analyses).includes('pixels'),false);
  assert.ok(analyses.flatMap(a=>a.frames).every(f=>f.exposure>0&&f.meanLuma>0));
  const out=suggestAutoEdits(mixed,analyses,{mode:'reels',targetSeconds:3});
  assert.ok(out.variants.length);
});

test('snapshotting source IDs and trims prevents mutation during callbacks from changing analysis coordinates',async t=>{
  const state=fakeBrowser(t),p=structuredClone(mixed),map=new Map(files);
  const result=await sampleAutoEditProject(p,map,{onProgress({completed}){
    if(completed===0){p.clips[0].end=.1;map.clear();}
  }});
  assert.equal(result[0].end,mixed.clips[0].end);assert.equal(result.length,2);released(state);
});

test('invalid projects/options/local file metadata rejected before decoding or creating a URL',async t=>{
  const state=fakeBrowser(t),c=p1.clips[0];
  for(const project of [{clips:[c,c]},{clips:[{...c,id:'bad/ID'}]},{clips:[{...c,end:Infinity}]},{clips:[{...c,start:-1}]},
    {clips:[{...c,speed:0}]},{clips:[{...c,source:{...c.source,duration:NaN}}]},
    {clips:[c,{...c,id:'other',source:{...c.source,duration:99}}]},{clips:Array(65).fill(c)},{clips:Array(1)}])
    await assert.rejects(sampleAutoEditProject(project,files));
  for(const map of [null,new Map(),new Map([['s1','https://example.com/video.mp4']]),
    new Map([['s1',{file:file1,url:'https://example.com/video.mp4'}]]),
    new Map([['s1',new File([new Uint8Array(18)],file1.name,{type:file1.type})]]),
    new Map([['s1',new File([new Uint8Array(17)],'different.mp4',{type:file1.type})]]),
    new Map([['s1',new File([new Uint8Array(17)],file1.name,{type:'video/webm'})]])])
    await assert.rejects(sampleAutoEditProject(p1,map));
  for(const options of [null,[],{signal:{}},{onProgress:'not a callback'},{url:'https://example.com'}])
    await assert.rejects(sampleAutoEditProject(p1,files,options));
  assert.equal(state.created.length,0);assert.equal(state.videos.length,0);
});

test('pre-abort, cancellation on progress and immediate retry never leak resources or partial analyses',async t=>{
  const state=fakeBrowser(t),pre=new AbortController();pre.abort();
  await assert.rejects(sampleAutoEditProject(p1,files,{signal:pre.signal}),{name:'AbortError'});
  assert.equal(state.created.length,0);
  const controller=new AbortController();
  await assert.rejects(sampleAutoEditProject(mixed,files,{signal:controller.signal,onProgress:p=>{
    if(p.completed===1)controller.abort();
  }}),{name:'AbortError'});
  assert.equal(state.created.length,1);released(state);
  const result=await sampleAutoEditProject(p1,files);
  assert.equal(result.length,1);released(state);
});

test('single active detached decoder job and cancellation while metadata is pending',async t=>{
  const state=fakeBrowser(t,{metadataHold:true}),controller=new AbortController();
  const pending=sampleAutoEditProject(p1,files,{signal:controller.signal});
  const rejected=assert.rejects(pending,{name:'AbortError'});
  await assert.rejects(sampleAutoEditProject(p1,files),/already running/);
  assert.equal(state.maxLive,1);controller.abort();await rejected;
  released(state);
});

test('W82 deferred-opening cancellation excludes replacement decoders until metadata closes the old one',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const config={metadataHold:true,deferredOpening:true},state=fakeBrowser(t,config);
  const controller=new AbortController(),pending=sampleAutoEditProject(p1,files,{signal:controller.signal});
  const rejected=assert.rejects(pending,{name:'AbortError'});
  const old=state.videos[0];assert.equal(old.networkState,2);assert.equal(old.readyState,0);
  controller.abort();await rejected;
  // Cancellation must settle now, not after the deferred WebKit close.
  assert.equal(state.live,1);assert.equal(state.urls.size,1);
  assert.ok(state.canvases.every(c=>c.width===0&&c.height===0));
  config.metadataHold=false;
  const retryErrors=await Promise.all([
    ()=>sampleSmartEditProject(p1,files),
    ()=>sampleColorProject50(p1,files),
    ()=>sampleEffectsProject(p1,files,{mode:'saliency'})
  ].map(start=>start().then(()=>null,e=>e)));
  const createdBeforeClose=state.created.length,maxBeforeClose=state.maxLive;
  // Finish cleanup first so the old-source negative control leaves no timers.
  old.readyState=1;old.networkState=1;old.dispatchEvent(new Event('loadedmetadata'));
  old.dispatchEvent(new Event('error'));old.dispatchEvent(new Event('emptied'));t.mock.timers.tick(10000);
  released(state);
  assert.equal(maxBeforeClose,1,'deferred old decoder must exclude a concurrent replacement');
  assert.equal(createdBeforeClose,1,'pending cleanup must not create another decoder or URL');
  assert.ok(retryErrors.every(e=>e instanceof Error&&/previous.*decoder.*clos/i.test(e.message)),
    'replacement jobs must be rejected while deferred opening is closing');
  const result=await sampleAutoEditProject(p1,files);
  assert.equal(result.length,1);assert.equal(state.maxLive,1);
  assert.deepEqual(state.revoked,['blob:synthetic/0','blob:synthetic/1']);released(state);
});

test('W82 metadata timeout retains the deferred close lock until the bounded cleanup timer',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const config={metadataHold:true,deferredOpening:true},state=fakeBrowser(t,config);
  const pending=sampleAutoEditProject(p1,files),rejected=assert.rejects(pending,/metadata timed out/);
  t.mock.timers.tick(AUTO_EDIT_SAMPLER_LIMITS.operationTimeoutMs);
  await rejected;
  const old=state.videos[0];assert.equal(state.live,1);assert.equal(state.revoked.length,0);
  config.metadataHold=false;
  await assert.rejects(sampleAutoEditProject(p1,files),/previous.*decoder.*clos/i);
  t.mock.timers.tick(9999);
  assert.equal(state.live,1);assert.equal(state.created.length,1);
  await assert.rejects(sampleAutoEditProject(p1,files),/previous.*decoder.*clos/i);
  t.mock.timers.tick(1);
  old.dispatchEvent(new Event('loadedmetadata'));old.dispatchEvent(new Event('error'));
  released(state);
  const result=await sampleAutoEditProject(p1,files);
  assert.equal(result.length,1);assert.equal(state.maxLive,1);
  assert.deepEqual(state.revoked,['blob:synthetic/0','blob:synthetic/1']);released(state);
});

test('W82 deferred error close is idempotent during reentrant events and cleanup exceptions',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const config={metadataHold:true,deferredOpening:true},state=fakeBrowser(t,config);
  const controller=new AbortController(),pending=sampleAutoEditProject(p1,files,{signal:controller.signal});
  const rejected=assert.rejects(pending,{name:'AbortError'});
  const old=state.videos[0];controller.abort();await rejected;
  config.metadataHold=false;
  const remove=old.removeEventListener.bind(old),load=old.load.bind(old);let nested;
  // A cleanup listener left attached by a throwing host removal must remain inert.
  old.removeEventListener=(name,...args)=>{if(name==='error')throw new Error('Synthetic remove failure');return remove(name,...args);};
  old.load=()=>{
    nested=sampleAutoEditProject(p1,files).then(()=>null,e=>e);
    old.dispatchEvent(new Event('error'));
    load();
    throw new Error('Synthetic load cleanup failure');
  };
  old.dispatchEvent(new Event('error'));
  assert.match((await nested)?.message??'',/previous.*decoder.*clos/i);
  old.dispatchEvent(new Event('error'));t.mock.timers.tick(10000);
  released(state);
  assert.equal(state.revoked.length,1);assert.equal(state.created.length,1);
  const result=await sampleAutoEditProject(p1,files);
  assert.equal(result.length,1);assert.equal(state.maxLive,1);
  assert.deepEqual(state.revoked,['blob:synthetic/0','blob:synthetic/1']);released(state);
});

test('cancellation during pending seek rejects without drawing or keeping the source',async t=>{
  const state=fakeBrowser(t,{seekHold:true}),controller=new AbortController(),pending=sampleAutoEditProject(p1,files,{signal:controller.signal});
  const rejected=assert.rejects(pending,{name:'AbortError'});
  await microtask();await microtask();
  assert.equal(state.seeks.length,1);controller.abort();await rejected;
  assert.equal(state.draws.length,0);released(state);
});

test('metadata, seek, canvas and draw failures reject instead of returning partial metrics',async t=>{
  const configs=[
    [{metadataError:true},/decode/],[{metadataMismatch:.001},/metadata/],
    [{seekError:true},/decode/],[{seekMismatch:.2},/seek/],[{dimensionsChange:true},/seek/],
    [{canvasUnavailable:true},/unavailable/],[{drawError:true},/draw failure/],[{transparent:true},/opaque/]
  ];
  for(const [config,error] of configs)await t.test(JSON.stringify(config),async child=>{
    const state=fakeBrowser(child,config);
    await assert.rejects(sampleAutoEditProject(mixed,files),error);
    released(state);assert.ok(state.created.length<=1);
  });
});

test('stale seeked event during pending seek is not mistaken for a ready frame',async t=>{
  const state=fakeBrowser(t,{staleSeeked:true});
  const result=await sampleAutoEditProject(p1,files);
  assert.equal(result.length,1);assert.equal(state.draws.length,state.seeks.length);released(state);
});

test('a loadeddata event without seeked fails closed on bounded operation timeout',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const state=fakeBrowser(t,{noSeeked:true,staleSeeked:true});
  const pending=sampleAutoEditProject(p1,files);
  const rejected=assert.rejects(pending,/frame seek timed out/);
  for(let i=0;i<6;i++)await microtask();
  assert.equal(state.seeks.length,1);assert.equal(state.draws.length,0);
  t.mock.timers.tick(AUTO_EDIT_SAMPLER_LIMITS.operationTimeoutMs);
  await rejected;released(state);
});

test('metadata wait has a bounded timeout, releases local URL and decoder',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const state=fakeBrowser(t,{metadataHold:true});
  const pending=sampleAutoEditProject(p1,files);
  const rejected=assert.rejects(pending,/metadata timed out/);
  t.mock.timers.tick(AUTO_EDIT_SAMPLER_LIMITS.operationTimeoutMs);
  await rejected;released(state);
});

test('progress callback failure releases resources and a subsequent empty job has no decoder',async t=>{
  const state=fakeBrowser(t);
  await assert.rejects(sampleAutoEditProject(p1,files,{onProgress({completed}){
    if(completed===2)throw new Error('Progress handler failed.');
  }}),/Progress handler failed/);
  released(state);
  const progress=[];
  assert.deepEqual(await sampleAutoEditProject({clips:[]},new Map(),{onProgress:p=>progress.push(p)}),[]);
  assert.deepEqual(progress,[{completed:0,total:0,clipId:null}]);released(state);
});

test('total job deadline still rejects when individual seeks succeed',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const state=fakeBrowser(t);
  await assert.rejects(sampleAutoEditProject(p1,files,{onProgress({completed}){
    if(completed)t.mock.timers.tick(30000);
  }}),/analysis timed out/);
  assert.ok(state.draws.length>0&&state.draws.length<autoEditSamplePlan(p1)[0].times.length);
  released(state);
});

test('source name truncation and empty MIME extension fallback match importer metadata',async t=>{
  const state=fakeBrowser(t);
  const file=new File([new Uint8Array(5)],'a'.repeat(205)+'.mp4');
  const source={...meta(file,'fallback',.3),type:'video/mp4'};
  metadata.set(file,source);t.after(()=>metadata.delete(file));
  const result=await sampleAutoEditProject(addClip(newProject(),source,'fallback-clip'),new Map([[source.id,file]]));
  assert.equal(result.length,1);assert.deepEqual(state.created,[file]);released(state);
});

test('W41 smart sampling uses the same bounded decoder and releases all pixel resources',async t=>{
 const state=fakeBrowser(t),result=await sampleSmartEditProject(mixed,files);
 assert.equal(state.maxLive,1);released(state);assert.ok(result.flatMap(a=>a.frames).every(f=>f.focus&&f.focus.x>=0&&f.focus.x<=1&&f.focus.confidence>=0&&f.focus.confidence<=1));
 assert.equal(JSON.stringify(result).includes('pixels'),false);
});

test('W42 optional native face detector samples local frames and releases resources',async t=>{
  const state=fakeBrowser(t),original=globalThis.FaceDetector;
  t.after(()=>{if(original===undefined)delete globalThis.FaceDetector;else globalThis.FaceDetector=original;});
  globalThis.FaceDetector=class {async detect(canvas){return [{boundingBox:{x:canvas.width*.2,y:canvas.height*.3,width:canvas.width*.2,height:canvas.height*.2}}];}};
  const [result]=await sampleEffectsProject(p1,files,{mode:'face',seed:{x:.3,y:.4,width:.25,height:.25}});
  assert.ok(result.observed>0);assert.ok(result.points.every(p=>Math.abs(p.x-.3)<1e-6&&Math.abs(p.y-.4)<1e-6));
  released(state);
});

test('W43 local foreground sampler creates bounded source-space mattes and releases all media',async t=>{
  const state=fakeBrowser(t,{subject:true});
  const [r]=await sampleEffectsProject(p1,files,{mode:'cutout',seed:{x:.5,y:.5,width:.25,height:.25}});
  assert.ok(r.cutout.frames.length>0&&r.cutout.frames.length<=32);assert.equal(r.observed,r.total);assert.equal(r.cutout.method,'seeded');
  released(state);
});

test('W44 neural sampler executes local weights, falls back when WebGPU is unavailable and releases media',async t=>{
  const state=fakeBrowser(t,{subject:true}),old=Object.getOwnPropertyDescriptor(globalThis,'navigator');
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{gpu:undefined}});t.after(()=>{if(old)Object.defineProperty(globalThis,'navigator',old);else delete globalThis.navigator;});
  const model={schema:'sarah-matte-network-v1',layers:[{channels:1,kernel:1,weights:[10,-10,0],bias:[0]}]};
  const [r]=await sampleEffectsProject(p1,files,{mode:'neural',model,gpu:true});
  assert.equal(r.backend,'CPU');assert.equal(r.cutout.method,'neural');assert.equal(r.cutout.width,128);assert.ok(r.cutout.frames.length<=16);
  const f=r.cutout.frames[0],i=Math.floor(r.cutout.height/2)*128+64;assert.equal(f.alpha.slice(i*2,i*2+2),'ff');assert.equal(f.alpha.slice(0,2),'00');
  released(state);
});

test('W45 temporal plate sampler reconstructs visible background from bounded local decoded frames',async t=>{
  const state=fakeBrowser(t,{subject:true}),width=16,height=8,alpha=Array.from({length:width*height},(_,i)=>i%width>=4&&i%width<12&&Math.floor(i/width)>=1&&Math.floor(i/width)<7?'ff':'00').join('');
  const p=setClipTools(p1,'c1',{mask:{...EFFECTS42_DEFAULT_MASK,mode:'cutout'},cutout:{width,height,method:'imported',frames:[{time:0,alpha}]}});
  const [plate]=await sampleEffectsProject(p,files,{mode:'plate'});assert.equal(plate.width,192);assert.ok(plate.coverage>0&&plate.coverage<1);assert.equal(plate.pixels[3],255);assert.equal(plate.pixels[(Math.floor(plate.height/2)*plate.width+96)*4+3],0);
  released(state);
});

test('W50 samples local source frames and releases decoder and URL on completion',async t=>{
  const state=fakeBrowser(t),progress=[];
  const [grade]=await sampleColorProject50(p1,files,true,{onProgress:p=>progress.push(p)});
  assert.ok(grade.scenes.length>=1);assert.equal(grade.scenes[0].time,p1.clips[0].start);
  assert.equal(state.live,0);assert.equal(state.created.length,state.revoked.length);
  assert.ok(progress.length>1);assert.equal(progress.at(-1).completed,progress.at(-1).total);
});

test('W80 unavailable first native frame re-seeks once, never reports fake black footage',async t=>{
 const state=fakeBrowser(t,{blankFirst:true});
 const result=await sampleAutoEditProject(p1,files);
 const times=autoEditSamplePlan(p1)[0].times;
 assert.equal(state.draws.length,times.length+1);
 assert.deepEqual(state.seeks.slice(0,3),[times[0],(times[0]+source1.duration)/2,times[0]]);
 assert.equal(result[0].frames.length,times.length);assert.ok(result[0].frames.every(f=>f.meanLuma>0));released(state);
});

test('W81 muted recovery preserves sample tolerance, pauses and releases the decoder',async t=>{
 const state=fakeBrowser(t,{mutedPrime:true});
 const result=await sampleAutoEditProject(p1,files);
 assert.equal(result[0].frames.length,autoEditSamplePlan(p1)[0].times.length);
 assert.ok(state.videos.every(v=>v['data-video-analysis-decoder']===''&&v.paused));released(state);
});
test('W81 muted recovery cannot substitute a later frame outside sample tolerance',async t=>{
 const state=fakeBrowser(t,{mutedPrime:true,primeDrift:.2});
 await assert.rejects(sampleAutoEditProject(p1,files),/opaque or visible frame/);released(state);
});

test('W83 waits for final finite decoder metadata and accepts only sub-millisecond rounding',async t=>{
 const state=fakeBrowser(t,{transientMetadata:true,metadataMismatch:.0001});
 const result=await sampleAutoEditProject(p1,files);
 assert.equal(result.length,1);assert.equal(result[0].frames.length,autoEditSamplePlan(p1)[0].times.length);
 assert.deepEqual(state.seeks,autoEditSamplePlan(p1)[0].times);released(state);
});

test('a completed seek retaining the previous clock retries the exact target once before sampling',async t=>{
 const state=fakeBrowser(t,{staleClockAt:1}),times=autoEditSamplePlan(p1)[0].times;
 const [result]=await sampleAutoEditProject(p1,files);
 assert.deepEqual(state.seeks,[times[0],...times]);assert.deepEqual(state.draws.map(x=>x.time),times);
 assert.deepEqual(result.frames.map(x=>x.time),times);released(state);
});
test('a stale clock during a blank-frame recovery retries the alternate seek and samples only the original target',async t=>{
 const state=fakeBrowser(t,{blankFirst:true,staleClockAt:2}),times=autoEditSamplePlan(p1)[0].times;
 const alternate=(times[0]+source1.duration)/2;
 const [result]=await sampleAutoEditProject(p1,files);
 assert.deepEqual(state.seeks,[times[0],alternate,alternate,...times]);
 assert.deepEqual(result.frames.map(x=>x.time),times);
 assert.ok(result.frames.every(f=>f.meanLuma>0));released(state);
});
test('persistent wrong seek clocks still reject after two attempts without progress or drawing',async t=>{
 const state=fakeBrowser(t,{seekMismatch:.2}),progress=[];
 await assert.rejects(sampleAutoEditProject(p1,files,{onProgress:p=>progress.push(p)}),/seek did not reach/);
 const target=autoEditSamplePlan(p1)[0].times[0];
 assert.deepEqual(state.seeks,[target,target]);assert.equal(state.draws.length,0);
 assert.equal(progress.length,1);released(state);
});


test('Auto Edit uses visible native surfaces at initial exact seek without an unnecessary alternate scene seek',async t=>{
 const state=fakeBrowser(t,{nativeSurface:true}),times=autoEditSamplePlan(p1)[0].times;
 const [result]=await sampleAutoEditProject(p1,files);
 assert.deepEqual(state.seeks,times);
 assert.deepEqual(result.frames.map(f=>f.time),times);
 assert.equal(state.nativeFrames,times.length);assert.equal(state.closedFrames,times.length);
 assert.ok(result.frames.filter(f=>f.time<2).every(f=>f.meanLuma>0));
 assert.ok(result.frames.filter(f=>f.time>=2).every(f=>f.meanLuma===0));
 released(state);
});
test('unavailable initial native surface retains bounded exact-target recovery and closes both frames',async t=>{
 const state=fakeBrowser(t,{nativeSurface:true,nativeUnavailableFirst:true}),times=autoEditSamplePlan(p1)[0].times;
 const [result]=await sampleAutoEditProject(p1,files);
 assert.deepEqual(state.seeks,[times[0],(times[0]+source1.duration)/2,...times]);
 assert.deepEqual(result.frames.map(f=>f.time),times);
 assert.equal(state.nativeFrames,times.length+1);assert.equal(state.closedFrames,times.length+1);
 released(state);
});
