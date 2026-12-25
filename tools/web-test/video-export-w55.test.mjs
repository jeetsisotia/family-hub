import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {verifyContainer55,compatibilityPreset55,verificationLabel55} from '../../web/video-export-verify.mjs';
const available=spawnSync('ffmpeg',['-version']).status===0;
function ff(args){const r=spawnSync('ffmpeg',['-v','error',...args],{timeout:30000,maxBuffer:2*1024*1024});assert.equal(r.status,0,r.stderr?.toString());return r.stdout;}
for(const [format,audio,fragmented] of [['mp4',true,false],['mp4',true,true],['mp4',false,false],['webm',true,false],['webm',true,true],['webm',false,false]])
test('W55 actual '+format+' '+(audio?'audio':'silent')+(fragmented?' streaming':' file')+' metadata verification',{skip:!available},async()=>{
  const dir=await mkdtemp(join(tmpdir(),'sarah-verify-'));
  try{
    const path=join(dir,'clip.'+format),args=['-f','lavfi','-i','testsrc2=s=64x48:r=30:d=1',...(audio?['-f','lavfi','-i','sine=frequency=440:sample_rate=48000:duration=1','-c:a',format==='mp4'?'aac':'libopus']:['-an']),'-c:v',format==='mp4'?'libx264':'libvpx','-pix_fmt','yuv420p'];
    let source;
    if(fragmented)source=ff([...args,...(format==='mp4'?['-movflags','frag_keyframe+empty_moov']:[]),'-f',format,'pipe:1']);
    else{ff([...args,'-y',path]);source=await readFile(path);}
    const blob=new Blob([source]),report=await verifyContainer55(blob,{format,audio});
    assert.equal(report.videoCodec,format==='mp4'?'avc1':'V_VP8');assert.equal(report.audioCodec,audio?(format==='mp4'?'mp4a':'A_OPUS'):null);
    assert.ok(report.readBytes<blob.size);assert.match(verificationLabel55(report),/Verified container/);
    await assert.rejects(verifyContainer55(blob,{format,audio:!audio}),/stream count/);
    await assert.rejects(verifyContainer55(blob,{format:format==='mp4'?'webm':'mp4',audio}),/verification/);
    await assert.rejects(verifyContainer55(blob.slice(0,8),{format,audio}),/verification/);
    if(format==='mp4'){
      const large=new Uint8Array(5*1024*1024);new DataView(large.buffer).setUint32(0,large.length);large.set([102,114,101,101],4);
      const padded=new Blob([large,blob]);const checked=await verifyContainer55(padded,{format,audio});assert.ok(checked.readBytes<1024*1024);
    }
  }finally{await rm(dir,{recursive:true,force:true});}
});
test('malformed boxes, missing media, oversized headers and cancellation fail closed',async()=>{
  const bad=new Blob([Uint8Array.of(0,0,0,64,102,116,121,112,0,0,0,0)]);
  await assert.rejects(verifyContainer55(bad,{format:'mp4',audio:true}),/box length/);
  const big=new Uint8Array(5*1024*1024);new DataView(big.buffer).setUint32(0,big.length);big.set([109,111,111,118],4);
  await assert.rejects(verifyContainer55(new Blob([big]),{format:'mp4',audio:true}),/budget/);
  const ac=new AbortController(),pending={size:100,slice(){return {arrayBuffer:()=>new Promise(()=>{})}}};
  const work=verifyContainer55(pending,{format:'mp4',audio:true,signal:ac.signal});ac.abort();await assert.rejects(work,{name:'AbortError'});
});
test('explicit compatibility preset keeps audio, caps FPS and respects long storage support',()=>{
  assert.deepEqual(compatibilityPreset55({duration:45,recording:true,disk:false}),{engine:'realtime',profile:'compact',format:'auto',fps:30,bitrate:0,audioBitrate:128000,encoder:'auto',mode:'encode'});
  assert.equal(compatibilityPreset55({duration:75,recording:true,disk:true}).engine,'disk');
  for(const opts of [{duration:75,recording:true,disk:false},{duration:181,recording:true,disk:true},{duration:45,recording:false,disk:true},{duration:NaN,recording:true,disk:true}])assert.equal(compatibilityPreset55(opts),null);
});

test('W71 capability-checked offline compatibility preserves audio and rejects unverified formats',()=>{
  for(const format of ['mp4','webm']){
    const p=compatibilityPreset55({duration:45,recording:false,disk:false,offlineAudioFormat:format});
    assert.equal(p.engine,'offline-audio');assert.equal(p.format,format);assert.equal(p.audioBitrate,128000);assert.equal(p.fps,30);
    assert.equal(compatibilityPreset55({duration:45,recording:true,disk:false,offlineAudioFormat:format}).engine,'realtime');
    assert.equal(compatibilityPreset55({duration:61,recording:false,disk:false,offlineAudioFormat:format}),null);
  }
  for(const format of [null,'auto','avi',true])assert.equal(compatibilityPreset55({duration:45,recording:false,disk:false,offlineAudioFormat:format}),null);
});

