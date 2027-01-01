// W63 opt-in real-browser recovery acceptance, with synthetic local footage.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const temp=await mkdtemp(join(tmpdir(),'sarah-recovery-w63-')),clip=join(temp,'clip.mp4');
const assets=new Set(['video-studio.html','video-studio.css','video-studio.mjs','video-editor-core.mjs','video-turn-reverse.mjs','video-effects.mjs','video-text-styles.mjs','video-cover.mjs','video-templates.mjs','video-overlay.mjs','video-voice.mjs','video-sounds.mjs','video-export-verify.mjs','video-offline-export.mjs','video-aac.mjs','video-draft.mjs','video-autosave.mjs','video-draft-fingerprint.mjs','video-project-recovery.mjs','video-grade-advanced.mjs','video-grade-preview.mjs','video-grade-worker.mjs','video-auto-edit.mjs','video-auto-edit-apply.mjs','video-auto-edit-sampler.mjs']);
const server=createServer(async(req,res)=>{
 const name=req.url.slice(1).split('?')[0];if(req.method!=='GET'||!assets.has(name)){res.writeHead(404).end();return;}
 try{res.writeHead(200,{'Content-Type':name.endsWith('.html')?'text/html':name.endsWith('.css')?'text/css':'text/javascript','Cache-Control':'no-store'});res.end(await readFile(new URL('../../web/'+name,import.meta.url)));}catch{res.end();}
});
try{
 const ff=spawnSync('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i','color=blue:s=320x180:r=30:d=3','-f','lavfi','-i','anullsrc=r=48000:cl=mono','-c:v','libx264','-c:a','aac','-shortest','-movflags','+faststart','-pix_fmt','yuv420p','-threads','1',clip],{timeout:30000});
 if(ff.error||ff.status!==0)throw Error(ff.error??ff.stderr.toString());
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const origin='http://127.0.0.1:'+server.address().port,system=process.argv.includes('--system-chromium');
 for(const [name,engine] of system?[['Chromium',chromium]]:process.argv.includes('--webkit-only')?[['WebKit',webkit]]:[['Chromium',chromium],['WebKit',webkit]]){
  const browser=await engine.launch({headless:process.env.VIDEO_NATIVE_HEADED!=='1',...(system?{executablePath:'/usr/bin/chromium'}:{})});
  try{
   for(const width of [390,1280]){
    const context=await browser.newContext({viewport:{width,height:844},isMobile:width===390,hasTouch:width===390}),errors=[];
    const open=async()=>{const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',r=>(r.request().url().startsWith(origin+'/')||r.request().url().startsWith('blob:'+origin+'/'))?r.continue():r.abort());await page.goto(origin+'/video-studio.html?studio=current');
     // Notices about a saved edit or a second tab arrive just after loading and move the page: tap once it is still.
     await page.evaluate(async()=>{const at=()=>document.querySelector('#recoveryPanel63').getBoundingClientRect().top+scrollY,ready=()=>!/^starting/.test(document.querySelector('#autosaveState90').textContent);let y=at(),since=performance.now();
      while(!ready()||performance.now()-since<600){await new Promise(requestAnimationFrame);if(at()!==y){y=at();since=performance.now();}}});
     await page.locator('#recoveryPanel63 summary').click();return page;};
    const add=async page=>{await page.locator('#files').setInputFiles(clip);await page.waitForFunction(()=>!document.querySelector('#editor').disabled);};
    const title=async(page,text)=>{await page.locator('#title').fill(text);await page.locator('#title').dispatchEvent('change');};
    const waitSaved=async(page,n)=>page.waitForFunction(n=>document.querySelector('#recoveryStatus63').textContent.includes('Saved '+n+' local version'),n);
    const first=await open();await add(first);await title(first,'First version');
    await first.locator('#recoveryRefresh63').click();await first.waitForFunction(()=>!document.querySelector('#recoveryEnable63').disabled);
    assert.equal(await first.locator('#recoveryList63 option').count(),0);
    await first.locator('#recoveryEnable63').click();await waitSaved(first,1);
    await title(first,'Second version');await waitSaved(first,2);await first.close();
    const recovered=await open();assert.match(await recovered.locator('#recoveryStatus63').innerText(),/Autosave off/);
    await recovered.locator('#recoveryRefresh63').click();await recovered.waitForFunction(()=>document.querySelectorAll('#recoveryList63 option').length===2);
    await recovered.locator('#recoveryList63').selectOption('1');await recovered.locator('#recoveryRestore63').click();
    await recovered.locator('#draftRelink').waitFor({state:'visible'});await recovered.locator('#draftRelink').setInputFiles(clip);
    await recovered.locator('#draftConfirm').waitFor({state:'visible'});assert.equal(await recovered.locator('#clips li').count(),0);
    await recovered.locator('#draftConfirm').check();await recovered.locator('#draftRestore').click();
    await recovered.waitForFunction(()=>!document.querySelector('#editor').disabled&&document.querySelector('#title').value==='First version');
    const other=await open();await add(other);await title(other,'Other tab');
    await other.locator('#recoveryRefresh63').click();await other.waitForFunction(()=>!document.querySelector('#recoveryEnable63').disabled);
    await recovered.bringToFront();await recovered.locator('#recoveryEnable63').click();await waitSaved(recovered,3);
    await other.bringToFront();
    await other.locator('#recoveryEnable63').click();await other.waitForFunction(()=>document.querySelector('#recoveryStatus63').textContent.includes('another tab'));
    assert.match(await other.locator('#recoveryStatus63').innerText(),/Autosave off/);
    assert.equal(await other.locator('#title').inputValue(),'Other tab');
    await other.locator('#recoveryRefresh63').click();await other.waitForFunction(()=>document.querySelectorAll('#recoveryList63 option').length===3);
    other.once('dialog',dialog=>dialog.accept());await other.locator('#recoveryClear63').click();
    await other.waitForFunction(()=>document.querySelector('#recoveryStatus63').textContent.includes('versions deleted'));
    assert.equal(await other.locator('#clips li').count(),1);assert.deepEqual(errors,[]);
    await context.close();console.log('PASS',name,width,'W63 recovery, cross-tab conflict and deletion passed');
   }
  }finally{await browser.close();}
 }
}finally{if(server.listening)await new Promise(resolve=>server.close(resolve));await rm(temp,{recursive:true,force:true});}
