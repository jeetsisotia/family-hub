import test from 'node:test';
import assert from 'node:assert/strict';
import {Worker as NodeWorker} from 'node:worker_threads';
import {applyAdvancedGrade,normalizeAdvancedGrade} from '../../web/video-grade-advanced.mjs';
import {ADVANCED_GRADE_PREVIEW_LIMITS,createAdvancedGradePreview} from '../../web/video-grade-preview.mjs';
import {handleGradeWorkerMessage} from '../../web/video-grade-worker.mjs';

const frame=()=>new Uint8ClampedArray([200,40,40,255,126,110,70,127,55,60,66,0,45,150,55,255]);
const grade=Object.freeze({redHue:34,orangeSaturation:-12,skinGlow:23,noiseReduction:30,clarity:25});
const expected=()=>applyAdvancedGrade(frame(),2,2,grade);
const req=(p=frame())=>({kind:'grade',id:1,width:2,height:2,grade:normalizeAdvancedGrade(grade),pixels:p});
function fakeWorkers(){
  const instances=[];
  class FakeWorker{
    constructor(url,config){this.url=url;this.config=config;this.listeners=new Map();this.messages=[];this.terminated=false;instances.push(this);}
    addEventListener(type,fn){const listeners=this.listeners.get(type)??new Set();listeners.add(fn);this.listeners.set(type,listeners);}
    removeEventListener(type,fn){this.listeners.get(type)?.delete(fn);}
    terminate(){this.terminated=true;}
    postMessage(data,transfers){
      assert.deepEqual(transfers,[data.pixels.buffer]);
      const moved=structuredClone(data,{transfer:transfers});
      assert.equal(data.pixels.byteLength,0,'only adapter copy should detach');
      this.messages.push(moved);
    }
    emit(type,event){for(const fn of [...(this.listeners.get(type)??[])])fn(event);}
    respond(){const result=handleGradeWorkerMessage(this.messages.at(-1));this.emit('message',{data:structuredClone(result,{transfer:[result.pixels.buffer]})});}
  }
  return {FakeWorker,instances};
}
function local(options={}){const {FakeWorker,instances}=fakeWorkers();return {adapter:createAdvancedGradePreview({WorkerClass:FakeWorker,...options}),instances};}

test('pure worker handler matches existing advanced grade, validates and returns owned pixels',()=>{
  const input=frame(),result=handleGradeWorkerMessage(req(input));
  assert.equal(result.kind,'result');assert.equal(result.id,1);assert.equal(result.pixels.buffer,input.buffer);
  assert.deepEqual(result.pixels,expected());
  assert.deepEqual([...result.pixels.subarray(8,12)],[55,60,66,0]);
  for(const invalid of [null,{...req(),kind:'result'},{...req(),id:0},{...req(),id:1.3},{...req(),width:3},{...req(),grade:{unknown:5}},
    {...req(),pixels:new Uint8ClampedArray(new ArrayBuffer(20),0,16)},{...req(),pixels:new Uint8ClampedArray(new SharedArrayBuffer(16))},{...req(),url:'https://example.invalid'}])
    assert.throws(()=>handleGradeWorkerMessage(invalid));
  const signal=Object.defineProperty(req(),'grade',{enumerable:true,get(){assert.fail('getter invoked');}});
  assert.throws(()=>handleGradeWorkerMessage(signal));
});

test('fixed local module URL, transfer copy, subview only, worker reuse and monotonically increasing request ids',async()=>{
  const {adapter,instances}=local();assert.equal(adapter.busy,false);
  try{
    const larger=new Uint8ClampedArray(24);larger.fill(99);larger.set(frame(),4);const original=larger.slice(),view=larger.subarray(4,20);
    const pending=adapter.process(view,2,2,grade);assert.equal(adapter.busy,true);assert.equal(instances.length,1);
    const w=instances[0];assert.equal(w.url.href,new URL('../../web/video-grade-worker.mjs',import.meta.url).href);assert.deepEqual(w.config,{type:'module'});
    assert.equal(w.messages[0].id,1);assert.equal(w.messages[0].pixels.byteOffset,0);assert.equal(w.messages[0].pixels.buffer.byteLength,16);
    assert.deepEqual(larger,original); // input backing store untouched and still live
    w.respond();assert.deepEqual(await pending,expected());assert.deepEqual(larger,original);assert.equal(adapter.busy,false);
    const second=adapter.process(frame(),2,2,{});assert.equal(instances.length,1);assert.equal(w.messages[1].id,2);
    w.respond();assert.deepEqual(await second,frame());
  }finally{adapter.dispose();}
  assert.equal(instances[0].terminated,true);
  for(const set of instances[0].listeners.values())assert.equal(set.size,0);
});

