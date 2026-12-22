import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import * as m from '../../web/video-editor-core.mjs';
import * as draft from '../../web/video-draft.mjs';
import {VIDEO_DRAFT_FINGERPRINT_ALGORITHM as alg} from '../../web/video-draft-fingerprint.mjs';
const src={id:'s',name:'video.mp4',duration:6,width:640,height:360,size:1000,type:'video/mp4'};
const p1=()=>m.addClip(m.newProject(),src,'c');
const cube=(transform=(r,g,b)=>[r,g,b])=>['TITLE "Test cube"','LUT_3D_SIZE 2','DOMAIN_MIN 0 0 0','DOMAIN_MAX 1 1 1',...Array.from({length:8},(_,i)=>transform(i%2,(i>>1)%2,(i>>2)%2).join(' '))].join('\n');
test('3D cube parser respects red-fastest layout, domain, trilinear interpolation and round trip',()=>{
 const id=m.parseCube47(cube()),out=m.sampleCube47(id,.25,.5,.75);
 assert.ok(out.every((v,i)=>Math.abs(v-[.25,.5,.75][i])<1e-6));
 const swap=m.parseCube47(cube((r,g,b)=>[b,g,r]));assert.deepEqual(m.sampleCube47(swap,.2,.4,.8),[.8,.4,.2]);
 const domain=m.parseCube47(cube().replace('DOMAIN_MAX 1 1 1','DOMAIN_MAX 2 2 2'));assert.ok(Math.abs(m.sampleCube47(domain,1,.5,0)[0]-.5)<1e-6);
 assert.deepEqual(m.parseCube47(m.exportCube47(swap)),swap);
 for(const invalid of [cube().replace('LUT_3D_SIZE 2','LUT_3D_SIZE 34'),cube()+'\n0 0 0',cube().replace('DOMAIN_MAX 1 1 1','DOMAIN_MAX 0 0 0'),cube().replace('0 0 0\n1 0 0','0 NaN 0\n1 0 0'),cube().replace('1 1 1','2 1 1').replace(/1 1 1$/,'2 1 1')])assert.throws(()=>m.parseCube47(invalid));
});
test('color look mixing, RGB correction and baked LUT preserve alpha and expected outputs',()=>{
 const swap=m.parseCube47(cube((r,g,b)=>[b,g,r])),v=m.validateColor47({...m.COLOR47_DEFAULT,lut:swap});
 const data=new Uint8ClampedArray([10,50,200,123]);m.applyColor47Pixels(data,v);assert.deepEqual([...data],[200,50,10,123]);
 const mixed=new Uint8ClampedArray([10,50,200,123]);m.applyColor47Pixels(mixed,{...v,mix:0});assert.deepEqual([...mixed],[10,50,200,123]);
 const look=m.validateColor47({...m.COLOR47_DEFAULT,look:'monochrome',gain:[1.1,1,.9],offset:[0,.02,0]});
 const a=new Uint8ClampedArray([30,120,200,255]),b=a.slice();m.applyColor47Pixels(a,look);assert.equal(a[0],a[1]);assert.equal(a[1],a[2]);
 m.applyColor47Pixels(b,{...m.COLOR47_DEFAULT,lut:m.bakeColor47(look,17)});assert.ok(a.every((x,i)=>Math.abs(x-b[i])<=1));
});
test('local auto correction and reference match are bounded and move colors toward target',()=>{
 const sample=Uint8ClampedArray.from([30,60,90,255,40,80,120,255,50,100,150,255]);
 const reference=Uint8ClampedArray.from([50,70,80,255,60,90,110,255,70,110,140,255]);
 const a=m.colorStats47(sample),b=m.colorStats47(reference),corr=m.matchColor47(a,b),out=sample.slice();
 m.applyColor47Pixels(out,{...m.COLOR47_DEFAULT,...corr});const next=m.colorStats47(out);
 assert.ok(next.mean.every((v,i)=>Math.abs(v-b.mean[i])<=.01));
 const auto=m.autoColor47(a);assert.ok(auto.gain.every(v=>v>=.5&&v<=2)&&auto.offset.every(v=>Math.abs(v)<=.25));
 assert.throws(()=>m.colorStats47(new Uint8ClampedArray(4)));
});
test('scope distributions count visible pixels and position luma, RGB and chroma bins',()=>{
 const s=m.videoScopes47(new Uint8ClampedArray([255,255,255,255,0,0,0,255,255,0,0,255,0,0,0,0]),2,2);
 const sum=a=>a.reduce((n,v)=>n+v,0);assert.equal(sum(s.wave),3);assert.equal(sum(s.vector),3);
 assert.equal(s.wave[0],1);assert.equal(s.wave[63*64+32],1);
 assert.equal(s.hist[0][63],2);assert.equal(s.hist[1][63],1);
 assert.ok(s.parade.every(a=>sum(a)===3));
});
test('W47 LUT draft v34/v35 persists while older readers reject fields',()=>{
 const p=m.setClipTools(p1(),'c',{color47:{...m.COLOR47_DEFAULT,look:'cool-teal',lut:m.parseCube47(cube())}}),c=p.clips[0];
 assert.ok(Object.isFrozen(c.effects42.color47.lut));assert.throws(()=>m.exportPlan(p),/Cinematic\/selective grade export is held/);assert.equal(m.originalCopyPlan(p),null);
 const raw=draft.serializeVideoDraft(p);assert.equal(JSON.parse(raw).version,34);assert.deepEqual(draft.parseVideoDraft(raw).project,p);assert.throws(()=>draft.parseVideoDraft(JSON.stringify({...JSON.parse(raw),version:32})));
 const verified=draft.serializeVerifiedVideoDraft(p,[{sourceId:'s',fingerprint:alg+':'+ 'a'.repeat(64)}]);assert.equal(JSON.parse(verified).version,35);assert.deepEqual(draft.parsePortableVideoDraft(verified).project,p);
 assert.equal(m.restorationPreviewEdge(p),480);assert.equal(m.setClipTools(p,'c',{color47:null}).clips[0].effects42,undefined);
});
test('shared foreground renderer applies color with one readback',async()=>{
 const script=await readFile(new URL('../../web/video-studio.mjs',import.meta.url),'utf8'),code=script.slice(script.indexOf('function drawRollingImage('),script.indexOf('function alphaCanvas('));
 let reads=0,writes=0;const data=new Uint8ClampedArray(64*36*4);data.fill(100);data[0]=200;data[2]=20;
 const ctx={drawImage(){},getImageData(){reads++;return {data};},putImageData(){writes++;}};
 const c=m.setClipTools(p1(),'c',{color47:{...m.COLOR47_DEFAULT,look:'monochrome'}}).clips[0],fn=runInNewContext(code+';drawEffectForeground',{editorCore:m,canColour:true,canTone:true,BASIC_KEYS:m.BASIC_KEYS,TONE_KEYS:m.TONE_KEYS,gradeFilter:m.gradeFilter,applyTone:m.applyTone});
 fn(ctx,{currentTime:1,videoWidth:640,videoHeight:360},c,64,36);assert.equal(reads,1);assert.equal(writes,1);assert.equal(data[0],data[1]);assert.equal(data[1],data[2]);
});

