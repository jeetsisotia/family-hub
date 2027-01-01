// Picture and sound must stay together at every join. Each generated clip has
// a white flash and a beep at the same instant; the saved file is measured with
// FFmpeg. The unmodified editor and its real Export and Save buttons are used.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {selectedEngines} from './video-browser-engines.mjs';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const temp=await mkdtemp(join(tmpdir(),'sarah-sync-')),web=new URL('../../web/',import.meta.url);
const run=(tool,args)=>{const r=spawnSync(tool,args,{timeout:60000,maxBuffer:256*1024*1024});if(r.error||r.status!==0)throw Error(tool+': '+(r.error??r.stderr));return r.stdout;};
const server=createServer(async(req,res)=>{
 const name=req.url.slice(1).split('?')[0];if(!/^video-[\w-]+\.(html|css|mjs)$/.test(name)){res.writeHead(404).end();return;}
 try{const body=await readFile(new URL(name,web));res.writeHead(200,{'Content-Type':name.endsWith('.html')?'text/html':name.endsWith('.css')?'text/css':'text/javascript'});res.end(body);}catch{res.writeHead(404).end();}
});
// Seconds at which each flash and each beep starts.
function marks(path){
 const times=JSON.parse(run('ffprobe',['-v','error','-select_streams','v','-show_entries','frame=pts_time','-of','json',path])).frames.map(f=>Number(f.pts_time));
 const grey=run('ffmpeg',['-nostdin','-loglevel','error','-i',path,'-fps_mode','passthrough','-vf','scale=16:9,format=gray','-f','rawvideo','-']);
 assert.equal(grey.length,times.length*144,'every picture decodes');for(let i=1;i<times.length;i++)assert.ok(times[i]>times[i-1],'picture times increase');
 const light=times.map((_,i)=>grey.subarray(i*144,i*144+144).reduce((a,b)=>a+b,0)/144),picture=[];
 for(let i=1;i<light.length;i++)if(light[i]>140&&light[i-1]<=140)picture.push(times[i]);
 // The small marker moves 8 pixels with every source picture, so it names it.
 const strip=run('ffmpeg',['-nostdin','-loglevel','error','-i',path,'-fps_mode','passthrough','-vf','scale=640:360,crop=640:10:0:330,scale=640:1:flags=area,format=gray','-f','rawvideo','-']),shown=times.map((_,i)=>{let sum=0,at=0;for(let x=0;x<640;x++){const v=Math.max(0,strip[i*640+x]-150);sum+=v;at+=v*(x+.5);}return Math.round((at/sum-12)/8);});
 const raw=run('ffmpeg',['-nostdin','-loglevel','error','-i',path,'-map','0:a','-ac','1','-af','aresample=48000:async=1:first_pts=0','-f','f32le','-']),pcm=new Float32Array(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.length)),sound=[];
 let quiet=Infinity;for(let i=0;i<pcm.length;i++)if(Math.abs(pcm[i])>.15){if(quiet>9600)sound.push(i/48000);quiet=0;}else quiet++;
 return {frames:times.length,picture,sound,shown};
}
let failed=0;
try{
 for(const [i,colour] of ['navy','darkgreen','maroon'].entries())run('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i',`color=${colour}:s=640x360:r=30:d=2,drawbox=c=white:h=300:t=fill:enable='between(t,1,1.0999)'[a];color=white:s=8x30:r=30:d=2[b];[a][b]overlay=x=8*n+8:y=320:eval=frame`,'-f','lavfi','-i',"aevalsrc='if(between(t,1,1.1),0.7*sin(2*PI*1000*t),0)':s=48000:d=2",'-c:v','libx264','-bf','0','-pix_fmt','yuv420p','-c:a','aac','-movflags','+faststart',join(temp,i+'.mp4')]);
 const source=marks(join(temp,'0.mp4')).shown,first=source[0];assert.ok(source.length===60&&source.every((n,i)=>n===first+i),'the source names every picture '+source.slice(0,6));
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const origin='http://127.0.0.1:'+server.address().port;
 for(const [name,engine] of selectedEngines([['Chromium',chromium],['WebKit',webkit]])){
  let browser;try{
   browser=await engine.launch({headless:process.env.VIDEO_NATIVE_HEADED!=='1'});
   // Chromium's test build has no AAC, so its half uses WebM.
   for(const [speed,fps] of [['1','30'],['2','30'],['1','60']]){
    const page=await browser.newPage({viewport:{width:390,height:844},acceptDownloads:true}),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(origin+'/video-studio.html?studio=current');
    if(!await page.evaluate(()=>typeof MediaRecorder==='function')){console.log('SKIP',name,'has no recorder on this system');break;}
    for(let i=0;i<3;i++){await page.locator('#files').setInputFiles(join(temp,i+'.mp4'));await page.waitForFunction(n=>document.querySelectorAll('#clips li').length===n&&!document.querySelector('#editor').disabled,i+1);}
    if(speed!=='1')for(let i=0;i<3;i++){await page.locator('#clips button').nth(i).click();await page.waitForFunction(i=>document.querySelectorAll('#clips button')[i]?.getAttribute('aria-pressed')==='true'&&!document.querySelector('#editor').disabled,i);await page.locator('#clipSpeed').selectOption(speed);await page.waitForFunction(({i,speed})=>document.querySelectorAll('.clip-range')[i].textContent.includes(speed+'×'),{i,speed});}
    await page.evaluate(values=>{for(const [id,value] of Object.entries(values)){const e=document.getElementById(id);e.value=value;e.dispatchEvent(new Event('change',{bubbles:true}));}},{exportProfile:'compact',exportFormat51:name==='WebKit'?'mp4':'webm',exportFPS51:fps});
    await page.waitForFunction(()=>!document.querySelector('#export').disabled);await page.locator('#export').click();await page.waitForFunction(()=>document.querySelector('#export-panel').hidden,null,{timeout:90000});
    assert.equal(await page.locator('#download').isVisible(),true,await page.locator('#status').textContent());assert.match(await page.locator('#result-details').textContent(),/Rendered frame by frame for exact timing/);
    const event=page.waitForEvent('download');await page.locator('#download').click();const path=join(temp,name+speed+fps);await(await event).saveAs(path);
    const {frames,picture,sound,shown}=marks(path),frame=1/Number(fps),offsets=picture.map((v,i)=>Math.round((v-sound[i])*1000));console.log('INFO',name,JSON.stringify({speed,fps,frames,picture,offsetMs:offsets}));
    const per=60/Number(speed)*Number(fps)/30,wrong=shown.filter((n,i)=>n!==first+Math.floor((i%per)*Number(speed)*30/Number(fps)+1e-6)).length;console.log('INFO',name,speed+'x',fps+' FPS wrong pictures',wrong,'of',shown.length,'first',shown.slice(0,10).join());
    assert.equal(frames,Math.round(6/Number(speed)*Number(fps)));assert.equal(picture.length,3);assert.equal(sound.length,3);
    picture.forEach((t,i)=>{assert.ok(Math.abs(t-(2*i+1)/Number(speed))<=frame,'flash '+i+' at '+t);assert.ok(Math.abs(t-sound[i])<=frame,'sound '+i+' is '+offsets[i]+' ms from its picture');});
    assert.equal(wrong,0,'every saved picture is the right one');
    assert.deepEqual(errors,[]);await page.close();
    if(fps==='60')console.log('PASS',name,'picture and sound stay within one frame at every join, at 1x, 2x and 60 FPS');
   }
  }catch(e){failed++;console.log('FAIL',name,String(e.message).slice(0,600));}finally{await browser?.close();}
 }
}finally{if(server.listening)await new Promise(resolve=>server.close(resolve));await rm(temp,{recursive:true,force:true});}
process.exitCode=failed?1:0;
