// The saved MP4 must really be H.264 and AAC, the formats phone galleries,
// chat apps and Windows accept, at normal speed and at a changed speed. Uses
// the unmodified editor, its default settings and its real Export and Save
// buttons. The Chromium half needs installed Google Chrome: the bundled test
// build has no H.264. This is not proof for a physical phone or for any app.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {waitEditedExport80} from './video-browser-export-fallback.mjs';
import {selectedEngines} from './video-browser-engines.mjs';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const temp=await mkdtemp(join(tmpdir(),'sarah-format-')),clip=join(temp,'clip.mp4'),web=new URL('../../web/',import.meta.url);
const run=(tool,args)=>{const r=spawnSync(tool,args,{encoding:'utf8',timeout:30000,maxBuffer:32*1024*1024});if(r.error||r.status!==0)throw Error(tool+': '+(r.error??r.stderr));return r.stdout;};
const server=createServer(async(req,res)=>{
 const name=req.url.slice(1);if(!/^video-[\w-]+\.(html|css|mjs)$/.test(name)){res.writeHead(404).end();return;}
 try{const body=await readFile(new URL(name,web));res.writeHead(200,{'Content-Type':name.endsWith('.html')?'text/html':name.endsWith('.css')?'text/css':'text/javascript'});res.end(body);}catch{res.writeHead(404).end();}
});
let failed=0;
try{
 run('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i','testsrc=s=640x360:r=30:d=3','-f','lavfi','-i','sine=440:r=48000:d=3','-c:v','libx264','-bf','0','-pix_fmt','yuv420p','-c:a','aac','-shortest','-movflags','+faststart',clip]);
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const origin='http://127.0.0.1:'+server.address().port;
 for(const [name,engine] of selectedEngines([['Chromium',chromium],['WebKit',webkit]])){
  let browser;
  try{
   browser=await engine.launch({headless:process.env.VIDEO_NATIVE_HEADED!=='1',...(name==='Chromium'?{channel:'chrome'}:{})});
   console.log('INFO',name,'browser version',browser.version());
   for(const speed of ['1','0.5','2']){
    const page=await browser.newPage({viewport:{width:390,height:844},acceptDownloads:true}),errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.goto(origin+'/video-studio.html');await page.locator('#files').setInputFiles(clip);await page.waitForFunction(()=>!document.querySelector('#editor').disabled);
    await page.locator('#end').fill('2');await page.locator('#trim').click();await page.waitForFunction(()=>/2\.00s/.test(document.querySelector('.clip-range')?.textContent));
    if(speed!=='1'){await page.locator('#clipSpeed').selectOption(speed);await page.waitForFunction(s=>document.querySelector('.clip-range').textContent.includes(s+'×'),speed);}
    assert.equal(await page.locator('#export').isEnabled(),true,await page.locator('#exportHint').textContent());
    await page.locator('#export').click();await waitEditedExport80(page);
    const details=await page.locator('#result-details').textContent(),event=page.waitForEvent('download');await page.locator('#download').click();
    const file=join(temp,name+speed+'.bin');await(await event).saveAs(file);
    const info=JSON.parse(run('ffprobe',['-v','error','-count_frames','-show_streams','-show_format','-of','json',file])),v=info.streams.find(s=>s.codec_type==='video'),a=info.streams.find(s=>s.codec_type==='audio');
    const want=2/Number(speed),facts={speed,format:info.format.format_name,video:v?.codec_name,profile:v?.profile,level:v?.level,pixels:v?.pix_fmt,audio:a?.codec_name,seconds:Number(info.format.duration),frames:Number(v?.nb_read_frames)};
    console.log('INFO',name,JSON.stringify(facts));
    assert.match(facts.format,/mp4/);assert.equal(facts.video,'h264');assert.equal(facts.pixels,'yuv420p');assert.equal(facts.audio,'aac');
    assert.ok(Math.abs(facts.seconds-want)<.25,'length');assert.ok(facts.frames>want*20,'frames');
    // The sound keeps its pitch at every speed and is not silent.
    const pcm=spawnSync('ffmpeg',['-nostdin','-loglevel','error','-ss','.2','-t','.5','-i',file,'-map','0:a','-ac','1','-ar','48000','-f','f32le','-'],{maxBuffer:32*1024*1024}).stdout,s=new Float32Array(pcm.buffer.slice(pcm.byteOffset,pcm.byteOffset+pcm.length-pcm.length%4));
    let crossings=0,energy=0;for(let i=1;i<s.length;i++){energy+=s[i]**2;if(s[i-1]<0&&s[i]>=0)crossings++;}
    assert.ok(Math.sqrt(energy/s.length)>.01,'sound');const hz=crossings/(s.length/48000);assert.ok(Math.abs(hz-440)<25,'pitch '+hz);
    assert.match(details,/H\.264 and AAC: the most widely supported format/);assert.deepEqual(errors,[]);await page.close();
   }
   console.log('PASS',name,'default export is H.264 and AAC at 1x, 0.5x and 2x');
  }catch(e){failed++;console.log('FAIL',name,String(e.message).slice(0,600));}
  finally{await browser?.close();}
 }
}finally{if(server.listening)await new Promise(resolve=>server.close(resolve));await rm(temp,{recursive:true,force:true});}
process.exitCode=failed?1:0;
