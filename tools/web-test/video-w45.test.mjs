import test from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../../web/video-editor-core.mjs';
import {sparseBlockFlow,analyzeEffectsSamples} from '../../web/video-auto-edit.mjs';
import * as draft from '../../web/video-draft.mjs';
import {VIDEO_DRAFT_FINGERPRINT_ALGORITHM as alg} from '../../web/video-draft-fingerprint.mjs';
const src={id:'s',name:'video.mp4',duration:6,width:640,height:360,size:1000,type:'video/mp4'};
const p1=()=>m.addClip(m.newProject(),src,'c');
const mask={...m.EFFECTS42_DEFAULT_MASK,mode:'cutout'};
const hex=(w,h,fn)=>Array.from({length:w*h},(_,i)=>fn(i%w,Math.floor(i/w))?'ff':'00').join('');
test('forward/backward checked sparse block flow tracks translation and rejects lost texture',()=>{
 const w=64,h=40,a=new Float32Array(w*h),b=new Float32Array(w*h);
 for(let y=8;y<32;y++)for(let x=12;x<36;x++){const z=((x*37+y*97+x*y*13)%253)/253;a[y*w+x]=z;b[(y+2)*w+x+3]=z;}
 const hit=sparseBlockFlow(a,b,w,h,24,20,8,8);assert.ok(hit);assert.deepEqual([hit.dx,hit.dy],[3,2]);
 assert.equal(sparseBlockFlow(a,new Float32Array(w*h),w,h,24,20,8,8),null);
 const frame=(v,time)=>({time,width:w,height:h,pixels:Uint8ClampedArray.from({length:w*h*4},(_,i)=>i%4===3?255:Math.round(v[Math.floor(i/4)]*255))});
 const result=analyzeEffectsSamples(p1().clips[0],[frame(a,.5),frame(b,1)],{mode:'flow',seed:{x:24.5/w,y:20.5/h,width:.25,height:.4}});
 assert.ok(result.observed>=2);assert.ok(result.points.at(-1).x>result.points[0].x);
});
test('temporal clean plate reconstructs pixels uncovered by a moving mask and leaves never-seen cells transparent',()=>{
 const w=8,h=4,first=(x,y)=>x<4||y===3,second=(x,y)=>x>=4||y===3;
 const matte={width:w,height:h,method:'imported',frames:[{time:0,alpha:hex(w,h,first)},{time:1,alpha:hex(w,h,second)}]};
 const sample=(time,fn)=>({time,width:w,height:h,pixels:Uint8ClampedArray.from({length:w*h*4},(_,j)=>{const i=Math.floor(j/4),v=fn(i%w,Math.floor(i/w))?[255,0,0,255]:[20,180,40,255];return v[j%4];})});
 const plate=m.buildTemporalPlate([sample(0,first),sample(1,second)],matte);
 assert.equal(plate.coverage,.75);assert.deepEqual([...plate.pixels.slice(0,4)],[20,180,40,255]);assert.equal(plate.pixels.at(-1),0);
});
test('reference plate binding persists, is excluded from normal overlays, and deletion clears reference',()=>{
 const image={id:'plate',name:'plate.png',type:'image/png',size:512,duration:0,width:192,height:108};
 const matte={width:8,height:4,method:'imported',frames:[{time:0,alpha:'ff'.repeat(32)}]};
 let p=m.addVisualLayer(p1(),'c',image,'layer');
 p=m.setClipTools(p,'c',{mask,cutout:matte,repair:{strength:.8,plateId:'layer'}});
 assert.equal(m.trackedEffectsClip(p.clips[0],1,640,360,640,360).visualLayers.length,0);
 assert.equal(JSON.parse(draft.serializeVideoDraft(p)).version,30);assert.deepEqual(draft.parseVideoDraft(draft.serializeVideoDraft(p)).project,p);
 const removed=m.removeVisualLayer(p,'c','layer');assert.deepEqual(removed.clips[0].effects42.repair,{strength:.8});assert.equal(removed.clips[0].visualLayers,undefined);
 assert.throws(()=>m.setClipTools(p,'c',{repair:{strength:1,plateId:'missing'}}));
});
test('enhancement alone selects new draft versions and enlarges export/fit without exceeding cap',()=>{
 const enhance={denoise:.4,sharpen:.3,upscale:true};
 const p=m.setClipTools(p1(),'c',{enhance});
 const plan=m.exportPlan(p);assert.equal(plan.width,1280);assert.equal(plan.height,720);assert.equal(m.originalCopyPlan(p),null);
 assert.deepEqual(m.effectFrameGeometry(p.clips[0],1,640,360,1280,720).fit,{left:0,top:0,width:1280,height:720});
 const raw=draft.serializeVideoDraft(p);assert.equal(JSON.parse(raw).version,30);assert.deepEqual(draft.parseVideoDraft(raw).project,p);assert.throws(()=>draft.parseVideoDraft(JSON.stringify({...JSON.parse(raw),version:28})));
 const verified=draft.serializeVerifiedVideoDraft(p,[{sourceId:'s',fingerprint:alg+':'+ 'a'.repeat(64)}]);assert.equal(JSON.parse(verified).version,31);assert.deepEqual(draft.parsePortableVideoDraft(verified).project,p);
 const compact=m.optimizeExportPlan(p,plan,'compact');assert.equal(compact.width,640);
 assert.equal(m.setClipTools(p,'c',{enhance:null}).clips[0].effects42,undefined);
});
test('spatial enhancement adjusts RGB but preserves alpha and strong edges under denoise',()=>{
 const w=3,h=3,a=new Uint8ClampedArray(w*h*4);
 for(let i=0;i<w*h;i++)a.set([i===4?115:100,0,i%3===0?255:0,123],i*4);
 const original=a.slice();m.enhanceVideoPixels(a,w,h,{denoise:1,sharpen:0});assert.ok(a[16]<115&&a[16]>100);
 assert.equal(a[2],255);assert.ok(a.every((v,i)=>i%4!==3||v===123));
 assert.deepEqual(m.enhanceVideoPixels(original.slice(),w,h,{denoise:0,sharpen:0}),original);
});
