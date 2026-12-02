/** Local lossless PCM WAV trim; no third-party dependencies or network. */
export function parseWav(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 44 || bytes.length > 32 * 1024 * 1024) throw new Error("Choose a WAV file between 44 bytes and 32 MiB.");
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = p => String.fromCharCode(...bytes.subarray(p,p+4));
  if (tag(0)!=="RIFF" || tag(8)!=="WAVE" || v.getUint32(4,true)!==bytes.length-8) throw new Error("Invalid RIFF/WAVE container.");
  let fmt=null,data=null;
  for(let p=12;p<bytes.length;) {
    if (bytes.length-p<8) throw new Error("Truncated WAV chunk.");
    const id=tag(p), n=v.getUint32(p+4,true), start=p+8, next=start+n+(n%2);
    if(next>bytes.length) throw new Error("Truncated WAV chunk.");
    if(id==="fmt ") {
      if(fmt || n!==16) throw new Error("Only standard 16-bit PCM WAV is supported.");
      const format=v.getUint16(start,true),channels=v.getUint16(start+2,true),rate=v.getUint32(start+4,true),byteRate=v.getUint32(start+8,true),align=v.getUint16(start+12,true),bits=v.getUint16(start+14,true);
      if(format!==1 || ![1,2].includes(channels) || rate<8000 || rate>48000 || bits!==16 || align!==channels*2 || byteRate!==rate*align) throw new Error("Only mono/stereo 16-bit PCM WAV at 8–48 kHz is supported.");
      fmt={channels,rate,align};
    } else if(id==="data") {
      if(data) throw new Error("Multiple audio data chunks are unsupported.");
      data={offset:start,length:n};
    }
    p=next;
  }
  if(!fmt || !data || data.length===0 || data.length%fmt.align!==0) throw new Error("Missing or invalid PCM samples.");
  const frames=data.length/fmt.align;
  if(frames>fmt.rate*600) throw new Error("Audio longer than 10 minutes is unsupported.");
  return Object.freeze({...fmt,...data,frames,duration:frames/fmt.rate});
}

export function trimWav(bytes,start,end) {
  const info=parseWav(bytes);
  if(![start,end].every(x=>typeof x==="number"&&Number.isFinite(x)) || start<0 || end>info.duration || end<=start) throw new Error("Choose a valid start and end within the audio.");
  const first=Math.round(start*info.rate),last=Math.round(end*info.rate);
  if(last<=first || last>info.frames) throw new Error("Select at least one audio sample frame.");
  const size=(last-first)*info.align, out=new Uint8Array(44+size), v=new DataView(out.buffer);
  const tag=(p,s)=>{for(let i=0;i<s.length;i++)out[p+i]=s.charCodeAt(i);};
  tag(0,"RIFF");v.setUint32(4,out.length-8,true);tag(8,"WAVE");tag(12,"fmt ");v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,info.channels,true);v.setUint32(24,info.rate,true);v.setUint32(28,info.rate*info.align,true);v.setUint16(32,info.align,true);v.setUint16(34,16,true);tag(36,"data");v.setUint32(40,size,true);
  out.set(bytes.subarray(info.offset+first*info.align,info.offset+last*info.align),44);
  return out;
}
