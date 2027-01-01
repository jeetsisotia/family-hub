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
    // The engine on Linux lacks what the page knows Safari by; its wrong pictures are the same.
    if(NAME==='WebKit')await page.addInitScript(()=>{const P=HTMLVideoElement.prototype;if(typeof P.webkitSetPresentationMode!=='function')P.webkitSetPresentationMode=()=>{};});
    await page.goto(url+(query||'?studio=current'));if(query)await page.waitForSelector('#stage91');await page.setInputFiles('#files',clip);await page.waitForFunction(()=>!document.querySelector('#play').disabled);await page.waitForTimeout(500);
    const off={edit:[],engine:[]};
    for(const to of [1,2.5,.5,4,3.2,1.7,4.4,.8]){
      const seek=t=>page.evaluate(t=>{const e=document.querySelector('#seek');e.value=String(t);for(const q of ['input','change'])e.dispatchEvent(new Event(q,{bubbles:true}));},t);
      await seek(0);await page.waitForTimeout(300);await page.evaluate(()=>document.querySelector('#play').click());await page.waitForFunction(()=>document.querySelector('#player').currentTime>1);
      // Moving the slider while it plays stops and jumps in the same instant.
      await seek(to);await page.waitForFunction(()=>!document.querySelector('#player').seeking);await page.waitForTimeout(1000);
      // A repair may still be under way: it has to be over, and right, within 4 s.
      const now=()=>page.evaluate(()=>{const read=x=>{const t=document.createElement('canvas');t.width=8;t.height=1;const g=t.getContext('2d');g.drawImage(x,0,0,8,1);const d=g.getImageData(0,0,8,1).data;let n=0;for(let k=0;k<8;k++)if(d[k*4]>127)n+=2**k;return n;};const v=document.querySelector('#player');return [read(document.querySelector('#preview')),read(v),v.currentTime];});
      const want=Math.floor(to*30+1e-3),until=Date.now()+3000;let [edit,own,time]=await now();while((edit!==want||own!==want||Math.abs(time-to)>.01)&&Date.now()<until){await page.waitForTimeout(100);[edit,own,time]=await now();}
      assert.ok(Math.abs(time-to)<=.01,at+': stands at '+time+' instead of '+to);off.edit.push(edit-want);off.engine.push(own-want);
    }
    console.log('INFO',at,'frames off after a jump: preview',off.edit.join(' '),'| the browser\'s own picture',off.engine.join(' '));
    assert.deepEqual(off.edit,off.engine,at+': the preview does not show the picture the browser has');assert.ok(off.edit.every(n=>Math.abs(n)<=1),at+': wrong moment');
    // The same every time: the browser says the jump is done, but hands the picture over 0.4 s later.
    await page.evaluate(()=>{
      const v=document.querySelector('#player'),old=document.createElement('canvas');old.width=640;old.height=360;let until=0;
      const P=CanvasRenderingContext2D.prototype,draw=P.drawImage,V=HTMLVideoElement.prototype,ask=V.requestVideoFrameCallback;
      v.addEventListener('seeking',()=>{if(performance.now()>until)draw.call(old.getContext('2d'),document.querySelector('#preview'),0,0,640,360);until=Infinity;},true);
      v.addEventListener('seeked',()=>{until=window.__late===false?0:performance.now()+400;},true);
      P.drawImage=function(x,...a){return draw.call(this,x===v&&performance.now()<until?old:x,...a);};
      V.requestVideoFrameCallback=function(f){return ask.call(this,(...a)=>{if(window.__silent)return;const wait=()=>performance.now()<until?setTimeout(wait,20):f(...a);wait();});};
    });
    // The last two jumps in Chrome come without any report, which it skips now and then by itself.
    for(const [to,silent] of [[3],[1.2],...(NAME==='WebKit'?[]:[[2.2,true],[.4,true]])]){
      await page.evaluate(v=>{window.__silent=v;},!!silent);
      const shown=()=>page.evaluate(()=>{const t=document.createElement('canvas');t.width=8;t.height=1;const g=t.getContext('2d');g.drawImage(document.querySelector('#preview'),0,0,8,1);const d=g.getImageData(0,0,8,1).data;let n=0;for(let k=0;k<8;k++)if(d[k*4]>127)n+=2**k;return n;});
      await page.evaluate(t=>{const e=document.querySelector('#seek');e.value=String(t);for(const q of ['input','change'])e.dispatchEvent(new Event(q,{bubbles:true}));},to);
      await page.waitForFunction(()=>!document.querySelector('#player').seeking);const until=Date.now()+5000;let n=await shown();while(Math.abs(n-to*30)>1&&Date.now()<until){await page.waitForTimeout(50);n=await shown();}await page.waitForTimeout(600);n=await shown();assert.ok(Math.abs(n-to*30)<=1,at+': a late picture is never shown'+(silent?' without a report':'')+': '+n+' instead of '+to*30);
    }
    // Safari only: it never hands the picture over. The page jumps away and back by itself, shows nothing of that, and a tap stops it at the right time.
    if(NAME==='WebKit'){
      await page.evaluate(()=>{
        const v=document.querySelector('#player'),old=document.createElement('canvas');old.width=640;old.height=360;const P=CanvasRenderingContext2D.prototype,draw=P.drawImage,V=HTMLVideoElement.prototype,ask=V.requestVideoFrameCallback;
        window.__late=false;window.__stuck={on:false,jumps:[]};const T=window.__stuck;
        window.__stick=()=>{draw.call(old.getContext('2d'),document.querySelector('#preview'),0,0,640,360);T.on=true;T.jumps=[];};
        v.addEventListener('seeking',()=>{T.jumps.push(+v.currentTime.toFixed(2));if(T.jumps.length>1)T.on=false;},true);
        P.drawImage=function(x,...a){return draw.call(this,x===v&&T.on?old:x,...a);};V.requestVideoFrameCallback=function(f){return ask.call(this,(...a)=>{if(!T.on)f(...a);});};
      });
      // Read the preview and source in one browser task. A correct canvas can
      // remain visible throughout another WebKit detour and return.
      const sample=()=>page.evaluate(()=>{
        const t=document.createElement('canvas');t.width=8;t.height=1;const g=t.getContext('2d');g.drawImage(document.querySelector('#preview'),0,0,8,1);const d=g.getImageData(0,0,8,1).data;let n=0;for(let k=0;k<8;k++)if(d[k*4]>127)n+=2**k;
        const v=document.querySelector('#player');
        return {n,jumps:window.__stuck.jumps.slice(),time:v.currentTime,seeking:v.seeking,ready:v.readyState,value:Number(document.querySelector('#seek').value),at:performance.now()};
      });
      const seek=to=>page.evaluate(t=>{window.__stick();const e=document.querySelector('#seek');e.value=String(t);for(const q of ['input','change'])e.dispatchEvent(new Event(q,{bubbles:true}));},to);
      for(const to of [3,.2]){
        await seek(to);
        const seen=new Set(),slider=new Set(),deadline=performance.now()+5000;
        let state,since=null,count=0,settled=false;
        while(performance.now()<deadline){
          state=await sample();
          const {n,jumps,time,seeking,ready,value,at:now}=state;
          seen.add(n);slider.add(value);
          const complete=[3,5,7].includes(jumps.length)&&!seeking&&ready>=2&&Math.abs(time-to)<.01&&Math.abs(n-to*30)<=1;
          if(!complete||count!==jumps.length)since=null;
          count=jumps.length;
          if(complete){
            since??=now;
            if(now-since>=600&&performance.now()<=deadline){settled=true;break;}
          }
        }
        const {n,jumps}=state;console.log('INFO',at,'stuck picture: jumps',jumps.join(' '),'pictures seen',[...seen].join(' '));
        assert.ok(Math.abs(n-to*30)<=1,at+': the picture stays wrong: '+n);assert.ok([3,5,7].includes(jumps.length),at+': three tries at most: '+jumps);assert.ok(seen.size<=2,at+': the way there and back is visible: '+[...seen]);assert.deepEqual([...slider],[to],at+': the slider moved');
        assert.ok(settled,at+': no stable return within 5s: '+JSON.stringify(state));
      }
      await seek(4);await page.waitForFunction(()=>window.__stuck.jumps.length>1,null,{polling:5});const time=await page.evaluate(()=>{window.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));return document.querySelector('#player').currentTime;});assert.ok(Math.abs(time-4)<.01,at+': a tap acts at the wrong time '+time);
      await page.waitForTimeout(900);assert.ok(Math.abs((await sample()).n-120)<=1,at+': wrong picture after a tap');
    }
    // Safari only: the right picture is reported while the way back still runs, and for 0.1 s the detour's one is drawn. After 0.35 s it may be seen, but never stay.
    if(NAME==='WebKit')for(const [silent,old] of [[false,100],[true,100],[false,350]]){
      const later=await browser.newPage({viewport:{width:w,height:h},isMobile:touch,hasTouch:touch});
      await later.addInitScript(()=>{
        const P=CanvasRenderingContext2D.prototype,draw=P.drawImage,V=HTMLVideoElement.prototype,ask=V.requestVideoFrameCallback;if(typeof V.webkitSetPresentationMode!=='function')V.webkitSetPresentationMode=()=>{};
        const T=window.__late2={on:false,jumps:0,until:0,old:document.createElement('canvas'),first:null,calls:[]};T.old.width=640;T.old.height=360;
        const mine=v=>T.on&&v.id==='player';
        document.addEventListener('seeking',e=>{if(!mine(e.target))return;T.jumps++;},true);
        document.addEventListener('seeked',e=>{if(!mine(e.target))return;if(T.jumps===2)draw.call(T.old.getContext('2d'),e.target,0,0,640,360);if(T.jumps===3)T.until=performance.now()+T.keep;},true);
        P.drawImage=function(x,...a){const v=x?.id==='player'&&T.on,old=v&&(T.jumps===1?T.first:T.jumps===3&&performance.now()<T.until?T.old:null);return draw.call(this,old||x,...a);};
        V.requestVideoFrameCallback=function(f){if(!mine(this))return ask.call(this,f);T.calls=[f];return 1;};
      });
      await later.goto(url+(query||'?studio=current'));if(query)await later.waitForSelector('#stage91');await later.setInputFiles('#files',clip);await later.waitForFunction(()=>!document.querySelector('#play').disabled);await later.waitForTimeout(900);
      const number=()=>later.evaluate(()=>{const t=document.createElement('canvas');t.width=8;t.height=1;const g=t.getContext('2d');g.drawImage(document.querySelector('#preview'),0,0,8,1);const d=g.getImageData(0,0,8,1).data;let n=0;for(let k=0;k<8;k++)if(d[k*4]>127)n+=2**k;return n;});
      await later.evaluate(([silent,old])=>{const T=window.__late2;T.keep=old;T.first=document.createElement('canvas');T.first.width=640;T.first.height=360;CanvasRenderingContext2D.prototype.drawImage.call(T.first.getContext('2d'),document.querySelector('#preview'),0,0,640,360);T.on=true;
        // The third jump is the way back: report it at once, as Safari can. `silent`: never.
        document.querySelector('#player').addEventListener('seeking',e=>{if(T.jumps===3&&!silent)for(const f of T.calls.splice(0))f(performance.now(),{mediaTime:e.target.currentTime});});
        const e=document.querySelector('#seek');e.value='3';for(const q of ['input','change'])e.dispatchEvent(new Event(q,{bubbles:true}));},[silent,old]);
      const seen=new Set(),from=Date.now();for(let since=0;Date.now()-from<5000&&(!since||Date.now()-since<600);){const n=await number();seen.add(n);if(Math.abs(n-90)>1)since=0;else since||=Date.now();}const jumps=await later.evaluate(()=>window.__late2.jumps);
      console.log('INFO',at,silent?'no report: jumps':'early report: jumps',jumps,'pictures seen',[...seen].join(' '),'after ms',Date.now()-from-600);assert.ok(silent?jumps>=3:jumps===3,at+': jumps '+jumps);assert.ok(Math.abs(await number()-90)<=1,at+': the picture of the detour stays');if(old===100)assert.ok(![...seen].includes(75),at+': the detour is visible');await later.close();
    }
    assert.deepEqual(errors,[],at);await page.close();
  }
  console.log('PASS',NAME,'the preview shows the moment it jumped to');
}catch(e){console.error('FAIL',NAME,e);process.exitCode=1;}finally{await browser.close();}
}
server.close();await rm(dir,{recursive:true,force:true});
