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

// W88: when each picture in a recording starts, in seconds, read from the file
// itself. A recorder that drops frames still writes the right length, sound
// and first and last picture, so only the frame times show a frozen video.
export async function recordedFrameTimes88(blob,{format,signal}={}){
  let win=new Uint8Array(),base=0,reads=0,boxes=0;
  const read=async(p,n)=>{
    check(signal);if(p<0||n<0||p+n>blob.size||n>MAX_METADATA)fail('truncated recording.');
    if(p<base||p+n>base+win.length){
      if(++reads>40000)fail('recording read budget exceeded.');
      base=p;win=new Uint8Array(await readBounded(blob.slice(p,Math.min(blob.size,p+Math.max(n,4096))).arrayBuffer(),signal));
      if(n>win.length)fail('truncated recording.');
    }
    return win.subarray(p-base,p-base+n);
  };
  const step=()=>{if(++boxes>200000)fail('excessive recording metadata.');};
  const times=[];
  if(format==='mp4'){
    let moov=null;const moofs=[];
    for(let p=0;p<blob.size;){
      step();const x=mp4Header(await read(p,Math.min(16,blob.size-p)),p,blob.size);
      if(x.type==='moov')moov=(await read(x.start,x.end-x.start)).slice();else if(x.type==='moof')moofs.push((await read(x.start,x.end-x.start)).slice());
      p=x.end;
    }
    if(!moov)fail('missing MP4 movie metadata.');
    const kids=(b,x)=>mp4Children(b,x.start,x.end),pick=(list,type)=>list.find(x=>x.type===type);
    const top=mp4Children(moov,0,moov.length),mvhd=pick(top,'mvhd');
    for(const t of top.filter(x=>x.type==='trak')){
      const trak=kids(moov,t),mdia=kids(moov,pick(trak,'mdia')),hdlr=pick(mdia,'hdlr');
      if(str(moov,hdlr.start+8,4)!=='vide')continue;
      const tkhd=pick(trak,'tkhd'),mdhd=pick(mdia,'mdhd');if(!tkhd||!mdhd||!mvhd)fail('invalid MP4 video track.');
      const id=u32(moov,tkhd.start+(moov[tkhd.start]===1?20:12)),scale=u32(moov,mdhd.start+(moov[mdhd.start]===1?20:12));
      const movieScale=u32(moov,mvhd.start+(moov[mvhd.start]===1?20:12));if(!scale||!movieScale)fail('invalid MP4 time scale.');
      // A leading empty edit delays the whole picture track.
      let shift=0;const edts=pick(trak,'edts'),elst=edts&&pick(kids(moov,edts),'elst');
      if(elst&&u32(moov,elst.start+4)){const wide=moov[elst.start]===1,q=elst.start+8;if(u32(moov,q+(wide?8:4))===0xffffffff)shift=uint(moov,q,wide?8:4)/movieScale;}
      const stts=pick(kids(moov,pick(kids(moov,pick(mdia,'minf')),'stbl')),'stts');let at=0;
      const push=()=>{if(times.length>=100000)fail('too many recorded frames.');times.push(shift+at/scale);};
      if(stts)for(let i=0,n=u32(moov,stts.start+4);i<n;i++){
        const q=stts.start+8+i*8;if(q+8>stts.end)fail('invalid MP4 time table.');
        const count=u32(moov,q),delta=u32(moov,q+4);for(let k=0;k<count;k++){push();at+=delta;}
      }
      const mvex=pick(top,'mvex'),trex=mvex&&kids(moov,mvex).find(x=>x.type==='trex'&&u32(moov,x.start+4)===id),usual=trex?u32(moov,trex.start+12):0;
      for(const b of moofs)for(const f of mp4Children(b,0,b.length).filter(x=>x.type==='traf')){
        const traf=kids(b,f),tfhd=pick(traf,'tfhd'),tfdt=pick(traf,'tfdt');if(!tfhd||u32(b,tfhd.start+4)!==id)continue;
        const flags=u32(b,tfhd.start)&0xffffff,duration=flags&8?u32(b,tfhd.start+8+(flags&1?8:0)+(flags&2?4:0)):usual;
        if(tfdt)at=b[tfdt.start]===1?uint(b,tfdt.start+4,8):u32(b,tfdt.start+4);
        for(const run of traf.filter(x=>x.type==='trun')){
          const rf=u32(b,run.start)&0xffffff,n=u32(b,run.start+4),size=[0x100,0x200,0x400,0x800].filter(bit=>rf&bit).length*4;
          let q=run.start+8+(rf&1?4:0)+(rf&4?4:0);if(q+n*size>run.end)fail('invalid MP4 fragment.');
          for(let k=0;k<n;k++,q+=size){push();at+=rf&0x100?u32(b,q):duration;}
        }
      }
      break;
    }
  }else if(format==='webm'){
    const header=async(p,end)=>{step();return ebmlHeader(await read(p,Math.min(12,end-p)),p,end);};
    const segment=await header((await header(0,blob.size)).end,blob.size);if(segment.id!==0x18538067)fail('WebM segment missing.');
    const level1=new Set([0x114d9b74,0x1549a966,0x1654ae6b,0x1f43b675,0x1c53bb6b,0x1254c367,0x1941a469,0x1043a770]);
    let scale=1000000,track=0;
    for(let p=segment.start;p<segment.end;){
      const x=await header(p,segment.end);
      if(x.id===0x1549a966||x.id===0x1654ae6b){
        const b=(await read(x.start,x.end-x.start)).slice();
        for(const f of ebmlChildren(b,0,b.length)){
          if(f.id===0x2ad7b1)scale=uint(b,f.start,f.end-f.start);
          if(f.id===0xae){const t=ebmlChildren(b,f.start,f.end),num=t.find(y=>y.id===0xd7),type=t.find(y=>y.id===0x83);
            if(num&&type&&uint(b,type.start,type.end-type.start)===1)track=uint(b,num.start,num.end-num.start);}
        }
      }else if(x.id===0x1f43b675){
        let cluster=0,q=x.start;
        const block=async f=>{const b=await read(f.start,Math.min(11,f.end-f.start)),n=vint(b,0);
          if(n.value===track){if(times.length>=100000)fail('too many recorded frames.');times.push((cluster+((b[n.n]<<8|b[n.n+1])<<16>>16))*scale/1e9);}};
        while(q<x.end){
          const f=await header(q,x.end);if(x.unknown&&level1.has(f.id))break;if(f.unknown)fail('unknown-sized recording cluster child.');
          if(f.id===0xe7)cluster=uint(await read(f.start,f.end-f.start),0,f.end-f.start);
          else if(f.id===0xa3)await block(f);
          else if(f.id===0xa0)for(let r=f.start;r<f.end;){const g=await header(r,f.end);if(g.id===0xa1)await block(g);r=g.end;}
          q=f.end;
        }
        p=q;continue;
      }
      if(x.unknown)fail('unknown-sized recording metadata.');
      p=x.end;
    }
  }else fail('invalid output size or format.');
  return times.sort((a,b)=>a-b);
}
// W92: what an untouched original gives away. Phones write the place of filming
// into the movie description. Such boxes are renamed to 'free' at the same size,
// so no picture or sound byte moves and players skip them.
export async function inspectOriginal92(blob,{signal}={}){
  const u32at=(b,p)=>((b[p]<<24)|(b[p+1]<<16)|(b[p+2]<<8)|b[p+3])>>>0,name=(b,p)=>String.fromCharCode(b[p],b[p+1],b[p+2],b[p+3]);
  const has=b=>{const text=new TextDecoder('latin1').decode(b);return /\u00a9xyz|location\.ISO6709|loci|GPSL(atitude|ongitude)/.test(text);};
  const METADATA_BUDGET=8*1024*1024;
  const edits=[];let codec=null,location=false,moov=null,steps=0,metadataBytes=0;
  for(let p=0;p+8<=blob.size;){
    if(++steps>10000)fail('excessive original metadata.');
    const x=mp4Header(new Uint8Array(await readBounded(blob.slice(p,Math.min(blob.size,p+16)).arrayBuffer(),signal)),p,blob.size);check(signal);
    if(['moov','uuid','meta','udta'].includes(x.type)){
      // An uninspected metadata atom cannot establish that no location was
      // found. Fall back to the caller's explicit original-metadata warning.
      if(x.end-p>MAX_METADATA)fail('oversized original metadata.');
      // Retained metadata buffers also need a total budget, independently of
      // the size of the encoded media or unchanged original byte-copy.
      if(metadataBytes+x.end-p>METADATA_BUDGET)fail('original metadata inspection budget exceeded.');
      metadataBytes+=x.end-p;
      // Only one movie's metadata can be stripped by this inspector.
      if(x.type==='moov'&&moov)fail('duplicate original movie metadata.');
      const bytes=new Uint8Array(await readBounded(blob.slice(p,x.end).arrayBuffer(),signal));check(signal);
      if(has(bytes))location=true;
      if(x.type==='moov')moov={at:p,end:x.end,bytes,start:x.start-p};else edits.push({at:p,end:x.end,bytes,hide:[0]});
    }
    p=x.end;
  }
  if(!moov)fail('missing original metadata.');
  const b=moov.bytes,hide=[];
  for(let p=moov.start;p+8<=b.length;){
    const n=u32at(b,p),type=name(b,p+4);if(n<8||p+n>b.length)fail('invalid original metadata.');
    if(['udta','meta','uuid'].includes(type))hide.push(p);
    else if(type==='trak'){
      for(let q=p+8;q+8<=p+n;){const k=u32at(b,q),t=name(b,q+4);if(k<8||q+k>p+n)fail('invalid original track.');if(['udta','meta','uuid'].includes(t))hide.push(q);q+=k;}
      const track=b.subarray(p,p+n),text=new TextDecoder('latin1').decode(track),stsd=text.indexOf('stsd');
      if(/hdlr[\s\S]{8}vide/.test(text)&&stsd>0)codec??=name(track,stsd+16);
    }
    p+=n;
  }
  if(!location)return {location,codec,blob};
  edits.push({at:moov.at,end:moov.end,bytes:b,hide});edits.sort((x,y)=>x.at-y.at);
  const parts=[];let from=0;
  for(const e of edits){for(const p of e.hide)e.bytes.set([0x66,0x72,0x65,0x65],p+4);
    // A renamed box still holds the words, so blank them too.
    for(const p of e.hide)e.bytes.fill(0,p+8,p+u32at(e.bytes,p)||e.bytes.length);
    if(has(e.bytes))fail('location could not be removed.');parts.push(blob.slice(from,e.at),e.bytes);from=e.end;}
  parts.push(blob.slice(from));const clean=new Blob(parts,{type:blob.type});if(clean.size!==blob.size)fail('original size changed.');
  return {location,codec,blob:clean};
}
// Longest time one picture stays up within half a second of a moment.
export function longestPause92(times,at){
  let longest=0;for(let i=1;i<times.length;i++)if(times[i]>=at-.5&&times[i-1]<=at+.5)longest=Math.max(longest,times[i]-times[i-1]);
  return longest||Math.max(0,times.at(-1)-times.at(-2));
}
// At least two thirds of the requested pictures, and no visible freeze. A file
// called 60 FPS must hold 95% of them, or it is rendered exactly or refused.
export function verifyRecordedFrames88(times,{duration,fps=30}){
  let gap=0;for(let i=1;i<times.length;i++)gap=Math.max(gap,times[i]-times[i-1]);
  const edge=times.length?Math.max(times[0],duration-times.at(-1)):duration;
  const fast=fps>30;
  if(times.length<Math.floor(duration*fps*(fast?.95:2/3))||gap>(fast?.1:.25)||edge>.4)
    throw new Error('The recording lost pictures ('+times.length+' of '+Math.round(duration*fps)+' frames, longest freeze '+Math.max(gap,edge).toFixed(2)+' s). No file was saved.');
  return {frames:times.length,gap,edge};
}

