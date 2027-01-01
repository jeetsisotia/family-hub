import {verifyContainer55} from '../../web/video-export-verify.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {frameSchedule52,muxVideo52,encodeAgain132,encodeOffline52,encoderCandidates52,keyframes84,h264SaysColour93,toneTable93,shifted93} from '../../web/video-offline-export.mjs';
const plan=(fps=30)=>({width:64,height:48,duration:1,fps,videoBitrate:500000,segments:[{clip:{start:0,end:1},speed:1,projectStart:0,projectEnd:1}]});
test('fixed timestamp schedule respects source trims, rates and sequence boundaries',()=>{
 const p={...plan(60),duration:2,segments:[{clip:{start:1,end:3},speed:2,projectStart:0,projectEnd:1},{clip:{start:4,end:4.5},speed:.5,projectStart:1,projectEnd:2}]};
 const f=frameSchedule52(p);assert.equal(f.length,120);assert.equal(f[0].sourceTime,1);assert.equal(f[60].sourceTime,4);assert.equal(f[60].timestamp,1e6);assert.equal(f.at(-1).timestamp+f.at(-1).duration,2e6);assert.ok(f.every((q,i)=>i===0||q.timestamp>f[i-1].timestamp));assert.throws(()=>frameSchedule52({...p,duration:3}));
});
const cmd=(c,args)=>{const r=spawnSync(c,args,{maxBuffer:20*1024*1024,timeout:30000});if(r.status!==0)throw Error(r.error?.message??r.stderr.toString());return r.stdout;};
const available=spawnSync('ffmpeg',['-version']).status===0&&spawnSync('ffprobe',['-version']).status===0;
const parseHex=s=>Uint8Array.from(Buffer.from(s.split('\n').filter(x=>x.includes(':')).map(x=>x.split(':')[1].trim().split(/\s{2,}/)[0].replace(/\s/g,'')).join(''),'hex'));
for(const format of ['mp4','webm'])test('W52 '+format+' muxer produces decodable 60 FPS media from actual encoded packets',{skip:!available},async()=>{
 const dir=await mkdtemp(join(tmpdir(),'sarah-mux-'));try{
  const input=join(dir,'source.'+format),output=join(dir,'output.'+format),p=plan(60);
  cmd('ffmpeg',['-v','error','-f','lavfi','-i','testsrc2=s=64x48:r=60:d=1','-an','-c:v',format==='mp4'?'libx264':'libvpx','-bf','0','-g','30','-pix_fmt','yuv420p','-y',input]);
  const s=JSON.parse(cmd('ffprobe',['-v','error','-select_streams','v:0','-show_streams','-show_packets','-show_data','-of','json',input]).toString());
  const packets=s.packets.map((q,i)=>({data:parseHex(q.data),timestamp:Math.round(i*1e6/p.fps),key:q.flags.includes('K')}));
  assert.equal(packets.length,60);assert.ok(packets.every((q,i)=>q.data.length===Number(s.packets[i].size)));
  const description=format==='mp4'?parseHex(s.streams[0].extradata):null;
  const color={primaries:'bt709',transfer:'bt709',matrix:'bt709',fullRange:true},blob=muxVideo52(p,packets,{format,codec:'vp8',description,color});assert.equal((await verifyContainer55(blob,{format,audio:false})).format,format);await writeFile(output,new Uint8Array(await blob.arrayBuffer()));
  const info=JSON.parse(cmd('ffprobe',['-v','error','-count_frames','-show_streams','-show_format','-of','json',output]).toString());
  assert.equal(info.streams.length,1);assert.equal(info.streams[0].width,64);assert.equal(info.streams[0].height,48);assert.equal(info.streams[0].nb_read_frames,'60');assert.equal(info.streams[0].r_frame_rate,'60/1');assert.equal(info.streams[0].color_range,format==='webm'?'pc':'tv','WebM says that its colours are full range; an MP4 label says limited');
  assert.ok(Math.abs(Number(info.format.duration)-1)<.03);cmd('ffmpeg',['-v','error','-i',output,'-f','null','-']);cmd('ffmpeg',['-v','error','-ss','0.8','-i',output,'-frames:v','1','-f','null','-']);
  assert.throws(()=>muxVideo52(p,packets.slice(1),{format,codec:'vp8',description}));
  assert.throws(()=>muxVideo52(p,packets,{format,codec:'vp8',description,limit:1}));
 }finally{await rm(dir,{recursive:true,force:true});}
});
test('mock encoder closes all frames and encoder, honors requested preference and cancellation',async()=>{
 let closed=0,encoderClosed=0,config,encoded=0;
 class Frame{constructor(_canvas,opts){Object.assign(this,opts);}close(){closed++;}}
 class Encoder{
  static async isConfigSupported(){return {supported:true};}
  constructor(cb){this.cb=cb;this.encodeQueueSize=0;}
  configure(c){config=c;}
  encode(frame,opts){encoded++;this.cb.output({byteLength:2,timestamp:frame.timestamp,type:opts.keyFrame?'key':'delta',copyTo(a){a.set([0,1]);}});}
  async flush(){}
  close(){encoderClosed++;}
 }
 const p=plan(),r=await encodeOffline52(p,{format:'webm',hardware:'prefer-hardware',Encoder,Frame,draw:async()=>({})});
 assert.equal(r.duration,1);assert.equal(closed,30);assert.equal(encoded,30);assert.equal(encoderClosed,1);assert.equal(config.hardwareAcceleration,'prefer-hardware');
 const controller=new AbortController();await assert.rejects(encodeOffline52(p,{format:'webm',hardware:'prefer-software',Encoder,Frame,signal:controller.signal,draw:async()=>{controller.abort();return {};}}),/cancelled/);assert.equal(encoderClosed,2);
 assert.equal(encoderCandidates52({...p,width:3840,height:2160,fps:60},'mp4')[0].codec,'avc1.640034');
});


