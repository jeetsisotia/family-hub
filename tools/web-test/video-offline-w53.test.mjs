import {verifyContainer55} from '../../web/video-export-verify.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import * as core from '../../web/video-editor-core.mjs';
import {encodeAudio53,muxVideo52,validateAudio53,measureAacDelay53,aacSpecificConfig53} from '../../web/video-offline-export.mjs';
const plan={width:64,height:48,duration:1,fps:30,videoBitrate:500000,audioBitrate:128000};
const cmd=(c,args)=>{const r=spawnSync(c,args,{maxBuffer:20*1024*1024,timeout:30000});if(r.status!==0)throw Error(r.error?.message??r.stderr.toString());return r.stdout;};
const available=spawnSync('ffmpeg',['-version']).status===0&&spawnSync('ffprobe',['-version']).status===0;
const parseHex=s=>Uint8Array.from(Buffer.from(s.split('\n').filter(x=>x.includes(':')).map(x=>x.split(':')[1].trim().split(/\s{2,}/)[0].replace(/\s/g,'')).join(''),'hex'));
const probe=(path,stream)=>JSON.parse(cmd('ffprobe',['-v','error','-select_streams',stream,'-show_streams','-show_packets','-show_data','-of','json',path]).toString());
for(const format of ['mp4','webm'])test('W53 '+format+' A/V mux decodes with correct duration, delayed tone and silence',{skip:!available},async()=>{
  const dir=await mkdtemp(join(tmpdir(),'sarah-av-'));try{
    const input=join(dir,'source.'+format),output=join(dir,'output.'+format);
    cmd('ffmpeg',['-v','error','-f','lavfi','-i','testsrc2=s=64x48:r=30:d=1','-f','lavfi','-i','aevalsrc=if(between(t\\,0.25\\,0.75)\\,0.25*sin(2*PI*440*t)\\,0):s=48000:d=1','-ac','2','-c:a',format==='mp4'?'aac':'libopus','-c:v',format==='mp4'?'libx264':'libvpx','-bf','0','-g','15','-pix_fmt','yuv420p','-y',input]);
    const v=probe(input,'v:0'),a=probe(input,'a:0'),desc=parseHex(a.streams[0].extradata);
    const video=v.packets.map((p,i)=>({data:parseHex(p.data),timestamp:Math.round(i*1e6/30),key:p.flags.includes('K')}));
    const first=format==='mp4'?Math.round(Number(a.packets[0].pts_time)*1e6):-Math.round((desc[10]+256*desc[11])*1e6/48000);
    const audio={description:desc,packets:a.packets.map((p,i)=>({data:parseHex(p.data),timestamp:first+Math.round(i*(format==='mp4'?1024:960)*1e6/48000)}))};
    assert.ok(audio.packets.every((p,i)=>p.data.length===Number(a.packets[i].size)));
    const blob=muxVideo52(plan,video,{format,codec:'vp8',description:format==='mp4'?parseHex(v.streams[0].extradata):null,audio});
    assert.equal((await verifyContainer55(blob,{format,audio:true})).format,format);await writeFile(output,new Uint8Array(await blob.arrayBuffer()));
    const info=JSON.parse(cmd('ffprobe',['-v','error','-count_frames','-show_streams','-show_format','-of','json',output]).toString());
    assert.equal(info.streams.length,2);assert.equal(info.streams[0].nb_read_frames,'30');assert.equal(info.streams[1].codec_name,format==='mp4'?'aac':'opus');
    assert.ok(Math.abs(Number(info.format.duration)-1)<.025);
    const raw=cmd('ffmpeg',['-v','error','-i',output,'-map','0:a:0','-ac','1','-ar','48000','-f','f32le','-']);
    assert.ok(Math.abs(raw.length/4-48000)<1024);
    const rms=(start,end)=>Math.sqrt(Array.from({length:Math.floor((end-start)*48000)},(_,i)=>raw.readFloatLE(4*(Math.floor(start*48000)+i))**2).reduce((x,y)=>x+y,0)/Math.floor((end-start)*48000));
    assert.ok(rms(.05,.20)<.015);assert.ok(rms(.30,.70)>.08);assert.ok(rms(.80,.95)<.015);
    cmd('ffmpeg',['-v','error','-i',output,'-f','null','-']);
    cmd('ffmpeg',['-v','error','-ss','0.6','-i',output,'-frames:v','1','-f','null','-']);
    assert.throws(()=>muxVideo52(plan,video,{format,codec:'vp8',description:format==='mp4'?parseHex(v.streams[0].extradata):null,audio:{...audio,packets:[audio.packets[0],...audio.packets.slice(2)]}}));
    assert.throws(()=>validateAudio53(plan,{...audio,packets:audio.packets.slice(0,-1)},format));
  }finally{await rm(dir,{recursive:true,force:true});}
});
test('AAC explicit silent prefix and codec priming preserve the first tone in a real decoded MP4',{skip:!available},async()=>{
 const dir=await mkdtemp(join(tmpdir(),'sarah-aac-prefix-'));try{
  const input=join(dir,'prefixed.mp4'),output=join(dir,'exact.mp4'),step=1024;
  // This independent codec sees the same explicit silence before user PCM.
  // The MP4 output must remove both that prefix and native encoder priming.
  cmd('ffmpeg',['-v','error','-f','lavfi','-i','testsrc2=s=64x48:r=30:d=1','-f','lavfi','-i','aevalsrc=if(between(t\\,0\\,0.03)+between(t\\,0.3\\,0.7)\\,0.25*sin(2*PI*440*t)\\,0):s=48000:d=1','-af','adelay=1024S:all=1','-ac','2','-c:a','aac','-c:v','libx264','-bf','0','-g','15','-pix_fmt','yuv420p','-y',input]);
  const v=probe(input,'v:0'),a=probe(input,'a:0'),nativeStart=Math.round(Number(a.packets[0].pts_time)*1e6);
  assert.ok(Math.abs(nativeStart+step*1e6/48000)<2);
  const video=v.packets.map((p,i)=>({data:parseHex(p.data),timestamp:Math.round(i*1e6/30),key:p.flags.includes('K')}));
  const first=nativeStart-Math.round(step*1e6/48000);
  const audio={description:parseHex(a.streams[0].extradata),packets:a.packets.map((p,i)=>({data:parseHex(p.data),timestamp:first+Math.round(i*step*1e6/48000)}))};
  assert.equal(validateAudio53(plan,audio,'mp4').priming,2*step);
  const blob=muxVideo52(plan,video,{format:'mp4',description:parseHex(v.streams[0].extradata),audio});
  await writeFile(output,new Uint8Array(await blob.arrayBuffer()));
  const info=JSON.parse(cmd('ffprobe',['-v','error','-count_frames','-show_streams','-show_format','-of','json',output]).toString());
  assert.ok(Math.abs(Number(info.format.duration)-1)<.025);assert.equal(info.streams[0].nb_read_frames,'30');
  const raw=cmd('ffmpeg',['-v','error','-i',output,'-map','0:a:0','-ac','1','-ar','48000','-f','f32le','-']);
  const rms=(start,end)=>{let energy=0,n=0;for(let i=Math.round(start*48000);i<Math.min(raw.length/4,Math.round(end*48000));i++){energy+=raw.readFloatLE(i*4)**2;n++;}return n?Math.sqrt(energy/n):0;};
  assert.ok(rms(.005,.015)>.05,'first tone lost after prefix trim');
  assert.ok(rms(.05,.2)<.015&&rms(.35,.65)>.08&&rms(.8,.95)<.015);
  assert.ok(Math.abs(raw.length/4-48000)<1024);
 }finally{await rm(dir,{recursive:true,force:true});}
});
test('W53 stereo PCM encoder preserves planar data and closes resources on cancellation',async()=>{
  const desc=Uint8Array.from([79,112,117,115,72,101,97,100,1,2,0,0,128,187,0,0,0,0,0]);
  let closed=0,encClosed=0;
  class Data{constructor(opts){Object.assign(this,opts);const tail=opts.timestamp>=1000000;assert.equal(opts.data[0],tail?0:.25);assert.equal(opts.data[opts.numberOfFrames],tail?0:-.25);}close(){closed++;}}
  class Encoder{
    static async isConfigSupported(){return {supported:true};}
    constructor(cb){this.cb=cb;this.encodeQueueSize=0;}
    configure(c){assert.equal(c.codec,'opus');assert.equal(c.sampleRate,48000);}
    encode(d){this.cb.output({byteLength:1,timestamp:d.timestamp,copyTo(a){a[0]=1;}},{decoderConfig:{description:desc}});}
    async flush(){}
    close(){encClosed++;}
  }
  const pcm={sampleRate:48000,numberOfChannels:2,length:48000,getChannelData:i=>new Float32Array(48000).fill(i?-.25:.25)};
  const result=await encodeAudio53(plan,pcm,{format:'webm',Data,Encoder});
  assert.equal(result.packets.length,50);assert.equal(result.padding,0);assert.equal(closed,51);assert.equal(encClosed,1);
  const ac=new AbortController();
  await assert.rejects(encodeAudio53(plan,pcm,{format:'webm',Data,Encoder,signal:ac.signal,onProgress:()=>ac.abort()}),/cancelled/);
  assert.equal(closed,52);assert.equal(encClosed,2);
});

