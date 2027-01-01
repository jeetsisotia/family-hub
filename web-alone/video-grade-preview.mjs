// Bounded local advanced-grade preview transport. The caller supplies a
// downscaled, decoded SDR working frame; no file, media URL or source data is
// sent to a server. No main-thread grading fallback. Browser/device latency
// and presentation quality are not established by this module.
import {normalizeAdvancedGrade} from './video-grade-advanced.mjs';
export const ADVANCED_GRADE_PREVIEW_LIMITS=Object.freeze({maxEdge:320,maxPixels:320*180,timeoutMs:5000});
const typedProto=Object.getPrototypeOf(Uint8ClampedArray.prototype);
const typedName=Object.getOwnPropertyDescriptor(typedProto,Symbol.toStringTag).get;
const typedLength=Object.getOwnPropertyDescriptor(typedProto,'length').get;
const typedBuffer=Object.getOwnPropertyDescriptor(typedProto,'buffer').get;
const typedOffset=Object.getOwnPropertyDescriptor(typedProto,'byteOffset').get;
const ordinaryBufferLength=Object.getOwnPropertyDescriptor(ArrayBuffer.prototype,'byteLength').get;
function invalid(){return new Error('Invalid advanced grade preview message.');}
export function readPreviewRecord(value,keys){
  if(!value||typeof value!=='object'||![Object.prototype,null].includes(Object.getPrototypeOf(value)))throw invalid();
  const own=Reflect.ownKeys(value);
  if(own.length!==keys.length||own.some(k=>!keys.includes(k)))throw invalid();
  const record={};
  for(const key of keys){
    const d=Object.getOwnPropertyDescriptor(value,key);
    if(!d||!d.enumerable||!Object.hasOwn(d,'value'))throw invalid();
    record[key]=d.value;
  }
  return record;
}
export function validatePreviewId(id){if(!Number.isSafeInteger(id)||id<1)throw invalid();return id;}
// For a transferred protocol buffer, require an exact, tight backing store.
// New view removes any custom properties and does not allocate another frame.
// For caller input, a subview is permitted: process() copies only its pixels.
export function validatePreviewFrame(pixels,width,height,tight=false){
  const {maxEdge,maxPixels}=ADVANCED_GRADE_PREVIEW_LIMITS;
  if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width>maxEdge||height>maxEdge||width*height>maxPixels||
    !ArrayBuffer.isView(pixels)||typedName.call(pixels)!=='Uint8ClampedArray'||typedLength.call(pixels)!==width*height*4)
    throw new Error('Advanced grade preview requires a bounded SDR RGBA frame.');
  const buffer=typedBuffer.call(pixels),offset=typedOffset.call(pixels);
  let size;try{size=ordinaryBufferLength.call(buffer);}catch{throw new Error('Advanced grade preview requires a local RGBA buffer.');}
  if(tight&&(offset!==0||size!==width*height*4))throw invalid();
  return new Uint8ClampedArray(buffer,offset,width*height*4);
}
const abortError=()=>new DOMException('Advanced grade preview cancelled.','AbortError');
const unavailable=()=>new Error('Advanced grade worker unavailable.');
const failure=()=>new Error('Advanced grade worker failed.');
function aborted(signal){
  if(signal===undefined)return false;
  if(typeof AbortSignal!=='function')throw new Error('Invalid preview cancellation signal.');
  try{return Object.getOwnPropertyDescriptor(AbortSignal.prototype,'aborted').get.call(signal);}
  catch{throw new Error('Invalid preview cancellation signal.');}
}
function addAbort(signal,handler){if(signal!==undefined)EventTarget.prototype.addEventListener.call(signal,'abort',handler,{once:true});}
function removeAbort(signal,handler){if(signal!==undefined)EventTarget.prototype.removeEventListener.call(signal,'abort',handler);}

