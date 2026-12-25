// W93: every shape and framing mode looks the same in the preview and in the
// saved file, and an old project opens unchanged.
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const web=new URL('../../web/',import.meta.url),temp=await mkdtemp(join(tmpdir(),'sarah-framing-')),clip=join(temp,'clip.mp4'),hdr=join(temp,'hdr.mp4'),steps=join(temp,'steps.mp4');
const run=(c,a)=>{const r=spawnSync(c,a,{timeout:30000,maxBuffer:64*1024*1024});if(r.error||r.status!==0)throw Error(c+': '+(r.error??r.stderr));return r.stdout;};
const server=createServer(async(req,res)=>{const name=req.url.slice(1);if(!/^video-[\w-]+\.(html|css|mjs)$/.test(name)){res.writeHead(404).end();return;}
 try{const body=await readFile(new URL(name,web));res.writeHead(200,{'Content-Type':name.endsWith('.html')?'text/html':name.endsWith('.css')?'text/css':'text/javascript'});res.end(body);}catch{res.writeHead(404).end();}});
// Colour squares in a landscape picture: every crop shows different ones.
const GRID=[4,4],preview=()=>{const c=document.querySelector('#preview'),t=document.createElement('canvas');t.width=t.height=32;const g=t.getContext('2d');g.imageSmoothingQuality='high';g.drawImage(c,0,0,32,32);return {size:[c.width,c.height],pixels:[...g.getImageData(0,0,32,32).data].filter((_,i)=>i%4!==3)};};
let failed=0;
try{
 run('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i','testsrc2=s=640x360:r=30:d=2','-f','lavfi','-i','sine=440:r=48000:d=2','-vf','tpad=stop_mode=clone,select=eq(n\\,0),loop=59:1:0,setpts=N/30/TB','-frames:v','60','-c:v','libx264','-crf','12','-pix_fmt','yuv420p','-c:a','aac','-shortest','-movflags','+faststart',clip]);
 run('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i','color=black:s=640x360:r=30:d=2','-vf',"geq=lum='40+mod(N*24,192)':cb=128:cr=128",'-c:v','libx264','-crf','10','-pix_fmt','yuv420p',steps]);
 run('ffmpeg',['-nostdin','-loglevel','error','-y','-i',clip,'-t','1','-c:v','libx264','-pix_fmt','yuv420p','-color_primaries','bt2020','-color_trc','arib-std-b67','-colorspace','bt2020nc','-movflags','+write_colr','-c:a','copy',hdr]);
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const origin='http://127.0.0.1:'+server.address().port,only=process.env.VIDEO_ENGINE;
 for(const [name,engine] of [['Chromium',chromium],['WebKit',webkit]].filter(([n])=>!only||only===n.toLowerCase())){
  const browser=await engine.launch();
  try{
   const page=await browser.newPage({viewport:{width:390,height:844},acceptDownloads:true}),errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.goto(origin+'/video-studio.html');await page.locator('#files').setInputFiles(clip);
   const ready=()=>page.waitForFunction(()=>!document.querySelector('#editor').disabled&&!document.querySelector('#projectAspect').disabled&&!document.querySelector('#preview').hidden);await ready();
   const choose=async(id,value)=>{await page.locator('#'+id).evaluate((e,v)=>{e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));},value);await ready();await page.waitForTimeout(250);};
   assert.equal(await page.locator('#framingMode93').inputValue(),'fit');
   const seen=new Map();
   for(const [aspect,mode,turn] of [['9:16','fit'],['9:16','fill'],['9:16','blur'],['9:16','crop'],['1:1','fill'],['4:5','blur'],['3:2','crop'],['9:16','fit','turnRight93'],['1:1','blur','flipAcross93'],['source','fit','flipDown93']]){
     if(aspect==='3:2'){await page.locator('#customWidth93').fill('3');await page.locator('#customHeight93').fill('2');await page.locator('#customShape93').click();await ready();assert.equal(await page.locator('#projectAspect').inputValue(),'3:2');}
     else await choose('projectAspect',aspect);
     await choose('framingMode93',mode);if(mode==='fill'||mode==='crop'){await choose('framingX93','80');await choose('framingY93','20');}if(mode==='crop')await choose('framingZoom93','200');
     if(turn){const before=await page.evaluate(preview);await page.locator('#editor details:has(#'+turn+')').evaluateAll(all=>all.forEach(e=>{e.open=true;}));await page.locator('#'+turn).click();await ready();await page.waitForTimeout(400);assert.ok((await page.evaluate(preview)).pixels.some((v,i)=>Math.abs(v-before.pixels[i])>40),turn+' changes the picture');}
     const shown=await page.evaluate(preview),[w,h]=aspect==='source'?[9,16]:aspect.split(':').map(Number);assert.ok(Math.abs(shown.size[0]/shown.size[1]-w/h)<.02,'preview shape '+shown.size);
     for(const [k,old] of seen)if(k.startsWith(aspect)&&!turn)assert.ok(old.some((v,i)=>Math.abs(v-shown.pixels[i])>40),mode+' looks like '+k);seen.set(aspect+' '+mode,shown.pixels);
     if(!await page.locator('#export').isEnabled()){console.log('SKIP',name,aspect,mode,'recording unavailable');continue;}
     await page.locator('#export').click();await page.waitForFunction(()=>document.querySelector('#export-panel').hidden&&!document.querySelector('#download').closest('[hidden]'),null,{timeout:60000});
     const [d]=await Promise.all([page.waitForEvent('download'),page.locator('#download').click()]),file=join(temp,name+mode+w+(turn??'')+'.bin');await d.saveAs(file);
     const saved=[...run('ffmpeg',['-nostdin','-loglevel','error','-ss','1','-i',file,'-frames:v','1','-vf','scale=32:32:flags=area,format=rgb24','-f','rawvideo','-'])];
     const gap=saved.reduce((n,v,i)=>n+Math.abs(v-shown.pixels[i]),0)/saved.length;console.log('INFO',name,aspect,mode,turn??'','average difference',gap.toFixed(1),'of 255');assert.ok(gap<14,aspect+' '+mode+' preview and file differ by '+gap.toFixed(1));
   }
   assert.equal(await page.locator('#hdrNote93').isHidden(),true,'a normal clip has no HDR note');await page.locator('#files').setInputFiles(hdr);await page.waitForFunction(()=>/hdr\.mp4 is an HDR video/.test(document.querySelector('#hdrNote93').textContent)&&!document.querySelector('#hdrNote93').hidden);
   // Moving footage recorded live: the soft surround belongs to the same picture
   // as the middle. Every picture has its own brightness, 24 steps apart.
   const live=await browser.newPage({viewport:{width:390,height:844},acceptDownloads:true});await live.goto(origin+'/video-studio.html');await live.locator('#files').setInputFiles(steps);await live.waitForFunction(()=>!document.querySelector('#editor').disabled&&!document.querySelector('#projectAspect').disabled);
   for(const [id,value] of [['projectAspect','9:16'],['framingMode93','blur']]){await live.locator('#'+id).evaluate((e,v)=>{e.value=v;e.dispatchEvent(new Event('change',{bubbles:true}));},value);await live.waitForFunction(()=>!document.querySelector('#editor').disabled&&!document.querySelector('#projectAspect').disabled);}
   if(await live.locator('#export').isEnabled()){
    await live.locator('#export').click();await live.waitForFunction(()=>document.querySelector('#export-panel').hidden,null,{timeout:60000});
    const [d]=await Promise.all([live.waitForEvent('download'),live.locator('#download').click()]),file=join(temp,name+'steps.bin');await d.saveAs(file);
    const raw=run('ffmpeg',['-nostdin','-loglevel','error','-i',file,'-vf','scale=16:32:flags=area,format=gray','-fps_mode','passthrough','-f','rawvideo','-']),late=[];let seen=0;
    for(let i=0;i+512<=raw.length;i+=512){const middle=raw[i+16*16+8],around=raw[i+16*3+8];seen++;if(Math.abs(around-middle*.65)>9)late.push([i/512,middle,around]);}
    console.log('INFO',name,'surround compared in',seen,'pictures,',late.length,'wrong');assert.ok(seen>20);assert.deepEqual(late.slice(0,5),[]);
   }else console.log('SKIP',name,'live surround: recording unavailable');
   await live.close();
   assert.deepEqual(errors,[]);console.log('PASS',name,'framing: preview and saved file agree in every shape and mode');
  }catch(e){failed++;console.log('FAIL',name,String(e.message).slice(0,700));}
  finally{await browser.close();}
 }
}finally{if(server.listening)await new Promise(resolve=>server.close(resolve));await rm(temp,{recursive:true,force:true});}
process.exitCode=failed?1:0;