test('offline audio planning includes native clips, preserves detached edits and bounds all decoded sources',()=>{
  const src={id:'source',name:'clip.mp4',duration:10,width:1920,height:1080,size:1000,type:'video/mp4'};
  const base=core.addClip(core.newProject(),src,'a');
  assert.equal(core.offlineAudioPlan53(base).audioMix[0].nativeClip,true);
  const detached=core.detachClipAudio(core.editClipAudio(base,'a',{fadeIn:1,fadeOut:2}),'a','det');
  const p=core.addImportedAudio(detached,{id:'music',name:'music.wav',duration:5,size:100,type:'audio/wav'},'music',2);
  const mix=core.offlineAudioPlan53(p);
  assert.deepEqual(mix.audioMix.map(x=>x.id),['det','music']);
  assert.equal(mix.audioMix[0].audio.fadeIn,1);assert.equal(mix.audioMix[1].offset,2);
  assert.equal(core.offlineAudioPlan53(core.editClipAudio(base,'a',{muted:true})).audioMix.length,0);
  const large=core.addClip(core.newProject(),{...src,size:13*1024*1024},'big');
  assert.throws(()=>core.offlineAudioPlan53(large),/12 MiB/);
  assert.throws(()=>core.offlineAudioPlan53(core.editClip(base,'a',{speed:.75})),/Speed-adjusted/);
});

