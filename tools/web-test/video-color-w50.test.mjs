import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as m from '../../web/video-editor-core.mjs';
import * as draft from '../../web/video-draft.mjs';
import {VIDEO_DRAFT_FINGERPRINT_ALGORITHM as alg} from '../../web/video-draft-fingerprint.mjs';
const src={id:'s',name:'shot.mp4',duration:6,width:640,height:360,size:1000,type:'video/mp4'};
const p1=()=>m.addClip(m.newProject(),src,'c'),c=p1().clips[0];
const solid=(r,g,b,a=255)=>Uint8ClampedArray.from(Array.from({length:64},()=>[r,g,b,a]).flat());
const sample=(time,r,g,b)=>({time,pixels:solid(r,g,b)});
const analyze=(samples,adaptive=true)=>m.analyzeColorScenes50(c,samples,adaptive);
test('automatic exposure and near-neutral white balance correct a dim cast and retain saturated colors',()=>{
 const v=analyze([sample(1,64,80,96)]),q=v.scenes[0];assert.ok(q.exposure>0);assert.ok(q.gain[0]>1&&q.gain[2]<1&&q.confidence===1);
 const layer=m.colorSceneLayer50(v,1),pixels=solid(64,80,96);m.applyColorStack49(pixels,8,8,[layer]);assert.ok(Math.max(...pixels.slice(0,3))-Math.min(...pixels.slice(0,3))<=2);assert.ok(pixels[1]>80);
 const saturated=analyze([sample(1,255,0,0)]).scenes[0];assert.equal(saturated.confidence,0);assert.deepEqual(saturated.gain,[1,1,1]);assert.ok(saturated.exposure<=0);
 const black=analyze([sample(1,0,0,0)]).scenes[0];assert.equal(black.exposure,0);
});
test('scene holds protect against flashes; hard scene change yields two bounded regions',()=>{
 const samples=[sample(.5,50,50,50),sample(1,50,50,50),sample(2,220,220,220),sample(3,220,220,220),sample(4,220,220,220)];
 const v=analyze(samples);assert.equal(v.scenes.length,2);assert.equal(v.scenes[1].time,1.5);
 assert.ok(m.colorSceneLayer50(v,1.499).exposure>1);assert.ok(m.colorSceneLayer50(v,1.5).exposure<1);
 assert.equal(analyze(samples,false).scenes.length,1);
 assert.equal(analyze([sample(.5,50,50,50),sample(1,50,50,50),sample(2,220,220,220),sample(3,50,50,50),sample(4,50,50,50)]).scenes.length,1);
});
test('look, independent corrections and mix can be adjusted without reanalysis',()=>{
 const v=analyze([sample(1,64,80,96)]);const layer=m.colorSceneLayer50({...v,autoExposure:false,autoWhiteBalance:false,look:'mono'},1);
 assert.equal(layer.exposure,1);assert.deepEqual(layer.gain,[1,1,1]);assert.equal(layer.saturation,0);
 assert.equal(m.colorSceneLayer50({...v,mix:0},1),null);
});
test('W50 automatic grade stacks ahead of four manual layers and persists in both draft variants',()=>{
 const auto=analyze([sample(1,50,50,50)]),layers=Array.from({length:4},(_,i)=>m.newColorLayer49('l'+i));
 const p=m.setClipTools(p1(),'c',{color49:layers,color50:auto}),clip=p.clips[0],frame=m.colorStackFrame49(clip,0,640,360,640,360);
 assert.equal(frame.length,5);assert.ok(frame[0].exposure>1);assert.equal(frame[1].exposure,1);
 const bytes=solid(50,50,50);m.applyColorStack49(bytes,8,8,frame);assert.ok(bytes[0]>50);
 const raw=draft.serializeVideoDraft(p);assert.equal(JSON.parse(raw).version,40);assert.deepEqual(draft.parseVideoDraft(raw).project,p);
 assert.deepEqual(m.exportPlan(p).clip.effects42,clip.effects42);assert.equal(m.originalCopyPlan(p),null);assert.equal(m.restorationPreviewEdge(p),480);
 assert.throws(()=>draft.parseVideoDraft(JSON.stringify({...JSON.parse(raw),version:38})));
 const verified=draft.serializeVerifiedVideoDraft(p,[{sourceId:'s',fingerprint:alg+':'+ 'a'.repeat(64)}]);assert.equal(JSON.parse(verified).version,41);assert.deepEqual(draft.parsePortableVideoDraft(verified).project,p);
 const only=m.setClipTools(p1(),'c',{color50:auto});assert.deepEqual(draft.parseVideoDraft(draft.serializeVideoDraft(only)).project,only);
});
test('portable presets discard source-time data and reject malformed data or extra fields',()=>{
 const v=m.newColorLayer49('a');v.gain=[1.2,1,.9];v.mask.region=true;v.mask.points=[{time:2,x:.5,y:.5}];v.keys=[{time:2,mix:1,exposure:0,saturation:1}];
 const raw=m.serializeColorPreset50(v),q=m.parseColorPreset50(raw,'b');assert.equal(q.id,'b');assert.deepEqual(q.gain,v.gain);assert.deepEqual(q.keys,[]);assert.deepEqual(q.mask.points,[]);
 const bad=JSON.parse(raw);bad.layer.keys=[{time:.5,mix:1,exposure:0,saturation:1}];assert.throws(()=>m.parseColorPreset50(JSON.stringify(bad),'b'));
 assert.throws(()=>m.parseColorPreset50(raw,'bad id'));assert.throws(()=>m.parseColorPreset50(' '.repeat(17000),'b'));assert.throws(()=>m.parseColorPreset50('{"schema":"sarah-color-preset","version":1,"layer":{},"extra":true}','b'));
});
test('invalid scene inputs are rejected, and LUT fast path preserves alpha/compare boundary',()=>{
 assert.throws(()=>analyze([]));assert.throws(()=>analyze([sample(2,20,20,20),sample(1,30,30,30)]));assert.throws(()=>analyze([{time:1,pixels:solid(3,3,3,0)}]));
 const v=analyze([sample(1,50,50,50)]);assert.throws(()=>m.validateColor50(c,{...v,mix:NaN}));assert.throws(()=>m.validateColor50(c,{...v,scenes:[...v.scenes,...v.scenes]}));
 const layer=m.colorSceneLayer50(v,1),data=new Uint8ClampedArray([50,50,50,23,50,50,50,0,50,50,50,255,50,50,50,127]);m.applyColorStack49(data,4,1,[layer],.5);
 assert.deepEqual([...data.slice(0,8)],[50,50,50,23,50,50,50,0]);assert.ok(data[8]>50&&data[12]>50);assert.equal(data[11],255);assert.equal(data[15],127);
});
test('renderer uses single combined pass, supports variable GPU capacity and reuses same-size texture',async()=>{
 const s=await readFile(new URL('../../web/video-studio.mjs',import.meta.url),'utf8');assert.match(s,/if\(clip.effects42\?\.color49\|\|clip.effects42\?\.color50\)drawColorStack49/);
 assert.match(s,/layers.length>a.capacity\)return null/);assert.match(s,/gl\.texSubImage2D/);assert.match(s,/a\.packed\.fill\(0\)/);
});
