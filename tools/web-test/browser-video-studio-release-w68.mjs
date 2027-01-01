// Public UI release acceptance; no test bridge, fake media, or disabled CSP.
// Uses synthetic clips only. Unsupported encoders are reported separately
// and a run without at least one FFprobe-verified edited output fails.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp,readFile,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const web=new URL('../../web/',import.meta.url);
const assets=new Set((await readdir(web)).filter(name=>/^video-[\w-]+\.(mjs|css|html|webmanifest|png)$/.test(name)));
const server=createServer(async(req,res)=>{
 const name=req.url.slice(1).split('?')[0];
 if(req.method!=='GET'||!assets.has(name)){res.writeHead(404).end();return;}
 try{res.writeHead(200,{'Content-Type':name.endsWith('.html')?'text/html; charset=utf-8':name.endsWith('.css')?'text/css':name.endsWith('.webmanifest')?'application/manifest+json':name.endsWith('.png')?'image/png':'text/javascript','Cache-Control':'no-store'});res.end(await readFile(new URL(name,web)));}
 catch{res.writeHead(500).end();}
});
const work=await mkdtemp(join(tmpdir(),'sarah-release-w68-'));
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const cmd=(name,args)=>{const r=spawnSync(name,args,{timeout:30000,maxBuffer:2*1024*1024});if(r.error||r.status!==0)throw Error(r.error??r.stderr.toString());return r.stdout;};
const ff=args=>cmd('ffmpeg',['-nostdin','-loglevel','error','-y',...args]);
const clips=['red','blue'].map(color=>join(work,color+'.mp4'));
let verified=0,failed=0,completed=0;
try{
 for(const [i,color] of ['red','blue'].entries())ff(['-f','lavfi','-i','color=c='+color+':s=320x180:r=30:d=3','-f','lavfi','-i','sine=frequency='+[440,660][i]+':sample_rate=48000:duration=3','-c:v','libx264','-threads','1','-pix_fmt','yuv420p','-c:a','aac','-shortest','-movflags','+faststart',clips[i]]);
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const origin='http://127.0.0.1:'+server.address().port;
 for(const [engineName,engine] of [['Chromium',chromium],['WebKit',webkit]]){
  let browser;
  try{
   browser=await engine.launch({headless:true,...(engine===chromium?{channel:'chromium'}:{})});
   for(const width of [390,1280]){
    const label=engineName+' '+width,context=await browser.newContext({viewport:{width,height:844},isMobile:width===390,hasTouch:width===390,acceptDownloads:true});
    const page=await context.newPage(),errors=[],missing=[],external=[];
    page.setDefaultTimeout(20000);
    page.on('pageerror',e=>errors.push(e.message));
    page.on('response',r=>{if(r.status()>=400&&new URL(r.url()).pathname.startsWith('/video-'))missing.push(r.url());});
    await page.route(url=>url.protocol!=='blob:'||url.origin!==origin,r=>{const url=r.request().url();if(url.startsWith(origin+'/')||url.startsWith('blob:'+origin+'/'))return r.continue();external.push(url);return r.abort();});
    const ready=()=>page.waitForFunction(()=>!document.querySelector('#editor').disabled&&!document.querySelector('#player').seeking);
    const download=async(selector,filename)=>{const [file]=await Promise.all([page.waitForEvent('download'),page.locator(selector).click()]);const path=join(work,filename);await file.saveAs(path);return path;};
    let stage='open';
    try{
     await page.goto(origin+'/video-studio.html?studio=current');
     assert.equal(await page.locator('#export').isDisabled(),true);
     stage='import/preview';const started=performance.now();await page.locator('#files').setInputFiles(clips[0]);await ready();
     console.log('METRIC',label,'first import and decoded preview ms',Math.round(performance.now()-started));
     const sample=()=>page.evaluate(()=>{
       const v=document.querySelector('#player'),p=document.querySelector('#preview'),direct=document.createElement('canvas');direct.width=direct.height=2;
       const g=direct.getContext('2d',{willReadFrequently:true});g.drawImage(v,0,0,2,2);
       return {preview:[...p.getContext('2d').getImageData(p.width/2,p.height/2,1,1).data],direct:[...g.getImageData(1,1,1,1).data],ready:v.readyState,time:v.currentTime,seeking:v.seeking,status:document.querySelector('#status').textContent};
     });
     const pixels=await sample();console.log('PIXELS',label,JSON.stringify(pixels));
     assert.ok(pixels.direct[0]>180&&pixels.direct[2]<80,'decoded source frame must be red: '+JSON.stringify(pixels));
     assert.ok(pixels.preview[0]>180&&pixels.preview[2]<80,'editor preview must retain the red source: '+JSON.stringify(pixels));
     const caps=await page.evaluate(()=>({recorder:typeof window.MediaRecorder,canvasCapture:typeof document.createElement('canvas').captureStream,videoEncoder:typeof window.VideoEncoder,audioEncoder:typeof window.AudioEncoder,videoFrame:typeof window.VideoFrame,audioData:typeof window.AudioData,mp4:!!window.MediaRecorder?.isTypeSupported?.('video/mp4'),webm:!!window.MediaRecorder?.isTypeSupported?.('video/webm')}));
     console.log('CODECS',label,JSON.stringify(caps));
     assert.equal(await page.locator('#export').textContent(),'Save original');
     stage='exact original';await page.locator('#export').click();
     const copy=await download('#download',engineName+'-'+width+'-original.mp4');
     assert.equal(hash(await readFile(copy)),hash(await readFile(clips[0])));
     stage='invalid import';await page.locator('#files').setInputFiles({name:'invalid.txt',mimeType:'text/plain',buffer:Buffer.from('not a video')});
     await page.waitForFunction(()=>!document.querySelector('#editor').disabled&&/rejected|supported|video/i.test(document.querySelector('#status').textContent));
     assert.equal(await page.locator('#clips li').count(),1);
     await page.locator('#export51Controls > summary').click();
     const bitrate=page.locator('#exportBitrate51');
     await bitrate.fill('');await bitrate.dispatchEvent('change');
     assert.equal(await page.locator('#export').isDisabled(),true);
     assert.equal(await page.locator('#editor').isDisabled(),false);
     await bitrate.fill('0');await bitrate.dispatchEvent('change');
     assert.equal(await page.locator('#export').textContent(),'Save original');assert.equal(await page.locator('#export').isEnabled(),true);
     await page.locator('#export51Controls > summary').click();
     stage='second clip';await page.locator('#files').setInputFiles(clips[1]);await page.waitForFunction(()=>document.querySelectorAll('#clips li').length===2&&!document.querySelector('#editor').disabled);
     await page.locator('#clips button').first().click();await ready();
     await page.locator('#start').fill('0.5');await page.locator('#end').fill('2.5');await page.locator('#trim').click();await ready();
     assert.match(await page.locator('#clips button').first().innerText(),/0\.50–2\.50s/);
     assert.equal(Number(await page.locator('#projectSeek').getAttribute('max')),5);
     await page.locator('#undo').click();await ready();assert.equal(Number(await page.locator('#projectSeek').getAttribute('max')),6);
     await page.locator('#redo').click();await ready();assert.equal(Number(await page.locator('#projectSeek').getAttribute('max')),5);
     stage='draft save';await page.locator('#draftSave').click();await page.locator('#draftDownload').waitFor({state:'visible'});
     const draft=await download('#draftDownload',engineName+'-'+width+'-draft.json');
     const doc=JSON.parse(await readFile(draft,'utf8'));assert.equal(doc.clips.length,2);
     // Verify desktop keyboard activation as well as touch/mouse activation.
     // Accept the actual confirmation concurrently with the user action.
     stage='clear project';const confirmation=page.waitForEvent('dialog').then(async d=>{assert.equal(d.type(),'confirm');await d.accept();});
     await Promise.all([confirmation,width===1280?page.locator('#clear').press('Enter'):page.locator('#clear').click()]);
     assert.equal(await page.locator('#clips li').count(),0);
     stage='draft relink';await page.locator('#draftOpen').setInputFiles(draft);await page.locator('#draftRelink').waitFor({state:'visible'});
     for(const clip of clips){await page.locator('#draftRelink').setInputFiles(clip);await page.waitForFunction(()=>!document.querySelector('#draftRelink').disabled||!document.querySelector('#draftConfirmLabel').hidden);}
     await page.locator('#draftConfirm').check();await page.locator('#draftRestore').click();await ready();
     assert.equal(await page.locator('#clips li').count(),2);assert.equal(Number(await page.locator('#projectSeek').getAttribute('max')),5);
     stage='edited queue';await page.locator('#export51Controls > summary').click();await page.locator('#exportPreset65').selectOption('share');await page.locator('#exportApply65').click();
     if(await page.locator('#exportEnqueue51').isDisabled()){
      await page.locator('#exportFallback55').click();
      await page.waitForFunction(()=>!document.querySelector('#status').textContent.startsWith('Checking local mixed-audio'),null,{timeout:15000});
     }
     if(await page.locator('#exportEnqueue51').isEnabled()){
      const enqueue=page.locator('#exportEnqueue51'),run=page.locator('#exportRun51'),row=page.locator('#exportQueue51 .export-queue-row');
      await enqueue.click();await run.click();await page.locator('#export-panel').waitFor({state:'visible'});await page.locator('#cancel').click();
      await page.waitForFunction(()=>document.querySelector('#exportQueue51').textContent.includes('cancelled')&&!document.querySelector('#export-panel').getClientRects().length);
      assert.equal(await row.locator('a').count(),0);await row.getByRole('button',{name:'Remove'}).click();
      await enqueue.click();await run.click();
      try{await page.waitForFunction(()=>document.querySelector('#exportQueue51 a[download]')||/failed|cancelled/i.test(document.querySelector('#exportQueue51').textContent),null,{timeout:45000});
      assert.ok(await row.getByRole('link',{name:'Save video'}).count(),'queued export did not produce a download');}
      catch(error){throw Error('Edited export failed: '+JSON.stringify({queue:await row.innerText(),status:await page.locator('#status').textContent(),diagnostics:await page.locator('#exportDiagnostics65').textContent()}),{cause:error});}
      const output=await download('#exportQueue51 .export-queue-row a',engineName+'-'+width+'-rendered');
      const info=JSON.parse(cmd('ffprobe',['-v','error','-show_streams','-show_format','-of','json',output]).toString());
      const video=info.streams.find(s=>s.codec_type==='video');assert.ok(video&&info.streams.some(s=>s.codec_type==='audio'));
      assert.equal(video.width,320);assert.equal(video.height,180);assert.ok(Math.abs(Number(info.format.duration)-5)<.4);
      cmd('ffmpeg',['-v','error','-i',output,'-f','null','-']);verified++;console.log('PASS',label,'edited export and queue cancellation');
     }else console.log('SKIP',label,'edited recording unavailable:',await page.locator('#exportDiagnostics65').textContent());
     assert.deepEqual(errors,[]);assert.deepEqual(missing,[]);assert.deepEqual(external,[]);
     const layout=await page.evaluate(()=>({width:innerWidth,scrollWidth:document.documentElement.scrollWidth,overflow:[...document.querySelectorAll('body *')].filter(e=>e.getClientRects().length&&e.getBoundingClientRect().right>innerWidth+1).slice(0,15).map(e=>({tag:e.tagName,id:e.id,cls:String(e.className).slice(0,80),right:Math.round(e.getBoundingClientRect().right)}))}));
     assert.ok(layout.scrollWidth<=layout.width+1,JSON.stringify(layout));
     console.log('PASS',label,'public import / exact copy / validation / edit / undo / relink');completed++;
    }catch(e){failed++;console.error('FAIL',label,stage,e.message);try{console.error('SMOKE STATE',await page.locator('#status').textContent({timeout:1500}));}catch{}}
    finally{await context.close();}
   }
  }catch(e){failed++;console.error('FAIL',engineName,e.message);}
  finally{await browser?.close();}
 }
 if(completed!==4||verified===0||failed)process.exitCode=1;
 console.log('RELEASE RESULTS',JSON.stringify({completed,expected:4,verifiedEditedExports:verified,failed}));
}finally{if(server.listening)await new Promise(resolve=>server.close(resolve));await rm(work,{recursive:true,force:true});}