// An encoder that reports no delay and emits no extra packet may still delay
// the sound inside the normal packet count (WebKit on Linux: 1600 samples).
for(const delay of [0,1600,2112,3072])test('W83 AAC with no reported delay is measured, zero-padded per channel and never assumed ('+delay+' samples)',async()=>{
  const desc=Uint8Array.of(0x11,0x90),samples=48000,step=1024,encoders=[];let open=0;
  class Data{constructor(opts){Object.assign(this,opts);open++;}close(){open--;}}
  class Encoder{
    static async isConfigSupported(){return {supported:true};}
    constructor(cb){this.cb=cb;this.encodeQueueSize=0;this.received=[];encoders.push(this);}
    configure(c){assert.equal(c.codec,'mp4a.40.2');}
    encode(d){if(d.numberOfFrames!==step)return;this.received.push(d);this.cb.output({byteLength:1,timestamp:d.timestamp,copyTo(a){a[0]=1;}},{decoderConfig:{description:desc}});}
    async flush(){}
    close(){}
  }
  class Chunk{constructor(o){Object.assign(this,o);}}
  class Decoder{
    constructor(cb){this.cb=cb;this.count=0;}
    configure(){}decode(){this.count++;}close(){}
    async flush(){const out=new Float32Array(this.count*step+delay);for(const [i,d] of encoders.at(-1).received.entries())out.set(d.data.subarray(0,step),delay+i*step);
      for(let i=0;i<this.count;i++){const pcm=out.slice(i*step,(i+1)*step);this.cb.output({sampleRate:48000,numberOfChannels:2,numberOfFrames:step,copyTo(a){a.set(pcm);},close(){}});}}
  }
  const pcm={sampleRate:48000,numberOfChannels:2,length:samples,getChannelData:i=>new Float32Array(samples).fill(i?-.25:.25)};
  const bar=[];const result=await encodeAudio53(plan,pcm,{format:'mp4',Encoder,Data,Decoder,Chunk,onProgress:x=>bar.push(x)});
  assert.ok(bar.every((x,i)=>!i||x>=bar[i-1]),'progress never moves backwards');assert.equal(bar.at(-1),1);
  assert.equal(open,0);assert.equal(encoders.length,3,'probe pass, pass with a silent tail, calibration');
  assert.equal(result.priming,step+delay);assert.equal(result.samples,samples);
  assert.equal(result.packets.length,Math.ceil((samples+step+delay)/step),'every delayed sample is kept');
  assert.equal(result.padding,result.packets.length*step-step-delay-samples);assert.ok(result.padding>=0&&result.padding<step);
  const {received}=encoders[1],n=samples%step,last=received[Math.ceil(samples/step)];
  assert.ok(received[0].data.every(x=>x===0));assert.equal(received[1].data[0],.25);assert.equal(received[1].data[step],-.25);
  assert.equal(last.data[n-1],.25);assert.equal(last.data[n],0);assert.equal(last.data[step+n-1],-.25);assert.equal(last.data[step+n],0);
  assert.equal(received.length,Math.ceil(samples/step)+4);assert.ok(received.slice(-3).every(d=>d.data.every(x=>x===0)));
  // Without a decoder the delay is unknowable, so nothing is produced.
  await assert.rejects(encodeAudio53(plan,pcm,{format:'mp4',Encoder,Data,Decoder:undefined,Chunk:null}),/delay cannot be verified/);
});