// Build a MediaRecorder-like unindexed live stream from real FFmpeg
// packets; strip its optional index/Tags rather than synthesize media.
test('W82 recovered duration is written for unindexed streaming WebM and independently read by FFprobe',{skip:!available},async()=>{
 const {finalizeRecordedWebm82}=await import('../../web/video-export-verify.mjs');
 const live=ff(['-f','lavfi','-i','testsrc2=s=64x48:r=30:d=1','-f','lavfi','-i','sine=frequency=440:sample_rate=48000:duration=1','-c:v','libvpx','-c:a','libopus','-f','webm','-live','1','pipe:1']);
 const element=(b,p)=>{
   const vint=(q,id=false)=>{let n=1,m=128;while(!(b[q]&m)){n++;m>>=1;}let v=id?b[q]:b[q]&(m-1);for(let i=1;i<n;i++)v=v*256+b[q+i];return [v,n];};
   const [id,a]=vint(p,true),[size,c]=vint(p+a),start=p+a+c;return {id,start,end:start+size};
 };
 const head=element(live,0),segment=element(live,head.end),parts=[live.subarray(0,segment.start)];
 for(let p=segment.start;p<live.length;){const e=element(live,p);assert.ok(e.end>p&&e.end<=live.length);if([0x1549a966,0x1654ae6b,0x1f43b675].includes(e.id))parts.push(live.subarray(p,e.end));p=e.end;}
 const original=new Blob(parts,{type:'video/webm'});
 const probe=bytes=>{const r=spawnSync('ffprobe',['-v','error','-show_entries','format=duration','-of','default=nw=1','-i','pipe:0'],{input:bytes,timeout:30000});assert.equal(r.status,0,r.stderr.toString());return r.stdout.toString().trim();};
 assert.equal(probe(Buffer.from(await original.arrayBuffer())),'duration=N/A');
 const finalized=await finalizeRecordedWebm82(original,1.008);
 assert.equal(probe(Buffer.from(await finalized.arrayBuffer())),'duration=1.008000');
 assert.equal(await finalizeRecordedWebm82(finalized,1.008),finalized);
 // Unknown-sized clusters are allowed in live streams, and are traversed
 // using EBML child boundaries rather than scanning compressed payloads.
 const unknownParts=parts.map((b,i)=>i&&element(b,0).id===0x1f43b675?Buffer.concat([b.subarray(0,4),Buffer.of(0xff),b.subarray(element(b,0).start)]):b);
 const unknown=await finalizeRecordedWebm82(new Blob(unknownParts,{type:'video/webm'}),1.008);
 assert.equal(probe(Buffer.from(await unknown.arrayBuffer())),'duration=1.008000');
 assert.equal((await verifyContainer55(finalized,{format:'webm',audio:true})).audioCodec,'A_OPUS');
 const decoded=spawnSync('ffmpeg',['-v','error','-i','pipe:0','-f','null','-'],{input:Buffer.from(await finalized.arrayBuffer()),timeout:30000});assert.equal(decoded.status,0,decoded.stderr.toString());
 await assert.rejects(finalizeRecordedWebm82(new Blob([live]),1.008),/indexed/);
 await assert.rejects(finalizeRecordedWebm82(original,NaN),/duration/);
 const ac=new AbortController();ac.abort();await assert.rejects(finalizeRecordedWebm82(original,1.008,{signal:ac.signal}),{name:'AbortError'});
});
test('W88 frame times are read from every container layout, and a sparse or frozen recording is refused',{skip:!available},async()=>{
 const {recordedFrameTimes88,verifyRecordedFrames88}=await import('../../web/video-export-verify.mjs'),dir=await mkdtemp(join(tmpdir(),'w88-frames-'));
 const video=['-f','lavfi','-i','testsrc=s=64x64:r=30:d=3','-f','lavfi','-i','sine=d=3'],h264=['-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac'],vp8=['-c:v','libvpx','-c:a','libopus'];
 try{
  const make=async(name,args,verdict)=>{
   const out=join(dir,name),run=spawnSync('ffmpeg',['-nostdin','-loglevel','error','-y',...video,...args,out],{timeout:30000});assert.equal(run.status,0,run.stderr?.toString());
   const blob=new Blob([await readFile(out)]),times=await recordedFrameTimes88(blob,{format:name.endsWith('webm')?'webm':'mp4'});
   if(!verdict){assert.equal(times.length,90,name);const v=verifyRecordedFrames88(times,{duration:3});assert.ok(v.gap<.04,name);}
   else assert.throws(()=>verifyRecordedFrames88(times,{duration:3}),verdict,name);
   if(name!=='live.webm')await assert.rejects(recordedFrameTimes88(blob.slice(0,blob.size-9),{format:name.endsWith('webm')?'webm':'mp4'}),/verification|truncated/,name);
  };
  await make('plain.mp4',h264);await make('fragments.mp4',[...h264,'-g','8','-movflags','frag_keyframe+empty_moov+default_base_moof']);
  await make('plain.webm',vp8);await make('live.webm',[...vp8,'-live','1']);
  await make('sparse.mp4',[...h264,'-r','8'],/lost pictures/);
  await make('frozen.mp4',[...h264,'-vf',"select='lt(t,.5)+gt(t,1.0)'",'-fps_mode','vfr'],/longest freeze 0\.5/);
  await make('late.mp4',[...h264,'-bf','0','-vf',"select='gt(t,1)'",'-fps_mode','vfr'],/lost pictures/);
  await assert.rejects(recordedFrameTimes88(new Blob(['not a video file']),{format:'mp4'}),/verification/);
  assert.throws(()=>verifyRecordedFrames88([],{duration:3}),/lost pictures/);
  const ok=n=>Array.from({length:n},(_,i)=>i*3/n);verifyRecordedFrames88(ok(60),{duration:3});assert.throws(()=>verifyRecordedFrames88(ok(59),{duration:3}),/lost pictures/);
 }finally{await rm(dir,{recursive:true,force:true});}
});
