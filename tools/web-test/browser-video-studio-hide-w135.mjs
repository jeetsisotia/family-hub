// W135: what a hidden area covers cannot be seen in the preview or in the saved file, and
// what is beside it stays as it was. The covered part holds fine black and white squares.
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {selectedEngines} from './video-browser-engines.mjs';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const root=new URL('../../web/',import.meta.url),temp=await mkdtemp(join(tmpdir(),'hide-w135-')),f=n=>join(temp,n);let failed=0;
const run=(tool,args)=>{const r=spawnSync(tool,args,{timeout:60000,maxBuffer:64*1024*1024});assert.equal(r.status,0,String(r.error??r.stderr));return r.stdout;};
const server=createServer(async(q,r)=>{try{const n=new URL(q.url,'http://x').pathname.slice(1);if(!/^video-[\w-]+\.(html|css|mjs)$/.test(n))throw 0;const b=await readFile(new URL(n,root));r.writeHead(200,{'content-type':n.endsWith('.html')?'text/html':n.endsWith('.css')?'text/css':'text/javascript'});r.end(b);}catch{r.writeHead(404).end();}});
try{
 run('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i','color=0x3060a0:s=640x360:r=30:d=3','-f','lavfi','-i',"nullsrc=s=640x360:r=30:d=3,geq=lum='255*mod(floor(X/8)+floor(Y/8),2)':cb=128:cr=128,crop=128:128:0:0",'-filter_complex','[0][1]overlay=256:116','-c:v','libx264','-crf','4','-pix_fmt','yuv420p','-g','15',f('a.mp4')]);
 await new Promise((ok,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',ok);});const url='http://127.0.0.1:'+server.address().port+'/video-studio.html?studio=new';
 for(const [name,engine] of selectedEngines([['Chromium',chromium],['WebKit',webkit]])){const browser=await engine.launch({headless:process.env.VIDEO_NATIVE_HEADED!=='1'});let step='open';
  try{
   const page=await browser.newPage({viewport:{width:390,height:844},acceptDownloads:true}),errors=[];page.setDefaultTimeout(20000);page.on('pageerror',e=>errors.push(step+': '+e.message));
   const ready=()=>page.waitForFunction(()=>!document.querySelector('#editor').disabled&&!document.querySelector('#play').disabled),settle=async()=>{await page.waitForTimeout(200);await ready();};
   const put=(id,v,types=['input','change'])=>page.evaluate(([id,v,types])=>{const e=document.querySelector('#'+id);if(e.matches(':disabled'))throw Error(id+' is off');e.value=String(v);for(const n of types)e.dispatchEvent(new Event(n,{bubbles:true}));},[id,v,types]);
   const seek=async t=>{await put('seek',t);await page.waitForFunction(t=>{const v=document.querySelector('#player');return !v.seeking&&Math.abs(v.currentTime-t)<.05;},t);await settle();};
   // How far neighbouring squares of the covered part differ, and the plain colour beside it.
   const judge=(d,w,h)=>{const px=(x,y)=>d[(Math.round(y*h)*w+Math.round(x*w))*4+1];let most=0;for(let i=1;i<15;i++)for(let j=1;j<15;j++){const x=(260+i*8)/640,y=(120+j*8)/360;most=Math.max(most,Math.abs(px(x,y)-px(x+8/640,y)));}return {most,beside:[.1,.5].map((x,k)=>px(x,k?.08:.5)),middle:px(.5,.5)};};
   const look=async()=>{const r=await page.evaluate(()=>{const c=document.querySelector('#preview');return {w:c.width,h:c.height,d:[...c.getContext('2d').getImageData(0,0,c.width,c.height).data]};});return judge(r.d,r.w,r.h);};
   await page.goto(url);await page.waitForSelector('#stage91');await page.locator('#files').setInputFiles(f('a.mp4'));await page.waitForFunction(()=>document.querySelectorAll('#clips li').length===1);await ready();await page.locator('#shape93 [data-aspect=source]').click();
   const open=await look();assert.ok(open.most>150,'the squares are seen first: '+JSON.stringify(open));
   step='add';await page.locator('#tabs91 [data-tab=more]').click();await page.locator('[data-more="Smart tools"]').click();await page.locator('[data-smart="Hide something"]').click();const add=page.locator('#hideAdd135');assert.equal(await add.isVisible(),true);assert.ok((await add.boundingBox()).height>=43);await add.click();await page.waitForFunction(()=>document.querySelector('#visualLayerList').options.length===1);await settle();assert.equal(await page.locator('#hideLook135').inputValue(),'blocks');
   assert.equal(await page.evaluate(()=>{const u=document.querySelector('#undo');return !u.disabled;}),true);await put('overlaySize131',55);await settle();
   const seen={};for(const mode of ['blur','solid','blocks']){step=mode;await put('hideLook135',mode,['change']);await settle();const r=seen[mode]=await look();console.log('INFO',name,mode,JSON.stringify(r));
    assert.ok(r.most<=40,'what is covered can still be read: '+r.most);assert.ok(r.beside.every(v=>Math.abs(v-open.beside[0])<=3),'beside it nothing changes: '+r.beside);if(mode==='solid')assert.ok(r.middle<4);}
   if(process.env.HIDE_SHOT)await page.screenshot({path:process.env.HIDE_SHOT});
   step='see-through';assert.equal(await page.locator('#overlayFade131').isVisible(),false);assert.equal(await page.locator('#visualLayerOpacity').isVisible(),false);assert.equal(await page.locator('#hideNote135').getAttribute('hidden'),null);
   // No way to uncover without a word: whatever the opacity says, it covers, also in the saved file below.
   for(const v of [40,0]){await put('overlayFade131',v);await settle();assert.ok((await look()).most<=40,'opacity '+v+' still covers');}
   step='follow';await seek(.5);await page.locator('#overlayPoint131').evaluate(e=>e.click());await settle();await seek(2.5);await put('visualLayerX',10);await settle();assert.ok((await look()).most>150,'it has moved away');await seek(.5);assert.ok((await look()).most<=40);
   if(!(name==='WebKit'&&process.platform==='linux')){step='save';await page.locator('#export').evaluate(e=>e.click());await page.waitForFunction(()=>document.querySelector('#export-panel').hidden&&!document.querySelector('#download').closest('[hidden]'),null,{timeout:90000}).catch(async()=>{throw Error('not saved: '+await page.locator('#status').textContent());});
    const [d]=await Promise.all([page.waitForEvent('download'),page.locator('#download').evaluate(e=>e.click())]),file=f(name+'.bin');await d.saveAs(file);
    // Every picture up to the first point, not only one.
    const raw=run('ffmpeg',['-nostdin','-loglevel','error','-i',file,'-t','0.5','-vf','scale=640:360,format=rgba','-f','rawvideo','-']),n=640*360*4;assert.ok(raw.length/n>=14,'pictures '+raw.length/n);
    const worst=Math.max(...Array.from({length:Math.floor(raw.length/n)},(_,i)=>judge(raw.subarray(i*n,i*n+n),640,360).most));console.log('INFO',name,'saved file: largest step under the cover',worst);assert.ok(worst<=40,'readable in the saved file: '+worst);}
   step='remove';await page.locator('#stickers122').count();await page.evaluate(()=>document.querySelector('#visualLayerRemove').click());await settle();await seek(.2);assert.ok((await look()).most>150);
   assert.deepEqual(errors,[]);console.log('PASS',name,'hidden area: three looks, follows, saved file');
  }catch(e){failed++;console.log('FAIL',name,step,String(e.stack??e).slice(0,900));}finally{await browser.close();}
 }
}finally{if(server.listening)await new Promise(r=>server.close(r));await rm(temp,{recursive:true,force:true});}
process.exitCode=failed?1:0;
