import test from 'node:test';
import assert from 'node:assert/strict';
import * as core from '../../web/video-editor-core.mjs';
import {frameSchedule52} from '../../web/video-offline-export.mjs';
const film=(w=3840,h=2160)=>core.addClip(core.newProject(),{id:'s',name:'a.mp4',type:'video/mp4',size:9,duration:10,width:w,height:h},'c');
const settings=(more={})=>({profile:'qhd',format:'mp4',fps:25,bitrate:0,audioBitrate:128000,mode:'encode',encoder:'auto',...more});
const plan=(p,more)=>core.advancedExportPlan51(p,core.experimentalSequenceExportPlan(p),settings(more));
test('W125 1440p is 2560 on the long side, wide and upright, and never enlarges',()=>{
 for(const [w,h,want] of [[3840,2160,[2560,1440]],[2160,3840,[1440,2560]],[1920,1080,[1920,1080]]]){const x=plan(film(w,h));assert.deepEqual([x.width,x.height],want);}
 assert.match(core.exportNotes99(film(1920,1080),plan(film(1920,1080)),'qhd').join(' '),/not 1440p/);
});
test('W125 every rate has evenly spaced pictures that add up to the whole length',()=>{
 for(const fps of core.RATES125){const p=plan(film(),{fps}),f=frameSchedule52(p),end=f.at(-1);assert.equal(f.length,10*fps);assert.equal(end.timestamp+end.duration,1e7);
  f.forEach((x,i)=>assert.equal(x.timestamp,Math.round(i*1e6/fps)));assert.equal(f.findIndex((x,i)=>i&&x.key),2*fps);}
 for(const fps of [0,23,29.97,48,120,'30'])assert.throws(()=>core.exportSettings51(settings({fps})),/Invalid export settings/);
});
test('W125 the faster rates use the faster codec level and are refused when a recording falls behind',()=>{
 const only=want=>t=>t===want||t==='video/mp4;codecs=vp9,opus';
 for(const [fps,level] of [[24,'33'],[25,'33'],[30,'33'],[50,'34'],[60,'34']]){const want='video/mp4;codecs=avc1.6400'+level+',mp4a.40.2';assert.equal(core.compatibleMime90('video/mp4',plan(film(),{fps}),only(want)),want);}
 assert.throws(()=>core.verifyFrameCadence51({fps:50,duration:4},160),/50 FPS/);core.verifyFrameCadence51({fps:50,duration:4},170);core.verifyFrameCadence51({fps:24,duration:4},1);
});
test('W125 a note says when a rate does not fit the filmed one',()=>{
 const say=(fps,rate)=>core.exportNotes99(film(),plan(film(),{fps}),'qhd',new Map([['s',rate]])).join(' ');
 assert.match(say(24,30),/not filmed at 24 FPS/);assert.match(say(25,29.97),/not filmed at 25 FPS/);assert.doesNotMatch(say(25,50)+say(25,25)+say(24,23.976)+say(30,25),/not filmed/);assert.match(say(50,25),/25 different pictures a second. At 50 FPS/);assert.doesNotMatch(say(50,50),/different pictures/);
});
