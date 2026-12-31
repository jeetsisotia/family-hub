// W93: a reversed clip shows its pictures and plays its sound backwards, in the
// preview and in the saved file, and Undo brings the original back.
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {selectedEngines} from './video-browser-engines.mjs';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const web=new URL('../../web/',import.meta.url),temp=await mkdtemp(join(tmpdir(),'sarah-reverse-')),clip=join(temp,'steps.mp4');
const run=(c,a)=>{const r=spawnSync(c,a,{timeout:30000,maxBuffer:64*1024*1024});if(r.error||r.status!==0)throw Error(c+': '+(r.error??r.stderr));return r.stdout;};
const server=createServer(async(req,res)=>{const name=req.url.slice(1).split('?')[0];if(!/^video-[\w-]+\.(html|css|mjs)$/.test(name)){res.writeHead(404).end();return;}
 try{const body=await readFile(new URL(name,web));res.writeHead(200,{'Content-Type':name.endsWith('.html')?'text/html':name.endsWith('.css')?'text/css':'text/javascript'});res.end(body);}catch{res.writeHead(404).end();}});
let failed=0;
try{
 // Each picture is a little brighter than the one before; the first second is
 // silent and the second one sounds.
 run('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i','color=black:s=640x360:r=30:d=2','-f','lavfi','-i',"aevalsrc='if(gte(t,1),0.5*sin(2*PI*440*t),0)':s=48000:d=2",'-vf',"geq=lum='30+N*3':cb=128:cr=128",'-c:v','libx264','-crf','8','-pix_fmt','yuv420p','-c:a','aac','-movflags','+faststart',clip]);
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const origin='http://127.0.0.1:'+server.address().port;
 for(const [name,engine] of selectedEngines([['Chromium',chromium],['WebKit',webkit]])){
  const browser=await engine.launch({headless:process.env.VIDEO_NATIVE_HEADED!=='1'});
  try{
   const page=await browser.newPage({viewport:{width:390,height:844},acceptDownloads:true}),errors=[];page.setDefaultTimeout(20000);// Say at which step a stray error arrived, and from where.
   let step='open';const began=Date.now();page.on('pageerror',e=>errors.push(step+' +'+(Date.now()-began)+' ms: '+e.message+' '+String(e.stack??'').slice(0,200)));
   await page.goto(origin+'/video-studio.html?studio=current');await page.locator('#files').setInputFiles(clip);
   const ready=()=>page.waitForFunction(()=>!document.querySelector('#editor').disabled&&!document.querySelector('#play').disabled);await ready();
   const level=async t=>{await page.locator('#seek').evaluate((e,v)=>{e.value=v;for(const n of ['input','change'])e.dispatchEvent(new Event(n,{bubbles:true}));},String(t));await page.waitForFunction(()=>!document.querySelector('#player').seeking);await page.waitForTimeout(400);return page.evaluate(()=>{const c=document.querySelector('#preview'),t=document.createElement('canvas');t.width=t.height=4;const g=t.getContext('2d');g.drawImage(c,0,0,4,4);return g.getImageData(1,1,1,1).data[0];});};
   const range=()=>page.locator('#clips .clip-range').first().textContent();
   const early=await level(.2),late=await level(1.8);assert.ok(late>early+80,'the clip gets brighter: '+early+' to '+late);
   const status=()=>page.locator('#status').textContent(),press=()=>page.locator('#reverseClip93').evaluate(e=>e.click());
   if(!await page.evaluate(()=>typeof VideoEncoder==='function'&&typeof AudioEncoder==='function')){
    await press();assert.match(await status(),/cannot make a reversed copy/);assert.ok(Math.abs(await level(.2)-early)<6);console.log('PASS',name,'says that it cannot reverse, and changes nothing');continue;
   }
   // Cancelled: nothing changes.
   step='cancelled reverse';
   await press();await page.locator('#reverseCancel93').click();await page.waitForFunction(()=>/cancelled/.test(document.querySelector('#status').textContent));await ready();assert.equal(await page.locator('#reverseJob93').isVisible(),false);assert.ok(Math.abs(await level(.2)-early)<6);
   if(name==='WebKit'&&process.platform==='linux'){
    await press();await page.waitForFunction(()=>document.querySelector('#reverseJob93').hidden&&/could not be made\. Nothing was changed/.test(document.querySelector('#status').textContent));await ready();
    assert.doesNotMatch(await page.locator('#clips li').first().textContent(),/reversed/);assert.ok(Math.abs(await level(.2)-early)<6);console.log('PASS',name,'an encoder that fails changes nothing (reversing itself needs a Mac)');continue;
   }
   step='reverse';await press();await page.waitForFunction(()=>document.querySelector('#reverseJob93').hidden&&/plays backwards/.test(document.querySelector('#status').textContent),null,{timeout:60000}).catch(async()=>{throw Error('not reversed: '+await status());});await ready();
   assert.match(await page.locator('#clips li').first().textContent(),/reversed/);assert.match(await range(),/0\.00–2\.00s/);
   const a=await level(.2),b=await level(1.8);console.log('INFO',name,'preview',early,late,'became',a,b);assert.ok(Math.abs(a-late)<10&&Math.abs(b-early)<10,'the preview runs backwards: '+[early,late,a,b]);
   step='export';await page.locator('#export').click();await page.waitForFunction(()=>document.querySelector('#export-panel').hidden&&!document.querySelector('#download').closest('[hidden]'),null,{timeout:60000});
   const [d]=await Promise.all([page.waitForEvent('download'),page.locator('#download').click()]),file=join(temp,name+'.bin');await d.saveAs(file);
   const raw=[...run('ffmpeg',['-nostdin','-loglevel','error','-i',file,'-vf','scale=1:1:flags=area,format=gray','-fps_mode','passthrough','-f','rawvideo','-'])],bad=raw.map((v,i)=>i&&v>=raw[i-1]?i+': '+raw.slice(Math.max(0,i-2),i+2).join(','):null).filter(Boolean),wrong=bad.length;
   console.log('INFO',name,raw.length,'pictures, first',raw[0],'last',raw.at(-1),'out of order',wrong,bad.slice(0,4).join(' | '));assert.equal(raw.length,60);assert.equal(wrong,0,'every picture is darker than the one before');
   const s=run('ffmpeg',['-nostdin','-loglevel','error','-i',file,'-ac','1','-ar','48000','-f','f32le','-']),pcm=new Float32Array(s.buffer.slice(s.byteOffset,s.byteOffset+(s.length&~3))),power=(x,y)=>{const from=Math.round(x*48000),to=Math.round(y*48000);let n=0;for(let i=from;i<to;i++)n+=pcm[i]**2;return n/(to-from);};
   console.log('INFO',name,'sound power',Array.from({length:10},(_,i)=>power(i*.2,i*.2+.2).toExponential(1)).join(' '));
   assert.ok(power(.1,.9)>.02,'the sounding half comes first');assert.ok(power(1.1,1.9)<1e-4,'the silent half comes last');
   step='undo';await page.locator('#undo').click();await ready();assert.doesNotMatch(await page.locator('#clips li').first().textContent(),/reversed/);assert.ok(Math.abs(await level(.2)-early)<6,'Undo brings the original back');
   assert.deepEqual(errors,[]);console.log('PASS',name,'reversed picture and sound, preview and file');
  }catch(e){failed++;console.log('FAIL',name,String(e.stack??e).slice(0,700));}
  finally{await browser.close();}
 }
}finally{if(server.listening)await new Promise(resolve=>server.close(resolve));await rm(temp,{recursive:true,force:true});}
process.exitCode=failed?1:0;
