import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {fingerprintVideoDraftSource, isVideoDraftFingerprint,
  VIDEO_DRAFT_FINGERPRINT_ALGORITHM, VIDEO_DRAFT_FINGERPRINT_CHUNK_BYTES} from '../../web/video-draft-fingerprint.mjs';

// Independent reference: Node's streaming hash and Buffer's integer
// encoding, not the implementation's framing functions or WebCrypto.
const chunkBytes=1048576,algorithm='sarah-video-draft-sha256-chain-v1';
const domain=Buffer.concat([Buffer.from('sarah-video-draft-fingerprint/v1','ascii'),Buffer.from([0])]);
const H=(...parts)=>{
  const hash=createHash('sha256');
  for(const part of parts)hash.update(part);
  return hash.digest();
};
const u64=n=>{const b=Buffer.alloc(8);b.writeBigUInt64BE(BigInt(n));return b;};
const u32=n=>{const b=Buffer.alloc(4);b.writeUInt32BE(n);return b;};
function oracle(bytes){
  let state=H(domain,Buffer.from([0]),u64(bytes.length),u32(chunkBytes));
  let index=0;
  for(let offset=0;offset<bytes.length;offset+=chunkBytes){
    const part=bytes.subarray(offset,offset+chunkBytes);
    state=H(domain,Buffer.from([1]),state,u64(index++),u32(part.length),H(part));
  }
  return algorithm+':'+H(domain,Buffer.from([2]),state,u64(bytes.length),u64(index)).toString('hex');
}
function fixture(length){
  const b=Buffer.allocUnsafe(length);
  for(let i=0;i<length;i++)b[i]=(i*31+(i>>>8)*17+(i>>>20)*73)%256;
  return b;
}
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
const aborts=e=>e?.name==='AbortError';
function replace(target,key,value){
  const desc=Object.getOwnPropertyDescriptor(target,key);
  Object.defineProperty(target,key,{configurable:true,writable:true,value});
  return ()=>Object.defineProperty(target,key,desc);
}

test('fingerprint format is explicit versioned chain, not ordinary file SHA-256',async()=>{
  assert.equal(VIDEO_DRAFT_FINGERPRINT_ALGORITHM,algorithm);
  assert.equal(VIDEO_DRAFT_FINGERPRINT_CHUNK_BYTES,chunkBytes);
  const expected=algorithm+':2fc7605fd229a3a5efe387448ccb002a2199f2065e80846ea04b85d72951b737';
  assert.equal(oracle(Buffer.from('abc')),expected);
  assert.equal(await fingerprintVideoDraftSource(new File(['abc'],'clip.mov',{type:'video/quicktime'})),expected);
  assert.notEqual(expected,algorithm+':'+H(Buffer.from('abc')).toString('hex'));
  for(const bad of [undefined,null,{},new String(expected),expected+'\n',expected.toUpperCase(),expected.slice(0,-1),expected.replace('v1','v2'),expected.replace(/:./,':g')])
    assert.equal(isVideoDraftFingerprint(bad),false);
  assert.equal(isVideoDraftFingerprint(expected),true);
});

test('real WebCrypto matches independent oracle across empty, exact and partial chunk boundaries',async()=>{
  for(const size of [0,1,chunkBytes-1,chunkBytes,chunkBytes+1,2*chunkBytes,2*chunkBytes+17]){
    const bytes=fixture(size),progress=[];
    const result=await fingerprintVideoDraftSource(new Blob([bytes]),{onProgress:p=>{
      assert.ok(Object.isFrozen(p));progress.push(p);
    }});
    assert.equal(result,oracle(bytes),'byte length '+size);
    const positions=[];
    for(let offset=0;offset<size;offset+=chunkBytes)positions.push(offset);
    positions.push(size);
    assert.deepEqual(progress,positions.map(bytesHashed=>({bytesHashed,totalBytes:size})));
  }
});

