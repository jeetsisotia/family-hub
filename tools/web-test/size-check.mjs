// Diagnostic branch only. How long saving with a light change takes on a Mac:
// 1280 px with the released page and with the new one, then Full HD and 4K.
import {createServer} from 'node:http';
import {readFile,mkdtemp,rm,copyFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const pw=createRequire(import.meta.url)('playwright'),dirs={now:fileURLToPath(new URL('../../web/',import.meta.url)),main:process.env.BASE},temp=await mkdtemp(join(tmpdir(),'size-')),f=n=>join(temp,n),sec=Number(process.env.SECONDS_LONG??5);
const run=(t,a)=>{const r=spawnSync(t,a,{maxBuffer:1<<26});if(r.status!==0)throw Error(String(r.error??r.stderr));return r;};
for(const [n,s] of [['wide','3840x2160'],['tall','2160x3840']])run('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i','testsrc2=s='+s+':r=30:d='+sec,'-f','lavfi','-i','sine=440:d='+sec,'-c:v','libx264','-preset','ultrafast','-g','15','-pix_fmt','yuv420p','-c:a','aac','-shortest',f(n+'.mp4')]);
const srv=createServer(async(q,s)=>{const [,d,n]=q.url.split('/');try{const b=await readFile(dirs[d]+n);s.writeHead(200,{'Content-Type':n.endsWith('html')?'text/html':n.endsWith('css')?'text/css':'text/javascript'});s.end(b);}catch{s.writeHead(404).end();}}).listen(0,'127.0.0.1');await new Promise(ok=>srv.once('listening',ok));
const jobs=[];if(process.env.ONLY)jobs.push(...process.env.ONLY.split(';').map(x=>x.split(',')));else for(let i=0;i<Number(process.env.ROUNDS??3);i++)for(const d of i%2?['now','main']:['main','now'])jobs.push([d,'wide','standard','20',30]);
if(!process.env.ONLY)jobs.push(['now','wide','fullhd','20',30],['now','wide','uhd','0',30],['now','wide','uhd','20',30],['now','tall','uhd','20',30]);
for(const E of (process.env.VIDEO_ENGINE??'chromium,webkit').split(','))for(const [d,shape,profile,light,fps] of jobs){
 const t=await mkdtemp(f('p-')),c=await pw[E].launchPersistentContext(t,{headless:process.env.VIDEO_NATIVE_HEADED!=='1',viewport:{width:1280,height:860},acceptDownloads:true}),label=[E,d,shape,profile,'light',light].join(' ');
 try{const p=await c.newPage();await p.goto('http://127.0.0.1:'+srv.address().port+'/'+d+'/video-studio.html');await p.setInputFiles('#files',f(shape+'.mp4'));await p.waitForFunction(()=>!document.querySelector('#play').disabled&&!document.querySelector('#editor').disabled,null,{timeout:30000});
  const put=(id,v)=>p.evaluate(([id,v])=>{const e=document.getElementById(id);e.value=v;for(const t of ['input','change'])e.dispatchEvent(new Event(t,{bubbles:true}));},[id,String(v)]);
  if(light!=='0')for(const id of ['exposure','shadows','vibrance'])await put(id,light);await put('exportProfile',profile);await p.waitForTimeout(2500);
  if(await p.evaluate(()=>document.querySelector('#export').disabled)){console.log(label,'OFF',await p.locator('#exportHint').textContent());continue;}
  await p.evaluate(()=>{const e=document.querySelector('#exportLeft99');window.left=[];const t=performance.now();if(e)new MutationObserver(()=>{if(!e.hidden&&window.left.at(-1)?.[1]!==e.textContent)window.left.push([Math.round((performance.now()-t)/1000),e.textContent]);}).observe(e,{childList:true,attributes:true});});const a=Date.now();await p.evaluate(()=>document.querySelector('#export').click());
  const end=await p.waitForFunction(()=>!document.querySelector('#result').hidden?'saved':/No file was saved|failed/i.test(document.querySelector('#status').textContent)?document.querySelector('#status').textContent:null,null,{timeout:400000}).then(x=>x.jsonValue()),s=((Date.now()-a)/1000).toFixed(1);
  if(end!=='saved'){console.log(label,'REFUSED',s,end);continue;}
  const w=p.waitForEvent('download');await p.evaluate(()=>document.querySelector('#download').click());const g=await w,out=join(t,'x.'+g.suggestedFilename().split('.').pop());await g.saveAs(out);const key=[E,shape,profile,light].join(),mine=f(d+'-'+key.replaceAll(',','-')+'.bin');await copyFile(out,mine);const other=f((d==='now'?'main':'now')+'-'+key.replaceAll(',','-')+'.bin');let db='';if(existsSync(other))db=' equal '+(String(run('ffmpeg',['-nostdin','-i',mine,'-i',other,'-lavfi','psnr','-f','null','-']).stderr).match(/average:(\S+)/)?.[1])+' dB';
  const v=JSON.parse(run('ffprobe',['-v','error','-count_frames','-show_entries','stream=codec_name,profile,level,width,height,nb_read_frames','-of','json',out]).stdout).streams;
  console.log(label,s+' s for '+sec+' s'+db,v.map(x=>[x.codec_name,x.profile,x.level,x.width,x.height,x.nb_read_frames].filter(y=>y!=null).join(' ')).join(' | '),JSON.stringify(await p.evaluate(()=>window.left)));
 }catch(e){console.log(label,'ERROR',e.message.slice(0,250));}finally{await c.close();await rm(t,{recursive:true,force:true});}
}
srv.close();await rm(temp,{recursive:true,force:true});
