// W114: an ordinary song under a video. --short: 4 s of video with a trimmed
// 200 s MP3. --long: 80 s from two clips, the second at 2x, with a 200 s WAV of
// 17 MB, saved through private storage. Clips beep at 1000 Hz with a white
// flash; the song beeps at 2500 Hz every 20 s. Every beep must be in its place
// and at its own pitch. Real Export and Save buttons.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {selectedEngines} from './video-browser-engines.mjs';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const temp=await mkdtemp(join(tmpdir(),'sarah-song-')),web=new URL('../../web/',import.meta.url),RATE=48000;
const cases=['short','long'].filter(x=>process.argv.includes('--'+x)||!process.argv.some(a=>/^--(short|long)$/.test(a)));
const run=(tool,args)=>{const r=spawnSync(tool,args,{timeout:60000,maxBuffer:256*1024*1024});if(r.error||r.status!==0)throw Error(tool+': '+(r.error??r.stderr));return r.stdout;};
const ff=args=>run('ffmpeg',['-nostdin','-loglevel','error','-y',...args]);
const server=createServer(async(req,res)=>{
 const name=req.url.slice(1).split('?')[0];if(!/^video-[\w-]+\.(html|css|mjs)$/.test(name)){res.writeHead(404).end();return;}
 try{const body=await readFile(new URL(name,web));res.writeHead(200,{'Content-Type':name.endsWith('.html')?'text/html':name.endsWith('.css')?'text/css':'text/javascript'});res.end(body);}catch{res.writeHead(404).end();}
});
// Strength of one pitch every 5 ms, then the stretches where it is present.
function beeps(pcm,hz){
 const step=240,size=480,level=[],co=Float64Array.from({length:size},(_,i)=>Math.cos(2*Math.PI*hz*i/RATE)),si=Float64Array.from({length:size},(_,i)=>Math.sin(2*Math.PI*hz*i/RATE));
 for(let at=0;at+size<=pcm.length;at+=step){let re=0,im=0;for(let i=0;i<size;i++){re+=pcm[at+i]*co[i];im+=pcm[at+i]*si[i];}level.push(2*Math.hypot(re,im)/size);}
 const top=level.reduce((a,b)=>Math.max(a,b),0),found=[];let start=-1;
 for(let i=0;i<=level.length;i++){const on=level[i]>top/2;if(on&&start<0)start=i;if(!on&&start>=0){found.push({at:(start*step+size/2)/RATE,seconds:(i-start)*step/RATE});start=-1;}}
 return {top,found};
}
function measure(path){
 const grey=run('ffmpeg',['-nostdin','-loglevel','error','-i',path,'-fps_mode','passthrough','-vf','scale=1:1','-pix_fmt','gray','-f','rawvideo','-']),flashes=[];
 for(let i=1;i<grey.length;i++)if(grey[i]>140&&grey[i-1]<=140)flashes.push(i/30);
 const raw=run('ffmpeg',['-nostdin','-loglevel','error','-i',path,'-map','0:a','-ac','1','-af','aresample=48000:async=1:first_pts=0','-f','f32le','-']),pcm=new Float32Array(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.length));
 return {frames:grey.length,seconds:pcm.length/RATE,flashes,own:beeps(pcm,1000),song:beeps(pcm,2500),chipmunk:beeps(pcm,2000).top};
}
const clip=(name,colour,seconds,at)=>ff(['-f','lavfi','-i',`color=${colour}:s=320x180:r=30:d=${seconds},drawbox=c=white:t=fill:enable='${at.map(t=>`between(t,${t},${t}+0.1999)`).join('+')}'`,'-f','lavfi','-i',`aevalsrc='if(${at.map(t=>`between(t,${t},${t}+0.2)`).join('+')},0.6*sin(2*PI*1000*t),0)':s=48000:d=${seconds}`,'-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac',join(temp,name)]);
let failed=0;
try{
 const song=['-f','lavfi','-i',"aevalsrc='if(lt(mod(t,20),0.3),0.6*sin(2*PI*2500*t),0)':s=44100:d=200"];
 if(cases.includes('short')){clip('short.mp4','navy',4,[1]);ff([...song,'-c:a','libmp3lame','-b:a','128k',join(temp,'song.mp3')]);}
 if(cases.includes('long')){clip('one.mp4','navy',60,[5,55]);clip('two.mp4','darkgreen',40,[30]);ff([...song,'-c:a','pcm_s16le',join(temp,'song.wav')]);}
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const origin='http://127.0.0.1:'+server.address().port;
 for(const [name,engine] of selectedEngines([['Chromium',chromium],['WebKit',webkit]]))for(const kind of cases){
  // Private storage needs a normal profile, not a private window.
  let context;try{
   context=await engine.launchPersistentContext(join(temp,name+kind),{headless:process.env.VIDEO_NATIVE_HEADED!=='1',viewport:{width:390,height:844},acceptDownloads:true});
   const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(origin+'/video-studio.html?studio=current');
   if(!await page.evaluate(()=>typeof MediaRecorder==='function')){console.log('SKIP',name,'has no recorder on this system');continue;}
   const ready=()=>page.waitForFunction(()=>!document.querySelector('#editor').disabled),long=kind==='long';
   for(const [i,file] of (long?['one.mp4','two.mp4']:['short.mp4']).entries()){await page.locator('#files').setInputFiles(join(temp,file));await page.waitForFunction(n=>document.querySelectorAll('#clips li').length===n&&!document.querySelector('#editor').disabled,i+1);}
   if(long){await page.locator('#clips button').nth(1).click();await page.waitForFunction(()=>document.querySelectorAll('#clips button')[1]?.getAttribute('aria-pressed')==='true'&&!document.querySelector('#editor').disabled);await page.locator('#clipSpeed').selectOption('2');}
   await page.locator('#audioFiles').setInputFiles(join(temp,long?'song.wav':'song.mp3'));await page.waitForFunction(()=>document.querySelector('#audioTracks').children.length>0&&!document.querySelector('#editor').disabled);
   if(!await page.locator('#audioTrackEditor').isEnabled())await page.locator('#audioTracks button').first().click();
   await page.locator('#audioOffset').fill('0');if(!long)await page.locator('#audioStart').fill('98');await page.locator('#audioApplyTrack').click();await ready();
   // The wave picture and Normalize work on the 200 s song: its loudest sample
   // is 0.6, so -3 dB is 1.4 dB up (1.8 for the MP3, which peaks at -4.8 dB). One Undo takes that back for the export.
   await page.locator('#audioShowWave').evaluate(e=>e.click());await page.waitForFunction(()=>!document.querySelector('#audioWave').hidden||/unavailable|up to/.test(document.querySelector('#audioWaveStatus').textContent),null,{timeout:30000});
   assert.equal(await page.locator('#audioWave').evaluate(e=>e.hidden),false,await page.locator('#audioWaveStatus').textContent());
   const bars=await page.locator('#audioWave').evaluate(e=>{const d=e.getContext('2d').getImageData(0,0,e.width,e.height).data,n=96;return Array.from({length:n},(_,k)=>{let c=0;const x=Math.floor((k+.4)*e.width/n);for(let y=0;y<e.height;y++)if(d[(y*e.width+x)*4+3])c++;return c/e.height;});});
   const loud=bars.flatMap((v,k)=>v>.4?[k]:[]);assert.equal(loud[0],long?0:Math.floor(2/102*96),'the first beep in the picture');assert.ok(loud.length>=(long?10:5)&&loud.length<=20,'beeps in the picture: '+loud);
   await page.waitForFunction(()=>!document.querySelector('#audioNormalize').disabled);await page.locator('#audioNormalize').evaluate(e=>e.click());await page.waitForFunction(()=>/dB/.test(document.querySelector('#audioNormalizationValue').textContent),null,{timeout:30000}).catch(async()=>{throw Error('normalize: '+await page.locator('#status').textContent());});
   assert.ok(Math.abs(parseFloat(await page.locator('#audioNormalizationValue').textContent())-(long?1.4:1.8))<=.2,await page.locator('#audioNormalizationValue').textContent());
   await page.locator('#undo').click();await page.waitForFunction(()=>document.querySelector('#audioNormalizationValue').textContent==='Off');await ready();
   // Chromium's test build has no AAC encoder, so its half uses WebM.
   await page.evaluate(values=>{for(const [id,value] of Object.entries(values)){const e=document.getElementById(id);e.value=value;e.dispatchEvent(new Event('change',{bubbles:true}));}},{exportProfile:'compact',exportFormat51:name==='WebKit'?'mp4':'webm',exportFPS51:'30',exportBitrate51:'0.5'});
   await page.waitForFunction(()=>!document.querySelector('#export').disabled,null,{timeout:15000}).catch(async()=>{throw Error('export stayed off: '+await page.locator('#exportHint').textContent());});
   assert.equal(await page.locator('#exportEngine52').inputValue(),'realtime','nobody has to choose an engine');
   const began=Date.now();await page.locator('#export').click();await page.waitForFunction(()=>document.querySelector('#export-panel').hidden,null,{timeout:long?240000:60000});
   assert.equal(await page.locator('#download').isVisible(),true,await page.locator('#status').textContent());assert.match(await page.locator('#result-details').textContent(),/Rendered frame by frame for exact timing/);
   const event=page.waitForEvent('download');await page.locator('#download').click();const path=join(temp,'saved-'+name+kind);await(await event).saveAs(path);
   const r=measure(path),near=(a,b,what,by=1/30)=>assert.ok(Math.abs(a-b)<=by,what+' at '+a+', expected '+b);console.log('INFO',name,kind,'saved in',((Date.now()-began)/1000).toFixed(1),'s',JSON.stringify(r));
   // The second clip runs at 2x from 60 s: its beep at 30 s is heard at 75 s.
   const own=long?[5,55,75]:[1],length=long?[.2,.2,.1]:[.2],tune=long?[0,20,40,60]:[2];
   assert.equal(r.frames,long?2400:120,'every picture exactly once');near(r.seconds,long?80:4,'sound length',.1);
   assert.equal(r.flashes.length,own.length);assert.equal(r.own.found.length,own.length);assert.equal(r.song.found.length,tune.length);
   own.forEach((t,i)=>{near(r.flashes[i],t,'flash');near(r.own.found[i].at,t,'clip beep');near(r.own.found[i].seconds,length[i],'clip beep length');});
   // Decoders may keep an MP3's lead-in of up to 50 ms.
   tune.forEach((t,i)=>{near(r.song.found[i].at,t,'song beep',long?1/30:.06);near(r.song.found[i].seconds,.3,'song beep length');});
   assert.ok(r.own.top>.05&&r.song.top>.05,'both sounds are audible');assert.ok(r.chipmunk<r.own.top/5,'the fast clip keeps its pitch');
   assert.deepEqual(errors,[]);console.log('PASS',name,kind,'a 200 s song keeps its place under the video');
  }catch(e){failed++;console.log('FAIL',name,kind,String(e.message).slice(0,900));}finally{await context?.close();}
 }
}finally{if(server.listening)await new Promise(resolve=>server.close(resolve));await rm(temp,{recursive:true,force:true});}
process.exitCode=failed?1:0;
