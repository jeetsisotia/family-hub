// W95 ordinary phone photos as layers: large, stored sideways, with see-through
// parts, or HEIC. And an edit opens again when the browser returns to the page.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp,readFile,writeFile,rm,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {selectedEngines} from './video-browser-engines.mjs';
const {chromium,webkit}=createRequire(import.meta.url)('playwright'),temp=await mkdtemp(join(tmpdir(),'sarah-photos-')),web=new URL('../../web/',import.meta.url),f=n=>join(temp,n);
const server=createServer(async(req,res)=>{const name=req.url.slice(1).split('?')[0];if(!/^video-[\w-]+\.(html|css|mjs)$/.test(name)){res.writeHead(404).end();return;}
 try{const body=await readFile(new URL(name,web));res.writeHead(200,{'Content-Type':name.endsWith('.html')?'text/html':name.endsWith('.css')?'text/css':'text/javascript','Cache-Control':'no-store'});res.end(body);}catch{res.writeHead(404).end();}});
const ff=(...a)=>{const r=spawnSync('ffmpeg',['-nostdin','-loglevel','error','-y',...a],{timeout:60000});if(r.status!==0)throw new Error(String(r.stderr||r.error));};
let failed=0;
try{
 ff('-f','lavfi','-i','color=black:s=640x360:r=30:d=2','-c:v','libx264','-bf','0','-pix_fmt','yuv420p',f('base.mp4'));
 // A 12 megapixel photo in four colours: red, green above blue, yellow.
 const four=(w,h)=>['-f','lavfi','-i',`color=red:s=${w}x${h}`,'-f','lavfi','-i',`color=lime:s=${w}x${h}`,'-f','lavfi','-i',`color=blue:s=${w}x${h}`,'-f','lavfi','-i',`color=yellow:s=${w}x${h}`,'-filter_complex','[0][1]hstack[a];[2][3]hstack[b];[a][b]vstack','-frames:v','1'];
 ff(...four(2016,1512),'-q:v','2',f('plain.jpg'));
 // The same photo held upright: the camera stores it sideways and notes the turn.
 const jpg=await readFile(f('plain.jpg')),exif=Buffer.from([0xff,0xe1,0,34,0x45,0x78,0x69,0x66,0,0,0x4d,0x4d,0,42,0,0,0,8,0,1,1,0x12,0,3,0,0,0,1,0,6,0,0,0,0,0,0]);await writeFile(f('upright.jpg'),Buffer.concat([jpg.subarray(0,2),exif,jpg.subarray(2)]));
 ff('-f','lavfi','-i','color=red@0:s=3000x3000,format=rgba,drawbox=x=0:y=0:w=1500:h=3000:color=red@1:t=fill:replace=1','-frames:v','1',f('clear.png'));
 ff('-f','lavfi','-i','color=red:s=100x100','-frames:v','1',f('small.png'));
 const heic=Buffer.alloc(4100);heic.writeUInt32BE(24,0);heic.write('ftypheic',4);heic.writeUInt32BE(20,24);heic.write('ispe',28);heic.writeUInt32BE(4032,36);heic.writeUInt32BE(3024,40);await writeFile(f('broken.heic'),heic);
 // Only a Mac can make a real HEIC photo here, and only WebKit on it opens one.
 const real=process.platform==='darwin'&&spawnSync('sips',['-s','format','heic',f('plain.jpg'),'--out',f('real.heic')],{timeout:60000}).status===0;
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const origin='http://127.0.0.1:'+server.address().port;
 for(const [name,engine] of selectedEngines([['Chromium',chromium],['WebKit',webkit]])){
  const context=await engine.launchPersistentContext(f('profile-'+name),{headless:process.env.VIDEO_NATIVE_HEADED!=='1',viewport:{width:390,height:844},acceptDownloads:true});
  try{
   const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>void d.accept());
   const ready=()=>page.waitForFunction(()=>!document.querySelector('#play').disabled),said=()=>page.locator('#status').textContent(),count=()=>page.evaluate(()=>document.querySelector('#visualLayerList').options.length);
   await page.goto(origin+'/video-studio.html?studio=current');await page.setInputFiles('#files',f('base.mp4'));await ready();
   const add=async file=>{const n=await count();await page.setInputFiles('#visualLayerFile',f(file));await page.waitForFunction(n=>document.querySelector('#visualLayerList').options.length===n+1,n,{timeout:20000}).catch(async()=>assert.fail(file+' was not added: '+await said()));return said();};
   // The colours at the four corners of the layer, a quarter of its size inside.
   const corners=(w,h)=>page.evaluate(([w,h])=>{const c=document.querySelector('#preview'),g=c.getContext('2d'),W=.3*Math.min(c.width,c.height*w/h),H=W*h/w;return [[-1,-1],[1,-1],[-1,1],[1,1]].map(([x,y])=>{const p=g.getImageData(Math.round(c.width/2+x*W/4),Math.round(c.height/2+y*H/4),1,1).data;return p[0]>150&&p[1]>150?'yellow':p[0]>150?'red':p[1]>150?'green':p[2]>150?'blue':'black';}).join(' ');},[w,h]);
   const middle=async()=>{await page.evaluate(()=>{for(const [id,v] of [['visualLayerX','50'],['visualLayerY','50'],['visualLayerScale','30']])document.getElementById(id).value=v;document.querySelector('#visualLayerApply').click();});await page.waitForTimeout(500);};
   const drop=async()=>{const n=await count();await page.evaluate(()=>document.querySelector('#visualLayerRemove').click());await page.waitForFunction(n=>document.querySelector('#visualLayerList').options.length===n-1,n);};
   assert.match(await add('plain.jpg'),/smaller size \(1672 × 1254\)/);await middle();assert.equal(await corners(4,3),'red green blue yellow','a large photo');await drop();
   assert.match(await add('clear.png'),/smaller size/);await middle();assert.equal(await corners(1,1),'red black red black','see-through parts stay see-through');await drop();
   assert.doesNotMatch(await add('small.png'),/smaller/);await drop();
   if(real&&name==='WebKit'){assert.match(await add('real.heic'),/smaller size/);await middle();assert.equal(await corners(4,3),'red green blue yellow','a HEIC photo');await drop();console.log('INFO WebKit opened a real HEIC photo');}
   const before=await count();await page.setInputFiles('#visualLayerFile',f('broken.heic'));await page.waitForFunction(()=>/HEIC/.test(document.querySelector('#status').textContent),null,{timeout:25000});assert.equal(await count(),before);
   // An upright photo, then a portable draft that is given the original photo again.
   assert.match(await add('upright.jpg'),/1254 × 1672/);await middle();const upright='blue red yellow green';assert.equal(await corners(3,4),upright,'a photo that was held upright');
   await page.evaluate(()=>document.querySelector('#draftSave').click());await page.waitForFunction(()=>{const e=document.querySelector('#draftDownload');return e&&!e.hidden&&!e.disabled;});
   const [file]=await Promise.all([page.waitForEvent('download'),page.evaluate(()=>document.querySelector('#draftDownload').click())]);await file.saveAs(f(name+'.json'));
   const kept=JSON.parse(await readFile(f(name+'.json'),'utf8')).sources.find(s=>s.type==='image/jpeg');assert.ok(kept.size<(await stat(f('upright.jpg'))).size&&kept.width===1254);
   await page.setInputFiles('#draftOpen',f(name+'.json'));
   for(const one of ['base.mp4','upright.jpg']){await page.waitForFunction(()=>!document.querySelector('#draftRelink').disabled);await page.setInputFiles('#draftRelink',f(one));await page.waitForFunction(()=>/Source matched|All sources match|Try the original/.test(document.querySelector('#draftStatus').textContent),null,{timeout:20000});assert.doesNotMatch(await page.locator('#draftStatus').textContent(),/Try the original/,one);await page.waitForTimeout(200);}
   await page.evaluate(()=>document.querySelector('#draftCancel')?.click());
   // Back and forward: a browser may keep the page and show it again.
   await page.waitForFunction(()=>document.querySelector('#autosaveState90').textContent==='on'||/saved/i.test(document.querySelector('#autosaveState90').textContent));await page.waitForTimeout(3500);
   await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true})));await page.waitForFunction(()=>document.querySelector('#play').disabled);
   await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));assert.doesNotMatch(await said(),/discarded/);
   await ready();await page.waitForFunction(()=>document.querySelector('#visualLayerList').options.length===1);await page.waitForTimeout(500);assert.equal(await corners(3,4),upright,'the edit after returning');
   assert.deepEqual(errors,[]);console.log('PASS',name,'phone photos as layers, and returning to the page');
  }catch(e){failed++;console.log('FAIL',name,e.message);}finally{await context.close();}
 }
}finally{server.close();await rm(temp,{recursive:true,force:true});}
if(failed)process.exitCode=1;
