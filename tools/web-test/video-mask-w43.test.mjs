import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import * as m from '../../web/video-editor-core.mjs';
import * as draft from '../../web/video-draft.mjs';
import {VIDEO_DRAFT_FINGERPRINT_ALGORITHM as alg} from '../../web/video-draft-fingerprint.mjs';
const src={id:'s',name:'video.mp4',duration:6,width:640,height:360,size:1000,type:'video/mp4'};
const project=()=>m.addClip(m.newProject(),src,'c');
const mask={...m.EFFECTS42_DEFAULT_MASK,mode:'cutout'};
const ref={feather:.1,expand:.05,invert:false};
const matte={width:8,height:8,method:'imported',frames:[{time:0,alpha:'00'.repeat(64)},{time:6,alpha:'ff'.repeat(64)}]};
const withMatte=()=>m.setClipTools(project(),'c',{mask,cutout:matte,refine:ref});
test('W43 validates imported semantic mattes and rejects unknown code, oversize or bad timings',()=>{
 const c=project().clips[0],json=JSON.stringify({schema:'sarah-subject-matte-v1',width:8,height:8,frames:matte.frames});
 assert.deepEqual(m.importSubjectMatte(c,json),matte);
 assert.throws(()=>m.importSubjectMatte(c,json.replace('sarah-subject-matte-v1','other')));
 assert.throws(()=>m.importSubjectMatte(c,json.replace('"width":8','"width":65')));
 assert.throws(()=>m.importSubjectMatte(c,json.replace('"time":6','"time":7')));
 assert.throws(()=>m.importSubjectMatte(c,json.replace('"width":8','"code":"alert(1)","width":8')));
 assert.throws(()=>m.setClipTools(project(),'c',{mask}));
 assert.throws(()=>m.setClipTools(project(),'c',{cutout:matte}));
 assert.throws(()=>m.setClipTools(withMatte(),'c',{refine:{...ref,expand:2}}));
});
test('interpolation, editing, removal and draft versioning preserve exact immutable data',()=>{
 const p=withMatte(),c=p.clips[0];assert.ok(m.matteAt(c.effects42.cutout,3).every(a=>a===128));
 assert.ok(m.matteAt(c.effects42.cutout,6).every(a=>a===255));
 const painted=m.paintSubjectMatte(p,'c',{time:3,x:.5,y:.5,radius:.3,keep:false});
 assert.equal(painted.clips[0].effects42.cutout.frames.length,3);assert.equal(m.matteAt(painted.clips[0].effects42.cutout,3)[27],0);assert.equal(m.matteAt(c.effects42.cutout,3)[27],128);
 assert.ok(Object.isFrozen(painted.clips[0].effects42.cutout.frames[1]));
 const raw=draft.serializeVideoDraft(painted);assert.equal(JSON.parse(raw).version,26);assert.deepEqual(draft.parseVideoDraft(raw).project,painted);
 assert.throws(()=>draft.parseVideoDraft(JSON.stringify({...JSON.parse(raw),version:24})));
 const verified=draft.serializeVerifiedVideoDraft(painted,[{sourceId:'s',fingerprint:alg+':'+ 'a'.repeat(64)}]);assert.equal(JSON.parse(verified).version,27);assert.deepEqual(draft.parsePortableVideoDraft(verified).project,painted);
 assert.deepEqual(m.exportPlan(painted).clip.effects42,painted.clips[0].effects42);
 assert.equal(m.setClipTools(painted,'c',{mask:null}).clips[0].effects42,undefined);
});
test('morphology expands, shrinks, feathers and inverts without mutating source alpha',()=>{
 const a=new Uint8ClampedArray(16*16);a[8*16+8]=255;
 const x=m.refineMatte(a,16,16,{feather:0,expand:.1,invert:false});assert.ok(x.filter(v=>v===255).length>1);assert.equal(a.filter(v=>v===255).length,1);
 const shrink=m.refineMatte(x,16,16,{feather:0,expand:-.1,invert:false});assert.equal(shrink.filter(v=>v===255).length,1);
 const feather=m.refineMatte(x,16,16,{feather:.1,expand:0,invert:false});assert.ok(feather.some(v=>v>0&&v<255));
 const invert=m.refineMatte(a,16,16,{feather:0,expand:0,invert:true});assert.equal(invert[8*16+8],0);assert.equal(invert[0],255);
 const shape=m.shapeMatte(64,64,{...mask,mode:'ellipse'},{...ref,invert:true});assert.equal(shape[0],255);assert.equal(shape[32*64+32],0);assert.ok(shape.some(v=>v>0&&v<255));
});
test('automatic foreground extraction segments contrasting seeded subject and rejects uniform samples',()=>{
 const samples=[0,1,2].map(time=>{const width=64,height=40,pixels=new Uint8ClampedArray(width*height*4);for(let y=0;y<height;y++)for(let x=0;x<width;x++){const i=(y*width+x)*4,subject=x>=20+time&&x<44+time&&y>=10&&y<30;pixels.set(subject?[255,0,0,255]:[0,255,0,255],i);}return {time,width,height,pixels};});
 const result=m.sampleSubjectCutout(project().clips[0],samples,{x:.5,y:.5});assert.equal(result.observed,3);assert.equal(result.cutout.method,'seeded');
 const a=m.matteAt(result.cutout,1);assert.equal(a[0],0);assert.equal(a[Math.floor(result.cutout.height/2)*result.cutout.width+24],255);
 assert.throws(()=>m.sampleSubjectCutout(project().clips[0],samples.map(s=>({...s,pixels:new Uint8ClampedArray(s.pixels.length)})),{x:.5,y:.5}),/No distinct foreground/);
});
test('track corrections insert, replace and delete source-time points; deleted targets unbind',()=>{
 let p=m.setTextCue(project(),'c',{id:'q',kind:'title',start:0,end:6,text:'Track',style:{...m.TEXT_DEFAULT_STYLE}});
 const track={points:[{time:0,x:.2,y:.5},{time:6,x:.8,y:.5}],textId:'q',layerId:null,mask:false};
 p=m.setClipTools(p,'c',{track});p=m.correctEffectTrack(p,'c',{time:3,x:.1,y:.2});assert.equal(p.clips[0].effects42.track.points.length,3);
 assert.deepEqual(m.effectTrackPoint(p.clips[0],3,640,360,640,360),{x:.1,y:.2});
 p=m.correctEffectTrack(p,'c',{time:3,x:.4,y:.6});assert.equal(p.clips[0].effects42.track.points.length,3);
 p=m.correctEffectTrack(p,'c',{time:3,remove:true});assert.deepEqual(p.clips[0].effects42.track,track);
 assert.throws(()=>m.correctEffectTrack(p,'c',{time:3,remove:true}));
 assert.equal(m.removeTextCue(p,'c','q').clips[0].effects42,undefined);
});
test('expanded WebGL compositing falls back to Canvas destination-in without readback',async()=>{
 const s=await readFile(new URL('../../web/video-studio.mjs',import.meta.url),'utf8'),code=s.slice(s.indexOf('let effectsScratch='),s.indexOf('function coverImage('));
 const context={document:{createElement:()=>({getContext:()=>null})},editorCore:m},fn=runInNewContext(code+';chromaSurface',context);
 const matte={},draws=[],surface={c:{width:10,height:6},ctx:{save(){},restore(){},drawImage(...args){draws.push([this.globalCompositeOperation,...args]);},getImageData(){throw Error('unexpected readback');}}};
 assert.equal(fn(surface,mask,matte),surface.c);assert.deepEqual(draws,[['destination-in',matte,0,0,10,6]]);
});
