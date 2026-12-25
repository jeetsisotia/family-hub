import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const studio=readFileSync(new URL('../../web/video-studio.mjs',import.meta.url),'utf8'),a=studio.indexOf('const pictureSignal93='),code=studio.slice(a,studio.indexOf('async function seekVideo(',a))+';out.signal=pictureSignal93;out.make=pictureArrives93;';
const timers=[],out={},document={hidden:false};runInNewContext(code,{out,document,setTimeout:(f,ms)=>timers.push([f,ms])-1,clearTimeout:i=>{if(timers[i])timers[i]=null;}});
const settled=async p=>{let done=false;void p.then(()=>{done=true;});for(let i=0;i<5;i++)await null;return done;};
const video=apple=>{const v={asked:0,cancelled:0,requestVideoFrameCallback(f){v.asked++;v.show=f;return 7;},cancelVideoFrameCallback(id){assert.equal(id,7);v.cancelled++;}};if(apple)v.webkitSetPresentationMode=()=>{};return v;};
test('W93 Safari waits for the picture itself after a seek, for a limited time only',async()=>{
 let v=video(true),p=out.make(v,true),wait=p.wait();assert.equal(await settled(wait),false);v.show();assert.equal(await settled(wait),true);p.stop();assert.equal(v.cancelled,0);
 v=video(true);p=out.make(v,true);v.show();assert.equal(await settled(p.wait()),true,'a picture that came first is not missed');p.stop();
 // A hidden page is never told: carry on soon, and leave no callback behind.
 for(const [hidden,limit] of [[true,600],[false,2500]]){
  document.hidden=hidden;v=video(true);p=out.make(v,true);wait=p.wait();assert.equal(await settled(wait),false);const [go,ms]=timers.findLast(Boolean);assert.equal(ms,limit);go();assert.equal(await settled(wait),true);p.stop();assert.equal(v.cancelled,1);
 }
 assert.equal(out.signal.missed,1,'only a visible page counts as a miss');
});
test('W93 other browsers, and later seeks, keep their speed',async()=>{for(const [apple,fresh] of [[false,true],[true,false]]){const v=video(apple),p=out.make(v,fresh);assert.equal(await settled(p.wait()),true);p.stop();assert.equal(v.asked,0);}});
test('W93 a browser that never reports a picture is not waited for again and again',async()=>{
 document.hidden=false;out.signal.came=false;out.signal.missed=0;
 for(let i=0;i<2;i++){const v=video(true),p=out.make(v,true),wait=p.wait();timers.findLast(Boolean)[0]();assert.equal(await settled(wait),true);p.stop();}
 let v=video(true);assert.equal(await settled(out.make(v,true).wait()),true);assert.equal(v.asked,0);
 // One that has reported before is only slow today.
 out.signal.came=true;v=video(true);out.make(v,true);assert.equal(v.asked,1);
});
