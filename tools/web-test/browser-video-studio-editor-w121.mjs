// W121: the editor at rest, one panel for each tool, Cancel and Done, the six
// round sliders, and "Hold for original", at the sizes people use.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {spawnSync} from 'node:child_process';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createRequire} from 'node:module';
import {openTool} from './studio-tools-w121.mjs';
import {selectedEngines} from './video-browser-engines.mjs';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const web=new URL('../../web/',import.meta.url),temp=await mkdtemp(join(tmpdir(),'editor-')),files=[join(temp,'tall.mp4'),join(temp,'wide.mp4')];let failed=0;
const type=n=>n.endsWith('.html')?'text/html':n.endsWith('.css')?'text/css':/\.m?js$/.test(n)?'text/javascript':'application/octet-stream';
const server=createServer(async(q,r)=>{try{const n=new URL(q.url,'http://x').pathname.slice(1);if(!/^[\w.-]+$/.test(n))throw 0;const b=await readFile(new URL(n,web));r.writeHead(200,{'Content-Type':type(n)});r.end(b);}catch{r.writeHead(404).end();}});
const TOOLS=['Trim','Music','Text','Sticker','Effect','Filter','Adjust','More'];
try{
 for(const [i,size] of ['540x960','960x540'].entries()){const r=spawnSync('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i','testsrc=s='+size+':r=30:d=2','-c:v','libx264','-preset','ultrafast','-pix_fmt','yuv420p',files[i]],{timeout:30000});assert.equal(r.status,0,String(r.stderr));}
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));const origin='http://127.0.0.1:'+server.address().port+'/video-studio.html?studio=new';
 for(const [name,engine] of selectedEngines([['Chromium',chromium],['WebKit',webkit]])){let browser;try{
  browser=await engine.launch({headless:process.env.VIDEO_NATIVE_HEADED!=='1'});
  const open=async([width,height],list)=>{const phone=width<1000,context=await browser.newContext({viewport:{width,height},isMobile:phone,hasTouch:phone}),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.goto(origin);await page.waitForSelector('#stage91');assert.equal(await page.locator('#files').isEnabled(),true);
    await page.setInputFiles('#files',list);await page.waitForFunction(n=>document.querySelectorAll('#clips li').length===n&&!document.querySelector('#editor').disabled,list.length,{timeout:30000});
    await page.locator('#shape93 [data-aspect=source]').click();return {page,errors,close:()=>context.close()};};
  const ready=page=>page.waitForFunction(()=>!document.querySelector('#editor').disabled&&!document.querySelector('#play').disabled);
  const look=page=>page.evaluate(()=>{const r=s=>{const e=document.querySelector(s),b=e?.getBoundingClientRect();return b&&b.height&&getComputedStyle(e).visibility!=='hidden'?{x:b.x,y:b.y,w:b.width,h:b.height,b:b.bottom,r:b.right}:null;},c=document.querySelector('#preview'),p=r('#preview'),k=Math.min(p.w/c.width,p.h/c.height),d=document.documentElement,seen=[...document.querySelectorAll('.top button,.playbar91 button,#tabs91 button,#panelHead121 button,#rounds121 button,#quick121 button,#more121 button,#plus121,#compare93 button')].concat([...document.querySelectorAll('#sheet91 label:has(>input[type=checkbox])')]).filter(e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden');
    return {screen:r('.screen'),picture:{w:c.width*k,h:c.height*k},panel:r('.panel91'),line:r('#visualTimeline'),tools:r('#tabs91'),bar:r('.playbar91'),plus:r('#plus121'),fit:getComputedStyle(c).objectFit,scroll:Math.max(d.scrollHeight-innerHeight,d.scrollWidth-innerWidth),
      small:seen.filter(e=>e.offsetHeight<44||e.offsetWidth<44).map(e=>e.id||e.textContent),cut:seen.filter(e=>!e.closest('#sheet91')).filter(e=>{const b=e.getBoundingClientRect();return b.left<-1||b.right>innerWidth+1||b.top<-1||b.bottom>innerHeight+1;}).map(e=>e.id||e.textContent),names:[...document.querySelectorAll('#tabs91 button')].filter(e=>e.getClientRects().length).map(e=>e.textContent)};});
  const sound=(f,at)=>{assert.ok(f.scroll<=0,at+' scrolls');assert.deepEqual(f.small,[],at+' small');assert.deepEqual(f.cut,[],at+' cut off');assert.equal(f.fit,'contain');};
  // 1. At rest: picture, playback line, timeline and tools. A tool takes the place of the last two.
  await Promise.all([[390,844,496,400],[390,664,320,240],[375,667,320,240],[320,568,240,150]].map(async([w,h,rest,tool])=>{
   const {page,errors,close}=await open([w,h],[files[0]]),at=w+'x'+h;let f=await look(page);
   assert.equal(f.panel,null,at+' a panel at rest');assert.ok(f.line&&f.tools&&f.plus,at);assert.deepEqual(f.names,w<352?TOOLS.filter(t=>t!=='Sticker'):TOOLS,at);assert.ok(f.screen.h>=rest,at+' picture '+f.screen.h);assert.ok(f.picture.h>=f.screen.h-4||f.picture.w>=f.screen.w-4,at+' a tall video fills it');sound(f,at);
   for(const t of ['edit','audio','text','sticker','clipfx','effects','adjust','more']){await openTool(page,t);f=await look(page);const n=at+' '+t;
    assert.equal(f.tools,null,n);assert.equal(!!f.line,t==='edit',n+' timeline');assert.ok(f.panel.h>=160,n+' panel '+f.panel.h);assert.ok(f.screen.h>=(t==='edit'?tool-60:tool),n+' picture '+f.screen.h);sound(f,n);
    assert.equal(await page.locator('#done121').isVisible(),true);assert.equal(await page.locator('#cancel121').isVisible(),t!=='more',n);
    if(t!=='edit')assert.equal(await page.locator('#seek').isVisible()||await page.locator('#projectSeek').isVisible(),true,n+' the place in the video');}
   // Everything under More leads somewhere, and Done comes back to rest.
   for(const m of await page.locator('#more121 button').evaluateAll(b=>b.filter(x=>x.getClientRects().length).map(x=>x.dataset.more))){await openTool(page,'more');await page.locator('[data-more="'+m+'"]').click();if(m==='Thumbnail'){await page.locator('#cover126').waitFor();await page.locator('#coverClose126').click();continue;}assert.ok(await page.evaluate(()=>[...document.querySelectorAll('#sheet91 [data-part91]')].some(e=>e.getClientRects().length)),m+' opens nothing');}
   await openTool(page,'audio');assert.equal(await page.locator('#audioPanel').isVisible(),true,at+' Music begins with music');
   await page.locator('#done121').click();assert.equal((await look(page)).panel,null);assert.deepEqual(errors,[]);await close();}));
  // On a computer the six main sliders look the same, and one picture fills its clip.
  {const {page,errors,close}=await open([1366,768],[files[0]]);await openTool(page,'adjust');
   const six=await page.locator('[data-six121]').evaluateAll(all=>all.map(e=>{const r=e.querySelector('input[type=range]').getBoundingClientRect();return [Math.round(r.width),Math.round(r.height),e.querySelector('label').textContent];}));
   assert.equal(six.length,6);for(const x of six)assert.deepEqual(x.slice(0,2),six[0].slice(0,2),x[2]);assert.ok(six.some(x=>x[2]==='Warmth'));
   assert.equal(await page.evaluate(()=>{const b=document.querySelector('#visualTrack .visual-clip'),had=b.dataset.strip98;b.dataset.thumbnail='true';delete b.dataset.strip98;const v=getComputedStyle(b).backgroundRepeat;if(had)b.dataset.strip98=had;return v;}),'repeat-x');
   assert.deepEqual(errors,[]);await close();}
  // 2. Cancel is one step of Undo, Done keeps; a value never moves the video or the picture.
  {const {page,errors,close}=await open([390,844],files),value=id=>page.locator('#'+id).inputValue(),set=async(id,v)=>{await page.evaluate(([id,v])=>{const e=document.getElementById(id);e.value=v;for(const t of ['input','change'])e.dispatchEvent(new Event(t,{bubbles:true}));},[id,String(v)]);await ready(page);};
   await ready(page);const place=()=>page.evaluate(()=>[document.querySelector('#player').currentTime,document.querySelector('.playbar91 output').textContent,...['x','y','width','height'].map(k=>Math.round(document.querySelector('.screen').getBoundingClientRect()[k]))].join());
   await openTool(page,'adjust');const shown=()=>page.evaluate(()=>[...document.querySelectorAll('#grades input[type=range],#tone input[type=range]')].filter(e=>e.getClientRects().length).map(e=>e.id));
   const was=await place();for(const k of ['brightness','contrast','saturation','warmth','highlights','shadows']){await page.locator('[data-one='+k+']').click();assert.deepEqual(await shown(),[k]);const b=await page.locator('#'+k).boundingBox();assert.ok(b.width>=300&&b.height>=44,k+' is not large');await set(k,20);assert.equal(await place(),was,k+' moved the video');}
   assert.equal(await page.locator('#rounds121 [data-used]').count(),6);
   await page.locator('#cancel121').click();await ready(page);assert.equal(await value('brightness'),'0');assert.equal(await value('shadows'),'0');assert.equal((await look(page)).panel,null);
   await page.locator('#undo').click();await ready(page);assert.deepEqual([await value('brightness'),await value('shadows')],['20','20'],'one undo brings it back');
   await openTool(page,'adjust');await page.locator('[data-one=contrast]').click();await page.locator('#contrastReset108').click();await ready(page);assert.equal(await value('contrast'),'0');await page.locator('#done121').click();assert.deepEqual([await value('contrast'),await value('brightness')],['0','20'],'Done keeps');
   const steps=()=>page.locator('#undo').isEnabled();assert.equal(await steps(),true);await openTool(page,'adjust');await page.locator('#cancel121').click();await ready(page);assert.equal(await value('contrast'),'0','nothing changed, nothing taken back');
   // 3. Hold for original shows it only while held, also with a key, and stays beside Before / After.
   const seen=()=>page.locator('#before93').isVisible(),b=await page.locator('#hold121').boundingBox();assert.equal(await page.locator('#beforeAfter93').isVisible(),true);
   await page.mouse.move(b.x+b.width/2,b.y+b.height/2);await page.mouse.down();await page.waitForFunction(()=>!document.querySelector('#before93').hidden);await page.mouse.up();assert.equal(await seen(),false,'a short press does not switch');
   await page.locator('#hold121').focus();await page.keyboard.down('Space');await page.waitForFunction(()=>!document.querySelector('#before93').hidden);await page.keyboard.up('Space');assert.equal(await seen(),false);
   // 4. Trim: the most used actions are the editor's own, and Cancel brings a removed clip back.
   await openTool(page,'edit');assert.deepEqual(await page.locator('#quick121 button').allTextContents(),['Split','Speed','Backwards','Delete']);
   await page.locator('[data-quick=Delete]').click();await page.waitForFunction(()=>document.querySelectorAll('#clips li').length===1);await ready(page);await page.locator('#cancel121').click();await page.waitForFunction(()=>document.querySelectorAll('#clips li').length===2);
   // The same when it was the last clip: Cancel stays there.
   await openTool(page,'edit');for(const left of [1,0]){await page.locator('[data-quick=Delete]').click();await page.waitForFunction(n=>document.querySelectorAll('#clips li').length===n&&!document.querySelector('#files').disabled,left);if(left)await ready(page);}
   assert.equal(await page.locator('#cancel121').isVisible(),true,'Cancel after the last clip');await page.locator('#cancel121').click();await page.waitForFunction(()=>document.querySelectorAll('#clips li').length===2);await ready(page);
   assert.deepEqual(errors,[]);await close();}
  // 5. A computer: tools, picture, panel side by side, the timeline below. A phone held sideways keeps its tools.
  {const {page,errors,close}=await open([1440,900],files);await openTool(page,'adjust');const f=await look(page);sound(f,'computer');
   assert.ok(f.tools.r<=f.screen.x&&f.screen.r<=f.panel.x&&f.line.y>=f.bar.b-1&&f.line.w>f.screen.w,'computer '+JSON.stringify(f));assert.deepEqual(f.names,['Media',...TOOLS]);assert.ok(f.screen.h>=500);
   await page.setViewportSize({width:844,height:390});await page.waitForTimeout(200);const g=await look(page);assert.ok(g.tools&&g.panel&&g.panel.x>=g.screen.r-1,'sideways '+JSON.stringify(g));sound(g,'sideways');assert.ok(g.line.w>=g.screen.w-60,'the timeline is short sideways '+g.line.w);
   assert.ok(await page.evaluate(()=>document.querySelector('#rounds121').getBoundingClientRect().top>=document.querySelector('#openExport91').getBoundingClientRect().bottom-1),'the title lies over the tools sideways');assert.deepEqual(errors,[]);await close();}
  console.log('PASS',name,'editor at rest, tools, Cancel and Done');
 }catch(e){failed++;console.log('FAIL',name,String(e.stack??e).slice(0,1200));}finally{await browser?.close();}}
}finally{server.close();await rm(temp,{recursive:true,force:true});}
process.exitCode=failed?1:0;
