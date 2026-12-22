import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import * as m from '../../web/video-editor-core.mjs';
import * as d from '../../web/video-draft.mjs';
import {VIDEO_DRAFT_FINGERPRINT_ALGORITHM as algorithm} from '../../web/video-draft-fingerprint.mjs';
const src={id:'s',name:'video.mp4',type:'video/mp4',size:2000,duration:10,width:640,height:360};
const image={id:'im',name:'image.png',type:'image/png',size:2000,duration:0,width:160,height:100};
const one=()=>m.addClip(m.newProject(),src,'c');
const settings={order:'titles-first',finish:'graphics',overlayOpacity:.4};
const cue={id:'q',kind:'title',start:1,end:5,text:'Title',style:{...m.TEXT_DEFAULT_STYLE},motion:m.GRAPHIC_MOTION_TEMPLATES.pop};
const withLayers=()=>m.setTextCue(m.addVisualLayer(one(),'c',image,'l'),'c',cue);
const script=await readFile(new URL('../../web/video-studio.mjs',import.meta.url),'utf8');

test('W58 compositing is immutable, validated, exportable and independently resettable',()=>{
 const p=withLayers(),next=m.setClipTools(p,'c',{composite58:settings}),v=next.clips[0].effects42.composite58;
 assert.equal(p.clips[0].effects42,undefined);assert.deepEqual(v,settings);assert.ok(Object.isFrozen(v));
 assert.deepEqual(m.exportPlan(next).clip.effects42.composite58,settings);assert.equal(m.originalCopyPlan(next),null);
 assert.deepEqual(m.setClipTools(next,'c',{composite58:m.COMPOSITE58_DEFAULT}),p);
 assert.throws(()=>m.setClipTools(p,'c',{composite58:{...settings,order:'invalid'}}));
 assert.throws(()=>m.setClipTools(p,'c',{composite58:{...settings,overlayOpacity:1.1}}));
 assert.throws(()=>m.setClipTools(p,'c',{composite58:{...settings,opacity:1}}));
 const withMask=m.setClipTools(next,'c',{mask:{...m.EFFECTS42_DEFAULT_MASK,mode:'rect'}});
 assert.ok(m.setClipTools(withMask,'c',{composite58:null}).clips[0].effects42.mask);
});

test('W58 draft v44/v45 round trips with W57 animations and rejects downgrades',()=>{
 const p=m.setClipTools(withLayers(),'c',{composite58:settings}),plain=d.serializeVideoDraft(p);
 assert.equal(JSON.parse(plain).version,44);assert.deepEqual(d.parseVideoDraft(plain).project,p);
 const verified=d.serializeVerifiedVideoDraft(p,[src,image].map(s=>({sourceId:s.id,fingerprint:algorithm+':'+ 'a'.repeat(64)})));
 assert.equal(JSON.parse(verified).version,45);assert.deepEqual(d.parsePortableVideoDraft(verified).project,p);assert.throws(()=>d.parseVideoDraft(verified));
 for(const version of [24,40,42])assert.throws(()=>d.parseVideoDraft(JSON.stringify({...JSON.parse(plain),version})));
 const old=d.serializeVideoDraft(withLayers());assert.equal(JSON.parse(old).version,42);
 assert.throws(()=>d.parseVideoDraft(JSON.stringify({...JSON.parse(old),version:44})));
 const only=m.setClipTools(one(),'c',{composite58:settings});
 assert.deepEqual(d.parseVideoDraft(d.serializeVideoDraft(only)).project,only);
});