test('owner may mutate source after submission without changing worker snapshot',async()=>{
  const {adapter,instances}=local();try{
    const input=frame(),pending=adapter.process(input,2,2,grade);input.fill(77);
    const w=instances[0];w.respond();assert.deepEqual(await pending,expected());assert.ok(input.every(v=>v===77));
  }finally{adapter.dispose();}
});

test('one in-flight job: no queue, no transfer while busy, and descriptor reentrancy rejected',async()=>{
  const {adapter,instances}=local();try{
    let nested;
    const tricky=new Proxy({...grade},{ownKeys(target){nested=adapter.process(frame(),2,2,{});nested.catch(()=>{});return Reflect.ownKeys(target);}});
    const first=adapter.process(frame(),2,2,tricky);await assert.rejects(nested,/busy/);
    const another=frame();await assert.rejects(adapter.process(another,2,2,{}),/busy/);
    assert.deepEqual(another,frame());assert.equal(instances[0].messages.length,1);
    instances[0].respond();await first;assert.equal(adapter.busy,false);
  }finally{adapter.dispose();}
});

test('cancel/abort terminate outstanding work, detach listeners, and old worker callbacks cannot poison recovery',async()=>{
  const {adapter,instances}=local();try{
    const controller=new AbortController(),pending=adapter.process(frame(),2,2,grade,{signal:controller.signal});
    const old=instances[0],oldCallback=[...old.listeners.get('message')][0],lateData=handleGradeWorkerMessage(old.messages.at(-1));
    controller.abort();await assert.rejects(pending,{name:'AbortError'});assert.equal(old.terminated,true);assert.equal(adapter.busy,false);
    for(const set of old.listeners.values())assert.equal(set.size,0);
    const second=adapter.process(frame(),2,2,grade),next=instances[1];assert.equal(next.messages[0].id,2);
    oldCallback({data:lateData});assert.equal(adapter.busy,true);assert.equal(next.terminated,false);
    next.respond();assert.deepEqual(await second,expected());
    const third=adapter.process(frame(),2,2,grade);adapter.cancel();await assert.rejects(third,{name:'AbortError'});assert.equal(next.terminated,true);
    adapter.cancel();assert.equal(adapter.busy,false);
  }finally{adapter.dispose();}
});

test('intrinsic aborted status wins even if earlier abort listener stops propagation',async()=>{
  for(const terminal of ['result','error','timeout']){
    const {adapter,instances}=local({timeoutMs:20});
    try{
      const controller=new AbortController();let stopped=0;
      controller.signal.addEventListener('abort',event=>{stopped++;event.stopImmediatePropagation();});
      const pending=adapter.process(frame(),2,2,grade,{signal:controller.signal});
      const checked=assert.rejects(pending,{name:'AbortError'}),w=instances[0];
      controller.abort();assert.equal(stopped,1);assert.equal(controller.signal.aborted,true);
      assert.equal(adapter.busy,true,'our abort callback was not invoked');
      if(terminal==='result')w.respond();else if(terminal==='error')w.emit('error',{});
      await checked;assert.equal(w.terminated,true);assert.equal(adapter.busy,false);
      for(const listeners of w.listeners.values())assert.equal(listeners.size,0);
      const recovered=adapter.process(frame(),2,2,grade);instances[1].respond();assert.deepEqual(await recovered,expected());
    }finally{adapter.dispose();}
  }
});

