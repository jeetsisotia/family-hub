import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {ADVANCED_GRADE_KEYS,ADVANCED_GRADE_NEUTRAL,ADVANCED_GRADE_LIMITS,normalizeAdvancedGrade,hasAdvancedGrade,applyAdvancedGrade} from '../../web/video-grade-advanced.mjs';

const rgba=(...pixels)=>new Uint8ClampedArray(pixels.flat());
const p=(r,g,b,a=255)=>[r,g,b,a];
const at=(frame,i)=>Array.from(frame.subarray(i*4,i*4+4));
const tile=(w,h,fn)=>rgba(...Array.from({length:w*h},(_,i)=>fn(i%w,Math.floor(i/w))));
const meanRGB=pix=>(pix[0]+pix[1]+pix[2])/3;
const colours=['red','orange','yellow','green','cyan','blue','purple','magenta'];

test('canonical advanced keys and immutable neutral defaults; processing neutral returns exact bytes',()=>{
  assert.equal(ADVANCED_GRADE_KEYS.length,31);
  assert.equal(new Set(ADVANCED_GRADE_KEYS).size,31);
  for(const c of colours)for(const axis of ['Hue','Saturation','Lightness'])assert.ok(ADVANCED_GRADE_KEYS.includes(c+axis));
  assert.ok(Object.isFrozen(ADVANCED_GRADE_NEUTRAL));assert.ok(Object.isFrozen(ADVANCED_GRADE_KEYS));
  const out=normalizeAdvancedGrade({redHue:-0,skinGlow:35});
  assert.equal(out.redHue,0);assert.equal(out.skinGlow,35);assert.equal(ADVANCED_GRADE_NEUTRAL.skinGlow,0);
  assert.equal(hasAdvancedGrade({}),false);assert.equal(hasAdvancedGrade({skinGlow:1}),true);
  const frame=rgba(p(251,40,1,49),p(3,6,9,0),p(1,255,2),p(80,80,80));
  const orig=frame.slice();assert.equal(applyAdvancedGrade(frame,2,2,{}),frame);assert.deepEqual(frame,orig);
  assert.equal(applyAdvancedGrade(frame,2,2,ADVANCED_GRADE_NEUTRAL),frame);assert.deepEqual(frame,orig);
});

test('HSL red hue wraps smoothly across 0/360 degrees; distant colours and grays remain identical',()=>{
  const frame=rgba(p(200,40,42),p(200,42,40),p(35,60,190),p(110,110,110),p(200,40,40,170),p(200,40,40,0));
  const orig=frame.slice();applyAdvancedGrade(frame,6,1,{redHue:100});
  const a=at(frame,0),b=at(frame,1);
  assert.ok(a[1]>90&&b[1]>90);assert.ok(Math.abs(a[1]-b[1])<=5);
  assert.deepEqual(at(frame,2),at(orig,2));assert.deepEqual(at(frame,3),at(orig,3));
  assert.equal(frame[19],170);assert.deepEqual(at(frame,5),at(orig,5));
});

test('tiny signed hue adjustments stay in the half-open hue circle at and around red seam',()=>{
  const original=rgba(p(200,40,40),p(200,40,41),p(200,41,40),p(255,0,0),p(100,40,40,150));
  for(const tiny of [Number.MIN_VALUE,-Number.MIN_VALUE,1e-15,-1e-15,1e-14,-1e-14,1e-13,-1e-13,1e-12,-1e-12]){
    const frame=original.slice();applyAdvancedGrade(frame,5,1,{redHue:tiny});
    assert.deepEqual(frame,original,`tiny red hue adjustment ${tiny} must not collapse red`);
  }
});

test('HSL selective saturation and lightness adjustments use hue bands independently',()=>{
  const a=rgba(p(200,40,40),p(40,160,40),p(110,100,100));const orig=a.slice();
  applyAdvancedGrade(a,3,1,{redSaturation:-100});assert.deepEqual(at(a,0),p(120,120,120));
  assert.deepEqual(at(a,1),at(orig,1));assert.ok(Math.abs(a[8]-orig[8])<=3,'near-neutral mask should reduce adjustment');
  const b=orig.slice();applyAdvancedGrade(b,3,1,{redLightness:50});
  assert.ok(meanRGB(at(b,0))>meanRGB(at(orig,0)));assert.deepEqual(at(b,1),at(orig,1));
  const c=rgba(p(200,120,40),p(200,40,40));const base=c.slice();applyAdvancedGrade(c,2,1,{orangeHue:100});
  assert.ok(c[1]>base[1]);assert.deepEqual(at(c,1),at(base,1));
});

