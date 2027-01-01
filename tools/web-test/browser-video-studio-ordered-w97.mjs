// Saving reads the pictures of an MP4 or MOV in order instead of jumping to each.
// Every picture here carries its own number, so a wrong, missing or repeated one
// is seen. The saved file must be the one the careful way makes, and a decoder
// that shows something else must never reach a file.
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {selectedEngines} from './video-browser-engines.mjs';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const root=new URL('../../web/',import.meta.url),temp=await mkdtemp(join(tmpdir(),'ordered-w97-')),f=n=>join(temp,n);let failed=0;
const ff=(...args)=>{const r=spawnSync('ffmpeg',['-nostdin','-loglevel','error','-y',...args],{timeout:60000,maxBuffer:256*1024*1024});assert.equal(r.status,0,String(r.error??r.stderr));return r.stdout;};
const server=createServer(async(q,r)=>{try{const n=new URL(q.url,'http://x').pathname.slice(1);if(!/^[a-z0-9.-]+$/i.test(n))throw 0;const b=await readFile(new URL(n,root));r.writeHead(200,{'content-type':n.endsWith('.html')?'text/html':n.endsWith('.css')?'text/css':'text/javascript'});r.end(b);}catch{r.writeHead(404).end();}});
// Eight blocks across the middle: the number of the picture in light and dark.
const W=640,H=360,numbered=n=>{const raw=Buffer.alloc(n*W*H);for(let k=0;k<n;k++)for(let y=0;y<H;y++)for(let x=0;x<W;x++)raw[(k*H+y)*W+x]=k>>(x/80|0)&1?205:45;return raw;};
const make=(name,n,fps,...how)=>{const r=spawnSync('ffmpeg',['-nostdin','-loglevel','error','-y','-f','rawvideo','-pix_fmt','gray','-s',W+'x'+H,'-r',String(fps),'-i','-','-vf','format=yuv420p,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709','-color_primaries','bt709','-color_trc','bt709','-colorspace','bt709',...how,f(name)],{input:numbered(n),timeout:60000});assert.equal(r.status,0,String(r.stderr));};
try{
 make('clip-plain.mp4',90,30,'-c:v','libx264','-bf','0','-g','30');make('clip-reordered.mp4',90,30,'-c:v','libx264','-bf','3','-g','40');make('clip-sixty.mov',150,60,'-c:v','libx264','-bf','2');
 ff('-display_rotation','90','-i',f('clip-reordered.mp4'),'-c','copy',f('clip-phone.mp4'));ff('-display_rotation','180','-i',f('clip-reordered.mp4'),'-c','copy',f('clip-over.mp4'));
 // Cut without encoding: the file holds pictures from before its first one.
 ff('-ss','1','-i',f('clip-reordered.mp4'),'-c','copy',f('clip-cut.mp4'));
 await new Promise((ok,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',ok);});
 const origin='http://127.0.0.1:'+server.address().port;
 for(const [name,engine] of selectedEngines([['Chromium',chromium],['WebKit',webkit]])){
  const browser=await engine.launch({headless:process.env.VIDEO_NATIVE_HEADED!=='1'});
  try{
   const page=await browser.newPage();await page.goto(origin+'/video-studio.html?studio=current');
   await page.evaluate(()=>{const i=document.createElement('input');i.type='file';i.id='given97';document.body.append(i);});
   // The reader alone: in order, with gaps, repeated and backwards.
   for(const [clip,first,fps,count] of [['clip-plain.mp4',0,30,90],['clip-reordered.mp4',0,30,90],['clip-sixty.mov',0,60,150],['clip-phone.mp4',0,30,90],['clip-cut.mp4',30,30,60]]){
    await page.setInputFiles('#given97',f(clip));const got=await page.evaluate(async({fps,count})=>{
     const m=await import('./video-offline-export.mjs'),file=document.querySelector('#given97').files[0],index=await m.openPictures97(file);if(!index)return null;
     const reader=m.pictureReader97(index),c=document.createElement('canvas');c.width=640;c.height=360;const g=c.getContext('2d',{willReadFrequently:true}),out=[];
     const ask=[...Array(count).keys(),count-1,...Array.from({length:Math.floor(count/7)},(_,i)=>i*7),50,20,51];
     try{for(const k of ask){const p=await reader.at(k/fps+.001);g.drawImage(p,0,0);let n=0;for(let i=0;i<8;i++)if(g.getImageData(i*80+40,180,1,1).data[0]>125)n+=2**i;out.push([k,n]);}}finally{reader.close();}
     return out;
    },{fps,count});
    assert.ok(got,'cannot be read in order here: '+clip);const wrong=got.filter(([k,n])=>k+first!==n);console.log('INFO',name,clip,got.length,'pictures asked for,',wrong.length,'wrong');assert.deepEqual(wrong.slice(0,6),[]);
   }
   const whole=await readFile(f('clip-plain.mp4'));
   for(const data of [new Uint8Array(100),whole.subarray(0,whole.length>>1),whole.subarray(0,whole.length-200)])assert.equal(await page.evaluate(async d=>await (await import('./video-offline-export.mjs')).openPictures97(new File([new Uint8Array(d)],'x.mp4'))===null,[...data]),true,'a damaged file is left to the player');
   // Whole exports.
   const save=async(clip,prepare)=>{
    const context=await browser.newContext({viewport:{width:1280,height:860},acceptDownloads:true}),p=await context.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));if(prepare)await p.addInitScript(prepare);
    try{
     await p.goto(origin+'/video-studio.html?studio=current');await p.setInputFiles('#files',f(clip));await p.waitForFunction(()=>!document.querySelector('#play').disabled,null,{timeout:30000});
     await p.evaluate(()=>{const e=document.querySelector('#exposure');e.value='12';for(const t of ['input','change'])e.dispatchEvent(new Event(t,{bubbles:true}));});
     const off=await p.waitForFunction(()=>!document.querySelector('#export').disabled,null,{timeout:15000}).then(()=>'',()=>p.locator('#exportHint').textContent());
     if(/recording format is unavailable/.test(off))return null;if(off)throw Error('Export is off: '+off);
     await p.evaluate(()=>document.querySelector('#export').click());await p.waitForFunction(()=>!document.querySelector('#result').hidden,null,{timeout:90000});
     const report=await p.evaluate(()=>performance.getEntriesByName('pictures97').at(-1).detail),event=p.waitForEvent('download');await p.evaluate(()=>document.querySelector('#download').click());
     const out=f(name+Math.random().toString(36).slice(2)+'.bin');await(await event).saveAs(out);assert.deepEqual(errors,[]);
     const size=clip==='clip-phone.mp4'?[45,80]:[80,45];return {report,raw:ff('-i',out,'-vf','scale='+size.join(':')+':flags=area,format=gray','-fps_mode','passthrough','-f','rawvideo','-'),size};
    }finally{await context.close();}
   };
   const numbers=raw=>Array.from({length:raw.length/3600},(_,k)=>{let n=0;for(let i=0;i<8;i++)if(raw[k*3600+22*80+i*10+5]>140)n+=2**i;return n;});
   const apart=(a,b)=>{assert.equal(a.raw.length,b.raw.length,'another number of pictures');let worst=0;for(let i=0;i<a.raw.length;i++)worst=Math.max(worst,Math.abs(a.raw[i]-b.raw[i]));return worst;};
   const careful=()=>{delete window.VideoDecoder;};
   if(!await save('clip-plain.mp4'))console.log('SKIP',name,'saved files: recording unavailable');
   else{
    for(const clip of ['clip-reordered.mp4','clip-phone.mp4','clip-over.mp4','clip-cut.mp4']){
     const fast=await save(clip),slow=await save(clip,careful),gap=apart(fast,slow),r=fast.report;console.log('INFO',name,clip,'pictures read in order',r.read,'compared',r.compared,'time',r.ms,'instead of',slow.report.ms,'ms, largest difference in the file',gap,r.why??'');
     assert.ok(gap<=4,'the saved video differs by '+gap);assert.equal(slow.report.read,0);
     if(name==='Chromium'&&process.platform==='linux')assert.equal(r.why,null,'pictures were not read in order');
     if(r.why===null)assert.ok(r.read>=60&&r.compared>=3,'checked too seldom: '+JSON.stringify(r));
     else if(name==='Chromium')assert.fail('not read in order: '+r.why);
    }
    // A decoder that goes wrong half way: the file is made again the careful way.
    const bad=await save('clip-reordered.mp4',()=>{const Real=window.VideoDecoder;window.VideoDecoder=class extends Real{constructor(o){let n=0;super({...o,output:x=>{if(++n<=35){o.output(x);return;}const c=new OffscreenCanvas(x.displayWidth,x.displayHeight),g=c.getContext('2d');g.fillStyle='#777';g.fillRect(0,0,c.width,c.height);const wrong=new VideoFrame(c,{timestamp:x.timestamp});Object.defineProperty(wrong,'colorSpace',{value:x.colorSpace});x.close();o.output(wrong);}});}};});
    const seen=numbers(bad.raw);console.log('INFO',name,'decoder gone wrong:',bad.report.why,'and the file has',seen.length,'pictures');assert.match(bad.report.why,/^(different picture|colours)$/);assert.deepEqual(seen,[...Array(90).keys()]);
    // One that stops: what was read is right, the rest comes from the player.
    const stopped=await save('clip-reordered.mp4',()=>{const Real=window.VideoDecoder;window.VideoDecoder=class extends Real{constructor(o){let n=0;super({...o,output:x=>{if(++n<=35)o.output(x);else{x.close();if(n===36)o.error(new Error('gone'));}}});}};});
    console.log('INFO',name,'decoder stopped:',stopped.report.why,'after',stopped.report.read);assert.match(stopped.report.why,/gone|different|colours/);assert.deepEqual(numbers(stopped.raw),[...Array(90).keys()]);
   }
   console.log('PASS',name,'pictures read in order');
  }catch(e){failed++;console.log('FAIL',name,e.stack);}finally{await browser.close();}
 }
}finally{server.close();await rm(temp,{recursive:true,force:true});}
process.exitCode=failed?1:0;