test('pre-aborted/invalid signal never creates worker; cancellation during preparation is honoured',async()=>{
  const {adapter,instances}=local();try{
    const controller=new AbortController();controller.abort();
    await assert.rejects(adapter.process(frame(),2,2,{}, {signal:controller.signal}),{name:'AbortError'});
    await assert.rejects(adapter.process(frame(),2,2,{}, {signal:{aborted:false}}),/signal/);
    await assert.rejects(adapter.process(frame(),2,2,{}, {url:'https://example.invalid'}),/Invalid/);
    const tricky=new Proxy({redHue:1},{ownKeys(t){adapter.cancel();return Reflect.ownKeys(t);}});
    await assert.rejects(adapter.process(frame(),2,2,tricky),{name:'AbortError'});
    assert.equal(instances.length,0);assert.equal(adapter.busy,false);
  }finally{adapter.dispose();}
});

test('malformed, stale, oversized/wrong typed or mismatched responses fail closed and recovery uses new worker',async()=>{
  const {adapter,instances}=local();try{
    const corruptions=[
      data=>({...data,id:data.id-1}),data=>({...data,kind:'unknown'}),data=>({...data,width:3}),data=>({...data,pixels:new Uint8Array(16)}),
      data=>({...data,pixels:new Uint8ClampedArray(new ArrayBuffer(20),0,16)}),data=>({...data,pixels:new Uint8ClampedArray(new ArrayBuffer(20),4,16)}),
      data=>({...data,pixels:new Uint8ClampedArray(new SharedArrayBuffer(16))}),data=>({...data,pixels:new Uint8ClampedArray(20)}),
      data=>({...data,extraneous:true}),data=>Object.defineProperty({...data},'pixels',{enumerable:true,get(){assert.fail('getter invoked');}}),
      data=>({kind:'error',id:data.id-1}),data=>null];
    for(const corrupt of corruptions){
      const pending=adapter.process(frame(),2,2,grade),w=instances.at(-1),req=w.messages.at(-1);
      w.emit('message',{data:corrupt(handleGradeWorkerMessage(req))});await assert.rejects(pending,/Invalid advanced grade preview message/);
      assert.equal(w.terminated,true);assert.equal(adapter.busy,false);
    }
    const pending=adapter.process(frame(),2,2,grade);instances.at(-1).respond();assert.deepEqual(await pending,expected());
  }finally{adapter.dispose();}
});

test('unexpected worker errors, messageerror, valid worker failure and idle duplicate response terminate worker',async()=>{
  const {adapter,instances}=local();try{
    for(const action of ['error','messageerror','failure']){
      const pending=adapter.process(frame(),2,2,grade),w=instances.at(-1);
      if(action==='failure')w.emit('message',{data:{kind:'error',id:w.messages.at(-1).id}});else w.emit(action,{});
      await assert.rejects(pending,/worker failed/);assert.equal(w.terminated,true);
    }
    const pending=adapter.process(frame(),2,2,{}),w=instances.at(-1);w.respond();await pending;
    w.emit('message',{data:{kind:'error',id:w.messages.at(-1).id}});assert.equal(w.terminated,true);
    const recovered=adapter.process(frame(),2,2,{});instances.at(-1).respond();assert.deepEqual(await recovered,frame());
  }finally{adapter.dispose();}
});

test('timeout closes worker with no result, releases pending slot and permits another job',async()=>{
  const {adapter,instances}=local({timeoutMs:20});try{
    await assert.rejects(adapter.process(frame(),2,2,grade),/timed out/);assert.equal(instances[0].terminated,true);assert.equal(adapter.busy,false);
    const pending=adapter.process(frame(),2,2,grade);instances[1].respond();assert.deepEqual(await pending,expected());
  }finally{adapter.dispose();}
});