test('AAC explicit prefix also preserves native negative timestamps and rejects a positive native start',async()=>{
 const desc=Uint8Array.of(0x11,0x90),step=1024,samples=48000;
 class Data{constructor(o){Object.assign(this,o);}close(){}}
 class Encoder{
  static async isConfigSupported(){return {supported:true};}
  constructor(cb){this.cb=cb;this.encodeQueueSize=0;this.count=0;}
  configure(){}
  emit(i){this.cb.output({byteLength:1,timestamp:Math.round((i-1)*step*1e6/48000),copyTo(b){b[0]=1;}},{decoderConfig:{description:desc}});}
  encode(d){if(this.count===0)assert.ok(d.data.every(x=>x===0));if(this.count===1)assert.equal(d.data[0],.25);this.emit(this.count++);}
  async flush(){this.emit(this.count);}
  close(){}
 }
 const pcm={sampleRate:48000,numberOfChannels:2,length:samples,getChannelData:()=>new Float32Array(samples).fill(.25)};
 const result=await encodeAudio53(plan,pcm,{format:'mp4',Encoder,Data});
 assert.equal(result.priming,2*step);assert.equal(result.packets.length,Math.ceil((samples+2*step)/step));
 assert.equal(result.padding,step-samples%step);
 class PositiveStart extends Encoder{emit(i){this.cb.output({byteLength:1,timestamp:1+Math.round(i*step*1e6/48000),copyTo(b){b[0]=1;}},{decoderConfig:{description:desc}});}}
 await assert.rejects(encodeAudio53(plan,pcm,{format:'mp4',Encoder:PositiveStart,Data}),/Invalid audio encoder start timestamp/);
});
test('W79 Opus full silent tail compensates native encoder delay without extending output',async()=>{
 for(const duration of [1,31/30])for(const delay of [0,312]){
  const p={...plan,duration},samples=Math.round(duration*30)*1600,step=960;
  const desc=Uint8Array.from([79,112,117,115,72,101,97,100,1,2,delay%256,delay>>8,128,187,0,0,0,0,0]);
  const frames=[],raw=[];
  class Data{constructor(opts){Object.assign(this,opts);frames.push(this);}close(){this.closed=true;}}
  class Encoder{
   static async isConfigSupported(){return {supported:true};}
   constructor(cb){this.cb=cb;this.encodeQueueSize=0;}
   configure(){}
   encode(d){const packet={byteLength:1,timestamp:d.timestamp,copyTo(a){a[0]=1;}};raw.push({timestamp:d.timestamp,data:Uint8Array.of(1)});this.cb.output(packet,{decoderConfig:{description:desc}});}
   async flush(){} // Native regression: no additional delay packet at flush.
   close(){}
  }
  const pcm={sampleRate:48000,numberOfChannels:2,length:samples,getChannelData:i=>new Float32Array(samples).fill(i?-.25:.25)};
  const result=await encodeAudio53(p,pcm,{format:'webm',Data,Encoder});
  assert.equal(frames.length,Math.ceil(samples/step)+1);
  assert.ok(frames.every(f=>f.closed&&f.numberOfFrames===step));
  assert.ok(frames.at(-1).data.every(n=>n===0));
  if(samples%step){const partial=frames.at(-2);assert.equal(partial.data[samples%step-1],.25);assert.equal(partial.data[samples%step],0);assert.equal(partial.data[step+samples%step-1],-.25);}
  assert.equal(result.packets.length,Math.ceil((samples+delay)/step));
  assert.equal(result.padding,result.packets.length*step-delay-samples);
  assert.equal(validateAudio53(p,result,'webm').samples,samples);
  assert.throws(()=>validateAudio53(p,{...result,packets:result.packets.slice(0,-1)},'webm'),/cover/);
  if(raw.length>result.packets.length)assert.throws(()=>validateAudio53(p,{description:desc,packets:raw},'webm'),/cover/);
  const broken=raw.map((x,i)=>i===raw.length-1?{...x,timestamp:x.timestamp+100}:x);
  assert.throws(()=>validateAudio53(p,{description:desc,packets:broken},'webm',{trimSilentTail:true}),/reordered/);
 }
});


