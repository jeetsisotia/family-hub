import test from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../../web/video-editor-core.mjs';
import {serializeVideoDraft,parseVideoDraft} from '../../web/video-draft.mjs';
const source=(id,width=1280,height=720)=>({id,name:id+'.mp4',type:'video/mp4',size:1000,duration:4,width,height});
const project=()=>m.setProjectAspect(m.addClip(m.addClip(m.newProject(),source('a'),'a'),source('b'),'b'),'9:16');
const place=(c,w=1280,h=720,ow=720,oh=1280)=>({fit:m.clipFit93(c,w,h,ow,oh),crop:m.clipCrop93(c,0,w,h,ow,oh)});
test('W93 a clip without framing keeps the old place, and choosing Fit leaves no record',()=>{
 const p=project(),c=p.clips[0];assert.deepEqual(place(c).fit,m.fitFrame(1280,720,720,1280));assert.deepEqual(place(c).crop,{x:0,y:0,width:1280,height:720});
 const filled=m.setFraming93(p,'a',{mode:'fill',x:.5,y:.5});assert.equal(Object.hasOwn(m.setFraming93(filled,'a',null).clips[0],'framing'),false);assert.equal(m.setFraming93(p,'a',null),p);
 assert.equal(Object.hasOwn(filled.clips[1],'framing'),false);assert.equal(m.setFraming93(filled,'a',{mode:'fill',x:.5,y:.5}),filled);
});
test('W93 fill and crop cover the shape without stretching and stay inside the picture',()=>{
 for(const [w,h] of [[1280,720],[720,1280],[640,640],[1919,817]])for(const [ow,oh] of [[720,1280],[1280,720],[1080,1080],[864,1080]])for(const f of [{mode:'fill',x:0,y:1},{mode:'fill',x:1,y:0},{mode:'crop',x:.3,y:.7,zoom:2.5},{mode:'crop',x:1,y:1,zoom:4}]){
  const {fit,crop}=place({framing:f},w,h,ow,oh);assert.deepEqual(fit,{width:ow,height:oh,left:0,top:0});
  assert.ok(Math.abs(crop.width/crop.height-ow/oh)<1e-9);assert.ok(crop.x>=-1e-9&&crop.y>=-1e-9&&crop.x+crop.width<=w+1e-6&&crop.y+crop.height<=h+1e-6);
 }
});
test('W93 blurred background shows the whole picture as large as fits, over a copy that covers',()=>{
 const c={framing:{mode:'blur'}},{fit,crop}=place(c,320,180);assert.deepEqual(fit,{width:720,height:405,left:0,top:437});assert.deepEqual(crop,{x:0,y:0,width:320,height:180});
 const back=m.backdropRect93(c,320,180,720,1280);assert.ok(Math.abs(back.width/back.height-720/1280)<1e-9);assert.equal(m.backdropRect93({},320,180,720,1280),null);
});
test('W93 animated zoom moves inside the chosen framing',()=>{
 const c={framing:{mode:'fill',x:0,y:0},start:0,end:4,motionKeys:[{time:0,zoom:2,x:1,y:1}]},{crop}=place(c);assert.ok(Math.abs(crop.width-202.5)<1e-9);assert.ok(Math.abs(crop.x-202.5)<1e-9);assert.equal(crop.y,360);
});
test('W93 framing reaches every export plan and survives a saved draft; older versions refuse it',()=>{
 const p=m.setFraming93(m.setFraming93(project(),'a',{mode:'crop',x:.2,y:.4,zoom:2}),'b',{mode:'blur'});
 const plan=m.sequenceRenderPlan(p);assert.deepEqual(plan.segments[0].fit,{width:plan.width,height:plan.height,left:0,top:0});assert.deepEqual(plan.segments[0].clip.framing,p.clips[0].framing);assert.equal(plan.segments[1].clip.framing.mode,'blur');
 assert.equal(m.originalCopyPlan({clips:[p.clips[0]]}),null);
 const text=serializeVideoDraft(p),doc=JSON.parse(text);assert.equal(doc.version,52);assert.deepEqual(parseVideoDraft(text).project.clips.map(c=>c.framing),p.clips.map(c=>c.framing));
 for(const version of [1,24,44,50])assert.throws(()=>parseVideoDraft(JSON.stringify({...doc,version})));
 const plain=JSON.parse(serializeVideoDraft(project()));assert.equal(plain.version,1);assert.throws(()=>parseVideoDraft(JSON.stringify({...plain,version:52})));
});
test('W93 broken framing and smart crop together are refused',()=>{
 const p=project();for(const f of [{mode:'stretch'},{mode:'fill'},{mode:'fill',x:2,y:0},{mode:'fill',x:NaN,y:0},{mode:'crop',x:0,y:0,zoom:9},{mode:'blur',x:0},{mode:'fill',x:0,y:0,extra:1}])assert.throws(()=>m.setFraming93(p,'a',f));
 assert.throws(()=>m.setFraming93(p,'missing',{mode:'blur'}));
});
test('W93 custom shapes keep their ratio',()=>{
 for(const [a,r] of [['3:2',1.5],['21:9',21/9],['1:3',1/3],['2:3',2/3]]){const p=m.setProjectAspect(project(),a),s=m.projectFrameSize(p,p.clips[0],1280);assert.ok(Math.abs(s.width/s.height-r)<1e-9);assert.equal(s.width%2+s.height%2,0);}
 for(const a of ['4:1','1:4','0:1','33:32','3.5:2','__proto__'])assert.throws(()=>m.setProjectAspect(project(),a));
});
test('a small clip keeps the share it has in the saved file at every preview size',()=>{
 const p=project(),c=p.clips[0],share=(w,h)=>m.clipFit93(c,320,180,w,h).width/w;
 for(const [w,h] of [[640,360],[960,540],[1174,660],[320,180]])m.asInFile93({width:1280,height:720},()=>assert.ok(Math.abs(share(w,h)-.25)<.002,w+': '+share(w,h)));
 // A clip that fills the file is placed exactly as before, and nothing stays set afterwards, also after an error.
 for(const [w,h] of [[640,360],[540,960]]){const plain=m.clipFit93(c,1920,1080,w,h);assert.deepEqual(m.asInFile93({width:1280,height:720},()=>m.clipFit93(c,1920,1080,w,h)),plain);}
 assert.throws(()=>m.asInFile93({width:1280,height:720},()=>{throw Error('x');}));assert.deepEqual(m.clipFit93(c,320,180,640,360),m.fitFrame(320,180,640,360));
 // Small, middle and tall clips in wide and tall projects: the same share and place as in the file.
 for(const [W,H] of [[1280,720],[720,1280]])for(const [cw,ch] of [[320,180],[640,360],[1080,1920]]){
  const file=m.clipFit93(c,cw,ch,W,H);
  for(const k of [.5,.75,1.1]){const w=W*k,h=H*k,seen=m.asInFile93({width:W,height:H},()=>m.clipFit93(c,cw,ch,w,h));for(const key of ['width','height','left','top'])assert.ok(Math.abs(seen[key]/k-file[key])<=2,[W,H,cw,ch,k,key,seen[key]/k,file[key]].join(' '));}
 }
 // The size is the one the export itself would choose.
 for(const profile of ['compact','balanced','standard','fullhd']){const {width,height}=m.fileSize93(p,profile);assert.deepEqual({width,height},m.projectFrameSize(p,c,m.EXPORT51_PROFILES[profile].edge));}
});
test('W96 a small video can be enlarged up to the edges; plain Fit keeps its size',()=>{
 const big=c=>place(c,640,360,1920,1080);
 assert.deepEqual(big({}).fit,{width:640,height:360,left:640,top:360},'saved projects look as before');
 assert.deepEqual(big({framing:{mode:'enlarge'}}),{fit:{width:1920,height:1080,left:0,top:0},crop:{x:0,y:0,width:640,height:360}});
 assert.deepEqual(place({framing:{mode:'enlarge'}},320,180).fit,{width:720,height:405,left:0,top:437});
 for(const [w,h] of [[1280,720],[1920,1080],[1080,1920]])assert.deepEqual(place({framing:{mode:'enlarge'}},w,h).fit,m.fitFrame(w,h,720,1280),'a large video stays as with Fit');
 assert.equal(m.backdropRect93({framing:{mode:'enlarge'}},320,180,720,1280),null);
 // The preview is drawn smaller than the file and must show the same share.
 assert.deepEqual(m.asInFile93({width:1920,height:1080},()=>m.clipFit93({framing:{mode:'enlarge'}},640,360,960,540)),{width:960,height:540,left:0,top:0});
 const p=m.setFraming93(project(),'b',{mode:'enlarge'}),text=serializeVideoDraft(p);assert.deepEqual(parseVideoDraft(text).project.clips[1].framing,{mode:'enlarge'});
 assert.equal(m.sequenceRenderPlan(p).segments[1].clip.framing.mode,'enlarge');assert.throws(()=>m.setFraming93(p,'a',{mode:'enlarge',x:0}));
 assert.equal(Object.hasOwn(m.setFraming93(p,'b',{mode:'fit'}).clips[1],'framing'),false);
});
test('W98 a small video fills the frame when it is added, and nothing that is already in a project changes',()=>{
 const mode=(p,i)=>p.clips[i].framing?.mode??'fit',add=(p,id,w,h)=>m.addClipFitted98(p,source(id,w,h),id);
 let p=add(m.newProject(),'big',1920,1080);assert.equal(mode(p,0),'fit','the first video sets the size');
 p=add(p,'small',640,360);p=add(p,'same',1920,1080);p=add(p,'tall',1080,1920);p=add(p,'small2',320,240);
 assert.deepEqual(p.clips.map((c,i)=>mode(p,i)),['fit','enlarge','fit','fit','enlarge']);
 {const plan=m.sequenceRenderPlan(p);assert.deepEqual(plan.segments[1].fit,{width:plan.width,height:plan.height,left:0,top:0},'it covers the whole picture');}
 // A saved project with a small video at its own size keeps it, and a new one looks the same.
 const saved=m.addClip(m.addClip(m.newProject(),source('big',1920,1080),'big'),source('old',640,360),'old'),later=add(saved,'new',640,360);
 assert.equal(later.clips[1],saved.clips[1]);assert.deepEqual([mode(later,1),mode(later,2)],['fit','fit']);
 // Choosing Fit by hand is kept for the next one too.
 assert.equal(mode(add(m.setFraming93(add(add(m.newProject(),'a',1920,1080),'b',640,360),'b',null),'c',640,360),2),'fit');
 // In an upright project the shape decides, not the first video.
 const upright=m.setProjectAspect(add(m.newProject(),'wide',1920,1080),'9:16');
 assert.equal(mode(add(upright,'phone',720,1280),1),'enlarge');assert.equal(mode(add(upright,'wide2',1920,1080),1),'fit');
 assert.deepEqual(parseVideoDraft(serializeVideoDraft(p)).project.clips.map(c=>c.framing?.mode??'fit'),['fit','enlarge','fit','fit','enlarge']);
});

test('W130 colour backgrounds keep the whole picture, survive saving and refuse bad colours',()=>{
 for(const framing of [{mode:'color',color:'#20c060'},{mode:'gradient',color:'#ff7e5f',color2:'#6a3093'}]){
  const p=m.setFraming93(project(),'a',framing);assert.deepEqual({...p.clips[0].framing},framing);
  assert.deepEqual(m.clipFit93(p.clips[0],320,180,720,1280),m.clipFit93({framing:{mode:'blur'}},320,180,720,1280));
  assert.deepEqual(m.clipCrop93(p.clips[0],0,320,180,720,1280),{x:0,y:0,width:320,height:180});
  assert.equal(m.backdropRect93(p.clips[0],320,180,720,1280),null);
 }
 for(const bad of [{mode:'color'},{mode:'color',color:'red'},{mode:'color',color:'#12345'},{mode:'color',color:'#123456',color2:'#123456'},{mode:'gradient',color:'#123456'},{mode:'gradient',color:'#123456',color2:'url(x)'}])assert.throws(()=>m.setFraming93(project(),'a',bad));
});
