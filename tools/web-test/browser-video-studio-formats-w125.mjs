// W125: 24, 25 and 50 pictures a second and 1440p, wide and upright. Every saved
// file is read again: its size, number of pictures, even spacing, sound length,
// and that each picture shows the right moment of the original.
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {selectedEngines} from './video-browser-engines.mjs';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const root=new URL('../../web/',import.meta.url),temp=await mkdtemp(join(tmpdir(),'formats-w125-')),f=n=>join(temp,n);let failed=0;
const run=(tool,args)=>{const r=spawnSync(tool,args,{timeout:60000,maxBuffer:64*1024*1024});assert.equal(r.status,0,String(r.error??r.stderr));return r;};
const server=createServer(async(q,r)=>{try{const n=new URL(q.url,'http://x').pathname.slice(1);if(!/^[a-z0-9.-]+$/i.test(n))throw 0;const b=await readFile(new URL(n,root));r.writeHead(200,{'content-type':n.endsWith('.html')?'text/html':n.endsWith('.css')?'text/css':'text/javascript'});r.end(b);}catch{r.writeHead(404).end();}});
// The whole picture gets steadily lighter, so its grey tells the time: the brightness rises by 80 a second.
const film=(name,size,rate)=>run('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i',`color=black:s=64x64:r=${rate}:d=2,format=yuv420p,geq=lum='if(mod(floor(N/pow(2,floor(X/8))),2),220,30)':cb=128:cr=128,scale=${size}:flags=neighbor,setsar=1`,'-f','lavfi','-i','sine=440:r=48000:d=2','-c:v','libx264','-preset','ultrafast','-crf','10','-pix_fmt','yuv420p','-c:a','aac','-shortest',f(name)]);
// Every picture carries its own number in eight black or white bars, the lowest first. A slow
// change of grey does not do: encoders leave out changes that small for three pictures or more.
const numbers=file=>{const raw=run('ffmpeg',['-nostdin','-loglevel','error','-i',file,'-vf','scale=8:1:flags=area,format=gray','-fps_mode','passthrough','-f','rawvideo','-']).stdout,out=[];for(let i=0;i+8<=raw.length;i+=8)out.push([...raw.subarray(i,i+8)].reduce((n,v,k)=>{assert.ok(v<90||v>160,'bar '+k+' of picture '+i/8+' is mixed: '+v);return n+(v>160?2**k:0);},0));return out;};
try{
 film('wide50.mp4','1280x720',50);film('wide30.mp4','1280x720',30);film('big.mp4','2560x1440',25);film('tall.mp4','1440x2560',25);
 await new Promise((ok,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',ok);});
 const url='http://127.0.0.1:'+server.address().port+'/video-studio.html?studio=new';
 for(const [name,engine] of selectedEngines([['Chromium',chromium],['WebKit',webkit]])){
  const browser=await engine.launch({headless:process.env.VIDEO_NATIVE_HEADED!=='1'});let step='start';
  try{
   let without='',saved=0;
   const cases=[['wide50.mp4',50,'standard',[1280,720]],['wide50.mp4',25,'standard',[1280,720]],['wide30.mp4',24,'standard',[1280,720]],['wide50.mp4',50,'balanced',[960,540],'webm'],['big.mp4',25,'qhd',[2560,1440]],['tall.mp4',25,'qhd',[1440,2560]]];
   let page=null,errors=[],open='';
   for(const [clip,fps,profile,size,format='auto'] of cases){
    step=clip+' '+fps+' '+profile+' '+format;
    if(open!==clip){await page?.context().close();page=await (await browser.newContext({viewport:{width:390,height:844},acceptDownloads:true})).newPage();page.on('pageerror',e=>errors.push(step+': '+e.message));open=clip;
     if(!saved)await page.setViewportSize({width:320,height:568});await page.goto(url);await page.waitForSelector('#stage91');await page.setInputFiles('#files',f(clip));await page.waitForFunction(()=>!document.querySelector('#play').disabled,null,{timeout:30000});await page.locator('#openExport91').click();}
    await page.locator('#rates115 [data-value="'+fps+'"]').click();if(await page.locator('#exportProfile').inputValue()!==profile)await page.locator('#sizes115 [data-value='+profile+']').click();await page.evaluate(v=>{const e=document.querySelector('#exportFormat51');e.value=v;e.dispatchEvent(new Event('change',{bubbles:true}));},format);
    assert.equal(await page.locator('#rates115 [aria-pressed=true]').getAttribute('data-value'),String(fps));assert.deepEqual(await page.evaluate(()=>[...document.querySelectorAll('.pick115 button')].map(b=>{const r=b.getBoundingClientRect();return r.width>=44&&r.height>=44&&[...b.children].every(c=>c.scrollWidth<=b.clientWidth+1)?null:b.textContent+' '+r.width+' x '+r.height;}).filter(Boolean)),[],'small or cut choices');
    const off=await page.waitForFunction(()=>!document.querySelector('#export').disabled,null,{timeout:5000}).then(()=>'',()=>page.locator('#exportHint').textContent());
    if(/recording format is unavailable|exact rendering, which this browser does not have/.test(off)){without=off;continue;}assert.equal(off,'',step);
    if(clip==='wide30.mp4')await page.waitForFunction(()=>/not filmed at 24 FPS/.test(document.querySelector('#sizeNote99').textContent),null,{timeout:15000});
    await page.locator('#export').click();const end=await page.waitForFunction(()=>!document.querySelector('#result').hidden?'saved':/No file was saved|failed/i.test(document.querySelector('#status').textContent)?document.querySelector('#status').textContent:null,null,{timeout:120000}).then(x=>x.jsonValue(),async()=>'not finished: '+await page.locator('#status').textContent());assert.equal(end,'saved',step);
    const [got]=await Promise.all([page.waitForEvent('download'),page.locator('#download').click()]),file=f(name+saved+'.'+got.suggestedFilename().split('.').pop());await got.saveAs(file);saved++;
    const seen=JSON.parse(run('ffprobe',['-v','error','-show_entries','stream=codec_type,codec_name,width,height,duration:frame=media_type,pts_time:format=duration','-of','json',file]).stdout),video=seen.streams.find(s=>s.codec_type==='video'),times=seen.frames.filter(x=>x.media_type==='video').map(x=>Number(x.pts_time));
    assert.deepEqual([video.width,video.height],size,step);assert.ok(seen.streams.some(s=>s.codec_type==='audio'),step+': no sound');
    assert.equal(times.length,2*fps,step+' pictures');times.forEach((t,i)=>assert.ok(Math.abs(t-times[0]-i/fps)<.0015,step+' picture '+i+' at '+t));assert.ok(Math.abs(Number(seen.format.duration)-2)<.08,step+' lasts '+seen.format.duration);
    // The right moment: compared with the original's own pictures, at most one of them off.
    const own=numbers(f(clip)),mine=numbers(file),rate=own.length/2;assert.deepEqual(own,own.map((_,i)=>i),'the test clip itself');const away=mine.map((n,i)=>n-Math.floor(i/fps*rate+1e-6)),worst=Math.max(...away.map(Math.abs));
    console.log('INFO',name,step,video.codec_name,size.join(' x '),times.length+' pictures,',new Set(mine).size,'different, at most',worst,'away,',away.filter(Boolean).length,'not exact');assert.ok(worst<=1,step+': other moments '+mine.join(' '));
    // Nearly every picture is another one: none is held or repeated where the rates do not ask for it.
    assert.ok(new Set(mine).size>=Math.min(fps,rate)*2*.9,step+': the same pictures again and again '+mine.join(' '));
    await page.evaluate(()=>document.querySelector('#exportFormat51').dispatchEvent(new Event('change',{bubbles:true})));
   }
   await page.context().close();assert.deepEqual(errors,[]);if(without)console.log('SKIP',name,'saved file:',without);else assert.equal(saved,cases.length);
   console.log('PASS',name,'24, 25 and 50 pictures a second, 1440p wide and upright');
  }catch(e){failed++;console.log('FAIL',name,step,String(e.stack).slice(0,1200));}finally{await browser.close();}
 }
}finally{if(server.listening)await new Promise(r=>server.close(r));await rm(temp,{recursive:true,force:true});}
process.exitCode=failed?1:0;
