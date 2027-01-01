// W136: free sounds and music: listen, add at the playhead, and hear them in the saved file at the right moment.
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {selectedEngines} from './video-browser-engines.mjs';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const root=new URL('../../web/',import.meta.url),temp=await mkdtemp(join(tmpdir(),'sounds-w136-')),f=n=>join(temp,n);let failed=0;
const run=(tool,args)=>{const r=spawnSync(tool,args,{timeout:60000,maxBuffer:64*1024*1024});assert.equal(r.status,0,String(r.error??r.stderr));return r.stdout;};
const server=createServer(async(q,r)=>{try{const n=new URL(q.url,'http://x').pathname.slice(1);if(!/^video-[\w-]+\.(html|css|mjs)$/.test(n))throw 0;const b=await readFile(new URL(n,root));r.writeHead(200,{'content-type':n.endsWith('.html')?'text/html':n.endsWith('.css')?'text/css':'text/javascript'});r.end(b);}catch{r.writeHead(404).end();}});
try{
 run('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i','color=0x3060a0:s=320x180:r=30:d=4','-c:v','libx264','-pix_fmt','yuv420p','-g','15',f('a.mp4')]);
 await new Promise((ok,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',ok);});const url='http://127.0.0.1:'+server.address().port+'/video-studio.html?studio=new';
 for(const [name,engine] of selectedEngines([['Chromium',chromium],['WebKit',webkit]])){const browser=await engine.launch({headless:process.env.VIDEO_NATIVE_HEADED!=='1',...(name==='Chromium'?{args:['--autoplay-policy=no-user-gesture-required']}:{})});let step='open';
  try{
   const page=await browser.newPage({viewport:{width:390,height:844},acceptDownloads:true}),errors=[];page.setDefaultTimeout(20000);page.on('pageerror',e=>errors.push(step+': '+e.message));
   const ready=()=>page.waitForFunction(()=>!document.querySelector('#editor').disabled&&!document.querySelector('#play').disabled),settle=async()=>{await page.waitForTimeout(200);await ready();},status=()=>page.locator('#status').textContent(),tracks=()=>page.locator('#audioTracks li').count();
   const seek=async t=>{await page.evaluate(v=>{const e=document.querySelector('#seek');e.value=v;for(const n of ['input','change'])e.dispatchEvent(new Event(n,{bubbles:true}));},String(t));await page.waitForFunction(t=>{const v=document.querySelector('#player');return !v.seeking&&Math.abs(v.currentTime-t)<.05;},t);await settle();};
   await page.goto(url);await page.waitForSelector('#stage91');await page.locator('#files').setInputFiles(f('a.mp4'));await page.waitForFunction(()=>document.querySelectorAll('#clips li').length===1);await ready();await page.locator('#shape93 [data-aspect=source]').click();
   await page.locator('#tabs91 [data-tab=audio]').click();await page.locator('#chips91 button',{hasText:'Sounds & music'}).click();
   step='list';const rows=page.locator('#soundList136 li');await rows.first().waitFor();assert.equal(await rows.count(),18);await page.locator('#soundFind136').fill('zebra');assert.equal(await page.locator('#soundNone136').isVisible(),true);await page.locator('#soundFind136').fill('');
   for(const [width,height] of [[320,568],[844,390],[390,844]]){await page.setViewportSize({width,height});await page.waitForTimeout(150);const r=await page.evaluate(()=>({wide:document.documentElement.scrollWidth-innerWidth,bad:[...document.querySelectorAll('#soundList136 button')].filter(b=>{const x=b.getBoundingClientRect();return x.right>innerWidth+1||x.height<43;}).length}));assert.ok(r.wide<=0&&!r.bad,width+' '+JSON.stringify(r));}
   step='listen';const hear=page.locator('[data-hear=calm]');await hear.click();await page.waitForFunction(()=>document.querySelector('[data-hear=calm]').textContent==='Stop'||/could not be played/.test(document.querySelector('#status').textContent));console.log('INFO',name,'listening',await hear.textContent());assert.equal(await tracks(),0,'listening adds nothing');if(await hear.textContent()==='Stop'){await hear.click();assert.equal(await hear.textContent(),'Listen');}
   step='add';await seek(1);await page.locator('[data-add=ding]').click();await page.waitForFunction(()=>/Ding was added/.test(document.querySelector('#status').textContent));await ready();assert.equal(await tracks(),1);if(process.env.SOUND_SHOT)await page.screenshot({path:process.env.SOUND_SHOT});
   await seek(2.5);await page.locator('[data-add=ding]').click();await page.waitForFunction(()=>document.querySelectorAll('#audioTracks li').length===2);await ready();
   if(!(name==='WebKit'&&process.platform==='linux')){step='save';await page.locator('#export').evaluate(e=>e.click());await page.waitForFunction(()=>document.querySelector('#export-panel').hidden&&!document.querySelector('#download').closest('[hidden]'),null,{timeout:90000}).catch(async()=>{throw Error('not saved: '+await status());});
    const [d]=await Promise.all([page.waitForEvent('download'),page.locator('#download').evaluate(e=>e.click())]),file=f(name+'.bin');await d.saveAs(file);
    const s=run('ffmpeg',['-nostdin','-loglevel','error','-i',file,'-ac','1','-ar','48000','-f','f32le','-']),pcm=new Float32Array(s.buffer.slice(s.byteOffset,s.byteOffset+(s.length&~3)));
    const tone=at=>{let r=0,i=0;for(let n=0;n<480;n++){const a=2*Math.PI*1318.5*n/48000;r+=pcm[at+n]*Math.cos(a);i+=pcm[at+n]*Math.sin(a);}return 2*Math.hypot(r,i)/480;};
    const found=[];let low=1;for(let q=0;q+480<pcm.length;q+=240){const v=tone(q);if(v>.2&&v>low*2&&(!found.length||q/48000-found.at(-1)>.5))found.push(q/48000);low=Math.max(.02,v);}
    console.log('INFO',name,'bells at',found.join(' '));assert.equal(found.length,2);assert.ok(Math.abs(found[0]-1)<.05&&Math.abs(found[1]-2.5)<.05,'at the wrong moment: '+found);}
   step='music';await seek(1);await page.locator('[data-add=happy]').click();await page.waitForFunction(()=>/Happy was added, to the end/.test(document.querySelector('#status').textContent));await ready();assert.equal(await tracks(),3);
   const text=await page.locator('#audioTracks').textContent();assert.match(text,/Music Happy\.wav/);
   step='undo';await page.locator('#undo').click();await page.waitForFunction(()=>document.querySelectorAll('#audioTracks li').length===2);
   assert.deepEqual(errors,[]);console.log('PASS',name,'sounds and music: listen, add, saved file');
  }catch(e){failed++;console.log('FAIL',name,step,String(e.stack??e).slice(0,900));}finally{await browser.close();}
 }
}finally{if(server.listening)await new Promise(r=>server.close(r));await rm(temp,{recursive:true,force:true});}
process.exitCode=failed?1:0;