test('all eight band centers respond and neighbouring hue transition is smooth',()=>{
  const inputs=[p(220,40,40),p(220,130,40),p(220,220,40),p(40,220,40),p(40,220,220),p(40,40,220),p(145,40,220),p(220,40,175)];
  for(let i=0;i<colours.length;i++){
    const q=rgba(inputs[i]);applyAdvancedGrade(q,1,1,{[colours[i]+'Saturation']:-100});
    assert.ok(Math.max(...at(q,0).slice(0,3))-Math.min(...at(q,0).slice(0,3))<=1,colours[i]);
  }
  const frame=rgba(p(220,83,40),p(220,85,40),p(220,87,40));
  applyAdvancedGrade(frame,3,1,{redHue:-60,orangeHue:60});
  for(let i=1;i<3;i++)for(let c=0;c<3;c++)assert.ok(Math.abs(frame[i*4+c]-frame[(i-1)*4+c])<8);
});

test('manual warm-colour correction and glow are conservative, preserve alpha, and do not touch neutral or cool pixels',()=>{
  const frame=rgba(p(160,108,83),p(76,49,34),p(40,95,170),p(100,100,100),p(255,255,255),p(190,120,90,0),p(160,108,83,120));
  const orig=frame.slice();applyAdvancedGrade(frame,7,1,{skinGlow:100});
  for(const i of [0,1,6]){
    const px=at(frame,i),before=at(orig,i);assert.notDeepEqual(px,before);
    assert.ok(meanRGB(px)>meanRGB(before));assert.ok(Math.max(...px.map((v,j)=>Math.abs(v-before[j])))<=15);
    assert.equal(px[3],before[3]);
  }
  for(const i of [2,3,4,5])assert.deepEqual(at(frame,i),at(orig,i));
  const correction=orig.slice();applyAdvancedGrade(correction,7,1,{skinHue:-40,skinSaturation:-35,skinLightness:-25});
  assert.notDeepEqual(at(correction,0),at(orig,0));for(const i of [2,3,4,5])assert.deepEqual(at(correction,i),at(orig,i));
});

test('spatial noise reduction reduces small luma impulse and texture adds bounded fine detail',()=>{
  const orig=tile(5,5,(x,y)=>p(x===2&&y===2?137:120,x===2&&y===2?137:120,x===2&&y===2?137:120));
  const denoise=orig.slice(),detail=orig.slice();
  applyAdvancedGrade(denoise,5,5,{noiseReduction:100});applyAdvancedGrade(detail,5,5,{texture:100});
  assert.ok(denoise[48]<137&&denoise[48]>120);assert.ok(detail[48]>137&&detail[48]<=147);
  assert.ok(Math.abs(denoise[44]-120)<=10);assert.ok(Math.abs(detail[44]-120)<=10);
  const soft=orig.slice();applyAdvancedGrade(soft,5,5,{texture:-100});assert.ok(soft[48]<137&&soft[48]>120);
  const cancelled=orig.slice();applyAdvancedGrade(cancelled,5,5,{texture:65,noiseReduction:75});assert.deepEqual(cancelled,orig);
});

test('clarity uses broader context, is signed, and preserves sharp colour boundaries and transparent neighbours',()=>{
  const orig=tile(9,9,(x,y)=>x>=3&&x<=5&&y>=3&&y<=5?p(110,110,110):p(90,90,90));
  const sharp=orig.slice(),soft=orig.slice();applyAdvancedGrade(sharp,9,9,{clarity:100});applyAdvancedGrade(soft,9,9,{clarity:-100});
  assert.ok(sharp[160]>110&&sharp[160]<=122);assert.ok(soft[160]<110&&soft[160]>=98);
  const edge=tile(8,8,(x)=>x<4?p(200,40,40):p(40,200,40));const e=edge.slice();
  applyAdvancedGrade(edge,8,8,{texture:100,clarity:100,noiseReduction:100});assert.deepEqual(edge,e);
  const hidden=rgba(p(240,240,240,0),p(120,110,100,125),p(3,3,3,0));const h=hidden.slice();
  applyAdvancedGrade(hidden,3,1,{texture:100,clarity:-100,noiseReduction:20});assert.deepEqual(hidden,h);
});

