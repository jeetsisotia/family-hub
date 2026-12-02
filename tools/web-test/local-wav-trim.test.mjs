import assert from "node:assert/strict";
import {parseWav,trimWav} from "../../web/local-wav-trim.mjs";
for(const channels of [1,2]){
const align=channels*2,b=new Uint8Array(44+8*align),v=new DataView(b.buffer);
for(const [p,s] of [[0,"RIFF"],[8,"WAVE"],[12,"fmt "],[36,"data"]])for(let i=0;i<4;i++)b[p+i]=s.charCodeAt(i);
v.setUint32(4,b.length-8,true);v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,channels,true);v.setUint32(24,8000,true);v.setUint32(28,8000*align,true);v.setUint16(32,align,true);v.setUint16(34,16,true);v.setUint32(40,8*align,true);
for(let i=44;i<b.length;i++)b[i]=i;
const original=b.slice(),out=trimWav(b,2/8000,6/8000);
assert.equal(parseWav(out).frames,4);assert.equal(parseWav(out).channels,channels);assert.deepEqual(out.slice(44),b.slice(44+2*align,44+6*align));assert.deepEqual(b,original);assert.deepEqual(trimWav(b,0,8/8000),b);
for(const [a,z] of [[null,.001],["0",.001],[-1,.001],[0,NaN],[0,1],[0,0],[0,.000001]])assert.throws(()=>trimWav(b,a,z));
assert.throws(()=>parseWav(b.slice(0,-1)));const bad=b.slice();bad[20]=3;assert.throws(()=>parseWav(bad));new DataView(bad.buffer).setUint32(40,999999,true);assert.throws(()=>parseWav(bad));
}
console.log("WAV trim regression fixtures passed");
