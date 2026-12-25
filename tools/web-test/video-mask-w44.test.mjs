import test from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../../web/video-editor-core.mjs';
import * as draft from '../../web/video-draft.mjs';
import {VIDEO_DRAFT_FINGERPRINT_ALGORITHM as alg} from '../../web/video-draft-fingerprint.mjs';
const src={id:'s',name:'video.mp4',duration:6,width:640,height:360,size:1000,type:'video/mp4'};
const p1=()=>m.addClip(m.newProject(),src,'c');
const mask={...m.EFFECTS42_DEFAULT_MASK,mode:'cutout'};
const alpha=(w,h,fn)=>Array.from({length:w*h},(_,i)=>fn(i%w,Math.floor(i/w))?'ff':'00').join('');
const matte={width:16,height:8,method:'imported',frames:[{time:0,alpha:alpha(16,8,(x,y)=>x>=2&&x<5&&y>=2&&y<6)},{time:6,alpha:alpha(16,8,(x,y)=>x>=6&&x<9&&y>=2&&y<6)}]};
const project=()=>m.setClipTools(p1(),'c',{mask,cutout:matte});
test('W44 motion-aligned alpha follows translated subject rather than crossfading ghosts',()=>{
 const old=m.matteAt(matte,3),motion=m.matteAt(matte,3,{mode:'motion'}),nearest=m.matteAt(matte,3,{mode:'nearest'});
 assert.equal(old[3*16+5],0);assert.equal(motion[3*16+5],255);assert.equal(motion[3*16+2],0);assert.equal(nearest[3*16+7],255);
 const empty={...matte,frames:[matte.frames[0],{time:6,alpha:'00'.repeat(128)}]};
 assert.ok(m.matteAt(empty,4,{mode:'motion'}).every(a=>a===0));
});
test('128-edge matte imports v2 with strict bounds; new persistence is versioned',()=>{
 const c=p1().clips[0],payload={schema:'sarah-subject-matte-v2',width:128,height:72,frames:[{time:0,alpha:'ff'.repeat(128*72)}]};
 const cutout=m.importSubjectMatte(c,JSON.stringify(payload));assert.equal(cutout.width,128);
 assert.throws(()=>m.importSubjectMatte(c,JSON.stringify({...payload,schema:'sarah-subject-matte-v1'})));
 assert.throws(()=>m.importSubjectMatte(c,JSON.stringify({...payload,width:129})));
 assert.throws(()=>m.validateCutout(c,{...cutout,frames:Array.from({length:17},(_,i)=>({time:i/4,alpha:payload.frames[0].alpha}))}));
 const p=m.setClipTools(p1(),'c',{mask,cutout,temporal:{mode:'motion'},repair:{strength:.75}});
 const json=draft.serializeVideoDraft(p);assert.equal(JSON.parse(json).version,28);assert.deepEqual(draft.parseVideoDraft(json).project,p);
 assert.throws(()=>draft.parseVideoDraft(JSON.stringify({...JSON.parse(json),version:26})));
 const verified=draft.serializeVerifiedVideoDraft(p,[{sourceId:'s',fingerprint:alg+':'+ 'a'.repeat(64)}]);assert.equal(JSON.parse(verified).version,29);assert.deepEqual(draft.parsePortableVideoDraft(verified).project,p);
 assert.deepEqual(m.exportPlan(p).clip.effects42,p.clips[0].effects42);assert.equal(m.originalCopyPlan(p),null);
 assert.equal(m.setClipTools(p,'c',{mask:null}).clips[0].effects42,undefined);
 assert.throws(()=>m.setClipTools(p,'c',{background:{...m.EFFECTS42_DEFAULT_BACKGROUND,mode:'color'}}),/Object removal/);
});
test('object repair fills a synthetic hole from known neighbors and preserves surrounding pixels',()=>{
 const w=12,h=8,pixels=new Uint8ClampedArray(w*h*4),a=new Uint8ClampedArray(w*h);
 for(let i=0;i<w*h;i++){const hole=i%w>=4&&i%w<8&&Math.floor(i/w)>=2&&Math.floor(i/w)<6;pixels.set(hole?[255,0,0,255]:[0,180,0,255],4*i);a[i]=hole?255:0;}
 const result=m.inpaintMaskedPixels(pixels,a,w,h);assert.deepEqual([...result.slice(4*(3*w+5),4*(3*w+5)+4)],[0,180,0,255]);
 for(let i=0;i<a.length;i++)if(!a[i])assert.deepEqual(result.slice(i*4,i*4+4),pixels.slice(i*4,i*4+4));
 assert.deepEqual(m.inpaintMaskedPixels(pixels,a,w,h,0),pixels);assert.deepEqual(m.inpaintMaskedPixels(pixels,a.fill(255),w,h),pixels);
});
test('numeric-only convolution model validates and runs a real CPU forward pass',()=>{
 const model=m.parseMatteModel(JSON.stringify({schema:'sarah-matte-network-v1',layers:[{channels:2,kernel:1,weights:[8,-8,0,-8,8,0],bias:[0,0]},{channels:1,kernel:1,weights:[1,-1],bias:[0]}]}));
 const rgb=new Float32Array(4*4*3);for(let i=0;i<16;i++)rgb.set(i%2?[0,1,0]:[1,0,0],3*i);const a=m.inferMatteNetwork(rgb,4,4,model);assert.ok(a[0]>250&&a[1]<5);
 assert.throws(()=>m.parseMatteModel(JSON.stringify({...model,source:'https://example.com/model.js'})));
 assert.throws(()=>m.parseMatteModel(JSON.stringify({schema:model.schema,layers:[{channels:1,kernel:1,weights:[1,2],bias:[0]}]})));
 assert.throws(()=>m.parseMatteModel(JSON.stringify({schema:model.schema,layers:[{channels:1,kernel:1,weights:[100,2,3],bias:[0]}]})));
});
test('matte correction removes selected frame without corrupting cached decoded alpha',()=>{
 const p=project(),m1=p.clips[0].effects42.cutout,original=m.matteAt(m1,0);original.fill(0);
 assert.ok(m.matteAt(m1,0).some(v=>v===255));
 const edited=m.removeSubjectMatteFrame(p,'c',6);assert.equal(edited.clips[0].effects42.cutout.frames.length,1);
 assert.throws(()=>m.removeSubjectMatteFrame(edited,'c',0));assert.throws(()=>m.removeSubjectMatteFrame(p,'c',.1));
});