test('W58 tracking diagnostics expose held points, sample gaps, crop loss and missing or inactive targets',()=>{
 let p=withLayers();p=m.setClipTools(p,'c',{mask:{...m.EFFECTS42_DEFAULT_MASK,mode:'rect'},track:{points:[{time:2,x:0,y:.5},{time:6,x:1,y:.5}],layerId:'l',textId:'q',mask:true}});
 const c={...p.clips[0],motionKeys:[{time:0,zoom:2,x:.5,y:.5}]};
 const diag=t=>m.trackDiagnostic58(c,t,640,360,640,360);
 assert.equal(diag(1).mode,'held-before');assert.equal(diag(1).outside,true);assert.equal(diag(1).point.x,0);
 assert.equal(diag(4).mode,'interpolated');assert.equal(diag(4).gap,4);assert.equal(diag(4).outside,false);
 assert.equal(diag(6).mode,'sample');assert.equal(diag(7).mode,'held-after');
 assert.equal(diag(7).targets.find(t=>t.kind==='text').status,'inactive');
 assert.equal(m.trackDiagnostic58({...c,textCues:undefined},4,640,360,640,360).targets[0].status,'missing');
 assert.deepEqual(diag(4).point,m.effectTrackPoint(c,4,640,360,640,360));
 const layer=m.trackedEffectsClip(c,4,640,360,640,360).visualLayers[0];
 assert.equal(m.hitVisualLayer(c,4,640,360,{x:layer.x,y:layer.y}).id,'l');
 assert.equal(m.hitVisualLayer({...c,effects42:{...c.effects42,composite58:{...settings,overlayOpacity:0}}},4,640,360,{x:layer.x,y:layer.y}),null);
});

function oldRefine(alpha,w,h,ref){
 let a=alpha;const dim=Math.min(w,h),expand=Math.round(Math.abs(ref.expand)*dim),blur=Math.round(ref.feather*dim);
 const pass=(input,r,axis,kind)=>{if(!r)return input;const out=new Uint8ClampedArray(w*h);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){let v=kind==='min'?255:0;
   for(let k=-r;k<=r;k++){const xx=x+(axis===0?k:0),yy=y+(axis===1?k:0),q=xx<0||xx>=w||yy<0||yy>=h?0:input[yy*w+xx];v=kind==='max'?Math.max(v,q):kind==='min'?Math.min(v,q):v+q;}
   out[y*w+x]=kind==='mean'?v/(2*r+1):v;}return out;};
 if(expand){const mode=ref.expand>0?'max':'min';a=pass(pass(a,expand,0,mode),expand,1,mode);}
 if(blur)a=pass(pass(a,blur,0,'mean'),blur,1,'mean');
 if(ref.invert)a=Uint8ClampedArray.from(a,v=>255-v);return a;
}
test('W58 linear-time refinement matches the original morphology and box feather byte-for-byte',()=>{
 for(const [w,h] of [[3,4],[17,13],[32,16],[128,64]]){
  const alpha=Uint8ClampedArray.from({length:w*h},(_,i)=>(i*51+i*i*13)%256),copy=alpha.slice();
  for(const expand of [-.15,-.07,0,.08,.15])for(const feather of [0,.04,.15])for(const invert of [false,true]){
   const ref={expand,feather,invert};assert.deepEqual(m.refineMatte(alpha,w,h,ref),oldRefine(alpha,w,h,ref));
  }assert.deepEqual(alpha,copy);
 }
});

