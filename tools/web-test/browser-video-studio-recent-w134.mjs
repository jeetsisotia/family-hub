// W134: favourites and tools used last on the More page of the new look.
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {selectedEngines} from './video-browser-engines.mjs';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const root=new URL('../../web/',import.meta.url),temp=await mkdtemp(join(tmpdir(),'recent-w134-')),clip=join(temp,'a.mp4');let failed=0;
const server=createServer(async(q,r)=>{try{const n=new URL(q.url,'http://x').pathname.slice(1);if(!/^video-[\w-]+\.(html|css|mjs)$/.test(n))throw 0;const b=await readFile(new URL(n,root));r.writeHead(200,{'content-type':n.endsWith('.html')?'text/html':n.endsWith('.css')?'text/css':'text/javascript'});r.end(b);}catch{r.writeHead(404).end();}});
try{
 const made=spawnSync('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i','testsrc=s=320x180:r=30:d=2','-c:v','libx264','-pix_fmt','yuv420p',clip],{timeout:30000});assert.equal(made.status,0,String(made.stderr));
 await new Promise((ok,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',ok);});const url='http://127.0.0.1:'+server.address().port+'/video-studio.html?studio=new';
 for(const [name,engine] of selectedEngines([['Chromium',chromium],['WebKit',webkit]])){const browser=await engine.launch({headless:process.env.VIDEO_NATIVE_HEADED!=='1'});let step='open';
  try{
   const page=await browser.newPage({viewport:{width:390,height:844}}),errors=[];page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(step+': '+e.message));
   const tab=async t=>{if(!await page.locator('#tabs91').isVisible())await page.locator('#done121').click();await page.locator('#tabs91 [data-tab='+t+']').click();},more=async()=>{await tab('more');await page.locator('#mark134').waitFor();},tools=row=>page.locator('#quick134 [data-row='+row+'] button:visible').evaluateAll(l=>l.map(b=>b.textContent)),panel=()=>page.locator('#panelName121').textContent();
   const add=async()=>{await page.locator('#files').setInputFiles(clip);await page.waitForFunction(()=>!document.querySelector('#play').disabled);if(await page.locator('#shape93').isVisible())await page.locator('#shape93 [data-aspect=source]').click();};
   await page.goto(url);await page.locator('#stage91').waitFor();await add();
   step='nothing yet';await more();assert.deepEqual([await tools('recent'),await tools('liked')],[[],[]]);
   step='used';await page.locator('[data-more=Speed]').click();await more();assert.deepEqual(await tools('recent'),['Speed']);
   await page.locator('[data-more=Framing]').click();await tab('text');const chip=page.locator('#chips91 button').nth(1),word=await chip.textContent();await chip.click();await more();
   const now=await tools('recent');assert.equal(now.length,3,JSON.stringify(now)+' '+word);assert.deepEqual(now.slice(1),['Framing','Speed']);
   step='open again';await page.locator('#quick134 [data-row=recent] button',{hasText:'Speed'}).click();assert.equal(await panel(),'Speed');assert.equal(await page.locator('#clipSpeed').isVisible(),true);await more();assert.equal((await tools('recent'))[0],'Speed');
   step='favourites';await page.locator('#mark134').click();assert.equal(await page.locator('#more121').isVisible(),false);assert.equal(await page.locator('#quick134 button:visible').count(),0);const all=page.locator('#all134 button');assert.ok(await all.count()>=12,'tools to choose from: '+await all.count());
   const names=await all.evaluateAll(l=>l.map(b=>b.textContent));assert.equal(new Set(names).size,names.length,'names twice: '+names);
   for(const n of ['Overlay','Speed'])await page.locator('#all134 button',{hasText:new RegExp('^'+n+'$')}).click();assert.equal(await page.locator('#all134 [aria-pressed=true]').count(),2);await page.locator('#mark134').click();
   assert.deepEqual(await tools('liked'),['Overlay','Speed']);assert.ok(!(await tools('recent')).includes('Speed'),'one place is enough');assert.equal(await page.locator('#more121').isVisible(),true);
   step='sizes';for(const mark of [false,true]){if(mark)await page.locator('#mark134').click();for(const [width,height] of [[320,568],[844,390],[1280,860],[390,844]]){await page.setViewportSize({width,height});await page.waitForTimeout(150);if(!await page.locator('#mark134').isVisible())continue;
     const r=await page.evaluate(()=>{const l=[...document.querySelectorAll('#quick134 button,#all134 button,#mark134')].filter(e=>e.getClientRects().length);return {wide:document.documentElement.scrollWidth-innerWidth,n:l.length,bad:l.filter(e=>{const b=e.getBoundingClientRect();return b.right>innerWidth+1||b.height<43||e.scrollWidth>e.clientWidth+1;}).map(e=>e.textContent)};});assert.ok(r.wide<=0&&r.n>=3&&!r.bad.length,width+': '+JSON.stringify(r));}}
   if(process.env.RECENT_SHOT)await page.screenshot({path:process.env.RECENT_SHOT+'-all.png'});await page.locator('#mark134').click();if(process.env.RECENT_SHOT)await page.screenshot({path:process.env.RECENT_SHOT+'.png'});
   step='kept';await page.reload();await page.locator('#stage91').waitFor();await add();await more();assert.deepEqual(await tools('liked'),['Overlay','Speed']);
   step='take away';await page.locator('#mark134').click();await page.locator('#all134 [aria-pressed=true]').first().click();await page.locator('#mark134').click();assert.equal((await tools('liked')).length,1);
   step='broken note';await page.evaluate(()=>{localStorage.setItem('sarah.video.tools.liked','{');localStorage.setItem('sarah.video.tools.recent','["edit/Gone"]');});await page.reload();await page.locator('#stage91').waitFor();await add();await more();assert.deepEqual([await tools('recent'),await tools('liked')],[[],[]]);
   assert.deepEqual(errors,[]);console.log('PASS',name,'favourites and tools used last');
  }catch(e){failed++;console.log('FAIL',name,step,String(e.stack??e).slice(0,900));}finally{await browser.close();}
 }
}finally{if(server.listening)await new Promise(r=>server.close(r));await rm(temp,{recursive:true,force:true});}
process.exitCode=failed?1:0;
