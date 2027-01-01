// The saved MP4 must really be H.264 and AAC, the formats phone galleries,
// chat apps and Windows accept, at normal speed and at a changed speed. Uses
// the unmodified editor, its default settings and its real Export and Save
// buttons. The Chromium half needs installed Google Chrome: the bundled test
// build has no H.264. This is not proof for a physical phone or for any app.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {waitEditedExport80} from './video-browser-export-fallback.mjs';
import {selectedEngines} from './video-browser-engines.mjs';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const temp=await mkdtemp(join(tmpdir(),'sarah-format-')),clip=join(temp,'clip.mp4'),web=new URL('../../web/',import.meta.url);
const run=(tool,args)=>{const r=spawnSync(tool,args,{encoding:'utf8',timeout:30000,killSignal:'SIGKILL',maxBuffer:32*1024*1024});if(r.error||r.status!==0)throw Error(tool+': '+(r.error??r.stderr));return r.stdout;};
const server=createServer(async(req,res)=>{
 const name=req.url.slice(1).split('?')[0];if(!/^video-[\w-]+\.(html|css|mjs)$/.test(name)){res.writeHead(404).end();return;}
 try{const body=await readFile(new URL(name,web));res.writeHead(200,{'Content-Type':name.endsWith('.html')?'text/html':name.endsWith('.css')?'text/css':'text/javascript'});res.end(body);}catch{res.writeHead(404).end();}
});
let failed=0;
const quit=b=>b&&Promise.race([b.close().catch(()=>{}),new Promise(resolve=>setTimeout(resolve,10000))]);
try{
 run('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i','testsrc=s=640x360:r=30:d=3,drawbox=x=0:y=0:w=64:h=64:color=black:t=fill,drawbox=x=64:y=0:w=64:h=64:color=white:t=fill,drawbox=x=128:y=0:w=64:h=64:color=0x404040:t=fill','-f','lavfi','-i','sine=440:r=48000:d=3','-c:v','libx264','-bf','0','-pix_fmt','yuv420p','-c:a','aac','-shortest','-movflags','+faststart',clip]);
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const origin='http://127.0.0.1:'+server.address().port;
 for(const [name,engine] of selectedEngines([['Chromium',chromium],['WebKit',webkit]])){
  let browser;
  try{
   // Google Chrome on the hosted Mac can stop answering after the automated Save
   // click. Every check therefore gets its own browser, and closing is bounded.
   const launch=()=>engine.launch({headless:process.env.VIDEO_NATIVE_HEADED!=='1',...(name==='Chromium'?{channel:'chrome'}:{})});
   browser=await launch();
   console.log('INFO',name,'browser version',browser.version());
   const wrong=[];
   for(const [speed,webm] of [['1'],['0.5'],['2'],['1',true]])try{
    if(!browser)browser=await launch();
    const page=await browser.newPage({viewport:{width:390,height:844},acceptDownloads:true}),errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(()=>{const made=window.__made=new Map(),create=URL.createObjectURL;URL.createObjectURL=b=>{const u=create.call(URL,b);made.set(u,b);return u;};});
    await page.goto(origin+'/video-studio.html?studio=current');await page.locator('#files').setInputFiles(clip);await page.waitForFunction(()=>!document.querySelector('#editor').disabled);
    await page.locator('#end').fill('2');await page.locator('#trim').click();await page.waitForFunction(()=>/2\.00s/.test(document.querySelector('.clip-range')?.textContent));
    if(speed!=='1'){await page.locator('#clipSpeed').selectOption(speed);await page.waitForFunction(s=>document.querySelector('.clip-range').textContent.includes(s+'×'),speed);}
    assert.equal(await page.locator('#export').isEnabled(),true,await page.locator('#exportHint').textContent());
    if(webm){await page.locator('#export51Controls').evaluate(e=>{e.open=true;});await page.locator('#exportFormat51').selectOption('webm');}
    await page.waitForTimeout(300);assert.equal(await page.locator('#formatNote98').isVisible(),false,'no warning where H.264 and AAC can be made');
    await page.locator('#export').click();await waitEditedExport80(page);
    const details=await page.locator('#result-details').textContent(),file=join(temp,name+speed+(webm?'webm':'')+'.bin');
    // The exact bytes behind the Save button.
    const bytes=await page.evaluate(async()=>{const b=window.__made.get(document.querySelector('#download').href);return await new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(r.result.slice(r.result.indexOf(';base64,')+8));r.onerror=()=>no(r.error);r.readAsDataURL(b);});}).catch(e=>{throw Error('reading the result: '+e.message);});
    await writeFile(file,Buffer.from(bytes,'base64'));
    const info=JSON.parse(run('ffprobe',['-v','error','-count_frames','-show_streams','-show_format','-of','json',file])),v=info.streams.find(s=>s.codec_type==='video'),a=info.streams.find(s=>s.codec_type==='audio');
    const want=2/Number(speed),facts={speed,format:info.format.format_name,video:v?.codec_name,profile:v?.profile,level:v?.level,pixels:v?.pix_fmt,audio:a?.codec_name,seconds:Number(info.format.duration),frames:Number(v?.nb_read_frames)};
    console.log('INFO',name,JSON.stringify(facts));
    if(webm){assert.match(facts.format,/webm/);assert.match(facts.video,/^vp[89]$/);}else{assert.match(facts.format,/mp4/);assert.equal(facts.video,'h264');}
    // Phones and Windows play 8-bit 4:2:0. Chrome on a Mac stores it with full
    // range (ffmpeg calls that yuvj420p), others with limited range. Either is
    // fine only if the file says which one it is. A wrong label moves grey by 7
    // or more, so the colours are checked too.
    assert.match(facts.pixels,/^yuvj?420p$/);
    const box=x=>[...spawnSync('ffmpeg',['-nostdin','-loglevel','error','-ss','0.5','-i',file,'-frames:v','1','-vf','crop=iw/20:ih/12:iw*'+x+':ih/24,scale=1:1:flags=area,format=rgb24','-f','rawvideo','-'],{timeout:30000,killSignal:'SIGKILL'}).stdout];
    const tones={black:box(.025),white:box(.125),grey:box(.225)};console.log('INFO',name,speed,JSON.stringify(tones));
    for(const [tone,want] of [['black',0],['white',255],['grey',64]])assert.ok(tones[tone].length===3&&tones[tone].every(v=>Math.abs(v-want)<=5),tone+' became '+tones[tone]);
    // The saved file must also look like the clip in this same browser.
    const seen=[];for(const f of [clip,file])seen.push(await page.evaluate(async b64=>{const v=document.createElement('video');v.muted=true;v.playsInline=true;v.style.cssText='position:fixed;left:0;top:0;width:64px';document.body.append(v);v.src=URL.createObjectURL(new Blob([Uint8Array.from(atob(b64),c=>c.charCodeAt(0))]));await new Promise((ok,no)=>{v.onloadeddata=ok;v.onerror=()=>no(Error('playback'));});v.currentTime=.5;await new Promise(ok=>{v.onseeked=ok;});await new Promise(ok=>setTimeout(ok,300));const c=document.createElement('canvas');c.width=640;c.height=360;const g=c.getContext('2d');g.drawImage(v,0,0,640,360);const d=g.getImageData(0,32,640,1).data;v.remove();return [32,96,160].map(x=>d[x*4]);},(await readFile(f)).toString('base64')));
    console.log('INFO',name,speed,'played here: clip',seen[0].join(),'saved',seen[1].join());assert.ok(seen[0].every((v,i)=>Math.abs(v-seen[1][i])<=6),'saved file looks different here: '+JSON.stringify(seen));
    assert.equal(facts.audio,webm?'opus':'aac');
    assert.ok(Math.abs(facts.seconds-want)<.25,'length');assert.equal(facts.frames,want*30,'every picture is there');
    // The sound keeps its pitch at every speed and is not silent.
    // A tool error must never read as silence, so its exit code is checked.
    const heard=spawnSync('ffmpeg',['-nostdin','-loglevel','error','-ss','0.2','-t','0.5','-i',file,'-map','0:a','-ac','1','-ar','48000','-f','f32le','-'],{timeout:30000,killSignal:'SIGKILL',maxBuffer:32*1024*1024});
    if(heard.error||heard.status!==0)throw Error('ffmpeg: '+(heard.error??heard.stderr));
    const pcm=heard.stdout,s=new Float32Array(pcm.buffer.slice(pcm.byteOffset,pcm.byteOffset+pcm.length-pcm.length%4));assert.ok(s.length>12000,'decoded sound '+s.length);
    let crossings=0,energy=0;for(let i=1;i<s.length;i++){energy+=s[i]**2;if(s[i-1]<0&&s[i]>=0)crossings++;}
    assert.ok(Math.sqrt(energy/s.length)>.01,'sound level '+Math.sqrt(energy/s.length));const hz=crossings/(s.length/48000);assert.ok(Math.abs(hz-440)<25,'pitch '+hz);
    if(!webm)assert.match(details,/H\.264 and AAC: the most widely supported format/);assert.deepEqual(errors,[]);
    // The Save button itself. Automated Google Chrome on the hosted Mac did not
    // answer the click within 30 seconds, so there it is reported, not required;
    // Safari's engine must save the same bytes.
    const saving=async()=>{const [d]=await Promise.all([page.waitForEvent('download',{timeout:10000}),page.locator('#download').click({timeout:10000})]);const copy=join(temp,name+speed+'-saved.bin');await d.saveAs(copy);assert.ok((await readFile(copy)).equals(await readFile(file)),'saved bytes');};
    console.log('INFO',name,speed,'sound checked, now saving');
    if(name==='WebKit')await saving();else await saving().then(()=>console.log('INFO',name,'Save button wrote the same bytes'),e=>console.log('INFO',name,'Save button NOT PROVEN here:',String(e.message).split('\n')[0]));
   }catch(e){wrong.push(speed+'x'+(webm?' WebM':'')+': '+String(e.message).slice(0,300));}
   finally{await quit(browser);browser=null;}
   if(wrong.length)throw Error(wrong.join(' | '));
   console.log('PASS',name,'default export is H.264 and AAC at 1x, 0.5x and 2x; WebM keeps the same tones');
  }catch(e){failed++;console.log('FAIL',name,String(e.message).slice(0,600));}
  finally{await quit(browser);}
 }
}finally{if(server.listening)await new Promise(resolve=>server.close(resolve));await rm(temp,{recursive:true,force:true});}
// Ends a browser that did not close; the result is already decided.
process.exit(failed?1:0);