// MediaRecorder can produce a streaming WebM without Info/Duration. The
// browser may discover its true end on seek, but external players cannot
// reliably report duration. Only add the independently decoded duration to
// an unindexed recording; never move offsets in an indexed file.
export async function finalizeRecordedWebm82(blob,duration,{signal}={}){
  if(!Number.isFinite(duration)||duration<=0||duration>181||!Number.isSafeInteger(blob?.size)||blob.size<12||blob.size>256*1024*1024)fail('invalid recorded WebM duration or size.');
  let window=new Uint8Array(),base=-1,reads=0,elements=0;
  const read=async(p,n)=>{
    check(signal);if(p<0||n<1||p+n>blob.size)fail('truncated recorded WebM.');
    if(p<base||p+n>base+window.length){
      if(++reads>40000)fail('recording metadata read budget exceeded.');
      base=p;window=new Uint8Array(await readBounded(blob.slice(p,Math.min(blob.size,p+Math.max(n,65536))).arrayBuffer(),signal));
    }
    if(p+n>base+window.length)fail('truncated recorded WebM.');
    return window.subarray(p-base,p-base+n);
  };
  const header=async(p,end)=>{
    if(++elements>50000||end-p<2)fail('invalid or excessive recording metadata.');
    return ebmlHeader(await read(p,Math.min(12,end-p)),p,end);
  };
  const sizeBytes=n=>{
    for(let width=1;width<=7;width++)if(n<2**(7*width)-1){
      const b=new Uint8Array(width);for(let i=width-1;i>=0;i--){b[i]=n%256;n=Math.floor(n/256);}b[0]|=1<<(8-width);return b;
    }
    fail('oversized recording metadata.');
  };
  const ebml=await header(0,blob.size);
  if(ebml.id!==0x1a45dfa3||ebml.unknown)fail('invalid recorded WebM header.');
  const segment=await header(ebml.end,blob.size);
  if(segment.id!==0x18538067||segment.end!==blob.size)fail('invalid recorded WebM segment.');
  let info=null,infoAt=0,scale=1000000,indexed=false,seenScale=false,media=false;
  const level1=new Set([0x114d9b74,0x1549a966,0x1654ae6b,0x1f43b675,0x1c53bb6b,0x1254c367,0x1941a469,0x1043a770]);
  for(let p=segment.start;p<segment.end;){
    const x=await header(p,segment.end);
    if(x.id===0x1549a966){
      if(info||x.unknown||x.end-x.start>MAX_METADATA)fail('invalid recording Info.');
      info=x;infoAt=p;
      for(let q=x.start;q<x.end;){
        const f=await header(q,x.end);if(f.unknown)fail('invalid recording Info field.');
        if(f.id===0x4489){
          if(![4,8].includes(f.end-f.start))fail('invalid recording Duration.');
          const b=await read(f.start,f.end-f.start),d=new DataView(b.buffer,b.byteOffset,b.byteLength);
          if(!Number.isFinite(b.length===4?d.getFloat32(0):d.getFloat64(0))||(b.length===4?d.getFloat32(0):d.getFloat64(0))<=0)fail('invalid recording Duration.');
          return blob; // Existing duration has already been decoder-verified.
        }
        if(f.id===0xbf)indexed=true; // An Info CRC would need recomputation.
        if(f.id===0x2ad7b1){if(seenScale||f.end-f.start<1||f.end-f.start>4)fail('invalid recording time scale.');seenScale=true;const b=await read(f.start,f.end-f.start);scale=uint(b,0,b.length);if(!scale)fail('invalid recording time scale.');}
        q=f.end;
      }
    }else if(x.id===0x1f43b675){
      media=true;
      // Walk element headers, not encoded pixels. An unknown-sized cluster
      // ends at the next segment-level element, not at an arbitrary byte.
      let q=x.start;
      for(;q<x.end;){
        const f=await header(q,x.end);
        if(x.unknown&&level1.has(f.id))break;
        if(f.unknown)fail('unknown-sized recording cluster child.');
        if(f.id===0xa7||f.id===0xab)indexed=true;
        q=f.end;
      }
      p=q;continue;
    }else if(x.id!==0x1654ae6b&&x.id!==0xec)indexed=true;
    if(x.unknown)fail('unknown-sized recording metadata.');
    p=x.end;
  }
  if(!info||!media||indexed)fail('cannot safely finalize indexed WebM recording.');
  const field=new Uint8Array(11);field.set([0x44,0x89,0x88]);new DataView(field.buffer).setFloat64(3,duration*1e9/scale);
  const infoSize=sizeBytes(info.end-info.start+field.length);
  const infoParts=[blob.slice(infoAt,infoAt+4),infoSize,blob.slice(info.start,info.end),field];
  const delta=4+infoSize.length+info.end-info.start+field.length-(info.end-infoAt);
  const segmentPrefix=segment.unknown?[blob.slice(0,segment.start)]:[blob.slice(0,ebml.end+4),sizeBytes(segment.end-segment.start+delta)];
  check(signal);
  return new Blob([...segmentPrefix,blob.slice(segment.start,infoAt),...infoParts,blob.slice(info.end)],{type:blob.type||'video/webm'});
}

