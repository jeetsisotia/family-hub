import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import * as m from '../../web/video-editor-core.mjs';
import * as draft from '../../web/video-draft.mjs';
import {VIDEO_DRAFT_FINGERPRINT_ALGORITHM as alg} from '../../web/video-draft-fingerprint.mjs';
const src={id:'s',name:'video.mp4',duration:6,width:640,height:360,size:1000,type:'video/mp4'};
const p1=()=>m.addClip(m.newProject(),src,'c');
const restore={...m.MOTION_RESTORE_DEFAULT,blur:.5,angle:45,rolling:.08,denoise:.4,chroma:.25};
test('W46 restoration-only draft v32/v33 is immutable and old readers reject new fields',()=>{
 const p=m.setClipTools(p1(),'c',{motionRestore:restore});const c=p.clips[0];
 assert.ok(Object.isFrozen(c.effects42.motionRestore));assert.deepEqual(m.exportPlan(p).clip.effects42,c.effects42);assert.equal(m.originalCopyPlan(p),null);
 const json=draft.serializeVideoDraft(p);assert.equal(JSON.parse(json).version,32);assert.deepEqual(draft.parseVideoDraft(json).project,p);assert.throws(()=>draft.parseVideoDraft(JSON.stringify({...JSON.parse(json),version:30})));
 const verified=draft.serializeVerifiedVideoDraft(p,[{sourceId:'s',fingerprint:alg+':'+ 'a'.repeat(64)}]);assert.equal(JSON.parse(verified).version,33);assert.deepEqual(draft.parsePortableVideoDraft(verified).project,p);
 assert.throws(()=>m.setClipTools(p,'c',{motionRestore:{...restore,rolling:.5}}));
 assert.throws(()=>m.setClipTools(p,'c',{motionRestore:{...restore,followTrack:'true'}}));
 assert.equal(m.setClipTools(p,'c',{motionRestore:null}).clips[0].effects42,undefined);
});
test('rolling correction preserves fit center and aligns tracked overlays and masks',()=>{
 const fit={left:0,top:0,width:640,height:360};
 const p=m.rollingFramePoint(fit,{x:320,y:90},.08);assert.deepEqual(p,{x:307.2,y:90});
 // Horizontal zoom compensates shear at the top/bottom corners.
 for(const y of [0,360]){assert.ok(m.rollingFramePoint(fit,{x:0,y},.08).x<=1e-9);assert.ok(m.rollingFramePoint(fit,{x:640,y},.08).x>=640-1e-9);}
 const mask={...m.EFFECTS42_DEFAULT_MASK,mode:'rect'};
 const c=m.setClipTools(p1(),'c',{mask,track:{points:[{time:0,x:.5,y:.25},{time:6,x:.5,y:.25}],mask:true,textId:null,layerId:null},motionRestore:restore}).clips[0];
 assert.equal(m.effectTrackPoint(c,2,640,360,640,360).x,p.x/640);
 assert.equal(m.effectMaskRect(c,2,640,360,640,360).x,p.x/640);
});
test('motion blur follows selected angle or a source-time tracked trajectory',()=>{
 const c=m.setClipTools(p1(),'c',{motionRestore:{...restore,angle:90}}).clips[0],v=m.motionRestoreVector(c,2,640,360);
 assert.ok(Math.abs(v.x)<1e-6&&v.y>0);
 const mask={...m.EFFECTS42_DEFAULT_MASK,mode:'rect'},p=m.setClipTools(p1(),'c',{mask,track:{points:[{time:0,x:.1,y:.5},{time:6,x:.9,y:.5}],mask:true,textId:null,layerId:null},motionRestore:{...restore,followTrack:true}});
 const t=m.motionRestoreVector(p.clips[0],3,640,360);assert.ok(t.x>0&&Math.abs(t.y)<1e-6);
 assert.deepEqual(m.motionRestoreVector(m.setClipTools(p,'c',{track:null}).clips[0],3,640,360),{x:0,y:0});
});
test('edge-aware luma and chroma denoise preserves alpha and directional blur spreads a line',()=>{
 const w=9,h=5,a=new Uint8ClampedArray(w*h*4);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){const val=x<4?50:200;a.set([val,val,val,123],4*(y*w+x));}
 const J=(2*w+2)*4;a.set([85,40,50],J);
 const before=a.slice();m.restoreMotionPixels(a,w,h,{denoise:1,chroma:1},{x:0,y:0});assert.ok(a[J]<before[J]);assert.ok(Math.abs(a[J]-a[J+1])<Math.abs(before[J]-before[J+1]));assert.equal(a[4*(2*w+4)],200);assert.ok(a.every((v,i)=>i%4!==3||v===123));
 const line=new Uint8ClampedArray(w*h*4);for(let y=0;y<h;y++)line.set([255,255,255,255],(y*w+4)*4);
 m.restoreMotionPixels(line,w,h,{denoise:0,chroma:0},{x:2,y:0});assert.ok(line[(2*w+3)*4]>0);assert.ok(line[(2*w+4)*4]<255);
});
test('preview cap is adaptive without reducing export size',()=>{
 const p=p1();assert.equal(m.restorationPreviewEdge(p),960);
 const enhanced=m.setClipTools(p,'c',{enhance:{denoise:.1,sharpen:0,upscale:true}});assert.equal(m.restorationPreviewEdge(enhanced),720);
 const motion=m.setClipTools(enhanced,'c',{motionRestore:restore});assert.equal(m.restorationPreviewEdge(motion),480);assert.equal(m.exportPlan(motion).width,1280);
 const rolling=m.setClipTools(p,'c',{motionRestore:{...m.MOTION_RESTORE_DEFAULT,rolling:.1}});assert.equal(m.restorationPreviewEdge(rolling),960);
});
test('foreground renderer performs one read/write with tone, W45 enhancement and W46 restoration',async()=>{
 const script=await readFile(new URL('../../web/video-studio.mjs',import.meta.url),'utf8'),code=script.slice(script.indexOf('function drawRollingImage('),script.indexOf('function alphaCanvas('));
 let reads=0,writes=0,draws=0,transforms=0;const canvasCtx={save(){},restore(){},beginPath(){},rect(){},clip(){},translate(){},transform(){transforms++;},drawImage(){draws++;},getImageData(x,y,w,h){reads++;return {data:new Uint8ClampedArray(w*h*4)};},putImageData(){writes++;}};
 const p=m.setClipTools(m.editClip(p1(),'c',{grade:{exposure:10}}),'c',{motionRestore:restore,enhance:{denoise:.2,sharpen:.2,upscale:false}});
 const context={editorCore:m,canColour:true,canTone:true,BASIC_KEYS:m.BASIC_KEYS,TONE_KEYS:m.TONE_KEYS,gradeFilter:m.gradeFilter,applyTone:m.applyTone};
 const fn=runInNewContext(code+';drawEffectForeground',context);fn(canvasCtx,{currentTime:2,videoWidth:640,videoHeight:360},p.clips[0],64,36);
 assert.equal(reads,1);assert.equal(writes,1);assert.equal(draws,1);assert.equal(transforms,1);
});
