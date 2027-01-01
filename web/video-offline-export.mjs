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
// A disk-backed render (plan.stream54) keeps only packet sizes in memory; the
// encoded video is already in the private file. Every other render keeps the
// 60-second, 100 MiB limits.
const maxBytes=plan=>plan.stream54===true?1024*1024*1024:MAX,maxSeconds=plan=>plan.stream54===true?600:60;
const sizeOf=p=>p.data?p.data.length:p.size;
const RATES125=[24,25,30,50,60];
export function frameSchedule52(plan){
  const fps=plan.fps??30;if(!RATES125.includes(fps)||!Number.isFinite(plan.duration)||plan.duration<1||plan.duration>maxSeconds(plan)||!Array.isArray(plan.segments)||!plan.segments.length)throw new Error('Invalid offline render plan.');
  let end=0;for(const s of plan.segments){if(!s.clip||!Number.isFinite(s.speed)||s.speed<=0||Math.abs(s.projectStart-end)>1e-8||!Number.isFinite(s.projectEnd)||s.projectEnd<=s.projectStart||Math.abs((s.clip.end-s.clip.start)/s.speed-(s.projectEnd-s.projectStart))>1e-8)throw new Error('Invalid offline segment.');end=s.projectEnd;}if(Math.abs(end-plan.duration)>1e-8)throw new Error('Invalid offline duration.');
  const count=Math.max(1,Math.round(plan.duration*fps)),frames=[];let index=0;
  for(let i=0;i<count;i++){const time=i/fps;while(index+1<plan.segments.length&&time>=plan.segments[index].projectEnd)index++;
    const s=plan.segments[index],sourceTime=Math.max(s.clip.start,Math.min(s.clip.end-1e-6,s.clip.start+(time-s.projectStart)*s.speed));
    frames.push({index,sourceTime,timestamp:Math.round(i*1e6/fps),duration:Math.round((i+1)*1e6/fps)-Math.round(i*1e6/fps),key:i===0||i%(fps*2)===0});
  }
  // Backwards: the same pictures in the opposite order.
  if(plan.reverse93){if(plan.segments.length!==1)throw new Error('Invalid reversed render plan.');const times=frames.map(f=>f.sourceTime).reverse();frames.forEach((f,i)=>{f.sourceTime=times[i];});}
  return frames;
}
function checkPackets(plan,packets,limit){
  const count=Math.round(plan.duration*plan.fps);if(!Number.isSafeInteger(limit)||limit<1||limit>maxBytes(plan)||packets.length!==count||!packets[0]?.key)throw new Error('Incomplete offline video (expected '+count+' frames, received '+packets.length+').');
  let total=0;for(const [i,p] of packets.entries()){if(!(p.data instanceof Uint8Array?p.data.length:plan.stream54&&Number.isSafeInteger(p.size)&&p.size>0)||p.timestamp!==Math.round(i*1e6/plan.fps))throw new Error('Reordered or missing encoded frames at frame '+i+' (expected '+Math.round(i*1e6/plan.fps)+' µs, received '+p.timestamp+' µs).');total+=sizeOf(p);if(total>limit)throw new Error('Offline export exceeded its buffer.');}return total;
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
  if(!['mp4','webm'].includes(format)||!RATES125.includes(plan.fps)||!Number.isInteger(samples)||samples<48000||samples>maxSeconds(plan)*48000||!Array.isArray(packets)||!packets.length||packets.length>Math.ceil(samples/step)+6+tailBlocks||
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
function audioMp4(plan,a,offset,duration,track=2){
  const n=a.packets.length,desc=a.description;
  const esds=full('esds',0,0,descriptor(3,u16(2),bytes(0),descriptor(4,bytes(0x40,0x15),zero(3),u32(plan.audioBitrate??128000),u32(plan.audioBitrate??128000),descriptor(5,desc)),descriptor(6,bytes(2))));
  const mp4a=box('mp4a',zero(6),u16(1),zero(8),u16(2),u16(16),zero(4),u32(48000*65536),esds);
  const tkhd=full('tkhd',0,7,zero(8),u32(track),zero(4),u32(duration),zero(8),zero(4),u16(256),zero(2),matrix9(),zero(8));
  const edts=box('edts',full('elst',0,0,u32(1),u32(duration),u32(a.priming),u16(1),u16(0)));
  const mdhd=full('mdhd',0,0,zero(8),u32(48000),u32(n*a.step),u16(0x55c4),zero(2));
  const hdlr=full('hdlr',0,0,zero(4),ascii('soun'),zero(12),ascii('SoundHandler'),bytes(0));
  const dinf=box('dinf',full('dref',0,0,u32(1),full('url ',0,1)));
  const stbl=box('stbl',full('stsd',0,0,u32(1),mp4a),full('stts',0,0,u32(1),u32(n),u32(a.step)),
    full('stsc',0,0,u32(1),u32(1),u32(n),u32(1)),full('stsz',0,0,u32(0),u32(n),...a.packets.map(p=>u32(p.data.length))),full('stco',0,0,u32(1),u32(offset)));
  return box('trak',tkhd,edts,box('mdia',mdhd,hdlr,box('minf',full('smhd',0,0,zero(4)),dinf,stbl)));
}
// W120: a file with only the sound (M4A). Its length counts in samples.
export function muxSound120(plan,audio,{limit=maxBytes(plan)}={}){
  const a=validateAudio53(plan,audio,'mp4'),ftyp=box('ftyp',ascii('M4A '),u32(512),ascii('M4A isomiso2mp41')),head=concat(u32(8+a.total),ascii('mdat'));
  if(a.total>limit)throw new Error('The sound exceeds the export buffer.');
  const mvhd=full('mvhd',0,0,zero(8),u32(48000),u32(a.samples),u32(65536),u16(256),zero(10),matrix9(),zero(24),u32(2));
  return new Blob([ftyp,head,...a.packets.map(p=>p.data),box('moov',mvhd,audioMp4(plan,a,ftyp.length+8,a.samples,1))],{type:'audio/mp4'});
}
// The finished file itself, opened again: whole, as long as the edit, and with
// the sound of the mix where it belongs.
export async function verifySoundFile120(blob,plan,meter,{signal,Offline=globalThis.OfflineAudioContext??globalThis.webkitOfflineAudioContext}={}){
  let pcm;try{pcm=await bounded(new Offline(2,48000,48000).decodeAudioData(await blob.arrayBuffer()),signal);}catch{check(signal);throw new Error('The finished sound file could not be opened. No file was saved.');}
  check(signal);if(!(Math.abs(pcm.duration-plan.duration)<=.15))throw new Error('The finished sound file has the wrong length. No file was saved.');
  const file=loudness92();file.add(0,pcm.getChannelData(0),pcm.getChannelData(Math.min(1,pcm.numberOfChannels-1)));compareLoudness92(meter,file);return pcm.duration;
}
// An encoder's own 'key' label is not reliable: WebKit on Linux marks ordinary
// predicted frames as key, and a player that seeks to one shows grey. Read
// the frame itself. A file whose first frame is not a real keyframe is refused.
export function keyReader84(codec,description){
  return codec==='vp8'?d=>!(d[0]&1):codec==='vp9'?d=>{
    // frame_marker(2) profile(2) [reserved, profile 3] show_existing frame_type
    if(d[0]>>6!==2)throw new Error('Invalid VP9 frame.');const shift=(d[0]>>4&3)===3?2:3;return !(d[0]>>shift&1)&&!(d[0]>>shift-1&1);
  }:d=>{
    const size=(description[4]&3)+1;let key=false,at=0;
    while(at<d.length){
      if(at+size>=d.length)throw new Error('Invalid AVC frame.');let length=0;for(let i=0;i<size;i++)length=length*256+d[at+i];at+=size;
      if(!length||at+length>d.length)throw new Error('Invalid AVC frame.');if((d[at]&31)===5)key=true;at+=length;
    }return key;
  };
}
export function keyframes84(packets,codec,description){
  // Packets already on disk were read when they were written.
  const isKey=keyReader84(codec,description),checked=packets.map(p=>p.data?{...p,key:isKey(p.data)}:p);
  if(!checked[0]?.key)throw new Error('Offline video does not start with a keyframe.');
  return checked;
}
// W93: does the H.264 header itself say which colour formula was used? null when
// it cannot be read. Safari's does not, and players then guess the older SD
// formula for small pictures: reds and greens shift.
export function h264SaysColour93(description){
  try{
    if(!(description instanceof Uint8Array)||!(description[5]&31))return null;
    const n=description[6]*256+description[7],raw=description.subarray(8,8+n),d=[];if(!n||raw.length!==n||(raw[0]&31)!==7)return null;
    for(let i=1;i<raw.length;i++)if(!(raw[i]===3&&i>2&&!raw[i-1]&&!raw[i-2]))d.push(raw[i]);
    let at=24;const bit=()=>{if(at>=d.length*8)throw new Error('Short header.');const v=d[at>>3]>>7-(at&7)&1;at++;return v;},bits=k=>{let v=0;while(k--)v=v*2+bit();return v;};
    const ue=()=>{let k=0;while(!bit())if(++k>31)throw new Error('Invalid header.');return 2**k-1+bits(k);},se=()=>{const v=ue();return v&1?(v+1)/2:-v/2;};
    ue();
    if([100,110,122,244,44,83,86,118,128,138,139,134,135].includes(d[0])){
      const chroma=ue();if(chroma===3)bit();ue();ue();bit();
      if(bit())for(let i=0;i<(chroma===3?12:8);i++)if(bit()){let last=8,next=8;for(let j=0;j<(i<6?16:64);j++){if(next)next=(last+se()+256)%256;last=next||last;}}
    }
    ue();const order=ue();if(order===0)ue();else if(order===1){bit();se();se();for(let i=ue();i>0;i--)se();}
    ue();bit();ue();ue();if(!bit())bit();bit();if(bit()){ue();ue();ue();ue();}
    if(!bit())return false;if(bit()&&bits(8)===255)bits(32);if(bit())bit();
    if(!bit())return false;bits(3);
    // Full range is the header's own word too: leave such a file alone.
    return !!bit()||!!bit();
  }catch{return null;}
}
function mp4(plan,packets,description,total,audio,media,colour){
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
  const avc1=box('avc1',zero(6),u16(1),zero(16),u16(w),u16(h),u32(0x00480000),u32(0x00480000),zero(4),u16(1),zero(32),u16(24),u16(65535),box('avcC',description),
    // Without a label in H.264 the range is limited, whatever Safari reports.
    ...(colour&&h264SaysColour93(description)===false?[box('colr',ascii('nclx'),u16(colour.primaries),u16(colour.transfer),u16(colour.matrix),bytes(0))]:[]));
  const stsd=full('stsd',0,0,u32(1),avc1),stts=full('stts',0,0,u32(1),u32(n),u32(1)),stsc=full('stsc',0,0,u32(1),u32(1),u32(n),u32(1));
  const stsz=full('stsz',0,0,u32(0),u32(n),...packets.map(p=>u32(sizeOf(p)))),stco=full('stco',0,0,u32(1),u32(ftyp.length+8));
  const keys=packets.flatMap((p,i)=>p.key?[u32(i+1)]:[]),stss=full('stss',0,0,u32(keys.length),...keys);
  const moov=box('moov',mvhd,box('trak',tkhd,box('mdia',mdhd,hdlr,box('minf',vmhd,dinf,box('stbl',stsd,stts,stsc,stsz,stco,stss)))),...(audio?[audioMp4(plan,audio,ftyp.length+8+total,n)]:[]));
  return new Blob([ftyp,mdatHeader,...(media?[media]:packets.map(p=>p.data)),...(audio?.packets.map(p=>p.data)??[]),moov],{type:'video/mp4'});
}
const id=s=>Uint8Array.from(s.match(/../g),x=>parseInt(x,16));
function vint(n){for(let len=1;len<=4;len++)if(n<2**(7*len)-1){const a=uint(n,len);a[0]|=1<<(8-len);return a;}throw new Error('EBML element too large.');}
const integer=n=>uint(n,n<256?1:n<65536?2:n<16777216?3:4);
const eb=(name,...p)=>concat(id(name),vint(p.reduce((n,a)=>n+a.length,0)),...p);
const ei=(name,n)=>eb(name,integer(n)),es=(name,s)=>eb(name,ascii(s));
const float=n=>{const b=new Uint8Array(8);new DataView(b.buffer).setFloat64(0,n);return b;};
const ebHead=(name,size)=>concat(id(name),vint(size));
// W93: newer Chrome encodes full-range colour in WebM, others limited. Without a
// label players guess, and mid-tones come out too dark. In MP4, H.264 normally
// carries it; Safari leaves it out (see h264SaysColour93).
function colour93(c){
  const primaries={bt709:1,bt470bg:5,smpte170m:6,bt2020:9}[c?.primaries],transfer={bt709:1,smpte170m:6,'iec61966-2-1':13}[c?.transfer],matrix={bt709:1,bt470bg:5,smpte170m:6,'bt2020-ncl':9}[c?.matrix];
  return primaries&&transfer&&matrix&&typeof c.fullRange==='boolean'?{primaries,transfer,matrix,full:c.fullRange}:null;
}
function webm(plan,packets,codec,audio,media,colour){
  if(!['vp8','vp9'].includes(codec))throw new Error('Unsupported WebM codec.');
  packets=keyframes84(packets,codec);
  const header=eb('1a45dfa3',ei('4286',1),ei('42f7',1),ei('42f2',4),ei('42f3',8),es('4282','webm'),ei('4287',4),ei('4285',2));
  const info=eb('1549a966',ei('2ad7b1',1000000),eb('4489',float(packets.length*1000/plan.fps)),es('4d80','SARAH'),es('5741','SARAH'));
  const tracks=eb('1654ae6b',eb('ae',ei('d7',1),ei('73c5',1),ei('83',1),ei('9c',0),es('86',codec==='vp8'?'V_VP8':'V_VP9'),ei('23e383',Math.round(1e9/plan.fps)),eb('e0',ei('b0',plan.width),ei('ba',plan.height),...(colour?[eb('55b0',ei('55b1',colour.matrix),ei('55b9',colour.full?2:1),ei('55ba',colour.transfer),ei('55bb',colour.primaries))]:[]))),...(audio?[eb('ae',ei('d7',2),ei('73c5',2),ei('83',2),ei('9c',0),es('86','A_OPUS'),eb('63a2',audio.description),
    ei('56aa',Math.round(audio.priming*1e9/48000)),ei('56bb',80000000),eb('e1',eb('b5',float(48000)),ei('9f',2)))]:[]));
  const clusters=[],cues=[],length=p=>p.size??p.length;let pos=info.length+tracks.length,group=[];
  const flush=()=>{if(!group.length)return;const t=Math.round(group[0].timestamp/1000),parts=[ei('e7',t)];
    for(const p of group){const data=p.data??media.slice(p.at,p.at+p.size),delta=Math.round(p.timestamp/1000)-t;if(delta<0||delta>32767)throw new Error('Invalid cluster timestamp.');const block=concat(bytes(p.audio?0x82:0x81),u16(delta),bytes(p.audio||p.key?0x80:0));
      if(p.padding){block[3]=0;parts.push(eb('a0',eb('a1',block,data),eb('75a2',u32(Math.round(p.padding*1e9/48000)))));}
      else parts.push(ebHead('a3',block.length+length(data)),block,data);}
    const size=parts.reduce((n,p)=>n+length(p),0),head=ebHead('1f43b675',size);if(group[0].key)cues.push(eb('bb',ei('b3',t),eb('b7',ei('f7',1),ei('f1',pos))));clusters.push(head,...parts);pos+=head.length+size;group=[];
  };
  const interleaved=audio?[...packets,...audio.packets.map((p,i)=>({...p,audio:true,timestamp:i*20000,padding:i===audio.packets.length-1?audio.padding:0}))].sort((a,b)=>a.timestamp-b.timestamp||Number(!!a.audio)-Number(!!b.audio)):packets;
  for(const p of interleaved){if(group.length&&(!p.audio&&p.key||p.timestamp-group[0].timestamp>30e6))flush();group.push(p);}flush();
  const cue=eb('1c53bb6b',...cues),segment=ebHead('18538067',pos+cue.length);
  return new Blob([header,segment,info,tracks,...clusters,cue],{type:'video/webm'});
}
export function muxVideo52(plan,packets,{format,codec,description,limit=maxBytes(plan),audio=null,media=null,color=null}){
  if(!RATES125.includes(plan.fps)||![plan.width,plan.height].every(x=>Number.isInteger(x)&&x>=2&&x<=3840&&x%2===0)||plan.duration<1||plan.duration>maxSeconds(plan))throw new Error('Invalid offline container plan.');
  const total=checkPackets(plan,packets,limit),a=audio?validateAudio53(plan,audio,format):null;
  if(media&&media.size!==total)throw new Error('Incomplete disk export. No file was saved.');
  if(total+(a?.total??0)>limit)throw new Error('Combined audio/video exceeds export buffer.');
  const colour=colour93(color),blob=format==='mp4'?mp4(plan,packets,description,total,a,media,colour):format==='webm'?webm(plan,packets,codec,a,media,colour):null;
  if(!blob||blob.size>limit)throw new Error('Container exceeded the export buffer.');return blob;
}
export function encoderCandidates52(plan,format,hardware='no-preference'){
  if(!['no-preference','prefer-hardware','prefer-software'].includes(hardware))throw new Error('Invalid hardware preference.');
  const base={width:plan.width,height:plan.height,bitrate:plan.videoBitrate,framerate:plan.fps,hardwareAcceleration:hardware,latencyMode:'realtime'};
  return format==='mp4'?[{...base,codec:plan.width*plan.height>1920*1080?(plan.fps>30?'avc1.640034':'avc1.640033'):(plan.fps>30?'avc1.64002a':'avc1.640028'),avc:{format:'avc'}}]:format==='webm'?[{...base,codec:'vp8'},{...base,codec:'vp09.00.51.08'}]:[];
}
export async function supportedEncoder52(plan,format,hardware,Encoder=globalThis.VideoEncoder){
  if(typeof Encoder?.isConfigSupported!=='function')return null;
  for(const config of encoderCandidates52(plan,format,hardware))try{const r=await Encoder.isConfigSupported(config);if(r.supported)return config;}catch{}return null;
}
function check(signal){if(signal?.aborted)throw new DOMException('Offline export cancelled.','AbortError');}
function bounded(work,signal,ms=12000){return new Promise((resolve,reject)=>{let done=false,timer;const cancel=()=>finish(new DOMException('Offline export cancelled.','AbortError'));const finish=(err,v)=>{if(done)return;done=true;clearTimeout(timer);signal?.removeEventListener('abort',cancel);err?reject(err):resolve(v);};timer=setTimeout(()=>finish(new Error('Offline encoder timed out.')),ms);signal?.addEventListener('abort',cancel,{once:true});Promise.resolve(work).then(v=>finish(null,v),finish);if(signal?.aborted)cancel();});}
// W93: Safari on Apple devices reads video with a 1.961 gamma and hands out sRGB:
// grey 64 arrives as 73. The preview then looks as Safari's own player shows it,
// but a file made from those pictures is lightened again wherever it plays.
// This small clip (greys 32, 64, 128, 192) shows whether this browser does it.
const TONES93='AAAAIGZ0eXBpc29tAAACAGlzb21pc28yYXZjMW1wNDEAAAL+bW9vdgAAAGxtdmhkAAAAAAAAAAAAAAAAAAAD6AAAAfQAAQAAAQAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgAAAk10cmFrAAAAXHRraGQAAAADAAAAAAAAAAAAAAABAAAAAAAAAfQAAAAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAAKAAAABgAAAAAAAkZWR0cwAAABxlbHN0AAAAAAAAAAEAAAH0AAAAAAABAAAAAAHFbWRpYQAAACBtZGhkAAAAAAAAAAAAAAAAAAAoAAAAFABVxAAAAAAALWhkbHIAAAAAAAAAAHZpZGUAAAAAAAAAAAAAAABWaWRlb0hhbmRsZXIAAAABcG1pbmYAAAAUdm1oZAAAAAEAAAAAAAAAAAAAACRkaW5mAAAAHGRyZWYAAAAAAAAAAQAAAAx1cmwgAAAAAQAAATBzdGJsAAAAuHN0c2QAAAAAAAAAAQAAAKhhdmMxAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAAAAKAAYABIAAAASAAAAAAAAAABDExhdmMgbGlieDI2NAAAAAAAAAAAAAAAAAAAAAAAAAAAGP//AAAALmF2Y0MBQsAK/+EAFmdCwArcKNsBEAAAAwAQAAADAUDxIngBAAVozg8sgAAAABBwYXNwAAAAAQAAAAEAAAAUYnRydAAAAAAAABuQAAAbkAAAABhzdHRzAAAAAAAAAAEAAAAFAAAEAAAAABxzdHNjAAAAAAAAAAEAAAABAAAABQAAAAEAAAAoc3RzegAAAAAAAAAAAAAABQAAAFUAAABZAAAAWQAAAFkAAABZAAAAFHN0Y28AAAAAAAAAAQAAAy4AAAA9dWR0YQAAADVtZXRhAAAAAAAAACFoZGxyAAAAAAAAAABtZGlyYXBwbAAAAAAAAAAAAAAAAAhpbHN0AAAACGZyZWUAAAHBbWRhdAAAAFFliIQEvJigADKjJ/4f+HwQCgAHvJBDJyYoAAr9SckEgOAAIIIAAgSckEsnXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXgAAABVZYiCAX///8PRQABQf8n/h/4fBAKAAIC3kghk5MUAAa3pP/D/w+CYUAAQLvJBPJ111111111111111111111111111111111111111111111111114AAAAFVliIQF////D0UAAUH/J/4f+HwQCgACAt5IIZOTFAAGt6T/w/8PgmFAAEC7yQTyddddddddddddddddddddddddddddddddddddddddddddddddddeAAAAAVWWIggF////D0UAAUH/J/4f+HwQCgACAt5IIZOTFAAGt6T/w/8PgmFAAEC7yQTyddddddddddddddddddddddddddddddddddddddddddddddddddeAAAABVZYiEBf///w9FAAFB/yf+H/h8EAoAAgLeSCGTkxQABrek/8P/D4JhQABAu8kE8nXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXgA==';
export const toneTable93=()=>Uint8ClampedArray.from({length:256},(_,v)=>{const x=v/255,light=x<=.04045?x/12.92:((x+.055)/1.055)**2.4;return Math.round(255*light**(1/1.961));});
export function shifted93(greys){return greys.length===4&&[35,73,140,200].every((v,i)=>Math.abs(greys[i]-v)<=2);}
let tones93=null;
export function readsLighter93(){
  return tones93??=(async()=>{
    if(typeof document==='undefined'||typeof document.createElement!=='function')return false;
    const video=document.createElement('video'),c=document.createElement('canvas');let url;
    try{
      video.muted=true;video.playsInline=true;video.preload='auto';
      const ready=new Promise((resolve,reject)=>{video.onseeked=resolve;video.onerror=()=>reject(new Error('Tone check clip'));video.onloadeddata=()=>{video.currentTime=.25;};});
      url=URL.createObjectURL(new Blob([Uint8Array.from(atob(TONES93),x=>x.charCodeAt(0))],{type:'video/mp4'}));video.src=url;video.load();await bounded(ready,null,4000);
      c.width=160;c.height=96;const g=c.getContext('2d',{willReadFrequently:true});
      // The new picture can arrive a moment after the seek has ended.
      for(let i=0;i<10;i++){
        let frame=null;try{if(typeof VideoFrame==='function')frame=new VideoFrame(video);}catch{}
        try{g.drawImage(frame??video,0,0,160,96);}finally{frame?.close();}const row=g.getImageData(0,48,160,1).data,greys=[20,60,100,140].map(x=>row[x*4]);
        if(greys.some(Boolean))return shifted93(greys);await new Promise(resolve=>setTimeout(resolve,50));
      }
      return false;
    }catch{return false;}
    finally{video.onseeked=video.onerror=video.onloadeddata=null;video.removeAttribute?.('src');try{video.load();}catch{}if(url)URL.revokeObjectURL(url);c.width=c.height=1;}
  })();
}
// Returns the picture with the tones the clip was stored with.
function toneFix93(width,height){
  const c=document.createElement('canvas');c.width=width;c.height=height;const g=c.getContext('2d',{willReadFrequently:true}),table=toneTable93();
  return {apply(source){g.drawImage(source,0,0,width,height);const image=g.getImageData(0,0,width,height),d=image.data;for(let i=0;i<d.length;i+=4){d[i]=table[d[i]];d[i+1]=table[d[i+1]];d[i+2]=table[d[i+2]];}g.putImageData(image,0,0);return c;},close(){c.width=c.height=1;}};
}
// Encodes one black picture and reads its stored brightness back: 0 means full
// range, 16 limited. The encoder's own report is not trusted. null: not known.
async function fullRange93(config,Encoder,Frame,Decoder=globalThis.VideoDecoder){
  if(typeof document==='undefined'||typeof Decoder!=='function')return null;
  let encoder,decoder,frame,chunk=null,out=null;const c=document.createElement('canvas');c.width=c.height=64;
  try{
    c.getContext('2d').fillRect(0,0,64,64);
    encoder=new Encoder({error:()=>{},output:x=>{chunk??=x;}});encoder.configure({...config,width:64,height:64,bitrate:1e5});
    frame=new Frame(c,{timestamp:0});encoder.encode(frame,{keyFrame:true});await bounded(encoder.flush(),null,3000);if(!chunk)return null;
    decoder=new Decoder({error:()=>{},output:x=>{if(out)x.close();else out=x;}});decoder.configure({codec:config.codec,codedWidth:64,codedHeight:64});
    decoder.decode(chunk);await bounded(decoder.flush(),null,3000);if(!out||!/^(I4|NV12)/.test(out.format??''))return null;
    const data=new Uint8Array(out.allocationSize()),[{offset,stride}]=await bounded(out.copyTo(data),null,3000),dark=data[offset+32*stride+32];
    return dark<=4?true:dark>=12&&dark<=20?false:null;
  }catch{return null;}
  finally{frame?.close();out?.close();for(const x of [encoder,decoder])try{x?.close();}catch{}c.width=c.height=1;}
}
// Encodes one red picture and reads its stored brightness: the HD and the SD
// formula give clearly different values, in either range. null: not known.
async function storedMatrix93(config,description,Encoder,Frame,Decoder=globalThis.VideoDecoder){
  if(typeof document==='undefined'||typeof Decoder!=='function')return null;
  let encoder,decoder,frame,chunk=null,out=null,own=null;const c=document.createElement('canvas'),{width:w,height:h}=config;c.width=w;c.height=h;
  try{
    const g=c.getContext('2d');g.fillStyle='#f00';g.fillRect(0,0,w,h);
    encoder=new Encoder({error:()=>{},output:(x,meta)=>{chunk??=x;own??=meta?.decoderConfig?.description;}});encoder.configure(config);
    frame=new Frame(c,{timestamp:0});encoder.encode(frame,{keyFrame:true});await bounded(encoder.flush(),null,3000);if(!chunk)return null;
    decoder=new Decoder({error:()=>{},output:x=>{if(out)x.close();else out=x;}});decoder.configure({codec:config.codec,codedWidth:w,codedHeight:h,description:own??description});
    decoder.decode(chunk);await bounded(decoder.flush(),null,3000);if(!out||!/^(I4|NV12)/.test(out.format??''))return null;
    const data=new Uint8Array(out.allocationSize()),[{offset,stride}]=await bounded(out.copyTo(data),null,3000),red=data[offset+(h>>1)*stride+(w>>1)];
    return red>=50&&red<=67?'hd':red>=72&&red<=86?'sd':null;
  }catch{return null;}
  finally{frame?.close();out?.close();for(const x of [encoder,decoder])try{x?.close();}catch{}c.width=c.height=1;}
}
// W132: Safari's own video encoder sometimes gives up in the middle ("Encoding task
// did not complete"). Nothing of that try is used: everything is made once more from
// the first picture, with every check. A second time it is a failure like any other.
const stopped132=e=>{if(e&&typeof e==='object'&&(e.name==='EncodingError'||e.name==='OperationError'))try{e.encoder132=true;}catch{}return e;};
export async function encodeAgain132(run,{signal,again=()=>{}}={}){
  try{return await run();}catch(e){if(e?.encoder132!==true||signal?.aborted)throw e;again(e);return await run();}
}
export async function encodeOffline52(plan,{format,hardware,signal,draw,onProgress=()=>{},Encoder=globalThis.VideoEncoder,Frame=globalThis.VideoFrame,audio=null,sink=null}){
  const frames=frameSchedule52(plan),limit=plan.recordingByteLimit??maxBytes(plan),audioBytes=audio?validateAudio53(plan,audio,format).total:0;check(signal);
  let config=await bounded(supportedEncoder52(plan,format,hardware,Encoder),signal);if(!config||typeof Frame!=='function')throw new Error('No compatible WebCodecs video encoder for these settings.');
  if(!!sink!==(plan.stream54===true))throw new Error('Invalid disk-backed render plan.');
  // VP8 cannot say that its colours are full range; VP9 can.
  const full=format==='webm'?await fullRange93(config,Encoder,Frame):null;check(signal);
  if(config.codec==='vp8'&&full){
    const vp9=encoderCandidates52(plan,format,hardware).find(c=>c.codec.startsWith('vp09'));
    try{if((await bounded(Encoder.isConfigSupported(vp9),signal))?.supported)config=vp9;}catch{check(signal);}
  }
  const codec=format==='mp4'?'avc':config.codec==='vp8'?'vp8':'vp9';
  const tone=await readsLighter93()?toneFix93(plan.width,plan.height):null;check(signal);
  let failure=null,description=null,total=0,isKey=null,color=null;const packets=[];
  const encoder=new Encoder({error:e=>{failure??=stopped132(e);},output:(chunk,meta)=>{try{if(failure)return;color??=meta?.decoderConfig?.colorSpace??null;const desc=meta?.decoderConfig?.description;if(desc&&format==='mp4'){const a=new Uint8Array(desc instanceof ArrayBuffer?desc:desc.buffer,desc.byteOffset??0,desc.byteLength);if(description&&(a.length!==description.length||a.some((v,i)=>v!==description[i])))throw new Error('Encoder changed AVC configuration.');description=a.slice();}
    // Some native encoders round rational timestamps by a microsecond.
    // Require one in-order packet per scheduled frame; normalize only
    // sub-frame rounding, never missing, duplicate or reordered frames.
    const expected=frames[packets.length]?.timestamp,actual=chunk.timestamp;
    if(expected===undefined||!Number.isSafeInteger(actual)||Math.abs(actual-expected)>2)throw new Error('Reordered or missing encoded frames at frame '+packets.length+' (expected '+expected+' µs, received '+actual+' µs).');
    total+=chunk.byteLength;if(total+audioBytes>limit)throw new Error('Offline export exceeded its buffer.');const data=new Uint8Array(chunk.byteLength);chunk.copyTo(data);
    if(!sink){packets.push({timestamp:expected,key:chunk.type==='key',data});return;}
    if(codec==='avc'&&!description)throw new Error('Missing AVC decoder configuration.');
    isKey??=keyReader84(codec,description);packets.push({timestamp:expected,key:isKey(data),size:data.length,at:total-data.length});sink.append(new Blob([data]));
  }catch(e){failure=e;}}});
  const rest=()=>bounded(encoder.flush(),signal).catch(e=>{throw failure??stopped132(e);});
  try{
    encoder.configure(config);
    for(const [i,f] of frames.entries()){
      check(signal);if(failure)throw failure;
      const drawn=await draw(f);check(signal);const canvas=tone?tone.apply(drawn):drawn,frame=new Frame(canvas,{timestamp:f.timestamp,duration:f.duration});
      try{encoder.encode(frame,{keyFrame:f.key});}finally{frame.close();}
      if(encoder.encodeQueueSize>=8)await rest();if(failure)throw failure;
      // Let storage catch up, so pending video never piles up in memory.
      if(sink?.pendingChunks>=8)await bounded(sink.tail,signal);if(failure)throw failure;onProgress((i+1)/frames.length*.95);
    }
    await rest();check(signal);if(failure)throw failure;
    // Label an MP4 only when the browser's word and the stored picture agree.
    let label=full&&color?{...color,fullRange:true}:null;
    if(format==='mp4'&&color&&h264SaysColour93(description)===false){
      try{encoder.close();}catch{}
      const stored=await storedMatrix93(config,description,Encoder,Frame);check(signal);
      if(stored&&stored===({bt709:'hd',smpte170m:'sd',bt470bg:'sd'})[color.matrix])// With the tones put back (see toneTable93), they are ordinary video
        // tones again. Safari's word, sRGB, would show the file too dark.
        label={primaries:color.primaries,transfer:tone?'bt709':color.transfer,matrix:color.matrix,fullRange:false};
    }
    const media=sink?await sink.finish('application/octet-stream',signal):null;
    const blob=muxVideo52(plan,packets,{format,codec,description,limit,audio,media,color:label});onProgress(1);
    return {blob,ext:format,duration:frames.length/plan.fps};
  }finally{try{encoder.close();}catch{}tone?.close();packets.length=0;}
}

// W53: PCM is already mixed by the editor. Encode bounded stereo chunks
// without retaining AudioData or relying on wall-clock playback.
// Safari before version 26 has no sound encoder at all; an MP4 then gets its
// sound from video-aac.mjs. So does Chrome on Android before it offered AAC (W144).
export async function supportedAudioEncoder53(plan,format,Encoder=globalThis.AudioEncoder){
  const own=format==='mp4'&&typeof globalThis.VideoEncoder==='function'?{codec:'mp4a.40.2',sampleRate:48000,numberOfChannels:2,bitrate:plan.audioBitrate??128000,own99:true}:null;
  if(Encoder===undefined&&own)return own;
  if(typeof Encoder?.isConfigSupported!=='function'||!['mp4','webm'].includes(format))return null;
  const config={codec:format==='mp4'?'mp4a.40.2':'opus',sampleRate:48000,numberOfChannels:2,bitrate:plan.audioBitrate??128000};
  try{return (await bounded(Encoder.isConfigSupported(config)))?.supported?config:own;}catch{return own;}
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
  let problem=null,desc=null,rested=false;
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
    await bounded(encoder.flush(),signal);rested=true;check(signal);if(problem)throw problem;
  }finally{problem??=Error('Finished.');closeEncoder93(encoder,rested);}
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
// Closing a sound encoder that is still busy makes WebKit on a Mac report a
// failed encoding, although nothing is wrong. After a cancel, let it finish
// the few blocks it holds, for at most two seconds, and only then close it.
export function closeEncoder93(encoder,rested=false){
  const close=()=>{try{encoder.close();}catch{}};
  let rest=null;if(!rested&&encoder.state==='configured')try{rest=encoder.flush();}catch{}
  if(!rest){close();return;}
  const timer=setTimeout(close,2000);Promise.resolve(rest).catch(()=>{}).then(()=>{clearTimeout(timer);close();});
}
export async function encodeAudio53(plan,pcm,{format,signal,onProgress=()=>{},Encoder=globalThis.AudioEncoder,Data=globalThis.AudioData,Decoder=globalThis.AudioDecoder,Chunk=globalThis.EncodedAudioChunk,tail83=0}={}){
  const samples=Math.round(plan.duration*plan.fps)*48000/plan.fps,step=format==='mp4'?1024:960,limit=plan.recordingByteLimit??maxBytes(plan);
  if(!Number.isInteger(samples)||samples<48000||samples>maxSeconds(plan)*48000||pcm?.sampleRate!==48000||pcm.numberOfChannels!==2||
     Math.abs(pcm.length-samples)>800||!Number.isSafeInteger(limit)||limit<1||limit>maxBytes(plan))throw new Error('Invalid bounded offline PCM.');
  check(signal);let config=await bounded(supportedAudioEncoder53(plan,format,Encoder),signal);
  // Without a picture nothing else is needed: a browser that has no AAC encoder
  // of its own still gets an M4A file, from the encoder in video-aac.mjs.
  if(!config&&plan.soundOnly120&&format==='mp4')config={bitrate:plan.audioBitrate,own99:true};
  if(config?.own99){
    const own=await import('./video-aac.mjs'),made=await own.encodeAac99(pcm,samples,{bitrate:config.bitrate,signal,onProgress});
    return {...validateAudio53(plan,made,format,{trimSilentTail:true}),own99:true};
  }
  if(!config||typeof Data!=='function')throw new Error('No compatible WebCodecs audio encoder for these settings.');
  // A long mix is read in blocks (pcm.read) and never held whole.
  const left=pcm.read?null:pcm.getChannelData(0),right=pcm.read?null:pcm.getChannelData(1),packets=[];let description=null,failure=null,total=0,rested=false;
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
      if(n&&pcm.read){const block=await pcm.read(source,n);check(signal);data.set(block[0]);data.set(block[1],frames);}
      else if(n){data.set(left.subarray(source,source+n));data.set(right.subarray(source,source+n),frames);}
      const frame=new Data({format:'f32-planar',sampleRate:48000,numberOfFrames:frames,numberOfChannels:2,timestamp:Math.round(i*1e6/48000),data});
      try{encoder.encode(frame);}finally{frame.close();}
      // Never flush between PCM chunks: that can insert encoder padding
      // or reset delay. Wait for backpressure to subside instead.
      const deadline=Date.now()+12000;
      while(encoder.encodeQueueSize>=8){check(signal);if(failure)throw failure;if(Date.now()>deadline)throw new Error('Offline audio encoder timed out.');await new Promise(resolve=>setTimeout(resolve,8));}
      onProgress(Math.max(0,Math.min(1,(source+n)/samples)));
    }
    await bounded(encoder.flush(),signal);rested=true;check(signal);if(failure)throw failure;
    // Native AAC may emit complete leading priming frames without negative
    // timestamps. Correct only after an independent, same-config calibration.
    // Revalidate every original timestamp before normalizing the clock.
    const muxDescription=format==='mp4'?aacSpecificConfig53(description):description;
    // Count native surplus relative to the actual input, not the
    // project duration: the explicit prefix is not encoder priming.
    const surplus=packets.length-Math.ceil((samples+prefix)/step)-tail83,done=(...args)=>({...validateAudio53(...args),...(description?{cookie92:description}:{})});
    const first=packets[0]?.timestamp;
    if(format==='mp4'&&(!Number.isSafeInteger(first)||first>0||first< -120000))throw Error('Invalid audio encoder start timestamp.');
    const shift=offset=>packets.map(p=>({...p,timestamp:p.timestamp-Math.round(offset*1e6/48000)}));
    if(format==='mp4'&&packets[0]?.timestamp===0&&surplus>0&&surplus<=5){
      const invalid=packets.findIndex((p,i)=>!p.data.length||p.data.length>65536||!Number.isSafeInteger(p.timestamp)||Math.abs(p.timestamp-i*step*1e6/48000)>2);
      if(invalid>=0)throw Error('Invalid AAC packet before calibration (index '+invalid+', count '+packets.length+', timestamp '+packets[invalid].timestamp+', expected '+Math.round(invalid*step*1e6/48000)+', bytes '+packets[invalid].data.length+').');
      // Calibrate using the verified native cookie and, if the decoder
      // rejects that wrapper, the validated standards-compliant ASC.
      const delay=await calibrateAac53(config,description,surplus,{Encoder,Data,Decoder,Chunk,signal});check(signal);
      return done(plan,{description:muxDescription,packets:shift(delay+prefix)},format,{trimSilentTail:true});
    }
    // Some encoders delay the sound yet emit no extra packet and report no
    // delay (WebKit on Linux: 1600 samples). Assuming zero would save a file
    // whose audio is late and cut short. Encode again with a silent tail
    // that can hold the delay, then measure it like any other.
    if(format==='mp4'&&first===0&&surplus===0){
      // The first pass already filled the bar; the second must not move it back.
      if(!tail83)return encodeAudio53(plan,pcm,{format,signal,Encoder,Data,Decoder,Chunk,tail83:AAC_TAIL83});
      const delay=await calibrateAac53(config,description,0,{Encoder,Data,Decoder,Chunk,signal});check(signal);
      return done(plan,{description:muxDescription,packets:shift(delay+prefix)},format,{trimSilentTail:true,tailBlocks:AAC_TAIL83});
    }
    if(tail83)throw Error('AAC encoder delay changed between passes.');
    return done(plan,{description:muxDescription,packets:prefix?shift(prefix):packets},format,{trimSilentTail:format==='webm'});
  }finally{failure??=Error('Finished.');closeEncoder93(encoder,rested);}
}

