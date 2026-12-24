// W54 opt-in real-browser acceptance using synthetic clips only.
import {logExportPath82} from './video-browser-export-fallback.mjs';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const temp=await mkdtemp(join(tmpdir(),'sarah-exports-'));
const input=join(temp,'green.mp4');
const assets=new Set(['video-studio.html','video-studio.css','video-studio.mjs','video-export-verify.mjs','video-offline-export.mjs','video-export-storage.mjs','video-editor-core.mjs','video-draft.mjs','video-draft-fingerprint.mjs','video-grade-advanced.mjs','video-grade-preview.mjs','video-grade-worker.mjs','video-auto-edit.mjs','video-auto-edit-apply.mjs','video-auto-edit-sampler.mjs']);
const server=createServer(async(req,res)=>{
 const name=req.url.slice(1);if(req.method!=='GET'||!assets.has(name)){res.writeHead(404).end();return;}
 try{res.writeHead(200,{'Content-Type':name.endsWith('.html')?'text/html':name.endsWith('.css')?'text/css':'text/javascript','Cache-Control':'no-store'});res.end(await readFile(new URL('../../web/'+name,import.meta.url)));}
 catch{res.end();}
});
function cmd(c,args){
 const r=spawnSync(c,args,{timeout:30000,maxBuffer:1024*1024});if(r.error||r.status!==0)throw new Error(r.error??r.stderr.toString());return r.stdout;
}
const ff=args=>cmd('ffmpeg',['-nostdin','-loglevel','error','-y',...args]);
try{
 ff(['-f','lavfi','-i','color=c=0x00ff00:s=320x180:r=30:d=75','-f','lavfi','-i','sine=frequency=440:sample_rate=48000:duration=75','-c:a','aac','-ac','2','-c:v','libx264','-pix_fmt','yuv420p',input]);
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const origin='http://127.0.0.1:'+server.address().port,system=process.argv.includes('--system-chromium');
 for(const [name,engine] of system?[['Chromium',chromium]]:process.argv.includes('--webkit-only')?[['WebKit',webkit]]:[['Chromium',chromium],['WebKit',webkit]]){
   for(const width of [390,1280]){
     // Disk exports require persistent origin storage, not an ephemeral or
     // private context. Use a new isolated profile for each viewport.
     const context=await engine.launchPersistentContext(join(temp,'profile-'+name+'-'+width),{headless:process.env.VIDEO_NATIVE_HEADED!=='1',...(system?{executablePath:'/usr/bin/chromium'}:{}),viewport:{width,height:844},isMobile:width===390,hasTouch:width===390,acceptDownloads:true});
     try{
       const page=await context.newPage(),errors=[];
       page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',r=>(r.request().url().startsWith(origin+'/')||r.request().url().startsWith('blob:'+origin+'/'))?r.continue():r.abort());
       await page.goto(origin+'/video-studio.html');await page.locator('#files').setInputFiles(input);
       await page.waitForFunction(()=>!document.querySelector('#fxApply').disabled&&!document.querySelector('#effects42Panel').hidden);
       await page.locator('#export51Controls > summary').click();
       const supported=await page.evaluate(()=>typeof navigator.storage?.getDirectory==='function'&&typeof navigator.locks?.request==='function');
       if(!supported){console.log('SKIP persistent storage or Web Locks unavailable',name,width);await page.close();continue;}
       await page.locator('#exportEngine52').selectOption('disk');
       await page.locator('#exportProfile').selectOption('compact');
       await page.locator('#exportBitrate51').fill('0.5');
       await page.locator('#exportBitrate51').dispatchEvent('change');
       assert.equal(await page.locator('#exportEnqueue51').isDisabled(),true);
       const absent=()=>page.evaluate(async()=>{
         try{const root=await navigator.storage.getDirectory(),dir=await root.getDirectoryHandle('sarah-video-export54');await dir.getFileHandle('recording.tmp');return false;}
         catch(e){if(e.name==='NotFoundError')return true;throw e;}
       });
       const awaitCleanup=async()=>{for(let i=0;i<100;i++){if(await absent())return;await page.waitForTimeout(100);}throw new Error('Temporary recording was not removed.');};
       await page.locator('#export').click();
       await page.waitForFunction(()=>document.querySelector('#progress').value>.02,null,{timeout:20000});
       await page.locator('#cancel').click();await page.waitForFunction(()=>!document.querySelector('#export').disabled,null,{timeout:20000});
       assert.equal(await page.locator('#result').isHidden(),true);await awaitCleanup();
       await page.locator('#export').click();
       try{await page.waitForFunction(()=>!document.querySelector('#result').hidden,null,{timeout:120000});}
       catch(error){throw Error('Disk export '+name+' '+width+': '+JSON.stringify({status:await page.locator('#status').textContent(),progress:await page.locator('#progress').evaluate(el=>el.value),diagnostics:await page.locator('#exportSpec51').textContent(),errors}),{cause:error});}
       await logExportPath82(page,name+' '+width+' disk');
       const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#download').click()]);
       const output=join(temp,'long-'+width+'-'+download.suggestedFilename());await download.saveAs(output);
       const info=JSON.parse(cmd('ffprobe',['-v','error','-show_streams','-show_format','-of','json',output]).toString());
       assert.equal(info.streams.length,2);assert.ok(Math.abs(Number(info.format.duration)-75)<.35);
       await page.locator('#discardExport54').click();await awaitCleanup();
       assert.deepEqual(errors,[]);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));console.log('PASS',name,width,await page.locator('#fxGpu').textContent());await page.close();
     }finally{await context.close();}
   }
 }
}finally{if(server.listening)await new Promise(resolve=>server.close(resolve));await rm(temp,{recursive:true,force:true});}
