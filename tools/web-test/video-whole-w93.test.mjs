import test from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../../web/video-editor-core.mjs';
import {wholeVideo93,setWholeVideo93,WHOLE93} from '../../web/video-whole.mjs';
const three=()=>['a','b','c'].reduce((p,id)=>m.addClip(p,{id:'s'+id,name:id+'.mp4',size:1000,type:'video/mp4',duration:4,width:640,height:360},id),m.newProject());
test('W93 a look, vignette and grain reach every clip and leave no trace when removed',()=>{
 const p=three(),on=setWholeVideo93(p,{look:'warm-film',mix:.5,vignette:.3,grain:.2});
 for(const c of on.clips){assert.equal(c.effects42.color47.look,'warm-film');assert.equal(c.effects42.color47.mix,.5);assert.equal(c.effects42.color48.vignette.amount,.3);assert.equal(c.effects42.color48.grain.amount,.2);}
 assert.deepEqual(wholeVideo93(on),{own:0,look:'warm-film',mix:.5,vignette:.3,grain:.2,dissolve:0,style:'blend',fadeIn:0,fadeOut:0});
 assert.deepEqual(setWholeVideo93(on,{look:'none',mix:1,vignette:0,grain:0}),p);assert.deepEqual(wholeVideo93(p),{own:0,...WHOLE93});
});
test('W93 a clip changed by hand keeps its own setting; a clip added later follows',()=>{
 let p=setWholeVideo93(three(),{look:'warm-film'});p=m.setClipTools(p,'b',{color47:{...m.COLOR47_DEFAULT,look:'monochrome'}});
 p=m.addClip(p,{id:'sd',name:'d.mp4',size:1000,type:'video/mp4',duration:4,width:640,height:360},'d');assert.equal(wholeVideo93(p).own,1);
 assert.deepEqual(setWholeVideo93(p,{look:'cool-teal'}).clips.map(c=>c.effects42.color47.look),['cool-teal','monochrome','cool-teal','cool-teal']);
});
test('W93 fades belong to the two ends and transitions to the joins',()=>{
 const p=setWholeVideo93(three(),{fadeIn:1,fadeOut:2,dissolve:.5});
 assert.deepEqual(p.clips.map(c=>c.visualEffects),[{fadeIn:1,fadeOut:0,dissolve:0},{fadeIn:0,fadeOut:0,dissolve:.5},{fadeIn:0,fadeOut:2,dissolve:.5}]);
 assert.equal(setWholeVideo93(p,{dissolve:.5}),p,'no change, no undo step');
 assert.throws(()=>setWholeVideo93(p,{shake:1}),/Unknown/);assert.throws(()=>setWholeVideo93(m.newProject(),{look:'none'}),/Add a video/);assert.throws(()=>setWholeVideo93(p,{fadeIn:9}));
});
test('W93 single settings such as an imported colour table or a tuned curve survive',()=>{
 const curves={...m.COLOR48_DEFAULT.curves,master:[0,.2,.5,.8,1]};let p=m.setClipTools(three(),'a',{color48:{...m.COLOR48_DEFAULT,curves}});
 p=setWholeVideo93(setWholeVideo93(p,{vignette:.4}),{vignette:0});assert.deepEqual(p.clips[0].effects42.color48.curves.master,[0,.2,.5,.8,1]);assert.equal(p.clips[1].effects42,undefined);
});
