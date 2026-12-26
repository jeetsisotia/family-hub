import test from 'node:test';
import assert from 'node:assert/strict';
import {applyBasic92} from '../../web/video-editor-core.mjs';
const run=(p,g)=>[...applyBasic92(Uint8ClampedArray.from(p),g)];
test('W92 zero settings, opacity and see-through pixels are untouched',()=>{
 const p=[10,20,30,255,200,100,50,128,9,9,9,0];
 assert.deepEqual(run(p,{brightness:0,contrast:0,saturation:0}),p);
 const out=run(p,{brightness:50,contrast:20,saturation:-40});assert.equal(out[3],255);assert.equal(out[7],128);assert.deepEqual(out.slice(8),[9,9,9,0]);
});
test('W92 brightness, contrast and saturation act in the browser filter order and stay in range',()=>{
 assert.deepEqual(run([100,50,200,255],{brightness:-50}),[50,25,100,255]);
 assert.deepEqual(run([0,127,255,255],{contrast:-100}),[127,127,127,255]);
 const grey=run([200,40,90,255],{saturation:-100});assert.equal(grey[0],grey[1]);assert.equal(grey[1],grey[2]);
 assert.ok(run([255,0,128,255],{brightness:100,contrast:100,saturation:100}).every(v=>v>=0&&v<=255));
 assert.throws(()=>applyBasic92([1,2,3,4],{}),/RGBA/);
});
