// Opt-in W61 synthetic browser acceptance. No account or remote media.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const tmp=await mkdtemp(join(tmpdir(),'sarah-media-w61-'));
const a=join(tmp,'camera.mp4'),b=join(tmp,'copy.mp4');
const assets=new Set(['video-studio.html','video-studio.css','video-studio.mjs','video-editor-core.mjs','video-turn-reverse.mjs','video-effects.mjs','video-text-styles.mjs','video-cover.mjs','video-templates.mjs','video-overlay.mjs','video-voice.mjs','video-sounds.mjs','video-export-verify.mjs','video-offline-export.mjs','video-aac.mjs','video-draft.mjs','video-autosave.mjs','video-draft-fingerprint.mjs','video-grade-advanced.mjs','video-grade-preview.mjs','video-grade-worker.mjs','video-auto-edit.mjs','video-auto-edit-apply.mjs','video-auto-edit-sampler.mjs']);
const server=createServer(async(req,res)=>{
 const name=req.url.slice(1).split('?')[0];if(req.method!=='GET'||!assets.has(name)){res.writeHead(404).end();return;}
 try{res.writeHead(200,{'Content-Type':name.endsWith('.html')?'text/html':name.endsWith('.css')?'text/css':'text/javascript','Cache-Control':'no-store'});res.end(await readFile(new URL('../../web/'+name,import.meta.url)));}catch{res.end();}
});
try{
 const ff=spawnSync('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i','color=red:s=320x180:r=30:d=2','-f','lavfi','-i','anullsrc=r=48000:cl=mono','-c:v','libx264','-c:a','aac','-shortest','-movflags','+faststart','-pix_fmt','yuv420p','-threads','1',a],{timeout:30000});
 if(ff.error||ff.status!==0)throw Error(ff.error??ff.stderr.toString());await writeFile(b,await readFile(a));
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const origin='http://127.0.0.1:'+server.address().port,system=process.argv.includes('--system-chromium');
 for(const [name,engine] of system?[['Chromium',chromium]]:process.argv.includes('--webkit-only')?[['WebKit',webkit]]:[['Chromium',chromium],['WebKit',webkit]]){
  const browser=await engine.launch({headless:process.env.VIDEO_NATIVE_HEADED!=='1',...(system?{executablePath:'/usr/bin/chromium'}:{})});
  try{
   for(const width of [390,1280]){
    const page=await browser.newPage({viewport:{width,height:844},isMobile:width===390,hasTouch:width===390,acceptDownloads:true}),errors=[];
    page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',r=>(r.request().url().startsWith(origin+'/')||r.request().url().startsWith('blob:'+origin+'/'))?r.continue():r.abort());
    // The first player for the import and the first for the preview never answer, as
    // Safari's sometimes does: the app tries again by itself. Only on the phone size.
    if(width===390)await page.addInitScript(()=>{const src=Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype,'src'),load=HTMLMediaElement.prototype.load,silent=new WeakSet(),kinds=new Set();window.stalled93=kinds;
      Object.defineProperty(HTMLMediaElement.prototype,'src',{...src,set(url){const kind=this.id==='player'?'preview':'import';if(this.tagName==='VIDEO'&&url&&!kinds.has(kind)){kinds.add(kind);silent.add(this);return;}silent.delete(this);src.set.call(this,url);}});
      HTMLMediaElement.prototype.load=function(){if(!silent.has(this))load.call(this);};});
    await page.goto(origin+'/video-studio.html?studio=current');await page.locator('#files').setInputFiles([a,b]);
    await page.waitForFunction(()=>!document.querySelector('#editor').disabled&&document.querySelectorAll('#clips li').length===2,null,{timeout:45000});
    if(width===390){await page.waitForFunction(()=>!document.querySelector('#play').disabled,null,{timeout:30000});assert.deepEqual(await page.evaluate(()=>[...stalled93].sort()),['import','preview'],'both players were silent once');}
    await page.locator('#mediaPanel61 summary').click();await page.locator('#mediaSearch61').fill('camera');
    assert.match(await page.locator('#mediaSummary61').innerText(),/1 of 2 sources/);
    await page.locator('#mediaBinName61').fill('Camera A');await page.locator('#mediaBinApply61').click();
    assert.match(await page.locator('#mediaDetail61').innerText(),/Camera A/);
    await page.locator('#mediaSearch61').fill('');await page.locator('#mediaHash61').click();
    await page.waitForFunction(()=>document.querySelector('#mediaHashInfo61').textContent.includes('2 sources share matching'));
    await page.locator('#mediaSearch61').fill('camera');await page.locator('#mediaReuse61').click();
    await page.waitForFunction(()=>!document.querySelector('#editor').disabled&&document.querySelectorAll('#clips li').length===3);
    await page.locator('#draftVerifiedSave').click();await page.locator('#draftDownload').waitFor({state:'visible',timeout:30000});
    const [saved]=await Promise.all([page.waitForEvent('download'),page.locator('#draftDownload').click()]);
    const path=join(tmp,name+'-'+width+'-verified.json');await saved.saveAs(path);const text=await readFile(path,'utf8');
    const data=JSON.parse(text);assert.equal(data.version,51);assert.equal(data.sources.length,2);assert.equal(data.mediaBins[0].bin,'Camera A');
    await page.locator('#draftOpen').setInputFiles({name:'draft.json',mimeType:'application/json',buffer:Buffer.from(text)});
    await page.locator('#draftBatch61').waitFor({state:'visible'});await page.locator('#draftBatch61').setInputFiles([b]);
    await page.waitForFunction(()=>document.querySelector('#draftMissing61').textContent.includes('1 of 2'));
    await page.waitForFunction(()=>!document.querySelector('#draftBatch61').disabled);await page.locator('#draftBatch61').setInputFiles([a]);await page.locator('#draftConfirm').waitFor({state:'visible'});await page.locator('#draftConfirm').check();await page.locator('#draftRestore').click();
    await page.waitForFunction(()=>!document.querySelector('#editor').disabled&&document.querySelector('#draftStatus').textContent.includes('Draft restored'));
    assert.match(await page.locator('#mediaDetail61').innerText(),/Camera A/);assert.equal(await page.locator('#clips li').count(),3);
    assert.deepEqual(errors,[]);await page.close();console.log('PASS',name,width,'W61 media bins, verified duplicates and batch restore passed');
   }
  }finally{await browser.close();}
 }
}finally{await new Promise(resolve=>server.close(resolve));await rm(tmp,{recursive:true,force:true});}
