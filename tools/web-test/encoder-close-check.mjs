// Diagnostic only, not part of a release: when does WebKit on a Mac report
// "InternalAudioEncoderCocoa encoding failed", and who can see it?
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
const {webkit}=createRequire(import.meta.url)('playwright');
import {readFile} from 'node:fs/promises';
const server=createServer(async(q,r)=>{if(q.url.endsWith('.mjs')){r.writeHead(200,{'content-type':'text/javascript'});r.end(await readFile(new URL('../../web'+q.url,import.meta.url)));return;}r.writeHead(200,{'content-type':'text/html'});r.end('<title>check</title>');});await new Promise(k=>server.listen(0,'127.0.0.1',k));
const work=async kind=>{
 const m=await import('/video-offline-export.mjs');
 const seen={error:0,rejection:0,callback:0,late:0,flushRejected:0,other:[]};
 addEventListener('error',e=>{seen.error++;seen.other.push('error '+e.message);});addEventListener('unhandledrejection',e=>{seen.rejection++;seen.other.push('rejection '+e.reason);});
 const config={codec:'mp4a.40.2',sampleRate:48000,numberOfChannels:2,bitrate:128000};
 for(let n=0;n<120;n++){
  let closed=false;const e=new AudioEncoder({error:x=>{closed?seen.late++:seen.callback++;seen.other.push('callback '+x);},output(){}});e.configure(config);
  const put=k=>{for(let i=0;i<k;i++){const d=new AudioData({format:'f32-planar',sampleRate:48000,numberOfFrames:1024,numberOfChannels:2,timestamp:Math.round(i*1e6*1024/48000),data:new Float32Array(2048)});e.encode(d);d.close();}};
  put(7);
  if(kind==='flushing'){void e.flush().catch(()=>{seen.flushRejected++;});}
  if(kind==='turn')await new Promise(k=>setTimeout(k,n%4));
  if(kind==='reset')e.reset();
  if(kind==='drained'||kind==='normal')await e.flush().catch(()=>{seen.flushRejected++;});
  closed=true;if(kind==='fixed'){await new Promise(k=>setTimeout(k,n%4));m.closeEncoder93(e);}else e.close();await new Promise(k=>setTimeout(k,20));
 }
 await new Promise(k=>setTimeout(k,500));seen.other=[...new Set(seen.other)].slice(0,5);return seen;
};
const browser=await webkit.launch({headless:process.env.VIDEO_NATIVE_HEADED!=='1'});
for(let round=0;round<3;round++)for(const kind of ['turn','fixed']){
 const page=await browser.newPage(),errors=[],lines=[];page.on('pageerror',e=>errors.push(e.name+': '+e.message));page.on('console',m=>lines.push(m.type()+': '+m.text()));
 await page.goto('http://127.0.0.1:'+server.address().port+'/');
 let seen;try{seen=await page.evaluate(work,kind);}catch(e){seen={failed:String(e).slice(0,200)};}
 console.log('CHECK',kind,'of 120 | page errors',errors.length,[...new Set(errors)].join(' ; '),'| console',lines.length,[...new Set(lines)].join(' ; '),'|',JSON.stringify(seen));await page.close();
}
await browser.close();server.close();
