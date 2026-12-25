// Fixed local dedicated worker. Only bounded owned SDR frame pixels and grade
// settings cross the worker boundary. No uploads, URLs, imports of user media,
// rendering or export. Tested independently of a browser through the handler.
import {applyAdvancedGrade,normalizeAdvancedGrade} from './video-grade-advanced.mjs';
import {readPreviewRecord,validatePreviewId,validatePreviewFrame} from './video-grade-preview.mjs';
export function handleGradeWorkerMessage(message){
  const request=readPreviewRecord(message,['kind','id','width','height','grade','pixels']);
  if(request.kind!=='grade')throw new Error('Invalid advanced grade preview request.');
  const id=validatePreviewId(request.id),grade=normalizeAdvancedGrade(request.grade);
  const {width,height}=request,pixels=validatePreviewFrame(request.pixels,width,height,true);
  applyAdvancedGrade(pixels,width,height,grade);
  return {kind:'result',id,width,height,pixels};
}
// The pure handler is importable for regression tests. Only worker context
// installs transport callbacks, never a regular page or Node main thread.
if(typeof WorkerGlobalScope==='function'&&globalThis instanceof WorkerGlobalScope&&typeof globalThis.postMessage==='function'){
  globalThis.addEventListener('message',event=>{
    try{
      const result=handleGradeWorkerMessage(event.data);
      globalThis.postMessage(result,[result.pixels.buffer]);
    }catch{
      // Invalid requests are terminal at the client. Echo only a validated id,
      // or 0 (invalid response id), not an untrusted error message or pixels.
      let id=0;try{id=validatePreviewId(Object.getOwnPropertyDescriptor(event.data,'id')?.value);}catch{/* invalid */}
      globalThis.postMessage({kind:'error',id});
    }
  });
}
