import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {privateCopy93} from '../../web/video-private-copy.mjs';
const u32=n=>[n>>>24,n>>>16&255,n>>>8&255,n&255],txt=s=>[...new TextEncoder().encode(s)];
const box=(type,...body)=>{const b=body.flat();return [...u32(b.length+8),...txt(type),...b];};
const big=(type,body)=>[...u32(1),...txt(type),...u32(0),...u32(body.length+16),...body];
const PLACE='+28.4595+077.0266/',MODEL='iPhone Test';
const file=(...boxes)=>new File([new Uint8Array(boxes.flat())],'IMG_1.MOV',{type:'video/quicktime'});
const bytes=async f=>new Uint8Array(await f.arrayBuffer()),has=async(f,s)=>new TextDecoder('latin1').decode(await bytes(f)).includes(s);
const media=box('mdat',txt('PICTURE-AND-SOUND')),ftyp=box('ftyp',txt('qt  '),u32(0));
const moov=(...extra)=>box('moov',box('mvhd',u32(7)),box('trak',box('tkhd',u32(90)),...extra),box('udta',box('\u00a9xyz'.replace('\u00a9','C'),txt(PLACE))),box('meta',txt(MODEL)));

test('W93 the place and phone model go, and every other byte stays where it was',async()=>{
  const f=file(ftyp,moov(box('udta',txt(PLACE))),media,box('uuid',txt('xmp '+PLACE))),r=await privateCopy93(f);
  assert.equal(r.removed,4);assert.equal(r.file.size,f.size);assert.equal(r.file.name,'IMG_1.MOV');assert.equal(r.file.lastModified,0);
  for(const s of [PLACE,MODEL]){assert.equal(await has(f,s),true);assert.equal(await has(r.file,s),false);}
  for(const s of ['PICTURE-AND-SOUND','mvhd','tkhd'])assert.equal(await has(r.file,s),true);
  const a=await bytes(f),b=await bytes(r.file),at=a.findIndex((_,i)=>String.fromCharCode(...a.slice(i,i+4))==='mdat');
  assert.deepEqual(b.slice(at-4,at+21),a.slice(at-4,at+21));
});
test('W93 the index may come after the media, with a 64-bit length, a zero end length or a QuickTime closing zero',async()=>{
  for(const f of [file(ftyp,big('mdat',txt('PICTURE-AND-SOUND')),moov()),file(ftyp,moov(),[...u32(0),...txt('mdat'),...txt('PICTURE-AND-SOUND')]),file(ftyp,media,box('moov',box('udta',box('Cxyz',txt(PLACE))),u32(0)))]){
    const r=await privateCopy93(f);assert.ok(r.removed>0);assert.equal(r.file.size,f.size);assert.equal(await has(r.file,PLACE),false);assert.equal(await has(r.file,'PICTURE-AND-SOUND'),true);
  }
});
test('W93 nothing to remove gives the same file back; a second pass finds nothing',async()=>{
  const clean=file(ftyp,box('moov',box('mvhd',u32(7))),media),r=await privateCopy93(clean);assert.equal(r.file,clean);assert.equal(r.removed,0);
  const once=await privateCopy93(file(ftyp,moov(),media));assert.equal((await privateCopy93(once.file)).removed,0);
});
test('W93 broken, cut-off and foreign files are refused, never half changed',async()=>{
  const good=await bytes(file(ftyp,moov(),media));
  const bad=[file(txt('\x1aE\xdf\xa3 not an mp4 file at all')),file(ftyp,media),new File([good.slice(0,40)],'cut.mp4'),file(ftyp,box('moov',[...u32(4000),...txt('udta')])),file(ftyp,box('moov',[...u32(4),...txt('udta')])),new File([],'empty.mp4')];
  let deep=box('udta',txt('x'));for(let i=0;i<12;i++)deep=box('trak',deep);bad.push(file(ftyp,box('moov',deep)));
  for(const f of bad)await assert.rejects(privateCopy93(f),/could not be read safely/);
});
test('W93 the module cannot send or keep anything',async()=>{
  const text=await readFile(new URL('../../web/video-private-copy.mjs',import.meta.url),'utf8');
  assert.doesNotMatch(text,/fetch\(|XMLHttpRequest|WebSocket|sendBeacon|localStorage|indexedDB|import /);
});
