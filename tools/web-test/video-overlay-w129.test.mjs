import test from 'node:test';
import assert from 'node:assert/strict';
import * as core from '../../web/video-editor-core.mjs';
import {FRAME129,frameBox129,plainFrame129,validateFrame129} from '../../web/video-overlay.mjs';
import {serializeVideoDraft,parseVideoDraft} from '../../web/video-draft.mjs';
const src={id:'s',name:'a.mp4',type:'video/mp4',size:9e6,duration:6,width:1280,height:720},pic={id:'o',name:'o.png',type:'image/png',size:900,duration:0,width:400,height:200};
const base=()=>core.addVisualLayer(core.addClip(core.newProject(),src,'c'),'c',pic,'l'),layer=p=>p.clips[0].visualLayers[0];
const set=(p,f)=>core.editVisualLayer(p,'c','l',{frame129:f&&{...FRAME129,...f}});
test('W129 an overlay without a frame keeps no trace of one',()=>{
 const p=base();assert.equal(set(p,{}),p);assert.equal(set(p,{color:'#ff0000'}),p);const q=set(p,{shape:'round'});assert.equal(layer(q).frame129.shape,'round');assert.deepEqual(set(q,null),p);assert.equal(Object.hasOwn(layer(set(q,{})),'frame129'),false);
});
test('W129 wrong frames are refused',()=>{
 for(const f of [{shape:'star'},{left:-.1},{left:.81},{left:.5,right:.5},{top:.6,bottom:.4},{border:.2},{shadow:2},{shadow:NaN},{color:'red'}])assert.throws(()=>validateFrame129({...FRAME129,...f}),undefined,JSON.stringify(f));
 assert.throws(()=>validateFrame129({...FRAME129,extra:1}));assert.throws(()=>validateFrame129(null));assert.equal(plainFrame129(FRAME129),null);
});
test('W129 a crop keeps the size of the picture; a circle is round and inside',()=>{
 const p=base(),full=core.visualLayerGeometry(layer(p),1280,720),cut=core.visualLayerGeometry(layer(set(p,{left:.25,bottom:.5})),1280,720);
 assert.ok(Math.abs(cut.width-full.width*.75)<1e-9&&Math.abs(cut.height-full.height*.5)<1e-9);assert.deepEqual([cut.crop.x,cut.crop.y],[.25,0]);
 for(const [w,h] of [[400,200],[200,400],[300,300]]){const b=frameBox129({...FRAME129,shape:'circle',left:.1},w,h);assert.ok(Math.abs(b.width-b.height)<1e-9);assert.ok(b.x>=.1-1e-9&&b.y>=-1e-9&&b.x+b.w<=1+1e-9&&b.y+b.h<=1+1e-9);}
 // Touching follows what is seen: beside the circle is not the overlay.
 const c=set(core.editVisualLayer(p,'c','l',{x:.5,y:.5,scale:.5}),{shape:'circle'}).clips[0];assert.ok(core.hitVisualLayer(c,1,1280,720,{x:.5,y:.5}));assert.equal(core.hitVisualLayer(c,1,1280,720,{x:.72,y:.5}),null);
});
test('W129 a frame survives saving; plain projects keep their version',()=>{
 const plain=JSON.parse(serializeVideoDraft(base())),framed=JSON.parse(serializeVideoDraft(set(base(),{shape:'circle',border:.05,shadow:.5})));
 assert.ok(framed.version>plain.version,plain.version+' '+framed.version);const back=parseVideoDraft(JSON.stringify(framed));assert.deepEqual({...layer(back.project??back).frame129},{...FRAME129,shape:'circle',border:.05,shadow:.5});
 // A file that claims to be older but holds a frame is refused.
 assert.throws(()=>parseVideoDraft(JSON.stringify({...framed,version:plain.version})));
});