test('one-bit edits at head, chunk boundary and tail, append and reorder change identity; metadata does not',async()=>{
  const bytes=fixture(2*chunkBytes+19),baseline=await fingerprintVideoDraftSource(new File([bytes],'original.mp4',{type:'video/mp4',lastModified:0}));
  assert.equal(await fingerprintVideoDraftSource(new File([bytes],'another.mov',{type:'video/quicktime',lastModified:12345})),baseline);
  for(const at of [0,chunkBytes-1,chunkBytes,bytes.length-1]){
    const changed=Buffer.from(bytes);changed[at]^=1;
    const actual=await fingerprintVideoDraftSource(new Blob([changed]));
    assert.equal(actual,oracle(changed));assert.notEqual(actual,baseline);
  }
  const reordered=Buffer.concat([bytes.subarray(chunkBytes,2*chunkBytes),bytes.subarray(0,chunkBytes),bytes.subarray(2*chunkBytes)]);
  for(const changed of [reordered,Buffer.concat([bytes,Buffer.from([0])]),bytes.subarray(1)]){
    const actual=await fingerprintVideoDraftSource(new Blob([changed]));
    assert.equal(actual,oracle(changed));assert.notEqual(actual,baseline);
  }
});

test('fixed bounded native read, one outstanding read at a time, no whole-file read for multichunk media',async()=>{
  const bytes=fixture(5*chunkBytes+111),blob=new Blob([bytes]),read=Blob.prototype.arrayBuffer,slice=Blob.prototype.slice;
  const slices=[],reads=[];let inFlight=0,max=0;
  const restoreSlice=replace(Blob.prototype,'slice',function(start,end){
    assert.equal(this,blob);slices.push([start,end]);return slice.call(this,start,end);
  });
  const restoreRead=replace(Blob.prototype,'arrayBuffer',async function(){
    assert.notEqual(this,blob);assert.ok(this.size<=chunkBytes);
    reads.push(this.size);inFlight++;max=Math.max(max,inFlight);
    try{return await read.call(this);}finally{inFlight--;}
  });
  try{assert.equal(await fingerprintVideoDraftSource(blob),oracle(bytes));}
  finally{restoreRead();restoreSlice();}
  assert.equal(max,1);
  assert.deepEqual(reads,[chunkBytes,chunkBytes,chunkBytes,chunkBytes,chunkBytes,111]);
  assert.deepEqual(slices,reads.map((length,i)=>[i*chunkBytes,i*chunkBytes+length]));
});

test('native Blob branding rejects fake remote-like objects and ignores Blob/File own methods/accessors',async()=>{
  let touched=0;
  const hostile=()=>{touched++;throw new Error('untrusted accessor called');};
  const own={};for(const key of ['arrayBuffer','slice','size','name','type','lastModified'])own[key]={get:hostile};
  const file=new File(['abc'],'video.mp4');
  Object.defineProperties(file,own);
  assert.equal(await fingerprintVideoDraftSource(file),oracle(Buffer.from('abc')));
  const fake=Object.create(Blob.prototype);Object.defineProperties(fake,own);
  await assert.rejects(fingerprintVideoDraftSource(fake),/native local Blob or File/);
  for(const bad of [null,undefined,'https://example.invalid/video.mp4',new Uint8Array([1]),{}])
    await assert.rejects(fingerprintVideoDraftSource(bad),/native local Blob or File/);
  assert.equal(touched,0);
});

test('strict options fail closed without evaluating own accessors or duck-typed signals; genuine aborted signal does no read',async()=>{
  const blob=new Blob(['abc']);let touched=0;
  const fakeSignal={get aborted(){touched++;return false;}};
  const hostile={get signal(){touched++;return undefined;}};
  const hidden={};Object.defineProperty(hidden,'onProgress',{value:()=>touched++});
  const inherited=Object.create({onProgress(){touched++;}});
  for(const options of [null,[],3,{unknown:true},{[Symbol('bad')]:true},{onProgress:'x'},
    hostile,hidden,inherited,{signal:fakeSignal}])
    await assert.rejects(fingerprintVideoDraftSource(blob,options),/Invalid local video fingerprint options/);
  const controller=new AbortController();controller.abort();
  const restore=replace(Blob.prototype,'arrayBuffer',function(){touched++;throw new Error('unexpected read');});
  try{await assert.rejects(fingerprintVideoDraftSource(blob,{signal:controller.signal,onProgress:()=>touched++}),aborts);}
  finally{restore();}
  assert.equal(touched,0);
  assert.equal(await fingerprintVideoDraftSource(blob,Object.create(null)),oracle(Buffer.from('abc')));
});

