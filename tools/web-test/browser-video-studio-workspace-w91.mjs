// The new workspace arranges the existing editor. In real browsers, with
// synthetic clips: no control is lost, every one can be reached, the preview
// never moves or resizes when the tool changes, there is room to edit on small
// screens, and an edit gives the same project as in the current layout.
// Emulated phone sizes only; this is not proof for a physical phone.
import {openTool} from './studio-tools-w121.mjs';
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
 const name=req.url.slice(1).split('?')[0];if(!/^video-[\w-]+\.(html|css|mjs|webmanifest|png)$/.test(name)){res.writeHead(404).end();return;}
 try{const body=await readFile(new URL(name,web));res.writeHead(200,{'Content-Type':name.endsWith('.html')?'text/html':name.endsWith('.css')?'text/css':name.endsWith('.webmanifest')?'application/manifest+json':name.endsWith('.png')?'image/png':'text/javascript'});res.end(body);}catch{res.writeHead(404).end();}
});
const files=['one','two','three'].map(n=>join(temp,n+'.mp4'));let failed=0;
// The new workspace gives this section a plainer title; it must still be there.
const RENAMED={'SUMMARY:Export diagnostics':'SUMMARY:Technical details','SUMMARY:Advanced export & queue':'SUMMARY:More export choices','SUMMARY:Timeline keyboard shortcuts':'SUMMARY:Keyboard shortcuts','SUMMARY:Compositing & diagnostics':'SUMMARY:Order and transparency','SUMMARY:AI matte import format':'SUMMARY:What the mask file must look like','SUMMARY:Manual RGB balance':'SUMMARY:Red, green and blue'};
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
     await page.goto(origin+(query||'?studio=current'));if(query)await page.waitForSelector('#stage91');else await page.waitForFunction(()=>/Choose videos/.test(document.querySelector('#status').textContent));return {context,page,errors};};
   const load=async page=>{await page.setInputFiles('#files',files);await page.waitForFunction(()=>document.querySelectorAll('#clips button').length===3&&!document.querySelector('#playProject').disabled&&!document.querySelector('#editor').disabled,null,{timeout:30000}).catch(async e=>{throw Error('Three videos did not open: '+JSON.stringify(await page.evaluate(()=>{const v=document.querySelector('#player');return {size:[innerWidth,innerHeight],status:document.querySelector('#status').textContent,clips:document.querySelectorAll('#clips button').length,progress:document.querySelector('#importProgress')?.value,locked:['#playProject','#editor'].map(s=>document.querySelector(s).disabled),ready:v.readyState,network:v.networkState,seeking:v.seeking,code:v.error?.code};})),{cause:e});});};

   // 1. The same controls, in the same on/off state, empty and with clips.
   const old=await open([390,844],''),now=await open([390,844],'?studio=new');
   assert.equal(await old.page.locator('#stage91').count(),0,'the current layout stays the default');
   for(const step of ['empty','three clips']){
    if(step!=='empty'){await Promise.all([load(old.page),load(now.page)]);await now.page.waitForTimeout(400);
     // Each page saves by itself; the row of the saved project, with its Copy button, comes when that is done.
     for(const {page} of [old,now])await page.waitForFunction(()=>[...document.querySelectorAll('button')].some(b=>b.textContent==='Copy'),null,{timeout:20000});}
    const had=await controls(old.page),has=new Set(await controls(now.page));assert.ok(had.length>400,'controls '+had.length);
    assert.deepEqual(had.map(c=>RENAMED[c]||c).filter(c=>!has.has(c)&&!/Jump|^A:(Preview|Timeline|Settings)$/.test(c)),[],step+': lost controls');
    const extra=(await off(now.page)).filter(i=>!/(91|121)$|^preset/.test(i));assert.deepEqual(extra,await off(old.page),step+': on/off state');
   }
   // 2. Every control that works in the current layout can be reached here. Left
   // out: the current layout's own tab, and two sliders the timeline's replaces, and the way in (its way back is checked).
   const visible=()=>[...document.querySelectorAll('button[id],select[id],input[id],textarea[id]')].filter(e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden').map(e=>e.id);
   const openAll=page=>page.evaluate(()=>document.querySelectorAll('details').forEach(d=>{d.open=true;}));
   await openAll(old.page);await old.page.evaluate(()=>document.querySelectorAll('#quick-panels button[data-panel]').forEach(b=>{document.getElementById(b.dataset.panel).hidden=false;}));
   const wanted=await old.page.evaluate(visible),seen=new Set(),page=now.page;await openAll(page);
   const collect=async()=>{for(const id of await page.evaluate(visible))seen.add(id);};
   // A tap on a slider's value opens its −, + and Reset, one row at a time; a second tap closes them.
   const rows=async()=>{const r=await page.evaluate(()=>{const ids=[],open=()=>document.querySelectorAll('.grade-slider108[data-open110]').length,seen=e=>e.getClientRects().length;let bad='';
     for(const v of [...document.querySelectorAll('.grade-value108')].filter(v=>seen(v)&&!v.disabled)){v.click();const row=v.closest('.grade-slider108');if(open()!==1||v.getAttribute('aria-expanded')!=='true')bad=v.id;ids.push(...[...row.querySelectorAll('button,input')].filter(seen).map(e=>e.id));v.click();if(open()||v.getAttribute('aria-expanded')!=='false')bad=v.id;}
     return {ids,bad};});assert.equal(r.bad,'','a slider row did not open and close');for(const id of r.ids)seen.add(id);};
   const parts=async()=>{await collect();await rows();if(await page.locator('#rounds121 [data-one=more]').isVisible())await page.locator('#rounds121 [data-one=more]').click();const still=await stage(),n=await page.locator('#chips91 button[data-index]').count(),ids=await page.locator('#chips91 button[data-index]').evaluateAll(b=>b.map(x=>x.dataset.index));await collect();
     for(let i=0;i<n;i++){{const chip=page.locator('#chips91 button[data-index="'+ids[i]+'"]'),looks=page.locator('#looks124');for(const way of ['#advanced145','#basic145'])if(!await chip.isVisible()&&await page.locator(way).isVisible())await page.locator(way).click();if(await chip.isVisible())await chip.click();else if((await chip.textContent()).trim()==='Looks')await looks.click();else assert.equal(await chip.getAttribute('aria-pressed'),'true');}await collect();await rows();const frame=await stage();assert.deepEqual(frame,still,'the preview moved: '+await page.evaluate(()=>document.documentElement.dataset.tab)+' '+i);}};
   const stage=()=>page.evaluate(()=>['.screen','.playbar91','#visualTimeline'].map(s=>{const r=document.querySelector(s).getBoundingClientRect();return [r.x,r.y,r.width,r.height].map(Math.round).join();}));
   assert.equal(await page.locator('#tabs91 button').evaluateAll(b=>b.filter(x=>x.getClientRects().length).map(x=>x.textContent).join()),'','the shape is asked before the first look');
   for(const t of ['media','audio','text','effects','edit','adjust','clipfx','more']){await openTool(page,t);await parts();}
   await page.locator('#menu91').click();await parts();await page.locator('#openExport91').click();await page.locator('#openExport91').click();await collect();
   // These settings are kept as soon as they change; their button only works behind the scenes.
   const quiet=await page.locator('[data-atonce124]').evaluateAll(l=>l.map(e=>e.id));assert.ok(quiet.length>=8);assert.equal(await page.locator('[data-atonce124]:visible').count(),0);
   assert.deepEqual(wanted.filter(id=>!seen.has(id)&&!quiet.includes(id)&&!['seek','projectSeek','advancedTab','tryLook93'].includes(id)),[],'controls that cannot be reached');assert.ok(seen.has('backLook93'),'the way back can be reached');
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
   await openTool(page,'edit');
   while(await page.locator('#clipPrev91').isEnabled())await page.locator('#clipPrev91').click();
   assert.match(await page.locator('#clipCard91').textContent(),/Clip 1 of 3/);const cardDensity=await page.locator('#clipCard91').evaluate(card=>{const art=card.querySelector('.cardart91'),r=art.getBoundingClientRect();return {width:Math.round(r.width),height:Math.round(r.height),padding:getComputedStyle(card).paddingTop,small:[...card.querySelectorAll('button')].filter(b=>b.getClientRects().length&&(b.offsetHeight<44||b.offsetWidth<44)).length};});assert.deepEqual(cardDensity,{width:72,height:42,padding:'4px',small:0},'compact clip card retains touch targets');await page.locator('#clipNext91').click();await page.waitForFunction(()=>/Clip 2 of 3/.test(document.querySelector('#clipCard91').textContent));
   const height=()=>page.locator('.screen').evaluate(e=>e.offsetHeight),normal=await height();
   await page.locator('#stageGrip91').focus();await page.keyboard.press('ArrowUp');assert.equal(await height(),normal-24);
   const box=await page.locator('#stageGrip91').boundingBox();await page.mouse.move(box.x+box.width/2,box.y+12);await page.mouse.down();await page.mouse.move(box.x+box.width/2,box.y-48,{steps:4});await page.mouse.up();
   const small=await height();assert.ok(Math.abs(small-(normal-24-60))<=2,'dragged to '+small);
   // The shape is asked once, after the first videos, and never blocks the editor.
   const shape=page.locator('#shape93');await openTool(page,'media');await shape.waitFor({state:'visible'});
   const shapeDensity=await shape.evaluate(card=>({padding:getComputedStyle(card).paddingTop,heights:[...card.querySelectorAll('.shapes93 button')].map(b=>b.offsetHeight),widths:[...card.querySelectorAll('.shapes93 button')].map(b=>b.offsetWidth)}));assert.equal(shapeDensity.padding,'6px');assert.equal(shapeDensity.heights.length,5);assert.ok(shapeDensity.heights.every(h=>h>=44&&h<=64)&&shapeDensity.widths.every(w=>w>=44),'compact shape cards retain accessible targets '+JSON.stringify(shapeDensity));
   // Tapped while a clip is still loading: remembered, not lost.
   assert.equal(await page.evaluate(()=>{const a=document.querySelector('#projectAspect'),was=a.disabled;a.disabled=true;document.querySelector('#shape93 [data-aspect="1:1"]').click();const kept=a.value;a.disabled=was;return kept;}),'source');await page.waitForFunction(()=>document.querySelector('#projectAspect').value==='1:1');assert.equal(await shape.isVisible(),false);
   await page.locator('#undo').click();await page.waitForFunction(()=>document.querySelector('#projectAspect').value==='source'&&!document.querySelector('#editor').disabled);assert.equal(await shape.isVisible(),false,'asked only once');
   await openTool(page,'edit');
   // Zoom sits beside the timeline, keeps the zoom list in step and takes no room from the tools.
   const rail=()=>page.locator('#visualRail').evaluate(e=>e.style.width),room=await page.locator('#sheet91').evaluate(e=>e.clientHeight);
   for(const [value,width] of [['2','200%'],['4','400%'],['8','800%'],['1','100%']]){await page.locator('#zoom91').click();assert.equal(await page.locator('#visualZoom').inputValue(),value);assert.equal(await rail(),width);assert.match(await page.locator('#zoom91').getAttribute('aria-label'),value==='1'?/whole project/:new RegExp(value+' times'));}
   assert.equal(await page.locator('#sheet91').evaluate(e=>e.clientHeight),room);
   assert.deepEqual(await page.evaluate(()=>[...document.querySelectorAll('input,select,textarea,button')].filter(e=>!(e.getAttribute('aria-label')||e.getAttribute('aria-labelledby')||[...e.labels??[]].some(l=>[...l.childNodes].some(n=>n!==e&&!n.matches?.('input,select')&&n.textContent.trim()))||e.tagName==='BUTTON'&&e.textContent.trim())).map(e=>e.id||e.outerHTML.slice(0,80))),[],'every control has a name');
   const sheet=()=>page.locator('#sheet91').evaluate(e=>e.clientHeight),before=await sheet();await page.locator('#stageLine91').click();const more=await sheet();assert.ok(more>before+50,'folding the timeline gives room: '+before+' to '+more);assert.equal(await page.locator('#visualSeek').isVisible(),true,'can still scrub');await page.locator('#stageLine91').click();
   await page.locator('#stageFull91').click();assert.ok(await height()>700,'full screen');assert.equal(await page.locator('#playProject').isVisible(),true);await page.keyboard.press('Escape');assert.equal(await height(),small);
   // Whole-video looks and transitions: every clip at once, one undo step.
   const tab=async(t,chip)=>{await openTool(page,t);const own=page.locator('#looks124');if(chip==='Looks'&&await own.isVisible())await own.click();else await page.locator('#chips91 button',{hasText:chip}).click();};
   // W145: a tool shows its everyday pages; the others are one tap further, with a way back. Usual speeds are one tap.
   {const shown=()=>page.locator('#chips91 button').evaluateAll(b=>b.filter(x=>x.getClientRects().length).map(x=>x.textContent.trim()||x.id));
    for(const [t,plain,deep] of [['text',['Text','Title','Captions','Subtitles','Advanced'],4],['clipfx',['Effects','Transitions','Zoom & fades','Overlays','Advanced'],8]]){
     await openTool(page,t);assert.deepEqual(await shown(),plain);await page.locator('#advanced145').click();const names=await shown();assert.equal(names[0],'basic145');assert.equal(names.length,deep+1,names.join());
     assert.equal(await page.evaluate(()=>document.activeElement?.getAttribute('aria-pressed')),'true','the keyboard stays in the row');
     if(t==='clipfx'){await page.locator('#chips91 button',{hasText:'Blend'}).click();assert.equal(await page.locator('#sheet91 details[data-part91]:not([data-off91])').first().evaluate(d=>d.open),true,'a page that is one closed heading opens by itself');}
     await page.locator('#basic145').click();assert.deepEqual(await shown(),plain);}
    // Reset is there only where it does something, and says how much it takes back.
    const reset=page.locator('#reset144');await openTool(page,'adjust');assert.equal(await reset.textContent(),'Reset all');await openTool(page,'clipfx');assert.equal(await reset.textContent(),'Reset');assert.equal(await reset.isVisible(),true);await page.locator('#chips91 button',{hasText:'Overlays'}).click();assert.equal(await reset.isVisible(),false);
    // Everyday words, and More leads to the captions that are made by themselves.
    await openTool(page,'more');await page.locator('.sheet91 button:visible',{hasText:/^Captions$/}).first().click();assert.equal(await page.locator('#chips91 [aria-pressed=true]').textContent(),'Captions');assert.equal(await page.getByRole('button',{name:'Make captions on this device'}).isVisible(),true);assert.equal(await page.getByText(/BCP 47|playhead/).filter({visible:true}).count(),0);
    await tab('edit','Speed');const pace=v=>page.locator('#pace145 [data-speed="'+v+'"]');assert.equal(await pace('1').getAttribute('aria-pressed'),'true');await pace('2').click();await page.waitForFunction(()=>document.querySelector('#clipSpeed').value==='2'&&document.querySelector('#pace145 [data-speed="2"]').getAttribute('aria-pressed')==='true'&&!document.querySelector('#undo').disabled);
    await page.locator('#undo').click();await page.waitForFunction(()=>document.querySelector('#pace145 [data-speed="1"]').getAttribute('aria-pressed')==='true');}
   await tab('effects','Looks');await page.waitForTimeout(300);
   const art=await page.locator('.tile93[data-look] canvas').evaluateAll(cs=>cs.map(c=>{const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let sum=0,dull=0;for(let i=0;i<d.length;i+=4){sum+=d[i]+d[i+1]+d[i+2];dull+=Math.max(d[i],d[i+1],d[i+2])-Math.min(d[i],d[i+1],d[i+2]);}return {id:c.parentElement.dataset.look,sum,dull};}));
   assert.equal(art.length,5);assert.ok(art.every(a=>a.sum>0),'look pictures are drawn');assert.ok(art.find(a=>a.id==='monochrome').dull*20<art[0].dull,'black and white looks it');
   const saturation=()=>page.evaluate(()=>{const c=document.querySelector('#preview'),d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let n=0;for(let i=0;i<d.length;i+=4)n+=Math.max(d[i],d[i+1],d[i+2])-Math.min(d[i],d[i+1],d[i+2]);return n/(d.length/4);});
   await page.waitForFunction(()=>!document.querySelector('#editor').disabled);{const seen=await saturation();assert.ok(seen>40,'the clip shows its colours: '+seen+' '+await page.locator('#status').textContent());}
   await page.locator('[data-look=monochrome]').click();await page.waitForFunction(()=>document.querySelector('[data-look=monochrome]').getAttribute('aria-pressed')==='true');
   for(let i=0;i<3;i++){await page.locator('#clips button').nth(i).evaluate(b=>b.click());await page.waitForFunction(i=>document.querySelectorAll('#clips button')[i].getAttribute('aria-pressed')==='true'&&!document.querySelector('#editor').disabled,i);await page.waitForTimeout(150);assert.ok(await saturation()<4,'clip '+(i+1)+' is black and white');}
   await page.locator('#undo').click();await page.waitForFunction(()=>document.querySelector('[data-look=none]').getAttribute('aria-pressed')==='true');await page.waitForFunction(()=>!document.querySelector('#editor').disabled);await page.waitForTimeout(200);assert.ok(await saturation()>40,'one undo step');
   // A slider and its number box always agree, whichever is used.
   await openTool(page,'clipfx');await page.locator('#chips91 button',{hasText:'Zoom & fades'}).click();
   const both=()=>page.evaluate(()=>{const n=document.querySelector('#visualFadeIn');return [n.value,n.previousElementSibling.value];});
   await page.evaluate(()=>{const r=document.querySelector('#visualFadeIn').previousElementSibling;r.value='1.5';r.dispatchEvent(new Event('input',{bubbles:true}));});assert.deepEqual(await both(),['1.5','1.5']);
   await page.locator('#visualFadeIn').fill('0.75');assert.deepEqual(await both(),['0.75','0.75']);await page.locator('#visualFadeIn').blur();await page.waitForTimeout(300);
   await tab('clipfx','Transitions');assert.match(await page.locator('.whole93 output').nth(3).textContent(),/Off|0\.8 s/);await page.locator('#undo').click();
   // 4. The same edit in both layouts gives the same project.
   const edit=async(p,isNew)=>{if(isNew){await openTool(p,'edit');}
     await p.locator('#clips button').nth(1).evaluate(b=>b.click());await p.waitForFunction(()=>document.querySelectorAll('#clips button')[1].getAttribute('aria-pressed')==='true');
     if(isNew)await p.locator('#chips91 button',{hasText:'Trim'}).click();await p.locator('#end').fill('2');if(isNew){await p.locator('#end').blur();await p.waitForFunction(()=>/2\.0/.test(document.querySelectorAll('.clip-range')[1].textContent));}else await p.locator('#trim').click();
     if(isNew){await p.locator('#chips91 button',{hasText:'Speed'}).click();}await p.locator('#clipSpeed').selectOption('2');
     await p.waitForFunction(()=>/2×/.test(document.querySelectorAll('.clip-range')[1].textContent));return p.locator('.clip-range').allTextContents();};
   assert.deepEqual(await edit(page,true),await edit(old.page,false),'same edit, same project');
   assert.deepEqual([...now.errors,...old.errors],[]);await old.context.close();await now.context.close();
   // 5. Room to edit on real phone sizes, upright and on their side. Three pages
   // at a time: twelve opening three videos each at once kept a slow Mac past 30 s.
   const sizes=[[390,844],[390,664],[375,553],[360,640],[360,560],[384,725],[412,765],[412,781],[412,850],[844,340],[750,320],[667,375],[844,390],[932,430],[1440,860]];
   for(let i=0;i<sizes.length;i+=3)await Promise.all(sizes.slice(i,i+3).map(async size=>{
    const {context,page,errors}=await open(size,'?studio=new');await load(page);await openTool(page,'edit');await page.waitForTimeout(200);
    for(const t of ['media','audio','text','effects','edit','adjust','clipfx']){await openTool(page,t);
     const f=await page.evaluate(()=>{const h=s=>document.querySelector(s).getBoundingClientRect(),d=document.documentElement,s=document.querySelector('#sheet91');return {preview:Math.round(h('.screen').height),tools:s.clientHeight,down:document.scrollingElement.scrollHeight-innerHeight,side:d.scrollWidth-innerWidth,inside:s.scrollWidth-s.clientWidth,small:[...document.querySelectorAll('#tabs91 button,#panelHead121 button,.playbar91 button,.top button,#chips91 button')].filter(b=>b.getClientRects().length&&(b.offsetHeight<44||b.offsetWidth<44)).map(b=>b.id||b.textContent)};});
     if(t==='edit')console.log('INFO',name,size.join('x'),JSON.stringify(f));
     assert.ok(f.tools>=160,size+' '+t+': only '+f.tools+' px of tools');assert.ok(f.preview>=80,size+': preview '+f.preview);assert.ok(f.down<=0&&f.side<=0&&f.inside<=0,size+' '+t+': the page scrolls '+JSON.stringify(f));assert.deepEqual(f.small,[],size+': small buttons');}
    // No button of the bar under the picture lies on another one or outside its column.
    const clash=await page.evaluate(()=>{const b=[...document.querySelectorAll('.playbar91 button')].filter(e=>e.getClientRects().length).map(e=>[e.id,e.getBoundingClientRect()]),s=document.querySelector('.playbar91').getBoundingClientRect(),out=[];
     b.forEach(([id,r],i)=>{if(r.left<s.left-1||r.right>s.right+1)out.push(id+' outside');for(const [other,q] of b.slice(i+1))if(r.left<q.right-1&&q.left<r.right-1&&r.top<q.bottom-1&&q.top<r.bottom-1)out.push(id+' on '+other);});return out;});assert.deepEqual(clash,[],size+': buttons in each other’s way');
    // Held sideways, comparing shows the largest picture that leaves room for the buttons
    // (70 beside it or 52 under it), and no button lies over it. The height of the screen is no
    // measure: a narrower font puts the bar on one row, and the screen, not the picture, grows.
    if(size[0]>size[1]&&size[1]<=520){
     await page.evaluate(()=>{const e=document.querySelector('#brightness');e.value=30;for(const t of ['input','change'])e.dispatchEvent(new Event(t,{bubbles:true}));});await page.waitForFunction(()=>document.querySelector('#beforeAfter93').getAttribute('aria-disabled')==='false');
     await page.evaluate(()=>document.querySelector('#beforeAfter93').click());await page.waitForFunction(()=>!document.querySelector('#before93').hidden);await page.waitForTimeout(200);
     const c=await page.evaluate(()=>{const h=s=>document.querySelector(s).getBoundingClientRect(),v=h('.screen'),p=h('#before93'),b=h('#compare93');const w=document.querySelector('.screen').clientWidth,k=9/16;return {screen:Math.round(v.height),picture:Math.round(p.height),best:Math.round(Math.max(Math.min(v.height,(w-70)*k),Math.min(v.height-52,w*k))),over:p.left<b.right-1&&b.left<p.right-1&&p.top<b.bottom-1&&b.top<p.bottom-1};});console.log('INFO',name,size.join('x'),'comparing',JSON.stringify(c));
     assert.equal(c.over,false,size+': a button lies over the compared picture');assert.ok(c.picture>=c.best*.95,size+': the compared picture is small '+JSON.stringify(c));
    }
    assert.deepEqual(errors,[]);await context.close();}));
   // 6. A tall video on phones: large, no jump between two nearly equal screens, and sharp once it stands still.
   {const context=await browser.newContext({viewport:{width:430,height:740},isMobile:true,hasTouch:true,deviceScaleFactor:3}),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
    const tall=files[0]+'.large.mp4',made=spawnSync('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i','testsrc=s=1080x1920:r=30:d=3','-c:v','libx264','-preset','ultrafast','-pix_fmt','yuv420p',tall],{timeout:60000});assert.equal(made.status,0,String(made.stderr));
    await page.goto(origin+'?studio=new');await page.waitForSelector('#stage91');await page.setInputFiles('#files',tall);await page.waitForFunction(()=>!document.querySelector('#editor').disabled&&!document.querySelector('#play').disabled);await page.evaluate(()=>{const e=document.querySelector('#projectAspect');e.value='9:16';e.dispatchEvent(new Event('change',{bubbles:true}));});await page.waitForFunction(()=>!document.querySelector('#editor').disabled&&!document.querySelector('#play').disabled);
    await openTool(page,'adjust');await page.locator('#rounds121 [data-one=more]').click();
    // On portrait phones, the stage resize affordance is visible, the preview remains
    // uncropped, and the scrolling Adjust pane aligns whole control rows.
    await page.locator('#chips91 button',{hasText:'Light & colour'}).click();
    const mobileStyle=await page.evaluate(()=>{
      const sheet=document.querySelector('#sheet91'),label=document.querySelector('#shadows').closest('.grade-slider108, label'),grip=document.querySelector('#stageGrip91');
      return {fit:getComputedStyle(document.querySelector('#preview')).objectFit,grip:getComputedStyle(grip,'::after').content,
        snap:getComputedStyle(sheet).scrollSnapType,align:getComputedStyle(label).scrollSnapAlign,padding:getComputedStyle(sheet).scrollPaddingTop,rowMargin:getComputedStyle(label).marginTop,
        chipGap:getComputedStyle(document.querySelector('#chips91')).columnGap,
        small:[...label.querySelectorAll('button')].filter(b=>b.getClientRects().length&&(b.offsetHeight<44||b.offsetWidth<44)).length};
    });
    assert.equal(mobileStyle.fit,'contain');assert.match(mobileStyle.grip,/Resize preview/);
    assert.match(mobileStyle.snap,/^y(?: proximity)?$/);assert.match(mobileStyle.align,/^start/);assert.equal(mobileStyle.padding,'8px');assert.equal(mobileStyle.rowMargin,'4px');assert.equal(mobileStyle.chipGap,'4px');assert.equal(mobileStyle.small,0,'compact adjustment row preserves touch targets');
    // Scroll the label, not just its slider, into view in the short Adjust pane.
    await page.evaluate(()=>document.querySelector('#shadows').closest('.grade-slider108, label').scrollIntoView({block:'start',behavior:'auto'}));
    assert.ok(await page.evaluate(()=>{const b=document.querySelector('#sheet91').getBoundingClientRect(),r=document.querySelector('#shadows').closest('.grade-slider108, label').getBoundingClientRect();return r.top>=b.top-1&&r.bottom<=b.bottom+1;}),'portrait Shadows row is clipped');
    // Trusted touch opens exact entry. A focused field must not snap the
    // scroll pane away, including when the editor has an on-screen keyboard.
    assert.ok(await page.evaluate(()=>document.querySelector('#shadows').closest('.grade-slider108').offsetHeight<=48),'a slider takes one line, or a phone shows hardly any');
    await page.locator('#shadowsValue').tap();
    const exact=page.locator('#shadowsExact108');await exact.waitFor({state:'visible'});
    assert.equal(await exact.getAttribute('inputmode'),'text','signed keypad must provide minus');
    assert.equal(await page.locator('#sheet91').evaluate(e=>getComputedStyle(e).scrollSnapType),'none','no scroll snap while exact value has focus');
    await exact.fill('-35');await exact.press('Enter');
    await page.waitForFunction(()=>document.querySelector('#shadowsValue').textContent==='-35');
    await page.locator('#shadowsReset108').tap();await page.waitForFunction(()=>document.querySelector('#shadowsValue').textContent==='0');
    await page.locator('#shadowsPlus110').tap();await page.waitForFunction(()=>document.querySelector('#shadowsValue').textContent==='1');
    await page.locator('#shadowsMinus110').tap();await page.waitForFunction(()=>document.querySelector('#shadowsValue').textContent==='0');
    await page.locator('#shadowsPlus110').tap();await page.locator('#shadowsLabel110').dblclick();
    await page.waitForFunction(()=>document.querySelector('#shadowsValue').textContent==='0');
    const range=page.locator('#shadows');await range.scrollIntoViewIfNeeded();
    await range.press('ArrowRight');await page.waitForFunction(()=>document.querySelector('#shadowsValue').textContent==='1');
    await range.press('ArrowLeft');await page.waitForFunction(()=>document.querySelector('#shadowsValue').textContent==='0');
    const box=await range.boundingBox();assert.ok(box,'visible slider');
    // Where a graphics chip draws the colours the picture stays larger (W144): 640 under a slider, 960 while playing.
    const chip=await page.evaluate(()=>{const gl=document.createElement('canvas').getContext('webgl');return (gl?.getShaderPrecisionFormat(gl.FRAGMENT_SHADER,gl.HIGH_FLOAT)?.precision??0)>=23;});
    await page.mouse.move(box.x+box.width*.5,box.y+box.height*.5);await page.mouse.down();
    try{
      await page.mouse.move(box.x+box.width*.85,box.y+box.height*.5,{steps:5});
      await page.waitForFunction(most=>Number(document.querySelector('#shadowsValue').textContent)>20&&Math.max(document.querySelector('#preview').width,document.querySelector('#preview').height)<=most,chip?640:480);
      assert.equal(await range.evaluate(e=>getComputedStyle(e).touchAction),'pan-y','vertical swipe can scroll the pane');
    }finally{await page.mouse.up();}
    await page.waitForFunction(()=>Number(document.querySelector('#shadowsValue').textContent)>20);
    await page.locator('#shadowsReset108').tap();await page.waitForFunction(()=>document.querySelector('#shadowsValue').textContent==='0');
    // A drag that ends beside the middle holds at 0, in the number and in the edit; a key still gives 1.
    const near=async part=>{const b=await range.boundingBox();await page.mouse.move(b.x+b.width*.8,b.y+b.height/2);await page.mouse.down();await page.waitForFunction(()=>Number(document.querySelector('#shadowsValue').textContent)>20);await page.mouse.move(b.x+b.width*part,b.y+b.height/2,{steps:4});await page.waitForTimeout(120);const live=await page.locator('#shadowsValue').textContent();await page.mouse.up();await page.waitForTimeout(200);return [live,await page.locator('#shadowsValue').textContent(),await range.inputValue()];};
    assert.deepEqual(await near(.515),['0','0','0'],'a drag beside the middle holds at 0');assert.ok(Number((await near(.58))[1])>=8,'further out nothing is held');
    await page.locator('#shadowsReset108').tap();await range.press('ArrowRight');await page.waitForFunction(()=>document.querySelector('#shadowsValue').textContent==='1');await range.press('ArrowLeft');
    // Mirror applyVisualThumbnail's two layers, without disturbing the live thumbnail job.
    // Chromium omits unused background-size layers when no background-image is specified.
    const sizes=await page.evaluate(()=>{const track=document.createElement('div'),e=document.createElement('button');track.className='visual-track';track.style.cssText='position:absolute;visibility:hidden';e.className='visual-clip';e.dataset.thumbnail='true';const canvas=document.createElement('canvas');canvas.width=224;canvas.height=128;e.style.backgroundImage='linear-gradient(transparent,var(--clip-shade98,rgba(10,8,17,.85))),url("'+canvas.toDataURL()+'")';track.append(e);document.body.append(track);const poster=getComputedStyle(e).backgroundSize,layers=getComputedStyle(e).backgroundImage;e.dataset.strip98='true';const strip=getComputedStyle(e).backgroundSize;track.remove();return {poster,strip,layers};});
    assert.match(sizes.layers,/^linear-gradient.+url\(/,'the sample must use the same two layers as the live thumbnail');
    assert.ok(sizes.poster.split(',').every(v=>v.trim()==='auto 100%'),'the initial poster must not be enlarged to fill the clip: '+sizes.poster);
    assert.ok(sizes.strip.split(',').every(v=>v.trim()==='100% 100%'),'a real filmstrip fills its own width: '+sizes.strip);
    const at=()=>page.evaluate(()=>{const c=document.querySelector('#preview'),r=c.getBoundingClientRect();return {tall:r.height,tools:document.querySelector('#sheet91').clientHeight,picture:c.height,wanted:Math.min(1440,Math.min(r.height,r.width*c.height/c.width)*devicePixelRatio)};});
    const seen=[];for(const h of [664,700,701,740,765,781,850,740]){await page.setViewportSize({width:430,height:h});await page.waitForTimeout(80);const f=await at();seen.push(f.tall);assert.ok(f.tools>=160,h+': '+f.tools+' px of tools');}
    // An address bar that hides makes the page taller with a project open: the picture only follows.
    assert.ok(seen[0]>=240&&seen[3]>=320,'the picture is small: '+seen);for(let i=1;i<7;i++)assert.ok(seen[i]>=seen[i-1]&&seen[i]-seen[i-1]<=90,'the picture jumps: '+seen);assert.equal(seen[7],seen[3]);
    // With little height left, as over a keyboard, the last control of a tool can still be reached.
    await page.setViewportSize({width:430,height:400});await page.waitForTimeout(100);
    assert.ok(await page.evaluate(()=>{const s=document.querySelector('#sheet91'),all=[...s.querySelectorAll('input,select,button')].filter(e=>e.getClientRects().length&&!e.disabled),last=all.at(-1);last.focus();last.scrollIntoView({block:'nearest'});const r=last.getBoundingClientRect(),b=s.getBoundingClientRect();return b.height>=44&&r.top>=b.top-1&&r.top<b.bottom;}),'the last control is out of reach');
    // Hidden players sit inside the page and are never drawn (muted pictures; a WebKit compositor crash on tall videos).
    assert.deepEqual(await page.evaluate(()=>{const s=getComputedStyle(document.querySelector('#player')),r=document.querySelector('#player').getBoundingClientRect();return [s.opacity,r.left>=0&&r.top>=0,s.pointerEvents];}),['0',true,'none']);
    await page.setViewportSize({width:430,height:740});await page.waitForTimeout(700);
    const sharp=async()=>{let f;for(let i=0;i<30;i++){f=await at();if(f.picture>=f.wanted*.95)return f;await page.waitForTimeout(100);}assert.fail('not sharp: '+JSON.stringify(f));};
    // One slow drawing, as on a machine that is busy for a moment: the picture still gets sharp by itself.
    await page.evaluate(()=>{const P=CanvasRenderingContext2D.prototype,d=P.drawImage;window.slow138=0;P.drawImage=function(...x){if(!window.slow138&&this.canvas.id==='preview'&&this.canvas.height>640){window.slow138=1;const t=performance.now();while(performance.now()-t<300);P.drawImage=d;}return d.apply(this,x);};});
    await page.setViewportSize({width:430,height:700});await page.waitForTimeout(600);await page.setViewportSize({width:430,height:740});await page.waitForTimeout(700);assert.equal(await page.evaluate(()=>window.slow138),1,'nothing was drawn slowly');
    const still=await sharp();await page.evaluate(()=>document.querySelector('#play').click());await page.waitForTimeout(400);const moving=await at();assert.ok(moving.picture<=(await page.evaluate(()=>{const gl=document.createElement('canvas').getContext('webgl');return (gl?.getShaderPrecisionFormat(gl.FRAGMENT_SHADER,gl.HIGH_FLOAT)?.precision??0)>=23;})?960:640)&&moving.picture<still.picture,'plays with the light picture: '+JSON.stringify([still,moving]));
    await page.evaluate(()=>document.querySelector('#play').click());await sharp();
    // The sharp picture is a drawn one, not an empty canvas.
    assert.ok(await page.evaluate(()=>{const c=document.querySelector('#preview'),d=c.getContext('2d').getImageData(0,c.height/2|0,c.width,1).data;return d.some((v,i)=>i%4!==3&&v>60);}),'the sharp picture is empty');
    await openTool(page,'edit');const lined=await at();await page.locator('#stageLine91').click();assert.ok((await at()).tall>=lined.tall+40,'hiding the timeline enlarges a tall picture');await page.locator('#stageLine91').click();
    // A size chosen by hand never pushes the tools off a smaller screen, and comes back.
    await page.locator('#stageGrip91').focus();for(let i=0;i<4;i++)await page.keyboard.press('ArrowDown');const chosen=(await at()).tall;await page.setViewportSize({width:430,height:560});await page.waitForTimeout(150);assert.ok((await at()).tools>=60,'tools stay on the page');
    await page.setViewportSize({width:430,height:740});await page.waitForTimeout(150);assert.ok(Math.abs((await at()).tall-chosen)<=1,'the chosen size is back');
    // The same after full screen on a page that became smaller, and when the timeline comes back.
    await page.locator('#stageFull91').click();await page.setViewportSize({width:430,height:560});await page.waitForTimeout(150);await page.locator('#stageFull91').click();await page.waitForTimeout(80);assert.ok((await at()).tools>=60,'full screen left no room for the tools: '+(await at()).tools);
    await page.setViewportSize({width:430,height:740});await page.waitForTimeout(150);assert.ok(Math.abs((await at()).tall-chosen)<=1,'the chosen size is back after full screen');
    await page.locator('#stageLine91').click();await page.locator('#stageGrip91').focus();for(let i=0;i<12;i++)await page.keyboard.press('ArrowDown');await page.locator('#stageLine91').click();await page.waitForTimeout(80);assert.ok((await at()).tools>=60,'showing the timeline left no room for the tools: '+(await at()).tools);
    assert.deepEqual(errors,[]);await context.close();}
   // 7. Browser bars leave a phone held sideways 200 to 300 px. The picture stays, the tools too,
   // the timeline folds away for that moment, and the choice made upright is not touched.
   {const {context,page,errors}=await open([390,700],'?studio=new');await load(page);
    const folded=()=>page.evaluate(()=>document.querySelector('#stage91').hasAttribute('data-noline')),turn=async(w,h)=>{await page.setViewportSize({width:w,height:h});await page.waitForTimeout(200);};
    const look=()=>page.evaluate(()=>{const r=s=>document.querySelector(s).getBoundingClientRect(),d=document.documentElement,sheet=document.querySelector('#sheet91'),stage=r('.stage91'),pic=r('#preview'),screen=r('.screen');
      const shown=[...document.querySelectorAll('.playbar91 button,.top button,#tabs91 button,#panelHead121 button')].filter(e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden').map(e=>[e.id||e.textContent.trim(),e.getBoundingClientRect()]),bad=[];
      shown.forEach(([id,b],i)=>{if(b.top<-1||b.bottom>innerHeight+1||b.left<-1||b.right>innerWidth+1)bad.push(id+' outside');if(b.width<43.5||b.height<43.5)bad.push(id+' small');for(const [o,c] of shown.slice(i+1))if(b.left<c.right-1&&c.left<b.right-1&&b.top<c.bottom-1&&c.top<b.bottom-1)bad.push(id+' on '+o);});
      const seek=r('#visualSeek');return {picture:Math.round(Math.min(pic.bottom,innerHeight)-Math.max(pic.top,0)),screen:Math.round(screen.height),tools:sheet.clientHeight,scroll:Math.max(d.scrollHeight-innerHeight,d.scrollWidth-innerWidth),bad,seek:seek.height>0&&seek.bottom<=innerHeight+1&&seek.top>=screen.bottom-1};});
    assert.equal(await folded(),false);
    for(const [w,h,least] of [[780,200,110],[844,220,130],[667,200,110],[844,280,190],[844,320,150],[844,390,230]])for(const tab of ['media','edit','adjust','effects']){
     await turn(w,h);await openTool(page,tab);
     const f=await look();if(tab==='adjust')console.log('INFO',name,'sideways',w+'x'+h,JSON.stringify(f));
     assert.ok(f.picture>=least&&f.screen>=least,w+'x'+h+' '+tab+': the picture is small '+JSON.stringify(f));assert.ok(f.tools>=(h<=300?90:160),w+'x'+h+' '+tab+': no room for the tools '+JSON.stringify(f));assert.ok(f.scroll<=0&&f.seek,w+'x'+h+' '+tab+': '+JSON.stringify(f));
     assert.deepEqual(f.bad,[],w+'x'+h+' '+tab);assert.equal(await folded(),h<=300);}
    // Nothing below the edge, and no script or focus can push the menu and Export away.
    for(const [w,h] of [[844,220],[844,390],[390,700]]){await turn(w,h);const push=await page.evaluate(()=>{const top=document.querySelector('.top'),all=[document.scrollingElement];for(let e=top.parentElement;e;e=e.parentElement)all.push(e);const spare=document.body.scrollHeight-document.body.clientHeight;for(const e of all)e.scrollTop=300;document.querySelector('#stage91').scrollIntoView({block:'end'});const y=top.getBoundingClientRect().top;for(const e of all)e.scrollTop=0;return {y,spare};});assert.ok(Math.abs(push.y)<=1&&push.spare<=1,w+'x'+h+' the page can be pushed '+JSON.stringify(push));}
    // The same while it plays.
    for(const [w,h,least] of [[780,200,110],[844,220,130],[844,320,150]]){await turn(w,h);await page.locator('#playProject').click();await page.waitForFunction(()=>document.querySelector('#playProject').dataset.playing==='true');await page.waitForTimeout(300);const f=await look();
     assert.ok(f.picture>=least&&f.scroll<=0&&f.seek,w+'x'+h+' playing '+JSON.stringify(f));assert.deepEqual(f.bad,[],w+'x'+h+' playing');await page.evaluate(()=>{const b=document.querySelector('#playProject');if(b.dataset.playing==='true')b.click();});await page.waitForFunction(()=>document.querySelector('#playProject').dataset.playing==='false');}
    // The last control of a tool can be reached, and the timeline comes back with one tap without taking the picture away.
    await turn(844,220);await openTool(page,'adjust');
    assert.ok(await page.evaluate(()=>{const s=document.querySelector('#sheet91'),last=[...s.querySelectorAll('input,select,button')].filter(e=>e.getClientRects().length&&!e.disabled).at(-1);last.scrollIntoView({block:'nearest'});const r=last.getBoundingClientRect(),b=s.getBoundingClientRect();return r.top>=b.top-1&&r.bottom<=b.bottom+1;}),'the last control is out of reach sideways');
    await page.locator('#stageLine91').click();const open91=await look();assert.equal(await folded(),false);assert.ok(open91.screen>=72&&open91.scroll<=0,'timeline shown sideways '+JSON.stringify(open91));
    await page.locator('#stageFull91').click();assert.ok(await page.evaluate(()=>document.querySelector('.screen').offsetHeight)>=140,'full screen sideways');await page.locator('#stageFull91').click();
    await turn(390,700);assert.equal(await folded(),false);assert.equal(await page.locator('#clips button').count(),3);await openTool(page,'edit');
    await page.locator('#stageLine91').click();await turn(844,220);await page.locator('#stageLine91').click();assert.equal(await folded(),false);await turn(390,700);assert.equal(await folded(),true,'the choice made upright was lost');
    assert.deepEqual(errors,[]);await context.close();}
   // 7b. A wide clip shows several of its moments along the timeline, each in the picture's own shape.
   {const long=files[0]+'.strip.mp4',made=spawnSync('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i','color=red:s=640x360:r=30:d=2','-f','lavfi','-i','color=lime:s=640x360:r=30:d=2','-f','lavfi','-i','color=blue:s=640x360:r=30:d=2','-filter_complex','[0][1][2]concat=n=3','-g','30','-c:v','libx264','-preset','ultrafast','-pix_fmt','yuv420p',long],{timeout:60000});assert.equal(made.status,0,String(made.stderr));
    const {context,page,errors}=await open([1280,800],'?studio=new');await page.setInputFiles('#files',long);
    const strip=()=>page.evaluate(async()=>{const e=document.querySelector('#visualTrack [data-strip98]');if(!e)return null;const i=new Image();i.src=/url\("?([^")]+)/.exec(e.style.backgroundImage)[1];await i.decode();const c=document.createElement('canvas');c.width=i.width;c.height=i.height;const x=c.getContext('2d');x.drawImage(i,0,0);const r=e.getBoundingClientRect();
      return {shape:(i.width/i.height)/(r.width/r.height),at:[.1,.5,.9].map(f=>{const d=x.getImageData(Math.round(i.width*f),i.height>>1,1,1).data;return ['red','lime','blue'][[d[0],d[1],d[2]].indexOf(Math.max(d[0],d[1],d[2]))];})};});
    // They wait while the page changes: reading many moments of a video would hold up its answer.
    const early=await page.evaluate(async()=>{for(let i=0;i<30;i++){window.dispatchEvent(new Event('resize'));await new Promise(r=>setTimeout(r,100));if(document.querySelector('#visualTrack [data-strip98]'))return i;}return null;});assert.equal(early,null,'timeline pictures were made while the page was changing');
    await page.waitForSelector('#visualTrack [data-strip98]',{timeout:30000});const s=await strip();assert.deepEqual(s.at,['red','lime','blue'],'the strip follows the clip');assert.ok(Math.abs(s.shape-1)<.05,'stretched '+JSON.stringify(s));
    // Cut to the last third: the strip follows, and playing is never held up by it.
    await page.evaluate(()=>{document.querySelector('#start').value='4.1';document.querySelector('#trim').click();});
    await page.waitForFunction(()=>Number(document.querySelector('#projectSeek').max)<2.2,null,{timeout:10000});let cut=null;for(let i=0;i<60;i++){cut=await strip();if(cut?.at.every(v=>v==='blue'))break;await page.waitForTimeout(250);}assert.deepEqual(cut?.at,['blue','blue','blue'],'the strip after cutting');
    await page.locator('#playProject').click();await page.waitForFunction(()=>document.querySelector('#playProject').dataset.playing==='true',null,{timeout:5000});assert.deepEqual(errors,[]);await context.close();}
   // 8. The editor installs as an app of its own: its own name, start and pages, none of SARAH AI's.
   {const m=JSON.parse(await readFile(new URL('video-studio.webmanifest',web),'utf8')),main=JSON.parse(await readFile(new URL('manifest.webmanifest',web),'utf8')),at='https://example.org/family-hub/',full=(x,k)=>new URL(x[k],k==='id'?new URL(x.start_url,at).origin:at).href;
    assert.notEqual(full(m,'id'),full(main,'id'));assert.ok(full(m,'start_url').startsWith(full(m,'scope')));assert.ok(!new URL('./',at).href.startsWith(full(m,'scope')),'it would take over SARAH AI’s own pages');
    for(const i of m.icons){const png=await readFile(new URL(i.src,web));assert.equal(png.readUInt32BE(16)+'x'+png.readUInt32BE(20),i.sizes);}
    if(name==='Chromium'){const {context,page,errors}=await open([412,800],'?studio=new'),cdp=await context.newCDPSession(page),seen=await cdp.send('Page.getAppManifest');
     assert.deepEqual(seen.errors,[]);assert.match(seen.url,/video-studio\.webmanifest$/);assert.deepEqual((await cdp.send('Page.getInstallabilityErrors')).installabilityErrors,[]);
     // The page's own button appears only when the browser offers to install.
     await page.locator('#menu91').click();await page.locator('#chips91 button',{hasText:'Settings'}).click();await page.locator('#install98 summary').click();assert.equal(await page.locator('#installNote98').isVisible(),true);
     await page.evaluate(()=>{const e=new Event('beforeinstallprompt',{cancelable:true});e.prompt=()=>{window.asked=true;};window.dispatchEvent(e);});await page.locator('#installStudio98').click();assert.equal(await page.evaluate(()=>window.asked),true);assert.equal(await page.locator('#installStudio98').isVisible(),false);
     assert.deepEqual(errors,[]);await context.close();}}
   console.log('PASS',name,'workspace');
  }catch(e){failed++;console.log('FAIL',name,String(e.message).slice(0,900));}
  finally{await browser?.close();}
 }
}finally{if(server.listening)await new Promise(ok=>server.close(ok));await rm(temp,{recursive:true,force:true});}
process.exitCode=failed?1:0;
