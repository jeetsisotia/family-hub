// A sound encoder is closed only when it holds no more work: WebKit on a Mac
// otherwise reports a failed encoding after a cancel.
import test from 'node:test';
import assert from 'node:assert/strict';
import {closeEncoder93,encodeAudio53} from '../../web/video-offline-export.mjs';
const tick=()=>new Promise(r=>setTimeout(r,0));
test('a busy encoder finishes first, a finished or closed one is closed at once',async()=>{
 const log=[];let finish;const make=(state='configured')=>({state,flush(){log.push('flush');return new Promise((ok,no)=>{finish={ok,no};});},close(){log.push('close');}});
 closeEncoder93(make());await tick();assert.deepEqual(log,['flush']);finish.ok();await tick();assert.deepEqual(log.splice(0),['flush','close']);
 closeEncoder93(make());finish.no(Error('x'));await tick();assert.deepEqual(log.splice(0),['flush','close']);
 closeEncoder93(make(),true);assert.deepEqual(log.splice(0),['close']);closeEncoder93(make('closed'));assert.deepEqual(log.splice(0),['close']);
 closeEncoder93({state:'configured',flush(){throw Error('x');},close(){log.push('close');throw Error('y');}});assert.deepEqual(log,['close']);
});
test('an encoder that never finishes is closed after two seconds',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});let closed=0;closeEncoder93({state:'configured',flush:()=>new Promise(()=>{}),close(){closed++;}});t.mock.timers.tick(1999);assert.equal(closed,0);t.mock.timers.tick(1);assert.equal(closed,1);
});
test('cancelling an encoding answers at once and closes the busy encoder afterwards',async()=>{
 const log=[],stop=new AbortController();let finish;
 class Encoder{static async isConfigSupported(){return {supported:true};}constructor(){this.state='unconfigured';this.encodeQueueSize=0;}configure(){this.state='configured';}
  encode(){log.push('encode');if(log.length===4)stop.abort();}flush(){log.push('flush');return new Promise(r=>{finish=r;});}close(){log.push('close');this.state='closed';}}
 class Data{close(){}}
 const pcm={numberOfChannels:2,sampleRate:48000,length:48000,getChannelData:()=>new Float32Array(48000)};
 await assert.rejects(encodeAudio53({duration:1,fps:30,audioBitrate:128000},pcm,{format:'mp4',signal:stop.signal,Encoder,Data}),e=>e.name==='AbortError');
 assert.deepEqual(log,['encode','encode','encode','encode','flush']);finish();await tick();assert.equal(log.at(-1),'close');
});
