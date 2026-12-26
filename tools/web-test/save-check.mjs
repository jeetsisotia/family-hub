// Diagnostic branch only. How long a 300 MB video takes to be saved, with the
// new timeline pictures and without them, both engines at once as in autosave-w90.
import {createServer} from 'node:http';
import {readFile,mkdtemp,rm,appendFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {fileURLToPath} from 'node:url';
const pw=createRequire(import.meta.url)('playwright'),dirs={now:fileURLToPath(new URL('../../web/',import.meta.url)),main:process.env.BASE};
const temp=await mkdtemp(join(tmpdir(),'save-')),big=join(temp,'large.mp4');
const r=spawnSync('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i','smptebars=s=320x180:r=30:d=3','-c:v','libx264','-bf','0','-pix_fmt','yuv420p','-movflags','+faststart',big]);
if(r.status!==0)throw Error(String(r.stderr));
const pad=Buffer.alloc(16);pad.writeUInt32BE(1,0);pad.write('free',4);pad.writeBigUInt64BE(300n*1048576n,8);await appendFile(big,pad);
{const body=randomBytes(1048576);for(let i=0;i<300;i++)await appendFile(big,i?body:body.subarray(16));}
const srv=createServer(async(q,s)=>{const [,d,n]=q.url.split('/');try{const b=await readFile(dirs[d]+n);s.writeHead(200,{'Content-Type':n.endsWith('html')?'text/html':n.endsWith('css')?'text/css':'text/javascript','Cache-Control':'no-store'});s.end(b);}catch{s.writeHead(404).end();}}).listen(0,'127.0.0.1');
await new Promise(ok=>srv.once('listening',ok));
for(let i=0;i<Number(process.env.ROUNDS??4);i++)for(const d of i%2?['now','main']:['main','now'])await Promise.all(['chromium','webkit'].map(async E=>{
 const t=await mkdtemp(join(temp,'p-')),c=await pw[E].launchPersistentContext(t,{headless:process.env.VIDEO_NATIVE_HEADED!=='1',viewport:{width:390,height:844},isMobile:true,hasTouch:true}),p=await c.newPage();
 try{
  await p.goto('http://127.0.0.1:'+srv.address().port+'/'+d+'/video-studio.html');
  await p.evaluate(()=>{
   const e=document.querySelector('#autosaveState90'),w=window.__w={t0:performance.now(),log:[],gap:0,frames:0};
   new MutationObserver(()=>w.log.push([Math.round(performance.now()-w.t0),e.textContent])).observe(e,{childList:true,characterData:true,subtree:true});
   let last=w.t0;const tick=()=>{const n=performance.now();w.gap=Math.max(w.gap,n-last);last=n;w.frames++;requestAnimationFrame(tick);};requestAnimationFrame(tick);
  });
  await p.setInputFiles('#files',big);const a=Date.now();
  const ok=await p.waitForFunction(()=>/^saved/.test(document.querySelector('#autosaveState90').textContent),null,{timeout:60000}).then(()=>true,()=>false),waited=Date.now()-a;
  console.log(E,d,'waited',waited,ok,JSON.stringify(await p.evaluate(()=>({log:window.__w.log,longestGap:Math.round(window.__w.gap),frames:window.__w.frames,strips:document.querySelectorAll('[data-strip98]').length}))));
 }catch(e){console.log(E,d,'ERROR',e.message.slice(0,200));}
 finally{await c.close();await rm(t,{recursive:true,force:true});}
}));
srv.close();await rm(temp,{recursive:true,force:true});
