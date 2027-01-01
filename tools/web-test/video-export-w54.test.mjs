import test from 'node:test';
import assert from 'node:assert/strict';
import {ChunkSpool54,openDiskExport54,purgeDiskExport67,waitForStorage54,EXPORT54_STORAGE} from '../../web/video-export-storage.mjs';
import * as core from '../../web/video-editor-core.mjs';
const defer=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
const blob=s=>new Blob([s]);
function mockDisk(){
  let held=false,stored=null,activeWrites=0,maxWrites=0,aborted=0,removed=0,closed=0,gate=null,error=null,shrink=false;
  const handle={
    async createWritable(){let data=[];return {
      async write(chunk){activeWrites++;maxWrites=Math.max(maxWrites,activeWrites);try{if(gate)await gate.promise;if(error)throw error;data.push(chunk);}finally{activeWrites--;}},
      async close(){closed++;stored=new Blob(data);data=[];},
      async abort(){aborted++;data=[];gate?.resolve();}
    };},
    async getFile(){return shrink?stored.slice(0,1):stored}
  };
  const dir={async removeEntry(){removed++;if(stored===null)throw new DOMException('missing','NotFoundError');stored=null;},async getFileHandle(){stored=new Blob();return handle;}};
  const nav={storage:{async getDirectory(){return {async getDirectoryHandle(){return dir}};}},locks:{async request(_name,_opts,cb){if(held)return cb(null);held=true;try{return await cb({});}finally{held=false;}}}};
  return {nav,stats:()=>({held,stored,maxWrites,aborted,removed,closed}),delay:()=>gate=defer(),fail:(cause=Error('Quota exceeded'))=>error=cause,incomplete:()=>shrink=true,orphan:()=>stored=blob('orphan')};
}
const flush=()=>new Promise(r=>setImmediate(r));
test('disk spool serializes chunks, keeps result alive under its lock, and recovers an orphan',async()=>{
  const fs=mockDisk();fs.orphan();
  const spool=await openDiskExport54({nav:fs.nav,limit:40});
  spool.append(blob('abc'));spool.append(blob('def'));spool.append(blob('ghi'));
  const file=await spool.finish('video/webm');
  assert.equal(await file.text(),'abcdefghi');assert.equal(file.type,'video/webm');assert.equal(fs.stats().maxWrites,1);
  assert.equal(fs.stats().held,true);assert.equal(fs.stats().stored.size,9);assert.equal(spool.pendingBytes,0);
  await assert.rejects(openDiskExport54({nav:fs.nav,limit:40}),/Another tab/);
  await spool.dispose();await spool.dispose();await flush();assert.equal(fs.stats().held,false);assert.equal(fs.stats().stored,null);
  const second=await openDiskExport54({nav:fs.nav,limit:40});await second.dispose();
});
test('cancel during blocked writes releases spool and permits retry without publishing incomplete data',async()=>{
  const fs=mockDisk(),gate=fs.delay(),ac=new AbortController();
  const spool=await openDiskExport54({nav:fs.nav,limit:40});
  spool.append(blob('a'));spool.append(blob('b'));const finishing=spool.finish('video/mp4',ac.signal);await flush();ac.abort();
  await assert.rejects(finishing,{name:'AbortError'});await spool.dispose();gate.resolve();await flush();
  assert.equal(fs.stats().aborted,1);assert.equal(fs.stats().closed,0);assert.equal(fs.stats().held,false);assert.equal(fs.stats().stored,null);
  const next=await openDiskExport54({nav:fs.nav,limit:40});next.append(blob('retry'));assert.equal(await (await next.finish('video/mp4')).text(),'retry');await next.dispose();
});
test('backpressure, per-result cap, quota error and incomplete output fail closed',async()=>{
  const fs=mockDisk(),gate=fs.delay();
  const spool=await openDiskExport54({nav:fs.nav,limit:EXPORT54_STORAGE.bytes});
  const chunk=new Blob([new Uint8Array(EXPORT54_STORAGE.pendingBytes)]);
  spool.append(chunk);assert.throws(()=>spool.append(blob('x')),/could not keep up/);await spool.dispose();gate.resolve();await flush();
  const capped=await openDiskExport54({nav:fs.nav,limit:2});assert.throws(()=>capped.append(blob('abc')),/limit/);await capped.dispose();await flush();
  let notified=0;const failed=await openDiskExport54({nav:fs.nav,limit:40,onError:()=>notified++});fs.fail(new DOMException('native quota error','QuotaExceededError'));failed.append(blob('a'));
  await assert.rejects(failed.finish('video/webm'),/write failed.*Free browser storage/);assert.equal(notified,1);await failed.dispose();
  const other=mockDisk();other.incomplete();const partial=await openDiskExport54({nav:other.nav,limit:40});partial.append(blob('abc'));
  await assert.rejects(partial.finish('video/mp4'),/Incomplete/);await partial.dispose();assert.equal(other.stats().stored,null);
});
test('startup abort and storage timeout cannot strand a writer',async()=>{
  const fs=mockDisk(),pending=defer(),ac=new AbortController(),getDirectory=fs.nav.storage.getDirectory;
  fs.nav.storage.getDirectory=async()=>{await pending.promise;return getDirectory();};
  const request=openDiskExport54({nav:fs.nav,limit:40,signal:ac.signal});ac.abort();
  await assert.rejects(request,{name:'AbortError'});pending.resolve();await flush();await flush();assert.equal(fs.stats().held,false);
  await assert.rejects(waitForStorage54(new Promise(()=>{}),undefined,5),/timed out/);
});
test('long mode admits 10-minute native sequences, over 3 minutes exact only, while the 60-second plans and the bitrate gate stay intact',()=>{
  const source={id:'src',name:'long.mp4',duration:601,size:42,width:1920,height:1080,type:'video/mp4'};
  const p=core.editClip(core.addClip(core.newProject(),source,'clip'),'clip',{end:180});
  assert.throws(()=>core.sequenceExportPlan(p),/60s/);
  const plan=core.longSequenceExportPlan54(p);assert.equal(plan.duration,180);assert.equal(plan.stream54,true);
  for(const end of [181,600]){const long=core.longSequenceExportPlan54(core.editClip(p,'clip',{end}));assert.equal(long.duration,end);assert.equal(long.exactOnly92,true,'over 3 minutes never recorded live');assert.equal(long.audioMix,undefined);}
  assert.throws(()=>core.longSequenceExportPlan54(core.editClip(p,'clip',{end:601})),/600s/);
  const mixed=core.longSequenceExportPlan54(core.editClipAudio(core.editClip(p,'clip',{end:600}),'clip',{fadeIn:1}));assert.equal(mixed.exactOnly92,true);assert.equal(mixed.audioMix.length,1);
  assert.equal(plan.exactOnly92,undefined,'untouched sound may still be recorded live');
  const settings={profile:'standard',format:'webm',fps:30,bitrate:8e6,audioBitrate:128000,mode:'encode',encoder:'auto'};
  assert.equal(core.advancedExportPlan51(p,plan,settings).stream54,true);
  assert.throws(()=>core.advancedExportPlan51(p,plan,{...settings,bitrate:50e6}),/1024 MiB/);
  assert.throws(()=>new core.ExportQueue51().add('disk',p,{mode:'disk',plan,mime:'video/webm'}),/in-memory/);
});