// W92: is the sound that was mixed still there after encoding? Loudness of the
// mix is noted while it is read, in 50 ms steps, and compared with the encoded
// sound decoded again. Only loudness is kept, so length does not cost memory.
const BIN92=2400;
export function loudness92(){
  const bins=[];
  const add=(at,left,right)=>{for(let i=0;i<left.length;i++){const k=Math.floor((at+i)/BIN92);if(k<0)continue;const b=bins[k]??=[0,0,0,0,0];b[0]++;b[1]+=left[i];b[2]+=left[i]*left[i];b[3]+=right[i];b[4]+=right[i]*right[i];}};
  // Power around the mean: a constant offset is not sound and codecs remove it.
  const power=(from,to)=>{let n=0,sum=0;for(let k=Math.max(0,from);k<to;k++){const b=bins[k];if(!b)continue;n+=b[0];sum+=Math.max(0,b[2]-b[1]*b[1]/b[0])+Math.max(0,b[4]-b[3]*b[3]/b[0]);}return n?sum/(2*n):0;};
  return {add,power,reset(){bins.length=0;},get length(){return bins.length;}};
}
export function meteredPcm92(pcm,meter){
  const at=async(start,n)=>pcm.read?await pcm.read(start,n):[0,1].map(c=>pcm.getChannelData(c).subarray(start,start+n));
  // A second encoding pass starts again at zero.
  return {sampleRate:pcm.sampleRate,numberOfChannels:pcm.numberOfChannels,length:pcm.length,read:async(start,n)=>{const got=await at(start,n);if(start===0)meter.reset();meter.add(start,got[0],got[1]);return got;}};
}
// W144: the sound of a finished file, encoded and proven. Some phones have an AAC
// encoder whose delay cannot be measured, or whose sound does not pass the check.
// Measured on Android 16: 2048 samples late, with a single extra packet, so the end is cut.
// Nothing of such a try is used: an MP4 then gets its sound from video-aac.mjs,
// whose delay is known, and passes the same check. One second is tried first, so
// that nobody waits for a whole video only to start over.
export async function encodeSound144(plan,pcm,{format,signal,meter,onProgress=()=>{},onOwn=()=>{},encode=encodeAudio53,verify=verifySound92,Encoder=globalThis.AudioEncoder}={}){
  const config=format==='mp4'?await supportedAudioEncoder53(plan,format,Encoder):null,own=async error=>{
    check(signal);onOwn(error);const made=await import('./video-aac.mjs'),samples=Math.round(plan.duration*plan.fps)*48000/plan.fps;
    const audio={...validateAudio53(plan,await made.encodeAac99(meteredPcm92(pcm,meter),samples,{bitrate:plan.audioBitrate??128000,signal,onProgress}),format,{trimSilentTail:true}),own99:true};
    await verify(audio,meter,{format,signal});return audio;
  };
  const native=config&&!config.own99;
  if(native)try{await encode({duration:1,fps:30,audioBitrate:plan.audioBitrate},{sampleRate:48000,numberOfChannels:2,length:48000,read:async(at,n)=>{const tone=Float32Array.from({length:n},(_,i)=>.2*Math.sin((at+i)*.06));return [tone,tone];}},{format,signal});}
  catch(error){if(signal?.aborted)throw error;return own(error);}
  try{const audio=await encode(plan,meteredPcm92(pcm,meter),{format,signal,onProgress});await verify(audio,meter,{format,signal});return audio;}
  catch(error){if(!native||signal?.aborted)throw error;return own(error);}
}
// Every half second that is audible in the mix must be audible in the file, and
// nowhere may the file be much louder. 0.1 s of slack covers codec delay.
export function compareLoudness92(mix,file){
  const span=10,best=(x,k,to)=>Math.max(...[-2,-1,0,1,2].map(d=>x.power(k+d,to+d)));
  for(let k=0;k<mix.length;k+=span){
    const to=Math.min(mix.length,k+span),want=mix.power(k,to);
    if(want>1e-5&&best(file,k,to)<want/4)throw new Error('The sound is missing or too quiet at '+(k*BIN92/48000).toFixed(1)+' s in the finished file. No file was saved.');
    const got=file.power(k,to);
    if(got>1e-3&&got>best(mix,k,to)*10)throw new Error('The sound is wrong at '+(k*BIN92/48000).toFixed(1)+' s in the finished file. No file was saved.');
  }
}
export async function verifySound92(audio,meter,{format,signal,Decoder=globalThis.AudioDecoder,Chunk=globalThis.EncodedAudioChunk}={}){
  if(audio.own99){// Our own sound must be proven by the browser's decoder, or no file is saved.
    const own=await import('./video-aac.mjs'),file=loudness92(),data=audio.packets.map(p=>p.data);
    try{
      // In pieces of 21 seconds, so that a long one does not fill the memory.
      for(let i=0;i<data.length;i+=1000){const from=Math.max(0,i-4),n=Math.min(1000,data.length-i),pcm=await own.decodeAac99(data.slice(from,i+n+2),i-from,n,{signal});file.add(i*audio.step-audio.priming,pcm[0],pcm[1]);}
    }catch{check(signal);throw new Error('The finished sound could not be decoded. No file was saved.');}
    compareLoudness92(meter,file);return true;
  }
  if(typeof Decoder!=='function'||typeof Chunk!=='function')return false;
  const step=format==='mp4'?1024:960,first=Math.round((audio.packets[0]?.timestamp??0)*48000/1e6);
  const decode=async description=>{
    const file=loudness92();let at=first,problem=null;
    const decoder=new Decoder({error:e=>{problem??=e;},output:frame=>{try{
      if(problem)return;const n=frame.numberOfFrames,ch=[new Float32Array(n),new Float32Array(n)];
      if(frame.sampleRate!==48000||frame.numberOfChannels!==2)throw new Error('Unexpected decoded sound.');
      for(let c=0;c<2;c++)frame.copyTo(ch[c],{planeIndex:c,format:'f32-planar'});file.add(at,ch[0],ch[1]);at+=n;
    }catch(e){problem=e;}finally{frame.close();}}});
    try{
      decoder.configure({codec:format==='mp4'?'mp4a.40.2':'opus',sampleRate:48000,numberOfChannels:2,...(description?{description}:{})});
      for(let i=0;i<audio.packets.length;i++){
        check(signal);if(problem)throw problem;decoder.decode(new Chunk({type:'key',timestamp:Math.round(i*step*1e6/48000),data:audio.packets[i].data}));
        const deadline=Date.now()+12000;while(decoder.decodeQueueSize>=32){check(signal);if(problem)throw problem;if(Date.now()>deadline)throw new Error('Sound check timed out.');await new Promise(resolve=>setTimeout(resolve,4));}
      }
      await bounded(decoder.flush(),signal);check(signal);if(problem)throw problem;return file;
    }finally{try{decoder.close();}catch{}}
  };
  // Older WebKit reads only its own wrapped cookie, newer only the standard one.
  const cookies=[audio.description,audio.cookie92].filter((x,i,all)=>x&&all.indexOf(x)===i);let file=null;
  for(const description of cookies.length?cookies:[null])try{file=await decode(description);break;}catch(error){check(signal);}
  // A browser that cannot decode its own sound proves nothing either way.
  if(!file)return false;
  compareLoudness92(meter,file);return true;
}
// W92: a real-time recording can come out silent when the browser stops its
// sound clock. Say so only when a source is proven to have sound there.
export function audible92(buffer,start=0,end=buffer.duration,floor=.01){
  const from=Math.max(0,Math.floor(start*buffer.sampleRate)),to=Math.min(buffer.length,Math.ceil(end*buffer.sampleRate));
  for(let c=0;c<buffer.numberOfChannels;c++){const x=buffer.getChannelData(c);for(let i=from;i<to;i++)if(Math.abs(x[i])>floor)return true;}
  return false;
}
// W86: sound for long exports, straight from the source file. decodeAudioData
// needs the whole recording in memory, too much for a phone. Read the MP4/MOV
// sample table, decode AAC-LC in short blocks, and place it by the file's own
// edit list. Anything whose timing is not certain is refused.
const AAC86=1024,BLOCK86=96,TAPS86=16;
const noAudio86=why=>new Error('The sound in this video cannot be placed exactly ('+why+').');
function boxes86(d,from=0,to=d.length){
  const out=[],v=new DataView(d.buffer,d.byteOffset,d.byteLength);
  for(let p=from;p+8<=to;){
    let size=v.getUint32(p),head=8;if(size===1){if(p+16>to)throw noAudio86('invalid file');size=v.getUint32(p+8)*2**32+v.getUint32(p+12);head=16;}if(size===0)size=to-p;
    if(size<head||p+size>to)throw noAudio86('invalid file');
    out.push({type:String.fromCharCode(...d.subarray(p+4,p+8)),start:p+head,end:p+size});p+=size;
  }return out;
}
// Top-level boxes can have a normal 8-byte header or a 16-byte largesize
// header. Only the original 32-bit size of zero means "through EOF".
async function topBox86(file,p,bad){
  const h=new DataView(await file.slice(p,p+16).arrayBuffer());
  if(h.byteLength<8)throw bad('invalid file');
  let size=h.getUint32(0),head=8;const type=String.fromCharCode(...[4,5,6,7].map(i=>h.getUint8(i)));
  if(size===1){if(h.byteLength<16)throw bad('invalid file');size=h.getUint32(8)*2**32+h.getUint32(12);head=16;}
  else if(size===0)size=file.size-p;
  if(!Number.isSafeInteger(size)||size<head||size>file.size-p)throw bad('invalid file');
  return {type,size,head};
}
export async function sourceAudio86(file){
  let moov=null;
  for(let p=0,n=0;p+8<=file.size;){
    if(++n>1024)throw noAudio86('invalid file');
    const {type,size,head}=await topBox86(file,p,noAudio86);
    if(n===1&&!['ftyp','wide','mdat','moov','free','skip'].includes(type))throw noAudio86('not an MP4 or MOV file');
    if(type==='moof')throw noAudio86('fragmented file');
    if(type==='moov'){if(moov)throw noAudio86('several indexes');if(size>32*1024*1024)throw noAudio86('oversized index');moov=new Uint8Array(await file.slice(p+head,p+size).arrayBuffer());}
    p+=size;
  }
  if(!moov)throw noAudio86('no index');
  const d=moov,v=new DataView(d.buffer,d.byteOffset,d.byteLength),kids=b=>boxes86(d,b.start,b.end),need=(b,type)=>{const x=kids(b).find(k=>k.type===type);if(!x)throw noAudio86('no '+type);return x;};
  const top=boxes86(d);if(top.some(b=>b.type==='mvex'))throw noAudio86('fragmented file');
  const mvhd=top.find(b=>b.type==='mvhd');if(!mvhd)throw noAudio86('invalid file');
  const movieScale=v.getUint32(mvhd.start+(d[mvhd.start]===1?20:12)),sound=[];
  for(const trak of top.filter(b=>b.type==='trak')){
    const mdia=need(trak,'mdia'),hdlr=need(mdia,'hdlr');if(String.fromCharCode(...d.subarray(hdlr.start+8,hdlr.start+12))!=='soun')continue;
    if(d[need(trak,'tkhd').start+3]&1)sound.push({trak,mdia});else sound.disabled=true;
  }
  if(!sound.length){if(sound.disabled)throw noAudio86('its sound track is disabled');return null;} // really silent
  if(sound.length>1)throw noAudio86('several sound tracks');
  const {trak,mdia}=sound[0],mdhd=need(mdia,'mdhd'),scale=v.getUint32(mdhd.start+(d[mdhd.start]===1?20:12)),stbl=need(need(mdia,'minf'),'stbl');
  const stsd=need(stbl,'stsd'),entries=boxes86(d,stsd.start+8,stsd.end);if(entries.length!==1||entries[0].type!=='mp4a')throw noAudio86('format '+(entries[0]?.type??'unknown'));
  const e=entries[0],version=v.getUint16(e.start+8);let inner=boxes86(d,e.start+28+(version===1?16:version===2?36:0),e.end);
  const wave=inner.find(b=>b.type==='wave');if(wave)inner=kids(wave);const esds=inner.find(b=>b.type==='esds');if(!esds)throw noAudio86('no AAC settings');
  // ES descriptor -> decoder configuration -> AudioSpecificConfig.
  const tag=(p,want)=>{if(d[p++]!==want)throw noAudio86('AAC settings');let n=0;for(let i=0;i<4;i++){const b=d[p++];n=n*128+(b&127);if(!(b&128))break;}if(p+n>esds.end)throw noAudio86('AAC settings');return p;};
  let q=tag(esds.start+4,3);const flags=d[q+2];q+=3+(flags&128?2:0);if(flags&64)q+=1+d[q];if(flags&32)q+=2;q=tag(q,4);if(d[q]!==0x40)throw noAudio86('not AAC');q=tag(q+13,5);
  const rate=[96000,88200,64000,48000,44100,32000,24000,22050,16000,12000,11025,8000][(d[q]&7)*2+(d[q+1]>>7)],channels=d[q+1]>>3&15;
  if(d[q]>>3!==2||!rate||rate>48000||channels<1||channels>2||d[q+1]&4)throw noAudio86('AAC variant');
  if(scale!==rate)throw noAudio86('unusual time scale');
  const table=(type,width)=>{const b=need(stbl,type),n=v.getUint32(b.start+4);if(b.start+8+n*width>b.end)throw noAudio86('invalid index');return {n,at:i=>b.start+8+i*width};};
  const stts=table('stts',8);let count=0,time=0;
  for(let i=0;i<stts.n;i++){const n=v.getUint32(stts.at(i)),delta=v.getUint32(stts.at(i)+4);
    // Phones round timestamps by a few samples. A real gap moves the sound.
    const last=i===stts.n-1&&n===1;count+=n;time+=n*delta;if(count>2e6||!last&&(Math.abs(time-count*AAC86)>rate/200||Math.abs(delta-AAC86)>rate/200))throw noAudio86('gaps in the sound');}
  const sz=need(stbl,'stsz'),fixed=v.getUint32(sz.start+4);if(v.getUint32(sz.start+8)!==count||!fixed&&sz.start+12+count*4>sz.end||!count)throw noAudio86('invalid index');
  const wide=kids(stbl).some(b=>b.type==='co64'),chunks=table(wide?'co64':'stco',wide?8:4),stsc=table('stsc',12),offsets=new Float64Array(count),sizes=new Uint32Array(count);
  let n=0;for(let i=0;i<stsc.n;i++){const first=v.getUint32(stsc.at(i)),per=v.getUint32(stsc.at(i)+4),next=i+1<stsc.n?v.getUint32(stsc.at(i+1)):chunks.n+1;
    for(let c=first;c<next&&n<count;c++){if(c<1||c>chunks.n)throw noAudio86('invalid index');let at=wide?v.getUint32(chunks.at(c-1))*2**32+v.getUint32(chunks.at(c-1)+4):v.getUint32(chunks.at(c-1));
      for(let k=0;k<per&&n<count;k++){const size=fixed||v.getUint32(sz.start+12+n*4);if(!size||size>65536||at+size>file.size)throw noAudio86('invalid index');offsets[n]=at;sizes[n++]=size;at+=size;}}}
  if(n!==count)throw noAudio86('invalid index');
  // Presentation time t plays media sample skip+(t-delay)*rate, until end.
  let skip=0,delay=0,end=Infinity;const edts=kids(trak).find(b=>b.type==='edts');
  if(edts){const elst=need(edts,'elst'),long=d[elst.start]===1,width=long?20:12,total=v.getUint32(elst.start+4),list=[];if(elst.start+8+total*width>elst.end||total>8)throw noAudio86('several edits');
    for(let i=0;i<total;i++){const at=elst.start+8+i*width;list.push({span:(long?v.getUint32(at)*2**32+v.getUint32(at+4):v.getUint32(at))/movieScale,media:long?Number(v.getBigInt64(at+8)):v.getInt32(at+4),speed:v.getUint32(at+width-4)});}
    if(list[0]?.media===-1)delay=list.shift().span;
    if(list.length>1||list.some(x=>x.media<0||x.speed!==65536))throw noAudio86('several edits');
    if(list.length){skip=list[0].media;if(list[0].span>0)end=skip+Math.round(list[0].span*rate);}}
  return {file,config:{codec:'mp4a.40.2',sampleRate:rate,numberOfChannels:channels,description:d.slice(q,q+2)},rate,channels,count,offsets,sizes,skip,delay,end:Math.min(end,count*AAC86)};
}
async function readPackets86(a,from,to,signal,use){
  for(let i=from;i<to;){// Read neighbouring samples together; skip long video runs.
    let j=i+1;while(j<to&&a.offsets[j]>=a.offsets[j-1]&&a.offsets[j]-a.offsets[i]<262144)j++;
    const base=a.offsets[i],bytes=new Uint8Array(await a.file.slice(base,a.offsets[j-1]+a.sizes[j-1]).arrayBuffer());check(signal);
    for(;i<j;i++)use(i,bytes.subarray(a.offsets[i]-base,a.offsets[i]-base+a.sizes[i]));
  }
}
// 48 kHz stereo reader over the clips of a long plan. Holds two short decoded
// blocks per source at most.
export async function longAudio86(plan,sourceFile,{signal,Decoder=globalThis.AudioDecoder,Chunk=globalThis.EncodedAudioChunk}={}){
  // Safari before 26 has no sound decoder either. decodeAudioData then reads the
  // same short blocks, at the place measured in video-aac.mjs.
  const own=Decoder===undefined&&typeof (globalThis.OfflineAudioContext??globalThis.webkitOfflineAudioContext)==='function'?await import('./video-aac.mjs'):null;
  if(!own&&(typeof Decoder!=='function'||typeof Chunk!=='function'))throw new Error('Block audio decoding is unavailable in this browser.');
  const tracks=new Map(),length=Math.round(plan.duration*plan.fps)*48000/plan.fps;
  for(const s of plan.segments){const id=s.clip.source.id;if(!(s.speed>=.25&&s.speed<=4))throw new Error('Unsupported clip speed.');if(s.clip.volume>0&&!tracks.has(id)){
    const a=await sourceAudio86(sourceFile(id));check(signal);
    if(a){if(typeof Decoder?.isConfigSupported==='function'&&!(await bounded(Decoder.isConfigSupported(a.config),signal))?.supported)throw noAudio86('unsupported AAC');
      let g=48000,h=a.rate;while(h)[g,h]=[h,g%h];a.up=48000/g;a.down=a.rate/g;a.blocks=new Map();
      if(a.rate!==48000){// Windowed-sinc filter bank, one row per output phase.
        a.bank=new Float32Array(a.up*2*TAPS86);for(let p=0;p<a.up;p++){let sum=0;for(let k=0;k<2*TAPS86;k++){const x=k-TAPS86+1-p/a.up,w=.42+.5*Math.cos(Math.PI*x/TAPS86)+.08*Math.cos(2*Math.PI*x/TAPS86),y=x?Math.sin(Math.PI*x)/(Math.PI*x)*w:1;a.bank[p*2*TAPS86+k]=y;sum+=y;}for(let k=0;k<2*TAPS86;k++)a.bank[p*2*TAPS86+k]/=sum;}}}
    tracks.set(id,a);}}
  const block=async(a,index)=>{
    const have=a.blocks.get(index);if(have)return have;
    const first=index*BLOCK86,from=Math.max(0,first-2),to=Math.min(a.count,first+BLOCK86),pcm=[0,1].map(()=>new Float32Array(BLOCK86*AAC86)),seen=new Set();let problem=null;
    if(own){
      const lead=Math.max(0,first-4),stop=Math.min(a.count,to+2),packets=[];
      await readPackets86(a,lead,stop,signal,(i,data)=>packets.push(data.slice()));
      const got=await own.decodeAac99(packets,first-lead,to-first,{rate:a.rate,channels:a.channels,signal});check(signal);
      for(let c=0;c<2;c++)pcm[c].set(got[Math.min(c,a.channels-1)]);
      if(a.blocks.size>1)a.blocks.delete(a.blocks.keys().next().value);a.blocks.set(index,pcm);return pcm;
    }
    const decoder=new Decoder({error:e=>{problem??=e;},output:frame=>{try{
      if(problem)return;const at=Math.round(frame.timestamp*a.rate/1e6/AAC86);
      if(frame.sampleRate!==a.rate||frame.numberOfChannels!==a.channels||frame.numberOfFrames!==AAC86||at<from||at>=to||seen.has(at))throw noAudio86('unexpected decoder output');seen.add(at);
      if(at>=first)for(let c=0;c<2;c++)frame.copyTo(pcm[c].subarray((at-first)*AAC86,(at-first+1)*AAC86),{planeIndex:Math.min(c,a.channels-1),format:'f32-planar'});
    }catch(e){problem=e;}finally{frame.close();}}});
    try{
      decoder.configure(a.config);
      await readPackets86(a,from,to,signal,(i,data)=>decoder.decode(new Chunk({type:'key',timestamp:Math.round(i*AAC86*1e6/a.rate),data})));
      await bounded(decoder.flush(),signal);check(signal);if(problem)throw problem;
    }catch(e){check(signal);throw problem??e;}finally{try{decoder.close();}catch{}}
    for(let i=first;i<to;i++)if(!seen.has(i))throw noAudio86('missing decoder output');
    if(a.blocks.size>1)a.blocks.delete(a.blocks.keys().next().value);a.blocks.set(index,pcm);return pcm;
  };
  // n samples of one clip at 48 kHz, from sample `from` after its start.
  const pull=async(a,clip,from,n)=>{
    // Source position in units of 1/up sample, exact for the whole clip.
    const base=Math.round((a.skip+(clip.start-a.delay)*a.rate)*a.up),at=i=>base+(from+i)*a.down;
    const low=Math.floor(at(0)/a.up)-TAPS86,high=Math.floor(at(n-1)/a.up)+TAPS86+1,size=BLOCK86*AAC86,src=[0,1].map(()=>new Float32Array(high-low)),got=[0,1].map(()=>new Float32Array(n));
    const min=Math.max(low,a.skip,0),max=Math.min(high,a.end);
    for(let p=min;p<max;){const index=Math.floor(p/size),stop=Math.min(max,(index+1)*size),pcm=await block(a,index);for(let c=0;c<2;c++)src[c].set(pcm[c].subarray(p-index*size,stop-index*size),p-low);p=stop;}
    for(let c=0;c<2;c++)for(let i=0;i<n;i++){
      const x=at(i),whole=Math.floor(x/a.up),phase=x-whole*a.up;
      if(!a.bank)got[c][i]=src[c][whole-low];else{const row=phase*2*TAPS86,first=whole-TAPS86+1-low;let y=0;for(let k=0;k<2*TAPS86;k++)y+=src[c][first+k]*a.bank[row+k];got[c][i]=y;}
    }return got;
  };
  const stretched=new Map();
  const read=async(start,n)=>{
    const out=[new Float32Array(n),new Float32Array(n)];
    for(const s of plan.segments){
      const a=tracks.get(s.clip.source.id),begin=Math.round(s.projectStart*48000),lo=Math.max(start,begin),hi=Math.min(start+n,Math.round(s.projectEnd*48000));if(!a||lo>=hi||!s.clip.volume)continue;
      let got;
      if(s.speed===1)got=await pull(a,s.clip,lo-begin,hi-lo);
      else{
        if(!stretched.has(s))stretched.set(s,stretch88((from,count)=>pull(a,s.clip,from,count),Math.round((s.clip.end-s.clip.start)*48000),s.speed));
        got=await stretched.get(s)(lo-begin,hi-lo);check(signal);
      }
      for(let c=0;c<2;c++)for(let i=0;i<hi-lo;i++)out[c][lo-start+i]+=got[c][i]*s.clip.volume;
    }return out;
  };
  return {sampleRate:48000,numberOfChannels:2,length,read};
}
// Changed speed at the original pitch (waveform-similarity overlap-add).
// Each 40 ms piece is taken near its exact place in the source, moved at most
// 12.5 ms so the waves join. Places are computed from the clip start, never
// accumulated, so sound cannot drift from the picture at any length.
// Below half speed a move in the source is heard several times longer, so the
// search gets narrower and a sound stays within one picture of its place.
const HOP88=960,SEEK88=600;
export function stretch88(pull,length,speed){
  // Below half speed the pieces are shorter too: fewer repeats at a sudden start.
  const HOP=speed<.5?HOP88/2:HOP88,hann=Float32Array.from({length:2*HOP},(_,i)=>.5-.5*Math.cos(Math.PI*i/HOP)),limit=Math.max(0,length-2*HOP),seek=speed<.5?Math.round(SEEK88*2*speed):SEEK88;
  let k,previous,tail,cache;const reset=()=>{k=-1;previous=-2*HOP;tail=null;cache=null;};reset();
  const piece=async()=>{
    const ideal=Math.round((k+1)*HOP*speed)-HOP;let place=k<0?-HOP:Math.max(0,Math.min(limit,ideal));
    if(k>=0){
      const lo=Math.max(0,Math.min(limit,ideal-seek)),hi=Math.max(0,Math.min(limit,ideal+seek)),natural=previous+HOP;
      const [cl,cr]=await pull(lo,hi-lo+HOP),[nl,nr]=await pull(natural,HOP);
      const score=(at,step)=>{let xy=0,xx=1e-9;for(let i=0;i<HOP;i+=step){const x=cl[at-lo+i]+cr[at-lo+i];xy+=x*(nl[i]+nr[i]);xx+=x*x;}return xy/Math.sqrt(xx);};
      // Prefer the exact place unless another joins clearly better (silence).
      let best=score(place,4)+1e-6,rough=place;for(let at=lo;at<=hi;at+=4){const v=score(at,4);if(v>best){best=v;rough=at;}}
      if(rough!==place){best=-Infinity;for(let at=Math.max(lo,rough-4);at<=Math.min(hi,rough+4);at++){const v=score(at,1);if(v>best){best=v;place=at;}}}
    }
    const src=await pull(place,2*HOP),out=[0,1].map(()=>new Float32Array(HOP)),next=[0,1].map(()=>new Float32Array(HOP));
    for(let c=0;c<2;c++)for(let i=0;i<HOP;i++){out[c][i]=(tail?tail[c][i]:0)+src[c][i]*hann[i];next[c][i]=src[c][HOP+i]*hann[HOP+i];}
    tail=next;previous=place;cache={at:k*HOP,out};k++;
  };
  // Sequential reader: asking for an earlier sample starts again from zero.
  return async(from,n)=>{
    const got=[new Float32Array(n),new Float32Array(n)];if(cache&&from<cache.at)reset();
    for(let i=0;i<n;){
      while(!cache||cache.at+HOP<=from+i)await piece();
      const at=from+i-cache.at,count=Math.min(n-i,HOP-at);for(let c=0;c<2;c++)got[c].set(cache.out[c].subarray(at,at+count),i);i+=count;
    }return got;
  };
}

