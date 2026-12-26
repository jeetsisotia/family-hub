// An iPhone before iOS 26 can encode pictures but has no sound encoder. With
// those parts of the browser taken away, the automatic export of a trimmed and
// brightened clip must be an H.264 and AAC MP4 with every picture and with the
// sound in its place, to the millisecond, and as clear as the original.
// This removes them from a current browser; it is not a test on such a phone.
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {selectedEngines} from './video-browser-engines.mjs';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const root=new URL('../../web/',import.meta.url),temp=await mkdtemp(join(tmpdir(),'sound-w99-')),f=n=>join(temp,n);let failed=0;
const run=(tool,args)=>{const r=spawnSync(tool,args,{timeout:60000,maxBuffer:64*1024*1024});assert.equal(r.status,0,String(r.error??r.stderr));return r.stdout;};
const sound=file=>{const b=run('ffmpeg',['-nostdin','-loglevel','error','-i',file,'-map','0:a:0','-ac','2','-ar','48000','-f','f32le','-']);return new Float32Array(b.buffer.slice(b.byteOffset,b.byteOffset+b.length));};
// Moves of up to 20 ms are tried on one channel; the best one is where the sound sits.
function place(a,b,c){
 let best={lag:0,score:-1};const n=Math.min(a.length,b.length)/2-2000;
 for(let lag=-960;lag<=960;lag++){let xy=0,xx=0,yy=0;for(let i=1000;i<n;i+=3){const x=a[2*i+c],y=b[2*(i+lag)+c];xy+=x*y;xx+=x*x;yy+=y*y;}const score=xy/Math.sqrt(xx*yy||1);if(score>best.score)best={lag,score};}
 return best;
}
const server=createServer(async(q,r)=>{try{const n=new URL(q.url,'http://x').pathname.slice(1);if(!/^[a-z0-9.-]+$/i.test(n))throw 0;const b=await readFile(new URL(n,root));r.writeHead(200,{'content-type':n.endsWith('.html')?'text/html':n.endsWith('.css')?'text/css':'text/javascript'});r.end(b);}catch{r.writeHead(404).end();}});
try{
 // Two different sides: a rising tone with short knocks, and a chord.
 run('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i','testsrc2=s=640x360:r=30:d=4','-f','lavfi','-i','aevalsrc=0.3*sin(2*PI*(200*t+150*t*t))+0.5*sin(2*PI*1500*t)*exp(-60*mod(t\\,0.37))|0.15*sin(2*PI*330*t)+0.15*sin(2*PI*495*t)+0.1*sin(2*PI*2640*t)*(1+sin(5*t)):s=48000:d=4','-c:v','libx264','-preset','veryfast','-pix_fmt','yuv420p','-c:a','aac','-b:a','256k','-movflags','+faststart',f('in.mp4')]);
 await new Promise((ok,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',ok);});
 const url='http://127.0.0.1:'+server.address().port+'/video-studio.html?studio=new';
 for(const [name,engine] of selectedEngines([['Chromium',chromium],['WebKit',webkit]])){
  const browser=await engine.launch({headless:process.env.VIDEO_NATIVE_HEADED!=='1'});
  try{
   const page=await (await browser.newContext({viewport:{width:390,height:844},acceptDownloads:true})).newPage(),errors=[],asked=[];page.on('pageerror',e=>errors.push(e.message));page.on('request',q=>asked.push(q.url()));
   await page.addInitScript(()=>{for(const x of ['AudioEncoder','AudioDecoder','AudioData','EncodedAudioChunk'])delete window[x];});
   await page.goto(url);await page.waitForSelector('#stage91');await page.setInputFiles('#files',f('in.mp4'));
   const ready=()=>page.waitForFunction(()=>!document.querySelector('#play').disabled&&!document.querySelector('#trim').disabled,null,{timeout:30000});await ready();
   assert.equal(await page.evaluate(()=>typeof AudioEncoder),'undefined');
   await page.evaluate(()=>{const e=document.querySelector('#end');e.value='3.04';for(const t of ['input','change'])e.dispatchEvent(new Event(t,{bubbles:true}));document.querySelector('#trim').click();});await ready();
   await page.evaluate(()=>{const e=document.querySelector('#brightness');e.value='44';for(const t of ['input','change'])e.dispatchEvent(new Event(t,{bubbles:true}));});await ready();
   const can=await page.evaluate(async()=>{const m=await import('./video-offline-export.mjs'),p={width:640,height:360,fps:30,videoBitrate:2e6,audioBitrate:128000};return !!(await m.supportedEncoder52(p,'mp4','no-preference')&&await m.supportedAudioEncoder53(p,'mp4'));});
   if(!can||await page.evaluate(()=>typeof MediaRecorder!=='function')){console.log('SKIP',name,can?'cannot keep a file here':'has no H.264 encoder here');continue;}
   await page.waitForFunction(()=>!document.querySelector('#export').disabled,null,{timeout:10000}).catch(async()=>{throw Error('Export is off: '+await page.locator('#exportHint').textContent());});
   const from=Date.now();await page.evaluate(()=>document.querySelector('#export').click());
   const end=await page.waitForFunction(()=>!document.querySelector('#result').hidden?'saved':/No file was saved|failed/i.test(document.querySelector('#status').textContent)?document.querySelector('#status').textContent:null,null,{timeout:120000}).then(x=>x.jsonValue());assert.equal(end,'saved');
   assert.match(await page.locator('#result-details').textContent(),/Rendered frame by frame for exact timing/);assert.ok(asked.some(u=>u.endsWith('/video-aac.mjs')),'its own sound encoder was used');
   const wait=page.waitForEvent('download');await page.evaluate(()=>document.querySelector('#download').click());const out=f('out-'+name+'.mp4');await (await wait).saveAs(out);
   const info=JSON.parse(run('ffprobe',['-v','error','-count_frames','-show_streams','-show_format','-of','json',out])),v=info.streams.find(s=>s.codec_type==='video'),a=info.streams.find(s=>s.codec_type==='audio');
   assert.deepEqual([v.codec_name,v.width,v.height,a.codec_name,a.profile,a.sample_rate,a.channels],['h264',640,360,'aac','LC','48000',2]);
   const pictures=Number(v.nb_read_frames);assert.ok(Math.abs(pictures-91.2)<=1,'pictures: '+pictures);assert.ok(Math.abs(Number(info.format.duration)-pictures/30)<.03,'length: '+info.format.duration);
   const was=sound(f('in.mp4')),is=sound(out);assert.ok(Math.abs(is.length/96000-pictures/30)<.03,'sound length: '+is.length/96000);
   for(const c of [0,1]){const p=place(was,is,c);console.log('INFO',name,'side',c,'moved by',(p.lag/48).toFixed(2),'ms, likeness',p.score.toFixed(4));assert.ok(Math.abs(p.lag)<=48,'the sound moved by '+p.lag/48+' ms');assert.ok(p.score>.99,'the sound changed: '+p.score);}
   assert.deepEqual(errors,[]);console.log('PASS',name,'saves an MP4 with sound where the browser has no sound encoder,',pictures,'pictures in',((Date.now()-from)/1000).toFixed(1),'s');
  }catch(e){failed++;console.log('FAIL',name,String(e.stack).slice(0,1500));}finally{await browser.close();}
 }
}finally{server.close();await rm(temp,{recursive:true,force:true});}
process.exitCode=failed?1:0;
