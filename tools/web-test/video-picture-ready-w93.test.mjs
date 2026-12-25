import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const studio=readFileSync(new URL('../../web/video-studio.mjs',import.meta.url),'utf8'),a=studio.indexOf('function pictureArrives93('),code=studio.slice(a,studio.indexOf('async function seekVideo(',a))+';out.make=pictureArrives93;';
const timers=[],out={};runInNewContext(code,{out,setTimeout:(f,ms)=>timers.push([f,ms])-1,clearTimeout:i=>{if(timers[i])timers[i]=null;}});
const settled=async p=>{let done=false;void p.then(()=>{done=true;});for(let i=0;i<5;i++)await null;return done;};
const video=apple=>{const v={asked:0,cancelled:0,requestVideoFrameCallback(f){v.asked++;v.show=f;return 7;},cancelVideoFrameCallback(id){assert.equal(id,7);v.cancelled++;}};if(apple)v.webkitSetPresentationMode=()=>{};return v;};
test('W93 Safari waits for the picture itself after a seek, for a limited time only',async()=>{
 let v=video(true),p=out.make(v,true),wait=p.wait();assert.equal(await settled(wait),false);v.show();assert.equal(await settled(wait),true);p.stop();assert.equal(v.cancelled,0);
 v=video(true);p=out.make(v,true);v.show();assert.equal(await settled(p.wait()),true,'a picture that came first is not missed');p.stop();
 // A hidden page is never told: carry on, and leave no callback behind.
 v=video(true);p=out.make(v,true);wait=p.wait();assert.equal(await settled(wait),false);const [go,ms]=timers.findLast(Boolean);assert.ok(ms<=600);go();assert.equal(await settled(wait),true);p.stop();assert.equal(v.cancelled,1);
});
test('W93 other browsers, and later seeks, keep their speed',async()=>{for(const [apple,fresh] of [[false,true],[true,false]]){const v=video(apple),p=out.make(v,fresh);assert.equal(await settled(p.wait()),true);p.stop();assert.equal(v.asked,0);}});
