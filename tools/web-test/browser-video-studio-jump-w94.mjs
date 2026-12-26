// After a jump in time the preview must show the picture of that moment. Every
// frame of the test clip carries its own number as black and white bars.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {selectedEngines} from './video-browser-engines.mjs';
const {chromium,webkit}=createRequire(import.meta.url)('playwright'),root=new URL('../../web/',import.meta.url);
const dir=await mkdtemp(tmpdir()+'/jump-'),clip=dir+'/clip.mp4';
const bars=[...Array(8)].map((_,k)=>'drawbox=x='+k*80+":y=0:w=80:h=360:color=white:t=fill:enable='mod(floor(n/"+2**k+"),2)'").join(',');
const made=spawnSync('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i','color=black:s=640x360:r=30:d=6','-f','lavfi','-i','sine=440:d=6','-vf',bars,'-c:v','libx264','-g','60','-bf','0','-pix_fmt','yuv420p','-c:a','aac','-shortest',clip]);assert.equal(made.status,0,String(made.stderr));
const server=createServer(async(q,r)=>{try{const n=new URL(q.url,'http://x').pathname.slice(1);if(!/^[a-z0-9.-]+$/i.test(n))throw 0;const b=await readFile(new URL(n,root));r.writeHead(200,{'content-type':n.endsWith('.html')?'text/html':n.endsWith('.css')?'text/css':'text/javascript'});r.end(b);}catch{r.writeHead(404);r.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const url='http://127.0.0.1:'+server.address().port+'/video-studio.html';
for(const [NAME,engine] of selectedEngines([['Chromium',chromium],['WebKit',webkit]])){
const browser=await engine.launch({headless:process.env.VIDEO_NATIVE_HEADED!=='1'});
try{
  for(const [w,h,query] of [[1280,860,''],[390,664,'?studio=new']]){
    const touch=w<900,at=NAME+' '+w+(query||' classic'),page=await browser.newPage({viewport:{width:w,height:h},isMobile:touch,hasTouch:touch}),errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.goto(url+query);if(query)await page.waitForSelector('#stage91');await page.setInputFiles('#files',clip);await page.waitForFunction(()=>!document.querySelector('#play').disabled);await page.waitForTimeout(500);
    const off={edit:[],engine:[]};
    for(const to of [1,2.5,.5,4,3.2,1.7,4.4,.8]){
      const seek=t=>page.evaluate(t=>{const e=document.querySelector('#seek');e.value=String(t);for(const q of ['input','change'])e.dispatchEvent(new Event(q,{bubbles:true}));},t);
      await seek(0);await page.waitForTimeout(300);await page.evaluate(()=>document.querySelector('#play').click());await page.waitForFunction(()=>document.querySelector('#player').currentTime>1);
      // Moving the slider while it plays stops and jumps in the same instant.
      await seek(to);await page.waitForFunction(()=>!document.querySelector('#player').seeking);await page.waitForTimeout(1000);
      const [edit,own,time]=await page.evaluate(()=>{const read=x=>{const t=document.createElement('canvas');t.width=8;t.height=1;const g=t.getContext('2d');g.drawImage(x,0,0,8,1);const d=g.getImageData(0,0,8,1).data;let n=0;for(let k=0;k<8;k++)if(d[k*4]>127)n+=2**k;return n;};const v=document.querySelector('#player');return [read(document.querySelector('#preview')),read(v),v.currentTime];});
      const want=Math.floor(time*30+1e-3);off.edit.push(edit-want);off.engine.push(own-want);
    }
    console.log('INFO',at,'frames off after a jump: preview',off.edit.join(' '),'| the browser\'s own picture',off.engine.join(' '));
    assert.deepEqual(off.edit,off.engine,at+': the preview does not show the picture the browser has');assert.ok(off.edit.every(n=>Math.abs(n)<=1),at+': wrong moment');
    // The same every time: the browser says the jump is done, but hands the picture over 0.4 s later.
    await page.evaluate(()=>{
      const v=document.querySelector('#player'),old=document.createElement('canvas');old.width=640;old.height=360;let until=0;
      const P=CanvasRenderingContext2D.prototype,draw=P.drawImage,V=HTMLVideoElement.prototype,ask=V.requestVideoFrameCallback;
      v.addEventListener('seeking',()=>{if(performance.now()>until)draw.call(old.getContext('2d'),document.querySelector('#preview'),0,0,640,360);until=Infinity;},true);
      v.addEventListener('seeked',()=>{until=performance.now()+400;},true);
      P.drawImage=function(x,...a){return draw.call(this,x===v&&performance.now()<until?old:x,...a);};
      V.requestVideoFrameCallback=function(f){return ask.call(this,(...a)=>{const wait=()=>performance.now()<until?setTimeout(wait,20):f(...a);wait();});};
    });
    for(const to of [3,1.2]){
      const shown=()=>page.evaluate(()=>{const t=document.createElement('canvas');t.width=8;t.height=1;const g=t.getContext('2d');g.drawImage(document.querySelector('#preview'),0,0,8,1);const d=g.getImageData(0,0,8,1).data;let n=0;for(let k=0;k<8;k++)if(d[k*4]>127)n+=2**k;return n;});
      await page.evaluate(t=>{const e=document.querySelector('#seek');e.value=String(t);for(const q of ['input','change'])e.dispatchEvent(new Event(q,{bubbles:true}));},to);
      await page.waitForFunction(()=>!document.querySelector('#player').seeking);await page.waitForTimeout(1200);const n=await shown();assert.ok(Math.abs(n-to*30)<=1,at+': a late picture is never shown: '+n+' instead of '+to*30);
    }
    assert.deepEqual(errors,[],at);await page.close();
  }
  console.log('PASS',NAME,'the preview shows the moment it jumped to');
}catch(e){console.error('FAIL',NAME,e);process.exitCode=1;}finally{await browser.close();}
}
server.close();await rm(dir,{recursive:true,force:true});
