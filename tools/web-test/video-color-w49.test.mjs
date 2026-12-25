import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as m from '../../web/video-editor-core.mjs';
import * as draft from '../../web/video-draft.mjs';
import {VIDEO_DRAFT_FINGERPRINT_ALGORITHM as alg} from '../../web/video-draft-fingerprint.mjs';
const src={id:'s',name:'shot.mp4',duration:6,width:640,height:360,size:1000,type:'video/mp4'};
const p1=()=>m.addClip(m.newProject(),src,'c');
const clip=layers=>m.setClipTools(p1(),'c',{color49:layers}).clips[0];
const frame=(layers,time=0,w=640,h=360)=>m.colorStackFrame49(clip(layers),time,640,360,w,h);
const bytes=(...v)=>new Uint8ClampedArray(v);

test('ordered layers mix, disable and round per pass, preserving alpha',()=>{
 const a=m.newColorLayer49('a'),b=m.newColorLayer49('b');a.exposure=1;b.offset=[-.2,-.2,-.2];
 const p=bytes(100,100,100,251),q=p.slice();m.applyColorStack49(p,1,1,frame([a,b]));m.applyColorStack49(q,1,1,frame([b,a]));
 assert.deepEqual([...p],[149,149,149,251]);assert.deepEqual([...q],[98,98,98,251]);
 b.enabled=false;assert.equal(frame([a,b]).length,1);
 a.mix=.5;const r=bytes(100,50,25,200);m.applyColorStack49(r,1,1,frame([a,b]));assert.deepEqual([...r],[150,75,38,200]);
});
test('source-time keyframes interpolate and retain plain values at endpoints',()=>{
 const a=m.newColorLayer49('a');a.keys=[{time:1,mix:0,exposure:-1,saturation:0},{time:5,mix:1,exposure:1,saturation:2}];
 assert.deepEqual(m.colorLayerValues49(a,0),{mix:0,exposure:-1,saturation:0});
 assert.deepEqual(m.colorLayerValues49(a,3),{mix:.5,exposure:0,saturation:1});
 assert.deepEqual(m.colorLayerValues49(a,6),{mix:1,exposure:1,saturation:2});
 const c=clip([a]);assert.equal(m.colorStackFrame49({...c,start:2,end:4,speed:2},3,640,360,640,360)[0].mix,.5);
});
test('tracked ellipse maps through letterboxing and intersects selective HSL mask',()=>{
 const a=m.newColorLayer49('a');a.saturation=0;Object.assign(a.mask,{selective:true,hue:350,width:25,softness:0,region:true,rx:.25,ry:.25,feather:0,points:[{time:0,x:.25,y:.25},{time:4,x:.75,y:.75}]});
 const v=frame([a],2,640,640)[0];assert.equal(v.mask.x,.5);assert.equal(v.mask.y,.5);
 assert.equal(frame([a],0,640,640)[0].mask.y,.359375);
 assert.equal(m.colorMaskWeight49(1,0,0,.5,.5,v.mask),1);assert.equal(m.colorMaskWeight49(0,1,0,.5,.5,v.mask),0);assert.equal(m.colorMaskWeight49(1,0,0,.9,.5,v.mask),0);
 const q=bytes(255,0,0,255,255,0,0,255,255,0,0,255,0,255,0,255);
 const layer=frame([a],2);layer[0].mask={...layer[0].mask,x:.5,y:.5,rx:.4,ry:.5};
 m.applyColorStack49(q,4,1,layer,.5);assert.deepEqual([...q.slice(0,8)],[255,0,0,255,255,0,0,255]);assert.deepEqual([...q.slice(8,12)],[54,54,54,255]);assert.deepEqual([...q.slice(12)],[0,255,0,255]);
});
test('shot correction from bounded statistics reduces channel error in a new layer',()=>{
 const ref=bytes(90,110,130,255,110,130,150,255),target=bytes(45,85,160,255,65,105,180,255);
 const stats=m.colorStats47(target),goal=m.colorStats47(ref),a={...m.newColorLayer49('match'),...m.matchColor47(stats,goal)};
 m.applyColorStack49(target,2,1,frame([a]));const got=m.colorStats47(target);
 assert.ok(got.mean.every((x,i)=>Math.abs(x-goal.mean[i])<.004));
});
test('W49 drafts round-trip tracked layers and keyframes, with earlier effects preserved',()=>{
 const a=m.newColorLayer49('a');a.mask.region=true;a.mask.points=[{time:0,x:.2,y:.3},{time:6,x:.5,y:.6}];a.keys=[{time:2,mix:.5,exposure:.5,saturation:1.2}];
 const p=m.setClipTools(p1(),'c',{color48:m.COLOR48_DEFAULT,color49:[a]}),c=p.clips[0];
 assert.ok(Object.isFrozen(c.effects42.color49[0].mask.points));assert.deepEqual(m.exportPlan(p).clip.effects42,c.effects42);assert.equal(m.originalCopyPlan(p),null);
 const raw=draft.serializeVideoDraft(p);assert.equal(JSON.parse(raw).version,38);assert.deepEqual(draft.parseVideoDraft(raw).project,p);assert.throws(()=>draft.parseVideoDraft(JSON.stringify({...JSON.parse(raw),version:36})));
 const verified=draft.serializeVerifiedVideoDraft(p,[{sourceId:'s',fingerprint:alg+':'+ 'a'.repeat(64)}]);assert.equal(JSON.parse(verified).version,39);assert.deepEqual(draft.parsePortableVideoDraft(verified).project,p);
 assert.equal(m.restorationPreviewEdge(p),480);assert.equal(m.setClipTools(p,'c',{color49:null}).clips[0].effects42.color49,undefined);
});
test('bounds, malformed keys, duplicate IDs and incompatible advanced grade are rejected',()=>{
 const a=m.newColorLayer49('a');assert.throws(()=>clip([a,a]));assert.throws(()=>clip(Array.from({length:5},(_,i)=>m.newColorLayer49('a'+i))));
 a.keys=[{time:7,mix:1,exposure:0,saturation:1}];assert.throws(()=>clip([a]));a.keys=[];a.mask.points=[{time:0,x:.5,y:.5}];assert.throws(()=>clip([a]));
 a.mask.region=true;a.mask.points=[];a.mix=NaN;assert.throws(()=>clip([a]));
});
test('render path gates split on live preview, and stack precedes film finish and titles',async()=>{
 const s=await readFile(new URL('../../web/video-studio.mjs',import.meta.url),'utf8');
 assert.match(s,/const live=dest===canvas&&video===player;/);assert.match(s,/drawColorStack49\(ctx,dest,video,clip,live&&/);
 const stack=s.indexOf('if(clip.effects42?.color49||clip.effects42?.color50)drawColorStack49');assert.ok(stack>=0&&stack<s.indexOf('editorCore.applyFinish48'));
 assert.match(s,/renderColorGpu49\(dest,layers,cut\):null/);assert.match(s,/editorCore\.applyColorStack49\(im.data,dest.width,dest.height,layers,cut\)/);
});
test('shared renderer falls back when GPU is unavailable and leaves comparison out of export',async()=>{
 const {runInNewContext}=await import('node:vm'),s=await readFile(new URL('../../web/video-studio.mjs',import.meta.url),'utf8');
 const start=s.indexOf('function drawColorStack49('),end=s.indexOf('// W42 rendering.',start),code=s.slice(start,end);
 const v=m.newColorLayer49('a');v.saturation=0;
 const c=clip([v]),video={currentTime:0,videoWidth:640,videoHeight:360},preview={width:4,height:2},exportCanvas={width:4,height:2};
 const input=bytes(...Array.from({length:8},()=>[200,0,0,255]).flat());let pixels=input.slice(),attempts=0,markers=0;
 const ctx={getImageData(){return {data:pixels.slice()};},putImageData(im){pixels=im.data;},drawImage(){assert.fail('unexpected GPU output');},save(){},restore(){},fillRect(){markers++;}};
 const fields={fx49Split:{value:'50'},fx49CPU:{checked:false},fx49Backend:{}};
 const run=runInNewContext('let colorBackend49="Not used";'+code+';drawColorStack49',{editorCore:m,$:id=>fields[id],player:video,canvas:preview,renderColorGpu49(){attempts++;return null;}});
 run(ctx,preview,video,c,true);assert.equal(attempts,1);assert.deepEqual([...pixels.slice(0,4)],[200,0,0,255]);assert.deepEqual([...pixels.slice(8,12)],[43,43,43,255]);assert.equal(markers,1);assert.match(fields.fx49Backend.textContent,/CPU/);
 pixels=input.slice();run(ctx,exportCanvas,video,c,false);assert.deepEqual([...pixels.slice(0,4)],[43,43,43,255]);assert.equal(markers,1);
});
