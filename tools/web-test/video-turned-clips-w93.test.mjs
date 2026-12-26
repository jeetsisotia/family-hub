import test from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../../web/video-editor-core.mjs';
import {serializeVideoDraft,parseVideoDraft} from '../../web/video-draft.mjs';
const source={id:'a',name:'a.mp4',type:'video/mp4',size:1000,duration:4,width:1280,height:720};
const project=()=>m.addClip(m.newProject(),source,'a');
test('W93 a turned clip sets the shape, reaches the export and is never copied unchanged',()=>{
 const p=m.turnClip93(project(),'a','right');assert.deepEqual(p.clips[0].orient,{turn:90,mirror:false});assert.deepEqual(m.clipSize93(p.clips[0]),{width:720,height:1280});
 const plan=m.sequenceRenderPlan(p);assert.deepEqual([plan.width,plan.height],[720,1280]);assert.deepEqual(plan.segments[0].fit,{width:720,height:1280,left:0,top:0});assert.deepEqual(plan.segments[0].clip.orient,p.clips[0].orient);
 assert.ok(m.originalCopyPlan(project()));assert.equal(m.originalCopyPlan(p),null);
});
test('W93 turning back leaves no record',()=>{
 let p=project();for(let i=0;i<4;i++)p=m.turnClip93(p,'a','right');assert.equal(Object.hasOwn(p.clips[0],'orient'),false);
 p=m.turnClip93(m.turnClip93(p,'a','flip-across'),'a','flip-across');assert.equal(Object.hasOwn(p.clips[0],'orient'),false);
});
test('W93 a turned clip survives a saved draft and broken records are refused',()=>{
 const p=m.turnClip93(project(),'a','flip-down'),doc=JSON.parse(serializeVideoDraft(p));assert.equal(doc.version,52);assert.deepEqual(parseVideoDraft(JSON.stringify(doc)).project.clips[0].orient,p.clips[0].orient);
 for(const orient of [{turn:45,mirror:false},{turn:0,mirror:false},{turn:90},{turn:90,mirror:1},null,{turn:90,mirror:false,x:1}]){const bad=structuredClone(doc);bad.clips[0].orient=orient;assert.throws(()=>parseVideoDraft(JSON.stringify(bad)));}
 assert.throws(()=>parseVideoDraft(JSON.stringify({...doc,version:50})));
});
test('W93 measured results and a turned clip exclude each other, both ways',()=>{
 const points=[{time:0,x:.5,y:.5},{time:1,x:.6,y:.5}],turned=m.turnClip93(project(),'a','right');
 assert.throws(()=>m.setClipTools(turned,'a',{stabilize:points}));
 const looked=m.setClipTools(turned,'a',{enhance:{denoise:.2,sharpen:0,upscale:false}});assert.deepEqual(looked.clips[0].orient,turned.clips[0].orient);
 assert.throws(()=>m.turnClip93({...project(),clips:[{...project().clips[0],reframeKeys:[{time:0,x:.5,y:.5,zoom:1}]}]},'a','right'),/smart crop/);
});
