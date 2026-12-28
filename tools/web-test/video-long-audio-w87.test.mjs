// Sound for long exports is placed from the file's own sample table. These tiny
// synthetic clips (one tone, one colour) cover what is read and what is refused.
import test from 'node:test';
import assert from 'node:assert/strict';
import {sourceAudio86,pictureIndex97,longAudio86,encodeOffline52,muxVideo52,stretch88} from '../../web/video-offline-export.mjs';
const clip=s=>new Uint8Array(Buffer.from(s,'base64')),MONO=clip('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'),SILENT=clip('AAAAIGZ0eXBpc29tAAACAGlzb21pc28yYXZjMW1wNDEAAAAIZnJlZQAAAoltZGF0AAACVAYF//9Q3EXpvebZSLeWLNgg2SPu73gyNjQgLSBjb3JlIDE2NCByMzEwOCAzMWUxOWY5IC0gSC4yNjQvTVBFRy00IEFWQyBjb2RlYyAtIENvcHlsZWZ0IDIwMDMtMjAyMyAtIGh0dHA6Ly93d3cudmlkZW9sYW4ub3JnL3gyNjQuaHRtbCAtIG9wdGlvbnM6IGNhYmFjPTAgcmVmPTEgZGVibG9jaz0wOjA6MCBhbmFseXNlPTA6MCBtZT1kaWEgc3VibWU9MCBwc3k9MSBwc3lfcmQ9MS4wMDowLjAwIG1peGVkX3JlZj0wIG1lX3JhbmdlPTE2IGNocm9tYV9tZT0xIHRyZWxsaXM9MCA4eDhkY3Q9MCBjcW09MCBkZWFkem9uZT0yMSwxMSBmYXN0X3Bza2lwPTEgY2hyb21hX3FwX29mZnNldD0wIHRocmVhZHM9MSBsb29rYWhlYWRfdGhyZWFkcz0xIHNsaWNlZF90aHJlYWRzPTAgbnI9MCBkZWNpbWF0ZT0xIGludGVybGFjZWQ9MCBibHVyYXlfY29tcGF0PTAgY29uc3RyYWluZWRfaW50cmE9MCBiZnJhbWVzPTAgd2VpZ2h0cD0wIGtleWludD0yNTAga2V5aW50X21pbj0xMCBzY2VuZWN1dD0wIGludHJhX3JlZnJlc2g9MCByYz1jcmYgbWJ0cmVlPTAgY3JmPTIzLjAgcWNvbXA9MC42MCBxcG1pbj0wIHFwbWF4PTY5IHFwc3RlcD00IGlwX3JhdGlvPTEuNDAgYXE9MACAAAAAE2WIhDoRigACGPHAAED2OAAIeWAAAAAFQZogMpQAAAAFQZpANpQAAAMIbW9vdgAAAGxtdmhkAAAAAAAAAAAAAAAAAAAD6AAAASwAAQAAAQAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgAAAld0cmFrAAAAXHRraGQAAAADAAAAAAAAAAAAAAABAAAAAAAAASwAAAAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAABAAAAAQAAAAAAAkZWR0cwAAABxlbHN0AAAAAAAAAAEAAAEsAAAAAAABAAAAAAHPbWRpYQAAACBtZGhkAAAAAAAAAAAAAAAAAAAoAAAADABVxAAAAAAALWhkbHIAAAAAAAAAAHZpZGUAAAAAAAAAAAAAAABWaWRlb0hhbmRsZXIAAAABem1pbmYAAAAUdm1oZAAAAAEAAAAAAAAAAAAAACRkaW5mAAAAHGRyZWYAAAAAAAAAAQAAAAx1cmwgAAAAAQAAATpzdGJsAAAAtnN0c2QAAAAAAAAAAQAAAKZhdmMxAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAAAABAAEABIAAAASAAAAAAAAAABDExhdmMgbGlieDI2NAAAAAAAAAAAAAAAAAAAAAAAAAAAGP//AAAALGF2Y0MBQsAK/+EAFWdCwAraewEQAAADABAAAAMBQPEiagEABGjOD8gAAAAQcGFzcAAAAAEAAAABAAAAFGJ0cnQAAAAAAABCxQAAQsUAAAAYc3R0cwAAAAAAAAABAAAAAwAABAAAAAAUc3RzcwAAAAAAAAABAAAAAQAAABxzdHNjAAAAAAAAAAEAAAABAAAAAwAAAAEAAAAgc3RzegAAAAAAAAAAAAAAAwAAAm8AAAAJAAAACQAAABRzdGNvAAAAAAAAAAEAAAAwAAAAPXVkdGEAAAA1bWV0YQAAAAAAAAAhaGRscgAAAAAAAAAAbWRpcmFwcGwAAAAAAAAAAAAAAAAIaWxzdA=='),FRAGMENTED=clip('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');
const patched=(at,values)=>{const d=MONO.slice();d.set(values,at);return new Blob([d]);},find=type=>Buffer.from(MONO).indexOf(type);

