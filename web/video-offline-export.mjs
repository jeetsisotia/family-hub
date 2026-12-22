// W52 bounded video-only WebCodecs export. No dependencies or remote media.
// MP4 uses AVC length-prefixed samples without reordered timestamps; WebM
// uses VP8/VP9 blocks and keyframe cues. Audio muxing is deliberately absent.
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
  const count=Math.round(plan.duration*plan.fps);if(!Number.isSafeInteger(limit)||limit<1||limit>MAX||packets.length!==count||!packets[0]?.key)throw new Error('Incomplete offline video.');
  let total=0;for(const [i,p] of packets.entries()){if(!(p.data instanceof Uint8Array)||!p.data.length||p.timestamp!==Math.round(i*1e6/plan.fps))throw new Error('Reordered or missing encoded frames.');total+=p.data.length;if(total>limit)throw new Error('Offline export exceeded its buffer.');}return total;
}
function mp4(plan,packets,description,total){
  if(!(description instanceof Uint8Array)||description.length<7||description[0]!==1||description.length>65536)throw new Error('Missing AVC decoder configuration.');
  const {width:w,height:h,fps}=plan,n=packets.length;
  const ftyp=box('ftyp',ascii('isom'),u32(512),ascii('isomiso2avc1mp41'));
  const mdatHeader=concat(u32(8+total),ascii('mdat'));
  const mvhd=full('mvhd',0,0,zero(8),u32(fps),u32(n),u32(65536),u16(256),zero(10),matrix9(),zero(24),u32(2));
  const tkhd=full('tkhd',0,7,zero(8),u32(1),zero(4),u32(n),zero(8),zero(8),matrix9(),u32(w*65536),u32(h*65536));
  const mdhd=full('mdhd',0,0,zero(8),u32(fps),u32(n),u16(0x55c4),zero(2));
  const hdlr=full('hdlr',0,0,zero(4),ascii('vide'),zero(12),ascii('VideoHandler'),bytes(0));
  const vmhd=full('vmhd',0,1,zero(8));
  const dinf=box('dinf',full('dref',0,0,u32(1),full('url ',0,1)));
  const avc1=box('avc1',zero(6),u16(1),zero(16),u16(w),u16(h),u32(0x00480000),u32(0x00480000),zero(4),u16(1),zero(32),u16(24),u16(65535),box('avcC',description));
  const stsd=full('stsd',0,0,u32(1),avc1),stts=full('stts',0,0,u32(1),u32(n),u32(1)),stsc=full('stsc',0,0,u32(1),u32(1),u32(n),u32(1));
  const stsz=full('stsz',0,0,u32(0),u32(n),...packets.map(p=>u32(p.data.length))),stco=full('stco',0,0,u32(1),u32(ftyp.length+8));
  const keys=packets.flatMap((p,i)=>p.key?[u32(i+1)]:[]),stss=full('stss',0,0,u32(keys.length),...keys);
  const moov=box('moov',mvhd,box('trak',tkhd,box('mdia',mdhd,hdlr,box('minf',vmhd,dinf,box('stbl',stsd,stts,stsc,stsz,stco,stss)))));
  return new Blob([ftyp,mdatHeader,...packets.map(p=>p.data),moov],{type:'video/mp4'});
}
const id=s=>Uint8Array.from(s.match(/../g),x=>parseInt(x,16));
function vint(n){for(let len=1;len<=4;len++)if(n<2**(7*len)-1){const a=uint(n,len);a[0]|=1<<(8-len);return a;}throw new Error('EBML element too large.');}
const integer=n=>uint(n,n<256?1:n<65536?2:n<16777216?3:4);
const eb=(name,...p)=>concat(id(name),vint(p.reduce((n,a)=>n+a.length,0)),...p);
const ei=(name,n)=>eb(name,integer(n)),es=(name,s)=>eb(name,ascii(s));
const float=n=>{const b=new Uint8Array(8);new DataView(b.buffer).setFloat64(0,n);return b;};
const ebHead=(name,size)=>concat(id(name),vint(size));
function webm(plan,packets,codec){
  if(!['vp8','vp9'].includes(codec))throw new Error('Unsupported WebM codec.');
  const header=eb('1a45dfa3',ei('4286',1),ei('42f7',1),ei('42f2',4),ei('42f3',8),es('4282','webm'),ei('4287',4),ei('4285',2));
  const info=eb('1549a966',ei('2ad7b1',1000000),eb('4489',float(packets.length*1000/plan.fps)),es('4d80','SARAH'),es('5741','SARAH'));
  const tracks=eb('1654ae6b',eb('ae',ei('d7',1),ei('73c5',1),ei('83',1),ei('9c',0),es('86',codec==='vp8'?'V_VP8':'V_VP9'),ei('23e383',Math.round(1e9/plan.fps)),eb('e0',ei('b0',plan.width),ei('ba',plan.height))));
  const clusters=[],cues=[];let pos=info.length+tracks.length,group=[];
  const flush=()=>{if(!group.length)return;const t=Math.round(group[0].timestamp/1000),parts=[ei('e7',t)];
    for(const p of group){const delta=Math.round(p.timestamp/1000)-t;if(delta<0||delta>32767)throw new Error('Invalid cluster timestamp.');const block=concat(bytes(0x81),u16(delta),bytes(p.key?0x80:0));parts.push(ebHead('a3',block.length+p.data.length),block,p.data);}
    const head=ebHead('1f43b675',parts.reduce((n,p)=>n+p.length,0));if(group[0].key)cues.push(eb('bb',ei('b3',t),eb('b7',ei('f7',1),ei('f1',pos))));clusters.push(head,...parts);pos+=head.length+parts.reduce((n,p)=>n+p.length,0);group=[];
  };
  for(const p of packets){if(group.length&&(p.key||p.timestamp-group[0].timestamp>30e6))flush();group.push(p);}flush();
  const cue=eb('1c53bb6b',...cues),segment=ebHead('18538067',pos+cue.length);
  return new Blob([header,segment,info,tracks,...clusters,cue],{type:'video/webm'});
}
export function muxVideo52(plan,packets,{format,codec,description,limit=MAX}){
  if(![30,60].includes(plan.fps)||![plan.width,plan.height].every(x=>Number.isInteger(x)&&x>=2&&x<=3840&&x%2===0)||plan.duration<1||plan.duration>60)throw new Error('Invalid offline container plan.');
  const total=checkPackets(plan,packets,limit),blob=format==='mp4'?mp4(plan,packets,description,total):format==='webm'?webm(plan,packets,codec):null;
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
export async function encodeOffline52(plan,{format,hardware,signal,draw,onProgress=()=>{},Encoder=globalThis.VideoEncoder,Frame=globalThis.VideoFrame}){
  const frames=frameSchedule52(plan),limit=plan.recordingByteLimit??MAX;check(signal);
  const config=await bounded(supportedEncoder52(plan,format,hardware,Encoder),signal);if(!config||typeof Frame!=='function')throw new Error('No compatible WebCodecs video encoder for these settings.');
  let failure=null,description=null,total=0;const packets=[];
  const encoder=new Encoder({error:e=>{failure=e;},output:(chunk,meta)=>{try{if(failure)return;const desc=meta?.decoderConfig?.description;if(desc&&format==='mp4'){const a=new Uint8Array(desc instanceof ArrayBuffer?desc:desc.buffer,desc.byteOffset??0,desc.byteLength);if(description&&(a.length!==description.length||a.some((v,i)=>v!==description[i])))throw new Error('Encoder changed AVC configuration.');description=a.slice();}
    total+=chunk.byteLength;if(total>limit)throw new Error('Offline export exceeded its buffer.');const data=new Uint8Array(chunk.byteLength);chunk.copyTo(data);packets.push({timestamp:chunk.timestamp,key:chunk.type==='key',data});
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
    const blob=muxVideo52(plan,packets,{format,codec:config.codec==='vp8'?'vp8':'vp9',description,limit});onProgress(1);
    return {blob,ext:format,duration:frames.length/plan.fps};
  }finally{try{encoder.close();}catch{}packets.length=0;}
}
