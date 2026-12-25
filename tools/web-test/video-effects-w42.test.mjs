import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import * as m from '../../web/video-editor-core.mjs';
import * as analyzer from '../../web/video-auto-edit.mjs';
import * as draft from '../../web/video-draft.mjs';
import {VIDEO_DRAFT_FINGERPRINT_ALGORITHM as algorithm} from '../../web/video-draft-fingerprint.mjs';
const src={id:'s',name:'video.mp4',duration:6,width:640,height:360,size:1000,type:'video/mp4'};
const p1=()=>m.addClip(m.newProject(),src,'c');
const mask={...m.EFFECTS42_DEFAULT_MASK,mode:'ellipse'};
const bg={...m.EFFECTS42_DEFAULT_BACKGROUND,mode:'color',color:'#ff00ff'};
const pts=[{time:0,x:.25,y:.5},{time:6,x:.75,y:.5}];
const text={id:'q',kind:'title',start:0,end:6,text:'Track',style:{...m.TEXT_DEFAULT_STYLE}};
const image={id:'image',name:'background.png',type:'image/png',size:1000,duration:0,width:320,height:180};
test('validated W42 clip effects are independent and preserved in export plans',()=>{
 let p=m.setClipTools(p1(),'c',{mask,background:bg,track:{points:pts,textId:null,layerId:null,mask:true},stabilize:[{time:0,dx:.01,dy:-.02}]});
 const c=p.clips[0];assert.ok(Object.isFrozen(c.effects42.track.points[0]));assert.deepEqual(m.exportPlan(p).clip.effects42,c.effects42);assert.equal(m.originalCopyPlan(p),null);
 assert.throws(()=>m.setClipTools(p,'c',{mask:{...mask,width:0}}));assert.throws(()=>m.setClipTools(p,'c',{stabilize:[{time:0,dx:.5,dy:0}]}));
 assert.throws(()=>m.setClipTools(p,'c',{track:{points:[pts[1],pts[0]],textId:null,layerId:null,mask:true}}));
 p=m.setClipTools(p,'c',{mask:null});assert.equal(p.clips[0].effects42.track,undefined);assert.ok(p.clips[0].effects42.background);
 assert.throws(()=>m.editClip(p,'c',{advancedGrade:{[m.ADVANCED_GRADE_KEYS[0]]:10}}),/W42 effects/);
});
test('tracking maps source positions through crop and stabilization to text, layers and mask',()=>{
 let p=m.setTextCue(p1(),'c',text);p=m.addVisualLayer(p,'c',image,'layer');p=m.setProjectAspect(p,'9:16');p=m.setSmartReframe(p,'c',[{time:0,x:.5,y:.5}]);
 p=m.setClipTools(p,'c',{mask,track:{points:pts,textId:'q',layerId:'layer',mask:true},stabilize:[{time:0,dx:.01,dy:0}]});
 const c=p.clips[0],geometry=m.effectFrameGeometry(c,3,640,360,360,640),point=m.effectTrackPoint(c,3,640,360,360,640),shown=m.trackedEffectsClip(c,3,640,360,360,640);
 assert.ok(geometry.crop.width<360*9/16);assert.deepEqual(geometry.fit,{left:0,top:0,width:360,height:640});assert.ok(point.x<.5);
 assert.deepEqual(shown.textCues[0].placement,point);assert.equal(shown.visualLayers[0].x,point.x);assert.equal(m.effectMaskRect(c,3,640,360,360,640).x,point.x);
 assert.equal(p.clips[0].textCues[0].placement,undefined);
});
test('still layer background is not drawn a second time and removal clears only its binding',()=>{
 let p=m.addVisualLayer(p1(),'c',image,'layer');p=m.setClipTools(p,'c',{mask,background:{...m.EFFECTS42_DEFAULT_BACKGROUND,mode:'image',layerId:'layer'}});
 assert.equal(m.trackedEffectsClip(p.clips[0],1,640,360,640,360).visualLayers.length,0);
 p=m.removeVisualLayer(p,'c','layer');assert.equal(p.clips[0].effects42.background,undefined);assert.deepEqual(p.clips[0].effects42.mask,mask);
});
test('chroma key CPU fallback preserves non-key RGB and performs smooth alpha falloff',()=>{
 const pixels=new Uint8ClampedArray([0,255,0,255,255,0,0,255,0,180,0,128,1,2,3,0]);
 const result=m.chromaKeyPixels(pixels,'#00ff00',.1,.2);assert.equal(result,pixels);assert.equal(pixels[3],0);assert.equal(pixels[7],255);assert.ok(pixels[11]>0&&pixels[11]<128);assert.equal(pixels[15],0);
 assert.deepEqual([...pixels.slice(4,7)],[255,0,0]);assert.throws(()=>m.chromaKeyPixels(pixels,'green',.1,.2));
});
test('W42 effects draft v24/v25 roundtrip and older versions reject effects',()=>{
 const p=m.setClipTools(p1(),'c',{mask,background:bg,stabilize:[{time:0,dx:0,dy:0}]});
 const manifest=draft.serializeVideoDraft(p),raw=JSON.parse(manifest);assert.equal(raw.version,24);assert.deepEqual(draft.parseVideoDraft(manifest).project,p);
 assert.throws(()=>draft.parseVideoDraft(JSON.stringify({...raw,version:22})));
 const verified=draft.serializeVerifiedVideoDraft(p,[{sourceId:'s',fingerprint:algorithm+':'+ 'a'.repeat(64)}]);assert.equal(JSON.parse(verified).version,25);assert.deepEqual(draft.parsePortableVideoDraft(verified).project,p);
});
function sample(time,dx=0,dy=0,faces){
 const width=64,height=40,pixels=new Uint8ClampedArray(width*height*4);
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){const i=(y*width+x)*4,z=x-dx,j=y-dy;const bright=z>=14&&z<30&&j>=12&&j<28?((z+j)%5<2?240:140):25;pixels.set([bright,bright,bright,255],i);}
 return {time,width,height,pixels,...(faces?{faces}:{})};
}
test('template matches follow a shifting textured region; face boxes use nearest region, not identity',()=>{
 const c=p1().clips[0],samples=[sample(.25,0),sample(.75,3),sample(1.25,6),sample(1.75,9)];
 const object=analyzer.analyzeEffectsSamples(c,samples,{mode:'object',seed:{x:.35,y:.5,width:.28,height:.4}});
 assert.ok(object.observed>=3);assert.ok(object.points.at(-1).x>object.points[0].x+.08);
 assert.ok(object.stabilize.every(p=>Math.abs(p.dx)<=.05&&Math.abs(p.dy)<=.05));
 const f=[sample(.25,0,0,[{x:.2,y:.5},{x:.8,y:.5}]),sample(.75,0,0,[{x:.3,y:.5},{x:.85,y:.5}]),sample(1.25,0,0,[])];
 const face=analyzer.analyzeEffectsSamples(c,f,{mode:'face',seed:{x:.2,y:.5,width:.25,height:.25}});assert.equal(face.observed,2);assert.equal(face.points.at(-1).x,.3);
 const absent=analyzer.analyzeEffectsSamples(c,samples,{mode:'face'});assert.equal(absent.points.length,0);assert.ok(absent.stabilize.length);
});
test('shared chroma renderer falls back to CPU when WebGL is unavailable',async()=>{
 const s=await readFile(new URL('../../web/video-studio.mjs',import.meta.url),'utf8');
 const code=s.slice(s.indexOf('let effectsScratch='),s.indexOf('function coverImage('));
 const pixels=new Uint8ClampedArray([0,255,0,255,255,0,0,255]),surface={c:{width:2,height:1},ctx:{getImageData:()=>({data:pixels}),putImageData(){}}};
 const context={document:{createElement:()=>({getContext:()=>null})},editorCore:m};const fn=runInNewContext(code+';chromaSurface',context);
 assert.equal(fn(surface,{...mask,mode:'chroma'}),surface.c);assert.equal(pixels[3],0);assert.equal(pixels[7],255);
});
