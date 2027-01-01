// W124: ready text styles are ordinary titles with a few extra, checked parts.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../../web/video-editor-core.mjs';
import {FONTS124,TEXT_KINDS124,TEXT_STYLES124,matchStyle124,fontFamily124,drawLetters124,drawBox124,outlineShadow140} from '../../web/video-text-styles.mjs';
import {serializeVideoDraft,parseVideoDraft} from '../../web/video-draft.mjs';
const project=()=>m.addClip(m.newProject(),{id:'s',name:'a.mp4',type:'video/mp4',size:9e6,duration:6,width:1280,height:720},'a');
const cue=(t,id='q')=>({id,kind:'title',text:'Hello',start:1,end:4,style:{...t.style},...(t.motion?{motion:{...t.motion}}:{})});
test('W124 every ready style is valid, has its own look and comes back from a saved project',()=>{
  assert.equal(new Set(TEXT_STYLES124.map(t=>t.id)).size,TEXT_STYLES124.length);
  for(const t of TEXT_STYLES124){assert.ok(TEXT_KINDS124.some(([k])=>k===t.kind));const p=m.setTextCue(project(),'a',cue(t)),back=parseVideoDraft(serializeVideoDraft(p));
    assert.deepEqual((back.project??back).clips[0].textCues[0],p.clips[0].textCues[0],t.id);assert.equal(matchStyle124(p.clips[0].textCues[0]).id,t.id);}
  assert.equal(matchStyle124({...cue(TEXT_STYLES124[0]),style:{...TEXT_STYLES124[0].style,size:4}}),null);assert.equal(matchStyle124(null),null);
});
test('W124 wrong parts are refused; an older title without them stays valid',()=>{
  const base=cue(TEXT_STYLES124[0]),bad=s=>assert.throws(()=>m.setTextCue(project(),'a',{...base,style:{...base.style,...s}}),/Invalid text/);
  for(const s of [{outline:'red'},{outline:null},{shadow:0},{shadow:2},{shadow:'1'},{shadow:NaN},{rounded:false},{rounded:1},{font:'comic'},{font:'constructor'},{glow:1}])bad(s);
  const old={...base,style:{...m.TEXT_DEFAULT_STYLE}};assert.deepEqual(m.setTextCue(project(),'a',old).clips[0].textCues[0].style,{...m.TEXT_DEFAULT_STYLE});
});
test('W124 splitting a clip keeps the style; every letter kind ends in one each device has',()=>{
  const p=m.splitClip(m.setTextCue(project(),'a',cue(TEXT_STYLES124.find(t=>t.id==='comic'))),'a',2,'b');for(const c of p.clips)assert.equal(c.textCues[0].style.outline,'#c0265a');
  for(const id of Object.keys(FONTS124))assert.match(fontFamily124(id),/(sans-serif|serif|monospace|cursive)$/);assert.equal(fontFamily124('x'),'sans-serif');
});
test('W124 letters: a plain title is drawn as before, outline goes below, the shadow does not stay on',()=>{
  const log=[],own={},ctx=new Proxy(own,{get:(t,k)=>k in t?t[k]:(...a)=>log.push([k,...a]),set:(t,k,v)=>{t[k]=v;return true;}});
  drawLetters124(ctx,{color:'#fff'},50,'A',1,2,3);assert.deepEqual(log,[['fillText','A',1,2,3]]);assert.equal(Object.hasOwn(own,'shadowColor'),false);
  log.length=0;drawLetters124(ctx,{outline:'#112233',shadow:.5},50,'A',1,2,3);assert.deepEqual(log.map(l=>l[0]),['strokeText','fillText']);assert.equal(ctx.strokeStyle,'#112233');assert.equal(ctx.shadowBlur,0);assert.equal(ctx.shadowColor,'transparent');
  log.length=0;drawBox124(ctx,{},50,1,2,30,40);assert.deepEqual(log,[['fillRect',1,2,30,40]]);log.length=0;drawBox124(ctx,{rounded:true},50,1,2,30,40);assert.deepEqual(log.map(l=>l[0]),['beginPath','roundRect','fill']);assert.equal(log[1][5],15);
});

test('W137 something half transparent: the shadow alone first, opaque in a weaker colour and beside the canvas, then the thing itself',()=>{
  const log=[],ctx={globalAlpha:.5,shadowColor:'transparent',canvas:{width:100,height:60},stack:[],getTransform:()=>({a:0,b:2,c:-2,d:0}),save(){this.stack.push([this.globalAlpha,this.shadowColor]);},restore(){[this.globalAlpha,this.shadowColor]=this.stack.pop();},translate(...a){log.push(['move',...a]);},fillText(){log.push([this.globalAlpha,this.shadowColor]);}};
  drawLetters124(ctx,{shadow:1},50,'A',1,2,3);
  // Turned by a quarter and twice as large: 640 canvas pixels to the left are 320 of its own, upwards or downwards.
  assert.equal(log[0][0],'move');assert.ok(Math.abs(log[0][1])<1e-9);assert.equal(-2*log[0][2],-640);assert.equal(ctx.shadowOffsetX,640);
  assert.deepEqual(log.slice(1),[[1,'rgba(0,0,0,0.4250)'],[.5,'transparent']]);
});

test('W140 only letters with an outline and a shadow need the canvas the preview uses',()=>{
  const q=(...styles)=>[{},{textCues:styles.map(style=>({style}))}];
  assert.equal(outlineShadow140(q({outline:'#112233',shadow:.5})),true);assert.equal(outlineShadow140(q({outline:'#112233'},{shadow:.5},{})),false);assert.equal(outlineShadow140([{}]),false);assert.equal(m.outlineShadow140,outlineShadow140);
});
