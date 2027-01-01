// W54: temporary origin-private disk spool. No data leaves this origin.
// An exclusive Web Lock protects the file until its verified download is discarded.
export const EXPORT54_STORAGE=Object.freeze({bytes:1024*1024*1024,pendingBytes:8*1024*1024,pendingChunks:32});
const LOCK='sarah-video-export54',DIRECTORY='sarah-video-export54',FILENAME='recording.tmp';
const cancelled=()=>new DOMException('Export cancelled.','AbortError');
const check=signal=>{if(signal?.aborted)throw cancelled();};
// A browser can expose OPFS yet reject it at runtime in a private or
// temporary window. Report the failed operation and a safe next step instead
// of showing an opaque native "unknown transient reason". Never publish a
// partial output or change the selected export format/size on this path.
function storageFailure102(stage,error,signal){
  if(signal?.aborted)return cancelled();
  const remedy=error?.name==='QuotaExceededError'?'Free browser storage or lower the bitrate and retry.':'Try a normal browser window (not Private Browsing), or for projects up to 60 seconds choose Real-time with audio.';
  return new Error('Local export storage '+stage+' failed. No file was saved. '+remedy,{cause:error});
}
export function waitForStorage54(promise,signal,ms=15000){
  return new Promise((resolve,reject)=>{
    let done=false,timer;
    const finish=(error,value)=>{if(done)return;done=true;clearTimeout(timer);signal?.removeEventListener('abort',abort);error?reject(error):resolve(value);};
    const abort=()=>finish(cancelled());
    timer=setTimeout(()=>finish(new Error('Local export storage timed out. No file was saved.')),ms);
    signal?.addEventListener('abort',abort,{once:true});
    Promise.resolve(promise).then(v=>finish(null,v),finish);
    if(signal?.aborted)abort();
  });
}
export function diskExportSupported54(nav=globalThis.navigator){
  return typeof nav?.storage?.getDirectory==='function'&&typeof nav?.locks?.request==='function';
}
// Serialize asynchronous writes; don't silently stall the recorder or accumulate
// unbounded blobs in the event queue when the storage device is too slow.
export class ChunkSpool54{
  constructor({writer,handle,cleanup,limit,onError=()=>{}}){
    if(!Number.isSafeInteger(limit)||limit<1||limit>EXPORT54_STORAGE.bytes)throw new Error('Invalid disk export budget.');
    this.writer=writer;this.handle=handle;this.cleanup=cleanup;this.limit=limit;this.onError=onError;
    this.total=0;this.pendingBytes=0;this.pendingChunks=0;this.tail=Promise.resolve();this.state='open';this.failure=null;
  }
  append(blob){
    if(this.failure)throw this.failure;
    if(this.state!=='open')throw new Error('Disk export is no longer recording.');
    if(!Number.isSafeInteger(blob?.size)||blob.size<0)throw new Error('Invalid encoded chunk.');
    if(!blob.size)return;
    if(blob.size>this.limit-this.total)throw new Error('Disk export exceeded its 256 MiB limit. No file was saved.');
    if(blob.size>EXPORT54_STORAGE.pendingBytes-this.pendingBytes||this.pendingChunks>=EXPORT54_STORAGE.pendingChunks)
      throw new Error('Local storage could not keep up with recording. Lower the bitrate and retry.');
    this.total+=blob.size;this.pendingBytes+=blob.size;this.pendingChunks++;
    this.tail=this.tail.then(async()=>{
      if(this.state==='disposed'||this.failure)return;
      await this.writer.write(blob);
    }).catch(error=>{
      if(this.state==='disposed')return;
      this.failure=storageFailure102('write',error);
      try{this.onError(this.failure);}catch{}
    }).finally(()=>{this.pendingBytes-=blob.size;this.pendingChunks--;});
  }
  async finish(type,signal){
    if(this.state!=='open')throw new Error('Disk export is no longer recording.');
    this.state='finishing';await waitForStorage54(this.tail,signal);check(signal);
    if(this.failure)throw this.failure;if(this.state!=='finishing'||!this.total)throw new Error('Empty or cancelled disk export.');
    // A close in progress must settle before deleting its temporary file.
    this.closing=Promise.resolve().then(()=>this.writer.close()).catch(error=>{throw storageFailure102('close',error,signal);});
    await waitForStorage54(this.closing,signal);check(signal);
    if(this.state!=='finishing')throw cancelled();
    const reading=Promise.resolve().then(()=>this.handle.getFile()).catch(error=>{throw storageFailure102('read',error,signal);});
    const file=await waitForStorage54(reading,signal);check(signal);
    if(this.state!=='finishing'||file.size!==this.total)throw new Error('Incomplete disk export. No file was saved.');
    this.state='finished';return file.slice(0,file.size,type);
  }
  dispose(){
    if(this.disposal)return this.disposal;
    const prior=this.state;this.state='disposed';
    this.disposal=(async()=>{
      try{
        if(this.closing)await this.closing.catch(()=>{});
        else if(prior!=='finished')await Promise.resolve().then(()=>this.writer.abort()).catch(()=>{});
        await this.tail;
      }finally{await this.cleanup();}
    })();
    return this.disposal;
  }
}
export async function openDiskExport54({limit,signal,onError,need=0,nav=globalThis.navigator}={}){
  check(signal);if(!diskExportSupported54(nav))throw new Error('Disk-backed export requires local private storage and Web Locks.');
  if(!Number.isSafeInteger(limit)||limit<1||limit>EXPORT54_STORAGE.bytes)throw new Error('Invalid disk export budget.');
  // W142: said before minutes of work, not after. A browser that does not tell its space goes on.
  const room=need>0?await waitForStorage54(Promise.resolve(nav.storage.estimate?.()).catch(()=>null),signal,5000).catch(e=>{check(signal);return null;}):null,free=room&&Number.isFinite(room.quota)&&Number.isFinite(room.usage)?room.quota-room.usage:Infinity;
  if(free<need)throw new Error('This video needs about '+Math.ceil(need/1048576)+' MB of free space for saving; the browser has '+Math.max(0,Math.floor(free/1048576))+' MB. Delete old projects, or choose a smaller size. No file was saved.');
  let ready,failed,unlock;
  const opened=new Promise((resolve,reject)=>{ready=resolve;failed=reject;});
  const hold=new Promise(resolve=>{unlock=resolve;});
  let lockTask;
  try{lockTask=nav.locks.request(LOCK,{ifAvailable:true},async lock=>{
    if(!lock){failed(new Error('Another tab has an active disk export. Save and discard that result first.'));return;}
    let dir,writer,spool;
    const cleanup=async()=>{try{if(dir)await dir.removeEntry(FILENAME);}catch(e){if(e?.name!=='NotFoundError')throw e;}finally{unlock();}};
    try{
      check(signal);const root=await nav.storage.getDirectory();check(signal);
      dir=await root.getDirectoryHandle(DIRECTORY,{create:true});check(signal);
      // Under the exclusive lock, a prior crash's file is safe to remove.
      try{await dir.removeEntry(FILENAME);}catch(e){if(e?.name!=='NotFoundError')throw e;}
      check(signal);const handle=await dir.getFileHandle(FILENAME,{create:true});check(signal);
      writer=await handle.createWritable({keepExistingData:false});check(signal);
      spool=new ChunkSpool54({writer,handle,cleanup:async()=>{try{await cleanup();}finally{await lockTask;}},limit,onError});ready(spool);await hold;
    }catch(error){
      if(writer&&!spool)await Promise.resolve().then(()=>writer.abort()).catch(()=>{});
      try{await cleanup();}catch{}
      failed(storageFailure102('open',error,signal));
    }
  });}catch(error){failed(storageFailure102('lock',error,signal));}
  Promise.resolve(lockTask).catch(error=>failed(storageFailure102('lock',error,signal)));
  // If cancellation happens before native storage startup finishes, never
  // hand the resulting writer to the caller; clean it when startup settles.
  try{return await waitForStorage54(opened,signal);}catch(error){opened.then(spool=>spool.dispose(),()=>{}).catch(()=>{});throw error;}
}

// Explicit privacy cleanup after a crash. Never create storage or remove a
// file while an active renderer or a retained disk result owns the lock.
export async function purgeDiskExport67(nav=globalThis.navigator){
  if(!diskExportSupported54(nav))throw new Error('Private export storage is unavailable in this browser.');
  return nav.locks.request(LOCK,{ifAvailable:true},async lock=>{
    if(!lock)throw new Error('An export or unsaved disk result is active in this or another tab. Save and discard it before cleanup.');
    const root=await nav.storage.getDirectory();
    try{
      const dir=await root.getDirectoryHandle(DIRECTORY);
      await dir.removeEntry(FILENAME);
      return true;
    }catch(error){if(error?.name==='NotFoundError')return false;throw error;}
  });
}
