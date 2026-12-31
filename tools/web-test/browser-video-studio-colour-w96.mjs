// Advanced colours (colour ranges, texture, clarity, noise, warm colours): every
// family changes the preview, plays, survives closing the page, goes with a
// dissolve, and the saved file looks like the preview. Without exact rendering
// nothing is saved, and the reason names these colours.
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {selectedEngines} from './video-browser-engines.mjs';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const root=new URL('../../web/',import.meta.url),temp=await mkdtemp(join(tmpdir(),'colour-w96-')),f=n=>join(temp,n);let failed=0;
const run=(tool,args)=>{const r=spawnSync(tool,args,{timeout:30000,maxBuffer:64*1024*1024});assert.equal(r.status,0,String(r.error??r.stderr));return r;};
const ff=(...args)=>run('ffmpeg',['-nostdin','-loglevel','error','-y',...args]);
const server=createServer(async(q,r)=>{try{const n=new URL(q.url,'http://x').pathname.slice(1);if(!/^[a-z0-9.-]+$/i.test(n))throw 0;const b=await readFile(new URL(n,root));r.writeHead(200,{'content-type':n.endsWith('.html')?'text/html':n.endsWith('.css')?'text/css':'text/javascript'});r.end(b);}catch{r.writeHead(404).end();}});
// Four fields: blue, green, a warm skin-like colour, and grey with fine detail.
const FIELDS=['blue','green','warm','detail'];
const tags=['-color_primaries','bt709','-color_trc','bt709','-colorspace','bt709'];
try{
 ff('-f','lavfi','-i','color=c=0x3060b0:s=640x360:r=30:d=2','-f','lavfi','-i','sine=440:r=48000:d=2','-filter_complex',
  "[0]format=gbrp,geq=r='if(lt(Y,180),if(lt(X,320),48,52),if(lt(X,320),196,110+20*mod(floor(X/2)+floor(Y/2),2)))':g='if(lt(Y,180),if(lt(X,320),96,150),if(lt(X,320),140,110+20*mod(floor(X/2)+floor(Y/2),2)))':b='if(lt(Y,180),if(lt(X,320),176,70),if(lt(X,320),110,110+20*mod(floor(X/2)+floor(Y/2),2)))',scale=out_color_matrix=bt709,format=yuv420p,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709[v]",
  '-map','[v]','-map','1:a','-c:v','libx264','-crf','8','-bf','0',...tags,'-c:a','aac','-shortest',f('one.mp4'));
 ff('-f','lavfi','-i','color=c=0x806050:s=640x360:r=30:d=2','-f','lavfi','-i','sine=440:r=48000:d=2','-vf','format=yuv420p,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709','-c:v','libx264','-bf','0',...tags,'-c:a','aac','-shortest',f('two.mp4'));
 await new Promise((ok,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',ok);});
 const url='http://127.0.0.1:'+server.address().port+'/video-studio.html?studio=new';
 // Average colour of each field, and how strong its fine detail is.
 const fields=(source,w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;const g=c.getContext('2d',{willReadFrequently:true});g.drawImage(source,0,0,w,h);
  return [[0,0],[1,0],[0,1],[1,1]].map(([x,y])=>{const a=w>>3,b=h>>3,d=g.getImageData(x*(w>>1)+a,y*(h>>1)+b,w>>2,h>>2).data,s=[0,0,0],n=d.length/4;for(let i=0;i<d.length;i+=4)for(let k=0;k<3;k++)s[k]+=d[i+k]/n;let v=0;for(let i=0;i<d.length;i+=4)v+=Math.abs(d[i+1]-s[1])/n;return [...s,v];});};
 for(const [name,engine] of selectedEngines([['Chromium',chromium],['WebKit',webkit]])){
  let context;
  try{
   context=await engine.launchPersistentContext(f('profile-'+name),{headless:process.env.VIDEO_NATIVE_HEADED!=='1',viewport:{width:1280,height:860},acceptDownloads:true});
   const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.addInitScript('window.fields96='+fields);
   const ready=()=>page.waitForFunction(()=>!document.querySelector('#play').disabled&&!document.querySelector('#editor').disabled&&!document.querySelector('#preview').hidden,null,{timeout:30000});
   const pick=async i=>{await page.evaluate(i=>document.querySelectorAll('#clips li button')[i].click(),i);await page.waitForFunction(i=>document.querySelectorAll('#clips button')[i]?.getAttribute('aria-pressed')==='true',i);await ready();};
   const set=async(id,v)=>{await page.evaluate(([id,v])=>{const e=document.getElementById(id);if(e.disabled)throw Error(id+' is off');e.value=v;for(const t of ['input','change'])e.dispatchEvent(new Event(t,{bubbles:true}));},[id,String(v)]);await ready();};
   const seen=async()=>{await page.waitForTimeout(700);return page.evaluate(()=>{const c=document.querySelector('#preview');return window.fields96(c,c.width,c.height);});};
   await page.goto(url);await page.waitForSelector('#stage91');await page.setInputFiles('#files',[f('one.mp4'),f('two.mp4')]);await page.waitForFunction(()=>document.querySelectorAll('#clips li').length===2);await ready();
   await pick(0);const plain=await seen();
   // Each family alone: the field it is meant for changes, by a visible amount.
   for(const [label,field,least,steps] of [['blue range',0,8,[['advancedBand','blue'],['advancedHue',90],['advancedSaturation',-60]]],['green range',1,8,[['advancedBand','green'],['advancedSaturation',-80]]],['warm colours',2,1.5,[['skinGlow',100],['skinSaturation',100]]],['texture',3,.8,[['texture',100]]],['clarity',3,.3,[['clarity',100]]],['noise reduction',3,.5,[['noiseReduction',100]]]]){
    for(const [id,v] of steps)await set(id,v);const now=await seen(),by=now.map((x,i)=>Math.max(...x.map((v,k)=>Math.abs(v-plain[i][k]))));
    console.log('INFO',name,label,'changes',FIELDS.map((x,i)=>x+' '+by[i].toFixed(1)).join(', '));assert.ok(by[field]>=least,label+' changed '+FIELDS[field]+' by only '+by[field].toFixed(2));
    await page.evaluate(()=>document.querySelector('#resetAdvanced').click());await ready();
   }
   assert.ok((await seen()).every((x,i)=>x.every((v,k)=>Math.abs(v-plain[i][k])<1)),'reset gives the old picture back');
   for(const [id,v] of [['advancedBand','blue'],['advancedHue',90],['advancedSaturation',-60],['advancedBand','green'],['advancedSaturation',-80],['skinGlow',100],['texture',100]])await set(id,v);
   await pick(1);await page.evaluate(()=>{document.querySelector('#visualDissolve').value='0.4';document.querySelector('#visualEffectsApply').click();});await ready();
   // Closed and opened again: the colours are still there.
   await page.waitForTimeout(1500);await page.reload();await page.locator('#continueOpen90').waitFor({state:'visible'});await page.evaluate(()=>document.querySelector('#continueOpen90').click());await page.waitForFunction(()=>document.querySelectorAll('#clips li').length===2);await ready();
   await pick(0);const still=await seen();assert.ok(Math.abs(still[0][2]-plain[0][2])>8&&Math.abs(still[1][1]-plain[1][1])>5,'the colours are gone after reopening');
   // Playing shows them too, and the picture goes on.
   await page.evaluate(()=>document.querySelector('#play').click());await page.waitForFunction(()=>document.querySelector('#player').currentTime>.5,null,{timeout:15000});
   const playing=await page.evaluate(()=>{const c=document.querySelector('#preview');return {paused:document.querySelector('#player').paused,fields:window.fields96(c,c.width,c.height)};});assert.equal(playing.paused,false,'it stopped by itself');
   for(const i of [0,1,2])assert.ok(Math.max(...[0,1,2].map(k=>Math.abs(playing.fields[i][k]-still[i][k])))<3,'playing shows another '+FIELDS[i]+': '+playing.fields[i]+' '+still[i]);
   await page.evaluate(()=>{if(!document.querySelector('#player').paused)document.querySelector('#play').click();});await ready();
   const off=await page.waitForFunction(()=>!document.querySelector('#export').disabled,null,{timeout:15000}).then(()=>'',()=>page.locator('#exportHint').textContent());
   if(/recording format is unavailable/.test(off))console.log('SKIP',name,'saved file: recording unavailable');
   else{
    if(off)throw Error('Export is off: '+off);
    await page.evaluate(()=>document.querySelector('#export').click());await page.waitForFunction(()=>!document.querySelector('#result').hidden,null,{timeout:120000});
    assert.match(await page.locator('#result-details').textContent(),/fixed timestamps|frame by frame|exact/i,'not rendered exactly');
    // In this browser's own player, as the preview is.
    const played=await page.evaluate(async()=>{
     const v=document.createElement('video');v.muted=v.playsInline=true;v.style.cssText='position:fixed;left:0;top:0;width:160px;height:90px;z-index:2147483647';document.body.append(v);
     const once=type=>new Promise((ok,no)=>{const t=setTimeout(()=>no(Error('saved file: no '+type+' in 15 s')),15000);v.addEventListener(type,()=>{clearTimeout(t);ok();},{once:true});});
     try{const open=once('loadeddata');v.src=document.querySelector('#download').href;v.load();await open;const there=once('seeked');v.currentTime=.5;await there;await new Promise(r=>setTimeout(r,300));return {size:[v.videoWidth,v.videoHeight],fields:window.fields96(v,v.videoWidth,v.videoHeight)};}
     finally{v.removeAttribute('src');v.load();v.remove();}
    });
    for(const i of [0,1,2,3]){const gap=Math.max(...[0,1,2].map(k=>Math.abs(played.fields[i][k]-still[i][k])));console.log('INFO',name,FIELDS[i],'preview',still[i].map(v=>v.toFixed(0)).join(' '),'file',played.fields[i].map(v=>v.toFixed(0)).join(' '));assert.ok(gap<=5,FIELDS[i]+' was saved in another colour, by '+gap.toFixed(1));}
    const event=page.waitForEvent('download');await page.evaluate(()=>document.querySelector('#download').click());const saved=f(name+'.'+(await event).suggestedFilename().split('.').pop());await (await event).saveAs(saved);
    const info=JSON.parse(run('ffprobe',['-v','error','-count_frames','-show_streams','-show_format','-of','json',saved]).stdout),video=info.streams.find(s=>s.codec_type==='video');
    console.log('INFO',name,'file',played.size.join('x'),info.format.duration+' s',video.nb_read_frames+' pictures');assert.ok(Math.abs(Number(info.format.duration)-4)<.12,'length '+info.format.duration);assert.ok(Math.abs(video.nb_read_frames-120)<=1,'pictures '+video.nb_read_frames);assert.ok(info.streams.some(s=>s.codec_type==='audio'),'no sound');
   }
   // A browser that cannot render exactly must not record these in real time.
   const old=await context.newPage();await old.addInitScript(()=>{delete window.VideoEncoder;});await old.goto(url);await old.waitForSelector('#stage91');await old.setInputFiles('#files',f('two.mp4'));await old.waitForFunction(()=>!document.querySelector('#play').disabled);
   await old.evaluate(()=>{const e=document.querySelector('#texture');e.value='40';for(const t of ['input','change'])e.dispatchEvent(new Event(t,{bubbles:true}));});await old.waitForTimeout(400);
   if(name==='Chromium'||!off){assert.equal(await old.locator('#export').isDisabled(),true);assert.match(await old.locator('#exportHint').textContent(),/Advanced colours need exact rendering/);}
   assert.deepEqual(errors,[]);console.log('PASS',name,'advanced colours in preview, playback, a reopened project and the saved file');
  }catch(e){failed++;console.log('FAIL',name,e.stack);}finally{await context?.close();}
 }
}finally{server.close();await rm(temp,{recursive:true,force:true});}
process.exitCode=failed?1:0;
