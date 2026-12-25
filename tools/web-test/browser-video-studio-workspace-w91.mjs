// The new workspace arranges the existing editor. In real browsers, with
// synthetic clips: no control is lost, every one can be reached, the preview
// never moves or resizes when the tool changes, there is room to edit on small
// screens, and an edit gives the same project as in the current layout.
// Emulated phone sizes only; this is not proof for a physical phone.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {selectedEngines} from './video-browser-engines.mjs';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const temp=await mkdtemp(join(tmpdir(),'sarah-workspace-')),web=new URL('../../web/',import.meta.url);
const server=createServer(async(req,res)=>{
 const name=req.url.slice(1).split('?')[0];if(!/^video-[\w-]+\.(html|css|mjs)$/.test(name)){res.writeHead(404).end();return;}
 try{const body=await readFile(new URL(name,web));res.writeHead(200,{'Content-Type':name.endsWith('.html')?'text/html':name.endsWith('.css')?'text/css':'text/javascript'});res.end(body);}catch{res.writeHead(404).end();}
});
const files=['one','two','three'].map(n=>join(temp,n+'.mp4'));let failed=0;
const controls=page=>page.evaluate(()=>[...document.querySelectorAll('button,select,input,textarea,summary,a')].map(e=>e.id||e.tagName+':'+e.textContent.trim().replace(/^(Automatic saving):.*/,'$1').slice(0,60)));
const off=page=>page.evaluate(()=>[...document.querySelectorAll('button[id],select[id],input[id],textarea[id]')].filter(e=>e.matches(':disabled')).map(e=>e.id).sort());
try{
 for(const [i,f] of files.entries()){const r=spawnSync('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i','testsrc=s=640x360:r=30:d='+(3-i*.5),'-f','lavfi','-i','sine='+(300+i*100)+':d=3','-c:v','libx264','-bf','0','-pix_fmt','yuv420p','-c:a','aac','-shortest',f],{timeout:30000});if(r.error||r.status!==0)throw Error(String(r.error??r.stderr));}
 await new Promise((ok,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',ok);});
 const origin='http://127.0.0.1:'+server.address().port+'/video-studio.html';
 for(const [name,engine] of selectedEngines([['Chromium',chromium],['WebKit',webkit]])){
  let browser;
  try{
   browser=await engine.launch({headless:process.env.VIDEO_NATIVE_HEADED!=='1'});
   const open=async(size,query)=>{const context=await browser.newContext({viewport:{width:size[0],height:size[1]},isMobile:size[0]<1000,hasTouch:size[0]<1000}),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
     await page.goto(origin+query);if(query)await page.waitForSelector('#stage91');else await page.waitForFunction(()=>/Choose videos/.test(document.querySelector('#status').textContent));return {context,page,errors};};
   const load=async page=>{await page.setInputFiles('#files',files);await page.waitForFunction(()=>document.querySelectorAll('#clips button').length===3&&!document.querySelector('#playProject').disabled&&!document.querySelector('#editor').disabled,null,{timeout:30000});};

   // 1. The same controls, in the same on/off state, empty and with clips.
   const old=await open([390,844],''),now=await open([390,844],'?studio=new');
   assert.equal(await old.page.locator('#stage91').count(),0,'the current layout stays the default');
   for(const step of ['empty','three clips']){
    if(step!=='empty'){await Promise.all([load(old.page),load(now.page)]);await now.page.waitForTimeout(400);}
    const had=await controls(old.page),has=new Set(await controls(now.page));assert.ok(had.length>400,'controls '+had.length);
    assert.deepEqual(had.filter(c=>!has.has(c)&&!/Jump|^A:(Preview|Timeline|Settings)$/.test(c)),[],step+': lost controls');
    const extra=(await off(now.page)).filter(i=>!/91$/.test(i));assert.deepEqual(extra,await off(old.page),step+': on/off state');
   }
   // 2. Every control that works in the current layout can be reached here. Left
   // out: the current layout's own tab, and two sliders the timeline's replaces.
   const visible=()=>[...document.querySelectorAll('button[id],select[id],input[id],textarea[id]')].filter(e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden').map(e=>e.id);
   const openAll=page=>page.evaluate(()=>document.querySelectorAll('details').forEach(d=>{d.open=true;}));
   await openAll(old.page);await old.page.evaluate(()=>document.querySelectorAll('#quick-panels button[data-panel]').forEach(b=>{document.getElementById(b.dataset.panel).hidden=false;}));
   const wanted=await old.page.evaluate(visible),seen=new Set(),page=now.page;await openAll(page);
   const collect=async()=>{for(const id of await page.evaluate(visible))seen.add(id);};
   const parts=async()=>{const n=await page.locator('#chips91 button[data-index]').count(),ids=await page.locator('#chips91 button[data-index]').evaluateAll(b=>b.map(x=>x.dataset.index));await collect();
     for(let i=0;i<n;i++){await page.locator('#chips91 button[data-index="'+ids[i]+'"]').click();await collect();const frame=await stage();assert.deepEqual(frame,still,'the preview moved: '+await page.evaluate(()=>document.documentElement.dataset.tab)+' '+i);if(await page.locator('#back91').count())await page.locator('#back91').click();}};
   const stage=()=>page.evaluate(()=>['.screen','.playbar91','#visualTimeline'].map(s=>{const r=document.querySelector(s).getBoundingClientRect();return [r.x,r.y,r.width,r.height].map(Math.round).join();}));
   await page.locator('#tabs91 [data-tab=edit]').click();const still=await stage();
   for(const t of ['media','audio','text','effects']){await page.locator('#tabs91 [data-tab='+t+']').click();await parts();}
   await page.locator('#tabs91 [data-tab=edit]').click();for(const t of ['edit','adjust','clipfx']){await page.locator('#switch91 [data-tab='+t+']').click();await parts();}
   await page.locator('#menu91').click();await parts();await page.locator('#openExport91').click();await page.locator('#openExport91').click();await collect();
   assert.deepEqual(wanted.filter(id=>!seen.has(id)&&!['seek','projectSeek','advancedTab'].includes(id)),[],'controls that cannot be reached');
   console.log('INFO',name,wanted.length,'working controls reached;',now.errors.length+old.errors.length,'script errors');
   // Clip pictures show the clip. Safari's engine used to draw them black.
   const colours=await page.evaluate(()=>Promise.all([...document.querySelectorAll('#visualTrack [data-thumbnail]')].map(async e=>{const i=new Image();i.src=/url\("?([^")]+)/.exec(e.style.backgroundImage)[1];await i.decode();const c=document.createElement('canvas');c.width=112;c.height=64;const x=c.getContext('2d');x.drawImage(i,0,0);return Math.max(...x.getImageData(0,0,112,64).data.filter((v,k)=>k%4!==3));})));
   assert.equal(colours.length,3,'clip pictures');assert.ok(colours.every(v=>v>100),'black clip pictures '+colours);
   // Good news leaves by itself; a problem stays until closed. Neither moves the page.
   const say=text=>page.evaluate(t=>{document.querySelector('#status').textContent=t;},text),toast=page.locator('#toast91');
   await say('Trim could not be applied.');await page.waitForTimeout(4500);assert.equal(await toast.isVisible(),true,'a problem stays');await page.locator('#toastClose91').click();assert.equal(await toast.isVisible(),false);
   await say('Trim applied.');assert.equal(await toast.isVisible(),true);await page.waitForTimeout(4500);assert.equal(await toast.isVisible(),false,'good news leaves');
   // Sliders that cannot work here say why.
   assert.equal(await page.evaluate(()=>document.querySelector('#colourNote91').hidden===!document.querySelector('#grades').disabled),true,'colour note');
   // 3. Previous/next, resizing by touch and keyboard, folding, full screen.
   await page.locator('#openExport91').click();await page.locator('#tabs91 [data-tab=edit]').click();await page.locator('#switch91 [data-tab=edit]').click();
   while(await page.locator('#clipPrev91').isEnabled())await page.locator('#clipPrev91').click();
   assert.match(await page.locator('#clipCard91').textContent(),/Clip 1 of 3/);await page.locator('#clipNext91').click();await page.waitForFunction(()=>/Clip 2 of 3/.test(document.querySelector('#clipCard91').textContent));
   const height=()=>page.locator('.screen').evaluate(e=>e.offsetHeight),normal=await height();
   await page.locator('#stageGrip91').focus();await page.keyboard.press('ArrowUp');assert.equal(await height(),normal-24);
   const box=await page.locator('#stageGrip91').boundingBox();await page.mouse.move(box.x+box.width/2,box.y+12);await page.mouse.down();await page.mouse.move(box.x+box.width/2,box.y-48,{steps:4});await page.mouse.up();
   const small=await height();assert.ok(Math.abs(small-(normal-24-60))<=2,'dragged to '+small);
   const sheet=()=>page.locator('#sheet91').evaluate(e=>e.clientHeight),before=await sheet();await page.locator('#stageLine91').click();const more=await sheet();assert.ok(more>before+50,'folding the timeline gives room: '+before+' to '+more);assert.equal(await page.locator('#visualSeek').isVisible(),true,'can still scrub');await page.locator('#stageLine91').click();
   await page.locator('#stageFull91').click();assert.ok(await height()>700,'full screen');assert.equal(await page.locator('#playProject').isVisible(),true);await page.keyboard.press('Escape');assert.equal(await height(),small);
   // 4. The same edit in both layouts gives the same project.
   const edit=async(p,isNew)=>{if(isNew){await p.locator('#tabs91 [data-tab=edit]').click();await p.locator('#switch91 [data-tab=edit]').click();}
     await p.locator('#clips button').nth(1).evaluate(b=>b.click());await p.waitForFunction(()=>document.querySelectorAll('#clips button')[1].getAttribute('aria-pressed')==='true');
     if(isNew)await p.locator('#chips91 button',{hasText:'Trim'}).click();await p.locator('#end').fill('2');await p.locator('#trim').click();
     if(isNew){await p.locator('#back91').click();await p.locator('#chips91 button',{hasText:'Speed'}).click();}await p.locator('#clipSpeed').selectOption('2');
     await p.waitForFunction(()=>/2×/.test(document.querySelectorAll('.clip-range')[1].textContent));return p.locator('.clip-range').allTextContents();};
   assert.deepEqual(await edit(page,true),await edit(old.page,false),'same edit, same project');
   assert.deepEqual([...now.errors,...old.errors],[]);await old.context.close();await now.context.close();
   // 5. Room to edit on real phone sizes, upright and on their side.
   await Promise.all([[390,844],[390,664],[375,553],[360,640],[360,560],[412,780],[844,340],[750,320],[1440,860]].map(async size=>{
    const {context,page,errors}=await open(size,'?studio=new');await load(page);await page.locator('#tabs91 [data-tab=edit]').click();await page.waitForTimeout(200);
    for(const t of ['edit','adjust','clipfx'])for(const m of [1]){await page.locator('#switch91 [data-tab='+t+']').click();
     const f=await page.evaluate(()=>{const h=s=>document.querySelector(s).getBoundingClientRect(),d=document.documentElement,s=document.querySelector('#sheet91');return {preview:Math.round(h('.screen').height),tools:s.clientHeight,down:document.scrollingElement.scrollHeight-innerHeight,side:d.scrollWidth-innerWidth,inside:s.scrollWidth-s.clientWidth,small:[...document.querySelectorAll('#tabs91 button,#switch91 button,.playbar91 button,.top button,#chips91 button')].filter(b=>b.getClientRects().length&&(b.offsetHeight<44||b.offsetWidth<44)).map(b=>b.id||b.textContent)};});
     if(t==='edit')console.log('INFO',name,size.join('x'),JSON.stringify(f));
     assert.ok(f.tools>=160,size+' '+t+': only '+f.tools+' px of tools');assert.ok(f.preview>=80,size+': preview '+f.preview);assert.ok(f.down<=0&&f.side<=0&&f.inside<=0,size+' '+t+': the page scrolls '+JSON.stringify(f));assert.deepEqual(f.small,[],size+': small buttons');}
    assert.deepEqual(errors,[]);await context.close();}));
   console.log('PASS',name,'workspace');
  }catch(e){failed++;console.log('FAIL',name,String(e.message).slice(0,900));}
  finally{await browser?.close();}
 }
}finally{if(server.listening)await new Promise(ok=>server.close(ok));await rm(temp,{recursive:true,force:true});}
process.exitCode=failed?1:0;
