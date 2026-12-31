import test from 'node:test';
import assert from 'node:assert/strict';
import {NEUTRAL,copyCorrection109,pasteCorrection109,clipAdvancedGrade,editClip} from '../../web/video-editor-core.mjs';
const clip=(id,grade={},extra={})=>({id,source:{id:'s'+id,duration:3,width:1920,height:1080},start:0,end:3,grade:{...NEUTRAL,...grade},volume:.7,title:id,...extra});
test('copy/paste correction preserves source, timeline, title, audio and history input',()=>{
 const p={clips:[clip('a',{saturation:70}),clip('b',{brightness:-12}),clip('c')]};
 const from=editClip(p,'a',{advancedGrade:{redHue:30}});
 const copied=copyCorrection109(from.clips[0]);
 assert.ok(Object.isFrozen(copied.grade));assert.ok(Object.isFrozen(copied.advancedGrade));
 const next=pasteCorrection109(from,['b','c'],copied);
 for(const i of [1,2]){assert.deepEqual(next.clips[i].grade,from.clips[0].grade);assert.equal(clipAdvancedGrade(next.clips[i]).redHue,30);assert.equal(next.clips[i].source,from.clips[i].source);assert.equal(next.clips[i].volume,.7);assert.equal(next.clips[i].title,from.clips[i].title);}
 assert.equal(from.clips[1].grade.brightness,-12);assert.equal(pasteCorrection109(next,['b','c'],copied),next);
});
test('all-clip paste is atomic when any target has incompatible effects',()=>{
 const p={clips:[clip('a'),clip('b'),clip('c',{}, {effects42:{}})]};
 const from=editClip(p,'a',{advancedGrade:{redHue:30}}), copied=copyCorrection109(from.clips[0]);
 assert.throws(()=>pasteCorrection109(from,['b','c'],copied),/Remove W42 effects/);
 assert.equal(clipAdvancedGrade(from.clips[1]).redHue,0);
 assert.equal(from.clips[2].effects42,p.clips[2].effects42);
});
test('neutral correction clears existing advanced adjustment and preserves effects-only clips',()=>{
 const p={clips:[clip('a'),clip('b'),clip('c',{saturation:60},{effects42:{}})]};
 const from=editClip(p,'b',{advancedGrade:{greenHue:22}});
 const next=pasteCorrection109(from,['b','c'],copyCorrection109(from.clips[0]));
 assert.equal(Object.hasOwn(next.clips[1],'advancedGrade'),false);assert.equal(next.clips[2].grade.saturation,0);assert.equal(next.clips[2].effects42,from.clips[2].effects42);
});
test('forged clipboard cannot edit other clip fields or submit partial/accessor correction',()=>{
 const p={clips:[clip('a'),clip('b')]}, c=copyCorrection109(p.clips[0]);
 for(const bad of [{...c,title:'FORGED',volume:0,start:1},{...c,grade:{brightness:1}},{...c,grade:{...c.grade,brightness:undefined}},{...c,advancedGrade:{redHue:2}},{...c,grade:{...c.grade,get brightness(){throw Error('accessor invoked');}}}])assert.throws(()=>pasteCorrection109(p,['b'],bad),/Invalid /);
 assert.equal(p.clips[1].title,'b');assert.equal(p.clips[1].start,0);assert.equal(p.clips[1].volume,.7);
});
