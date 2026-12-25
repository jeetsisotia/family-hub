import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import * as m from '../../web/video-editor-core.mjs';
import * as draft from '../../web/video-draft.mjs';
import {VIDEO_DRAFT_FINGERPRINT_ALGORITHM as alg} from '../../web/video-draft-fingerprint.mjs';
const src={id:'s',name:'video.mp4',duration:6,width:640,height:360,size:1000,type:'video/mp4'};
const p1=()=>m.addClip(m.newProject(),src,'c');
const settings=()=>structuredClone(m.COLOR48_DEFAULT);
const rgba=(...v)=>new Uint8ClampedArray(v);
const selective=()=>{const v=settings();Object.assign(v.secondary,{enabled:true,hue:350,width:25,softness:0,satMin:.2,satMax:1,lumMin:0,lumMax:1,shift:120});return v;};
test('HSL selection wraps hue, feathers boundaries and supports inversion without changing alpha',()=>{
 const v=selective(),pixels=rgba(255,0,0,255,0,0,255,127),out=pixels.slice();
 assert.deepEqual(m.rgbToHsl48(1,0,0),[0,1,.5]);assert.deepEqual(m.hslToRgb48(360,1,.5),[1,0,0]);
 assert.deepEqual([...m.secondaryMask48(pixels,2,1,v).alpha],[255,0]);
 m.applyColor48Pixels(out,v);assert.deepEqual([...out],[0,255,0,255,0,0,255,127]);
 v.secondary.invert=true;assert.deepEqual([...m.secondaryMask48(pixels,2,1,v).alpha],[0,127]);
 v.secondary.invert=false;v.secondary.softness=.5;const w=m.secondaryWeight48([30,1,.5],v.secondary);assert.ok(w>0&&w<1);
});
test('master/RGB curves and shadows wheels are selective, neutral defaults exact',()=>{
 const neutral=rgba(0,128,255,99);m.applyColor48Pixels(neutral,m.COLOR48_DEFAULT);assert.deepEqual([...neutral],[0,128,255,99]);
 const v=settings();v.curves.red=[0,.5,.75,.9,1];assert.equal(m.curveValue48(v.curves.red,.125),.25);
 const data=rgba(64,64,64,90);m.applyColor48Pixels(data,v);assert.deepEqual([...data],[128,64,64,90]);
 v.curves.red=[0,.25,.5,.75,1];v.wheels.shadows={hue:0,amount:1,lift:0};const q=rgba(30,30,30,255,240,240,240,255);
 m.applyColor48Pixels(q,v);assert.ok(q[0]>q[1]);assert.deepEqual([...q.slice(4)],[240,240,240,255]);
});
test('warm hue correction is range-limited and preserves non-warm and neutral pixels',()=>{
 const v=settings();v.skin.amount=1;v.skin.target=32;const q=rgba(200,110,75,255,0,120,200,90,100,100,100,255),original=q.slice();
 const mask=m.secondaryMask48(q,3,1,v,'skin').alpha;assert.ok(mask[0]>200);assert.equal(mask[1],0);assert.equal(mask[2],0);
 const hue=m.rgbToHsl48(...[...q.slice(0,3)].map(n=>n/255))[0];m.applyColor48Pixels(q,v);
 const next=m.rgbToHsl48(...[...q.slice(0,3)].map(n=>n/255))[0];assert.ok(Math.abs(next-32)<Math.abs(hue-32));assert.deepEqual(q.slice(4),original.slice(4));
});
test('film finish is deterministic by frame, preserves alpha and black, and darkens edges',()=>{
 const w=9,h=9,v=settings(),input=rgba(...Array.from({length:w*h},()=>[128,128,128,100]).flat());v.grain.amount=1;
 const a=input.slice(),b=input.slice(),c=input.slice();m.applyFinish48(a,w,h,v,1);m.applyFinish48(b,w,h,v,1);m.applyFinish48(c,w,h,v,1.1);assert.deepEqual(a,b);assert.notDeepEqual(a,c);assert.notDeepEqual(a,input);
 assert.ok(a.every((n,i)=>i%4!==3||n===100));const black=rgba(0,0,0,55,255,255,255,77);m.applyFinish48(black,2,1,v,1);assert.deepEqual([...black],[0,0,0,55,255,255,255,77]);
 v.grain.amount=0;Object.assign(v.vignette,{amount:1,radius:.2,feather:.5});const d=input.slice();m.applyFinish48(d,w,h,v,1);assert.ok(d[0]<20);assert.equal(d[4*40],128);assert.equal(d[3],100);
});
test('W48 validates nested settings, persists draft versions 36/37 with W47, and clears without losing W47',()=>{
 const v=selective();const p=m.setClipTools(p1(),'c',{color47:{...m.COLOR47_DEFAULT,look:'monochrome'},color48:v}),c=p.clips[0];
 assert.ok(Object.isFrozen(c.effects42.color48.curves.red));assert.deepEqual(m.exportPlan(p).clip.effects42,c.effects42);assert.equal(m.originalCopyPlan(p),null);
 const raw=draft.serializeVideoDraft(p);assert.equal(JSON.parse(raw).version,36);assert.deepEqual(draft.parseVideoDraft(raw).project,p);assert.throws(()=>draft.parseVideoDraft(JSON.stringify({...JSON.parse(raw),version:34})));
 const verified=draft.serializeVerifiedVideoDraft(p,[{sourceId:'s',fingerprint:alg+':'+ 'a'.repeat(64)}]);assert.equal(JSON.parse(verified).version,37);assert.deepEqual(draft.parsePortableVideoDraft(verified).project,p);
 assert.equal(m.restorationPreviewEdge(p),480);assert.equal(m.setClipTools(p,'c',{color48:null}).clips[0].effects42.color48,undefined);assert.ok(m.setClipTools(p,'c',{color48:null}).clips[0].effects42.color47);
 v.secondary.satMin=1;v.secondary.satMax=.2;assert.throws(()=>m.validateColor48(v));const bad=settings();bad.curves.green=[1,0];assert.throws(()=>m.validateColor48(bad));
});
test('foreground fuses W47/W48 pixel processing and can defer W48 until after chroma key',async()=>{
 const script=await readFile(new URL('../../web/video-studio.mjs',import.meta.url),'utf8'),code=script.slice(script.indexOf('function drawRollingImage('),script.indexOf('function alphaCanvas('));
 let reads=0,writes=0;const data=new Uint8ClampedArray(64*36*4);data.fill(100);data.set([255,0,0,255]);
 const ctx={drawImage(){},getImageData(){reads++;return {data};},putImageData(){writes++;}};
 const c=m.setClipTools(p1(),'c',{color47:m.COLOR47_DEFAULT,color48:selective()}).clips[0],fn=runInNewContext(code+';drawEffectForeground',{editorCore:m,canColour:true,canTone:true,BASIC_KEYS:m.BASIC_KEYS,TONE_KEYS:m.TONE_KEYS,gradeFilter:m.gradeFilter,applyTone:m.applyTone});
 fn(ctx,{currentTime:1,videoWidth:640,videoHeight:360},c,64,36);assert.equal(reads,1);assert.equal(writes,1);assert.deepEqual([...data.slice(0,4)],[0,255,0,255]);
 data.set([255,0,0,255]);fn(ctx,{currentTime:1,videoWidth:640,videoHeight:360},c,64,36,true);assert.deepEqual([...data.slice(0,4)],[255,0,0,255]);
 assert.ok(script.indexOf('editorCore.applyFinish48')<script.indexOf('drawVisualLayers(ctx,dest.width'));
});
test('chroma composite preserves keyed alpha even when grading subject to the key color',async()=>{
 const script=await readFile(new URL('../../web/video-studio.mjs',import.meta.url),'utf8'),code=script.slice(script.indexOf('function drawEffectsBase('),script.indexOf('function drawVisualFinish('));
 const source=rgba(255,0,0,255,0,255,0,255),mask={mode:'chroma',color:'#00ff00',tolerance:.1,softness:0};
 for(const gpu of [false,true]){
  let bytes=source.slice(),output;
  const canvas={width:2,height:1},g={save(){},restore(){},clearRect(){bytes.fill(0);},drawImage(c){bytes.set(c.bytes);},getImageData(){return {data:bytes.slice()};},putImageData(im){bytes.set(im.data);}};
  const surface={c:canvas,ctx:g},editorCore={...m,effectMaskRect:()=>mask};
  const draw=runInNewContext(code+';drawEffectsBase',{editorCore,effectSurface:()=>surface,drawEffectForeground(_g,_v,_c,_w,_h,defer){assert.equal(defer,true);bytes.set(source);},chromaSurface(){const keyed=bytes.slice();m.chromaKeyPixels(keyed,mask.color,mask.tolerance,mask.softness);if(gpu)return {bytes:keyed};bytes=keyed;return canvas;}});
  draw({drawImage(){output=bytes.slice();}},canvas,{}, {effects42:{color48:selective()}});
  assert.deepEqual([...output.slice(0,4)],[0,255,0,255]);assert.equal(output[7],0);
 }
});
