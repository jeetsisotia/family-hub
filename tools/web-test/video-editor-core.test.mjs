import test from 'node:test';
import assert from 'node:assert/strict';
const m = await import('../../web/video-editor-core.mjs').catch(() => ({}));
const src = {id:'s1',name:'clip.mp4',duration:10,width:1920,height:1080,size:1000,type:'video/mp4'};
test('import creates immutable full clip with safe neutral adjustments', () => {
 const clean = m.newProject(); const p = m.addClip(clean, src, 'c1');
 assert.deepEqual(clean.clips, []); assert.equal(p.clips[0].end,10);
 assert.deepEqual(p.clips[0].grade, {brightness:0,contrast:0,saturation:0});
 assert.equal(p.clips[0].volume,1); assert.equal(p.clips[0].title,'');
});
test('trim and split keep source boundaries and preserve grade', () => {
 let p=m.addClip(m.newProject(),src,'c1');
 p=m.editClip(p,'c1',{start:2,end:8,grade:{brightness:12,contrast:0,saturation:10},title:'Hello'});
 const q=m.splitClip(p,'c1',5,'c2');
 assert.deepEqual(q.clips.map(c=>[c.start,c.end,c.title,c.grade.brightness]),[[2,5,'Hello',12],[5,8,'Hello',12]]);
 assert.equal(p.clips.length,1); assert.equal(m.totalDuration(q),6);
 assert.throws(()=>m.splitClip(q,'c2',8,'c3'));
});
test('reorder/delete do not modify original or accept unknown/duplicate IDs', () => {
 const p=m.addClip(m.addClip(m.newProject(),src,'c1'),{...src,id:'s2'},'c2');
 assert.deepEqual(m.moveClip(p,'c2',-1).clips.map(c=>c.id),['c2','c1']);
 assert.deepEqual(m.removeClip(p,'c1').clips.map(c=>c.id),['c2']);
 assert.deepEqual(p.clips.map(c=>c.id),['c1','c2']);
 assert.throws(()=>m.addClip(p,src,'c1')); assert.throws(()=>m.removeClip(p,'unknown'));
});
test('unsupported media, malformed intervals and overlarge inputs are rejected', () => {
 for(const patch of [{duration:NaN},{duration:Infinity},{duration:0},{width:0},{size:0},{size:400*1024*1024},{type:'text/html'}]) assert.throws(()=>m.validateSource({...src,...patch}));
 const p=m.addClip(m.newProject(),src,'c1');
 for(const patch of [{start:-1},{end:11},{start:7,end:7},{end:NaN},{grade:{brightness:Infinity}},{volume:-1},{title:'x'.repeat(121)}]) assert.throws(()=>m.editClip(p,'c1',patch));
});
test('filter neutral, positive and negative controls; invalid values fail', () => {
 assert.equal(m.gradeFilter({brightness:0,contrast:0,saturation:0}),'brightness(1) contrast(1) saturate(1)');
 assert.equal(m.gradeFilter({brightness:20,contrast:-30,saturation:10}),'brightness(1.2) contrast(0.7) saturate(1.1)');
 assert.throws(()=>m.gradeFilter({brightness:101,contrast:0,saturation:0}));
});
test('export size limits landscape portrait and never upscales', () => {
 assert.deepEqual(m.renderSize(1920,1080,1280),{width:1280,height:720});
 assert.deepEqual(m.renderSize(1080,1920,1280),{width:720,height:1280});
 assert.deepEqual(m.renderSize(321,241,1280),{width:320,height:240});
});
test('bounded export plan refuses split/merged sequence until supported', () => {
 const p=m.addClip(m.newProject(),src,'c1');
 assert.equal(m.exportPlan(p).duration,10);
 assert.throws(()=>m.exportPlan(m.splitClip(p,'c1',5,'c2')));
 assert.throws(()=>m.exportPlan(m.addClip(m.newProject(),{...src,duration:61},'c1')));
 assert.throws(()=>m.exportPlan(m.editClip(p,'c1',{end:.5})));
});
test('MIME selection is ordered and returns null when browser cannot encode', ()=> {
 assert.equal(m.pickMime(t=>t==='video/mp4'),'video/mp4');
 assert.equal(m.pickMime(t=>t==='video/webm;codecs=vp8,opus'),'video/webm;codecs=vp8,opus');
 assert.equal(m.pickMime(()=>false),null);
});
