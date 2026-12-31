import test from 'node:test';
import assert from 'node:assert/strict';
import {PRESETS112,ALL112,GRADE_KEYS112,presetGrade112,presetOf112} from '../../web/video-presets.mjs';
import {gradeFilter,applyBasic92,applyTone} from '../../web/video-editor-core.mjs';
test('presets: every category has kinds, every kind three presets, all names and ids once',()=>{
  assert.equal(PRESETS112.length,5);for(const c of PRESETS112){assert.equal(c.kinds.length,3,c.id);for(const k of c.kinds)assert.equal(k.presets.length,3,k.id);}
  assert.equal(new Set(ALL112.map(p=>p.id)).size,45);
  for(const c of PRESETS112)for(const k of c.kinds)assert.equal(new Set(k.presets.map(p=>p.name)).size,3);
});
test('presets: only known sliders, whole numbers in range, accepted by the editor',()=>{
  for(const p of ALL112){assert.ok(Object.entries(p.grade).every(([k,v])=>GRADE_KEYS112.includes(k)&&Number.isInteger(v)&&Math.abs(v)<=100),p.id);const g=presetGrade112(p.id);assert.deepEqual(Object.keys(g),[...GRADE_KEYS112]);gradeFilter(g);}
});
test('presets: a clip names its preset and strength from its values alone',()=>{
  for(const p of ALL112)for(let s=10;s<=100;s+=10){const r=presetOf112(presetGrade112(p.id,s));assert.deepEqual([r?.id,r?.strength],[p.id,s]);}
  assert.equal(presetOf112({}),null);assert.equal(presetOf112({brightness:1,contrast:99}),null);assert.equal(presetOf112(null),null);
  assert.throws(()=>presetGrade112('nothing'));for(const s of [0,110,55,NaN])assert.throws(()=>presetGrade112('golden',s));
});
test('presets: each one changes the picture, none makes it black or white, and black & white has no colour',()=>{
  for(const p of ALL112){const d=Uint8ClampedArray.from([200,150,120,255,60,90,140,255,120,120,120,255,30,60,30,255]),first=[...d],g=presetGrade112(p.id);applyBasic92(d,g);applyTone(d,g);
    assert.ok(first.some((v,i)=>Math.abs(v-d[i])>=4),p.id+' does nothing');const mean=d.reduce((a,b)=>a+b)/4-255;assert.ok(mean>90&&mean<560,p.id+' '+mean);
    if(p.category==='mono'&&p.kind!=='tinted')for(let i=0;i<16;i+=4)assert.ok(Math.max(d[i],d[i+1],d[i+2])-Math.min(d[i],d[i+1],d[i+2])<=2,p.id);}
});
