// A video laid over another one is saved with every picture and at the size it
// has in the file, not as the small preview copy. Read from numbered pictures
// and fine stripes: once, repeated, and while its clip fades out.
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {selectedEngines} from './video-browser-engines.mjs';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const root=new URL('../../web/',import.meta.url),temp=await mkdtemp(join(tmpdir(),'overlay-w95-')),f=n=>join(temp,n);let failed=0;
const run=(tool,args)=>{const r=spawnSync(tool,args,{timeout:40000,maxBuffer:256*1024*1024});assert.equal(r.status,0,String(r.error??r.stderr));return r.stdout;};
const ff=(...args)=>run('ffmpeg',['-nostdin','-loglevel','error','-y',...args]);
const server=createServer(async(q,r)=>{try{const n=new URL(q.url,'http://x').pathname.slice(1);if(!/^[a-z0-9.-]+$/i.test(n))throw 0;const b=await readFile(new URL(n,root));r.writeHead(200,{'content-type':n.endsWith('.html')?'text/html':n.endsWith('.css')?'text/css':'text/javascript'});r.end(b);}catch{r.writeHead(404).end();}});// Upper half: nine blocks, one always white, then the picture's number in eight
// bits. Lower half: stripes four pixels wide, which a small copy cannot hold.
const number=px=>{const white=px[0];if(white<40)return null;let n=0;for(let k=1;k<9;k++)if(px[k]>white/2+8)n|=1<<(k-1);return n;};
const wanted=k=>k<15?null:(k<90?k-15:74)%60; // overlay from 0.5 s, repeated after 2 s; its clip ends at 3 s
try{
 ff('-f','lavfi','-i','color=black:s=1280x720:r=30:d=4','-f','lavfi','-i','sine=440:d=4','-c:v','libx264','-bf','0','-pix_fmt','yuv420p','-c:a','aac','-shortest',f('base.mp4'));
 ff('-f','lavfi','-i','color=black:s=648x360:r=30:d=2','-vf',`format=yuv420p,geq=lum='if(lt(Y,180),if(lt(X,72),235,if(bitand(N,pow(2,floor(X/72)-1)),235,16)),if(lt(mod(X,8),4),235,16))':cb=128:cr=128`,'-c:v','libx264','-bf','0','-g','30','-crf','12',f('over.mp4'));
 await new Promise((ok,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',ok);});
 const url='http://127.0.0.1:'+server.address().port+'/video-studio.html?studio=new';
 for(const [name,engine] of selectedEngines([['Chromium',chromium],['WebKit',webkit]])){
  const browser=await engine.launch({headless:process.env.VIDEO_NATIVE_HEADED!=='1'});
  try{
   const page=await (await browser.newContext({viewport:{width:1280,height:860},acceptDownloads:true})).newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
   const ready=()=>page.waitForFunction(()=>!document.querySelector('#play').disabled&&!document.querySelector('#editor').disabled,null,{timeout:30000});
   const pick=async i=>{await page.evaluate(i=>document.querySelectorAll('#clips li button')[i].click(),i);await page.waitForFunction(i=>document.querySelectorAll('#clips button')[i]?.getAttribute('aria-pressed')==='true',i);await ready();};
   const set=(id,v)=>page.evaluate(([id,v])=>{const e=document.getElementById(id);if(e.disabled)throw Error(id+' is off');e.value=v;for(const t of ['input','change'])e.dispatchEvent(new Event(t,{bubbles:true}));},[id,String(v)]),press=id=>page.evaluate(id=>document.getElementById(id).click(),id);
   await page.goto(url);await page.waitForSelector('#stage91');
   for(const [i,length] of [3,1].entries()){await page.setInputFiles('#files',f('base.mp4'));await page.waitForFunction(n=>document.querySelectorAll('#clips li').length===n,i+1);await ready();await pick(i);await set('end',length);await press('trim');await ready();}
   await set('visualDissolve',.6);await press('visualEffectsApply');await ready();await pick(0);
   await page.setInputFiles('#visualLayerFile',f('over.mp4'));await page.waitForFunction(()=>document.querySelector('#visualLayerList').options.length===1,null,{timeout:60000});
   await page.evaluate(()=>{for(const [id,v] of [['X',50],['Y',50],['Scale',50],['Start',.5],['End',3]])document.getElementById('visualLayer'+id).value=v;document.querySelector('#visualLayerLoop').checked=true;document.querySelector('#visualLayerApply').click();});await ready();
   const off=await page.waitForFunction(()=>!document.querySelector('#export').disabled,null,{timeout:15000}).then(()=>'',()=>page.locator('#exportHint').textContent());
   if(/recording format is unavailable/.test(off))console.log('SKIP',name,'saved file: recording unavailable');
   else{
    if(off)throw Error('Export is off: '+off);
    const begun=Date.now();await press('export');await page.waitForFunction(()=>!document.querySelector('#result').hidden,null,{timeout:150000});console.log('INFO',name,'saved in',((Date.now()-begun)/1000).toFixed(1),'s');
    const event=page.waitForEvent('download');await press('download');const saved=f(name+'.'+(await event).suggestedFilename().split('.').pop());await (await event).saveAs(saved);
    // The overlay is 640 x 356 in the middle of 1280 x 720.
    const raw=ff('-i',saved,'-vf','crop=640:100:320:220,scale=9:1:flags=area','-f','rawvideo','-pix_fmt','gray','-'),frames=raw.length/9;assert.ok(Math.abs(frames-120)<=1,'pictures in the file: '+frames);
    const wrong=[],row=[];let read=0;
    for(let k=0;k<100;k++){const got=number(raw.subarray(k*9,k*9+9)),want=wanted(k);row.push(got??'-');if(want===null?got!==null:got!==want&&!(k>=90&&got===null))wrong.push('picture '+k+': '+got+' instead of '+want);if(got!==null)read++;}
    console.log('INFO',name,'numbers',row.join(' '));assert.ok(read>=80,'too few readable pictures: '+read);assert.deepEqual(wrong,[]);
    const line=ff('-ss','2','-i',saved,'-frames:v','1','-vf','format=gray,crop=560:2:360:470','-f','rawvideo','-pix_fmt','gray','-'),mean=line.reduce((a,b)=>a+b,0)/line.length,contrast=Math.sqrt(line.reduce((a,b)=>a+(b-mean)**2,0)/line.length);
    console.log('INFO',name,'stripes: contrast',contrast.toFixed(1),'of 128');assert.ok(contrast>=70,'the overlay is blurred: '+contrast.toFixed(1));
   }
   assert.deepEqual(errors,[]);console.log('PASS',name,'a video over another one is saved in full quality');
  }catch(e){failed++;console.log('FAIL',name,String(e.stack).slice(0,1500));}finally{await browser.close();}
 }
}finally{server.close();await rm(temp,{recursive:true,force:true});}
process.exitCode=failed?1:0;
