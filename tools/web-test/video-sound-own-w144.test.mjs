// W144: a phone whose own AAC encoder cannot be trusted still gets its sound.
import {test} from 'node:test';import assert from 'node:assert/strict';
import {encodeSound144,loudness92} from '../../web/video-offline-export.mjs';
const plan={duration:2,fps:30,audioBitrate:128000},pcm={sampleRate:48000,numberOfChannels:2,length:96000,read:async(at,n)=>{const a=Float32Array.from({length:n},(_,i)=>.3*Math.sin((at+i)*.05));return [a,a];}};
class Encoder{static async isConfigSupported(){return {supported:true};}}
const go=(encode,more={})=>{const seen=[],meter=loudness92();return encodeSound144(plan,pcm,{format:'mp4',meter,Encoder,encode:async(p,...a)=>{seen.push(p.duration);return encode(p,...a);},verify:async a=>{seen.push(a.own99?'own checked':'checked');},onOwn:e=>seen.push(e.message),...more}).then(audio=>({audio,seen}));};
test('an encoder whose delay cannot be measured is found in the first second, and the own one takes over',async()=>{
 const {audio,seen}=await go(async()=>{throw Error('AAC encoder delay could not be measured reliably.');});
 assert.deepEqual(seen,[1,'AAC encoder delay could not be measured reliably.','own checked']);assert.equal(audio.own99,true);assert.equal(audio.priming,1024);assert.ok(audio.packets.length>=Math.ceil((96000+1024)/1024));
});
test('a good encoder is used as before; one that fails later, or whose sound does not pass, is replaced whole',async()=>{
 const good=await go(async()=>({packets:[1]}));assert.deepEqual(good.seen,[1,2,'checked']);assert.equal(good.audio.own99,undefined);
 const late=await go(async p=>{if(p.duration>1)throw Error('late');return {};});assert.deepEqual(late.seen,[1,2,'late','own checked']);
 const quiet=await go(async()=>({}),{verify:async a=>{if(!a.own99)throw Error('too quiet');}});assert.equal(quiet.audio.own99,true);
});
test('the own sound must pass too, a cancel stays a cancel, and WebM is never replaced',async()=>{
 await assert.rejects(go(async()=>{throw Error('no');},{verify:async()=>{throw Error('not proven');}}),/not proven/);
 const c=new AbortController();await assert.rejects(go(async()=>{c.abort();throw new DOMException('x','AbortError');},{signal:c.signal}),{name:'AbortError'});
 await assert.rejects(go(async()=>{throw Error('opus');},{format:'webm'}),/opus/);
});
