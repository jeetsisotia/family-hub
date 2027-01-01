import test from 'node:test';
import assert from 'node:assert/strict';
import {AacEncoder99,CONFIG99,PRIMING99,adts99,encodeAac99} from '../../web/video-aac.mjs';
import {encodeAudio53,supportedAudioEncoder53} from '../../web/video-offline-export.mjs';
const mix=(samples,f)=>{const ch=[0,1].map(c=>Float32Array.from({length:samples},(_,i)=>f(i/48000,c)));return {sampleRate:48000,numberOfChannels:2,length:samples,getChannelData:c=>ch[c]};};
const song=(t,c)=>.3*Math.sin(2*Math.PI*(300+40*c)*t)+.2*Math.sin(2*Math.PI*1900*t)*Math.exp(-(t%.4)*30);
test('W99 own AAC: every block of the mix, one silent block first, never over the size a decoder accepts',async()=>{
 for(const bitrate of [64000,128000,192000,320000]){
  const n=48000*2+500,out=await encodeAac99(mix(n,song),n,{bitrate,pause:async()=>{}});
  assert.equal(out.packets.length,Math.ceil((n+1024)/1024));assert.deepEqual([...out.description],[0x11,0x90]);
  out.packets.forEach((p,i)=>{assert.equal(p.timestamp,Math.round((i*1024-1024)*1e6/48000));assert.ok(p.data.length>4&&p.data.length<=1536);});
  const used=out.packets.reduce((s,p)=>s+p.data.length,0)*8/(n/48000);assert.ok(used>bitrate*.8&&used<bitrate*1.1,bitrate+' '+used);
 }
 assert.equal(PRIMING99,1024);assert.equal(CONFIG99.length,2);
});
test('W99 own AAC: the same mix gives the same bytes, from memory and in blocks; silence stays small',async()=>{
 const n=48000,a=mix(n,song),opts={pause:async()=>{}},one=await encodeAac99(a,n,opts),two=await encodeAac99({sampleRate:48000,numberOfChannels:2,length:n,read:async(from,k)=>[0,1].map(c=>a.getChannelData(c).slice(from,from+k))},n,opts);
 assert.deepEqual(one,two);
 const still=await encodeAac99(mix(n,()=>0),n,opts);assert.ok(still.packets.every(p=>p.data.length<24));
});
test('W99 own AAC: noise at full volume, sudden starts and one silent side all fit',async()=>{
 let seed=9;const noise=()=>(seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**31-1,n=48000;
 for(const f of [noise,(t)=>t%.21<.002?noise():0,(t,c)=>c?0:noise(),t=>Math.sign(Math.sin(2*Math.PI*60*t)),()=>1])for(const p of (await encodeAac99(mix(n,f),n,{bitrate:64000,pause:async()=>{}})).packets)assert.ok(p.data.length<=1536);
});
test('W99 own AAC: broken samples, wrong rates and a cancel never give a file',async()=>{
 const n=48000,opts={pause:async()=>{}};
 await assert.rejects(encodeAac99(mix(n,t=>t>.5?NaN:0),n,opts),/Invalid sound sample/);
 assert.throws(()=>new AacEncoder99(1000),/bit rate/);
 const stop=new AbortController();stop.abort();await assert.rejects(encodeAac99(mix(n,song),n,{...opts,signal:stop.signal}),{name:'AbortError'});
});
test('W99 own AAC: used only for MP4, where the browser has no AAC encoder (W144: or says no to it, as Chrome 113 on Android)',async()=>{
 const plan={duration:1,fps:30,width:320,height:180,audioBitrate:128000,videoBitrate:1e6,offlineAudio53:true},had=globalThis.VideoEncoder;
 globalThis.VideoEncoder=function(){};
 try{
  assert.equal((await supportedAudioEncoder53(plan,'mp4')).own99,true);assert.equal(await supportedAudioEncoder53(plan,'webm'),null);
  const no={isConfigSupported:async()=>({supported:false})};assert.equal((await supportedAudioEncoder53(plan,'mp4',no)).own99,true);assert.equal(await supportedAudioEncoder53(plan,'webm',no),null);
  const audio=await encodeAudio53(plan,mix(48000,song),{format:'mp4'});
  assert.equal(audio.own99,true);assert.equal(audio.priming,1024);assert.equal(audio.samples,48000);assert.ok(audio.padding>=0&&audio.padding<1024);
 }finally{if(had)globalThis.VideoEncoder=had;else delete globalThis.VideoEncoder;}
 assert.equal(await supportedAudioEncoder53(plan,'mp4'),null,'no picture encoder, no exact export');
});
test('W99 own AAC: the header of every packet names its length',async()=>{
 const n=48000,{packets}=await encodeAac99(mix(n,song),n,{pause:async()=>{}}),d=adts99(packets.map(p=>p.data));let at=0,count=0;
 while(at<d.length){assert.equal(d[at],0xff);assert.equal(d[at+1],0xf1);assert.equal(d[at+2]>>2&15,3,'48 kHz');at+=(d[at+3]&3)<<11|d[at+4]<<3|d[at+5]>>5;count++;}
 assert.equal(at,d.length);assert.equal(count,packets.length);
});
