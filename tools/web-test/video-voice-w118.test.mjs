// W118: a recording is laid beside the video. Waiting times of the preview are
// taken out in the pauses of the speaker, never in the middle of a word.
import test from 'node:test';
import assert from 'node:assert/strict';
import {placeVoice118,wav118,voiceProblem118,voiceHere118} from '../../web/video-voice.mjs';
const rate=16000;
// The video plays from 2 s; after 3 s of it the preview waits for .4 s.
function take({words,wait=.4,jitter=0}){
 const pcm=new Int16Array(rate*8),lag=p=>.5+(p>=5?wait:0),marks=[];for(let i=0;i<pcm.length;i++)pcm[i]=Math.round(20*Math.sin(i*1.7));
 for(let p=2;p<8;p+=.05)marks.push({at:p-2+lag(p),project:p+(jitter?((p*1000)%7-3)/1000*jitter:0)});
 for(const [p,seconds] of words){const a=Math.round((p-2+lag(p))*rate);for(let i=0;i<seconds*rate;i++)pcm[a+i]=9000*Math.sin(i*.4);}
 return {pcm,rate,marks,latency:0};
}
function heard(pcm){const l=[];let on=false,gap=0;for(let b=0;b+80<=pcm.length;b+=80){let top=0;for(let i=b;i<b+80;i++)top=Math.max(top,Math.abs(pcm[i]));if(top>3000){if(!on)l.push([2+b/rate,0]);on=true;gap=0;l.at(-1)[1]=(b+80)/rate+2-l.at(-1)[0];}else if(on&&++gap>4)on=false;}return l;}
test('W118 words stay beside their pictures after a waiting time',()=>{
 const words=[[2.5,.4],[4,.3],[6,.5],[7,.3]],r=placeVoice118(take({words,jitter:1}),2,8),l=heard(r.pcm);
 assert.equal(r.pcm.length,6*rate);assert.equal(l.length,4,JSON.stringify(l));for(const [k,[p,s]] of words.entries()){assert.ok(Math.abs(l[k][0]-p)<=.035,p+' at '+l[k][0]);assert.ok(Math.abs(l[k][1]-s)<=.02,'length '+l[k][1]);}
});
test('W118 a word that runs through the waiting time is kept whole',()=>{
 const t=take({words:[[4.8,.9],[6.5,.3]]}),r=placeVoice118(t,2,8),l=heard(r.pcm);
 assert.equal(l.length,2);assert.ok(Math.abs(l[0][1]-.9)<=.02,'whole: '+l[0][1]);assert.ok(Math.abs(l[1][0]-6.5)<=.035,'the next one is in place again');
});
test('W118 the delay of the microphone is taken off, and nothing recorded is an error',()=>{
 const t=take({words:[[3,.3]],wait:0});assert.ok(Math.abs(heard(placeVoice118({...t,latency:.1},2,8).pcm)[0][0]-2.9)<=.02);
 assert.throws(()=>placeVoice118({...t,marks:[]},2,8),/Nothing was recorded/);assert.throws(()=>placeVoice118(t,2,2),/Nothing/);
});
test('W118 the file is a plain WAV and refusals are explained',async()=>{
 const b=wav118(new Int16Array([1,-2,3]),48000),v=new DataView(await b.arrayBuffer());assert.equal(b.type,'audio/wav');assert.equal(v.byteLength,50);assert.equal(v.getUint32(24,true),48000);assert.equal(v.getInt16(46,true),-2);
 assert.match(voiceProblem118({name:'NotAllowedError'}),/not allowed/);assert.match(voiceProblem118({name:'NotFoundError'}),/No microphone/);assert.equal(voiceHere118(),false);
});
