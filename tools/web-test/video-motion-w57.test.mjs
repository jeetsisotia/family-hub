import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import * as m from '../../web/video-editor-core.mjs';
import * as d from '../../web/video-draft.mjs';
import {VIDEO_DRAFT_FINGERPRINT_ALGORITHM as algorithm} from '../../web/video-draft-fingerprint.mjs';
const src={id:'s',name:'clip.mp4',duration:10,width:640,height:360,size:1000,type:'video/mp4'};
const image={id:'img',name:'overlay.png',duration:0,width:200,height:100,size:1000,type:'image/png'};
const moving={...src,id:'pip',duration:4};
const one=()=>m.addClip(m.newProject(),src,'c');
const title=(motion=m.GRAPHIC_MOTION_TEMPLATES.pop)=>({id:'q',kind:'title',start:1,end:5,text:'SARAH',style:{...m.TEXT_DEFAULT_STYLE},placement:{x:.5,y:.5},motion});
const withLayer=(source=image)=>m.addVisualLayer(one(),'c',source,'l');
const approx=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,`${a} != ${b}`);

test('W57 shared motion templates have bounded smooth edges, playback speed scaling and short cue behavior',()=>{
 for(const motion of Object.values(m.GRAPHIC_MOTION_TEMPLATES)){
  const q=title(motion),start=m.graphicMotionAt(q,1),middle=m.graphicMotionAt(q,3),end=m.graphicMotionAt(q,5);
  assert.equal(start.alpha,0);assert.equal(middle.alpha,1);assert.equal(end.alpha,0);
  for(const t of [1,1.01,1.5,2,3,4,4.75,5]){const a=m.graphicMotionAt(q,t);assert.ok(a.alpha>=0&&a.alpha<=1&&a.scale>=.65&&a.scale<=1.08&&Math.abs(a.x)<=.18&&Math.abs(a.y)<=.12);}
  assert.equal(m.graphicMotionAt({...q,start:1,end:1.1},1.05).alpha,1);
  approx(m.graphicMotionAt(q,1+motion.duration).alpha,1);
  approx(m.graphicMotionAt(q,1+motion.duration,2).alpha,.5);
 }
 assert.ok(Object.isFrozen(m.GRAPHIC_TITLE_TEMPLATES.motionHeadline.motion));
 const slide=m.graphicMotionAt(title(m.GRAPHIC_MOTION_TEMPLATES.slide),1.1);assert.ok(slide.x<0);
 assert.ok(m.graphicMotionAt(title(),1.1).scale<1);
});

test('W57 strict motion validation, immutable edits, animated hit testing and removal',()=>{
 const p=withLayer(),motion={preset:'slide',duration:.5};
 const next=m.editVisualLayer(p,'c','l',{motion});motion.duration=1;
 const c=next.clips[0],layer=c.visualLayers[0];assert.equal(layer.motion.duration,.5);assert.equal(p.clips[0].visualLayers[0].motion,undefined);assert.ok(Object.isFrozen(layer.motion));
 const a=m.animatedVisualLayer(layer,.1);assert.ok(a.x<layer.x&&a.opacity<layer.opacity);
 assert.equal(m.hitVisualLayer(c,0,640,360,{x:layer.x,y:layer.y}),null);
 assert.equal(m.hitVisualLayer(c,.1,640,360,{x:a.x,y:a.y}).id,'l');
 assert.deepEqual(m.editVisualLayer(next,'c','l',{motion:null}),p);
 for(const bad of [{preset:'unknown',duration:1},{preset:'pop',duration:0},{preset:'rise',duration:Infinity},{preset:'pop',duration:6},{preset:'rise',duration:1,extra:true},null]){
  assert.throws(()=>m.setTextCue(one(),'c',title(bad)));
  if(bad!==null)assert.throws(()=>m.editVisualLayer(p,'c','l',{motion:bad}));
 }
 let reads=0;assert.throws(()=>m.validateGraphicMotion({get preset(){reads++;return 'rise';},duration:1}));assert.equal(reads,0);
});

