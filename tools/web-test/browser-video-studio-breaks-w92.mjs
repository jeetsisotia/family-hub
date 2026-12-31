// Leaving the page during an export (a call, a locked screen, another app) must
// not lose it; a silent recording must not be saved; an untouched original is
// saved without the place it was filmed. The editor is unmodified. Hiding the
// page is simulated: this is not proof for a physical phone.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm,copyFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {recorderFirst93} from './video-browser-export-fallback.mjs';
import {selectedEngines} from './video-browser-engines.mjs';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const temp=await mkdtemp(join(tmpdir(),'sarah-breaks-')),web=new URL('../../web/',import.meta.url);
const run=(tool,args,encoding='utf8')=>{const r=spawnSync(tool,args,{encoding,timeout:60000,maxBuffer:256*1024*1024});if(r.error||r.status!==0)throw Error(tool+': '+(r.error??r.stderr));return r.stdout;};
const server=createServer(async(req,res)=>{
 const name=req.url.slice(1).split('?')[0];if(!/^video-[\w-]+\.(html|css|mjs)$/.test(name)){res.writeHead(404).end();return;}
 try{const body=await readFile(new URL(name,web));res.writeHead(200,{'Content-Type':name.endsWith('.html')?'text/html':name.endsWith('.css')?'text/css':'text/javascript'});res.end(body);}catch{res.writeHead(404).end();}
});
const frames=path=>Number(run('ffprobe',['-v','error','-count_frames','-select_streams','v','-show_entries','stream=nb_read_frames','-of','default=nw=1:nk=1',path]));
const loud=path=>{const b=run('ffmpeg',['-nostdin','-loglevel','error','-i',path,'-map','0:a','-ac','1','-f','f32le','-'],'buffer');let top=0;for(let i=0;i+4<=b.length;i+=4)top=Math.max(top,Math.abs(b.readFloatLE(i)));return top;};
const pictures=path=>run('ffmpeg',['-nostdin','-loglevel','error','-i',path,'-map','0','-c','copy','-f','streamhash','-']);
let failed=0;
try{
 for(let i=0;i<2;i++)run('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i',`testsrc${i+1===2?'2':''}=s=640x360:r=30:d=2`,'-f','lavfi','-i','sine=440:r=48000:d=2','-c:v','libx264','-bf','0','-pix_fmt','yuv420p','-c:a','aac','-shortest',join(temp,i+'.mp4')]);
 // A place at sea, written the way phones write it.
 run('ffmpeg',['-nostdin','-loglevel','error','-y','-i',join(temp,'0.mp4'),'-c','copy','-metadata','location=+00.0000+000.0000/',join(temp,'place.mov')]);
 run('ffmpeg',['-nostdin','-loglevel','error','-y','-i',join(temp,'0.mp4'),'-c','copy','-movflags','use_metadata_tags','-metadata','com.apple.quicktime.location.ISO6709=+00.0000+000.0000/','-metadata','com.apple.quicktime.model=Test phone',join(temp,'iphone.mp4')]);
 // The same film under the other name a phone uses, and one whose kind the phone did not say.
 await copyFile(join(temp,'iphone.mp4'),join(temp,'camera.m4v'));
 for(const f of ['place.mov','iphone.mp4','camera.m4v'])assert.ok((await readFile(join(temp,f))).toString('latin1').includes('+00.0000+000.0000'),'the sample holds a place');
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const origin='http://127.0.0.1:'+server.address().port;
 for(const [name,engine] of selectedEngines([['Chromium',chromium],['WebKit',webkit]])){
  let browser;try{
   browser=await engine.launch({headless:process.env.VIDEO_NATIVE_HEADED!=='1'});
   const open=async(files,setup,live=false)=>{
    const page=await browser.newPage({viewport:{width:390,height:844},acceptDownloads:true});page.errors=[];page.on('pageerror',e=>page.errors.push(e.message));if(live)await recorderFirst93(page);if(setup)await page.addInitScript(setup);
    await page.goto(origin+'/video-studio.html?studio=current');
    for(const [i,f] of files.entries()){await page.locator('#files').setInputFiles(join(temp,f));await page.waitForFunction(n=>document.querySelectorAll('#clips li').length===n&&!document.querySelector('#editor').disabled,i+1);}
    return page;
   };
   const save=async(page,stem)=>{const event=page.waitForEvent('download');await page.locator('#download').click();const path=join(temp,name+stem);await(await event).saveAs(path);return path;};
   const hide=(page,on)=>page.evaluate(on=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>on});Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>on?'hidden':'visible'});document.dispatchEvent(new Event('visibilitychange'));},on);
   const text=page=>page.locator('#status').textContent();
   // 1. The place is removed; picture and sound are the same bytes.
   for(const f of ['place.mov','iphone.mp4','camera.m4v']){
    const page=await open([f]);await page.locator('#export').click();await page.locator('#result').waitFor({state:'visible'});
    assert.match(await page.locator('#result-details').textContent(),/place of filming and phone details were removed/);
    const saved=await save(page,f),bytes=await readFile(saved),original=await readFile(join(temp,f));
    assert.equal(bytes.length,original.length);assert.ok(!/00\.0000|Test phone|ISO6709/.test(bytes.toString('latin1')),'nothing of the place is left');assert.equal(pictures(saved),pictures(join(temp,f)),'picture and sound are unchanged');
    assert.deepEqual(page.errors,[]);await page.close();
   }
   const plain=await open(['0.mp4']);await plain.locator('#export').click();await plain.locator('#result').waitFor({state:'visible'});
   assert.ok((await readFile(await save(plain,'plain.mp4'))).equals(await readFile(join(temp,'0.mp4'))),'an original without a place stays the same file');await plain.close();
   console.log('PASS',name,'an untouched original is saved without its place');
   if(!await (async()=>{const p=await browser.newPage();await p.goto(origin+'/video-studio.html?studio=current');const yes=await p.evaluate(()=>typeof MediaRecorder==='function');await p.close();return yes;})()){console.log('SKIP',name,'has no recorder on this system');continue;}
   const start=async(page,values={})=>{await page.evaluate(values=>{for(const [id,value] of Object.entries(values)){const e=document.getElementById(id);e.value=value;e.dispatchEvent(new Event('change',{bubbles:true}));}},{exportProfile:'compact',exportFormat51:name==='WebKit'?'mp4':'webm',...values});await page.waitForFunction(()=>!document.querySelector('#export').disabled);await page.locator('#export').click();};
   // An export that ended instead of moving on says why at once.
   const moving=async(page,share=.2)=>{
    await page.waitForFunction(share=>document.querySelector('#progress').value>share||document.querySelector('#export-panel').hidden,share).catch(async e=>{throw Error('The export did not move: '+JSON.stringify(await page.evaluate(()=>({status:document.querySelector('#status').textContent,progress:document.querySelector('#progress').value,shown:document.querySelector('#progressText')?.textContent,hidden:document.hidden,errors:null,videos:[...document.querySelectorAll('video')].map(v=>[v.currentTime,v.readyState,v.paused,v.seeking])}))),{cause:e});});
    assert.equal(await page.locator('#export-panel').isHidden(),false,'the export ended early: '+await text(page));
   };
   const done=page=>page.waitForFunction(()=>document.querySelector('#export-panel').hidden,null,{timeout:90000});
   // 2. Exact rendering waits while the page is away and then goes on.
   {const page=await open(['0.mp4','1.mp4']);await start(page);await moving(page,.3);await hide(page,true);await page.waitForTimeout(600);
    const at=await page.locator('#progress').evaluate(e=>e.value);await page.waitForTimeout(1200);assert.equal(await page.locator('#progress').evaluate(e=>e.value),at,'nothing moves while the page is away');assert.equal(await page.locator('#export-panel').isHidden(),false,'the export is still there');
    assert.equal(await page.evaluate(()=>{const e=new Event('beforeunload',{cancelable:true});window.dispatchEvent(e);return e.defaultPrevented;}),true,'leaving asks first');
    await hide(page,false);assert.match(await text(page),/continues where it stopped/);await done(page);const path=await save(page,'waited');assert.equal(frames(path),120);assert.ok(loud(path)>.05);
    assert.equal(await page.evaluate(()=>{const e=new Event('beforeunload',{cancelable:true});window.dispatchEvent(e);return e.defaultPrevented;}),false);assert.deepEqual(page.errors,[]);await page.close();}
   // 3. Cancelling while away still cancels.
   {const page=await open(['0.mp4','1.mp4']);await start(page);await moving(page);await hide(page,true);await page.evaluate(()=>document.querySelector('#cancel').click());await done(page);assert.match(await text(page),/Export cancelled/);await hide(page,false);assert.equal(await page.locator('#download').isVisible(),false);await page.close();}
   // 4. A real-time recording starts again after the page returns. Exact rendering
   // reports that it is unavailable until then, because some browsers prefer it.
   // A busy machine can skip playback before the page leaves. With exact rendering
   // unavailable the only right answer is a refusal: check it, then try again.
   {let page;for(let attempt=1;;attempt++){
     page=await open(['0.mp4'],()=>{if(typeof VideoEncoder!=='function')return;const real=VideoEncoder.isConfigSupported.bind(VideoEncoder);window.__live=true;VideoEncoder.isConfigSupported=async c=>window.__live?{supported:false,config:c}:real(c);});await start(page);
     // Leaving and asking whether the export still runs is one step, so an end after it is never taken for an earlier one.
     let left=false;try{await moving(page);left=await page.evaluate(()=>{if(document.querySelector('#export-panel').hidden)return false;Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>'hidden'});document.dispatchEvent(new Event('visibilitychange'));return true;});if(left)break;throw Error('the export ended before the page left: '+await text(page));}catch(e){
      const said=await text(page);if(attempt===3||!await page.locator('#export-panel').isHidden()||!/^(Playback time jumped during export|This device plays the video slower than real time|Decoded playback was interrupted|Playback did not start in time|Playback advanced before capture could start|Audio and video clocks diverged)/.test(said))throw e;
      assert.match(said,/No file was saved/);assert.equal(await page.locator('#download').isVisible(),false,'a refused recording is not offered');assert.deepEqual(page.errors,[]);console.log('INFO',name,'refused before the page left:',said.slice(0,120));await page.close();
     }
    }
    await page.waitForTimeout(500);assert.equal(await page.locator('#export-panel').isHidden(),false);// Every message is written down: a fast export can replace it before the test looks.
    await page.evaluate(()=>{window.__live=false;const at=performance.now(),said=window.__said=[];new MutationObserver(()=>{const text=document.querySelector('#status').textContent;if(said.at(-1)?.[1]!==text)said.push([Math.round(performance.now()-at),text]);}).observe(document.querySelector('#status'),{childList:true,characterData:true,subtree:true});});await hide(page,false);
    await page.waitForFunction(()=>window.__said.some(x=>/starts again/.test(x[1]))).catch(async e=>{throw Error('No new start: '+JSON.stringify(await page.evaluate(()=>window.__said)),{cause:e});});await done(page);assert.equal(await page.locator('#download').isVisible(),true,await text(page));const path=await save(page,'again');assert.ok(Math.abs(frames(path)-60)<=20);assert.ok(loud(path)>.05);assert.deepEqual(page.errors,[]);{const said=await page.evaluate(()=>window.__said);assert.match(said.at(-2)[1],/starts again/,'the reason stays until the video is ready');}console.log('INFO',name,'messages after coming back',JSON.stringify(await page.evaluate(()=>window.__said)));await page.close();}
   console.log('PASS',name,'an export survives leaving the page');
   // 5. A recorder that gets no sound: rendered exactly instead, never saved silent.
   {const page=await open(['0.mp4'],()=>{const real=AudioNode.prototype.connect;AudioNode.prototype.connect=function(to,...rest){return typeof MediaStreamAudioDestinationNode==='function'&&to instanceof MediaStreamAudioDestinationNode?to:real.call(this,to,...rest);};},true);
    await start(page);await done(page);const visible=await page.locator('#download').isVisible();if(visible)assert.ok(loud(await save(page,'silent'))>.05,'the saved file has sound');else assert.match(await text(page),/No file was saved/);console.log('INFO',name,visible?'rendered exactly instead':'refused');await page.close();}
   // 6. A recorder that never reports its end: rendered exactly instead, or refused with a reason.
   {const page=await open(['0.mp4'],()=>{const real=MediaRecorder.prototype.stop;MediaRecorder.prototype.stop=function(){this.onstop=null;return real.call(this);};},true);
    await start(page);await done(page);if(await page.locator('#download').isVisible()){assert.match(await page.locator('#result-details').textContent(),/frame by frame/);assert.equal(frames(await save(page,'unfinished')),60);}else assert.match(await text(page),/No file was saved/);assert.deepEqual(page.errors,[]);await page.close();}
   console.log('PASS',name,'a silent recording is not saved');
  }catch(e){failed++;console.log('FAIL',name,String(e.stack??e).slice(0,700));}finally{await browser?.close();}
 }
}finally{if(server.listening)await new Promise(resolve=>server.close(resolve));await rm(temp,{recursive:true,force:true});}
process.exitCode=failed?1:0;
