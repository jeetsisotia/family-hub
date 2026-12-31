// W119: slide, slide up, wipe and zoom between clips.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../../web/video-editor-core.mjs';
import {wholeVideo93,setWholeVideo93} from '../../web/video-whole.mjs';
const video=id=>({id,name:id+'.mp4',type:'video/mp4',size:9e6,duration:6,width:1280,height:720}),three=()=>['a','b','c'].reduce((p,id)=>m.addClip(p,video('s'+id),id),m.newProject());
test('W119 a way of changing is stored beside its length; the blend of before stays as it was',()=>{
 const p=three(),plain=m.editVisualEffects(p,'b',{dissolve:.5});assert.deepEqual(plain.clips[1].visualEffects,{fadeIn:0,fadeOut:0,dissolve:.5});assert.equal(m.joinStyle119(plain.clips[1]),'blend');
 assert.equal(m.editVisualEffects(plain,'b',{style:'blend'}),plain,'nothing to undo');
 for(const style of m.JOIN_STYLES119){const q=m.editVisualEffects(plain,'b',{style});assert.equal(q.clips[1].visualEffects.style,style);assert.equal(m.joinStyle119(q.clips[1]),style);
  assert.deepEqual(m.editVisualEffects(q,'b',{style:'blend'}).clips[1].visualEffects,plain.clips[1].visualEffects);assert.equal(m.editVisualEffects(q,'b',{dissolve:0}).clips[1].visualEffects,undefined);
  const cut=m.splitClip(q,'b',3,'d');assert.equal(m.joinStyle119(cut.clips[1]),style);assert.equal(m.joinStyle119(cut.clips[2]),'blend');}
 assert.throws(()=>m.editVisualEffects(p,'b',{dissolve:.5,style:'spin'}),/Invalid visual effect/);
 assert.throws(()=>m.clipVisualEffects({visualEffects:{fadeIn:0,fadeOut:0,dissolve:.5,style:'spin'}}),/Invalid transition/);assert.throws(()=>m.clipVisualEffects({visualEffects:{fadeIn:1,fadeOut:0,dissolve:0,style:'wipe'}}),/Invalid transition/);
});
test('W119 one choice for the whole video keeps a clip that was set by hand',()=>{
 let p=setWholeVideo93(three(),{style:'slide',dissolve:.5});assert.deepEqual(p.clips.map(m.joinStyle119),['blend','slide','slide']);assert.deepEqual([wholeVideo93(p).style,wholeVideo93(p).dissolve],['slide',.5]);
 p=setWholeVideo93(p,{style:'blend'});assert.deepEqual(p.clips.map(m.joinStyle119),['blend','blend','blend']);
 const own=m.editVisualEffects(setWholeVideo93(m.addClip(three(),video('sd'),'d'),{dissolve:.5,style:'slide'}),'b',{style:'zoom'}),q=setWholeVideo93(own,{style:'wipe'});assert.deepEqual(q.clips.map(m.joinStyle119),['blend','zoom','wipe','wipe']);
});
test('W119 both pictures together always fill the frame',()=>{
 const seen=[];const ctx={canvas:'next',save(){},restore(){},beginPath(){},clip(){},rect(...r){seen.push(['clip',...r]);},drawImage(i,...r){seen.push([i,...r]);}};
 for(const part of [0,.1,.37,.5,.99,1]){seen.length=0;m.drawJoin119(ctx,'old',101,57,'slide',part);const [[,x],[,left,,w]]=seen;assert.equal(left+w,x,'no gap at '+part);
  seen.length=0;m.drawJoin119(ctx,'old',101,57,'rise',part);assert.equal(seen[1][2]+57,seen[0][2]);}
 seen.length=0;m.drawJoin119(ctx,'old',100,50,'slide',0);assert.deepEqual(seen,[['next',100,0],['old',-0,-0,100,50]].map(r=>r));
 seen.length=0;m.drawJoin119(ctx,'old',100,50,'wipe',1);assert.deepEqual(seen,[]);
});