test('W57 plain and verified drafts preserve animated title and still/moving layers, fail closed on downgrade',()=>{
 for(const source of [image,moving]){
  let p=m.editVisualLayer(withLayer(source),'c','l',{motion:m.GRAPHIC_MOTION_TEMPLATES.drift});
  p=m.setTextCue(p,'c',title());const plain=d.serializeVideoDraft(p),raw=JSON.parse(plain);
  assert.equal(raw.version,42);assert.deepEqual(d.parseVideoDraft(plain).project,p);
  const verified=d.serializeVerifiedVideoDraft(p,[src,source].map(s=>({sourceId:s.id,fingerprint:algorithm+':'+ 'a'.repeat(64)})));
  assert.equal(JSON.parse(verified).version,43);assert.deepEqual(d.parsePortableVideoDraft(verified).project,p);assert.throws(()=>d.parseVideoDraft(verified));
  for(const version of [12,14,18,20,40])assert.throws(()=>d.parseVideoDraft(JSON.stringify({...raw,version})));
  const bad=structuredClone(raw);bad.clips[0].visualLayers[0].motion.duration=-1;assert.throws(()=>d.parseVideoDraft(JSON.stringify(bad)));
  const plan=m.sequenceExportPlan(p);assert.deepEqual(plan.segments[0].clip.visualLayers,p.clips[0].visualLayers);assert.deepEqual(plan.segments[0].clip.textCues,p.clips[0].textCues);assert.equal(m.originalCopyPlan(p),null);
  const split=m.splitClip(p,'c',3,'b');assert.deepEqual(split.clips[1].textCues[0].motion,title().motion);assert.deepEqual(split.clips[1].visualLayers[0].motion,p.clips[0].visualLayers[0].motion);
 }
 const plain=JSON.parse(d.serializeVideoDraft(one()));assert.throws(()=>d.parseVideoDraft(JSON.stringify({...plain,version:42})));
 assert.throws(()=>m.setTextCue(one(),'c',{...title(),motion:undefined}));
});

test('W57 canvas compositor emits the same transformed drawing operations from preview and export snapshots',async()=>{
 const script=await readFile(new URL('../../web/video-studio.mjs',import.meta.url),'utf8');
 const sources=new Map([['img',{bitmap:{width:200,height:100}}]]);
 const drawLayer=runInNewContext(script.slice(script.indexOf('function drawVisualLayers('),script.indexOf('function drawTitle('))+';drawVisualLayers',{editorCore:m,clipSpeed:m.clipSpeed,sources});
 const drawText=runInNewContext(script.slice(script.indexOf('function drawTimedText('),script.indexOf('let textOwner='))+';drawTimedText',{editorCore:m,clipSpeed:m.clipSpeed});
 let p=m.editVisualLayer(withLayer(),'c','l',{start:1,end:5,motion:m.GRAPHIC_MOTION_TEMPLATES.slide});p=m.setTextCue(p,'c',title());
 const calls=[],ctx={depth:0,save(){this.depth++;calls.push(['save']);},restore(){this.depth--;calls.push(['restore']);},translate(...a){calls.push(['translate',...a]);},scale(...a){calls.push(['scale',...a]);},rotate(...a){calls.push(['rotate',...a]);},measureText(s){return {width:s.length*10};},drawImage(_bmp,...a){calls.push(['image',this.globalAlpha,...a]);},fillRect(...a){calls.push(['rect',this.globalAlpha,...a]);},fillText(...a){calls.push(['text',this.globalAlpha,...a]);}};
 const render=c=>{calls.length=0;drawLayer(ctx,640,360,c,1.1);const hits=drawText(ctx,640,360,c,1.1,'title');assert.equal(ctx.depth,0);return {calls:structuredClone(calls),hits};};
 const preview=render(p.clips[0]),encoded=render(m.exportPlan(p).clip);
 assert.deepEqual(preview,encoded);const hit=preview.hits[0],motion=m.graphicMotionAt(title(),1.1);
 assert.ok(preview.calls.some(a=>a[0]==='scale'&&a[1]===motion.scale));
 assert.ok(preview.calls.some(a=>a[0]==='image'&&a[1]>0&&a[1]<1));
 approx(hit.baseX,.5);approx(hit.width,hit.baseWidth*motion.scale);
 assert.deepEqual(Array.from(drawText(ctx,640,360,p.clips[0],1,'title')),[]);
 const fail={...ctx,drawImage(){throw new Error('draw failure');}};
 assert.throws(()=>drawLayer(fail,640,360,p.clips[0],1.1),/draw failure/);assert.equal(fail.depth,0);
});

test('W57 graphics controls and reusable title templates are available in the local editor',async()=>{
 const html=await readFile(new URL('../../web/video-studio.html',import.meta.url),'utf8');
 for(const prefix of ['textCue','visualLayer']){assert.match(html,new RegExp('id="'+prefix+'Motion"'));assert.match(html,new RegExp('id="'+prefix+'MotionDuration"'));}
 for(const key of Object.keys(m.GRAPHIC_TITLE_TEMPLATES)){assert.match(html,new RegExp('value="'+key+'"'));assert.doesNotThrow(()=>m.setTextCue(one(),'c',{...title(),...m.GRAPHIC_TITLE_TEMPLATES[key]}));}
});
