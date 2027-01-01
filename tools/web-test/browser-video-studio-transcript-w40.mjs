// W40 opt-in real-browser acceptance using synthetic clips only.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const temp=await mkdtemp(join(tmpdir(),'sarah-transcript-'));
const red=join(temp,'red.mp4'),blue=join(temp,'blue.mp4'),stripe=join(temp,'stripe.mp4');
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
 ff(['-f','lavfi','-i','color=c=blue:s=320x180:r=30:d=6','-f','lavfi','-i','sine=frequency=440:duration=2','-f','lavfi','-i','anullsrc=r=44100:cl=mono:d=2','-f','lavfi','-i','sine=frequency=660:duration=2','-filter_complex','[1:a][2:a][3:a]concat=n=3:v=0:a=1[a]','-map','0:v','-map','[a]','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac','-threads','1','-shortest','-movflags','+faststart',red]);
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const origin='http://127.0.0.1:'+server.address().port,system=process.argv.includes('--system-chromium');
 for(const [name,engine] of system?[['Chromium',chromium]]:process.argv.includes('--webkit-only')?[['WebKit',webkit]]:[['Chromium',chromium],['WebKit',webkit]]){
   console.log('STAGE',name,'launch');
   const browser=await engine.launch({headless:true,...(system?{executablePath:'/usr/bin/chromium'}:{})});
   try{
     for(const width of [390,1280]){
       console.log('STAGE',name,width,'new page');
       const page=await browser.newPage({viewport:{width,height:844},isMobile:width===390,hasTouch:width===390,acceptDownloads:true}),errors=[];
       // Mock only the browser-local translation model; the PCM analysis, cuts,
       // subtitle edit, undo and export exercise the real browser media path.
       await page.addInitScript(()=>{Object.defineProperty(window,'Translator',{configurable:true,value:{availability:async()=> 'available',create:async()=>({translate:async text=>'Translated '+text,destroy(){}})}});});
       page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',r=>(r.request().url().startsWith(origin+'/')||r.request().url().startsWith('blob:'+origin+'/'))?r.continue():r.abort());
       console.log('STAGE',name,width,'navigate and import');
       await page.goto(origin+'/video-studio.html?studio=current');
       await page.locator('#files').setInputFiles(red);await page.waitForFunction(()=>!document.querySelector('#editor').disabled);
       await page.locator('#subtitleFile').setInputFiles({name:'speech.srt',mimeType:'text/plain',buffer:Buffer.from('1\n00:00:00,500 --> 00:00:05,500\nHello um world\n')});
       await page.waitForFunction(()=>document.querySelectorAll('#transcriptWords option').length===3);
       console.log('STAGE',name,width,'filler and quiet analysis');
       await page.locator('#transcriptFillers').click();await page.waitForFunction(()=>document.querySelector('#transcriptSuggestions').textContent.includes('Possible filler: um'));
       await (width===390?page.locator('#transcriptAnalyze').tap():page.locator('#transcriptAnalyze').press('Enter'));await page.waitForFunction(()=>document.querySelector('#transcriptSuggestions').textContent.includes('Quiet audio'));
       console.log('STAGE',name,width,'segment and apply');
       await page.locator('#transcriptSegments').click();await page.waitForFunction(()=>document.querySelector('#transcriptSuggestions').textContent.includes('Quiet gap'));
       const quiet=page.locator('.transcript-suggestion').filter({hasText:'Quiet audio'});await quiet.locator('input').check();
       page.once('dialog',d=>d.accept());await page.locator('#transcriptApply').click();await page.waitForFunction(()=>document.querySelectorAll('#clips li').length===2&&!document.querySelector('#editor').disabled);
       await page.locator('#undo').click();await page.waitForFunction(()=>document.querySelectorAll('#clips li').length===1&&!document.querySelector('#editor').disabled);
       console.log('STAGE',name,width,'translate');
       await page.locator('#translateCheck').click();await page.waitForFunction(()=>!document.querySelector('#translateRun').disabled);
       page.once('dialog',d=>d.accept());await page.locator('#translateRun').click();await page.waitForFunction(()=>document.querySelector('#textCueList').textContent.includes('Translated Hello um world'));
       console.log('STAGE',name,width,'download subtitle');
       await page.locator('#subtitleSrt').click();const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#subtitleDownload').click()]);const path=join(temp,'translated-'+width+'.srt');await download.saveAs(path);assert.match(await readFile(path,'utf8'),/Translated Hello um world/);
       assert.deepEqual(errors,[]);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await page.close();console.log('PASS',name,width,'local PCM analysis, transcript cuts, undo and translation UI (mocked model)');
     }
   }finally{console.log('STAGE',name,'close browser');await browser.close();console.log('STAGE',name,'browser closed');}
 }
}finally{if(server.listening)await new Promise(resolve=>server.close(resolve));await rm(temp,{recursive:true,force:true});}