// W97: the pictures of an MP4 or MOV in order, without a jump of the player for
// each. Every picture is named by its own time in the file. Anything unusual in
// the file gives null, and the caller goes on with the player.
const plain97=why=>new Error('These pictures cannot be read in order ('+why+').');
export function videoCodec97(type,d,box){
  const hex=n=>n.toString(16).padStart(2,'0'),c=d.subarray(box.start,box.end);
  if(box.type==='avcC'&&type==='avc1'&&c.length>6&&c[0]===1)return 'avc1.'+hex(c[1])+hex(c[2])+hex(c[3]);
  if(box.type!=='hvcC'||!['hvc1','hev1'].includes(type)||c.length<23||c[0]!==1)return null;
  let flags=0;for(let i=0;i<32;i++)if(c[2+(i>>3)]>>(7-(i&7))&1)flags+=2**i;
  const limits=[...c.subarray(6,12)];while(limits.length&&!limits.at(-1))limits.pop();
  return [type,['','A','B','C'][c[1]>>6]+(c[1]&31),flags.toString(16),(c[1]&32?'H':'L')+c[12],...limits.map(x=>x.toString(16))].join('.');
}
export async function pictureIndex97(file){
  let moov=null;
  for(let p=0,n=0;p+8<=file.size;){
    if(++n>1024)throw plain97('invalid file');
    const {type,size,head}=await topBox86(file,p,plain97);
    if(n===1&&!['ftyp','wide','mdat','moov','free','skip'].includes(type)||type==='moof')throw plain97('not a plain MP4 or MOV');
    if(type==='moov'){if(moov||size>32*1024*1024)throw plain97('index');moov=new Uint8Array(await file.slice(p+head,p+size).arrayBuffer());}
    p+=size;
  }
  if(!moov)throw plain97('no index');
  const d=moov,v=new DataView(d.buffer,d.byteOffset,d.byteLength),kids=b=>boxes86(d,b.start,b.end),find=(b,type)=>kids(b).find(k=>k.type===type),need=(b,type)=>{const x=find(b,type);if(!x)throw plain97('no '+type);return x;};
  const top=boxes86(d),mvhd=top.find(b=>b.type==='mvhd');if(!mvhd||top.some(b=>b.type==='mvex'))throw plain97('fragments');
  const films=top.filter(b=>b.type==='trak').filter(t=>{const h=need(need(t,'mdia'),'hdlr');return String.fromCharCode(...d.subarray(h.start+8,h.start+12))==='vide';});
  if(films.length!==1)throw plain97('several pictures');
  const trak=films[0],mdia=need(trak,'mdia'),scaleOf=b=>v.getUint32(b.start+(d[b.start]===1?20:12)),scale=scaleOf(need(mdia,'mdhd')),movie=scaleOf(mvhd),stbl=need(need(mdia,'minf'),'stbl');
  if(!scale||!movie)throw plain97('time scale');
  const stsd=need(stbl,'stsd'),entries=boxes86(d,stsd.start+8,stsd.end);if(entries.length!==1)throw plain97('several formats');
  const e=entries[0],setup=boxes86(d,e.start+78,e.end).find(b=>b.type==='avcC'||b.type==='hvcC'),codec=setup&&videoCodec97(e.type,d,setup);if(!codec)throw plain97('format '+e.type);
  const table=(b,width)=>{const n=v.getUint32(b.start+4);if(b.start+8+n*width>b.end)throw plain97('index');return {n,at:i=>b.start+8+i*width};};
  const sz=need(stbl,'stsz'),fixed=v.getUint32(sz.start+4),count=v.getUint32(sz.start+8);if(!count||count>1e6||!fixed&&sz.start+12+count*4>sz.end)throw plain97('index');
  const runs=(b,read)=>{const t=table(b,8),out=new Float64Array(count);let n=0;for(let i=0;i<t.n;i++){const k=v.getUint32(t.at(i)),value=read(t.at(i)+4);if(n+k>count)throw plain97('index');out.fill(value,n,n+k);n+=k;}if(n!==count)throw plain97('index');return out;};
  const steps=runs(need(stbl,'stts'),p=>v.getUint32(p)),ctts=find(stbl,'ctts'),later=ctts?runs(ctts,p=>v.getInt32(p)):null;
  // One edit at normal speed, after an optional empty one.
  let skip=0,delay=0;const edts=find(trak,'edts');
  if(edts){const elst=need(edts,'elst'),long=d[elst.start]===1,t=table(elst,long?20:12),list=[];if(t.n>2)throw plain97('several edits');
    for(let i=0;i<t.n;i++){const p=t.at(i);list.push({span:(long?Number(v.getBigUint64(p)):v.getUint32(p))/movie,media:long?Number(v.getBigInt64(p+8)):v.getInt32(p+4),speed:v.getUint32(p+(long?16:8))});}
    if(list[0]?.media===-1)delay=list.shift().span;if(list.length>1||list.some(x=>x.media<0||x.speed!==65536))throw plain97('several edits');skip=list[0]?.media??0;}
  const co64=find(stbl,'co64'),chunks=table(co64??need(stbl,'stco'),co64?8:4),stsc=table(need(stbl,'stsc'),12),offsets=new Float64Array(count),sizes=new Uint32Array(count),times=new Float64Array(count),keys=new Uint8Array(count);
  let n=0;for(let i=0;i<stsc.n;i++){const first=v.getUint32(stsc.at(i)),per=v.getUint32(stsc.at(i)+4),next=i+1<stsc.n?v.getUint32(stsc.at(i+1)):chunks.n+1;if(v.getUint32(stsc.at(i)+8)!==1)throw plain97('index');
    for(let c=first;c<next&&n<count;c++){if(c<1||c>chunks.n)throw plain97('index');let at=co64?Number(v.getBigUint64(chunks.at(c-1))):v.getUint32(chunks.at(c-1));
      for(let k=0;k<per&&n<count;k++){const size=fixed||v.getUint32(sz.start+12+n*4);if(!size||size>64*1024*1024||at+size>file.size)throw plain97('index');offsets[n]=at;sizes[n++]=size;at+=size;}}}
  if(n!==count)throw plain97('index');
  let clock=0;for(let i=0;i<count;i++){times[i]=Math.round(((clock+(later?.[i]??0)-skip)/scale+delay)*1e6);clock+=steps[i];}
  const stss=find(stbl,'stss');if(stss){const t=table(stss,4);for(let i=0;i<t.n;i++){const k=v.getUint32(t.at(i));if(k<1||k>count)throw plain97('index');keys[k-1]=1;}}else keys.fill(1);
  const order=Array.from({length:count},(_,i)=>i).sort((a,b)=>times[a]-times[b]);if(!keys[0]||order.some((i,k)=>k&&times[i]===times[order[k-1]]))throw plain97('times');
  // A decoder is only given times from zero on: Safari's engine loses earlier ones.
  return {file,codec,description:d.slice(setup.start,setup.end),count,offsets,sizes,times,keys,order,base:Math.min(0,times[order[0]])};
}
// at(seconds) gives the picture on screen at that moment, owned by the reader
// and good until the next call.
export function pictureReader97(index,{signal,Decoder=globalThis.VideoDecoder,Chunk=globalThis.EncodedVideoChunk,patience=5000}={}){
  const {file,times,keys,order,count,offsets,sizes,base}=index,wait=ms=>new Promise(resolve=>{const t=setTimeout(resolve,ms);wake=()=>{clearTimeout(t);resolve();};});
  let wake=null;
  let decoder=null,ready=[],shown=null,fed=0,from=0,failed=null,ended=false,closed=false;
  const drop=()=>{for(const f of ready)f.close();ready=[];};
  const start=key=>{
    drop();shown?.close();shown=null;if(decoder&&decoder.state!=='closed')decoder.close();
    const mine=decoder=new Decoder({output:f=>{if(mine!==decoder||closed)f.close();else{ready.push(f);wake?.();}},error:e=>{if(mine===decoder)failed=e;}});
    decoder.configure({codec:index.codec,description:index.description});fed=key;from=times[key];ended=false;
  };
  const feed=async()=>{
    const i=fed++;if(times[i]<from)return; // belongs to pictures before this starting point
    const data=await file.slice(offsets[i],offsets[i]+sizes[i]).arrayBuffer();if(closed||failed||data.byteLength!==sizes[i])throw failed??plain97('data');
    decoder.decode(new Chunk({type:keys[i]?'key':'delta',timestamp:times[i]-base,data}));
  };
  return {
    async at(seconds){
      const wanted=seconds*1e6;let lo=0,hi=count-1;while(lo<hi){const m=(lo+hi+1)>>1;if(times[order[m]]<=wanted)lo=m;else hi=m-1;}
      const i=order[lo],time=times[i],stamp=time-base;if(shown?.timestamp===stamp)return shown;
      let key=i;while(key&&!(keys[key]&&times[key]<=time))key--;
      if(!decoder||shown&&stamp<shown.timestamp||time<from||key>=fed)start(key);
      let since=performance.now(),last=since;
      for(;;){
        if(signal?.aborted||closed)throw new DOMException('Cancelled.','AbortError');if(failed)throw failed;
        const now=performance.now();
        while(ready.length&&ready[0].timestamp<stamp)ready.shift().close(),since=last=now;
        if(ready.length){if(ready[0].timestamp!==stamp)throw plain97('a picture is missing');shown?.close();return shown=ready.shift();}
        if(now-since>patience)throw plain97('the decoder stopped');
        if(fed<count){
          // A little ahead only: the pictures of a decoder are few and large.
          if(decoder.decodeQueueSize<2&&(fed<=i+2||now-last>12)){await feed();last=performance.now();continue;}
        }else if(!ended){ended=true;const mine=decoder;mine.flush().catch(e=>{if(mine===decoder&&!closed)failed??=e;});}
        await wait(4);
      }
    },
    close(){closed=true;drop();shown?.close();shown=null;if(decoder&&decoder.state!=='closed')decoder.close();}
  };
}
// A decoder knows nothing of how the phone was held; the player does. Turned
// the way the file says, or null when that is anything but a quarter turn.
export function upright97(frame,matrix,width,height,makeCanvas=()=>document.createElement('canvas')){
  const w=frame.displayWidth,h=frame.displayHeight;if(!matrix||frame.rotation||frame.flip)return null;const [a,b,c,d]=matrix;
  if(a===1&&d===1&&b===0&&c===0)return w===width&&h===height?frame:null;
  const half=a===-1&&d===-1&&b===0&&c===0,side=a===0&&d===0&&Math.abs(b)===1&&c===-b;
  if(!half&&!side||width!==(half?w:h)||height!==(half?h:w))return null;
  const canvas=makeCanvas();canvas.width=width;canvas.height=height;const g=canvas.getContext('2d');if(!g)return null;
  g.setTransform(a,b,c,d,a<0||c<0?width:0,d<0||b<0?height:0);g.drawImage(frame,0,0);return canvas;
}
export async function openPictures97(file,options={}){
  const Decoder=options.Decoder??globalThis.VideoDecoder;if(typeof Decoder!=='function'||typeof (options.Chunk??globalThis.EncodedVideoChunk)!=='function')return null;
  try{const index=await pictureIndex97(file),s=await Decoder.isConfigSupported({codec:index.codec,description:index.description});return s.supported===true?index:null;}catch{return null;}
}
