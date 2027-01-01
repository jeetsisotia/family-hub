// What people see is what they save. Six clips, each with other colour changes:
// every group must change the picture, Before / After must show the untouched
// one, and the saved file, opened again in the same browser, must look like the
// paused preview did. An unchanged clip must also keep the camera's quality.
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {selectedEngines} from './video-browser-engines.mjs';
const {chromium,webkit}=createRequire(import.meta.url)('playwright');
const root=new URL('../../web/',import.meta.url),temp=await mkdtemp(join(tmpdir(),'accuracy-w95-')),clip=join(temp,'clip.mp4');let failed=0;
const W=1280,H=720,MOMENT=15.5/30;
const EDITS=[
 {},
 {brightness:-25,contrast:30,saturation:40},
 {exposure:30,highlights:-40,shadows:40},
 {whites:25,blacks:-20,vibrance:50},
 {warmth:40,tint:-25},
 {brightness:15,contrast:-20,saturation:-60,warmth:-30,shadows:-25},
];
// 20 or more is close, 35 or more cannot be told apart by eye.
const psnr=(a,b)=>{assert.equal(a.length,b.length);let sum=0;for(let i=0;i<a.length;i++)sum+=(a[i]-b[i])**2;return sum?10*Math.log10(255*255*a.length/sum):99;};
const mean=a=>[0,1,2].map(c=>{let sum=0;for(let i=c;i<a.length;i+=3)sum+=a[i];return sum/(a.length/3);});
const ff=(args,limit=30000)=>{const r=spawnSync('ffmpeg',['-nostdin','-loglevel','error','-y',...args],{timeout:limit,maxBuffer:64*1024*1024});assert.equal(r.status,0,String(r.error??r.stderr));return r.stdout;};
const frame=(file,at)=>ff(['-ss',String(at-.5/30),'-i',file,'-frames:v','1','-vf','scale='+W+':'+H,'-f','rawvideo','-pix_fmt','rgb24','-']);
const server=createServer(async(q,r)=>{try{const n=new URL(q.url,'http://x').pathname.slice(1);if(!/^[a-z0-9.-]+$/i.test(n))throw 0;const b=await readFile(new URL(n,root));r.writeHead(200,{'content-type':n.endsWith('.html')?'text/html':n.endsWith('.css')?'text/css':'text/javascript'});r.end(b);}catch{r.writeHead(404).end();}});
try{
 // Soft colours, skin-like tones, greys, fine detail and movement, marked as a phone marks its videos.
 ff(['-f','lavfi','-i','gradients=s=1280x720:r=30:d=1:c0=0x2a4d7a:c1=0xd9a07a:c2=0x4f7a45:c3=0xe8e2d4:nb_colors=4:speed=0.02:seed=7','-f','lavfi','-i','testsrc2=s=320x180:r=30:d=1','-f','lavfi','-i','sine=440:d=1',
  '-filter_complex','[0][1]overlay=x=80+t*300:y=260,format=yuv420p,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709[v]','-map','[v]','-map','2','-c:v','libx264','-preset','veryfast','-crf','14','-bf','0','-color_primaries','bt709','-color_trc','bt709','-colorspace','bt709','-c:a','aac',clip]);
 await new Promise((ok,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',ok);});
 const url='http://127.0.0.1:'+server.address().port+'/video-studio.html?studio=new';
 for(const [name,engine] of selectedEngines([['Chromium',chromium],['WebKit',webkit]])){
  let browser;
  try{
   browser=await engine.launch({headless:process.env.VIDEO_NATIVE_HEADED!=='1'});
   const context=await browser.newContext({viewport:{width:1280,height:860},acceptDownloads:true}),errors=[];
   const open=async files=>{const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto(url);await page.waitForSelector('#stage91');await page.setInputFiles('#files',files);await page.waitForFunction(n=>document.querySelectorAll('#clips li').length===n&&!document.querySelector('#play').disabled,files.length,{timeout:60000});return page;};
   // The canvas has another size for each kind of edit, so every point of the small copy is a true average.
   // Some preview sizes leave a dark line of one point at an edge; the outermost points are left out.
   const grab=(page,id)=>page.evaluate(id=>{const c=document.querySelector(id),W=160,H=90,w=c.width,h=c.height,d=c.getContext('2d').getImageData(0,0,w,h).data;
    const share=(n,N)=>Array.from({length:N},(_,i)=>{const from=i*n/N,to=(i+1)*n/N,all=[];for(let p=Math.floor(from);p<Math.min(n,Math.ceil(to));p++)all.push([p,Math.min(to,p+1)-Math.max(from,p)]);return all;});
    const xs=share(w,W).slice(1,-1),ys=share(h,H).slice(1,-1),out=[];for(const Y of ys)for(const X of xs){const s=[0,0,0];let k=0;for(const [y,a] of Y)for(const [x,b] of X){const i=(y*w+x)*4,q=a*b;k+=q;for(let c=0;c<3;c++)s[c]+=d[i+c]*q;}out.push(...s.map(v=>v/k));}return out;},id);
   // The picture at a moment, once it has stopped changing. Paused, the page first draws a light one,
   // 480 wide, and then a sharp one; on a busy machine the second comes late, and only it is final.
   // Sharp is one point of the picture for every point of the screen, or 800 across where the video is shown larger.
   const sharp=()=>{const c=document.querySelector('#preview'),r=c.getBoundingClientRect(),shown=Math.min(r.width,r.height*c.width/c.height)*devicePixelRatio;return c.width>480&&c.width>=Math.min(800,shown-2);};
   const at=async(page,time)=>{
    await page.evaluate(v=>{const e=document.querySelector('#seek');e.step='any';e.value=String(v);for(const t of ['input','change'])e.dispatchEvent(new Event(t,{bubbles:true}));},time);
    await page.waitForFunction(()=>{const v=document.querySelector('#player');return v.paused&&!v.seeking;});
    let last=null;for(let n=0;n<16;n++){await page.waitForTimeout(400);const now=await grab(page,'#preview');if(last&&n>1&&psnr(last,now)>60&&await page.evaluate(sharp))return now;last=now;}
    throw Error('The paused preview does not become sharp and come to rest.');
   };
   const page=await open(EDITS.map(()=>clip)),shown=[];
   for(const [i,edit] of EDITS.entries()){
    await page.evaluate(i=>{const li=document.querySelectorAll('#clips li')[i];(li.querySelector('button')??li).click();},i);
    await page.waitForFunction(()=>!document.querySelector('#play').disabled&&!document.querySelector('#player').seeking);
    for(const [id,v] of Object.entries(edit)){assert.equal(await page.locator('#'+id).isEnabled(),true,id+' is off');await page.evaluate(([id,v])=>{const e=document.getElementById(id);e.value=v;for(const t of ['input','change'])e.dispatchEvent(new Event(t,{bubbles:true}));},[id,v]);}
    shown[i]=await at(page,MOMENT);
    if(!i)continue;
    await page.evaluate(()=>document.querySelector('#beforeAfter93').click());await page.waitForFunction(()=>!document.querySelector('#before93').hidden);await page.waitForTimeout(300);
    // Both are the same size, so even the finest change counts.
    const change=await page.evaluate(()=>{const [a,b]=['#before93','#preview'].map(id=>{const c=document.querySelector(id);return c.getContext('2d').getImageData(0,0,c.width,c.height).data;});let most=0,sum=0;for(let i=0;i<a.length;i++){const d=Math.abs(a[i]-b[i]);sum+=d;if(d>most)most=d;}return {most,mean:sum/a.length*4/3};});
    console.log('INFO',name,Object.keys(edit).join(' '),'changes a point by',change.mean.toFixed(2),'on average,',change.most,'at most');assert.ok(change.most>=12&&change.mean>=.2,Object.keys(edit)+' changed nothing');
    const original=psnr(await grab(page,'#before93'),shown[0]),kept=psnr(await grab(page,'#preview'),shown[i]);
    console.log('INFO',name,Object.keys(edit).join(' '),'Before against the untouched picture',original.toFixed(1),'dB');assert.ok(original>=32,Object.keys(edit)+': Before is not the untouched picture: '+original.toFixed(1));assert.ok(kept>45,'comparing changed the edit');
    await page.evaluate(()=>document.querySelector('#beforeAfter93').click());assert.equal(await page.locator('#before93').isVisible(),false);
   }
   const off=await page.waitForFunction(()=>!document.querySelector('#export').disabled,null,{timeout:20000}).then(()=>'',()=>page.locator('#exportHint').textContent());
   // The engine on Linux cannot encode; the matrix never counts a skip as passed.
   if(/recording format is unavailable/.test(off)){console.log('SKIP',name,'saved file: recording unavailable');continue;}
   if(off)throw Error('Export is off: '+off);
   await page.evaluate(()=>document.querySelector('#export').click());
   await page.waitForFunction(()=>!document.querySelector('#result').hidden,null,{timeout:180000});
   const event=page.waitForEvent('download');await page.evaluate(()=>document.querySelector('#download').click());const download=await event,saved=join(temp,name+'.'+download.suggestedFilename().split('.').pop());await download.saveAs(saved);await page.close();
   // The saved file, opened again in the same browser.
   const again=await open([saved]);assert.equal(await again.evaluate(()=>document.querySelector('#player').videoWidth),W,'the saved size');
   for(const [i,edit] of EDITS.entries()){
    const file=await at(again,i+MOMENT),near=psnr(shown[i],file),a=mean(shown[i]),b=mean(file),tint=Math.max(...a.map((v,c)=>Math.abs(v-b[c])));
    console.log('INFO',name,Object.keys(edit).join(' ')||'unchanged','preview against saved',near.toFixed(1)+' dB, colour shift',tint.toFixed(1),'of 255');
    assert.ok(near>=32,(Object.keys(edit).join(' ')||'unchanged')+': the saved video does not look like the preview: '+near.toFixed(1));
    assert.ok(tint<=3,(Object.keys(edit).join(' ')||'unchanged')+': the colours moved by '+tint.toFixed(1));
   }
   const quality=psnr(frame(clip,MOMENT),frame(saved,MOMENT));console.log('INFO',name,'saved quality of the unchanged clip',quality.toFixed(1),'dB, full size');
   assert.ok(quality>=34,'the saved video lost quality: '+quality.toFixed(1));
   assert.deepEqual(errors,[]);console.log('PASS',name,'preview, comparison and saved video agree');
  }catch(e){failed++;console.log('FAIL',name,e.stack);}finally{await browser?.close();}
 }
}finally{server.close();await rm(temp,{recursive:true,force:true});}
process.exitCode=failed?1:0;