test('disk spool preserves a genuine 75-second audio/video container across arbitrary byte chunks',async t=>{
  const {spawnSync}=await import('node:child_process');
  if(spawnSync('ffmpeg',['-version']).status!==0||spawnSync('ffprobe',['-version']).status!==0){t.skip('FFmpeg unavailable');return;}
  const {mkdtemp,readFile,writeFile,rm}=await import('node:fs/promises');
  const {tmpdir}=await import('node:os'),{join}=await import('node:path');
  const dir=await mkdtemp(join(tmpdir(),'sarah-long-'));
  const cmd=(c,args)=>{const r=spawnSync(c,args,{timeout:30000,maxBuffer:1024*1024});assert.equal(r.status,0,r.stderr?.toString());return r.stdout;};
  try{
    const input=join(dir,'input.mp4'),output=join(dir,'output.mp4');
    cmd('ffmpeg',['-v','error','-f','lavfi','-i','color=c=green:s=64x48:r=30:d=75','-f','lavfi','-i','sine=frequency=440:sample_rate=48000:duration=75','-c:v','libx264','-c:a','aac','-b:a','48k','-pix_fmt','yuv420p','-y',input]);
    const fs=mockDisk(),bytes=await readFile(input),spool=await openDiskExport54({nav:fs.nav,limit:bytes.length+1});
    for(let offset=0;offset<bytes.length;offset+=8191){spool.append(new Blob([bytes.subarray(offset,offset+8191)]));if(spool.pendingChunks>=16)await spool.tail;}
    const result=await spool.finish('video/mp4');await writeFile(output,new Uint8Array(await result.arrayBuffer()));
    assert.deepEqual(await readFile(output),bytes);
    const info=JSON.parse(cmd('ffprobe',['-v','error','-show_streams','-show_format','-of','json',output]).toString());
    assert.equal(info.streams.length,2);assert.ok(Math.abs(Number(info.format.duration)-75)<.05);
    cmd('ffmpeg',['-v','error','-ss','74','-i',output,'-t','0.5','-f','null','-']);
    await spool.dispose();assert.equal(fs.stats().stored,null);
  }finally{await rm(dir,{recursive:true,force:true});}
});

