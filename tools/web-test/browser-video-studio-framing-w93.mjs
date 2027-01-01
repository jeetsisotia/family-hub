// W93: every shape and framing mode looks the same in the preview and in the
// saved file, and an old project opens unchanged.
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {selectedEngines} from './video-browser-engines.mjs';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const web=new URL('../../web/',import.meta.url),temp=await mkdtemp(join(tmpdir(),'sarah-framing-')),clip=join(temp,'clip.mp4'),hdr=join(temp,'hdr.mp4'),steps=join(temp,'steps.mp4'),dark=join(temp,'dark.mp4');
const run=(c,a)=>{const r=spawnSync(c,a,{timeout:30000,maxBuffer:64*1024*1024});if(r.error||r.status!==0)throw Error(c+': '+(r.error??r.stderr));return r.stdout;};
const server=createServer(async(req,res)=>{const name=req.url.slice(1).split('?')[0];if(!/^video-[\w-]+\.(html|css|mjs)$/.test(name)){res.writeHead(404).end();return;}
 try{const body=await readFile(new URL(name,web));res.writeHead(200,{'Content-Type':name.endsWith('.html')?'text/html':name.endsWith('.css')?'text/css':'text/javascript'});res.end(body);}catch{res.writeHead(404).end();}});
// Colour squares in a landscape picture: every crop shows different ones.
const GRID=[4,4],preview=()=>{const c=document.querySelector('#preview'),t=document.createElement('canvas');t.width=t.height=32;const g=t.getContext('2d');g.imageSmoothingQuality='high';g.drawImage(c,0,0,32,32);return {size:[c.width,c.height],pixels:[...g.getImageData(0,0,32,32).data].filter((_,i)=>i%4!==3)};};
// One half per matrix case: together they came close to the limit of a case. Without an argument both run.
const half=process.argv[2]??'';assert.ok(['','--shapes','--rest'].includes(half),'unknown half');
let failed=0;
try{
 run('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i','testsrc2=s=640x360:r=30:d=2','-f','lavfi','-i','sine=440:r=48000:d=2','-vf','tpad=stop_mode=clone,select=eq(n\\,0),loop=59:1:0,setpts=N/30/TB','-frames:v','60','-c:v','libx264','-crf','12','-pix_fmt','yuv420p','-c:a','aac','-shortest','-movflags','+faststart',clip]);
 run('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i','color=black:s=640x360:r=30:d=2','-vf',"geq=lum='40+mod(N*24,192)':cb=128:cr=128",'-c:v','libx264','-crf','10','-pix_fmt','yuv420p',steps]);
 run('ffmpeg',['-nostdin','-loglevel','error','-y','-i',clip,'-t','1','-vf','setparams=color_primaries=bt2020:color_trc=arib-std-b67:colorspace=bt2020nc','-c:v','libx264','-pix_fmt','yuv420p','-color_primaries','bt2020','-color_trc','arib-std-b67','-colorspace','bt2020nc','-movflags','+write_colr','-c:a','copy',hdr]);
 run('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i','color=black:s=640x360:r=30:d=2','-c:v','libx264','-pix_fmt','yuv420p',dark]);
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const origin='http://127.0.0.1:'+server.address().port;
 for(const [name,engine] of selectedEngines([['Chromium',chromium],['WebKit',webkit]])){
  const browser=await engine.launch({headless:process.env.VIDEO_NATIVE_HEADED!=='1'});
  try{
   const page=await browser.newPage({viewport:{width:390,height:844},acceptDownloads:true}),errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.goto(origin+'/video-studio.html?studio=current');await page.locator('#files').setInputFiles(clip);
   const ready=()=>page.waitForFunction(()=>!document.querySelector('#editor').disabled&&!document.querySelector('#projectAspect').disabled&&!document.querySelector('#preview').hidden);await ready();
   const choose=async(id,value)=>{await page.locator('#'+id).evaluate((e,v)=>{e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));},value);await ready();await page.waitForTimeout(250);};
   if(half!=='--rest'){
   assert.equal(await page.locator('#framingMode93').inputValue(),'fit');
   const seen=new Map();
   for(const [aspect,mode,turn] of [['9:16','fit'],['9:16','fill'],['9:16','blur'],['9:16','crop'],['1:1','fill'],['4:5','blur'],['3:2','crop'],['9:16','color'],['4:5','gradient'],['9:16','fit','turnRight93'],['1:1','blur','flipAcross93'],['source','fit','flipDown93']]){
     if(aspect==='3:2'){await page.locator('#customWidth93').fill('3');await page.locator('#customHeight93').fill('2');await page.locator('#customShape93').click();await ready();assert.equal(await page.locator('#projectAspect').inputValue(),'3:2');}
     else await choose('projectAspect',aspect);
     await choose('framingMode93',mode);if(mode==='fill'||mode==='crop'){await choose('framingX93','80');await choose('framingY93','20');}if(mode==='crop')await choose('framingZoom93','200');
     if(mode==='color')await choose('backColor130','#20c060');if(mode==='gradient'){await page.locator('#editor details:has(#backTiles130)').evaluateAll(all=>all.forEach(e=>{e.open=true;}));await page.locator('#backTiles130 [aria-label=Sunset]').click();await ready();await page.waitForTimeout(300);assert.equal(await page.locator('#backTiles130 [aria-label=Sunset]').getAttribute('aria-pressed'),'true');}
     if(turn){const before=await page.evaluate(preview);await page.locator('#editor details:has(#'+turn+')').evaluateAll(all=>all.forEach(e=>{e.open=true;}));await page.locator('#'+turn).click();await ready();await page.waitForTimeout(400);assert.ok((await page.evaluate(preview)).pixels.some((v,i)=>Math.abs(v-before.pixels[i])>40),turn+' changes the picture');}
     const shown=await page.evaluate(preview),[w,h]=aspect==='source'?[9,16]:aspect.split(':').map(Number);assert.ok(Math.abs(shown.size[0]/shown.size[1]-w/h)<.02,'preview shape '+shown.size);
     for(const [k,old] of seen)if(k.startsWith(aspect)&&!turn)assert.ok(old.some((v,i)=>Math.abs(v-shown.pixels[i])>40),mode+' looks like '+k);seen.set(aspect+' '+mode,shown.pixels);
     // The chosen colours stand above and below the picture, unchanged by the clip's own colours.
     if(mode==='color'||mode==='gradient'){const at=y=>shown.pixels.slice((y*32+16)*3,(y*32+16)*3+3),near=(a,b)=>assert.ok(a.every((v,i)=>Math.abs(v-b[i])<14),mode+' '+a+' should be '+b);near(at(0),mode==='color'?[32,192,96]:[255,126,95]);near(at(31),mode==='color'?[32,192,96]:[106,48,147]);
      if(mode==='color'){await choose('brightness','40');near((await page.evaluate(preview)).pixels.slice(48,51),[32,192,96]);await choose('brightness','0');}}
     if(!await page.locator('#export').isEnabled()){console.log('SKIP',name,aspect,mode,'recording unavailable');continue;}
     await page.locator('#export').click();await page.waitForFunction(()=>document.querySelector('#export-panel').hidden&&!document.querySelector('#download').closest('[hidden]'),null,{timeout:60000});
     const [d]=await Promise.all([page.waitForEvent('download'),page.locator('#download').click()]),file=join(temp,name+mode+w+(turn??'')+'.bin');await d.saveAs(file);
     const saved=[...run('ffmpeg',['-nostdin','-loglevel','error','-ss','1','-i',file,'-frames:v','1','-vf','scale=32:32:flags=area,format=rgb24','-f','rawvideo','-'])];
     const gap=saved.reduce((n,v,i)=>n+Math.abs(v-shown.pixels[i]),0)/saved.length;console.log('INFO',name,aspect,mode,turn??'','average difference',gap.toFixed(1),'of 255');assert.ok(gap<14,aspect+' '+mode+' preview and file differ by '+gap.toFixed(1));
   }
   // A small video in a larger project: Fit leaves it small, enlarging takes it
   // to the edges, and the saved file shows what the preview showed.
   {const small=await browser.newPage({viewport:{width:390,height:844},acceptDownloads:true}),tiny=join(temp,'tiny.mp4');
    run('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i','color=white:s=160x90:r=30:d=2','-c:v','libx264','-pix_fmt','yuv420p',tiny]);
    const rest=()=>small.waitForFunction(()=>!document.querySelector('#editor').disabled&&!document.querySelector('#projectAspect').disabled&&!document.querySelector('#preview').hidden&&!document.querySelector('#play').disabled);
    await small.goto(origin+'/video-studio.html?studio=current');await small.locator('#files').setInputFiles([clip,tiny]);await small.waitForFunction(()=>document.querySelectorAll('#clips li').length===2);await rest();await small.evaluate(()=>document.querySelectorAll('#clips li button')[1].click());await small.waitForFunction(()=>document.querySelectorAll('#clips li button')[1].getAttribute('aria-pressed')==='true');await rest();
    const lit=pixels=>pixels.filter((v,i)=>i%3===0&&v>128).length/1024;
    assert.equal(await small.locator('#framingMode93').inputValue(),'enlarge','a small video fills the frame when it is added');assert.equal(await small.locator('#autoEditAnalyze').isEnabled(),true,'Auto Edit stays available');
    for(const [mode,least,most] of [['fit',.03,.1],['enlarge',.99,1]]){
     await small.locator('#framingMode93').evaluate((e,v)=>{e.value=v;e.dispatchEvent(new Event('change',{bubbles:true}));},mode);await rest();await small.waitForTimeout(600);
     const share=lit((await small.evaluate(preview)).pixels);console.log('INFO',name,'small video',mode,'covers',share.toFixed(3),'of the preview');assert.ok(share>=least&&share<=most,mode+' covers '+share);
     if(!await small.locator('#export').isEnabled()){console.log('SKIP',name,'small video',mode,'recording unavailable');continue;}
     await small.waitForTimeout(300);const warned=await small.locator('#formatNote98').isVisible();
     await small.locator('#export').click();await small.waitForFunction(()=>document.querySelector('#export-panel').hidden&&!document.querySelector('#download').closest('[hidden]'),null,{timeout:60000});
     const [d]=await Promise.all([small.waitForEvent('download'),small.locator('#download').click()]),file=join(temp,name+'small'+mode+'.bin');await d.saveAs(file);
     // The note before saving tells the truth about the file that comes out.
     const kinds=String(run('ffprobe',['-v','error','-show_entries','stream=codec_name','-of','csv=p=0',file])).trim().split(/\s+/).sort().join();console.log('INFO',name,'warned',warned,'saved',kinds);assert.equal(warned,kinds!=='aac,h264');
     const saved=lit([...run('ffmpeg',['-nostdin','-loglevel','error','-ss','3','-i',file,'-frames:v','1','-vf','scale=32:32:flags=area,format=rgb24','-f','rawvideo','-'])]);console.log('INFO',name,'small video',mode,'covers',saved.toFixed(3),'of the file');assert.ok(Math.abs(saved-share)<=.03,mode+': file '+saved+', preview '+share);
    }
    await small.close();}
   assert.equal(await page.locator('#hdrNote93').isHidden(),true,'a normal clip has no HDR note');await page.locator('#files').setInputFiles(hdr);await page.waitForFunction(()=>/hdr\.mp4 is an HDR video/.test(document.querySelector('#hdrNote93').textContent)&&!document.querySelector('#hdrNote93').hidden);
   // Moving footage recorded live: the soft surround belongs to the same picture
   // as the middle. Every picture has its own brightness, 24 steps apart.
   const live=await browser.newPage({viewport:{width:390,height:844},acceptDownloads:true});await live.goto(origin+'/video-studio.html?studio=current');await live.locator('#files').setInputFiles(steps);await live.waitForFunction(()=>!document.querySelector('#editor').disabled&&!document.querySelector('#projectAspect').disabled);
   for(const [id,value] of [['projectAspect','9:16'],['framingMode93','blur']]){await live.locator('#'+id).evaluate((e,v)=>{e.value=v;e.dispatchEvent(new Event('change',{bubbles:true}));},value);await live.waitForFunction(()=>!document.querySelector('#editor').disabled&&!document.querySelector('#projectAspect').disabled);}
   if(await live.locator('#export').isEnabled()){
    await live.locator('#export').click();await live.waitForFunction(()=>document.querySelector('#export-panel').hidden,null,{timeout:60000});
    const [d]=await Promise.all([live.waitForEvent('download'),live.locator('#download').click()]),file=join(temp,name+'steps.bin');await d.saveAs(file);
    const raw=run('ffmpeg',['-nostdin','-loglevel','error','-i',file,'-vf','scale=16:32:flags=area,format=gray','-fps_mode','passthrough','-f','rawvideo','-']),late=[];let seen=0;
    for(let i=0;i+512<=raw.length;i+=512){const middle=raw[i+16*16+8],around=raw[i+16*3+8];seen++;if(Math.abs(around-middle*.65)>9)late.push([i/512,middle,around]);}
    console.log('INFO',name,'surround compared in',seen,'pictures,',late.length,'wrong');assert.ok(seen>20);assert.deepEqual(late.slice(0,5),[]);
   }else console.log('SKIP',name,'live surround: recording unavailable');
   await live.close();
   }
   if(half!=='--shapes'){
   // Paused inside a dissolve, the preview shows it for every kind of clip.
   const mix=await browser.newPage({viewport:{width:390,height:844},acceptDownloads:true});mix.on('pageerror',e=>errors.push(e.message));await mix.goto(origin+'/video-studio.html?studio=current');
   const still=()=>mix.waitForFunction(()=>!document.querySelector('#editor').disabled&&!document.querySelector('#projectAspect').disabled&&!document.querySelector('#play').disabled);
   for(const [i,f] of [dark,clip].entries()){await mix.locator('#files').setInputFiles(f);await mix.waitForFunction(n=>document.querySelectorAll('#clips li').length===n,i+1);await still();}
   const put=async(id,value)=>{await mix.locator('#'+id).evaluate((e,v)=>{e.value=v;for(const t of ['input','change'])e.dispatchEvent(new Event(t,{bubbles:true}));},value);await still();},press=async id=>{await mix.locator('#'+id).evaluate(e=>e.click());await still();};
   await mix.locator('#clips button').nth(1).click();await still();await put('projectAspect','9:16');await put('visualDissolve','0.5');await press('visualEffectsApply');
   // Safari can keep the old picture after a jump; the page looks after 0.6 s and
   // fetches the right one (jump-w94 holds it to that). So a picture that has not
   // changed at all is looked at again, for 2.5 s at most.
   const at=async time=>{const old=(await mix.evaluate(preview)).pixels.join();await mix.locator('#seek').evaluate((e,v)=>{e.value=v;for(const t of ['input','change'])e.dispatchEvent(new Event(t,{bubbles:true}));},String(time));const from=Date.now();for(;;){await mix.waitForTimeout(400);await still();const now=(await mix.evaluate(preview)).pixels,ms=Date.now()-from;if(now.join()!==old||ms>2500){if(ms>900)console.log('INFO',name,'the picture at',time,'s took',ms,'ms');return now;}}};
   const level=p=>p.reduce((n,v)=>n+v,0)/p.length;
   for(const [kind,set] of [['fit',async()=>{}],['blur',()=>put('framingMode93','blur')],['turned',async()=>{await put('framingMode93','fit');await press('turnRight93');}],['flipped',async()=>{await press('turnLeft93');await press('flipAcross93');}],['background',async()=>{await press('flipAcross93');await put('fxMask','rect');await put('fxBackground','blur');await press('fxApply');}]]){
    await set();const early=level(await at(.1)),late=level(await at(1.2));console.log('INFO',name,'dissolve',kind,'level',early.toFixed(1),'to',late.toFixed(1));
    assert.ok(early<late*.6,'paused preview shows no dissolve: '+kind+' '+early.toFixed(1)+' of '+late.toFixed(1));
   }
   await mix.close();
   // The saved file, played in this same browser, shows the greys and colours of the preview.
   {const file=join(temp,name+'-tones.mp4'),patches=['202020','404040','808080','c0c0c0','f95f00','c08060','4080a0','30a050'];
    run('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i','color=black:s=640x360:r=30:d=2,format=rgb24,'+patches.map((c,i)=>'drawbox=x='+i*80+':y=0:w=80:h=360:color=0x'+c+':t=fill').join(',')+',scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709','-c:v','libx264','-bf','0',file]);
    const tones=await browser.newPage({viewport:{width:390,height:844}});await tones.goto(page.url());await tones.locator('#files').setInputFiles(file);await tones.waitForFunction(()=>!document.querySelector('#editor').disabled);
    // Flipped, so that the file is really made anew and not the original handed back.
    await tones.locator('#editor details:has(#flipAcross93)').evaluateAll(all=>all.forEach(e=>{e.open=true;}));await tones.locator('#flipAcross93').click();await tones.waitForFunction(()=>!document.querySelector('#editor').disabled);await tones.waitForTimeout(500);
    if(!await tones.locator('#export').isEnabled())console.log('SKIP',name,'played tones: recording unavailable');
    else{
     const read=()=>{const c=document.createElement('canvas');c.width=640;c.height=360;const x=c.getContext('2d');x.drawImage(document.querySelector('#played93')??document.querySelector('#preview'),0,0,640,360);return [...Array(8).keys()].map(i=>[...x.getImageData(i*80+40,180,1,1).data].slice(0,3));};
     const shown=await tones.evaluate(read);await tones.locator('#export').click();await tones.waitForFunction(()=>document.querySelector('#export-panel').hidden&&!document.querySelector('#download').closest('[hidden]'),null,{timeout:60000});
     assert.doesNotMatch(await tones.locator('#result-details').textContent(),/Original bytes/);assert.ok(shown[7][0]<60&&shown[0][1]>140,'flipped '+shown);
     await tones.evaluate(async()=>{const v=document.createElement('video');v.id='played93';v.muted=v.playsInline=true;v.style.cssText='position:fixed;left:0;top:0;width:64px';document.body.append(v);await new Promise((ok,no)=>{setTimeout(()=>no(Error('saved file does not load')),15000);v.onerror=()=>no(Error('saved file does not play'));v.onseeked=ok;v.onloadeddata=()=>{v.currentTime=1;};v.src=document.querySelector('#download').href;});await new Promise(r=>setTimeout(r,400));});
     const played=await tones.evaluate(read),worst=Math.max(...played.flatMap((p,i)=>p.map((v,c)=>Math.abs(v-shown[i][c]))));
     console.log('INFO',name,'played tones',played.join(' '),'preview',shown.join(' '),'largest difference',worst);assert.ok(worst<=9,'the saved file plays with other tones: '+worst);
    }
    await tones.close();}
   // A small clip is as large in the preview as in the saved file: playing,
   // standing still on a sharp phone screen, and leaving in a dissolve.
   {const [big,small]=['0x003000:s=1920x1080','0x0000ff:s=320x180'].map((c,i)=>{const f=join(temp,name+(i?'small':'big')+'.mp4');run('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i','color='+c+':r=30:d=2','-c:v','libx264','-bf','0','-pix_fmt','yuv420p',f]);return f;});
    const context=await browser.newContext({viewport:{width:412,height:765},deviceScaleFactor:3,isMobile:true,hasTouch:true,acceptDownloads:true}),tiny=await context.newPage();tiny.on('pageerror',e=>errors.push(e.message));await tiny.goto(origin+'/video-studio.html?studio=new');await tiny.waitForSelector('#stage91');
    const calm=()=>tiny.waitForFunction(()=>!document.querySelector('#editor').disabled&&!document.querySelector('#play').disabled);
    for(const [i,f] of [big,small,big].entries()){await tiny.locator('#files').setInputFiles(f);await tiny.waitForFunction(n=>document.querySelectorAll('#clips li').length===n,i+1);await calm();}
    const pick=async i=>{await tiny.evaluate(i=>document.querySelectorAll('#clips li')[i].querySelector('button').click(),i);await calm();await tiny.waitForTimeout(700);},put=async(id,value)=>{await tiny.evaluate(([id,v])=>{const e=document.querySelector('#'+id);e.value=v;for(const t of ['input','change'])e.dispatchEvent(new Event(t,{bubbles:true}));},[id,value]);await calm();await tiny.waitForTimeout(500);};
    const share=()=>tiny.evaluate(()=>{const c=document.querySelector('#preview'),d=c.getContext('2d').getImageData(0,c.height>>1,c.width,1).data;let n=0;for(let i=0;i<d.length;i+=4)n+=d[i+2]>60;return [Math.round(1000*n/c.width)/10,c.width];});
    await pick(1);await put('framingMode93','fit');const calmShare=await share();await tiny.evaluate(()=>document.querySelector('#play').click());await tiny.waitForFunction(()=>document.querySelector('#player').currentTime>.3);const moving=await share();await tiny.evaluate(()=>{if(!document.querySelector('#player').paused)document.querySelector('#play').click();});await calm();
    console.log('INFO',name,'small clip fills',calmShare[0]+'% still,',moving[0]+'% playing, drawn',calmShare[1],'and',moving[1],'wide');
    assert.ok(calmShare[1]>moving[1],'the still picture is the sharper one');assert.ok(Math.abs(calmShare[0]-25)<1&&Math.abs(moving[0]-25)<1,'a quarter of 1280, as in the file');
    await put('exportProfile','compact');await pick(1);assert.ok(Math.abs((await share())[0]-50)<1,'half of 640, as in the smaller file');await put('exportProfile','standard');await pick(1);assert.ok(Math.abs((await share())[0]-25)<1);
    await pick(2);await put('visualDissolve','1');await tiny.evaluate(()=>document.querySelector('#visualEffectsApply').click());await calm();
    if(!await tiny.locator('#export').isEnabled())console.log('SKIP',name,'small clip in a file: recording unavailable');
    else{
     await tiny.evaluate(()=>document.querySelector('#export').click());await tiny.waitForFunction(()=>document.querySelector('#export-panel').hidden&&!document.querySelector('#download').closest('[hidden]'),null,{timeout:60000});
     const [d]=await Promise.all([tiny.waitForEvent('download'),tiny.evaluate(()=>document.querySelector('#download').click())]),file=join(temp,name+'tiny.bin');await d.saveAs(file);
     const row=at=>{const raw=run('ffmpeg',['-nostdin','-loglevel','error','-ss',String(at),'-i',file,'-frames:v','1','-vf','scale=1280:720,format=rgb24','-f','rawvideo','-']);let n=0;for(let x=0;x<1280;x++)n+=raw[(360*1280+x)*3+2]>60;return Math.round(1000*n/1280)/10;},alone=row(3),leaving=row(4.2);
     console.log('INFO',name,'small clip fills',alone+'% of the file,',leaving+'% while it leaves');assert.ok(Math.abs(alone-25)<1.5,'file '+alone);assert.ok(Math.abs(leaving-25)<2.5,'in the dissolve '+leaving);
    }
    await context.close();}
   }
   assert.deepEqual(errors,[]);console.log('PASS',name,'framing: preview and saved file agree in every shape and mode');
  }catch(e){failed++;console.log('FAIL',name,String(e.message).slice(0,700));}
  finally{await browser.close();}
 }
}finally{if(server.listening)await new Promise(resolve=>server.close(resolve));await rm(temp,{recursive:true,force:true});}
process.exitCode=failed?1:0;