test('W87 audio index: rate, packets and the edit-list start come from the file',async()=>{
 const a=await sourceAudio86(new Blob([MONO]));
 assert.deepEqual([a.rate,a.channels,a.count,a.skip,a.delay],[44100,1,12,1024,0]);assert.ok(a.end>12000&&a.end<=12*1024);
 assert.ok([...a.sizes].every((n,i)=>n>0&&a.offsets[i]+n<=MONO.length));
 assert.equal(await sourceAudio86(new Blob([SILENT])),null,'a clip without sound exports silence');
});
// Keep the actual fixture's media bytes at the same offsets: its movie
// index is the final top-level box, so extending only that header is safe.
function finalMoov(bytes){
 const b=Buffer.from(bytes);
 for(let p=0;p+8<=b.length;){
  const n=b.readUInt32BE(p);assert.ok(n>=8&&p+n<=b.length);
  if(b.toString('ascii',p+4,p+8)==='moov'){assert.equal(p+n,b.length);return {prefix:b.subarray(0,p),box:b.subarray(p)};}
  p+=n;
 }
 assert.fail('Fixture has no final movie index');
}
function wideMoovHeader(size){
 const h=Buffer.alloc(16);h.writeUInt32BE(1);h.write('moov',4);h.writeBigUInt64BE(size,8);return h;
}
const wideMoov=bytes=>{const {prefix,box}=finalMoov(bytes);return new Blob([prefix,wideMoovHeader(BigInt(box.length+8)),box.subarray(8)]);};
test('W86/W97 ambiguous movie indexes cannot turn existing sound into silence or choose another picture index',async()=>{
 const sil=finalMoov(SILENT).box,mono=finalMoov(MONO).box;
 for(const b of [new Blob([MONO,sil]),new Blob([SILENT,mono]),new Blob([MONO,mono])]){
  await assert.rejects(sourceAudio86(b),/several indexes/);
  await assert.rejects(pictureIndex97(b),/index/);
 }
 assert.equal(await sourceAudio86(new Blob([SILENT])),null,'one genuinely silent index is still accepted');
});
test('W86/W97 extended final movie box retains exactly the ordinary audio and picture sample tables and bytes',async()=>{
 for(const [bytes,read] of [[MONO,sourceAudio86],[SILENT,pictureIndex97]]){
  const {file:plainFile,...plain}=await read(new Blob([bytes]));
  const {file:wideFile,...wide}=await read(wideMoov(bytes));
  assert.deepEqual(wide,plain);
  for(let i=0;i<plain.count;i++){
   const from=plain.offsets[i],to=from+plain.sizes[i];
   assert.deepEqual(await wideFile.slice(from,to).arrayBuffer(),await plainFile.slice(from,to).arrayBuffer());
  }
 }
 assert.equal(await sourceAudio86(wideMoov(SILENT)),null);
});
test('W86/W97 top-level largesize too short, incomplete, beyond EOF or unsafe is refused; ordinary zero-size final box still works',async()=>{
 for(const [bytes,read] of [[MONO,sourceAudio86],[SILENT,pictureIndex97]]){
  const {prefix,box}=finalMoov(bytes),body=box.subarray(8);
  for(const size of [0n,8n,15n,BigInt(box.length+9),2n**53n]){
   await assert.rejects(read(new Blob([prefix,wideMoovHeader(size),body])),/invalid file/);
  }
  await assert.rejects(read(new Blob([prefix,wideMoovHeader(16n).subarray(0,12)])),/invalid file/);
  const final=Buffer.from(box);final.writeUInt32BE(0);
  const {file:plainFile,...plain}=await read(new Blob([bytes]));
  const {file:zeroFile,...zero}=await read(new Blob([prefix,final]));
  assert.deepEqual(zero,plain);
 }
});
test('W87 uncertain sound timing is refused, never guessed',async()=>{
 await assert.rejects(sourceAudio86(new Blob([FRAGMENTED])),/fragmented/);
 await assert.rejects(sourceAudio86(new Blob([new Uint8Array([0x1a,0x45,0xdf,0xa3,1,0,0,0,0,0,0,0])])),/cannot be placed exactly/);
 const stts=find('stts');await assert.rejects(sourceAudio86(patched(stts+16,[0,0,8,0])),/gaps in the sound/);
 const elst=find('elst');await assert.rejects(sourceAudio86(patched(elst+20,[0,2])),/several edits/);
 await assert.rejects(sourceAudio86(patched(find('mp4a'),[...'ac-3'].map(c=>c.charCodeAt(0)))),/format ac-3/);
 await assert.rejects(sourceAudio86(new Blob([MONO.slice(0,-40)])),/cannot be placed exactly/);
});
test('W87 long audio is read in blocks and stops on a decoder that loses sound',async()=>{
 const seen=[];let lose=false;
 class Decoder{static async isConfigSupported(){return {supported:true};}constructor(o){this.o=o;}configure(c){this.c=c;}
  decode(chunk){if(lose&&chunk.timestamp>50000)return;const at=Math.round(chunk.timestamp*44100/1e6);seen.push(at/1024);
   this.o.output({sampleRate:44100,numberOfChannels:1,numberOfFrames:1024,timestamp:chunk.timestamp,copyTo:b=>b.fill(.5),close(){}});}
  async flush(){}close(){}}
 class Chunk{constructor(o){Object.assign(this,o);}}
 const source={id:'a'},segments=[{clip:{start:.05,end:.15,volume:.5,source},speed:1,projectStart:0,projectEnd:.1}],plan={duration:.1,fps:30,segments};
 const a=await longAudio86(plan,()=>new Blob([MONO]),{Decoder,Chunk});assert.equal(a.length,4800);
 const [left,right]=await a.read(1000,1024);assert.ok(left.every(x=>Math.abs(x-.25)<1e-4));assert.deepEqual(left,right);assert.deepEqual(seen,[0,1,2,3,4,5,6,7,8,9,10,11]);
 lose=true;const b=await longAudio86(plan,()=>new Blob([MONO]),{Decoder,Chunk});await assert.rejects(b.read(1000,1024),/missing decoder output/);
 await assert.rejects(longAudio86({...plan,segments:[{...segments[0],speed:9}]},()=>new Blob([MONO]),{Decoder,Chunk}),/Unsupported clip speed/);
});
test('W87 disk packets keep only sizes in memory, and the file must match them',async()=>{
 const plan={stream54:true,width:320,height:180,fps:30,duration:90,videoBitrate:1e6,segments:[{clip:{start:0,end:90},speed:1,projectStart:0,projectEnd:90}]};
 const written=[];let ready=null;
 const sink={pendingChunks:0,tail:Promise.resolve(),append:b=>{written.push(b);},finish:async()=>new Blob(ready?written.slice(0,-1):written)};
 class Encoder{static async isConfigSupported(c){return {supported:c.codec==='vp8'};}constructor(o){this.o=o;this.encodeQueueSize=0;}configure(){}
  encode(f,{keyFrame}){const d=new Uint8Array(10);d[0]=keyFrame?0:1;this.o.output({timestamp:f.timestamp,type:keyFrame?'key':'delta',byteLength:10,copyTo:x=>x.set(d)});}async flush(){}close(){}}
 class Frame{constructor(_,o){Object.assign(this,o);}close(){}}
 const run=(p,s)=>encodeOffline52(p,{format:'webm',draw:async()=>({}),Encoder,Frame,sink:s});
 const r=await run(plan,sink);assert.equal(r.duration,90);assert.equal(written.length,2700);assert.ok(r.blob.size>27000);
 // The same packets held in memory must give the same file, byte for byte.
 const packets=await Promise.all(written.map(async(b,i)=>({timestamp:Math.round(i*1e6/30),key:i===0,data:new Uint8Array(await b.arrayBuffer())})));
 const whole=muxVideo52(plan,packets,{format:'webm',codec:'vp8'});assert.deepEqual(Buffer.from(await r.blob.arrayBuffer()),Buffer.from(await whole.arrayBuffer()));
 ready=true;written.length=0;await assert.rejects(run(plan,sink),/Incomplete disk export/);
 await assert.rejects(run(plan,null),/Invalid disk-backed render plan/);
 await assert.rejects(run({...plan,stream54:undefined},null),/Invalid offline render plan/,'other engines keep the 60-second limit');
});
test('W88 changed speed keeps pitch and level, adds no clicks and never drifts',async()=>{
 const R=48000,N=R*20,wave=Float32Array.from({length:N},(_,i)=>(i>=18*R?.4:.04)*Math.sin(2*Math.PI*440*i/R)),pull=async(at,n)=>{const o=Float32Array.from({length:n},(_,i)=>wave[at+i]??0);return [o,o];};
 for(const speed of [.5,.75,1.25,1.5,2]){
  const read=stretch88(pull,N,speed),count=Math.round(N/speed),y=new Float32Array(count);
  for(let i=0;i<count;i+=1024){const k=Math.min(1024,count-i);y.set((await read(i,k))[0],i);}
  let cycles=0,step=0,onset=0;for(let i=1;i<count;i++){if(y[i-1]<=0&&y[i]>0)cycles++;step=Math.max(step,Math.abs(y[i]-y[i-1]));if(!onset&&Math.abs(y[i])>.2)onset=i/R;}
  assert.ok(Math.abs(cycles/(count/R)-440)<2,speed+' pitch '+cycles/(count/R));assert.ok(step<.027,speed+' click '+step);
  assert.ok(Math.abs(onset-18/speed)<.04,speed+' event '+onset);assert.ok(Math.abs(y[1])>0&&Math.abs(y[27])>.03,'no fade at the clip start');
  // The encoder may read the same mix twice; the result must be identical.
  assert.deepEqual((await read(0,1024))[0],y.slice(0,1024));
 }
});
test('W88 joins between speeds are exact, silent clips stay silent, and a cancel stops at once',async()=>{
 const abort=new AbortController();let decoded=0,stopAt=Infinity;
 class Decoder{static async isConfigSupported(){return {supported:true};}constructor(o){this.o=o;}configure(){}
  decode(chunk){decoded++;if(decoded===stopAt)abort.abort();this.o.output({sampleRate:44100,numberOfChannels:1,numberOfFrames:1024,timestamp:chunk.timestamp,copyTo:b=>b.fill(.5),close(){}});}
  async flush(){}close(){}}
 class Chunk{constructor(o){Object.assign(this,o);}}
 const source={id:'a'},make=list=>{let t=0;const segments=list.map(([start,end,speed,volume])=>{const d=(end-start)/speed,s={clip:{start,end,volume,source},speed,projectStart:t,projectEnd:t+d};t+=d;return s;});return {duration:t,fps:30,segments};};
 const plan=make([[.02,.12,.5,1],[.12,.22,1,0],[.02,.22,2,.5]]),reader=await longAudio86(plan,()=>new Blob([MONO]),{Decoder,Chunk}); // 0.2 + 0.1 + 0.1 s
 assert.equal(reader.length,19200);const y=new Float32Array(19200);for(let i=0;i<19200;i+=960)y.set((await reader.read(i,960))[0],i);
 const flat=(a,b,v)=>assert.ok(y.slice(a,b).every(x=>Math.abs(x-v)<1e-3),'level '+v+' from '+a+' to '+b);
 // Constant sound: any gap, overlap or fade at a join would show in the level.
 flat(0,9600,.5);flat(9600,14400,0);flat(14400,19200,.25);
 decoded=0;const muted=await longAudio86(make([[0,.2,.5,0]]),()=>new Blob([MONO]),{Decoder,Chunk});assert.ok((await muted.read(0,960))[0].every(x=>x===0));assert.equal(decoded,0,'a muted clip is never decoded');
 stopAt=3;const stopped=await longAudio86(make([[0,.2,2,1]]),()=>new Blob([MONO]),{Decoder,Chunk,signal:abort.signal});await assert.rejects(stopped.read(0,960),{name:'AbortError'});
});
