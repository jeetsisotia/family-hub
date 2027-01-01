// W46 opt-in real-browser acceptance using synthetic clips only.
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
       await page.locator('#fxMask').selectOption('chroma');await page.locator('#fxBackground').selectOption('color');await page.locator('#fxBgColor').fill('#0000ff');await page.locator('#fxApply').click();
       try{await page.waitForFunction(()=>{const c=document.querySelector('#preview'),ctx=c.getContext('2d'),p=ctx.getImageData(6,6,1,1).data,q=ctx.getImageData(c.width/2,c.height/2,1,1).data;return p[2]>180&&p[1]<80&&q[0]>180&&q[2]<80;});}catch(error){const info=await page.evaluate(()=>{const c=document.querySelector('#preview'),g=c.getContext('2d');return {sample:[...g.getImageData(c.width/2,c.height/2,1,1).data],corner:[...g.getImageData(6,6,1,1).data],size:[c.width,c.height],status:document.querySelector('#status').textContent};});throw Error('Color pixel assertion: '+JSON.stringify(info),{cause:error});}
       const model={schema:'sarah-matte-network-v1',layers:[{channels:1,kernel:1,weights:[10,-10,0],bias:[0]}]};
       await page.locator('#fxModelFile').setInputFiles({name:'model.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(model))});
       await page.waitForFunction(()=>document.querySelector('#fxMatteInfo').textContent.includes('neural-model'));
       const w=128,h=72,alpha=Array.from({length:w*h},(_,i)=>i%w>=38&&i%w<90&&Math.floor(i/w)>=16&&Math.floor(i/w)<56?'ff':'00').join('');
       await page.locator('#fxMatteFile').setInputFiles({name:'subject.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({schema:'sarah-subject-matte-v2',width:w,height:h,frames:[{time:0,alpha},{time:3.9,alpha}]}))});
       await page.waitForFunction(()=>document.querySelector('#fxMattePreview').width===128&&document.querySelector('#fxMatteInfo').textContent.includes('imported'));
       await page.locator('#fxTemporal').selectOption('motion');await page.locator('#fxTemporalApply').click();
       await page.locator('#fxBackground').selectOption('none');await page.locator('#fxApply').click();await page.locator('#fxRepair').click();
       await page.waitForFunction(()=>{const c=document.querySelector('#preview'),ctx=c.getContext('2d'),p=ctx.getImageData(c.width/2,c.height/2,1,1).data;return p[1]>150&&p[0]<100;});
       await page.locator('#fxPlateBuild').click();await page.waitForFunction(()=>!document.querySelector('#fxPlateSave').disabled);
       assert.match(await page.locator('#fxPlateSelect option').last().textContent(),/^clean-plate-.*\.png$/);
       await page.locator('#fxUpscale').check();await page.locator('#fxEnhanceApply').click();
       await page.locator('#fxMotionBlur').fill('20');await page.locator('#fxRolling').fill('3');await page.locator('#fxNoiseLuma').fill('25');await page.locator('#fxNoiseChroma').fill('25');await page.locator('#fxRestoreApply').click();
       await page.waitForFunction(()=>document.querySelector('#preview').width===480);
       await ensureEditedExport80(page,'standard');await page.locator('#export').click();await waitEditedExport80(page);
       const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#download').click()]);const output=join(temp,'effects-'+width+'.'+download.suggestedFilename().split('.').pop());await download.saveAs(output);
       const pixel=(x,y)=>cmd('ffmpeg',['-nostdin','-loglevel','error','-ss','1','-i',output,'-vf',`crop=2:2:${x}:${y},format=rgb24`,'-frames:v','1','-f','rawvideo','-']);
       const info=JSON.parse(cmd('ffprobe',['-v','error','-select_streams','v:0','-show_streams','-of','json',output]).toString());assert.equal(info.streams[0].width,1280);const corner=pixel('0','0'),center=pixel('(iw-2)/2','(ih-2)/2');assert.ok(corner[1]>140&&corner[0]<100);assert.ok(center[1]>140&&center[0]<100);
       assert.deepEqual(errors,[]);{const layout=await page.evaluate(()=>({viewport:innerWidth,document:document.documentElement.scrollWidth,visualViewport:visualViewport?.width,elements:[...document.querySelectorAll('body *')].map(e=>{const r=e.getBoundingClientRect(),c=getComputedStyle(e);return {id:e.id,tag:e.tagName,classes:typeof e.className==='string'?e.className:'',right:Math.round(r.right),left:Math.round(r.left),width:Math.round(r.width),scroll:e.scrollWidth,client:e.clientWidth,overflow:c.overflowX,position:c.position,control:e.matches('label')?e.querySelector('input,select')?.id:null,selected:e.matches('label')?e.querySelector('select')?.selectedOptions[0]?.textContent:null};}).filter(e=>e.width>0&&(e.right>innerWidth+1||e.scroll>e.client+1&&e.overflow==='visible')).slice(0,35)}));assert.ok(layout.document<=layout.viewport+1,JSON.stringify({engine:name,width,...layout}));};console.log('PASS',name,width,await page.locator('#fxGpu').textContent());await page.close();
     }
   }finally{await browser.close();}
 }
}finally{if(server.listening)await new Promise(resolve=>server.close(resolve));await rm(temp,{recursive:true,force:true});}
