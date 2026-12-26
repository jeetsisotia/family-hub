// A finished file must still hold the sound that was mixed, and a file called
// 60 FPS must hold its pictures.
import test from 'node:test';
import assert from 'node:assert/strict';
import {loudness92,meteredPcm92,compareLoudness92,verifySound92,audible92} from '../../web/video-offline-export.mjs';
import {verifyRecordedFrames88} from '../../web/video-export-verify.mjs';
const RATE=48000,make=(seconds,level)=>{const x=new Float32Array(seconds*RATE);for(let i=0;i<x.length;i++)x[i]=level(i/RATE)*Math.sin(2*Math.PI*440*i/RATE);return x;};
const loud=(x,at=0)=>{const m=loudness92();m.add(at,x,x);return m;};
test('W92 sound that survives encoding passes: codec delay, small loss, silence, a constant offset',()=>{
 const x=make(3,t=>t>1&&t<1.2?.5:0),m=loud(x);
 compareLoudness92(m,loud(x));compareLoudness92(m,loud(x,1024));compareLoudness92(m,loud(x.map(v=>v*.6)));
 const none=new Float32Array(3*RATE);compareLoudness92(loud(none),loud(none));
 compareLoudness92(loud(none.map(()=>.3)),loud(none));
});
test('W92 silent, partly silent, faint, misplaced and noisy files are refused',()=>{
 const x=make(3,()=>.3),m=loud(x);
 assert.throws(()=>compareLoudness92(m,loudness92()),/missing or too quiet at 0\.0 s/);
 assert.throws(()=>compareLoudness92(m,loud(make(3,t=>t<1.5||t>2.5?.3:0))),/missing or too quiet at 1\.5 s/);
 assert.throws(()=>compareLoudness92(m,loud(x.map(v=>v*.1))),/too quiet/);
 const beep=t=>make(3,s=>s>t&&s<t+.2?.5:0);assert.throws(()=>compareLoudness92(loud(beep(.6)),loud(beep(2.1))),/No file was saved/);
 assert.throws(()=>compareLoudness92(loud(make(3,()=>0)),loud(x)),/sound is wrong/);
});
test('W92 the mix is measured as it is read, once, also when it is read again',async()=>{
 const x=make(2,()=>.4),pcm={sampleRate:RATE,numberOfChannels:2,length:x.length,getChannelData:()=>x},m=loudness92(),p=meteredPcm92(pcm,m);
 for(let pass=0;pass<2;pass++)for(let i=0;i<x.length;i+=1024)await p.read(i,Math.min(1024,x.length-i));
 assert.equal(m.length,40);assert.ok(Math.abs(m.power(0,40)-.08)<.001);
});
test('W92 encoded sound is decoded and compared; a browser that cannot decode proves nothing',async()=>{
 const x=make(2,()=>.4),m=loud(x),packets=Array.from({length:100},(_,i)=>({timestamp:i*20000,data:new Uint8Array([i])}));
 class Chunk{constructor(o){Object.assign(this,o);}}
 const decoder=gain=>class{constructor(o){this.o=o;this.decodeQueueSize=0;}configure(){}decode(c){const i=c.data[0];this.o.output({sampleRate:RATE,numberOfChannels:2,numberOfFrames:960,copyTo:t=>t.set(x.subarray(i*960,i*960+960).map(v=>v*gain)),close(){}});}async flush(){}close(){}};
 assert.equal(await verifySound92({packets},m,{format:'webm',Decoder:decoder(1),Chunk}),true);
 await assert.rejects(verifySound92({packets},m,{format:'webm',Decoder:decoder(0),Chunk}),/missing or too quiet/);
 class Refuses extends decoder(1){configure(){throw Error('unsupported');}}
 assert.equal(await verifySound92({packets},m,{format:'webm',Decoder:Refuses,Chunk}),false);
 assert.equal(await verifySound92({packets},m,{format:'webm',Decoder:undefined}),false);
});
test('W92 audible sound is found only inside the used part',()=>{
 const x=make(3,t=>t>2?.5:0),b={sampleRate:RATE,length:x.length,duration:3,numberOfChannels:1,getChannelData:()=>x};
 assert.equal(audible92(b),true);assert.equal(audible92(b,0,1.9),false);
});
test('W92 a 60 FPS recording needs 95% of its pictures and no pause over 0.1 s',()=>{
 const even=n=>Array.from({length:n},(_,i)=>i*3/n);
 verifyRecordedFrames88(even(171),{duration:3,fps:60});assert.throws(()=>verifyRecordedFrames88(even(170),{duration:3,fps:60}),/lost pictures/);
 assert.throws(()=>verifyRecordedFrames88(even(180).filter(t=>t<1||t>1.12),{duration:3,fps:60}),/lost pictures/);
 verifyRecordedFrames88(even(60),{duration:3,fps:30});
});
test('W92 the longest pause around a moment follows steady and variable frame rates',async()=>{
 const {longestPause92}=await import('../../web/video-export-verify.mjs'),steady=Array.from({length:90},(_,i)=>i/30);
 assert.ok(Math.abs(longestPause92(steady,1)-1/30)<1e-9);assert.ok(Math.abs(longestPause92(steady,9)-1/30)<1e-9);
 const vfr=[0,.033,.066,.3,.333,2,2.033,2.066];assert.ok(Math.abs(longestPause92(vfr,.2)-1.667)<1e-9||longestPause92(vfr,.2)>=.234);
 assert.ok(Math.abs(longestPause92(vfr,2.6)-.033)<1e-9);
});
