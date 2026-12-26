import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import * as m from '../../web/video-editor-core.mjs';
const html=await readFile(new URL('../../web/video-studio.html',import.meta.url),'utf8');
const script=await readFile(new URL('../../web/video-studio.mjs',import.meta.url),'utf8');
test('W67 local-only editor declares least privilege CSP and no referrer',()=>{
 const policy=html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)?.[1];assert.ok(policy);
 for(const directive of ["default-src 'none'","script-src 'self'","connect-src 'none'","media-src blob:","worker-src 'self'","object-src 'none'","base-uri 'none'","form-action 'none'"])assert.ok(policy.includes(directive),directive);
 assert.ok(!policy.includes('unsafe-eval'));assert.match(html,/<meta name="referrer" content="no-referrer">/);
 assert.ok(html.indexOf('Content-Security-Policy')<html.indexOf('<link'));
 assert.doesNotMatch(script,/\b(?:innerHTML|insertAdjacentHTML)\b/);
});
test('W67 matte JSON rejects duplicate, escaped duplicate and deeply nested members',()=>{
 const c={source:{duration:8}},v={schema:'sarah-subject-matte-v1',width:4,height:4,frames:[{time:0,alpha:'00'.repeat(16)}]},raw=JSON.stringify(v);
 assert.equal(m.importSubjectMatte(c,raw).frames.length,1);
 for(const invalid of [raw.replace('"width":4','"width":5,"width":4'),raw.replace('"width":4','"width":5,"\\u0077idth":4'),raw.replace('"time":0','"time":2,"time":0'),'['.repeat(20)+raw+']'.repeat(20)])assert.throws(()=>m.importSubjectMatte(c,invalid),/JSON/);
});
test('W67 segmentation model requires one or more layers and rejects ambiguous JSON',()=>{
 const raw='{"schema":"sarah-matte-network-v1","layers":[{"channels":1,"kernel":1,"weights":[0,0,0],"bias":[0]}]}';
 assert.equal(m.parseMatteModel(raw).layers.length,1);
 assert.throws(()=>m.parseMatteModel(raw.replace('"kernel":1','"kernel":3,"kernel":1')),/JSON/);
 assert.throws(()=>m.parseMatteModel('{"schema":"sarah-matte-network-v1","layers":[]}'),/at least one/);
});
test('W67 color presets reject duplicated members, excessive objects and UTF-8 byte overflow',()=>{
 const raw=m.serializeColorPreset50(m.newColorLayer49('a'));
 assert.equal(m.parseColorPreset50(raw,'b').id,'b');
 assert.throws(()=>m.parseColorPreset50(raw.replace('"version":1','"version":99,"version":1'),'b'),/JSON/);
 assert.throws(()=>m.parseColorPreset50('["'+'€'.repeat(6000)+'"]','b'),/too large/);
 assert.throws(()=>m.importSubjectMatte({source:{duration:8}},'['+'{},'.repeat(4096)+'{}]'),/JSON/);
});
test('W67 effect text imports reject invalid UTF-8, empty files and changed byte lengths',async()=>{
 const ctx={TextDecoder};runInNewContext(script.slice(script.indexOf('async function readEffectText67('),script.indexOf('function waitFor(')),ctx);
 assert.equal(await ctx.readEffectText67(new Blob(['{"title":"नमस्ते"}']),128),'{"title":"नमस्ते"}');
 await assert.rejects(ctx.readEffectText67(new Blob([new Uint8Array([0xc0,0xaf])]),128),/UTF-8/);
 await assert.rejects(ctx.readEffectText67(new Blob(),128),/nonempty/);
 await assert.rejects(ctx.readEffectText67({size:1,arrayBuffer:async()=>new Uint8Array(2).buffer},128),/changed/);
 let read=false;await assert.rejects(ctx.readEffectText67({size:999,arrayBuffer(){read=true;}},128),/size/);assert.equal(read,false);
});
const pngHeader=(w,h)=>{const b=new Uint8Array(33),v=new DataView(b.buffer);b.set([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82]);v.setUint32(16,w);v.setUint32(20,h);return b;};
test('W67 compressed still image headers enforce type, dimensions and pixel limit before decoding',()=>{
 const png=pngHeader(640,480);assert.deepEqual(m.overlayImageHeader67(png,'image/png'),{width:640,height:480});
 assert.throws(()=>m.overlayImageHeader67(pngHeader(90000,90000),'image/png'),/limit/);
 assert.throws(()=>m.overlayImageHeader67(pngHeader(2048,2048),'image/png'),/limit/);
 assert.throws(()=>m.overlayImageHeader67(png,'image/jpeg'),/header/);
 assert.throws(()=>m.overlayImageHeader67(png.slice(0,20),'image/png'),/header/);
 const jpeg=new Uint8Array([255,216,255,192,0,8,8,0,100,0,200,1,255,217]);
 assert.deepEqual(m.overlayImageHeader67(jpeg,'image/jpeg'),{width:200,height:100});
 assert.throws(()=>m.overlayImageHeader67(jpeg.slice(0,11),'image/jpeg'),/header/);
 const webp=new Uint8Array(30),v=new DataView(webp.buffer);
 webp.set(new TextEncoder().encode('RIFF'));v.setUint32(4,22,true);webp.set(new TextEncoder().encode('WEBPVP8X'),8);v.setUint32(16,10,true);webp[24]=99;webp[27]=199;
 assert.deepEqual(m.overlayImageHeader67(webp,'image/webp'),{width:100,height:200});
 webp[26]=255;assert.throws(()=>m.overlayImageHeader67(webp,'image/webp'),/limit/);
});
test('W67 uploaded oversized overlay never reaches createImageBitmap',async()=>{
 let calls=0;const ctx={Blob,Uint8Array,Error,window:{createImageBitmap:async()=>{calls++;return {width:4,height:4};}},editorCore:m,setTimeout,clearTimeout,signalCheck(){},aborted:()=>new Error('cancelled')};
 runInNewContext(script.slice(script.indexOf('let overlayDecodePending='),script.indexOf('let layerSelection=')),ctx);
 await assert.rejects(ctx.decodeOverlayImage(new Blob([pngHeader(60000,60000)],{type:'image/png'})),/limit/);assert.equal(calls,0);
 const valid=await ctx.decodeOverlayImage(new Blob([pngHeader(4,4)],{type:'image/png'}));assert.equal(valid.width,4);assert.equal(calls,1);
});
test('W95 a phone photo is measured before it is opened, and made to fit a layer',()=>{
 const png=(w,h)=>{const b=new Uint8Array(33),v=new DataView(b.buffer);b.set([137,80,78,71,13,10,26,10]);v.setUint32(8,13);b.set([73,72,68,82],12);v.setUint32(16,w);v.setUint32(20,h);return b;};
 assert.deepEqual({...m.photoHeader95(png(4032,3024),'image/png')},{width:4032,height:3024});
 assert.throws(()=>m.photoHeader95(png(60000,60000),'image/png'),/50 megapixels/);assert.throws(()=>m.overlayImageHeader67(png(4032,3024),'image/png'),/limit/,'a layer itself stays small');
 const heic=(...sizes)=>{const b=new Uint8Array(24+sizes.length*20),v=new DataView(b.buffer),put=(t,at)=>[...t].forEach((c,i)=>{b[at+i]=c.charCodeAt(0);});v.setUint32(0,24);put('ftypheic',4);sizes.forEach(([w,h],i)=>{const at=24+i*20;v.setUint32(at,20);put('ispe',at+4);v.setUint32(at+12,w);v.setUint32(at+16,h);});return b;};
 assert.deepEqual({...m.photoHeader95(heic([512,512],[4032,3024],[320,240]),'image/heic')},{width:4032,height:3024});
 assert.throws(()=>m.photoHeader95(heic([60000,60000]),'image/heic'),/50 megapixels/);assert.throws(()=>m.photoHeader95(heic(),'image/heic'),/header/);assert.throws(()=>m.photoHeader95(png(4,4),'image/heic'),/header/);
 for(const [w,h] of [[4032,3024],[3024,4032],[8000,500],[2048,2048],[1000,700],[8064,6048]]){const f=m.photoFit95(w,h);assert.ok(f.width<=2048&&f.height<=2048&&f.width*f.height<=2*1024*1024);assert.ok(Math.abs(f.width/f.height/(w/h)-1)<.01);if(w*h<=2*1024*1024)assert.deepEqual({...f},{width:w,height:h});}
 assert.equal(m.photoType95({name:'IMG_1.HEIC',type:''}),'image/heic');assert.equal(m.photoType95({name:'a.jpg',type:'image/jpeg'}),'image/jpeg');assert.equal(m.photoType95({name:'a.mp4',type:'video/mp4'}),'');
});