test('W131 points: rest outside, change evenly between, one point per moment',()=>{
 const p=core.editVisualLayer(base(),'c','l',{x:.2,y:.5,scale:.2,opacity:1}),a=core.setLayerPoint131(p,'c','l',1),b=core.setLayerPoint131(a,'c','l',3,{x:.8,rotation:90,opacity:0}),at=(q,t)=>core.animatedVisualLayer(layer(q),t);
 assert.equal(layer(a).path131.length,1);assert.equal(at(a,5).x,.2);assert.equal(at(b,0).x,.2);assert.ok(Math.abs(at(b,2).x-.5)<1e-9);assert.equal(at(b,2).rotation,45);assert.equal(at(b,2).opacity,.5);assert.equal(at(b,5).opacity,0);assert.equal(at(b,5).scale,.2);
 const c=core.setLayerPoint131(b,'c','l',3.03,{x:.6});assert.equal(layer(c).path131.length,2);assert.equal(layer(c).path131[1].x,.6);assert.equal(layer(c).path131[1].rotation,90);
 // Edits go to the moment on screen, other settings to the overlay.
 const d=core.placeVisualLayer131(b,'c','l',2,{y:.1,end:4});assert.equal(layer(d).path131.length,3);assert.equal(layer(d).path131[1].y,.1);assert.ok(Math.abs(layer(d).path131[1].x-.5)<1e-9);assert.equal(layer(d).end,4);
 assert.equal(core.placeVisualLayer131(p,'c','l',2,{x:.2}),p);assert.equal(Object.hasOwn(layer(core.placeVisualLayer131(p,'c','l',2,{x:.4})),'path131'),false);
 const still=core.removeLayerPoint131(b,'c','l',null,2);assert.equal(Object.hasOwn(layer(still),'path131'),false);assert.ok(Math.abs(layer(still).x-.5)<1e-9);assert.deepEqual(core.removeLayerPoint131(a,'c','l',1),p);assert.equal(core.removeLayerPoint131(b,'c','l',2),b);
});
test('W131 an overlay that starts unseen can fade in and be touched where it is',()=>{
 let p=core.editVisualLayer(base(),'c','l',{x:.2,y:.5,opacity:0});p=core.setLayerPoint131(p,'c','l',0);p=core.setLayerPoint131(p,'c','l',2,{x:.8,opacity:1});const c=p.clips[0];
 assert.equal(core.activeVisualLayers(c,2).length,1);assert.ok(core.hitVisualLayer(c,2,1280,720,{x:.8,y:.5}));assert.equal(core.hitVisualLayer(c,2,1280,720,{x:.2,y:.5}),null);assert.equal(core.hitVisualLayer(c,0,1280,720,{x:.2,y:.5}),null);
});
test('W131 points survive saving and splitting; wrong ones and older files are refused',()=>{
 let p=core.setLayerPoint131(base(),'c','l',1);p=core.setLayerPoint131(p,'c','l',4,{rotation:-90});const text=serializeVideoDraft(p),back=parseVideoDraft(text);assert.deepEqual(layer(back.project??back).path131,layer(p).path131);
 assert.throws(()=>parseVideoDraft(JSON.stringify({...JSON.parse(text),version:JSON.parse(serializeVideoDraft(base())).version})));
 const s=core.splitClip(p,'c',2.5,'d');for(const c of s.clips)assert.ok(Math.abs(core.animatedVisualLayer(c.visualLayers[0],2.5).rotation+45)<1e-9,'the cut is not seen');
 const good={time:1,x:0,y:0,scale:.5,rotation:0,opacity:1};for(const bad of [[],[{...good,x:2}],[{...good,scale:0}],[{...good,time:9}],[good,good],[{...good,more:1}],[{time:1}],Array.from({length:25},(_,i)=>({...good,time:i/10}))])assert.throws(()=>core.validateVisualLayers({...p.clips[0],visualLayers:[{...layer(p),path131:bad}]}),undefined,JSON.stringify(bad).slice(0,80));
});

test('W135 a hidden area is kept, checked, and refused by the version before it',async()=>{
 const c=await import('../../web/video-editor-core.mjs'),o=await import('../../web/video-overlay.mjs');
 let p=c.addClip(c.newProject(),{id:'v',name:'a.mp4',type:'video/mp4',size:10,duration:4,width:640,height:360},'c');
 p=c.addVisualLayer(p,'c',{id:'s',name:'Hidden area.png',type:'image/png',size:9,duration:0,width:256,height:256},'h');
 const q=c.editVisualLayer(p,'c','h',{hide135:'blocks'});assert.equal(q.clips[0].visualLayers[0].hide135,'blocks');
 // It covers whatever its opacity says; only switched off it does not.
 {const at=patch=>c.activeVisualLayers(c.editVisualLayer(q,'c','h',patch).clips[0],c.editVisualLayer(q,'c','h',patch).clips[0].visualLayers[0].start).length;assert.equal(at({opacity:0}),1);assert.equal(at({visible:false}),0);assert.equal(at({opacity:0,hide135:null}),0);}
 for(const bad of ['glass','',1,true])assert.throws(()=>c.editVisualLayer(p,'c','h',{hide135:bad}),/hidden area/);
 assert.deepEqual(c.editVisualLayer(q,'c','h',{hide135:null}).clips[0].visualLayers,p.clips[0].visualLayers);
 const text=serializeVideoDraft(q),back=parseVideoDraft(text);assert.equal((back.project??back).clips[0].visualLayers[0].hide135,'blocks');assert.throws(()=>parseVideoDraft(JSON.stringify({...JSON.parse(text),version:JSON.parse(serializeVideoDraft(p)).version})));
 // Where it stands on the picture: turned, over the edge, and beside it.
 const g={x:100,y:50,width:40,height:20,radians:0};assert.deepEqual(o.hideBox135(g,640,360),{x:80,y:40,width:40,height:20});
 assert.deepEqual(o.hideBox135({...g,x:0,y:0},640,360),{x:0,y:0,width:20,height:10});assert.equal(o.hideBox135({...g,x:-90},640,360),null);
 const t=o.hideBox135({...g,radians:Math.PI/2},640,360);assert.ok(Math.abs(t.width-20)<=2&&Math.abs(t.height-40)<=2,JSON.stringify(t));
});