test('W67 privacy cleanup removes only an abandoned spool, never an active or retained result',async()=>{
 const fs=mockDisk();assert.equal(await purgeDiskExport67(fs.nav),false);fs.orphan();
 assert.equal(await purgeDiskExport67(fs.nav),true);assert.equal(fs.stats().stored,null);
 const spool=await openDiskExport54({nav:fs.nav,limit:40});spool.append(blob('keep'));
 await assert.rejects(purgeDiskExport67(fs.nav),/active/);const result=await spool.finish('video/webm');
 await assert.rejects(purgeDiskExport67(fs.nav),/active/);assert.equal(await result.text(),'keep');
 await spool.dispose();assert.equal(await purgeDiskExport67(fs.nav),false);
});
test('W142 too little space is said before the work starts; an unknown space is no reason to refuse',async()=>{
  const fs=mockDisk(),opened=fs.nav.storage.getDirectory;let asked=0;fs.nav.storage.getDirectory=(...a)=>{asked++;return opened.apply(fs.nav.storage,a);};
  fs.nav.storage.estimate=async()=>({quota:500*1048576,usage:400*1048576});
  await assert.rejects(openDiskExport54({nav:fs.nav,limit:40,need:150*1048576}),/needs about 150 MB of free space.*has 100 MB.*No file was saved/);assert.equal(asked,0);
  for(const estimate of [async()=>({quota:500*1048576,usage:0}),async()=>({}),async()=>{throw Error('no');},undefined]){fs.nav.storage.estimate=estimate;const spool=await openDiskExport54({nav:fs.nav,limit:40,need:150*1048576});await spool.dispose();}
});
test('a project over 60 seconds takes the storage way by itself, and only when it can be saved that way',async()=>{
  const {readFileSync}=await import('node:fs'),{runInNewContext}=await import('node:vm');
  const script=readFileSync(new URL('../../web/video-studio.mjs',import.meta.url),'utf8');
  const project=(seconds,extra={},more={})=>{const p=core.addClip(core.newProject(),{id:'s',name:'s.mp4',type:'video/mp4',size:9,duration:seconds,width:1280,height:720},'c');return {...p,...more,clips:p.clips.map(c=>({...c,...extra}))};};
  const ask=(p,{engine='realtime',settings={},storage=true}={})=>{
    const ctx={editorCore:core,window:{navigator:storage?{storage:{getDirectory(){}},locks:{request(){}}}:{}},$:id=>id==='exportEngine52'?{value:engine}:null};
    runInNewContext(script.slice(script.indexOf('function projectSeconds82('),script.indexOf('const noExact92='))+script.slice(script.indexOf('const storageHere99='),script.indexOf('function exportChoice(){'))+';this.ask=longAuto99;',ctx);return ctx.ask(p,settings);
  };
  assert.equal(ask(project(90)),true);assert.equal(ask(project(180)),true);
  assert.equal(ask(project(60)),false,'up to 60 seconds nothing changes');assert.equal(ask(project(181)),true);assert.equal(ask(project(600)),true);assert.equal(ask(project(601)),false);
  assert.equal(ask(project(90),{engine:'offline-audio'}),false,'a chosen engine is never changed');assert.equal(ask(project(90),{storage:false}),false);assert.equal(ask(project(90),{settings:null}),false);
  assert.equal(ask(project(150,{speed:2})),true,'a changed speed');assert.equal(ask(project(90,{},{audioTracks:[]})),true,'added sound');
});

