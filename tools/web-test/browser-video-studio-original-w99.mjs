// "Original size": standing still, the preview has every pixel of a Full HD or
// 4K video, and the numbers on it are those of the picture really drawn. What
// cannot be shown so large is shown smaller and says so. The edit stays as it is.
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {selectedEngines} from './video-browser-engines.mjs';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const root=new URL('../../web/',import.meta.url),temp=await mkdtemp(join(tmpdir(),'original-w99-')),f=n=>join(temp,n);let failed=0;
const server=createServer(async(q,r)=>{try{const n=new URL(q.url,'http://x').pathname.slice(1);if(!/^[a-z0-9.-]+$/i.test(n))throw 0;const b=await readFile(new URL(n,root));r.writeHead(200,{'content-type':n.endsWith('.html')?'text/html':n.endsWith('.css')?'text/css':'text/javascript','cache-control':'no-store'});r.end(b);}catch{r.writeHead(404).end();}});
try{
 // Stripes one pixel wide: any smaller picture turns them grey.
 for(const [n,s] of [['wide4k.mp4','3840x2160'],['tall4k.mp4','2160x3840'],['wide.mp4','1920x1080'],['small.mp4','640x360']]){
  const r=spawnSync('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i',`color=c=black:s=${s}:r=10:d=0.1,format=gray,geq=lum='16+219*mod(X,2)'`,'-vf','loop=loop=29:size=1,format=yuv420p','-c:v','libx264','-preset','ultrafast','-crf','12','-movflags','+faststart',f(n)],{timeout:60000});assert.equal(r.status,0,String(r.error??r.stderr));}
 await new Promise((ok,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',ok);});
 const url='http://127.0.0.1:'+server.address().port+'/video-studio.html?studio=new';
 for(const [name,engine] of selectedEngines([['Chromium',chromium],['WebKit',webkit]])){
  const browser=await engine.launch({headless:process.env.VIDEO_NATIVE_HEADED!=='1'});
  try{
   for(const [n,w,h] of [['wide4k.mp4',3840,2160],['tall4k.mp4',2160,3840],['wide.mp4',1920,1080],['small.mp4',640,360]]){
    const page=await (await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true})).newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
    const set=(id,v)=>page.evaluate(([id,v])=>{const e=document.getElementById(id);if(e.disabled)throw Error(id+' is off');e.value=String(v);for(const t of ['input','change'])e.dispatchEvent(new Event(t,{bubbles:true}));},[id,v]);
    // How far neighbouring pixels in the middle of the picture lie apart, 0 to 255.
    const now=()=>page.evaluate(()=>{const c=document.querySelector('#preview'),t=document.querySelector('#previewSize99'),d=c.getContext('2d').getImageData(c.width/2-32,c.height/2,64,1).data;let s=0;for(let i=0;i<63;i++)s+=Math.abs(d[i*4]-d[i*4+4]);return {w:c.width,h:c.height,tag:t.hidden?'':t.textContent,fine:Math.round(s/63),status:document.querySelector('#status').textContent};});
    const until=async(what,ok)=>{let x;for(let i=0;i<80;i++){x=await now();if(ok(x))return x;await page.waitForTimeout(100);}assert.fail(name+' '+n+': '+what+' '+JSON.stringify(x));};
    await page.goto(url);await page.waitForSelector('#stage91');await page.setInputFiles('#files',f(n));await page.waitForFunction(()=>!document.querySelector('#play').disabled,null,{timeout:30000});await page.waitForTimeout(700);
    const auto=await now();assert.equal(auto.tag,'','the usual preview carries no numbers');
    // The person moves through the video at the very moment the picture wants to grow. Safari's engine does
    // that by itself after opening a video, and the picture then stayed at 1440 px.
    await page.evaluate(async()=>{const v=document.querySelector('#player'),e=document.querySelector('#previewQuality66');e.value='original';e.dispatchEvent(new Event('change',{bubbles:true}));for(let i=0;i<30;i++){v.currentTime=.3+i*.05;await new Promise(ok=>setTimeout(ok,15));}});
    const full=await until('not in original size',x=>x.w===w&&x.h===h);
    assert.equal(full.tag,`Shown ${w} × ${h} · clip ${w} × ${h}`);assert.ok(full.fine>150,'the finest detail is missing: '+full.fine);
    if(w>1920)assert.ok(auto.w<w,'the usual preview is smaller: '+JSON.stringify(auto));
    // The numbers lie clear of messages and of the Before / After button.
    const clear=()=>page.evaluate(()=>{const t=document.querySelector('#previewSize99').getBoundingClientRect();return ['#toast91','#compare93'].every(q=>{const r=document.querySelector(q).getBoundingClientRect();return !r.width||r.left>=t.right||r.right<=t.left||r.top>=t.bottom||r.bottom<=t.top;});});
    assert.ok(await clear(),'the numbers are covered');
    // Also with a wider font, which a phone or a person can have.
    const wide=await page.addStyleTag({content:'.screen *{font-family:monospace!important;letter-spacing:.06em}'});assert.ok(await clear(),'the numbers are covered with a wide font');await wide.evaluate(e=>e.remove());
    // Playing is the lighter picture, and says so. Then it is large again.
    await page.evaluate(()=>document.querySelector('#play').click());const plays=await until('no numbers while playing',x=>/^Playing /.test(x.tag)&&Math.max(x.w,x.h)<=960);assert.equal(plays.tag,`Playing ${plays.w} × ${plays.h} · clip ${w} × ${h}`);
    await page.waitForTimeout(300);await page.evaluate(()=>{const b=document.querySelector('#play');if(/pause/i.test(b.textContent+b.ariaLabel))b.click();});await until('not large again after playing',x=>x.w===w&&x.tag.startsWith('Shown '));
    // Light and a look: as large as the page can draw them in time, never with a message, and the numbers stay true.
    // A change is never first drawn in the largest size: that could hold up the page.
    await page.evaluate(()=>{const c=document.querySelector('#preview');window.__first=0;new MutationObserver(()=>{window.__first||=Math.max(c.width,c.height);}).observe(c,{attributes:true,attributeFilter:['width','height']});});
    await set('exposure',25);await page.waitForTimeout(2500);if(w>1920||h>1920)assert.ok(await page.evaluate(()=>window.__first)<=1440&&await page.evaluate(()=>window.__first)>0,'the changed picture came in the largest size first');const light=await until('light',x=>x.tag.startsWith('Shown '));
    await set('fxColorLook','warm-film');await page.evaluate(()=>document.querySelector('#fxColorApply').click());await page.waitForTimeout(3500);const look=await until('look',x=>x.tag.startsWith('Shown '));
    for(const x of [light,look]){assert.equal(x.tag,`Shown ${x.w} × ${x.h} · clip ${w} × ${h}`);assert.ok(x.w>=Math.min(w,480)&&!/fail|error|must|cannot|too /i.test(x.status),JSON.stringify(x));}
    const all={w:390,h:844};if(n==='wide4k.mp4'){
     // A phone on its side: without the timeline the picture gets more room, and the tools stay.
     await page.setViewportSize({width:844,height:390});await page.waitForTimeout(400);const box=()=>page.evaluate(()=>{const c=document.querySelector('#preview').getBoundingClientRect(),s=document.querySelector('#sheet91').getBoundingClientRect();return {w:Math.round(c.width),h:Math.round(c.height),tools:Math.round(s.width),over:document.documentElement.scrollWidth-innerWidth,title:Math.round(document.querySelector('#openExport91').getBoundingClientRect().left-(()=>{const r=document.createRange();r.selectNodeContents(document.querySelector('.top h1'));return r.getBoundingClientRect().right;})())};});
     const one=await box();await page.locator('#stageLine91').click();await page.waitForTimeout(400);const two=await box();Object.assign(all,{one,two});assert.ok(two.w>one.w&&two.h>=one.h&&two.tools>=280&&two.over<=0&&two.title>=0,JSON.stringify([one,two]));
    }
    await set('previewQuality66','auto');await until('numbers stay',x=>x.tag==='');assert.deepEqual(errors,[]);
    console.log('INFO',name,n,JSON.stringify({auto:[auto.w,auto.h,auto.fine],full:full.fine,playing:plays.w,light:light.w,look:look.w,...(all.one?{side:[all.one,all.two]}:{})}));await page.close();
   }
   console.log('PASS',name,'original size: every pixel of 4K and Full HD, true numbers, playing and effects smaller');
  }catch(e){failed++;console.log('FAIL',name,e.message);}
  finally{await browser.close();}
 }
}finally{server.close();await rm(temp,{recursive:true,force:true});}
process.exitCode=failed?1:0;
