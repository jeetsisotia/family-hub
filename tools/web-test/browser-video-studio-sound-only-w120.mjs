// W120: only the sound of an edit, saved by touch as an M4A file: the right
// length, every beep at its place, a song and a changed speed included, and in
// Chromium the same sound as in the saved video. A silent edit saves nothing.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {selectedEngines} from './video-browser-engines.mjs';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const temp=await mkdtemp(join(tmpdir(),'sarah-sound-')),web=new URL('../../web/',import.meta.url),RATE=48000;
const run=(tool,args)=>{const r=spawnSync(tool,args,{timeout:60000,maxBuffer:256*1024*1024});if(r.error||r.status!==0)throw Error(tool+': '+(r.error??r.stderr));return r.stdout;};
const ff=args=>run('ffmpeg',['-nostdin','-loglevel','error','-y',...args]);
const server=createServer(async(req,res)=>{
 const name=req.url.slice(1).split('?')[0];if(!/^video-[\w-]+\.(html|css|mjs)$/.test(name)){res.writeHead(404).end();return;}
 try{const body=await readFile(new URL(name,web));res.writeHead(200,{'Content-Type':name.endsWith('.html')?'text/html':name.endsWith('.css')?'text/css':'text/javascript'});res.end(body);}catch{res.writeHead(404).end();}
});
const samples=path=>{const raw=run('ffmpeg',['-nostdin','-loglevel','error','-i',path,'-map','0:a','-ac','1','-ar',String(RATE),'-f','f32le','-']);return new Float32Array(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.length));};
const level=(pcm,hz,at,n=960)=>{let re=0,im=0;const from=Math.round(at*RATE);for(let i=0;i<n;i++){const x=pcm[from+i]??0,a=2*Math.PI*hz*i/RATE;re+=x*Math.cos(a);im+=x*Math.sin(a);}return 2*Math.hypot(re,im)/n;};
// Where a tone starts: the first 5 ms step at half of its full strength.
const starts=(pcm,hz)=>{const step=.005,all=[];for(let t=0;t+.02<=pcm.length/RATE;t+=step)all.push(level(pcm,hz,t));const top=Math.max(...all),on=[];for(let i=1;i<all.length;i++)if(all[i]>=top/2&&all[i-1]<top/2)on.push(i*step+.01);return on;};
const near=(got,want,tolerance,what)=>{assert.equal(got.length,want.length,what+': '+got);got.forEach((x,i)=>assert.ok(Math.abs(x-want[i])<=tolerance,what+': '+x+' instead of '+want[i]));};
const beeps=(hz,every,length)=>`aevalsrc='0.4*sin(2*PI*${hz}*t)*between(mod(t,${every}),0.5,0.7)':s=48000:d=${length}`;
const clip=(name,hz,every,length,size='640x360')=>ff(['-f','lavfi','-i',`testsrc2=s=${size}:r=30:d=${length}`,'-f','lavfi','-i',beeps(hz,every,length),'-c:v','libx264','-preset','ultrafast','-pix_fmt','yuv420p','-c:a','aac','-b:a','160k','-shortest',join(temp,name)]);
let failed=0;
try{
 clip('one.mp4',1000,2,4);clip('two.mp4',2000,2,4);clip('long.mp4',1000,10,70,'320x180');
 ff(['-f','lavfi','-i','aevalsrc=0.1*sin(2*PI*3500*t):s=44100:d=30','-c:a','libmp3lame',join(temp,'song.mp3')]);
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const origin='http://127.0.0.1:'+server.address().port;
 for(const [name,engine] of selectedEngines([['Chromium',chromium],['WebKit',webkit]])){
  let browser,step='open';try{
   browser=await engine.launch({headless:process.env.VIDEO_NATIVE_HEADED!=='1'});
   const context=await browser.newContext({viewport:{width:390,height:664},hasTouch:true,isMobile:true,acceptDownloads:true}),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
   const ready=n=>page.waitForFunction(n=>!document.querySelector('#editor').disabled&&document.querySelectorAll('#clips li').length===n,n,{timeout:30000});
   const open=async files=>{await page.goto(origin+'/video-studio.html?studio=new');await page.locator('#stage91').waitFor();if(await page.locator('#continueLater90').isVisible())await page.locator('#continueLater90').tap();await page.locator('#files').setInputFiles(files.map(f=>join(temp,f)));await ready(files.length);await page.evaluate(()=>document.querySelector('.toast91 button')?.click());};
   const set=(id,value)=>page.evaluate(([id,value])=>{const e=document.getElementById(id);e.value=value;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));},[id,value]);
   const save=async(button,file)=>{
    await page.locator(button).tap();await page.waitForFunction(()=>document.querySelector('#export-panel').hidden&&!document.querySelector('#result').hidden,null,{timeout:60000}).catch(async()=>{throw Error(step+': '+await page.locator('#status').textContent());});
    const words=await page.locator('#download').textContent(),event=page.waitForEvent('download');await page.locator('#download').click();const got=await event,path=join(temp,name+file);await got.saveAs(path);return {path,words,called:got.suggestedFilename()};
   };
   const sound=async file=>{const r=await save('#exportAudio120',file);assert.deepEqual([r.words,r.called],['Save sound','sarah-sound.m4a']);
    const info=JSON.parse(run('ffprobe',['-v','error','-show_streams','-show_format','-of','json',r.path]));assert.deepEqual(info.streams.map(s=>[s.codec_name,s.sample_rate,s.channels]),[['aac','48000',2]],'one sound track and nothing else');return {pcm:samples(r.path),seconds:Number(info.format.duration)};};
   step='two clips';await open(['one.mp4','two.mp4']);
   await page.locator('#openExport91').tap();const size=await page.locator('#exportAudio120').evaluate(e=>{e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return [r.height>=44,document.documentElement.scrollWidth<=innerWidth,document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===e&&document.elementFromPoint(r.x+r.width/2,r.y+3)===e];});assert.deepEqual(size,[true,true,true],'the button is easy to reach');
   const before=await page.locator('#undo').isDisabled(),plain=await sound('plain.m4a');assert.ok(Math.abs(plain.seconds-8)<.002,'length '+plain.seconds);
   near(starts(plain.pcm,1000),[.5,2.5],.012,'first clip');near(starts(plain.pcm,2000),[4.5,6.5],.012,'second clip');assert.equal(await page.locator('#undo').isDisabled(),before,'the edit is untouched');
   step='sound switched off for the video';await page.locator('#exportSound115').tap();const still=await sound('still.m4a');near(starts(still.pcm,1000),[.5,2.5],.012,'the switch is about the video');await page.locator('#exportSound115').tap();
   step='song and speed';await page.locator('#audioFiles').setInputFiles(join(temp,'song.mp3'));await page.waitForFunction(()=>document.querySelector('#audioTracks').children.length>0&&!document.querySelector('#editor').disabled);
   await page.evaluate(()=>document.querySelectorAll('#clips li button')[0]?.click());await ready(2);await set('clipSpeed','2');await page.waitForFunction(()=>/0:06/.test(document.querySelector('#duration').textContent),null,{timeout:15000}).catch(async()=>{throw Error('speed: '+await page.locator('#duration').textContent()+' '+await page.locator('#status').textContent());});await ready(2);
   const mixed=await sound('mixed.m4a');assert.ok(Math.abs(mixed.seconds-6)<.002,'length '+mixed.seconds);near(starts(mixed.pcm,1000),[.25,1.25],.03,'twice as fast, same pitch');near(starts(mixed.pcm,2000),[2.5,4.5],.012,'the clip after it');
   // The song was added at 0:04, where the playhead stood. WebKit on Linux gives
   // an MP3 25 ms more silence at its start, in the video as well.
   near(starts(mixed.pcm,3500),[4],.035,'the song');assert.ok(level(mixed.pcm,3500,3.5,4800)<.001);for(const at of [4.1,4.8,5.8])assert.ok(level(mixed.pcm,3500,at,4800)>.05,'the song plays at '+at);
   if(name==='Chromium'){
    step='same as the video';await page.waitForFunction(()=>!document.querySelector('#export').disabled);const video=samples((await save('#export','video')).path);
    for(let t=.05;t<5.9;t+=.05)for(const hz of [1000,2000,3500])assert.ok(Math.abs(level(video,hz,t,2400)-level(mixed.pcm,hz,t,2400))<.05,'same sound as in the video at '+t.toFixed(2)+' s, '+hz+' Hz');
   }
   step='cancel';await page.evaluate(()=>{document.querySelector('#exportAudio120').click();document.querySelector('#cancel').click();});await page.waitForFunction(()=>document.querySelector('#export-panel').hidden,null,{timeout:20000});assert.equal(await page.locator('#result').isHidden(),true);assert.match(await page.locator('#status').textContent(),/cancelled/);
   step='over a minute';await open(['long.mp4']);await page.locator('#openExport91').tap();const long=await sound('long.m4a');assert.ok(Math.abs(long.seconds-70)<.05,'length '+long.seconds);near(starts(long.pcm,1000),[.5,10.5,20.5,30.5,40.5,50.5,60.5],.012,'long');
   step='silent';await set('volume','0');await page.locator('#exportAudio120').tap();await page.waitForFunction(()=>/no sound to save/.test(document.querySelector('#status').textContent),null,{timeout:10000});assert.equal(await page.locator('#result').isHidden(),true,'nothing to save');
   assert.deepEqual(errors,[]);console.log('PASS',name,'only the sound: length, places, song, speed, over a minute');
  }catch(error){failed=1;console.error('FAIL',name,step,error);}finally{await browser?.close().catch(()=>{});}
 }
}finally{server.close();await rm(temp,{recursive:true,force:true});}
process.exitCode=failed;
