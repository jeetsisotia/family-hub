// W118: a voice recorded while the video plays stands beside the picture it was
// spoken to, also after a cut, in the project and in the saved file.
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {selectedEngines} from './video-browser-engines.mjs';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const web=new URL('../../web/',import.meta.url),temp=await mkdtemp(join(tmpdir(),'sarah-voice-')),clip=join(temp,'steps.mp4');
const run=(c,a)=>{const r=spawnSync(c,a,{timeout:30000,maxBuffer:64*1024*1024});if(r.error||r.status!==0)throw Error(c+': '+(r.error??r.stderr));return r.stdout;};
const server=createServer(async(req,res)=>{const name=req.url.slice(1).split('?')[0];if(!/^video-[\w-]+\.(html|css|mjs)$/.test(name)){res.writeHead(404).end();return;}
 try{const body=await readFile(new URL(name,web));res.writeHead(200,{'Content-Type':name.endsWith('.html')?'text/html':name.endsWith('.css')?'text/css':'text/javascript'});res.end(body);}catch{res.writeHead(404).end();}});
let failed=0;
try{
 run('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i','testsrc2=s=640x360:r=30:d=4','-f','lavfi','-i','sine=300:d=4:r=48000','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac','-movflags','+faststart',clip]);
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const origin='http://127.0.0.1:'+server.address().port;
 for(const [name,engine] of selectedEngines([['Chromium',chromium],['WebKit',webkit]])){
  const browser=await engine.launch({headless:process.env.VIDEO_NATIVE_HEADED!=='1',...(name==='Chromium'?{args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--autoplay-policy=no-user-gesture-required']}:{})});
  try{
   const page=await browser.newPage({viewport:{width:390,height:844},acceptDownloads:true}),errors=[];page.setDefaultTimeout(20000);// Say at which step a stray error arrived, and from where.
   let step='open';const began=Date.now();page.on('pageerror',e=>errors.push(step+' +'+(Date.now()-began)+' ms: '+e.message+' '+String(e.stack??'').slice(0,200)));
   await page.addInitScript(()=>{
    // A microphone that beeps when the player shows given moments of the video.
    window.voiceMode='beeps';const own=navigator.mediaDevices?.getUserMedia,real=own&&(w=>own.call(navigator.mediaDevices,w));window.opened=[];
    // On the prototype: WebKit may make the object itself anew.
    if(real)MediaDevices.prototype.getUserMedia=async wanted=>{
     window.asked=wanted;window.steps=['asked'];if(window.voiceMode==='refused')throw new DOMException('no','NotAllowedError');
     if(window.voiceMode==='device'){const s=await real(wanted);window.opened.push(...s.getTracks());return s;}
     const c=new AudioContext(),g=c.createGain(),o=c.createOscillator(),out=c.createMediaStreamDestination(),hiss=c.createGain();o.frequency.value=1000;g.gain.value=0;hiss.gain.value=.0005;o.connect(g).connect(out);o.connect(hiss).connect(out);o.start();window.steps.push('resume');await c.resume();window.steps.push('resumed');
     const p=document.querySelector('#player'),said=new Set();window.spoken=[];let loud=0;
     const look=()=>{if(out.stream.getTracks()[0].readyState==='ended'){void c.close();return;}
      if(!p.paused&&!p.seeking)for(const at of window.beeps){const key=p.src+at;if(p.currentTime>=at&&p.currentTime<at+.1&&!said.has(key+document.querySelector('#clips [aria-pressed=true],#clips .selected')?.textContent)){said.add(key+document.querySelector('#clips [aria-pressed=true],#clips .selected')?.textContent);window.spoken.push([at,p.currentTime-at]);g.gain.setValueAtTime(.5,c.currentTime);g.gain.setValueAtTime(0,c.currentTime+.1);}}
      requestAnimationFrame(look);};look();window.opened.push(...out.stream.getTracks());return out.stream;};
   });
   await page.goto(origin+'/video-studio.html?studio=current');await page.locator('#files').setInputFiles(clip);
   const ready=()=>page.waitForFunction(()=>!document.querySelector('#editor').disabled&&!document.querySelector('#play').disabled);await ready();
   const status=()=>page.locator('#status').textContent(),click=id=>page.locator(id).click(),label=()=>page.locator('#voiceRecord118').textContent(),tracks=()=>page.locator('#audioTracks li').count();
   const said=re=>page.waitForFunction(r=>new RegExp(r).test(document.querySelector('#status').textContent),re.source,{timeout:25000}).catch(async()=>{throw Error('not '+re+': '+await status());});
   const seek=async t=>{await page.locator('#projectSeek').evaluate((e,v)=>{e.value=v;for(const n of ['input','change'])e.dispatchEvent(new Event(n,{bubbles:true}));},String(t));await page.waitForTimeout(400);await ready();};
   if(!await page.evaluate(()=>!!navigator.mediaDevices?.getUserMedia&&typeof AudioWorkletNode==='function')){await click('#voiceRecord118');await said(/cannot record a voice here/);assert.equal(await tracks(),0);assert.deepEqual(errors,[]);console.log('PASS',name,'says that it cannot record, and changes nothing');continue;}
   step='refused';await page.evaluate(()=>{window.voiceMode='refused';});await click('#voiceRecord118');await said(/not allowed for this page/);await ready();assert.equal(await tracks(),0);assert.match(await label(),/Record from here/);
   step='cancel';await page.evaluate(()=>{window.voiceMode='beeps';window.beeps=[];});await click('#voiceRecord118');await page.waitForFunction(()=>/Starts in/.test(document.querySelector('#voiceTime118').textContent));assert.match(await label(),/Cancel/);await click('#voiceRecord118');await said(/Recording cancelled/);await ready();assert.equal(await tracks(),0);
   // The sixth part of the video is spoken over a cut, from the middle to the end.
   step='record';await seek(2);await click('#split');await ready();assert.equal(await page.locator('#clips .clip-range').count(),2);await seek(1);
   await page.evaluate(()=>{window.beeps=[1.4,2.5,3.4];});await click('#voiceRecord118');
   await page.waitForFunction(()=>/Recording/.test(document.querySelector('#voiceTime118').textContent));assert.match(await label(),/Stop/);assert.equal(await page.evaluate(()=>document.querySelector('#player').muted),true,'the video is silent while recording');assert.equal((await page.evaluate(()=>window.asked)).audio.echoCancellation,false);
   await said(/Your voice was added/);await ready();assert.equal(await tracks(),1);assert.ok(await page.evaluate(()=>window.opened.every(t=>t.readyState==='ended')),'the microphone is closed');
   const spoken=await page.evaluate(()=>window.spoken);assert.equal(spoken.length,3,JSON.stringify(spoken));assert.equal(await page.evaluate(()=>document.querySelector('#player').muted),false,'the video has its sound back');
   step='export';const canSave=await page.evaluate(()=>typeof VideoEncoder==='function'&&typeof MediaRecorder==='function')&&!(name==='WebKit'&&process.platform==='linux');
   if(canSave){
    await page.locator('#export').click();await page.waitForFunction(()=>document.querySelector('#export-panel').hidden&&!document.querySelector('#download').closest('[hidden]'),null,{timeout:60000});
    const [d]=await Promise.all([page.waitForEvent('download'),page.locator('#download').click()]),file=join(temp,name+'.bin');await d.saveAs(file);
    const s=run('ffmpeg',['-nostdin','-loglevel','error','-i',file,'-ac','1','-ar','48000','-f','f32le','-']),pcm=new Float32Array(s.buffer.slice(s.byteOffset,s.byteOffset+(s.length&~3)));
    const tone=(hz,at)=>{let r=0,i=0;for(let n=0;n<480;n++){const a=2*Math.PI*hz*n/48000;r+=pcm[at+n]*Math.cos(a);i+=pcm[at+n]*Math.sin(a);}return 2*Math.hypot(r,i)/480;};
    const found=[];for(let q=0,on=false;q+480<pcm.length;q+=240){const v=tone(1000,q)>.12;if(v&&!on)found.push((q+240)/48000);on=v;}
    const off=found.map((v,k)=>Math.round((v-spoken[k]?.[0]-spoken[k]?.[1])*1000));console.log('INFO',name,'beeps at',found.map(v=>v.toFixed(3)).join(' '),'away by',off.join(' '),'ms');
    assert.equal(found.length,3);assert.ok(off.every(v=>Math.abs(v)<=70),'each word is within two pictures of its place: '+off);assert.ok(tone(300,96000)>.03,'the video keeps its own sound');
   }
   step='undo';await click('#undo');await ready();assert.equal(await tracks(),0);
   if(name==='Chromium'){
    // The browser's own test microphone, stopped by hand, with the video's sound on.
    step='device';await page.evaluate(()=>{window.voiceMode='device';document.querySelector('#voiceHear118').checked=true;});await seek(0);await click('#voiceRecord118');
    await page.waitForFunction(()=>/Recording 0:01/.test(document.querySelector('#voiceTime118').textContent));assert.equal(await page.evaluate(()=>document.querySelector('#player').muted),false);await click('#voiceRecord118');await said(/Your voice was added/);await ready();assert.equal(await tracks(),1);
    const own=await page.locator('#audioTracks').textContent();assert.match(own,/Voice 1\.wav/);assert.ok(await page.evaluate(()=>window.opened.every(t=>t.readyState==='ended')));
   }
   // The same in the new look, reached and used by real taps, at two phone sizes.
   step='new look';await page.goto(origin+'/video-studio.html?studio=new');await page.locator('#stage91').waitFor();await page.locator('#files').setInputFiles(clip);await ready();await page.locator('#shape93 [data-aspect=source]').click();
   await page.locator('#tabs91 [data-tab=audio]').click();await page.locator('#chips91 button',{hasText:'Record voice'}).click();
   for(const [width,height] of [[320,568],[390,844]]){await page.setViewportSize({width,height});await page.waitForTimeout(200);const r=await page.evaluate(()=>{const b=document.querySelector('#voiceRecord118').getBoundingClientRect();return {wide:document.documentElement.scrollWidth-innerWidth,w:b.width,h:b.height,right:b.right-innerWidth};});assert.ok(r.wide<=0&&r.h>=43&&r.right<=0,width+': '+JSON.stringify(r));}
   await page.evaluate(()=>{window.voiceMode='beeps';window.beeps=[.4];});await click('#voiceRecord118');await page.waitForFunction(()=>/Recording 0:01/.test(document.querySelector('#voiceTime118').textContent));if(process.env.VOICE_SHOT)await page.screenshot({path:process.env.VOICE_SHOT});await click('#voiceRecord118');await said(/Your voice was added/);await ready();assert.equal(await tracks(),1);assert.ok(await page.evaluate(()=>window.opened.every(t=>t.readyState==='ended')),'the microphone is closed');
   assert.deepEqual(errors,[]);console.log('PASS',name,'voice beside its picture, over a cut, preview and file');
  }catch(e){failed++;console.log('FAIL',name,await browser.contexts()[0]?.pages()[0]?.evaluate(()=>[document.querySelector('#status').textContent,document.querySelector('#voiceTime118').textContent,document.querySelector('#voiceRecord118').textContent,document.querySelector('#voiceRecord118').disabled,window.steps].join(' | ')).catch(()=>''),String(e.stack??e).slice(0,700));}
  finally{await browser.close();}
 }
}finally{if(server.listening)await new Promise(resolve=>server.close(resolve));await rm(temp,{recursive:true,force:true});}
process.exitCode=failed?1:0;
