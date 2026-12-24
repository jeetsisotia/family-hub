// W52/W53 bounded WebCodecs export. No dependencies or remote media.
// MP4 uses AVC length-prefixed samples without reordered timestamps; WebM
// uses VP8/VP9 blocks and keyframe cues. W53 adds AAC and Opus.
const bytes=(...v)=>Uint8Array.from(v);
const ascii=s=>Uint8Array.from(s,c=>c.charCodeAt(0));
const concat=(...parts)=>{const a=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let pos=0;for(const p of parts){a.set(p,pos);pos+=p.length;}return a;};
const uint=(n,len)=>{if(!Number.isSafeInteger(n)||n<0||n>=2**(8*len))throw new Error('Invalid container integer.');const a=new Uint8Array(len);for(let i=len-1;i>=0;i--){a[i]=n%256;n=Math.floor(n/256);}return a;};
const u16=n=>uint(n,2),u32=n=>uint(n,4),zero=n=>new Uint8Array(n);
const box=(type,...p)=>concat(u32(8+p.reduce((n,a)=>n+a.length,0)),ascii(type),...p);
const full=(type,version,flags,...p)=>box(type,bytes(version),uint(flags,3),...p);
const matrix9=()=>concat(u32(65536),zero(12),u32(65536),zero(12),u32(0x40000000));
const MAX=100*1024*1024;
export function frameSchedule52(plan){
  const fps=plan.fps??30;if(![30,60].includes(fps)||!Number.isFinite(plan.duration)||plan.duration<1||plan.duration>60||!Array.isArray(plan.segments)||!plan.segments.length)throw new Error('Invalid offline render plan.');
  let end=0;for(const s of plan.segments){if(!s.clip||!Number.isFinite(s.speed)||s.speed<=0||Math.abs(s.projectStart-end)>1e-8||!Number.isFinite(s.projectEnd)||s.projectEnd<=s.projectStart||Math.abs((s.clip.end-s.clip.start)/s.speed-(s.projectEnd-s.projectStart))>1e-8)throw new Error('Invalid offline segment.');end=s.projectEnd;}if(Math.abs(end-plan.duration)>1e-8)throw new Error('Invalid offline duration.');
  const count=Math.max(1,Math.round(plan.duration*fps)),frames=[];let index=0;
  for(let i=0;i<count;i++){const time=i/fps;while(index+1<plan.segments.length&&time>=plan.segments[index].projectEnd)index++;
    const s=plan.segments[index],sourceTime=Math.max(s.clip.start,Math.min(s.clip.end-1e-6,s.clip.start+(time-s.projectStart)*s.speed));
    frames.push({index,sourceTime,timestamp:Math.round(i*1e6/fps),duration:Math.round((i+1)*1e6/fps)-Math.round(i*1e6/fps),key:i===0||i%(fps*2)===0});
  }return frames;
}
function checkPackets(plan,packets,limit){
  const count=Math.round(plan.duration*plan.fps);if(!Number.isSafeInteger(limit)||limit<1||limit>MAX||packets.length!==count||!packets[0]?.key)throw new Error('Incomplete offline video (expected '+count+' frames, received '+packets.length+').');
  let total=0;for(const [i,p] of packets.entries()){if(!(p.data instanceof Uint8Array)||!p.data.length||p.timestamp!==Math.round(i*1e6/plan.fps))throw new Error('Reordered or missing encoded frames at frame '+i+' (expected '+Math.round(i*1e6/plan.fps)+' µs, received '+p.timestamp+' µs).');total+=p.data.length;if(total>limit)throw new Error('Offline export exceeded its buffer.');}return total;
}
// WebCodecs AAC specifies AudioSpecificConfig, but older Apple WebKit
// encoders return the CoreAudio compression magic cookie (ES_Descriptor).
// Extract only a structurally valid MPEG-4 audio DecoderSpecificInfo;
// never put the entire descriptor inside another MP4 esds box.
export function aacSpecificConfig53(description){
  const invalid=(detail='')=>new Error('Invalid AAC decoder configuration before calibration (length '+(description?.length??0)+', prefix '+(description instanceof Uint8Array?Array.from(description.subarray(0,2)).join(','):'missing')+(detail?', '+detail:'')+').');
  if(!(description instanceof Uint8Array)||description.length<2||description.length>64)throw invalid();
  let config=description;
  if(description[0]===3){
    const read=(start,limit,tag)=>{
      if(start>=limit||description[start++]!==tag)throw invalid();
      let length=0;
      for(let i=0;i<4;i++){
        if(start>=limit)throw invalid();
        const value=description[start++];length=length*128+(value&127);
        if(!(value&128)){
          if(length>limit-start)throw invalid();
          return {start,end:start+length};
        }
      }
      throw invalid();
    };
    const es=read(0,description.length,3);
    // ES_ID and priority are immaterial. Optional dependency, URL and
    // OCR fields are not part of the local single-stream encoder cookie.
    if(es.end!==description.length||es.end-es.start<3||(description[es.start+2]&0xe0))throw invalid();
    const decoder=read(es.start+3,es.end,4);
    // CoreAudio/WebKit bug 302253 emits 0x14 (reserved LSB clear),
    // while ISO audio stream descriptors normally use 0x15. Accept only
    // these two exact audio stream values; still validate the actual ASC.
    if(decoder.end-decoder.start<13||description[decoder.start]!==0x40||![0x14,0x15].includes(description[decoder.start+1]))throw invalid('decoder type '+description[decoder.start]+', stream '+description[decoder.start+1]);
    const specific=read(decoder.start+13,decoder.end,5);
    if(specific.end!==decoder.end)throw invalid();
    const sl=read(decoder.end,es.end,6);
    if(sl.end!==es.end||sl.end-sl.start!==1||description[sl.start]!==2)throw invalid();
    config=description.slice(specific.start,specific.end);
  }
  if(config.length<2||config[0]!==0x11||(config[1]&0xf8)!==0x90)throw invalid('ASC length '+config.length+', prefix '+Array.from(config.subarray(0,2)).join(','));
  return config;
}
// A fixed 48 kHz stereo mix has exact sample boundaries at 30/60 FPS.
export function validateAudio53(plan,audio,format,{trimSilentTail=false,tailBlocks=2}={}){
  const samples=Math.round(plan.duration*plan.fps)*48000/plan.fps;
  const step=format==='mp4'?1024:960,desc=audio.description,packets=audio.packets;
  if(!['mp4','webm'].includes(format)||![30,60].includes(plan.fps)||!Number.isInteger(samples)||samples<48000||samples>2880000||!Array.isArray(packets)||!packets.length||packets.length>Math.ceil(samples/step)+6+tailBlocks||
     !(desc instanceof Uint8Array))throw new Error('Invalid offline audio configuration.');
  let priming=0;
  const first=packets[0].timestamp;
  if(!Number.isFinite(first)||first>0||first< -120000)throw new Error('Invalid audio encoder start timestamp.');
  if(format==='mp4'){
    if(desc.length<2||desc.length>64||desc[0]!==0x11||(desc[1]&0xf8)!==0x90)throw new Error('Expected AAC-LC 48 kHz stereo decoder configuration.');
    priming=Math.round(-first*48000/1e6);
  }else{
    if(desc.length!==19||String.fromCharCode(...desc.slice(0,8))!=='OpusHead'||desc[8]!==1||desc[9]!==2||desc[18]!==0)throw new Error('Expected stereo OpusHead decoder configuration.');
    priming=desc[10]+desc[11]*256;
    if(priming>5760||first<0&&Math.abs(priming+first*48000/1e6)>1)throw new Error('Inconsistent Opus encoder delay.');
  }
  let total=0;
  packets.forEach((p,i)=>{
    if(!(p.data instanceof Uint8Array)||!p.data.length||p.data.length>65536||
       !Number.isSafeInteger(p.timestamp)||Math.abs(p.timestamp-first-i*step*1e6/48000)>2)throw new Error('Missing or reordered audio packets.');
    total+=p.data.length;
  });
  let retained=packets,padding=packets.length*step-priming-samples;
  // Only the encoder path, which supplied explicit zero padding, may
  // remove complete packets beyond the requested decoded sample range.
  // Check every packet above before trimming; never hide a missing packet.
  if(trimSilentTail&&(format==='webm'||format==='mp4'&&priming>0)&&padding>=step&&padding<(tailBlocks+1)*step){
    const extra=Math.floor(padding/step);
    retained=packets.slice(0,-extra);padding-=extra*step;
    total=retained.reduce((sum,p)=>sum+p.data.length,0);
  }
  if(padding<0||padding>=step)throw new Error('Encoded audio does not cover the video duration exactly ('+format+', samples '+samples+', packets '+packets.length+', priming '+priming+', padding '+padding+').');
  return {...audio,packets:retained,samples,step,priming,padding,total};
}
function descriptor(tag,...parts){
  const data=concat(...parts);if(data.length>=128)throw new Error('Oversized AAC descriptor.');return concat(bytes(tag,data.length),data);
}
function audioMp4(plan,a,offset,duration){
  const n=a.packets.length,desc=a.description;
  const esds=full('esds',0,0,descriptor(3,u16(2),bytes(0),descriptor(4,bytes(0x40,0x15),zero(3),u32(plan.audioBitrate??128000),u32(plan.audioBitrate??128000),descriptor(5,desc)),descriptor(6,bytes(2))));
  const mp4a=box('mp4a',zero(6),u16(1),zero(8),u16(2),u16(16),zero(4),u32(48000*65536),esds);
  const tkhd=full('tkhd',0,7,zero(8),u32(2),zero(4),u32(duration),zero(8),zero(4),u16(256),zero(2),matrix9(),zero(8));
  const edts=box('edts',full('elst',0,0,u32(1),u32(duration),u32(a.priming),u16(1),u16(0)));
  const mdhd=full('mdhd',0,0,zero(8),u32(48000),u32(n*a.step),u16(0x55c4),zero(2));
  const hdlr=full('hdlr',0,0,zero(4),ascii('soun'),zero(12),ascii('SoundHandler'),bytes(0));
  const dinf=box('dinf',full('dref',0,0,u32(1),full('url ',0,1)));
  const stbl=box('stbl',full('stsd',0,0,u32(1),mp4a),full('stts',0,0,u32(1),u32(n),u32(a.step)),
    full('stsc',0,0,u32(1),u32(1),u32(n),u32(1)),full('stsz',0,0,u32(0),u32(n),...a.packets.map(p=>u32(p.data.length))),full('stco',0,0,u32(1),u32(offset)));
  return box('trak',tkhd,edts,box('mdia',mdhd,hdlr,box('minf',full('smhd',0,0,zero(4)),dinf,stbl)));
}
// An encoder's own 'key' label is not reliable: WebKit on Linux marks ordinary
// predicted frames as key, and a player that seeks to one shows grey. Read
// the frame itself. A file whose first frame is not a real keyframe is refused.
export function keyframes84(packets,codec,description){
  const isKey=codec==='vp8'?d=>!(d[0]&1):codec==='vp9'?d=>{
    // frame_marker(2) profile(2) [reserved, profile 3] show_existing frame_type
    if(d[0]>>6!==2)throw new Error('Invalid VP9 frame.');const shift=(d[0]>>4&3)===3?2:3;return !(d[0]>>shift&1)&&!(d[0]>>shift-1&1);
  }:d=>{
    const size=(description[4]&3)+1;let key=false,at=0;
    while(at<d.length){
      if(at+size>=d.length)throw new Error('Invalid AVC frame.');let length=0;for(let i=0;i<size;i++)length=length*256+d[at+i];at+=size;
      if(!length||at+length>d.length)throw new Error('Invalid AVC frame.');if((d[at]&31)===5)key=true;at+=length;
    }return key;
  };
  const checked=packets.map(p=>({...p,key:isKey(p.data)}));
  if(!checked[0]?.key)throw new Error('Offline video does not start with a keyframe.');
  return checked;
}
function mp4(plan,packets,description,total,audio){
  if(!(description instanceof Uint8Array)||description.length<7||description[0]!==1||description.length>65536)throw new Error('Missing AVC decoder configuration.');
  packets=keyframes84(packets,'avc',description);
  const {width:w,height:h,fps}=plan,n=packets.length;
  const ftyp=box('ftyp',ascii('isom'),u32(512),ascii('isomiso2avc1mp41'));
  const mdatHeader=concat(u32(8+total+(audio?.total??0)),ascii('mdat'));
  const mvhd=full('mvhd',0,0,zero(8),u32(fps),u32(n),u32(65536),u16(256),zero(10),matrix9(),zero(24),u32(audio?3:2));
  const tkhd=full('tkhd',0,7,zero(8),u32(1),zero(4),u32(n),zero(8),zero(8),matrix9(),u32(w*65536),u32(h*65536));
  const mdhd=full('mdhd',0,0,zero(8),u32(fps),u32(n),u16(0x55c4),zero(2));
  const hdlr=full('hdlr',0,0,zero(4),ascii('vide'),zero(12),ascii('VideoHandler'),bytes(0));
  const vmhd=full('vmhd',0,1,zero(8));
  const dinf=box('dinf',full('dref',0,0,u32(1),full('url ',0,1)));
  const avc1=box('avc1',zero(6),u16(1),zero(16),u16(w),u16(h),u32(0x00480000),u32(0x00480000),zero(4),u16(1),zero(32),u16(24),u16(65535),box('avcC',description));
  const stsd=full('stsd',0,0,u32(1),avc1),stts=full('stts',0,0,u32(1),u32(n),u32(1)),stsc=full('stsc',0,0,u32(1),u32(1),u32(n),u32(1));
  const stsz=full('stsz',0,0,u32(0),u32(n),...packets.map(p=>u32(p.data.length))),stco=full('stco',0,0,u32(1),u32(ftyp.length+8));
  const keys=packets.flatMap((p,i)=>p.key?[u32(i+1)]:[]),stss=full('stss',0,0,u32(keys.length),...keys);
  const moov=box('moov',mvhd,box('trak',tkhd,box('mdia',mdhd,hdlr,box('minf',vmhd,dinf,box('stbl',stsd,stts,stsc,stsz,stco,stss)))),...(audio?[audioMp4(plan,audio,ftyp.length+8+total,n)]:[]));
  return new Blob([ftyp,mdatHeader,...packets.map(p=>p.data),...(audio?.packets.map(p=>p.data)??[]),moov],{type:'video/mp4'});
}
const id=s=>Uint8Array.from(s.match(/../g),x=>parseInt(x,16));
function vint(n){for(let len=1;len<=4;len++)if(n<2**(7*len)-1){const a=uint(n,len);a[0]|=1<<(8-len);return a;}throw new Error('EBML element too large.');}
const integer=n=>uint(n,n<256?1:n<65536?2:n<16777216?3:4);
const eb=(name,...p)=>concat(id(name),vint(p.reduce((n,a)=>n+a.length,0)),...p);
const ei=(name,n)=>eb(name,integer(n)),es=(name,s)=>eb(name,ascii(s));
const float=n=>{const b=new Uint8Array(8);new DataView(b.buffer).setFloat64(0,n);return b;};
const ebHead=(name,size)=>concat(id(name),vint(size));
function webm(plan,packets,codec,audio){
  if(!['vp8','vp9'].includes(codec))throw new Error('Unsupported WebM codec.');
  packets=keyframes84(packets,codec);
  const header=eb('1a45dfa3',ei('4286',1),ei('42f7',1),ei('42f2',4),ei('42f3',8),es('4282','webm'),ei('4287',4),ei('4285',2));
  const info=eb('1549a966',ei('2ad7b1',1000000),eb('4489',float(packets.length*1000/plan.fps)),es('4d80','SARAH'),es('5741','SARAH'));
  const tracks=eb('1654ae6b',eb('ae',ei('d7',1),ei('73c5',1),ei('83',1),ei('9c',0),es('86',codec==='vp8'?'V_VP8':'V_VP9'),ei('23e383',Math.round(1e9/plan.fps)),eb('e0',ei('b0',plan.width),ei('ba',plan.height))),...(audio?[eb('ae',ei('d7',2),ei('73c5',2),ei('83',2),ei('9c',0),es('86','A_OPUS'),eb('63a2',audio.description),
    ei('56aa',Math.round(audio.priming*1e9/48000)),ei('56bb',80000000),eb('e1',eb('b5',float(48000)),ei('9f',2)))]:[]));
  const clusters=[],cues=[];let pos=info.length+tracks.length,group=[];
  const flush=()=>{if(!group.length)return;const t=Math.round(group[0].timestamp/1000),parts=[ei('e7',t)];
    for(const p of group){const delta=Math.round(p.timestamp/1000)-t;if(delta<0||delta>32767)throw new Error('Invalid cluster timestamp.');const block=concat(bytes(p.audio?0x82:0x81),u16(delta),bytes(p.audio||p.key?0x80:0));
      if(p.padding){block[3]=0;parts.push(eb('a0',eb('a1',block,p.data),eb('75a2',u32(Math.round(p.padding*1e9/48000)))));}
      else parts.push(ebHead('a3',block.length+p.data.length),block,p.data);}
    const head=ebHead('1f43b675',parts.reduce((n,p)=>n+p.length,0));if(group[0].key)cues.push(eb('bb',ei('b3',t),eb('b7',ei('f7',1),ei('f1',pos))));clusters.push(head,...parts);pos+=head.length+parts.reduce((n,p)=>n+p.length,0);group=[];
  };
  const interleaved=audio?[...packets,...audio.packets.map((p,i)=>({...p,audio:true,timestamp:i*20000,padding:i===audio.packets.length-1?audio.padding:0}))].sort((a,b)=>a.timestamp-b.timestamp||Number(!!a.audio)-Number(!!b.audio)):packets;
  for(const p of interleaved){if(group.length&&(!p.audio&&p.key||p.timestamp-group[0].timestamp>30e6))flush();group.push(p);}flush();
  const cue=eb('1c53bb6b',...cues),segment=ebHead('18538067',pos+cue.length);
  return new Blob([header,segment,info,tracks,...clusters,cue],{type:'video/webm'});
}
export function muxVideo52(plan,packets,{format,codec,description,limit=MAX,audio=null}){
  if(![30,60].includes(plan.fps)||![plan.width,plan.height].every(x=>Number.isInteger(x)&&x>=2&&x<=3840&&x%2===0)||plan.duration<1||plan.duration>60)throw new Error('Invalid offline container plan.');
  const total=checkPackets(plan,packets,limit),a=audio?validateAudio53(plan,audio,format):null;
  if(total+(a?.total??0)>limit)throw new Error('Combined audio/video exceeds export buffer.');
  const blob=format==='mp4'?mp4(plan,packets,description,total,a):format==='webm'?webm(plan,packets,codec,a):null;
  if(!blob||blob.size>limit)throw new Error('Container exceeded the export buffer.');return blob;
}
export function encoderCandidates52(plan,format,hardware='no-preference'){
  if(!['no-preference','prefer-hardware','prefer-software'].includes(hardware))throw new Error('Invalid hardware preference.');
  const base={width:plan.width,height:plan.height,bitrate:plan.videoBitrate,framerate:plan.fps,hardwareAcceleration:hardware,latencyMode:'realtime'};
  return format==='mp4'?[{...base,codec:plan.width*plan.height>1920*1080?(plan.fps===60?'avc1.640034':'avc1.640033'):(plan.fps===60?'avc1.64002a':'avc1.640028'),avc:{format:'avc'}}]:format==='webm'?[{...base,codec:'vp8'},{...base,codec:'vp09.00.51.08'}]:[];
}
export async function supportedEncoder52(plan,format,hardware,Encoder=globalThis.VideoEncoder){
  if(typeof Encoder?.isConfigSupported!=='function')return null;
  for(const config of encoderCandidates52(plan,format,hardware))try{const r=await Encoder.isConfigSupported(config);if(r.supported)return config;}catch{}return null;
}
function check(signal){if(signal?.aborted)throw new DOMException('Offline export cancelled.','AbortError');}
function bounded(work,signal,ms=12000){return new Promise((resolve,reject)=>{let done=false,timer;const cancel=()=>finish(new DOMException('Offline export cancelled.','AbortError'));const finish=(err,v)=>{if(done)return;done=true;clearTimeout(timer);signal?.removeEventListener('abort',cancel);err?reject(err):resolve(v);};timer=setTimeout(()=>finish(new Error('Offline encoder timed out.')),ms);signal?.addEventListener('abort',cancel,{once:true});Promise.resolve(work).then(v=>finish(null,v),finish);if(signal?.aborted)cancel();});}
export async function encodeOffline52(plan,{format,hardware,signal,draw,onProgress=()=>{},Encoder=globalThis.VideoEncoder,Frame=globalThis.VideoFrame,audio=null}){
  const frames=frameSchedule52(plan),limit=plan.recordingByteLimit??MAX,audioBytes=audio?validateAudio53(plan,audio,format).total:0;check(signal);
  const config=await bounded(supportedEncoder52(plan,format,hardware,Encoder),signal);if(!config||typeof Frame!=='function')throw new Error('No compatible WebCodecs video encoder for these settings.');
  let failure=null,description=null,total=0;const packets=[];
  const encoder=new Encoder({error:e=>{failure=e;},output:(chunk,meta)=>{try{if(failure)return;const desc=meta?.decoderConfig?.description;if(desc&&format==='mp4'){const a=new Uint8Array(desc instanceof ArrayBuffer?desc:desc.buffer,desc.byteOffset??0,desc.byteLength);if(description&&(a.length!==description.length||a.some((v,i)=>v!==description[i])))throw new Error('Encoder changed AVC configuration.');description=a.slice();}
    // Some native encoders round rational timestamps by a microsecond.
    // Require one in-order packet per scheduled frame; normalize only
    // sub-frame rounding, never missing, duplicate or reordered frames.
    const expected=frames[packets.length]?.timestamp,actual=chunk.timestamp;
    if(expected===undefined||!Number.isSafeInteger(actual)||Math.abs(actual-expected)>2)throw new Error('Reordered or missing encoded frames at frame '+packets.length+' (expected '+expected+' µs, received '+actual+' µs).');
    total+=chunk.byteLength;if(total+audioBytes>limit)throw new Error('Offline export exceeded its buffer.');const data=new Uint8Array(chunk.byteLength);chunk.copyTo(data);packets.push({timestamp:expected,key:chunk.type==='key',data});
  }catch(e){failure=e;}}});
  try{
    encoder.configure(config);
    for(const [i,f] of frames.entries()){
      check(signal);if(failure)throw failure;
      const canvas=await draw(f);check(signal);const frame=new Frame(canvas,{timestamp:f.timestamp,duration:f.duration});
      try{encoder.encode(frame,{keyFrame:f.key});}finally{frame.close();}
      if(encoder.encodeQueueSize>=8)await bounded(encoder.flush(),signal);if(failure)throw failure;onProgress((i+1)/frames.length*.95);
    }
    await bounded(encoder.flush(),signal);check(signal);if(failure)throw failure;
    const blob=muxVideo52(plan,packets,{format,codec:config.codec==='vp8'?'vp8':'vp9',description,limit,audio});onProgress(1);
    return {blob,ext:format,duration:frames.length/plan.fps};
  }finally{try{encoder.close();}catch{}packets.length=0;}
}

