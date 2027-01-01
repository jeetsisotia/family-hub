// Explicit local full-content equality evidence for draft relinking. This
// primitive does not authenticate a draft, prove provenance, decode media,
// read name/type/mtime, upload, persist, or automatically read selected files.
// The caller must explicitly opt in and later bind the result to its current
// source and draft slot. Treat fingerprints as potentially personal metadata.
//
// Native SHA-256 only. This is a versioned CHAIN, NOT a conventional SHA-256
// of the file, so it can be computed with one bounded native Blob read at a time.
// Wire framing (all integers unsigned big-endian, lengths in bytes):
//   D = UTF8("sarah-video-draft-fingerprint/v1") || 0x00
//   root = SHA256(D || 0x00 || u64(size) || u32(chunkBytes))
//   next = SHA256(D || 0x01 || previous[32] || u64(index) ||
//                u32(length) || SHA256(chunk)[32])
//   final = SHA256(D || 0x02 || previous[32] || u64(size) || u64(count))
// Indices start at zero; the final chunk may be short. Empty bytes have no
// chunks. Every byte is included. Media name/type/mtime have no effect.
export const VIDEO_DRAFT_FINGERPRINT_ALGORITHM='sarah-video-draft-sha256-chain-v1';
export const VIDEO_DRAFT_FINGERPRINT_CHUNK_BYTES=1024*1024;
const DIGEST_BYTES=32;
const TAG=new TextEncoder().encode('sarah-video-draft-fingerprint/v1\0');
const allowedOptions=new Set(['signal','onProgress']);
let active=false;

export function isVideoDraftFingerprint(value){
  return typeof value==='string'&&
    value.length===VIDEO_DRAFT_FINGERPRINT_ALGORITHM.length+1+64&&
    value.startsWith(VIDEO_DRAFT_FINGERPRINT_ALGORITHM+':')&&
    /^[0-9a-f]{64}$/.test(value.slice(VIDEO_DRAFT_FINGERPRINT_ALGORITHM.length+1));
}
function invalidOptions(){throw new Error('Invalid local video fingerprint options.');}
function abortError(){return new DOMException('Local video fingerprint cancelled.','AbortError');}
function checkCancelled(signal){
  if(signal!==undefined&&Object.getOwnPropertyDescriptor(AbortSignal.prototype,'aborted').get.call(signal))
    throw abortError();
}
function readOptions(options){
  if(!options||typeof options!=='object'||![Object.prototype,null].includes(Object.getPrototypeOf(options)))invalidOptions();
  const result=Object.create(null);
  for(const key of Reflect.ownKeys(options)){
    const descriptor=Object.getOwnPropertyDescriptor(options,key);
    if(!allowedOptions.has(key)||!descriptor||!descriptor.enumerable||!Object.hasOwn(descriptor,'value'))invalidOptions();
    result[key]=descriptor.value;
  }
  if(result.signal!==undefined){
    try{Object.getOwnPropertyDescriptor(AbortSignal.prototype,'aborted').get.call(result.signal);}
    catch{invalidOptions();}
  }
  if(result.onProgress!==undefined&&typeof result.onProgress!=='function')invalidOptions();
  return result;
}
function u64(view,offset,n){
  view.setUint32(offset,Math.floor(n/0x100000000));
  view.setUint32(offset+4,n%0x100000000);
}
function frame(kind,length){
  const bytes=new Uint8Array(TAG.length+1+length);
  bytes.set(TAG);bytes[TAG.length]=kind;
  return {bytes,view:new DataView(bytes.buffer),start:TAG.length+1};
}
function rootFrame(size){
  const {bytes,view,start}=frame(0,12);
  u64(view,start,size);view.setUint32(start+8,VIDEO_DRAFT_FINGERPRINT_CHUNK_BYTES);
  return bytes;
}
function chunkFrame(previous,index,length,digest){
  const {bytes,view,start}=frame(1,32+8+4+32);
  bytes.set(previous,start);u64(view,start+32,index);
  view.setUint32(start+40,length);bytes.set(digest,start+44);
  return bytes;
}
function finalFrame(previous,size,count){
  const {bytes,view,start}=frame(2,32+8+8);
  bytes.set(previous,start);u64(view,start+32,size);u64(view,start+40,count);
  return bytes;
}
function localBlobReader(blob){
  // Intrinsic methods/getters enforce native Blob brand and ignore a
  // File subclass's custom accessors, slice/arrayBuffer or size shadow.
  let size,getSize,slice,read;
  try{
    getSize=Object.getOwnPropertyDescriptor(Blob.prototype,'size').get;
    size=getSize.call(blob);slice=Blob.prototype.slice;read=Blob.prototype.arrayBuffer;
  }catch{throw new Error('A native local Blob or File is required for fingerprinting.');}
  if(!Number.isSafeInteger(size)||size<0||typeof slice!=='function'||typeof read!=='function')
    throw new Error('Local video fingerprint reads are unavailable.');
  return {size,getSize,slice,read};
}
function nativeHasher(){
  // Do not substitute non-cryptographic or metadata-only equality when the
  // secure-context WebCrypto path is unsupported.
  const subtle=globalThis.crypto?.subtle,method=globalThis.SubtleCrypto?.prototype.digest;
  if(!subtle||typeof method!=='function')throw new Error('Local SHA-256 fingerprinting is unavailable.');
  return async bytes=>{
    const digest=await method.call(subtle,'SHA-256',bytes);
    if(Object.getOwnPropertyDescriptor(ArrayBuffer.prototype,'byteLength').get.call(digest)!==DIGEST_BYTES)
      throw new Error('Unexpected local fingerprint digest.');
    return new Uint8Array(digest);
  };
}

