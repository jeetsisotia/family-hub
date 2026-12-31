// Presets by category and kind, and sliders that keep their value while a
// finger scrolls over them. Chromium gets real touches; WebKit has no way to
// send a moving finger, so it gets the same pointer events.
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {selectedEngines} from './video-browser-engines.mjs';
import {presetGrade112} from '../../web/video-presets.mjs';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const root=new URL('../../web/',import.meta.url),temp=await mkdtemp(join(tmpdir(),'presets-w112-')),file=join(temp,'one.mp4');let failed=0;
const server=createServer(async(q,r)=>{try{const n=new URL(q.url,'http://x').pathname.slice(1);if(!/^[a-z0-9.-]+$/i.test(n))throw 0;const b=await readFile(new URL(n,root));r.writeHead(200,{'content-type':n.endsWith('.html')?'text/html':n.endsWith('.css')?'text/css':'text/javascript'});r.end(b);}catch{r.writeHead(404).end();}});
try{
 const made=spawnSync('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i','testsrc=s=360x640:r=30:d=2','-f','lavfi','-i','sine=440:r=48000:d=2','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac','-shortest',file],{timeout:30000});assert.equal(made.status,0,String(made.stderr));
 await new Promise((ok,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',ok);});
 for(const [name,engine] of selectedEngines([['Chromium',chromium],['WebKit',webkit]])){
  let browser;
  try{
   browser=await engine.launch({headless:process.env.VIDEO_NATIVE_HEADED!=='1'});
   const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true}),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
   const ready=()=>page.waitForFunction(()=>!document.querySelector('#editor').disabled&&!document.querySelector('#tone').disabled,null,{timeout:30000});
   const values=()=>page.evaluate(()=>Object.fromEntries([...document.querySelectorAll('#grades input[type=range],#tone input[type=range]')].map(e=>[e.id,Number(e.value)])));
   await page.goto('http://127.0.0.1:'+server.address().port+'/video-studio.html?studio=new');await page.waitForSelector('#stage91');
   for(const n of [1,2]){await page.setInputFiles('#files',file);await page.waitForFunction(n=>document.querySelectorAll('#clips li').length===n,n);await ready();}
   await page.evaluate(()=>document.querySelector('#clips li button').click());await ready();
   // 1. Presets come first: the first row under Edit, and the first tool of Adjust.
   await page.locator('#tabs91 [data-tab=edit]').tap();assert.equal(await page.locator('#chips91 button').first().getAttribute('id'),'presetRow112');
   await page.locator('#presetRow112').tap();assert.match(await page.locator('#chips91 button[aria-pressed=true]').textContent(),/^Presets$/);
   assert.ok(await page.evaluate(()=>{const s=document.querySelector('#sheet91').getBoundingClientRect();return [...document.querySelectorAll('#presets112 .tile93')].every(b=>b.getBoundingClientRect().bottom<=s.bottom+6);}),'the preset pictures are in view at once');
   // 2. Category, kind, preset: the sliders take its values; one undo takes them back.
   await page.locator('[data-category=film]').tap();await page.locator('[data-kind=cool]').tap();assert.deepEqual(await page.locator('#presets112 .tile93').allTextContents(),['Original','Steel','Ice','Teal']);
   // The timeline picture arrives a moment after the clip.
   await page.waitForFunction(()=>new Set([...document.querySelectorAll('#presets112 canvas')].map(c=>c.toDataURL())).size===4,null,{timeout:15000}).catch(()=>assert.fail('each picture shows its own preset'));
   await page.locator('[data-preset=teal]').tap();await ready();assert.deepEqual(await values(),presetGrade112('teal'));assert.equal(await page.locator('[data-preset=teal]').getAttribute('aria-pressed'),'true');
   assert.equal(await page.locator('#toast91').isVisible(),false,'no message over the compared picture');
   await page.locator('[data-preset=ice]').tap();await ready();assert.deepEqual(await values(),presetGrade112('ice'),'nothing is left of the preset before');
   await page.locator('#undo').tap();await ready();assert.deepEqual(await values(),presetGrade112('teal'),'one undo step');
   await page.locator('#presetStrength112').evaluate(e=>{e.value='50';for(const t of ['input','change'])e.dispatchEvent(new Event(t,{bubbles:true}));});await ready();assert.deepEqual(await values(),presetGrade112('teal',50));
   await page.locator('#presetAll112').click();await ready();await page.evaluate(()=>document.querySelectorAll('#clips li')[1].querySelector('button').click());await ready();assert.deepEqual(await values(),presetGrade112('teal',50),'the other clip has it too');
   await page.locator('[data-preset=""]').click();await ready();assert.ok(Object.values(await values()).every(v=>v===0),'Original clears it');
   // 3. Light & colour in short groups; All shows every slider.
   await page.locator('#chips91 button',{hasText:'Light & colour'}).click();const shown=()=>page.evaluate(()=>[...document.querySelectorAll('#grades input[type=range],#tone input[type=range]')].filter(e=>e.getClientRects().length).map(e=>e.id));
   assert.equal((await shown()).length,11);const seen=[];for(const g of ['light','tones','colour']){await page.locator('[data-group='+g+']').click();const now=await shown();assert.ok(now.length>=3&&now.length<=4,g);seen.push(...now);}assert.equal(new Set(seen).size,11,'each slider is in one group');
   await page.locator('[data-group=all]').click();
   // 4. A finger: scrolling and tapping change nothing, sideways changes one slider, from the value it had.
   const cdp=name==='Chromium'?await context.newCDPSession(page):null;
   // A browser captures only a real finger; the imitation sends every event to the same element anyway.
   if(!cdp)await page.evaluate(()=>{const own=Element.prototype.setPointerCapture;Element.prototype.setPointerCapture=function(id){if(id!==7)own.call(this,id);};});
   const finger=async(points,cancel=false)=>{
    if(cdp){for(const [i,[x,y]] of points.entries()){await cdp.send('Input.dispatchTouchEvent',{type:i?'touchMove':'touchStart',touchPoints:[{x,y}]});await page.waitForTimeout(16);}await cdp.send('Input.dispatchTouchEvent',{type:cancel?'touchCancel':'touchEnd',touchPoints:[]});}
    else await page.evaluate(([points,cancel])=>{const [x,y]=points[0],e=document.elementFromPoint(x,y),send=(type,[clientX,clientY])=>e.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,isPrimary:true,pointerId:7,pointerType:'touch',clientX,clientY}));send('pointerdown',points[0]);for(const p of points.slice(1))send('pointermove',p);send(cancel?'pointercancel':'pointerup',points.at(-1));},[points,cancel]);
    await page.waitForTimeout(250);
   };
   const spot=async(id,part)=>{await page.evaluate(id=>{document.querySelector('#sheet91').style.scrollSnapType='none';document.getElementById(id).closest('.grade-slider108').scrollIntoView({block:'center',behavior:'instant'});},id);await page.waitForTimeout(80);const b=await page.locator('#'+id).boundingBox();return {x:b.x+b.width*part,y:b.y+b.height/2,w:b.width};};
   const line=(a,dx,dy,n=8)=>Array.from({length:n+1},(_,i)=>[a.x+dx*i/n,a.y+dy*i/n]);
   const top=()=>page.locator('#sheet91').evaluate(e=>e.scrollTop),zero=await values();
   let a=await spot('shadows',.8),before=await top();await finger(line(a,6,-70));assert.deepEqual(await values(),zero,'scrolling over a slider changed it');if(cdp)assert.ok(await top()>before+20,'the panel scrolled');
   a=await spot('whites',.2);await finger(line(a,30,60));assert.deepEqual(await values(),zero,'a slanted scroll changed a slider');
   a=await spot('whites',.9);await finger([[a.x,a.y]]);assert.deepEqual(await values(),zero,'a touch alone changed a slider');
   a=await spot('shadows',.8);await finger(line(a,-a.w*.3,2,12));let v=await values();assert.ok(v.shadows<=-35&&v.shadows>=-70,'a sideways drag starts from the old value: '+v.shadows);assert.ok(Object.entries(v).every(([k,n])=>k==='shadows'||n===0));
   await page.locator('#undo').tap();await ready();assert.deepEqual(await values(),zero,'the drag is one undo step');
   a=await spot('shadows',.5);await finger(line(a,a.w*.3,0,12),true);await ready();assert.deepEqual(await values(),zero,'an interrupted drag changes nothing');
   // 5. Curve, wheel and sound graph: a scroll passes over them, a point still follows the finger, a tap still sets one.
   const open=async(tab,id)=>{await page.evaluate(([tab,id])=>{const inside=document.getElementById(id);(tab==='adjust'?(document.querySelector('#tabs91 [data-tab=edit]').click(),document.querySelector('#switch91 [data-tab=adjust]')):document.querySelector('#tabs91 [data-tab='+tab+']')).click();
     const at=inside.closest('[data-part91]').dataset.part91;document.querySelector('#chips91 [data-index="'+at+'"]')?.click();for(let e=inside;e;e=e.parentElement)if(e.tagName==='DETAILS')e.open=true;},[tab,id]);await page.locator('#'+id).waitFor({state:'visible'});};
   const plot=async id=>{await page.evaluate(id=>{document.querySelector('#sheet91').style.scrollSnapType='none';document.getElementById(id).scrollIntoView({block:'center',behavior:'instant'});},id);await page.waitForTimeout(80);const b=await page.locator('#'+id).boundingBox(),s=await page.locator('#sheet91').boundingBox();return {b,s,at:(x,y)=>({x:b.x+b.width*x,y:b.y+b.height*y})};};
   const seenAt=(q,p)=>p.y>q.s.y+4&&p.y<q.s.y+q.s.height-4,curve=()=>page.locator('.fx48-curve-nodes input').evaluateAll(a=>a.map(e=>Number(e.value))),wheel=()=>page.locator('#fx48WheelTint').inputValue();
   await open('adjust','fx48CurvePlot');let q=await plot('fx48CurvePlot'),was=await curve(),p=q.at(.62,.5);assert.ok(seenAt(q,p),'the middle of the curve is in view');
   await finger(line(p,4,-60),!cdp);assert.deepEqual(await curve(),was,'scrolling over the curve changed it');
   q=await plot('fx48CurvePlot');await finger(line(q.at(.5,.5),0,-30));let bent=await curve();assert.ok(bent[2]>was[2]+5,'the middle point follows the finger: '+bent);assert.deepEqual([bent[0],bent[1],bent[3],bent[4]],[was[0],was[1],was[3],was[4]]);
   q=await plot('fx48CurvePlot');p=q.at(.75,.55);await finger([[p.x,p.y]]);assert.notEqual((await curve())[3],bent[3],'a tap sets a point');
   await open('adjust','fx48WheelPlot');q=await plot('fx48WheelPlot');const tint=await wheel();p=q.at(.8,.5);await finger(line(p,4,-50),!cdp);assert.equal(await wheel(),tint,'scrolling over the wheel changed it');
   q=await plot('fx48WheelPlot');await finger(line(q.at(.5,.5),q.b.width*.25,0));assert.ok(Number(await wheel())>20,'the wheel handle follows the finger');
   await open('audio','audioKeyGraph');const points=()=>page.evaluate(()=>document.querySelector('#undo').disabled+document.querySelector('#audioKeyGraph').toDataURL());q=await plot('audioKeyGraph');let graph=await points();p=q.at(.5,.6);await finger(line(p,4,-50),!cdp);assert.equal(await points(),graph,'scrolling over the sound graph changed it');
   q=await plot('audioKeyGraph');p=q.at(.5,.6);await finger([[p.x,p.y]]);await ready();assert.notEqual(await points(),graph,'a tap adds a point');
   assert.deepEqual(errors,[]);console.log('PASS '+name+' presets and sliders under a finger');
  }catch(e){failed++;console.error('FAIL '+name+' presets: '+(e.stack??e));}finally{await browser?.close();}
 }
}finally{server.close();await rm(temp,{recursive:true,force:true});}
if(failed)process.exitCode=1;
