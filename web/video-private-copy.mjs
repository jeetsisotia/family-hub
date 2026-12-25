// A clip that was not edited is saved as it is, and phones write the place and
// the phone model into it. This makes a copy without them and without touching
// the picture or the sound: each box that can hold such facts is turned into an
// empty 'free' box of the same length, so every media offset stays right.
// MP4 and MOV only. No network, no storage.
export const PRIVATE_COPY93_LIMITS=Object.freeze({moovBytes:64*1024*1024,boxes:20000,depth:8});
const HOLDERS=new Set(['moov','trak','mdia','minf','stbl','edts','dinf']);
// udta and meta hold the place, maker, model, title and owner; uuid can hold XMP.
const FACTS=new Set(['udta','meta','uuid']);
const name=(b,p)=>String.fromCharCode(b[p],b[p+1],b[p+2],b[p+3]);
const fail=()=>{throw new Error('This file could not be read safely, so it was not changed.');};
function header(view,p,end){
  if(p+8>end)fail();
  let size=view.getUint32(p),head=8;
  if(size===1){if(p+16>end)fail();const high=view.getUint32(p+8);if(high>0x1fffff)fail();size=high*2**32+view.getUint32(p+12);head=16;}
  return {size,head};
}
// Empties every holder of facts inside [start,end) of bytes. Returns how many.
function empty(bytes,start,end,state,depth=0){
  if(depth>PRIVATE_COPY93_LIMITS.depth)fail();
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);let found=0;
  for(let p=start;p<end;){
    // QuickTime may close a list of boxes with four zero bytes.
    if(end-p<8){if(bytes.subarray(p,end).some(x=>x))fail();break;}
    if(++state.boxes>PRIVATE_COPY93_LIMITS.boxes)fail();
    const {size:raw,head}=header(view,p,end),size=raw||end-p,type=name(bytes,p+4);
    if(size<head||p+size>end)fail();
    if(FACTS.has(type)){bytes.set([102,114,101,101],p+4);bytes.fill(0,p+head,p+size);found++;}
    else if(HOLDERS.has(type))found+=empty(bytes,p+head,p+size,state,depth+1);
    p+=size;
  }
  return found;
}
// Returns {file,removed}. removed 0 means there was nothing to take out.
export async function privateCopy93(file){
  if(!(file instanceof Blob)||file.size<16)fail();
  const read=async(a,b)=>new Uint8Array(await file.slice(a,b).arrayBuffer()),state={boxes:0},parts=[];
  let from=0,removed=0,moov=false;
  for(let p=0;p<file.size;){
    if(++state.boxes>PRIVATE_COPY93_LIMITS.boxes)fail();
    const h=await read(p,Math.min(p+16,file.size)),view=new DataView(h.buffer);
    if(h.length<8)fail();
    const {size:raw,head}=header(view,0,h.length),size=raw||file.size-p,type=name(h,4);
    if(size<head||p+size>file.size||p===0&&!['ftyp','wide','mdat','moov','free','skip'].includes(type))fail();
    if(type==='moov'||FACTS.has(type)){
      if(size>PRIVATE_COPY93_LIMITS.moovBytes)fail();
      const box=await read(p,p+size),n=type==='moov'?empty(box,head,box.length,state):empty(box,0,box.length,state);
      if(type==='moov')moov=true;
      if(n){parts.push(file.slice(from,p),box);from=p+size;removed+=n;}
    }
    p+=size;
  }
  if(!moov)fail();
  if(!removed)return {file,removed:0};
  parts.push(file.slice(from));
  const out=new File(parts,file.name||'video.mp4',{type:file.type,lastModified:0});
  if(out.size!==file.size)fail();
  return {file:out,removed};
}
