// W55: bounded local container inspection; not a full media decoder.
// Browser seek/decode checks still run separately before publishing a result.
const MAX_METADATA=4*1024*1024,MAX_READS=2048;
const fail=message=>{throw new Error('Export verification: '+message+' No file was saved.');};
const check=signal=>{if(signal?.aborted)throw new DOMException('Export cancelled.','AbortError');};
function readBounded(promise,signal){
  return new Promise((resolve,reject)=>{
    let done=false,timer;const finish=(e,v)=>{if(done)return;done=true;clearTimeout(timer);signal?.removeEventListener('abort',cancel);e?reject(e):resolve(v);};
    const cancel=()=>finish(new DOMException('Export cancelled.','AbortError'));
    timer=setTimeout(()=>finish(new Error('Export metadata inspection timed out. No file was saved.')),10000);
    signal?.addEventListener('abort',cancel,{once:true});Promise.resolve(promise).then(v=>finish(null,v),finish);if(signal?.aborted)cancel();
  });
}
const str=(b,p,n)=>String.fromCharCode(...b.subarray(p,p+n));
const u32=(b,p)=>new DataView(b.buffer,b.byteOffset,b.byteLength).getUint32(p);
function uint(b,p,n){
  let v=0;for(let i=0;i<n;i++){v=v*256+b[p+i];if(!Number.isSafeInteger(v))fail('container integer exceeds safe range.');}return v;
}
function mp4Header(b,start,end){
  if(b.length<8)fail('truncated MP4 box.');
  let size=u32(b,0),header=8;const type=str(b,4,4);
  if(size===1){if(b.length<16)fail('truncated extended MP4 box.');size=uint(b,8,8);header=16;}
  else if(size===0)size=end-start;
  if(size<header||size>end-start)fail('invalid MP4 box length.');
  return {type,start:start+header,end:start+size};
}
function mp4Children(b,start,end){
  const list=[];for(let p=start;p<end;){if(list.length>=MAX_READS)fail('too many MP4 metadata boxes.');
    const x=mp4Header(b.subarray(p,Math.min(end,p+16)),p,end);list.push(x);p=x.end;}
  return list;
}
function mp4Tracks(b){
  const tracks=[];
  for(const t of mp4Children(b,0,b.length).filter(x=>x.type==='trak')){
    const mdia=mp4Children(b,t.start,t.end).find(x=>x.type==='mdia');if(!mdia)fail('missing MP4 track metadata.');
    const md=mp4Children(b,mdia.start,mdia.end),hdlr=md.find(x=>x.type==='hdlr'),minf=md.find(x=>x.type==='minf');
    if(!hdlr||hdlr.end-hdlr.start<12||!minf)fail('invalid MP4 track handler.');
    const kind=str(b,hdlr.start+8,4);if(kind!=='vide'&&kind!=='soun')continue;
    const stbl=mp4Children(b,minf.start,minf.end).find(x=>x.type==='stbl');
    const stsd=stbl&&mp4Children(b,stbl.start,stbl.end).find(x=>x.type==='stsd');
    if(!stsd||stsd.end-stsd.start<16||u32(b,stsd.start+4)!==1)fail('unsupported MP4 sample description.');
    const entry=mp4Header(b.subarray(stsd.start+8,Math.min(stsd.end,stsd.start+24)),stsd.start+8,stsd.end);
    if(entry.end!==stsd.end||!/^[-a-zA-Z0-9 .]{4}$/.test(entry.type)||['encv','enca'].includes(entry.type))fail('invalid MP4 codec.');
    tracks.push({kind:kind==='vide'?'video':'audio',codec:entry.type});
  }
  return tracks;
}
function vint(b,p,id=false){
  const first=b[p];if(!first)fail('invalid EBML integer.');
  let n=1,mask=128;while(!(first&mask)){mask>>=1;n++;}
  if((id&&n>4)||p+n>b.length)fail('truncated EBML integer.');
  let value=id?first:first&(mask-1),unknown=!id&&value===mask-1;
  for(let i=1;i<n;i++){unknown=unknown&&b[p+i]===255;value=value*256+b[p+i];}
  if(!unknown&&!Number.isSafeInteger(value))fail('EBML size exceeds safe range.');
  return {n,value,unknown};
}
function ebmlHeader(b,start,end){
  const id=vint(b,0,true),size=vint(b,id.n),data=start+id.n+size.n;
  const next=size.unknown?end:data+size.value;
  if(data>next||next>end||!Number.isSafeInteger(next))fail('invalid EBML element size.');
  return {id:id.value,start:data,end:next,unknown:size.unknown};
}
function ebmlChildren(b,start,end){
  const list=[];for(let p=start;p<end;){if(list.length>=MAX_READS)fail('too many WebM metadata elements.');
    const x=ebmlHeader(b.subarray(p,Math.min(end,p+12)),p,end);if(x.unknown)fail('unknown-sized WebM metadata.');list.push(x);p=x.end;}
  return list;
}
function webmTracks(b){
  const tracks=[];
  for(const t of ebmlChildren(b,0,b.length).filter(x=>x.id===0xae)){
    const fields=ebmlChildren(b,t.start,t.end),type=fields.find(x=>x.id===0x83),codec=fields.find(x=>x.id===0x86);
    if(!type||type.end-type.start<1||type.end-type.start>4||!codec||codec.end-codec.start<1||codec.end-codec.start>64)fail('invalid WebM track.');
    const n=uint(b,type.start,type.end-type.start),c=str(b,codec.start,codec.end-codec.start);
    if(n!==1&&n!==2)continue;
    if(!(n===1?/^V_[A-Z0-9_/]+$/:/^A_[A-Z0-9_/]+$/).test(c))fail('invalid WebM codec.');
    tracks.push({kind:n===1?'video':'audio',codec:c});
  }
  return tracks;
}
export async function verifyContainer55(blob,{format,audio,signal}={}){
  if(!['mp4','webm'].includes(format)||typeof audio!=='boolean'||!Number.isSafeInteger(blob?.size)||blob.size<12||blob.size>256*1024*1024)fail('invalid output size or format.');
  let count=0,readBytes=0;
  const read=async(start,end)=>{
    check(signal);if(++count>MAX_READS||end<start||end-start>MAX_METADATA||readBytes+end-start>MAX_METADATA+64*1024)fail('metadata inspection budget exceeded.');
    readBytes+=end-start;const b=new Uint8Array(await readBounded(blob.slice(start,end).arrayBuffer(),signal));check(signal);
    if(b.length!==end-start)fail('truncated output.');return b;
  };
  let tracks=null,media=false;
  if(format==='mp4'){
    let ftyp=false;
    for(let p=0;p<blob.size;){
      const x=mp4Header(await read(p,Math.min(blob.size,p+16)),p,blob.size);
      if(x.type==='ftyp')ftyp=x.end-x.start>=8;
      if(x.type==='mdat'&&x.end>x.start)media=true;
      if(x.type==='moov'){if(tracks)fail('duplicate MP4 movie metadata.');tracks=mp4Tracks(await read(x.start,x.end));}
      if(ftyp&&tracks&&media)break;
      p=x.end;
    }
    if(!ftyp)fail('MP4 file signature missing.');
  }else{
    const header=ebmlHeader(await read(0,Math.min(12,blob.size)),0,blob.size);
    if(header.id!==0x1a45dfa3||header.unknown)fail('WebM file signature missing.');
    const h=await read(header.start,header.end),doc=ebmlChildren(h,0,h.length).find(e=>e.id===0x4282);
    if(!doc||doc.end-doc.start!==4||str(h,doc.start,4)!=='webm')fail('not a WebM document.');
    const seg=ebmlHeader(await read(header.end,Math.min(blob.size,header.end+12)),header.end,blob.size);
    if(seg.id!==0x18538067)fail('WebM segment missing.');
    for(let p=seg.start;p<seg.end;){
      const x=ebmlHeader(await read(p,Math.min(seg.end,p+12)),p,seg.end);
      if(x.id===0x1654ae6b){if(x.unknown||tracks)fail('invalid WebM Tracks element.');tracks=webmTracks(await read(x.start,x.end));}
      if(x.id===0x1f43b675&&x.end>x.start)media=true;
      if(tracks&&media)break;
      if(x.unknown)fail('unknown-sized WebM element before track metadata.');
      p=x.end;
    }
  }
  if(!tracks||!media)fail('missing encoded media or track metadata.');
  const video=tracks.filter(t=>t.kind==='video'),sound=tracks.filter(t=>t.kind==='audio');
  if(video.length!==1||sound.length!==Number(audio))fail('video or audio stream count does not match the requested export.');
  check(signal);return {format,videoCodec:video[0].codec,audioCodec:sound[0]?.codec??null,readBytes};
}

// Explicit preset only: never automatically change format, FPS, or audio.
export function compatibilityPreset55({duration,recording,disk,offlineAudioFormat=null}){
  if(!Number.isFinite(duration)||duration<1||duration>180)return null;
  if(recording&&(duration<=60||disk))return {engine:duration>60?'disk':'realtime',profile:'compact',format:'auto',fps:30,bitrate:0,audioBitrate:128000,encoder:'auto',mode:'encode'};
  // Only a caller-verified video AND audio encoder combination is eligible.
  if(duration<=60&&['mp4','webm'].includes(offlineAudioFormat))return {engine:'offline-audio',profile:'compact',format:offlineAudioFormat,fps:30,bitrate:0,audioBitrate:128000,encoder:'auto',mode:'encode'};
  return null;
}
export function verificationLabel55(report){
  return report?'Verified container · '+report.videoCodec+' · '+(report.audioCodec??'no audio')+' · start/end seek checked':'';
}
