// Light sliders together with a changed speed, a dissolve and added sound, in a
// project that was closed and opened again: the file has to look like the
// preview, last as long and carry sound. Without exact rendering nothing is
// saved, and the reason speaks of light.
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {selectedEngines} from './video-browser-engines.mjs';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const root=new URL('../../web/',import.meta.url),temp=await mkdtemp(join(tmpdir(),'light-w95-')),f=n=>join(temp,n);let failed=0;
const run=(tool,args)=>{const r=spawnSync(tool,args,{timeout:30000,maxBuffer:64*1024*1024});assert.equal(r.status,0,String(r.error??r.stderr));return r;};
const ff=(...args)=>run('ffmpeg',['-nostdin','-loglevel','error','-y',...args]).stdout;
const server=createServer(async(q,r)=>{try{const n=new URL(q.url,'http://x').pathname.slice(1);if(!/^[a-z0-9.-]+$/i.test(n))throw 0;const b=await readFile(new URL(n,root));r.writeHead(200,{'content-type':n.endsWith('.html')?'text/html':n.endsWith('.css')?'text/css':'text/javascript'});r.end(b);}catch{r.writeHead(404).end();}});
try{
 for(const [n,c] of [['one.mp4','0x506c84'],['two.mp4','0x8a7460']])ff('-f','lavfi','-i','color=c='+c+':s=640x360:r=30:d=2','-f','lavfi','-i','sine=440:d=2','-vf','format=yuv420p,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709','-c:v','libx264','-bf','0','-color_primaries','bt709','-color_trc','bt709','-colorspace','bt709','-c:a','aac','-shortest',f(n));
 ff('-f','lavfi','-i','sine=990:d=2',f('music.wav'));ff('-f','lavfi','-i','testsrc=s=160x90:r=30:d=66','-f','lavfi','-i','sine=440:d=66','-c:v','libx264','-preset','ultrafast','-bf','0','-pix_fmt','yuv420p','-c:a','aac','-shortest',f('long.mp4'));
 for(const [n,size] of [['wide4k.mp4','3840x2160'],['tall4k.mp4','2160x3840']])ff('-f','lavfi','-i','testsrc2=s='+size+':r=30:d=1','-f','lavfi','-i','sine=440:d=1','-c:v','libx264','-preset','ultrafast','-g','15','-pix_fmt','yuv420p','-c:a','aac','-shortest',f(n));
 await new Promise((ok,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',ok);});
 const url='http://127.0.0.1:'+server.address().port+'/video-studio.html?studio=new';
 for(const [name,engine] of selectedEngines([['Chromium',chromium],['WebKit',webkit]])){
  let context;
  try{
   // A normal profile: in a private window Safari keeps no videos.
   context=await engine.launchPersistentContext(f('profile-'+name),{headless:process.env.VIDEO_NATIVE_HEADED!=='1',viewport:{width:1280,height:860},acceptDownloads:true});
   const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
   const ready=()=>page.waitForFunction(()=>!document.querySelector('#play').disabled&&!document.querySelector('#editor').disabled,null,{timeout:30000});
   const pick=async i=>{await page.evaluate(i=>document.querySelectorAll('#clips li button')[i].click(),i);await page.waitForFunction(i=>document.querySelectorAll('#clips button')[i]?.getAttribute('aria-pressed')==='true',i);await ready();};
   const set=(id,v)=>page.evaluate(([id,v])=>{const e=document.getElementById(id);if(e.disabled)throw Error(id+' is off');e.value=v;for(const t of ['input','change'])e.dispatchEvent(new Event(t,{bubbles:true}));},[id,String(v)]);
   // Past the dissolve, at rest: the average colour people see.
   const shown=async i=>{await pick(i);await set('seek',1.5);await page.waitForFunction(()=>!document.querySelector('#player').seeking);await page.waitForTimeout(900);return page.evaluate(()=>{const c=document.querySelector('#preview'),d=c.getContext('2d').getImageData(c.width>>2,c.height>>2,c.width>>1,c.height>>1).data,s=[0,0,0];for(let k=0;k<d.length;k+=4)for(let q=0;q<3;q++)s[q]+=d[k+q];return s.map(v=>v/(d.length/4));});};
   await page.goto(url);await page.waitForSelector('#stage91');await page.setInputFiles('#files',[f('one.mp4'),f('two.mp4')]);await page.waitForFunction(()=>document.querySelectorAll('#clips li').length===2);await ready();
   await pick(0);const plain=await shown(0);await set('exposure',35);await set('shadows',30);await set('clipSpeed',2);await ready();
   await pick(1);await set('warmth',50);await page.evaluate(()=>{document.querySelector('#visualDissolve').value='0.4';document.querySelector('#visualEffectsApply').click();});await ready();
   await page.setInputFiles('#audioFiles',f('music.wav'));await page.waitForFunction(()=>/music/.test(document.querySelector('#audioPanel')?.textContent??document.body.textContent));await ready();
   // Closed and opened again: the light is still there.
   await page.waitForFunction(()=>/saved/i.test(document.querySelector('#autosaveStatus90, #autosaveState90, #draftStatus')?.textContent??''),null,{timeout:15000}).catch(()=>{});await page.waitForTimeout(1500);
   await page.reload();await page.locator('#continueOpen90').waitFor({state:'visible'});await page.evaluate(()=>document.querySelector('#continueOpen90').click());await page.waitForFunction(()=>document.querySelectorAll('#clips li').length===2);await ready();
   const seen=[await shown(0),await shown(1)];assert.deepEqual(await page.evaluate(()=>['warmth','visualDissolve'].map(id=>Number(document.getElementById(id).value))),[50,.4],'the reopened project');
   assert.ok(seen[0][1]-plain[1]>12,'the light slider changed nothing after reopening: '+plain+' '+seen[0]);
   const off=await page.waitForFunction(()=>!document.querySelector('#export').disabled,null,{timeout:15000}).then(()=>'',()=>page.locator('#exportHint').textContent());
   if(/recording format is unavailable/.test(off))console.log('SKIP',name,'saved file: recording unavailable');
   else{
    if(off)throw Error('Export is off: '+off);
    await page.evaluate(()=>document.querySelector('#export').click());await page.waitForFunction(()=>!document.querySelector('#result').hidden,null,{timeout:120000});
    assert.match(await page.locator('#result-details').textContent(),/fixed timestamps|frame by frame|exact/i,'not rendered exactly');
    // The saved file in this browser's own player, as the preview is: a Mac shows
    // both a little brighter than the plain values in the file.
    const played=await page.evaluate(async times=>{
     const v=document.createElement('video');v.muted=v.playsInline=true;v.style.cssText='position:fixed;left:0;top:0;width:160px;height:90px;z-index:2147483647';document.body.append(v);
     const once=type=>new Promise((ok,no)=>{const t=setTimeout(()=>no(Error('saved file: no '+type+' in 15 s')),15000);v.addEventListener(type,()=>{clearTimeout(t);ok();},{once:true});});
     try{
      const open=once('loadeddata');v.src=document.querySelector('#download').href;v.load();await open;const out=[];
      for(const at of times){const there=once('seeked');v.currentTime=at;await there;await new Promise(r=>setTimeout(r,300));
       const c=document.createElement('canvas');c.width=v.videoWidth;c.height=v.videoHeight;const g=c.getContext('2d');g.drawImage(v,0,0);const d=g.getImageData(c.width>>2,c.height>>2,c.width>>1,c.height>>1).data,sum=[0,0,0];for(let k=0;k<d.length;k+=4)for(let q=0;q<3;q++)sum[q]+=d[k+q];out.push(sum.map(x=>x/(d.length/4)));}
      return out;
     }finally{v.removeAttribute('src');v.load();v.remove();}
    },[.5,2.5]);
    const event=page.waitForEvent('download');await page.evaluate(()=>document.querySelector('#download').click());const saved=f(name+'.'+(await event).suggestedFilename().split('.').pop());await (await event).saveAs(saved);
    const info=JSON.parse(run('ffprobe',['-v','error','-show_streams','-show_format','-of','json',saved]).stdout);assert.ok(Math.abs(Number(info.format.duration)-3)<.12,'length '+info.format.duration);
    // One second of the first clip at double speed, then two of the second.
    for(const i of [0,1]){const gap=Math.max(...played[i].map((v,c)=>Math.abs(v-seen[i][c])));console.log('INFO',name,'clip',i+1,'preview',seen[i].map(Math.round).join(' '),'file',played[i].map(Math.round).join(' '));assert.ok(gap<=5,'clip '+(i+1)+' was saved in another colour, by '+gap.toFixed(1));}
    for(const hz of [990,440]){const out=String(run('ffmpeg',['-nostdin','-i',saved,'-af','bandpass=f='+hz+':width_type=h:w=40,volumedetect','-vn','-f','null','-']).stderr),db=Number(out.match(/mean_volume: ([-\d.]+)/)?.[1]);console.log('INFO',name,hz,'Hz',db,'dB');assert.ok(db>-45,hz+' Hz is missing: '+db);}
   }
   // A browser that cannot render exactly must not record light in real time.
   const old=await context.newPage();await old.addInitScript(()=>{delete window.VideoEncoder;});await old.goto(url);await old.waitForSelector('#stage91');await old.setInputFiles('#files',f('one.mp4'));await old.waitForFunction(()=>!document.querySelector('#play').disabled);
   await old.evaluate(()=>{const e=document.querySelector('#tint');e.value='20';for(const t of ['input','change'])e.dispatchEvent(new Event(t,{bubbles:true}));});await old.waitForTimeout(400);
   if(name==='Chromium'||!off){assert.equal(await old.locator('#export').isDisabled(),true);assert.match(await old.locator('#exportHint').textContent(),/Light changes need exact rendering/);}
   // Over 60 seconds the reason is light, with and without Long export.
   if(!off){
    const long=await context.newPage();await long.goto(url);await long.waitForSelector('#stage91');await long.setInputFiles('#files',f('long.mp4'));await long.waitForFunction(()=>!document.querySelector('#play').disabled);
    const put=(id,v)=>long.evaluate(([id,v])=>{const e=document.getElementById(id);e.value=v;for(const t of ['input','change'])e.dispatchEvent(new Event(t,{bubbles:true}));},[id,v]);await put('tint','20');
    for(const way of ['auto',await long.evaluate(()=>[...document.querySelector('#exportEngine52').options].find(o=>/long/i.test(o.textContent)).value)]){if(way!=='auto')await put('exportEngine52',way);await long.waitForTimeout(400);assert.equal(await long.locator('#export').isDisabled(),true);const why=await long.locator('#exportHint').textContent();assert.match(why,/Light changes can be saved in projects of up to 60 seconds/,way);assert.doesNotMatch(why,/Long export/);}
   }
   // What the size and 60 FPS cannot add is said, and goes when it no longer holds.
   if(!off){
    const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto(url);await page.waitForSelector('#stage91');await page.setInputFiles('#files',f('one.mp4'));await page.waitForFunction(()=>!document.querySelector('#play').disabled&&!document.querySelector('#editor').disabled);
    const put=(id,v)=>page.evaluate(([id,v])=>{const e=document.getElementById(id);e.value=v;for(const t of ['input','change'])e.dispatchEvent(new Event(t,{bubbles:true}));},[id,v]);
    const says=want=>page.waitForFunction(w=>{const e=document.querySelector('#sizeNote99');return w?!e.hidden&&new RegExp(w).test(e.textContent):e.hidden;},want,{timeout:8000}).catch(async()=>{throw Error('note, wanted '+want+': '+await page.locator('#sizeNote99').textContent()+' / '+await page.locator('#exportHint').textContent());});
    await put('exposure','20');await says('');await put('exportProfile','uhd');await says('640 × 360, not 4K');await put('exportProfile','standard');await says('');
    await put('exportFPS51','60');await says('about 30 different pictures a second');await put('exportFPS51','30');await says('');await page.close();
   }
   // A light change is saved in the full 4K size, wide and tall, with every
   // picture. Its colours are those of the 1280 px file.
   if(!off)for(const [n,w,h] of [['wide4k.mp4',3840,2160],['tall4k.mp4',2160,3840]]){
    const big=await context.newPage();big.on('pageerror',e=>errors.push(e.message));await big.goto(url);await big.waitForSelector('#stage91');await big.setInputFiles('#files',f(n));await big.waitForFunction(()=>!document.querySelector('#play').disabled&&!document.querySelector('#editor').disabled,null,{timeout:30000});
    const put=(id,v)=>big.evaluate(([id,v])=>{const e=document.getElementById(id);e.value=v;for(const t of ['input','change'])e.dispatchEvent(new Event(t,{bubbles:true}));},[id,v]);await put('exposure','20');const files=[];
    for(const profile of ['uhd','standard']){
     await put('exportProfile',profile);await big.waitForFunction(()=>!document.querySelector('#export').disabled,null,{timeout:15000}).catch(async()=>{throw Error(n+' '+profile+': '+await big.locator('#exportHint').textContent());});
     if(profile==='uhd')assert.match(await big.locator('#sizeNote99').textContent(),/several times as long/);
     await big.evaluate(()=>{const e=document.querySelector('#exportLeft99');window.left=[];window.leftWatch?.disconnect();window.leftWatch=new MutationObserver(()=>{if(!e.hidden&&e.textContent)window.left.push(e.textContent);});window.leftWatch.observe(e,{childList:true,attributes:true});});
     const from=Date.now();await big.evaluate(()=>document.querySelector('#export').click());
     const end=await big.waitForFunction(()=>!document.querySelector('#result').hidden?'saved':/No file was saved|failed/i.test(document.querySelector('#status').textContent)?document.querySelector('#status').textContent:null,null,{timeout:120000}).then(x=>x.jsonValue());assert.equal(end,'saved',n+' '+profile);
     const wait=big.waitForEvent('download');await big.evaluate(()=>document.querySelector('#download').click());const got=await wait,out=f(name+'-'+profile+'-'+n+'.'+got.suggestedFilename().split('.').pop());await got.saveAs(out);
     const v=JSON.parse(run('ffprobe',['-v','error','-count_frames','-select_streams','v','-show_entries','stream=codec_name,width,height,nb_read_frames','-of','json',out]).stdout).streams[0];
     console.log('INFO',name,n,profile,v.codec_name,v.width+' x '+v.height,v.nb_read_frames+' pictures in '+((Date.now()-from)/1000).toFixed(1)+' s');
     const left=await big.evaluate(()=>[...new Set(window.left)]);console.log('INFO',name,n,profile,'said while saving:',left.join(', ')||'nothing');if(Date.now()-from>25000)assert.ok(left.length&&left.every(x=>/minutes? left$/.test(x)),'time left: '+left);
     const cut=profile==='uhd'?1:3;assert.deepEqual([v.width,v.height],[w/cut,h/cut],'size');assert.equal(Number(v.nb_read_frames),30,'pictures');files.push(out);
    }
    const db=Number(String(run('ffmpeg',['-nostdin','-i',files[0],'-i',files[1],'-lavfi','[0:v]scale=480:-2,format=yuv420p[a];[1:v]scale=480:-2,format=yuv420p[b];[a][b]psnr','-f','null','-']).stderr).match(/average:([\d.]+)/)?.[1]);console.log('INFO',name,n,'4K against 1280 px',db,'dB');assert.ok(db>35,'other colours at 4K: '+db);await big.close();
   }
   assert.deepEqual(errors,[]);console.log('PASS',name,'light with speed, dissolve, sound and a reopened project');
  }catch(e){failed++;console.log('FAIL',name,e.stack);}finally{await context?.close();}
 }
}finally{server.close();await rm(temp,{recursive:true,force:true});}
process.exitCode=failed?1:0;
