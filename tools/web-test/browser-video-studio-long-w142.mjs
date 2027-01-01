// W142: a video of more than three minutes. Saved by the exact renderer, piece by
// piece; the last second is as exact as the first. Then with a song, whose mix is made in pieces.
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {selectedEngines} from './video-browser-engines.mjs';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const SECONDS=Number(process.env.LONG_SECONDS??195),SONG=Math.min(SECONDS+5,400),root=new URL('../../web/',import.meta.url),temp=await mkdtemp(join(tmpdir(),'long-w142-')),f=n=>join(temp,n);let failed=0;
const run=(tool,args)=>{const r=spawnSync(tool,args,{timeout:Math.max(120000,SECONDS*600),maxBuffer:512*1024*1024});assert.equal(r.status,0,String(r.error??r.stderr));return r.stdout;};
const server=createServer(async(q,r)=>{try{const n=new URL(q.url,'http://x').pathname.slice(1);if(!/^[a-z0-9.-]+$/i.test(n))throw 0;const b=await readFile(new URL(n,root));r.writeHead(200,{'content-type':n.endsWith('.html')?'text/html':n.endsWith('.css')?'text/css':'text/javascript'});r.end(b);}catch{r.writeHead(404).end();}});
// A click at every full second, and every picture carries its own number in sixteen black or white bars.
run('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i',`color=black:s=128x72:r=30:d=${SECONDS},format=yuv420p,geq=lum='if(mod(floor(N/pow(2,floor(X/8))),2),220,30)':cb=128:cr=128,scale=640:360:flags=neighbor,setsar=1`,'-f','lavfi','-i',`aevalsrc=0.05*sin(2*PI*300*t)+0.6*sin(2*PI*1500*t)*exp(-60*mod(t\\,1)):s=48000:d=${SECONDS}`,'-ac','2','-c:v','libx264','-preset','ultrafast','-crf','12','-g','60','-pix_fmt','yuv420p','-c:a','aac',f('long.mp4')]);
const numbers=file=>{const raw=run('ffmpeg',['-nostdin','-loglevel','error','-i',file,'-vf','scale=16:1:flags=area,format=gray','-fps_mode','passthrough','-f','rawvideo','-']),out=[];for(let i=0;i+16<=raw.length;i+=16)out.push([...raw.subarray(i,i+16)].reduce((n,v,k)=>n+(v>125?2**k:0),0));return out;};
// How late the click of every full second is, in milliseconds.
const clicks=file=>{const raw=run('ffmpeg',['-nostdin','-loglevel','error','-i',file,'-map','0:a','-ac','1','-ar','48000','-f','f32le','-']),pcm=new Float32Array(raw.buffer.slice(raw.byteOffset,raw.byteOffset+(raw.byteLength&~3))),out=[];for(let s=1;s<SECONDS;s++){const from=s*48000-4800,level=[];for(let i=0;i<9600-96;i+=12){let a=0,b=0;for(let k=0;k<96;k++){const v=pcm[from+i+k]??0,w=2*Math.PI*1500*k/48000;a+=v*Math.cos(w);b+=v*Math.sin(w);}level.push(Math.hypot(a,b));}const top=Math.max(...level);out.push((level.findIndex(v=>v>top*.5)*12+48-4800)/48);}return {seconds:pcm.length/48000,out};};
// The most memory the browser's processes held together while it ran, in MB.
const memory=()=>{let top=0,each=0;const look=()=>{const out=spawnSync('ps',['-Ao','pid=,ppid=,rss=,command='],{encoding:'utf8',maxBuffer:16*1024*1024}).stdout??'';const rss=out.split('\n').filter(l=>/WebContent|WebKitWebProcess|WebKit\.GPU|WebKit\.Networking|WebKitNetworkProcess|chrom|headless_shell/i.test(l)&&!/ps -Ao/.test(l)).map(l=>Number(l.trim().split(/\s+/)[2])/1024);top=Math.max(top,rss.reduce((a,b)=>a+b,0));each=Math.max(each,...rss,0);};const timer=setInterval(look,2000);look();return ()=>{clearInterval(timer);look();return {together:Math.round(top),largest:Math.round(each)};};};
// Strength of one pitch in every tenth of a second, but for the first and last second.
// One song file may last seven minutes, so in a longer video it ends before the picture does.
const tone=(file,hz)=>{const raw=run('ffmpeg',['-nostdin','-loglevel','error','-i',file,'-map','0:a','-ac','1','-ar','48000','-f','f32le','-']),pcm=new Float32Array(raw.buffer.slice(raw.byteOffset,raw.byteOffset+(raw.byteLength&~3))),out=[],turn=[];for(let at=48000+2400;at+4800<(Math.min(SECONDS,SONG)-1)*48000;at+=4800){let a=0,b=0;for(let i=0;i<4800;i++){const w=2*Math.PI*hz*i/48000;a+=pcm[at+i]*Math.cos(w);b+=pcm[at+i]*Math.sin(w);}out.push(2*Math.hypot(a,b)/4800);turn.push(Math.atan2(b,a));}out.turn=turn;return out;};
run('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i','sine=3000:r=44100:d='+SONG,'-af','volume=2','-ac','2','-c:a','libmp3lame',f('song.mp3')]);
try{
 await new Promise((ok,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',ok);});const url='http://127.0.0.1:'+server.address().port+'/video-studio.html?studio=new',before=clicks(f('long.mp4'));
 for(const [name,engine] of selectedEngines([['Chromium',chromium],['WebKit',webkit]])){/* Safari gives a private window no storage of its own, so a normal profile. */const browser=await engine.launchPersistentContext(f('profile-'+name),{headless:process.env.VIDEO_NATIVE_HEADED!=='1',viewport:{width:390,height:844},acceptDownloads:true});let step='open';
  try{
   const page=await browser.newPage(),errors=[];page.setDefaultTimeout(30000);page.on('pageerror',e=>errors.push(step+': '+e.message));
   await page.goto(url);await page.waitForSelector('#stage91');await page.setInputFiles('#files',f('long.mp4'));await page.waitForFunction(()=>!document.querySelector('#play').disabled);
   await page.evaluate(()=>{const e=document.querySelector('#exportProfile');e.value='compact';e.dispatchEvent(new Event('change',{bubbles:true}));});await page.locator('#openExport91').click();step='offered';
   const off=await page.waitForFunction(()=>!document.querySelector('#export').disabled,null,{timeout:6000}).then(()=>'',()=>page.locator('#exportHint').textContent());
   if(name==='WebKit'&&process.platform==='linux'){assert.match(off,/format is unavailable|exact rendering|private storage/);console.log('INFO WebKit on Linux says why it cannot save: '+off);}
   else for(const song of process.argv.includes('--plain')?[false]:process.argv.includes('--song')?[true]:[false,true]){assert.equal(off,'');step=song?'save with a song':'save';
    // A new page for each, so that the memory of the first save is not counted again.
    if(song&&!process.argv.includes('--song')){await page.evaluate(()=>document.querySelector('#discard')?.click()).catch(()=>{});await page.goto('about:blank');await page.goto(url);await page.waitForSelector('#stage91');await page.setInputFiles('#files',f('long.mp4'));await page.waitForFunction(()=>!document.querySelector('#play').disabled);await page.evaluate(()=>{const e=document.querySelector('#exportProfile');e.value='compact';e.dispatchEvent(new Event('change',{bubbles:true}));});await page.locator('#openExport91').click();}
    if(song){await page.locator('#audioFiles').setInputFiles(f('song.mp3'));await page.waitForFunction(()=>document.querySelector('#result').hidden&&!document.querySelector('#export').disabled).catch(async()=>{throw Error('not ready: '+await page.locator('#status').textContent()+' / '+await page.locator('#exportHint').textContent());});await page.waitForTimeout(500);}
    // W148: a phone keeps 3 minutes where sound was added, and 10 where it was not.
    const phone=async on=>{await page.evaluate(on=>{const own=window.__media??=window.matchMedia.bind(window);window.matchMedia=on?q=>/pointer: ?coarse/.test(q)?{matches:true,addEventListener(){},removeEventListener(){}}:own(q):own;document.querySelector('#exportProfile').dispatchEvent(new Event('change',{bubbles:true}));},on);};
    await phone(true);
    if(song){await page.waitForFunction(()=>document.querySelector('#export').disabled&&/On a phone, a video with added/.test(document.querySelector('#exportHint').textContent));}
    else{await page.waitForTimeout(500);assert.equal(await page.locator('#export').isDisabled(),false,'a phone without added sound');}
    await phone(false);await page.waitForFunction(()=>!document.querySelector('#export').disabled);console.log('INFO',name,song?'a phone with a song is told its 3 minutes':'a phone without added sound may save it');
    assert.match(await page.locator('#sizeNote99').textContent(),/can take twice its length to save.*the screen on/);
    // W151: the screen stays on while saving, without anything to choose, and is let go afterwards.
    await page.evaluate(()=>{window.__wake=[0,0];Object.defineProperty(navigator,'wakeLock',{configurable:true,value:{request:async()=>{window.__wake[0]++;return {released:false,addEventListener(){},release(){window.__wake[1]++;this.released=true;return Promise.resolve();}};}}});});
    const from=Date.now(),held=memory();await page.locator('#export').click();
    const end=await page.waitForFunction(()=>!document.querySelector('#result').hidden?'saved':/No file was saved|failed/i.test(document.querySelector('#status').textContent)?document.querySelector('#status').textContent:null,null,{timeout:Math.max(270000,SECONDS*2500)}).then(x=>x.jsonValue(),async()=>'not finished: '+await page.locator('#status').textContent());console.log('INFO',name,song?'with':'without','a song: most memory in MB',JSON.stringify(held()));assert.equal(end,'saved');await page.waitForFunction(()=>window.__wake[0]>0&&window.__wake[0]===window.__wake[1]);const took=Math.round((Date.now()-from)/1000);
    const [got]=await Promise.all([page.waitForEvent('download'),page.locator('#download').click()]),file=f(name+song+'.'+got.suggestedFilename().split('.').pop());await got.saveAs(file);step+=' file';
    const info=JSON.parse(run('ffprobe',['-v','error','-show_entries','stream=codec_name,codec_type:format=duration','-of','json',file]));assert.ok(Math.abs(Number(info.format.duration)-SECONDS)<.1,'lasts '+info.format.duration);
    const shown=numbers(file),wrong=shown.map((n,i)=>Math.abs(n-i)).filter(d=>d>1).length;assert.equal(shown.length,SECONDS*30,'pictures');assert.equal(wrong,0,wrong+' pictures of another moment');
    const after=clicks(file),late=after.out.map((v,i)=>v-before.out[i]),most=Math.max(...late.map(Math.abs));console.log('INFO',name,info.streams.map(s=>s.codec_name).join(' and '),SECONDS+' s saved in '+took+' s;',shown.length,'pictures, sound at most',most.toFixed(1),'ms away, at the end',late.at(-1).toFixed(1),'ms');assert.ok(most<=34,'sound is '+most+' ms away');
     // The song is as loud in every second, also where two pieces meet, and has no gap in between.
     const level=tone(file,3000);console.log('INFO',name,song?'with':'without','a song: its level',Math.min(...level).toFixed(3),'to',Math.max(...level).toFixed(3));if(song){const jumps=level.turn.slice(1).map((v,i)=>{const d=v-level.turn[i];return Math.abs(Math.atan2(Math.sin(d),Math.cos(d)))/(2*Math.PI*3000)*1e6;}),far=Math.max(...jumps);console.log('INFO',name,'the song runs on; largest jump between two tenths of a second',far.toFixed(1),'µs');assert.ok(far<21,'the song jumps by '+far+' µs at '+(1+jumps.indexOf(far)/10).toFixed(1)+' s');}
     if(song)assert.ok(Math.min(...level)>.8*Math.max(...level)&&Math.max(...level)>.02,'the song: '+level.map(v=>v.toFixed(2)).join(' '));else assert.ok(Math.max(...level)<.01);}
   assert.deepEqual(errors,[]);console.log('PASS '+name+' over three minutes');
  }catch(e){failed++;console.error('FAIL '+name+' '+step+' '+String(e.message).slice(0,900));}finally{await browser.close();}}
}finally{server.close();await rm(temp,{recursive:true,force:true});}
if(failed)process.exitCode=1;