// Exact W48-parent RGBA SHA-256 oracles, including alpha, on deterministic
// pixels with boundary colours. This guards operation order, not a visual
// or browser acceptance claim.
test('bulk W47 colour preserves exact legacy bytes for looks, LUT sizes and non-unit domains',()=>{
 const pixels=new Uint8ClampedArray(4096*4);let state=123456789;
 for(let i=0;i<pixels.length;i++){state=(Math.imul(state,1664525)+1013904223)|0;pixels[i]=state>>>24;}
 pixels.set([0,0,0,1,255,255,255,0,255,0,0,127,0,255,0,64,0,0,255,255]);
 const cubeSettings={...m.COLOR47_DEFAULT,look:'cool-teal',gain:[1.17,.83,1.4],offset:[-.09,.04,.12],mix:.74};
 const luts=[2,17,33].map(n=>m.bakeColor47(cubeSettings,n));
 const configs=m.COLOR47_LOOKS.flatMap((look,index)=>[
   m.validateColor47({...m.COLOR47_DEFAULT,look,gain:[.51+index*.31,1.33,.97],offset:[-.13,.125,.06],mix:index*.25}),
   m.validateColor47({...m.COLOR47_DEFAULT,look,mix:.6,gain:[1.1,.5,1.7],offset:[.04,.25,-.19],lut:{...luts[index%3],min:[-.25,.1,-.75],max:[.8,1.7,.65]}})
 ]);
 const expected=[
  'f8ebc57d111b425504c451418cbe9d2664fc4a696c2449f7fcb90ca443b4527c',
  '3d5dc5b85e8085afa2ebf3ca8f4c9c36f8afa7e64ec008b160940279baf08a5b',
  'f61b595b09fc1fbe0eb004117970c75838ff4fcf3994b1cc9bb1954c530fd893',
  '7e4829266f3c18d160eb3d5e1e74649d5465aa4fb9e3abb87eecd0839b02b312',
  'f06c0c5de2e3f1d56a0d700a3039e182461cd4e05eaa7e4651bce887b238405b',
  'a4c11f46bda4da9dfc39dbf859030170e29908b08e0bda502f7955cd751cb7ad',
  '8f4942dc14a9848d674f8a636fd2bcf7ba04d3dabed4453476658753f23bda71',
  '65d6aa83849164d1442521a9959f21a21f58be1c6abee97e6b455de4d37c5cc4',
  '0b79c70a1cafc162ef25789ed3fccbf156d466b3b2f44aa919cf9f6f7418c828',
  '4ba7ca4ca15451b834fd9376329c55b2b760fd0d706fb4de10c4fdbcb7c7baf6'
 ];
 assert.deepEqual(configs.map(v=>createHash('sha256').update(m.applyColor47Pixels(pixels.slice(),v)).digest('hex')),expected);
});