test('W58 renderer shares tracked geometry and preserves caption/transition order across preview/export',()=>{
 const body=script.slice(script.indexOf('function drawFrame('),script.indexOf('// W49 GPU pass'));
 const calls=[],video={readyState:2,seeking:false,currentTime:2,videoWidth:640,videoHeight:360};
 const ctx={save(){},restore(){},fillRect(){},getImageData(){return {data:new Uint8ClampedArray(4)};},putImageData(){calls.push('finish');}};
 const dest={width:640,height:360,getContext:()=>ctx},canvas={};
 const vm={canvas,player:{},editorCore:{...m,trackedEffectsClip(c){calls.push('track');return c;},applyFinish48(){}},drawEffectsBase(){calls.push('base');},drawVisualLayers(_c,_w,_h,_clip,_t,opacity){calls.push('overlay:'+opacity);},drawTitle(){calls.push('legacy title');},drawTimedText(_c,_w,_h,_clip,_t,kind){calls.push(kind);return [];},drawVisualFinish(){calls.push('transition');}};
 const draw=runInNewContext(body+';drawFrame',vm);
 const finish={grain:{amount:.1},vignette:{amount:0}},clip={...withLayers().clips[0],effects42:{color48:finish,composite58:settings},visualEffects:{}};
 draw(video,dest,clip);assert.deepEqual(calls,['base','track','legacy title','title','overlay:0.4','finish','transition','caption']);
 calls.length=0;draw(video,dest,{...clip,effects42:{color48:finish}});assert.deepEqual(calls,['base','finish','track','overlay:1','legacy title','title','transition','caption']);
 calls.length=0;draw(video,dest,{...clip,effects42:{composite58:{...settings,overlayOpacity:0}}},null,true);assert.deepEqual(calls,['base','track','legacy title','title','transition']);
});

test('W58 static refined geometry matte cache invalidates on geometry, dimensions or cutout changes',()=>{
 const body=script.slice(script.indexOf('function renderEffectMatte('),script.indexOf('function drawObjectRepair('));
 let samples=0;const vm={editorCore:{...m,shapeMatte(...args){samples++;return m.shapeMatte(...args);}},effectsMatteScratch:null,effectsMatteSource:null,shapeMatteCache58:null,alphaCanvas(_a,w,h){return {width:w,height:h};}};
 const render=runInNewContext(body+';renderEffectMatte',vm),mask={...m.EFFECTS42_DEFAULT_MASK,mode:'ellipse'},clip={effects42:{refine:{feather:.1,expand:0,invert:false}}};
 const a=render(clip,mask,{},640,360);assert.equal(render(clip,{...mask},{},640,360),a);assert.equal(samples,1);
 render(clip,{...mask,x:.2},{},640,360);render(clip,mask,{},360,640);assert.equal(samples,3);
});

test('W58 diagnostics are bounded, opt-in, throttled, and never inspect export destinations',()=>{
 const body=script.slice(script.indexOf('let diagnosticFrame58='),script.indexOf('function syncEffectsUI('));
 let now=10,reads=0,writes=0;
 const preview={width:640,height:360},video={videoWidth:640,videoHeight:360,currentTime:3,paused:false},clip=one().clips[0];
 const mask={...m.EFFECTS42_DEFAULT_MASK,mode:'rect'};
 const g={clearRect(){},drawImage(){},getImageData(_x,_y,w,h){reads++;return {data:Uint8ClampedArray.from({length:w*h*4},(_,i)=>i%4===3?128:0)};},createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)};},putImageData(){writes++;}};
 const els={fx58Panel:{open:true},fx58Diagnostics:{checked:true},fx58TrackInfo:{},fx58DiagnosticInfo:{},fx58MaskCanvas:{hidden:true,getContext:()=>g}};
 const vm={canvas:preview,player:video,$:id=>els[id],document:{hidden:false},busy:()=>false,performance:{now:()=>now},editorCore:m};
 runInNewContext(body,vm);
 const frame=(dest=preview)=>{vm.beginEffectsDiagnostic58(dest,video,clip,mask);vm.paintEffectsDiagnostic58(dest,video,clip,mask,{},'Keyed foreground alpha');};
 frame();assert.equal(els.fx58MaskCanvas.width,128);assert.equal(els.fx58MaskCanvas.hidden,false);assert.match(els.fx58DiagnosticInfo.textContent,/50.2% mean coverage/);
 assert.equal(reads,1);assert.equal(writes,1);now=100;frame();assert.equal(reads,1);
 now=300;frame({width:640,height:360});assert.equal(reads,1);
 frame();assert.equal(reads,2);els.fx58Panel.open=false;now=600;frame();assert.equal(reads,2);assert.equal(els.fx58MaskCanvas.hidden,true);
});
