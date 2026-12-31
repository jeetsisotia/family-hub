// W115: the export screen of the new look on phones, by touch. Size, smoothness
// and sound do what they say in the saved file: a sound switched off is really
// silent, with a song too, and the edit itself keeps its sound.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {selectedEngines} from './video-browser-engines.mjs';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const temp=await mkdtemp(join(tmpdir(),'sarah-export-')),web=new URL('../../web/',import.meta.url);
const run=(tool,args)=>{const r=spawnSync(tool,args,{timeout:60000,maxBuffer:256*1024*1024});if(r.error||r.status!==0)throw Error(tool+': '+(r.error??r.stderr));return r.stdout;};
const ff=args=>run('ffmpeg',['-nostdin','-loglevel','error','-y',...args]);
const server=createServer(async(req,res)=>{
 const name=req.url.slice(1).split('?')[0];if(!/^video-[\w-]+\.(html|css|mjs)$/.test(name)){res.writeHead(404).end();return;}
 try{const body=await readFile(new URL(name,web));res.writeHead(200,{'Content-Type':name.endsWith('.html')?'text/html':name.endsWith('.css')?'text/css':'text/javascript'});res.end(body);}catch{res.writeHead(404).end();}
});
function measure(path){
 const v=JSON.parse(run('ffprobe',['-v','error','-count_frames','-select_streams','v','-show_entries','stream=width,height,nb_read_frames','-of','json',path])).streams[0];
 const raw=run('ffmpeg',['-nostdin','-loglevel','error','-i',path,'-map','0:a','-ac','1','-ar','48000','-f','f32le','-']),pcm=new Float32Array(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.length));
 return {width:v.width,height:v.height,frames:Number(v.nb_read_frames),seconds:pcm.length/48000,loudest:pcm.reduce((a,x)=>Math.max(a,Math.abs(x)),0)};
}
let failed=0;
try{
 ff(['-f','lavfi','-i','testsrc2=s=960x540:r=30:d=3','-f','lavfi','-i','sine=f=1000:r=48000:d=3','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac',join(temp,'clip.mp4')]);
 ff(['-f','lavfi','-i','sine=f=2500:r=44100:d=70','-c:a','libmp3lame',join(temp,'song.mp3')]);
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const origin='http://127.0.0.1:'+server.address().port;
 for(const [name,engine] of selectedEngines([['Chromium',chromium],['WebKit',webkit]])){
  let browser;try{
   browser=await engine.launch({headless:process.env.VIDEO_NATIVE_HEADED!=='1'});
   const context=await browser.newContext({viewport:{width:390,height:664},hasTouch:true,...(name==='Chromium'||name==='WebKit'?{isMobile:true}:{}),acceptDownloads:true}),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.goto(origin+'/video-studio.html?studio=new');await page.locator('#stage91').waitFor();await page.locator('#files').setInputFiles(join(temp,'clip.mp4'));
   const ready=()=>page.waitForFunction(()=>!document.querySelector('#editor').disabled&&document.querySelector('#clips').children.length>0);await ready();
   await page.evaluate(()=>document.querySelector('.toast91 button')?.click());await page.locator('#openExport91').tap();
   const pressed=id=>page.locator('#'+id+' [aria-pressed=true]').evaluateAll(e=>e.map(x=>x.dataset.value).join()),say=()=>page.locator('#exportSay115').textContent(),says=re=>page.waitForFunction(r=>new RegExp(r).test(document.querySelector('#exportSay115').textContent),re,{timeout:8000}).catch(async()=>{throw Error('wanted '+re+', got '+await say()+' / '+await page.locator('#exportHint').textContent());});
   await says('as it is');assert.equal(await page.locator('#export').textContent(),'Save original');assert.equal(await pressed('sizes115'),'standard');assert.equal(await pressed('rates115'),'30');
   assert.deepEqual(await page.locator('#sizes115 button').evaluateAll(b=>b.filter(x=>x.disabled).map(x=>x.dataset.value)),['fullhd','qhd','uhd'],'a 960 px video has nothing for the large sizes');assert.deepEqual(await page.locator('#sizes115 button span').allTextContents(),['Small','Medium','HD','No gain','No gain','No gain']);
   // Every phone shape: the save button and the choices are in reach.
   for(const [width,height] of [[390,664],[320,568],[430,932],[844,390]]){
    await page.setViewportSize({width,height});await page.waitForTimeout(250);await page.locator('#sheet91').evaluate(e=>{e.scrollTop=0;});
    const at=await page.evaluate(()=>{const s=document.querySelector('#sheet91').getBoundingClientRect(),b=document.querySelector('#export').getBoundingClientRect(),small=[...document.querySelectorAll('#sizes115 button,#rates115 button,#exportSoundRow115,#export')].filter(e=>{const r=e.getBoundingClientRect();return r.width<44||r.height<44;}).length,cut=[...document.querySelectorAll('.pick115 b,.pick115 span')].filter(e=>e.scrollWidth>e.parentElement.clientWidth+1).length;
     return {save:b.bottom<=s.bottom+1&&b.top>=s.top-1&&document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)?.closest('#export')!==null,small,cut,side:document.documentElement.scrollWidth-innerWidth};});
    assert.deepEqual(at,{save:true,small:0,cut:0,side:0},name+' '+width+'x'+height);
    for(const e of ['#sizes115','#rates115','#exportSoundRow115','#exportSay115']){await page.locator(e).evaluate(x=>x.scrollIntoView({block:'start'}));await page.waitForTimeout(60);
     const free=await page.locator(e).evaluate(x=>{const r=x.getBoundingClientRect(),b=document.querySelector('#export').getBoundingClientRect();return r.bottom<=b.top+1||r.top>=b.bottom-1;});assert.ok(free,name+' '+width+'x'+height+': '+e+' stays under the save button');}
   }
   await page.setViewportSize({width:390,height:664});await page.waitForTimeout(250);
   // Lists and buttons are one choice, whichever is used.
   await page.locator('#rates115 [data-value="60"]').tap();assert.equal(await page.locator('#exportFPS51').inputValue(),'60');
   await page.locator('#sizes115 [data-value=compact]').tap();assert.equal(await page.locator('#exportProfile').inputValue(),'compact');
   await page.evaluate(()=>{for(const [id,value] of [['exportFPS51','30'],['exportEngine52','offline']]){const e=document.getElementById(id);e.value=value;e.dispatchEvent(new Event('change',{bubbles:true}));}});
   assert.equal(await pressed('rates115'),'30');
   await page.locator('#audioFiles').setInputFiles(join(temp,'song.mp3'));await page.waitForFunction(()=>document.querySelector('#audioTracks').children.length>0&&!document.querySelector('#editor').disabled);
   const words=await page.locator('#exportHint').textContent();assert.ok(words.length>20&&!/WebCodecs|Real-time with audio/.test(words),'reason in plain words: '+words);
   await page.evaluate(()=>{const e=document.getElementById('exportEngine52');e.value='realtime';e.dispatchEvent(new Event('change',{bubbles:true}));});
   if(!await page.evaluate(()=>typeof MediaRecorder==='function')){assert.deepEqual(errors,[]);console.log('SKIP',name,'saving: no recorder on this system');console.log('PASS',name,'export screen, choices only');continue;}
   if(name==='Chromium')await page.evaluate(()=>{const e=document.getElementById('exportFormat51');e.value='webm';e.dispatchEvent(new Event('change',{bubbles:true}));});
   const save=async what=>{
    await page.waitForFunction(()=>!document.querySelector('#export').disabled,null,{timeout:15000}).catch(async()=>{throw Error(what+': '+await page.locator('#exportHint').textContent());});
    await page.locator('#export').tap();if(await page.waitForFunction(()=>!document.querySelector('#export-panel').hidden,null,{timeout:2000}).then(()=>true,()=>false)){await page.waitForTimeout(60);const seen=await page.locator('#cancel').evaluate(e=>{const r=e.getBoundingClientRect();return !r.height||document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===e;});assert.ok(seen,what+': Cancel is in view while saving');}
    await page.waitForFunction(()=>document.querySelector('#export-panel').hidden,null,{timeout:60000});
    assert.equal(await page.locator('#download').isVisible(),true,what+': '+await page.locator('#status').textContent());
    await page.waitForTimeout(150);assert.ok(await page.locator('#download').evaluate(e=>{const r=e.getBoundingClientRect();return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===e;}),what+': the finished video is in view without scrolling');
    const event=page.waitForEvent('download');await page.locator('#download').tap();const path=join(temp,name+what);await(await event).saveAs(path);const r=measure(path);console.log('INFO',name,what,JSON.stringify(r));
    assert.deepEqual([r.width,r.height],[640,360],what);assert.ok(Math.abs(r.frames-90)<=3,what+': '+r.frames+' pictures');assert.ok(Math.abs(r.seconds-3)<.15,what+': '+r.seconds+' s');return r.loudest;
   };
   await says('640 × 360 · 30 pictures a second · .* · 0:03 · up to about');assert.doesNotMatch(await say(),/no sound/);assert.equal(await page.locator('#export').textContent(),'Export video');
   assert.ok(await save('song with sound')>.05,'the sound is in the file');
   const state=()=>page.evaluate(()=>[document.querySelector('#undo').disabled,document.querySelector('#audioTracks').textContent,document.querySelector('#volume')?.value].join('|')),before=await state();
   await page.locator('#exportSound115').tap();await says('no sound$');assert.equal(await page.locator('#result').isHidden(),true,'the older result is gone');
   assert.ok(await save('song without sound')<.001,'silent, song included');assert.equal(await state(),before,'the edit keeps its sound');
   // Only the clip: an unedited video is made anew, not copied with its sound.
   await page.locator('#undo').tap();await page.waitForFunction(()=>!document.querySelector('#audioTracks').children.length&&!document.querySelector('#editor').disabled);
   assert.ok(await save('clip without sound')<.001,'silent clip');
   await page.locator('#exportSound115').tap();await page.waitForFunction(()=>!/no sound/.test(document.querySelector('#exportSay115').textContent));assert.ok(await save('clip with sound')>.05,'sound is back');
   assert.deepEqual(errors,[]);console.log('PASS',name,'export screen: size, smoothness and sound do what they say');
  }catch(error){failed=1;console.error('FAIL',name,error);}finally{await browser?.close().catch(()=>{});}
 }
}finally{server.close();await rm(temp,{recursive:true,force:true});}
process.exitCode=failed;
