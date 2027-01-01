// W131: an overlay moves, turns, grows and fades over time. Read from the pixels of the
// preview at several moments, while a slider moves, and of a saved file at the same moments.
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {selectedEngines} from './video-browser-engines.mjs';
import {storedTones} from './studio-tools-w121.mjs';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const root=new URL('../../web/',import.meta.url),temp=await mkdtemp(join(tmpdir(),'path-w131-')),f=n=>join(temp,n);let failed=0;
const run=(tool,args)=>{const r=spawnSync(tool,args,{timeout:60000,maxBuffer:64*1024*1024});assert.equal(r.status,0,String(r.error??r.stderr));return r.stdout;};
const server=createServer(async(q,r)=>{try{const n=new URL(q.url,'http://x').pathname.slice(1);if(!/^video-[\w-]+\.(html|css|mjs)$/.test(n))throw 0;const b=await readFile(new URL(n,root));r.writeHead(200,{'content-type':n.endsWith('.html')?'text/html':n.endsWith('.css')?'text/css':'text/javascript'});r.end(b);}catch{r.writeHead(404).end();}});
try{
 run('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i','color=0x808080:s=640x360:r=30:d=3','-c:v','libx264','-crf','4','-pix_fmt','yuv420p','-g','15',f('a.mp4')]);
 run('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i','color=0xd03030:s=400x100','-frames:v','1',f('o.png')]);
 await new Promise((ok,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',ok);});const url='http://127.0.0.1:'+server.address().port+'/video-studio.html?studio=new';
 for(const [name,engine] of selectedEngines([['Chromium',chromium],['WebKit',webkit]])){const browser=await engine.launch({headless:process.env.VIDEO_NATIVE_HEADED!=='1'});let step='open';
  try{
   const page=await browser.newPage({viewport:{width:390,height:844},acceptDownloads:true}),errors=[];page.setDefaultTimeout(20000);page.on('pageerror',e=>errors.push(step+': '+e.message));
   const ready=()=>page.waitForFunction(()=>!document.querySelector('#editor').disabled&&!document.querySelector('#play').disabled),click=id=>page.locator(id).evaluate(e=>e.click()),settle=async()=>{await page.waitForTimeout(150);await ready();};
   const red=[208,48,48],grey=[128,128,128],far=(a,b)=>Math.max(...a.map((v,i)=>Math.abs(v-b[i])));
   const at=(x,y)=>page.evaluate(([x,y])=>{const c=document.querySelector('#preview');return [...c.getContext('2d').getImageData(Math.round(x*c.width),Math.round(y*c.height),1,1).data].slice(0,3);},[x,y]);
   const is=async(x,y,want,what)=>{let got;for(let i=0;i<20;i++){got=await at(x,y);if(far(got,want)<16)return;await page.waitForTimeout(100);}assert.fail(step+', '+what+': '+got+' instead of '+want);};
   const put=(id,v,types=['input','change'])=>page.evaluate(([id,v,types])=>{const e=document.querySelector('#'+id);if(e.matches(':disabled'))throw Error(id+' is off');e.value=String(v);for(const n of types)e.dispatchEvent(new Event(n,{bubbles:true}));},[id,v,types]);
   const seek=async t=>{await put('seek',t);await page.waitForFunction(t=>{const v=document.querySelector('#player');return !v.seeking&&Math.abs(v.currentTime-t)<.05;},t);await settle();},value=id=>page.locator('#'+id).inputValue(),points=()=>page.locator('#overlayPoints131 button:visible').allTextContents();
   await page.goto(url);await page.waitForSelector('#stage91');await page.locator('#files').setInputFiles(f('a.mp4'));await page.waitForFunction(()=>document.querySelectorAll('#clips li').length===1);await ready();await page.locator('#shape93 [data-aspect=source]').click();
   await page.locator('#tabs91 [data-tab=more]').click();await page.locator('[data-more=Overlay]').click();await page.setInputFiles('#visualLayerFile',f('o.png'));await page.waitForFunction(()=>document.querySelector('#visualLayerList').options.length===1);await ready();
   // 40 percent of the width, lying: 256 x 64 around the middle of the left half.
   step='first point';await put('visualLayerX',25);await settle();await put('visualLayerY',50);await settle();await seek(.5);await put('overlaySize131',40);await settle();assert.equal(await page.locator('#overlayStill131').isVisible(),false);await click('#overlayPoint131');await settle();
   assert.deepEqual(await points(),['0.5 s']);assert.equal(await page.locator('#overlayPoint131').textContent(),'Remove this point');await is(.25,.5,red,'at the first point');
   step='second point';await seek(2.5);assert.equal(await page.locator('#overlayPoint131').textContent(),'Add a point here');await put('visualLayerX',75);await settle();assert.deepEqual(await points(),['0.5 s','2.5 s']);
   // While the slider moves the picture turns at once; nothing is kept before it is let go.
   await is(.75,.35,grey,'lying');await put('overlayTurn131',90,['input']);await is(.75,.35,red,'standing while the slider moves');await put('overlayTurn131',90,['change']);await settle();await is(.75,.35,red,'standing');assert.deepEqual(await points(),['0.5 s','2.5 s']);
   step='between';await seek(1.5);await is(.5,.5,red,'half way');await is(.25,.5,grey,'gone from the left');assert.equal(Number(await value('visualLayerX')),50);assert.equal(await value('overlayTurn131'),'45');assert.equal((await points()).length,2);
   step='at rest outside';await seek(0);await is(.25,.5,red,'before the first point');await seek(2.8);await is(.75,.35,red,'after the last point');
   step='fade';await seek(2.5);await put('overlayFade131',0);await settle();await is(.75,.5,grey,'gone');await seek(1.5);const half=await at(.5,.5);assert.ok(half[0]>150&&half[0]<186&&half[1]>74&&half[1]<104,'half seen: '+half);
   step='undo';await click('#undo');await settle();assert.ok(await page.evaluate(()=>Math.abs(document.querySelector('#player').currentTime-1.5)<.05),'the moment on screen stays');await is(.5,.5,red,'fully seen again');await click('#redo');await settle();assert.ok(await page.evaluate(()=>Math.abs(document.querySelector('#player').currentTime-1.5)<.05));
   step='go to a point';await page.locator('#overlayPoints131 button').first().click();await page.waitForFunction(()=>Math.abs(document.querySelector('#player').currentTime-.5)<.05);await settle();assert.equal(await page.locator('#overlayPoints131 button').first().getAttribute('aria-pressed'),'true');
   // Settings that are not about its place make no point.
   step='frame';await seek(1);await put('overlayShape129','round');await settle();assert.equal((await points()).length,2);
   const moments=[.2,1,1.5,2,2.8],spots=[[.25,.5],[.375,.5],[.5,.5],[.625,.5],[.75,.4]],seen=[];for(const t of moments){await seek(t);await page.waitForTimeout(250);seen.push(await Promise.all(spots.map(s=>at(...s))));}
   if(!(name==='WebKit'&&process.platform==='linux')){step='save';await click('#export');await page.waitForFunction(()=>document.querySelector('#export-panel').hidden&&!document.querySelector('#download').closest('[hidden]'),null,{timeout:90000}).catch(async()=>{throw Error('not saved: '+await page.locator('#status').textContent());});
    const [d]=await Promise.all([page.waitForEvent('download'),click('#download')]),file=f(name+'.bin');await d.saveAs(file);
    const stored=await storedTones(page),off=moments.map((t,i)=>{const raw=run('ffmpeg',['-nostdin','-loglevel','error','-ss',String(t+.005),'-i',file,'-vf','scale=640:360,format=rgb24','-frames:v','1','-f','rawvideo','-']);return Math.max(...spots.map(([x,y],k)=>{const o=(Math.round(y*360)*640+Math.round(x*640))*3;return far([...raw.subarray(o,o+3)],stored(seen[i][k]));}));});
    console.log('INFO',name,'file against preview, largest difference per moment',off.join(' '));assert.ok(off.every(v=>v<=22),'file and preview differ: '+off+' preview '+JSON.stringify(seen));}
   step='remove';await seek(1.5);await click('#overlayStill131');await settle();assert.equal(await page.locator('#overlayPoints131').isVisible(),false);await seek(.2);const rest=await at(.5,.5);assert.ok(rest[0]>150&&rest[0]<186,'stays as it stood: '+rest);
   step='sizes';for(const [width,height] of [[320,568],[844,390],[1280,860],[390,844]]){await page.setViewportSize({width,height});await page.waitForTimeout(200);const r=await page.evaluate(()=>{const all=[...document.querySelectorAll('#overlayPath131 :is(input,button)')].filter(e=>e.getClientRects().length);return {wide:document.documentElement.scrollWidth-innerWidth,n:all.length,bad:all.filter(e=>e.getBoundingClientRect().right>innerWidth+1||e.getBoundingClientRect().height<(e.type==='range'?20:43)).map(e=>e.id)};});assert.ok(r.wide<=0&&!r.bad.length&&r.n>=4,width+': '+JSON.stringify(r));}
   assert.deepEqual(errors,[]);console.log('PASS',name,'overlay over time: points, between, slider, fade, undo, saved file');
  }catch(e){failed++;console.log('FAIL',name,step,String(e.stack??e).slice(0,900));}finally{await browser.close();}
 }
}finally{if(server.listening)await new Promise(r=>server.close(r));await rm(temp,{recursive:true,force:true});}
process.exitCode=failed?1:0;
