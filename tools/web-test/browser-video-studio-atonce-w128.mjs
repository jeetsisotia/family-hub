// W128: settings work without an Apply button in the new editor. A change of a field
// is one undo step, is seen at once and stays in its field; a wrong value is explained.
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {selectedEngines} from './video-browser-engines.mjs';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const root=new URL('../../web/',import.meta.url),temp=await mkdtemp(join(tmpdir(),'atonce-w128-')),f=n=>join(temp,n);let failed=0;
const run=(tool,args)=>{const r=spawnSync(tool,args,{timeout:60000,maxBuffer:64*1024*1024});assert.equal(r.status,0,String(r.error??r.stderr));return r.stdout;};
const server=createServer(async(q,r)=>{try{const n=new URL(q.url,'http://x').pathname.slice(1);if(!/^video-[\w-]+\.(html|css|mjs)$/.test(n))throw 0;const b=await readFile(new URL(n,root));r.writeHead(200,{'content-type':n.endsWith('.html')?'text/html':n.endsWith('.css')?'text/css':'text/javascript'});r.end(b);}catch{r.writeHead(404).end();}});
try{
 for(const [n,c] of [['a.mp4','0x6090b0'],['b.mp4','0xb08060']])run('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i','color='+c+':s=640x360:r=30:d=4','-f','lavfi','-i','sine=300:d=4:r=48000','-c:v','libx264','-crf','8','-pix_fmt','yuv420p','-g','15','-c:a','aac',f(n)]);
 await new Promise((ok,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',ok);});const url='http://127.0.0.1:'+server.address().port+'/video-studio.html?studio=new';
 for(const [name,engine] of selectedEngines([['Chromium',chromium],['WebKit',webkit]])){const browser=await engine.launch({headless:process.env.VIDEO_NATIVE_HEADED!=='1'});let step='open';
  try{
   const page=await browser.newPage({viewport:{width:390,height:844},acceptDownloads:true}),errors=[];page.setDefaultTimeout(20000);page.on('pageerror',e=>errors.push(step+': '+e.message));
   const ready=()=>page.waitForFunction(()=>!document.querySelector('#editor').disabled&&!document.querySelector('#play').disabled),click=id=>page.locator(id).evaluate(e=>e.click());
   await page.goto(url);await page.waitForSelector('#stage91');await page.locator('#files').setInputFiles([f('a.mp4'),f('b.mp4'),f('a.mp4')]);await page.waitForFunction(()=>document.querySelectorAll('#clips li').length===3);await ready();await page.locator('#shape93 [data-aspect=source]').click();
   const seek=async t=>{await page.evaluate(t=>{const e=document.querySelector('#seek');e.value=t;for(const n of ['input','change'])e.dispatchEvent(new Event(n,{bubbles:true}));},String(t));await page.waitForFunction(()=>!document.querySelector('#player').seeking);await page.waitForTimeout(250);};
   const colour=()=>page.evaluate(()=>{const c=document.querySelector('#preview');return [...c.getContext('2d').getImageData(Math.floor(c.width*.5),Math.floor(c.height*.5),1,1).data].slice(0,3);});
   const depth=()=>page.locator('#undo').isDisabled(),far=(a,b)=>a.reduce((n,v,i)=>n+Math.abs(v-b[i]),0);
   // A person's own change: a value or a tick, then the change event. No button is touched.
   const put=(id,v)=>page.evaluate(([id,v])=>{const e=document.querySelector('#'+id);if(e.type==='checkbox')e.checked=v;else e.value=String(v);for(const n of ['input','change'])e.dispatchEvent(new Event(n,{bubbles:true}));},[id,v]);
   const settle=async()=>{await page.waitForTimeout(200);await ready();await page.waitForTimeout(200);};
   const middle=()=>page.evaluate(()=>document.querySelectorAll('#clips li button')[1].click());
   const back=async()=>{await click('#undo');await settle();};
   await middle();await ready();await seek(1);const plain=await colour();
   step='cut';await put('start',.5);await settle();await put('end',3.5);await settle();assert.deepEqual(await page.evaluate(()=>['start','end'].map(i=>Number(document.querySelector('#'+i).value))),[.5,3.5]);
   step='wrong cut';await put('start',3.9);await settle();const said=await page.locator('#status').textContent();assert.ok(said.trim().length>5&&await page.locator('#toast91').isVisible(),'a wrong cut is explained: '+said);await middle();await settle();
   step='slip';await put('slipStart',.8);await settle();assert.deepEqual(await page.evaluate(()=>['start','end'].map(i=>Number(Number(document.querySelector('#'+i).value).toFixed(2)))),[.8,3.8]);await back();
   step='roll';await put('rollOffset',.4);await settle();assert.equal(await page.evaluate(()=>Number(Number(document.querySelector('#end').value).toFixed(2))),3.9);await back();
   // Every panel of colours and masks: seen at once, gone with one undo.
   await seek(1);const cases=[['colour','fxColorGain0',2],['curve','fx48Curve2',90],['wheel','fx48WheelLift',25],['vignette','fx48Vignette',100],['mask','fxMask','ellipse'],['look','fxColorLook',null]];
   for(const [n,id,v] of cases){step=n;let w=v;if(v===null)w=await page.locator('#'+id).evaluate(e=>[...e.options].map(o=>o.value).filter(x=>x!=='none')[0]);
    const was=await page.evaluate(()=>{const c=document.querySelector('#preview');return c.toDataURL().length+c.toDataURL().slice(-400);});await put(id,w);await settle();const now=await page.evaluate(()=>{const c=document.querySelector('#preview');return c.toDataURL().length+c.toDataURL().slice(-400);});assert.notEqual(now,was,n+' shows at once');
    {const kept=await page.locator('#'+id).inputValue();assert.ok(kept===String(w)||Number(kept)===w,n+' stays: '+kept);};await back();assert.ok(far(await colour(),plain)<4,n+' undone '+await colour()+' '+plain);}
   step='reset';await put('fx48Curve2',90);await settle();const lifted=await colour();assert.ok(far(lifted,plain)>10);await click('#fx48CurveReset');await settle();assert.ok(far(await colour(),plain)<4,'reset at once '+await colour());
   step='layer';await click('#fx49Add');await settle();await put('fx49Exposure',1);await settle();assert.ok(far(await colour(),plain)>20,'layer '+await colour());
   step='sound';if(await page.locator('#audioEQ').isEnabled()){await put('audioEQ','voice');await settle();assert.equal(await page.locator('#audioEQ').inputValue(),'voice');}
   // Captions: a new one with one tap, afterwards every change by itself.
   step='caption';await click('#textCueNew');await page.waitForTimeout(100);assert.equal(await page.locator('#textCueApply').textContent(),'Add this text');assert.equal(await page.locator('#textCueApply').getAttribute('data-atonce124'),null);const none=await page.locator('#textCueList option').count();
   await put('textCueKind','caption');await put('textCueText','Hello');await put('textCueStart',.6);await put('textCueEnd',3);await settle();assert.equal(await page.locator('#textCueList option').count(),none,'nothing half written is added');await click('#textCueApply');await settle();assert.equal(await page.locator('#textCueList option').count(),none+1);assert.notEqual(await page.locator('#textCueApply').getAttribute('data-atonce124'),null);
   await put('textCueText','Hello Goa');await settle();assert.match(await page.locator('#textCueList option:checked').textContent(),/Hello Goa/);await put('textCueEnd',2.5);await settle();assert.match(await page.locator('#textCueList option:checked').textContent(),/2\.50s/);
   step='no button';const left=await page.locator('#sheet91 button').evaluateAll(b=>b.filter(e=>/^(Apply|Save (?!only))/.test(e.textContent.trim())&&getComputedStyle(e).display!=='none').map(e=>e.id));console.log('INFO',name,'buttons that stay, each starts a piece of work:',left.join(' '));
   for(const id of ['trim','applySlip','applyRoll','applySlide','fxApply','fxColorApply','fx48Apply','fx49Apply','fx50Apply','audioProcessApply','textCueApply'])assert.ok(!left.includes(id),id+' is still there');
   assert.equal(await depth(),false);assert.deepEqual(errors,[]);console.log('PASS',name,'cuts, colours, masks, layers and captions change at once');
  }catch(e){failed++;console.log('FAIL',name,step,String(e.stack??e).slice(0,900));}finally{await browser.close();}
 }
}finally{if(server.listening)await new Promise(r=>server.close(r));await rm(temp,{recursive:true,force:true});}
process.exitCode=failed?1:0;
