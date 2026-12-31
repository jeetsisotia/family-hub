import test from 'node:test';
import assert from 'node:assert/strict';
import * as core from '../../web/video-editor-core.mjs';
import {TEMPLATES127,TEMPLATE_KINDS127,applyTemplate127,clearTemplate127,templateOf127,templateWords127} from '../../web/video-templates.mjs';
import {ALL112,presetGrade112} from '../../web/video-presets.mjs';
import {textStyle124} from '../../web/video-text-styles.mjs';
import {JOIN_STYLES119} from '../../web/video-editor-core.mjs';
const project=(...long)=>long.reduce((p,d,i)=>core.addClip(p,{id:'s'+i,name:'v',width:640,height:360,duration:d,type:'video/mp4',size:9e5},'c'+i),core.newProject());
let n=0;const words={title:'Himachal 2027',end:'Thank you',newId:()=>'n'+n++};
test('W127 every template uses parts that exist, in a known group',()=>{
 for(const t of TEMPLATES127){assert.ok(ALL112.some(p=>p.id===t.preset),t.id);assert.ok(textStyle124(t.title)&&textStyle124(t.end),t.id);assert.ok(t.style==='blend'||JOIN_STYLES119.includes(t.style),t.id);assert.ok(TEMPLATE_KINDS127.some(([k])=>k===t.kind),t.id);}
 assert.equal(new Set(TEMPLATES127.map(t=>t.id)).size,TEMPLATES127.length);assert.equal(new Set(TEMPLATES127.map(t=>t.preset+t.strength)).size,TEMPLATES127.length);
});
test('W127 a template is recognised, can be changed for another and taken away',()=>{
 for(const long of [[6],[4,5,6],[.6,.5],[.2]]){const base=project(...long);let p=base;
  for(const t of TEMPLATES127){p=applyTemplate127(p,t.id,words).project;core.validateTextProject(p);core.buildTimeline(p);assert.equal(templateOf127(p),t.id,t.id+' '+long);assert.deepEqual(templateWords127(p),{title:'Himachal 2027',end:'Thank you'});assert.equal(p.clips.flatMap(c=>c.textCues??[]).length,2);
   for(const c of p.clips)for(const q of c.textCues??[])assert.ok(q.start>=c.start&&q.end<=c.end&&q.end>q.start);}
  p=clearTemplate127(p);assert.equal(templateOf127(p),null);assert.ok(p.clips.every(c=>!c.textCues&&!c.visualEffects?.dissolve&&!c.visualEffects?.fadeIn));}
});
test('W127 the two words of a single clip never lie over each other',()=>{
 for(const d of [.3,1,2,4,9]){const q=applyTemplate127(project(d),'trip',words).project.clips[0].textCues;assert.ok(q[0].end<=q[1].start+1e-9,String(d));}
});
test('W127 own colours and own words stay, and nothing is written without words',()=>{
 let p=project(4,4);p=core.editClip(p,'c1',{grade:{contrast:33}});const own={id:'mine',kind:'title',text:'Mine',start:1,end:2,style:{...textStyle124('bold').style}};p=core.setTextCue(p,'c0',own);
 const r=applyTemplate127(p,'sunset',{title:' ',end:'',newId:words.newId});assert.equal(r.project.clips[1].grade.contrast,33);assert.match(r.notes.join(),/1 clip keeps/);assert.deepEqual(r.project.clips[0].textCues.map(q=>q.id),['mine']);
 for(const [k,v] of Object.entries(presetGrade112('sunset',70)))assert.equal(r.project.clips[0].grade[k]??0,v);
 assert.equal(clearTemplate127(r.project).clips[1].grade.contrast,33);assert.equal(clearTemplate127(r.project).clips[0].textCues.length,1);
});
test('W127 a preset chosen by hand is not taken for a template',()=>{assert.equal(templateOf127(core.editClip(project(4),'c0',{grade:presetGrade112('sea',80)})),null);});