test('AAC calibration measures a unique leading delay and rejects ambiguous or corrupted signals',()=>{
 const n=12288,delay=2112,maxDelay=3072,source=new Float32Array(n),decoded=new Float32Array(n+maxDelay);let seed=1;
 for(let i=0;i<n;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;source[i]=(seed/2147483648-1)*.1;}
 decoded.set(source,delay);assert.equal(measureAacDelay53(source,decoded,maxDelay),delay);
 assert.throws(()=>measureAacDelay53(source,new Float32Array(n+maxDelay),maxDelay),/reliably/);
 const wrong=decoded.slice();wrong.fill(0,7168+delay,9216+delay);assert.throws(()=>measureAacDelay53(source,wrong,maxDelay),/reliably/);
 const periodic=new Float32Array(n).fill(.1),repeat=new Float32Array(n+maxDelay).fill(.1);assert.throws(()=>measureAacDelay53(periodic,repeat,maxDelay),/reliably/);
});
// WebKit bug 302253 documents the 39-byte Apple descriptor with the
// reserved LSB clear (0x14). The published example is mono: adapt its
// ASC to a stereo fixture, and keep the mono case as a negative test.
const appleAacCookie=Uint8Array.of(3,128,128,128,34,0,0,0,4,128,128,128,20,0x40,0x14,
 0,24,0,0,0,0,0,0,0,0,0,5,128,128,128,2,0x11,0x90,6,128,128,128,1,2);