// Explicit preset only: never automatically change format, FPS, or audio.
export function compatibilityPreset55({duration,recording,disk,offlineAudioFormat=null}){
  if(!Number.isFinite(duration)||duration<1||duration>600)return null;
  if(recording&&(duration<=60||disk))return {engine:duration>60?'disk':'realtime',profile:'compact',format:'auto',fps:30,bitrate:0,audioBitrate:128000,encoder:'auto',mode:'encode'};
  // Only a caller-verified video AND audio encoder combination is eligible.
  if(duration<=60&&['mp4','webm'].includes(offlineAudioFormat))return {engine:'offline-audio',profile:'compact',format:offlineAudioFormat,fps:30,bitrate:0,audioBitrate:128000,encoder:'auto',mode:'encode'};
  return null;
}
// What the saved file really contains decides this, not what was asked for.
export function compatibility90(report){
  if(!report)return '';
  const video=String(report.videoCodec),audio=report.audioCodec==null?null:String(report.audioCodec);
  if(/^(avc1|avc3|h\.?264)/i.test(video)&&(audio===null||/^(mp4a|aac)/i.test(audio)))return 'H.264'+(audio?' and AAC':'')+': the most widely supported format.';
  return 'This browser could not make an H.264 and AAC video. iPhone Photos, WhatsApp and some Windows apps may not open this file. Play it where you need it before deleting anything.';
}
export function verificationLabel55(report){
  return report?'Verified container · '+report.videoCodec+' · '+(report.audioCodec??'no audio')+' · start/end seek checked':'';
}
