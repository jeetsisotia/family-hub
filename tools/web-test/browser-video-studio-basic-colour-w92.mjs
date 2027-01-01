// Brightness, contrast and saturation without the canvas filter Safari lacks.
// Chromium has both ways, so its own filter is the reference there. In every
// engine the real sliders must then change the preview as calculated.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {applyBasic92} from '../../web/video-editor-core.mjs';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const temp=await mkdtemp(join(tmpdir(),'sarah-basic-')),clip=join(temp,'clip.mp4'),web=new URL('../../web/',import.meta.url);
const server=createServer(async(req,res)=>{const name=req.url.slice(1).split('?')[0];if(!/^video-[\w-]+\.(html|css|mjs)$/.test(name)){res.writeHead(404).end();return;}
 try{const body=await readFile(new URL(name,web));res.writeHead(200,{'Content-Type':name.endsWith('.html')?'text/html':name.endsWith('.css')?'text/css':'text/javascript'});res.end(body);}catch{res.writeHead(404).end();}});
const grades=[[30,0,0],[-40,0,0],[0,50,0],[0,-60,0],[0,0,80],[0,0,-100],[20,35,-45],[-25,60,100],[100,100,100],[-100,0,0]].map(([brightness,contrast,saturation])=>({brightness,contrast,saturation}));
let failed=0;
try{
 const r=spawnSync('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i','smptebars=s=640x360:r=30:d=2','-c:v','libx264','-bf','0','-pix_fmt','yuv420p',clip],{timeout:20000});if(r.error||r.status!==0)throw Error(String(r.error??r.stderr));
 await new Promise((ok,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',ok);});const origin='http://127.0.0.1:'+server.address().port;
 for(const [name,engine] of [['Chromium',chromium],['WebKit',webkit]]){
  let browser;
  try{
   browser=await engine.launch({headless:process.env.VIDEO_NATIVE_HEADED!=='1'});const page=await browser.newPage({viewport:{width:390,height:844}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.goto(origin+'/video-studio.html?studio=current');
   const worst=await page.evaluate(async grades=>{const m=await import('./video-editor-core.mjs'),c=document.createElement('canvas');c.width=c.height=64;const x=c.getContext('2d',{willReadFrequently:true}),raw=x.createImageData(64,64);
     for(let i=0;i<4096;i++){raw.data[i*4]=(i%16)*17;raw.data[i*4+1]=(Math.floor(i/16)%16)*17;raw.data[i*4+2]=Math.floor(i/256)*17;raw.data[i*4+3]=255;}
     if(!('filter' in x))return null;const src=document.createElement('canvas');src.width=src.height=64;src.getContext('2d').putImageData(raw,0,0);let worst=0;
     for(const g of grades){x.filter=m.gradeFilter(g);x.clearRect(0,0,64,64);x.drawImage(src,0,0);x.filter='none';const want=x.getImageData(0,0,64,64).data,got=m.applyBasic92(new Uint8ClampedArray(raw.data),g);for(let i=0;i<want.length;i++)worst=Math.max(worst,Math.abs(want[i]-got[i]));}
     return worst;},grades);
   if(name==='Chromium')assert.notEqual(worst,null,'Chromium has the reference filter');
   if(worst!==null)assert.ok(worst<=2,'largest difference from the browser filter '+worst);console.log('INFO',name,worst===null?'has no canvas filter':'largest difference from its own filter '+worst+' of 255');
   await page.locator('#files').setInputFiles(clip);await page.waitForFunction(()=>!document.querySelector('#editor').disabled);
   assert.equal(await page.locator('#brightness').isEnabled(),true,'sliders on');
   const shot=()=>page.evaluate(()=>{const c=document.querySelector('#preview'),x=c.getContext('2d');return [1,3,5,7,9,11,13].map(i=>[...x.getImageData(Math.floor(c.width*i/14),Math.floor(c.height*.3),1,1).data]);});
   const before=await shot();assert.ok(new Set(before.map(String)).size>=6,'colour bars are drawn');
   for(const g of [{brightness:-30,contrast:0,saturation:0},{brightness:-30,contrast:40,saturation:0},{brightness:-30,contrast:40,saturation:-50}]){
    for(const k of Object.keys(g))await page.locator('#'+k).evaluate((e,v)=>{if(Number(e.value)===v)return;e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));},g[k]);
    const want=before.map(p=>[...applyBasic92(Uint8ClampedArray.from(p),g)]);let near=99;
    for(let t=0;t<40&&near>4;t++){await page.waitForTimeout(100);near=Math.max(...(await shot()).flatMap((p,i)=>p.map((v,c)=>Math.abs(v-want[i][c]))));}
    assert.ok(near<=4,'preview differs by '+near+' for '+JSON.stringify(g));
   }
   assert.deepEqual(errors,[]);console.log('PASS',name,'brightness, contrast and saturation');
  }catch(e){failed++;console.log('FAIL',name,String(e.message).slice(0,500));}finally{await browser?.close();}
 }
}finally{if(server.listening)await new Promise(ok=>server.close(ok));await rm(temp,{recursive:true,force:true});}
process.exitCode=failed?1:0;