test('uniform, single pixel, row boundaries and alpha preservation for spatial controls',()=>{
  const uniform=tile(7,5,()=>p(231,169,97,230));const original=uniform.slice();
  applyAdvancedGrade(uniform,7,5,{texture:100,clarity:100,noiseReduction:100});assert.deepEqual(uniform,original);
  const singleton=rgba(p(90,100,120,41));const a=singleton.slice();applyAdvancedGrade(singleton,1,1,{texture:-100,clarity:100,noiseReduction:100});assert.deepEqual(singleton,a);
  const row=rgba(p(95,95,95),p(100,100,100),p(140,140,140),p(139,139,139));
  // Compare to an independently processed one-dimensional vertical strip;
  // both are valid different geometries, but no hidden alpha byte may change.
  const r=row.slice();applyAdvancedGrade(row,2,2,{texture:100,noiseReduction:80,clarity:-80});
  for(let i=3;i<row.length;i+=4)assert.equal(row[i],r[i]);
  const twoRows=rgba(p(100,100,100),p(100,100,100),p(130,130,130),p(100,100,100));
  const twoRowsCopy=twoRows.slice();applyAdvancedGrade(twoRows,2,2,{noiseReduction:100});
  // Upper-right neighbours are upper-left and lower-right, both same value.
  // Lower-left is not adjacent: no row-wrap/join artefact.
  assert.deepEqual(at(twoRows,1),at(twoRowsCopy,1));
});

test('deterministic mixed colour/spatial processing on a seeded frame preserves hidden/alpha bytes and grade metadata',()=>{
  let seed=0x1234;const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed>>>24;};
  const orig=tile(64,32,()=>p(rand(),rand(),rand(),rand()&7?rand():0));
  const grade=Object.freeze({redHue:10,orangeLightness:-10,blueSaturation:30,texture:30,clarity:-20,noiseReduction:40,skinHue:-30,skinGlow:100});
  const a=orig.slice(),b=orig.slice();applyAdvancedGrade(a,64,32,grade);applyAdvancedGrade(b,64,32,grade);
  assert.deepEqual(a,b);assert.notDeepEqual(a,orig);
  for(let i=0;i<a.length;i+=4){assert.equal(a[i+3],orig[i+3]);if(orig[i+3]===0)assert.deepEqual(at(a,i/4),at(orig,i/4));}
});

test('strict grade validation rejects unsupported fields, values, inherited, accessors and nonnumeric values before mutation',()=>{
  let invoked=0;const accessor=Object.defineProperty({},'redHue',{enumerable:true,get(){invoked++;return 50;}});
  const bad=[null,[],Object.create({redHue:30}),{unknown:0},{[Symbol('x')]:0},{redHue:'2'},{redHue:null},{redHue:NaN},{redHue:Infinity},{redHue:-101},{redHue:101},{skinGlow:-1},{noiseReduction:-1},accessor,Object.defineProperty({},'redHue',{value:2})];
  for(const grade of bad){const pixels=rgba(p(200,40,40));const before=pixels.slice();
    assert.throws(()=>applyAdvancedGrade(pixels,1,1,grade),/Invalid advanced grade/);assert.deepEqual(pixels,before);}
  assert.equal(invoked,0);
  // Snapshot the own data descriptor; do not invoke a proxy get trap to read
  // an alternate control value after checking it.
  const proxy=new Proxy({redHue:10},{get(){throw new Error('get trap');}});
  const actual=rgba(p(200,40,40)),expected=actual.slice();
  applyAdvancedGrade(actual,1,1,proxy);applyAdvancedGrade(expected,1,1,{redHue:10});assert.deepEqual(actual,expected);
});

