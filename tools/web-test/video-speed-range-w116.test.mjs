// W116: 0.25x to 4x. Sound stays within one picture of its place and keeps its
// length and pitch, wherever it starts; the speeds of before are unchanged.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../../web/video-editor-core.mjs';
import {analyzeClipFrames} from '../../web/video-auto-edit.mjs';
import {stretch88} from '../../web/video-offline-export.mjs';
const R=48000,starts=Array.from({length:8},(_,k)=>.31+k*.4537),length=R*4;
const level=(p,hz,at)=>{let r=0,i=0;for(let n=0;n<480;n++){const a=2*Math.PI*hz*n/R;r+=p[at+n]*Math.cos(a);i+=p[at+n]*Math.sin(a);}return 2*Math.hypot(r,i)/480;};
async function played(speed,hz){
 const y=new Float32Array(length);for(const a of starts)for(let i=0;i<R*.15;i++)y[Math.round(a*R)+i]=.6*Math.sin(2*Math.PI*hz*i/R);
 const read=stretch88(async(from,n)=>{const o=new Float32Array(n);for(let i=0;i<n;i++)o[i]=y[from+i]??0;return [o,o];},length,speed),out=new Float32Array(Math.round(length/speed));
 for(let at=0;at<out.length;at+=R)out.set((await read(at,Math.min(R,out.length-at)))[0],at);return out;
}
for(const speed of [.25,.5,2,3,4])test('W116 '+speed+'x: sound in place, at its length and pitch',async()=>{
 for(const hz of [300,1000,3000]){const out=await played(speed,hz);
  for(const a of starts){let first=-1,last=-1;for(let q=Math.max(0,Math.round((a-.1)/speed*R));q<Math.min(out.length-480,(a+.25)/speed*R);q+=96)if(level(out,hz,q)>.3){if(first<0)first=q;last=q;}
   assert.ok(first>=0,hz+' Hz is heard');const late=(first+240)/R-a/speed,end=(last+240)/R-(a+.15)/speed;
   assert.ok(Math.abs(late)<=1/30,'starts '+(late*1000).toFixed(0)+' ms off');assert.ok(Math.abs(end)<=1/30,'ends '+(end*1000).toFixed(0)+' ms off');}
 }
});
test('W116 the new speeds work for clips, detached sound and Auto Edit',()=>{
 const source={id:'v',name:'v.mp4',type:'video/mp4',size:9e6,duration:12,width:1280,height:720},p=m.addClip(m.newProject(),source,'c');
 for(const speed of [.25,3,4]){
  const q=m.editClip(p,'c',{speed});assert.equal(m.buildTimeline(q).duration,12/speed);assert.equal(m.steadySpeedExportPlan90(q).exactOnly92,true);
  const s=m.detachClipAudio(q,'c','t');assert.equal(m.audioTrackDuration(s.audioTracks[0]),12/speed,'its detached sound follows');
  assert.equal(analyzeClipFrames(q.clips[0],[0,6,12].map(time=>({time,width:2,height:2,pixels:new Uint8ClampedArray(16).fill(255)}))).speed??speed,speed);
 }
 for(const speed of [.2,2.5,5])assert.throws(()=>m.editClip(p,'c',{speed}),/Invalid clip speed/);
});
