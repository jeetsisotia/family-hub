import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {runInNewContext} from 'node:vm';
const script=readFileSync(new URL('../../web/video-studio.mjs',import.meta.url),'utf8'),part=script.slice(script.indexOf('const picture93={'),script.indexOf('function tick(){'));
function setup(clip={}){
 const ctx={now:1000,clip,asks:[],previewQuality66:'auto',previewDissolve:null,previewFrameOwner:1,canvas:{width:640,height:360}};
 Object.assign(ctx,{performance:{now:()=>ctx.now},current:()=>ctx.clip,player:{paused:false,requestVideoFrameCallback(f){ctx.asks.push(f);}},Math});
 runInNewContext(part+';this.x=picture93;this.due=pictureDue93;this.cost=pictureCost93;this.arrive=()=>asks.shift()();',ctx);return ctx;
}
test('a picture is drawn when it arrives, and not again and again while the next one is on its way',()=>{
 const c=setup();assert.equal(c.due(),true);c.now+=60;assert.equal(c.due(),false,'the same picture again');c.arrive();assert.equal(c.due(),true);c.now+=200;assert.equal(c.due(),false);c.now+=60;assert.equal(c.due(),true,'a player that says nothing is still drawn');
});
test('titles, layers, effects, camera moves and dissolves go on between two pictures',()=>{
 for(const clip of [{textCues:[1]},{visualLayers:[1]},{visualEffects:{}},{effects42:{}},{motionKeys:[1]},{reframeKeys:[1]}]){const c=setup(clip);c.due();c.now+=40;assert.equal(c.due(),true,Object.keys(clip)[0]);}
 const c=setup();c.previewDissolve={};c.due();c.now+=40;assert.equal(c.due(),true,'dissolve');
});
test('slow drawing gets a smaller playing picture, sooner when it is far too slow; a single slow one changes nothing',()=>{
 const c=setup();c.cost(90);assert.equal(c.x.small,0);c.cost(10);c.cost(90);assert.equal(c.x.small,0);c.cost(50);assert.equal(c.x.small,480);
 c.canvas.width=480;for(let i=0;i<3;i++)c.cost(90);assert.equal(c.x.small,480,'the first three of a new size are always slow');c.cost(25);c.cost(25);assert.equal(c.x.small,480);c.cost(25);assert.equal(c.x.small,360);
 const wide=setup();wide.canvas.width=960;wide.cost(90);wide.cost(90);assert.equal(wide.x.small,640,'one step at a time');c.cost(90);c.cost(90);assert.equal(c.x.small,360);
 const own=setup();own.previewQuality66='detail';for(let i=0;i<5;i++)own.cost(90);assert.equal(own.x.small,0,'a chosen quality is left alone');
});
