// Looks, curves, a colour layer, grain and a dark edge are saved in Full HD,
// or with --4k in 4K together with selective colour and skin tone, wide and
// upright, with every picture and in the colours of the 1280 px file.
// What is not only colour still says that it needs a smaller size.
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {selectedEngines} from './video-browser-engines.mjs';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const root=new URL('../../web/',import.meta.url),temp=await mkdtemp(join(tmpdir(),'fullhd-w99-')),f=n=>join(temp,n);let failed=0;
const most=process.argv.includes('--4k'),K=most?2:1,large=most?'uhd':'fullhd',label=most?'4K':'Full HD';
const run=(tool,args)=>{const r=spawnSync(tool,args,{timeout:60000,maxBuffer:64*1024*1024});assert.equal(r.status,0,String(r.error??r.stderr));return r;};
const server=createServer(async(q,r)=>{try{const n=new URL(q.url,'http://x').pathname.slice(1);if(!/^[a-z0-9.-]+$/i.test(n))throw 0;const b=await readFile(new URL(n,root));r.writeHead(200,{'content-type':n.endsWith('.html')?'text/html':n.endsWith('.css')?'text/css':'text/javascript'});r.end(b);}catch{r.writeHead(404).end();}});
try{
 for(const [n,size] of [['wide.mp4',1920*K+'x'+1080*K],['tall.mp4',1080*K+'x'+1920*K]])run('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i',`gradients=s=${size}:r=30:d=1:c0=0x2a4d7a:c1=0xd9a07a:c2=0x4f7a45:c3=0xe8e2d4:nb_colors=4:speed=0.02:seed=7`,'-f','lavfi','-i','sine=440:r=48000:d=1','-c:v','libx264','-preset','ultrafast','-crf','12','-pix_fmt','yuv420p','-c:a','aac','-shortest',f(n)]);
 await new Promise((ok,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',ok);});
 const url='http://127.0.0.1:'+server.address().port+'/video-studio.html?studio=new';
 for(const [name,engine] of selectedEngines([['Chromium',chromium],['WebKit',webkit]])){
  const browser=await engine.launch({headless:process.env.VIDEO_NATIVE_HEADED!=='1'});
  try{
   let saved=0,without='';
   for(const [n,w,h] of [['wide.mp4',1920*K,1080*K],['tall.mp4',1080*K,1920*K]]){
    const page=await (await browser.newContext({viewport:{width:1280,height:860},acceptDownloads:true})).newPage(),errors=[],files=[];page.on('pageerror',e=>errors.push(e.message));
    const ready=()=>page.waitForFunction(()=>!document.querySelector('#play').disabled&&!document.querySelector('#fxApply').disabled,null,{timeout:30000});
    const set=(id,v)=>page.evaluate(([id,v])=>{const e=document.getElementById(id);if(e.disabled)throw Error(id+' is off');if(e.type==='checkbox')e.checked=v;else e.value=String(v);for(const t of ['input','change'])e.dispatchEvent(new Event(t,{bubbles:true}));},[id,v]),press=async id=>{await page.evaluate(id=>{const e=document.getElementById(id);if(e.disabled)throw Error(id+' is off');e.click();},id);await ready();};
    const state=()=>page.waitForFunction(()=>!document.querySelector('#export').disabled,null,{timeout:5000}).then(()=>'',()=>page.locator('#exportHint').textContent());
    await page.goto(url);await page.waitForSelector('#stage91');await page.setInputFiles('#files',f(n));await ready();
    await set('fxColorLook','warm-film');await press('fxColorApply');
    await set('fx48CurveChannel','master');await set('fx48Curve2',62);await set('fx48Vignette',50);await set('fx48Grain',15);if(most){await set('fx48Secondary',true);await set('fx48Hue',30);await set('fx48Shift',25);await set('fx48Skin',40);}await press('fx48Apply');
    await press('fx49Add');await set('fx49Sat',140);await press('fx49Apply');
    for(const profile of [large,'standard']){
     await set('exportProfile',profile);const off=await state();
     if(/recording format is unavailable/.test(off)||/exact rendering, which this browser does not have/.test(off)){without=off;continue;}
     assert.equal(off,'',n+' '+profile);const from=Date.now();await page.evaluate(()=>document.querySelector('#export').click());
     const end=await page.waitForFunction(()=>!document.querySelector('#result').hidden?'saved':/No file was saved|failed/i.test(document.querySelector('#status').textContent)?document.querySelector('#status').textContent:null,null,{timeout:120000}).then(x=>x.jsonValue(),async()=>'not finished after 120 s: '+await page.locator('#status').textContent());assert.equal(end,'saved',n+' '+profile);
     if(profile===large&&most)assert.match(await page.locator('#sizeNote99').textContent(),/Colour changes.*several times as long/);
     if(profile===large)assert.match(await page.locator('#result-details').textContent(),/fixed timestamps|frame by frame|exact/i,'not rendered exactly');
     const wait=page.waitForEvent('download');await page.evaluate(()=>document.querySelector('#download').click());const got=await wait,out=f(name+'-'+profile+'-'+n+'.'+got.suggestedFilename().split('.').pop());await got.saveAs(out);files.push(out);saved++;
     const v=JSON.parse(run('ffprobe',['-v','error','-count_frames','-select_streams','v','-show_entries','stream=codec_name,width,height,nb_read_frames','-of','json',out]).stdout).streams[0];
     console.log('INFO',name,n,profile,v.codec_name,v.width+' x '+v.height,v.nb_read_frames+' pictures in '+((Date.now()-from)/1000).toFixed(1)+' s');
     const part=profile===large?1:1.5*K;assert.deepEqual([v.width,v.height,Number(v.nb_read_frames)],[w/part,h/part,30]);
    }
    if(files.length===2){
     const psnr=(a,b)=>Number(String(run('ffmpeg',['-nostdin','-i',a,'-i',b,'-lavfi','[0:v]scale=320:-2,format=yuv420p[a];[1:v]scale=320:-2,format=yuv420p[b];[a][b]psnr','-f','null','-']).stderr).match(/average:([\d.]+)/)?.[1]);
     const db=psnr(...files),changed=psnr(files[0],f(n));console.log('INFO',name,n,label+' against 1280 px',db.toFixed(1),'dB, against the clip without colours',changed.toFixed(1),'dB');
     assert.ok(db>35,'other colours in '+label+': '+db);assert.ok(changed<30,'the colours are missing: '+changed);
    }
    // Sharpening looks at neighbours and says that it needs a smaller size.
    await set('exportProfile','uhd');if(!without&&!most)assert.equal(await state(),'','a Full HD clip has no more to give, so 4K saves Full HD');
    await set('fxSharpen',50);await press('fxEnhanceApply');await set('exportProfile','fullhd');if(!without)assert.match(await state(),/mask, background, sharpening.*1280 px/);
    assert.deepEqual(errors,[]);await page.context().close();
   }
   if(without)console.log('SKIP',name,'saved file:',without);else assert.equal(saved,4);
   console.log('PASS',name,'looks, curves and colour layers in '+label);
  }catch(e){failed++;console.log('FAIL',name,String(e.stack).slice(0,1500));}finally{await browser.close();}
 }
}finally{server.close();await rm(temp,{recursive:true,force:true});}
process.exitCode=failed?1:0;
