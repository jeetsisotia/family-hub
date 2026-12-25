// Diagnostic only, not part of a release: does the preview move while the video plays?
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
const pw=createRequire(import.meta.url)('playwright'),dir=process.argv[2],clip=process.argv[3],engine=process.argv[4]??'webkit';
if(spawnSync('ffmpeg',['-nostdin','-loglevel','error','-y','-f','lavfi','-i','testsrc=s=640x360:r=30:d=4','-f','lavfi','-i','sine=440:d=4','-c:v','libx264','-bf','0','-pix_fmt','yuv420p','-c:a','aac','-shortest',clip]).status!==0)throw Error('no clip');
const server=createServer(async(q,r)=>{try{const n=new URL(q.url,'http://x').pathname.slice(1);const b=await readFile(dir+'/web/'+n);r.writeHead(200,{'content-type':n.endsWith('.html')?'text/html':n.endsWith('.css')?'text/css':'text/javascript'});r.end(b);}catch{r.writeHead(404).end();}});await new Promise(k=>server.listen(0,'127.0.0.1',k));
const browser=await pw[engine].launch({headless:process.env.VIDEO_NATIVE_HEADED!=='1'});
for(const [w,h,query,touch] of [[390,844,'',true],[1280,860,'',false],[390,664,'?studio=new',true]])for(const mode of ['plain','colour','comparing']){
 const page=await browser.newPage({viewport:{width:w,height:h},isMobile:touch,hasTouch:touch});await page.goto('http://127.0.0.1:'+server.address().port+'/video-studio.html'+query);if(query)await page.waitForSelector('#stage91');
 await page.setInputFiles('#files',clip);await page.waitForFunction(()=>!document.querySelector('#play').disabled);await page.waitForTimeout(500);
 if(mode==='comparing'&&!await page.$('#beforeAfter93')){await page.close();continue;}
 await page.evaluate(()=>{const e=document.querySelector('#seek');e.value='1';for(const t of ['input','change'])e.dispatchEvent(new Event(t,{bubbles:true}));});await page.waitForTimeout(700);
 if(mode!=='plain'){await page.evaluate(()=>{for(const [id,v] of [['#contrast','35'],['#saturation','-60']]){const e=document.querySelector(id);e.value=v;for(const t of ['input','change'])e.dispatchEvent(new Event(t,{bubbles:true}));}});await page.waitForTimeout(500);}
 if(mode==='comparing'){await page.evaluate(()=>document.querySelector('#beforeAfter93').click());await page.waitForTimeout(400);}
 const seen=[];for(let round=0;round<2;round++){seen.push(await page.evaluate(async()=>{
  const v=document.querySelector('#player'),t=document.createElement('canvas');t.width=32;t.height=18;const g=t.getContext('2d',{willReadFrequently:true}),sum=x=>{g.drawImage(x,0,0,32,18);return g.getImageData(0,0,32,18).data.reduce((n,q)=>(n*31+q)>>>0,0);};
  const ids=['preview','before93'].filter(id=>document.getElementById(id)&&!document.getElementById(id).hidden),last={},at={},gap={},first={},clock=[];let cb=0;const f=()=>{cb++;v.requestVideoFrameCallback(f);};v.requestVideoFrameCallback(f);
  for(const id of ids){last[id]=sum(document.getElementById(id));gap[id]=0;}const T=performance.now();for(const id of ids)at[id]=T;
  document.querySelector('#play').click();
  while(performance.now()-T<1900){await new Promise(r=>setTimeout(r,40));const now=performance.now();clock.push(v.currentTime);for(const id of ids){const q=sum(document.getElementById(id));if(q!==last[id]){first[id]??=Math.round(now-T);gap[id]=Math.max(gap[id],Math.round(now-at[id]));at[id]=now;last[id]=q;}}}
  let still=0,run=0;for(let i=1;i<clock.length;i++){run=clock[i]===clock[i-1]?run+1:0;still=Math.max(still,run);}
  if(!v.paused)document.querySelector('#play').click();return {callbacks:cb,firstNewAfterMs:first,longestGapMs:gap,clockStoodLooks:still+'/'+clock.length,time:[clock[0],clock.at(-1)].map(x=>+x.toFixed(2))};}));
  await page.evaluate(()=>{const e=document.querySelector('#seek');e.value='1';for(const t of ['input','change'])e.dispatchEvent(new Event(t,{bubbles:true}));});await page.waitForTimeout(700);}
 console.log('GAP',dir.split('/').pop(),w+'x'+h+query,mode,JSON.stringify(seen));await page.close();
}
await browser.close();server.close();