test('strict image shape, resource bounds, typed-array and shared-buffer validation even for neutral grade',()=>{
  const data=rgba(p(1,2,3));
  for(const [w,h] of [[0,1],[1,0],[-2,1],[1.5,1],['1',1],[1,2],[NaN,1],[Infinity,1],[ADVANCED_GRADE_LIMITS.maxEdge+1,1],[1,ADVANCED_GRADE_LIMITS.maxEdge+1]]){
    assert.throws(()=>applyAdvancedGrade(data,w,h,{}),/Invalid bounded/);
  }
  assert.throws(()=>applyAdvancedGrade(new Uint8Array(data),1,1,{}),/Invalid bounded/);
  assert.throws(()=>applyAdvancedGrade(new DataView(new ArrayBuffer(4)),1,1,{}),/Invalid bounded/);
  const spoof=new Uint8ClampedArray(8);Object.defineProperty(spoof,'length',{value:4});
  assert.throws(()=>applyAdvancedGrade(spoof,1,1,{}),/Invalid bounded/);
  const shared=new Uint8ClampedArray(new SharedArrayBuffer(4));assert.throws(()=>applyAdvancedGrade(shared,1,1,{}),/local RGBA buffer/);
  const detached=new Uint8ClampedArray(4);structuredClone(detached.buffer,{transfer:[detached.buffer]});
  assert.throws(()=>applyAdvancedGrade(detached,1,1,{}),/Invalid bounded/);
  const exact=new Uint8ClampedArray(ADVANCED_GRADE_LIMITS.maxPixels*4);
  const edge=ADVANCED_GRADE_LIMITS.maxEdge;assert.ok(edge>=1280&&ADVANCED_GRADE_LIMITS.maxPixels>=1280*1280,'the largest saved file, square included');
  assert.equal(applyAdvancedGrade(exact,edge,edge,{}),exact);
  assert.throws(()=>applyAdvancedGrade(exact,edge,edge-1,{}),/Invalid bounded/);
});

// Freeze byte-for-byte reference behaviour from W22, commit ee5ad3668b7d7ee10197663ce86adfd62831c651
// (original module blob 4412a0132dfb79f492937a620d9b984bf51fcc20). This covers sparse
// and adjacent HSL sectors, fractional/seam controls, warm selection, mixed
// spatial adjustments and cancelling coefficients. Golden hashes avoid
// maintaining a second production implementation in the test suite.
test('optimized paths retain exact W22 decoded pixels, alpha and subview boundaries',()=>{
  let seed=0x36bc9a42;
  const byte=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed>>>24;};
  const grades=[
    {redHue:100},{redHue:-1e-15},{orangeSaturation:-100},{yellowHue:25.125,greenLightness:-66.25},
    {blueLightness:100,cyanHue:75},{purpleSaturation:1e-13,magentaLightness:-1e-13},
    Object.fromEntries(ADVANCED_GRADE_KEYS.slice(0,24).map((k,i)=>[k,(i*29%201)-100])),
    {skinHue:50,skinGlow:80},{skinSaturation:-15.125,skinLightness:-47.75},
    {texture:100,clarity:-100,noiseReduction:45},
    {redSaturation:-100,skinGlow:75,texture:40,clarity:-10,noiseReduction:13},
    {texture:65,noiseReduction:75},
    {texture:65,noiseReduction:75,orangeHue:-23.125,skinGlow:60},
    {texture:Number.MIN_VALUE,clarity:-Number.MIN_VALUE},
    {redHue:55,orangeSaturation:-25,greenLightness:75,magentaHue:-100}
  ];
  const digest=createHash('sha256');
  for(const [width,height] of [[1,1],[1,17],[17,1],[7,7],[8,4],[13,9],[64,37],[320,180]]){
    const frame=new Uint8ClampedArray(width*height*4);
    for(let i=0;i<width*height;i++){
      const x=i%width,y=Math.floor(i/width),c=(x*11+y*7)%128,j=i*4;
      // Alternate noisy and smooth regions, with partial/zero alpha.
      frame[j]=x%3===0?byte():c+70;
      frame[j+1]=x%3===0?byte():c+32;
      frame[j+2]=x%3===0?byte():c;
      frame[j+3]=i%7===0?0:i%11===0?byte():255;
    }
    // For each dimension use one subview (with sentinel bytes before/after)
    // and check that the transform returns exactly that view, not its backing.
    for(const grade of grades){
      const backing=new Uint8ClampedArray(frame.length+8).fill(253);
      const view=backing.subarray(4,4+frame.length);view.set(frame);
      assert.equal(applyAdvancedGrade(view,width,height,grade),view);
      assert.deepEqual(backing.subarray(0,4),new Uint8ClampedArray(4).fill(253));
      assert.deepEqual(backing.subarray(-4),new Uint8ClampedArray(4).fill(253));
      for(let i=3;i<frame.length;i+=4){
        assert.equal(view[i],frame[i]);
        if(frame[i]===0)for(let channel=1;channel<=3;channel++)assert.equal(view[i-channel],frame[i-channel]);
      }
      digest.update(view);
    }
  }
  assert.equal(digest.digest('hex'),'ed75c9a59f7013fa8b9242c3c57b1ef48249bacbdc46d9e0a256e96185115345');
});
