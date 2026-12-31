import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectOriginal92} from '../../web/video-export-verify.mjs';

const LIMIT=4*1024*1024;
const marker=Buffer.from('location.ISO6709=+01.2345+006.7890/','ascii');
const box=(type,...payload)=>{
  const header=Buffer.alloc(8);
  header.writeUInt32BE(header.length+payload.reduce((n,p)=>n+p.length,0));
  header.write(type,4,4,'latin1');
  return Buffer.concat([header,...payload]);
};
const ftyp=box('ftyp',Buffer.from('isom\0\0\0\0isommp42','latin1'));
const media=box('mdat',Buffer.from([1,3,0,2,255,43,45,53]));
const movie=box('moov',box('mvhd',Buffer.alloc(100)));
const source=(...atoms)=>new Blob([ftyp,media,...atoms],{type:'video/mp4'});
const bytes=async blob=>Buffer.from(await blob.arrayBuffer());
// Structural ISO BMFF fixtures: valid box lengths and distinct opaque media bytes.
// Metadata markers model a stored location, not real recordings or personal data.
function metadata(type,size,located){
  const prefix=type==='uuid'?Buffer.alloc(16,0x11):type==='meta'?Buffer.alloc(4):Buffer.alloc(0);
  const value=box('loci',located?marker:Buffer.alloc(marker.length));
  // With no location, do not put a location-box identifier into the data.
  if(!located)value.write('free',4,4,'latin1');
  const body=type==='uuid'
    ? Buffer.concat([prefix,Buffer.alloc(size-8-prefix.length-value.length),value])
    : Buffer.concat([prefix,box('free',Buffer.alloc(size-8-prefix.length-value.length-8)),value]);
  return box(type,body);
}
for(const type of ['uuid','meta','udta']){
  for(const located of [true,false]){
    test('oversized '+type+' metadata is not certified as inspected ('+(located?'location':'no location')+')',async()=>{
      const atom=metadata(type,LIMIT+1,located),blob=source(atom,movie);
      assert.equal(atom.length,LIMIT+1);
      if(located)assert.ok(atom.indexOf(marker)>LIMIT-marker.length);
      // It is unsafe to assert absence of a saved location when a supported
      // metadata atom was skipped. The caller's existing fallback warns that
      // unchanged original metadata, including location if present, is retained.
      await assert.rejects(inspectOriginal92(blob),/oversized original metadata/);
    });
  }
  test('exact '+type+' inspection limit still strips supported metadata without moving picture/sound bytes',async()=>{
    const atom=metadata(type,LIMIT,true),blob=source(movie,atom),original=await bytes(blob);
    const result=await inspectOriginal92(blob);
    assert.equal(result.location,true);
    assert.equal(result.blob.type,blob.type);
    assert.equal(result.blob.size,blob.size);
    const clean=await bytes(result.blob);
    const prefix=ftyp.length+media.length+movie.length;
    assert.deepEqual(clean.subarray(0,prefix),original.subarray(0,prefix));
    assert.equal(clean.readUInt32BE(prefix),LIMIT);
    assert.equal(clean.toString('latin1',prefix+4,prefix+8),'free');
    assert.equal(clean.subarray(prefix+8).some(n=>n!==0),false);
    assert.deepEqual(await bytes(blob),original);
  });
}
test('oversized movie atom retains the existing fail-safe',async()=>{
  const oversized=box('moov',box('free',Buffer.alloc(LIMIT+1-16)));
  assert.equal(oversized.length,LIMIT+1);
  await assert.rejects(inspectOriginal92(source(oversized)),/oversized original metadata/);
});
test('location within an exact-limit movie atom is stripped in place',async()=>{
  const nested=metadata('udta',LIMIT-8,true),moov=box('moov',nested);
  assert.equal(moov.length,LIMIT);
  const blob=source(moov),original=await bytes(blob);
  const result=await inspectOriginal92(blob);
  assert.equal(result.location,true);
  const clean=await bytes(result.blob),p=ftyp.length+media.length;
  assert.equal(result.blob.size,blob.size);
  assert.deepEqual(clean.subarray(0,p),original.subarray(0,p));
  assert.equal(clean.toString('latin1',p+4,p+8),'moov');
  assert.equal(clean.toString('latin1',p+12,p+16),'free');
  assert.equal(clean.subarray(p+16).some(n=>n!==0),false);
  assert.deepEqual(await bytes(blob),original);
});
test('a small original without any supported location marker is returned unchanged',async()=>{
  const blob=source(movie,metadata('meta',256,false));
  const result=await inspectOriginal92(blob);
  assert.equal(result.location,false);
  assert.equal(result.blob,blob);
});
test('duplicate movie atoms cannot certify location removal from only the last movie',async()=>{
  const first=box('moov',metadata('udta',256,true));
  await assert.rejects(inspectOriginal92(source(first,movie)),/duplicate original movie metadata/);
});
test('a cancelled inspection remains an AbortError',async()=>{
  const controller=new AbortController();
  controller.abort();
  await assert.rejects(inspectOriginal92(source(movie),{signal:controller.signal}),{name:'AbortError'});
});

test('exact aggregate metadata budget still strips supported locations without moving picture/sound bytes',async()=>{
  const bigMovie=box('moov',box('free',Buffer.alloc(LIMIT-16)));
  const atom=metadata('uuid',LIMIT,true);
  assert.equal(bigMovie.length+atom.length,8*1024*1024);
  const blob=source(bigMovie,atom),original=await bytes(blob);
  const result=await inspectOriginal92(blob);
  assert.equal(result.location,true);
  assert.equal(result.blob.size,blob.size);
  const clean=await bytes(result.blob),prefix=ftyp.length+media.length+bigMovie.length;
  assert.deepEqual(clean.subarray(0,prefix),original.subarray(0,prefix));
  assert.equal(clean.toString('latin1',prefix+4,prefix+8),'free');
  assert.equal(clean.subarray(prefix+8).some(n=>n!==0),false);
  assert.deepEqual(await bytes(blob),original);
});
test('aggregate metadata overflow fails before reading another metadata body',async()=>{
  const bigMovie=box('moov',box('free',Buffer.alloc(LIMIT-16)));
  const atom=metadata('uuid',LIMIT,true),extra=metadata('udta',256,true);
  const offset=ftyp.length+media.length+bigMovie.length+atom.length;
  class TrackingBlob extends Blob{
    reads=[];
    slice(start,end,...args){this.reads.push([start,end]);return super.slice(start,end,...args);}
  }
  const blob=new TrackingBlob([ftyp,media,bigMovie,atom,extra],{type:'video/mp4'}),original=await bytes(blob);
  await assert.rejects(inspectOriginal92(blob),/original metadata inspection budget exceeded/);
  assert.ok(blob.reads.some(([start,end])=>start===offset&&end===offset+16));
  assert.ok(!blob.reads.some(([start,end])=>start===offset&&end>offset+16));
  assert.deepEqual(await bytes(blob),original);
});
test('large encoded media does not consume the metadata budget or change the original byte-copy',async()=>{
  const largeMedia=box('mdat',Buffer.alloc(9*1024*1024,0x2B));
  const blob=new Blob([ftyp,largeMedia,movie],{type:'video/mp4'});
  const result=await inspectOriginal92(blob);
  assert.equal(result.location,false);
  assert.equal(result.blob,blob);
});
