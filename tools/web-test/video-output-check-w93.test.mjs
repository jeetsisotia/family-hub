import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {envelope93,compareSound93,trueFrameRate93} from '../../web/video-output-check.mjs';
const R=48000;
function sound(seconds,level,{channels=1,rate=R,delay=0}={}){
  const n=Math.round(seconds*rate),d=new Float32Array(n);
  for(let i=0;i<n;i++){const t=i/rate-delay;d[i]=t<0?0:(typeof level==='function'?level(t):level)*Math.sin(2*Math.PI*440*t);}
  return {sampleRate:rate,length:n,numberOfChannels:channels,getChannelData:c=>c===channels-1?d:new Float32Array(n)};
}
const go=(a,b)=>compareSound93(envelope93(a),envelope93(b));
test('W93 the same sound passes, also at another sample rate, in one channel only and a little late',()=>{
  const a=sound(3,.3);
  for(const b of [a,sound(3,.3,{rate:44100}),sound(3,.3,{channels:2}),sound(3,.3,{delay:.04}),sound(3.04,.3)]){const r=go(a,b);assert.equal(r.ok,true,r.reason);assert.ok(Math.abs(r.levelDb)<.5);}
});
test('W93 a silent, nearly silent or empty track is refused',()=>{
  for(const b of [sound(3,0),sound(3,.0002),sound(.01,0)]){const r=go(sound(3,.3),b);assert.equal(r.ok,false);assert.match(r.reason,/no sound/);}
});
test('W93 a drop-out in the middle and a missing end are found and placed',()=>{
  const mid=go(sound(4,.3),sound(4,t=>t>2&&t<2.5?0:.3));assert.equal(mid.ok,false);assert.ok(Math.abs(mid.at-2)<=.1,String(mid.at));
  const end=go(sound(4,.3),sound(3,.3));assert.equal(end.ok,false);assert.ok(Math.abs(end.at-3)<=.1,String(end.at));
});
test('W93 much too quiet or loud is refused; a small change is not',()=>{
  assert.match(go(sound(2,.4),sound(2,.2)).reason,/quieter/);assert.match(go(sound(2,.1),sound(2,.3)).reason,/louder/);
  assert.equal(go(sound(2,.4),sound(2,.33)).ok,true);
});
test('W93 a quiet edit is correct, and wanted pauses are not drop-outs',()=>{
  assert.equal(go(sound(2,0),sound(2,0)).ok,true);
  const speech=t=>t%1<.6?.3:0;assert.equal(go(sound(5,speech),sound(5,speech)).ok,true);
});
test('W93 invalid samples and shapes are refused',()=>{
  const x=sound(1,.3);x.getChannelData(0)[5]=NaN;assert.throws(()=>envelope93(x),/invalid samples/);
  for(const b of [null,{},{...sound(1,.3),numberOfChannels:0},{...sound(1,.3),length:1e12}])assert.throws(()=>envelope93(b),/Sound check/);
});
test('W93 60 pictures a second must really be there; repeats do not count',()=>{
  const every=(n,f)=>Array.from({length:n},(_,i)=>i/f);
  assert.equal(trueFrameRate93(every(240,60),{duration:4,fps:60}).ok,true);
  assert.equal(trueFrameRate93(every(240,60).map(t=>t+.004),{duration:4,fps:60}).ok,true);
  const slow=trueFrameRate93(every(160,40),{duration:4,fps:60});assert.equal(slow.ok,false);assert.match(slow.reason,/60 pictures a second.*about 40/);
  assert.equal(trueFrameRate93([...every(120,30),...every(120,30)],{duration:4,fps:60}).ok,false);
});
test('W93 the module cannot send or keep anything',async()=>{
  assert.doesNotMatch(await readFile(new URL('../../web/video-output-check.mjs',import.meta.url),'utf8'),/fetch\(|XMLHttpRequest|WebSocket|sendBeacon|localStorage|indexedDB|import /);
});
