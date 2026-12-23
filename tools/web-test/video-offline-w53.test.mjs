import {verifyContainer55} from '../../web/video-export-verify.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import * as core from '../../web/video-editor-core.mjs';
import {encodeAudio53,muxVideo52,validateAudio53} from '../../web/video-offline-export.mjs';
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

test('W73 AAC tail is zero-padded per channel even when the encoder discards partial frames',async()=>{
  const desc=Uint8Array.of(0x11,0x90),samples=48000,step=1024;
  let final,closed=0;
  class Data{constructor(opts){Object.assign(this,opts);}close(){closed++;}}
  class Encoder{
    static async isConfigSupported(){return {supported:true};}
    constructor(cb){this.cb=cb;this.encodeQueueSize=0;}
    configure(c){assert.equal(c.codec,'mp4a.40.2');}
    encode(d){if(d.numberOfFrames!==step)return;final=d;this.cb.output({byteLength:1,timestamp:d.timestamp,copyTo(a){a[0]=1;}},{decoderConfig:{description:desc}});}
    async flush(){}
    close(){}
  }
  const pcm={sampleRate:48000,numberOfChannels:2,length:samples,getChannelData:i=>new Float32Array(samples).fill(i?-.25:.25)};
  const result=await encodeAudio53(plan,pcm,{format:'mp4',Encoder,Data});
  const n=samples%step;
  assert.equal(closed,Math.ceil(samples/step));assert.equal(result.samples,samples);
  assert.equal(result.padding,step-n);assert.equal(final.data[n-1],.25);assert.equal(final.data[n],0);
  assert.equal(final.data[step+n-1],-.25);assert.equal(final.data[step+n],0);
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
