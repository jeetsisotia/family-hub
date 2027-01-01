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

test('W137 where a half transparent drawing casts a whole shadow, the shadow is asked for weaker',async()=>{
 const canvas=seen=>({getContext:()=>({fillRect(){},getImageData:()=>({data:[0,0,0,seen]})})});
 const fresh=()=>import('../../web/video-overlay.mjs?w137='+Math.random());
 for(const [seen,want] of [[255,.5],[128,1]]){const m=await fresh();assert.equal(m.shadowShare137({globalAlpha:1},()=>{throw Error('not needed');}),1);assert.equal(m.shadowShare137({globalAlpha:.5},()=>canvas(seen)),want);assert.equal(m.shadowShare137({globalAlpha:.25},()=>{throw Error('asked twice');}),want===1?1:.25);}
 assert.equal((await fresh()).shadowShare137({globalAlpha:.5},()=>null),1);
});