const standardAacCookie=appleAacCookie.slice();standardAacCookie[14]=0x15;
test('AAC config extracts only bounded valid Apple ES descriptors',()=>{
 const asc=Uint8Array.of(0x11,0x90);
 assert.equal(appleAacCookie.length,39);
 assert.deepEqual(aacSpecificConfig53(asc),asc);
 assert.deepEqual(aacSpecificConfig53(appleAacCookie),asc);
 assert.deepEqual(aacSpecificConfig53(standardAacCookie),asc);
 const mono=appleAacCookie.slice();mono[32]=0x88;assert.throws(()=>aacSpecificConfig53(mono),/ASC length 2, prefix 17,136/);
 for(const cut of [0,1,4,8,12,26,33,38])assert.throws(()=>aacSpecificConfig53(appleAacCookie.slice(0,cut)),/Invalid AAC/);
 for(const [offset,value] of [[1,0x81],[4,35],[7,0x80],[8,5],[12,19],[13,0x66],[14,0x11],[26,4],[30,3],[31,0x12],[32,0x88],[33,5],[37,2],[38,1]]){
  const corrupt=appleAacCookie.slice();corrupt[offset]=value;
  assert.throws(()=>aacSpecificConfig53(corrupt),/Invalid AAC/);
 }
 assert.throws(()=>aacSpecificConfig53(Uint8Array.of(...appleAacCookie,0)),/Invalid AAC/);
});
for(const desc of [Uint8Array.of(0x11,0x90),appleAacCookie,standardAacCookie])test('AAC native zero-timestamp delay is verified before muxing and invalid calibration fails closed ('+desc.length+' byte config, stream '+(desc[14]??'ASC')+')',async()=>{
 const delay=2112,samples=48000,step=1024,instances=[];
 class Data{constructor(o){Object.assign(this,o);}close(){this.closed=true;}}
 class Encoder{
  static async isConfigSupported(){return {supported:true};}
  constructor(cb){this.cb=cb;this.encodeQueueSize=0;this.frames=[];instances.push(this);}
  configure(){}
  encode(d){this.frames.push(d);}
  async flush(){for(let i=0;i<this.frames.length+3;i++)this.cb.output({byteLength:1,timestamp:Math.round(i*step*1e6/48000),copyTo(d){d[0]=1;}},{decoderConfig:{description:desc}});}
  close(){this.closed=true;}
 }
 class Chunk{constructor(o){Object.assign(this,o);}}
 class Decoder{
  constructor(cb){this.cb=cb;this.count=0;}
  configure(c){assert.deepEqual(c.description,desc);}
  decode(){this.count++;}
  async flush(){const probe=instances.at(-1),out=new Float32Array(this.count*step);for(const [i,d] of probe.frames.entries())out.set(d.data.subarray(0,step),delay+i*step);for(let i=0;i<this.count;i++){const pcm=out.subarray(i*step,(i+1)*step);this.cb.output({sampleRate:48000,numberOfChannels:2,numberOfFrames:step,copyTo(a){a.set(pcm);},close(){}});}}
  close(){}
 }
 const pcm={sampleRate:48000,numberOfChannels:2,length:samples,getChannelData:()=>new Float32Array(samples).fill(.1)};
 const result=await encodeAudio53(plan,pcm,{format:'mp4',Data,Encoder,Decoder,Chunk});
 assert.deepEqual(result.description,Uint8Array.of(0x11,0x90));assert.equal(result.priming,delay+step);assert.equal(result.samples,samples);assert.equal(result.packets.length,Math.ceil((samples+delay+step)/step));assert.ok(result.padding<step);
 assert.equal(validateAudio53(plan,result,'mp4').priming,delay+step);
 assert.ok(instances[0].frames[0].data.every(x=>x===0));assert.ok(instances[0].frames[1].data.every(x=>Math.abs(x-.1)<1e-6));assert.ok(instances.every(i=>i.closed&&i.frames.every(f=>f.closed)));
 if(desc[0]===3){
  const attempts=[];
  class ModernDecoder extends Decoder{
   configure(c){this.description=c.description;attempts.push(this);assert.deepEqual(c.description,attempts.length===1?desc:Uint8Array.of(0x11,0x90));}
   async flush(){if(this.description[0]===3){const e=new Error('InternalAudioDecoderCocoa decoding failed');this.cb.error(e);throw new DOMException('Decoder stopped after native error.','AbortError');}await super.flush();}
   close(){this.closed=true;}
  }
  const retried=await encodeAudio53(plan,pcm,{format:'mp4',Data,Encoder,Decoder:ModernDecoder,Chunk});
  assert.equal(retried.priming,delay+step);assert.deepEqual(retried.description,Uint8Array.of(0x11,0x90));assert.equal(attempts.length,2);assert.ok(attempts.every(a=>a.closed));
  class NoDecode extends Decoder{configure(){this.count=0;}async flush(){throw Error('Native decoder rejected.');}}
  await assert.rejects(encodeAudio53(plan,pcm,{format:'mp4',Data,Encoder,Decoder:NoDecode,Chunk}),/Native decoder rejected/);
  let badFrames=0;
  class InvalidFrame extends Decoder{configure(){badFrames++;}async flush(){this.cb.output({sampleRate:44100,numberOfChannels:2,numberOfFrames:step,close(){}});}}
  await assert.rejects(encodeAudio53(plan,pcm,{format:'mp4',Data,Encoder,Decoder:InvalidFrame,Chunk}),/Invalid AAC calibration decode/);
  assert.equal(badFrames,1);
  const controller=new AbortController();let abortAttempts=0;
  class CancelDecoder extends Decoder{configure(){abortAttempts++;}async flush(){controller.abort();throw Error('Cancelled during native decoding.');}}
  await assert.rejects(encodeAudio53(plan,pcm,{format:'mp4',Data,Encoder,Decoder:CancelDecoder,Chunk,signal:controller.signal}),e=>e.name==='AbortError');
  assert.equal(abortAttempts,1);
 }
 class BadDecoder extends Decoder{async flush(){}};
 await assert.rejects(encodeAudio53(plan,pcm,{format:'mp4',Data,Encoder,Decoder:BadDecoder,Chunk}),/hid encoder priming/);
 class BadTimestampEncoder extends Encoder{async flush(){const output=this.cb.output;this.cb.output=(c,m)=>output({...c,timestamp:c.timestamp===21333?21433:c.timestamp},m);await super.flush();}}
 await assert.rejects(encodeAudio53(plan,pcm,{format:'mp4',Data,Encoder:BadTimestampEncoder,Decoder,Chunk}),/index 1, count \d+, timestamp 21433, expected 21333/);
 class BadConfigEncoder extends Encoder{async flush(){const output=this.cb.output;this.cb.output=(c,m)=>output(c,{decoderConfig:{description:Uint8Array.of(0x12,0x10)}});await super.flush();}}
 await assert.rejects(encodeAudio53(plan,pcm,{format:'mp4',Data,Encoder:BadConfigEncoder,Decoder,Chunk}),/Invalid AAC decoder configuration before calibration/);
});

// Independent codec oracle for the actual deterministic calibration waveform.
test('AAC delay estimator recovers the priming from a real FFmpeg AAC bitstream',{skip:!available},()=>{
 const length=12288,step=1024,ref=new Float32Array(length),stereo=new Float32Array(length*2);let seed=0x46713781,low=0;
 for(let i=step;i<length-step;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;low=.88*low+.12*(seed/2147483648-1);ref[i]=low*.8;stereo[2*i]=stereo[2*i+1]=ref[i];}
 const run=(args,input)=>{const r=spawnSync('ffmpeg',['-v','error',...args],{input,timeout:30000,maxBuffer:1024*1024});assert.equal(r.status,0,r.stderr.toString());return r.stdout;};
 const encoded=run(['-f','f32le','-ar','48000','-ac','2','-i','pipe:0','-c:a','aac','-b:a','128k','-f','adts','pipe:1'],Buffer.from(stereo.buffer));
 const raw=run(['-f','aac','-i','pipe:0','-ac','1','-f','f32le','pipe:1'],encoded),decoded=new Float32Array(Uint8Array.from(raw).buffer);
 assert.equal(measureAacDelay53(ref,decoded,decoded.length-length),1024);
});
