// Actual service-worker lifecycle acceptance, using real editor files and
// synthetic placeholders for the PARENT app shell (not parent-app testing).
// No production traffic, credentials or private media.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const root=new URL('../../web/',import.meta.url),worker=await readFile(new URL('sw.js',root),'utf8');
const shell=JSON.parse(worker.match(/const SHELL = (\[.*?\]);/)[1]),manifest=JSON.parse(worker.match(/^const STUDIO_SHA256 = (.*);$/m)[1]);
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const assets=new Map(await Promise.all(Object.keys(manifest).map(async name=>[name,await readFile(new URL(name,root))])));
const css=Buffer.concat([assets.get('video-studio.css'),Buffer.from('\n:root{--w69-fixture-release:second}\n')]);
const updated={...manifest,'video-studio.css':hash(css)};
const secondBody=worker.replace(/^const STUDIO_SHA256 = .*;$/m,'const STUDIO_SHA256 = '+JSON.stringify(updated)+';').replace(/^const CACHE = "[^"]+";$/m,'const CACHE = "<release>";');
const secondWorker=secondBody.replace('const CACHE = "<release>";','const CACHE = "sara-web-v197-'+hash(secondBody).slice(0,20)+'";');
const mime=name=>name.endsWith('.html')||name===''?'text/html':name.endsWith('.css')?'text/css':/\.m?js$/.test(name)?'text/javascript':'application/octet-stream';
let deployed=false,networkUnavailable=false,requests=0,offlineRequests=0;
const allowed=new Set(shell.map(name=>new URL(name,'http://local.invalid/').pathname+new URL(name,'http://local.invalid/').search));
const server=createServer((req,res)=>{
 if(networkUnavailable){offlineRequests++;req.socket.destroy();return;}
 if(req.method!=='GET'){res.writeHead(405).end();return;}
 if(req.url==='/sw.js'){res.writeHead(200,{'Content-Type':'text/javascript','Cache-Control':'no-store'}).end(deployed?secondWorker:worker);return;}
 if(!allowed.has(req.url)){res.writeHead(404).end();return;}
 const name=new URL(req.url,'http://local.invalid').pathname.slice(1);requests++;
 const body=deployed&&name==='video-studio.css'?css:assets.get(name)??Buffer.from(name===''||name.endsWith('.html')?'<!doctype html><title>Parent shell fixture</title>':'/* static parent fixture */');
 res.writeHead(200,{'Content-Type':mime(name),'Cache-Control':'no-store'}).end(body);
});
const temp=await mkdtemp(join(tmpdir(),'sarah-offline-w69-')),clip=join(temp,'local.mp4');
let failed=0;
try{
 const ff=spawnSync('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i','color=blue:s=160x90:r=30:d=2','-f','lavfi','-i','anullsrc=r=48000:cl=mono','-c:v','libx264','-c:a','aac','-shortest','-movflags','+faststart','-pix_fmt','yuv420p','-threads','1',clip],{timeout:30000});
 if(ff.error||ff.status!==0)throw Error(ff.error??ff.stderr.toString());
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const origin='http://127.0.0.1:'+server.address().port,url=origin+'/video-studio.html';
 for(const [name,engine] of [['Chromium',chromium],['WebKit',webkit]]){
  let browser,context,page,stage='launch';
  try{
   deployed=false;networkUnavailable=false;
   const options={viewport:{width:390,height:844},isMobile:true,hasTouch:true,acceptDownloads:true,serviceWorkers:'allow'};
   // Use an isolated on-disk profile for Chromium's durable registration
   // test rather than its ephemeral incognito browser context.
   if(engine===chromium)context=await engine.launchPersistentContext(join(temp,'chromium-profile'),{...options,headless:!process.env.DISPLAY,channel:'chromium'});
   else{browser=await engine.launch({headless:true});context=await browser.newContext(options);}
   console.log('INFO',name,'offline lifecycle browser mode',engine===chromium&&process.env.DISPLAY?'headed':'headless');
   // Keep a non-SARAH document alive while closing every controlled editor
   // document. This represents an ordinary browser with unrelated tabs open,
   // and prevents a headless runner from tearing down the last window.
   await context.newPage();
   const errors=[],open=async()=>{
    const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
    if(engine===chromium){
      // The automation target must not inherit DevTools' service-worker
      // bypass setting. This is a browser test setting, not a claim or
      // skipWaiting in the service worker; all control checks remain.
      const session=await context.newCDPSession(page);
      try{await session.send('Network.enable');await session.send('Network.setBypassServiceWorker',{bypass:false});}
      finally{await session.detach();}
    }
    // A real browser navigation from a link, rather than the automation
    // navigation/reload command, exercises ordinary top-level SW matching.
    await page.setContent('<a id="open-editor">Open editor</a>');
    await page.locator('#open-editor').evaluate((a,target)=>{a.href=target;},url);
    await Promise.all([page.waitForURL(url,{waitUntil:'load'}),page.locator('#open-editor').click()]);
    return page;
   };
   stage='install';page=await open();await page.locator('#offlinePanel69 > summary').click();await page.locator('#offlinePrepare69').click();
   await page.waitForFunction(async()=>{const reg=await navigator.serviceWorker.getRegistration();return reg?.active?.state==='activated';},null,{timeout:45000});
   assert.equal(await page.evaluate(()=>!!navigator.serviceWorker.controller),false,'first open must not be forcibly claimed');
   stage='controlled reopen';
   // Establish a normal fresh navigation while the initial uncontrolled
   // document is still open. This must not claim that original document;
   // the later offline stage still closes every controlled editor tab.
   const initial=page;page=await open();
   assert.equal(await initial.evaluate(()=>!!navigator.serviceWorker.controller),false,'initial document must remain uncontrolled');
   await initial.close();
   // Some Chromium automation navigations open an uncontrolled document
   // even with an activated registration. A single explicit reload of this
   // empty editor is safe; the app must never automatically reload edits.
   if(!await page.evaluate(()=>!!navigator.serviceWorker.controller)){
     console.log('INFO',name,'reopened without control; checking active registration and reloading empty editor once');
     await page.waitForFunction(async()=>{const r=await navigator.serviceWorker.getRegistration();return r?.active?.state==='activated';},null,{timeout:30000});
     await page.reload();
   }
   await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
   stage='readiness check';await page.locator('#offlinePanel69 > summary').click();await page.locator('#offlineCheck69').click();
   await page.waitForFunction(()=>document.querySelector('#offlineStatus69').textContent.includes('prepared for offline use'));
   stage='offline import';await page.close();networkUnavailable=true;page=await open();
   await page.waitForFunction(()=>!!navigator.serviceWorker.controller);await page.locator('#files').setInputFiles(clip);
   await page.waitForFunction(()=>!document.querySelector('#editor').disabled);
   const save=async(selector,path)=>{const [d]=await Promise.all([page.waitForEvent('download'),page.locator(selector).click()]);await d.saveAs(path);};
   await page.locator('#export').click();const original=join(temp,name+'-original.mp4');await save('#download',original);assert.equal(hash(await readFile(original)),hash(await readFile(clip)));
   await page.locator('#draftSave').click();await page.locator('#draftDownload').waitFor({state:'visible'});
   const draft=join(temp,name+'-offline.json');await save('#draftDownload',draft);assert.equal(JSON.parse(await readFile(draft,'utf8')).clips.length,1);
   // Keep the working project open while a second release is downloaded.
   stage='waiting update';networkUnavailable=false;deployed=true;
   await page.evaluate(async()=>{const reg=await navigator.serviceWorker.getRegistration();await reg.update();});
   await page.waitForFunction(async()=>!!(await navigator.serviceWorker.getRegistration())?.waiting,null,{timeout:45000});
   assert.equal(await page.locator('#clips li').count(),1);
   const marker=p=>p.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--w69-fixture-release').trim());
   const old=await open();assert.equal(await old.evaluate(()=>!!navigator.serviceWorker.controller),true,'new tab must be controlled');assert.equal(await marker(old),'','new tabs under old active worker still use its release');await old.close();await page.bringToFront();
   await page.locator('#offlinePanel69 > summary').click();await page.locator('#offlineCheck69').click();
   await page.waitForFunction(()=>document.querySelector('#offlineStatus69').textContent.includes('update is waiting'));
   stage='activate update';await page.close();
   let newPage;
   for(let n=0;n<12;n++){
    await new Promise(r=>setTimeout(r,250));newPage=await open();
    if(await newPage.evaluate(()=>!!navigator.serviceWorker.controller)&&await marker(newPage)==='second')break;
    await newPage.close();newPage=null;
   }
   assert.ok(newPage,'new release activates only after old pages close');assert.equal(await newPage.locator('#clips li').count(),0);
   stage='updated offline reopen';await newPage.close();networkUnavailable=true;page=await open();assert.equal(await page.evaluate(()=>!!navigator.serviceWorker.controller),true);assert.equal(await marker(page),'second');
   assert.deepEqual(errors,[]);console.log('PASS',name,'offline import / exact copy / lazy draft / waiting update / offline new release',requests,'static server requests',offlineRequests,'blocked network requests');
  }catch(error){failed++;console.error('FAIL',name,stage,error.stack??error.message);
   if(page&&!page.isClosed())try{console.error('OFFLINE STATUS',await page.locator('#offlineStatus69').textContent({timeout:1500}));console.error('WORKER STATE',await page.evaluate(async()=>{const r=await navigator.serviceWorker.getRegistration();return {controller:navigator.serviceWorker.controller?.state??null,active:r?.active?.state??null,waiting:r?.waiting?.state??null,installing:r?.installing?.state??null,scope:r?.scope??null,caches:await caches.keys()};}));}catch{}}
  finally{await context?.close();await browser?.close();}
 }
 if(failed)process.exitCode=1;
}finally{if(server.listening)await new Promise(resolve=>{server.close(resolve);server.closeAllConnections();});await rm(temp,{recursive:true,force:true});}
