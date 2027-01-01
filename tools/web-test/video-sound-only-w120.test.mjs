import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as core from '../../web/video-editor-core.mjs';
import {muxSound120} from '../../web/video-offline-export.mjs';
const source=(id,duration=10,size=1000)=>({id,name:id+'.mp4',type:'video/mp4',size,duration,width:640,height:360});
const project=(lengths,change=()=>({}))=>lengths.reduce((p,n,i)=>core.editClip(core.addClip(p,source('s'+i,n),'c'+i),'c'+i,change(i)),core.newProject());
test('only the sound uses the plan of the saved video',()=>{
 const p=project([4,3]);const plan=core.soundOnlyPlan120(p,192000);
 assert.equal(plan.duration,7);assert.equal(plan.audioBitrate,192000);assert.equal(plan.offlineAudio53,true);assert.equal(plan.audioMix.length,2);
 const fast=core.soundOnlyPlan120(project([4,4],i=>i?{speed:2}:{}));assert.equal(fast.duration,6);assert.equal(fast.blockAudio88,true,'a changed speed is read with its pitch kept');
 const long=core.soundOnlyPlan120(project([90,60]));assert.equal(long.stream54,true);assert.equal(long.duration,150);
 const big=core.soundOnlyPlan120(core.addClip(core.newProject(),source('s',10,40e6),'c'));assert.equal(big.blockAudio88,true,'a large phone video is read in blocks');
});
test('what cannot be saved says so',()=>{
 assert.throws(()=>core.soundOnlyPlan120({clips:[]}),/Add a video/);
 assert.throws(()=>core.soundOnlyPlan120(project([4,3],()=>({volume:0}))),/no sound to save/);
 assert.throws(()=>core.soundOnlyPlan120(project([4,3],i=>({volume:0,...(i?{speed:2}:{})}))),/no sound to save/);
 assert.throws(()=>core.soundOnlyPlan120(project([100,90])),/1 second to 3 minutes/);
 assert.throws(()=>core.soundOnlyPlan120(project([4]),1),/quality/);
});
const plan={duration:2,fps:30,audioBitrate:128000},packets=(n,first=-1024)=>Array.from({length:n},(_,i)=>({timestamp:Math.round((first+i*1024)*1e6/48000),data:new Uint8Array([i,1,2])}));
const text=b=>Buffer.from(b).toString('latin1');
test('the file holds one sound track of the exact length and no picture',async()=>{
 const n=Math.ceil((96000+1024)/1024),blob=muxSound120(plan,{description:Uint8Array.of(0x11,0x90),packets:packets(n)}),b=new Uint8Array(await blob.arrayBuffer()),v=new DataView(b.buffer),s=text(b);
 assert.equal(blob.type,'audio/mp4');assert.equal(s.slice(4,12),'ftypM4A ');assert.equal(s.split('trak').length,2);assert.ok(!s.includes('vide')&&!s.includes('avc1'));
 const at=k=>s.indexOf(k)+4;assert.equal(v.getUint32(at('mvhd')+12),48000);assert.equal(v.getUint32(at('mvhd')+16),96000);
 assert.equal(v.getUint32(at('elst')+8),96000);assert.equal(v.getUint32(at('elst')+12),1024);assert.equal(v.getUint32(at('tkhd')+12),1);
 const from=v.getUint32(at('stco')+8);assert.deepEqual([...b.slice(from,from+6)],[0,1,2,1,1,2]);
 assert.throws(()=>muxSound120(plan,{description:Uint8Array.of(0x11,0x90),packets:packets(n-2)}),/exactly/);
});
test('the button is on the export screen and does not touch the edit',async()=>{
 const html=await readFile(new URL('../../web/video-studio.html',import.meta.url),'utf8'),studio=await readFile(new URL('../../web/video-studio.mjs',import.meta.url),'utf8');
 assert.match(html,/id="exportAudio120" type="button">Save only the sound \(M4A\)</);
 const body=studio.slice(studio.indexOf("$('exportAudio120').onclick="),studio.indexOf("$('cancel').onclick=()=>exportAbort"));assert.ok(body.length>500);assert.doesNotMatch(body,/commit\(|fetch\(/);
 for(const step of ['encodeSound144','verifySoundFile120'])assert.ok(body.indexOf(step)>0&&body.indexOf(step)<body.indexOf('showResult('),step+' comes before the file is offered');
});