test('W102 storage API presence does not hide a private-window startup failure; retry releases the lock',async()=>{
  const fs=mockDisk(),get=fs.nav.storage.getDirectory;
  const transient=new DOMException('The operation failed for an unknown transient reason','UnknownError');
  // Safari can report support but deny an operation at any startup step.
  for(const stage of ['root','directory','writable']){
    fs.nav.storage.getDirectory=async()=>{
      if(stage==='root')throw transient;
      const root=await get();
      if(stage==='directory')return {getDirectoryHandle:async()=>{throw transient;}};
      const directory=await root.getDirectoryHandle();
      return {getDirectoryHandle:async()=>({...directory,getFileHandle:async()=>{
        const handle=await directory.getFileHandle();
        return {...handle,createWritable:async()=>{throw transient;}};
      }})};
    };
    await assert.rejects(openDiskExport54({nav:fs.nav,limit:40}),e=>
      /storage open failed\. No file was saved.*normal browser window.*up to 60 seconds/.test(e.message)&&e.cause===transient);
    await flush();assert.equal(fs.stats().held,false);assert.equal(fs.stats().stored,null);
  }
  fs.nav.storage.getDirectory=get;
  const spool=await openDiskExport54({nav:fs.nav,limit:40});spool.append(blob('retry'));
  assert.equal(await (await spool.finish('video/mp4')).text(),'retry');await spool.dispose();
});
test('W102 close/read/lock failures are actionable and still reject every partial export',async()=>{
  const transient=new DOMException('native transient error','UnknownError'),quota=new DOMException('native quota error','QuotaExceededError');
  for(const stage of ['close','read']){
    let cleaned=0;
    const writer={write:async()=>{},close:async()=>{if(stage==='close')throw quota;},abort:async()=>{}};
    const handle={getFile:async()=>{throw transient;}};
    const spool=new ChunkSpool54({writer,handle,cleanup:async()=>cleaned++,limit:40});
    spool.append(blob('abc'));
    await assert.rejects(spool.finish('video/mp4'),e=>
      e.cause===(stage==='close'?quota:transient)&&e.message.includes('storage '+stage+' failed. No file was saved.')&&
      (stage==='close'?/Free browser storage/.test(e.message):/normal browser window/.test(e.message)));
    await spool.dispose();assert.equal(cleaned,1);
  }
  const nav=mockDisk().nav;
  for(const request of [()=>{throw transient;},()=>Promise.reject(transient)]){
    nav.locks.request=request;
    await assert.rejects(openDiskExport54({nav,limit:40}),/storage lock failed\. No file was saved/);
  }
});
