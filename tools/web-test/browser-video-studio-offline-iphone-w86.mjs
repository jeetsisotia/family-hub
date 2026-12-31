// iPhone-shaped footage (synthetic): MP4 and MOV, rotation stored as a flag, uneven frame timing, mono 44.1 kHz.
// The saved picture must be upright and never blank, and events must fall at the source's own times.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {logExportPath82,recorderFirst93} from './video-browser-export-fallback.mjs';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const temp=await mkdtemp(join(tmpdir(),'sarah-iphone-'));
const server=createServer(async(req,res)=>{
 const name=req.url.slice(1);if(req.method!=='GET'||!/^video-[a-z-]+\.(html|css|mjs)$/.test(name)){res.writeHead(404).end();return;}
 try{const body=await readFile(new URL('../../web/'+name,import.meta.url));res.writeHead(200,{'Content-Type':name.endsWith('.html')?'text/html':name.endsWith('.css')?'text/css':'text/javascript','Cache-Control':'no-store'});res.end(body);}
 catch{res.writeHead(404).end();}
});
function cmd(c,args){const r=spawnSync(c,args,{timeout:60000,maxBuffer:64*1024*1024});if(r.error||r.status!==0)throw new Error(r.error??r.stderr.toString());return r.stdout;}
const ff=args=>cmd('ffmpeg',['-nostdin','-loglevel','error','-y',...args]);
// Four coloured quarters show orientation; a black flash and a tone show time.
const inspect=(path,audio)=>{
 const quarters=[];
 for(const [x,y] of [['iw/4','ih/4'],['iw*3/4','ih/4'],['iw/4','ih*3/4'],['iw*3/4','ih*3/4']])
   quarters.push([...ff(['-ss','1','-i',path,'-frames:v','1','-vf','crop=8:8:'+x+':'+y+',scale=1:1','-pix_fmt','rgb24','-f','rawvideo','pipe:1'])].map(v=>v>140?1:0).join(''));
 const grey=ff(['-i',path,'-an','-vf','fps=60,scale=1:1','-pix_fmt','gray','-f','rawvideo','pipe:1']),flash=[];
 for(let i=1;i<grey.length;i++)if((grey[i]<30)!==(grey[i-1]<30))flash.push(i/60);
 let tone=null;
 if(audio){const pcm=ff(['-i',path,'-map','0:a:0','-ac','1','-ar','48000','-f','f32le','pipe:1']);
   for(let i=0;i+96<pcm.length/4&&tone===null;i+=48){let e=0;for(let k=0;k<96;k++)e+=pcm.readFloatLE((i+k)*4)**2;if(e/96>.004)tone=i/48000;}}
 return {quarters,flash,tone};
};
try{
 const base=join(temp,'base.mp4');
 ff(['-f','lavfi','-i',"color=red:s=640x360:r=60:d=4,drawbox=x=320:y=0:w=320:h=180:color=lime:t=fill,drawbox=x=0:y=180:w=320:h=180:color=blue:t=fill,drawbox=x=320:y=180:w=320:h=180:color=white:t=fill,drawbox=x=0:y=0:w=640:h=360:color=black:t=fill:enable='between(t,2,2.5)',select='not(eq(mod(n\\,7)\\,3))*not(eq(mod(n\\,5)\\,1))'",
   '-f','lavfi','-i',"aevalsrc='if(gte(t,1.5),0.4*sin(2*PI*440*t),0)':s=44100:d=4",'-fps_mode','vfr','-c:v','libx264','-bf','2','-pix_fmt','yuv420p','-c:a','aac','-ac','1',base]);
 const cases=[];
 for(const [ext,angle,engine] of [['mp4',90,'offline'],['mp4',180,'offline'],['mov',0,'offline'],['mov',270,'offline'],['mov',90,'realtime']]){
   const path=join(temp,'clip-'+angle+'-'+engine+'.'+ext);ff([...(angle?['-display_rotation:v:0',String(angle)]:[]),'-i',base,'-c','copy',path]);
   cases.push({ext,angle,engine,path,want:inspect(path,true)});
 }
 assert.equal(new Set(cases.slice(0,4).map(c=>c.want.quarters.join())).size,4,'the oracle must tell the four orientations apart');
 for(const c of cases)assert.equal(c.want.flash.length,2,'the oracle must see the flash');
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const origin='http://127.0.0.1:'+server.address().port;
 for(const [name,engine] of process.argv.includes('--webkit-only')?[['WebKit',webkit]]:[['Chromium',chromium],['WebKit',webkit]]){
   const browser=await engine.launch({headless:process.env.VIDEO_NATIVE_HEADED!=='1'});
   try{
     for(const c of cases){
       const what=name+' '+c.ext+' rotated '+c.angle+' '+c.engine;
       const page=await browser.newPage({viewport:{width:390,height:844},acceptDownloads:true}),errors=[];if(name==='Chromium'&&c.engine==='realtime')await recorderFirst93(page);
       page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',r=>(r.request().url().startsWith(origin+'/')||r.request().url().startsWith('blob:'+origin+'/'))?r.continue():r.abort());
       await page.addInitScript(()=>document.addEventListener('change',e=>{if(e.target.id==='files')window.__clip=e.target.files[0];},true));
       await page.goto(origin+'/video-studio.html');await page.waitForFunction(()=>!document.querySelector('#files').disabled&&/Choose videos/.test(document.querySelector('#status').textContent));
       await page.locator('#files').setInputFiles(c.path);await page.waitForFunction(()=>!document.querySelector('#editor').disabled,null,{timeout:20000});
       await page.locator('#end').fill('3.5');await page.locator('#trim').click();await page.waitForFunction(()=>/3\.50s/.test(document.querySelector('.clip-range')?.textContent));
       const can=await page.evaluate(async()=>{
         const mime=['video/mp4','video/webm'].some(t=>window.MediaRecorder?.isTypeSupported(t));if(typeof VideoEncoder!=='function')return {mime};
         const m=await import('./video-offline-export.mjs'),p={width:640,height:360,fps:30,videoBitrate:1e6,audioBitrate:128000,offlineAudio53:true};
         for(const f of ['mp4','webm'])if(await m.supportedEncoder52(p,f,'no-preference')&&await m.supportedAudioEncoder53(p,f))return {mime,format:f};return {mime};
       });
       if(c.engine==='realtime'&&!can.mime){console.log('INFO no real-time recorder here:',what);await page.close();continue;}
       if(c.engine==='offline'&&!can.format){console.log('SKIP no exact encoder with audio:',what);await page.close();continue;}
       await page.locator('#export51Controls > summary').click();
       if(c.engine==='offline'){await page.locator('#exportEngine52').selectOption('offline-audio');await page.locator('#exportFormat51').selectOption(can.format);}
       else await page.locator('#exportEngine52').selectOption('realtime');
       await page.locator('#export:not([disabled])').click();
       const t0=Date.now(),log=[],watch=setInterval(()=>{if(Date.now()-t0>30000&&!log.top){log.top=1;console.log('SLOW',what,spawnSync('bash',['-c','uptime; ps -Aro %cpu,etime,comm | head -12']).stdout.toString());}return page.evaluate(()=>document.querySelector('#progress').value+' '+document.querySelector('#status').textContent.slice(0,40)).then(x=>log.push(((Date.now()-t0)/1000).toFixed(0)+'s:'+x)).catch(()=>{});},3000);
       await page.locator('#download').waitFor({timeout:150000}).catch(()=>{});clearInterval(watch);console.log('TIME',what,((Date.now()-t0)/1000).toFixed(1),'s',Date.now()-t0>28000?JSON.stringify(log):'');
       try{await page.locator('#download').waitFor({timeout:60000});}catch(error){throw Error(what+' export failed: '+await page.locator('#status').textContent(),{cause:error});}
       await logExportPath82(page,what);
       const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#download').click()]);
       const output=join(temp,name+'-'+c.angle+'-'+c.engine+'-'+c.ext+'-'+download.suggestedFilename());await download.saveAs(output);
       const got=inspect(output,true),near=c.engine==='offline'?.034:.15;console.log('INFO',what,JSON.stringify(got));
       assert.deepEqual(got.quarters,c.want.quarters,what+': picture must be upright and not blank');
       assert.equal(got.flash.length,2,what+': the flash must be there once');
       got.flash.forEach((t,i)=>assert.ok(Math.abs(t-c.want.flash[i])<=near+1e-6,what+': flash at '+t+' instead of '+c.want.flash[i]));
       assert.ok(got.tone!==null&&Math.abs(got.tone-c.want.tone)<=near,what+': tone at '+got.tone+' instead of '+c.want.tone);
       // The fallback surface, on its own: upright or refused, never sideways.
       if(c.engine==='offline'){
         const rescue=await page.evaluate(async()=>{
           if(typeof VideoFrame!=='function')return 'none';
           const file=window.__clip,core=await import('./video-editor-core.mjs');if(!file)return 'none';
           const v=document.createElement('video');v.muted=v.playsInline=true;v.preload='auto';const on=e=>new Promise((ok,no)=>{v.addEventListener(e,ok,{once:true});v.addEventListener('error',()=>no(Error('decode')),{once:true});});
           const url=URL.createObjectURL(file);try{const ready=on('loadeddata');v.src=url;v.load();await ready;const seeked=on('seeked');v.currentTime=1;await seeked;
             let f;try{f=new VideoFrame(v,{timestamp:0});}catch{return 'none';}
             const up=core.uprightFrame86(f,v,await core.videoMatrix86(file),true);if(!up){f.close();return 'refused';}
             const s=document.createElement('canvas');s.width=v.videoWidth;s.height=v.videoHeight;const g=s.getContext('2d');g.drawImage(up,0,0,s.width,s.height);f.close();
             return [[.25,.25],[.75,.25],[.25,.75],[.75,.75]].map(([x,y])=>[...g.getImageData(s.width*x,s.height*y,1,1).data.slice(0,3)].map(k=>k>140?1:0).join(''));
           }finally{URL.revokeObjectURL(url);}
         });
         console.log('INFO',what,'fallback surface',JSON.stringify(rescue));
         if(Array.isArray(rescue))assert.deepEqual(rescue,c.want.quarters,what+': fallback surface must be upright');
       }
       assert.deepEqual(errors,[]);await page.close();
     }
     console.log('PASS',name,'iPhone-shaped clips export upright, visible and on time');
   }finally{await browser.close();}
 }
}finally{if(server.listening)await new Promise(resolve=>server.close(resolve));await rm(temp,{recursive:true,force:true});}