// W53: PCM is already mixed by the editor. Encode bounded stereo chunks
// without retaining AudioData or relying on wall-clock playback.
export async function supportedAudioEncoder53(plan,format,Encoder=globalThis.AudioEncoder){
  if(typeof Encoder?.isConfigSupported!=='function'||!['mp4','webm'].includes(format))return null;
  const config={codec:format==='mp4'?'mp4a.40.2':'opus',sampleRate:48000,numberOfChannels:2,bitrate:plan.audioBitrate??128000};
  try{return (await bounded(Encoder.isConfigSupported(config)))?.supported?config:null;}catch{return null;}
}
// AAC implementations may timestamp the first packet at zero despite
// codec priming. Never infer delay from the excess packet count: leading
// samples and trailing padding cannot be distinguished by count alone.
// Calibrate the identical encoder configuration on bounded synthetic PCM;
// require the decoder to expose every encoded sample (no hidden trimming).
// Silent access units appended when an encoder reports no delay at all.
const AAC_TAIL83=3;
async function calibrateAac53(config,description,surplus,{Encoder,Data,Decoder,Chunk,signal}){
  if(typeof Decoder!=='function'||typeof Chunk!=='function')throw new Error('AAC encoder delay cannot be verified on this browser.');
  const step=1024,length=12*step,reference=new Float32Array(length),probe=[];
  let seed=0x46713781,low=0;
  for(let i=step;i<length-step;i++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    low=.88*low+.12*(seed/2147483648-1);reference[i]=low*.8;
  }
  let problem=null,desc=null;
  const encoder=new Encoder({error:e=>{problem=e;},output:(chunk,meta)=>{try{
    if(problem)return;
    const raw=meta?.decoderConfig?.description;
    if(raw){const d=new Uint8Array(raw instanceof ArrayBuffer?raw:raw.buffer,raw.byteOffset??0,raw.byteLength);if(d.length!==description.length||d.some((v,i)=>v!==description[i]))throw Error('AAC calibration configuration changed.');desc=d.slice();}
    if(probe.length>=length/step+8||!Number.isSafeInteger(chunk.byteLength)||chunk.byteLength<1||chunk.byteLength>65536||!Number.isSafeInteger(chunk.timestamp)||Math.abs(chunk.timestamp-probe.length*step*1e6/48000)>2)throw Error('Invalid AAC calibration packet.');
    const data=new Uint8Array(chunk.byteLength);chunk.copyTo(data);probe.push(data);
  }catch(e){problem=e;}}});
  try{
    encoder.configure(config);
    for(let i=0;i<length;i+=step){check(signal);if(problem)throw problem;const pcm=new Float32Array(step*2);pcm.set(reference.subarray(i,i+step));pcm.set(reference.subarray(i,i+step),step);
      const frame=new Data({format:'f32-planar',sampleRate:48000,numberOfFrames:step,numberOfChannels:2,timestamp:Math.round(i*1e6/48000),data:pcm});try{encoder.encode(frame);}finally{frame.close();}}
    await bounded(encoder.flush(),signal);check(signal);if(problem)throw problem;
  }finally{try{encoder.close();}catch{}}
  if(!desc||probe.length-length/step!==surplus)throw Error('AAC encoder delay changed during calibration.');
  // A wrapped encoder cookie is accepted by older WebKit decoders.
  // Newer WebKit (bug 308322) expects the standard ASC instead. The
  // native WebKit fixture reached the decoder but rejected its own
  // encoder's wrapped cookie. Retry exactly once with the already
  // validated ASC, using a fresh decoder and fresh output buffer.
  const decode=async decoderDescription=>{
    const decoded=new Float32Array(probe.length*step);let offset=0,decoderProblem=null,invalidFrame=null;
    const decoder=new Decoder({error:e=>{decoderProblem=e;},output:frame=>{try{
      if(decoderProblem||invalidFrame)return;
      if(frame.sampleRate!==48000||frame.numberOfChannels!==2||!Number.isSafeInteger(frame.numberOfFrames)||frame.numberOfFrames<1||offset+frame.numberOfFrames>decoded.length)throw Error('Invalid AAC calibration decode.');
      const samples=new Float32Array(frame.numberOfFrames);frame.copyTo(samples,{planeIndex:0,format:'f32-planar'});decoded.set(samples,offset);offset+=samples.length;
    }catch(e){invalidFrame=e;}finally{frame.close();}}});
    try{
      decoder.configure({codec:config.codec,sampleRate:48000,numberOfChannels:2,description:decoderDescription});
      for(let i=0;i<probe.length;i++){check(signal);if(invalidFrame)throw invalidFrame;if(decoderProblem)throw decoderProblem;decoder.decode(new Chunk({type:'key',timestamp:Math.round(i*step*1e6/48000),data:probe[i]}));}
      await bounded(decoder.flush(),signal);check(signal);if(invalidFrame)throw invalidFrame;if(decoderProblem)throw decoderProblem;
    }catch(error){
      check(signal);
      // Do not retry invalid decoded frames, cancellation, or a hung
      // codec. Only a native decoding/configuration rejection is eligible.
      if(invalidFrame)throw invalidFrame;
      if((!decoderProblem&&error?.name==='AbortError')||error?.message==='Offline encoder timed out.')throw error;
      return {error:decoderProblem??error};
    }finally{try{decoder.close();}catch{}}
    if(offset!==decoded.length)throw Error('AAC calibration decoder hid encoder priming.');
    return {decoded};
  };
  let result=await decode(description);
  if(result.error&&description[0]===3){
    check(signal);
    result=await decode(aacSpecificConfig53(description));
  }
  if(result.error)throw result.error;
  if(surplus)return measureAacDelay53(reference,result.decoded,surplus*step);
  // No extra packets: the encoder kept its delay inside the normal count,
  // so the end of the probe is missing. The measured windows are not.
  const padded=new Float32Array(length+AAC_TAIL83*step);padded.set(result.decoded);
  return measureAacDelay53(reference,padded,AAC_TAIL83*step,0);
}
// Two separated windows must identify the same unique delay. Correlation
// is local to the synthetic probe, never to user media or personal data.
export function measureAacDelay53(reference,decoded,maxDelay,minDelay=1){
  if(!(reference instanceof Float32Array)||!(decoded instanceof Float32Array)||reference.length!==12288||!Number.isInteger(maxDelay)||maxDelay<1024||maxDelay>5760||decoded.length!==reference.length+maxDelay)throw Error('Invalid AAC calibration bounds.');
  const measure=start=>{const scores=new Float64Array(maxDelay+1);let energy=0;for(let i=start;i<start+2048;i++)energy+=reference[i]**2;
    for(let lag=0;lag<=maxDelay;lag++){let xy=0,yy=0;for(let i=start;i<start+2048;i++){const y=decoded[i+lag];xy+=reference[i]*y;yy+=y*y;}scores[lag]=yy&&energy?xy/Math.sqrt(energy*yy):0;}
    let best=0;for(let i=1;i<scores.length;i++)if(scores[i]>scores[best])best=i;
    let alternative=0;for(let i=0;i<scores.length;i++)if(Math.abs(i-best)>8)alternative=Math.max(alternative,scores[i]);
    if(scores[best]<.75||scores[best]-alternative<.08)throw Error('AAC encoder delay could not be measured reliably.');return best;};
  const first=measure(2048),second=measure(7168);
  if(first!==second||first<minDelay||first>5760)throw Error('AAC encoder delay was inconsistent.');return first;
}
export async function encodeAudio53(plan,pcm,{format,signal,onProgress=()=>{},Encoder=globalThis.AudioEncoder,Data=globalThis.AudioData,Decoder=globalThis.AudioDecoder,Chunk=globalThis.EncodedAudioChunk,tail83=0}={}){
  const samples=Math.round(plan.duration*plan.fps)*48000/plan.fps,step=format==='mp4'?1024:960,limit=plan.recordingByteLimit??MAX;
  if(!Number.isInteger(samples)||samples<48000||samples>2880000||pcm?.sampleRate!==48000||pcm.numberOfChannels!==2||
     Math.abs(pcm.length-samples)>800||!Number.isSafeInteger(limit)||limit<1||limit>MAX)throw new Error('Invalid bounded offline PCM.');
  check(signal);const config=await bounded(supportedAudioEncoder53(plan,format,Encoder),signal);
  if(!config||typeof Data!=='function')throw new Error('No compatible WebCodecs audio encoder for these settings.');
  const left=pcm.getChannelData(0),right=pcm.getChannelData(1),packets=[];let description=null,failure=null,total=0;
  const encoder=new Encoder({error:e=>{failure=e;},output:(chunk,meta)=>{try{
    if(failure)return;const desc=meta?.decoderConfig?.description;
    if(desc){const a=new Uint8Array(desc instanceof ArrayBuffer?desc:desc.buffer,desc.byteOffset??0,desc.byteLength);
      if(a.length>64||description&&(a.length!==description.length||a.some((v,i)=>v!==description[i])))throw new Error('Encoder changed audio configuration.');description=a.slice();}
    total+=chunk.byteLength;if(total>limit||packets.length>=Math.ceil(samples/step)+8+tail83)throw new Error('Offline audio exceeded its buffer.');
    const data=new Uint8Array(chunk.byteLength);chunk.copyTo(data);packets.push({timestamp:chunk.timestamp,data});
  }catch(e){failure=e;}}});
  try{
    encoder.configure(config);
    // Some native Opus encoders do not emit the delay-compensating final
    // packet at flush. Supply an extra full silent access unit; muxing
    // retains only the packets covering the exact project sample count.
    // WebKit bug 328491 discards the first AAC input access unit even
    // after ordinary encoder priming. The native decoded-output fixture
    // confirmed that loss. Submit one expendable silent block for AAC
    // (all encoders), then remove exactly that known prefix in the MP4
    // edit list as well as the independently measured codec priming.
    const prefix=format==='mp4'?step:0;
    const inputSamples=format==='webm'?Math.ceil(samples/step)*step+step:samples+prefix+tail83*step;
    for(let i=0;i<inputSamples;i+=step){
      check(signal);if(failure)throw failure;
      // AAC encoders may discard a partial final frame on flush. Supply a
      // complete zero-padded access unit; the MP4 edit list still limits
      // playback to the exact project sample count. Opus uses full
      // access units, including the explicit silent encoder-delay tail.
      const source=i-prefix,n=source<0?0:Math.max(0,Math.min(step,samples-source)),frames=step,data=new Float32Array(frames*2);
      if(n){data.set(left.subarray(source,source+n));data.set(right.subarray(source,source+n),frames);}
      const frame=new Data({format:'f32-planar',sampleRate:48000,numberOfFrames:frames,numberOfChannels:2,timestamp:Math.round(i*1e6/48000),data});
      try{encoder.encode(frame);}finally{frame.close();}
      // Never flush between PCM chunks: that can insert encoder padding
      // or reset delay. Wait for backpressure to subside instead.
      const deadline=Date.now()+12000;
      while(encoder.encodeQueueSize>=8){check(signal);if(failure)throw failure;if(Date.now()>deadline)throw new Error('Offline audio encoder timed out.');await new Promise(resolve=>setTimeout(resolve,8));}
      onProgress(Math.max(0,Math.min(1,(source+n)/samples)));
    }
    await bounded(encoder.flush(),signal);check(signal);if(failure)throw failure;
    // Native AAC may emit complete leading priming frames without negative
    // timestamps. Correct only after an independent, same-config calibration.
    // Revalidate every original timestamp before normalizing the clock.
    const muxDescription=format==='mp4'?aacSpecificConfig53(description):description;
    // Count native surplus relative to the actual input, not the
    // project duration: the explicit prefix is not encoder priming.
    const surplus=packets.length-Math.ceil((samples+prefix)/step)-tail83;
    const first=packets[0]?.timestamp;
    if(format==='mp4'&&(!Number.isSafeInteger(first)||first>0||first< -120000))throw Error('Invalid audio encoder start timestamp.');
    const shift=offset=>packets.map(p=>({...p,timestamp:p.timestamp-Math.round(offset*1e6/48000)}));
    if(format==='mp4'&&packets[0]?.timestamp===0&&surplus>0&&surplus<=5){
      const invalid=packets.findIndex((p,i)=>!p.data.length||p.data.length>65536||!Number.isSafeInteger(p.timestamp)||Math.abs(p.timestamp-i*step*1e6/48000)>2);
      if(invalid>=0)throw Error('Invalid AAC packet before calibration (index '+invalid+', count '+packets.length+', timestamp '+packets[invalid].timestamp+', expected '+Math.round(invalid*step*1e6/48000)+', bytes '+packets[invalid].data.length+').');
      // Calibrate using the verified native cookie and, if the decoder
      // rejects that wrapper, the validated standards-compliant ASC.
      const delay=await calibrateAac53(config,description,surplus,{Encoder,Data,Decoder,Chunk,signal});check(signal);
      return validateAudio53(plan,{description:muxDescription,packets:shift(delay+prefix)},format,{trimSilentTail:true});
    }
    // Some encoders delay the sound yet emit no extra packet and report no
    // delay (WebKit on Linux: 1600 samples). Assuming zero would save a file
    // whose audio is late and cut short. Encode again with a silent tail
    // that can hold the delay, then measure it like any other.
    if(format==='mp4'&&first===0&&surplus===0){
      // The first pass already filled the bar; the second must not move it back.
      if(!tail83)return encodeAudio53(plan,pcm,{format,signal,Encoder,Data,Decoder,Chunk,tail83:AAC_TAIL83});
      const delay=await calibrateAac53(config,description,0,{Encoder,Data,Decoder,Chunk,signal});check(signal);
      return validateAudio53(plan,{description:muxDescription,packets:shift(delay+prefix)},format,{trimSilentTail:true,tailBlocks:AAC_TAIL83});
    }
    if(tail83)throw Error('AAC encoder delay changed between passes.');
    return validateAudio53(plan,{description:muxDescription,packets:prefix?shift(prefix):packets},format,{trimSilentTail:format==='webm'});
  }finally{try{encoder.close();}catch{}}
}
