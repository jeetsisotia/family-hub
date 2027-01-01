// W48 opt-in real-browser acceptance using synthetic clips only.
import assert from 'node:assert/strict';
import {ensureEditedExport80,waitEditedExport80} from './video-browser-export-fallback.mjs';
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const temp=await mkdtemp(join(tmpdir(),'sarah-effects-'));
const input=join(temp,'green.mp4');
const assets=new Set(['video-studio.html','video-studio.css','video-studio.mjs','video-export-verify.mjs','video-offline-export.mjs','video-aac.mjs','video-editor-core.mjs','video-turn-reverse.mjs','video-effects.mjs','video-text-styles.mjs','video-cover.mjs','video-templates.mjs','video-overlay.mjs','video-voice.mjs','video-sounds.mjs','video-draft.mjs','video-autosave.mjs','video-draft-fingerprint.mjs','video-grade-advanced.mjs','video-grade-preview.mjs','video-grade-worker.mjs','video-auto-edit.mjs','video-auto-edit-apply.mjs','video-auto-edit-sampler.mjs']);
const server=createServer(async(req,res)=>{
 const name=req.url.slice(1).split('?')[0];if(req.method!=='GET'||!assets.has(name)){res.writeHead(404).end();return;}
 try{res.writeHead(200,{'Content-Type':name.endsWith('.html')?'text/html':name.endsWith('.css')?'text/css':'text/javascript','Cache-Control':'no-store'});res.end(await readFile(new URL('../../web/'+name,import.meta.url)));}
 catch{res.end();}
});
function cmd(c,args){
 const r=spawnSync(c,args,{timeout:30000,maxBuffer:1024*1024});if(r.error||r.status!==0)throw new Error(r.error??r.stderr.toString());return r.stdout;
}
const ff=args=>cmd('ffmpeg',['-nostdin','-loglevel','error','-y',...args]);
try{
 ff(['-f','lavfi','-i','color=c=0x00ff00:s=640x360:r=30:d=4','-f','lavfi','-i','anullsrc=r=48000:cl=mono','-vf','drawbox=x=200:y=90:w=240:h=180:color=red:t=fill','-c:v','libx264','-c:a','aac','-shortest','-movflags','+faststart','-pix_fmt','yuv420p',input]);
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const origin='http://127.0.0.1:'+server.address().port,system=process.argv.includes('--system-chromium');
 for(const [name,engine] of system?[['Chromium',chromium]]:process.argv.includes('--webkit-only')?[['WebKit',webkit]]:[['Chromium',chromium],['WebKit',webkit]]){
   const browser=await engine.launch({headless:true,...(system?{executablePath:'/usr/bin/chromium'}:{})});
   try{
     for(const width of [390,1280]){
       const page=await browser.newPage({viewport:{width,height:844},isMobile:width===390,hasTouch:width===390,acceptDownloads:true}),errors=[];
       page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',r=>(r.request().url().startsWith(origin+'/')||r.request().url().startsWith('blob:'+origin+'/'))?r.continue():r.abort());
       await page.goto(origin+'/video-studio.html?studio=current');await page.locator('#files').setInputFiles(input);
       await page.waitForFunction(()=>!document.querySelector('#fxApply').disabled&&!document.querySelector('#effects42Panel').hidden);
       await page.locator('#fx48Controls summary').click();
       await page.locator('#fx48Secondary').check();
       await page.locator('#fx48Hue').fill('0');await page.locator('#fx48Width').fill('25');
       await page.locator('#fx48SatMin').fill('20');await page.locator('#fx48LumMin').fill('0');await page.locator('#fx48LumMax').fill('100');
       await page.locator('#fx48Shift').fill('120');
       try{await page.locator('#fx48Apply').click();}catch(error){throw Error('Secondary apply '+name+' '+width+': '+JSON.stringify(await page.evaluate(()=>{const el=document.querySelector('#fx48Apply'),panel=document.querySelector('#fx48Controls'),r=el.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return {disabled:el.disabled,open:panel.open,hit:hit?.id||hit?.tagName,status:document.querySelector('#status').textContent};})),{cause:error});}
       try{await page.waitForFunction(()=>{const c=document.querySelector('#preview'),q=c.getContext('2d').getImageData(c.width/2,c.height/2,1,1).data;return q[1]>150&&q[0]<100;});}catch(error){const info=await page.evaluate(()=>{const c=document.querySelector('#preview'),g=c.getContext('2d');return {sample:[...g.getImageData(c.width/2,c.height/2,1,1).data],corner:[...g.getImageData(6,6,1,1).data],size:[c.width,c.height],status:document.querySelector('#status').textContent};});throw Error('Color pixel assertion: '+JSON.stringify(info),{cause:error});}
       await page.locator('#fx48MaskPreview').check();
       await page.waitForFunction(()=>{const c=document.querySelector('#fx48MaskCanvas');if(c.hidden)return false;const g=c.getContext('2d');return g.getImageData(c.width/2,c.height/2,1,1).data[0]>220&&g.getImageData(2,2,1,1).data[0]<20;});
       await page.locator('#fx48CurveChannel').selectOption('red');
       await page.locator('#fx48Curve2').fill('70');await page.locator('#fx48CurveReset').click();
       await page.locator('#fx48WheelTone').selectOption('shadows');await page.locator('#fx48WheelHue').fill('220');await page.locator('#fx48WheelTint').fill('20');await page.locator('#fx48WheelReset').click();
       await page.locator('#fx48Vignette').fill('30');
       try{await page.locator('#fx48Apply').click();}catch(error){throw Error('Secondary apply '+name+' '+width+': '+JSON.stringify(await page.evaluate(()=>{const el=document.querySelector('#fx48Apply'),panel=document.querySelector('#fx48Controls'),r=el.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return {disabled:el.disabled,open:panel.open,hit:hit?.id||hit?.tagName,status:document.querySelector('#status').textContent};})),{cause:error});}
       await page.waitForFunction(()=>{const c=document.querySelector('#preview'),g=c.getContext('2d'),q=g.getImageData(c.width/2,c.height/2,1,1).data,p=g.getImageData(2,2,1,1).data;return q[1]>150&&p[1]<q[1];});
       await ensureEditedExport80(page,'standard');await page.locator('#export').click();await waitEditedExport80(page);
       const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#download').click()]);const output=join(temp,'color-'+width+'.'+download.suggestedFilename().split('.').pop());await download.saveAs(output);
       const pixel=cmd('ffmpeg',['-nostdin','-loglevel','error','-ss','1','-i',output,'-vf','crop=2:2:(iw-2)/2:(ih-2)/2,format=rgb24','-frames:v','1','-f','rawvideo','-']);assert.ok(pixel[1]>150&&pixel[0]<100&&pixel[2]<100);
       assert.deepEqual(errors,[]);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));console.log('PASS',name,width,await page.locator('#fxGpu').textContent());await page.close();
     }
   }finally{await browser.close();}
 }
}finally{if(server.listening)await new Promise(resolve=>server.close(resolve));await rm(temp,{recursive:true,force:true});}
