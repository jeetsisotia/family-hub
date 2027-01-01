// W142: a video of more than three minutes. Saved by the exact renderer, piece by
// piece; the last second is as exact as the first. With added sound it says why not.
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {selectedEngines} from './video-browser-engines.mjs';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const SECONDS=Number(process.env.LONG_SECONDS??195),root=new URL('../../web/',import.meta.url),temp=await mkdtemp(join(tmpdir(),'long-w142-')),f=n=>join(temp,n);let failed=0;
const run=(tool,args)=>{const r=spawnSync(tool,args,{timeout:120000,maxBuffer:512*1024*1024});assert.equal(r.status,0,String(r.error??r.stderr));return r.stdout;};
const server=createServer(async(q,r)=>{try{const n=new URL(q.url,'http://x').pathname.slice(1);if(!/^[a-z0-9.-]+$/i.test(n))throw 0;const b=await readFile(new URL(n,root));r.writeHead(200,{'content-type':n.endsWith('.html')?'text/html':n.endsWith('.css')?'text/css':'text/javascript'});r.end(b);}catch{r.writeHead(404).end();}});
// A click at every full second, and every picture carries its own number in sixteen black or white bars.
run('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i',`color=black:s=128x72:r=30:d=${SECONDS},format=yuv420p,geq=lum='if(mod(floor(N/pow(2,floor(X/8))),2),220,30)':cb=128:cr=128,scale=640:360:flags=neighbor,setsar=1`,'-f','lavfi','-i',`aevalsrc=0.05*sin(2*PI*300*t)+0.6*sin(2*PI*1500*t)*exp(-60*mod(t\\,1)):s=48000:d=${SECONDS}`,'-ac','2','-c:v','libx264','-preset','ultrafast','-crf','12','-g','60','-pix_fmt','yuv420p','-c:a','aac',f('long.mp4')]);
const numbers=file=>{const raw=run('ffmpeg',['-nostdin','-loglevel','error','-i',file,'-vf','scale=16:1:flags=area,format=gray','-fps_mode','passthrough','-f','rawvideo','-']),out=[];for(let i=0;i+16<=raw.length;i+=16)out.push([...raw.subarray(i,i+16)].reduce((n,v,k)=>n+(v>125?2**k:0),0));return out;};
// How late the click of every full second is, in milliseconds.
const clicks=file=>{const raw=run('ffmpeg',['-nostdin','-loglevel','error','-i',file,'-map','0:a','-ac','1','-ar','48000','-f','f32le','-']),pcm=new Float32Array(raw.buffer.slice(raw.byteOffset,raw.byteOffset+(raw.byteLength&~3))),out=[];for(let s=1;s<SECONDS;s++){const from=s*48000-4800,level=[];for(let i=0;i<9600-96;i+=12){let a=0,b=0;for(let k=0;k<96;k++){const v=pcm[from+i+k]??0,w=2*Math.PI*1500*k/48000;a+=v*Math.cos(w);b+=v*Math.sin(w);}level.push(Math.hypot(a,b));}const top=Math.max(...level);out.push((level.findIndex(v=>v>top*.5)*12+48-4800)/48);}return {seconds:pcm.length/48000,out};};
try{
 await new Promise((ok,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',ok);});const url='http://127.0.0.1:'+server.address().port+'/video-studio.html?studio=new',before=clicks(f('long.mp4'));
 for(const [name,engine] of selectedEngines([['Chromium',chromium],['WebKit',webkit]])){const browser=await engine.launch({headless:process.env.VIDEO_NATIVE_HEADED!=='1'});let step='open';
  try{
   const page=await (await browser.newContext({viewport:{width:390,height:844},acceptDownloads:true})).newPage(),errors=[];page.setDefaultTimeout(30000);page.on('pageerror',e=>errors.push(step+': '+e.message));
   await page.goto(url);await page.waitForSelector('#stage91');await page.setInputFiles('#files',f('long.mp4'));await page.waitForFunction(()=>!document.querySelector('#play').disabled);
   await page.evaluate(()=>{const e=document.querySelector('#exportProfile');e.value='compact';e.dispatchEvent(new Event('change',{bubbles:true}));});await page.locator('#openExport91').click();step='offered';
   const off=await page.waitForFunction(()=>!document.querySelector('#export').disabled,null,{timeout:6000}).then(()=>'',()=>page.locator('#exportHint').textContent());
   if(name==='WebKit'&&process.platform==='linux'){assert.match(off,/format is unavailable|exact rendering|private storage/);console.log('INFO WebKit on Linux says why it cannot save: '+off);}
   else{assert.equal(off,'');step='save';const from=Date.now();await page.locator('#export').click();
    const end=await page.waitForFunction(()=>!document.querySelector('#result').hidden?'saved':/No file was saved|failed/i.test(document.querySelector('#status').textContent)?document.querySelector('#status').textContent:null,null,{timeout:270000}).then(x=>x.jsonValue(),async()=>'not finished: '+await page.locator('#status').textContent());assert.equal(end,'saved');const took=Math.round((Date.now()-from)/1000);
    const [got]=await Promise.all([page.waitForEvent('download'),page.locator('#download').click()]),file=f(name+'.'+got.suggestedFilename().split('.').pop());await got.saveAs(file);step='file';
    const info=JSON.parse(run('ffprobe',['-v','error','-show_entries','stream=codec_name,codec_type:format=duration','-of','json',file]));assert.ok(Math.abs(Number(info.format.duration)-SECONDS)<.1,'lasts '+info.format.duration);
    const shown=numbers(file),wrong=shown.map((n,i)=>Math.abs(n-i)).filter(d=>d>1).length;assert.equal(shown.length,SECONDS*30,'pictures');assert.equal(wrong,0,wrong+' pictures of another moment');
    const after=clicks(file),late=after.out.map((v,i)=>v-before.out[i]),most=Math.max(...late.map(Math.abs));console.log('INFO',name,info.streams.map(s=>s.codec_name).join(' and '),SECONDS+' s saved in '+took+' s;',shown.length,'pictures, sound at most',most.toFixed(1),'ms away, at the end',late.at(-1).toFixed(1),'ms');assert.ok(most<=34,'sound is '+most+' ms away');}
   // With an edited sound the limit stays at three minutes, and the page says so.
   step='edited sound';await page.evaluate(()=>{const e=document.querySelector('#clipFadeIn');e.value='1';for(const t of ['input','change'])e.dispatchEvent(new Event(t,{bubbles:true}));document.querySelector('#clipApplyAudio')?.click();});
   await page.waitForFunction(()=>document.querySelector('#export').disabled,null,{timeout:6000});const why=await page.locator('#exportHint').textContent();console.log('INFO',name,'edited sound: '+why);if(!off)assert.match(why,/up to 3 minutes/);
   assert.deepEqual(errors,[]);console.log('PASS '+name+' over three minutes');
  }catch(e){failed++;console.error('FAIL '+name+' '+step+' '+String(e.message).slice(0,900));}finally{await browser.close();}}
}finally{server.close();await rm(temp,{recursive:true,force:true});}
if(failed)process.exitCode=1;