test('W74 WebCodecs timestamp rounding is bounded without accepting missing or reordered frames',async()=>{
 class Frame{constructor(_,opts){Object.assign(this,opts);}close(){}}
 class Encoder{
  static async isConfigSupported(){return {supported:true};}
  constructor(cb){this.cb=cb;this.encodeQueueSize=0;}
  configure(){}
  encode(frame,opts){this.cb.output({byteLength:1,timestamp:frame.timestamp+(frame.timestamp?1:0),type:opts.keyFrame?'key':'delta',copyTo(a){a[0]=opts.keyFrame?0:1;}});}
  async flush(){}
  close(){}
 }
 const options={format:'webm',hardware:'no-preference',Frame,draw:async()=>({})};
 assert.equal((await encodeOffline52(plan(),{...options,Encoder})).duration,1);
 class BadEncoder extends Encoder{
  encode(frame,opts){super.encode({...frame,timestamp:frame.timestamp===33333?66667:frame.timestamp},opts);}
 }
 await assert.rejects(encodeOffline52(plan(),{...options,Encoder:BadEncoder}),/frame 1 .*33333.*66668/);
});

const syncSamples84=bytes=>{const b=Buffer.from(bytes),i=b.indexOf('stss')+8,n=b.readUInt32BE(i);return Array.from({length:n},(_,k)=>b.readUInt32BE(i+4+k*4));};
test('W84 only frames that decode on their own are listed as keyframes, whatever the encoder labels them',{skip:!available},async()=>{
 const dir=await mkdtemp(join(tmpdir(),'sarah-key-'));try{
  for(const [format,codec,encoder,first] of [['mp4','avc',['libx264'],1],['webm','vp8',['libvpx'],0],['webm','vp9',['libvpx-vp9','-lag-in-frames','0','-auto-alt-ref','0'],0]]){
   const input=join(dir,codec+'.'+format),p=plan(60);
   cmd('ffmpeg',['-v','error','-f','lavfi','-i','testsrc2=s=64x48:r=60:d=1','-an','-c:v',...encoder,'-bf','0','-g','30','-keyint_min','30','-pix_fmt','yuv420p','-y',input]);
   const s=JSON.parse(cmd('ffprobe',['-v','error','-select_streams','v:0','-show_streams','-show_packets','-show_data','-of','json',input]).toString());
   const truth=s.packets.map(q=>q.flags.includes('K')),description=codec==='avc'?parseHex(s.streams[0].extradata):null;
   const packets=s.packets.map((q,i)=>({data:parseHex(q.data),timestamp:Math.round(i*1e6/60),key:true}));
   assert.deepEqual(truth.flatMap((k,i)=>k?[i]:[]),[0,30],codec);
   assert.deepEqual(keyframes84(packets,codec,description).map(q=>q.key),truth,codec);
   const blob=muxVideo52(p,packets,{format,codec,description});
   if(first)assert.deepEqual(syncSamples84(await blob.arrayBuffer()),[1,31]);
   const late=packets.slice(1).concat(packets[0]).map((q,i)=>({...q,timestamp:Math.round(i*1e6/60)}));
   assert.throws(()=>muxVideo52(p,late,{format,codec,description}),/does not start with a keyframe/);
  }
  const avcc=Uint8Array.of(1,100,0,40,255,225,0);
  for(const bad of [[0,0,0,9,0x65],[0,0,0,0],[0,0]])assert.throws(()=>keyframes84([{data:Uint8Array.from(bad)}],'avc',avcc),/Invalid AVC frame/);
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('W93 tones: the correction undoes the lighter greys Safari reads, and nothing else triggers it',()=>{
  const table=toneTable93();
  // Measured in WebKit 26.5 on macOS: stored 0,31,64,128,192,255 was read as 0,35,73,140,200,255.
  for(const [read,stored] of [[0,0],[35,31],[73,64],[140,128],[200,192],[255,255]])assert.ok(Math.abs(table[read]-stored)<=1,read+' became '+table[read]);
  assert.equal(shifted93([35,73,140,200]),true);
  for(const greys of [[32,64,128,192],[29,62,126,189],[0,0,0,0],[25,56,119,185],[]])assert.equal(shifted93(greys),false);
});

test('W93 MP4 names the colour formula only when H.264 does not',{skip:!available},async()=>{
 const dir=await mkdtemp(join(tmpdir(),'sarah-colr-'));try{
  const p={...plan(30)},color={primaries:'bt709',transfer:'bt709',matrix:'bt709',fullRange:true};
  for(const [name,extra,says] of [['none',[],false],['high',['-profile:v','high'],false],['baseline',['-profile:v','baseline'],false],['matrices',['-profile:v','high','-x264-params','cqm=jvt'],false],['range',['-x264-params','fullrange=on'],true],['labelled',['-x264-params','colorprim=smpte170m:transfer=smpte170m:colormatrix=smpte170m'],true]]){
   const input=join(dir,name+'.mp4'),output=join(dir,name+'-out.mp4');
   cmd('ffmpeg',['-v','error','-f','lavfi','-i','color=red:s=64x48:r=30:d=1','-an','-c:v','libx264','-bf','0','-g','30','-pix_fmt','yuv420p',...extra,'-y',input]);
   const s=JSON.parse(cmd('ffprobe',['-v','error','-select_streams','v:0','-show_streams','-show_packets','-show_data','-of','json',input]).toString()),description=parseHex(s.streams[0].extradata);
   assert.equal(h264SaysColour93(description),says,name);
   const packets=s.packets.map((q,i)=>({data:parseHex(q.data),timestamp:Math.round(i*1e6/30),key:q.flags.includes('K')}));
   const read=async color=>{const blob=muxVideo52(p,packets,{format:'mp4',description,color});assert.equal((await verifyContainer55(blob,{format:'mp4',audio:false})).format,'mp4');await writeFile(output,new Uint8Array(await blob.arrayBuffer()));return JSON.parse(cmd('ffprobe',['-v','error','-count_frames','-show_streams','-of','json',output]).toString()).streams[0];};
   const got=await read(color);assert.equal(got.nb_read_frames,'30');assert.equal(got.color_space,name==='range'?undefined:says?'smpte170m':'bt709',name);if(name==='range')assert.equal(got.color_range,'pc');
   if(name==='none')assert.equal((await read(null)).color_space,undefined,'no label without evidence');
  }
  for(const bad of [null,new Uint8Array(7),Uint8Array.from([1,100,0,40,255,225,0,4,103,100,0,40])])assert.equal(h264SaysColour93(bad),null);
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('W132 an encoder that gives up is started once more from the first picture; other faults and a second time are not',async()=>{
 let made=0,closed=0,fail=1,how='flush',sent=[];const gone=()=>Object.assign(new Error('Encoding task did not complete'),{name:'EncodingError'});
 class Frame{constructor(_,opts){Object.assign(this,opts);}close(){}}
 class Encoder{
  static async isConfigSupported(){return {supported:true};}
  constructor(cb){made++;this.cb=cb;this.encodeQueueSize=0;}
  configure(){}
  encode(frame,opts){if(how==='callback'&&fail&&frame.timestamp>5e5){fail--;this.cb.error(gone());return;}sent.push(frame.timestamp);this.cb.output({byteLength:1,timestamp:frame.timestamp,type:opts.keyFrame?'key':'delta',copyTo(a){a[0]=opts.keyFrame?0:1;}});}
  async flush(){if(how==='flush'&&fail){fail--;throw gone();}}
  close(){closed++;}
 }
 const work=signal=>encodeOffline52(plan(),{format:'webm',hardware:'no-preference',Encoder,Frame,signal,draw:async()=>({})});
 for(how of ['flush','callback']){fail=1;made=closed=0;let told=0;const r=await encodeAgain132(()=>{sent=[];return work();},{again:()=>told++});assert.equal(r.duration,1);assert.equal(told,1);assert.equal(made,2);assert.equal(closed,2);assert.equal(sent.length,30);assert.equal(sent[0],0);}
 fail=2;how='flush';made=0;await assert.rejects(encodeAgain132(()=>work()),/did not complete/);assert.equal(made,2,'never a third time');
 let tries=0;await assert.rejects(encodeAgain132(async()=>{tries++;throw new Error('The player kept showing an older picture.');}),/older picture/);assert.equal(tries,1);
 const c=new AbortController();tries=0;fail=1;await assert.rejects(encodeAgain132(()=>{tries++;c.abort();return work(c.signal);},{signal:c.signal}));assert.equal(tries,1);
});