test('unsupported/throwing Worker and post failures reject, never process caller data on main thread',async()=>{
  assert.throws(()=>createAdvancedGradePreview({WorkerClass:null}),/unavailable/);
  for(const timeoutMs of [0,NaN,1.5,5001])assert.throws(()=>createAdvancedGradePreview({WorkerClass:function(){},timeoutMs}),/timeout/);
  class Broken{constructor(){throw new Error('no worker');}}
  const a=createAdvancedGradePreview({WorkerClass:Broken});const input=frame();
  await assert.rejects(a.process(input,2,2,grade),/unavailable/);assert.deepEqual(input,frame());assert.equal(a.busy,false);a.dispose();
  const {FakeWorker,instances}=fakeWorkers();class BrokenPost extends FakeWorker{postMessage(){throw new Error('send failed');}}
  const b=createAdvancedGradePreview({WorkerClass:BrokenPost});await assert.rejects(b.process(input,2,2,grade),/worker failed/);
  assert.equal(instances[0].terminated,true);assert.deepEqual(input,frame());b.dispose();
});

test('dispose cancels, clears listeners, is idempotent and disallows future processing',async()=>{
  const {adapter,instances}=local();const pending=adapter.process(frame(),2,2,grade);
  adapter.dispose();await assert.rejects(pending,{name:'AbortError'});adapter.dispose();
  assert.equal(instances[0].terminated,true);assert.equal(adapter.busy,false);
  await assert.rejects(adapter.process(frame(),2,2,grade),/disposed/);
});

test('validate bounds and grade before allocating or creating worker; allow max budget and portrait shape',async()=>{
  const {adapter,instances}=local();try{
    for(const [pixels,w,h] of [[frame(),0,2],[frame(),1.5,2],[frame(),2,3],[new Uint8Array(16),2,2],[new Uint8ClampedArray(321*180*4),321,180],
      [new Uint8ClampedArray(320*181*4),320,181],[new Uint8ClampedArray(new SharedArrayBuffer(16)),2,2]])
      await assert.rejects(adapter.process(pixels,w,h,grade),/bounded|local/);
    await assert.rejects(adapter.process(frame(),2,2,{skinGlow:-1}),/Invalid advanced grade/);
    assert.equal(instances.length,0);
    const {maxPixels}=ADVANCED_GRADE_PREVIEW_LIMITS;
    const max=new Uint8ClampedArray(maxPixels*4),pending=adapter.process(max,180,320,{});instances[0].respond();
    assert.deepEqual(await pending,max);
  }finally{adapter.dispose();}
});

// Real Node worker thread invokes the exact exported worker handler and uses
// actual transferable ArrayBuffers. This is not an actual browser Worker or
// evidence of browser runtime/presentation performance.
test('real Node worker_threads transport with exact handler gives bit-identical output and preserves caller bytes',async()=>{
  const url=new URL('../../web/video-grade-worker.mjs',import.meta.url);
  const source=`import {parentPort} from 'node:worker_threads';import {handleGradeWorkerMessage} from ${JSON.stringify(url.href)};parentPort.on('message',request=>{try{const result=handleGradeWorkerMessage(request);parentPort.postMessage(result,[result.pixels.buffer]);}catch{parentPort.postMessage({kind:'error',id:request?.id??0});}});`;
  class NodeBridge{
    constructor(actual,options){assert.equal(actual.href,url.href);assert.deepEqual(options,{type:'module'});this.thread=new NodeWorker(new URL('data:text/javascript,'+encodeURIComponent(source)),{type:'module'});this.wrapped=new Map();}
    addEventListener(type,fn){const wrapper=type==='message'?data=>fn({data}):fn;this.wrapped.set(fn,wrapper);this.thread.on(type,wrapper);}
    removeEventListener(type,fn){const wrapper=this.wrapped.get(fn);if(wrapper)this.thread.off(type,wrapper);this.wrapped.delete(fn);}
    postMessage(data,transfer){this.thread.postMessage(data,transfer);}
    terminate(){void this.thread.terminate();}
  }
  const adapter=createAdvancedGradePreview({WorkerClass:NodeBridge});try{
    const original=frame(),before=original.slice(),result=await adapter.process(original,2,2,grade);
    assert.deepEqual(result,expected());assert.deepEqual(original,before);assert.notEqual(result.buffer,original.buffer);
    assert.deepEqual(await adapter.process(original,2,2,{}),before);assert.equal(adapter.busy,false);
  }finally{adapter.dispose();}
});