test('abort during native chunk read suppresses stale progress/result and retains exclusive lock until read settles',async()=>{
  const bytes=fixture(chunkBytes+5),blob=new Blob([bytes]),read=Blob.prototype.arrayBuffer;
  const entered=deferred(),resume=deferred(),controller=new AbortController(),progress=[];
  let n=0;
  const restore=replace(Blob.prototype,'arrayBuffer',async function(){
    n++;entered.resolve();await resume.promise;return read.call(this);
  });
  try{
    const pending=fingerprintVideoDraftSource(blob,{signal:controller.signal,onProgress:p=>progress.push(p.bytesHashed)});
    const rejected=assert.rejects(pending,aborts);
    await entered.promise;controller.abort();
    await assert.rejects(fingerprintVideoDraftSource(new Blob(['retry'])),/already running/);
    assert.deepEqual(progress,[0]);resume.resolve();await rejected;
    assert.equal(n,1);assert.deepEqual(progress,[0]);
  }finally{resume.resolve();restore();}
  assert.equal(await fingerprintVideoDraftSource(blob),oracle(bytes));
});

test('abort during final digest prevents complete notification and result even if abort event is suppressed',async()=>{
  const bytes=Buffer.from('abc'),blob=new Blob([bytes]),digest=SubtleCrypto.prototype.digest;
  const entered=deferred(),resume=deferred(),controller=new AbortController(),progress=[];
  let calls=0;
  // No reliance on the AbortSignal event: another listener may stop it.
  controller.signal.addEventListener('abort',e=>e.stopImmediatePropagation());
  const restore=replace(SubtleCrypto.prototype,'digest',async function(...args){
    if(++calls===4){entered.resolve();await resume.promise;} // root, chunk, chain, final
    return digest.apply(this,args);
  });
  try{
    const pending=fingerprintVideoDraftSource(blob,{signal:controller.signal,onProgress:p=>progress.push(p.bytesHashed)});
    const rejected=assert.rejects(pending,aborts);
    await entered.promise;controller.abort();
    await assert.rejects(fingerprintVideoDraftSource(blob),/already running/);
    resume.resolve();await rejected;
    assert.deepEqual(progress,[0]);assert.equal(calls,4);
  }finally{resume.resolve();restore();}
  assert.equal(await fingerprintVideoDraftSource(blob),oracle(bytes));
});

test('progress callback cancellation and throw reject without a partial fingerprint; new job recovers',async()=>{
  const bytes=fixture(chunkBytes+3),blob=new Blob([bytes]),controller=new AbortController(),progress=[];
  await assert.rejects(fingerprintVideoDraftSource(blob,{signal:controller.signal,onProgress:p=>{
    progress.push(p.bytesHashed);if(p.bytesHashed===chunkBytes)controller.abort();
  }}),aborts);
  assert.deepEqual(progress,[0,chunkBytes]);
  await assert.rejects(fingerprintVideoDraftSource(blob,{onProgress:p=>{
    if(p.bytesHashed>0)throw new Error('progress failure');
  }}),/progress failure/);
  const final=new AbortController();
  await assert.rejects(fingerprintVideoDraftSource(blob,{signal:final.signal,onProgress:p=>{
    if(p.bytesHashed===p.totalBytes)final.abort();
  }}),aborts);
  assert.equal(await fingerprintVideoDraftSource(blob),oracle(bytes));
});

test('short native reads, IO/digest failure and unavailable secure WebCrypto reject; no metadata fallback',async()=>{
  const blob=new Blob(['abc']);
  for(const [target,key,replacement,expect] of [
    [Blob.prototype,'arrayBuffer',async()=>new ArrayBuffer(2),/Incomplete local fingerprint chunk/],
    [Blob.prototype,'arrayBuffer',async()=>{throw new Error('read failed');},/read failed/],
    [SubtleCrypto.prototype,'digest',async()=>new ArrayBuffer(1),/Unexpected local fingerprint digest/],
    [SubtleCrypto.prototype,'digest',async()=>{throw new Error('digest failed');},/digest failed/],
    [globalThis,'crypto',undefined,/Local SHA-256 fingerprinting is unavailable/],
  ]){
    const restore=replace(target,key,replacement);
    try{await assert.rejects(fingerprintVideoDraftSource(blob),expect);}
    finally{restore();}
    assert.equal(await fingerprintVideoDraftSource(blob),oracle(Buffer.from('abc')));
  }
});
