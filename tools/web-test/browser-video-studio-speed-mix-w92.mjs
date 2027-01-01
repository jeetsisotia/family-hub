// Slow and fast clips together with added music. Clips beep at 1000 Hz with a
// white flash; the added music beeps at 2500 Hz. The saved file must keep every
// beep in its place and at its own pitch. Real Export and Save buttons.
// --wide: the slowest and the fastest speed, 0.25x and 4x, played first.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {selectedEngines} from './video-browser-engines.mjs';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const temp=await mkdtemp(join(tmpdir(),'sarah-speedmix-')),web=new URL('../../web/',import.meta.url),RATE=48000;
const run=(tool,args)=>{const r=spawnSync(tool,args,{timeout:60000,maxBuffer:256*1024*1024});if(r.error||r.status!==0)throw Error(tool+': '+(r.error??r.stderr));return r.stdout;};
const server=createServer(async(req,res)=>{
 const name=req.url.slice(1).split('?')[0];if(!/^video-[\w-]+\.(html|css|mjs)$/.test(name)){res.writeHead(404).end();return;}
 try{const body=await readFile(new URL(name,web));res.writeHead(200,{'Content-Type':name.endsWith('.html')?'text/html':name.endsWith('.css')?'text/css':'text/javascript'});res.end(body);}catch{res.writeHead(404).end();}
});
// Strength of one pitch every 5 ms, then the stretches where it is present.
function beeps(pcm,hz){
 const step=240,size=480,level=[];
 for(let at=0;at+size<=pcm.length;at+=step){let re=0,im=0;for(let i=0;i<size;i++){const a=2*Math.PI*hz*(at+i)/RATE;re+=pcm[at+i]*Math.cos(a);im+=pcm[at+i]*Math.sin(a);}level.push(2*Math.hypot(re,im)/size);}
 const top=Math.max(...level),found=[];let start=-1;
 for(let i=0;i<=level.length;i++){const on=level[i]>top/2;if(on&&start<0)start=i;if(!on&&start>=0){found.push({at:(start*step+size/2)/RATE,seconds:(i-start)*step/RATE});start=-1;}}
 return {top,found};
}
function measure(path){
 const times=JSON.parse(run('ffprobe',['-v','error','-select_streams','v','-show_entries','frame=pts_time','-of','json',path])).frames.map(f=>Number(f.pts_time));
 const grey=run('ffmpeg',['-nostdin','-loglevel','error','-i',path,'-fps_mode','passthrough','-vf','scale=16:9,format=gray','-f','rawvideo','-']),light=times.map((_,i)=>grey.subarray(i*144,i*144+144).reduce((a,b)=>a+b,0)/144),flashes=[];
 assert.equal(grey.length,times.length*144,'every picture decodes');for(let i=1;i<times.length;i++)assert.ok(times[i]>times[i-1],'picture times increase');
 for(let i=1;i<light.length;i++)if(light[i]>140&&light[i-1]<=140)flashes.push(times[i]);
 const raw=run('ffmpeg',['-nostdin','-loglevel','error','-i',path,'-map','0:a','-ac','1','-af','aresample=48000:async=1:first_pts=0','-f','f32le','-']),pcm=new Float32Array(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.length));
 return {frames:times.length,flashes,own:beeps(pcm,1000),music:beeps(pcm,2500),chipmunk:beeps(pcm,2000).top,slowed:beeps(pcm,500).top};
}
const wide=process.argv.includes('--wide'),SPEEDS=wide?['0.25','4']:['0.5','2'],AT=wide?[4,8.25]:[2,4.5],LONG=wide?[.8,.05]:[.4,.1],FRAMES=wide?255:150;
let failed=0;
try{
 for(const [i,colour] of ['navy','darkgreen'].entries())run('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i',`color=${colour}:s=640x360:r=30:d=2,drawbox=c=white:t=fill:enable='between(t,1,1.1999)'`,'-f','lavfi','-i',"aevalsrc='if(between(t,1,1.2),0.6*sin(2*PI*1000*t),0)':s=48000:d=2",'-c:v','libx264','-bf','0','-pix_fmt','yuv420p','-c:a','aac','-movflags','+faststart',join(temp,i+'.mp4')]);
 run('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i',"aevalsrc='if(lt(mod(t,1.5),0.2),0.6*sin(2*PI*2500*t),0)':s=44100:d=5",'-c:a','pcm_s16le',join(temp,'music.wav')]);
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const origin='http://127.0.0.1:'+server.address().port;
 for(const [name,engine] of selectedEngines([['Chromium',chromium],['WebKit',webkit]])){
  let browser;try{
   browser=await engine.launch({headless:process.env.VIDEO_NATIVE_HEADED!=='1'});
   const page=await browser.newPage({viewport:{width:390,height:844},acceptDownloads:true}),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(origin+'/video-studio.html?studio=current');
   const recorder=await page.evaluate(()=>typeof MediaRecorder==='function');if(!recorder&&!wide){console.log('SKIP',name,'has no recorder on this system');continue;}
   const ready=()=>page.waitForFunction(()=>!document.querySelector('#editor').disabled);
   for(let i=0;i<2;i++){await page.locator('#files').setInputFiles(join(temp,i+'.mp4'));await page.waitForFunction(n=>document.querySelectorAll('#clips li').length===n&&!document.querySelector('#editor').disabled,i+1);}
   for(const [i,speed] of SPEEDS.entries()){await page.locator('#clips button').nth(i).click();await page.waitForFunction(i=>document.querySelectorAll('#clips button')[i]?.getAttribute('aria-pressed')==='true'&&!document.querySelector('#editor').disabled,i);await page.locator('#clipSpeed').selectOption(speed);await ready();}
   if(wide){
    // The whole project plays to its end, at both speeds, without a stop.
    await page.locator('#playProject').click();const began=Date.now();
    await page.waitForFunction(()=>Number(document.querySelector('#projectSeek').value)>8.2,null,{timeout:25000}).catch(async()=>{throw Error('playing stopped at '+await page.locator('#projectTime').textContent()+': '+await page.locator('#status').textContent());});
    const took=(Date.now()-began)/1000;console.log('INFO',name,'played 8.5 s in',took.toFixed(1),'s');assert.ok(took>7&&took<14,'played in '+took+' s');await page.waitForTimeout(700);assert.doesNotMatch(await page.locator('#status').textContent(),/interrupt|cannot|stopped/i);
    if(!recorder){assert.deepEqual(errors,[]);console.log('SKIP',name,'saving: no recorder on this system');console.log('PASS',name,'0.25x and 4x play to the end');continue;}
    await ready();
   }
   await page.locator('#audioFiles').setInputFiles(join(temp,'music.wav'));await page.waitForFunction(()=>document.querySelector('#audioTracks').children.length>0&&!document.querySelector('#editor').disabled);
   // New music starts at the playhead; move it to the start of the project.
   if(!await page.locator('#audioTrackEditor').isEnabled())await page.locator('#audioTracks button').first().click();
   await page.locator('#audioOffset').fill('0');await page.locator('#audioApplyTrack').click();await ready();
   // Chromium's test build has no AAC, so its half uses WebM.
   await page.evaluate(values=>{for(const [id,value] of Object.entries(values)){const e=document.getElementById(id);e.value=value;e.dispatchEvent(new Event('change',{bubbles:true}));}},{exportProfile:'compact',exportFormat51:name==='WebKit'?'mp4':'webm',exportFPS51:'30'});
   await page.waitForFunction(()=>!document.querySelector('#export').disabled,null,{timeout:15000}).catch(async()=>{throw Error('export stayed off: '+await page.locator('#exportHint').textContent());});
   await page.locator('#export').click();await page.waitForFunction(()=>document.querySelector('#export-panel').hidden,null,{timeout:90000});
   assert.equal(await page.locator('#download').isVisible(),true,await page.locator('#status').textContent());assert.match(await page.locator('#result-details').textContent(),/Rendered frame by frame for exact timing/);
   const event=page.waitForEvent('download');await page.locator('#download').click();const path=join(temp,name);await(await event).saveAs(path);
   // 2 s at half speed is 4 s, then 2 s at double speed is 1 s (8 s and 0.5 s with --wide).
   const r=measure(path);
   // At 0.25x the hard edge of a test beep can flutter for some milliseconds.
   const joined=list=>wide?list.reduce((l,b)=>{const p=l.at(-1);if(p&&b.at-p.at-p.seconds<=.02)p.seconds=b.at+b.seconds-p.at;else l.push({...b});return l;},[]):list;r.own.found=joined(r.own.found);
   const near=(a,b,what)=>assert.ok(Math.abs(a-b)<=1/30,what+' at '+a+', expected '+b);console.log('INFO',name,JSON.stringify(r));
   assert.equal(r.frames,FRAMES);assert.equal(r.flashes.length,2);assert.equal(r.own.found.length,2);assert.equal(r.music.found.length,4);
   AT.forEach((t,i)=>{near(r.flashes[i],t,'flash');near(r.own.found[i].at,t,'clip beep');near(r.own.found[i].seconds,LONG[i],'clip beep length');});
   [0,1.5,3,4.5].forEach((t,i)=>{near(r.music.found[i].at,t,'music beep');near(r.music.found[i].seconds,.2,'music beep length');});
   assert.ok(r.own.top>.05&&r.music.top>.05,'both sounds are audible');assert.ok(Math.max(r.chipmunk,r.slowed)<r.own.top/5,'the clip keeps its pitch');
   // The same project with an encoder that loses the sound must not be saved.
   await page.evaluate(()=>{const Real=window.AudioData;window.AudioData=class{constructor(o){return new Real({...o,data:new Float32Array(o.data.length)});}};});
   // An MP4 then gets its sound from video-aac.mjs (W144): it is saved, and every beep is
   // there. A WebM has no such way out and is refused.
   if(name==='WebKit'){
    await page.locator('#export').click();await page.waitForFunction(()=>document.querySelector('#export-panel').hidden&&!/^(Mixing|Rendering)/.test(document.querySelector('#status').textContent),null,{timeout:90000});
    assert.match(await page.locator('#status').textContent(),/ready to save/);const [own]=await Promise.all([page.waitForEvent('download'),page.locator('#download').click()]),kept=join(temp,name+'-own.mp4');await own.saveAs(kept);
    const k=measure(kept);k.own.found=joined(k.own.found);console.log('INFO',name,'own sound',JSON.stringify(k));assert.equal(k.frames,FRAMES);assert.equal(k.own.found.length,2);assert.equal(k.music.found.length,4);assert.ok(k.own.top>.05&&k.music.top>.05,'a silent MP4 was saved');
    AT.forEach((t,i)=>assert.ok(Math.abs(k.own.found[i].at-t)<=1/30,'clip beep at '+k.own.found[i].at));[0,1.5,3,4.5].forEach((t,i)=>assert.ok(Math.abs(k.music.found[i].at-t)<=1/30,'music beep at '+k.music.found[i].at));
    await page.evaluate(()=>{const e=document.querySelector('#exportFormat51');e.value='webm';e.dispatchEvent(new Event('change',{bubbles:true}));});await page.waitForFunction(()=>!document.querySelector('#export').disabled);
   }
   await page.locator('#export').click();await page.waitForFunction(()=>/No file was saved/.test(document.querySelector('#status').textContent)&&document.querySelector('#export-panel').hidden,null,{timeout:90000});
   assert.match(await page.locator('#status').textContent(),/sound is missing or too quiet/);assert.equal(await page.locator('#download').isVisible(),false,'no file is offered');
   assert.deepEqual(errors,[]);console.log('PASS',name,'slow and fast clips with added music keep place, length and pitch');
  }catch(e){failed++;console.log('FAIL',name,String(e.message).slice(0,600));}finally{await browser?.close();}
 }
}finally{if(server.listening)await new Promise(resolve=>server.close(resolve));await rm(temp,{recursive:true,force:true});}
process.exitCode=failed?1:0;
