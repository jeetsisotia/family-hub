// Actual service-worker lifecycle acceptance, using real editor files and
// synthetic placeholders for the PARENT app shell (not parent-app testing).
// No production traffic, credentials or private media.
import {stallEvidence} from './browser-stall-evidence.mjs';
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
const mime=name=>name.endsWith('.html')||name===''?'text/html':name.endsWith('.css')?'text/css':name.endsWith('.webmanifest')?'application/manifest+json':/\.m?js$/.test(name)?'text/javascript':'application/octet-stream';
let deployed=false,networkUnavailable=false,requests=0,workerRequests=0;
const allowed=new Set(shell.map(name=>new URL(name,'http://local.invalid/').pathname+new URL(name,'http://local.invalid/').search));
const server=createServer((req,res)=>{
 if(req.method!=='GET'){res.writeHead(405).end();return;}
 if(req.url==='/sw.js'){res.writeHead(200,{'Content-Type':'text/javascript','Cache-Control':'no-store'}).end(deployed?secondWorker:worker);workerRequests++;return;}
 if(req.url==='/fixture-launch.html'){
   res.writeHead(200,{'Content-Type':'text/html','Cache-Control':'no-store'}).end('<!doctype html><meta name="viewport" content="width=device-width"><title>Browser launch fixture</title><a id="open-editor" href="/video-studio.html" target="_blank" rel="noopener">Open editor</a>');return;
 }
 if(!allowed.has(req.url.replace('?studio=current',''))){res.writeHead(404).end();return;}
 const name=new URL(req.url,'http://local.invalid').pathname.slice(1);requests++;
 const body=deployed&&name==='video-studio.css'?css:assets.get(name)??Buffer.from(name===''||name.endsWith('.html')?'<!doctype html><title>Parent shell fixture</title>':'/* static parent fixture */');
 res.writeHead(200,{'Content-Type':mime(name),'Cache-Control':'no-store'}).end(body);
});
async function diagnoseActualNavigation(context,origin){
 let probe;
 try{
  probe=await context.newPage();
  const response=await probe.goto(origin+'/fixture-launch.html',{timeout:10000});
  const launcher=await probe.evaluate(async()=>({controller:navigator.serviceWorker.controller?.state??null,active:(await navigator.serviceWorker.getRegistration())?.active?.state??null}));
  console.log('ACTUAL WORKER FRESH UNCACHED LAUNCHER',JSON.stringify({...launcher,fromWorker:response?.fromServiceWorker()}));
  const editorResponse=await probe.goto(origin+'/video-studio.html',{timeout:10000});
  const editor=await probe.evaluate(async()=>({controller:navigator.serviceWorker.controller?.state??null,active:(await navigator.serviceWorker.getRegistration())?.active?.state??null,title:document.title}));
  console.log('ACTUAL WORKER DIRECT EDITOR NAVIGATION',JSON.stringify({...editor,fromWorker:editorResponse?.fromServiceWorker(),status:editorResponse?.status()}));
 }catch(e){console.error('ACTUAL WORKER NAVIGATION PROBE ERROR',e.message);}
 finally{await probe?.close().catch(()=>{});}
}
async function diagnoseControl(context){
 const probe=createServer((req,res)=>{
  if(req.url==='/sw.js'){res.writeHead(200,{'Content-Type':'text/javascript','Cache-Control':'no-store'}).end("self.addEventListener('install',e=>e.waitUntil(caches.open('probe-cache').then(c=>c.add('/cached.html'))));self.addEventListener('fetch',e=>{const p=new URL(e.request.url).pathname;if(p==='/probe-data')e.respondWith(new Response('controlled'));if(p==='/cached.html')e.respondWith(caches.open('probe-cache').then(c=>c.match('/cached.html')));});");return;}
  if(req.url==='/cached.html'){res.writeHead(200,{'Content-Type':'text/html','Cache-Control':'no-store'}).end(`<!doctype html><meta http-equiv='Content-Security-Policy' content="default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; media-src blob:; worker-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'"><title>Cached probe</title>`);return;}
  if(req.url==='/probe-data'){res.writeHead(200,{'Content-Type':'text/plain','Cache-Control':'no-store'}).end('network');return;}
  res.writeHead(200,{'Content-Type':'text/html','Cache-Control':'no-store'}).end('<!doctype html><meta name="viewport" content="width=device-width"><a id="open" href="/fresh.html" target="_blank" rel="noopener">Open probe</a>');
 });
 let initial,fresh;
 try{
  await new Promise((resolve,reject)=>{probe.once('error',reject);probe.listen(0,'127.0.0.1',resolve);});
  const origin='http://127.0.0.1:'+probe.address().port;
  initial=await context.newPage();await initial.goto(origin+'/',{timeout:10000});
  await initial.evaluate(()=>navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'}));
  await initial.waitForFunction(async()=>((await navigator.serviceWorker.getRegistration())?.active?.state==='activated'),null,{timeout:10000});
  [fresh]=await Promise.all([context.waitForEvent('page',{timeout:10000}),initial.locator('#open').click({timeout:10000})]);
  await fresh.waitForURL(origin+'/fresh.html',{waitUntil:'load',timeout:10000});
  const info=await fresh.evaluate(async()=>({controller:navigator.serviceWorker.controller?.state??null,active:(await navigator.serviceWorker.getRegistration())?.active?.state??null,marker:await fetch('/probe-data',{cache:'no-store'}).then(r=>r.text())}));
  console.log('INDEPENDENT CHROMIUM SERVICE WORKER CONTROL PROBE',JSON.stringify(info));
  const cachedResponse=await fresh.goto(origin+'/cached.html',{timeout:10000});
  const cached=await fresh.evaluate(()=>({controller:navigator.serviceWorker.controller?.state??null,title:document.title}));
  console.log('INDEPENDENT CHROMIUM CACHED CSP NAVIGATION PROBE',JSON.stringify({...cached,fromWorker:cachedResponse?.fromServiceWorker()}));

 }catch(e){console.error('INDEPENDENT CHROMIUM SERVICE WORKER CONTROL PROBE ERROR',e.message);}
 finally{await fresh?.close().catch(()=>{});await initial?.close().catch(()=>{});if(probe.listening)await new Promise(resolve=>{probe.close(resolve);probe.closeAllConnections();});}
}
// Offline means the server is really gone and connections are refused.
// Accepting connections only to kill them left Linux WebKit's network layer
// failing every later request, ordinary fetches included, so a following
// registration.update() could hang without ever reaching the server.
let port=0;
async function goOffline(){
 networkUnavailable=true;port=server.address().port;
 await new Promise(resolve=>{server.close(resolve);server.closeAllConnections();});
}
async function goOnline(){
 if(!server.listening)await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',()=>{server.off('error',reject);resolve();});});
 networkUnavailable=false;
}
const temp=await mkdtemp(join(tmpdir(),'sarah-offline-w69-')),clip=join(temp,'local.mp4');
let failed=0;
try{
 const ff=spawnSync('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i','color=blue:s=160x90:r=30:d=2','-f','lavfi','-i','anullsrc=r=48000:cl=mono','-c:v','libx264','-c:a','aac','-shortest','-movflags','+faststart','-pix_fmt','yuv420p','-threads','1',clip],{timeout:30000});
 if(ff.error||ff.status!==0)throw Error(ff.error??ff.stderr.toString());
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const origin='http://127.0.0.1:'+server.address().port,url=origin+'/video-studio.html?studio=current';
 for(const [name,engine] of [['Chromium',chromium],['WebKit',webkit]]){
  let browser,context,page,stage='launch';
  try{
   deployed=false;await goOnline();
   const options={viewport:{width:390,height:844},isMobile:true,hasTouch:true,acceptDownloads:true,serviceWorkers:'allow'};
   // Use an isolated on-disk profile for Chromium's durable registration
   // test rather than its ephemeral incognito browser context.
   if(engine===chromium)context=await engine.launchPersistentContext(join(temp,'chromium-profile'),{...options,headless:!process.env.DISPLAY,channel:'chromium'});
   else{browser=await engine.launch({headless:true});context=await browser.newContext(options);}
   console.log('INFO',name,'offline lifecycle browser mode',engine===chromium&&process.env.DISPLAY?'headed':'headless');
   // Keep a pre-install document open to verify that the worker never
   // claims it. For reopens use an ordinary top-level tab, not a popup:
   // the independent Chromium diagnostics proved direct same-origin
   // navigation is controlled and served by the actual integrity worker.
   const launcher=await context.newPage();
   await launcher.goto(origin+'/fixture-launch.html');
   const errors=[],navigationEvidence=new WeakMap(),open=async()=>{
    const page=await context.newPage();
    page.on('pageerror',e=>errors.push(e.message));
    try{
     let launcherController=null;
     if(!networkUnavailable){await page.goto(origin+'/fixture-launch.html',{timeout:15000});launcherController=await page.evaluate(()=>navigator.serviceWorker.controller?.state??null);}
     const response=await page.goto(url,{waitUntil:'load',timeout:20000});
     navigationEvidence.set(page,{launcherController,fromWorker:response?.fromServiceWorker()});
     assert.equal(response?.status(),200,'editor navigation must succeed');
     if(networkUnavailable&&engine===chromium)assert.equal(response.fromServiceWorker(),true,'offline navigation must come from the actual worker');
     await page.bringToFront();
     return page;
    }catch(error){await page.close().catch(()=>{});throw error;}
   };
   stage='install';console.log('OFFLINE STAGE',name,stage);page=await open();await page.locator('#offlinePanel69 > summary').click();await page.locator('#offlinePrepare69').click();
   await page.waitForFunction(async()=>{const reg=await navigator.serviceWorker.getRegistration();return reg?.active?.state==='activated';},null,{timeout:45000});
   assert.equal(await page.evaluate(()=>!!navigator.serviceWorker.controller),false,'first open must not be forcibly claimed');
   // Confirm the first installation actually finished responding to the
   // editor's integrity check, not just that the registration says activated.
   await page.locator('#offlineCheck69').click();
   await page.waitForFunction(()=>document.querySelector('#offlineStatus69').textContent.includes('Static editor files are prepared. Save your work and close and reopen'));
   assert.equal(await page.evaluate(()=>!!navigator.serviceWorker.controller),false,'initial document must remain uncontrolled after preparation');
   assert.equal(await launcher.evaluate(()=>!!navigator.serviceWorker.controller),false,'pre-install launcher must remain uncontrolled');
   await page.close();await launcher.close();
   stage='controlled reopen';console.log('OFFLINE STAGE',name,stage);
   // The documented first-use flow is close and reopen once preparation is
   // confirmed. Chromium sometimes returns an uncontrolled navigation even
   // after activation; waiting or reloading that same automation target
   // never fixed it. Open fresh tabs within a bounded window instead, and
   // require both a real controller and a worker-served HTML response in
   // Chromium. Each unsuccessful tab is closed; never claim or reload it.
   const deadline=Date.now()+30000;let attempts=0;
   while(true){
    page=await open();attempts++;
    const state=await page.evaluate(async()=>({controller:navigator.serviceWorker.controller?.state??null,active:(await navigator.serviceWorker.getRegistration())?.active?.state??null}));
    const evidence=navigationEvidence.get(page);
    console.log('REOPEN CONTROL',name,attempts,JSON.stringify({...state,...evidence}));
    if(state.controller==='activated'&&(engine!==chromium||evidence.fromWorker===true))break;
    await page.close();page=null;
    assert.ok(Date.now()<deadline,'fresh controlled editor navigation did not become available within 30 seconds');
    await new Promise(r=>setTimeout(r,500));
   }
   assert.equal(await page.evaluate(()=>navigator.serviceWorker.controller?.state),'activated');
   stage='readiness check';console.log('OFFLINE STAGE',name,stage);await page.locator('#offlinePanel69 > summary').click();await page.locator('#offlineCheck69').click();
   await page.waitForFunction(()=>document.querySelector('#offlineStatus69').textContent.includes('prepared for offline use'));
   stage='offline import';console.log('OFFLINE STAGE',name,stage);await page.close();await goOffline();page=await open();
   await page.waitForFunction(()=>!!navigator.serviceWorker.controller);await page.locator('#files').setInputFiles(clip);
   await page.waitForFunction(()=>!document.querySelector('#editor').disabled);
   const save=async(selector,path)=>{const [d]=await Promise.all([page.waitForEvent('download'),page.locator(selector).click()]);await d.saveAs(path);};
   await page.locator('#export').click();const original=join(temp,name+'-original.mp4');await save('#download',original);assert.equal(hash(await readFile(original)),hash(await readFile(clip)));
   await page.locator('#draftSave').click();await page.locator('#draftDownload').waitFor({state:'visible'});
   const draft=join(temp,name+'-offline.json');await save('#draftDownload',draft);assert.equal(JSON.parse(await readFile(draft,'utf8')).clips.length,1);
   // Keep the working project open while a second release is downloaded.
   stage='waiting update';console.log('OFFLINE STAGE',name,stage);await goOnline();deployed=true;
   console.log('OFFLINE UPDATE STEP',name,'request native registration update');
   // The browser's own promise has no deadline. Fail at the same 45 s this
   // test already allows for installation, with evidence, not at the 300 s kill.
   const before=workerRequests,settled=await page.evaluate(async()=>{const reg=await navigator.serviceWorker.getRegistration();return Promise.race([reg.update().then(()=>'settled'),new Promise(r=>setTimeout(()=>r('pending'),45000))]);});
   if(settled!=='settled'){
    console.error('NATIVE UPDATE STALL',JSON.stringify({workerScriptRequests:workerRequests-before}),await stallEvidence(page,['offlineStatus69']));
    throw Error('native registration.update() did not settle in 45 s');
   }
   console.log('OFFLINE UPDATE STEP',name,'native update request acknowledged');
   await page.waitForFunction(async()=>!!(await navigator.serviceWorker.getRegistration())?.waiting,null,{timeout:45000});
   console.log('OFFLINE UPDATE STEP',name,'waiting worker verified');
   assert.equal(await page.locator('#clips li').count(),1);
   const marker=p=>p.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--w69-fixture-release').trim());
   console.log('OFFLINE UPDATE STEP',name,'open second tab on old release');const old=await open();assert.equal(await old.evaluate(()=>!!navigator.serviceWorker.controller),true,'new tab must be controlled');if(engine===chromium)assert.equal(navigationEvidence.get(old).fromWorker,true,'old-release navigation must come from the worker');assert.equal(await marker(old),'','new tabs under old active worker still use its release');await old.close();await page.bringToFront();console.log('OFFLINE UPDATE STEP',name,'old release preserved in second tab');
   await page.locator('#offlinePanel69 > summary').click();await page.locator('#offlineCheck69').click();
   await page.waitForFunction(()=>document.querySelector('#offlineStatus69').textContent.includes('update is waiting'));
   stage='activate update';console.log('OFFLINE STAGE',name,stage);await page.close();
   let newPage;
   for(let n=0;n<12;n++){
    await new Promise(r=>setTimeout(r,250));newPage=await open();
    if(await newPage.evaluate(()=>!!navigator.serviceWorker.controller)&&await marker(newPage)==='second'&&(engine!==chromium||navigationEvidence.get(newPage).fromWorker===true))break;
    await newPage.close();newPage=null;
   }
   assert.ok(newPage,'new release activates only after old pages close');assert.equal(await newPage.locator('#clips li').count(),0);
   stage='updated offline reopen';console.log('OFFLINE STAGE',name,stage);await newPage.close();await goOffline();page=await open();assert.equal(await page.evaluate(()=>!!navigator.serviceWorker.controller),true);assert.equal(await marker(page),'second');
   // The plain address opens the new editor, also without a connection.
   stage='new editor offline';await page.goto(origin+'/video-studio.html',{waitUntil:'load',timeout:20000});await page.locator('#addFirst122').waitFor({state:'visible'});await page.locator('#files').setInputFiles(clip);await page.locator('#visualTrack .visual-clip').first().waitFor({state:'attached'});await page.waitForFunction(()=>!document.querySelector('#editor').disabled);
   assert.deepEqual(errors,[]);console.log('PASS',name,'offline import / exact copy / lazy draft / waiting update / offline new release',requests,'static server requests, connections refused while offline');
  }catch(error){failed++;console.error('FAIL',name,stage,error.stack??error.message);
   if(page&&!page.isClosed())try{console.error('OFFLINE STATUS',await page.locator('#offlineStatus69').textContent({timeout:1500}));console.error('WORKER STATE',await page.evaluate(async()=>{const r=await navigator.serviceWorker.getRegistration();return {controller:navigator.serviceWorker.controller?.state??null,active:r?.active?.state??null,waiting:r?.waiting?.state??null,installing:r?.installing?.state??null,scope:r?.scope??null,caches:await caches.keys()};}));}catch{}
   if(engine===chromium&&context&&stage==='controlled reopen'){await diagnoseActualNavigation(context,origin);await diagnoseControl(context);}}
  finally{await context?.close();await browser?.close();}
 }
 if(failed)process.exitCode=1;
}finally{if(server.listening)await new Promise(resolve=>{server.close(resolve);server.closeAllConnections();});await rm(temp,{recursive:true,force:true});}
