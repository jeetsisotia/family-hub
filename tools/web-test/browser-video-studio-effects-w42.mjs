// W42/W58 opt-in real-browser acceptance using synthetic clips only.
// --w58 exercises compositing, diagnostics and unchanged export pixels.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const temp=await mkdtemp(join(tmpdir(),'sarah-effects-'));
const input=join(temp,'green.mp4'),w58=process.argv.includes('--w58');
const assets=new Set(['video-studio.html','video-studio.css','video-studio.mjs','video-aac.mjs','video-export-verify.mjs','video-editor-core.mjs','video-turn-reverse.mjs','video-effects.mjs','video-text-styles.mjs','video-cover.mjs','video-templates.mjs','video-overlay.mjs','video-voice.mjs','video-sounds.mjs','video-draft.mjs','video-autosave.mjs','video-draft-fingerprint.mjs','video-grade-advanced.mjs','video-grade-preview.mjs','video-grade-worker.mjs','video-auto-edit.mjs','video-auto-edit-apply.mjs','video-auto-edit-sampler.mjs','video-offline-export.mjs']);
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
       await page.locator('#fxMask').selectOption('chroma');await page.locator('#fxBackground').selectOption('color');await page.locator('#fxBgColor').fill('#0000ff');await page.locator('#fxApply').click();
       try{await page.waitForFunction(()=>{const c=document.querySelector('#preview'),ctx=c.getContext('2d'),p=ctx.getImageData(6,6,1,1).data,q=ctx.getImageData(c.width/2,c.height/2,1,1).data;return p[2]>180&&p[1]<80&&q[0]>180&&q[2]<80;});}
       catch(error){const info=await page.evaluate(()=>{const c=document.querySelector('#preview'),ctx=c.getContext('2d');return {corner:[...ctx.getImageData(6,6,1,1).data],center:[...ctx.getImageData(c.width/2,c.height/2,1,1).data],dimensions:[c.width,c.height],status:document.querySelector('#status').textContent,mask:document.querySelector('#fxMask').value,background:document.querySelector('#fxBackground').value,gpu:document.querySelector('#fxGpu').textContent};});throw Error('Chroma pixel assertion: '+JSON.stringify(info),{cause:error});}
       if(w58){
         await page.locator('#fx58Panel summary').click();await page.locator('#fx58Diagnostics').check();
         await page.locator('#fx58MaskCanvas').waitFor({state:'visible'});
         assert.match(await page.locator('#fx58DiagnosticInfo').innerText(),/Keyed foreground alpha.*mean coverage/);
         assert.match(await page.locator('#fx58TrackInfo').innerText(),/No applied tracking/);
         await page.locator('#fx58Order').selectOption('titles-first');await page.locator('#fx58Finish').selectOption('graphics');await page.locator('#fx58Opacity').fill('50');if(width===390)await page.locator('#fx58Apply').tap();else if(name==='WebKit')await page.locator('#fx58Apply').press('Enter');else await page.locator('#fx58Apply').click();
         await page.locator('#fx58MaskCanvas').waitFor({state:'visible'});
         await page.locator('#draftSave').click();await page.locator('#draftDownload').waitFor({timeout:15000});
         const [draft]=await Promise.all([page.waitForEvent('download'),page.locator('#draftDownload').click()]);const draftPath=join(temp,'composite-'+name+'-'+width+'.json');await draft.saveAs(draftPath);
         const raw=JSON.parse(await readFile(draftPath,'utf8'));assert.equal(raw.version,44);assert.deepEqual(raw.clips[0].effects42.composite58,{order:'titles-first',finish:'graphics',overlayOpacity:.5});
       }
       await page.locator('#fxAnalyze').click();await page.waitForFunction(()=>!document.querySelector('#fxStabilize').disabled,{timeout:30000});await page.locator('#fxStabilize').click();
       await page.locator('#exportProfile').selectOption('compact');
       if(await page.locator('#export').isDisabled()){
         if(!await page.locator('#export51Controls').evaluate(el=>el.open))await page.locator('#export51Controls > summary').click();
         await page.locator('#exportFallback55').click();
         await page.waitForFunction(()=>!document.querySelector('#status').textContent.startsWith('Checking local mixed-audio'),null,{timeout:15000});
       }
       assert.equal(await page.locator('#export').isEnabled(),true,'Compatible edited export required: '+await page.locator('#status').textContent());
       await page.locator('#export').click();
       try{await page.waitForFunction(()=>!document.querySelector('#export-panel').getClientRects().length,null,{timeout:65000});assert.equal(await page.locator('#download').isVisible(),true);}
       catch(error){throw Error('Effects export failed: '+JSON.stringify({engine:name,width,status:await page.locator('#status').textContent(),details:await page.locator('#exportSpec51').textContent()}),{cause:error});}
       const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#download').click()]);const output=join(temp,'effects-'+width+'.'+download.suggestedFilename().split('.').pop());await download.saveAs(output);
       const pixel=(x,y)=>cmd('ffmpeg',['-nostdin','-loglevel','error','-ss','1','-i',output,'-vf',`crop=2:2:${x}:${y},format=rgb24`,'-frames:v','1','-f','rawvideo','-']);
       const corner=pixel('0','0'),center=pixel('(iw-2)/2','(ih-2)/2');assert.ok(corner[2]>140&&corner[1]<100);assert.ok(center[0]>140&&center[2]<100);
       assert.deepEqual(errors,[]);const overflow=await page.evaluate(()=>({viewport:innerWidth,document:document.documentElement.scrollWidth,elements:[...document.querySelectorAll('body *')].map(e=>{const r=e.getBoundingClientRect(),c=getComputedStyle(e);return {id:e.id,tag:e.tagName,classes:typeof e.className==='string'?e.className:'',right:Math.round(r.right),width:Math.round(r.width),scroll:e.scrollWidth,client:e.clientWidth,overflow:c.overflowX,control:e.matches('label')?e.querySelector('input,select')?.id:null,selected:e.matches('label')?e.querySelector('select')?.selectedOptions[0]?.textContent:null};}).filter(e=>e.width>0&&(e.right>innerWidth+1||e.scroll>e.client+1&&e.overflow==='visible')).slice(0,35)}));assert.ok(overflow.document<=overflow.viewport+1,JSON.stringify(overflow));console.log('PASS',name,width,await page.locator('#fxGpu').textContent());await page.close();
     }
   }finally{await browser.close();}
 }
}finally{if(server.listening)await new Promise(resolve=>server.close(resolve));await rm(temp,{recursive:true,force:true});}