// One job at a time: repeated clicks cannot allocate concurrent chunk
// buffers. Blob.arrayBuffer() and SubtleCrypto.digest() are not abortable;
// a cancelled read/digest is allowed to settle while retaining the lock,
// then rejects without further I/O/progress or returning a partial result.
// onProgress receives a fresh frozen {bytesHashed,totalBytes} synchronously.
// A synchronous callback error also fails the operation. A final progress
// notification is emitted only after the complete digest is ready.
export async function fingerprintVideoDraftSource(blob,options={}){
  if(active)throw new Error('A local video fingerprint is already running.');
  active=true;
  try{
    const {signal,onProgress}=readOptions(options);
    checkCancelled(signal);
    const {size,getSize,slice,read}=localBlobReader(blob),hash=nativeHasher();
    const notify=bytesHashed=>{
      checkCancelled(signal);onProgress?.(Object.freeze({bytesHashed,totalBytes:size}));checkCancelled(signal);
    };
    if(size>0)notify(0);
    let previous=await hash(rootFrame(size));checkCancelled(signal);
    let offset=0,index=0;
    while(offset<size){
      checkCancelled(signal);
      const length=Math.min(VIDEO_DRAFT_FINGERPRINT_CHUNK_BYTES,size-offset),end=offset+length;
      const part=slice.call(blob,offset,end);
      if(getSize.call(part)!==length)throw new Error('Incomplete local fingerprint chunk.');
      let chunk=await read.call(part);checkCancelled(signal);
      if(Object.getOwnPropertyDescriptor(ArrayBuffer.prototype,'byteLength').get.call(chunk)!==length)
        throw new Error('Incomplete local fingerprint chunk.');
      const digest=await hash(chunk);chunk=null;checkCancelled(signal);
      previous=await hash(chunkFrame(previous,index,length,digest));checkCancelled(signal);
      offset=end;index++;
      if(offset<size)notify(offset);
    }
    const result=await hash(finalFrame(previous,size,index));checkCancelled(signal);
    const hex=Array.from(result,byte=>byte.toString(16).padStart(2,'0')).join('');
    notify(size);
    return VIDEO_DRAFT_FINGERPRINT_ALGORITHM+':'+hex;
  }finally{active=false;}
}