// WorkerClass injection and shorter timeout are for deterministic local tests.
// The script URL and module type cannot be supplied or changed by a request.
export function createAdvancedGradePreview({WorkerClass=globalThis.Worker,timeoutMs=ADVANCED_GRADE_PREVIEW_LIMITS.timeoutMs}={}){
  if(typeof WorkerClass!=='function')throw unavailable();
  if(!Number.isInteger(timeoutMs)||timeoutMs<1||timeoutMs>ADVANCED_GRADE_PREVIEW_LIMITS.timeoutMs)
    throw new Error('Invalid advanced grade preview timeout.');
  let worker=null,listeners=null,active=null,disposed=false,sequence=0,starting=false,startCancelled=false;
  function closeWorker(){
    const w=worker,registered=listeners;worker=listeners=null;
    if(!w)return;
    for(const [type,fn] of registered??[])try{w.removeEventListener(type,fn);}catch{/* do not retain faulty worker */}
    try{w.terminate();}catch{/* stale callbacks still rejected by instance guard */}
  }
  function finish(job,error,result,close=false){
    if(active!==job)return;
    // Another AbortSignal listener can stop propagation of the abort event.
    // The intrinsic state is authoritative at every terminal path, including
    // a result, timeout or worker error; never fulfill an aborted request.
    if(aborted(job.signal)){error=abortError();result=undefined;close=true;}
    active=null;clearTimeout(job.timer);removeAbort(job.signal,job.abort);
    if(close)closeWorker();
    if(error)job.reject(error);else job.resolve(result);
  }
  function receive(instance,event){
    if(worker!==instance)return;
    const job=active;
    if(!job){closeWorker();return;}
    if(aborted(job.signal)){finish(job,abortError(),undefined,true);return;}
    try{
      const data=event.data;
      // A valid error is also terminal. No remote/worker-supplied error text
      // is surfaced. An unknown kind, id, size or shape fails closed.
      if(data&&Object.getOwnPropertyDescriptor(data,'kind')?.value==='error'){
        const error=readPreviewRecord(data,['kind','id']);
        if(error.kind!=='error'||validatePreviewId(error.id)!==job.id)throw invalid();
        finish(job,failure(),undefined,true);return;
      }
      const result=readPreviewRecord(data,['kind','id','width','height','pixels']);
      if(result.kind!=='result'||validatePreviewId(result.id)!==job.id||result.width!==job.width||result.height!==job.height)throw invalid();
      const pixels=validatePreviewFrame(result.pixels,result.width,result.height,true);
      finish(job,null,pixels);
    }catch(error){finish(job,invalid(),undefined,true);}
  }
  function ensureWorker(){
    if(worker)return worker;
    let w;
    try{
      w=new WorkerClass(new URL('./video-grade-worker.mjs',import.meta.url),{type:'module'});
      worker=w;
      const bad=()=>{if(worker!==w)return;active?finish(active,failure(),undefined,true):closeWorker();};
      listeners=[['message',event=>receive(w,event)],['error',bad],['messageerror',bad]];
      for(const [type,fn] of listeners)w.addEventListener(type,fn);
      return w;
    }catch{closeWorker();throw unavailable();}
  }
  async function process(pixels,width,height,grade={}, options={}){
    if(disposed)throw new Error('Advanced grade preview disposed.');
    if(active||starting)throw new Error('Advanced grade preview busy.');
    // Reserve before validating caller data: descriptor traps in a malformed
    // object must not be able to start a second job during preparation.
    starting=true;startCancelled=false;
    try{
      if(!options||typeof options!=='object'||![Object.prototype,null].includes(Object.getPrototypeOf(options)))throw invalid();
      const keys=Reflect.ownKeys(options);
      if(keys.some(k=>k!=='signal'))throw invalid();
      const signal=keys.length?readPreviewRecord(options,['signal']).signal:undefined;
      if(aborted(signal))throw abortError();
      const values=normalizeAdvancedGrade(grade),frame=validatePreviewFrame(pixels,width,height);
      if(disposed||startCancelled)throw abortError();
      if(sequence===Number.MAX_SAFE_INTEGER)throw new Error('Advanced grade preview request limit reached.');
      const copy=new Uint8ClampedArray(frame); // only bounded caller subview; never transfer original
      const id=++sequence,w=ensureWorker();
      if(disposed||startCancelled||aborted(signal)){closeWorker();throw abortError();}
      return new Promise((resolve,reject)=>{
        const job={id,width,height,signal,resolve,reject,timer:null,abort:null};
        job.abort=()=>finish(job,abortError(),undefined,true);
        active=job;
        try{
          addAbort(signal,job.abort);
          job.timer=setTimeout(()=>finish(job,new Error('Advanced grade preview timed out.'),undefined,true),timeoutMs);
          if(aborted(signal)){job.abort();return;}
          w.postMessage({kind:'grade',id,width,height,grade:values,pixels:copy},[typedBuffer.call(copy)]);
        }catch{finish(job,failure(),undefined,true);}
      });
    }finally{starting=false;startCancelled=false;}
  }
  function cancel(){if(starting)startCancelled=true;if(active)finish(active,abortError(),undefined,true);}
  function dispose(){if(disposed)return;disposed=true;cancel();closeWorker();}
  return Object.freeze({process,cancel,dispose,get busy(){return active!==null||starting;}});
}
